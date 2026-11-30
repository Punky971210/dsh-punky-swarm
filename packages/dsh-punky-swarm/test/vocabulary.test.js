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

// test/vocabulary.test.js —— R1「契约三小件」·词表与契约面（exec-1 lane）
// ─────────────────────────────────────────────────────────────────────────────
// 被检面 = `lib/state/vocabulary.json`（新，词表真源）+ `lib/state/vocabulary.js`（新，唯一读端）。
// 判据来源：`docs/r1-blueprint-spec.md` §2.1(e) 读取器冻结契约 4 条 + §3 S-④ + §2.1(b)(c) 条目 schema/状态机。
//
// 覆盖口径（逐条可机检，**全部纯函数级 / 临时根级**，不碰包内 `lib/state/vocabulary.json` 交付物文件）：
//   A. 交付物本体：schema 自洽、`entries` 判据（R1 冻结空表）、meta.counts、键序、sources 证据锚在场
//   B. 读端契约 1 fail-closed：缺失 / JSON 坏 / schema 不过 ⇒ `ok:false` 且不抛
//   C. 读端契约 2 单例缓存：key = 绝对路径 + mtime + size（同 flows.js:66 CACHE 形），改文件即时生效
//   D. 读端契约 3 停用≠删除：`tokensOfKind` **含** `enabled:false`（S-④ ①）；写端过滤两态可分（S-④ ②）
//   E. 读端契约 4 零副作用：只读往返后交付物文件字节不变，且返回形态极简（无写句柄）
//   F. `validateVocabulary` 内部一致性：唯一性 / 字段缺失 / 枚举 / 未知 kind；`replacedBy` 悬空校验
//      已于 2026-12-01 批 `punky-slim-exec-20261201`（D-05）随列一并删除 ⇒ F7 改为「已删列不再是校验面」
//      的 absence 断言（填悬空引用亦不拒 —— 若该校验回生，F7 必红）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  VOCABULARY_REL,
  VOCABULARY_KINDS,
  loadVocabulary,
  tokensOfKind,
  gateCodeKnown,
  reasonTokenKnown,
  validateVocabulary,
} from '../lib/state/vocabulary.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VOCAB_ABS = path.join(PKG_ROOT, 'lib', 'state', 'vocabulary.json');

// ── 夹具：临时根下造一份**隔离词表**（绝不写包内交付物文件）────────────────────
const TMP_ROOTS = [];
function tempRootTracked() {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-vocab-'));
  TMP_ROOTS.push(r);
  return r;
}
test.after(() => {
  for (const r of TMP_ROOTS) fs.rmSync(r, { recursive: true, force: true });
});

/** 写一份词表到临时根；`entries` 为本用例私有夹具（含 `enabled:false` 停用条目）。 */
function seedVocab(entries, metaOverride = {}) {
  const root = tempRootTracked();
  const doc = {
    $schema: 'dsh-punky-swarm/vocabulary@2',
    meta: {
      version: 1,
      updated: '2026-09-19',
      counts: { gateCodes: 86, reasonTokens: 45, ...metaOverride },
    },
    sources: [{ id: 'gate-entry', path: 'lib/state/gates.js', line: 30, note: 'GATE_* 拒码面（Entry 门）' }],
    entries,
  };
  const abs = path.join(root, VOCABULARY_REL);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(doc, null, 2), 'utf8');
  return { root, abs, doc };
}

const ENTRY_ACTIVE = {
  id: 'reason-no-such-token', code: 'no_such_token', label: '新增用例码', kind: 'reason',
  enabled: true, since: '0.4.4', deprecatedIn: null,
};
const ENTRY_RETIRED = {
  id: 'reason-legacy-token', code: 'legacy_token', label: '已停用码', kind: 'reason',
  enabled: false, since: '0.3.0', deprecatedIn: '0.4.4',
  note: '停用而非删除：既有产物仍解析通过',
};
const ENTRY_GATE = {
  id: 'gate-token-unknown', code: 'GATE_TOKEN_UNKNOWN', label: '未登记 token', kind: 'gate',
  enabled: true, since: '0.4.4', deprecatedIn: null,
};

