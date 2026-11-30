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

// I1 集成测试：wiring 接线契约（fake ctx 先例 tools.test.js fake guard 模式）
// 覆盖：挂载与 disposer / ALLOW 透传 / DENY 短路 / REQUIRE_APPROVAL→ask / post 双口径（普通结果恒
//       next；ask 泛化分支受控短路补正）/ DENY 短路径与 ask reason 规则引用/
//       收据落盘（四要素 + ledger + 读回）/ 与难度门禁组合 / 双版本宿主兼容。
// NARROW 运行期接线 e2e——pre 链 NARROW → reason 修正指引 +
//   收据 narrowedParams 落盘读回一致；收据扩展字段（9 键）兼容断言（旧 8 键读回不炸）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installGovernanceHook } from '../lib/guard/wiring.js';
import { readRefusals } from '../lib/governance/receipt-store.js';
import { fakeCtx } from './helpers/gate-fixture.mjs';

// ── fake ctx（捕获 ctx.on 注册的 listener；disposer 移除注册——cordis ctx.on 返回 dispose 语义）──

// 最小 ToolExecution 形态（HTYPES:196-220：name/arguments/callId/agent）
function execOf(name, args, extra = {}) {
  return {
    name,
    arguments: args,
    callId: 'call-' + name,
    agent: { session: { id: 'sess-wire' } },
    ...extra,
  };
}

// 1 条越界规则（hard，bash cmd 含 rm -rf → DENY）
const DENY_CFG = {
  governance: {
    hook: {
      enabled: true,
      // 【写路径护栏独立开关 · 批 punky-writegate-config-20261130 · **判据 B**】
      //   I1-1 / I1-8 断言 `hook.installed === true`（语义 = 写路径面真装上了）。缺省关 ⇒ 如实 `false` ⇒ 红。
      //   本件测的是 wiring 的 pre/post 位点与 disposer 契约，不是开关本身 ⇒ 夹具**显式打开**开关，
      //   把这两个用例的既有前提钉住（断言口径零改动）。
      //   ⚠ ASK_CFG / NARROW_CFG **刻意不动**：其用例不断言装配态，留在缺省关态反而顺带覆盖「关态下
      //     ask / narrow 判定链仍照常工作」——那是本批 AC-WC-12「四档不受写路径开关牵连」的旁证。
      writePathGuard: { enabled: true },
      rules: [
        {
          id: 'R001',
          tools: ['bash'],
          match: { path: '/cmd', op: 'regex', pattern: 'rm -rf' },
          violations: [{ code: 'V001', category: 'hard', message: '禁止删除命令' }],
        },
      ],
    },
  },
};

// 1 条 manual_review 规则（match 缺省=全工具；→ REQUIRE_APPROVAL）
const ASK_CFG = {
  governance: {
    hook: {
      enabled: true,
      rules: [
        {
          id: 'R002',
          match: { path: '/scope', op: 'eq', value: 'admin' },
          violations: [{ code: 'V002', category: 'manual_review', message: '高危操作需人工复核' }],
        },
      ],
    },
  },
};

// 1 条 narrowable 规则（A2 显式 narrow bounds：/timeout max=100；flags.narrow=true → NARROW）
const NARROW_CFG = {
  governance: {
    hook: {
      enabled: true,
      flags: { pause: false, narrow: true, defer: false },
      rules: [
        {
          id: 'RN01',
          tools: ['bash'],
          match: { path: '/timeout', op: 'gt', value: 100 },
          violations: [{ code: 'VN01', category: 'narrowable', message: '超时参数需收窄' }],
          narrow: [{ path: '/timeout', max: 100 }],
        },
      ],
    },
  },
};

