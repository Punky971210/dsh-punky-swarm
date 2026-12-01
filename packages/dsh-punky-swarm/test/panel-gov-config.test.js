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

// test/panel-gov-config.test.js —— 治理配置页（`lib/panel/gov-config.js`，758 行 / 8 段中最大一段）的
//   **行为级**测试。此前该段只有两条结构断言（`client-sync` 的段序、`panel-render` 的八段齐备），
//   零行为覆盖 —— 质量审核里它是 untested hotspot 首位（图连接度 179，仅次于 index.js 那一簇）。
//
// 手法与 `test/panel-render.test.js` 同源：marker 抽段 → `new Function` 独立求值（**行为级**，非文本级）。
//   本段顶层全是 `function` 声明（禁 const/let：物理序在 main.js return 之后，死区永不初始化）
//   ⇒ 求值时不执行任何 UI 组件函数体，只把纯逻辑函数取回来测。`tt` 为唯一需要注入的外部绑定。
//
// 覆盖面：preset 勾选/归一（含已废除 `compose` 的兼容救生索）、表单初值推导（ms→秒 / ms→分钟换算与
//   缺省值）、设置表单装载键、错误码文案映射、生效快照比对。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const client = fs.readFileSync(path.join(repo, 'lib', 'client.js'), 'utf8').replace(/\r\n/g, '\n');

/**
 * 段文本抽取（与 test/client-sync.test.js / panel-render.test.js 同法：marker → 下一 marker｜外壳尾）。
 *
 * 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:42`/`:47`/`:49`】
 *   三条原为裸 `assert.ok(...)`：判据对象是**抽取前提**（段标记在场 / 外壳尾在场 / 末段非空），
 *   不是被测行为 —— 属 ND-4 ⑤「显式前提断言」，但原消息未带 ⑤(b) 要求的「前提：」前缀，
 *   且 `endsWith('  }\n});\n')` 把**行尾样式**写进判据（CRLF 即假红）。
 *   ⇒ 处置（不删任何一条、不翻转正负向）：① 三条消息改以「前提：」起头（⑤(b) 机检可判）；
 *   ② 文件读入即归一化行尾 ⇒ 前提断言与行尾样式解耦；③ 判定对象（段可抽取）本身无运行期替代 ——
 *   抽取失败时 `new Function` 只会抛无定位信息的 SyntaxError，故**保留为前提**而非上移为行为断言。
 */
function segmentOf(clientText, name) {
  const marker = '// ===== [panel-segment] ' + name + '.js =====';
  const start = clientText.indexOf(marker);
  assert.ok(start >= 0, '前提：client.js 缺失段标记: ' + marker);
  const rel = clientText.slice(start + marker.length);
  const nextMarker = rel.indexOf('// ===== [panel-segment]');
  if (nextMarker >= 0) return clientText.slice(start, start + marker.length + nextMarker);
  const SHELL_TAIL = '  }\n});\n';
  assert.ok(clientText.endsWith(SHELL_TAIL), '前提：client.js 缺外壳尾');
  const end = clientText.length - SHELL_TAIL.length;
  assert.ok(end > start, '前提：client.js 末段不得为空');
  return clientText.slice(start, end);
}

/** 把 gov-config 段的纯逻辑函数取回来（`tt` 注桩：返回 key 本身，便于断言「取了哪个 locale 键」）。 */
function loadGovConfig() {
  const seg = segmentOf(client, 'gov-config');
  const factory = new Function(
    'tt',
    seg + '\n; return { formPresetOf, presetWireOf, pickBool, pickNum, clockOf, presetOptionIds,'
      + ' escPrimitives, presetMeaningKey, errorLabelKey, deriveForm, deriveMeta, hookSig, watchSig,'
      + ' govFormOf, appliedMatches };',
  );
  const tt = (k) => String(k);
  return factory(tt);
}

const G = loadGovConfig();

// ───────────────────────── 1. preset 勾选归一（含 compose 兼容救生索） ─────────────────────────

test('G-1 已废除组合项 `compose` 迁移为 l1 + l2 两项勾选（L45/L130 承诺的兼容救生索）', () => {
  // 失败条件：formPresetOf('compose') 落进 `{ custom }` 分支 ⇒ 旧用户保存时被后端 unknown-preset 400 拒。
  assert.deepEqual(G.formPresetOf('compose'), ['l1-sensitive', 'l2-resource'],
    '`compose` 必须迁移为 l1+l2，否则旧配置用户在该页永远存不了');
});

