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

// test/machine-rules-completeness.test.js —— 批 `punky-wave2b-settle-gates-20261125` · lane `E1`（B-3.b）
//
// 判据源：`plan/spec-20261125-wave2b.md` §方案·四 ＋ §验收标准 C（AC-B3B-1..5）。
//
// 反例如何能红（逐条可证伪，禁恒真）：
//   · 断言写成「总是通过」⇒ 四类反例全红；
//   · 断言写成「总是抛」⇒ 两张默认表与三分类正例红；
//   · 照搬 ACE 的「非终态须有成功 + 失败两条出边、不得有未绑定判定值的额外出边」
//     ⇒ `running→paused` / `paused→running` / `idle→running` 三条**合法**边会把默认表判红（AC-B3B-3）；
//   · 把控制边写成内联数组（非具名常量）⇒ `opts.controlEdges` 缺失用例红（须显式拒，禁静默按空数组放行）；
//   · 断言产出 `GATE_` 码 ⇒ 码面前缀断言红（本批刻意不产 GATE_ 码，与既有 throw 同形）。
//
// 纪律：不写「用例数 / 断言数」型断言；判据写集合成员关系与类别词相等。
//   `loadRules` 的**覆盖分支**刻意不断言完备性（棘轮收紧可合法产生「全部出边为推进边」的中间态、
//   `allowRelax` 逃逸可引入未知 target）—— 理由与取证见本批 `exec/e1-settle-gates.md`「B-3.b 覆盖表边界」。
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assertTransitionTableComplete,
  VERDICT_TARGETS,
  CONTROL_EDGES,
  PROGRESS_EDGES,
  DEFAULT_MEMBER_RULES,
  DEFAULT_BATCH_RULES,
  DEFAULT_RULES_VERSION,
  loadRules,
} from '../lib/state/machine-rules.js';
import { MEMBER_TRANSITIONS, BATCH_TRANSITIONS } from '../lib/schema.js';

/** 取一张表的结构副本（值数组也复制 ⇒ 断言不改动 schema 常量本身）。 */
const copyOf = (table) => Object.fromEntries(Object.entries(table).map(([k, v]) => [k, [...v]]));

const hasEdge = (table, from, to) => Array.isArray(table[from]) && table[from].includes(to);

/** 普通 Error（无 `GATE_` 前缀）—— 与 `validateOverride` 棘轮同形。 */
const isPlainError = (e) => {
  assert.equal(String(e?.message ?? e).startsWith('GATE_'), false,
    '本断言刻意不产 GATE_ 码（与棘轮同形）：' + String(e?.message ?? e));
  return true;
};

// ══ 正例：两张默认表通过（AC-B3B-1）══════════════════════════════════════════════════════════════
test('default-tables-pass [AC-B3B-1] 两张默认表现值 ⇒ 断言零 throw（且 DEFAULT_* 与 schema 常量同引用）', () => {
  assert.equal(DEFAULT_MEMBER_RULES, MEMBER_TRANSITIONS, '前置：默认成员表 = schema 常量（同引用）');
  assert.equal(DEFAULT_BATCH_RULES, BATCH_TRANSITIONS, '前置：默认批次表 = schema 常量（同引用）');
  assert.doesNotThrow(() => assertTransitionTableComplete(DEFAULT_MEMBER_RULES, { kind: 'member', controlEdges: CONTROL_EDGES.member }));
  assert.doesNotThrow(() => assertTransitionTableComplete(DEFAULT_BATCH_RULES, { kind: 'batch', controlEdges: CONTROL_EDGES.batch }));
});

test('verdict-targets-match-default-terminals [AC-B3B-1 前置取证] 默认表的「出边为空」键集 == VERDICT_TARGETS[kind]（集合相等，双向）', () => {
  const terminalsOf = (table) => Object.keys(table).filter((s) => table[s].length === 0).sort();
  assert.deepEqual(terminalsOf(DEFAULT_MEMBER_RULES), [...VERDICT_TARGETS.member].sort(),
    '成员表终态集必须与 VERDICT_TARGETS.member 集合相等');
  assert.deepEqual(terminalsOf(DEFAULT_BATCH_RULES), [...VERDICT_TARGETS.batch].sort(),
    '批次表终态集必须与 VERDICT_TARGETS.batch 集合相等');
});

