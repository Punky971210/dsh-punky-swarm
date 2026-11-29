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

// e3-red-tests（批次 watch-state-surface-r2）——状态面扩面的 **RED 判据**（先于修复落地，当前必须失败）。
//
// 依据：plan/surface-design.md §1 状态域与扫描准入 / §2 判据分派表 / §3 档位分层 / §4 盲跑判据 /
//       §6.1 D6 悬挂成员可见性 + plan/spec.md 验收 B1-B8、C1-C4。
//
// 方法学（红线，不可放宽）：
//   · 判定逻辑**一律由被测代码给出**：本文件只驱动真实导出
//     （createStore / createLaneHeartbeat(...).longrunStatus + tick / createHeartbeatTools /
//      createLongrunTools / createTools → batch_status）；不重写、不 mock、不近似任何判据。
//   · 直写批次 JSON 只用于**铺设状态与时间锚点**（既有 test/watch-heartbeat.test.js W6c 先例），
//     不写入任何判定结果；所有 reason/candidate/state 均由被测函数在断言点实时计算。
//   · 临时根只用 os.tmpdir()；真实批次状态根 ~/.dsh/punky-preset/sessions/** 全程**只读**
//     （R12 的真实样本仅按字节复制进临时根，探针只作用于临时根 ⇒ 零污染）。
//   · 每条用例都配「应当被拒 / 应当不产」的反例，避免自证式断言（防假绿）。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/state/store.js';
import * as mailbox from '../lib/comms/mailbox.js';
import {
  createLaneHeartbeat,
  // B1：createHeartbeatTools / createLongrunTools 已随两个工具删除
  isStaleBatch,
  LONGRUN_DEFAULTS,
  LONGRUN_REASON,
  LONGRUN_REASON_EXEMPT_ACTIVE,
} from '../lib/watch/lane-heartbeat.js';
import { createTools } from '../lib/tools/register.js';
import { buildWavePlan } from '../lib/wave-plan.js';

const HOUR = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();
const mkRoot = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const ctx = { tools: { register: () => {} } };

// §3 统计口径表达式（design 逐字）：正常长跑候选数 = count(candidate ∧ state==='running' ∧ exempt == null ∧ !specialTask)
//   任何把 T1x（豁免）/ T3（paused）/ T5（盲跑）/ T6（悬挂）计入 T1 的表达都视为口径错误（验收项 C4）。
const isNormalLongrunCandidate = (v) => v.candidate === true
  && v.state === 'running'
  && (v.exempt ?? null) === null
  && v.specialTask !== true;

// 夹具：经真实 store 写面建批 → 直写镜像铺设 lanes / 事件锚点 / 豁免表（只铺状态与时间）。
function seedBatch({ S, batchId, tasks, decide }) {
  const root = mkRoot('punky-wsr-');
  const store = createStore(root);
  const plan = buildWavePlan({ batchId, tasks });
  store.createBatch(S, { batchId, wavePlan: plan, phase: 'planning' });
  const file = store.batchFile(S, batchId);
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  decide(b);
  fs.writeFileSync(file, JSON.stringify(b, null, 2));
  const engine = (opts = {}) => createLaneHeartbeat({ store, mailbox, root, ...opts });
  return { root, store, S, batchId, engine, exec: { agent: { session: { id: S } } } };
}

// ---- 真实样本定位（只读）：gate-regression-audit / a1-audit-verdict（§6.1 具名验收样本）----
// 注意：isolated-home.preload 会把 USERPROFILE/HOME 重定向到隔离根，故真实 home 必须经 os.userInfo()
//   取（preload 自身即以此方式自检「不许撞真实 home」）；全程只读，不做任何写入。
const REAL_SESSIONS_DIR = (() => {
  try { return path.join(os.userInfo().homedir, '.dsh', 'punky-preset', 'sessions'); } catch { return null; }
})();
function findRealSample() {
  try {
    if (!REAL_SESSIONS_DIR || !fs.existsSync(REAL_SESSIONS_DIR)) return null;
    for (const s of fs.readdirSync(REAL_SESSIONS_DIR)) {
      const f = path.join(REAL_SESSIONS_DIR, s, 'batches', 'gate-regression-audit.json');
      if (fs.existsSync(f)) return f;
    }
  } catch { /* 只读探测失败 → 退回合成等价夹具 */ }
  return null;
}

// 悬挂成员夹具：优先把**真实样本字节**复制进临时根（保真），取其形状兜底；
//   backdateMs 非空时把全部事件 ts 前推，制造「末事件早于 24h」的僵尸批形态（覆盖 §1.2「悬挂视图不受僵尸过滤」）。
function danglingFixture({ backdateMs = null } = {}) {
  const S = 'sess-wsr-dangling';
  const batchId = 'gate-regression-audit';
  const root = mkRoot('punky-wsr-dangling-');
  const store = createStore(root);
  const dir = path.join(root, 'sessions', S, 'batches');
  fs.mkdirSync(dir, { recursive: true });
  const real = findRealSample();
  const b = real
    ? JSON.parse(fs.readFileSync(real, 'utf8'))
    : {
      schema: 3,
      sessionId: S,
      batchId,
      phase: 'aborted',
      lanes: { 'p1-survey-spec': 'merged', 'a1-audit-verdict': 'idle' },
      wavePlan: [],
      events: [{ ts: iso(Date.now() - 2 * HOUR), type: 'batch.phase', from: 'running', to: 'aborted' }],
    };
  const at = Date.now() - (backdateMs ?? 2 * HOUR);
  b.events = (b.events ?? []).map((e) => ({ ...e, ts: iso(at) }));
  if (b.events.length === 0) b.events = [{ ts: iso(at), type: 'batch.phase', from: 'running', to: 'aborted' }];
  b.updatedAt = iso(at);
  fs.writeFileSync(path.join(dir, batchId + '.json'), JSON.stringify(b, null, 2));
  return {
    root, store, S, batchId, real,
    engine: (opts = {}) => createLaneHeartbeat({ store, mailbox, root, ...opts }),
    exec: { agent: { session: { id: S } } },
  };
}

