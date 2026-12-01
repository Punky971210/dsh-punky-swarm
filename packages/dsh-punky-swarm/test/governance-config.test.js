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

// I2 集成测试：resolveGovernanceConfig 默认合并 + cordis.patch.yml governance 键对齐断言
// （对齐 assembly-schema.test.js patch 断言模式：readFileSync + regex）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveGovernanceConfig, GOVERNANCE_DEFAULTS } from '../lib/governance/config.js';
import { createGovernanceKernel } from '../lib/guard/kernel.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const patchYml = readFileSync(join(__dirname, '..', 'cordis.patch.yml'), 'utf8').replace(/\r\n/g, '\n');

// 全默认期望：enabled:true 默认开启可显式关闭
// resolve 扩 escalation 段——默认关形态（enabled:false / threshold:3 /
//   windowMs:600000 / primitives:['DENY','NARROW']）；本期望随 config.js resolve 输出结构同步。
// resolve 扩第三类判定面 toolBan（2026-09-14）——默认空表（空表=零拦截；与 rules 任一非空即进入裁决）。
const EXPECT_DEFAULTS = {
  enabled: true,
  rules: [],
  toolBan: [],
  defaults: { deny: 'DENY' },
  flags: { pause: false, narrow: false, defer: false },
  escalation: { enabled: false, threshold: 3, windowMs: 600000, primitives: ['DENY', 'NARROW'] },
  // 【N-2】干预节流守卫：observe 缺省**开**（只落 intervention.observed 快照，零行为变更）/
  //   enforce 缺省**关**（真拒是新增拒绝路径，须显式开启——同本表 escalation.enabled 的缺省关惯例）。
  throttle: { observe: true, enforce: false, windowMs: 300000 },
  // 【写路径护栏独立开关 · 批 punky-writegate-config-20261130 · 判据 A（返回体扩键）】
  //   成因不是「缺省值错了」，而是「返回体多了一个键」：`resolveGovernanceConfig` 新增该段后，
  //   本期望体（整对象 `deepEqual`）不同步补键即红。⇒ 处置 = 期望体补键，**不改任何断言口径**。
  //   缺省 `false` = 关闭（判据源 `plan/config-plan.md` §D-1 / §D-8 Q-1 既定口径）。
  //   与 `GOVERNANCE_DEFAULTS.writePathGuard.enabled` 须**同值**——AC-WC-1 的「两处不得分裂」正是靠本行兜住。
  writePathGuard: { enabled: false },
};

test('I2-1 默认合并：resolveGovernanceConfig(undefined) 与 resolveGovernanceConfig({}) → 全默认', () => {
  assert.deepEqual(resolveGovernanceConfig(undefined), EXPECT_DEFAULTS);
  assert.deepEqual(resolveGovernanceConfig({}), EXPECT_DEFAULTS);
  assert.equal(GOVERNANCE_DEFAULTS.enabled, true);
});

test('I2-2 部分覆盖保留默认：传 {rules:[...]} → enabled 仍 true、flags 仍默认、defaults.deny 仍 DENY', () => {
  // 【2026-09-27 用户裁 B 适配】inline rules 现走**形状校验**（与 preset 两面同严）
  //   ⇒ 夹具须合 `validatePresetRules`：`violations` **非空**且含合法 `code`/`category`（原 `violations: []` 被拒）。
  const c = resolveGovernanceConfig({
    rules: [{ id: 'R1', match: {}, violations: [{ code: 'R1', category: 'hard', message: 'm' }] }],
  });
  assert.equal(c.enabled, true);
  assert.deepEqual(c.flags, { pause: false, narrow: false, defer: false });
  assert.equal(c.defaults.deny, 'DENY');
  // 数量 → 身份集合（G1，外部锚 = 用例内传入的规则 id 'R1'）
  assert.deepEqual(c.rules.map((r) => r.id), ['R1'],
    'inline rules 须逐条装出且 id 可核（实际: [' + c.rules.map((r) => r.id).join(', ') + ']）');
});

test('I2-3 显式关闭：传 {enabled:false} → enabled===false（rules 空表时 decide 恒 ALLOW 行为不变）', () => {
  const c = resolveGovernanceConfig({ enabled: false });
  assert.equal(c.enabled, false);
  const kernel = createGovernanceKernel(c);
  const d = kernel.decide({ name: 'bash', arguments: { cmd: 'rm -rf /' } });
  assert.deepEqual(d, { primitive: 'ALLOW', priority: -1, reason: '', ruleRefs: [] });
});

test('I2-4 cordis.patch.yml 对齐断言：governance.hook 键 → enabled:true、rules:[], defaults.deny:DENY、flags 全 false', () => {
  // 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:82`/`:83`/`:84`/`:86`】
  //   原形态 = 四条 `assert.match(patchYml, /…/)`：锁的是**源码文本形态**（缩进/注释/引号/行内注释
  //   位置任一重排即假红；`rules: []` 正则更是全文件首个 `rules: []` 就命中，不证明它落在 hook 子树）。
  //   ⇒ 改为用同文件既有的 `hookSubtreeOf`（缩进树解析，`:118` 起，AC-FIX-03 已确立的「解析后断结构」手法）
  //   断言**字段取值**：语义等价（取值/结构不对仍红），形态无关，且判定面收窄到 hook 子树（比原正则更准）。
  const hook = hookSubtreeOf(patchYml);
  assert.equal(hook.enabled, true, 'governance.hook.enabled must default true（实际=' + JSON.stringify(hook.enabled) + '）');
  assert.deepEqual(hook.rules, [], 'rules empty by default (零拦截)（实际=' + JSON.stringify(hook.rules) + '）');
  assert.equal(hook.defaults?.deny, 'DENY',
    'defaults.deny must be DENY (fail-closed 兜底)（实际=' + JSON.stringify(hook.defaults) + '）');
  // flags 键的行尾注释不再影响判定（解析器只取标量；原正则需 `[^\n]*` 容忍注释）。
  assert.deepEqual(hook.flags, { pause: false, narrow: false, defer: false },
    'flags must all default false（实际=' + JSON.stringify(hook.flags) + '）');
});

