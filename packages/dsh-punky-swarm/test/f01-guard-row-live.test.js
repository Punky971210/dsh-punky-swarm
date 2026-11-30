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

// test/f01-guard-row-live.test.js —— **F-01 护栏活体冒烟探针**（解耦蓝图 v2 §5.3 / §7 的欠账项）
// ─────────────────────────────────────────────────────────────────────────────
// 为什么本件存在（问题陈述，勿删）：
//   蓝图 §5.3 明写「F-01/F-02 两个探针须在 P1/P3 开工前先落地，**不能边拆边补**」，并把它列为 P1
//   （护栏拆为独立子插件行）的前置条件。但 `a44ef18` 已把护栏拆完，F-01 从未落地 ⇒ 那次拆分的验收
//   **缺独立证据**，只有「代码看起来拆干净了」。
//
//   现有 `governance-wiring.test.js` 等 9 个文件的断言虽然密集（70 处 `tools/pre-execute`），但它们
//   **全部直调 `installGovernanceHook`**（`lib/guard/wiring.js`），**绕过行入口**
//   `lib/guard/index.js#apply` → `corePort('guard').mount()` 这条真实装配链。本件补的正是这一段：
//   「**加行（apply）之后，host 总线上的 pre-execute 是否真的到达、且真的能拦**」。
//
// 与蓝图原文的对应关系（**如实标注口径差**）：
//   蓝图写的判据是「加行**重启后**须在**真实会话**看到 `tools/pre-execute` 到达」——那是**活体**面，
//   离线不可自动化。本件给出的是它的**离线等价形态**：隔离 fake ctx + 真实行入口 apply + 真实发事件，
//   逐级断言「端口登记 → mount 装钩 → 事件到达 → 决策生效 → 收据落盘」。
//   ⇒ **活体面的那一次人工验证仍属未做**，不得以本件冒充（见文件末尾「未覆盖」段）。
//
// 四态纪律：每条用例正文首行写明失败条件；不设 skip（本件无并行窗口依赖）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { apply as guardRowApply } from '../lib/guard/index.js';
import { corePort, hasCorePort } from '../lib/core-ports.js';
import { fakeCtx } from './helpers/gate-fixture.mjs';

/** 1 条 hard 规则：bash 的 cmd 含 `rm -rf` ⇒ DENY。 */
const DENY_CFG = {
  governance: {
    hook: {
      enabled: true,
      // 【写路径护栏独立开关 · 批 punky-writegate-config-20261130 · **判据 B**】
      //   F-01b 断言 `handle.installed === true`（语义 = 写路径三事件真挂上了）。缺省关 ⇒ 如实 `false` ⇒ 红。
      //   本件测的是**规则拦截链**（apply → mount → pre-execute 到达 → 拦下），不是写路径开关本身，
      //   故夹具**显式打开**开关保住原语义：`installed:true` 仍由真实装配产出，而非改断言蒙过。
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

/** 最小 ToolExecution 形态（与 governance-wiring.test.js 同构）。 */
function execOf(name, args) {
  return { name, arguments: args, callId: 'f01-call-' + name, agent: { session: { id: 'sess-f01' } } };
}

const tmpRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), 'guard-row-f01-'));

// ═══════════════════════════════════════════════════════════════════════════════
// F-01a 行入口装配：登记 `guard` 端口 ＋「先摘后登」幂等
// ═══════════════════════════════════════════════════════════════════════════════
test('F-01a 护栏行 apply 登记 guard 端口；二次 apply 走「先摘后登」不抛 DUPLICATE_CORE_PORT', () => {
  // 失败条件：apply 后 `hasCorePort('guard')` 为 false / 二次 apply 抛重复登记 / 端口实例未被替换
  const ctxA = fakeCtx();
  const disposeA = guardRowApply(ctxA);
  assert.equal(hasCorePort('guard'), true, 'apply 后 guard 端口须已登记（core 消费它的前提）');
  const portA = corePort('guard');

  // 二次 apply（热重载 / 多夹具场景）：须「先摘后登」，否则 registerCorePort 抛 DUPLICATE_CORE_PORT
  const ctxB = fakeCtx();
  const disposeB = guardRowApply(ctxB);
  assert.equal(hasCorePort('guard'), true, '二次 apply 后端口仍须在册');
  assert.notEqual(corePort('guard'), portA, '二次 apply 须换成新实现（旧的已被摘除）');

  // 卸载：后登记者先摘 ⇒ 端口消失；旧 disposer 再跑不得误摘别人的端口（幂等）
  disposeB();
  assert.equal(hasCorePort('guard'), false, 'disposeB 后端口须已摘除');
  disposeA();
  assert.equal(hasCorePort('guard'), false, '旧 disposer 重复摘除须幂等（不得抛）');
});

