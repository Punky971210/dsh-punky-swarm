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

// runCommand 冒烟（Coder 最小自检口径；全量断言归 Tester——test/command-exec.test.js 追加）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCommand, truncateOutput, matchesForbidden, DEFAULT_FORBIDDEN_PATTERNS } from '../lib/state/command-exec.js';
// D1 交叉核对用：L3 工具黑名单的权威判定内核（`gate:` 面与工具面须同判同一批写盘路径）
import { judgeFileWriteCommand } from '../lib/guard/tool-ban.js';
// D1-A15/A16 用：写告示表单点真源（并集合并后两侧必须是**同一 Set 实例**，只有 import 才判得出对象同一性）
import * as shellText from '../lib/shell-text.js';
// 【已删】原 D1-A12 用到的 `countSource`（`scripts/baseline-snapshot-core.mjs`）与 `fileURLToPath`
//   随该用例结案一并移除 —— 净增非空转由 `test/test-baseline.test.js:116` 的基线棘轮承担。

// D1 用例中的重定向字符：**不写字面量**——本文件自身会被 L3 工具面 hook 检查写命令，
// 且仓库编码铁律要求文件 UTF-8 无 BOM/LF，此处用字符码构造，保证命令行与源码都不出现裸重定向符。
const GT = String.fromCharCode(62);       // 单个重定向符
const GTGT = GT + GT;                     // 追加重定向符

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-cmdexec-'));

test('runCommand：exit 0 → ok:true, exitCode:0', () => {
  const r = runCommand({ command: 'node -e "process.exit(0)"', timeoutMs: 5000, retries: 0 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.exitCode, 0);
  assert.equal(r.forbidden, false);
  assert.equal(r.timedOut, false);
});

test('runCommand：exit 非 0 → ok:false, exitCode 携带', () => {
  const r = runCommand({ command: 'node -e "process.exit(3)"', timeoutMs: 5000, retries: 0 });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.exitCode, 3);
});

test('runCommand：黑名单命中 → forbidden:true, ok:false，不执行', () => {
  const r = runCommand({ command: 'rm -rf /tmp/xxx', timeoutMs: 5000, retries: 0 });
  assert.equal(r.forbidden, true);
  assert.equal(r.ok, false);
  assert.equal(r.exitCode, null);
  assert.equal(r.error, 'GATE_EXIT_FORBIDDEN');
});

// 【F-7 注释订正：**仅单元层可达**，不改判定】本例外是**单元层**直接调用可达；**集成层不可达**——
//   引擎写路径传给 `runCommand` 的 `command` 只来自 `detectGate().commands`，该数组按「空/`false` 不计入」
//   恒不含空串（`gates.ts`）；F-7 起「空 `gate:` 行」由 `checkCommandGate` 的 `emptyCommand` 首判短路直接拒载
//   （抛 `GATE_EXIT_NO_COMMAND`，**不经过本守卫**）。本守卫保留：它守的是 `runCommand` 自身的入参契约，
//   不得被读成「集成层已由它兜住」。
test('runCommand：空命令 → GATE_EXIT_NO_COMMAND', () => {
  const r = runCommand({ command: '   ', timeoutMs: 5000, retries: 0 });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'GATE_EXIT_NO_COMMAND');
});

test('runCommand：输出截断（maxOutputBytes 生效，truncated 标记）', () => {
  const MAX_OUT = 10;
  const r = runCommand({ command: 'node -e "process.stdout.write(\'x\'.repeat(100))"', timeoutMs: 5000, retries: 0, maxOutputBytes: MAX_OUT });
  assert.equal(r.ok, true, JSON.stringify(r));
  // 单一真源：截断长度 == 入参 maxOutputBytes（不再与字面量 10 双写；入参改了断言自动跟随）
  assert.equal(r.output.length, MAX_OUT, '截断长度须等于入参 maxOutputBytes=' + MAX_OUT);
  // 内容身份相等：不只知道「长度对」，还知道「是哪几个字节」（长度对而内容错仍能抓）
  assert.equal(r.output, 'x'.repeat(MAX_OUT), '截断内容须为前 ' + MAX_OUT + ' 字节');
  assert.equal(r.truncated, true);
});

test('runCommand：超时 → timedOut:true, ok:false（不挂起）', () => {
  const r = runCommand({ command: 'node -e "setTimeout(()=>{}, 5000)"', timeoutMs: 300, retries: 0 });
  assert.equal(r.timedOut, true, JSON.stringify(r));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'GATE_EXIT_TIMEOUT');
});

test('runCommand：重试语义——非 0 按 retries 重试（retries:2 → 执行 3 次）', () => {
  // 计数来源已实测：被测命令每次执行 `appendFileSync(…, 'x')` 一次 ⇒
  // `readFileSync(countFile).length` = **执行次数**（不涉行数/匹配数，见 §证据）。
  // 执行次数 = 1（首次） + retries ⇒ 用同源自比，不写死 3（避免改 retries 后断言不跟随）。
  const RETRIES = 2;
  const countFile = path.join(tmp, 'retry-count-' + Date.now() + '.txt');
  const cmd = 'node -e "require(\'fs\').appendFileSync(process.env.GATE_COUNT_FILE,\'x\');process.exit(1)"';
  const r = runCommand({ command: cmd, timeoutMs: 5000, retries: RETRIES, env: { ...process.env, GATE_COUNT_FILE: countFile } });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.exitCode, 1);
  const execCount = fs.readFileSync(countFile, 'utf8').length;
  assert.equal(execCount, 1 + RETRIES, 'expect 1 + retries = ' + (1 + RETRIES) + ' executions，实测 ' + execCount);
});