// =====================================================================================
// RS-1 · 状态面扩面（C-2 / D1 / R1 / R2）——非 running 态必须出现在探针输出
//   2026-11-29 **解冻补体**（缺口 GAP-B-08 由本条关闭）：原状 = 段头存活、**无用例体**，理由是
//   `lib/watch/**` 自 2026-11-15 进入「已弃用面 · 冻结中」，冻结条文**明文禁扩测试**。
//   用户 2026-11-29 裁定**部分解冻**（只撤「不扩测试」、只覆盖本段头与 RS-9、实现零改动）⇒
//   登记见 `docs/frozen-surfaces.md` §二 2.1「例外登记」。禁令的本意是「停止对弃用面继续投资」；
//   而本条断言的是**已在役行为**（探针输出的 state/reason，仍在 `lib/index.js` 装配链路上、且已被
//   `batch_status` 派生视图消费）—— 对在役面零判据才是真正的风险，故解冻本条 = 关缺口，不是加投资。
//
//   断言面（唯一出口）：`createLaneHeartbeat(...).status(laneKey, { batch, nowTs })`
//     → `lib/watch/heartbeat/state-surface.js#laneStatusOf` → `#deriveStateFields`。
//   与既有用例的分工：RS-2/RS-3/RS-4 断的是 `longrunStatus`（长跑判定面）；本条断的是**探针输出面**
//   同一批态字段是否显形 —— 两条链路同源不同出口，缺一条就有一侧的「非 running 态」无人看。
//   可使其变红的构造（**M1**，见交付件 §最小自检记录）：删掉 `deriveStateFields` 里
//   review / idle / pending 三档 reason 分支（全部落到 `lane-terminal-not-scanned`）⇒ 下面 (a)(b)
//   必红，而 `longrunStatus` 走 `heartbeat/longrun.js`、不同源，故其余用例不受牵连。
// =====================================================================================
test('RS-1 [C-2/D1/R1/R2] 非 running 态（pending/review/idle）必须出现在探针输出；running 与非在册 lane 不得冒充', () => {
  const nowTs = Date.now();
  const at = nowTs - 3 * HOUR; // 三条 lane 的态锚都远越各自窗口 ⇒ reason 取「越窗」档（判别力在态本身）
  const f = seedBatch({
    S: 'sess-wsr-1',
    batchId: 'b-wsr-1',
    tasks: ['l-pend', 'l-rev', 'l-idle', 'l-run'].map((id) => ({ id, cmd: 'work', outputs: ['exec/' + id + '/out.txt'] })),
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-pend': 'pending', 'l-rev': 'review', 'l-idle': 'idle', 'l-run': 'running' };
      b.events = [
        { ts: iso(at), type: 'batch.phase', from: 'planning', to: 'running' }, // pending 的计时锚（批→running）
        { ts: iso(at), type: 'member.settled', lane: 'l-rev', from: 'running', to: 'review' },
        { ts: iso(at), type: 'member.settled', lane: 'l-idle', from: 'running', to: 'idle' },
        { ts: iso(at), type: 'member.dispatch', lane: 'l-run' },
      ];
    },
  });
  const batch = f.store.readBatch(f.S, f.batchId);
  const engine = f.engine();
  const probe = (lane) => engine.status(f.S + '/' + f.batchId + '/' + lane, { batch, nowTs });

  // (a) 三态显形：**显式期望表**（不用「计数 > 0」这类断言——计数断言在本仓已被证明会假绿）
  assert.deepEqual(
    ['l-pend', 'l-rev', 'l-idle'].map((lane) => probe(lane).state),
    ['pending', 'review', 'idle'],
    'C-2/D1：非 running 态必须**各自**出现在探针输出；若被短路成单一档（历史形态 = batch-not-running）'
      + '或 state 为 null，本断言即失败',
  );
  assert.deepEqual(
    ['l-pend', 'l-rev', 'l-idle'].map((lane) => probe(lane).reason),
    ['pending-undispatched', 'review-awaiting-settle', 'idle-awaiting-resume'],
    'D1/R1：三态 reason 码须逐态不同源；三态共用一个码 = 判据糊成一把尺',
  );

  // (b) D2 字段同源：三态各带锚点与滞留时长，且锚点 = 进入本态的迁移 ts
  for (const lane of ['l-pend', 'l-rev', 'l-idle']) {
    const v = probe(lane);
    assert.equal(typeof v.stateAnchorTs, 'string', lane + '：D2 须透出 stateAnchorTs');
    assert.equal(Date.parse(v.stateAnchorTs), at, lane + '：锚点 = 最近一次进入本态的迁移 ts');
    assert.equal(v.stateResidentMs, 3 * HOUR, lane + '：stateResidentMs = nowTs − 锚点');
  }

  // (c) 阴性对照①：running 的 reason 在探针面必须留空 —— 由 longrunStatus 给完整判定，
  //     探针若也填一个非 running 码，等于三态判据与长跑判据混成一把尺。
  const run = probe('l-run');
  assert.equal(run.state, 'running');
  assert.equal(run.reason, null, '探针在 running 态不得编造非 running 档 reason（长跑判定归 longrunStatus）');

  // (d) 阴性对照②：`batch.lanes` 未登记的 lane ⇒ state 为 null（零编造：缺登记不冒充任一在役态）
  assert.equal(probe('l-absent').state, null, '零编造：无 lane 登记不得给出 state');
});
// =====================================================================================
// RS-2 · 判据分派（D1 / B2）——review「待结算时长」≠ running「总时长 + 无进展窗」
//   口径（用户裁决 Q-H，2026-09-14）：dsh 子 Agent 单次即弃置、单步任务 ⇒ **总时长即任务时长**；
//   `running` 的长跑判据 = **总时长（当前 stint）** 20min 基准 + 5min 无进展窗；
//   **不得**引入「idle 时长 / 无活动时长」作 running 的主判据（那是 JiuwenSwarm 生态位语义，dsh 下不适用）。
//   本用例既证 review 与 running 判据**不同源**，又以 (f) 负例证「用 idle 时长判 running」是错的。
// =====================================================================================
test('RS-2 [D1/B2] review 用「待结算时长」、running 用「总时长 + 无进展窗」——两态判据必须可区分（不是同一把尺）', () => {
  const nowTs = Date.now();
  const at = nowTs - 3 * HOUR;
  const cp = nowTs - 1_000; // 新鲜 checkpoint（远小于 noProgressWindowMs=5min）
  // (f) 负例夹具用：该 lane 先经**5h30m 的 idle 段落位**（崩溃恢复），随后才被恢复重派为 running 仅 60s。
  const idleLandedAt = nowTs - 5.5 * HOUR;
  const redispatchAt = nowTs - 60_000;
  const f = seedBatch({
    S: 'sess-wsr-2',
    batchId: 'b-wsr-2',
    tasks: ['l-rev', 'l-rev-cp', 'l-run', 'l-run-cp', 'l-run-idle'].map((id) => ({ id, cmd: 'work', outputs: ['exec/' + id + '/out.txt'] })),
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-rev': 'review', 'l-rev-cp': 'review', 'l-run': 'running', 'l-run-cp': 'running', 'l-run-idle': 'running' };
      b.events = [
        { ts: iso(at), type: 'batch.phase', from: 'planning', to: 'running' },
        { ts: iso(at), type: 'member.settled', lane: 'l-rev', from: 'running', to: 'review' },
        { ts: iso(at), type: 'member.settled', lane: 'l-rev-cp', from: 'running', to: 'review' },
        { ts: iso(at), type: 'member.dispatch', lane: 'l-run' },
        { ts: iso(at), type: 'member.dispatch', lane: 'l-run-cp' },
        // 两条 review/running lane 各带一条**新鲜** checkpoint：若判据是「无活动」，两条都不该产。
        { ts: iso(cp), type: 'worktree.checkpoint', lane: 'l-rev-cp', step: 1, total: 2 },
        { ts: iso(cp), type: 'worktree.checkpoint', lane: 'l-run-cp', step: 1, total: 2 },
        // l-run-idle：6h 前首派 → 5h30m 前崩溃恢复落 idle → 60s 前**恢复重派**（新 stint）
        { ts: iso(nowTs - 6 * HOUR), type: 'member.dispatch', lane: 'l-run-idle' },
        { ts: iso(idleLandedAt), type: 'member.settled', lane: 'l-run-idle', from: 'running', to: 'idle' },
        { ts: iso(redispatchAt), type: 'member.dispatch', lane: 'l-run-idle' },
      ];
    },
  });
  const engine = f.engine();

  const rev = engine.longrunStatus(f.S, f.batchId, 'l-rev', nowTs);
  const revCp = engine.longrunStatus(f.S, f.batchId, 'l-rev-cp', nowTs);
  const run = engine.longrunStatus(f.S, f.batchId, 'l-run', nowTs);
  const runCp = engine.longrunStatus(f.S, f.batchId, 'l-run-cp', nowTs);

  // (a) review + 无活动 → 产「待结算时长」档
  assert.equal(rev.state, 'review');
  assert.equal(rev.reason, 'review-awaiting-settle', '§2：review 判据 reason 码须为 review-awaiting-settle');
  assert.equal(typeof rev.stateAnchorTs, 'string', 'D2：须透出 stateAnchorTs（review 锚点=最近一次 →review 迁移 ts）');
  assert.equal(Date.parse(rev.stateAnchorTs), at, '§2：review 计时锚点=最近一次 →review 迁移事件 ts');
  assert.equal(typeof rev.stateResidentMs, 'number', 'D2：须透出 stateResidentMs');

  // (b) **关键判别**：review 带新鲜 checkpoint 仍必须产 —— §2 明文「review 待结算时长（**禁**用『无活动』判）」
  assert.equal(revCp.reason, 'review-awaiting-settle', '§2：review 判据必须忽略活动新鲜度（明文禁用「无活动」判）；'
    + '若此处收到 activity-fresh / checkpoint-fresh / 无产出，即证明仍在用「无活动」一把尺');
  assert.equal(revCp.checkpointFresh, true, '（前件核对）该 lane 的 checkpoint 确实新鲜，故本分支才有判别力');

  // (c) running + 无活动 → 产既有长跑候选（守恒：Q-C 基准 20min + 5min 无进展窗）
  assert.equal(run.state, 'running');
  assert.equal(run.candidate, true, '守恒：running 越 maxDurationMs 且三窗皆不新鲜 ⇒ 候选');
  assert.equal(run.reason, LONGRUN_REASON);
  assert.equal(run.durationMs, 3 * HOUR, 'Q-H：running 的时长口径 = **总时长**（当前 stint：最近一次 member.dispatch 起算）');

  // (d) running + 新鲜 checkpoint → 不得产（守恒：无进展窗保留，R15 既有不回归）
  assert.equal(runCp.candidate, false, '守恒：running 侧无进展窗必须保留（新鲜 checkpoint ⇒ 不产）');

  // (e) 两态判据不同源：reason 必须不同（同尺子实现必在此失败）
  assert.notEqual(rev.reason, run.reason, '§2 假绿检查：review 与 running 的 reason 必须不同');

  // (f) **Q-H 负例（本轮用户裁决）**：用「idle 时长 / 无活动时长」判 running 长跑是**错的**。
  //     该 lane 的 idle 段落位距今 5h30m（远超任何阈值），但**新 stint 总时长仅 60s** ⇒ 正确判据下**不产**候选。
  //     若实现（错误地）改用 idle 时长 / 「距上次活动时长」作 running 的主判据，5h30m 会让它误产候选 ⇒ 本分支失败。
  const ridle = engine.longrunStatus(f.S, f.batchId, 'l-run-idle', nowTs);
  assert.equal(ridle.state, 'running');
  assert.equal(ridle.durationMs, 60_000, 'Q-H：durationMs 锚点必须是**最近一次 member.dispatch**（新 stint 总时长=60s）；'
    + '取 idle 落位 ts（5h30m）即证明误用了 idle 时长作 running 判据');
  assert.equal(ridle.candidate, false, 'Q-H 负例：总时长 60s < 20min 基准 ⇒ running **不产**候选；'
    + '若按 idle 时长（5h30m）判则会误产 ⇒ 该判据在 dsh 生态位下不适用（子 Agent 单次即弃置、单步任务 ⇒ 总时长即任务时长）');
});