test('I1-1 挂载与 disposer：返回 {dispose, installed, refusals}；dispose 后 fake ctx 移除回调、listener 不再触发', () => {
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
  const hook = installGovernanceHook(ctx, { store: null, root, config: DENY_CFG });
  assert.equal(hook.installed, true);
  assert.equal(typeof hook.dispose, 'function');
  assert.equal(typeof hook.refusals.count, 'function');
  assert.equal(hook.refusals.count(), 0);
  // 挂载后 pre/post 均已注册
  assert.equal(ctx.listeners.has('tools/pre-execute'), true);
  assert.equal(ctx.listeners.has('tools/post-execute'), true);
  // dispose 幂等 + 卸载后注册移除（listener 不再被宿主触发）
  hook.dispose();
  hook.dispose();
  assert.equal(ctx.listeners.has('tools/pre-execute'), false);
  assert.equal(ctx.listeners.has('tools/post-execute'), false);
});

test('I1-2 ALLOW 透传：pre listener 收到 ALLOW 决策 → 调用了 next()（透传），未落收据（refusals.count() 不变）', async () => {
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
  const hook = installGovernanceHook(ctx, { store: null, root, config: DENY_CFG });
  const pre = ctx.listeners.get('tools/pre-execute');
  let nextCalled = 0;
  // bash cmd=ls 不匹配 R001（regex rm -rf）→ ALLOW
  const decision = await pre(execOf('bash', { cmd: 'ls' }), async () => { nextCalled++; return { kind: 'allow' }; });
  assert.equal(decision.kind, 'allow');
  assert.equal(nextCalled, 1);
  assert.equal(hook.refusals.count(), 0);
  // 无收据目录生成
  assert.equal(fs.existsSync(path.join(root, 'governance', 'refusals')), false);
  hook.dispose();
});

test('I1-3 DENY 短路：返回 {kind:deny, reason 含 [governance:DENY] 前缀 + 命中规则引用}，未调 next()', async () => {
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
  const hook = installGovernanceHook(ctx, { store: null, root, config: DENY_CFG });
  const pre = ctx.listeners.get('tools/pre-execute');
  let nextCalled = 0;
  const decision = await pre(execOf('bash', { cmd: 'rm -rf /' }), async () => { nextCalled++; return { kind: 'allow' }; });
  assert.equal(decision.kind, 'deny');
  assert.match(decision.reason, /^\[governance:DENY\] /);
  // DENY 短路径 reason 携带命中规则引用（前缀断言不破、规则 id 可见）
  assert.match(decision.reason, /规则引用：R001/, 'DENY reason 含命中规则引用（规则 id 可见，用户/Agent 可审阅）');
  assert.equal(nextCalled, 0);
  // 数量 → G4 自比连通性（partial-discrimination：两侧同步错仍绿）
  assert.equal(hook.refusals.count(), readRefusals(root, 'sess-wire').length, 'count() 须与读回条数一致（G4）');
  hook.dispose();
});

test('I1-4 REQUIRE_APPROVAL → ask：返回 {kind:ask, reason（前缀 + 命中规则引用）}', async () => {
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
  const hook = installGovernanceHook(ctx, { store: null, root, config: ASK_CFG });
  const pre = ctx.listeners.get('tools/pre-execute');
  const decision = await pre(execOf('edit', { scope: 'admin' }), async () => ({ kind: 'allow' }));
  assert.equal(decision.kind, 'ask');
  assert.match(decision.reason, /^\[governance:REQUIRE_APPROVAL\] /);
  // ask 侧：ask.reason 亦携带命中规则引用（审批 UI reason / 无审批服务降级文本可见）
  assert.match(decision.reason, /规则引用：R002/, 'ask reason 含命中规则引用（规则 id 可见）');
  // 数量 → G4 自比连通性（partial-discrimination）
  assert.equal(hook.refusals.count(), readRefusals(root, 'sess-wire').length, 'count() 须与读回条数一致（G4）');
  hook.dispose();
});

