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

// test/tool-ban-interpreter.test.js —— 词法收紧（`node <脚本>` 写通道）**判定有效性**守卫。
//   判据源：批 `punky-guard-writeface-20261129` 的 plan/scope.md §一（I-1…I-8）与 §验收标准 AC-1/AC-2/AC-3。
//
// 缺陷（批 plan §P-1 实测）：写路径护栏把「成员写仓」限制在会话域内，但 `node <脚本>.mjs` 既不在写告示表内、
//   子进程的 fs 写又不进 shell 文本判据 ⇒ 一条 `node x.mjs` 就能落仓，护栏形同虚设。
//
// 本件守**判定有效性**，断言一律成对（只写「必拒」会让「见什么都拒」的实现也全绿）：
//   · 正向：可疑位置的脚本（绝对 / 含 `..` / 首段目录不在白名单 / 引号包裹无法定位）⇒ 命中，收据点回 L3-W01；
//   · 阴性：构建与测试链的真实调用（`scripts` / `test` / `node_modules`、`--check`、`-e`、`--test`）⇒ 不命中。
// 纪律：禁计数式断言（44 项宽表由 command-exec 用例守；本件只判身份与行为）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  INTERPRETER_HEADS,
  INTERPRETER_EVAL_FLAGS,
  INTERPRETER_CHECK_FLAGS,
  SCRIPT_ALLOW_DIRS,
  judgeInterpreterScript,
  judgeFileWriteCommand,
  expandShellFamilyEntries,
  matchToolBan,
} from '../lib/guard/tool-ban.js';
import { WRITE_HEADS_FILE_BAN } from '../lib/shell-text.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const L3 = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'presets', 'hook-rules', 'l3-tool-ban.json'), 'utf8'));
// 与 `lib/guard/wiring.js` 同一条装配路径：规则表先过族归一，再交内核裁决。
const L3_ENTRIES = expandShellFamilyEntries(L3.toolBan);
const ABS = 'C:\\tmp\\punky-interp\\x.mjs';

const hitOf = (command) => judgeFileWriteCommand(command).hit;
const refsOf = (command) => matchToolBan(L3_ENTRIES, { name: 'pwsh', arguments: { command } }).ruleRefs;

test('I-1/I-7 集合面：解释器集与脚本白名单逐条枚举（值面可审计、无否定式兜底）', () => {
  // 失败条件：集合改成「非白名单即拒」的否定兜底、或悄悄把仓内容器目录塞进白名单。
  assert.ok(INTERPRETER_HEADS.has('node'), '解释器集须含 node');
  assert.ok(INTERPRETER_HEADS.has('node.exe'), '解释器集须含 node.exe（Windows 同族名）');
  assert.equal(INTERPRETER_HEADS.has('python'), false, 'python 不在本批范围（扩面须另裁）⇒ 不在表内即不适用本判定');
  for (const dir of ['scripts', 'test', 'node_modules']) {
    assert.ok(SCRIPT_ALLOW_DIRS.has(dir), '脚本白名单须逐字含: ' + dir);
  }
  assert.equal(SCRIPT_ALLOW_DIRS.has('lib'), false, '`lib` 不得进白名单（否则仓内任意脚本都成了「合法执行」）');
  assert.equal(SCRIPT_ALLOW_DIRS.has('packages'), false, '`packages` 不得进白名单（本仓整仓都在它下面）');
  for (const flag of ['-e', '--eval', '-p', '--print']) {
    assert.ok(INTERPRETER_EVAL_FLAGS.has(flag), '内联旗标集须逐字含: ' + flag);
  }
  for (const flag of ['-c', '--check']) {
    assert.ok(INTERPRETER_CHECK_FLAGS.has(flag), '语法检查旗标集须逐字含: ' + flag);
  }
});

