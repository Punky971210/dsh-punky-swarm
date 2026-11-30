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

// test/writegate-config-switch.test.js —— 写路径护栏独立开关（批 `punky-writegate-config-20261130`）**专项用例**
//
// 存在理由：开关的判据是「只控写路径这一面，不控治理 hook / 不控四档 toolBan」。这句话必须由**测试**钉住，
//   而不是只由实现者的探针日志钉住 —— 否则下一轮任何人改 `wiring.js` 的调用点，都没有用例会红。
//
// 判据源：`plan/config-plan.md` 的 AC-WC-1（缺省值）/ AC-WC-2（非法值回落 + 点名）/
//   AC-WC-11（`judgeWaitSleepCommand` 即 L5-W01 未失效）/ AC-WC-12（四档在役未误伤）。
//   **禁数量断言**（本仓纪律）：断言对象只有布尔、子串、**身份集合**（id 集），不用条数。
//
// 与相邻文件的分工（禁重复第二套判据）：
//   · `governance-assembly-mount.test.js` 判**装配态**（ok/disabled/partial/inert 四态 + 零监听 + 日志级别）；
//   · 本件判**配置解析面与四档不牵连**（缺省 / 非法值 / 两态下四档读数一致性）；
//   · `governance-toolban.test.js` 判 toolBan 内核本身，本件不重写它的判定。
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GOVERNANCE_DEFAULTS,
  resolveGovernanceConfig,
  resolveWritePathGuardConfig,
} from '../lib/governance/config.js';
import { loadPresetTable } from '../lib/governance/preset-loader.js';
import { createGovernanceKernel } from '../lib/guard/kernel.js';

/** 四档全开（L1/L2 走 rules 面，L3/L5 走 toolBan 面）—— 用 preset 通道装，不手抄规则。 */
const FOUR_TIER = ['l1-sensitive', 'l2-resource', 'l3-tool-ban', 'l5-wait-ban'];

/**
 * 装载面：`loadPresetTable()` 返回**双表**（`table` = rules 面 / `banTable` = toolBan 面）+ `errors`，
 * 而 `resolveGovernanceConfig` 的注入位是两个独立形参 ⇒ 必须分开喂。
 * （只喂 `table` 会让 l3/l5 两个 id「查无」而静默回退空表 —— 那正是本件前置断言要防的假绿。）
 */
const PRESET_TABLES = loadPresetTable();

function resolvedWith(switchValue, warn) {
  const raw = { preset: FOUR_TIER };
  if (switchValue !== undefined) raw.writePathGuard = switchValue;
  return resolveGovernanceConfig(raw, {
    presetTable: PRESET_TABLES.table,
    presetBanTable: PRESET_TABLES.banTable,
    ...(warn ? { warn } : {}),
  });
}

/** 把一次 decide 收敛成可比读数：原语 + 命中规则引用（身份集合，非计数）。 */
function readingOf(cfg, exec) {
  const decision = createGovernanceKernel(cfg).decide(exec);
  return { primitive: decision.primitive, ruleRefs: [...(decision.ruleRefs ?? [])].sort() };
}

// ═══ AC-WC-1 缺省值可判 ═══════════════════════════════════════════════════════════════════════
test('AC-WC-1 缺省 false：键缺失 ⇒ false，且与 GOVERNANCE_DEFAULTS 同值（两处不得分裂）', () => {
  // 失败条件：缺省变 true（零行为漂移诉求吞掉「可关」目标）／工厂缺省与解析缺省不同值。
  assert.equal(resolveGovernanceConfig(undefined).writePathGuard.enabled, false,
    '缺键 ⇒ 缺省 false（关闭）');
  assert.equal(resolveGovernanceConfig({}).writePathGuard.enabled, false,
    '空对象 ⇒ 同样 false（缺键 = 缺省值，不是「未定义行为」）');
  assert.equal(GOVERNANCE_DEFAULTS.writePathGuard.enabled, false,
    'GOVERNANCE_DEFAULTS 必须与 resolve 缺省同值 —— 两处分裂会让「单行改缺省」的承诺失效（C-11）');
  // 缺省值单点冻结：调用方不得就地改写工厂缺省
  assert.equal(Object.isFrozen(GOVERNANCE_DEFAULTS.writePathGuard), true,
    'writePathGuard 缺省块必须冻结（与 escalation / throttle 同款）');
});