test('I2-5 兜底值域校验（P0 死配置修复）：defaults.deny 合法拒绝类原语生效、ALLOW 回退 DENY、非法值回退 DENY', () => {
  // 合法拒绝类原语（非 ALLOW）→ 配置真实生效（死配置修复：resolve 不再丢弃该键）
  const req = resolveGovernanceConfig({ defaults: { deny: 'REQUIRE_APPROVAL' } });
  assert.equal(req.defaults.deny, 'REQUIRE_APPROVAL', 'configurable fallback takes effect');
  // 兜底不可 ALLOW（fail-closed 纪律 hook-eval A.4）→ resolve 校验回退 DENY
  const allow = resolveGovernanceConfig({ defaults: { deny: 'ALLOW' } });
  assert.equal(allow.defaults.deny, 'DENY', 'ALLOW fallback rejected → DENY');
  // 非法值（非 6 原语）仍回退 DENY（既有校验保留）
  const bogus = resolveGovernanceConfig({ defaults: { deny: 'FOO' } });
  assert.equal(bogus.defaults.deny, 'DENY', 'non-primitive rejected → DENY');
});

// ── AC-FIX-03（AG-01 出厂可见）──────────────────────────────────────────────────────────────
//   断言口径 = **解析后的结构**，不是整文件文本正则：`Select-String 'throttle'` 命中只证明字符串在文件里，
//   不证明旋钮落在 `governance.hook` 这一层（这条正是 AC-19 假绿的成因）。
//   为免引入 YAML 依赖（撞 AC-20 的依赖台账面），此处用缩进树解析，只取本断言需要的标量。
function yamlScalarOf(text) {
  const t = text.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?\d+$/.test(t)) return Number(t);
  if (/^\[(.*)\]$/.test(t)) {
    const inner = t.slice(1, -1).trim();
    return inner.length === 0 ? [] : inner.split(',').map((s) => yamlScalarOf(s));
  }
  return t;
}

/** 取 `governance.hook` 子树（按缩进层级解析），返回嵌套对象（仅含本断言需要的映射/标量）。 */
function hookSubtreeOf(yamlText) {
  const lines = yamlText.split('\n');
  const indentOf = (s) => s.length - s.replace(/^\s+/, '').length;
  const isBlankOrComment = (s) => s.trim().length === 0 || s.trim().startsWith('#');
  const clean = (s) => s.replace(/\s+#.*$/, '').replace(/\s+$/, '');
  const govIdx = lines.findIndex((l) => /^\s*governance:\s*$/.test(l));
  if (govIdx < 0) throw new Error('cordis.patch.yml 未找到顶层 governance: 行');
  const govIndent = indentOf(lines[govIdx]);
  let hookIdx = -1;
  for (let i = govIdx + 1; i < lines.length; i++) {
    if (isBlankOrComment(lines[i])) continue;
    if (indentOf(lines[i]) <= govIndent) break;
    if (/^\s*hook:\s*$/.test(lines[i])) { hookIdx = i; break; }
  }
  if (hookIdx < 0) throw new Error('cordis.patch.yml 的 governance 子树内未找到 hook: 行');
  const hookIndent = indentOf(lines[hookIdx]);
  const root = {};
  const stack = [{ indent: hookIndent, node: root }];
  for (let i = hookIdx + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (isBlankOrComment(raw)) continue;
    const indent = indentOf(raw);
    if (indent <= hookIndent) break;
    const m = /^([A-Za-z0-9_.-]+):\s*(.*)$/.exec(clean(raw).trim());
    if (!m) continue;
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1].node;
    const [, key, valueText] = m;
    if (valueText.length === 0) {
      parent[key] = {};
      stack.push({ indent, node: parent[key] });
    } else {
      parent[key] = yamlScalarOf(valueText);
    }
  }
  return root;
}

test('AC-FIX-03 cordis.patch.yml 的 governance.hook 子树含 throttle 且与 GOVERNANCE_DEFAULTS.throttle 逐键相等（AG-01 出厂可见）', () => {
  const hook = hookSubtreeOf(patchYml);
  assert.ok(hook.throttle && typeof hook.throttle === 'object',
    'governance.hook 子树必须含 throttle 块（否则用户照出厂配置打不开 enforce）；实际 hook 键=' + JSON.stringify(Object.keys(hook)));
  assert.deepEqual(hook.throttle, { ...GOVERNANCE_DEFAULTS.throttle },
    '出厂 throttle 三键须与 GOVERNANCE_DEFAULTS.throttle 逐键相等；实际=' + JSON.stringify(hook.throttle));
});