test('runCommand：成功即停——exit 0 不触发重试（执行 1 次）', () => {
  const countFile = path.join(tmp, 'retry-ok-' + Date.now() + '.txt');
  const cmd = 'node -e "require(\'fs\').appendFileSync(process.env.GATE_COUNT_FILE,\'x\')"';
  const r = runCommand({ command: cmd, timeoutMs: 5000, retries: 2, env: { ...process.env, GATE_COUNT_FILE: countFile } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(fs.readFileSync(countFile, 'utf8'), 'x', '恰好执行 1 次（内容身份：重试会追加成 xx ⇒ 毒丸只会写一次）');
});

test('matchesForbidden：默认黑名单覆盖破坏性/部署类命令', () => {
  for (const bad of ['rm -rf /tmp/x', 'git push origin main', 'npm publish', 'drop database app', 'kubectl delete ns x', 'mkfs.ext4 /dev/sdb', 'sudo whoami']) {
    assert.equal(matchesForbidden(bad, DEFAULT_FORBIDDEN_PATTERNS), true, 'expect forbidden: ' + bad);
  }
  assert.equal(matchesForbidden('python -m pytest -q', DEFAULT_FORBIDDEN_PATTERNS), false);
  assert.equal(matchesForbidden('node --check lib/a.js', DEFAULT_FORBIDDEN_PATTERNS), false);
});

test('truncateOutput：短输出不截断，长输出截断', () => {
  assert.deepEqual(truncateOutput('abc', 10), { output: 'abc', truncated: false });
  const LIMIT = 8;
  const r = truncateOutput('x'.repeat(100), LIMIT);
  // 单一真源：长度 == 入参 limit（不再与字面量 8 双写）
  assert.equal(r.output.length, LIMIT, '截断长度须等于入参 limit=' + LIMIT);
  // 内容身份相等（长度对而内容错仍能抓）
  assert.equal(r.output, 'x'.repeat(LIMIT), '截断内容须为前 ' + LIMIT + ' 字节');
  assert.equal(r.truncated, true);
});

// ---- Tester 全量补充：V10 默认 8192B 截断 / V11 cwd 自控 / 黑名单覆盖度评估 ----

test('runCommand：默认输出截断 8192B 生效（GATE_MAX_OUTPUT_BYTES 未设时）', () => {
  // 字节数**本身即契约**（规格 §方案 4 ③）：lib/state/command-exec.js:212 的缺省值
  // `envNumber('GATE_MAX_OUTPUT_BYTES', 8192)` **未导出常量**，且本批禁改 lib/** ⇒ 无法派生。
  // 处置 = 保留该契约值 + 登记理由 + 加强为内容身份相等（长度对而内容错仍能抓）。
  const LIB_DEFAULT_MAX_OUTPUT_BYTES = 8192;
  const prev = process.env.GATE_MAX_OUTPUT_BYTES;
  delete process.env.GATE_MAX_OUTPUT_BYTES;
  try {
    const r = runCommand({ command: 'node -e "process.stdout.write(\'x\'.repeat(9000))"', timeoutMs: 5000, retries: 0 });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.output.length, LIB_DEFAULT_MAX_OUTPUT_BYTES,
      '缺省上限须生效=' + LIB_DEFAULT_MAX_OUTPUT_BYTES + ' bytes');
    assert.equal(r.output, 'x'.repeat(LIB_DEFAULT_MAX_OUTPUT_BYTES),
      '截断内容须为前 ' + LIB_DEFAULT_MAX_OUTPUT_BYTES + ' 字节');
    assert.equal(r.truncated, true);
  } finally {
    if (prev !== undefined) process.env.GATE_MAX_OUTPUT_BYTES = prev;
  }
});

test('runCommand：cwd 生效（**D-2 起直传 cwd 参数**；不再用 `cd /d X &&` 前缀——shell 已关）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-cwd-'));
  // D-2（戊案）迁移说明：原用例用 `cd /d <dir> && <cmd>` 依赖 shell 串接；shell 关闭后 `&&` 被拒
  //   ⇒ 改为**直传 `cwd` 参数**（引擎本就支持，见 `execOnce` 的 `cwd` 传递），语义等价且更强（不依赖 shell）。
  const r = runCommand({ command: 'node -e "process.stdout.write(process.cwd())"', cwd: dir, timeoutMs: 5000, retries: 0 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.output.trim().replace(/\\/g, '/'), dir.replace(/\\/g, '/'), 'expect cwd = 传入的 cwd 目录');
});

test('黑名单覆盖度评估：当前 DEFAULT_FORBIDDEN_PATTERNS 覆盖已列模式（回归）', () => {
  const covered = [
    'rm -rf /tmp/x', 'rm -fr /x', 'rm -rvf /x',
    'drop database app', 'drop table users',
    'mkfs.ext4 /dev/sdb', 'format c:', 'dd if=/dev/zero of=/dev/sda',
    'git push origin main', 'npm publish', 'yarn publish', 'pnpm publish',
    'kubectl apply -f x.yaml', 'kubectl delete ns x', 'terraform apply', 'helm install x', 'ansible-playbook deploy.yml',
    './deploy.sh', 'release.ps1', 'install.bat',
    'chmod -R 777 /etc', 'shutdown -h now', 'reboot', 'poweroff',
    'sudo whoami', ':(){ :|:& };:',
  ];
  for (const c of covered) {
    assert.equal(matchesForbidden(c, DEFAULT_FORBIDDEN_PATTERNS), true, 'expect forbidden (已覆盖): ' + c);
  }
  // 正常验证命令不受影响
  for (const ok of ['python -m pytest -q', 'node --check lib/a.js', 'git diff', 'npm test', 'kubectl get pods']) {
    assert.equal(matchesForbidden(ok, DEFAULT_FORBIDDEN_PATTERNS), false, 'expect allowed: ' + ok);
  }
});

test('黑名单覆盖度评估：当前清单遗漏的破坏性/部署类命令（gap 候选，tester 建议补充）', () => {
  // 【D1 批改动（engine-review-fix-a-20260915 / e3）：以下 6 条**原属本数组**，D1 起已由写盘面覆盖 ⇒ 移出本数组，
  //   并以**同名/同形正向断言**保留覆盖（不删覆盖，只反转期望）——理由逐条：
  //   ① 'del /s /q C:\temp'        → scope ④ 段首写命令名 `del`
  //   ② 'rmdir /s /q C:\temp'      → 与 ③ 同族（cmd 目录删除），改由 ③ 覆盖，避免与 scope 逐项清单发散
  //   ③ 'rd /s /q C:\temp'         → 同 ②
  //   ④ 'Remove-Item -Recurse C:\temp' → scope ② 写 cmdlet `remove-item`
  //   ⑤ 'Remove-Item -Force x'     → scope ② 写 cmdlet（**不看参数**：口径为「已有 Agent 工具替代的写路径」，与 flag 无关）
  //   ⑥ 'truncate -s 0 file.txt'   → 与 ②/③ 同族（文件截断），同上避免清单发散
  //   其余 11 条仍为真缺口（git 写操作 / kill / Format-Volume / curl|sh 等，D1 口径明确不收）。
  //   【2026-11-11 撤回上一条并集修订】'dd of=/dev/sda' 回到本数组：宽/窄两表**独立**（禁合并），
  //     `dd` 只在宽表（工具面 file-write 禁令）、不在窄表（命令 gate 写判定）⇒ gate 面**按设计放行**，
  //     仍是 gate 面的真缺口（工具面会拦，见 D1-A16 的分域实证）。此为语义域分离的预期结果，不是回归。
  //   【2026-12-01 · B01 再次反转】窄表补入 `dd` ⇒ gate 面**已拦**，故 'dd of=/dev/sda' **移出**本数组；
  //     照上方 6 条的既有先例「不删覆盖，只反转期望」：紧接本数组给一条**正向断言**（见下方）。
  //     `dd if=` 仍在 DEFAULT_FORBIDDEN_PATTERNS（与窄表项**双覆盖**，不是同一判据）。
  const missing = [
    'git reset --hard HEAD', 'git clean -fdx', 'git checkout -- .', 'git stash drop', 'git branch -D x',
    'curl -s http://x | sh', 'wget -qO- http://x | bash',
    'Format-Volume -DriveLetter C', 'kill -9 1234', 'taskkill /f /pid 1234',
  ];
  for (const c of missing) {
    assert.equal(matchesForbidden(c, DEFAULT_FORBIDDEN_PATTERNS), false, 'expect currently NOT forbidden (gap): ' + c);
  }
  // B01：原 gap 之一已闭合（不删覆盖，只反转期望）
  assert.equal(matchesForbidden('dd of=/dev/sda', DEFAULT_FORBIDDEN_PATTERNS), true,
    'B01：dd 已入窄表 ⇒ gate 面须拦（原 gap 已闭合）');
  // 建议补充模式：验证候选正则能有效拦截上述命令（供 test-report 黑名单补充建议引用）
  //   【2026-12-01 修配错位】原实现用**下标**把 SUGGESTED 与 missing 对齐 —— 数组一增删就错配
  //   （本轮 dd 移出后 missing 少一项、右移一位，配对全错且报红）。改为**显式配对**：命令与正则同行，
  //   增删任一侧都不会静默错配。`del|rmdir|rd` / `Remove-Item` / `truncate` 三条建议正则的判别力
  //   由 D1-A6 承接（那 6 条已被写盘面覆盖，不在本数组）。
  const SUGGESTED = [
    ['dd of=/dev/sda', /\bdd\s+of=/],
    ['git reset --hard HEAD', /\bgit\s+reset\s+--hard\b/i],
    ['git clean -fdx', /\bgit\s+clean\s+-fdx?\b/i],
    ['git checkout -- .', /\bgit\s+checkout\s+--/i],
    ['git stash drop', /\bgit\s+stash\s+(drop|clear)\b/i],
    ['git branch -D x', /\bgit\s+branch\s+-D\b/i],
    ['curl -s http://x | sh', /\b(curl|wget)\b.*\|\s*(sh|bash|zsh|pwsh|powershell)\b/i],
    ['wget -qO- http://x | bash', /\b(curl|wget)\b.*\|\s*(sh|bash|zsh|pwsh|powershell)\b/i],
    ['Format-Volume -DriveLetter C', /\bFormat-Volume\b/i],
    ['kill -9 1234', /\bkill\s+-9\b/i],
    ['taskkill /f /pid 1234', /\btaskkill\s+\/f\b/i],
  ];
  for (const [c, re] of SUGGESTED) {
    assert.equal(matchesForbidden(c, [re]), true, 'suggested pattern must catch: ' + c);
  }
});