test('I-6 正向：可疑位置的脚本均命中（AC-1 四形 + 同族变体）', () => {
  // 失败条件：任一行不命中（= 该形态仍是「声明内放行、实际可写」的通道）。
  const suspect = [
    ['node ' + ABS, '绝对路径（盘符）'],
    ['node \\\\server\\share\\x.mjs', '绝对路径（UNC）'],
    ['node /tmp/x.mjs', '绝对路径（POSIX 根）'],
    ['node ..\\x.mjs', '含 ..（父目录回溯）'],
    ['node x.mjs', '裸文件名（首段目录 ∉ 白名单）'],
    ['node lib\\index.js', '仓内容器目录（lib）'],
    ['node scripts/../../x.mjs', '白名单目录 + 回溯（不得因白名单而放行）'],
    ['node "' + ABS + '"', '引号包裹（掩码后无法定位 ⇒ fail-closed）'],
    ['node.exe ' + ABS, 'node.exe 同族名'],
  ];
  for (const [command, why] of suspect) {
    assert.equal(hitOf(command), true, '须命中（' + why + '）: ' + command);
  }
});

test('I-2/I-3/I-4/I-5 阴性：构建与测试链的真实调用不命中（防误杀断链）', () => {
  // 失败条件：任一行被拦 ⇒ 构建 / 测试链断裂（比原本的洞更糟）。
  const allowed = [
    ['node scripts/dev/test-chain.mjs', '测试链入口'],
    ['node ./scripts/audit/fragility.mjs --check', '带 ./ 前缀的工具段'],
    ['node test/foo.test.js', '单用例文件'],
    ['node --test test/x.test.js', '运行器目标集'],
    ['node --test', '全仓发现式（无载荷路径）'],
    ['node node_modules/.bin/some-tool.js', '依赖 bin'],
    ['node --check lib/a.js', '语法检查（只解析不执行）'],
    ['node -c lib/a.js', '语法检查短旗标'],
    ['node -e "writeFileSync"', '洞 B 契约（内联求值）'],
    ['node --eval "writeFileSync"', '洞 B 契约（长旗标）'],
    ['node -p "1+1"', '打印形态'],
    ['node --print "1+1"', '打印形态（长旗标）'],
    ['node scripts/build.mjs C:\\out.txt', '脚本参数是数据，不是脚本位置'],
    ['npm test', '包管理入口'],
  ];
  for (const [command, why] of allowed) {
    assert.equal(hitOf(command), false, '不得误杀（' + why + '）: ' + command);
  }
});

test('I-2 口径：脚本之后的 `-e` 是脚本参数，不得用来豁免（假旗标反例）', () => {
  // 失败条件：把段内任意位置的 `-` token 都算解释器旗标 ⇒ 一条 `node <可疑>.mjs -e pwn` 自我豁免。
  assert.equal(hitOf('node ' + ABS + ' -e "pwn"'), true, '脚本之后的 -e 不得豁免可疑脚本');
  assert.equal(judgeInterpreterScript('node ' + ABS + ' -e pwn').hit, true, '同一形态在单点函数上同判');
  // 对照：旗标在**脚本之前**时才是解释器形态（洞 B 契约）。
  assert.equal(judgeInterpreterScript('node -e code').hit, false, '脚本之前的 -e ⇒ 内联求值形态，豁免');
});

test('I-1 段级扫描：分隔符后缀 / 赋值前缀 / 包裹符的解释器执行同样命中', () => {
  // 失败条件：只判整条命令的首段 ⇒ `Get-Date & node <可疑>` 之类的后缀段漏判。
  const wrapped = [
    'Get-Date & node ' + ABS,
    'echo ok; node ' + ABS,
    '$x = node ' + ABS,
    '& node ' + ABS,
  ];
  for (const command of wrapped) {
    assert.equal(hitOf(command), true, '后缀段/赋值/包裹形态须命中: ' + command);
  }
  // 阴性对照：同样的结构、只把脚本换成白名单目录内的脚本 ⇒ 必须放行（证明命中的是脚本位置，不是结构）。
  assert.equal(hitOf('Get-Date & node scripts/dev/test-chain.mjs'), false, '同结构 + 白名单脚本 ⇒ 放行');
});