// ═══ AC-WC-2 非法值逐条回落 + 点名（六形态），外加「合法值零 warn」对照 ═══════════════════════
test('AC-WC-2 非法值：六形态一律回落 false 且各点名；合法 true 零 warn（对照，证 warn 不是恒发）', () => {
  const parse = (raw) => {
    const warns = [];
    const cfg = resolveWritePathGuardConfig(raw, (m) => warns.push(String(m)));
    return { cfg, warns };
  };

  // ① 键缺失：缺省值、**零 warn**（缺省不等于是错 —— 否则每个未写该键的部署都在叫）
  const missing = parse(undefined);
  assert.equal(missing.cfg.enabled, false);
  assert.equal(missing.warns.length, 0, '键缺失不得 warn；实际=' + JSON.stringify(missing.warns));

  // ② 合法形态：按值生效、零 warn（对照面：证明下列 warn 来自非法形态而非「一律 warn」）
  const on = parse({ enabled: true });
  assert.equal(on.cfg.enabled, true);
  assert.equal(on.warns.length, 0, '合法 {enabled:true} 不得 warn；实际=' + JSON.stringify(on.warns));
  const off = parse({ enabled: false });
  assert.equal(off.cfg.enabled, false);
  assert.equal(off.warns.length, 0);

  // ③ enabled 非布尔 ⇒ false + 点名「须为布尔」
  const nonBool = parse({ enabled: 'true' });
  assert.equal(nonBool.cfg.enabled, false, '字符串 "true" 不得被当真值猜（防「写了却当没写」的静默）');
  assert.ok(nonBool.warns.some((m) => /须为布尔/.test(m)), '须点名「须为布尔」；实际=' + JSON.stringify(nonBool.warns));

  // ④ 裸布尔 ⇒ false + 点名「对象形态」
  const bare = parse(true);
  assert.equal(bare.cfg.enabled, false, '裸布尔 true 不接受（只认 { enabled: bool }）');
  assert.ok(bare.warns.some((m) => /形态非法|对象形态/.test(m)), '须点名对象形态；实际=' + JSON.stringify(bare.warns));

  // ⑤ null / 数组 / 字符串 ⇒ false + 各点名形态
  for (const bad of [null, [], 'on']) {
    const r = parse(bad);
    assert.equal(r.cfg.enabled, false, '非法形态 ' + JSON.stringify(bad) + ' 必须回落 false');
    assert.ok(r.warns.some((m) => /形态非法|对象形态/.test(m)),
      '非法形态 ' + JSON.stringify(bad) + ' 须点名；实际=' + JSON.stringify(r.warns));
  }

  // ⑥ 未知子键 ⇒ 取 enabled 生效 + 点名未知子键（不静默吞）
  const unknown = parse({ enabled: true, mode: 'x' });
  assert.equal(unknown.cfg.enabled, true, '未知子键不得让合法 enabled 失效');
  assert.ok(unknown.warns.some((m) => /未知子键/.test(m) && /mode/.test(m)),
    '须点名未知子键 mode；实际=' + JSON.stringify(unknown.warns));
});