test('G-2 formPresetOf 四形态：空 → null；非 compose 单值 → custom 透传；合法数组按注册序归一；含未知 id → custom', () => {
  assert.equal(G.formPresetOf(undefined), null);
  assert.equal(G.formPresetOf(null), null);
  assert.equal(G.formPresetOf(''), null);
  assert.deepEqual(G.formPresetOf([]), null, '空数组 = 出厂空表（省略 preset 键）');
  // 非 compose 的单值字符串：不再自动迁移（L81 口径），原样透传给用户改
  assert.deepEqual(G.formPresetOf('l1-sensitive'), { custom: 'l1-sensitive' });
  // 合法数组：无条件按 presetOptionIds() 顺序输出（勾选顺序不影响装载键）
  assert.deepEqual(G.formPresetOf(['l3-tool-ban', 'l1-sensitive']), ['l1-sensitive', 'l3-tool-ban']);
  // 重复项去重
  assert.deepEqual(G.formPresetOf(['l1-sensitive', 'l1-sensitive']), ['l1-sensitive']);
  // 含未注册 id：整值原样保留（后端裁决并回显，不静默丢弃用户配置）
  assert.deepEqual(G.formPresetOf(['l1-sensitive', 'nope']), { custom: ['l1-sensitive', 'nope'] });
});

test('G-3 presetWireOf：null/undefined ⇒ undefined（省略键）；custom ⇒ 原文透传；数组 ⇒ 原样', () => {
  assert.equal(G.presetWireOf(null), undefined, 'null 必须落成 undefined（省略 preset 键 = 回出厂零规则）');
  assert.equal(G.presetWireOf(undefined), undefined);
  assert.equal(G.presetWireOf({ custom: 'compose' }), 'compose', 'custom 分支原文透传，交后端 unknown-preset 裁决');
  assert.deepEqual(G.presetWireOf(['l1-sensitive']), ['l1-sensitive']);
});

// ───────────────────────── 2. 取值优先级与数值守卫 ─────────────────────────

test('G-4 pickBool / pickNum：a 优先、b 兜底、d 缺省；pickNum 拒绝非有限数', () => {
  assert.equal(G.pickBool(true, false, null), true);
  assert.equal(G.pickBool(undefined, false, true), false);
  assert.equal(G.pickBool(undefined, undefined, true), true);
  assert.equal(G.pickNum(0, 5, 9), 0, '0 是合法值，不得被当成 falsy 跳过');
  assert.equal(G.pickNum(NaN, 5, 9), 5);
  assert.equal(G.pickNum(Infinity, 5, 9), 5);
  assert.equal(G.pickNum('7', undefined, 9), 9, '字符串不算 number');
});

// ───────────────────────── 3. 表单初值推导（单位换算 + 缺省值 + overlay 优先） ─────────────────────────

test('G-5 deriveForm 单位换算：windowMs → 秒、longrun 两阈值 ms → 分钟', () => {
  const f = G.deriveForm({
    overlay: { hook: { escalation: { windowMs: 120000 } } },
    overlayWatch: { longrun: { maxDurationMs: 600000, noProgressWindowMs: 120000 } },
  });
  assert.equal(f.escalation.windowSecs, '120', 'windowMs 120000 ⇒ 表单 120 秒');
  assert.equal(f.watch.longrun.maxDurationMin, '10', 'maxDurationMs 600000 ⇒ 10 分钟');
  assert.equal(f.watch.longrun.noProgressMin, '2', 'noProgressWindowMs 120000 ⇒ 2 分钟');
});

test('G-6 deriveForm 缺省值：无数据时全取出厂默认（含「默认开」语义）', () => {
  const f = G.deriveForm(null);
  assert.equal(f.enabled, true, 'governance 缺省开');
  assert.equal(f.preset, null, '缺省无 preset');
  assert.equal(f.escalation.enabled, false);
  assert.equal(f.escalation.threshold, '3');
  assert.equal(f.escalation.windowSecs, '600', '缺省 600000ms ⇒ 600 秒');
  assert.deepEqual(f.escalation.primitives, ['DENY', 'NARROW']);
  assert.equal(f.narrow, false);
  assert.equal(f.watch.enabled, true, 'watch 缺省开（enabled !== false 同口径）');
  assert.equal(f.watch.longrun.enabled, true);
  assert.equal(f.watch.longrun.maxDurationMin, '20', '缺省 1200000ms ⇒ 20 分钟');
  assert.equal(f.watch.longrun.noProgressMin, '5', '缺省 300000ms ⇒ 5 分钟');
});