// =====================================================================================
// RS-3 · pending 未派发时长（D1 / R3）+ planning 反例
// =====================================================================================
test('RS-3 [D1/R3] pending 计时锚点=batch→running；批次仍 planning ⇒ 不产', () => {
  const nowTs = Date.now();
  const runningAt = nowTs - 25 * 60_000; // 25min > pendingWindowMs 建议基准 20min
  const f = seedBatch({
    S: 'sess-wsr-3',
    batchId: 'b-wsr-3-run',
    tasks: [{ id: 'l-pend', cmd: 'work', outputs: ['exec/l-pend/out.txt'] }],
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-pend': 'pending' };
      b.events = [{ ts: iso(runningAt), type: 'batch.phase', from: 'planning', to: 'running' }];
    },
  });
  const engine = f.engine();
  const v = engine.longrunStatus(f.S, f.batchId, 'l-pend', nowTs);
  assert.equal(v.state, 'pending');
  assert.equal(v.reason, 'pending-undispatched', '§2：pending 判据 reason 码须为 pending-undispatched（当前无该判据）');
  assert.equal(Date.parse(v.stateAnchorTs), runningAt, '§2：pending 锚点 = 最近 batch.phase→running 事件 ts（**不是** member.dispatch —— pending lane 无 dispatch）');

  // 反例：批次仍 planning ⇒ 期后端未派发，**不得**产（§1.2 准入矩阵）
  const f2 = seedBatch({
    S: 'sess-wsr-3b',
    batchId: 'b-wsr-3-plan',
    tasks: [{ id: 'l-pend', cmd: 'work', outputs: ['exec/l-pend/out.txt'] }],
    decide: (b) => {
      b.phase = 'planning';
      b.lanes = { 'l-pend': 'pending' };
      b.events = [{ ts: iso(nowTs - 3 * HOUR), type: 'batch.created' }];
    },
  });
  const v2 = f2.engine().longrunStatus(f2.S, f2.batchId, 'l-pend', nowTs);
  assert.notEqual(v2.reason, 'pending-undispatched', '§1.2：planning 批不得产 pending 判据（不扫成员）');
  assert.equal(v2.candidate, false, '§1.2：planning 批不得产候选');
});