// ═══════════════════════════════════════════════════════════════════════════════
// F-01b 活体冒烟（离线等价）：行装配 → mount → pre-execute **真实到达**并拦下
// ═══════════════════════════════════════════════════════════════════════════════
test('F-01b 行装配全链：mount 后 tools/pre-execute 真实到达，越界命令被拦且落收据，正常命令放行', async () => {
  // 失败条件：mount 未 installed / 总线无 pre-execute 监听 / 越界命令返回 allow / 收据未落 / 正常命令被误拦
  const ctx = fakeCtx();
  const root = tmpRoot();
  const dispose = guardRowApply(ctx);
  try {
    const handle = corePort('guard').mount({ store: null, root, config: DENY_CFG });
    assert.equal(handle.installed, true, 'mount 须真装上（inert 手柄意味着护栏面整个缺席）');

    const pre = ctx.listeners.get('tools/pre-execute');
    assert.ok(pre, '行装配 + mount 后，宿主总线上须有 tools/pre-execute 监听（这正是蓝图 F-01 的「到达」）');

    // ① 越界命令：真实发一次事件，看决策
    const denied = await pre(execOf('bash', { cmd: 'rm -rf /tmp/f01' }), async () => ({ kind: 'allow' }));
    assert.notEqual(denied.kind, 'allow', 'cmd 命中 rm -rf ⇒ 不得放行（护栏零拦截 = 装配失败）');
    assert.equal(handle.refusals.count(), 1, '被拦须落 1 条收据（可审计性）');

    // ② 对照：正常命令须放行 —— 证明上面不是「恒拦」
    let nextCalled = 0;
    const allowed = await pre(execOf('bash', { cmd: 'ls -la' }), async () => { nextCalled++; return { kind: 'allow' }; });
    assert.equal(allowed.kind, 'allow', '正常命令须放行');
    assert.equal(nextCalled, 1, '放行分支须真的调用 next()（不是自造 allow）');
    assert.equal(handle.refusals.count(), 1, '放行不得增加收据数');

    handle.dispose();
    assert.equal(ctx.listeners.has('tools/pre-execute'), false, 'handle.dispose 后总线监听须移除');
  } finally {
    dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// F-01c 负判据：只 apply 不 mount ⇒ **零 listener**（mount 是必要步骤，不是装饰）
// ═══════════════════════════════════════════════════════════════════════════════
test('F-01c 负判据：仅 apply 未 mount ⇒ 总线零 pre-execute 监听（无静默假装）', () => {
  // 失败条件：不 mount 也能在总线上看到监听（那说明 apply 自己偷偷装了，与契约「mount 才装」不符）
  const ctx = fakeCtx();
  const dispose = guardRowApply(ctx);
  try {
    assert.equal(ctx.listeners.has('tools/pre-execute'), false, 'apply 只登记端口，不得自行装钩');
    assert.equal(hasCorePort('guard'), true, '但端口必须在册（core 要靠它取装配入口）');
  } finally {
    dispose();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// **未覆盖（如实登记，勿把本件当活体已验）**
//   · 真实宿主会话里的一次 `tools/pre-execute` 到达（需重启 + 真实 agent 调一次工具看收据）——
//     本件只给离线等价形态；该人工验证仍属未做，登记为 followup `F-01-live`。
//   · `hooks` 端口的 `registerConsumer` 分支（`guard/index.js` ② 处）：本件不登记 hooks 端口，
//     该分支在 apply 时走 `hasCorePort('hooks') === false` 的早退路 ⇒ 未被执行。
//     它由 `governance-bridge.test.js` / `w7e-remount-surface.test.js` 在引擎侧覆盖。
// ─────────────────────────────────────────────────────────────────────────────
