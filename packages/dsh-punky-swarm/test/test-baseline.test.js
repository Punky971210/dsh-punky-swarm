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

// 批次 `core-techdebt-close-20260915` · lane e2：**测试基线校验用例**。
//
// 为什么需要它：`test/gates.test.js` / `test/gate-flows.test.js` / `test/gate-techdebt-red.test.js`
// 在本仓 **git untracked** ⇒ 没有历史 diff，「删断言」这类退化只能在事后靠人工回忆间接举证。
// 本用例把 `baselines/test-baseline.json` 变成不依赖 git 追踪状态的对照线：**断言调用数低于基线即红**，
// 并打印逐文件 diff（谁少了多少）。它不是替代代码评审，只兜住「静默删断言」这一种退化。
// 批次 `engine-review-fix-a-20260915` · lane e6 补第二条腿（B5）：**恒真形态命中数高于基线即红**——
// 原口径只看调用数，`assert.equal(x, 期望)` 换成 `assert.ok(true)` 时调用数不变 ⇒ 0 漂移、全绿；
// 现在同参自比 / 常量真值会被记进 `tautologies` 指标并点名到行（见 §7）。
//
// 口径（与生成器共用 `scripts/baseline-snapshot-core.mjs`，避免两边算法漂移）：
//   tests/asserts/todos 均为**源码词法调用点数**（注释与字符串内的同名字样不计），不是运行器计数。
//   故本文件**不写死总量常量**——基线会因合法新增而更新，写死常量会让用例因自身或邻居 lane 的改动而失效。
//
// 显式更新通道（防静默；三条同时满足才生效）：
//   1. 环境变量 `BASELINE_UPDATE=1`（或 `true`）
//   2. 环境变量 `BASELINE_UPDATE_REASON="<变更事由>"`（人类可读，写进基线 `reason` 字段）
//   3. 本进程不是 `node:test` 的用例子进程（`NODE_TEST_CONTEXT` 未设）
//   或直接跑生成器：`node scripts/baseline-snapshot.mjs --reason "<事由>"`
//   —— 更新时**打印完整变化清单**（逐文件 + 总量），不静默。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASELINE_REL_PATH,
  compareBaseline,
  countSource,
  diffBaseline,
  findRepoRoot,
  listTestFiles,
  scanTree,
  serializeBaseline,
  sortKeysDeep,
} from '../scripts/baseline-snapshot-core.mjs';
// E5-1/E5-3（批 punky-dep-link-repair）：旧基线按 Q-B 删除 ⇒ 每个 `readBaseline` 承接点前置**显式 RED** 守卫
//   （缺文件 ⇒ `assert.fail` 且消息点名裁决与修复出口；**禁** `skip`）。文件在场时语义零变更。
import { baselineMissingMessage, requireBaseline } from './helpers/baseline-guard.mjs';

const ROOT = findRepoRoot(path.dirname(fileURLToPath(import.meta.url)));
const BASELINE_ABS = path.join(ROOT, BASELINE_REL_PATH);

/** 合成基线：只带 totals/files，够 `compareBaseline` 判读即可（不碰真实基线文件）。 */
function syntheticBaseline(totals, files = {}) {
  return { schema: 1, kind: 'test-baseline', totals, files };
}

/** 归一化更新事由（留痕纪律的实现点：空事由不落盘）。 */
function normalizeUpdateReason(reason) {
  return String(reason ?? '').trim();
}

/** 变化清单渲染（更新通道与失败信息共用，保证「看得懂」）。 */
function renderChanges(changes) {
  return changes
    .map((f) => `${f.kind} ${f.file} ${Object.entries(f.delta).map(([k, v]) => k + '=' + v).join(' ')}`)
    .join('\n');
}

/**
 * H-3（`punky-housekeeping-20261023`）：从 `filesChanged` 里剔出 `added`。
 * 判据面 = 补集（changed ∪ removed）必须为空 —— 合法新增用例文件放行，
 * 既有用例的指标变化与文件消失照旧必红（牙齿不因放行新增而削弱）。
 * 为什么不改内核：严格性只来自本文件 e2-1，内核 `compareBaseline` 本来就允许 added/removed。
 */
function notAddedChanges(cmp) {
  return cmp.filesChanged.filter((f) => f.kind !== 'added');
}

