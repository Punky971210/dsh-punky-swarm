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

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  CAPABILITY_REGISTRY,
  EXCLUSIONS,
  REQUIRED_ROLES,
  BLIND_REVIEW_ROLES,
  BLIND_REVIEW_TEMPLATE_KEYS,
  readCapability,
  validateCapabilities,
  assertAssemblyCompleteness,
} from '../lib/assembly/schema.js';
import { WATCH_DEFAULTS, TRAJECTORY_DEFAULTS, VERIFY_DEFAULTS, DISCOVERY_DEFAULTS } from '../lib/schema.js';
import { DEFAULT_ASSEMBLY } from '../lib/assembly.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── fixture：可解析技能名目录（生产 = ~/.agents/skills/<name>/SKILL.md 存在性解析器）──
//   punky-preset 团队装配退役后刷新（DEFAULT_ASSEMBLY = software-team 装配）：
//   集合 = DEFAULT_ASSEMBLY（= presets/software-team/team-asset.yml `layers.skills`）技能全集
//          ∪ blindReview 扩展 fixture 引用（report-blind-audit：盲审角色手册，非装配默认项）
//   旧装配技能名（dev-* 族 / efficient-edit / design-an-interface / archive / doc-update /
//   code-review-guideline）已退役 ⇒ 从 fixture 移除，不得再作为"可解析技能"出现。
const SKILL_NAMES = new Set([
  'brainstorming', 'writing-plans', 'spec-writing',
  'test-driven-development', 'codebase-design', 'receiving-code-review', 'requesting-code-review',
  'verification-before-completion', 'systematic-debugging',
  'doc-generator',
  'code-review',
  'report-blind-audit',
]);
const catalog = { has: (name) => SKILL_NAMES.has(name) };

const patchYml = readFileSync(join(__dirname, '..', 'cordis.patch.yml'), 'utf8').replace(/\r\n/g, '\n');

/**
 * 按缩进树解析 `cordis.patch.yml` 引擎行的 `config:` 子树（**不引 YAML 依赖**：契约面只取断言需要的标量）。
 * 手法与 `test/governance-config.test.js` 的 `hookSubtreeOf` 同源：空行/注释跳过、`key:` 起子对象、
 * `key: <标量>` 存值（`[a, b]` 收成数组）——⇒ 断言面对**解析后的取值**，不锁缩进/注释/引号/键序。
 */
function patchConfigOf(yamlText) {
  const lines = yamlText.split('\n');
  const indentOf = (s) => s.length - s.replace(/^[ \t]+/, '').length;
  const isBlankOrComment = (s) => s.trim().length === 0 || s.trim().startsWith('#');
  const clean = (s) => s.replace(/[ \t]+#.*$/, '').replace(/[ \t]+$/, '');
  const scalarOf = (t0) => {
    const t = t0.trim();
    if (t === 'true') return true;
    if (t === 'false') return false;
    if (/^-?\d+$/.test(t)) return Number(t);
    const arr = /^\[(.*)\]$/.exec(t);
    if (arr) {
      const inner = arr[1].trim();
      return inner.length === 0 ? [] : inner.split(',').map((s) => scalarOf(s));
    }
    return t;
  };
  const rowIdx = lines.findIndex((l) => /^[ \t]*- id: dsh-punky-swarm[ \t]*$/.test(l));
  if (rowIdx < 0) throw new Error('cordis.patch.yml 未找到 `- id: dsh-punky-swarm` 引擎行');
  let cfgIdx = -1;
  for (let i = rowIdx + 1; i < lines.length; i++) {
    if (/^[ \t]*- id: /.test(lines[i])) break; // 出本列表项即停
    if (/^[ \t]*config:[ \t]*$/.test(lines[i])) { cfgIdx = i; break; }
  }
  if (cfgIdx < 0) throw new Error('cordis.patch.yml 引擎行缺 config: 子树');
  const rootIndent = indentOf(lines[cfgIdx]);
  const root = {};
  const stack = [{ indent: rootIndent, node: root }];
  for (let i = cfgIdx + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (isBlankOrComment(raw)) continue;
    const indent = indentOf(raw);
    if (indent <= rootIndent) break;
    const m = /^([A-Za-z0-9_.-]+):[ \t]*(.*)$/.exec(clean(raw).trim());
    if (!m) continue;
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1].node;
    if (m[2].length === 0) {
      parent[m[1]] = {};
      stack.push({ indent, node: parent[m[1]] });
    } else {
      parent[m[1]] = scalarOf(m[2]);
    }
  }
  return root;
}

// ── 注册表完整性（A1.1/A1.2）──