test('I1-5 post 双口径：普通结果恒 next（不断链）；ask 泛化分支受控短路（next 不被调用，返回 accept+content 补正文本）', async () => {
  // 口径①（普通结果，非本插件 ask）：post listener 恒 return next()，不断链
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
  const hook = installGovernanceHook(ctx, { store: null, root, config: DENY_CFG });
  const post = ctx.listeners.get('tools/post-execute');
  let nextCalled = 0;
  const decision = await post(execOf('bash', { cmd: 'ls' }), { content: [{ type: 'text', text: 'ok' }], isError: false }, async () => { nextCalled++; return { kind: 'accept' }; });
  assert.equal(decision.kind, 'accept');
  assert.equal(nextCalled, 1, '普通结果恒 next（pass-through 语义保持）');
  hook.dispose();

  // 口径②（本插件 ask + 宿主 rejected 泛化拒绝文本）：受控短路——next 不被调用，
  //   返回 {kind:accept, content:[补正文本]}（护栏标注 + 命中规则；宿主 accept+content 替换保 isError）
  const ctx2 = fakeCtx();
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
  const hook2 = installGovernanceHook(ctx2, { store: null, root: root2, config: ASK_CFG });
  const pre2 = ctx2.listeners.get('tools/pre-execute');
  const post2 = ctx2.listeners.get('tools/post-execute');
  const exec = execOf('edit', { scope: 'admin' });
  const gate = await pre2(exec, async () => ({ kind: 'allow' }));
  assert.equal(gate.kind, 'ask', 'pre 登记 ask（pendingAsks）');
  let next2 = 0;
  const d2 = await post2(
    exec,
    { content: [{ type: 'text', text: 'Error: the user rejected tool "edit"' }], isError: true, error: { message: 'the user rejected tool "edit"' } },
    async () => { next2++; return { kind: 'accept' }; },
  );
  assert.equal(d2.kind, 'accept');
  assert.ok(Array.isArray(d2.content) && d2.content.length === 1 && typeof d2.content[0]?.text === 'string', 'content 替换为补正文本');
  assert.match(d2.content[0].text, /\[governance:REQUIRE_APPROVAL/, '补正文本含护栏标注');
  assert.match(d2.content[0].text, /R002/, '补正文本含命中规则 id');
  assert.equal(next2, 0, 'ask 泛化分支受控短路（next 不被调用）');
  hook2.dispose();
});

test('I1-6 收据落盘：temp root → refusals/<sessionId>/<receiptId>.json 存在 + ledger-<sessionId>.jsonl 追加一行（四要素验证）', async () => {
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
  const hook = installGovernanceHook(ctx, { store: null, root, config: DENY_CFG });
  const pre = ctx.listeners.get('tools/pre-execute');
  await pre(execOf('bash', { cmd: 'rm -rf /' }), async () => ({ kind: 'allow' }));
  // 单收据 json
  const dir = path.join(root, 'governance', 'refusals', 'sess-wire');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, files[0]), 'utf8'));
  // 数量 → 集合相等且仅该 id：文件名 = `<receiptId>.json`（receiptId 取 randomUUID，不可硬编码）⇒ 期望从收据自身取。
  // 同时锁「恰一个文件」「无多余收据」「文件名 ↔ 收据内 receiptId 命名契约一致」。
  assert.deepEqual(files, [receipt.receiptId + '.json'],
    '收据目录须恰含以该收据自身 receiptId 命名的唯一文件（实际: [' + files.join(', ') + ']）');
  // 内容四要素：attemptedParams / 裁决（primitive+priority+reason）/ 理由 / ts
  assert.ok(receipt.receiptId, 'receiptId present');
  assert.ok(receipt.ts, 'ts present');
  assert.equal(receipt.decision.primitive, 'DENY');
  assert.ok(receipt.decision.reason, 'decision.reason present');
  assert.deepEqual(receipt.attemptedParams, { cmd: 'rm -rf /' });
  assert.equal(receipt.tool, 'bash');
  assert.equal(receipt.callId, 'call-bash');
  assert.equal(receipt.sessionId, 'sess-wire');
  assert.deepEqual(receipt.ruleRefs, ['R001']);
  // ledger 追加一行
  const ledger = fs.readFileSync(path.join(root, 'governance', 'refusals', 'ledger-sess-wire.jsonl'), 'utf8');
  const ledgerLines = ledger.trim().split('\n');
  // 数量 → 集合身份：ledger 各行的 receiptId 集须恰为 [本收据 id]（`length===1` 既证不出是哪一条、也不防多写一行）
  assert.deepEqual(ledgerLines.map((l) => JSON.parse(l).receiptId), [receipt.receiptId],
    'ledger 须恰含该收据的一行（漏写/多写均拒绝）');
  // readRefusals 读回字段一致
  const back = readRefusals(root, 'sess-wire');
  assert.deepEqual(back.map((r) => r.receiptId), [receipt.receiptId], 'readRefusals 读回的收据集须恰为该收据');
  assert.equal(back[0].decision.primitive, 'DENY');
  hook.dispose();
});