// ── 1. 基线自洽：与真实测试树逐文件一致 ─────────────────────────────────
test('e2-1 基线自洽：baselines/test-baseline.json 与当前 test/ 树逐文件一致（0 漂移 / 0 告警）', () => {
  // E5-1：旧基线按用户裁决 Q-B 删除、Q-C 暂不落新基线 ⇒ 本守卫**显式 RED**（消息点名裁决与修复出口），不静默 skip。
  assert.ok(fs.existsSync(BASELINE_ABS), baselineMissingMessage('e2-1 基线自洽'));
  const raw = fs.readFileSync(BASELINE_ABS, 'utf8');
  assert.ok(!raw.startsWith('\uFEFF'), 'UTF-8 无 BOM');
  assert.ok(!raw.includes('\r\n'), 'LF 行尾');
  assert.equal(raw, serializeBaseline(JSON.parse(raw)), '键排序稳定（重新序列化后逐字节一致，可 diff）');
  assert.ok(raw.endsWith('\n'), '末尾保留单个 LF');

  const baseline = requireBaseline(ROOT, 'e2-1 基线自洽');
  assert.equal(baseline.schema, 1);
  assert.equal(baseline.kind, 'test-baseline');

  const scan = scanTree(ROOT);
  const cmp = compareBaseline(baseline, scan);
  // 判据（H-3）：**仅 added 放行**（lane 合法新增用例文件），changed / removed 仍必红 ——
  //   「既有用例的指标不得静默变化」的可见性不因放行新增而削弱。
  const notAdded = notAddedChanges(cmp);
  assert.deepEqual(notAdded, [], `既有用例的指标不得变化（仅新增文件放行）；实际差异：\n${renderChanges(notAdded)}`);
  assert.deepEqual(cmp.warnings, [], '无用例数 / test.todo 数下降告警');
  assert.equal(cmp.ok, true);
  assert.ok(
    cmp.asserts.current >= baseline.totals.asserts,
    `断言总数不得低于基线（允许新增用例抬高）：current=${cmp.asserts.current} baseline=${baseline.totals.asserts}`,
  );
  assert.equal(typeof baseline.totals.tautologies, 'number', '基线含恒真形态指标（B5 新增口径，缺则旧基线未重生成）');
  assert.ok(
    cmp.tautologies.current <= baseline.totals.tautologies,
    `恒真形态命中数不得高于基线（与内核 ok 同口径）：current=${cmp.tautologies.current} baseline=${baseline.totals.tautologies}`,
  );
  const scannedFileCount = listTestFiles(ROOT).length;
  assert.ok(
    baseline.totals.files <= scannedFileCount,
    `基线文件数不得多于当前扫描文件数（允许新增用例文件）：baseline=${baseline.totals.files} current=${scannedFileCount}`,
  );
  const sum = Object.values(scan.files).reduce((a, f) => a + f.asserts, 0);
  assert.equal(scan.totals.asserts, sum, '逐文件断言数之和 == 扫描总量（自洽性，不跨基线）');
});

// ── 1b. H-3 判据放宽：仅 added 放行（changed / removed 仍是牙） ────────────
// 背景：放宽前「逐文件零漂移」逼得每批由 Leader 重冻基线，任何 lane 合法新增一个用例文件都红。
// 但放宽只能发生在 **added** 这一档：既有用例的指标变化（删断言/加断言/行数变）与文件消失
// 都必须照旧红，否则「静默删断言」这条被守住的退化面就会被新判据放跑。
test('e2-11 放行新增：纯新增用例文件不判红，且 filesChanged 如实含 1 条 added（是「剔出来」不是「看不见」）', () => {
  const baseline = syntheticBaseline(
    { files: 1, tests: 1, todos: 0, asserts: 9, tautologies: 0, lines: 20, blankLines: 0 },
    { 'test/old.test.js': { tests: 1, todos: 0, asserts: 9, tautologies: 0, lines: 20, blankLines: 0 } },
  );
  const current = {
    files: {
      'test/old.test.js': baseline.files['test/old.test.js'],
      'test/new.test.js': { tests: 1, todos: 0, asserts: 4, tautologies: 0, lines: 10, blankLines: 0 },
    },
    totals: { files: 2, tests: 2, todos: 0, asserts: 13, tautologies: 0, lines: 30, blankLines: 0 },
  };
  const cmp = compareBaseline(baseline, current);
  assert.equal(cmp.ok, true, '纯新增 ⇒ 内核判绿（断言总数抬高，下界仍成立）');
  assert.deepEqual(notAddedChanges(cmp), [], 'e2-1 的新判据：剔出 added 后为空 ⇒ 绿');
  assert.deepEqual(cmp.filesChanged.map((f) => f.file), ['test/new.test.js'], '差分里仍看得见它（放行 ≠ 看不见）');
  assert.equal(cmp.filesChanged[0].kind, 'added', '放行的只是 added 这一档');
  assert.equal(cmp.filesChanged[0].file, 'test/new.test.js', '点名到新增文件');
  assert.equal(cmp.asserts.delta, 4, '新增用例的断言数如实计入总量增量');
});

