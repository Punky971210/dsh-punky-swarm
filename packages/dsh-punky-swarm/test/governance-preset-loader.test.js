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

// Step2 preset 装载单测（T-3）：preset-loader（registry/装载/形状/坏目录容错）+
//   resolveGovernanceConfig preset 装载语义（展开/拼接/拒绝/回退/warn 被调断言/EXPECT_DEFAULTS 回归）。
// 纪律：直引 ../lib/governance/*.js 编译产物（npm run build 回拷 .js）；fixture 按实现行为断言。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveGovernanceConfig, validateRuleTable, validatePresetRules, validateToolBanEntries, validateToolBanTable } from '../lib/governance/config.js';
import { loadPresetFile, loadPresetTable, PRESET_IDS, PRESETS_DIR } from '../lib/governance/preset-loader.js';

// ── 真实 preset 表（包内 presets/hook-rules/ 四文件，随 npm test 构建后目录恒定）──
// 双表：TABLE = 参数级规则面（l1/l2）；BAN_TABLE = 第三类工具黑名单面（l3-tool-ban）；compose 组合项已废除
const REAL = loadPresetTable();
const TABLE = REAL.table;
const BAN_TABLE = REAL.banTable;

// 最小合法规则（过 validatePresetRules 的形状基线；violations.code 与规则 id 不强绑定——引擎按 category 消费）
function rule(id, over = {}) {
  return { id, tools: ['bash'], match: { path: '/cmd', op: 'regex', pattern: 'rm -rf' }, violations: [{ code: id, category: 'hard', message: 'm' }], ...over };
}
function wrapper(rules, metaOver = {}) {
  return JSON.stringify({ _meta: { presetId: 'x', schemaVersion: 1, ...metaOver }, rules });
}
// 第三类判定面 wrapper（toolBan 面；l3-tool-ban.json 的文件形态）
function banWrapper(toolBan, metaOver = {}) {
  return JSON.stringify({ _meta: { presetId: 'x', schemaVersion: 1, ...metaOver }, toolBan });
}
// 最小合法黑名单条目（过 validateToolBanEntries 形状基线）
function banEntry(id, over = {}) {
  return { id, tool: 'pwsh', behavior: 'file-write', code: id, category: 'hard', message: 'm', ...over };
}

function freshTmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'punky-preset-loader-'));
}

// ── 判据辅助（数量 → 身份/连通性）──
// 纪律：数量不作为判据本体（规模数字一变就打红，且 length===N 证不出「是哪一条」）。
// 这里一律锚「id 集合相等」，并在失败时给**双向差集诊断**（缺 [..] / 多 [..]）——失败消息必须点名缺的那一条。
function idSetDiff(actual, expected) {
  const a = new Set(actual);
  const e = new Set(expected);
  return { missing: [...e].filter((x) => !a.has(x)), extra: [...a].filter((x) => !e.has(x)) };
}
function assertSameIdSet(actualIds, expectedIds, label) {
  const { missing, extra } = idSetDiff(actualIds, expectedIds);
  assert.deepEqual(
    { missing, extra },
    { missing: [], extra: [] },
    `${label}：两侧 id 集须相等（缺 [${missing.join(', ')}] / 多 [${extra.join(', ')}]）`
  );
}
// 源侧独立取件：直读 preset JSON（裸 JSON.parse，**不经 loader**）⇒ 与 loader 输出构成「两条不同代码路径」的连通性对照。
// 这样断言不再是「数字对不对」，而是「loader 有没有把源文件里的条目原样搬出来（含分派到正确的表）」。
function sourcePresetIds(file, field) {
  const obj = JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, file), 'utf8'));
  return (obj[field] ?? []).map((x) => x.id);
}

test('L-1 注册枚举：PRESET_IDS = 4 注册 id（l1/l2 + 第三类 l3-tool-ban + l5-wait-ban；compose 组合项已废除）；PRESETS_DIR 指向随包 presets/hook-rules', () => {
  assert.deepEqual([...PRESET_IDS], ['l1-sensitive', 'l2-resource', 'l3-tool-ban', 'l5-wait-ban']);
  assert.equal(path.basename(PRESETS_DIR), 'hook-rules');
  assert.equal(path.basename(path.dirname(PRESETS_DIR)), 'presets');
  for (const id of PRESET_IDS) {
    assert.equal(fs.existsSync(path.join(PRESETS_DIR, id + '.json')), true, `${id}.json 存在`);
  }
});