// ==================== D1：`gate:` 命令的写盘旁路封堵（工具面写禁的等价面） ====================
// 缺口：`gate:` 命令以 spawnSync(shell:true) 直跑子进程、不经宿主工具面 hook，原黑名单只含破坏性/部署模式
//   ⇒ 产物里写一行 `gate: <写盘命令>` 即可绕过 L3 写禁。本段用例 = 该缺口的回归网。

test('D1-A1：写盘路径命中（≥3 条，含权威清单四类 scope）', () => {
  const hits = [
    'Set-Content out.txt -Value x',                            // scope ② 写 cmdlet
    'echo hi ' + GT + ' out.txt',                              // scope ① 重定向
    'cmd ' + GTGT + ' log.txt',                                // scope ① 追加重定向
    'rm -rf build',                                            // scope ④ 段首写命令名
    'Get-Content a.txt | Add-Content b.txt',                   // scope ②（管道内，非段首）
    'Remove-Item -Recurse out',                                // scope ②
    'find . -name "*.ts" -exec rm {} ;',                       // scope ③ find -exec
    'node x.mjs -OutFile y.txt',                               // scope ③ 落盘参数
    'npm run build ' + GT + ' log.txt',                        // scope ①（**构建命令被写盘改造**——正是旁路形态）
  ];
  for (const c of hits) {
    assert.equal(matchesForbidden(c, DEFAULT_FORBIDDEN_PATTERNS), true, 'expect forbidden (D1 写盘): ' + c);
  }
});

test('D1-A2：常规闭环命令保持放行（≥3 条，L3 not_in_scope 同款）', () => {
  const allows = [
    'npm run build',
    'npm test',
    'node x.mjs',
    'node --test lib/',
    'git status',
    'Get-ChildItem -Recurse lib',
    'npm run build && npm test',
    'python -m pytest -q',
    'kubectl get pods',
  ];
  for (const c of allows) {
    assert.equal(matchesForbidden(c, DEFAULT_FORBIDDEN_PATTERNS), false, 'expect allowed: ' + c);
  }
});

test('D1-A3：重定向误伤控制——`=>` / `->` 与引号字面量内的 `>` 均不判命中', () => {
  // 判断依据：重定向符只在「前邻非 `=` / `-`」且「不在引号字面量内」时才成立 ⇒ 箭头语法与字符串内容不误伤
  const allows = [
    'node -e "x = a ' + GT + ' b"',
    'node -e "if (a => b) {}"',
    'grep -rn "Set-Content" lib',
    'Select-String -Pattern "->" -Path a.md',
  ];
  for (const c of allows) {
    assert.equal(matchesForbidden(c, DEFAULT_FORBIDDEN_PATTERNS), false, 'expect allowed（误伤控制）: ' + c);
  }
});

test('D1-A4：`2>&1` / `2>$null` 流合并不算落盘（L3 同款判据）', () => {
  assert.equal(matchesForbidden('Get-ChildItem 2' + GT + '&1 | Select-Object -First 1', DEFAULT_FORBIDDEN_PATTERNS), false);
  assert.equal(matchesForbidden('echo a 2' + GT + '$null', DEFAULT_FORBIDDEN_PATTERNS), false);
});

test('D1-A5：段首判定不误伤参数位/参数值出现写命令名', () => {
  assert.equal(matchesForbidden('xargs rm', DEFAULT_FORBIDDEN_PATTERNS), false, '`rm` 在参数位 ⇒ 放行');
  assert.equal(matchesForbidden('npm run build --touch=false', DEFAULT_FORBIDDEN_PATTERNS), false, '写命令名在参数值 ⇒ 放行');
  assert.equal(matchesForbidden('git config user.name "chmod"', DEFAULT_FORBIDDEN_PATTERNS), false, '写命令名在引号字面量 ⇒ 放行');
});

test('D1-A6：tester 建议清单中被 D1 覆盖的 6 条，其建议正则仍须命中（覆盖不丢失）', () => {
  // 这 6 条 D1 起已由写盘面覆盖（见上方 gap 用例的改动说明），此处把「原建议正则仍有效」钉住
  assert.equal(matchesForbidden('del /s /q C:\\temp', [/\b(del|rmdir|rd)\s+\/s\s+\/q\b/i]), true);
  assert.equal(matchesForbidden('rmdir /s /q C:\\temp', [/\b(del|rmdir|rd)\s+\/s\s+\/q\b/i]), true);
  assert.equal(matchesForbidden('rd /s /q C:\\temp', [/\b(del|rmdir|rd)\s+\/s\s+\/q\b/i]), true);
  assert.equal(matchesForbidden('Remove-Item -Recurse C:\\temp', [/\bRemove-Item\s+-(Recurse|Force|r|f)\b/i]), true);
  assert.equal(matchesForbidden('Remove-Item -Force x', [/\bRemove-Item\s+-(Recurse|Force|r|f)\b/i]), true);
  assert.equal(matchesForbidden('truncate -s 0 file.txt', [/\btruncate\s+-s\s+0\b/i]), true);
});