test('e2-12 判红不变：既有用例文件的断言数增减与文件消失都不放行（changed / removed 是 H-3 的牙）', () => {
  const baseline = syntheticBaseline(
    { files: 2, tests: 2, todos: 0, asserts: 8, tautologies: 0, lines: 30, blankLines: 0 },
    {
      'test/a.test.js': { tests: 1, todos: 0, asserts: 4, tautologies: 0, lines: 15, blankLines: 0 },
      'test/b.test.js': { tests: 1, todos: 0, asserts: 4, tautologies: 0, lines: 15, blankLines: 0 },
    },
  );
  const a = baseline.files['test/a.test.js'];

  // ① 既有文件断言数下降（删断言）⇒ changed，必红
  const shrunk = {
    files: {
      'test/a.test.js': { ...a, asserts: 2, lines: 13 },
      'test/b.test.js': baseline.files['test/b.test.js'],
    },
    totals: { files: 2, tests: 2, todos: 0, asserts: 6, tautologies: 0, lines: 28, blankLines: 0 },
  };
  const cmpShrunk = compareBaseline(baseline, shrunk);
  assert.deepEqual(cmpShrunk.filesChanged.map((f) => f.file), ['test/a.test.js'], '只点名真正变化的文件');
  assert.equal(cmpShrunk.filesChanged[0].kind, 'changed', '既有文件被改 ⇒ changed');
  assert.equal(cmpShrunk.filesChanged[0].delta.asserts, -2, '缺口数量如实给出');
  assert.deepEqual(notAddedChanges(cmpShrunk).map((c) => c.file), ['test/a.test.js'], 'changed（减）不得被放行 ⇒ e2-1 仍红');

  // ② 既有文件断言数上升（加断言）⇒ 同样 changed、同样必红：放行的是「新增文件」，不是「既有文件多写」
  const grown = {
    files: {
      'test/a.test.js': { ...a, asserts: 6, lines: 17 },
      'test/b.test.js': baseline.files['test/b.test.js'],
    },
    totals: { files: 2, tests: 2, todos: 0, asserts: 10, tautologies: 0, lines: 32, blankLines: 0 },
  };
  const cmpGrown = compareBaseline(baseline, grown);
  assert.deepEqual(cmpGrown.filesChanged.map((f) => f.file), ['test/a.test.js']);
  assert.equal(cmpGrown.filesChanged[0].kind, 'changed');
  assert.equal(cmpGrown.filesChanged[0].delta.asserts, 2, '增量也如实点名（两方向都可见）');
  assert.deepEqual(notAddedChanges(cmpGrown).map((c) => c.file), ['test/a.test.js'], 'changed（增）不得被放行 ⇒ e2-1 仍红');

  // ③ 文件消失 ⇒ removed，必红
  const dropped = {
    files: { 'test/a.test.js': a },
    totals: { files: 1, tests: 1, todos: 0, asserts: 4, tautologies: 0, lines: 15, blankLines: 0 },
  };
  const cmpDropped = compareBaseline(baseline, dropped);
  assert.deepEqual(cmpDropped.filesChanged.map((f) => f.file), ['test/b.test.js']);
  assert.equal(cmpDropped.filesChanged[0].kind, 'removed', '文件消失 ⇒ removed');
  assert.equal(cmpDropped.filesChanged[0].file, 'test/b.test.js', '点名到被删文件');
  assert.deepEqual(notAddedChanges(cmpDropped).map((c) => c.file), ['test/b.test.js'], 'removed 不得被放行 ⇒ e2-1 仍红（AC-H3-3）');
});

// ── 2. 判红：断言调用数下降 ⇒ 逐文件 diff 点名 ──────────────────────────
test('e2-2 判红：断言总数低于基线 ⇒ ok:false，且逐文件 diff 点名到文件与数量', () => {
  const scan = scanTree(ROOT);
  const base = requireBaseline(ROOT, 'e2-2 判红（断言总数低于基线）');
  // 【2026-09-27 漂移免疫】合成基线锚到 **live scan**（`scan.totals.asserts + 1`）而非落盘基线值：
  //   本用例测的是**比较器**的判红语义（「基线高于实测 ⇒ 必须红」），与「基线文件是否与当前测试树逐字节一致」
  //   是两件事——后者由 e2-1 单点负责。锚落盘基线会让本用例在**基线尚未重生成的窗口**里假红（断言数只会增），
  //   命题未变、断言未删，只是把合成输入改成自洽形态。
  // 合成输入同时锚定 tests/tautologies（与 live scan 一致）⇒ 「只把 asserts 抬高 1」这一**单变量**成立，
  //   下方 `cmp.tests.delta === 0`（用例数未变不误报）才是在测比较器、而不是在测基线是否新鲜。
  const lowered = {
    ...base,
    totals: { ...base.totals, asserts: scan.totals.asserts + 1, tests: scan.totals.tests, tautologies: scan.totals.tautologies },
  };
  const cmp = compareBaseline(lowered, scan);
  assert.equal(cmp.ok, false, '断言数低于基线必须判红');
  assert.equal(cmp.asserts.delta, -1, '差值如实为 -1');
  assert.equal(cmp.tests.delta, 0, '用例数未变时不误报');

  // diff 点名：把基线某文件的断言数调高 3 ⇒ 该文件出现在 filesChanged 且 delta.asserts = -3
  const victim = Object.keys(scan.files).sort()[0];
  const raised = {
    ...base,
    totals: { ...base.totals, asserts: base.totals.asserts + 3 },
    files: { ...base.files, [victim]: { ...base.files[victim], asserts: base.files[victim].asserts + 3 } },
  };
  const cmp2 = compareBaseline(raised, scan);
  const hit = cmp2.filesChanged.find((f) => f.file === victim);
  assert.ok(hit, `diff 必须点名 ${victim}`);
  assert.equal(hit.delta.asserts, -3, '点名文件给出断言缺口数量');
});

