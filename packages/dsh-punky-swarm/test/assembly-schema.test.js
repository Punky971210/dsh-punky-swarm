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
import { parse as parseYaml } from 'yaml';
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
 * 取 `cordis.patch.yml` 引擎行的 `config:` 子树 —— **真 YAML 解析器**（`yaml`，只进 `devDependencies`）。
 *
 * 【批 punky-audit-fix-20261202 · lane e4-yaml · BL-5】原自研缩进解析把 `key: |` / `key: >` 当普通标量
 * 赋值、**不推进缩进栈** ⇒ 块标量正文行会被当作邻键赋值：`aip.enabled: false` 在前、`note: |` 正文写
 * `enabled: true` 在后 ⇒ 解析出 `aip.enabled === true`（断言 PASS），而更早的文本正则
 * `/aip:\n\s+enabled: true/` 在该文本上**不命中**（旧红）⇒ 换尺子换来的是**净退化**。折叠标量 `>` 同构。
 * 真解析器下块标量正文不参与键解析，同族四盲区（块序列 / 内联嵌套数组 / `null` / 引号内 `#`）一并消失。
 *
 * 解析口径：整文件解析 → **顶层 patch 列表**（根序列项 ∪ 其 `insert:` 列表项；`config` / `plugins` 等
 * 子树不参与导航）里 `id === 'dsh-punky-swarm'` 的那一项 → `.config`。**不得**按「首个 `- id:`」抓取：
 * `cordis.patch.yml` 有嵌套 `- id:`（`agent-preset` 的 `config.plugins[*]` 等）。
 */
function patchConfigOf(yamlText) {
  // 仓库层有自定义标签（`disabled: !!js process.platform === 'win32'`），本文件零消费 ⇒ 静音其 warning
  const doc = parseYaml(yamlText, { logLevel: 'silent' });
  const topEntries = [];
  const collect = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) collect(item);
      return;
    }
    if (!node || typeof node !== 'object') return;
    topEntries.push(node);
    if (Array.isArray(node.insert)) for (const item of node.insert) collect(item);
  };
  collect(doc);
  const row = topEntries.find((e) => e.id === 'dsh-punky-swarm');
  if (!row) throw new Error('cordis.patch.yml 未找到 `id: dsh-punky-swarm` 引擎行');
  if (!row.config || typeof row.config !== 'object' || Array.isArray(row.config)) {
    throw new Error('cordis.patch.yml 引擎行缺 config: 子树');
  }
  return row.config;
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
  //   【批 punky-audit-fix-20261202 · lane e4-yaml · BL-5】原为 `patchYml.match(/discovery:\n\s+enabled: (true|false)/)`
  //   —— 同一例内两把尺子并存（本例其余断的是解析取值），旧文本尺子可被绕过 ⇒ 改为读解析值。
  //   连带去掉「整文件无 `discovery:` 才跳过」的弱守卫：键保留是既有裁决，读不到即红才有牙。
  assert.equal(cfg.capabilities?.discovery?.enabled, DISCOVERY_DEFAULTS.enabled,
    'discovery.enabled 须与 DISCOVERY_DEFAULTS.enabled 同值（当前 = ' + DISCOVERY_DEFAULTS.enabled
    + '；解析取值=' + JSON.stringify(cfg.capabilities?.discovery) + '）');
  // mergeAgent 嵌套默认关（需宿主注入 spawner）
  assert.equal(cfg.capabilities?.worktree?.mergeAgent?.enabled, false,
    'mergeAgent must stay enabled: false in patch.yml（解析取值='
    + JSON.stringify(cfg.capabilities?.worktree?.mergeAgent) + '）');
  // 真实 `model: null`（BL-5 同族盲区 ③ 的真实实例）：真解析器给 `null`，旧自研实现给字符串 `"null"`
  assert.equal(cfg.capabilities?.worktree?.mergeAgent?.model, null,
    'null 标量须解析为 null 而非字符串 "null"（解析取值='
    + JSON.stringify(cfg.capabilities?.worktree?.mergeAgent?.model) + '）');
});

// ── patchConfigOf 解析语义（批 punky-audit-fix-20261202 · lane e4-yaml · BL-5 换真 YAML 解析器）──
//   下面 5 例锁的是**解析器本身**：块标量不覆盖邻键（旧实现假绿路径）、真值两例仍可区分（判据有牙）、
//   同族 4 盲区、以及按顶层 patch 列表导航（不吃嵌套 `- id:`）。夹具形态与 `cordis.patch.yml` 同构：
//   根序列项 `- insert:` → 列表项 `id: dsh-punky-swarm` → `config:` 子树（正文统一缩进 8 格）。

