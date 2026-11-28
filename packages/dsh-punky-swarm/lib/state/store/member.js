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

// @ts-check


import * as schema from '../../schema.js';
import * as machine from '../machine.js';
import * as EVT from '../event-types.js';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { laneProgressClear } from '../resume.js';
// 【批 `punky-checkpoint-enforce-20261112` · lane `e2-gate`】G1 派发门的判据原料（**参数注入**，非门内 import）。
//   方向 = store → resume（既有分层）；门模块 `state/gates/checkpoints.js` 只判不遍历，
//   因为 `gates.js → resume.js → wave-plan.js → gates.js` 会破 `esm-first-eval` 的「全仓无环」不变量。
//   单点实现仍在 `state/resume.js`（spec §R-2 三函数的唯一实现处）。
import { dialectOf as checkpointDialectOf, dialectOfLane as checkpointDialectLaneOf, declaredSubtasksOf as checkpointDeclaredOf, declaredSubtasksDetailOf as checkpointDeclaredDetailOf, coveredSubtasksOf as checkpointCoveredOf, latestCheckpointOf } from '../resume.js';
// 【批 `punky-ckpt-followup-20261112` · lane `e1-impl` · s1/s2】
//   `dialectOfLane` 进本表 = 门（G1/G2）与投影（`gates/status.js`）**共用同一份判据原料**。
//   `dialectOf` 键**保留**（既有读端不断裂），但门与渲染一律不再直接消费它（spec V-5/V-6）。
//   `export`：`state/store.js` 把它经 DI 缝注入 `createGates(root,{checkpointPrimitives})`
//   ⇒ 投影单点复用**同一个 frozen 对象**，**禁第二份表**（spec §S-5 / RQ-A5 / C-2）。
export const CHECKPOINT_PRIMITIVES = Object.freeze({
  dialectOf: checkpointDialectOf,
  dialectOfLane: checkpointDialectLaneOf,
  declaredSubtasksOf: checkpointDeclaredOf,
  coveredSubtasksOf: checkpointCoveredOf,
  latestCheckpointOf,
  // 【批 `punky-wave2b-settle-gates-20261125` · lane `E2`】验收覆盖反查门（B-J5）的判据原料：
  //   `declaredSubtasksDetailOf` 回**明细**（`{id, acceptance}`），因为该门判的是「每条非空
  //   `acceptance` 是否被以该 subtask id 为键的接住行接住」——`declaredSubtasksOf` 只回 id，缺这一面。
  //   同一 frozen 对象单点复用（非第二份表）；消费点 = `gates/acceptance-coverage.js`（参数注入）。
  declaredSubtasksDetailOf: checkpointDeclaredDetailOf,
});
import { EXEMPT_GATE_CODES, normalizeExemptPayload } from '../lane-exempt.js';
import { countConsecutiveFailedSettles, laneHandoffGapPayload } from './events.js';
const EVT_LANE_EXEMPT_INHERITED = EVT.EVT_LANE_EXEMPT_INHERITED;

// 派发点读规格算 sha256（批 `infra-guards` · lane `guard-impl`；R-22 / C-IG-24 / C-IG-22）。
//   **读文件只发生在这里**，门（`state/gates/owns.js`）保持纯判定、不读盘 —— C-IG-22 禁的是
//   「门模块自己读文件」，不是禁「调用方把事实传进来」（门的其余入参 sessionId/batchId/batch/lane
//   本来就是调用方提供的）。读取发生在派发点、判断发生在门里，两边职责都干净。
//   `null` 的三种语义合并为一：台账无 `source.specPath` / 路径读不到 / 读失败 ⇒ 门**不判**陈旧。
//   ⚠ **不解析 YAML**（C-IG-16）：只做字节级 sha256 绑定。
function currentSpecShaOf(batch) {
  const specPath = batch?.owns?.source?.specPath;
  if (typeof specPath !== 'string' || specPath.length === 0) return null;
  try {
    return createHash('sha256').update(fs.readFileSync(specPath)).digest('hex');
  } catch {
    return null;
  }
}