// ── 3. 误报边界（规格 §2.3）：合法重构不误红 ────────────────────────────
// 【B-13 修复，2026-11-14】本用例原断言「用例数下降只告警不判红」——该口径使「tests 不得减少」
//   这条验收判据没有机械强制力：`--check` 对「只删 tests 不删 asserts」零红、退出码 0，
//   删掉整份用例文件也拦不住。现将用例总数纳入与断言总数同档的判据（见 compareBaseline 注释）；
//   合法重构（合并/拆分用例）表现为**总数不变**的重排，故总量判据不误报。
//   `test.todo` 数下降**仍只告警**（todo 转真用例或删一条 todo 都不改变实际断言覆盖）。
test('e2-3 判红口径（B-13）：用例数低于基线 ⇒ 判红；test.todo 下降仍只告警', () => {
  const current = syntheticBaseline({ files: 1, tests: 4, todos: 0, asserts: 10, lines: 40, blankLines: 0 }, {
    'test/merged.test.js': { tests: 4, todos: 0, asserts: 10, lines: 40, blankLines: 0 },
  });
  const baseline = syntheticBaseline({ files: 1, tests: 12, todos: 2, asserts: 10, lines: 90, blankLines: 5 }, {
    'test/merged.test.js': { tests: 12, todos: 2, asserts: 10, lines: 90, blankLines: 5 },
  });
  const cmp = compareBaseline(baseline, current);
  assert.equal(cmp.ok, false, '用例数低于基线 ⇒ 判红（B-13：「tests 不得减少」须有机械强制力）');
  assert.equal(cmp.tests.delta, -8, '用例数缺口如实给出');
  assert.equal(cmp.asserts.delta, 0, '断言总数不变——这正是原口径的盲区（只掉用例也必红）');
  const warningKind = (w) => (w.includes('用例数') ? 'tests' : w.includes('test.todo') ? 'todos' : 'other');
  assert.deepEqual(
    cmp.warnings.map(warningKind).sort(),
    ['tests', 'todos'],
    '仍如实列告警（定位用、不替代判红）：恰「用例数」与「test.todo」各一条，不混入第三类、不重复',
  );
  assert.ok(cmp.warnings.some((w) => w.includes('用例数')));
  assert.ok(cmp.warnings.some((w) => w.includes('test.todo')));
});

test('e2-4 误报边界：文件拆分/重命名（断言总数不变）不误红，且不产生告警', () => {
  const current = syntheticBaseline({ files: 2, tests: 3, todos: 0, asserts: 9, lines: 30, blankLines: 0 }, {
    'test/big-part-a.test.js': { tests: 2, todos: 0, asserts: 5, lines: 20, blankLines: 0 },
    'test/big-part-b.test.js': { tests: 1, todos: 0, asserts: 4, lines: 10, blankLines: 0 },
  });
  const baseline = syntheticBaseline({ files: 1, tests: 3, todos: 0, asserts: 9, lines: 30, blankLines: 0 }, {
    'test/big.test.js': { tests: 3, todos: 0, asserts: 9, lines: 30, blankLines: 0 },
  });
  const cmp = compareBaseline(baseline, current);
  assert.equal(cmp.ok, true, '断言总数持平 ⇒ 拆文件不该红（文件名是组织方式，不是覆盖度）');
  assert.deepEqual(cmp.warnings, [], '新增/移除文件不产生「用例数下降」告警');
  assert.deepEqual(
    cmp.filesChanged.map((f) => f.kind).sort(),
    ['added', 'added', 'removed'],
    '变化如实列出（2 新增 1 移除）但不阻断',
  );
});

test('e2-5 误报边界：同一测试树自身对照时整批 diff 为空（机制不引入噪声）', () => {
  const scan = scanTree(ROOT);
  const cmp = compareBaseline(scan, scan);
  assert.equal(cmp.ok, true);
  assert.deepEqual(cmp.filesChanged, [], '同源对照 ⇒ 零差异');
  assert.deepEqual(cmp.warnings, []);
  assert.equal(cmp.asserts.delta, 0);
});

// ── 4. 更新通道留痕：变化清单人可读，不静默 ─────────────────────────────
test('e2-6 更新通道留痕：diffBaseline 给出逐文件 + 总量两级变化清单', () => {
  const before = syntheticBaseline({ files: 1, tests: 1, todos: 0, asserts: 4, lines: 10, blankLines: 1 }, {
    'test/x.test.js': { tests: 1, todos: 0, asserts: 4, lines: 10, blankLines: 1 },
  });
  const after = syntheticBaseline({ files: 2, tests: 2, todos: 1, asserts: 7, lines: 22, blankLines: 2 }, {
    'test/x.test.js': { tests: 1, todos: 0, asserts: 3, lines: 12, blankLines: 1 },
    'test/y.test.js': { tests: 1, todos: 1, asserts: 4, lines: 10, blankLines: 1 },
  });
  const d = diffBaseline(before, after);
  assert.deepEqual(
    d.totals,
    { tests: 1, todos: 1, asserts: 3, tautologies: 0, lines: 12, blankLines: 1 },
    '总量级 delta 齐备',
  );
  assert.deepEqual(
    d.files,
    [
      { file: 'test/x.test.js', kind: 'changed', delta: { asserts: -1, lines: 2 } },
      { file: 'test/y.test.js', kind: 'added', delta: { tests: 1, todos: 1, asserts: 4, lines: 10, blankLines: 1 } },
    ],
    '逐文件级 delta 只列真正变化的指标，且按路径排序',
  );
  assert.deepEqual(
    renderChanges(d.files),
    'changed test/x.test.js asserts=-1 lines=2\nadded test/y.test.js tests=1 todos=1 asserts=4 lines=10 blankLines=1',
    '留痕文本人可读（更新通道原样打印这段）',
  );
  assert.deepEqual(
    diffBaseline(after, after),
    { files: [], totals: { tests: 0, todos: 0, asserts: 0, tautologies: 0, lines: 0, blankLines: 0 } },
    '无变化 ⇒ 空清单',
  );
});

