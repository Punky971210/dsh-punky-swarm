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

// test/write-domain-d13.test.js —— D13「成员声明写域」判据（批次 `punky-guard-writeface-20261129` ·
//   lane `workset-writedomain`）。
//
// 判据源：`plan/scope.md` §二（写域扩展 · 方案 A）/ §AC-4 / §AC-4b / §AC-5 / §K-4 / §K-5 / §K-6。
//
// 本件要证的**四件事**（顺序即取证顺序）：
//   ① **镜像对**：同一路径，无声明 ⇒ deny D12；有声明 ⇒ allow D13。两侧都在本件内**成对**出现，
//      所以「只落一半」（D13 没装 ⇒ 两个都拒 / D13 放太宽 ⇒ 两个都允）任一形态都会让本件变红。
//   ② **零感知**（AC-4b）：无声明时，D1–D12 的既有读数逐条不变（本件用「同路径两 scope」直接对拍）。
//   ③ **硬边界在任何声明下仍拒**（AC-5）：`baselines/`、`.gitignore`、`node_modules/`、仓外绝对路径、
//      非声明根 —— 五条**各自**构造并各自点名；再补一组「声明根写宽到一级目录」下 `baselines/` 仍拒。
//   ④ **声明字段的读方 ≠ 批次真源的写方**（Leader 2026-11-29 裁决）：成员写批次真源仍 D3；
//      且声明**建批后冻结**（后续 commit 改声明 ⇒ `deny-zero-write` D-3）⇒ 自我提权不可达。
//
// 四态纪律：无 skip；每条用例正文首行写明失败条件。
//
// 跑法（必须带 preload，与仓内其余用例一致）：
//   node --import ./test/helpers/isolated-home.preload.mjs --test test/write-domain-d13.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  judgeWriteTarget,
  writePathScopeOf,
  resolveWriteDomainOf,
  installWritePathGuard,
} from '../lib/guard/write-path-guard.js';
import {
  EMPTY_WRITE_DOMAIN,
  normalizeWriteDomainRoot,
  normalizeWriteDomainDecl,
  writeDomainOfBatch,
  writeDomainTargetViolationOf,
} from '../lib/state/write-domain.js';
import { firstBatchRecordOfSession } from '../lib/state/dispatch-events.js';
import { createStore } from '../lib/state/store.js';
import { buildWavePlan } from '../lib/wave-plan.js';
import { registerCorePort, unregisterCorePort } from '../lib/core-ports.js';

// ── 夹具：临时引擎根（会话面）+ 临时「仓」（sessionCwd 面）───────────────────────────
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-d13-'));
const ENGINE_ROOT = path.join(TMP, 'engine');
const SESSIONS = path.join(ENGINE_ROOT, 'sessions');
const REPO = path.join(TMP, 'repo');                 // 成员会话 header.cwd = 仓根
const OWNER = 'session-d13-owner';                   // 批归属（Leader）会话
const WORKER = 'session-d13-worker';                 // 成员（派生）会话
const BID = 'b-d13';
const DECLARED = 'exec/patched-x';                   // 声明根（仓相对）
const p = (...segs) => path.join(...segs);

for (const child of ['artifacts', 'worktrees', 'batches', '.locks', 'mailbox', 'archive']) {
  fs.mkdirSync(p(SESSIONS, OWNER, child), { recursive: true });
  fs.mkdirSync(p(SESSIONS, WORKER, child), { recursive: true });
}
// 仓面：声明根 + 五类硬边界所需的目录/文件（逐条构造的前提）
for (const dir of [DECLARED, 'lib', 'baselines', 'node_modules/dep', '.git', 'scripts', 'test']) {
  fs.mkdirSync(p(REPO, dir), { recursive: true });
}
fs.writeFileSync(p(REPO, 'lib', 'index.js'), '// lib\n', 'utf8');
fs.writeFileSync(p(REPO, '.gitignore'), 'node_modules\n', 'utf8');
fs.writeFileSync(p(REPO, 'node_modules', 'dep', 'index.js'), '// dep\n', 'utf8');
fs.writeFileSync(p(REPO, '.git', 'config'), '[core]\n', 'utf8');
fs.writeFileSync(p(REPO, DECLARED, 'a.js'), '// a\n', 'utf8');
// D1/D2 的「②档只到批真源存在性」（`batchAdmittedOf` 先读真源）需要这一件在场。
fs.writeFileSync(p(SESSIONS, OWNER, 'batches', BID + '.json'), '{"phase":"running"}\n', 'utf8');