export function buildMember(cx) {
  const { gates, readBatch, newEvent, commitBatch, appendGatePayloadEvents, runMergedGateChain, laneExemptClear, applyLaneExemptOnDispatch, makeContractMissingSink, conditionFileExists, emitStateChange, escalatePausedWrite, ratchet } = cx;

  function setMember(sessionId, batchId, lane, to, note = null, exempt = undefined, owner = undefined) {
    let batch = readBatch(sessionId, batchId);
    if (!batch) throw new Error('batch not found: ' + batchId);
    if (schema.isBatchTerminal(batch.phase)) {
      throw new Error('GATE_BATCH_TERMINAL: batch ' + batchId + ' is ' + batch.phase + ' (terminal); member transition rejected');
    }
    schema.assertMemberState(to);
    if (!(lane in batch.lanes)) throw new Error('unknown lane: ' + lane);
    if (exempt !== undefined && to !== 'running') {
      throw new Error(EXEMPT_GATE_CODES.NOT_DISPATCH
        + ': exempt 仅允许出现在派发面（to=running），当前 to=' + to + '（豁免只能在派发时附带授予）');
    }
    const from = batch.lanes[lane];
    const SETTLE_NOTE_REQUIRED = ['failed', 'skipped', 'conflict'];
    if (from === 'review' && SETTLE_NOTE_REQUIRED.includes(to)) {
      const reason = typeof note === 'string' ? note.trim() : '';
      if (reason.length === 0) {
        throw new Error('GATE_SETTLE_NOTE_MISSING: review -> ' + to + ' 必须携带非空 note（失败/跳过/冲突的理由，供审计复盘）；'
          + '实测 note=' + JSON.stringify(note ?? null) + ' ⇒ 拒结算（零写入）。'
          // 【R-6】文案须与门面一致：`merged` 只是**不被本门**（GATE_SETTLE_NOTE_MISSING）约束，
          //   其 note 由空产物门（GATE_SETTLE_EMPTY_OUTPUT 的 note 轴）单独判非空 ⇒ merged 照样必须带结论性 note。
          //   旧句只枚举了四面（Exit/Targets/Command/needHuman），漏了空产物门，读者会误推断「merged 可空 note」。
          // 【R-6 精度面】门数禁凭记忆写：`runMergedGateChain` 实装 **8 道有序门**（按门名锚、**不记行号**：
          //   checkExitGate → checkTargetsGate → checkCommandGate → checkNeedHumanGate → checkSettleOutputGate
          //   → checkCheckpointsSettleGate → checkAcceptanceCoverage → checkSettleHandoffGate）；门名门序逐项对齐，完整门集以实装为准。
          + '注：`merged` **不**受 `GATE_SETTLE_NOTE_MISSING` 约束（本门只管 failed/skipped/conflict），'
          + '但其 note 由**空产物门**（`GATE_SETTLE_EMPTY_OUTPUT` 的 `note` 轴）**单独判非空** —— '
          + 'merged 同样必须带结论性 note，空 note 会被该门拒。'
          + 'merged 链实装 **8 道有序门**：exit / targets / command / needHuman / 空产物 / '
          + 'checkpoints（`GATE_CHECKPOINTS_INCOMPLETE`）/ 验收项覆盖反查（`GATE_ACCEPTANCE_UNCOVERED`）/ handoff —— '
          + '完整门集以 `lib/state/store/member-gates.js#runMergedGateChain` 实装为准，勿据本文推断门数。');
      }
    }
    let exemptGrant = null;
    const gatePayloads = [];
    const collect = (kind, res) => { if (res) gatePayloads.push({ kind, res }); };
    const emitContractMissing = makeContractMissingSink(() => batch, () => lane);
    const mv = machine.applyMemberTransition(from, to, { rules: ratchet });
    const d4Hint = (from === 'running' && (to === 'merged' || to === 'skipped'))
      ? ' ⇒ 下一步：先 `member_set_status({ batchId, lane, status: "review" })` 置 review，再 `member_settle({ batchId, lane, status: "' + to + '" })`'
        + '（`running -> ' + to + '` 不在迁移表内；review 为合并/跳过的唯一中转）'
      : '';
    if (!mv.ok) throw new Error('invalid member transition: ' + from + ' -> ' + to + d4Hint);
    if (to === 'running') {
      const cond = machine.checkDispatchCondition(sessionId, batchId, batch, lane, { fileExists: conditionFileExists(sessionId, batchId) });
      if (!cond.ok) {
        const skip = machine.applyMemberTransition(from, 'skipped', { rules: ratchet });
        if (!skip.ok) {
          throw new Error('invalid member transition: ' + from + ' -> skipped (condition unmet: ' + cond.missing.join(', ') + '; ratchet forbids auto-skip)');
        }
        batch = laneProgressClear(batch, lane);
        batch.lanes[lane] = 'skipped';
        batch.events.push(newEvent(EVT.EVT_LANE_SKIPPED, { lane, from, note: 'condition unmet: ' + cond.missing.join(', ') }));
        batch.events.push(newEvent(EVT.EVT_MEMBER_SETTLED, { lane, from, to: 'skipped', note: 'condition unmet: ' + cond.missing.join(', ') }));
        batch.updatedAt = new Date().toISOString();
        commitBatch(sessionId, batchId, batch);
        emitStateChange({ type: 'member.settled', sessionId, batchId, lane, from, to: 'skipped', note: 'condition unmet: ' + cond.missing.join(', ') });
        return batch;
      }
      const g = gates.checkEntryGate(sessionId, batchId, batch, lane);
      if (g.ok) collect('escape', g);
      emitContractMissing(g);
      if (!g.ok) {
        const detail = (g.missing && g.missing.length) ? g.missing : (g.problems ?? []);
        if (g.code === 'GATE_HANDOFF_MISSING') {
          batch.events.push(newEvent(EVT.EVT_LANE_HANDOFF_GAP, laneHandoffGapPayload({
            lane, code: g.code, missing: g.missing, problems: g.problems,
          })));
        } else {
          batch.events.push(newEvent(EVT.EVT_GATE_ENTRY_MISSING, { lane, missing: g.missing ?? [], ...(g.problems ? { problems: g.problems } : {}) }));
        }
        batch.updatedAt = new Date().toISOString();
        commitBatch(sessionId, batchId, batch);
        throw new Error(g.code + (detail.length ? ': ' + detail.join(', ') : ''));
      }
      if (g.handoffLegacy === true) {
        batch.events.push(newEvent(EVT.EVT_LANE_HANDOFF_GAP, laneHandoffGapPayload({
          lane, code: 'GATE_HANDOFF_LEGACY_PASSTHROUGH', legacy: true,
          problems: ['本批无 `batch.handoffs` 字段（存量批）⇒ 未交接门整体放行；本 lane 开工**未**受交接约束（裁决 ①=B：不静默、不砸存量）'],
        })));
      }
      // ── G1 · 派发门（spec §R-5 表 G1；码 `GATE_CHECKPOINTS_REQUIRED`）──────────────────────────
      //   门序：**entry 门之后**（避免两个码同时出现，spec §约束 9）。判据全在门内（layer / 方言 / from /
      //   smoke / 归一后为空），本处只负责「落事件 + commitBatch + throw」这三件**调用方**职责（门是纯判定）。
      //   零状态变更口径：lane 仍 pending、无句柄、无 `member.dispatch`、批相位不变 —— 本处不做任何
      //   `applyMemberTransition` / `setMember` 写入（既有行零改动）。
      const ck = gates.checkCheckpointsDispatchGate(sessionId, batchId, batch, lane, CHECKPOINT_PRIMITIVES);
      if (!ck.ok) {
        batch.events.push(newEvent(EVT.EVT_GATE_CHECKPOINTS_REQUIRED, {
          lane, code: ck.code, declared: false, dialect: ck.dialect ?? 'subtasks',
        }));
        batch.updatedAt = new Date().toISOString();
        commitBatch(sessionId, batchId, batch);
        throw new Error(ck.code + ': ' + (ck.problems ?? []).join('；'));
      }
      // ── G2 · 题二 exec 派发门（孤儿产物覆盖；批 `infra-guards` · lane `guard-impl`）──────────────
      //   门序：entry 门 → G1 checkpoint 派发门 → **本门**——放在 checkpoint 之后，避免两个码同时出现
      //   （与 G1 的「门序」纪律一致）。零状态变更口径同 G1：lane 仍 pending、无句柄、无 `member.dispatch`、
      //   批相位不变（本处不做任何 `applyMemberTransition` 写入 ⇒ 拒态零写入可机械复验，C-IG-21）。
      //   **层谓词由门自己判**（判定树⓪）：本处**不做** `layer` 分流——两处各有一份层判据会漂；
      //   对 plan / audit 层 lane 调用门时它返回 `{ok:true, enabled:false}`，本处据此零事件零写入。
      //   `enabled:false`（存量批 / 无关批）同样零事件零写入（C-IG-5 零感知）。
      const ownsVerdict = gates.checkOwnsDispatchGate(sessionId, batchId, batch, lane, currentSpecShaOf(batch));
      if (!ownsVerdict.ok) {
        batch.events.push(newEvent(EVT.EVT_GATE_OWNS_BLOCKED, {
          lane,
          code: ownsVerdict.code,
          problems: ownsVerdict.problems ?? [],
          reportOnly: ownsVerdict.reportOnly ?? [],
          waived: ownsVerdict.waived ?? [],
          duplicateOwners: ownsVerdict.duplicateOwners ?? [],
          deadWaiver: ownsVerdict.deadWaiver ?? [],
          staleSource: ownsVerdict.staleSource === true,
        }));
        batch.updatedAt = new Date().toISOString();
        commitBatch(sessionId, batchId, batch);
        throw new Error(ownsVerdict.code + (ownsVerdict.problems?.length ? ': ' + ownsVerdict.problems.join('；') : ''));
      }
      if (exempt != null) {
        exemptGrant = normalizeExemptPayload(exempt);
      }
    }
    if (to === 'review') {
      const nh = gates.checkNeedHumanGate(sessionId, batchId, batch, lane, null);
      collect('escape', nh);
      emitContractMissing(nh);
      if (nh.declared) batch.events.push(newEvent(EVT.EVT_LANE_NEEDHUMAN, { lane, path: nh.path }));
    }

    if (to === 'merged') {
      runMergedGateChain(batch, { sessionId, batchId, lane, note, collect, emitContractMissing, checkpointPrimitives: CHECKPOINT_PRIMITIVES });
    }

    if (schema.isMemberTerminal(to)) {
      batch = laneProgressClear(batch, lane);
      batch = laneExemptClear(batch, lane);
    }
    batch.lanes[lane] = to;
    if (to === 'running' && typeof owner === 'string' && owner.length > 0) {
      const wp = Array.isArray(batch.wavePlan) ? batch.wavePlan : [];
      for (let wi = 0; wi < wp.length; wi++) {
        const tasks = wp[wi]?.tasks;
        if (!Array.isArray(tasks)) continue;
        const ti = tasks.findIndex((x) => x && x.id === lane);
        if (ti < 0) continue;
        if (typeof tasks[ti].owner === 'string' && tasks[ti].owner.length > 0) break;
        batch.wavePlan = wp.map((w, i) => (i !== wi ? w : {
          ...w,
          tasks: w.tasks.map((t, j) => (j !== ti ? t : { ...t, owner })),
        }));
        batch.events.push(newEvent(EVT.EVT_TASK_OWNER_ASSIGNED, { lane, owner, from }));
        break;
      }
    }

    batch = applyLaneExemptOnDispatch(batch, { lane, from, to, exemptGrant });

    appendGatePayloadEvents(newEvent, batch, gatePayloads, lane);

    batch.events.push(newEvent(EVT.EVT_MEMBER_SETTLED, { lane, from, to, note: note ?? null }));
    let escalated = false;
    if (to === 'failed' && batch.phase === 'running') {
      const streak = countConsecutiveFailedSettles(batch.events);
      if (streak >= 3) {
        const bv = machine.applyBatchTransition('running', 'paused', { rules: ratchet });
        if (bv.ok) {
          escalatePausedWrite(batch, {
            reason: 'failed-escalate',
            eventType: EVT.EVT_BATCH_FAILED_ESCALATE,
            fields: { lane, count: streak },
          });
          escalated = true;
        }
      }
    }
    batch.updatedAt = new Date().toISOString();
    commitBatch(sessionId, batchId, batch);
    emitStateChange({ type: 'member.settled', sessionId, batchId, lane, from, to, note: note ?? null });
    if (escalated) {
      emitStateChange({ type: 'batch.phase', sessionId, batchId, from: 'running', to: 'paused', reason: 'failed-escalate' });
    }
    return batch;
  }

  return { setMember };
}