// ── 5. 更新通道的准入判据（空事由不许静默更新） ─────────────────────────
test('e2-7 更新通道准入：事由为空即拒（禁止静默更新基线）', () => {
  assert.equal(normalizeUpdateReason('  '), '', '空白事由归一化为空');
  assert.equal(normalizeUpdateReason(undefined), '');
  assert.equal(normalizeUpdateReason(' 合法重构：拆分 gates 用例 '), '合法重构：拆分 gates 用例');
  assert.equal(normalizeUpdateReason('x').length > 0, true);
});

// ── 6. 内核口径可判（词法屏蔽 + 四指标） ────────────────────────────────
test('e2-8 内核口径：注释与字符串里的 test(/assert. 不计，test.todo 与顶层 test 分列', () => {
  const src = [
    "// test('注释里的不算', () => { assert.ok(1) });",
    "const s = \"test('字符串里的也不算', () => { assert.equal(1, 1) });\";",
    "test.todo('待办：不算用例但单独计 todo');",
    "test('真用例', () => {",
    '  assert.ok(true);',
    '  assert.strictEqual(1, 1);',
    '});',
    '',
  ].join('\n');
  const stat = countSource(src);
  assert.equal(stat.tests, 1, '只有顶层真 test 计数');
  assert.equal(stat.todos, 1, 'test.todo 单列');
  assert.equal(stat.asserts, 2, '注释/字符串里的 assert 不计，真断言 2 条');
  assert.equal(stat.lines, 8, '四指标之一：物理行数');
  assert.equal(stat.blankLines, 1, '空白行单列');
});

test('e2-9 内核口径：模板串插值体内外分别处理（回归：整段反引号区被误屏蔽会让计数假降）', () => {
  const src = "const a = `文本 assert.equal(1, 1); 不是代码`; assert.ok(a, `${a} 插值内的 assert.ok(1) 也不是代码`);\n";
  const stat = countSource(src);
  assert.equal(stat.asserts, 1, '模板串文本与插值串内的 assert 均不计，串外真断言计 1');
  assert.equal(stat.lines, 2, '单个 LF ⇒ 2 行（词法口径不影响行数指标）');
  assert.equal(stat.tests, 0, '模板串里的 test( 字样同样不计');
});

test('e2-10 内核：sortKeysDeep 递归排序（基线可 diff 的实现前提）', () => {
  const obj = { z: 1, a: { y: 2, b: 3 } };
  // 期望由**源对象自己的键**派生（升序），不写死键名清单：换排序契约才可能红，加键不会假红。
  assert.deepEqual(Object.keys(sortKeysDeep(obj)), [...Object.keys(obj)].sort(), '顶层键名顺序 == 源键名升序');
  assert.deepEqual(Object.keys(sortKeysDeep(obj).a), [...Object.keys(obj.a)].sort(), '嵌套层同样按源键名升序');
  const text = serializeBaseline({ b: 1, a: 2 });
  assert.ok(text.indexOf('"a"') < text.indexOf('"b"'), '序列化后键名升序');
  assert.deepEqual(sortKeysDeep([{ b: 1, a: 2 }]), [{ a: 2, b: 1 }], '数组内对象同样排序');
});

// ── 7. 恒真形态启发式（B5：等价替换绕过护栏） ───────────────────────────
// 来源（对抗评审实测）：把 `assert.equal(x, 期望)` 换成 `assert.ok(true)` ⇒ 断言调用数不变、
// 基线 0 漂移、用例全绿——护栏只兜「删断言」，不兜「把断言写成恒真」。
// 本组用例把「恒真形态命中数」并入判据：① 命中要能被**点名到行**（RED 面）；② 正常断言不得误报（GREEN 面）。

/** 构造样本源码：数组元素都是字符串字面量 ⇒ 本文件自身不会被启发式自计（与 §6 同款手法）。 */
function sample(lines) {
  return lines.concat(['']).join('\n');
}