test('I1-7 与 guard 组合（HOST:3116 语义）：kernel ALLOW → guard 被调用（难度门禁生效）；kernel DENY → guard 不被调用', async () => {
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
  const hook = installGovernanceHook(ctx, { store: null, root, config: DENY_CFG });
  const pre = ctx.listeners.get('tools/pre-execute');
  // 模拟宿主链（HOST:3105-3137）：pre waterfall → ask 解析 → guardReason（难度门禁）→ dispatch
  // HOST:3116：denialReason = decision.kind === "allow" ? this.guardReason(exec) : decision.reason
  let guardCalls = 0;
  const guardReason = () => { guardCalls++; return '任务未评估（难度门禁）'; };
  const runHostChain = async (exec) => {
    const gate = await pre(exec, async () => ({ kind: 'allow' }));
    const denialReason = gate.kind === 'allow' ? guardReason(exec) : gate.reason;
    return denialReason === undefined ? { dispatched: true } : { dispatched: false, denialReason };
  };
  // ALLOW 调用（bash ls 不匹配规则）→ guard 被调用、难度门禁收紧拒绝
  const r1 = await runHostChain(execOf('bash', { cmd: 'ls' }));
  assert.equal(r1.dispatched, false);
  assert.match(r1.denialReason, /难度门禁/);
  assert.equal(guardCalls, 1);
  // DENY 调用（bash rm -rf 命中规则）→ guard 不再参与（decision.reason 直接拒绝，guard 不被调用）
  const r2 = await runHostChain(execOf('bash', { cmd: 'rm -rf /' }));
  assert.equal(r2.dispatched, false);
  assert.match(r2.denialReason, /^\[governance:DENY\] /);
  assert.equal(guardCalls, 1); // guard 未被再次调用
  hook.dispose();
});

test('I1-8 双版本宿主兼容：0.1.0-rc.6 与 0.1.1-rc.2 各跑一遍全绿（wiring 零宿主 import，pre/post 位点同构 §6.5）', async () => {
  for (const ver of ['0.1.0-rc.6', '0.1.1-rc.2']) {
    const ctx = fakeCtx();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-wire-'));
    const hook = installGovernanceHook(ctx, { store: null, root, config: DENY_CFG });
    assert.equal(hook.installed, true, ver + ' mount');
    const pre = ctx.listeners.get('tools/pre-execute');
    const post = ctx.listeners.get('tools/post-execute');
    // ALLOW 透传
    let nextCalled = 0;
    const allow = await pre(execOf('bash', { cmd: 'ls' }), async () => { nextCalled++; return { kind: 'allow' }; });
    assert.equal(allow.kind, 'allow', ver);
    assert.equal(nextCalled, 1, ver);
    // DENY 短路 + 收据落盘
    const deny = await pre(execOf('bash', { cmd: 'rm -rf /' }), async () => ({ kind: 'allow' }));
    assert.equal(deny.kind, 'deny', ver);
    assert.match(deny.reason, /^\[governance:DENY\] /, ver);
    assert.equal(fs.existsSync(path.join(root, 'governance', 'refusals', 'sess-wire')), true, ver);
    // post pass-through
    const p = await post(execOf('bash', { cmd: 'ls' }), { content: [], isError: false }, async () => ({ kind: 'accept' }));
    assert.equal(p.kind, 'accept', ver);
    // dispose 卸载
    hook.dispose();
    assert.equal(ctx.listeners.has('tools/pre-execute'), false, ver);
  }
});

