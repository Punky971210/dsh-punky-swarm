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

// 清债补锁（2026-09-16 评审回执）：
//   SC-1（P-C）套件一致性（**全量**，2026-09-16 批 `suite-registry-20260916` 升级）：只读清单是执行型清单子集；
//        成员 deny **由注册表 `SUITE_TOOLS.filter(memberDeny)` 派生**（13 项，导出名/内容/顺序逐字不变、不含 mcp__*）；
//        模式门覆盖集同源派生（9 项，含本批新补 5 件）。原「modeGate 覆盖 = 写面全集」的缺口 N3 由本批注册表收口。
//   SC-2（N2/H3）`dispatch.gate` **真热更**：同一套工具面，仅切换热更快照即从 warn 变 enforce（无需重建 tools）。
//   SC-3（N5）派发失败后**无残留句柄**（否则绑定缺口观测会报幽灵 `token-ttl-expired`）。
//   SC-4（注册表批）**实现面双向一致**：静态声明面（`lib/tools/*.js` 内 `assertModeActive` / `assertMemberActionTierC`
//        调用点）＝ 行为面（非白名单模式 + 最小合法入参 ⇒ `GATE_MODE_INACTIVE`）＝ 注册表 `modeGate` 集。
//   注：DR-5（provider 缺配 ⇒ 降级仅发句柄）已由 engine-dispatch.test.js 的 T3 覆盖，不重复。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTools } from '../lib/tools/register.js';
// 【M1】宿主工具口径**单点**：测试侧不再手写第二份名单（第二份 = 漂移源）。
import { HOST_PROVIDED_TOOLS, CONDITIONAL_REGISTRATION, HOST_CONTINUATION_SUBSET } from '../lib/governance/host-tools.js';
import { createStore } from '../lib/state/store.js';
import { EXEC_TOOLS } from '../lib/tools/core.js';
import { SHELL_TOOLS } from '../lib/tools/readonly.js';
import { SUITE_DENY_TOOLS, MODE_GATED_TOOLS } from '../lib/engine/dispatch.js';
import { SUITE_TOOLS } from '../lib/engine/suite.js';
import { pendingHandles, __resetLaneHandles } from '../lib/bridge/lane-handle.js';
import { threeTierTasks, seedArtifacts, assessC } from './helpers/gate-fixture.mjs';
import { withDefaultTeam } from './helpers/skill-paths.mjs';

// 【P1 同步】`team` 现为必填且必须解析到资产 ⇒ 本套件建批统一补 software-team。

const SID = 'sess-sc';

