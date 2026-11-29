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

// test/write-path-hole-a.test.js —— 洞 A（`terminal_send` 写通道）**判定有效性**守卫。
//   判据源：批 `punky-r1-and-holes-20261129` 的 `plan/scope.md` §验收标准 AC-5 / AC-6 / AC-7 / AC-10
//           与 §方案 S-3（A-甲「族补入」+ 第二刀「逐工具取参键表」）。
//
// 缺陷（p0 实测 P-3，两个缺口叠加）：
//   ① 名字侧：`SHELL_TOOL_FAMILY` 不含 `terminal_send` ⇒ `entry.tool !== name` 一条也匹配不上；
//   ② 取参侧：`matchToolBan` 只读 `args.command`，而本工具载荷键是 `text` ⇒ 即使补了条目也恒 `hit=false`。
//   两者缺任一，结果都只是「看起来在拦」的假面（p0 探针 A5 = 0 违例 / A6 = 1 命中即此实证）。
//
// 本件守的是**判定有效性**（含正反两侧），不是策略表形状（形状由 `write-path-probe-suite.test.js` E2-1 守）。
// 纪律：断言一律「拒 / 通」成对 —— 只写「必拒」会让「所有调用都拒」的实现也全绿。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SHELL_TOOL_FAMILY,
  COMMAND_ARG_KEYS,
  commandArgsOf,
  expandShellFamilyEntries,
  matchToolBan,
} from '../lib/guard/tool-ban.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readPreset = (name) => JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'presets', 'hook-rules', name), 'utf8'));

// 与 `lib/guard/wiring.js:151` 同一条装配路径：规则表先过族归一，再交内核裁决。
const L3 = readPreset('l3-tool-ban.json');
const L5 = readPreset('l5-wait-ban.json');
const L3_ENTRIES = expandShellFamilyEntries(L3.toolBan);
const L5_ENTRIES = expandShellFamilyEntries(L5.toolBan);

const hitsOf = (entries, name, args) => matchToolBan(entries, { name, arguments: args }).violations.length;
const refsOf = (entries, name, args) => matchToolBan(entries, { name, arguments: args }).ruleRefs;
const send = (payload) => ({ sessionId: 'session-hole-a', ...payload });

test('HA-1 洞 A 写禁区：`terminal_send` 载写命令必拒（AC-5 / AC-6 两侧键）', () => {
  // 失败条件：text 载荷未被判为写（修前即如此）、command 别名位未被读到、或命中不点回源条目 id。
  assert.equal(hitsOf(L3_ENTRIES, 'terminal_send', send({ text: 'echo x > forbidden.txt' })), 1,
    'text 载荷含重定向 ⇒ 必拒（修前读数 = 0，p0 探针 A1）');
  assert.equal(hitsOf(L3_ENTRIES, 'terminal_send', send({ command: 'echo x > forbidden.txt' })), 1,
    'command 别名位 ⇒ 同样读到并拒（AC-6：取参映射生效后才成立，修前 p0 探针 A2 = 0）');
  assert.equal(hitsOf(L3_ENTRIES, 'terminal_send', send({ text: 'Set-Content -Path a.json -Value x' })), 1,
    '写动词 cmdlet 形态 ⇒ 必拒');
  assert.deepEqual(refsOf(L3_ENTRIES, 'terminal_send', send({ text: 'echo x > forbidden.txt' })), ['L3-W01'],
    '收据须点回源条目 L3-W01（A-甲不新增条目 ⇒ P-1b / R-2 结构锁零漂移）');
});

test('HA-2 洞 A 写允许面：正常终端调用必通（AC-7，含「不得所有调用都拒」）', () => {
  // 失败条件：任一正常命令被判写（一刀切），或空载荷被判写。
  for (const text of ['npm run build', 'npm test', 'Get-ChildItem .', 'git status --porcelain', 'node --test test/x.test.js']) {
    assert.equal(hitsOf(L3_ENTRIES, 'terminal_send', send({ text })), 0,
      '正常终端命令不得被误伤: ' + JSON.stringify(text));
  }
  assert.equal(hitsOf(L3_ENTRIES, 'terminal_send', send({})), 0,
    '只给 sessionId（无命令载荷）⇒ 不得拒（拒了就是「所有调用都拒」）');
});