test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 尽力 */ } });

/** 派生（成员）会话 —— `delegationDepth:1` + `parentSession` ⇒ `isChildSession` 为真。 */
const workerExec = () => ({
  name: 'write', callId: 'c-d13-worker', arguments: {},
  agent: { session: { id: WORKER, header: { cwd: REPO, delegationDepth: 1, parentSession: OWNER } } },
});
/** 直做（root）会话 —— 与成员同一 cwd，但非派生（守 K-4：D11 原档不得被 D13 改写）。 */
const rootExec = () => ({
  name: 'write', callId: 'c-d13-root', arguments: {},
  agent: { session: { id: OWNER, header: { cwd: REPO } } },
});
/** 无 `header.cwd` 的成员 —— D13 的第 2 个合取项（禁以 `process.cwd()` 代替）。 */
const noCwdWorkerExec = () => ({
  name: 'write', callId: 'c-d13-nocwd', arguments: {},
  agent: { session: { id: WORKER, header: { delegationDepth: 1, parentSession: OWNER } } },
});

const DECL = Object.freeze({ batchId: BID, roots: Object.freeze([DECLARED]) });
const NO_DECL = EMPTY_WRITE_DOMAIN;
const scopeOf = (exec, writeDomain) => writePathScopeOf({ root: ENGINE_ROOT, exec, writeDomain });
const judgeOf = (abs, exec, writeDomain) => judgeWriteTarget(abs, scopeOf(exec, writeDomain));

// ══ 1. 镜像对：同路径一拒一允（AC-4 / AC-4b）══════════════════════════════════════

test('D13-1 镜像对：同一条仓内路径，无声明 ⇒ deny D12；有声明 ⇒ allow D13（两侧成对出现）', () => {
  // 失败条件：只落一半 —— 无声明仍被允（D13 越权生效）或 有声明仍被拒（D13 没装）；
  //   或 domain / ruleRef / root 判错（收据面会跟着错）。
  const target = p(REPO, DECLARED, 'progress', '01-x.md');

  const before = judgeOf(target, workerExec(), NO_DECL);
  assert.equal(before.tier, 'deny', '① 改前读数：无声明时成员写仓必须 deny；实际=' + JSON.stringify(before));
  assert.equal(before.domain, 'D12', '① 改前读数：域须为 D12（既有兜底）');
  assert.equal(before.ruleRef, 'WP-D12', '① 改前读数：ruleRef 须为 WP-D12');

  const after = judgeOf(target, workerExec(), DECL);
  assert.equal(after.tier, 'allow', '② 改后读数：声明根内必须 allow；实际=' + JSON.stringify(after));
  assert.equal(after.domain, 'D13', '② 改后读数：域须为 D13（新档，不是 D1/D2/D11）');
  assert.equal(after.ruleRef, 'WP-D13', '② 改后读数：ruleRef 须为 WP-D13（`domainRefOf` 的 D13 形态）');
  assert.equal(after.root, p(REPO, DECLARED), '② 放行根须为声明根绝对路径（供链接复核）');
  assert.equal(after.declaredRoot, DECLARED, '② 审计面：verdict 须带声明根（仓相对）');
  assert.equal(after.declaredBatchId, BID, '② 审计面：verdict 须带声明来自哪一批');

  assert.notEqual(before.tier, after.tier, '两侧必须**翻转**（否则是只落一半或判据恒真）');
});