// ═══ AC-WC-11 / AC-WC-12 四档在役未误伤（开关两态逐条对拍）═══════════════════════════════════
// 「开关只控一面」的机械判据 = 两态下 ① 两表身份集合相同 ② 活体判定读数相同。
// 任一相同性破掉，就说明开关顺带动了 toolBan / rules 面 —— 那是本批的红线（C-1）。
test('AC-WC-11/12 四档在开关两态下零漂移：rules/toolBan 身份集合相同，L3-W01 与 L5-W01 活体读数相同', () => {
  const off = resolvedWith(undefined); // 缺省 = 关
  const on = resolvedWith({ enabled: true });

  // ① 两表身份集合（不是条数）逐面相等 —— 开关没动 preset 装载
  assert.deepEqual(off.rules.map((r) => r.id).sort(), on.rules.map((r) => r.id).sort(),
    '开/关两态 rules id 集合必须相同（开关不得牵连 L1/L2 规则面）');
  assert.deepEqual(off.toolBan.map((b) => b.id).sort(), on.toolBan.map((b) => b.id).sort(),
    '开/关两态 toolBan id 集合必须相同（开关不得牵连 L3/L5 禁令面）');
  // 前置：四档确实都在场（否则「相等于空集」是假绿）
  assert.ok(off.rules.some((r) => /^L1-/.test(String(r.id))), 'L1 规则须在场（前置，防空集对拍假绿）');
  assert.ok(off.rules.some((r) => /^L2-/.test(String(r.id))), 'L2 规则须在场');
  assert.ok(off.toolBan.some((b) => b.id === 'L3-W01'), 'L3-W01 须在场（写盘面禁令）');
  assert.ok(off.toolBan.some((b) => b.id === 'L5-W01'), 'L5-W01 须在场（wait_agent 禁用）');

  // ② 活体：`wait_agent`（L5-W01 的禁用对象）与写盘命令（L3-W01）在两态下**判定完全一致**
  const samples = [
    { name: 'wait_agent', arguments: {} },
    { name: 'pwsh', arguments: { command: 'cp -r a b' } },
    { name: 'bash', arguments: { command: 'sleep 30' } },
  ];
  for (const exec of samples) {
    const a = readingOf(off, exec);
    const b = readingOf(on, exec);
    assert.deepEqual(a, b,
      '开关两态下 ' + exec.name + ' 的判定必须逐字段相同；关态=' + JSON.stringify(a) + ' 开态=' + JSON.stringify(b));
  }
  // 阳性对照：`wait_agent` 必须真被拒（否则上面「两态相同」可能是「两态都放行」的假绿）
  assert.equal(readingOf(off, { name: 'wait_agent', arguments: {} }).primitive, 'DENY',
    'L5-W01：wait_agent 必须被拒（开关不得让它失效）');
  assert.deepEqual(readingOf(off, { name: 'wait_agent', arguments: {} }).ruleRefs, ['L5-W01'],
    'L5-W01：拒因须溯源到该条目 id');
  assert.equal(readingOf(off, { name: 'pwsh', arguments: { command: 'cp -r a b' } }).primitive, 'DENY',
    'L3-W01：写盘命令必须被拒');
});

// ═══ 热切的唯一门票（D-5 第一号红区）：开关必须进 resolveGovernanceConfig 返回体 ══════════════
test('热切门票：返回体必须有 writePathGuard 键（键不在返回体 ⇒ 改 runtime.json 静默不重挂）', () => {
  // 失败条件：键缺失 / 只在原始 config 上存在而未进解析结果 —— 后者会让 remount 的
  //   `JSON.stringify(govCfg) === JSON.stringify(readInstalled())` 恒等，改配置静默无日志。
  const resolved = resolveGovernanceConfig({ enabled: true });
  assert.equal(Object.hasOwn(resolved, 'writePathGuard'), true,
    'writePathGuard 必须作为**返回体自有键**存在（热切比较基准就是本返回体）');
  // 值变化必须能被 JSON 比较看见（两态串不同 —— 否则重挂判据恒等，改配置静默不生效）
  const asOff = JSON.stringify(resolveGovernanceConfig({ enabled: true }));
  const asOn = JSON.stringify(resolveGovernanceConfig({ enabled: true, writePathGuard: { enabled: true } }));
  assert.notEqual(asOff, asOn, '开关两态的解析结果必须**可区分**（否则 remount 判据看不见变化，热切失效）');
});