test('HA-3 对照组：pwsh / bash / ops_bash 既有面拒与通均未退化', () => {
  // 失败条件：族补入新成员后既有三条 shell 后端的判定反而变松或变紧。
  for (const name of ['pwsh', 'bash', 'ops_bash']) {
    assert.equal(hitsOf(L3_ENTRIES, name, { command: 'echo x > forbidden.txt' }), 1, name + ' 写命令必拒');
    assert.equal(hitsOf(L3_ENTRIES, name, { command: 'Get-ChildItem .' }), 0, name + ' 只读命令必通');
  }
});

test('HA-4 取参键表：逐工具显式、表外回落 command、原型链同名键不假命中', () => {
  // 失败条件：表内工具取错键、表外工具不再读 command（会静默放开既有面）、或非法工具名把内核打崩。
  assert.deepEqual([...COMMAND_ARG_KEYS.terminal_send], ['text', 'command'], 'terminal_send 的首选键须是真实的 text');
  assert.deepEqual([...COMMAND_ARG_KEYS.pwsh], ['command'], 'shell 后端键须是 command');
  assert.deepEqual(commandArgsOf('pwsh', { command: 'x' }), ['x'], '表内工具取 command');
  assert.deepEqual(commandArgsOf('unknown_tool', { command: 'x' }), ['x'], '表外工具回落 command（与改动前逐字同义）');
  assert.deepEqual(commandArgsOf('terminal_send', { text: 'a', command: 'b' }), ['a', 'b'], '两个候选都取（任一命中即拒）');
  assert.deepEqual(commandArgsOf('unknown_tool', {}), [undefined], '无候选键 ⇒ [undefined]（tool-disabled 面据此不看参数）');
  assert.deepEqual(commandArgsOf('constructor', {}), [undefined], '原型链上的同名键不得被当成表项');
  assert.doesNotThrow(() => matchToolBan(L3_ENTRIES, { name: 'constructor', arguments: {} }),
    '非法工具名不得把内核打崩（守卫须自行兜住）');
  assert.deepEqual(matchToolBan(L3_ENTRIES, { name: 'constructor', arguments: {} }).violations, [],
    '未登记的工具名仍是零命中（不因回落逻辑而误拒）');
});

test('HA-5 连带行为须可核：L5 `wait-sleep` 一并展开到 terminal_send，且每 (工具, 行为) 只产出 1 条', () => {
  // 失败条件：连带面无人声明也无判据（静默扩面）、或一条命令被记成 N 条拒因（收据噪声）。
  // 说明：族展开对**所有** behavior 面生效 ⇒ 补 `terminal_send` 会连带走 L5 的等待面。
  //   这与 L5「等待能力禁用」同向（收紧），已在 `tool-ban.js` 常量注释与 lane 产物中声明。
  assert.equal(L5_ENTRIES.filter((e) => e.tool === 'terminal_send').length, 1,
    '三条 wait-sleep 源条目只许产出 1 条 terminal_send（否则一条命令会记 3 条拒因）');
  assert.equal(hitsOf(L5_ENTRIES, 'terminal_send', send({ text: 'Start-Sleep -Seconds 5' })), 1, '终端里段首等待命令被拒');
  assert.equal(hitsOf(L5_ENTRIES, 'terminal_send', send({ text: 'npm test' })), 0, '连带面不得误伤正常终端命令');
  assert.equal(hitsOf(L5_ENTRIES, 'wait_agent', {}), 1,
    '无命令载荷仍须命中（tool-disabled 不看参数 ⇒ 取参回落 `[undefined]` 后语义不变）');
});

test('HA-6 可证伪对照：同一条命令在**修前路径**上仍是 0（证 HA-1 非恒真）', () => {
  // 失败条件：原始表（未经族归一 = 修前形态）也能命中 ⇒ HA-1 的 1 与本次两条改动无关，断言恒真。
  assert.equal(hitsOf(L3.toolBan, 'terminal_send', send({ text: 'echo x > forbidden.txt' })), 0,
    '修前形态（族不含该名 + 只读 command）⇒ 0 违例（p0 探针 A1 实测同读数）');
  assert.equal(SHELL_TOOL_FAMILY.includes('terminal_send'), true,
    '「修前形态 = 0」与「修后 = 1」之间的唯一差异就是族成员位 ⇒ 本对照有分辨力');
});