// ── NARROW 运行期接线 e2e ──

// W-N1 pre 链 NARROW → {kind:'deny'} + reason 含修正指引（宿主禁输入改写，不实际改写 exec.arguments）+ 收据 narrowedParams 落盘读回一致
test('W-N1 NARROW pre chain: deny + reason guidance + receipt narrowedParams round-trips', async () => {
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-narrow-'));
  const hook = installGovernanceHook(ctx, { store: null, root, config: NARROW_CFG });
  const pre = ctx.listeners.get('tools/pre-execute');
  let nextCalled = 0;
  const exec = execOf('bash', { timeout: 150 });
  const decision = await pre(exec, async () => { nextCalled++; return { kind: 'allow' }; });
  // deny 短路（NARROW 原语运行期落地 = deny + 指引；宿主禁输入改写 → 不实际改写 exec.arguments）
  assert.equal(decision.kind, 'deny');
  assert.match(decision.reason, /^\[governance:NARROW\] /, '统一前缀');
  assert.match(decision.reason, /参数修正指引/, 'reason contains parameter-correction guidance');
  assert.match(decision.reason, /钳制明细：\/timeout: 150 → 100/, 'reason carries clamped detail');
  assert.equal(nextCalled, 0, 'deny short-circuits next()');
  assert.equal(exec.arguments.timeout, 150, 'host input NOT rewritten (N-8 红线)');
  // 收据落盘 + narrowedParams 字段 + 读回一致
  const dir = path.join(root, 'governance', 'refusals', 'sess-wire');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const receipt = JSON.parse(fs.readFileSync(path.join(dir, files[0]), 'utf8'));
  // 数量 → 集合相等且仅该 id（同 W-N 首处：文件名由 randomUUID 决定，期望从收据自身取）
  assert.deepEqual(files, [receipt.receiptId + '.json'],
    '收据目录须恰含以该收据自身 receiptId 命名的唯一文件（实际: [' + files.join(', ') + ']）');
  assert.equal(receipt.decision.primitive, 'NARROW');
  assert.ok(receipt.narrowedParams, 'receipt carries narrowedParams');
  assert.equal(receipt.narrowedParams.narrowed.timeout, 100, 'clamped value persisted');
  assert.deepEqual(receipt.narrowedParams.clamped, [{ path: '/timeout', from: 150, to: 100 }]);
  const back = readRefusals(root, 'sess-wire');
  assert.deepEqual(back.map((r) => r.receiptId), [receipt.receiptId], 'readRefusals 读回的收据集须恰为该收据');
  assert.deepEqual(back[0].narrowedParams, receipt.narrowedParams, 'read-back narrowedParams identical');
  hook.dispose();
});