test('D13-2 零感知（AC-4b）：无声明时既有 D1/D2/D11/D12 读数逐条不变', () => {
  // 失败条件：D13 的引入顺手改了无声明分支的既有判定（例如把 D11 的 derived 前置放宽）。
  // 夹具口径：D1/D2 走 **root 会话**（自身 sid == 批次段 ⇒ ②档只到真源存在性）。
  const allowed = [
    ['D1 产物根', p(SESSIONS, OWNER, 'artifacts', BID, 'x.md'), 'D1'],
    ['D2 工作树', p(SESSIONS, OWNER, 'worktrees', BID, 'x.js'), 'D2'],
  ];
  for (const [label, target, domain] of allowed) {
    const v = judgeOf(target, rootExec(), NO_DECL);
    assert.equal(v.tier, 'allow', label + ' 须 allow；实际=' + JSON.stringify(v));
    assert.equal(v.domain, domain, label + ' 域须 ' + domain + '；实际=' + v.domain);
  }
  // D11：root 会话写仓内 ⇒ conditional（逐字同改动前）
  const d11 = judgeOf(p(REPO, 'lib', 'a.js'), rootExec(), NO_DECL);
  assert.equal(d11.tier, 'conditional', 'D11 须 conditional；实际=' + JSON.stringify(d11));
  assert.equal(d11.domain, 'D11', 'D11 域须为 D11');
  // D12：成员写仓内、无声明 ⇒ deny（改前读数）
  const d12 = judgeOf(p(REPO, 'lib', 'a.js'), workerExec(), NO_DECL);
  assert.equal(d12.tier, 'deny', 'D12 须 deny；实际=' + JSON.stringify(d12));
  assert.equal(d12.domain, 'D12', 'D12 域须为 D12');
});

test('D13-3 无声明 = 空声明对象本身（缺省同一冻结实例，便于严格判定零感知）', () => {
  // 失败条件：缺省写域不是 `EMPTY_WRITE_DOMAIN`（说明有人偷偷注入了默认根 ⇒ 零感知被破坏）。
  const scope = writePathScopeOf({ root: ENGINE_ROOT, exec: workerExec() });
  assert.equal(scope.writeDomain, EMPTY_WRITE_DOMAIN, '缺省 writeDomain 必须是同一冻结实例');
  assert.equal(scope.writeDomain.roots.length, 0, '缺省 roots 必须为空');
  assert.equal(scope.writeDomain.batchId, null, '缺省 batchId 必须为 null');
});

// ══ 2. 声明根边界：非声明根 / `..` 逃逸（AC-4 第二半）══════════════════════════════

test('D13-4 非声明根与 `..` 逃逸：仓内但不在声明根 ⇒ deny D12（逐条点名）', () => {
  // 失败条件：任何一条被 allow —— 「声明根」退化成「整个仓」。
  const cases = [
    ['仓内其它目录', p(REPO, 'lib', 'index.js')],
    ['声明根 `..` 逃逸', p(REPO, DECLARED, '..', 'lib', 'index.js')],
    ['声明根同级', p(REPO, 'exec', 'other', 'x.js')],
  ];
  for (const [label, target] of cases) {
    const v = judgeOf(target, workerExec(), DECL);
    assert.equal(v.tier, 'deny', label + ' 须 deny；实际=' + JSON.stringify(v));
    assert.equal(v.domain, 'D12', label + ' 域须为 D12');
  }
  // 阴性对照：同样形态但落在声明根内 ⇒ allow（证上面三条不是「一律拒」）
  assert.equal(judgeOf(p(REPO, DECLARED, 'x.js'), workerExec(), DECL).tier, 'allow',
    '阴性对照：声明根内须 allow（否则本用例退化成「一律拒」的假绿）');
});

// ══ 3. 硬边界：五条逐条构造（AC-5 / K-6）══════════════════════════════════════════

