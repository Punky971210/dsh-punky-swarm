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

// test/gap-list-view.test.js —— 批 `punky-handoff-hardening-20261204` · lane `e2-gaplist`（D：gap-list 形态读数）
//
// 判据源：本批 `plan/spec.md` §方案 D ＋ §验收标准 D 组（AC-D-1..6）。
//
// 反例如何能红（逐条可证伪，禁恒真）：
//   · 把 absent 映射成 `ok:false` / 出 warnings / problems ⇒ D-1 用例红（「可空即合法通过态」被破）；
//   · 校验写成「只要文件在场就判合法」⇒ 删节夹具仍 `valid`，D-2 用例红；
//   · 把「详见上文」当锚点放行 ⇒ 缺锚点用例 `lint` 为空，D-3 用例红；
//   · 把 `has-blocking` 接成拒态（`ok:false` 或 `GATE_*`）⇒ D-4 用例红；
//   · 只在正常分支加读出口、orphan 分支漏 ⇒ D-6 的孤儿 lane 用例红（第二形态）；
//   · 逐 lane 重读 gap-list ⇒ 读放大用例读数 = lane 数（与批级单点对照即红）。
//
// 纪律（本批 spec §约束）：**不写条数统计型断言**（禁「至少 N 条 / 各档 ≥1」）。出现的只有
//   值域闭集（五态）、条目列表（`missing` / `lint`）、逐项可核交叉约束（同一夹具连调两次逐字相等）。
//   对照组成对构造只差一个变量（缺节 / 缺锚点 / blocking 有无），否则读数无法归因到本校验器。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore } from '../lib/state/store.js';
import { createGates } from '../lib/state/gates.js';
import { createTools } from '../lib/tools/register.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { threeTierTasks } from './helpers/gate-fixture.mjs';

const PKG_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
/** 骨架模板 = 本批 AC-D-2/D-3 的**绿侧夹具源**（四节齐、顺序定死、条目带锚点）。 */
const TEMPLATE = path.join(PKG_ROOT, 'skills', 'software-team', 'references', 'templates', 'gap-list.md');

const S = 'sess-gap-list-view';
const TMP_ROOTS = [];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-gap-list-view-'));
TMP_ROOTS.push(root);
const store = createStore(root);
const gates = createGates(root);
const ctx = { tools: { register: () => {}, guard: () => () => {} }, logger: { warn: () => {}, info: () => {} } };
const { tools } = createTools(ctx, { store, root });
const gateStatusTool = tools.find((t) => t.name === 'gate_status');
assert.ok(gateStatusTool, '前置：gate_status 工具必须在册（本批 D 走既有读投影，不新增工具）');

after(() => {
  for (const dir of TMP_ROOTS) fs.rmSync(dir, { recursive: true, force: true });
});

/** 合规三层批（`plan → N×exec → audit`，走真实建批入口，禁手写裸 JSON）。 */
function mkBatch(batchId, laneIds = ['e1']) {
  const plan = buildWavePlan({ batchId, team: 'software-team', tasks: threeTierTasks(laneIds) });
  store.createBatch(S, { batchId, wavePlan: plan, assembly: { auditLane: 'a1' } });
  return batchId;
}

/** 落 `audit/gap-list.md`（本批唯一判据载体：`gapListCorpusOf` 只认该前缀）。 */
function writeGapList(batchId, body) {
  const abs = path.join(root, 'sessions', S, 'artifacts', batchId, 'audit', 'gap-list.md');
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body, 'utf8');
  return abs;
}

/** 经 lane 投影取读数（**唯一读出口**：`gate_status` 的 lane 行 `gapList` 键）。 */
const gapOf = (batchId, lane = 'e1') => store.gateStatus(S, batchId, lane).gapList;

// ── 夹具正文（四节骨架按 discipline §0y 的定死顺序：汇总 → blocking → followup → 验收结论）──
const VALID_BODY = '# gap-list\n\n## 汇总\n\n无未决项。\n\n## blocking\n\n无。\n\n## followup\n\n无。\n\n## 验收结论\n\n无。\n';
const SKELETON_MISSING_BODY = VALID_BODY.replace('## followup\n\n无。\n\n', '');
const OUT_OF_ORDER_BODY = '# gap-list\n\n## 汇总\n\n无未决项。\n\n## followup\n\n无。\n\n## blocking\n\n无。\n\n## 验收结论\n\n无。\n';
const NO_ANCHOR_BODY = '# gap-list\n\n## 汇总\n\n无未决项。\n\n## blocking\n\n### `G-09@probe` — 条目无锚点\n\n- **一句话实质**：详见上文。\n\n## followup\n\n无。\n\n## 验收结论\n\n无。\n';