// W-N2 收据扩展后字段断言：narrowedParams 收据 = 10 键（8 基础 + narrowedParams + anchor）；旧 8 键收据（无 narrowedParams）读回不炸（向后兼容）
test('W-N2 extended receipt: 10 keys (8 base + narrowedParams + anchor); legacy 8-key receipt reads back fine', async () => {
  const ctx = fakeCtx();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-narrow2-'));
  // NARROW 收据 → 10 键（含 narrowedParams + anchor）
  const hook = installGovernanceHook(ctx, { store: null, root, config: NARROW_CFG });
  const pre = ctx.listeners.get('tools/pre-execute');
  await pre(execOf('bash', { timeout: 150 }), async () => ({ kind: 'allow' }));
  const dir = path.join(root, 'governance', 'refusals', 'sess-wire');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const extended = JSON.parse(fs.readFileSync(path.join(dir, files[0]), 'utf8'));
  // 数量 → 集合相等且仅该 id：`files.length === 1` 只证「没多」，证不出「是哪一条」。
  // 文件名 = `<receiptId>.json`，而 receiptId 取 `crypto.randomUUID()`（不可硬编码）⇒ 期望值**从收据自身取**。
  // 于是本行同时锁三件事：① 目录恰一个文件 ② 无多余收据 ③ **文件名 ↔ 收据内 receiptId 命名契约一致**。
  assert.deepEqual(files, [extended.receiptId + '.json'],
    '收据目录须恰含「以该收据自身 receiptId 命名」的唯一文件（实际: [' + files.join(', ') + ']）');
  assert.ok(Object.prototype.hasOwnProperty.call(extended, 'narrowedParams'), 'narrowedParams key present');
  assert.ok(Object.prototype.hasOwnProperty.call(extended, 'anchor'), 'P2: anchor key present (writeRefusal 锚定)');
  // 组合算术（8 base + narrowedParams + anchor = 10）正解两条，缺一即假绿：
  //   ① 并集集合相等  ② 显式 A ∩ B = ∅（若扩展键本就属于基础 8 键，并集不会增长而集合照样相等）
  const BASE_KEYS = ['receiptId', 'ts', 'tool', 'callId', 'sessionId', 'decision', 'attemptedParams', 'ruleRefs'];
  const EXT_KEYS = ['narrowedParams', 'anchor'];
  assert.deepEqual(Object.keys(extended).sort(), [...BASE_KEYS, ...EXT_KEYS].sort(),
    '收据键集须恰为 8 基础键 + narrowedParams + anchor（缺键/多键均拒绝）');
  assert.deepEqual(BASE_KEYS.filter((k) => EXT_KEYS.includes(k)), [],
    '扩展键不得与基础 8 键重叠（A∩B=∅；重叠时「并集集合相等」在总数变少时仍假绿）');
  // 模拟旧收据（无 narrowedParams，8 键）手动落盘 → readRefusals 不炸（旧收据兼容）
  const legacy = {
    receiptId: 'legacy-0001',
    ts: '2026-01-01T00:00:00.000Z',
    tool: 'bash',
    callId: 'call-legacy',
    sessionId: 'sess-wire',
    decision: { primitive: 'DENY', priority: 2, reason: 'legacy' },
    attemptedParams: { cmd: 'rm -rf /' },
    ruleRefs: ['R-old'],
  };
  fs.writeFileSync(path.join(dir, 'legacy-0001.json'), JSON.stringify(legacy, null, 2), 'utf8');
  const back = readRefusals(root, 'sess-wire');
  // 组合算术（1 legacy + 1 extended = 2）正解两条，缺一即假绿：
  //   ① 并集集合相等  ② 显式不相交（同一 id 被读两次时总数变少而集合照样相等）
  const backIds = back.map((r) => r.receiptId);
  assert.deepEqual([...backIds].sort(), [extended.receiptId, 'legacy-0001'].sort(),
    'legacy + extended 两件都须可读，且无多余收据（实际: [' + backIds.join(', ') + ']）');
  assert.deepEqual(backIds.filter((id, i, a) => a.indexOf(id) !== i), [], '两收据 id 不得重复（A∩B=∅）');
  const legacyBack = back.find((r) => r.receiptId === 'legacy-0001');
  assert.equal(legacyBack.narrowedParams, undefined, 'legacy receipt has no narrowedParams field (compat)');
  hook.dispose();
});