// =====================================================================================
// RS-4 · paused 独立滞留档（Q-B / R4）——不是长跑候选
// =====================================================================================
test('RS-4 [Q-B/R4/D1] paused 批次须产独立提示档 paused-awaiting-decision，且不计入正常长跑候选', () => {
  const nowTs = Date.now();
  const runAt = nowTs - 4 * HOUR;
  const pausedAt = nowTs - 3 * HOUR;
  const f = seedBatch({
    S: 'sess-wsr-4',
    batchId: 'b-wsr-4',
    tasks: [{ id: 'l-run', cmd: 'work', outputs: ['exec/l-run/out.txt'] }],
    decide: (b) => {
      b.phase = 'paused';
      b.lanes = { 'l-run': 'running' };
      b.events = [
        { ts: iso(runAt), type: 'batch.phase', from: 'planning', to: 'running' },
        { ts: iso(runAt), type: 'member.dispatch', lane: 'l-run' },
        { ts: iso(pausedAt), type: 'batch.phase', from: 'running', to: 'paused' },
      ];
    },
  });
  const v = f.engine().longrunStatus(f.S, f.batchId, 'l-run', nowTs);
  assert.equal(v.state, 'paused', 'D1：paused 须有自身 state 档（历史形态 = 在 lib/watch/lane-heartbeat.js#createLaneHeartbeat 处短路为 batch-not-running）');
  assert.equal(v.reason, 'paused-awaiting-decision', '§2：paused 判据 reason 码须为 paused-awaiting-decision');
  assert.equal(Date.parse(v.stateAnchorTs), pausedAt, '§2：paused 锚点 = 最近 batch.phase→paused 事件 ts');
  assert.equal(isNormalLongrunCandidate(v), false, '§3 统计口径：T3（paused 滞留）**不计入**正常长跑候选（Q-B：不并入长跑判据）');
  assert.notEqual(v.reason, LONGRUN_REASON, 'Q-B：paused 档不得复用长跑候选判据 reason');
});

