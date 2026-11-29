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

// punky-fix-p2-20261023 · c2 单点面（tester 落）：`A1-P2-09`（`stripStreamMerges` 双实现收敛）
//   + `A1-P2-10`（`mailboxRootOf` 四份派生收敛）。
//
// ── 两条判据取向（先读，避免把本文件读成「拿被测实现自算期望」）──────────────────────────
//   · `stripStreamMerges`：**旧实现**不是手抄 —— 从 `git show 294b4f9:./lib/governance/tool-ban.js`
//     抽**原文**（括号扫描），以 24 组等价对拍单点实现。同时配一条「旧实现的逐字冻结副本」作为
//     无条件可用的对照（git 不可用时仍可跑），并断言两者逐字相同 ⇒ 对照物本身可核。
//   · 判据面 30 命令的**期望表取自 BEFORE（改前）读数**（`exec` 层记录的 `progress/strip-before.json`
//     的 `judgeRows`，与 `strip-after.json` 逐字相同 ⇒ decisionDiff=0，本 tester 独立复核过）。
//     它不是「运行当前实现再拿结果当期望」，而是**冻结的改前基线**：实现漂移即红。
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, readdirSync, existsSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { stripStreamMerges } from '../lib/shell-text.js';
import { judgeFileWriteCommand, judgeWaitSleepCommand } from '../lib/guard/tool-ban.js';
import * as commsMailbox from '../lib/comms/mailbox-paths.js';
import * as dispatchMailbox from '../lib/engine/dispatch.js';
import * as heartbeatContext from '../lib/watch/heartbeat/context.js';
import { mailboxRootOf as singlePointMailboxRootOf } from '../lib/mailbox-paths.js';
import { createStore } from '../lib/state/store.js';
import * as mailbox from '../lib/comms/mailbox.js';
import { createTrajectoryBridge } from '../lib/bridge/trajectory.js';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(PKG_ROOT, rel), 'utf8');

/** 【TR-A-08 · 2026-11-30】本仓唯一行数口径：`\n` 计数，末尾有换行则不加 1、无换行则 +1；空文件 0 行。
 *
 *  旧写法 `src.split('\n').length` 对**带尾换行**的文件恒 +1（`'a\nb\n'.split('\n')` = `['a','b','']` ⇒ 3，
 *  真行数 2）⇒ 恰在 300 行上限且带尾换行的文件会被假报 301（假红）。本函数是该口径的唯一实现，
 *  文件内局部定义（不引入 `test/helpers` 新文件）。
 */
function canonLinesOf(src) {
  if (src.length === 0) return 0;
  const nl = src.split('\n').length - 1;
  return src.endsWith('\n') ? nl : nl + 1;
}

/** 函数体外壳的区间：`start`（签名起点）/ `bodyOpen`（花括号体起点）/ `end`（尾后一位）三下标。
 *
 *  ⚠ **先配平圆括号、再取花括号**：`f(a, { x, y })` 的首个 `{` 是**解构参数**、不是函数体。
 *  旧写法直接 `indexOf('{', start)`，对 `runMergedGateChain(batch, { sessionId, … })` 会抽到参数表
 *  （实测抽出 0 门）—— 再叠「另一侧也抽空」就成了 `deepEqual([], [])` **恒绿**（本仓「断言空集」历史坑）。
 */
function functionBodyRange(src, signature) {
  const start = src.indexOf(signature);
  if (start === -1) return null;
  let paren = 0;
  let bodyOpen = -1;
  for (let i = src.indexOf('(', start); i >= 0 && i < src.length; i += 1) {
    if (src[i] === '(') paren += 1;
    else if (src[i] === ')') {
      paren -= 1;
      if (paren === 0) { bodyOpen = src.indexOf('{', i); break; }
    }
  }
  if (bodyOpen === -1) return null;
  let depth = 0;
  for (let i = bodyOpen; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') {
      depth -= 1;
      if (depth === 0) return { start, bodyOpen, end: i + 1 };
    }
  }
  return null;
}

/** 从任意源码文本里抽出指定函数声明的**原文**（不剥注释，只按括号配平）。 */
function extractFunction(src, signature) {
  const range = functionBodyRange(src, signature);
  return range === null ? null : src.slice(range.start, range.end);
}

// ── T-2a · stripStreamMerges：旧实现（git 原文） vs 单点，24 组等价对拍 ──────────────────
const SAMPLES = Object.freeze([
  '', ' ', '2>&1', '2>$null', '2>$NULL', '2>$Null',
  'npm test 2>&1', 'npm test 2>$null', 'git status 2>&1 | grep foo 2>$null',
  'Write-Output "a 2>&1 b"', "Write-Output '2>$null'",
  'echo "unclosed 2>&1', "echo 'unclosed 2>$null",
  'line1 2>&1\nline2 2>$null\nline3',
  'Set-Content -Path x.txt -Value y 2>&1', 'Out-File x.txt 2>$null',
  'node -e "console.log(1)" 2>&1 2>$null', 'a 2>&1 b 2>&1 c',
  '2>&1 2>&1 2>&1', 'echo ">>file" 2>$null', 'cmd > out.txt 2>&1',
  'cmd 2> $null', 'cmd 2>&1>out', '\t2>&1\t',
]);