test('L-2 loadPresetTable()：双表分派（rules 面 2 id + toolBan 面 l3/l5 两 id）、_meta 剥离、errors 空', () => {
  // rules 面：l1/l2 —— l3-tool-ban / l5-wait-ban 无 rules ⇒ 不入 table（catalog 计数由两表并计）
  assert.deepEqual(Object.keys(REAL.table), ['l1-sensitive', 'l2-resource']);
  // toolBan 面（第三类判定面）：l3-tool-ban（写通道路由）+ l5-wait-ban（等待能力禁用，2026-09-26 新增）
  assert.deepEqual(Object.keys(REAL.banTable), ['l3-tool-ban', 'l5-wait-ban']);
  assert.deepEqual(REAL.errors, []);
  // 数量 → 连通性：loader 输出的 id 集须与源文件（裸 JSON.parse）的 id 集**相等**。
  // 两侧走不同代码路径 ⇒ 少解析一条 / 漏 id / 把 l3 分派错表都会让差集非空而红（旧 `length===12` 只报「数字不对」，点不出哪条）。
  assertSameIdSet(REAL.table['l1-sensitive'].map((r) => r.id), sourcePresetIds('l1-sensitive.json', 'rules'), 'L1 规则面装载连通性');
  assertSameIdSet(REAL.table['l2-resource'].map((r) => r.id), sourcePresetIds('l2-resource.json', 'rules'), 'L2 规则面装载连通性');
  // L3：`length===1` 只证「没多」，证不出「是哪一条」⇒ 升格为集合相等且仅该 id（id 由源文件派生，零硬编码）。
  assertSameIdSet(REAL.banTable['l3-tool-ban'].map((e) => e.id), sourcePresetIds('l3-tool-ban.json', 'toolBan'), 'L3 工具黑名单面装载连通性（恰为源文件声明的那一条）');
  // 2026-09-26 扩面：L5 等待能力禁用（wait_agent + sleep）
  assertSameIdSet(REAL.banTable['l5-wait-ban'].map((e) => e.id), sourcePresetIds('l5-wait-ban.json', 'toolBan'), 'L5 等待能力禁用面装载连通性');
  assert.deepEqual(REAL.banTable['l5-wait-ban'].map((e) => e.id), ['L5-W01', 'L5-W02', 'L5-W03', 'L5-W04']);
  for (const id of Object.keys(REAL.table)) {
    for (const r of REAL.table[id]) {
      assert.equal('_meta' in r, false, `${id} 规则 ${r.id} 不应含 _meta（剥离语义：loader 只剥 _meta 不洗规则）`);
      assert.ok(r && typeof r.id === 'string');
    }
  }
  for (const e of REAL.banTable['l3-tool-ban']) {
    assert.equal('_meta' in e, false, `黑名单条目 ${e.id} 不应含 _meta（剥离语义）`);
    assert.ok(e && typeof e.id === 'string' && e.tool === 'pwsh' && e.behavior === 'file-write');
  }
});

test('L-3 loadPresetFile：注册 id 单文件装载成功；未知 id 拒绝（ok:false + 注册枚举提示）', () => {
  const ok = loadPresetFile('l1-sensitive');
  assert.equal(ok.ok, true);
  // 数量 → 连通性：单文件装载结果的 id 集须与源文件 id 集相等（失败时点名缺/多的 id）
  assertSameIdSet(ok.rules.map((r) => r.id), sourcePresetIds('l1-sensitive.json', 'rules'), 'L-3 单文件装载连通性');
  const bad = loadPresetFile('no-such');
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0], /未知 preset id 'no-such'/);
  assert.match(bad.errors[0], /l1-sensitive/);
});