// =====================================================================================
// RS-5 · 豁免特殊档（D3 / Q-C / R6）——独立档位 + single 标注 + 不混入正常长跑统计
// =====================================================================================
test('RS-5 [D3/Q-C/R6] 豁免 lane 走 T1x 独立档（specialTask）且不混入正常长跑统计', () => {
  const nowTs = Date.now();
  const at = nowTs - 5 * HOUR;
  const f = seedBatch({
    S: 'sess-wsr-5',
    batchId: 'b-wsr-5',
    tasks: ['l-norm', 'l-ex-mid', 'l-ex-over'].map((id) => ({ id, cmd: 'work', outputs: ['exec/' + id + '/out.txt'] })),
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-norm': 'running', 'l-ex-mid': 'running', 'l-ex-over': 'running' };
      b.laneExempt = {
        'l-ex-mid': { grantedAt: iso(at), grantedFrom: 'pending', type: 'ai-render', multiplier: 8, stalled: true },
        'l-ex-over': { grantedAt: iso(at), grantedFrom: 'pending', type: 'ai-render', multiplier: 8, stalled: true },
      };
      b.events = [
        { ts: iso(at), type: 'batch.phase', from: 'planning', to: 'running' },
        { ts: iso(nowTs - 3 * HOUR), type: 'member.dispatch', lane: 'l-norm' },   // 180min > 20min基准
        { ts: iso(nowTs - 30 * 60_000), type: 'member.dispatch', lane: 'l-ex-mid' }, // 30min：> 20min 但 < 160min（8×20min）
        { ts: iso(nowTs - 4 * HOUR), type: 'member.dispatch', lane: 'l-ex-over' },   // 240min > 160min：越放宽后阈值
      ];
    },
  });
  const engine = f.engine();
  const norm = engine.longrunStatus(f.S, f.batchId, 'l-norm', nowTs);
  const mid = engine.longrunStatus(f.S, f.batchId, 'l-ex-mid', nowTs);
  const over = engine.longrunStatus(f.S, f.batchId, 'l-ex-over', nowTs);

  // 守恒（当前即绿）：豁免未越放宽阈值 ⇒ 不产，reason=exempt-active
  assert.equal(mid.candidate, false, '守恒：豁免未越放宽后阈值 ⇒ 不产');
  assert.equal(mid.reason, LONGRUN_REASON_EXEMPT_ACTIVE, '守恒：reason 码 exempt-active 一字不改');

  // T1x 独立档（本批新增；当前 specialTask 字段不存在 ⇒ RED）
  assert.equal(over.exempt?.type, 'ai-render', 'Q-C：豁免记录须透出');
  assert.equal(over.thresholdMultiplier, 8, 'Q-C：豁免倍率须透出（只放宽时长阈值）');
  assert.equal(over.effectiveMaxDurationMs, 8 * LONGRUN_DEFAULTS.maxDurationMs, 'Q-C：effectiveMaxDurationMs = maxDurationMs × 倍率');
  assert.equal(over.specialTask, true, '§3/D3：豁免越阈必须走 T1x 独立档并单独标注 specialTask:true（当前无该字段）');

  // 统计口径（§3 表达式，验收项 C4）：T1 只含未豁免的 running 候选
  const t1 = [norm, mid, over].filter(isNormalLongrunCandidate).map((v) => v.lane);
  assert.deepEqual(t1, ['l-norm'], '§3 统计口径：正常长跑候选 = count(candidate ∧ state=running ∧ exempt==null ∧ !specialTask)；'
    + '豁免档（T1x）不得混入。实际=' + JSON.stringify(t1));
});

// =====================================================================================
// RS-6 · 盲跑 BR-1 空依赖在跑（C-3 / D4 / R7）
// =====================================================================================
test('RS-6 [D4/BR-1/R7] 空依赖在跑 ⇒ 候选 blind-run-no-deps；wavePlan 缺该项 ⇒ 不产', () => {
  const nowTs = Date.now();
  const at = nowTs - 3 * HOUR;
  const f = seedBatch({
    S: 'sess-wsr-6',
    batchId: 'b-wsr-6',
    tasks: [{ id: 'l-blind', cmd: 'work', consume: [], deps: [], outputs: ['exec/l-blind/out.txt'] }],
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-blind': 'running', 'l-absent': 'running' }; // l-absent 故意不登记进 wavePlan
      b.events = [
        { ts: iso(at), type: 'batch.phase', from: 'planning', to: 'running' },
        { ts: iso(at), type: 'member.dispatch', lane: 'l-blind' },
        { ts: iso(at), type: 'member.dispatch', lane: 'l-absent' },
      ];
    },
  });
  const engine = f.engine();
  const v = engine.longrunStatus(f.S, f.batchId, 'l-blind', nowTs);
  assert.equal(v.reason, 'blind-run-no-deps', '§4.1 BR-1：consume 空 ∧ deps 空 ∧ 在跑越宽限 ⇒ 候选 blind-run-no-deps（当前无该判据）');
  assert.equal(v.candidate, true, '§4.1：BR-1 产出为**候选**');

  // 反例：wavePlan 缺该项 ⇒ 不得产 BR-1（记 unverified，零静默）
  const v2 = engine.longrunStatus(f.S, f.batchId, 'l-absent', nowTs);
  assert.notEqual(v2.reason, 'blind-run-no-deps', '§4.1 反例：wavePlan 缺该 lane ⇒ 不产 BR-1（零静默：以 unverified 记账，不猜）');
});