// ══ 语义修正正例：控制边不得误伤（AC-B3B-3，这是「不得照搬 ACE」的可核证据）══════════════════════
test('control-edges-not-misjudged [AC-B3B-3] 含 running→paused / paused→running / idle→running 的表 ⇒ 零 throw', () => {
  // 前置取证：这三条边**确实在**默认表里（否则本用例是空转）
  assert.equal(hasEdge(DEFAULT_BATCH_RULES, 'running', 'paused'), true, '前置：batch running→paused 存在');
  assert.equal(hasEdge(DEFAULT_BATCH_RULES, 'paused', 'running'), true, '前置：batch paused→running 存在');
  assert.equal(hasEdge(DEFAULT_MEMBER_RULES, 'idle', 'running'), true, '前置：member idle→running 存在');
  // 判据：存在这些边仍然零 throw（照搬 ACE 的「额外出边即违规 / 非终态须成功+失败两条」会在此处红）
  assert.doesNotThrow(() => assertTransitionTableComplete(DEFAULT_BATCH_RULES, { kind: 'batch', controlEdges: CONTROL_EDGES.batch }));
  assert.doesNotThrow(() => assertTransitionTableComplete(DEFAULT_MEMBER_RULES, { kind: 'member', controlEdges: CONTROL_EDGES.member }));
});

test('three-class-constants-are-named-frozen [AC-B3B-3 具名常量] 三张边分类表齐备且冻结（禁内联数组）', () => {
  for (const [name, constTable] of [['VERDICT_TARGETS', VERDICT_TARGETS], ['CONTROL_EDGES', CONTROL_EDGES], ['PROGRESS_EDGES', PROGRESS_EDGES]]) {
    assert.equal(Object.isFrozen(constTable), true, name + ' 必须冻结');
    for (const kind of ['batch', 'member']) {
      assert.equal(Array.isArray(constTable[kind]), true, name + '.' + kind + ' 必须是数组');
    }
  }
  // 控制边白名单内容可核（成员侧含恢复专用 idle→running）
  assert.equal(CONTROL_EDGES.member.some(([f, t]) => f === 'idle' && t === 'running'), true,
    'CONTROL_EDGES.member 必须含 idle→running（恢复专用源态）');
  assert.equal(CONTROL_EDGES.batch.some(([f, t]) => f === 'running' && t === 'paused'), true,
    'CONTROL_EDGES.batch 必须含 running→paused');
});

// ══ 反例之一：非终态缺判定出边（会锁死）═════════════════════════════════════════════════════════
test('neg-missing-verdict-edge [AC-B3B-2①] running 只剩推进边 ⇒ throw 且消息含「缺判定边」', () => {
  const table = copyOf(DEFAULT_MEMBER_RULES);
  table.running = ['review']; // 删掉 failed / skipped 两条判定边
  assert.throws(
    () => assertTransitionTableComplete(table, { kind: 'member', controlEdges: CONTROL_EDGES.member }),
    (e) => isPlainError(e) && /缺判定边/.test(String(e.message)),
  );
});

// ══ 反例之二：未绑定判定值的额外出边 ═════════════════════════════════════════════════════════════
test('neg-unbound-edge [AC-B3B-2②] 加 running→archived（三类都不属于）⇒ throw 且消息含「未绑定」', () => {
  const table = copyOf(DEFAULT_BATCH_RULES);
  table.running = [...table.running, 'archived']; // archived 既非终态/控制边/推进边
  assert.throws(
    () => assertTransitionTableComplete(table, { kind: 'batch', controlEdges: CONTROL_EDGES.batch }),
    (e) => isPlainError(e) && /未绑定/.test(String(e.message)),
  );
});

// ══ 反例之三：自环 ════════════════════════════════════════════════════════════════════════════════
test('neg-self-loop [AC-B3B-2③] running 自指 ⇒ throw 且消息含「自环」', () => {
  const table = copyOf(DEFAULT_MEMBER_RULES);
  table.running = [...table.running, 'running'];
  assert.throws(
    () => assertTransitionTableComplete(table, { kind: 'member', controlEdges: CONTROL_EDGES.member }),
    (e) => isPlainError(e) && /自环/.test(String(e.message)),
  );
});

// ══ 反例之四：终态集与判定目标集不等（双向）═══════════════════════════════════════════════════════
test('neg-terminal-mismatch [AC-B3B-2④] 多一个非判定终态 ⇒ throw 且消息含「终态集」', () => {
  const extra = copyOf(DEFAULT_MEMBER_RULES);
  extra.archived = []; // 多一个出边为空的键 ⇒ 终态集多一件
  assert.throws(
    () => assertTransitionTableComplete(extra, { kind: 'member', controlEdges: CONTROL_EDGES.member }),
    (e) => isPlainError(e) && /终态集/.test(String(e.message)),
  );
  const missing = copyOf(DEFAULT_BATCH_RULES);
  missing.running = ['paused', 'aborted']; // 先把指向 complete 的边摘掉（否则先命中「未绑定」而非「终态集」）
  delete missing.complete; // 少一个终态键
  assert.throws(
    () => assertTransitionTableComplete(missing, { kind: 'batch', controlEdges: CONTROL_EDGES.batch }),
    (e) => isPlainError(e) && /终态集/.test(String(e.message)),
  );
});