test('L-4 坏目录容错：单文件失败 → 该 id 不入表 + errors 收集，其余照常（不 throw）', () => {
  // (a) 全坏：坏 JSON / 顶层非 wrapper / 黑名单形状坏 → 4 id 全失败、errors 逐文件收集、双表皆空
  const dirAll = freshTmp();
  fs.writeFileSync(path.join(dirAll, 'l1-sensitive.json'), '{ not json');
  fs.writeFileSync(path.join(dirAll, 'l2-resource.json'), JSON.stringify({ rules: 'nope' }));
  fs.writeFileSync(path.join(dirAll, 'l3-tool-ban.json'), banWrapper([banEntry('L3-W01', { behavior: 'bogus' })]));
  fs.writeFileSync(path.join(dirAll, 'l5-wait-ban.json'), banWrapper([banEntry('L5-W01', { behavior: 'bogus' })]));
  const rAll = loadPresetTable(dirAll);
  assert.deepEqual(Object.keys(rAll.table), [], '全坏目录 → 零 id 入 rules 表');
  assert.deepEqual(Object.keys(rAll.banTable), [], '全坏目录 → 零 id 入 toolBan 表');
  assert.equal(rAll.errors.length, PRESET_IDS.length, '每文件一条错误（坏文件数 = 注册 id 数，同源构造差值；实际: ' + rAll.errors.join(' | ') + '）');
  assert.ok(rAll.errors.some((e) => e.includes('JSON.parse 失败')));
  assert.ok(rAll.errors.some((e) => e.includes('顶层结构非法')));
  assert.ok(rAll.errors.some((e) => e.includes('behavior 非法')), '黑名单形状错误定位到 behavior（实际: ' + rAll.errors.join(' | ') + '）');
  // (b) 单坏：l2 坏、l1/l3/l5 好 → rules 表 1 id、toolBan 表 2 id、errors 仅指向坏 id
  const dirOne = freshTmp();
  fs.writeFileSync(path.join(dirOne, 'l1-sensitive.json'), wrapper([rule('R1')]));
  fs.writeFileSync(path.join(dirOne, 'l2-resource.json'), wrapper([{ id: 'R2' }])); // violations 缺失 → 形状坏
  fs.writeFileSync(path.join(dirOne, 'l3-tool-ban.json'), banWrapper([banEntry('L3-W01')]));
  fs.writeFileSync(path.join(dirOne, 'l5-wait-ban.json'), banWrapper([banEntry('L5-W01')]));
  const rOne = loadPresetTable(dirOne);
  assert.deepEqual(Object.keys(rOne.table), ['l1-sensitive'], '坏文件单 id 不入表、其余照常');
  assert.deepEqual(Object.keys(rOne.banTable), ['l3-tool-ban', 'l5-wait-ban'], 'toolBan 面照常装载（与 rules 面互不影响）');
  assert.ok(rOne.errors.length >= 1, '坏文件错误按条收集（该文件形状错误逐条入 errors）');
  assert.ok(rOne.errors.every((e) => e.includes('l2-resource')), '错误全部定位到坏 preset id（实际: ' + rOne.errors.join(' | ') + '）');
});

test('L-5 validatePresetRules：合法规则通过；坏形状逐条报（id/violations/category/match.op/regex/narrow）', () => {
  assert.equal(validatePresetRules([rule('R1')]).ok, true);
  assert.equal(validatePresetRules([]).ok, true, '空数组 = 空表合法（无规则）');
  assert.equal(validatePresetRules('nope').ok, false, '顶层非数组拒绝');
  const cases = [
    [[{ ...rule('R1'), id: '' }], /id 缺失/],
    [[{ ...rule('R1'), match: { path: '/a', op: 'bogus' } }], /match\.op 非法/],
    [[{ ...rule('R1'), violations: [] }], /violations 缺失\/为空/],
    [[{ ...rule('R1'), violations: [{ code: 'R1', category: 'notacat', message: 'm' }] }], /category 非法/],
    [[{ ...rule('R1'), match: { path: '/cmd', op: 'regex', pattern: '(' } }], /pattern 不可编译/],
    [[{ ...rule('R1'), narrow: [{ max: 5 }] }], /narrow\[\]\.path/],
    [[rule('R1'), rule('R1')], /duplicate rule id 'R1' \(2x\)/], // 文件内重复 id
  ];
  for (const [rules, re] of cases) {
    const v = validatePresetRules(rules);
    assert.equal(v.ok, false, '应拒绝: ' + JSON.stringify(rules).slice(0, 60));
    assert.ok(v.errors.some((e) => re.test(e)), `错误应匹配 ${re}: ${v.errors.join(' | ')}`);
  }
});