/** 旧实现（改前 `tool-ban.js` 的私有函数）原文：优先 git 抽取，其次逐字冻结副本。 */
function legacyStripSource() {
  let gitText = null;
  try {
    gitText = execFileSync('git', ['show', '294b4f9:./lib/governance/tool-ban.js'],
      { cwd: PKG_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch { gitText = null; }
  const extracted = gitText === null ? null : extractFunction(gitText, 'function stripStreamMerges(text)');
  // 逐字冻结副本（与 294b4f9 原文一致；git 不可用时作为对照物）
  const frozen = 'function stripStreamMerges(text) {\n    return text.replace(/2>&1/g, \' \').replace(/2>\\$null/gi, \' \');\n}';
  return { extracted, frozen, provenance: extracted === null ? 'frozen-copy' : 'git-294b4f9' };
}

function evalStrip(source) {
  // eslint-disable-next-line no-new-func -- 求值的是仓库历史源码原文
  return new Function(source + '\nreturn stripStreamMerges;')();
}

test('A1-P2-09 / R-3 · 旧实现（294b4f9 原文）与单点实现 24 组样本逐字相等', () => {
  const { extracted, frozen, provenance } = legacyStripSource();
  const legacySource = extracted ?? frozen;
  assert.ok(legacySource, '旧实现必须可取得（git 原文或逐字冻结副本）');
  if (extracted !== null) {
    assert.equal(extracted.replace(/\s+/g, ' '), frozen.replace(/\s+/g, ' '),
      'git 抽出的旧实现必须与冻结副本逐字相同（否则对照物本身失真）');
  }
  const legacy = evalStrip(legacySource);
  const mismatches = [];
  for (const input of SAMPLES) {
    const a = legacy(input);
    const b = stripStreamMerges(input);
    if (a !== b) mismatches.push(JSON.stringify(input) + '：旧=' + JSON.stringify(a) + ' 单点=' + JSON.stringify(b));
  }
  assert.deepEqual(mismatches, [],
    '搬家必须零语义变化（样本数 ' + SAMPLES.length + '，来源 ' + provenance + '）');
  // 棘轮下界（只许增不许减）：24 = 本样本集当前规模（最后改动 b46327f）。
  // 归型说明：本集**不满足** D 夹具自证的第 ③ 条（缩减会削弱下游对拍判据）⇒ 归 A → 单调棘轮，非 D。
  // 合法新增样本时抬高此下界；**勿改回 `=== 24`**：那会把「合法加样本」变成假红。
  assert.ok(SAMPLES.length >= 24, '样本集不得少于 24 组（棘轮：不得为凑绿而缩样本）');
});

test('A1-P2-09 / REVERSE · 样本集判别力：把单点实现换成恒等函数必红 ⇒ 全部样本对拍不是恒真', () => {
  const identity = (text) => text;
  const surviving = SAMPLES.filter((s) => identity(s) === stripStreamMerges(s));
  // 只保留下面这条**精确数组相等**：它同时锁住「哪 3 组能过恒等函数」与「其余全部必须被判别」。
  // 原 `SAMPLES.length - surviving.length === 21` 是该数组的纯派生量（3 = surviving.length，21 = 其余），
  // 属零断言冗余 ⇒ 删（更强断言即本行）。
  assert.deepEqual(surviving, ['', ' ', 'cmd 2> $null'],
    '恒等函数下应仅剩 3 组「无标记」样本；多出即说明有命中样本被漏掉，少一个即说明样本集变了');
});

const JUDGE_GOLDEN = Object.freeze([
  ['npm test 2>&1', false, false],
  ['npm test 2>$null', false, false],
  ['npm test 2>$NULL', false, false],
  ['Get-ChildItem 2>&1', false, false],
  ['echo hi > out.txt 2>&1', true, false],
  ['Set-Content -Path a.txt -Value b 2>&1', true, false],
  ['Out-File a.txt 2>$null', true, false],
  ['rm -rf x 2>&1', true, false],
  ['mkdir d 2>$null', true, false],
  ['sleep 5 2>&1', false, true],
  ['Start-Sleep -Seconds 5 2>$null', false, true],
  ['Wait-Process -Name foo 2>&1', false, true],
  ['timeout 10 cmd 2>&1', false, true],
  ['echo "unclosed 2>&1', true, true],
  ["echo 'unclosed 2>$null", true, true],
  ['git status', false, false],
  ['npm run build', false, false],
  ['Get-ChildItem', false, false],
  ['Write-Output "a 2>&1"', false, false],
  ['Write-Output ">>x" 2>$null', false, false],
  ['a 2>&1 ; Set-Content b.txt c 2>$null', true, false],
  ['', false, false],
  ['   ', false, false],
  ['cmd > f.txt', true, false],
  ['tee f.txt', true, false],
  ['Copy-Item a b 2>&1', true, false],
  ['node -e "fs.writeFileSync(1)" 2>&1', false, false],
  ['x = write-host; rm y 2>$null', true, false],
  ['Add-Content p v 2>&1', true, false],
  ['New-Item -ItemType File x 2>$null', true, false],
]);

/** BEFORE 基线的 reason 全串摘要（30 条 × 两个判定面，以 `||` 与 `\n` 串联后 sha256）。 */
const BEFORE_REASON_DIGEST = '5d0e4c4494583344a3565b58e504d789b68bb467c5e028cd20686a8625fcff2b';

test('A1-P2-09 / R-3 判据面 · 命令的 hit 与 reason 相对改前基线 decisionDiff = 0', () => {
  // 零断言删除：原 `JUDGE_GOLDEN.length === 30` 已被下方 `:digest === BEFORE_REASON_DIGEST`
  // 完全覆盖（摘要对 30 条 reason 全串取 sha256 ⇒ 少一条/多一条/改一字都会变），留着只会在合法扩充样本时单独假红。
  const diffs = [];
  const reasons = [];
  for (const [cmd, fwHit, wsHit] of JUDGE_GOLDEN) {
    const fw = judgeFileWriteCommand(cmd);
    const ws = judgeWaitSleepCommand(cmd);
    if (fw.hit !== fwHit) diffs.push(JSON.stringify(cmd) + ' fileWrite.hit 期望 ' + fwHit + ' 实得 ' + fw.hit);
    if (ws.hit !== wsHit) diffs.push(JSON.stringify(cmd) + ' waitSleep.hit 期望 ' + wsHit + ' 实得 ' + ws.hit);
    reasons.push(fw.reason + '||' + ws.reason);
  }
  assert.deepEqual(diffs, [], '判定面 hit 相对改前基线必须零差');
  const digest = createHash('sha256').update(reasons.join('\n')).digest('hex');
  assert.equal(digest, BEFORE_REASON_DIGEST,
    'reason 文案相对改前基线必须零差（摘要不符 = 判定语义漂移，须逐条比对）');
});

// ── T-2c · mailbox 根：四路同路径 + 边界收严（④ 改名后 watch 侧导出名 = `mailboxRootForContext`）──────
const MB_ROOT = path.join(os.tmpdir(), 'p2-mb-engine-root');
const MB_SID = 'sess-x';
const MB_BID = 'batch-y';

test('A1-P2-10 · 四路同路径：①②④ 直调 + ③ 端到端落盘，`path.resolve` 全等', () => {
  const expected = path.resolve(MB_ROOT, 'sessions', MB_SID, 'mailbox', MB_BID);
  // ① comms 域（保形再导出）
  assert.equal(path.resolve(commsMailbox.mailboxRootOf(MB_ROOT, MB_SID, MB_BID)), expected, '① comms/mailbox-paths');
  // ② engine 域（保形再导出；导出名/参数个数不变）
  assert.equal(path.resolve(dispatchMailbox.mailboxRootOf(MB_ROOT, MB_SID, MB_BID)), expected, '② engine/dispatch');
  // ④ watch 域（cx 形态签名保形，内部守卫 + 委托）
  assert.equal(path.resolve(heartbeatContext.mailboxRootForContext({ engineRoot: MB_ROOT }, MB_SID, MB_BID)), expected, '④ watch/heartbeat/context');
  assert.equal(path.resolve(singlePointMailboxRootOf(MB_ROOT, MB_SID, MB_BID)), expected, '单点本体');

  // ③ bridge/trajectory：无外部可见面（局部闭包已删）⇒ 走**端到端落盘**证据
  const root = mkdtempSync(path.join(os.tmpdir(), 'p2-mb-traj-'));
  const store = createStore(root);
  const SESS = 'sess-traj';
  const BID = 'b-traj';
  store.createBatch(SESS, { batchId: BID, wavePlan: { team: 'generic', wavePlan: [{ wave: 1, tasks: [{ id: 'l1', cmd: 'x' }] }] } });
  store.setPhase(SESS, BID, 'running');
  store.setMember(SESS, BID, 'l1', 'running');
  const bridge = createTrajectoryBridge({ logger: { info() {}, warn() {} } }, { store, config: {}, mailbox });
  bridge.start();
  bridge.recordDispatch({ sessionId: SESS, batchId: BID, lane: 'l1', workerSessionId: 'w-1' });
  const routed = bridge.handleAnomaly({
    anomalyId: 'a-1', sessionId: 'w-1', type: 'loop_deadlock',
    confidence: 0.95, severity: 'critical', message: 'm',
  });
  assert.equal(routed.routed, true, '异常必须被路由（否则 ③ 路径根本没执行）');
  const expectedTraj = path.resolve(root, 'sessions', SESS, 'mailbox', BID);
  assert.equal(expectedTraj, path.resolve(singlePointMailboxRootOf(root, SESS, BID)),
    '③ 的落盘根必须与单点同源（root = 引擎根，非 sessionsDir）');
  const broadcastDir = path.join(expectedTraj, 'broadcast');
  assert.equal(existsSync(broadcastDir), true, '③ 必须真的落到 broadcast 子目录（端到端证据）');
  assert.ok(readdirSync(broadcastDir).length >= 1, 'broadcast 目录内必须有消息文件');
});

test('A1-P2-10 / R-4 · ③ 必须传引擎根（`engineRootOf(store.sessionsDir)`）：直接把 sessionsDir 喂单点会多一层 `sessions/sessions`', () => {
  const sessionsDir = path.join(MB_ROOT, 'sessions');
  const correct = path.resolve(singlePointMailboxRootOf(MB_ROOT, MB_SID, MB_BID));
  const literalSpec = path.resolve(singlePointMailboxRootOf(sessionsDir, MB_SID, MB_BID));
  assert.notEqual(literalSpec, correct, '规格字面（直接传 sessionsDir）必然产出多一层 —— 这条不等是 ③ 的构造纪律依据');
  assert.ok(literalSpec.includes(path.join('sessions', 'sessions')),
    '错误构造的形态 = `<root>/sessions/sessions/…`（静默落错目录，正是 gap-1 记录的陷阱）');
  // 并证明 trajectory.js 的实装取的确实是**引擎根**，且该推导已单点（批 `punky-closeout-20261023` C4 / A2-G08）。
  // 【判据更新 · 留痕】原断言逐字钉住改前的**内联字面量** `mailboxRootOf(dirname(store.sessionsDir), …)`，
  //   它编码的实现形状是「trajectory.js 自持 `dirname(store.sessionsDir)` 推导」；该形状已被**本批 C4 覆盖**
  //   （引擎根推导单点 = `lib/state/batch-paths.js::engineRootOf`）⇒ 任何符合 C4 的实现都必然打红本断言
  //   （红因 = 实现前进，不是退化）。新判据**双面**：
  //     ① 正向：仍委托单点，且传的是 `engineRootOf(store.sessionsDir)`（引擎根语义不变）；
  //     ② 反向：本文件不再自持 `dirname(store…)` 推导（自持即第二份同知识实现）。
  const src = read('lib/bridge/trajectory.js');
  assert.ok(/mailboxRootOf\(engineRootOf\(store\.sessionsDir\), sessionId, batchId\)/.test(src),
    '③ 必须以 `engineRootOf(store.sessionsDir)` 委托单点（回退成 sessionsDir 即静默落错目录）');
  assert.equal(/dirname\(\s*store/.test(src), false,
    'trajectory.js 不得再自持 `dirname(store…)` 推导（C4：收成 `engineRootOf` 单点）');
});

test('A1-P2-10 · 边界收严：root 为 null/undefined/空串 ⇒ throw（fail-closed），正例返回字符串', () => {
  for (const bad of [null, undefined, '']) {
    assert.throws(() => singlePointMailboxRootOf(bad, MB_SID, MB_BID), /root required/,
      'root=' + JSON.stringify(bad) + ' 必须 throw（原 dispatch 实装会静默产出无根路径）');
  }
  // 四路的包装层各自的守卫文案（只有 ④ 自持守卫，其余两路委托单点）
  assert.throws(() => heartbeatContext.mailboxRootForContext({}, MB_SID, MB_BID), /lane-heartbeat: no root/);
  assert.equal(typeof dispatchMailbox.mailboxRootOf(MB_ROOT, MB_SID, MB_BID), 'string', '正例必须是字符串');
});

test('A1-P2-10 · 静态单点：`function mailboxRootOf` 全仓恰 1 处；导出面改「**签名身份**」判定（第一形参=必填 root；第 2/3 形参可区分）', () => {
  const defs = [];
  for (const rel of ['lib/mailbox-paths.js', 'lib/comms/mailbox-paths.js', 'lib/engine/dispatch.js',
    'lib/bridge/trajectory.js', 'lib/watch/heartbeat/context.js']) {
    const n = (read(rel).match(/function mailboxRootOf\s*\(/g) ?? []).length;
    if (n > 0) defs.push(rel + ':' + n);
  }
  assert.deepEqual(defs, ['lib/mailbox-paths.js:1'], '四份派生必须收成一份（其余为再导出或包装）');
  // ── F11 口径统一（2026-11-29）：`fn.length` 快照 → **签名身份** ──────────────────────────
  //   原判据 = 4 处 `assert.equal(fn.length, 3)`（参数个数快照）。两条缺陷：
  //     ① 「数量绑实现规模」：换一种同样正确的写法（默认值 / rest 形参）`length` 就变 ⇒ 假红；
  //     ② **抓不到真缺陷**：实现把第一形参当 id 字符串吃掉、或把第 2/3 形参写成同一语义，
  //        `length` 照样 = 3 ⇒ 假绿。
  //   按同仓 `engine-dispatch` RO-16 / B-08 已落地先例改「签名身份」三面：
  //     ① 第一形参身份 = **必填**的 root（传空 ⇒ fail-closed 抛，禁静默产出无根路径）；
  //     ② 第 2/3 形参身份**可区分**（换位必换路径：sessionId 位 ≠ batchId 位）；
  //     ③ 返回值真的由 (root, sessionId, batchId) 三者拼出（禁把 id 当 root 吃掉）。
  const SIGNATURES = [
    ['单点 mailboxRootOf', (r, s, b) => singlePointMailboxRootOf(r, s, b)],
    ['① comms.mailboxRootOf', (r, s, b) => commsMailbox.mailboxRootOf(r, s, b)],
    ['② dispatch.mailboxRootOf', (r, s, b) => dispatchMailbox.mailboxRootOf(r, s, b)],
    // ④ 的第一形参是**上下文**（`{ engineRoot }`）——身份位仍是「引擎根」，传空同样须 fail-closed 抛。
    ['④ mailboxRootForContext', (r, s, b) => heartbeatContext.mailboxRootForContext({ engineRoot: r }, s, b)],
  ];
  for (const [label, fn] of SIGNATURES) {
    assert.throws(() => fn(undefined, MB_SID, MB_BID), /root/i,
      label + '：第一形参 root 是**必填**身份位，传 undefined 须 fail-closed 抛（禁静默无根路径）');
    const ab = fn(MB_ROOT, 'sess-a', 'batch-b');
    const ba = fn(MB_ROOT, 'batch-b', 'sess-a');
    assert.notEqual(ab, ba, label + '：第 2/3 形参身份不同（sessionId 位 ≠ batchId 位）⇒ 换位必须换路径');
    assert.ok(ab.includes('sess-a') && ab.includes('batch-b'),
      label + '：返回值须由 (sessionId, batchId) 真拼出，禁把 id 字符串当 root 吃掉；实际 = ' + String(ab));
  }
  // ④ 用 const 箭头（使「函数声明形态」定义数恰 1），且体内只做守卫 + 委托
  const ctxSrc = read('lib/watch/heartbeat/context.js');
  assert.ok(/export const mailboxRootForContext = \(cx, sessionId, batchId\) =>/.test(ctxSrc),
    '④ 必须是 const 箭头包装（否则 function 形态定义数 = 2，AC-4 #1 不可机检）');
  assert.equal(/path\.join\(|'sessions'/.test(ctxSrc.split('export const mailboxRootForContext')[1]?.split(';')[0] ?? ''),
    false, '④ 包装体内不得持有第二份路径拼接知识（只读 cx.engineRoot + 守卫 + 委托）');
});

// ── 【⑤-2 · 2026-11-09 裁决乙「只消重复、词表不动」】引号掩码 / 段首词 单点化 ──────────
//   背景：`lib/tools/readonly.js` 与 `lib/governance/tool-ban.js` 曾**逐字各存一份**
//   `QUOTE_MASK` / `ASSIGN_RE` / `maskQuoted` / `headToken`（分词主体已单点在 `shell-text.js`，
//   但这四个没进去）。本批只搬实现、不动任何词表 —— 判据据此分两面：
//     ① 单点面：`shell-text.js` 恰好定义一次；两个调用方都 import、且不再本地定义。
//     ② 语义面：词表**不得**因此变化（两文件的写面/只读面词表保持原样，用「关键条目仍在」验证）。
test('⑤-2 分词辅助单点：maskQuoted/headToken/ASSIGN_RE 只在 shell-text.js 定义一次，两处引用', () => {
  const shell = read('lib/shell-text.js');
  for (const name of ['QUOTE_MASK', 'ASSIGN_RE', 'maskQuoted', 'headToken']) {
    assert.ok(new RegExp('export (function|const) ' + name + '\\b').test(shell), 'shell-text.js 必须导出 ' + name);
  }

  const consumers = ['lib/tools/readonly.js', 'lib/guard/tool-ban.js'];
  for (const rel of consumers) {
    const src = read(rel);
    // ① 本地不得再定义（function 声明形态 / const 常量形态都算）
    for (const name of ['maskQuoted', 'headToken']) {
      assert.equal(new RegExp('function ' + name + '\\s*\\(').test(src), false,
        rel + ' 不得再本地定义 ' + name + '（第二份分词 = 第二真源）');
    }
    for (const name of ['QUOTE_MASK', 'ASSIGN_RE']) {
      assert.equal(new RegExp('const ' + name + '\\s*=').test(src), false,
        rel + ' 不得再本地定义 ' + name + '（应 import 自 shell-text.js）');
    }
    // ② 必须真的从单点 import（不是复制后改引用）
    assert.ok(/from '\.\.\/(?:\.\.\/)?shell-text\.js'/.test(src), rel + ' 必须从 shell-text.js 取分词辅助');
    assert.ok(/import \{[^}]*maskQuoted[^}]*\}/.test(src) && /import \{[^}]*headToken[^}]*\}/.test(src),
      rel + ' 必须 import maskQuoted 与 headToken');
  }
});

test('⑤-2 语义保持：去重前后两套词表不变（关键写形态与只读放行仍然成立）', async () => {
  const { judgeShellCommand } = await import('../lib/tools/readonly.js');
  const { judgeFileWriteCommand } = await import('../lib/guard/tool-ban.js');
  // 只读面：典型只读仍放行；执行/写类仍判非只读
  assert.equal(judgeShellCommand('ls -la').readonly, true);
  assert.equal(judgeShellCommand('npm install').readonly, false);
  // 写面：典型写仍命中；执行类仍不误判为写（词表宽窄是设计选择，本批不动）
  assert.equal(judgeFileWriteCommand('Set-Content -Path a -Value x').hit, true);
  assert.equal(judgeFileWriteCommand('npm install').hit, false);
  // 已知边界（裁决：不做启发式）——钉住现状，避免以后被误当「已覆盖」
  assert.equal(judgeFileWriteCommand('find . -fprint out.txt').hit, false, 'find 宽旗标是已知边界');
  assert.equal(judgeFileWriteCommand('node -e "writeFileSync"').hit, false, '解释器内联写是已知边界');
});

// ── 【⑨-3 · 2026-11-09】auditlog sink 拆分后的结构锁 ────────────────────────────────────
//   背景：`lib/auditlog/sink.js` 曾 1,044 行、12 个分节耦合在一个文件。核实拆分方案时实测出一个
//   **真环**：聚合节要用写入节的 `writeLine`，而写入节里的 `export()` 又要用聚合节的
//   `ingestAggregate` —— 按「写入+诊断+导出」原样切会得到 `sink-aggregate ⇄ sink-write` 循环 import。
//   故把 `export()` 上移到门面 `sink.js`，落成 7 层严格顺层：
//     state → format → retention → diag → write → aggregate → sink.js
//   本锁钉三件事：① 体量回不去单体；② 不得出现逆层引用（逆层即环）；③ 对外导出面逐名零改。
const SINK_LAYER = [
  'sink-state.js',
  'sink-format.js',
  'sink-retention.js',
  'sink-diag.js',
  'sink-write.js',
  'sink-aggregate.js',
  'sink.js',
];
const SINK_PUBLIC = [
  'AGGREGATE_MAX_WINDOW_MS',
  'AGGREGATE_WINDOW_MS',
  'MAX_LINE_BYTES',
  'MAX_LONG_ARG_CHARS',
  'aggregateKey',
  'auditlogStats',
  'buildRow',
  'exportMessage',
  'flushDiagnostics',
  'mountAuditLog',
  'pruneByAge',
  'pruneByTotal',
];

test('⑨-3 sink 拆分：7 模块俱在、单文件 ≤300 行、无逆层引用', () => {
  const dir = path.join(PKG_ROOT, 'lib/auditlog');
  for (const f of SINK_LAYER) {
    const p = path.join(dir, f);
    assert.ok(existsSync(p), '缺少模块 ' + f);
    const lines = canonLinesOf(readFileSync(p, 'utf8'));
    assert.ok(lines <= 300, f + ' 已达 ' + lines + ' 行 —— 超过 300 行上限（单体回潮；口径 = \\n 计数 + 末尾无换行 +1）');
  }

  const idx = new Map(SINK_LAYER.map((f, i) => [f, i]));
  for (let i = 0; i < SINK_LAYER.length; i += 1) {
    const src = readFileSync(path.join(dir, SINK_LAYER[i]), 'utf8');
    for (const m of src.matchAll(/from '\.\/(sink[\w-]*\.js)'/g)) {
      const to = m[1];
      assert.ok(idx.has(to), SINK_LAYER[i] + ' import 了层序外的模块 ' + to);
      assert.ok(
        idx.get(to) < i,
        SINK_LAYER[i] + ' import 了同层或更高层的 ' + to + ' —— 逆层即环（原方案正是在这里成环）',
      );
    }
  }
});

test('⑨-3 sink 拆分：对外导出面与拆分前逐名一致（消费者零改动）', async () => {
  const mod = await import('../lib/auditlog/sink.js');
  // 【TR-A-10 · 2026-11-30】原为全集快照 `assert.deepEqual(Object.keys(mod).sort(), SINK_PUBLIC)`：
  //   把 12 项导出面**恰好等于**写成判据 ⇒ `sink.js` 内部再分一层、多导出一个内部辅助即假红（合法演进被判回归）。
  //   改为**必需身份集**（T3）：消费者必需名任一缺失 ⇒ 红并点名；新增导出 ⇒ 绿（不构成回归）。
  //   有牙面不变：删/改名任一必需导出（如 `flushDiagnostics`）仍红 —— 那才是消费者真会断的面。
  const missingSinkPublic = SINK_PUBLIC.filter((n) => !(n in mod));
  assert.deepEqual(missingSinkPublic, [],
    'sink 门面必须仍导出全部消费者必需名（内部再分层多导出不红）：缺 ' + JSON.stringify(missingSinkPublic));
});

// ── 【N-04 · 2026-11-28】门集大小与门序的双侧机检（注释宣称 vs 实装）──────────────────────────
//   被检命题：`lib/state/store/member.js` 注释里**宣称**的门名门序，必须与
//   `lib/state/store/member-gates.js#runMergedGateChain` **实装**的门名门序逐项相等。
//   此前该命题**无任何机器判据**：验收只判「8 个门名 `includes`（子集在场）」⇒ 门链新增第 9 门、
//   或门序重排时，注释会安静地不成立而探针仍绿 —— 门集**大小轴**与**门序轴**零覆盖。
//
//   ── 判据取向（先读，避免把本用例读成「抽一半也算」）────────────────────────────────────
//   ① **判据只认门名的有序序列**：`deepEqual(appSeq, docSeq)`。行号只进诊断读数、**不进**判据 ——
//      本仓已因「拿行号当锚」连吃两次亏（行号会随重构漂移，门名门序不会）。
//   ② 抽取**两步缺一不可**，两步都由下方 2×2 自足夹具实跑证明（不是凭记忆断言）：
//      · `maskNonCode`：注释/字符串等长遮罩 ⇒ 剔掉注释里 `gates.checkSettleHandoffGate(…)` 诱饵；
//      · `functionBodyRange`：**先配平圆括号、再取花括号** ⇒ 剔掉 `setPhase` 里的 `checkCompleteGate`
//        （缺这一步就会抽到 `runMergedGateChain(batch, { … })` 的**解构参数**）。
//   ③ **空集守卫**：任一侧 0 门 ⇒ 显式 RED，红因写明「抽取失败而非门集为空」（否则两侧抽空
//      `deepEqual([], [])` 恒绿 —— 本仓反复出现过的形态）。
//   ④ **锁死实装是期望行为**（N-04 R1）：合法重排门序 / 增删门时须**先**改注释与
//      `EXPECTED_GATE_ORDER`、**再**改实装；顺序颠倒则本用例红 —— 这正是要的效果（注释不得当第二真源）。
const GATE_CALL_RE = /gates\.(check[A-Za-z0-9_]*)\s*\(/g;

/** 实装门序棘轮（与注释侧逐项 `deepEqual`；**行号故意不在其中**）。 */
const EXPECTED_GATE_ORDER = Object.freeze([
  'checkExitGate',
  'checkTargetsGate',
  'checkCommandGate',
  'checkNeedHumanGate',
  'checkSettleOutputGate',
  'checkCheckpointsSettleGate',
  'checkAcceptanceCoverage',
  'checkSettleHandoffGate',
]);

/** 读两个被判源文件（两侧同源取法；读不到即红，不静默空转）。 */
function gateChainSources() {
  const appSrc = read('lib/state/store/member-gates.js');
  const docSrc = read('lib/state/store/member.js');
  assert.ok(appSrc.length > 0 && docSrc.length > 0, '被判源文件必须可读（读不到即红，不静默空转）');
  return { appSrc, docSrc };
}

/** 等长遮罩：注释与字符串/模板**内容**替换为空格（保留换行）⇒ 下标与原串 1:1，行号可直接回算。 */
function maskNonCode(src) {
  const out = src.split('');
  const blank = (i) => { if (i >= 0 && i < out.length && out[i] !== '\n') out[i] = ' '; };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') { // 行注释
      while (i < src.length && src[i] !== '\n') { blank(i); i += 1; }
      continue;
    }
    if (c === '/' && n === '*') { // 块注释
      blank(i); blank(i + 1); i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { blank(i); i += 1; }
      blank(i); blank(i + 1); i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { // 字符串 / 模板字面量（含转义）
      blank(i); i += 1;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\') { blank(i); i += 1; }
        blank(i); i += 1;
      }
      blank(i); i += 1;
      continue;
    }
    i += 1;
  }
  return out.join('');
}

/** 实装侧：在 `runMergedGateChain` 的**函数体**内按出现序抽门名（行号仅诊断，不参与判据）。 */
function appGateOrder(src) {
  const masked = maskNonCode(src);
  const range = functionBodyRange(masked, 'function runMergedGateChain');
  if (range === null) return { gates: [], lines: [], failed: '函数体未找到（function runMergedGateChain）' };
  const gates = [];
  const lines = [];
  for (const m of masked.slice(range.bodyOpen, range.end).matchAll(GATE_CALL_RE)) {
    gates.push(m[1]);
    lines.push(masked.slice(0, range.bodyOpen + m.index).split('\n').length);
  }
  return { gates, lines, failed: null };
}

const DOC_GATE_ANCHOR = '`runMergedGateChain` 实装';
const DOC_DECLARED_RE = /实装\s*\*\*(\d+)\s*道有序门\*\*/;
const DOC_GATE_NAME_RE = /check[A-Z][A-Za-z0-9]*/g;

/** 注释侧：定位「`runMergedGateChain` 实装」锚 → 向两侧扩到连续 `//` 注释块 → 抽门名序 + 自报门数。 */
function docGateOrder(src) {
  const lines = src.split('\n');
  const isComment = (l) => /^\s*\/\//.test(l);
  const hit = lines.findIndex((l) => l.includes(DOC_GATE_ANCHOR));
  if (hit === -1 || !isComment(lines[hit])) {
    return { gates: [], declared: null, range: null, failed: '注释锚未找到（`runMergedGateChain` 实装 …）' };
  }
  let lo = hit;
  let hi = hit;
  while (lo - 1 >= 0 && isComment(lines[lo - 1])) lo -= 1;
  while (hi + 1 < lines.length && isComment(lines[hi + 1])) hi += 1;
  const block = lines.slice(lo, hi + 1);
  const gates = [...block.map((l) => l.replace(/^\s*\/\//, '')).join('\n').matchAll(DOC_GATE_NAME_RE)].map((m) => m[0]);
  const declared = DOC_DECLARED_RE.exec(block.join('\n'));
  return { gates, declared: declared === null ? null : Number(declared[1]), range: [lo + 1, hi + 1], failed: null };
}

/** 双侧有序序列的**首处差异**（同一循环同时覆盖「多 / 少一门」与「同位不等」）；无差异返回 null。 */
function firstGateOrderDiff(appSeq, docSeq) {
  for (let i = 0; i < Math.max(appSeq.length, docSeq.length); i += 1) {
    if (appSeq[i] !== docSeq[i]) {
      return '第 ' + (i + 1) + ' 位：实装=' + (appSeq[i] ?? '(无)') + ' 注释=' + (docSeq[i] ?? '(无)');
    }
  }
  return null;
}

/** 双侧判定：null = 绿；字符串 = 红因（覆盖抽取失败 / 空集守卫 / 门序 / 门集大小四轴）。 */
function judgeGateOrder(appSrc, docSrc) {
  const app = appGateOrder(appSrc);
  const doc = docGateOrder(docSrc);
  if (app.failed !== null) return '实装侧抽取失败（不是门集为空）：' + app.failed;
  if (doc.failed !== null) return '注释侧抽取失败（不是门集为空）：' + doc.failed;
  if (app.gates.length === 0 || doc.gates.length === 0) {
    return '空集守卫：抽取失败而非门集为空（实装 ' + app.gates.length + ' 门 / 注释 ' + doc.gates.length + ' 门）';
  }
  const diff = firstGateOrderDiff(app.gates, doc.gates);
  if (diff !== null) return '门名门序须逐项相等（多一门 / 少一门 / 顺序错都算）：' + diff;
  if (doc.declared !== app.gates.length) {
    return '门集大小轴：注释自报 ' + doc.declared + ' 道 ≠ 实装 ' + app.gates.length + ' 道';
  }
  return null;
}

test('N-04 门序双侧相等：注释宣称的门名门序 == 实装链门名门序（行号只进诊断，不进判据）', () => {
  const { appSrc, docSrc } = gateChainSources();
  const app = appGateOrder(appSrc);
  const doc = docGateOrder(docSrc);
  const diag = '实装门序（诊断，行号不入判据）= ' + app.gates.map((gate, i) => gate + '@' + app.lines[i]).join(' → ')
    + '｜注释块行区间 = ' + JSON.stringify(doc.range) + '，自报门数 = ' + JSON.stringify(doc.declared);
  assert.equal(judgeGateOrder(appSrc, docSrc), null, '双侧门序判据必须绿；' + diag);
  assert.deepEqual(app.gates, doc.gates, '双侧有序序列须逐项相等（' + diag + '）');
  assert.deepEqual(app.gates, EXPECTED_GATE_ORDER,
    '实装链门序变了 ⇒ 先改注释与 EXPECTED_GATE_ORDER、再改实装（N-04 R1：本表是棘轮，' + diag + '）');
  assert.equal(typeof doc.declared, 'number', '注释自报门数必须可抽（`实装 **N 道有序门**`），实得 ' + JSON.stringify(doc.declared));
  assert.equal(doc.declared, app.gates.length, '门集大小轴：注释自报门数须等于实装门数（' + diag + '）');
  assert.equal(app.gates[0], 'checkExitGate', '首门锚：链首必须是 exit 门（顺序轴的可读下界）');
  assert.equal(app.gates.at(-1), 'checkSettleHandoffGate', '尾门锚：链尾必须是 handoff 门（否则链被截断）');
});

// 本用例的 C1..C6 与 `plan/scope.md` §④ 的 C1..C6 **逐条同名**（便于审计按编号复现）：
//   C1 门序重排 / C2 注释增门 / C3 门链增门 / C4 注释删门 / C5 自报门数不符 / C6 阴性对照。
test('N-04 可证伪对照 C1..C6：换序 / 注释增门 / 门链增门 / 注释删门 / 自报门数 必红（原文必绿）', () => {
  const { appSrc, docSrc } = gateChainSources();
  const expectRed = (red, mustMention, why) => {
    assert.equal(typeof red, 'string', why + '：必须红并给出红因（null = 判绿 ⇒ 对照失效）');
    for (const needle of mustMention) {
      assert.ok(red.includes(needle), why + '：红因须点名第一处差异，缺「' + needle + '」；实得：' + red);
    }
  };

  // C1 门序重排：交换链首两门 —— **门集与门数都不变**，只测顺序轴（不掺长度轴）
  const swapped = appSrc
    .replace('gates.checkExitGate(', 'gates.check__SwappedGate(')
    .replace('gates.checkTargetsGate(', 'gates.checkExitGate(')
    .replace('gates.check__SwappedGate(', 'gates.checkTargetsGate(');
  assert.notEqual(swapped, appSrc, 'C1 构造必须真的改到源码，否则对照无效');
  assert.deepEqual(appGateOrder(swapped).gates.slice().sort(), appGateOrder(appSrc).gates.slice().sort(),
    'C1 必须门集不变（改的只有顺序），否则测的是长度轴而非顺序轴');
  expectRed(judgeGateOrder(swapped, docSrc), ['第 1 位', 'checkTargetsGate'], 'C1 门序重排');

  // C2 注释侧新增一门而实装未跟
  const docPlus = docSrc.replace('→ checkSettleHandoffGate）', '→ checkSettleHandoffGate → checkPhantomGate）');
  assert.notEqual(docPlus, docSrc, 'C2 构造必须真的改到注释，否则对照无效');
  assert.equal(docGateOrder(docPlus).gates.length, appGateOrder(appSrc).gates.length + 1,
    'C2 构造后注释侧须恰多一门（否则测的不是「注释多一门」）');
  expectRed(judgeGateOrder(appSrc, docPlus), ['第 9 位', 'checkPhantomGate'], 'C2 注释增门');

  // C3 实装侧新增一门（第 9 门的真实形态）而注释未跟
  const appPlus = appSrc.replace('const g = gates.checkExitGate(',
    'gates.checkBrandNewGate(sessionId, batchId, batch, lane);\n  const g = gates.checkExitGate(');
  assert.notEqual(appPlus, appSrc, 'C3 构造必须真的改到实装，否则对照无效');
  expectRed(judgeGateOrder(appPlus, docSrc), ['第 1 位', 'checkBrandNewGate'], 'C3 实装增门');

  // C4 注释侧**删**一门而实装未跟（反向构造：少一门同样是「双侧不一致」，须红而非静默）
  const docMinus = docSrc.replace('→ checkAcceptanceCoverage → checkSettleHandoffGate）', '→ checkSettleHandoffGate）');
  assert.notEqual(docMinus, docSrc, 'C4 构造必须真的改到注释，否则对照无效');
  assert.equal(docGateOrder(docMinus).gates.length, appGateOrder(appSrc).gates.length - 1,
    'C4 构造后注释侧须恰少一门（否则测的不是「注释删一门」）');
  expectRed(judgeGateOrder(appSrc, docMinus), ['第 7 位', 'checkAcceptanceCoverage'], 'C4 注释删门');

  // C5 门集**大小**轴单独可证伪：门名序一字不动、只把自报门数 8 改成 9
  const docCount = docSrc.replace('实装 **8 道有序门**', '实装 **9 道有序门**');
  assert.notEqual(docCount, docSrc, 'C5 构造必须真的改到自报门数，否则对照无效');
  assert.equal(docGateOrder(docCount).declared, 9, 'C5 构造后自报门数须为 9（否则测的不是大小轴）');
  assert.deepEqual(docGateOrder(docCount).gates, appGateOrder(appSrc).gates, 'C5 门名序须保持不变（只动数字）');
  expectRed(judgeGateOrder(appSrc, docCount), ['门集大小轴', '9', '8'], 'C5 自报门数不符');

  // C6 阴性对照：原文一字不改 ⇒ 必绿（否则前面几组红什么也证明不了）
  assert.equal(judgeGateOrder(appSrc, docSrc), null, 'C6 阴性对照：原文不改必须绿');
});

test('N-04 抽取器有牙：两步各自必要（2×2）+ 抽空即红，不得判绿', () => {
  const { appSrc, docSrc } = gateChainSources();
  const masked = maskNonCode(appSrc);
  const seqOf = (text) => [...text.matchAll(GATE_CALL_RE)].map((m) => m[1]);
  const bodyOf = (text) => {
    const range = functionBodyRange(text, 'function runMergedGateChain');
    return range === null ? '' : text.slice(range.bodyOpen, range.end);
  };
  const tailOf = (text) => {
    const at = text.indexOf('function runMergedGateChain');
    return at === -1 ? '' : text.slice(at);
  };

  // ① 自足夹具：不依赖真仓里两道诱饵是否还在，单独证明「剥注释」与「界定函数体」**各自必要**
  const FIXTURE = [
    'function runMergedGateChain(batch, { lane }) {',
    '  // 诱饵：gates.checkCommentDecoyGate(p) 是注释，不是门',
    '  const a = gates.checkAlphaGate(p);',
    '  const s = "gates.checkStringDecoyGate(p)";',
    '  return a || s;',
    '}',
    'function otherFn(batch) {',
    '  return gates.checkOutsiderGate(batch);',
    '}',
  ].join('\n');
  assert.deepEqual(appGateOrder(FIXTURE).gates, ['checkAlphaGate'],
    '两步齐备时只应抽到函数体内的真门（解构参数 `{ lane }` 不得挡住函数体定位）');
  assert.deepEqual(seqOf(bodyOf(FIXTURE)).sort(),
    ['checkAlphaGate', 'checkCommentDecoyGate', 'checkStringDecoyGate'],
    '不剥注释 ⇒ 注释诱饵与字符串内容都会被当成门（两步之①必要）');
  assert.deepEqual(seqOf(tailOf(maskNonCode(FIXTURE))).sort(),
    ['checkAlphaGate', 'checkOutsiderGate'],
    '不界定函数体 ⇒ 会串到后面另一个函数里（两步之②必要）');
  assert.deepEqual(seqOf(FIXTURE).sort(),
    ['checkAlphaGate', 'checkCommentDecoyGate', 'checkOutsiderGate', 'checkStringDecoyGate'],
    '两步都不做 = naive 全文件 grep ⇒ 四者全收（AC-1 对照组的最小可读形态）');

  // ② 真仓 2×2 读数（与 `plan/scope.md` 的 2×2 表同向；**不写死门数与行号**，只判相对关系）
  assert.equal(masked.length, appSrc.length, '遮罩必须等长（行号可回算、下标与原串 1:1）');
  const correct = appGateOrder(appSrc).gates;
  assert.equal(correct.length, EXPECTED_GATE_ORDER.length, '剥注释 + 界定函数体后须恰为声明的门数');
  assert.ok(seqOf(tailOf(masked)).length > correct.length,
    '剥注释但不界定函数体 ⇒ 会把 `setPhase` 里的 checkCompleteGate 当门（②必要，真仓读数）');
  assert.ok(seqOf(bodyOf(appSrc)).length > correct.length,
    '界定函数体但不剥注释 ⇒ 注释里的同名门会被重复计（①必要，真仓读数）');
  assert.ok(seqOf(appSrc).length > seqOf(tailOf(masked)).length,
    'naive 全文件 grep 比「只剥注释」还多（注释诱饵 + 另一函数两道都在，AC-1 对照组）');

  // ③ 空集守卫（本仓历史坑 ④）：两个方向都不得判绿
  const EMPTY_APP = 'function runMergedGateChain(batch, opts) {\n  return null;\n}';
  assert.deepEqual(appGateOrder(EMPTY_APP).gates, [], '构造：该实装里确实一道门都没有');
  const emptyRed = judgeGateOrder(EMPTY_APP, docSrc);
  assert.equal(typeof emptyRed, 'string', '实装侧抽空时必须红 —— `deepEqual([], [])` 恒绿正是要堵的形态');
  assert.ok(emptyRed.includes('空集守卫'), '红因须写明空集守卫（抽取失败而非门集为空）；实得：' + emptyRed);
  const docNoNames = docSrc.replace(/check(?=[A-Z])/g, 'chk');
  assert.deepEqual(docGateOrder(docNoNames).gates, [], '构造：注释块里已无 `checkXxx` 形态门名');
  const bothEmpty = judgeGateOrder(EMPTY_APP, docNoNames);
  assert.ok(typeof bothEmpty === 'string' && bothEmpty.includes('空集守卫'),
    '两侧都抽空时必须红（`deepEqual([], [])` 恒绿的真实构造）；实得：' + bothEmpty);
  const noFn = judgeGateOrder('const x = 1;', 'const y = 2;');
  assert.ok(typeof noFn === 'string' && noFn.includes('抽取失败'),
    '连函数体与注释锚都定位不到时必须红且写明「抽取失败」（不是判空集相等）；实得：' + noFn);
});