const templateBody = () => fs.readFileSync(TEMPLATE, 'utf8');

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-1 缺文件 = 合法通过态
// ═══════════════════════════════════════════════════════════════════════════════════════
test('D-1 缺 gap-list = 合法通过态：state=absent、ok=true、warnings 空（禁判缺失 / 禁判红）', () => {
  const bid = mkBatch('b-absent');
  const v = gapOf(bid);
  assert.equal(v.state, 'absent', '缺文件必须是 absent（合法通过态），实测=' + JSON.stringify(v.state));
  assert.equal(v.ok, true, 'absent 不得映射成 ok:false（那直接违反「gap-list 可空」裁决）');
  assert.deepEqual(v.warnings, [], 'absent 不得出 warnings（不是「缺失」，没有要告警的事）');
  assert.deepEqual(v.missing, []);
  assert.deepEqual(v.lint, []);
  assert.deepEqual(v.files, []);
  // 对照：同一实现的「在场但缺节」必须**不再是** absent（见 D-2 用例）⇒ 两读数可分辨
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-2 四节骨架（缺节 / 顺序错）
// ═══════════════════════════════════════════════════════════════════════════════════════
test('D-2 合法骨架 ⇒ state=valid、missing=[]、lint=[]（blocking 为空的一侧）', () => {
  const bid = mkBatch('b-valid');
  writeGapList(bid, VALID_BODY);
  const v = gapOf(bid);
  assert.equal(v.state, 'valid', '四节齐 + 序正 + 条目无缺锚点 + blocking 空 ⇒ valid，实测=' + JSON.stringify(v));
  assert.deepEqual(v.missing, []);
  assert.deepEqual(v.outOfOrder, []);
  assert.deepEqual(v.lint, []);
  assert.equal(v.ok, true);
  assert.deepEqual(v.warnings, []);
});

test('D-2 删一节 ⇒ state=skeleton-missing 且 missing 逐节列出被删节名（不是只报「有缺」）', () => {
  const bid = mkBatch('b-skeleton');
  writeGapList(bid, SKELETON_MISSING_BODY);
  const v = gapOf(bid);
  assert.equal(v.state, 'skeleton-missing');
  assert.deepEqual(v.missing, ['followup'], '缺节须逐节列出节名（值域 = 节名，不带 `## ` 前缀）');
  assert.deepEqual(v.outOfOrder, []);
  assert.equal(v.ok, true, '骨架缺失是**读数**，不得映射成拒态（ok 恒 true）');
  assert.ok(v.warnings.length > 0, '骨架缺失须出 warnings（形态判据：非空即可，不设条数下限）');
});

test('D-2 节序错 ⇒ state=skeleton-missing，outOfOrder 列出错位节名（不冒充「缺节」）', () => {
  const bid = mkBatch('b-order');
  writeGapList(bid, OUT_OF_ORDER_BODY);
  const v = gapOf(bid);
  assert.equal(v.state, 'skeleton-missing');
  assert.deepEqual(v.missing, [], '四节齐 ⇒ missing 必须为空（顺序错不是「缺节」）');
  assert.deepEqual(v.outOfOrder, ['followup', 'blocking'], '错位节名须逐个列出');
  assert.equal(v.ok, true);
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-3 每条条目须带可核锚点
// ═══════════════════════════════════════════════════════════════════════════════════════
test('D-3 条目缺锚点（换成「详见上文」）⇒ state=anchor-missing 且 lint 逐条列出条目 id', () => {
  const bid = mkBatch('b-anchor');
  writeGapList(bid, NO_ANCHOR_BODY);
  const v = gapOf(bid);
  assert.equal(v.state, 'anchor-missing');
  assert.deepEqual(v.lint, ['G-09@probe'], '缺锚点须逐条列出条目 id（不是只报「有缺」）');
  assert.deepEqual(v.missing, []);
  assert.equal(v.ok, true);
  // 对照：把同一行锚点写回 `文件:行` 形态即回 valid（下一条用例的绿侧 = VALID_BODY）⇒ 两读数可分辨
});

test('D-3 绿侧锚点两种形态都被认（`文件:行` 与命令原文），不因形态不同误报', () => {
  const bid = mkBatch('b-anchor-green');
  writeGapList(bid, templateBody());
  const v = gapOf(bid);
  assert.deepEqual(v.lint, [], '模板两条样例行（文件:行）+ 两条条目（文件:行 + 命令原文）都带锚点 ⇒ 不得误报');
  assert.deepEqual(v.missing, []);
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-4 含 blocking 只告警不阻断
// ═══════════════════════════════════════════════════════════════════════════════════════
test('D-4 骨架模板（blocking 非空）⇒ state=has-blocking、ok=true、warnings 非空（只告警不阻断）', () => {
  const bid = mkBatch('b-blocking');
  writeGapList(bid, templateBody());
  const v = gapOf(bid);
  // AC-D-2 的「绿侧」= 本模板：骨架齐（missing/outOfOrder 空）+ 条目齐锚点（lint 空）；
  //   它同时命中 has-blocking（blocking 非空）⇒ 按 D-1 定死的优先级 `has-blocking > valid`，
  //   本夹具的 state 是 has-blocking 而非 valid（valid 侧由 b-valid 夹具覆盖，见上）。两读数都记在 exec 报告里。
  assert.deepEqual(v.missing, []);
  assert.deepEqual(v.outOfOrder, []);
  assert.deepEqual(v.lint, []);
  assert.equal(v.state, 'has-blocking');
  assert.equal(v.ok, true, 'blocking 不得映射成拒态：ok 恒 true（含 blocking 只告警）');
  assert.ok(v.warnings.length > 0, 'blocking 非空须出 warnings（形态判据：非空即可）');
  assert.ok(v.blocking.length > 0, 'blocking 条目 id 须可读出（本夹具的触发源）');
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-5 五态闭集、互不吞并、读数确定
// ═══════════════════════════════════════════════════════════════════════════════════════
test('D-5 五份夹具各命中一态：state 值域恰为闭集且两两不同、ok 恒 true', () => {
  const fixtures = [
    ['b-fx-absent', null],
    ['b-fx-valid', VALID_BODY],
    ['b-fx-skeleton', SKELETON_MISSING_BODY],
    ['b-fx-anchor', NO_ANCHOR_BODY],
    ['b-fx-blocking', templateBody()],
  ];
  const readings = fixtures.map(([bid, body]) => {
    mkBatch(bid);
    if (body !== null) writeGapList(bid, body);
    return gapOf(bid);
  });
  const states = readings.map((v) => v.state);
  assert.deepEqual([...new Set(states)].sort(),
    ['absent', 'anchor-missing', 'has-blocking', 'skeleton-missing', 'valid'],
    '五态值域必须恰为闭集且两两不同（禁把两态合并成一值），实测=' + JSON.stringify(states));
  for (const v of readings) assert.equal(v.ok, true, '五态**全部**是「通过」：ok 恒 true');
});

test('D-5 读数确定：同一夹具连调两次 JSON 逐字相等（禁时间戳 / 随机数进 warnings）', () => {
  const bid = mkBatch('b-determinism');
  writeGapList(bid, templateBody());
  const a = gapOf(bid);
  const b = gapOf(bid);
  assert.equal(JSON.stringify(a), JSON.stringify(b), '两次调用读数须逐字相等');
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// D-6 只读零写入、读出口在 gate_status 的 lane 投影
// ═══════════════════════════════════════════════════════════════════════════════════════
test('D-6 读出口：正常分支与 orphan 分支**都**带 gapList，gate_status 回执每 lane 带该键', async () => {
  const bid = mkBatch('b-projection', ['e1', 'e2']);
  writeGapList(bid, VALID_BODY);
  const out = await gateStatusTool.execute({ batchId: bid, session: S }, {});
  assert.ok(out.lanes.length > 0, '前置：须有 lane 行');
  for (const lane of out.lanes) {
    assert.equal(Object.prototype.hasOwnProperty.call(lane, 'gapList'), true,
      'lane 行缺 gapList 键（读出口未接线）: ' + lane.lane);
    assert.equal(lane.gapList.state, 'valid', 'lane ' + lane.lane + ' 的读数应与批级同一份 corpus 同值');
  }
  // orphan 分支（lane 不在 wavePlan.tasks）：漏接线时此处即红（第二形态）
  const orphan = await gateStatusTool.execute({ batchId: bid, lane: 'no-such-lane', session: S }, {});
  assert.equal(orphan.lanes[0].gates, 'orphan', '前置：须判为 orphan 分支');
  assert.equal(Object.prototype.hasOwnProperty.call(orphan.lanes[0], 'gapList'), true,
    'orphan 分支缺 gapList 键 ⇒ 悬空 lane 上看不到读数');
  assert.equal(orphan.lanes[0].gapList.state, 'valid');
});

test('D-6 只读零写入：调校验器不改批文件 mtime、不追加事件', () => {
  const bid = mkBatch('b-zero-write');
  writeGapList(bid, templateBody());
  const file = store.batchFile(S, bid);
  const mtimeBefore = fs.statSync(file).mtimeMs;
  const eventsBefore = store.readBatch(S, bid).events.length;
  gapOf(bid);
  gapOf(bid);
  assert.equal(fs.statSync(file).mtimeMs, mtimeBefore, '校验器不得写盘（批文件 mtime 必须不变）');
  assert.equal(store.readBatch(S, bid).events.length, eventsBefore, '校验器不得落事件（纯读数）');
});

test('D-6 / RK-8 读放大：一次批投影只读一次 gap-list（与「逐 lane 外壳」读数对照）', async () => {
  const lanes = ['e1', 'e2', 'e3'];
  const bid = mkBatch('b-read-amp', lanes);
  const gapFile = writeGapList(bid, templateBody());
  const original = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = function countedRead(file, ...rest) {
    if (typeof file === 'string' && path.resolve(file) === path.resolve(gapFile)) reads += 1;
    return original.apply(this, [file, ...rest]);
  };
  try {
    const laneCount = Object.keys(store.readBatch(S, bid).lanes).length;
    // ① 桩有效性自证：逐 lane 外壳（改前的逐 lane 形态）读数 = lane 数
    reads = 0;
    for (const lane of Object.keys(store.readBatch(S, bid).lanes)) store.gateStatus(S, bid, lane);
    const perLaneReads = reads;
    assert.equal(perLaneReads, laneCount, '桩须能观测到逐 lane 外壳的 N 次读盘（否则本用例恒绿）');
    // ② 目标断言：批级单点读数**少于** lane 数（不随 lane 数增长；上界由 lane 数派生，不写死常数）
    reads = 0;
    store.gateStatusMapOfBatch(S, bid);
    const batchLevelReads = reads;
    assert.equal(batchLevelReads < laneCount, true,
      '批级投影读盘（' + batchLevelReads + '）必须少于 lane 数（' + laneCount + '）= 逐 lane 形态的读盘量');
  } finally {
    fs.readFileSync = original;
  }
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// 正交性：不改 acceptance-cover 判定链（读数不参与任何门）
// ═══════════════════════════════════════════════════════════════════════════════════════
test('正交：读数面与 `GATE_ACCEPTANCE_UNCOVERED` 判定面互不混流（读数无门禁码、门返回体无读数键）', () => {
  const bid = mkBatch('b-orthogonal');
  writeGapList(bid, templateBody());
  // ① 读数面：无 `code` / 无拒态字段（它是读数，不是门）
  const view = gapOf(bid);
  assert.equal(Object.prototype.hasOwnProperty.call(view, 'code'), false, '读数不得带门禁码（不是拒态）');
  assert.equal(view.ok, true);
  // ② 门面：`checkAcceptanceCoverage` 的返回体不得混入本校验器的读数键
  const batch = store.readBatch(S, bid);
  const verdict = gates.checkAcceptanceCoverage(S, bid, batch, 'e1', null, null);
  for (const key of ['gapList', 'gapState', 'missing', 'lint', 'blocking', 'followup']) {
    assert.equal(Object.prototype.hasOwnProperty.call(verdict, key), false,
      '门返回体混入读数键 `' + key + '` ⇒ 两套语义混流（门族键集须逐字不变）');
  }
  assert.equal(verdict.ok, true, 'prims 未注入 ⇒ 该门按其既有 skipped 口径放行（本批零改动）');
});