test('D13-5 硬边界五条**各自**仍 deny D12（baselines / .gitignore / node_modules / 仓外绝对 / 非声明根）', () => {
  // 失败条件：任一被 allow —— 那一条就是「开放声明后顺带放开的越权面」。
  // 判定源：`::five` 逐条点名（不收「整体一条」）。
  const cases = [
    ['① baselines/run-baseline.json', p(REPO, 'baselines', 'run-baseline.json')],
    ['② .gitignore', p(REPO, '.gitignore')],
    ['③ node_modules/dep/index.js', p(REPO, 'node_modules', 'dep', 'index.js')],
    ['④ 仓外绝对路径', p(TMP, 'elsewhere', 'x.txt')],
    ['⑤ 非声明根（lib/index.js）', p(REPO, 'lib', 'index.js')],
    ['⑥ .git/config（版本库内部面）', p(REPO, '.git', 'config')],
  ];
  const seen = [];
  for (const [label, target] of cases) {
    const v = judgeOf(target, workerExec(), DECL);
    assert.equal(v.tier, 'deny', label + ' 在有声明时仍须 deny；实际=' + JSON.stringify(v));
    assert.equal(v.domain, 'D12', label + ' 域须为 D12');
    seen.push(label);
  }
  assert.deepEqual(seen, cases.map(([l]) => l), '六条须逐条点名（集合相等，不是「整体一条」）');
});

test('D13-6 硬拒表**先于**声明根包含判定：声明根覆盖到硬边界时，边界内子路径仍拒', () => {
  // 失败条件（**双侧**，缺一即失去鉴别力）：
  //   ① 宽声明根内**合法**子路径被拒 ⇒ D13 没生效（例如生效点被切断）；
  //   ② 宽声明根**覆盖到**的硬边界子路径被放行 ⇒ 硬拒表不生效（边界交给声明方自己决定 = K-6 失守）。
  // 为什么必须成对：只断言 ② 时「一律拒」也能绿；只断言 ① 时「一律放」也能绿。
  // 构造要点：声明根取 `exec`（宽，但合法），使 `exec/node_modules/**`、`exec/.gitignore`、`exec/.git/**`
  //   都**落在声明根之内** ⇒ 若无硬拒表，它们会被 c 步放行。这三条才是硬拒表的真鉴别点。
  const wide = Object.freeze({ batchId: BID, roots: Object.freeze(['exec']) });

  const sibling = judgeOf(p(REPO, 'exec', 'patched-x', 'a.js'), workerExec(), wide);
  assert.equal(sibling.tier, 'allow', '① 宽声明根内合法子路径须 allow；实际=' + JSON.stringify(sibling));
  assert.equal(sibling.domain, 'D13', '① 须命中 D13（证明 D13 在生效）');

  const inRootBoundaries = [
    ['② 声明根内的 node_modules', p(REPO, 'exec', 'node_modules', 'x.js')],
    ['③ 声明根内的 .gitignore', p(REPO, 'exec', '.gitignore')],
    ['④ 声明根内的 .git 内部面', p(REPO, 'exec', '.git', 'config')],
    ['⑤ 声明根之外但属 baselines', p(REPO, 'baselines', 'run-baseline.json')],
  ];
  for (const [label, target] of inRootBoundaries) {
    const v = judgeOf(target, workerExec(), wide);
    assert.equal(v.tier, 'deny', label + ' 须 deny（硬拒表优先于包含判定）；实际=' + JSON.stringify(v));
    assert.equal(v.domain, 'D12', label + ' 域须为 D12');
  }
});

test('D13-7 静态硬拒表纯函数直测（零 IO / 逐形态）', () => {
  // 失败条件：硬拒表漏形态（如 `.gitignore` 只认仓根、不认子目录）或过度命中（把正常路径判拒）。
  const denied = [
    'baselines/run-baseline.json',
    'baselines',
    'node_modules/dep/index.js',
    'exec/node_modules/x.js',
    '.git/config',
    '.gitignore',
    'exec/patched-x/.gitignore',
    '',
  ];
  for (const rel of denied) {
    assert.notEqual(writeDomainTargetViolationOf(rel), null, rel + ' 须命中硬拒表');
  }
  const allowed = ['exec/patched-x/a.js', 'lib/index.js', 'src/deep/file.ts', 'docs/x.md'];
  for (const rel of allowed) {
    assert.equal(writeDomainTargetViolationOf(rel), null, rel + ' 不得被硬拒表命中（过严侧）');
  }
});

// ══ 4. 三重合取：只对成员开 / 需要 cwd（K-4）══════════════════════════════════════