test('CAPABILITY_REGISTRY registers all 9 capability keys（P1-01/03 新增 logs；punky-auditlog-impl-m1 新增 auditlog；L2 注入预算新增 injectBudget；ACPs 面移除后删 acps/identity 两键；批 punky-topic-migrate-20261202 键随 topic 能力迁出面板行删除）', () => {
  // 【批 punky-topic-migrate-20261202 · 用户裁决 B】`topic` 条目已从引擎能力注册表**删除**（能力整块扶正到
  //   面板行 `lib/panel/**`，读点唯一 = `lib/panel/topic-assembly.js#readPanelTopicConfig`）。
  //   键集 10 → 9：删掉的恰是 `topic`，无其它漂移 ⇒ 判据跟着真值改，不是放宽。
  assert.deepEqual(
    new Set(CAPABILITY_REGISTRY.map((e) => e.key)),
    new Set(['aip', 'discovery', 'verify', 'watch', 'worktree', 'injectBudget', 'trajectory', 'logs', 'auditlog']),
  );
});

test('auditlog registry entry points at capabilities.auditlog and defaults to enabled', () => {
  // punky-auditlog-impl-m1：审计日志 sink 默认开（用户裁决 Q-DEF=A）；env PUNKY_AUDITLOG 逐键覆盖本键
  const entry = CAPABILITY_REGISTRY.find((e) => e.key === 'auditlog');
  assert.ok(entry, 'auditlog 键存在于注册表');
  assert.deepEqual(entry.path, ['capabilities', 'auditlog']);
  assert.equal(entry.default.enabled, true, '默认开（不在 OFF_KEYS 内）');
});

test('registry paths match existing consumer key paths', () => {
  const byKey = Object.fromEntries(CAPABILITY_REGISTRY.map((e) => [e.key, e.path]));
  assert.deepEqual(byKey.aip, ['aip']);
  assert.deepEqual(byKey.discovery, ['capabilities', 'discovery']);
  assert.deepEqual(byKey.verify, ['capabilities', 'verify']);
  assert.deepEqual(byKey.watch, ['capabilities', 'watch']);
  assert.deepEqual(byKey.worktree, ['capabilities', 'worktree']);
  assert.deepEqual(byKey.trajectory, ['capabilities', 'trajectory']);
});

test('all registry defaults are ON by default except logs/discovery (off — 默认关能力)', () => {
  // 口径：7 键默认开（aip/verify/watch/worktree/injectBudget/trajectory/auditlog）+ **2 键**默认关；
  //   ACPs 面移除（2026-11-14）后 `identity` / `acps` 两键已随能力一起删除。
  // logs 例外：日志导出默认关，patch 显式 logs.enabled:true 开启；
  // 【批 punky-topic-migrate-20261202】原第三项 `topic` 例外**真退役**：该键已随能力迁出本注册表
  //   （缺省值唯一源迁 `lib/panel/topic-assembly.js#PANEL_TOPIC_DEFAULTS`，默认仍 `{enabled:false}`），
  //   注册表里再无该条目 ⇒ 此处不再有「topic 默认关」这条例外；「默认关」的行为判据改由面板读点承判
  //   （`test/hot-config.test.js` H9 / `test/topic-wiring.test.js` T1 断言 `readPanelTopicConfig` 缺省 false）。
  // discovery 例外（批 punky-slim-boundary-20261201 · P11）：能力已退役，键保留、缺省翻关（见 lib/schema.js）。
  const OFF_KEYS = new Set(['logs', 'discovery']);
  for (const entry of CAPABILITY_REGISTRY) {
    if (OFF_KEYS.has(entry.key)) {
      assert.equal(entry.default.enabled, false, entry.key + ' default must be disabled (默认关)');
    } else {
      assert.equal(entry.default.enabled, true, entry.key + ' default must be enabled');
    }
  }
});

test('registry defaults align with lib/schema.js defaults', () => {
  const byKey = Object.fromEntries(CAPABILITY_REGISTRY.map((e) => [e.key, e.default]));
  assert.equal(byKey.watch, WATCH_DEFAULTS);
  assert.equal(byKey.trajectory, TRAJECTORY_DEFAULTS);
  assert.equal(byKey.verify, VERIFY_DEFAULTS);
  assert.equal(byKey.discovery, DISCOVERY_DEFAULTS);
  assert.equal(VERIFY_DEFAULTS.enabled, true);
  // discovery 已退役（批 punky-slim-boundary-20261201 · P11）：键保留、缺省翻关
  assert.equal(DISCOVERY_DEFAULTS.enabled, false);
});