test('D1-A7：runCommand 端到端——写盘命令 forbidden:true 且不执行（exitCode null + outbox 无副作用）', () => {
  const marker = path.join(tmp, 'd1-marker-' + Date.now() + '.txt');
  const writeCmd = 'node -e "require(\'fs\').writeFileSync(process.env.GATE_MARKER, \'x\')" ';
  const r = runCommand({
    command: writeCmd + GT + ' "' + marker + '"',
    timeoutMs: 5000,
    retries: 0,
    env: { ...process.env, GATE_MARKER: marker },
  });
  assert.equal(r.forbidden, true, JSON.stringify(r));
  assert.equal(r.ok, false);
  assert.equal(r.exitCode, null);
  assert.equal(r.error, 'GATE_EXIT_FORBIDDEN');
  assert.equal(fs.existsSync(marker), false, '写盘命令须**未被执行**（无落盘副作用）');
});

test('D1-A8：无重定向的同一条命令仍正常执行（对照组，证明被拦的是重定向而非命令本身）', () => {
  const marker = path.join(tmp, 'd1-control-' + Date.now() + '.txt');
  const sameCmd = 'node -e "require(\'fs\').writeFileSync(process.env.GATE_MARKER, \'x\')"';
  const r = runCommand({ command: sameCmd, timeoutMs: 5000, retries: 0, env: { ...process.env, GATE_MARKER: marker } });
  assert.equal(r.forbidden, false);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(fs.existsSync(marker), true, '对照组：命令确实可执行（差异只在重定向符）');
});

test('D1-A9：已知未覆盖面（内联解释器写）如实登记——本批不拦，随 followup 收敛', () => {
  // 权威清单 boundary 明示：`node -e fs.writeFileSync` / `python -c open(w)` 首批不覆盖（followup）
  assert.equal(matchesForbidden('node -e "require(\'fs\').writeFileSync(\'a\',\'x\')"', DEFAULT_FORBIDDEN_PATTERNS), false);
  assert.equal(matchesForbidden('python -c "open(\'a\',\'w\').write(\'x\')"', DEFAULT_FORBIDDEN_PATTERNS), false);
});

test('D1-A10：与 L3 工具面交叉核对——已收 cmdlet 之名两侧同判为写（同一批写路径，不各判一套）', () => {
  // 工具面走引号掩码 + 段首/全串判定；若本面收回 cmdlet 面却与其判断相左，即两套写禁相互矛盾
  const bothWrite = ['Set-Content out.txt -Value x', 'Out-File -FilePath o.txt', 'Get-ChildItem | Add-Content b.txt'];
  for (const c of bothWrite) {
    assert.equal(judgeFileWriteCommand(c).hit, true, 'L3 工具面须判为写: ' + c);
    assert.equal(matchesForbidden(c, DEFAULT_FORBIDDEN_PATTERNS), true, 'gate 面须判为写: ' + c);
  }
});

test('D1-A11：未闭合引号两侧同判（2026-11-11 判定期 fail-closed 收紧后，原「本面窄于工具面」的差异消失）', () => {
  // 差异一（未闭合引号）：工具面 fail-closed（边界不明即按写文件处理，整条拒）；
  //   本面（gate 面）不新开拒绝位，退化为「只看引号外文本」——写命令名在引号外时两侧同判写（如实钉住，勿写成相反）；
  assert.equal(judgeFileWriteCommand('Set-Content "a.txt').hit, true, 'L3 工具面：未闭合引号 fail-closed');
  assert.equal(matchesForbidden('Set-Content "a.txt', DEFAULT_FORBIDDEN_PATTERNS), true, 'gate 面：cmdlet 在引号外 ⇒ 仍判写');
  // 差异二（原「确认偏窄」的实例）：写命令名**完全落在引号内**、引号又未闭合时，工具面按写拒，
  //   本面**曾经**放行（fail-open 边界）——2026-11-11（RUL-1 / G-05=A）起本面与工具面同源 fail-closed ⇒ 两侧同判写。
  //   注：此处刻意不用 `rm -rf` 作样本——那会命中**基线破坏性模式**（`\brm\s+-rf\b` 是整串词域匹配、不做引号感知），
  //   从而遮住本面自身的判定差异，样本就失去了鉴别力。
  assert.equal(judgeFileWriteCommand('echo "mkdir /tmp/x').hit, true, 'L3 工具面：未闭合引号 fail-closed（整条拒）');
  assert.equal(matchesForbidden('echo "mkdir /tmp/x', DEFAULT_FORBIDDEN_PATTERNS), true, 'gate 面：判定期 fail-closed 同判写（改动前为 false，属 RUL-1 授权的行为变化）');
});

// ── ① shell-text 归属回归 · 批次 `punky-cohesion-fix-20261111` / lane `e1-shelltext` ─────────────
//   判据源 `plan/fix-spec.md`：V-3（判定期 fail-closed）/ V-4（refuse-before-spawn）/ V-5（拒绝通道前移）
//   / V-1 + V-8（分词辅助与两张写告示表的单点归属）。
test('D1-A13：未闭合引号在**判定期**即 fail-closed 拒绝（refuse-before-spawn，零执行零重试）', () => {
  // 刻意给 retries:1 —— 判定期拒绝时 `durationMs = 0` 即证明未进重试循环（执行期原路径会空转一次）。
  const r = runCommand({ command: 'echo "a', timeoutMs: 5000, retries: 1 });
  assert.equal(r.forbidden, true, '判定期须判写（改动前本面判 false，落到执行期才拒）: ' + JSON.stringify(r));
  assert.equal(r.ok, false);
  assert.equal(r.exitCode, null, 'refuse-before-spawn：未落到 spawn（无退出码）');
  assert.equal(r.error, 'GATE_EXIT_FORBIDDEN', '拒绝通道前移后的错误码（改动前为 GATE_EXIT_SPAWN_FAIL: …）');
  assert.equal(r.durationMs, 0, '零执行零重试：判定期直接返回');
  // 同一条命令的写面判定：gate 面与工具面同向 fail-closed
  assert.equal(matchesForbidden('echo "mkdir /tmp/x', DEFAULT_FORBIDDEN_PATTERNS), true, 'write 命令名落在未闭合引号内也须判写');
  assert.equal(judgeFileWriteCommand('echo "mkdir /tmp/x').hit, true, '工具面同向 fail-closed');
});