test('D13-8 只对成员开：root 会话即便有声明也不走 D13（K-4：D11 三行逐字不变）', () => {
  // 失败条件：root 会话被 D13 放行（domain 变 D13）—— 那等于改了 D11 的条件，越权面从成员扩到直做。
  const target = p(REPO, DECLARED, 'a.js');
  const rootVerdict = judgeOf(target, rootExec(), DECL);
  assert.notEqual(rootVerdict.domain, 'D13', 'root 会话不得命中 D13；实际=' + JSON.stringify(rootVerdict));
  assert.equal(rootVerdict.domain, 'D11', 'root 会话仍走既有 D11 条件档');
  assert.equal(rootVerdict.tier, 'conditional', 'root + header.cwd ⇒ conditional（逐字同改动前）');
});

test('D13-9 需要 cwd：成员无 header.cwd 时，有声明也整档不生效（禁以 process.cwd() 代替）', () => {
  // 失败条件：缺 cwd 时凭 `process.cwd()` 或仓内其它线索放行 —— 解析基不可得就必须关档。
  const v = judgeOf(p(REPO, DECLARED, 'a.js'), noCwdWorkerExec(), DECL);
  assert.equal(v.tier, 'deny', '无 cwd ⇒ deny；实际=' + JSON.stringify(v));
  assert.equal(v.domain, 'D12', '无 cwd ⇒ D12');
});

// ══ 5. 声明根校验（建批期，K-5 互斥）═════════════════════════════════════════════

test('D13-10 声明根校验：绝对 / `..` / `.` 段 / 空串 / K-5 互斥目录 逐条拒', () => {
  // 失败条件：任一形态被接受 —— 声明面就留了「写宽」的后门（K-5 / K-6 的入口侧）。
  const bad = [
    'C:/abs/x',
    '/abs/x',
    '\\\\server\\share',
    '../x',
    'exec/../x',
    'exec/./x',
    '',
    'scripts/x',
    'test/x',
    'node_modules/x',
    'baselines/x',
    '.git/x',
  ];
  for (const raw of bad) {
    const { root, violation } = normalizeWriteDomainRoot(raw);
    assert.equal(root, null, JSON.stringify(raw) + ' 必须被拒（root 应为 null）');
    assert.notEqual(violation, null, JSON.stringify(raw) + ' 必须给出违规理由');
  }
  // 阴性对照：合法形态归一后为 POSIX 相对串
  for (const [raw, want] of [
    ['exec/patched-x', 'exec/patched-x'],
    ['exec\\patched-x', 'exec/patched-x'],
    ['  exec/patched-y  ', 'exec/patched-y'],
  ]) {
    const { root, violation } = normalizeWriteDomainRoot(raw);
    assert.equal(violation, null, JSON.stringify(raw) + ' 不得被拒');
    assert.equal(root, want, JSON.stringify(raw) + ' 归一结果');
  }
});

test('D13-11 建批期「拒即全拒」：任一违规 ⇒ decl=null 且给出逐条违规（不静默丢坏留好）', () => {
  // 失败条件：混合声明被「部分接受」—— 调用方会误以为声明全生效，运行期少根的表现是静默拒写。
  const mixed = normalizeWriteDomainDecl(['exec/ok', 'test/bad', 'C:/abs']);
  assert.equal(mixed.decl, null, '含违规 ⇒ decl 必须为 null（拒即全拒）');
  assert.equal(mixed.violations.length, 2, '违规须逐条给出；实际=' + JSON.stringify(mixed.violations));
  assert.equal(normalizeWriteDomainDecl(undefined).decl, null, '未声明 ⇒ null（零感知）');
  assert.equal(normalizeWriteDomainDecl([]).decl, null, '空数组 ⇒ null（等价未声明）');
  const ok = normalizeWriteDomainDecl({ roots: ['exec/b', 'exec/a'] });
  assert.deepEqual(ok.decl.roots, ['exec/a', 'exec/b'], '合法声明须归一 + 去重 + 排序');
});

// ══ 6. 真实 store：落盘 / 冻结 / 反查（权限面分离）══════════════════════════════════