test('cordis.patch.yml aligns with registry defaults (显式取值与缺省同源)', () => {
  // 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:113`/`:117`/`:128`】
  //   原形态 = `assert.match(patchYml, /<key>:\n\s+enabled: true/)` 三条：锁的是**源码文本形态**
  //   （缩进/注释/键序/引号任一重排即假红），且「文本在场」并不等于「该键的取值被装配读到」。
  //   ⇒ 改为解析 config 子树后断言**字段取值**：语义等价（仍锁 enabled 的真假、缺键仍红），形态无关。
  const cfg = patchConfigOf(patchYml);
  assert.equal(cfg.aip?.enabled, true,
    'aip.enabled must be true in patch.yml（解析取值=' + JSON.stringify(cfg.aip) + '）');
  for (const key of ['trajectory', 'watch', 'worktree']) {
    assert.equal(cfg.capabilities?.[key]?.enabled, true,
      key + '.enabled must be enabled: true in patch.yml（解析取值=' + JSON.stringify(cfg.capabilities?.[key]) + '）');
  }
  // verify 键由 verify-wiring lane 追加；补键后本断言仍须绿（前瞻对齐）
  assert.equal(cfg.capabilities?.verify?.enabled, true,
    'verify.enabled must be true in patch.yml（解析取值=' + JSON.stringify(cfg.capabilities?.verify) + '）');
  // discovery 键（批 punky-slim-boundary-20261201 · P11 退役）：键保留、缺省 false ⇒ patch 段取值
  //   **必须与 `DISCOVERY_DEFAULTS.enabled` 同值**（同源判据，不另写一份字面量：任一侧翻动而另一侧没跟上即红）。
  if (patchYml.includes('discovery:')) {
    const m = patchYml.match(/discovery:\n\s+enabled: (true|false)/);
    assert.ok(m, 'discovery 段须含 enabled: <bool>（键保留、值缺省不得省略）');
    assert.equal(m[1] === 'true', DISCOVERY_DEFAULTS.enabled,
      'patch.yml 的 discovery.enabled 须与 DISCOVERY_DEFAULTS.enabled 同值（当前 = ' + DISCOVERY_DEFAULTS.enabled + '）');
  }
  // mergeAgent 嵌套默认关（需宿主注入 spawner）
  assert.equal(cfg.capabilities?.worktree?.mergeAgent?.enabled, false,
    'mergeAgent must stay enabled: false in patch.yml（解析取值='
    + JSON.stringify(cfg.capabilities?.worktree?.mergeAgent) + '）');
});

test('EXCLUSIONS is an empty reserved table (no natural mutex today)', () => {
  assert.deepEqual(EXCLUSIONS, []);
});

test('readCapability reads by path with default merge', () => {
  const cfg = { capabilities: { verify: { enabled: true } } };
  assert.deepEqual(readCapability(cfg, 'verify'), { enabled: true });
  assert.deepEqual(readCapability({}, 'verify'), { enabled: true });
  assert.deepEqual(readCapability({ aip: { enabled: true } }, 'aip'), { enabled: true });
  assert.deepEqual(readCapability({}, 'aip'), { enabled: true }); // 缺省默认开启（与 CAPABILITY_REGISTRY 默认一致）
  assert.equal(readCapability({}, 'nope'), undefined);
});

// ── validateCapabilities（A1.3）──

test('validateCapabilities: enabled-all legitimate combo yields zero errors', () => {
  const allOn = {
    aip: { enabled: true },
    capabilities: {
      verify: { enabled: true },
      watch: { enabled: true, maxMissed: 3, scanIntervalMinutes: 1 },
      worktree: { enabled: true },
      trajectory: { enabled: true, autoFail: true, poll: { enabled: false, baseUrl: null } },
    },
  };
  assert.deepEqual(validateCapabilities(allOn).errors, []);
});

test('validateCapabilities DEP-2: trajectory.autoFail=true requires enabled=true', () => {
  const bad = { capabilities: { trajectory: { autoFail: true } } };
  const { errors } = validateCapabilities(bad);
assert.deepEqual(errors.map((e) => String(e).match(/DEP-\d+/)[0]), ['DEP-2'], '错误码身份集合须恰为 DEP-2（非法 autoFail 的唯一违例）');
  assert.match(errors[0], /DEP-2/);
});