test('L-6 validateRuleTable：全表 id 唯一性——重复 id 报次数、空 id/非 string id/非对象拒绝；空表 ok', () => {
  assert.equal(validateRuleTable([]).ok, true);
  assert.equal(validateRuleTable([rule('R1')]).ok, true);
  const dup = validateRuleTable([rule('R1'), rule('R1'), rule('R1')]);
  assert.equal(dup.ok, false);
  assert.ok(dup.errors.some((e) => /duplicate rule id 'R1' \(3x\)/.test(e)), '文案含 id 与次数: ' + dup.errors.join(' | '));
  assert.equal(validateRuleTable([{ ...rule('R1'), id: '' }]).ok, false, '空 id 拒绝');
  assert.equal(validateRuleTable([{ ...rule('R1'), id: 42 }]).ok, false, '非 string id 拒绝');
  assert.equal(validateRuleTable([null]).ok, false, '非对象拒绝');
});

// ── T-3 resolve preset 装载语义（预设单测，无 IO；warn 经 opts 注入捕获断言）──

// 全默认期望（与 governance-config.test.js EXPECT_DEFAULTS 同构——无 preset 键零行为差回归基准）
const EXPECT_DEFAULTS = {
  enabled: true,
  rules: [],
  toolBan: [],
  defaults: { deny: 'DENY' },
  flags: { pause: false, narrow: false, defer: false },
  escalation: { enabled: false, threshold: 3, windowMs: 600000, primitives: ['DENY', 'NARROW'] },
  // 【N-2】干预节流守卫（与 governance-config.test.js EXPECT_DEFAULTS 逐字同构，两处必须同步改）。
  throttle: { observe: true, enforce: false, windowMs: 300000 },
  // 【写路径护栏独立开关 · 批 punky-writegate-config-20261130 · 判据 A（返回体扩键）】
  //   与 `governance-config.test.js` 的 EXPECT_DEFAULTS **逐字同构**（两处必须同步改：只顾一处 =
  //   两套「全默认」基准，后续任何 resolve 键变更都要再踩一次）。
  //   缺省 `false` = 关闭；本表是三处整对象 `deepEqual`（undefined / {} / {}+presetTable）的回归基准。
  writePathGuard: { enabled: false },
};

test('T3-1 无 preset 键零行为差：resolve({}) / resolve({rules}) 与 EXPECT_DEFAULTS / 既有语义一致（回归）', () => {
  assert.deepEqual(resolveGovernanceConfig(undefined), EXPECT_DEFAULTS);
  assert.deepEqual(resolveGovernanceConfig({}), EXPECT_DEFAULTS);
  // 传 presetTable 也不改变无引用形态（表注入零副作用）
  assert.deepEqual(resolveGovernanceConfig({}, { presetTable: TABLE }), EXPECT_DEFAULTS);
  const c = resolveGovernanceConfig({ rules: [rule('R1')] }, { presetTable: TABLE });
  // 数量 → 身份：inline 单条展开后 id 集须恰为 ['R1']（`length===1` 证不出是哪一条）
  assertSameIdSet(c.rules.map((r) => r.id), ['R1'], 'T3-1 inline 规则展开身份');
  assert.equal(c.enabled, true);
  // enabled:false + preset 展开不抛错（rules 仍解析；hook 不挂由 wiring 语义负责）
  const off = resolveGovernanceConfig({ enabled: false, preset: ['l1-sensitive'] }, { presetTable: TABLE });
  assert.equal(off.enabled, false);
  // 数量 → 集合相等：enabled:false 不改变展开结果，id 集须等于该 preset 的 id 集
  assertSameIdSet(off.rules.map((r) => r.id), TABLE['l1-sensitive'].map((r) => r.id), 'T3-1 enabled:false 下 preset 展开集合');
});