/** 把 `config:` 正文（0 缩进书写）包成最小引擎行 YAML 文本 */
function engineRowYaml(configBody) {
  const body = configBody
    .replace(/\s+$/, '')
    .split('\n')
    .map((line) => (line.trim() === '' ? '' : '        ' + line))
    .join('\n');
  return ['- insert:', '    - id: dsh-punky-swarm', '      name: dsh-punky-swarm', '      config:', body, ''].join('\n');
}

// 导航夹具：嵌套同名 `- id: dsh-punky-swarm` 诱饵在前（真实文件里 `- id:` 亦有多层嵌套），真引擎行在后
const NESTED_ID_DECOY = [
  '- insert:',
  '    - id: dsh-punky-guard',
  '      name: dsh-punky-guard',
  '      config:',
  '        plugins:',
  '          - id: dsh-punky-swarm',
  '            name: decoy',
  '            config:',
  '              aip:',
  '                enabled: true',
  '    - id: dsh-punky-swarm',
  '      name: dsh-punky-swarm',
  '      config:',
  '        aip:',
  '          enabled: false',
  '',
].join('\n');

test('patchConfigOf: 块标量 `|` 正文不得覆盖邻键（BL-5 假绿回归，旧实现给 true）', () => {
  // 构造：`aip.enabled: false` 在前，`note: |` 正文写 `enabled: true` 在后。
  // 旧自研缩进解析 ⇒ `aip.enabled === true`（断言 PASS）且旧文本正则 `/aip:\n\s+enabled: true/` 不命中 ⇒ 旧红/新绿。
  const cfg = patchConfigOf(engineRowYaml(['aip:', '  enabled: false', '  note: |', '    enabled: true'].join('\n')));
  assert.equal(cfg.aip?.note, 'enabled: true\n', '块标量正文须成为 note 的值（旧实现把 note 解析成字面量 "|"，正文整体丢失）');
  assert.equal(cfg.aip?.enabled, false, '`aip.enabled: false` 不得被块标量正文里的同名行覆盖');
});

test('patchConfigOf: 折叠标量 `>` 同构（旧实现同样假绿）', () => {
  const cfg = patchConfigOf(engineRowYaml(['aip:', '  enabled: false', '  note: >', '    enabled: true'].join('\n')));
  assert.equal(cfg.aip?.note, 'enabled: true\n');
  assert.equal(cfg.aip?.enabled, false, '折叠标量正文同样不得覆盖邻键');
});

test('patchConfigOf: 真 true / 真 false 两例仍可区分（判据不得改成恒真）', () => {
  const readEnabled = (literal) => patchConfigOf(engineRowYaml(['aip:', '  enabled: ' + literal].join('\n'))).aip?.enabled;
  assert.equal(readEnabled('true'), true);
  assert.equal(readEnabled('false'), false);
  // 与本文件 `cfg.aip?.enabled === true` 同形断言：真 true 通过、真 false 必红 ⇒ 换尺子后判据仍有牙
  const sameAsPatchAssertion = (value) => assert.equal(value, true);
  assert.doesNotThrow(() => sameAsPatchAssertion(readEnabled('true')));
  assert.throws(() => sameAsPatchAssertion(readEnabled('false')), assert.AssertionError);
});

test('patchConfigOf: 同族 4 盲区（块序列 / 内联嵌套数组 / null / 引号内 #）', () => {
  const cfg = patchConfigOf(
    engineRowYaml(
      [
        'modes:',
        '  gate:',
        '    - punky-preset',
        '    - jiufeng',
        'capabilities:',
        '  worktree:',
        '    mergeAgent:',
        '      model: null',
        '      tags: [a, [b, c]]',
        "      note: 'a #b'",
        '      quoted: "c #d"',
      ].join('\n'),
    ),
  );
  const mg = cfg.capabilities?.worktree?.mergeAgent;
  assert.deepEqual(cfg.modes?.gate, ['punky-preset', 'jiufeng'], '块序列须解析为数组（旧实现给 {}）');
  assert.deepEqual(mg?.tags, ['a', ['b', 'c']], '内联嵌套数组不得按 `,` 硬切（旧实现给 ["a","[b","c]"]）');
  assert.equal(mg?.model, null, '`null` 须解析为 null 而非字符串 "null"（旧实现给 "null"）');
  assert.equal(mg?.note, 'a #b', "引号内 `#` 不得被当注释剥掉（旧实现给 \"'a\"）");
  assert.equal(mg?.quoted, 'c #d', '双引号内 `#` 同理（旧实现给 \'"c"）');
});

test('patchConfigOf: 顶层 patch 列表导航（嵌套同名 `- id:` 不得被当作引擎行）', () => {
  const cfg = patchConfigOf(NESTED_ID_DECOY);
  assert.equal(cfg.aip?.enabled, false,
    '须取顶层 `id: dsh-punky-swarm` 那一项；旧实现按「首个 - id:」抓到嵌套诱饵 ⇒ 给 true');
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