// =====================================================================================
// RS-7 · 盲跑 BR-2 上游产物运行期消失（C-3 / D4 / R8）+ 派发时不可解析的反例
// =====================================================================================
test('RS-7 [D4/BR-2/R8] 上游产物派发时可解析、探针时消失 ⇒ 候选；派发时亦不可解析 ⇒ 不产（转 BR-3）', () => {
  const root = mkRoot('punky-wsr-7-');
  const store = createStore(root);
  const S = 'sess-wsr-7';
  const batchId = 'b-wsr-7';
  const t0 = Date.now() - 3 * HOUR; // 派发时刻
  const plan = buildWavePlan({
    batchId,
    tasks: [
      { id: 'l-br2', cmd: 'work', consume: ['exec/up/out.txt'], outputs: ['exec/l-br2/out.txt'] },
      { id: 'l-br3', cmd: 'work', consume: ['exec/never/out.txt'], outputs: ['exec/l-br3/out.txt'] },
    ],
  });
  store.createBatch(S, { batchId, wavePlan: plan, phase: 'planning' });
  const file = store.batchFile(S, batchId);
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  b.phase = 'running';
  b.lanes = { 'l-br2': 'running', 'l-br3': 'running' };
  b.events = [
    { ts: iso(t0), type: 'batch.phase', from: 'planning', to: 'running' },
    { ts: iso(t0), type: 'member.dispatch', lane: 'l-br2' },
    { ts: iso(t0), type: 'member.dispatch', lane: 'l-br3' },
  ];
  fs.writeFileSync(file, JSON.stringify(b, null, 2));

  // 派发时刻上游产物**可解析**（存在且非空）——见 §4.1 路径解析口径 resolveArtifact
  const up = path.join(store.artifactsDirOf(S, batchId), 'exec', 'up', 'out.txt');
  fs.mkdirSync(path.dirname(up), { recursive: true });
  fs.writeFileSync(up, 'upstream-v1');

  // 注入可控时钟：① 让「首个 tick 观测」落在派发之后（可解析）；② 探针时刻与观测相隔 > noProgressWindowMs，
  //   以排除「心跳 entry 的 fresh 宽限」这一无关变量（否则 activity-fresh 会掩盖 BR 判据本身是否成立）。
  let fake = t0 + 60_000;
  const engine = createLaneHeartbeat({ store, mailbox, root, now: () => fake });
  engine.tick(); // 派发后的**首个 tick 观测**：此处制品可解析（BR-2 的证据来源，§4.1）
  fs.rmSync(up, { force: true }); // 运行期消失
  fake = t0 + 3 * HOUR;
  engine.tick(); // 探针时刻：不可解析
  const nowTs = fake;

  const v2 = engine.longrunStatus(S, batchId, 'l-br2', nowTs);
  assert.equal(v2.reason, 'blind-run-upstream-missing', '§4.1 BR-2：派发时可解析 ∧ 探针时不可解析 ⇒ 候选 blind-run-upstream-missing（当前无该判据）');
  assert.equal(v2.candidate, true, '§4.1：BR-2 产出为**候选**');

  const v3 = engine.longrunStatus(S, batchId, 'l-br3', nowTs);
  assert.notEqual(v3.reason, 'blind-run-upstream-missing', '§4.1 反例：派发时刻亦不可解析（本来就没有）⇒ 不得产 BR-2，须转 BR-3');
});

// =====================================================================================
// RS-8 · 盲跑 BR-3 上游从未就绪（提示档）+ 带豁免的反例
// =====================================================================================
test('RS-8 [D4/BR-3/R9] 上游从未就绪 ⇒ 提示档（非候选）；带豁免标注 ⇒ 不产', () => {
  const nowTs = Date.now();
  const at = nowTs - 3 * HOUR;
  const f = seedBatch({
    S: 'sess-wsr-8',
    batchId: 'b-wsr-8',
    tasks: [
      { id: 'l-br3a', cmd: 'work', consume: ['exec/never-a/out.txt'], outputs: ['exec/l-br3a/out.txt'] },
      { id: 'l-br3b', cmd: 'work', consume: ['exec/never-b/out.txt'], outputs: ['exec/l-br3b/out.txt'] },
    ],
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-br3a': 'running', 'l-br3b': 'running' };
      b.laneExempt = { 'l-br3b': { grantedAt: iso(at), grantedFrom: 'pending', type: 'dep-install', multiplier: 4, stalled: true } };
      b.events = [
        { ts: iso(at), type: 'batch.phase', from: 'planning', to: 'running' },
        { ts: iso(at), type: 'member.dispatch', lane: 'l-br3a' },
        { ts: iso(at), type: 'member.dispatch', lane: 'l-br3b' },
      ];
    },
  });
  const engine = f.engine();
  const a = engine.longrunStatus(f.S, f.batchId, 'l-br3a', nowTs);
  assert.equal(a.reason, 'blind-run-upstream-never-ready', '§4.1 BR-3：上游产物从未可解析 ∧ 无豁免 ⇒ 提示档 blind-run-upstream-never-ready（当前无该判据）');
  assert.equal(a.candidate, false, '§4.1 产出列：BR-3 是**提示档**（非候选）⇒ candidate 不得为 true');
  assert.equal(isNormalLongrunCandidate(a), false, '§3/C4：T5 盲跑提示档不得计入正常长跑统计');

  // 反例：该 lane 已带豁免/长程标注 ⇒ 不产 BR-3
  const bv = engine.longrunStatus(f.S, f.batchId, 'l-br3b', nowTs);
  assert.notEqual(bv.reason, 'blind-run-upstream-never-ready', '§4.1 反例：已带 exempt 标注 ⇒ 不产 BR-3（豁免即已声明长程意图）');
});