test('T3-2 单值字符串形态已废除（单选遗产）：preset:"l1-sensitive" → 形态非法回退空表 + warn；数组形态照常展开', () => {
  const warns = [];
  const single = resolveGovernanceConfig({ preset: 'l1-sensitive' }, { presetTable: TABLE, warn: (m) => warns.push(m) });
  assert.deepEqual(single.rules, [], '单值形态 → 回退空表（宁空勿半，不静默兼容）');
  assert.ok(warns.some((m) => /单值字符串形态已废除/.test(m)), 'warn 说明形态废除与数组写法（实际: ' + warns.join(' | ') + '）');
  // 数组形态（多选）= 唯一合法形态：逐条等价展开
  const c = resolveGovernanceConfig({ preset: ['l1-sensitive'] }, { presetTable: TABLE });
  // 零断言删除：`length===12` 已被下方精确 deepEqual + id 集比较完全覆盖，留着只会在合法新增时单独打红。
  assert.deepEqual(c.rules, [...TABLE['l1-sensitive']]);
  assert.deepEqual(c.rules.map((r) => r.id), TABLE['l1-sensitive'].map((r) => r.id));
});

test('T3-3 preset string[] 展开保序：["l1-sensitive","l2-resource"] → 并集集合相等 + 两表 id 不相交（先 l1 文件序、后 l2 文件序）', () => {
  const c = resolveGovernanceConfig({ preset: ['l1-sensitive', 'l2-resource'] }, { presetTable: TABLE });
  const l1Ids = TABLE['l1-sensitive'].map((r) => r.id);
  const l2Ids = TABLE['l2-resource'].map((r) => r.id);
  // 组合算术（a + b = N）正解 = 两条并存，缺一即假绿：
  //   ① 并集集合相等  ② 显式 A ∩ B = ∅（否则两表共享 id 时「元素总数变少」而集合照样相等 ⇒ 仍绿）
  assertSameIdSet(c.rules.map((r) => r.id), [...l1Ids, ...l2Ids], 'T3-3 双 preset 并集集合');
  assert.deepEqual(l1Ids.filter((id) => l2Ids.includes(id)), [], 'l1 与 l2 的 id 集必须不相交（A∩B=∅）');
  // 保序断言：先 l1 文件序、后 l2 文件序（切片边界由长度派生，不再写死 12 / 18）
  assert.deepEqual(c.rules.slice(0, l1Ids.length).map((r) => r.id), l1Ids);
  assert.deepEqual(c.rules.slice(l1Ids.length).map((r) => r.id), l2Ids);
});

test('T3-4 preset + inline 共存：preset:l2-resource + inline 1 条 → 并集集合相等 + inline id 不与 preset 相撞（preset 展开前、inline 后）', () => {
  const inline = rule('MY-INLINE');
  const c = resolveGovernanceConfig({ preset: ['l2-resource'], rules: [inline] }, { presetTable: TABLE });
  const l2Ids = TABLE['l2-resource'].map((r) => r.id);
  // 组合算术两条：并集集合相等 + 显式不相交（inline id 若与 preset 内 id 撞车，总数会少而集合仍相等）
  assertSameIdSet(c.rules.map((r) => r.id), [...l2Ids, 'MY-INLINE'], 'T3-4 preset + inline 并集集合');
  assert.deepEqual(l2Ids.filter((id) => id === 'MY-INLINE'), [], 'inline id 不得与 preset 内 id 相撞（A∩B=∅）');
  assert.equal(c.rules[0].id, 'L2-R01');
  assert.equal(c.rules[l2Ids.length - 1].id, 'L2-R06');
  assert.equal(c.rules[l2Ids.length].id, 'MY-INLINE', 'inline 规则拼在 preset 展开之后');
});

test('T3-5 未知 id：preset:no-such → 装载失败回退 rules:[] + warn 含未知 preset id（opts.warn 捕获断言）', () => {
  const warns = [];
  const c = resolveGovernanceConfig({ preset: ['no-such'] }, { presetTable: TABLE, warn: (m) => warns.push(m) });
  assert.deepEqual(c.rules, [], '未知 id → 回退空表（宁空勿半）');
  assert.ok(warns.some((m) => m.includes("未知 preset id 'no-such'")), 'warn 应被调用并含未知 id（实际: ' + warns.join(' | ') + '）');
});