// ── SC-1 套件一致性（全量，批 `suite-registry-20260916`） ──────────────────────
// 断言的**事实源是注册表**（`lib/engine/suite.js` 的 `SUITE_TOOLS`），不是人肉清单：
//   · deny：表内 `memberDeny` 派生集 ≡ `dispatch.js` 再导出 ≡ 冻结现值（**18 项**；
//     【2026-11-10 变更登记 · 批 `punky-gate-fix` / QA-02】`lane_worktree_merge` 由 `memberDeny:false` 改 `true`
//     ⇒ 冻结现值 **17 → 18 项**（关闭「成员自合并 worktree、绕过 `member_settle` Tier3」的旁路）。此项为**插入**、
//     既有 17 项相对顺序逐字不变。2026-09-27 三项放开后的 17 项基线；
//     批 `suite-registry-20260916` 时为 **14 项** = 既有 13 项**相对顺序逐字不变**
//     ——P3a control lane 的 `batch_control` 紧跟 `batch_phase` 之后插入（相位工具相邻，见下方 LEGACY 注释））、不含 `mcp__*`；
//   · 模式门：表内 `modeGate` 派生集 ≡ `dispatch.js` 再导出 ≡ 冻结现值（**11 项**，2026-09-27 三项放开后；
//     批 `suite-registry-20260916` 时为 **10 项** = 既有 9 项 + P3a `batch_control`）、不含 `mcp__*`。
// 实现面（调用点 / 行为）与注册表的**双向**比对落 SC-4 —— 本用例只负责「表 ↔ 导出」这一侧。
// 冻结序列（**项与项之间的相对顺序是本用例真正锁的东西**；新项只允许**插入**、不得重排）：
// 【2026-09-27 变更登记】`gate_status` / `artifact_types` / `asset_claim` 三者从 deny 面移出（用户裁「三项全放」）：
//   前两者依据「**均不在模式门**、只读、不触治理状态」直接放开；`asset_claim` 依据「agent-team 成员**认领任务
//   刚需**」放开，并**同时撤其模式门**（`modeGate:false`）以守住不变量「**modeGate ⊆ memberDeny**」
//   （工具一旦受模式门就必须 deny 成员，否则未启模式时会写出脏数据）⇒ 本序列由 13 项 → **10 项**。
const LEGACY_DENY = [
  'assign_check', 'wave_plan', 'member_set_status', 'member_settle', 'batch_phase',
  'lane_dispatch', 'lane_claim', 'lane_release',
  'subagent', 'subagent_fork',
];
// 现值 = 旧序列前 5 项 + P3a 追加的 `batch_control`（紧跟 `batch_phase`，相位工具相邻）+ 旧序列剩余 5 项
//   （2026-09-27 三项放开后；批时剩余 8 项）。
// 【task-22 变更登记】P1 `handoff_submit` **不入 deny**（改归 `comms` 族 / 成员面）⇒ 本序列回到 **14 项**，
//   与 `task-21` 的临时 15 项相比：**旧 13 项相对顺序零变化**，变更显式登记于本注释 + `suite.js` 表条目注释。
const BATCH_CONTROL_INSERT_AT = 5;
const FROZEN_DENY = [
  ...LEGACY_DENY.slice(0, BATCH_CONTROL_INSERT_AT),
  'batch_control',
  ...LEGACY_DENY.slice(BATCH_CONTROL_INSERT_AT),
  // 【2026-11-10 · 批 `punky-gate-fix` / QA-02】`lane_worktree_merge` 入 deny：成员自合并 worktree 会绕过
  //   `member_settle` 的 Tier3 前置（并在成功后 `worktree.remove --force` 抹掉审计现场）⇒ 属治理/派发面，
  //   与 `lane_worktree_create` 的「成员可建」口径不同（建 = 生产动作，合并 = 收口动作，须 Leader 侧）。
  'lane_worktree_merge',
  // N1-R4-1c：图变更写入口 ⇒ 成员不得改图（与 batch_control 同为人工/治理面）
  'batch_tasks_add',
  // N1-R4-2：池内任务**加边**（图变更写入口 #2）⇒ 同上（成员不得改图）
  'task_update',
  // S2（2026-09-22 · one-shot 化）：宿主连续控制族 ⇒ 成员整体 deny（一次性执行器无可唤/续聊/等待/打断对象）
  // ⚠ 2026-09-24 用户裁决（S-3）：`send_message` **已从 deny 面移出** —— 放开「唤 Lead」（Lead 是 durable
  //   的，且正是 worker 要通知的对象；S2 原判据「无唤醒对象」对其**不成立**）；本条不再列入。
  // 【M1】以下 4 件改为从**单点派生**（`HOST_CONTINUATION_SUBSET` = HOST_PROVIDED_TOOLS 的过滤子集，
  //   顺序 = interrupt_agent / list_agents / wait_agent / spawn_teammate，与原字面量**逐字同序**）。
  //   原有两条保留理由已随名单一起下沉到 `lib/governance/host-tools.js` 的注释（wait_agent 保留、
  //   AG-20 席位拉起面），此处不再手写第二份名单。
  ...HOST_CONTINUATION_SUBSET,
  // 【批 `infra-guards` · lane `guard-impl`】`owns_coverage` 入 deny：题二覆盖守卫的台账是「规格
  //   `created[]` 有没有人承接」的**证据面**，被判定的恰是 exec 成员 ⇒ 不得由成员改写自己的证据面
  //   （与 `batch_tasks_add` / `task_update` 的图变更口径同向）。追加在**末尾**，既有 18 项相对顺序逐字不变。
  'owns_coverage',
  // 【批 `punky-engine-pure-spec` · W-3】`suite_selfcheck` 入 deny：F-1 宿主内自检工具的定位由
  //   plan §S-6.5 钉死为 `{modeGate:false, memberDeny:true, write:false}`（成员不得自行跑「宿主内
  //   工具面自检」并据此自证绿——那恰是交付面的证据，归 Leader/审计）。`memberDeny:true` ⇒ 必进 deny 表。
  //   追加在**末尾**，既有 19 项相对顺序逐字不变。
  'suite_selfcheck',
];
/** P3a 之后新增的 deny 项（用于「旧 13 项相对顺序逐字不变」的过滤判据）。 */
const POST_LEGACY_DENY_ADDED = ['batch_control', 'batch_tasks_add', 'task_update', 'lane_worktree_merge', 'interrupt_agent', 'list_agents', 'wait_agent', 'spawn_teammate', 'owns_coverage', 'suite_selfcheck'];
const FROZEN_MODE_GATED = [
  'assign_check', 'wave_plan', 'member_set_status', 'member_settle', 'batch_phase',
  'lane_dispatch', 'lane_claim', 'lane_release',
  // 【P3a control lane 追加】人工干预面同样受模式门（非生效模式零治理写入）
  'batch_control',
  // 【task-22 变更登记】P1 `handoff_submit` **不入模式门**（归 `comms` 族：交接是生产者的动作，
  //   须成员可调用 ⇒ 不落 `assertModeActive`）；【N1-R4-1c】+`batch_tasks_add`、【N1-R4-2】+`task_update`
  //   （两件均为图变更写入口）；【2026-09-27 三项全放】`asset_claim` **撤门**（成员放开的前置条件，
  //   见 `LEGACY_DENY` 上方变更登记）⇒ 现为 **11 项**。
  'batch_tasks_add',
  'task_update',
];
// 本批（`suite-registry-20260916`）新补的模式门 5 件：原实现面无覆盖（`assign_check` 文档表误标 ✅）。
// 【2026-09-27】`asset_claim` 已撤模式门（成员放开）⇒ 本名单由 5 件减为 4 件。
const NEW_MODE_GATED = ['batch_phase', 'lane_claim', 'lane_release', 'assign_check'];
const sortedUnique = (xs) => [...new Set(xs)].sort();