// ─────────────────────────────────────────────────────────────────────────────
// A. 交付物本体（`lib/state/vocabulary.json`）
// ─────────────────────────────────────────────────────────────────────────────

test('A1 交付物在场且 JSON 可解析（UTF-8 无 BOM / LF）', () => {
  assert.ok(fs.existsSync(VOCAB_ABS), '须存在交付物 ' + VOCAB_ABS);
  const raw = fs.readFileSync(VOCAB_ABS);
  assert.notDeepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], '须 UTF-8 无 BOM');
  assert.equal(raw.includes(0x0d), false, '须 LF 行尾（不得含 CR）');
  assert.ok(JSON.parse(raw.toString('utf8')));
});

test('A2 `loadVocabulary()`（缺省 root=包根）读到交付物且 schema 自洽', () => {
  const d = loadVocabulary();
  assert.equal(d.ok, true, 'problems=' + JSON.stringify(d.problems));
  const v = validateVocabulary(d);
  assert.deepEqual(v, { ok: true, problems: [] });
});

test('A3 交付物 `entries` 已填**真值底料**（非空 ＋ 全表唯一 ＋ 口径 = kind:gate）', () => {
  const d = loadVocabulary();
  assert.ok(Array.isArray(d.entries));
  // 【2026-10-24 · 批 punky-iter-a-20261024 / pack2 裁决 Q-D 改判】底料不再是空表：受控词表由
  //   「R1 冻结空表」改为「按 `GateErrorCode` union 填真值」（底料源唯一 = union；禁按正则全仓灌）。
  //   空表语义不变：空表 ⇒ 全部 token 未登记 ⇒ **全拒**（见 `lib/state/vocabulary.js` 头注三档），
  //   故交付物**必须**非空 —— 空表是拒绝态，不是交付态。
  //   ⚠ 仍**不断言具体条目数**：该数随合法规约新增单调上升，写死会让邻居 lane 合法新增误红。
  //   规模真值口径归 `scripts/check-vocab-counts.mjs`（两侧运行期计算）与 `exec/e2-vocab.md` 读数表。
  assert.ok(d.entries.length > 0, '交付物 entries 不得为空（空表 = 全拒态，不是交付态）');
  const ids = new Set();
  const codes = new Set();
  for (const [i, e] of d.entries.entries()) {
    const at = `entries[${i}]`;
    assert.equal(e.kind, 'gate', at + ' 本批底料一律 kind:gate（底料源 = GateErrorCode union）');
    assert.match(String(e.since), /^v?\d+\.\d+\.\d+$/, at + '.since 须版本号口径：' + e.since);
    assert.equal(ids.has(e.id), false, at + '.id 全表唯一性冲突：' + e.id);
    assert.equal(codes.has(e.code), false, at + '.code 全表唯一性冲突：' + e.code);
    ids.add(e.id);
    codes.add(e.code);
  }
});

test('A4 顶层键序 = $schema→meta→sources→entries（避免清单抖动）', () => {
  const d = loadVocabulary();
  // 读端返回 = 判定位（ok/problems 在前）+ 词表四键（**原序**：blueprint §2.1(a) 冻结，防清单抖动）
  assert.deepEqual(Object.keys(d), ['ok', 'problems', '$schema', 'meta', 'sources', 'entries']);
  assert.equal(d.$schema, 'dsh-punky-swarm/vocabulary@2');
  assert.equal(d.meta.version, 2);
});

test('A5 `sources` 为**非空**证据锚数组（id/path/line/note 四字段齐）', () => {
  const d = loadVocabulary();
  assert.ok(Array.isArray(d.sources) && d.sources.length > 0);
  for (const s of d.sources) {
    assert.equal(typeof s.id, 'string');
    assert.match(s.id, /^[a-z][a-z0-9-]*$/);
    assert.equal(typeof s.path, 'string');
    assert.ok(fs.existsSync(path.join(PKG_ROOT, s.path)), '证据锚须在场：' + s.path);
    assert.equal(typeof s.line, 'number');
    assert.ok(s.line >= 1);
    assert.equal(typeof s.note, 'string');
    assert.ok(s.note.length > 0);
  }
});

