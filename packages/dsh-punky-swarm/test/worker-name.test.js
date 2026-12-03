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

// test/worker-name.test.js —— 成员名 = `<lane>-<批 hash4>`（宿主 `startActivation` 顶层 `name`）。
//
// 病灶：宿主只把 `{provider, delivery, childId, name}` 取顶层、其余收进 `request`
//   （`lib/provider-dsh/agent.js` 的头注释与 `startActivation` 注解段），而适配层此前**从不传 `name`**
//   ⇒ 宿主按 `NameRegistry.reserve()` 的缺省分支命名 `agent-<最小空闲序数>` ⇒ `list_agents` 只能看到 `agent-N`。
//   本文件钉的是「派生单点 + 两步贯通 + 撞名不致命」四件事，**不**钉宿主是否真按该名装配（需重载宿主，见 C-5）。
//
// 三例（形态 / 跨批不同 / 跨 lane 不同）+ 两例（spec 携带 / 撞名降级）。
// 资产比例读数会随本件变动，但 `asset-ratio.mjs` 明确「不设阈值、不阻断」（docs/criteria-ledger.md:87）
// ⇒ 不得据此判红/判绿（本文件不是判据）。
//
// 跑法（`test/*.test.js` 由 `npm test` 的 `tests` 段自动收集，无独立入口）：
//   node --import ./test/helpers/isolated-home.preload.mjs --test test/worker-name.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildStartRequest } from '../lib/engine/dispatch.js';
import { createAgentPort } from '../lib/provider-dsh/agent.js';

const B = 'punky-arch-debt-20261203';
const H = createHash('sha256').update(B).digest('hex').slice(0, 4); // '1346'

test('N-1 形态：= <lane>-<sha256(batchId)[0,4)> 且匹配宿主闭集、≠ lead、≤32', () => {
  const r = buildStartRequest({ batchId: B, lane: 'e1-debt', parent: {}, prompt: 'x' });
  assert.equal(r.name, 'e1-debt-' + H);
  assert.match(r.name, /^[a-z][a-z0-9-]{0,31}$/);
  assert.notEqual(r.name, 'lead');
  assert.ok(r.name.length <= 32);
  // label 未动（反解独立于 name）
  assert.equal(r.label, 'punky-swarm:' + B + ':e1-debt');
});

test('N-2 跨批不同：同 lane 换 batchId ⇒ name 不同；同 (batch,lane) 幂等', () => {
  const at = (b) => buildStartRequest({ batchId: b, lane: 'e1-debt', parent: {}, prompt: 'x' }).name;
  assert.notEqual(at(B), at('punky-debt-fix-20261202'));
  assert.equal(at(B), at(B));
});

test('N-3 跨 lane 不同', () => {
  const at = (l) => buildStartRequest({ batchId: B, lane: l, parent: {}, prompt: 'x' }).name;
  assert.notEqual(at('e1-debt'), at('e2-arch'));
});

test('N-4 归一化：超长/非法字符/lane 非字母开头 ⇒ 仍合法且 ≤32', () => {
  for (const lane of ['x'.repeat(40) + '!@#', '1-lane', 'E1_Delete.Weird!!', '']) {
    const { name } = buildStartRequest({ batchId: B, lane, parent: {}, prompt: 'x' });
    assert.match(name, /^[a-z][a-z0-9-]{0,31}$/, 'lane=' + JSON.stringify(lane) + ' name=' + name);
    assert.ok(name.length <= 32);
  }
});

test('N-5 activation spec 顶层带 name（agent.js 两处 spec 各带一份），且不产生 spec.request', async () => {
  let spec = null;
  const port = createAgentPort(
    { subagents: { capabilities: {}, startActivation: async (s) => { spec = s; return { id: 'w1' }; } } },
    { presetFor: () => 'p1' },
  );
  const out = await port.spawn({ provider: 'spawn', label: 'l', name: 'e1-debt-1346', prompt: 'x', parent: {} });
  assert.equal(out.form, 'activation');
  assert.equal(spec.name, 'e1-debt-1346');
  assert.equal(spec.request, undefined, '顶层 name 不得把 spec 变回嵌套形态');
});

test('N-6 撞名 fail-open：宿主报 DUPLICATE ⇒ 剥 name 重试一次且成功（成员回落到默认名）', async () => {
  const specs = [];
  const warns = [];
  // ⚠ 断言口径未降级：`logger` 必须挂在 **ctx** 上 —— 实测端口从 `ctx?.logger?.warn` 取通道
  //   （`lib/provider-dsh/agent.js` 的 catch 块），挂在 `opts` 上收不到任何 warn。
  const port = createAgentPort(
    {
      logger: { warn: (m) => warns.push(m) },
      subagents: {
        capabilities: {},
        startActivation: async (s) => {
          specs.push(s);
          if (s.name !== undefined) throw new Error('agent name ' + JSON.stringify(s.name) + ' is already used by another subagent you created; choose another name');
          return { id: 'w2' };
        },
      },
    },
    { presetFor: () => 'p1' },
  );
  const out = await port.spawn({ provider: 'spawn', label: 'l', name: 'e1-debt-1346', prompt: 'x', parent: {} });
  assert.equal(specs.length, 2, '必须恰重试一次');
  assert.equal('name' in specs[1], false, '第二次必须不带 name');
  assert.equal(out.form, 'activation');
  assert.ok(warns.length >= 1, '必须留痕（禁静默兜底）');
});