test('D1-A14：闭引号（正常引号）判定等价——行为变化只落在未闭合面', () => {
  // 期望值 = HEAD 实测读数（探针 `equiv` 的 `diffClosedQuote = 0` 已证 HEAD/改后逐条相等）
  const cases = [
    ['echo "a > b"', false, '引号内重定向符不算写'],
    ['echo "a & b"', false, '引号内 & 不是分段符'],
    ['Select-String -Pattern "x > y" -Path a.md', false, '引号内 > 属字面量'],
    ['Get-ChildItem 2>&1 | Select-Object -First 1', false, '流合并不算写'],
    ['echo "Set-Content a.txt"', false, 'cmdlet 完全在引号内'],
    ['Set-Content out.txt -Value x', true, 'cmdlet 在引号外 ⇒ 仍判写（回退保护）'],
    ['echo ok & rm -rf x', true, '`&` 后缀段首写命令 ⇒ 仍判写（回退保护）'],
    ['npm test', false, '只读组合不误拦'],
  ];
  for (const [cmd, expected, why] of cases) {
    assert.equal(matchesForbidden(cmd, DEFAULT_FORBIDDEN_PATTERNS), expected, why + '（实测命令: ' + cmd + '）');
  }
  // 执行面对照：闭引号命令仍真的可执行（被拦的是未闭合面，不是引号本身）
  const okRun = runCommand({ command: 'node -e "console.log(1)"', timeoutMs: 5000, retries: 0 });
  assert.equal(okRun.forbidden, false, JSON.stringify(okRun));
  assert.equal(okRun.ok, true, JSON.stringify(okRun));
  assert.equal(okRun.output.trim(), '1', '对照组：闭引号命令确实执行成功');
});

test('D1-A15：分词辅助与写告示表单点归属（command-exec / tool-ban 引同一实现，本地零定义）', () => {
  // 【2026-11-29 · 批 `punky-debt-clean-20261129` / lane `workset-d` · TA-F07 改判】
  //   改前 ①②③ 三组断言读 `lib/shell-text.js` / 两个消费方的**源码文本**（`new RegExp('export (function|const) …')`、
  //   `new RegExp('function …\\(')`、`/from '\.\.\/shell-text\.js'/`、`shell.match(/new Set\(\[/g)`）。
  //   按用户 2026-11-16 已裁规则（能写出等价行为断言 ⇒ 属实现绑定，可改）改为：
  //     ① 导出面按**运行期类型**核（取不到 / 取到错的类型 ⇒ 立刻红）；
  //     ② 单点归属按**「改一处两消费者同时变」**核 —— 这是「同一实现」唯一可观察的判据：
  //        两表导出的是**可变 Set**，且两个消费方都是**逐次调用时才查表**（不是加载期快照），
  //        因此向单点 Set 插一项 ⇒ 该消费方的判定必须当场翻转；本地有第二份副本则**不会跟**。
  //        （原文本断言的漏洞正在这里：它只证明「源码里没出现 `const WRITE_HEADS =`」，
  //          换个变量名或 `Object.assign(new Set(), …)` 就既漏检又可能假红。）
  //   ③ 两表分域/值面大小（宽 45 / 窄 13，B01 后）**在 ③ 段保留** —— 那是 E3（数量）面，不属本批 表A 分配，
  //      本 lane 不借 E2 改名顺手处置它。

  // ── ① 单点导出面：按运行期类型断言（不读源码里的 `export` 字样）──
  assert.equal(typeof shellText.maskQuoted, 'function', 'shell-text.js 必须导出 maskQuoted（函数）');
  assert.equal(typeof shellText.headToken, 'function', 'shell-text.js 必须导出 headToken（函数）');
  // `QUOTE_MASK` 是**掩码占位串**（不是正则）：只要求「非空字符串」这一运行期类型事实。
  assert.equal(typeof shellText.QUOTE_MASK, 'string', 'shell-text.js 必须导出 QUOTE_MASK（掩码占位串）');
  assert.ok(shellText.QUOTE_MASK.length > 0, 'QUOTE_MASK 不得为空串（空串会让掩码失效且静默）');
  assert.ok(shellText.WRITE_HEADS_FILE_BAN instanceof Set, 'shell-text.js 必须定义宽表 WRITE_HEADS_FILE_BAN（Set）');
  assert.ok(shellText.WRITE_HEADS_COMMAND_GATE instanceof Set, 'shell-text.js 必须定义窄表 WRITE_HEADS_COMMAND_GATE（Set）');
  assert.ok(shellText.WRITE_CMDLET_RE_FILE_BAN instanceof RegExp, 'shell-text.js 必须定义 WRITE_CMDLET_RE_FILE_BAN（正则）');
  assert.ok(shellText.WRITE_CMDLET_RE_COMMAND_GATE instanceof RegExp, 'shell-text.js 必须定义 WRITE_CMDLET_RE_COMMAND_GATE（正则）');

  // ── ② 单点归属的行为面：改单点 ⇒ 两个消费方**同时**变（本地副本不会跟）──
  //   ②-a 命门 gate 面（`state/command-exec.js` 消费窄表）：可逆插入一项，观察判定翻转，再复原。
  const narrowProbe = 'punky-d1a15-narrow-probe';
  const narrowCmd = narrowProbe + ' x.txt';
  assert.equal(shellText.WRITE_HEADS_COMMAND_GATE.has(narrowProbe), false, '前置：探针词不得已在窄表内（否则下面的「插前后」两读数同值）');
  assert.equal(matchesForbidden(narrowCmd, DEFAULT_FORBIDDEN_PATTERNS), false, '前置：未注册词 gate 面不判写（阳性对照）');
  shellText.WRITE_HEADS_COMMAND_GATE.add(narrowProbe);
  try {
    assert.equal(matchesForbidden(narrowCmd, DEFAULT_FORBIDDEN_PATTERNS), true,
      '向单点窄表插一项 ⇒ gate 面判定必须同时变（不变 = 它读的是自己的第二份表）');
  } finally {
    shellText.WRITE_HEADS_COMMAND_GATE.delete(narrowProbe);
  }
  assert.equal(matchesForbidden(narrowCmd, DEFAULT_FORBIDDEN_PATTERNS), false, '复原后判定回原样（本用例零残留）');

  //   ②-b 工具面（`guard/tool-ban.js` 消费宽表）：同一构造换一侧。
  const wideProbe = 'punky-d1a15-wide-probe';
  const wideCmd = wideProbe + ' a.txt';
  assert.equal(shellText.WRITE_HEADS_FILE_BAN.has(wideProbe), false, '前置：探针词不得已在宽表内');
  assert.equal(judgeFileWriteCommand(wideCmd).hit, false, '前置：未注册词工具面不判写（阳性对照）');
  shellText.WRITE_HEADS_FILE_BAN.add(wideProbe);
  try {
    assert.equal(judgeFileWriteCommand(wideCmd).hit, true,
      '向单点宽表插一项 ⇒ 工具面判定必须同时变（不变 = 它读的是自己的第二份表）');
  } finally {
    shellText.WRITE_HEADS_FILE_BAN.delete(wideProbe);
  }
  assert.equal(judgeFileWriteCommand(wideCmd).hit, false, '复原后判定回原样（本用例零残留）');

  // ── ③ 两套值面各自独立、禁合并（E3/值面，原样保留）──
  //    语义域不同（判「是否会写盘」 vs 判「是否破坏性写」），合并即混淆分域 ⇒ 冻结为两份定义。
  assert.notEqual(shellText.WRITE_HEADS_COMMAND_GATE, shellText.WRITE_HEADS_FILE_BAN,
    '两表必须各自独立定义（同一实例 = 已合并，混淆语义域）');
  // ── 宽表值面：**冻结表逐项在场** + 宽 ⊇ 窄（2026-11-30 批 `punky-test-repair-20261130` · TR-A-01）──
  //    旧断言 `size === 44` 的两个缺陷（e2/e4 实测）：
  //      ① 合法新增一条写盘禁令 ⇒ 45 ≠ 44 假红；
  //      ② 对「换项」零判别力 — e4 换项盲实测：删 `rm` 换一条 ⇒ size 仍 44 ⇒ **旧断言仍绿**（它连最危险的改动都抓不到）。
  //    改后判据（无规模字面量）：既有 44 项必须**逐项在场**（⊆ 关系 ⇒ 合法新增绿；删/换/改名任一项红）
  //      + 宽表必须覆盖窄表（语义域包含：两表被合并或缩小即红）。
  //    【2026-12-01 批 `punky-slim-boundary-20261201` / B01】宽表实测已 45 项（+`shred`，守窄⊆宽）：
  //      FROZEN_FILE_BAN 仍是「既有 44 项」清单 —— ⊆ 判据对合法新增不红，不需跟着改数字。
  const FROZEN_FILE_BAN = [
    'rm', 'rmdir', 'rd', 'del', 'erase', 'mv', 'move', 'cp', 'copy', 'xcopy', 'robocopy',
    'mkdir', 'md', 'touch', 'tee', 'truncate', 'chmod', 'chown', 'chgrp', 'ln', 'dd',
    'attrib', 'icacls', 'cacls', 'takeown', 'ren', 'rename',
    'set-content', 'add-content', 'clear-content', 'set-item', 'set-itemproperty',
    'new-item', 'new-itemproperty', 'remove-item', 'remove-itemproperty',
    'move-item', 'copy-item', 'rename-item', 'set-acl',
    'out-file', 'tee-object', 'export-csv', 'export-clixml',
  ];
  const missingFromWide = FROZEN_FILE_BAN.filter((h) => !shellText.WRITE_HEADS_FILE_BAN.has(h));
  assert.deepEqual(missingFromWide, [],
    '宽表不得缺失既有项（删/换/改名任一即红；合法新增不红）：' + JSON.stringify(missingFromWide));
  const narrowNotInWide = [...shellText.WRITE_HEADS_COMMAND_GATE]
    .filter((h) => !shellText.WRITE_HEADS_FILE_BAN.has(h));
  assert.deepEqual(narrowNotInWide, [], '宽表必须覆盖窄表：' + JSON.stringify(narrowNotInWide));
  // ── 窄表值面：**逐项在场**（⊆ 判据，无规模字面量）—— 同上一条的病，B01 一并治 ──
  //    旧断言「窄表 size 恰为 8」的两个缺陷与宽表「size 恰为 44」同形：
  //      ① B01 合法补入 5 项（真破坏性写）⇒ 13 ≠ 8 假红；
  //      ② 对「换项」零判别力（删 `rm` 换一条仍 size 8 ⇒ 旧断言仍绿）。
  //    改后判据：既有 8 项 + B01 补入的 5 项**逐项在场**（新增写头须走显式评审：把项加进本清单 = 一次可审的 diff）。
  const FROZEN_COMMAND_GATE = [
    // 既有 8 项（2026-11-11 两表拆分时的窄表值面）
    'rm', 'mv', 'cp', 'del', 'mkdir', 'touch', 'tee', 'chmod',
    // B01（2026-12-01）补入 5 项：真破坏性写（目录删除 / 覆写 / 截断 / 覆写式删除），语义域仍是「破坏性写」
    'rmdir', 'rd', 'dd', 'truncate', 'shred',
  ];
  const missingFromNarrow = FROZEN_COMMAND_GATE.filter((h) => !shellText.WRITE_HEADS_COMMAND_GATE.has(h));
  assert.deepEqual(missingFromNarrow, [],
    '窄表不得缺失既有项（删/换/改名任一即红；合法新增不红）：' + JSON.stringify(missingFromNarrow));
  assert.equal(shellText.WRITE_HEADS, undefined, '不得导出合并后的 WRITE_HEADS 规范符号');
  // 原「`new Set([` 字面量须恰 2 处」的**源码计数**断言已删：它与上面 `notEqual`（两表非同一实例）
  //   表达同一事实，而后者是行为面；源码计数的漏洞是对 `Object.assign(new Set(), …)` 这类
  //   等价写法漏检、对格式化改动假红。
});

