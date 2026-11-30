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

// 硬化原型演示扩展：P0-P3 关键能力端到端演示
//   A. NARROW 实际钳制：narrowable 规则 + flag.narrow → wiring pre deny + 收据 narrowedParams
//      （钳制后参数 + clamped 明细）落盘；模型按指引修正重发合规参数 → ALLOW（双调用对比——
//      证明「钳制指引可落地」；exec.arguments 未被改写，宿主禁输入改写保持）。
//   B. ask 双路径：REQUIRE_APPROVAL → pre {kind:'ask'} + 收据 ask.initiated；两路径——
//      ① fake approval 服务 allowed-once → 放行执行 + post 补记 ask.outcome=allowed-once；
//      ② 无审批服务 → 宿主降级 deny + post 补记 ask.outcome=denied-no-approval。
//      （实现事实：两路径收据均落盘——ask.initiated pre 同步落盘；outcome 演化不同。）
//   C. 签名篡改检测：writeRefusal ×3（sha256 链锚定）→ verifyRefusals ok → 篡改中链收据
//      1 字节 → verifyRefusals ok=false + brokenAt 定位（hash-mismatch）+ 链上后继联动失败（link-break）
//      → 恢复原字节 → ok=true（自愈回归）。
//   D. 热更新实测（真装配级）：apply + 真 fs.watch + 真 runtime.json——enabled 翻转（卸载/重挂）
//      + 规则热更即时生效（示例 1 DENY → 示例 2 NARROW 钳制收据 → rules:[] 零拦截恢复）+ 桥接事件流随动。
//   E. 回归：原六步原型链（拦截→裁决→收据→读回→ask 降级→count/limit）
//      保持绿（全量断言在 governance-proto.test.js P1-1..P1-6，此处最小复演快照互指）。
// 载体：node --test 随全量回归（与 governance-proto.test.js 同形态：fake ctx + 最小宿主链驱动）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { installGovernanceHook } from '../lib/guard/wiring.js';
import { writeRefusal, readRefusals, verifyRefusals, refusalDirOf } from '../lib/governance/receipt-store.js';
import { makeAnchor } from '../lib/governance/hash-utils.js';
import { applyPatchRows as apply } from './helpers/panel-row.mjs';
import { writeRuntime, assemblyCtxHostFull, tempRoot } from './helpers/gate-fixture.mjs';
import { fakeCtx as makeFakeCtx } from './helpers/gate-fixture.mjs';
// F3：本文件的 fake ctx 需非缺省的 warn/error 形态 ⇒ 一行适配（调用点不变）。
const fakeCtx = () => makeFakeCtx({ error: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── fake ctx（捕获 ctx.on 注册的 listener；disposer 移除注册——cordis ctx.on 返回 dispose 语义）──

// ── 装配级 fake ctx：`assemblyCtxHostFull()` 基线 + `preCount()`（取自 'helpers/gate-fixture.mjs'；F4 收敛，原 11 份同名副本）



// 最小 ToolExecution 形态（HTYPES:196-220）；callId 每次唯一（B 步骤同调用 pre/post 复用同一 exec）
function execOf(name, args, extra = {}) {
  return {
    name,
    arguments: args,
    callId: 'harden-' + Math.random().toString(36).slice(2, 10),
    agent: { session: { id: 'sess-harden' } },
    ...extra,
  };
}

// 宿主最小 pre 链替身（HOST:3105-3137 语义）：pre 决策 → ask 解析（有/无 approval 服务）→ dispatch/短路。
// 返回 { decision, dispatched, finalResult }——finalResult 供调用方按宿主语义触发 post（isError 形态）。
async function hostChain(pre, exec, { approvalService = false } = {}) {
  const gate = await pre(exec, async () => ({ kind: 'allow' }));
  if (gate.kind === 'ask') {
    if (approvalService) {
      // HOST:3327-3330 allowed-once → 宿主放行 dispatch（工具体执行）→ result 非错误
      return { decision: gate, dispatched: true, finalResult: { isError: false, value: { ok: true } } };
    }
    // HOST:3305-3311 无 approval 服务 → 降级 deny → materializeFinalResult 为 Error（reason 保留 ask.reason）
    return { decision: gate, dispatched: false, finalResult: { isError: true, error: { message: gate.reason } } };
  }
  if (gate.kind === 'allow') return { decision: gate, dispatched: true, finalResult: { isError: false, value: null } };
  return { decision: gate, dispatched: false, finalResult: { isError: true, error: { message: gate.reason } } };
}

// ── README ② 示例规则（hotconfig 同源常量；A/D 步骤装配）──
const EX_RULE_TIMEOUT_NARROW = {
  id: 'example-timeout-narrow',
  tools: ['bash'],
  match: { path: '/timeout', op: 'gt', value: 3600 },
  violations: [{ code: 'EX2', category: 'narrowable', message: '超时参数超过 3600s，需收窄' }],
  narrow: [{ path: '/timeout', max: 3600 }],
};
const EX_RULE_FORBID_DELETE = {
  id: 'example-forbid-force-delete',
  tools: ['bash', 'pwsh'],
  match: { path: '/cmd', op: 'regex', pattern: 'rm -rf|Remove-Item -Recurse|del /f /s /q' },
  violations: [{ code: 'EX1', category: 'hard', message: '强制删除命令被护栏禁止' }],
};
const EX_RULE_ADMIN_APPROVAL = {
  id: 'example-admin-approval',
  match: { path: '/scope', op: 'eq', value: 'admin' },
  violations: [{ code: 'EX3', category: 'manual_review', message: '高危管理操作需人工复核' }],
};

// ═══ A. NARROW 实际钳制（P0，wiring 全链）═══
test('A NARROW 实际钳制：narrowable+flag.narrow → pre deny + 收据 narrowedParams（钳制明细落盘）；修正重发合规参数 → ALLOW（双调用对比）', async () => {
  const root = tempRoot('gov-harden-A-');
  const ctx = fakeCtx();
  const cfg = {
    governance: {
      hook: {
        enabled: true,
        // 【写路径护栏独立开关 · 判据 B（批 punky-writegate-config-20261130）】本用例断言 mock
        //   `hook.installed === true`（= 写路径面真装上）；缺省关 ⇒ 如实 false ⇒ 红。显式打开复原前提。
        writePathGuard: { enabled: true },
        rules: [EX_RULE_TIMEOUT_NARROW],
        flags: { narrow: true },
      },
    },
  };
  const hook = installGovernanceHook(ctx, { store: null, root, config: cfg });
  assert.equal(hook.installed, true);
  const pre = ctx.listeners.get('tools/pre-execute');
  assert.equal(typeof pre, 'function');

  // 调用 1：超限参数（timeout 7200 > 3600）→ NARROW deny + reason 含钳制明细；arguments 未被改写
  const exec1 = execOf('bash', { cmd: 'sleep', timeout: 7200 });
  let next1 = 0;
  const d1 = await pre(exec1, async () => { next1++; return { kind: 'allow' }; });
  assert.equal(d1.kind, 'deny', '超限调用被拦截');
  assert.equal(next1, 0, 'deny 短路不透传');
  assert.match(d1.reason, /^\[governance:NARROW\]/, '裁决原语 NARROW（统一拒绝格式）');
  assert.match(d1.reason, /参数修正指引/, 'reason 含参数修正指引（宿主禁止输入改写语义）');
  assert.match(d1.reason, /钳制明细：\/timeout: 7200 → 3600/, 'reason 含钳制明细（path: from → to，模型可解析）');
  assert.equal(exec1.arguments.timeout, 7200, 'exec.arguments 未被实际改写（N-8 宿主禁输入改写保持）');

  // 收据 narrowedParams 真实落盘（含钳制明细）
  const back1 = readRefusals(root, 'sess-harden');
  // 数量 → 身份集合（G1，外部锚 callId）：收据集须恰为该次调用的一份。
  // 为什么不再锚数量：`length===1` 只证「没多」，证不出「是哪一次调用的收据」；换成 callId 集相等后，
  // 少写 / 多写 / 写错调用都会红，且失败时点名 callId。
  assert.deepEqual(back1.map((r) => r.callId), [exec1.callId],
    '收据集须恰为该次调用的一份（实际: [' + back1.map((r) => r.callId).join(', ') + ']）');
  assert.equal(back1[0].decision.primitive, 'NARROW');
  assert.deepEqual(back1[0].ruleRefs, ['example-timeout-narrow']);
  assert.ok(back1[0].narrowedParams, '收据含 narrowedParams（P0 接线落盘）');
  assert.equal(back1[0].narrowedParams.narrowed.timeout, 3600, '钳制后 timeout=3600');
  const clamped = back1[0].narrowedParams.clamped.find((c) => c.path === '/timeout');
  assert.ok(clamped && clamped.from === 7200 && clamped.to === 3600, 'clamped 明细 7200 → 3600（审计）');
  assert.equal(back1[0].narrowedParams.changed, true, 'changed=true（实际发生钳制）');
  assert.ok(back1[0].anchor && /^[0-9a-f]{64}$/.test(back1[0].anchor.hash), '收据已锚定（sha256）');
  // 数量 → G4 自比连通性：count() 与 readRefusals 读回条数须一致（两条独立代码路径）。
  // 为什么不再锚数量：写死 1 会在「合法多写一份收据」时假红，也会在 count() 与落盘脱节时假绿；自比能抓脱节。
  assert.equal(hook.refusals.count(), readRefusals(root, 'sess-harden').length, 'count() 须与落盘读回条数一致（G4）');

  // 调用 2：模型按指引修正重发合规参数（timeout 600 ≤ 3600）→ ALLOW 透传（钳制指引可落地）
  const exec2 = execOf('bash', { cmd: 'sleep', timeout: 600 });
  let next2 = 0;
  const d2 = await pre(exec2, async () => { next2++; }); // next 只计数不返回值（wiring ALLOW 时 return next()）
  assert.equal(d2, undefined, '合规调用走 next() 透传（ALLOW）');
  assert.equal(next2, 1, 'next 被调用（放行）');
  // 数量 → 身份集合（G1）：放行后收据集**仍是**该次越界调用的一份 ⇒ 既证「不产生新收据」，也点名是哪一份。
  assert.deepEqual(readRefusals(root, 'sess-harden').map((r) => r.callId), [exec1.callId],
    '合规调用不得产生新收据：收据集须仍恰为越界那次（实际: [' + readRefusals(root, 'sess-harden').map((r) => r.callId).join(', ') + ']）');

  // 证据输出（演示记录）：decision reason 全文 + 收据钳制明细
  console.log('[proto-A] deny reason: ' + d1.reason);
  console.log('[proto-A] receipt.narrowedParams: ' + JSON.stringify({ narrowed: back1[0].narrowedParams.narrowed, clamped: back1[0].narrowedParams.clamped, changed: back1[0].narrowedParams.changed }));
  console.log('[proto-A] 修正重发合规参数 → next 放行（exec.arguments.timeout=600 未触发规则）');
  hook.dispose();
});

// ═══ B. ask 双路径（P1：REQUIRE_APPROVAL 有/无审批服务）═══
test('B ask 双路径：REQUIRE_APPROVAL → pre ask + 收据 ask.initiated；① fake approval allowed-once → post 补记 outcome=allowed-once；② 无审批服务 → 降级 deny + outcome=denied-no-approval', async () => {
  const root = tempRoot('gov-harden-B-');
  const ctx = fakeCtx();
  const cfg = {
    governance: {
      hook: {
        enabled: true,
        // 【写路径护栏独立开关 · 判据 B（批 punky-writegate-config-20261130）】同上：显式打开以复原
        //   「装配完整」的既有前提，断言口径零改动。
        writePathGuard: { enabled: true },
        rules: [EX_RULE_ADMIN_APPROVAL],
      },
    },
  };
  const hook = installGovernanceHook(ctx, { store: null, root, config: cfg });
  assert.equal(hook.installed, true);
  const pre = ctx.listeners.get('tools/pre-execute');
  const post = ctx.listeners.get('tools/post-execute');
  assert.equal(typeof pre, 'function');
  assert.equal(typeof post, 'function');

  // 路径①：有审批服务 → allowed-once → 宿主放行执行 → post 补记 outcome=allowed-once
  const execA = execOf('edit', { scope: 'admin', cmd: 'userdel alice' });
  const a1 = await hostChain(pre, execA, { approvalService: true });
  assert.equal(a1.decision.kind, 'ask', 'REQUIRE_APPROVAL → pre {kind:ask}');
  assert.match(a1.decision.reason, /^\[governance:REQUIRE_APPROVAL\]/, '统一拒绝格式 REQUIRE_APPROVAL 前缀');
  assert.equal(a1.dispatched, true, 'allowed-once → 宿主放行 dispatch（工具体执行）');
  await post(execA, a1.finalResult, async () => ({})); // post 尽力补记（pass-through）
  const backA = readRefusals(root, 'sess-harden');
  // 数量 → 身份集合（G1，外部锚 callId playback）
  assert.deepEqual(backA.map((r) => r.callId), [execA.callId],
    '路径① 收据集须恰为该次 ask 调用的一份（实际: [' + backA.map((r) => r.callId).join(', ') + ']）');
  assert.equal(backA[0].ask.channel, 'host-serviceAsk', 'ask.channel=host-serviceAsk');
  assert.equal(backA[0].ask.requestId, execA.callId, 'ask.requestId=callId（宿主审批关联）');
  assert.equal(backA[0].ask.outcome, 'allowed-once', '路径① post 补记 outcome=allowed-once');
  assert.ok(backA[0].ask.initiated, 'ask.initiated 存在（pre 同步落盘时间戳）');

  // 路径②：无审批服务 → 宿主降级 deny → post 补记 outcome=denied-no-approval
  const execB = execOf('edit', { scope: 'admin', cmd: 'userdel bob' });
  const b2 = await hostChain(pre, execB, { approvalService: false });
  assert.equal(b2.decision.kind, 'ask', 'pre 层仍返回 ask（显式化）');
  assert.equal(b2.dispatched, false, '无审批服务 → 宿主降级 deny，不 dispatch（HOST:3305-3311）');
  await post(execB, b2.finalResult, async () => ({})); // 降级 Error result → infer denied-no-approval
  const backB = readRefusals(root, 'sess-harden');
  // 数量 → 身份集合（G1）：两路径各 1 份 ⇒ callId 集须恰为两条调用（外部锚，两条 callId 均在用例内已知）
  assert.deepEqual(backB.map((r) => r.callId).sort(), [execA.callId, execB.callId].sort(),
    '收据集须恰为两条路径各一份（实际: [' + backB.map((r) => r.callId).join(', ') + ']）');
  const rB = backB.find((r) => r.callId === execB.callId);
  assert.ok(rB, '路径②收据存在');
  assert.equal(rB.ask.outcome, 'denied-no-approval', '路径② post 补记 outcome=denied-no-approval（无审批服务降级）');
  assert.equal(rB.ask.channel, 'host-serviceAsk');

  // 双路径收据 ask 字段不同（outcome 演化分支）——断言口径
  const rA = backA.find((r) => r.callId === execA.callId);
  assert.notEqual(rA.ask.outcome, rB.ask.outcome, '两路径 ask.outcome 不同');
  // verifyRefusals 仍 ok（post 补记走级联重锚，链不破——p2 移交① 处置验证）
  const v = verifyRefusals(root, 'sess-harden');
  assert.equal(v.ok, true, '级联重锚后链完整（patchRefusalAsk × anchor 交互处置）');
  // 数量 → G4 自比连通性：count 须等于 receipts 中 anchored 条目数（两字段各自计算，脱节即红）
  assert.equal(v.count, v.receipts.filter((x) => x.anchored).length, 'count 须与 anchored 明细条数一致（G4）');

  // 证据输出：两路径收据 ask 字段
  console.log('[proto-B] 路径① allowed-once 收据 ask: ' + JSON.stringify(rA.ask));
  console.log('[proto-B] 路径② denied-no-approval 收据 ask: ' + JSON.stringify(rB.ask));
  console.log('[proto-B] verifyRefusals: ' + JSON.stringify({ ok: v.ok, count: v.count }));
  hook.dispose();
});

// ═══ C. 签名篡改检测（P2：收据写→验→篡改 1 字节→verifyRefusals 定位→恢复）═══
test('C 签名篡改检测：写 3 份锚定收据 verify ok；篡改中链 1 字节 → verifyRefusals ok=false brokenAt 定位（hash-mismatch）+ 链上后继 link-break 联动失败；恢复原字节 → ok=true', async () => {
  const root = tempRoot('gov-harden-C-');
  const sessionId = 'sess-harden-C';
  // 3 份手工收据（ts 递增 10ms 保证链序确定；writeRefusal 自动锚定 sha256 链）
  const base = Date.parse('2026-08-31T00:00:00.000Z');
  const mk = (i, cmd) => ({
    receiptId: 'C-r' + i,
    ts: new Date(base + i * 10).toISOString(),
    sessionId,
    tool: 'bash',
    callId: 'C-call-' + i,
    decision: { primitive: 'DENY', priority: 2, reason: 'demo denial ' + i },
    attemptedParams: { cmd },
    ruleRefs: ['C-R' + i],
  });
  writeRefusal(root, mk(1, 'rm -rf /data/1'));
  writeRefusal(root, mk(2, 'rm -rf /data/2'));
  writeRefusal(root, mk(3, 'rm -rf /data/3'));

  // ① 未篡改 → verify ok（链完整，3/3 锚定）
  const v0 = verifyRefusals(root, sessionId);
  assert.equal(v0.ok, true, '未篡改链完整');
  // 数量 → 身份集合（G1，外部锚 receiptId：三份手写收据 id 在用例内已知）：
  // 既证「全部 3 份参与链校验」，也点名参与的是哪三份；漏一份/多一份都会红。
  assert.deepEqual(v0.receipts.filter((x) => x.anchored).map((x) => x.receiptId).sort(), ['C-r1', 'C-r2', 'C-r3'].sort(),
    '参与链校验的锚定收据集须恰为 C-r1/C-r2/C-r3（实际: [' + v0.receipts.filter((x) => x.anchored).map((x) => x.receiptId).join(', ') + ']）');

  // ② 篡改中链收据（C-r2）attemptedParams 尾字符 +1（'rm -rf /data/2' → 'rm -rf /data/2X'，1 字节）→ verify 失败
  const dir = refusalDirOf(root, sessionId);
  const r2file = path.join(dir, 'C-r2.json');
  const r2raw = JSON.parse(fs.readFileSync(r2file, 'utf8'));
  const tampered = JSON.parse(JSON.stringify(r2raw));
  tampered.attemptedParams.cmd += 'X'; // 1 字节篡改（内容哈希锚定域）
  fs.writeFileSync(r2file, JSON.stringify(tampered, null, 2), 'utf8');
  const v1 = verifyRefusals(root, sessionId);
  assert.equal(v1.ok, false, '篡改后验链失败');
  assert.equal(v1.brokenAt, 'C-r2', 'brokenAt 定位首个失败收据 C-r2');
  const e2 = v1.receipts.find((x) => x.receiptId === 'C-r2');
  assert.equal(e2.ok, false);
  assert.equal(e2.issue, 'hash-mismatch', 'C-r2 自身内容哈希不匹配（篡改定位）');
  const e1 = v1.receipts.find((x) => x.receiptId === 'C-r1');
  assert.equal(e1.ok, true, '前驱 C-r1 不受影响');
  // 链语义（简版证据信封）：朴素篡改只破坏被篡改收据自身（后继链接的是 hash 非 body——r3.prevHash 仍指
  //   r2 盘上旧 anchor.hash，链上前一推进值同为旧 hash → r3 自洽不联动失败）。后继联动失败需「伪造重锚」
  //   （见 ③）。此链语义与步骤 C 文案的精确化。

  // ③ 伪造重锚（改 body + 重算自身 anchor.hash 伪装自洽）→ 链上后继 C-r3 link-break 联动失败
  //    （攻击者若改 body+重算自己 hash，后继 prevHash 指向旧 hash → link-break，篡改不可藏匿）
  const forged = JSON.parse(JSON.stringify(tampered)); // 保留篡改后 body
  forged.anchor = makeAnchor(forged, r2raw.anchor.prevHash); // 重锚伪装自洽（prevHash 不变——前驱未动）
  fs.writeFileSync(r2file, JSON.stringify(forged, null, 2), 'utf8');
  const v2 = verifyRefusals(root, sessionId);
  assert.equal(v2.ok, false, '伪造重锚后验链仍失败');
  assert.equal(v2.brokenAt, 'C-r3', 'brokenAt 定位后继 C-r3（link-break）');
  const f2 = v2.receipts.find((x) => x.receiptId === 'C-r2');
  assert.equal(f2.ok, true, '伪造重锚的 C-r2 自身自洽（hash 重算匹配）');
  const f3 = v2.receipts.find((x) => x.receiptId === 'C-r3');
  assert.equal(f3.ok, false, '链上后继 C-r3 联动失败');
  assert.equal(f3.issue, 'link-break', 'C-r3 prevHash 与链上前一不符（伪造重锚破坏后续链）');

  // ④ 恢复原字节 → verify ok（自愈回归）
  fs.writeFileSync(r2file, JSON.stringify(r2raw, null, 2), 'utf8');
  const v3 = verifyRefusals(root, sessionId);
  assert.equal(v3.ok, true, '恢复原字节 → 链重新完整');

  // 证据输出：篡改各阶段 verify 明细
  console.log('[proto-C] 篡改前 verify: ' + JSON.stringify({ ok: v0.ok, count: v0.count }));
  console.log('[proto-C] 朴素篡改 attemptedParams.cmd（+1 字节，不动 anchor）后 verify: ' + JSON.stringify({
    ok: v1.ok, brokenAt: v1.brokenAt,
    receipts: v1.receipts.map((x) => ({ receiptId: x.receiptId, ok: x.ok, issue: x.issue ?? null })),
  }));
  console.log('[proto-C] 伪造重锚（body+anchor.hash 自洽）后 verify: ' + JSON.stringify({
    ok: v2.ok, brokenAt: v2.brokenAt,
    receipts: v2.receipts.map((x) => ({ receiptId: x.receiptId, ok: x.ok, issue: x.issue ?? null })),
  }));
  console.log('[proto-C] 恢复后 verify: ' + JSON.stringify({ ok: v3.ok, count: v3.count }));
});

// ═══ D. 热更新实测（P3：真装配级 apply + 真 fs.watch + 真 runtime.json）═══
//   ⚠ 2026-11-29 定性：**保留声明 + 显式标注「本文件未覆盖 + 缺口编号 GAP-B-06」**。
//     · 为什么不能补体：本段判据的三要素（① `apply()` 装配、② apply 内 `createConfigWatcher` 的
//       **重挂动作**、③ 热切后 A 段原型链仍生效）全部要求跑 `apply()`；本环境无宿主 SDK
//       （`@deepseek-ai/dsh-tools` 未装 ⇒ `apply()` 抛 `HOST_SDK_UNBOUND`）⇒ 驱动不能。
//     · 为什么不能降声明：降声明三条件之①（**他处等价覆盖**，探针须在改前为绿）**不成立** ——
//       全仓无任何套件驱动过「装配级 governance 热切」：`governance-hotconfig.test.js` 只测纯函数面
//       （`ALLOWED_TOP_KEYS` / `validateOverlay` / `ratchetHotGuard` / 示例规则内核），
//       `watch-hotconfig.test.js` 只测 watch 能力面（与 governance 整流无关）。
//     · 故按规格 §降声明 L69 的第三出口处理：**保留声明 + 标注未覆盖 + 缺口编号**；不删声明、
//       不静默降级、不以登记换绿。补体所需的最小路径：宿主 SDK 就位后，用 `applyPatchRows` +
//       `writeRuntime` 直接把 A 段那条 NARROW 用例重跑在热切后的装配面上即可（A 段夹具即为此设计）。
//     · 死导入登记（**预存死码，只登记不删**）：`apply` / `writeRuntime` / `assemblyCtxHostFull` /
//       `sleep` 四个符号在本文件**仅出现于导入行**（可复跑：`node exec/probes/shard8-title-without-body.mjs
//       test/governance-harden-proto.test.js`，读数 `test_blocks_in_D=0` + 四符号各 1 处命中 = 导入行）。
//       它们的唯一预期消费者就是本段用例体，删除会让下一轮补体重新造一遍 ⇒ 保留并在此归属。
// ═══ E. 回归（原 P1 六步原型链快照；全量断言在 governance-proto.test.js P1-1..P1-6）═══
test('E 回归：原 P1 六步原型链保持绿（挂载/拦截/裁决/收据落盘/读回/ask 降级/count+limit）', async () => {
  const root = tempRoot('gov-harden-E-');
  const ctx = fakeCtx();
  const cfg = {
    governance: {
      hook: {
        enabled: true,
        // 【写路径护栏独立开关 · 判据 B（批 punky-writegate-config-20261130）】E 回归是「原型六步链」
        //   快照 ⇒ 同样须复原「装配完整」前提（显式打开，不放宽断言）。
        writePathGuard: { enabled: true },
        rules: [
          { id: 'R-E1', tools: ['bash'], match: { path: '/cmd', op: 'regex', pattern: 'rm -rf' }, violations: [{ code: 'E1', category: 'hard', message: '禁止删除' }] },
          EX_RULE_ADMIN_APPROVAL,
        ],
      },
    },
  };
  const hook = installGovernanceHook(ctx, { store: null, root, config: cfg });
  const pre = ctx.listeners.get('tools/pre-execute');
  const post = ctx.listeners.get('tools/post-execute');
  assert.equal(hook.installed, true, 'E1 挂载');
  assert.equal(typeof pre, 'function');
  assert.equal(typeof post, 'function');

  // E2 拦截 + E3 裁决（DENY 统一格式）——P1-2/P1-3 快照
  const exec1 = execOf('bash', { cmd: 'rm -rf /tmp/e' });
  const d1 = await pre(exec1, async () => ({ kind: 'allow' }));
  assert.equal(d1.kind, 'deny', 'E2 拦截');
  assert.match(d1.reason, /^\[governance:DENY\]/, 'E3 统一拒绝格式 [governance:DENY]');

  // E4 收据落盘 + 读回——P1-4/P1-5 快照
  const back = readRefusals(root, 'sess-harden');
  // 数量 → 身份集合（G1，外部锚 callId）
  assert.deepEqual(back.map((r) => r.callId), [exec1.callId],
    'E4 收据集须恰为该次 DENY 调用（实际: [' + back.map((r) => r.callId).join(', ') + ']）');
  assert.equal(back[0].decision.primitive, 'DENY');
  assert.ok(back[0].anchor, '收据锚定（P2 扩展兼容）');
  // 数量 → G4 自比连通性（count() 与落盘读回条数，两条独立路径）
  assert.equal(hook.refusals.count(), readRefusals(root, 'sess-harden').length, 'E5 count() 须与落盘读回条数一致（G4）');

  // E6 ask 降级（REQUIRE_APPROVAL → pre ask → 无审批 → 降级 deny）——P1-6 快照
  //   注意：hostChain 内部已调一次 pre（gate）；此处不重复直调 pre，避免重复落收据（同一 callId 一次调用）
  const exec2 = execOf('edit', { scope: 'admin' });
  const hostOut = await hostChain(pre, exec2, { approvalService: false });
  assert.equal(hostOut.decision.kind, 'ask', 'E6 pre 层 ask');
  assert.equal(hostOut.dispatched, false, 'E6 无审批服务 → 降级 deny');
  await post(exec2, hostOut.finalResult, async () => ({}));
  // 数量 → G4 自比连通性：两通道（deny + ask）落盘后，count() 须与读回条数一致
  assert.equal(hook.refusals.count(), readRefusals(root, 'sess-harden').length, 'E6 count() 须与落盘读回条数一致（G4）');
  const latest = readRefusals(root, 'sess-harden', { limit: 1 });
  // 数量 → 身份集合（G1，外部锚 callId）：limit=1 取到的必须是**最近那次**调用（exec2），而非任意一条
  assert.deepEqual(latest.map((r) => r.callId), [exec2.callId],
    'limit=1 须取到最近一次调用（实际: [' + latest.map((r) => r.callId).join(', ') + ']）');
  assert.equal(latest[0].decision.primitive, 'REQUIRE_APPROVAL');
  assert.equal(latest[0].ask.outcome, 'denied-no-approval', '降级补记 outcome（S2 同款语义）');

  // 证据输出
  console.log('[proto-E] P1 六步快照：挂载→DENY 拦截(收据1)→读回一致→ask 降级(收据2 outcome=denied-no-approval)→count=2/limit=1');
  hook.dispose();
});