test('SC-1 套件一致性（全量）：deny ≡ 注册表派生（' + FROZEN_DENY.length + ' 项，冻结序列项序逐字不变）；modeGate 覆盖集 ≡ 注册表派生（11 项，含新补 4 件 + P3a batch_control + R4 两件图写入口）；均不含 mcp__*', () => {
  // ① 只读清单与执行型清单同源（原断言保留）
  const leakedShell = SHELL_TOOLS.filter((t) => !EXEC_TOOLS.includes(t));
  assert.deepEqual(leakedShell, [], '只读判定只作用于 shell 类工具，二者必须同源');
  // ② 注册表单点：name 唯一 + 五字段闭集 + 条目冻结（防「表被顺手扩面」而两面口径悄悄漂移）
  assert.deepEqual(sortedUnique(SUITE_TOOLS.map((t) => t.name)), SUITE_TOOLS.map((t) => t.name).sort(),
    'name 是唯一键（表内不得重名）');
  for (const t of SUITE_TOOLS) {
    assert.deepEqual(Object.keys(t).sort(), ['kind', 'memberDeny', 'modeGate', 'name', 'write'], t.name + '：字段闭集（五字段）');
    assert.equal(typeof t.modeGate, 'boolean', t.name + '：modeGate 须为布尔');
    assert.equal(typeof t.memberDeny, 'boolean', t.name + '：memberDeny 须为布尔');
    assert.ok(Object.isFrozen(t), t.name + '：表条目须冻结');
  }
  // ③ deny 面：注册表派生 ≡ 再导出 ≡ 现值（**前 10 项**顺序逐字不变 + P3a 追加项）
  const derivedDeny = SUITE_TOOLS.filter((t) => t.memberDeny).map((t) => t.name);
  assert.deepEqual([...SUITE_DENY_TOOLS], FROZEN_DENY, '成员 deny 必须是精确集合（' + FROZEN_DENY.length + ' 项：冻结前缀 10 项相对顺序不变 + P3a batch_control + R4 两件图写入口 batch_tasks_add/task_update + QA-02 lane_worktree_merge + S2 宿主连续控制族 3 件（send_message 已放开）+ AG-20 spawn_teammate 1 件 + infra-guards owns_coverage 1 件 + punky-engine-pure-spec suite_selfcheck 1 件；task-22 后 handoff_submit 不入 deny；2026-09-27 三项全放后 gate_status/artifact_types/asset_claim 均已移出）');
  assert.deepEqual([...SUITE_DENY_TOOLS].filter((n) => !POST_LEGACY_DENY_ADDED.includes(n)), LEGACY_DENY,
    '去掉 P3a 之后追加的项后必须**逐字等于** `LEGACY_DENY`（2026-09-27 三项放开后为 10 项）序列（新项只允许追加，不得重排/删项）');
  assert.equal([...SUITE_DENY_TOOLS].indexOf('batch_control'), BATCH_CONTROL_INSERT_AT,
    'P3a 新项落位 = 紧跟 batch_phase（相位工具相邻；落位是断言面，防静默挪位）');
  assert.deepEqual([...SUITE_DENY_TOOLS], derivedDeny, 'deny 必须由注册表派生（表 → 导出单向同源，不退回字面量）');
  assert.ok(Object.isFrozen(SUITE_DENY_TOOLS), 'deny 派生结果须冻结（既有不可变契约）');
  assert.deepEqual(SUITE_DENY_TOOLS.filter((t) => t.startsWith('mcp__')), [], 'MCP 等普通工具不得入 deny（用户口径）');
  assert.ok(SUITE_DENY_TOOLS.includes('subagent') && SUITE_DENY_TOOLS.includes('subagent_fork'), '禁成员嵌套派发');
  assert.ok(SUITE_DENY_TOOLS.includes('batch_control'), '人工干预面（batch_control）必须对成员移除');
  // ④ 模式门面：注册表派生 ≡ 再导出 ≡ 现值（11 项，含本批新补 4 件 + P3a batch_control + R4 两件图写入口）
  const derivedGate = SUITE_TOOLS.filter((t) => t.modeGate).map((t) => t.name);
  assert.deepEqual(sortedUnique([...MODE_GATED_TOOLS]), sortedUnique(FROZEN_MODE_GATED), '模式门覆盖集 = 11 项现值（task-22 后 handoff_submit 不入模式门；2026-09-27 三项全放后 asset_claim 撤门）');
  assert.deepEqual(sortedUnique([...MODE_GATED_TOOLS]), sortedUnique(derivedGate), 'modeGate 覆盖集必须由注册表派生');
  assert.ok(Object.isFrozen(MODE_GATED_TOOLS), 'MODE_GATED_TOOLS 派生结果须冻结');
  for (const n of NEW_MODE_GATED) {
    assert.ok(MODE_GATED_TOOLS.includes(n), '本批新补的模式门工具缺（非生效模式会假放行）：' + n);
  }
  assert.ok(MODE_GATED_TOOLS.includes('batch_control'), 'P3a 干预面须受模式门（非生效模式零治理写入）');
  assert.deepEqual(MODE_GATED_TOOLS.filter((t) => t.startsWith('mcp__')), [], 'mcp__* 不入模式门');
  // ⑤ 两面关系：模式门覆盖集 ⊆ deny 集（模式门工具均属套件写面）
  assert.deepEqual(MODE_GATED_TOOLS.filter((n) => !SUITE_DENY_TOOLS.includes(n)), [],
    '模式门覆盖集必须落在 deny 集内（两面同源于一张表）');
  // ⑥ 【2026-09-27 三项全放】`asset_claim` 两面皆出：成员可调用（∉ deny）**且**不再落模式门（∉ modeGate）
  //   —— 两半是同一件事（不变量 `modeGate ⊆ memberDeny` 要求放开成员面必须先撤模式门），故并检。
  assert.equal(SUITE_DENY_TOOLS.includes('asset_claim'), false, 'asset_claim 已放开成员面 ⇒ 不得入 deny 集');
  assert.equal(MODE_GATED_TOOLS.includes('asset_claim'), false, 'asset_claim 撤模式门是放开成员面的前置 ⇒ 不得入 modeGate 集');
});