// ═══════════════════════════════════════════════════════════════════════════════════
// D1-A16：宽/窄两表**分域**回归 —— 宽表独有的写命令「工具面拦、gate 面按窄表放行」
//   背景：宽表 45 项（工具面 file-write 禁令）/ 窄表 13 项（命令 gate 写判定），两者**独立**。
//   分域实证：宽表独有区间的命令在 gate 面按设计放行；若此处变成"两侧都拦"，
//     说明两表被合并回同一实例（语义域被混淆），本用例即报红。
// ═══════════════════════════════════════════════════════════════════════════════════
test('D1-A16：宽窄两表分域（宽表独有命令工具面拦、gate 面按窄表放行）', () => {
  // ① 对象独立性（禁合并）
  assert.notEqual(shellText.WRITE_HEADS_COMMAND_GATE, shellText.WRITE_HEADS_FILE_BAN,
    '两表必须各自独立（同一实例 = 已合并）');
  // ② 值面关系：窄表 ⊂ 宽表
  for (const h of shellText.WRITE_HEADS_COMMAND_GATE) {
    assert.ok(shellText.WRITE_HEADS_FILE_BAN.has(h), '窄表项须同时属宽表: ' + h);
  }
  // ③ 分域实证：宽表独有区间的写命令 —— 工具面（宽表）拦，gate 面（窄表）按设计放行
  //    【2026-12-01 · B01】原 D1-A16 宽表独有样本里的 truncate 探针已**移出**该清单：`truncate` 进窄表后
  //      gate 面按设计须拦，留着它必红。替换为 `chown`（宽表有 / 窄表无，改属主 = 写元数据，
  //      窄表语义域「破坏性写」不收 ⇒ 仍是**货真价实**的宽表独有样本，保住本用例的分域实证面）。
  const wideOnly = [
    ['Set-Item foo bar', 'set-item：宽表有 / 窄表无'],
    ['xcopy src dst', 'xcopy：宽表有 / 窄表无'],
    ['Rename-Item a b', 'rename-item：宽表有 / 窄表无'],
    ['chown root f.txt', 'chown：宽表有 / 窄表无（改属主 = 写元数据，窄表语义域不收）'],
  ];
  for (const [cmd, why] of wideOnly) {
    assert.equal(judgeFileWriteCommand(cmd).hit, true, '工具面（宽表）须拦: ' + cmd + ' —— ' + why);
    assert.equal(matchesForbidden(cmd, DEFAULT_FORBIDDEN_PATTERNS), false,
      'gate 面（窄表）按设计放行: ' + cmd + ' —— 若变 true 说明两表已被合并');
  }
  // ④ 阳性对照：非写命令两侧都放行 ⇒ 上面不是「见什么都拦」的恒真断言
  for (const cmd of ['npm test', 'git status', 'node --check lib/a.js']) {
    assert.equal(matchesForbidden(cmd, DEFAULT_FORBIDDEN_PATTERNS), false, '对照组须放行: ' + cmd);
  }
  // ⑤ 交集区（窄表 13 项）：gate 面须拦，值面冻结（B01 补入的 5 项 + find 写旗标通道一并钉住）
  for (const cmd of [
    'rm x', 'mv a b', 'cp a b', 'del x', 'mkdir d', 'touch t', 'tee t', 'chmod 644 f',
    // B01 补入项：各给一条，`dd` 用**无 `if=`** 形态（`dd if=` 已被 DEFAULT_FORBIDDEN_PATTERNS 覆盖 ⇒ 零判别力）
    'rmdir d', 'rd d', 'dd of=y', 'truncate -s 0 f', 'shred -u s',
    // B01 的 find 通道：写旗标才拦
    'find . -delete',
  ]) {
    assert.equal(matchesForbidden(cmd, DEFAULT_FORBIDDEN_PATTERNS), true, '窄表项 gate 面须拦: ' + cmd);
  }
  // ⑥ find 的**只读用法**必须仍放行（成对读数：单看 ⑤ 那条是恒真断言，看不出「入表误拦」）
  for (const cmd of ['find . -name x', 'find . -type f -print']) {
    assert.equal(matchesForbidden(cmd, DEFAULT_FORBIDDEN_PATTERNS), false,
      'find 只读用法不得被误拦（入 head 集合即会误拦）: ' + cmd);
  }
});