// =====================================================================================
// RS-9 · D6 悬挂成员可见（终态批 + 非终态 lane）+ 不受 24h 僵尸过滤（R12 / B7）
//   2026-11-29 **解冻补体**（GAP-B-09 由本条关闭；原登记的「D6 探针面未闭环」到此闭环）：
//   原状 = 段头存活、**无用例体**，理由同 RS-1（`lib/watch/**` 冻结 + 明文禁扩测试）；部分解冻的
//   批准人 / 日期 / 范围 / 保留禁令见 `docs/frozen-surfaces.md` §二 2.1「例外登记」。
//
//   与 RS-10 的分工（两条都在，才算闭环）：RS-10 断 `batch_status` 的**对外派生视图**；本条断
//   `lib/watch/**` 的**探针输出本身**（`status()` → `heartbeat/state-surface.js#deriveStateFields`
//   的 dangling / reason），即「D6 在探针面可见」。
//   可使其变红的构造（两条，见交付件 §最小自检）：
//     · M2a：`out.dangling` 恒 false ⇒ (a)(b) 必红；
//     · M2b：给 `out.dangling` 追加「批末事件越 24h 则不算悬挂」的僵尸门 ⇒ (a) 仍绿、(b) **定向**红
//       —— 证明 (b) 不是靠「dangling 恒真」蒙过，而是真的钉住了「悬挂不受僵尸过滤」这半条。
// =====================================================================================
test('RS-9 [D6/R12/B7] 悬挂成员在探针输出可见且不受 24h 僵尸过滤；终态 lane 与非终态批不得列悬挂', () => {
  const nowTs = Date.now();
  const H = HOUR;

  // (a) 正向：终态批（aborted）+ 非终态 lane（idle）⇒ 探针输出可见为悬挂
  const f = danglingFixture({ backdateMs: null }); // 新鲜：末事件 2h 前
  const batch = f.store.readBatch(f.S, f.batchId);
  const probe = (lane) => f.engine().status(f.S + '/' + f.batchId + '/' + lane, { batch, nowTs });
  const a = probe('a1-audit-verdict');
  assert.equal(a.dangling, true, 'D6：终态批的非终态 lane 必须在探针输出标为悬挂（dangling）');
  assert.equal(a.reason, 'dangling-member', '§2：悬挂成员判据 reason 码须为 dangling-member');
  assert.equal(a.state, 'idle', 'D6：可见性 ≠ 态丢失 —— 原 lanes 状态须同时保留（零破坏）');

  // (b) 正向：同造形但批末事件越 24h 僵尸阈值 ⇒ 仍须可见。
  //     判别力靠**前件自证**：先断 `isStaleBatch === true`，再断 dangling —— 若实现把悬挂挂到僵尸过滤下，
  //     前件为真、后件必假；(a) 却仍绿，两条读数一起才有「不受过滤」这个结论。
  const stale = danglingFixture({ backdateMs: 25 * H });
  const staleBatch = stale.store.readBatch(stale.S, stale.batchId);
  assert.equal(
    isStaleBatch(staleBatch, nowTs, LONGRUN_DEFAULTS.staleBatchMs), true,
    '（前件）该批末事件已越 staleBatchMs=24h ⇒ isStaleBatch 必须为 true，否则 (b) 无判别力',
  );
  const sv = stale.engine().status(stale.S + '/' + stale.batchId + '/a1-audit-verdict', { batch: staleBatch, nowTs });
  assert.equal(
    sv.dangling, true,
    'R12/B7：24h 僵尸过滤**不得**过滤悬挂成员 —— 悬挂是结构事实（终态批 × 非终态 lane），不是活跃度读数',
  );

  // (c) 阴性对照①：终态批里的**终态 lane**（merged）不得列为悬挂
  const merged = probe('p1-survey-spec');
  assert.equal(merged.dangling, false, 'D6 反例：终态 lane（merged）不得列为悬挂');
  assert.equal(merged.reason, 'batch-terminal-lane-terminal', '§2：终态批 + 终态 lane 的 reason 码');

  // (d) 阴性对照②：**非终态批**（running）+ idle lane ⇒ 不是悬挂（悬挂只对终态批成立）
  const live = seedBatch({
    S: 'sess-wsr-9-live',
    batchId: 'b-wsr-9-live',
    tasks: [{ id: 'l-live', cmd: 'work', outputs: ['exec/l-live/out.txt'] }],
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-live': 'idle' };
      b.events = [{ ts: iso(nowTs - 2 * HOUR), type: 'batch.phase', from: 'planning', to: 'running' }];
    },
  });
  const liveBatch = live.store.readBatch(live.S, live.batchId);
  const lv = live.engine().status(live.S + '/' + live.batchId + '/l-live', { batch: liveBatch, nowTs });
  assert.equal(lv.state, 'idle', '（前件）该 lane 确在 idle 态，故本分支才有判别力');
  assert.equal(lv.dangling, false, 'D6 反例：非终态批不得产悬挂（把在跑的 idle lane 当悬挂 = 误报）');
});
// =====================================================================================
// RS-10 · D6 对外派生视图（batch_status.danglingLanes / lanesState，§6.1 ④·B 栏）
//   注：§6.1 标注 B 栏「可否缓做 = 是」——若 Leader 裁定缓做，本条按 a1 gap-list 记为
//   「D6 未闭环」，不得静默降级；本 lane 按 §W 第 14 行（写者 e2）保留 RED。
// =====================================================================================
test('RS-10 [D6/§6.1-④] batch_status 须新增 danglingLanes / lanesState（终态批非终态 lane 恒显）', async () => {
  const f = danglingFixture({ backdateMs: null });
  const { tools } = createTools({ tools: { register: () => {} }, logger: console }, { store: f.store, root: f.root });
  const bs = Object.fromEntries(tools.map((t) => [t.name, t]))['batch_status'];
  const r = await bs.execute({ batchId: f.batchId }, f.exec);
  assert.equal(r.lanes?.['a1-audit-verdict'], 'idle', '（前件）原始 lanes 映射须保留（零破坏：D6「原 lanes 保留」）');
  assert.equal(r.lanesState?.['a1-audit-verdict'], 'idle', 'D6：batch_status 须新增 lanesState（lane→state 映射）；当前 lib/tools/query-tools.js#batch_status 投影处无该键');
  assert.ok(Array.isArray(r.danglingLanes), 'D6：batch_status 须新增 danglingLanes 数组；当前无该键');
  assert.ok(r.danglingLanes.includes('a1-audit-verdict'), 'D6：悬挂 lane 须列入 danglingLanes（终态批恒显，不受 24h 过滤）');
  assert.equal(r.danglingLanes.includes('p1-survey-spec'), false, 'D6 反例：终态 lane（merged）不得被列为悬挂');
});