// ── SC-2 派发留痕门接线 ─────────────────────────────────────────────────────
// `config.dispatch.gate` 键已删（零行为开关：只改留痕文案、从不改变判定）。本用例保留其**接线断言**
//   （同一 guard / 同一 tools 实例、拒绝面为空、留痕必发），并证明写该键不再影响任何判定。
test('SC-2 C 档无句柄派发：guard 已接线且只留痕不拦（gate 档位键已删，写它也无效）', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-sc2-'));
  const store = createStore(root);
  const warns = [];
  const ctx = {
    // 【2026-10-31 S3 复修 · 夹具不真实（A 类）】原 `guard: (fn) => { ctx.__guard = fn }` 是覆盖式捕获 ⇒
    //   只留最后注册的守卫（生产序：难度门禁 → 溯源守卫），本用例的 `subagent` 探针因此由**溯源守卫**应答。
    //   改为**累积捕获**，并在 createTools 之后合成「跑全部 guard 取首个拒绝串」（宿主 dsh-tools `guardReason` 语义）。
    //   断言一字未改（仍用 `ctx.__guard(exec(...))`）。
    tools: { register: () => {}, guard: (fn) => { (ctx.__guards ??= []).push(fn); return () => {}; } },
    logger: { warn: (m) => warns.push(String(m)), info: () => {}, error: () => {} },
  };
  // 热更快照 = 可变对象引用（readConfig 每次调用读它的当前值）
  const live = { dispatch: { provider: 'spawn' } };
  const { tools } = createTools(ctx, { store, root, config: {}, readConfig: () => live });
  ctx.__guard = (execution) => {
    for (const g of ctx.__guards ?? []) {
      const reason = g(execution);
      if (reason !== undefined) return reason;
    }
    return undefined;
  };
  const by = withDefaultTeam(Object.fromEntries(tools.map((t) => [t.name, t])));
  assessC(store, SID, { rationale: 'fixture：模式门/G1 前置评估（三层批 ⇒ C 档）' });
  const exec = (name) => ({ name, arguments: { prompt: 'no-handle' }, agent: { session: { id: SID } } });

  // ① 缺省 warn：C 档无句柄派发只留痕不拦
  assert.equal(ctx.__guard(exec('subagent')), undefined, 'warn 模式不得拦');
  assert.ok(warns.some((w) => /dispatch without valid lane handle/.test(w)), '必须留痕');

  // ② 热更快照里写 gate 也不改变判定（该键已不被读 ⇒ 无可切换的档位）
  live.dispatch.gate = 'enforce';
  assert.equal(ctx.__guard(exec('subagent')), undefined, '写 `dispatch.gate` 不再影响判定（键已删）');
  assert.ok(warns.some((w) => /dispatch without valid lane handle/.test(w)), '留痕照旧（非静默放行）');
  void by;
});