test('D13-12 建批落盘与缺省零感知：有声明写键、无声明不写键（批次 JSON 逐字可核）', () => {
  // 失败条件：无声明时批次 JSON 里出现 `writeDomain` 键（存量批形态被污染 = 零感知破）；
  //   或有声明却没落盘 / 丢了 declaredAt·declaredBy（审计面不可查）。
  const root = p(TMP, 'store-decl');
  const store = createStore(root);
  const wavePlan = () => buildWavePlan({ batchId: 'b1', tasks: [{ id: 'e1' }] });

  store.createBatch('s-decl', {
    batchId: 'b1', wavePlan: wavePlan(), phase: 'running',
    writeDomain: { roots: [DECLARED] },
  });
  const file = p(root, 'sessions', 's-decl', 'batches', 'b1.json');
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(onDisk.writeDomain.roots, [DECLARED], '声明根须落盘');
  assert.equal(typeof onDisk.writeDomain.declaredAt, 'string', 'declaredAt 须在场（审计）');
  assert.equal(onDisk.writeDomain.declaredBy, 's-decl', 'declaredBy 须为批归属会话（审计）');
  assert.deepEqual(writeDomainOfBatch(onDisk).roots, [DECLARED], '读侧须还原同一 roots');

  store.createBatch('s-none', { batchId: 'b2', wavePlan: wavePlan(), phase: 'running' });
  const bare = JSON.parse(fs.readFileSync(p(root, 'sessions', 's-none', 'batches', 'b2.json'), 'utf8'));
  assert.equal(Object.prototype.hasOwnProperty.call(bare, 'writeDomain'), false,
    '未声明时**不得**写 `writeDomain` 键（存量批零感知，AC-4b）');
  assert.deepEqual(writeDomainOfBatch(bare).roots, [], '读侧：无键 ⇒ 空 roots');
});

test('D13-13 建批期拒非法声明：store.createBatch 抛 GATE_WRITE_DOMAIN_INVALID（唯一判定点）', () => {
  // 失败条件：非法声明被静默接受（丢坏留好）或抛的码不是 GATE_WRITE_DOMAIN_INVALID（调用方无法分诊）。
  const root = p(TMP, 'store-bad');
  const store = createStore(root);
  const wavePlan = () => buildWavePlan({ batchId: 'b-bad', tasks: [{ id: 'e1' }] });
  let thrown = null;
  try {
    store.createBatch('s-bad', { batchId: 'b-bad', wavePlan: wavePlan(), phase: 'running', writeDomain: { roots: ['test/x'] } });
  } catch (e) { thrown = e; }
  assert.ok(thrown, '非法声明必须拒建批');
  assert.equal(String(thrown.message).startsWith('GATE_WRITE_DOMAIN_INVALID:'), true,
    '码须为 GATE_WRITE_DOMAIN_INVALID；实际=' + String(thrown.message).slice(0, 120));
  assert.equal(fs.existsSync(p(root, 'sessions', 's-bad', 'batches', 'b-bad.json')), false,
    '拒建批 ⇒ 零落盘（不留半批）');
});

test('D13-14 声明**建批后冻结**：后续 commit 改 writeDomain ⇒ deny-zero-write D-3（自我提权挡死）', () => {
  // 失败条件：改声明成功（那成员只要拿到一次治理写，就能把自己搬进 `lib/` 甚至整仓）；
  //   或阴性对照也失败（正常 commit 被误拒 = 假红）。
  const root = p(TMP, 'store-freeze');
  const store = createStore(root);
  const wavePlan = () => buildWavePlan({ batchId: 'b-f', tasks: [{ id: 'e1' }] });
  store.createBatch('s-f', { batchId: 'b-f', wavePlan: wavePlan(), phase: 'running', writeDomain: { roots: [DECLARED] } });
  const file = p(root, 'sessions', 's-f', 'batches', 'b-f.json');

  // 阴性对照：不动 writeDomain 的合法 commit 必须通过（证明 D-3 不是「一律拒 commit」）
  const ok = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok.events.push({ type: 'lane.checkpoint', ts: new Date().toISOString(), lane: 'e1' });
  store.commitBatch('s-f', 'b-f', ok);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).writeDomain.roots, [DECLARED],
    '阴性对照：合法 commit 后声明不变（且未被误拒）');

  // 提权构造：把声明根换成 `lib`
  const escalated = JSON.parse(fs.readFileSync(file, 'utf8'));
  escalated.writeDomain = { ...escalated.writeDomain, roots: ['lib'] };
  let thrown = null;
  try { store.commitBatch('s-f', 'b-f', escalated); } catch (e) { thrown = e; }
  assert.ok(thrown, '改声明必须被拒（否则自我提权可达）');
  assert.equal(String(thrown.message).startsWith('deny-zero-write:'), true,
    '拒因前缀须为 deny-zero-write:；实际=' + String(thrown.message).slice(0, 160));
  assert.equal(String(thrown.message).includes('D-3'), true, '须点名 D-3（声明写域冻结）');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).writeDomain.roots, [DECLARED],
    '拒态零落盘：盘上声明仍是原值');
});