test('T3-6 跨引用重复 id：同一 preset 引用两次 → 展开后 rule id 撞车 → validateRuleTable 拒绝回退空表 + warn', () => {
  const warns = [];
  const c = resolveGovernanceConfig(
    { preset: ['l1-sensitive', 'l1-sensitive'] },
    { presetTable: TABLE, warn: (m) => warns.push(m) },
  );
  assert.deepEqual(c.rules, [], '重复 id（引用误用）→ 回退空表');
  assert.ok(warns.some((m) => /duplicate rule id 'L1-D01'/.test(m)), 'warn 列重复 id（实际: ' + warns.join(' | ') + '）');
});

test('T3-7 preset×inline 重复：preset:l1-sensitive + inline rules 含同 id L1-D01 → 拒绝回退空表 + warn', () => {
  const warns = [];
  const c = resolveGovernanceConfig(
    { preset: ['l1-sensitive'], rules: [rule('L1-D01')] },
    { presetTable: TABLE, warn: (m) => warns.push(m) },
  );
  assert.deepEqual(c.rules, [], 'preset×inline 重复 id → 回退空表');
  assert.ok(warns.some((m) => /duplicate rule id 'L1-D01'/.test(m)));
});

test('T3-8 引用形态非法：preset 数字 / 数组含非 string / 空串 / 空数组 → 回退空表 + warn；presetTable 缺省引用任何 id → 拒绝', () => {
  const warns = [];
  const table2 = { 'l1-sensitive': [...TABLE['l1-sensitive']] }; // 仅注册 l1 的自定义表（缺 id 探测）
  // 数字 → 类型非法
  const c1 = resolveGovernanceConfig({ preset: 42 }, { presetTable: table2, warn: (m) => warns.push(m) });
  assert.deepEqual(c1.rules, [], '数字引用拒绝');
  // 数组含非 string
  const c2 = resolveGovernanceConfig({ preset: ['l1-sensitive', 7] }, { presetTable: table2, warn: (m) => warns.push(m) });
  assert.deepEqual(c2.rules, [], '数组含非 string → 回退空表（部分有效引用不半装载）');
  assert.ok(warns.some((m) => /元素非法/.test(m)));
  // 空串
  const c3 = resolveGovernanceConfig({ preset: '' }, { presetTable: table2, warn: (m) => warns.push(m) });
  assert.deepEqual(c3.rules, []);
  // 空数组
  const c4 = resolveGovernanceConfig({ preset: [] }, { presetTable: table2, warn: (m) => warns.push(m) });
  assert.deepEqual(c4.rules, [], '空数组无意义引用 → 回退空表');
  assert.ok(warns.length >= 4, '每形态各 warn 一次（实际 ' + warns.length + ' 次）');
  // 表缺注册 id（未知 id 语义）：自定义表只含 l1 的 rules，引用 l3-tool-ban（table/banTable 皆无）→ 拒绝
  const c5 = resolveGovernanceConfig({ preset: 'l3-tool-ban' }, { presetTable: table2, warn: (m) => warns.push(m) });
  assert.deepEqual(c5.rules, [], 'presetTable 缺该 id → 判未知 id 拒绝（缺省/部分表不识别）');
  // presetTable 完全不注入（缺省 opts）→ 任何引用都拒绝（设计：缺省表 = 所有 id 未注册）
  const warns2 = [];
  const c6 = resolveGovernanceConfig({ preset: ['l1-sensitive'] }, { warn: (m) => warns2.push(m) });
  assert.deepEqual(c6.rules, [], 'presetTable 缺省 → 引用判未注册回退空表');
  assert.ok(warns2.some((m) => m.includes('未知 preset id')));
});

test('T3-9 装载成功无 warn：合法展开零 warn（防误报回归——成功路径不污染日志）', () => {
  const warns = [];
  resolveGovernanceConfig({ preset: ['l1-sensitive'] }, { presetTable: TABLE, warn: (m) => warns.push(m) });
  resolveGovernanceConfig({ preset: ['l1-sensitive', 'l2-resource'], rules: [rule('MY-INLINE')] }, { presetTable: TABLE, warn: (m) => warns.push(m) });
  assert.deepEqual(warns, [], '合法装载/展开零 warn');
});