// ── SC-3 失败路径无残留句柄（N5） ───────────────────────────────────────────
// K3（2026-09-21）改判：回滚目标由 `review` 改 `failed`（返工边 `review→running` 已去除 ⇒ 回滚到 review 会卡在非终态且重派必被拒）。
test('SC-3 派发失败 ⇒ lane 置 failed 且**无残留句柄**（无幽灵 token-ttl-expired）', async () => {
  __resetLaneHandles();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-sc3-'));
  const store = createStore(root);
  const ctx = {
    tools: { register: () => {}, guard: () => () => {} },
    logger: { warn: () => {}, info: () => {}, error: () => {} },
    subagents: { start: async () => { throw new Error('spawn boom'); } },
  };
  const { tools } = createTools(ctx, { store, root, config: { dispatch: { provider: 'spawn' } } });
  const by = withDefaultTeam(Object.fromEntries(tools.map((t) => [t.name, t])));
  const exec = { agent: { session: { id: SID } } };
  assessC(store, SID, { rationale: 'fixture：三层批建批前置评估（多线并行 ⇒ C 档）' });
  await by.wave_plan.execute({ batchId: 'b-sc3', tasks: threeTierTasks(['e1'], { auditId: 'a1' }), assembly: { auditLane: 'a1' } }, exec);
  await by.batch_phase.execute({ batchId: 'b-sc3', phase: 'running' }, exec);
  seedArtifacts(root, SID, 'b-sc3', ['e1'], { planProduct: 'plan/spec.md' });

  await assert.rejects(() => by.lane_dispatch.execute({ batchId: 'b-sc3', lane: 'e1' }, exec), /GATE_DISPATCH_FAILED/);
  assert.equal(store.readBatch(SID, 'b-sc3').lanes.e1, 'failed', 'K3：派发失败即终态（不得停在 running，亦不得停在非终态 review）');
  const residual = pendingHandles().filter((h) => h.batchId === 'b-sc3' && h.lane === 'e1');
  assert.deepEqual(residual, [], '失败路径必须作废已发句柄（否则心跳报幽灵 token-ttl-expired）');
  __resetLaneHandles();
});