test('D13-15 权限面分离：成员写批次真源仍 D3 拒（声明字段读方 ≠ 真源写方）', () => {
  // 失败条件：成员能经 fs 工具写批次真源 —— 那 D13 的「声明」就成了可自填的提权单。
  const batchFile = p(SESSIONS, OWNER, 'batches', 'b-x.json');
  fs.writeFileSync(batchFile, '{"phase":"running"}\n', 'utf8');
  for (const [label, writeDomain] of [['无声明', NO_DECL], ['有声明', DECL]]) {
    const v = judgeOf(batchFile, workerExec(), writeDomain);
    assert.equal(v.tier, 'deny', label + '：成员写批次真源须 deny；实际=' + JSON.stringify(v));
    assert.equal(v.domain, 'D3', label + '：域须为 D3（批次真源禁区）');
  }
});

test('D13-16 反查口径同源：`resolveWriteDomainOf` 取「首个命中」批，未派发会话得空', () => {
  // 失败条件：反查取错批 / 对未派发会话给出声明（把别人的可写域借给临时 subagent）。
  const root = p(TMP, 'store-resolve');
  const store = createStore(root);
  store.createBatch(OWNER, {
    batchId: 'b-r', wavePlan: buildWavePlan({ batchId: 'b-r', tasks: [{ id: 'l1' }] }),
    phase: 'running', writeDomain: { roots: [DECLARED] },
  });
  // 未派发 ⇒ 空
  assert.deepEqual(resolveWriteDomainOf(store, WORKER).roots, [], '未派发会话不得获得声明');
  // 派发后 ⇒ 命中
  store.appendEvent(OWNER, 'b-r', 'member.dispatch', { lane: 'l1', workerSessionId: WORKER });
  const hit = resolveWriteDomainOf(store, WORKER);
  assert.deepEqual(hit.roots, [DECLARED], '派发后须解析出声明根');
  assert.equal(hit.batchId, 'b-r', '须带回批 id（审计可定位）');
  // 与 `firstBatchRecordOfSession` 同源（同一循环，不是第二份实现）
  const record = firstBatchRecordOfSession(store, WORKER);
  assert.equal(record.batchId, hit.batchId, '反查出口与 binding 出口须命中同一批');
  // 反向对照：无声明批派发的会话 ⇒ 仍然空
  store.createBatch(OWNER, {
    batchId: 'b-r2', wavePlan: buildWavePlan({ batchId: 'b-r2', tasks: [{ id: 'l2' }] }),
    phase: 'running',
  });
  store.appendEvent(OWNER, 'b-r2', 'member.dispatch', { lane: 'l2', workerSessionId: 'session-no-decl' });
  assert.deepEqual(resolveWriteDomainOf(store, 'session-no-decl').roots, [], '无声明批 ⇒ 空声明');
});

// ══ 7. 放行后链接复核 / 装配面端到端 ══════════════════════════════════════════════