// =====================================================================================
// RS-11 · D7 豁免继承（R13 / §6.2）——idle 恢复重派不得静默清退
//   ⚠ 定位（用户裁决 Q-H + 先前澄清）：dsh 对子 Agent 是**单次即弃置**，**大多时候不使用已有成员续跑**；
//   「唤醒/续跑已空闲成员」属**少数场景**，主场景是**返工续跑**（review→running 叫回原成员）。
//   ⇒ 本条不主张唤醒为高频主路径，只核**确凿存在的那条缺陷**：恢复重派会清退旧豁免（lib/state/store/member.js#setMember 的 laneExemptClear 清退点）。
// =====================================================================================
test('RS-11 [D7/R13/§6.2] idle 恢复重派（不带 exempt）后旧豁免不得被静默清退', () => {
  const f = seedBatch({
    S: 'sess-wsr-11',
    batchId: 'b-wsr-11',
    tasks: [{ id: 'l-task', cmd: 'work', outputs: ['exec/l-task/out.txt'] }],
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-task': 'pending' };
      b.events = [{ ts: iso(Date.now() - 4 * HOUR), type: 'batch.created' }];
    },
  });
  const { store, S, batchId } = f;
  store.setMember(S, batchId, 'l-task', 'running', null, { type: 'ai-render' });
  assert.ok(store.readBatch(S, batchId).laneExempt?.['l-task'], '（前件）派发面授予后应有豁免条目');
  store.recoverBatches(); // 模拟宿主重启：running → idle
  assert.equal(store.readBatch(S, batchId).lanes['l-task'], 'idle', '（前件）恢复后 lane 落 idle');
  assert.ok(store.readBatch(S, batchId).laneExempt?.['l-task'], '（前件）recoverBatches 不动 laneExempt（lib/state/store/lifecycle.js#recoverBatches）');

  store.setMember(S, batchId, 'l-task', 'running'); // 恢复重派：**不带** exempt
  const after = store.readBatch(S, batchId);
  const inherited = after.laneExempt?.['l-task'] != null;
  const inheritedEv = after.events.some((e) => e.type === 'lane.exempt.inherited' && e.lane === 'l-task');
  const clearedEv = after.events.some((e) => e.type === 'lane.exempt.cleared' && e.lane === 'l-task');
  assert.ok(
    inherited || inheritedEv || clearedEv,
    'D7/§6.2：idle 恢复重派未带 exempt 时旧豁免**不得被静默清退**——须二选一并留痕：'
      + '① 继承（laneExempt 保留，可配 lane.exempt.inherited 事件）或 ② 显式 cleared 留痕（lane.exempt.cleared 事件 + 探针输出）。'
      + '实际：laneExempt=' + JSON.stringify(after.laneExempt ?? null)
      + '；lane.exempt.* 事件=' + JSON.stringify(after.events.filter((e) => String(e.type).startsWith('lane.exempt.')).map((e) => e.type)),
  );
});

test('RS-11b [D7 守恒/§6.2] 终态结算仍清退豁免；显式撤销入口不变', () => {
  const f = seedBatch({
    S: 'sess-wsr-11b',
    batchId: 'b-wsr-11b',
    tasks: [{ id: 'l-a', cmd: 'work', outputs: ['exec/l-a/out.txt'] }, { id: 'l-b', cmd: 'work', outputs: ['exec/l-b/out.txt'] }],
    decide: (b) => {
      b.phase = 'running';
      b.lanes = { 'l-a': 'pending', 'l-b': 'pending' };
      b.events = [{ ts: iso(Date.now() - 4 * HOUR), type: 'batch.created' }];
    },
  });
  const { store, S, batchId } = f;
  // (a) 结算终态仍清退（design §6.2「终态清退保留」；lib/state/store/member.js#setMember 的终态清退分支）
  store.setMember(S, batchId, 'l-a', 'running', null, { type: 'ai-render' });
  store.setMember(S, batchId, 'l-a', 'failed');
  assert.equal(store.readBatch(S, batchId).laneExempt?.['l-a'], undefined, '§6.2 守恒：结算终态仍清退豁免（免残留到后续批次读端）');
  // 【P1 · 2026-11-05】**原 (b) 显式撤销入口子段已删** —— `store.revokeLaneExempt` 随撤销面整体移除
  //   （用户裁决「删掉 revokeExempt」）。(a) 的「结算终态仍清退」是独立语义（design §6.2），保留。
});