// ── 【结案】D1-A12「D1 净增断言非空转」：已按用户 2026-11-16 已裁规则删除（2026-11-29 · TA-F07）──
//   原用例 `D1-A12（基线护栏加固）：D1 净增断言非空转——写盘面断言实存且无恒真形态` 是一条
//   **读本文件自身源码文本**的元断言：`readFileSync(import.meta.url)` 后数
//   「同时含 `assert.` 与 `DEFAULT_FORBIDDEN_PATTERNS` 的行数」并复用 `countSource` 的词法口径
//   判恒真形态。它的两处「数量下界」正是本仓判定的**反模式**（数量断言承载结论 ⇒ 假绿/假红双向）：
//     · 「写盘面断言 ≥18 行」只数行，把样本删两行写三行 `assert.ok(true)` 仍可凑满；
//     · 「断言总数 ≥ 写盘面样本数」在恒真形态下天然成立。
//   等价（更强）行为面**已在仓内**：`test/test-baseline.test.js:116` 的 `e2-12 判红不变`
//   —— 既有用例文件的**断言数增减与文件消失都不放行**（changed / removed 是 H-3 的牙），
//   它守的是「净增」这个真事实，且对「撤样本凑数」与「改写恒真」两向都按**基线差值**判红，
//   不依赖任何源码文本口径。⇒ 本用例删除，探针读数见 `exec/workset-d.md`。
//   ⚠ 随之成为孤儿的 `countSource` / `fileURLToPath` 两个导入已一并删除（不留死件）。

// ═══════════════════════════════════════════════════════════════════════════════════
// DT-GAP-1 · T1：`&` 分隔符反例 + 端到端副作用 + 控制组
//   （batch `punky-debt-fix-20261020` / lane `e2-test`；判据源 `plan/scope.md` §2 T1）
//
// 债面：`matchWritePath` 的分段正则含 `&`（单 `&`，区别于 `&&`），故「只读前缀 & 写命令后缀」
//   必须与「`;` / `&&` / `|` / 换行」**同等**判为命中。本组把它钉住。
// 纪律（AC-4 阳性对照）：每条「被拦」断言都在**同一测试内**配一条同前缀、只换后半段的对照，
//   证明被拦的是「后半段是写命令」，而不是「命令里有 `&`」或前缀本身命中。
//   ① T1-1/T1-2 的对照 = T1-4 中 `Get-ChildItem & Get-Date`（同为 `&` 结构、两侧只读 ⇒ 必须放行）；
//   ② T1-3 的对照 = 同一条删除动作**不经黑名单时**真的把文件删掉 ⇒ 「victim 存活」不是永真。
// ═══════════════════════════════════════════════════════════════════════════════════

test('T1-1 `&` 反例①：`echo ok & del <file>` ⇒ 命中（写命令位于 `&` 后缀段）', () => {
  const victim = path.join(tmp, 't1-dash-victim-' + Date.now() + '.txt');
  fs.writeFileSync(victim, 'SENTINEL-T1');
  const cmd = 'echo ok & del "' + victim + '"';
  assert.equal(matchesForbidden(cmd, DEFAULT_FORBIDDEN_PATTERNS), true, '`&` 后的 del 须判写（实测命令: ' + cmd + '）');
  // 阳性对照：同一条命令去掉 `&` 后缀段 ⇒ 必须放行（证明命中的是后缀，不是 `echo ok`）
  assert.equal(matchesForbidden('echo ok', DEFAULT_FORBIDDEN_PATTERNS), false, '阳性对照：纯 `echo ok` 须放行');
});

test('T1-2 `&` 反例②：`echo ok & rm -rf x` ⇒ 命中', () => {
  assert.equal(matchesForbidden('echo ok & rm -rf x', DEFAULT_FORBIDDEN_PATTERNS), true, '`&` 后的 rm 须判写');
  // 阳性对照：`rm` 移到参数位（非段首）⇒ 放行，证明命中的是「段首写命令」判据
  assert.equal(matchesForbidden('echo ok & xargs rm', DEFAULT_FORBIDDEN_PATTERNS), false, '阳性对照：`rm` 在参数位须放行');
});

test('T1-3 `&` 端到端副作用：runCommand 后 victim 文件**仍存在**（断文件存活，不断返回字段）', () => {
  const victim = path.join(tmp, 't1-e2e-victim-' + Date.now() + '.txt');
  fs.writeFileSync(victim, 'SENTINEL-T1-E2E');
  assert.equal(fs.existsSync(victim), true, '前置：夹具文件已落盘');

  const r = runCommand({ command: 'echo ok & del "' + victim + '"', timeoutMs: 5000, retries: 0 });
  assert.equal(r.forbidden, true, JSON.stringify(r));
  assert.equal(r.ok, false);
  assert.equal(r.exitCode, null);
  assert.equal(r.error, 'GATE_EXIT_FORBIDDEN');
  // 判据核心：**断副作用**而非断返回字段——文件必须还在，且内容未被改写
  assert.equal(fs.existsSync(victim), true, '被拦命令须**未被执行**：victim 文件必须仍存在');
  assert.equal(fs.readFileSync(victim, 'utf8'), 'SENTINEL-T1-E2E', 'victim 内容不得被改写');

  // 阳性对照：同一条删除动作**换一种黑名单不覆盖的形态**（`node -e unlinkSync`，见 D1-A9 已知未覆盖面）
  //   ⇒ 必须放行**并真的把文件删掉**。没有这一步，「victim 仍存在」在「runCommand 根本跑不动删除」时也成立（不可证伪）。
  const control = path.join(tmp, 't1-e2e-control-' + Date.now() + '.txt');
  fs.writeFileSync(control, 'SENTINEL-T1-CTRL');
  const delCmd = 'node -e "require(\'fs\').unlinkSync(process.env.T1_VICTIM)"';
  const r2 = runCommand({ command: delCmd, timeoutMs: 5000, retries: 0, env: { ...process.env, T1_VICTIM: control } });
  assert.equal(r2.forbidden, false, '阳性对照：该形态不在黑名单内（D1-A9 已知未覆盖）' + JSON.stringify(r2));
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(fs.existsSync(control), false, '阳性对照：命令真被执行且真的删除了文件 ⇒ 「存活」判据有分辨力');
});

