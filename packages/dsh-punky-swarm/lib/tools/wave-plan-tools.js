/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

// 建批工具面（自 `lib/tools/core.js` **原样搬移**）：wave_plan。
//   PR-8 硬编码文件面 `lib/tools/core.js` 且要求「须至少一处 setPhase 调用点」，测试不得修改 ⇒ 该两件不迁出。
import { toolSpec } from './spec.js';
import { buildWavePlan, validateWavePlan, normalizeAssemblyDecl, assemblyGate, normalizeChannelDecl, handoffGateEnabledOf, handoffGateStateOf, consumeDepsAsymmetryOf, collectSeatLayerCollisions } from '../wave-plan.js';
import { resolveAssembly } from '../assembly.js';
import { TEXT_OUTPUT, sessionOf } from './shared.js';
import { assertMemberActionTierC, readLiveConfig, clearPendingBatch } from './tier-gate.js';
import { assertNotSentinelSessionArg } from '../state/session-authority.js';
import { createRosterPort } from '../provider-dsh/roster.js';
import * as EVT from '../state/event-types.js';

const WARN_EVENT_OF = {
  GATE_COMPLETE_OUTCOMES_EMPTY: EVT.EVT_GATE_COMPLETE_OUTCOMES_EMPTY,
};

//     ⚠ 若将来再改该码名，仍须「源码改名 + build + 同步本集合」三步同做，否则会重现「发射绕过静默集」。
// 【Wave 2a · B-2】`WARN_SEAT_LAYER_COLLISION`（席位跨层兼任，team|mixed 档降级面）**必须**同步登进本集合：
//   它与 `warnings.push` 是同一次改动的两面 —— 只做 push 不做登记 ⇒ 每条**合法**的 team 席位复用都会落一次
//   `gate.role_invalid` 事件（`WARN_EVENT_OF` 无该码映射 ⇒ 走兜底），噪声把真告警埋掉。
// 【intent-scope-declaration · R-5】`WARN_INTENT_SCOPE_DROPPED`（`scope` 条目归一化被丢弃，发射点 = `lib/wave-plan.js` 的
//   `warnings.push({ code, dropped, total })`）**必须**同批登进本集合 —— 同一个坑的第三例：
//   只 push 不登记 ⇒ 每条**合法**的「非法条目已丢弃、建批照常成功」都会走 `WARN_EVENT_OF` 兜底落一次
//   `gate.role_invalid` 错标签事件，把真告警埋掉。登记后它只出现在 `wave_plan` 返回体的 `warnings` 里（作者可见），
//   **不落事件、不新增事件类型、不拒建批**。
const WARN_SILENT_CODES = new Set(['WARN_ROSTER_UNKNOWN', 'WARN_SEAT_LAYER_COLLISION', 'WARN_INTENT_SCOPE_DROPPED']);