test('D13-17 声明根内的链接逃逸仍被拒（放行后符号链接复核未被 D13 绕过）', () => {
  // 失败条件：声明根内的 junction/symlink 指到 `lib/` 仍被 allow（词法放行后复核失效）。
  const linkPath = p(REPO, DECLARED, 'escape');
  let linked = false;
  try { fs.symlinkSync(p(REPO, 'lib'), linkPath, 'junction'); linked = true; } catch { linked = false; }
  if (!linked) return; // 宿主不允许建链接 ⇒ 本用例不覆盖（不假装绿）
  const v = judgeOf(p(linkPath, 'index.js'), workerExec(), DECL);
  assert.equal(v.tier, 'deny', '链接逃逸须 deny；实际=' + JSON.stringify(v));
  assert.equal(v.linkEscaped, true, '须标 linkEscaped（区别于纯词法拒）');
});

test('D13-18 装配面端到端：装好护栏后，同会话声明根内放行、baselines 仍抛 write-path-denied', () => {
  // 失败条件：判定在纯函数层对（D13-1 绿）但装配面接不上（声明解析没进 scope）——
  //   那正是「看起来在拦 / 看起来在放」的假面。本用例从 `installWritePathGuard` 入口打。
  const root = p(TMP, 'store-e2e');
  const store = createStore(root);
  store.createBatch(OWNER, {
    batchId: 'b-e2e', wavePlan: buildWavePlan({ batchId: 'b-e2e', tasks: [{ id: 'l1' }] }),
    phase: 'running', writeDomain: { roots: [DECLARED] },
  });
  store.appendEvent(OWNER, 'b-e2e', 'member.dispatch', { lane: 'l1', workerSessionId: WORKER });

  const listeners = new Map();
  const ctx = {
    on(event, fn, opts) {
      const entry = { event, fn, opts: opts ?? {} };
      if (!listeners.has(event)) listeners.set(event, []);
      const arr = listeners.get(event);
      if (opts && opts.prepend) arr.unshift(entry); else arr.push(entry);
      return () => { const i = arr.indexOf(entry); if (i >= 0) arr.splice(i, 1); };
    },
  };
  registerCorePort('store', {
    read: store,
    write: {},
    onStateChange: () => () => true,
  });
  let handle = null;
  try {
    handle = installWritePathGuard({
      ctx, root, log: { warn() {}, info() {}, error() {}, debug() {} },
    });
    assert.equal(handle.installed, true, '前置：三个 intent 事件须全挂上');

    const fire = (target) => {
      const chain = [...(listeners.get('fs/write-intent') ?? [])];
      let passed = false;
      const run = (i) => {
        if (i >= chain.length) return { kind: 'innermost' };
        let called = false;
        const next = () => { called = true; passed = true; return run(i + 1); };
        return chain[i].fn(target, workerExec(), next);
      };
      try { run(0); return { ok: true, passed }; } catch (e) { return { ok: false, passed, error: e }; }
    };

    // ① 声明根内 ⇒ 穿透（放行）
    const inDecl = fire({ displayPath: p(REPO, DECLARED, 'a.js') });
    assert.equal(inDecl.ok, true, '声明根内不得抛错；实际=' + String(inDecl.error?.message ?? ''));
    assert.equal(inDecl.passed, true, '声明根内须穿透 next（真放行，不是「不抛但也不放」）');

    // ② 硬边界 ⇒ 抛 write-path-denied（逐条）
    for (const [label, abs] of [
      ['baselines', p(REPO, 'baselines', 'run-baseline.json')],
      ['.gitignore', p(REPO, '.gitignore')],
      ['node_modules', p(REPO, 'node_modules', 'dep', 'index.js')],
    ]) {
      const blocked = fire({ displayPath: abs });
      assert.equal(blocked.ok, false, label + ' 必须被拒');
      assert.equal(String(blocked.error?.message).startsWith('write-path-denied:'), true,
        label + ' 拒串须以唯一码开头；实际=' + String(blocked.error?.message).slice(0, 80));
      assert.equal(blocked.passed, false, label + ' 不得穿透 next');
    }

    // ③ 非声明根 ⇒ 拒（证明 ① 不是「一律放行」）
    const outside = fire({ displayPath: p(REPO, 'lib', 'index.js') });
    assert.equal(outside.ok, false, '非声明根必须被拒');
  } finally {
    try { handle?.dispose?.(); } catch { /* 幂等 */ }
    unregisterCorePort('store');
  }
});