test('e6-1 恒真形态命中：assert.ok(恒真常量) ⇒ 计入 tautologies（调用数不变也被看见）', () => {
  const FIXTURE = ["test('t', () => {", '  assert.ok(true);', '  assert.ok(1);', '  assert.ok(!false);', '});'];
  const stat = countSource(sample(FIXTURE));
  // 期望值**由夹具派生**：夹具里每条 `assert.ok(` 在本口径下都是恒真常量 ⇒ 命中应与之逐条对应。
  //   这样加/删夹具断言行时期望自动跟随，不会因为「数字是快照」而假红。
  const expectedLines = FIXTURE.map((line, i) => [i + 1, line])
    .filter(([, line]) => /assert\.ok\(/.test(line))
    .map(([n]) => n);
  // 总数同样**由夹具派生**（清册漏列，Leader 放行）：夹具里有几条断言、几条恒真，就从夹具算出几。
  const fixtureAsserts = FIXTURE.filter((line) => /assert\./.test(line)).length;
  assert.equal(stat.asserts, fixtureAsserts, '调用数 == 夹具里的断言调用数（这正是原护栏看不见的绕过机理：数没变、内容恒真）');
  assert.equal(stat.tautologies, expectedLines.length, '恒真命中数 == 夹具里的恒真断言条数（派生，非快照）');
  assert.deepEqual(
    stat.tautologyHits.map((h) => h.kind),
    expectedLines.map(() => 'ok-const-true'),
    '形态名可读，供 --check 打印（条数由夹具派生）',
  );
  assert.deepEqual(
    stat.tautologyHits.map((h) => h.line),
    expectedLines,
    '命中行 === 夹具里恒真断言所在行（全覆盖且不多报）',
  );
});

test('e6-2 恒真形态命中：同参自比 assert.equal(a, a) / strictEqual / 成员链', () => {
  const FIXTURE = [
    "test('t', () => {",
    '  assert.equal(v, v);',
    '  assert.strictEqual(v, v);',
    '  assert.deepEqual(o.a, o.a);',
    '});',
  ];
  const stat = countSource(sample(FIXTURE));
  // 期望条数由夹具派生的断言行数决定（不写死数组字面量；重复项保留 ⇒ 禁 Set 去重）。
  const assertLines = FIXTURE.filter((line) => /assert\.(equal|strictEqual|deepEqual)\(/.test(line));
  // 总数同样**由夹具派生**（清册漏列，Leader 放行）
  assert.equal(stat.asserts, assertLines.length, '调用数 == 夹具里的断言调用数（派生，非快照）');
  assert.equal(stat.tautologies, assertLines.length, '无副作用可复现表达式两侧自比 ⇒ 求值必然相同（条数由夹具派生）');
  assert.deepEqual(stat.tautologyHits.map((h) => h.kind), assertLines.map(() => 'eq-same-ident'), '每一条 `eq-same-ident` 对应夹具里一条同参自比断言');
});

test('e6-3 恒真形态命中：同字面量自比（strictEqual(1, 1) / 同字符串）', () => {
  const FIXTURE = ["test('t', () => {", '  assert.strictEqual(1, 1);', "  assert.equal('x', 'x');", '});'];
  const stat = countSource(sample(FIXTURE));
  // 命中原文的**口径**：内核回报的是断言调用原文，行尾分号被剥掉 ⇒ 期望值按同口径从夹具派生。
  const assertLines = FIXTURE.filter((line) => /assert\./.test(line)).map((line) => line.trim().replace(/;$/, ''));
  assert.equal(stat.tautologies, assertLines.length, '两侧同一字面量 ⇒ 恒真（条数由夹具派生，非快照）');
  assert.deepEqual(stat.tautologyHits.map((h) => h.kind), assertLines.map(() => 'eq-same-literal'), '形态名逐条对应夹具断言（条数由夹具派生）');
  // 原写法 `hits[1].text === "assert.equal('x','x')"`：位置下标 + 期望原文双魔数，且只核第 2 条。
  //   改为**逐条原文身份**：命中原文数组 === 夹具里断言行的原文（trim 后）。
  assert.deepEqual(stat.tautologyHits.map((h) => h.text), assertLines, '命中原文逐条 === 夹具断言原文（--check 点名可读，不止第 2 条）');
});

test('e6-4 放行：正常断言（不同标识符 / 动态条件 / 带副作用调用）不误报', () => {
  const stat = countSource(
    sample([
      "test('t', () => {",
      '  assert.equal(actual, expected);',
      '  assert.ok(count > 0);',
      '  assert.deepEqual(r.body, EXPECTED);',
      '  assert.equal(nextId(), nextId());',
      '  assert.strictEqual(list.length, 2);',
      '});',
    ]),
  );
  assert.equal(stat.asserts, 5, '正常断言照常计数');
  assert.equal(stat.tautologies, 0, 'GREEN：零误报（含 assert.ok(x > 0) 这类动态条件）');
  // 原 `assert.deepEqual(stat.tautologyHits, [], '无命中明细')` 已删：内核单点 `tautologies = tautologyHits.length`
  //   ⇒ 上一行的 `tautologies === 0` 已完全覆盖「零命中」，该行只是同一事实的规模快照副本。
});

test('e6-5 口径一致：注释 / 字符串 / 模板串文本里的恒真形态不计（与 asserts 同款屏蔽）', () => {
  const stat = countSource(
    sample([
      "test('t', () => {",
      '  // assert.ok(true); 注释里的同形字样不算',
      '  const s = "assert.equal(v, v)";',
      '  const t = `assert.ok(1) 模板串文本`;',
      '  assert.ok(real);',
      '});',
    ]),
  );
  assert.equal(stat.asserts, 1, '只有真断言计数');
  assert.equal(stat.tautologies, 0, '非代码区的恒真形态不计（防「写段说明文字就误红」）');
});

test('e6-6 判红：恒真形态命中数高于基线 ⇒ ok:false，且逐文件点名', () => {
  const base = syntheticBaseline(
    { files: 1, tests: 1, todos: 0, asserts: 4, tautologies: 0, lines: 10, blankLines: 0 },
    { 'test/x.test.js': { tests: 1, todos: 0, asserts: 4, tautologies: 0, lines: 10, blankLines: 0 } },
  );
  const current = {
    ...base,
    totals: { ...base.totals, tautologies: 1 },
    files: { 'test/x.test.js': { ...base.files['test/x.test.js'], tautologies: 1 } },
  };
  const cmp = compareBaseline(base, current);
  assert.equal(cmp.ok, false, '恒真形态增加 ⇒ 判红（等价替换不得静默通过）');
  assert.deepEqual(cmp.tautologies, { baseline: 0, current: 1, delta: 1 }, '缺口数量如实给出');
  assert.equal(cmp.asserts.delta, 0, '断言调用数不变——绕过机理如实呈现');
  assert.deepEqual(
    cmp.filesChanged,
    [{ file: 'test/x.test.js', kind: 'changed', delta: { tautologies: 1 } }],
    '逐文件点名到「谁新增了恒真断言」',
  );
});

test('e6-7 边界：存量恒真形态与命中数下降都不判红（判据是「上升」而非「存在」）', () => {
  const base = syntheticBaseline(
    { files: 1, tests: 1, todos: 0, asserts: 4, tautologies: 2, lines: 10, blankLines: 0 },
    { 'test/x.test.js': { tests: 1, todos: 0, asserts: 4, tautologies: 2, lines: 10, blankLines: 0 } },
  );
  assert.equal(compareBaseline(base, base).ok, true, '与基线持平 ⇒ 不红（存量入库后不再阻断前进）');
  const lower = {
    ...base,
    totals: { ...base.totals, tautologies: 0 },
    files: { 'test/x.test.js': { ...base.files['test/x.test.js'], tautologies: 0 } },
  };
  assert.equal(compareBaseline(base, lower).ok, true, '命中数下降 ⇒ 不红');
  assert.equal(compareBaseline(base, lower).tautologies.delta, -2, '下降幅度如实为 -2');
});

test('e6-8 真实树：基线 tautologies 自洽，且命中明细可点名（文件 + 行 + 形态）', () => {
  const baseline = requireBaseline(ROOT, 'e6-8 真实树 tautologies 自洽');
  const scan = scanTree(ROOT);
  assert.equal(baseline.totals.tautologies, scan.totals.tautologies, '总量与基线一致（0 漂移的一部分）');
  const sum = Object.values(scan.files).reduce((a, f) => a + f.tautologies, 0);
  assert.equal(sum, scan.totals.tautologies, '逐文件命中数之和 == 总量');
  const hitFiles = Object.keys(scan.tautologyHits);
  assert.equal(
    hitFiles.length,
    Object.values(scan.files).filter((f) => f.tautologies > 0).length,
    '有命中的文件与明细视图一一对应（明细不入基线 JSON，避免换行抖动）',
  );
  for (const rel of hitFiles) {
    assert.equal(scan.tautologyHits[rel].length, scan.files[rel].tautologies, `${rel} 明细条数 == 计数`);
    for (const h of scan.tautologyHits[rel]) {
      assert.ok(h.line >= 1 && typeof h.kind === 'string' && h.text.startsWith('assert.'), `${rel}:${h.line} 明细字段齐备`);
    }
  }
});

// ── 8. 更新通道的实际执行（仅在本进程 + 已武装 + 有事由时） ──────────────
const UPDATE_ARMED = process.env.BASELINE_UPDATE === '1' || process.env.BASELINE_UPDATE === 'true';
if (UPDATE_ARMED && process.env.NODE_TEST_CONTEXT === undefined) {
  const reason = normalizeUpdateReason(process.env.BASELINE_UPDATE_REASON);
  if (reason === '') {
    throw new Error('BASELINE_UPDATE 需要 BASELINE_UPDATE_REASON（拒绝静默更新基线）');
  }
  // E5-3 逐点核：本处 `existsSync` 三元**不是**「缺则放行的静默读」——它是**写通道**（显式更新基线）
  //   的自举分支：三前提齐备才进入（`BASELINE_UPDATE` + `BASELINE_UPDATE_REASON` + 非用例子进程），
  //   缺基线时以空骨架起算并**打印逐文件变化清单**（不静默）。若在此加 `assert.fail`，
  //   重冻新基线的唯一受准通道会被自己锁死（Q-C 之后 Leader 仍须能落新基线）。
  //   故本处保留三元语义，仅把读口换成守卫版（在场时逐字等价）。
  const before = fs.existsSync(BASELINE_ABS)
    ? requireBaseline(ROOT, '更新通道（BASELINE_UPDATE）自举')
    : syntheticBaseline({ files: 0, tests: 0, todos: 0, asserts: 0, lines: 0, blankLines: 0 });
  const scan = scanTree(ROOT);
  const after = {
    ...before,
    files: scan.files,
    totals: scan.totals,
    reason,
    generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
  fs.writeFileSync(BASELINE_ABS, serializeBaseline(after), 'utf8');
  const d = diffBaseline(before, after);
  const signed = (n) => (n >= 0 ? '+' : '') + n;
  process.stdout.write('[test-baseline] 显式更新基线（留痕）：' + reason + '\n');
  process.stdout.write(
    `[test-baseline]   totals: tests=${signed(d.totals.tests)} asserts=${signed(d.totals.asserts)} ` +
      `todos=${signed(d.totals.todos)} lines=${signed(d.totals.lines)}\n`,
  );
  if (d.files.length === 0) process.stdout.write('[test-baseline]   （逐文件无变化）\n');
  for (const f of d.files) {
    process.stdout.write(`[test-baseline]   ${f.kind} ${f.file} ${JSON.stringify(f.delta)}\n`);
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// -06 基线新鲜度门（防御性加固）：把 `scripts/baseline-snapshot.mjs --check` 的等价能力
//   搬进 `npm test` 链 ＋ 补「基线内部自洽」。**定性：加固，不是修一条已证实的漏**
//   （p1 实测：`--check` EXIT=0、`diffBaseline` 已含 lines/blankLines ⇒ 上批 audit 的
//   「静默滞后」叙述未复现）。
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * 基线新鲜度漂移（-06）：把「基线 files」与「实测 scan files」**逐文件逐字段**比对，
 * 覆盖全部 6 个 metrics（含 `lines`/`blankLines` —— e2-1 只把它当 changed 的副作用，没有独立诊断）。
 * 纯函数：只吃两个对象 ⇒ 负例可完全不碰磁盘与 `baselines/**`。
 */
function freshnessDrift(baseline, scan) {
  const METRICS = ['tests', 'todos', 'asserts', 'tautologies', 'lines', 'blankLines'];
  const drift = [];
  for (const rel of Object.keys(baseline.files ?? {}).sort()) {
    const b = baseline.files[rel];
    const a = scan.files?.[rel];
    if (!a) { drift.push(`${rel}: 基线条目在场但实测缺失`); continue; }
    for (const m of METRICS) {
      if ((b?.[m] ?? 0) !== (a?.[m] ?? 0)) drift.push(`${rel}: ${m} baseline=${b?.[m] ?? 0} scan=${a?.[m] ?? 0}`);
    }
  }
  return drift;
}

/** 基线**内部**自洽：totals 必须等于 files 逐文件求和（与当前树无关，查的是基线自己）。 */
function baselineTotalsDrift(baseline) {
  const METRICS = ['tests', 'todos', 'asserts', 'tautologies', 'lines', 'blankLines'];
  const drift = [];
  const files = baseline.files ?? {};
  if ((baseline.totals?.files ?? 0) !== Object.keys(files).length) {
    drift.push(`totals.files=${baseline.totals?.files ?? 0} ≠ files 条目数 ${Object.keys(files).length}`);
  }
  for (const m of METRICS) {
    const sum = Object.values(files).reduce((acc, f) => acc + (f?.[m] ?? 0), 0);
    if ((baseline.totals?.[m] ?? 0) !== sum) drift.push(`totals.${m}=${baseline.totals?.[m] ?? 0} ≠ 逐文件求和 ${sum}`);
  }
  return drift;
}

test('e2-13 基线新鲜度：baseline.files 与实测 scan 逐文件逐字段全等（6 metrics 含 lines/blankLines）', () => {
  const drift = freshnessDrift(requireBaseline(ROOT, 'e2-13 基线新鲜度'), scanTree(ROOT));
  assert.deepEqual(drift, [], `基线已滞后于实测 test/ 树（须由 Leader 重跑 scripts/baseline-snapshot.mjs 重冻）：\n${drift.join('\n')}`);
});

test('e2-14 基线内部自洽：totals 等于 files 逐文件求和（与当前树无关）', () => {
  const drift = baselineTotalsDrift(requireBaseline(ROOT, 'e2-14 基线内部自洽'));
  assert.deepEqual(drift, [], `基线自身算错（不依赖当前树）：\n${drift.join('\n')}`);
});

test('e2-15 有牙：给基线某文件 lines +4 ⇒ freshnessDrift 必须报 1 条（e2-13 的负例对照）', () => {
  const baseline = JSON.parse(JSON.stringify(requireBaseline(ROOT, 'e2-15 有牙（e2-13 负例对照）')));
  const anyRel = Object.keys(baseline.files).sort()[0];
  baseline.files[anyRel].lines += 4;                        // 模拟 audit 描述的「滞后 lines +4」
  const drift = freshnessDrift(baseline, scanTree(ROOT));
  process.stdout.write('[e2-15] 内存副本注入 lines+4 ⇒ 新门检出漂移：' + JSON.stringify(drift) + '\n');
  assert.ok(drift.some((d) => d.includes(anyRel) && d.includes('lines')), `未捕捉 lines 滞后：${JSON.stringify(drift)}`);
  assert.equal(drift.filter((d) => d.startsWith(anyRel)).length, 1, '同文件只报 1 条（噪声受控）');
});