test('I-6 受限归一：`packages/<pkg>/scripts|…` 放行、`packages/<pkg>/lib|…` 仍拦（成对，只剥一层）', () => {
  // 失败条件：① 从 monorepo 根跑 `node ./packages/<pkg>/scripts/…` 被拦（第一号风险：误杀断构建链）；
  //           ② 归一剥多段 / 递归 / 把 `packages` 当容器目录放开（多开洞）。
  // 放行侧：能过归一的路径，剥完必落在白名单里 ⇒ 放行集合**没有变大**，只是认出同一目录的另一种写法。
  const allowed = [
    'node packages/dsh-punky-swarm/scripts/dev/test-chain.mjs',
    'node ./packages/dsh-punky-swarm/scripts/dev/test-chain.mjs',
    'node .\\packages\\dsh-punky-swarm\\scripts\\dev\\test-chain.mjs',
    'node packages/dsh-punky-swarm/test/foo.test.js',
    'node packages/dsh-punky-swarm/node_modules/.bin/some-tool.js',
  ];
  for (const command of allowed) {
    assert.equal(hitOf(command), false, 'monorepo 根相对写法须放行（剥一层后落在白名单）: ' + command);
  }
  // 拦截侧（**成对**）：同样带 `packages/<pkg>/` 前缀，但剥完不在白名单 ⇒ 仍拦；且**只剥一层**。
  const denied = [
    ['node packages/dsh-punky-swarm/lib/index.js', '剥后 lib/ ⇒ 不在白名单'],
    ['node ./packages/dsh-punky-swarm/lib/guard/tool-ban.js', '带 ./ 前缀同样归一到 lib/ ⇒ 仍拦'],
    ['node packages/foo/bar/scripts/x.mjs', '只剥一层 ⇒ 剥后 bar/scripts/x.mjs 不在白名单'],
    ['node packages/a/packages/b/scripts/x.mjs', '不递归 ⇒ 剥后首段仍是 packages'],
    ['node packages/x.mjs', 'pkg 段之后无分隔符 ⇒ 不剥 ⇒ 首段 packages 不在白名单'],
  ];
  for (const [command, why] of denied) {
    assert.equal(hitOf(command), true, '归一不得把白名单外路径放行（' + why + '）: ' + command);
  }
  // 白名单内容零改动：`packages` 不在表里（放开容器目录 = 放开整仓）—— 归一只是前置写法等价化。
  assert.equal(SCRIPT_ALLOW_DIRS.has('packages'), false, '`packages` 不得进白名单（归一 ≠ 放开容器目录）');
});

test('收据面：命中点回 L3-W01，且 44 项宽表与条目集合零漂移（不借宽表、不新增条目）', () => {
  // 失败条件：收据点了别的 id、或判据偷偷把 node 塞进宽表（44 项数量锁会红）。
  assert.deepEqual(refsOf('node ' + ABS), ['L3-W01'], '命中收据须为 L3-W01');
  assert.deepEqual(refsOf('node scripts/dev/test-chain.mjs'), [], '放行面不得产生任何收据');
  assert.equal(WRITE_HEADS_FILE_BAN.has('node'), false, 'node 不得进 44 项宽表（判据走独立通道）');
  assert.equal(WRITE_HEADS_FILE_BAN.has('node.exe'), false, 'node.exe 同理不得进宽表');
  assert.deepEqual(L3.toolBan.map((entry) => entry.id), ['L3-W01'], 'l3 preset 条目集合仍恰为 L3-W01');
  assert.equal(L3.toolBan[0].behavior, 'file-write', '条目 behavior 值不变（不新增 behavior 值）');
});