test('validateCapabilities DEP-3: trajectory.poll.enabled=true requires non-empty baseUrl', () => {
  for (const poll of [{ enabled: true }, { enabled: true, baseUrl: '' }]) {
    const { errors } = validateCapabilities({ capabilities: { trajectory: { poll } } });
assert.deepEqual(errors.map((e) => String(e).match(/DEP-\d+/)[0]), ['DEP-3'], '错误码身份集合须恰为 DEP-3（非法 poll 的唯一违例）');
    assert.match(errors[0], /DEP-3/);
  }
  const ok = validateCapabilities({ capabilities: { trajectory: { poll: { enabled: true, baseUrl: 'https://x' } } } });
  assert.deepEqual(ok.errors, []);
});

test('validateCapabilities DEP-5: watch params bounds', () => {
  for (const watch of [
    { enabled: true, maxMissed: 0 },
    { enabled: true, scanIntervalMinutes: 0.05 },
  ]) {
    const { errors } = validateCapabilities({ capabilities: { watch } });
assert.deepEqual(errors.map((e) => String(e).match(/DEP-\d+/)[0]), ['DEP-5'], '错误码身份集合须恰为 DEP-5（非法 watch 的唯一违例）');
    assert.match(errors[0], /DEP-5/);
  }
});

test('validateCapabilities: disabled capability illegal values are ignored (zero-break)', () => {
  const disabled = {
    capabilities: {
      verify: { enabled: false, mode: 'bogus' },
      watch: { enabled: false, maxMissed: 0, scanIntervalMinutes: 0 },
    },
  };
  assert.deepEqual(validateCapabilities(disabled).errors, []);
  assert.deepEqual(validateCapabilities({}).errors, []);
});

// ── 装配形状校验（A1.4）──
// 【C1 判读（N2 第二批，docs/c1-wiring-audit-2026-09-22.md）】原 `validateAssembly` 已删（生产零调用、
//   测试自产自销；判定真源 = **测试专用守卫** `assertAssemblyCompleteness`（lib 生产路径零调用），其视图 1 严格覆盖形状检查且更强——
//   含技能可解析性 + REQUIRED_ROLES 反向对齐）。本组用例迁移到该测试专用守卫，行为覆盖不丢。
const shapeCatalog = { has: () => true }; // 形状判读用目录（技能可解析性不构成本组变量）

test('assembly shape (ex-validateAssembly): DEFAULT_ASSEMBLY 通过完整性与形状校验', () => {
  assert.equal(assertAssemblyCompleteness(DEFAULT_ASSEMBLY, shapeCatalog).ok, true);
});

test('assembly shape (ex-validateAssembly): 畸形形状全部判 not ok', () => {
  for (const bad of [null, 42]) {
    assert.equal(assertAssemblyCompleteness(bad, shapeCatalog).ok, false, '非对象 ⇒ not ok');
  }
  // role 缺 skills（视图 1 报错文案与原实现逐字同源：'missing or empty'）
  const noSkills = { team: 'punky-preset', layers: { exec: { roles: ['coder'], skills: {} } } };
  assert.ok(
    assertAssemblyCompleteness(noSkills, shapeCatalog).missing.some((m) => /coder missing or empty/.test(m)),
    'role 缺 skills',
  );
  // skills 空数组
  const emptySkills = { team: 'punky-preset', layers: { exec: { roles: ['coder'], skills: { coder: [] } } } };
  assert.ok(
    assertAssemblyCompleteness(emptySkills, shapeCatalog).missing.some((m) => /coder missing or empty/.test(m)),
    'skills 空数组',
  );
  // roles 非数组（字符串可迭代 ⇒ 逐字符查 skills ⇒ 必产 missing）
  const badRoles = { team: 'punky-preset', layers: { exec: { roles: 'coder', skills: { coder: ['dev-coder'] } } } };
  assert.ok(assertAssemblyCompleteness(badRoles, shapeCatalog).missing.length > 0, 'roles 非数组 ⇒ not ok');
});

// ── assertAssemblyCompleteness 三视图（A1.5 / P1-8）──

test('completeness view 1 (forward): DEFAULT_ASSEMBLY self-consistent', () => {
  const r = assertAssemblyCompleteness(DEFAULT_ASSEMBLY, catalog);
  assert.equal(r.ok, true);
  assert.deepEqual(r.missing, []);
});

test('completeness view 1 (forward): unresolvable skill reported', () => {
  const bad = {
    ...DEFAULT_ASSEMBLY,
    layers: {
      ...DEFAULT_ASSEMBLY.layers,
      exec: { ...DEFAULT_ASSEMBLY.layers.exec, skills: { ...DEFAULT_ASSEMBLY.layers.exec.skills, coder: ['test-driven-development', 'not-a-real-skill'] } },
    },
  };
  const r = assertAssemblyCompleteness(bad, catalog);
  assert.equal(r.ok, false);
  assert.ok(r.missing.some((m) => m.includes('not-a-real-skill')));
});