test('G-7 deriveForm overlay 优先于 applied（字段粒度合并）', () => {
  const f = G.deriveForm({
    overlay: { hook: { enabled: false, escalation: { threshold: 9 } } },
    applied: { hook: { enabled: true, escalation: { threshold: 3, windowMs: 300000 } } },
  });
  assert.equal(f.enabled, false, 'overlay 的 false 必须胜过 applied 的 true（不是 falsy 兜底）');
  assert.equal(f.escalation.threshold, '9');
  assert.equal(f.escalation.windowSecs, '300', 'overlay 无 windowMs ⇒ 回落 applied');
});

// ───────────────────────── 4. 文案键映射（未知码不得伪人话） ─────────────────────────

test('G-8 presetMeaningKey / errorLabelKey：受控码有映射，未知码一律 null（不伪人话）', () => {
  assert.equal(G.presetMeaningKey('l1-sensitive'), 'gov.preset.l1');
  assert.equal(G.presetMeaningKey('l5-wait-ban'), 'gov.preset.l5');
  assert.equal(G.presetMeaningKey('compose'), null, '已废除的组合项不得再有人话映射');
  assert.equal(G.presetMeaningKey('nope'), null);
  assert.equal(G.errorLabelKey('unknown-preset'), 'gov.err.unknownPreset');
  assert.equal(G.errorLabelKey('preset-conflicts-inline-rules'), 'gov.err.conflict');
  assert.equal(G.errorLabelKey('something-new'), null);
});

// ───────────────────────── 5. 生效快照比对（remount 确认轮询） ─────────────────────────

test('G-9 appliedMatches：未改动节不要求快照翻转；改动节要求已生效且快照翻转', () => {
  const payload = { governance: { hook: { enabled: true } }, capabilities: { watch: { enabled: true } } };
  const applied = { hook: { enabled: true }, watch: { enabled: true } };
  // 未改任何节 ⇒ 直接 true
  assert.equal(G.appliedMatches(payload, 'sig', applied, 'wsig', false, false), true);
  // applied 缺失 ⇒ false（不能把「还没生效」当成生效）
  assert.equal(G.appliedMatches(payload, 'sig', null, 'wsig', true, false), false);
  // governance 改动但 enabled 不匹配 ⇒ false
  assert.equal(G.appliedMatches(payload, 'sig', { hook: { enabled: false } }, 'wsig', true, false), false);
  // governance 改动且快照未变（热更未落）⇒ false，继续轮询
  const h = { enabled: true };
  assert.equal(G.appliedMatches(payload, G.hookSig(h), { hook: h }, 'wsig', true, false), false,
    '快照与修改前相同 ⇒ 热更未落，必须继续轮询而不是判定成功');
  // watch 改动但 applied 无 watch 段 ⇒ false
  assert.equal(G.appliedMatches(payload, null, { hook: { enabled: true } }, 'wsig', false, true), false);
});

test('G-10 hookSig / watchSig 稳定性：键序固定、primitives 排序后比较、非数值阈值记 null', () => {
  const a = G.hookSig({ enabled: true, escalation: { primitives: ['NARROW', 'DENY'], threshold: 3 } });
  const b = G.hookSig({ enabled: true, escalation: { primitives: ['DENY', 'NARROW'], threshold: 3 } });
  assert.equal(a, b, 'primitives 顺序不同但集合相同 ⇒ 签名必须相等（否则 dirty 误报）');
  const c = G.hookSig({ enabled: true, escalation: { threshold: '3' } });
  assert.ok(c.includes('"threshold":null'), '非 number 阈值记 null，不做隐式类型转换');
  const w = G.watchSig({ enabled: false, longrun: { maxDurationMs: 1000 } });
  assert.ok(w.includes('"noProgressWindowMs":null'), '缺阈值键记 null（快照缺键不等于 0）');
});