test('A6 导出面 = 冻结 6 符号 + 2 常量（`node --check` 之外的形状判据）', () => {
  assert.equal(VOCABULARY_REL, 'lib/state/vocabulary.json');
  assert.deepEqual([...VOCABULARY_KINDS], ['gate', 'event', 'reason', 'role', 'section', 'element']);
  assert.ok(Object.isFrozen(VOCABULARY_KINDS), 'VOCABULARY_KINDS 须冻结');
  for (const f of [loadVocabulary, tokensOfKind, gateCodeKnown, reasonTokenKnown, validateVocabulary]) {
    assert.equal(typeof f, 'function');
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// B. 读端契约 1 —— fail-closed（缺失 / JSON 坏 / schema 不过 ⇒ ok:false 且不抛）
// ─────────────────────────────────────────────────────────────────────────────

test('B1 缺文件 ⇒ ok:false（不抛）；fail-closed 不等于「无词表则任意码合法」', () => {
  const root = tempRootTracked();
  const d = loadVocabulary({ root });
  assert.equal(d.ok, false);
  assert.ok(d.problems.length > 0, '须给出可读 problems');
  // fail-closed 的收紧面：词表不可用 ⇒ 未知 token **不**被判 known（调用方走告警通道，不得放宽）
  assert.notEqual(reasonTokenKnown('no_such_token', { root }).known, true);
});

test('B2 JSON 解析失败 ⇒ ok:false（不抛）', () => {
  const root = tempRootTracked();
  const abs = path.join(root, VOCABULARY_REL);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, '{ "entries": [ , not json', 'utf8');
  const d = loadVocabulary({ root });
  assert.equal(d.ok, false);
  assert.ok(d.problems.some((p) => /JSON/i.test(p)), 'problems 须点明 JSON 解析失败：' + JSON.stringify(d.problems));
});

test('B3 schema 不过（bogus kind）⇒ ok:false 且 problems 指明条目', () => {
  const { root } = seedVocab([{ ...ENTRY_ACTIVE, kind: 'bogus' }]);
  const d = loadVocabulary({ root });
  assert.equal(d.ok, false);
  assert.ok(d.problems.some((p) => p.includes('bogus')));
});

test('B4 `entries` 缺字段（无 deprecatedIn）⇒ ok:false', () => {
  const bad = { ...ENTRY_ACTIVE };
  delete bad.deprecatedIn;
  const { root } = seedVocab([bad]);
  assert.equal(loadVocabulary({ root }).ok, false);
});

// ─────────────────────────────────────────────────────────────────────────────
// C. 读端契约 2 —— 单例缓存 key = 绝对路径 + mtime + size（改文件即时生效）
// ─────────────────────────────────────────────────────────────────────────────

test('C1 命中缓存：同根两次加载返回**同一实例**（单例，省 IO）', () => {
  const { root } = seedVocab([ENTRY_ACTIVE]);
  const a = loadVocabulary({ root });
  const b = loadVocabulary({ root });
  assert.equal(a.ok, true);
  assert.equal(a, b, '同 key 须命中单例缓存');
});

test('C2 改文件即时生效（无需重启）：size 变 ⇒ 缓存失效、读到新内容', () => {
  const { root, abs } = seedVocab([ENTRY_ACTIVE]);
  // D 型夹具自证 → 改断被测行为：读到的词条就是写入的那条（期望来自输入侧 ENTRY_ACTIVE）
  assert.deepEqual(loadVocabulary({ root }).entries, [ENTRY_ACTIVE], '读到的词条须逐字 = 写入的 ENTRY_ACTIVE');
  const doc = JSON.parse(fs.readFileSync(abs, 'utf8'));
  doc.entries.push(ENTRY_RETIRED);
  fs.writeFileSync(abs, JSON.stringify(doc, null, 2), 'utf8');
  const after = loadVocabulary({ root });
  assert.notEqual(after, undefined);
  assert.deepEqual(after.entries, [ENTRY_ACTIVE, ENTRY_RETIRED], 'size/mtime 变 ⇒ 必须重读到新内容（两条逐字 = 写入侧）');
  assert.equal(after.ok, true);
});

test('C3 改文件即时生效：**同 size** 仅内容变（mtime 变）⇒ 缓存仍失效', () => {
  const { root, abs } = seedVocab([ENTRY_ACTIVE]);
  const before = loadVocabulary({ root });
  const raw = fs.readFileSync(abs, 'utf8');
  const next = raw.replace('新增用例码', '新增用例条'); // 同长度替换（CJK 5 字 ↔ 5 字 ⇒ 同字节数）
  assert.notEqual(next, raw, '夹具须真的改到内容');
  assert.equal(Buffer.byteLength(next, 'utf8'), Buffer.byteLength(raw, 'utf8'), '夹具须保持同 size（只验 mtime 维度）');
  fs.writeFileSync(abs, next, 'utf8'); fs.utimesSync(abs, new Date(), new Date(Date.now() + 1000)); // 显式推进 mtime：同 size 紧邻两次写盘在本机卷上可能得到**相同** stat 指纹（生产缓存键 = abs|mtimeNs|size，已 ns 级）⇒ 不推进则偶发命中旧缓存
  const after = loadVocabulary({ root });
  assert.notEqual(after, before, 'mtime 变 ⇒ 缓存必须失效');
});

test('C4 `force` 清缓存：同一文件强制重读得到新实例', () => {
  const { root } = seedVocab([ENTRY_ACTIVE]);
  const a = loadVocabulary({ root });
  const b = loadVocabulary({ root, force: true });
  assert.equal(b.ok, true);
  assert.notEqual(a, b, 'force 须绕过单例缓存');
});

test('C5 缓存按 root 隔离：两个临时根互不串味（key 含绝对路径）', () => {
  const x = seedVocab([ENTRY_ACTIVE]);
  const y = seedVocab([]);
  assert.deepEqual(loadVocabulary({ root: x.root }).entries, [ENTRY_ACTIVE], 'x 根读到的须是它的 ENTRY_ACTIVE（按 root 隔离）');
  assert.equal(loadVocabulary({ root: y.root }).entries.length, 0);
});

// ─────────────────────────────────────────────────────────────────────────────
// D. 读端契约 3 —— 停用≠删除（S-④ 两态可分）
// ─────────────────────────────────────────────────────────────────────────────

test('S-④① `tokensOfKind` **含** enabled:false 的 token（历史产物仍解析通过）', () => {
  const { root } = seedVocab([ENTRY_ACTIVE, ENTRY_RETIRED, ENTRY_GATE]);
  const reasons = tokensOfKind('reason', { root });
  assert.ok(reasons.has('no_such_token'));
  assert.ok(reasons.has('legacy_token'), '停用条目必须仍在读端索引内 ⇒ 禁用≠删除');
  assert.equal(tokensOfKind('gate', { root }).has('GATE_TOKEN_UNKNOWN'), true);
  assert.equal(tokensOfKind('event', { root }).has('whatever'), false);
});

test('S-④① `reasonTokenKnown(停用 token)` ⇒ known:true + restated:true（读端不拒）', () => {
  // 夹具须**自洽**：本表须整体通过 schema（否则 ok:false ⇒ 零索引 ⇒ 下面测的是 fail-closed 那档）
  const { root } = seedVocab([ENTRY_ACTIVE, ENTRY_RETIRED]);
  assert.equal(loadVocabulary({ root }).ok, true, '夹具自身须通过 schema（防「用坏夹具测出假绿/假红」）');
  const r = reasonTokenKnown('legacy_token', { root });
  assert.equal(r.known, true);
  assert.equal(r.restated, true, '停用条目须以 restated 位告知调用方「告警而非拒绝」');
  assert.equal(r.entry.id, 'reason-legacy-token');
});

test('S-④① 在用条目 ⇒ known:true + restated:false', () => {
  const { root } = seedVocab([ENTRY_ACTIVE]);
  const r = reasonTokenKnown('no_such_token', { root });
  assert.equal(r.known, true);
  assert.equal(r.restated, false);
});

test('S-④② 两态可分：**未登记** token ⇒ known:false（新写点被同一单点拒）', () => {
  const { root } = seedVocab([ENTRY_ACTIVE, ENTRY_RETIRED]);
  const r = reasonTokenKnown('never_registered', { root });
  assert.equal(r.known, false, '未登记即 unknown（Q-3=B 的收紧面）');
  assert.equal(r.entry, null);
  assert.equal(r.restated, false);
});

test('S-④② 空表（极端形态）⇒ 任何 token 都 unknown（空表 = 全拒，非放行）', () => {
  const { root } = seedVocab([]);
  assert.equal(reasonTokenKnown('no_such_token', { root }).known, false);
  assert.equal(gateCodeKnown('GATE_TOKEN_UNKNOWN', { root }).known, false);
  assert.equal(tokensOfKind('reason', { root }).size, 0);
});

test('`gateCodeKnown` 只认 kind=gate（跨 kind 不串味）', () => {
  const { root } = seedVocab([ENTRY_ACTIVE, ENTRY_GATE, ENTRY_RETIRED]);
  assert.equal(gateCodeKnown('GATE_TOKEN_UNKNOWN', { root }).known, true);
  assert.equal(gateCodeKnown('no_such_token', { root }).known, false, 'kind=reason 的码不得被 gate 判定面认领');
  assert.equal(reasonTokenKnown('GATE_TOKEN_UNKNOWN', { root }).known, false, 'kind=gate 的码不得被 reason 判定面认领');
});

test('入参非字符串 / 空串 ⇒ known:false（零副作用，不抛）', () => {
  const { root } = seedVocab([ENTRY_ACTIVE, ENTRY_GATE]);
  for (const bad of [null, undefined, 42, {}, '', '   ']) {
    assert.equal(gateCodeKnown(bad, { root }).known, false);
    assert.equal(reasonTokenKnown(bad, { root }).known, false);
  }
  assert.equal(tokensOfKind('bogus', { root }).size, 0);
});

// ─────────────────────────────────────────────────────────────────────────────
// E. 读端契约 4 —— 零副作用（不写盘 / 不发事件 / 不改状态）
// ─────────────────────────────────────────────────────────────────────────────

test('E1 只读往返后交付物文件**逐字节不变**（零副作用）', () => {
  const before = fs.readFileSync(VOCAB_ABS);
  const st1 = fs.statSync(VOCAB_ABS);
  loadVocabulary({ force: true });
  tokensOfKind('reason', { force: true });
  gateCodeKnown('GATE_TOKEN_UNKNOWN', { force: true });
  reasonTokenKnown('no_such_token', { force: true });
  validateVocabulary(loadVocabulary({ force: true }));
  const after = fs.readFileSync(VOCAB_ABS);
  const st2 = fs.statSync(VOCAB_ABS);
  assert.equal(Buffer.compare(before, after), 0, '读端不得写盘');
  assert.equal(st1.mtimeMs, st2.mtimeMs, '读端不得触碰 mtime');
});

test('E2 返回形态极简：loadVocabulary 无写句柄、无事件出口（纯数据）', () => {
  const d = loadVocabulary();
  for (const k of Object.keys(d)) {
    const v = d[k];
    assert.ok(['string', 'number', 'object', 'boolean'].includes(typeof v) || Array.isArray(v));
    assert.notEqual(typeof v, 'function', '不得返回函数型句柄：' + k);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// F. `validateVocabulary` 内部一致性（纯函数，夹具直传对象）
// ─────────────────────────────────────────────────────────────────────────────

function docOf(entries) {
  return {
    $schema: 'dsh-punky-swarm/vocabulary@2',
    meta: { version: 1, updated: '2026-09-19', counts: { gateCodes: 86, reasonTokens: 45 } },
    sources: [{ id: 'gate-entry', path: 'lib/state/gates.js', line: 30, note: 'GATE_* 拒码面（Entry 门）' }],
    entries,
  };
}

test('F1 合规 doc ⇒ {ok:true, problems:[]}（含停用条目）', () => {
  assert.deepEqual(validateVocabulary(docOf([ENTRY_ACTIVE, ENTRY_RETIRED, ENTRY_GATE])), { ok: true, problems: [] });
  assert.deepEqual(validateVocabulary(docOf([])), { ok: true, problems: [] });
});

test('F2 非对象 / $schema 版本锚错 ⇒ ok:false', () => {
  assert.equal(validateVocabulary(null).ok, false);
  assert.equal(validateVocabulary('x').ok, false);
  assert.equal(validateVocabulary({}).ok, false);
  const d = docOf([]);
  d.$schema = 'dsh-punky-swarm/vocabulary@3';
  assert.equal(validateVocabulary(d).ok, false);
});

test('F3 id / code 重复 ⇒ ok:false（唯一性）', () => {
  assert.equal(validateVocabulary(docOf([ENTRY_ACTIVE, { ...ENTRY_GATE, id: ENTRY_ACTIVE.id }])).ok, false);
  assert.equal(validateVocabulary(docOf([ENTRY_ACTIVE, { ...ENTRY_GATE, code: ENTRY_ACTIVE.code }])).ok, false);
});

test('F4 id 非 kebab-case / label 超 40 字 / since 非版本号 ⇒ ok:false', () => {
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, id: 'Bad_Id' }])).ok, false);
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, label: 'x'.repeat(41) }])).ok, false);
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, since: 'v0.4' }])).ok, false);
});