// ── SC-4 注册表 ↔ 实现面 双向一致（批 `suite-registry-20260916`） ──────────────
// 「实现面」取**两份独立证据**（同源于注册表会假绿，故不用人肉清单、也不只读常量）：
//   ① 静态声明面：`lib/tools/*.js` 每个 `toolSpec({...})` 块内是否真的落模式门——
//      （【批 `punky-engine-pure-spec`】块标记随产出形态从 `defineTool({` 改为 `toolSpec({`，见 M-12）
//      `assertModeActive(`（首行直调）或经 `assertMemberActionTierC(` 链式覆盖（后者内部首行即调前者）；
//   ② 行为面：`config.modes.gate = ['punky-preset']` + 会话 preset = `standard`（非白名单）下，
//      用**最小合法入参**（由工具自身 `parameters` schema 派生）逐件调用 ⇒ 必须拒 `GATE_MODE_INACTIVE`，
//      且治理状态**零写入**（零介入面口径）。
// 两侧集合都必须与注册表 `modeGate` 派生集**双向相等**：多一处 = 表漏登、少一处 = 假覆盖。
const TOOLS_DIR = new URL('../lib/tools/', import.meta.url);
// 注释剥离：防「注释里提到过 assertModeActive」被误判成实现面覆盖。
// 【P1 同步 · 扫描器修正】原实现用正则 `/\*[\s\S]*?\*\//g` —— **注释正文里的 glob 片段会破坏配对**：
//   `lib/tools/core.js` 的文档注释中含 `presets/*`（无同行的 `*/`）⇒ 该 `/*` 会去与**后面**某个 `*/` 配成一对，
//   造成"从注释里某处起，一直吞掉大段真实代码"（实测：core.js 的 14 个 `defineTool({` 块被吞到 4 个 ⇒
//   静态声明面只剩 1 件工具 ⇒ 误判"少一处=假覆盖"）。判据未变（仍要求块内出现模式门标记），只是把扫描器
//   改成**状态机版**（识别字符串与注释边界），使「注释里提到」仍被正确排除、真实代码不再被误吞。
function stripComments(src) {
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i += 1; out += '\n'; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i += 1; i += 1; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      out += c;
      for (i += 1; i < src.length; i += 1) {
        out += src[i];
        if (src[i] === '\\') { i += 1; out += src[i] ?? ''; continue; }
        if (src[i] === q) break;
      }
      continue;
    }
    out += c;
  }
  return out;
}
/** 静态声明面：逐文件切 `toolSpec({` 块 → 取块内首个 `name: "…"` → 看块内有无模式门标记。
 *  【批 `punky-engine-pure-spec` · plan M-12 改写】来源标记从 `defineTool({` 换成 `toolSpec({`：
 *    e1 之后 12 个工具文件只产纯 spec（`tools/spec.js#toolSpec` 身份函数），`defineTool(` 在 `lib/tools/**`
 *    内出现 0 次 ⇒ 旧切片会切出空集（实测 actual=[]）。`toolSpec(` 是本批**唯一**的工具定义块标记
 *    （`spec.js` 内的 `export function toolSpec(spec)` 不带 `({` 字面量，不参与切片）⇒ 切片粒度与原判据等价。 */