// ══ 结构判据（C1）：plain object / 数组 / 去重 / 非空字符串 ═══════════════════════════════════════
test('structure-fail-closed [C1] 非 plain object / 非数组 / 重复 target / 非字符串 target ⇒ 各自 throw（普通 Error）', () => {
  const opts = { kind: 'member', controlEdges: CONTROL_EDGES.member };
  assert.throws(() => assertTransitionTableComplete(null, opts), isPlainError);
  assert.throws(() => assertTransitionTableComplete(['running'], opts), isPlainError);
  assert.throws(() => assertTransitionTableComplete('running', opts), isPlainError);
  const notArray = copyOf(DEFAULT_MEMBER_RULES);
  notArray.running = 'review';
  assert.throws(() => assertTransitionTableComplete(notArray, opts), isPlainError);
  const dup = copyOf(DEFAULT_MEMBER_RULES);
  dup.running = ['review', 'review'];
  assert.throws(() => assertTransitionTableComplete(dup, opts), isPlainError);
  const nonString = copyOf(DEFAULT_MEMBER_RULES);
  nonString.running = ['review', 42];
  assert.throws(() => assertTransitionTableComplete(nonString, opts), isPlainError);
});

// ══ opts：kind / controlEdges 必填（缺省即拒，禁静默按空数组放行）════════════════════════════════
test('opts-required [C1] controlEdges 缺失 / 非法 ⇒ 普通 Error（不静默按空数组放行）；kind 非法 ⇒ 普通 Error', () => {
  assert.throws(() => assertTransitionTableComplete(DEFAULT_MEMBER_RULES, { kind: 'member' }),
    (e) => isPlainError(e) && /controlEdges/.test(String(e.message)));
  assert.throws(() => assertTransitionTableComplete(DEFAULT_MEMBER_RULES, { kind: 'member', controlEdges: 'idle->running' }),
    (e) => isPlainError(e) && /controlEdges/.test(String(e.message)));
  assert.throws(() => assertTransitionTableComplete(DEFAULT_MEMBER_RULES, { controlEdges: CONTROL_EDGES.member }),
    (e) => isPlainError(e) && /kind/.test(String(e.message)));
  assert.throws(() => assertTransitionTableComplete(DEFAULT_MEMBER_RULES, { kind: 'member', controlEdges: [['idle']] }),
    isPlainError);
});

// ══ 加载期与默认分支：已接线（L2）＋ 取值口径不变 ✅ ═════════════════════════════════════════════
test('load-rules-default-branch-green [AC-B3B-1 接线面] loadRules 缺省/空 ratchet ⇒ 默认表 + 指纹不变', () => {
  for (const cfg of [undefined, {}, { ratchet: {} }, { ratchet: { allowRelax: true } }]) {
    const rules = loadRules(cfg);
    assert.equal(rules.memberRules, DEFAULT_MEMBER_RULES, '缺省分支须返回默认成员表（同引用）');
    assert.equal(rules.batchRules, DEFAULT_BATCH_RULES, '缺省分支须返回默认批次表（同引用）');
    assert.equal(rules.version, DEFAULT_RULES_VERSION, '版本口径（指纹）不得因断言接入而改变');
    assert.equal(rules.source, 'default');
  }
});

test('ratchet-tightening-boundary [R-1 零改动面] 覆盖表只做棘轮：收紧到「全部出边为推进边」与 allowRelax 逃逸均照旧放行', () => {
  // 边界取证（**刻意的口径**，见本批 exec 产物「B-3.b 覆盖表边界」）：
  //   ① `pending: ['running']` —— 棘轮收紧删掉两条判定边，仍可经 running→review→merged 到终局；
  //   ② `review: ['merged','rework'] + allowRelax` —— 既有逃逸门允许引入表外 target。
  //   两者都是既有绿用例的形态 ⇒ 覆盖分支**不得**套用完备性断言（否则即改动棘轮语义，违 R-1）。
  assert.doesNotThrow(() => loadRules({ ratchet: { memberRules: { pending: ['running'] } } }));
  assert.doesNotThrow(() => loadRules({ ratchet: { memberRules: { review: ['merged', 'rework'] }, allowRelax: true } }));
  assert.doesNotThrow(() => loadRules({ ratchet: { batchRules: { running: ['paused'] } } }));
});