test('completeness view 1 (forward): role missing skills reported', () => {
  const bad = {
    ...DEFAULT_ASSEMBLY,
    layers: {
      ...DEFAULT_ASSEMBLY.layers,
      exec: { roles: ['coder', 'tester'], skills: { tester: DEFAULT_ASSEMBLY.layers.exec.skills.tester } },
    },
  };
  const r = assertAssemblyCompleteness(bad, catalog);
  assert.equal(r.ok, false);
  assert.ok(r.missing.some((m) => m.includes('coder') && m.includes('missing or empty')));
});

test('completeness view 2 (reverse): 六个必需席位逐个在场，doc-manager / manager 均不在场', () => {
  // 成员关系判据（用户硬约束：不用席位数做锚点，集合相等改写为逐个在场 + 逐个不在场）
  for (const role of ['coordinator', 'designer', 'coder', 'tester', 'reviewer', 'supervisor']) {
    assert.ok(REQUIRED_ROLES.includes(role), '必需席位须在场：' + role);
  }
  assert.equal(REQUIRED_ROLES.includes('doc-manager'), false,
    '`doc-manager` 已从发布面移除（兼容名只保留在 VALID_ROLES / BUILTIN_ROLES）');
  assert.equal(REQUIRED_ROLES.includes('manager'), false);
  const r = assertAssemblyCompleteness(DEFAULT_ASSEMBLY, catalog);
  assert.equal(r.ok, true);
  assert.ok(!r.missing.some((m) => m.includes('manager')));
});

test('completeness view 2 (reverse): dropped role reported as missing', () => {
  const noCoordinator = {
    ...DEFAULT_ASSEMBLY,
    layers: {
      ...DEFAULT_ASSEMBLY.layers,
      plan: { roles: ['designer'], skills: { designer: DEFAULT_ASSEMBLY.layers.plan.skills.designer } },
    },
  };
  const r = assertAssemblyCompleteness(noCoordinator, catalog);
  assert.equal(r.ok, false);
  assert.ok(r.missing.some((m) => m.includes('"coordinator"')));
});

test('completeness view 3 (extension): blindReview on → roles + 6 templates OK', () => {
  const assembled = {
    ...DEFAULT_ASSEMBLY,
    layers: {
      ...DEFAULT_ASSEMBLY.layers,
      audit: {
        roles: [...DEFAULT_ASSEMBLY.layers.audit.roles, ...BLIND_REVIEW_ROLES],
        skills: {
          ...DEFAULT_ASSEMBLY.layers.audit.skills,
          'audit-panelist': ['report-blind-audit', 'code-review'],
          'audit-aggregate': ['report-blind-audit'],
          'audit-critic': ['report-blind-audit'],
        },
      },
    },
    extensions: {
      blindReview: {
        enabled: true,
        templates: Object.fromEntries(BLIND_REVIEW_TEMPLATE_KEYS.map((k) => [k, {}])),
      },
    },
  };
  const r = assertAssemblyCompleteness(assembled, catalog);
  assert.equal(r.ok, true);
  assert.deepEqual(r.missing, []);
});

test('completeness view 3 (extension): missing template key reported', () => {
  const assembled = {
    ...DEFAULT_ASSEMBLY,
    layers: {
      ...DEFAULT_ASSEMBLY.layers,
      audit: {
        roles: [...DEFAULT_ASSEMBLY.layers.audit.roles, ...BLIND_REVIEW_ROLES],
        skills: {
          ...DEFAULT_ASSEMBLY.layers.audit.skills,
          'audit-panelist': ['report-blind-audit'],
          'audit-aggregate': ['report-blind-audit'],
          'audit-critic': ['report-blind-audit'],
        },
      },
    },
    extensions: { blindReview: { enabled: true, templates: { bundle: {}, panelist: {}, aggregate: {}, checklist: {}, config: {} } } },
  };
  const r = assertAssemblyCompleteness(assembled, catalog);
  assert.equal(r.ok, false);
  assert.ok(r.missing.some((m) => m.includes('template "critic" missing')));
});

test('completeness view 3 (extension): disabled by default → zero impact', () => {
  const r = assertAssemblyCompleteness(DEFAULT_ASSEMBLY, catalog);
  assert.equal(r.ok, true);
  assert.ok(!r.missing.some((m) => m.includes('blindReview')));
});

test('completeness requires skillCatalog', () => {
  assert.throws(() => assertAssemblyCompleteness(DEFAULT_ASSEMBLY), TypeError);
});