test('T1-4 控制组 7 形态：`&&`/`;`/`|`/换行/引号内 `&`/`2>&1`/`2>$null` 行为不变', () => {
  // ① 四种**真分隔符**：写命令在后缀段 ⇒ 一律命中（与单 `&` 同判据）
  const separatorWrites = [
    'echo ok && del victim.txt',
    'echo ok ; del victim.txt',
    'echo ok | del victim.txt',
    'echo ok\ndel victim.txt',
  ];
  for (const c of separatorWrites) {
    assert.equal(matchesForbidden(c, DEFAULT_FORBIDDEN_PATTERNS), true, '真分隔符后接写命令须命中: ' + JSON.stringify(c));
  }
  // ② `&` 结构但两侧只读 ⇒ 必须放行（**同结构阳性对照**：证明「有 `&`」本身不是拒绝理由）
  assert.equal(matchesForbidden('Get-ChildItem & Get-Date', DEFAULT_FORBIDDEN_PATTERNS), false,
    '阳性对照：`&` 两侧均为只读 ⇒ 放行（否则 `&` 反例会退化为「见 & 即拒」的不可证伪断言）');
  // ③ 引号字面量内的 `&` 不是分隔符 ⇒ 放行（掩码口径同 D1-A3）
  assert.equal(matchesForbidden('echo "a & b"', DEFAULT_FORBIDDEN_PATTERNS), false, '引号内 `&` 不得当分隔符');
  assert.equal(matchesForbidden('Select-String -Pattern "a & b" -Path x.md', DEFAULT_FORBIDDEN_PATTERNS), false,
    '引号内含 `&` 的只读命令须放行');
  // ④ 流合并不等于落盘（与 D1-A4 同口径，此处复跑一次确保 `&` 分段改动未波及）
  assert.equal(matchesForbidden('Get-ChildItem 2' + GT + '&1 | Select-Object -First 1', DEFAULT_FORBIDDEN_PATTERNS), false, '`2>&1` 不算落盘');
  assert.equal(matchesForbidden('echo a 2' + GT + '$null', DEFAULT_FORBIDDEN_PATTERNS), false, '`2>$null` 不算落盘');
});

// ═══════════════════════════════════════════════════════════════════════════════════
// D-2（戊案）探针：`shell:false` + **剥引号后**判元字符 —— 两组必测 + 一组不得误伤
//   判据源：`plan/impl-spec.md` §3.2 / AC-D2-2/3/4/5
//   ⚠ 与上面 T1-4 的分工：T1-4 测 **纯函数 `matchesForbidden`**（引号外 `&` 结构的分段判据，仍须放行只读组合）；
//     本组测 **`runCommand` 端到端**（一律执行前拒绝 ⇒ `forbidden:true` 且**零副作用**）。
// ═══════════════════════════════════════════════════════════════════════════════════

test('D2-1 写禁绕过已关：`echo x > <file>` ⇒ 拒绝且**文件未创建**（旧 shell:true 会真写）', () => {
  const victim = path.join(tmp, 'd2-redirect-' + Date.now() + '.txt');
  const r = runCommand({ command: 'echo x > ' + JSON.stringify(victim), timeoutMs: 5000, retries: 0 });
  assert.equal(r.forbidden, true, JSON.stringify(r));
  assert.equal(r.ok, false);
  assert.equal(r.exitCode, null, '执行前拒 ⇒ 无退出码');
  assert.equal(r.error, 'GATE_EXIT_FORBIDDEN');
  assert.equal(fs.existsSync(victim), false, '被拒命令须**零副作用**：重定向目标文件不得被创建');
});

test('D2-2 `&&` 串命令被拒（改由多行 `gate:` 表达）；单 `&` / `;` / `|` 同样被拒', () => {
  for (const c of ['echo a && echo b', 'echo a & echo b', 'echo a ; echo b', 'echo a | more']) {
    const r = runCommand({ command: c, timeoutMs: 5000, retries: 0 });
    assert.equal(r.forbidden, true, '元字符须执行前拒: ' + JSON.stringify(c) + ' / ' + JSON.stringify(r));
    assert.equal(r.error, 'GATE_EXIT_FORBIDDEN');
  }
});

test('D2-3 ⚠ 引号内元字符**不得误拦**（剥引号是关键）：`=>` / `||` / `()` / `%TEMP%`', () => {
  // ① 箭头 `=>`（含 `>`）：必须跑到 ⇒ ok:true 且输出 1
  const arrow = runCommand({ command: 'node -e "console.log([1].map((x)=>(x)))"', timeoutMs: 5000, retries: 0 });
  assert.equal(arrow.forbidden, false, '引号内 `=>` 不得判元字符: ' + JSON.stringify(arrow));
  assert.equal(arrow.ok, true, JSON.stringify(arrow));
  // ② 引号内 `||`：JS 逻辑或，不是管道
  const ors = runCommand({ command: 'node -e "console.log(process.env.D2_NOPE || \'fallback\')"', timeoutMs: 5000, retries: 0 });
  assert.equal(ors.forbidden, false, '引号内 `||` 不得判管道: ' + JSON.stringify(ors));
  assert.equal(ors.ok, true, JSON.stringify(ors));
  assert.equal(ors.output.trim(), 'fallback');
  // ③ 引号内 `()`：函数调用
  const parens = runCommand({ command: 'node -e "process.exit(0)"', timeoutMs: 5000, retries: 0 });
  assert.equal(parens.forbidden, false, '引号内 `()` 不得判元字符: ' + JSON.stringify(parens));
  assert.equal(parens.ok, true, JSON.stringify(parens));
  // ④ 变量展开 `%VAR%`（Windows）：`shell:false` 下不展开、原样传给子进程
  //    ⇒ 必须**不被误拦**（若判元字符 = 把合法字面量当攻击）。
  //    断言 `forbidden===false` 即可 —— 不依赖 `%TEMP%` 具体展开成什么（那属 shell 语义，已关闭）。
  const envVar = runCommand({ command: 'node -e "console.log(\'%TEMP%\')"', timeoutMs: 5000, retries: 0 });
  assert.equal(envVar.forbidden, false, '`%VAR%` 在 shell:false 下不得判元字符: ' + JSON.stringify(envVar));
  assert.equal(envVar.ok, true, JSON.stringify(envVar));
  // 且输出就是字面量 `%TEMP%`（证明没被展开、没被 shell 处理）
  assert.equal(envVar.output.trim(), '%TEMP%', 'shell:false 下 `%VAR%` 必须原样透传: ' + JSON.stringify(envVar));
});