export function buildWavePlanTools(cx) {
  const { ctx, deps, store, config } = cx;
  const { resolveBatchSession } = deps ?? {};
  return [
    toolSpec({
      name: "wave_plan",      description: "把任务按 DAG 依赖分层为 waves 并持久化为批次（建批即固定，不重算）。任务可声明 layer(plan/exec/audit)/consume/produce/outputs/role/skills，建批时做三层契约静态校验。含 audit 层的三层批必填 assembly（字段表见该参数）。team/skills 均为纯标签，不解析不校验、不拒建批。批次绑定当前会话；产物根 = <~/.dsh/punky-preset>/sessions/<sessionId>/artifacts/<batchId>/，consume/produce/outputs 相对此根。运行期 DAG 真源 = lanes[].deps + handoffs。装配门只在工具面生效（直调 buildWavePlan 不走该门；该有意差异登记于 plan/techdebt-design.md §3）。失败必带 GATE_* 码。",
      parameters: {sourceRunId:{"type":"string","description":"来源 run（缺省取 agent.session.id），缺失即拒"},"batchId":{"type":"string","required":true,"description":"批次 ID（kebab-case）"},"tasks":{"type":"array","required":true,"description":"任务列表 [{id, cmd, deps?, model?, tools?, layer?, role?, skills?, consume?, produce?, outputs?, intent?, scope?, context?, subtasks?}]。intent?（事前意图，string|null）= 一句话写明该 lane 要达成什么，建批期 trim 后落盘、缺省 null。scope?（写域声明，{writes:string[],reads:string[]|null}|null）= 纯声明、**零门禁后果**（不新增 GATE_*、不进门链）。四档归一化：① 不以 `/` 结尾且不含 `*` ⇒ 精确文件（如 `.gitignore`，不自动扩为目录）；② 以 `/` 结尾 ⇒ 去尾补 `/**`（判定前先折叠连续斜杠，`a/b//` ⇒ `a/b/`）；③ 以 `/**` 结尾且剥离该尾缀后不含 `*` ⇒ 原样；④ 其余丢弃（含单星 `*`、含 `**` 但不以 `/**` 结尾、绝对路径、含 `..` 段、含反斜杠、空白条目）。丢弃只对当次返回体告警（不落事件、不拒建批），无有效 writes 则 scope 整体 null 且两键恒在场；`x/**` 的匹配按**段边界逐段相等**（非字符前缀）。subtasks?（checkpoint 强制面）：与 checkpoints 同形（{id(必填唯一), target(必填非绝对路径), outputs?, acceptance?, rounds?, ctxBudget?, kb/skills/mcp/checklist?}），唯一区别是它的存在本身即开启该批的「新方言」——exec 层无 subtasks 的 lane 会被派发门拒派、未逐项留痕会被结算门拒 settle；只用于 exec 层。context（项目上下文，可选但强烈建议在大项目里填）= 该 lane 执行时必须知道的背景，会渲染进任务包 `## 项目上下文` 段供成员读：写「本域既有约定 / 已踩过的历史坑 / 当前进度与已完成面 / 边界禁令」四类事实，不要写任务目标（那是 cmd）、不要写开工动作清单（那是 preflight）。留空则该段不渲染（存量批零感知）。","items":{"type":"object","additionalProperties":true}},"concurrency":{"type":"integer","description":"并发声明（默认 5）：仅落盘 + 回显，不参与运行期准入"},"smoke":{"type":"boolean","description":"冒烟/探针批豁免（默认 false）：true ⇒ 跳过产物契约类门（建批 presence/orphan、运行期 consume·produce·targets·complete），行为安全门不减；落 batch.smoke 事件"},"team":{"type":"string","description":"可选自由标签（纯归类）：不解析、不校验、不拒建批；缺省 null"},"session":{"type":"string","description":"批次归属会话（缺省=当前执行会话）"},"channel":{"type":"string","description":"通道归属（可选）：dispatch=引擎自派｜team=官方席位（每条 lane 须写 roster）｜mixed=并存（至少一条写 roster）。非法枚举 / 与 roster 矛盾拒 GATE_CHANNEL_INVALID / GATE_CHANNEL_UNRESOLVED"},"assembly":{"type":"object","additionalProperties":false,"description":"批次级装配声明：含 audit 层的三层批必填。{ auditLane: '<audit lane id>'（必填）；coordinatorLane?；roles? [string] }；缺失或 lane id 悬空拒 GATE_ROLE_ASSEMBLY_MISSING / GATE_ASSEMBLY_INVALID","properties":{"auditLane":{"type":"string","required":true,"description":"验收归属 lane id（须为 audit 层且存在于 tasks；层错配/悬空拒 GATE_ASSEMBLY_INVALID）"},"coordinatorLane":{"type":"string","description":"可选：协调/细拆 lane id（须为 plan 层且存在于 tasks）"},"roles":{"type":"array","items":{"type":"string"},"description":"可选：参与角色集（词法白名单；非法词条告警 GATE_ROLE_INVALID，批次照建）"}}}},
      output: {
        schema: {"type":"object","additionalProperties":false,"properties":{"batchId":{"type":"string","required":true},"sessionId":{"type":"string","required":true},"wavePlan":{"type":"array","required":true,"items":{"type":"object","additionalProperties":true}},"concurrency":{"type":"integer","required":true},"lanes":{"type":"object","required":true,"additionalProperties":true},"warnings":{"type":"array","items":{"type":"object","additionalProperties":true}},"assembly":{"type":"object","additionalProperties":true},"smoke":{"type":"boolean"},"consumeDepsAsymmetry":{"type":"array","items":{"type":"object","additionalProperties":true}}}},
        render: (_args, value) => TEXT_OUTPUT('wavePlan created: ' + value.batchId + ' @' + value.sessionId + ' (' + value.wavePlan.length + ' waves)' + (value.smoke ? '; SMOKE (产物契约类门已豁免)' : '') + (value.warnings?.length ? '; warnings: ' + value.warnings.length : '')),
      },
      async execute(args, exec) {
        assertNotSentinelSessionArg(args, 'wave_plan');                          // D-03/RQ-5
        const sessionId = sessionOf(args, exec, resolveBatchSession);            // D-02/RQ-2
        //   注：wave_plan 做的是「在指定会话/命名黑板里**新建**批」，没有既有批可做属主比对
        //   （`governance.test.js:414` 锁定「Leader 向命名会话 deploy-x 建批」为合法正向路径），
        //   故本站点不落 `authorizeBatchWrite` —— 判据见台账 D-04 站点台账。
        assertMemberActionTierC(store, sessionId, exec, 'batch', {}, deps);
        const teamName = typeof args.team === 'string' && args.team.trim().length > 0 ? args.team.trim() : null;
        const assembly = resolveAssembly(teamName, config.assembly);
        const smoke = args.smoke === true;
        //     再不济有 Subagent ID 兜底 ⇒ 该场景现实中不存在）⇒ 读失败/不可用的正确行为 =
        let hostRosterNames = [];
        try {
          const rosterPort = createRosterPort(ctx, exec?.agent);
          if (rosterPort.available) {
            hostRosterNames = (rosterPort.read() ?? [])
              .map((m) => (m && typeof m.name === 'string' ? m.name.trim() : ''))
              .filter((name) => name.length > 0);
          }
        } catch (e) {
          ctx.logger?.warn?.('[dsh-punky-swarm] wave_plan: 宿主 roster 读取失败 ⇒ 未知席位告警基准退化为 BUILTIN_ROLES（**告警照常发射**）：' + String(e?.message ?? e));
        }
        const planArgs = { batchId: args.batchId, tasks: args.tasks, concurrency: args.concurrency ?? 5, team: teamName, assembly, smoke, handoffGate: handoffGateEnabledOf(readLiveConfig(deps), 'entry'), hostRoster: hostRosterNames };
        const plan = buildWavePlan(planArgs);
        validateWavePlan(plan, { smoke });
        //   否则「空白 roster」会绕过 `team` 的每条非空判据）。
        const channelDecl = normalizeChannelDecl(args.channel, plan.wavePlan.flatMap((w) => w.tasks));
        //   即与本会话声明的 D 不自洽，必须拒建批并给**两条正范式**，不得静默降级。
        //     （「单点判定」纪律：同一判据不得两处判）。
        const govD = store.readGovernance(sessionId)?.lastAssign ?? null;
        if (govD?.difficulty === 'D' && channelDecl.channel === 'dispatch') {
          throw new Error('GATE_DIFFICULTY_CHANNEL_UNRESOLVED: 本会话声明 difficulty=D（team 通道档），'
            + '而本批 channel=' + (channelDecl.declared ? "'dispatch'" : '未声明（归一为 dispatch）') + ' —— **D 与通道面不一致，拒建批**。'
            + '【怎么做】二选一：① 确需 durable 席位 ⇒ 保持 { difficulty:"D", durableSeats:true } 并以 channel:"team"|"mixed" 建批'
            + '（每条 lane 须写非空 roster）；'
            + '② 确属引擎自派 ⇒ 显式降级：重评 assign_check({ difficulty:"C", rationale:"<降级原因>", scope:"full" })'
            + ' 后以 channel:"dispatch" 建批（禁静默降级，同源 discipline.md §0b 十四⑤）。');
        }
        // 【Wave 2a · B-2 第四轴】同一席位**跨层兼任**——判据体是纯函数 `collectSeatLayerCollisions`（只产记录），
        //   **拒与不拒在本层按通道分档**（纯函数不承载通道策略，否则 team 档会在建批期先炸）：
        //     · `channel='dispatch'`（含「未声明 ⇒ 归一 dispatch」）⇒ **拒建批**：dispatch 通道的席位复用没有
        //       durable 语义支撑（引擎自派 worker 不会跨层兼任同一个 durable 席位）；
        //     · `channel='team'|'mixed'` ⇒ 逐条降 `WARN_SEAT_LAYER_COLLISION`（席位跨层兼任是这两条通道的**特征**
        //       而非缺陷，且该码已登进 `WARN_SILENT_CODES` ⇒ 不落事件）。
        //   位置刻意在「难度-通道一致性门之后、装配门之前」：既有两门的顺序与文案逐字不变（零漂移）。
        //   ⚠ dispatch 档的可达构造**只能靠不传 channel**：显式 `channel:'dispatch'` + 有 roster 会先被既有
        //     `normalizeChannelDecl` 的 `GATE_CHANNEL_UNRESOLVED` 抢答（拿旧码冒充新码 = 假绿）。
        const seatCollisions = collectSeatLayerCollisions(plan.wavePlan.flatMap((w) => w.tasks));
        if (seatCollisions.length > 0) {
          if (channelDecl.channel === 'dispatch') {
            const first = seatCollisions[0];
            const otherSeats = seatCollisions.slice(1).map((c) => c.seat);
            throw new Error('GATE_ROLE_INSTANCE_COLLISION: 席位 ' + first.seat + ' 在本批内**跨层兼任**'
              + '（layers=' + first.layers.join('/') + '，lanes=' + first.lanes.join('/') + '）'
              + (otherSeats.length > 0 ? '；同批另有跨层兼任席位：' + otherSeats.join(', ') : '')
              + '，而本批 channel=' + (channelDecl.declared ? "'dispatch'" : '未声明（归一为 dispatch）')
              + ' —— **dispatch 通道的席位复用没有 durable 语义支撑，拒建批**。'
              + '两条正范式：① 确需同一席位跨层兼任 ⇒ 以 channel:"team"|"mixed" 建批（每条 lane 仍须写非空 roster），'
              + '本判据降为 WARN_SEAT_LAYER_COLLISION；'
              + '② 本批确属引擎自派 worker ⇒ 为跨层 lane 各写**不同席位**（roster 各写其名）后以 dispatch 建批。');
          }
          for (const c of seatCollisions) {
            plan.warnings.push({
              code: 'WARN_SEAT_LAYER_COLLISION',
              task: c.pair.a,
              roster: c.seat,
              layers: c.layers,
              lanes: c.lanes,
              message: c.message,
            });
          }
        }
        const asm = normalizeAssemblyDecl(args.assembly, []);
        const asmGate = assemblyGate(plan.wavePlan.flatMap((w) => w.tasks), asm.decl);
        if (asmGate !== 'ok') throw new Error(asmGate.code + ': ' + asmGate.message);

        plan.warnings.push(...asm.warnings);
        const batch = store.createBatch(sessionId, { batchId: plan.batchId, wavePlan: plan, concurrency: plan.concurrency, assembly: asm.decl ?? undefined, ...(channelDecl.declared ? { channel: channelDecl.channel } : {}), handoffGate: handoffGateStateOf(readLiveConfig(deps)) });
        if (smoke) store.appendEvent(sessionId, plan.batchId, EVT.EVT_BATCH_SMOKE, { batchId: plan.batchId });
        // 【批 `punky-checkpoint-enforce-20261112` · lane e1-schema】建批期**方言告警**：本批没有任何 task 声明
        //   `subtasks`（⇒ 方言 = legacy，两道 checkpoint 门全部放行）但确有 lane 声明了 `checkpoints`
        //   ⇒ 落一条批级告警事件，使「用旧方言绕过强制」在 `batch_status` 事件流里**可见**（spec §4.2 第 4 行 / §R-6）。
        //   ⚠ 只落事件、**不拒建批**；两者都未声明的批（含本批自身与全部存量批）**零事件** ⇒ 存量零感知。
        const flatPlanTasks = plan.wavePlan.flatMap((w) => (Array.isArray(w?.tasks) ? w.tasks : []));
        const legacyCheckpointLanes = flatPlanTasks
          .filter((t) => t && !('subtasks' in t) && t.checkpoints != null)
          .map((t) => t.id);
        const declaresSubtasks = flatPlanTasks.some((t) => t && 'subtasks' in t);
        if (!declaresSubtasks && legacyCheckpointLanes.length > 0) {
          store.appendEvent(sessionId, plan.batchId, EVT.EVT_BATCH_CHECKPOINT_DIALECT_LEGACY, {
            lane: null, dialect: 'legacy', declared: legacyCheckpointLanes,
          });
        }
        const observedAsymmetry = smoke
          ? []
          : consumeDepsAsymmetryOf(plan.wavePlan.flatMap((w) => w.tasks)).filter((r) => r.domain === 'observed');
        for (const r of observedAsymmetry) {
          store.appendEvent(sessionId, plan.batchId, EVT.EVT_GATE_CONSUME_DEPS_ASYMMETRY, {
            lane: r.lane, from: r.from, artifact: r.artifact,
          });
        }
        //   （被枚举的两个码中，有一个已随零发射点删除 ⇒ 措辞不得再点名它）。
        for (const w of plan.warnings ?? []) {
          if (WARN_SILENT_CODES.has(w.code)) continue;
          store.appendEvent(sessionId, plan.batchId, WARN_EVENT_OF[w.code] ?? EVT.EVT_GATE_ROLE_INVALID, { code: w.code, task: w.task ?? null, role: w.role ?? null, layer: w.layer ?? null, missing: w.missing ?? null, roster: w.roster ?? null, basis: w.basis ?? null });
        }
        clearPendingBatch(store, sessionId);
        const out = { batchId: plan.batchId, sessionId, wavePlan: plan.wavePlan, concurrency: plan.concurrency, lanes: batch.lanes, warnings: plan.warnings ?? [], ...(smoke ? { smoke: true } : {}), ...(observedAsymmetry.length ? { consumeDepsAsymmetry: observedAsymmetry.map((r) => ({ lane: r.lane, from: r.from, artifact: r.artifact })) } : {}) };
        if (asm.decl) out.assembly = asm.decl;
        return out;
      },
    }),
  ];
}