test('F5 kind ∉ 6 值枚举 ⇒ ok:false；enabled 非布尔 ⇒ ok:false', () => {
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, kind: 'nope' }])).ok, false);
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, enabled: 'true' }])).ok, false);
});

test('F6 enabled:false 但 deprecatedIn:null ⇒ ok:false（停用必须有停用版本）', () => {
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, enabled: false, deprecatedIn: null }])).ok, false);
});

test('F7 已删列（D-05）：`replacedBy` 不再是校验面 —— 填悬空引用亦判合规（校验回生即红）', () => {
  // 2026-12-01 批 `punky-slim-exec-20261201`（D-05）：该列已从词表删除，shape 校验与悬空引用校验一并删除。
  //   判据 = **零语义消费**（e4 两向构造：填本表已存在 id ⇒ 门行为与空值逐字相同）⇒ 该列唯一副作用是
  //   「填错 ⇒ 整表不可用 + fail-open 放行」，故删列 + 删校验。本用例是 absence 锁：
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, replacedBy: 'ghost-entry' }])).ok, true,
    '悬空引用不得再被拒（悬空校验已随列删除）');
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, replacedBy: 42 }])).ok, true,
    '非 null/非字符串亦不得再被拒（shape 校验已随列删除）');
  // 对照：其余形状判据仍在役（防「整个 validate 被削掉」被本条读成假绿）
  assert.equal(validateVocabulary(docOf([{ ...ENTRY_ACTIVE, since: 'v0.4' }])).ok, false,
    '对照：since 形态判据须仍在役');
});

test('F8 meta.counts 缺项 / sources 空 ⇒ ok:false', () => {
  const d1 = docOf([]);
  delete d1.meta.counts.reasonTokens;
  assert.equal(validateVocabulary(d1).ok, false);
  const d2 = docOf([]);
  d2.sources = [];
  assert.equal(validateVocabulary(d2).ok, false);
});
