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

// 治理配置页「规则预设」多选项静态断言（2026-09-14）：防「面板漏规则集」（L3 未出现的位置就在这里）
// 与「compose 组合项语义回潮」两类回归。
// 形态：客户端 bundle（lib/client.js）为手写 JS（window.__ModuleLoader__ 包装，无运行时 harness），
//   故本测试读源码做契约级断言——与 test/preset-rules.test.js 的 V9（读 README 核清单）同法。
// 断言面：① 可选装载 id 集合 = 三个平级规则集（含 l3-tool-ban）；
//         ② 选项集合不含 compose（组合由多选叠加表达；compose 仅保留 legacy 回显映射）；
//         ③ 中英文案键齐备（l1/l2/l3 + 合计行），compose 文案键已移除；
//         ④ 合计行为通用实现（不依赖「恰好两项」）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(__dirname, '..', 'lib', 'client.js'), 'utf8');

// 面板可选装载 id 集合（源码解析；解析失败即断言失败——不静默跳过）
function optionIds() {
  const m = /function presetOptionIds\(\)\s*\{\s*return\s*\[([^\]]*)\]/.exec(src);
  assert.ok(m, 'presetOptionIds 定义存在（面板多选项唯一来源）');
  return m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

test('W1 规则预设多选项：presetOptionIds = [l1-sensitive, l2-resource, l3-tool-ban, l5-wait-ban]（L3/L5 在面板内）', () => {
  assert.deepEqual(optionIds(), ['l1-sensitive', 'l2-resource', 'l3-tool-ban', 'l5-wait-ban'],
    '四个规则集平级多选；L3（工具黑名单）与 L5（等待能力禁用）必须在面板选项内——否则面板看不到新规则集');
});

test('W2 单选遗产已清除：选项集合不含 compose；面板不再做任何 compose / 单值自动迁移', () => {
  assert.equal(optionIds().includes('compose'), false, 'compose 不得作为面板选项出现（组合 = 多选叠加）');
  assert.equal(/id === 'compose'/.test(src), false, 'compose 专用迁移分支须删除（全面清除单选遗产）');
  assert.equal(/presetMeaningKey\('compose'\)/.test(src), false,
    '不得再以 compose 文案渲染「组合摘要行」（compose 文案键已删，用了就是漏改）');
});

test('W3 文案面：zh/en 各含 l1/l2/l3 + 合计行键；compose 文案键已删', () => {
  for (const key of ['gov.preset.l1', 'gov.preset.l2', 'gov.preset.l3', 'gov.preset.total']) {
    const hits = src.split('"' + key + '"').length - 1;
    assert.equal(hits, 2, `${key} 应在 zh/en 两份 locales 各出现一次（实际 ${hits}）`);
  }
  assert.equal(src.includes('gov.preset.compose'), false, 'compose 文案键应删除（不再有组合项语义）');
});

/**
 * 取 `gov-config` 段并用 `new Function` 独立求值（与 `test/panel-gov-config.test.js` 同法：
 * 段顶层是纯函数声明 ⇒ 只取函数，不执行任何 UI 组件）。`tt` 由调用方注桩（返回 locale 模板）。
 *
 * 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:63`】原形态是
 * `assert.match(src, /function fmtN2\(k, n, m\)/)` —— 锁的是**函数签名文本**（改参数名/加空格即假红，
 * 且不证明双占位符真的都被替换）。⇒ 上移为**函数行为**判据。
 */
function evalFmtN2(tt) {
  const marker = '// ===== [panel-segment] gov-config.js =====';
  const start = src.indexOf(marker);
  assert.ok(start >= 0, '前提：client.js 须含 gov-config 段标记');
  const rel = src.slice(start + marker.length);
  const nextMarker = rel.indexOf('// ===== [panel-segment]');
  let seg;
  if (nextMarker >= 0) {
    seg = src.slice(start, start + marker.length + nextMarker);
  } else {
    // gov-config 是**末段** ⇒ 后界 = 外壳尾（与 panel-gov-config.test.js::segmentOf 同一形态）
    const SHELL_TAIL = '  }\n});\n';
    assert.ok(src.endsWith(SHELL_TAIL), '前提：client.js 缺外壳尾（末段抽取的后界）');
    seg = src.slice(start, src.length - SHELL_TAIL.length);
  }
  return new Function('tt', seg + '\n; return { fmtN2 };')(tt);
}

test('W4 合计行：fmtN2 通用实现（已选 N 项 · 合计 M 条），不依赖固定两项', () => {
  // 【改造站点 `:63`】行为面：两个占位符都被替换，且「非两项」输入照样正确（原文本断言给不出这条）。
  const { fmtN2 } = evalFmtN2((k) => (k === 'gov.preset.total' ? '已选 {n} 项 · 合计 {m} 条' : k));
  assert.equal(typeof fmtN2, 'function', 'fmtN2 须可从 gov-config 段取出并调用（导出面/函数外形）');
  assert.equal(fmtN2('gov.preset.total', 3, 12), '已选 3 项 · 合计 12 条',
    '双占位符须都被替换（N=3/M=12 的「非两项」输入）');
  assert.equal(fmtN2('gov.preset.total', 4, 7), '已选 4 项 · 合计 7 条', '换参数须跟着变（非硬编码）');
  // 【改造站点 `:64`】调用点在档：文本形态判据保留但**空白/引号无关**（原逐字正则对空格敏感）。
  assert.match(src, /fmtN2\(\s*['"]gov\.preset\.total['"]\s*,\s*presetSel\.length\s*,\s*presetTotal\s*\)/,
    '合计行调用点在档（fmtN2(总行键, 已选项数, 规则总数)；空白/引号样式不限）');
  assert.equal(/presetSel\.length === 2/.test(src), false, '不得再以「恰好两项」判定组合摘要');
});

test('W5 单值形态不再自动迁移（单选遗产清除）：formPresetOf 只接受数组，非数组原样保留交后端拒', () => {
  assert.match(src, /if \(!Array\.isArray\(pv\)\) return \{ custom: pv \}/, '非数组形态不得自动包装或迁移');
  assert.equal(/typeof pv === 'string' \? \[pv\]/.test(src), false, '不得保留单值字符串的自动包装（单选遗产）');
});