function staticModeGateDecls(dir) {
  const found = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = stripComments(fs.readFileSync(new URL(f, dir), 'utf8'));
    for (const chunk of src.split('toolSpec({').slice(1)) { // 每块 = 一件工具定义（下一 toolSpec 之前）
      const m = /name:\s*["']([A-Za-z_][\w]*)["']/.exec(chunk);
      if (!m) continue;
      if (/assertModeActive\(|assertMemberActionTierC\(/.test(chunk)) found.push(m[1]);
    }
  }
  return found;
}
/** 最小合法入参：只填作者面标了 `required:true` 的槽（模式门先于参数/状态校验，故取值本身不参与判定）。
 *  【批 `punky-engine-pure-spec` · plan M-13 改写】必填不再读宿主编译后的 `parameters.required` 数组
 *  （现已不存在），改为读作者面 per-property `required === true` 旗标；取值仍按 `type`/`enum`。 */
function minArgs(def) {
  const spec = def.parameters ?? {};
  const out = {};
  for (const [k, p] of Object.entries(spec)) {
    if (!p || p.required !== true) continue;
    if (Array.isArray(p.enum) && p.enum.length) out[k] = p.enum[0];
    else if (p.type === 'string') out[k] = 'probe';
    else if (p.type === 'integer' || p.type === 'number') out[k] = 1;
    else if (p.type === 'boolean') out[k] = true;
    else if (p.type === 'array') out[k] = [];
    else if (p.type === 'object') out[k] = {};
  }
  return out;
}

test('SC-4 实现面一致：静态声明面 = 行为面 = 注册表 modeGate 集（双向，含新补 4 件真生效）', async () => {
  const derivedGate = sortedUnique(SUITE_TOOLS.filter((t) => t.modeGate).map((t) => t.name));
  // ① 静态声明面 ↔ 注册表（双向）
  assert.deepEqual(sortedUnique(staticModeGateDecls(TOOLS_DIR)), derivedGate,
    '实现面落模式门的工具必须与注册表 modeGate 集双向相等（多一处=表漏登；少一处=假覆盖）');
  // ② 装配面：注册的工具必须全部登记进表；表内未注册者只允许「非默认注册」三件
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-sc4-'));
  const store = createStore(root);
  const config = { modes: { gate: ['punky-preset'] } };
  const ctx = {
    tools: { register: () => {}, guard: () => () => {} },
    logger: { warn: () => {}, info: () => {}, error: () => {} },
  };
  // 【task-22】P1 交接两工具已改**常驻注册**（「工具是机制、门是策略」）⇒ 本用例**无需再择入 env**。
  //   注意 `handoff_submit` 的 `modeGate:false`（`comms` 族）⇒ 它**不在** ③ 的 `derivedGate` 名单内；
  //   其「成员可调、不落模式门」的行为面证据落在 ④ 反向抽样。
  const { tools } = createTools(ctx, { store, root, config, readConfig: () => config });
  const byName = withDefaultTeam(Object.fromEntries(tools.map((t) => [t.name, t])));
  // 【AG-20】`spawn_teammate`（官方 Agent Team 席位拉起面）同属**宿主注册、非引擎注册**的未注册面
  //   —— 由 `dsh-experimental-tool-agent-team` 层注册；未启用该层的 profile 下不在引擎注册面，
  //   条目保留 + dispatch 容错自愈兜底（与 `wait_agent` 同一处置口径）。
  // 【M1】取值来源改为**单点**（`lib/governance/host-tools.js`），**顺序逐字保持**原字面量顺序：
  //   原顺序 = [subagent, subagent_fork, log_export, send_message, interrupt_agent, list_agents, wait_agent, spawn_teammate]
  //   ⇒ 头 2 件 + 条件注册件 + 其余尾部（`assert.deepEqual` 比对的是数组，顺序必须一致）。
  //   ⚠ 断言意图逐字不变（仍是「表内未注册的只允许这 8 件」），只是不再手写第二份名单。
  const NOT_REGISTERED_BY_DEFAULT = [
    HOST_PROVIDED_TOOLS[0], HOST_PROVIDED_TOOLS[1], CONDITIONAL_REGISTRATION[0],
    ...HOST_PROVIDED_TOOLS.slice(2),
  ]; // 宿主派发工具 + 宿主连续控制族（S2）+ AG-20 席位拉起面 + 可选能力组（logs）
  assert.deepEqual(SUITE_TOOLS.map((t) => t.name).filter((n) => !byName[n]), NOT_REGISTERED_BY_DEFAULT,
    '表内未注册的只允许非默认注册三件（其余必须真实注册）');
  assert.deepEqual(tools.map((t) => t.name).filter((n) => !SUITE_TOOLS.some((t) => t.name === n)), [],
    '注册的工具必须全部登记进注册表（单点表不得漏登）');
  // ③ 行为面：非白名单模式 + 最小合法入参 ⇒ 逐件命中模式门，且零治理写入
  const exec = { agent: { session: { id: 's-standard', header: { agentPreset: 'standard' } } } };
  const govBefore = store.readGovernance('s-standard') ?? null;
  const hit = [];
  for (const n of derivedGate) {
    await assert.rejects(() => byName[n].execute(minArgs(byName[n]), exec),
      (e) => /GATE_MODE_INACTIVE/.test(e.message), n + '：非生效模式下必须被模式门拒（先于参数/状态校验）');
    hit.push(n);
  }
  assert.deepEqual(sortedUnique(hit), derivedGate, '行为面命中集合必须与注册表 modeGate 集双向相等');
  assert.deepEqual(store.readGovernance('s-standard') ?? null, govBefore, '非生效模式必须零治理写入（不计数、不留痕）');
  // ④ 反向抽样：表内 modeGate:false 的工具不得误报模式门（防「门面铺得过宽」）。
  //   【task-22 补入】`handoff_submit`（`comms` 族 / 成员面 / modeGate:false）——本项即「成员可调、
  //   不落模式门」的**行为面证据**：非生效模式下它不得抛 `GATE_MODE_INACTIVE`（业务侧报错不算违规）。
  //   【2026-09-27 补入】`asset_claim`（三项全放 / 撤模式门）——同属该证据面：非生效模式下亦**不得**因模式门被拒
  //   （最小入参走到业务校验：批次不存在 ⇒ 业务错，不算违规）。
  for (const n of ['batch_status', 'artifact_types', 'gate_status', 'asset_claim', 'handoff_submit']) {
    assert.ok(byName[n], n + ' 应真实注册（常驻注册：交接两工具不再随 env 出现/消失）');
    let msg = '';
    try { await byName[n].execute(minArgs(byName[n]), exec); } catch (e) { msg = String(e.message); }
    assert.ok(!/GATE_MODE_INACTIVE/.test(msg), n + ' 未登记模式门，不得误报 GATE_MODE_INACTIVE');
  }
  // ⑤ 【task-22】成员面成员性：两件交接工具**不入** deny 集（成员可调用），且不入模式门集
  assert.equal(SUITE_DENY_TOOLS.includes('handoff_submit'), false, 'handoff_submit 为成员面 ⇒ 不得入 deny 集');
  assert.equal(MODE_GATED_TOOLS.includes('handoff_submit'), false, 'handoff_submit 归 comms 族 ⇒ 不得入模式门集');
  assert.equal(SUITE_DENY_TOOLS.includes('handoff_view'), false, 'handoff_view 为只读面 ⇒ 不得入 deny 集');
  fs.rmSync(root, { recursive: true, force: true });
});

// ── T-10（2026-10-08 · 批 `engine-techdebt-cleanup-20261008`）可达反例（AC-G4-3）──────────────
// 口径：**测试内注入** 1 条合成工具（不改仓库、不改冻结源），跑**双读数**：
//   读数①「改前」（旧形态 = 硬编码字面量总数）⇒ 须 ≥2 站点变红；
//   读数②「改后」（新形态 = 派生/结构不变式，无字面量）⇒ 须 0 站点变红。
test('T-10 可达反例：注入 1 条合成工具 ⇒ 旧字面量形态 ≥2 站点变红、新派生形态 0 站点变红', () => {
  // 合成条目带 memberDeny + modeGate ⇒ 同时扰动 总数/deny/modeGate 三个面（否则只动 1 站、无法证 ≥2）
  const SYNTHETIC = { name: '__t10_synthetic_probe__', kind: 'read', modeGate: true, memberDeny: true, write: false };
  const synthetic = [...SUITE_TOOLS, SYNTHETIC];
  const synNames = synthetic.map((t) => t.name);
  const synDeny = synthetic.filter((t) => t.memberDeny).map((t) => t.name);
  const synGate = synthetic.filter((t) => t.modeGate).map((t) => t.name);

  // ── 读数①：旧形态（本批已删的硬编码字面量）逐站点判定 ──
  const OLD = [
    ['SUITE_TOOLS.length === 38', synthetic.length === 38],
    ['SUITE_DENY_TOOLS.length === 17', synDeny.length === 17],
    ['MODE_GATED_TOOLS.length === 11', synGate.length === 11],
  ];
  const oldRed = OLD.filter(([, pass]) => !pass).map(([n]) => n);
  assert.ok(oldRed.length >= 2,
    '读数①：旧字面量形态须 ≥2 站点变红（实测 ' + oldRed.length + '）：' + oldRed.join(' / '));

  // ── 读数②：新形态（派生/结构不变式；跨**独立来源**核对 —— 冻结清单 vs 注入后派生集，非自比）逐站点判定 ──
  const NEW = [
    ['name 唯一（与 SC-1 同款判据）', JSON.stringify(sortedUnique(synNames)) === JSON.stringify([...synNames].sort())],
    ['冻结 deny 集 ⊆ 注入后派生 deny 集', FROZEN_DENY.every((n) => synDeny.includes(n))],
    ['冻结 modeGate 集 ⊆ 注入后派生 modeGate 集', FROZEN_MODE_GATED.every((n) => synGate.includes(n))],
    ['不变量 modeGate ⊆ memberDeny', synGate.every((n) => synDeny.includes(n))],
  ];
  const newRed = NEW.filter(([, pass]) => !pass).map(([n]) => n);
  assert.equal(newRed.length, 0,
    '读数②：新派生形态须 0 站点变红（实测 ' + newRed.length + '）：' + newRed.join(' / '));

  console.log('[T-10 可达反例] 读数①旧形态变红站点 = ' + oldRed.length + '（' + oldRed.join(' / ')
    + '）／读数②新形态变红站点 = ' + newRed.length);
});
