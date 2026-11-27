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

// ACS 描述生成器：字段集与参考实现 ACPs v2.1.0 acsSchema.json 逐字一致 +
// register 接线 + /agents 端点（闭环用例，只增不碰既有测试）。旧 14+8 兼容映射层已移除。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTools } from '../lib/tools/register.js';
import { createStore } from '../lib/state/store.js';
import { createApi } from '../lib/panel/api.js';
import { DEFAULT_ASSEMBLY } from '../lib/assembly.js';
import { buildSkillDescriptor, buildAgentDescriptor, buildAgentDescriptors, buildAgentCatalog, ACS_OPTIONAL_FIELDS, ACS_SKILL_OPTIONAL_FIELDS, ACS_PROTOCOL_VERSION } from '../lib/aip/agent-descriptor.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-acs-'));
const store = createStore(root);
const fixedEngine = { version: '9.9.9', generatedAt: '2026-08-22T00:00:00.000Z' };
// 发布面期望 aic 集合（**成员关系判据**：逐个在场 + 已移除席位不在场；不用席位数做锚点 —— 用户硬约束）。
//   `doc-manager` 已从发布面移除（批次 punky-dm-engine-20261123），故不在本集合内。
const EXPECTED_AICS = [
  'software-team.plan.coordinator', 'software-team.plan.designer',
  'software-team.exec.coder', 'software-team.exec.tester', 'software-team.exec.reviewer',
  'software-team.audit.supervisor',
];

// 注册上下文（enabled 开关两态；aipExtra 并入 aip 配置，assembly 可选注入 config.assembly）
// 【批 `punky-engine-pure-spec` · plan M-17 改写】`made.register()` → `made.buildCatalog()`：
//   e1 起 `register()` 是「使用才绑」的唯一时点，未绑定态必抛 `HOST_SDK_UNBOUND`（AC-3）；
//   本文件要的是 **agent 目录**（由 `buildCatalog()` 一并构建），与注册无关 ⇒ 直接构建目录。
function makeCtx(enabled, aipExtra = {}, assembly = null) {
  const registered = [];
  const ctx = { tools: { register: (t) => registered.push(t) }, logger: console };
  const config = { aip: { enabled, ...aipExtra }, ...(assembly ? { assembly } : {}) };
  const deps = { store, root, config };
  const made = createTools(ctx, deps);
  made.buildCatalog();
  return { ctx, made, registered };
}

;

;

test('ACS：buildAgentDescriptors 逐席位一份（成员关系），aic 派生唯一', () => {
  const ds = buildAgentDescriptors(DEFAULT_ASSEMBLY, fixedEngine);
  const aics = ds.map((d) => d.aic);
  // 成员关系：期望 aic 逐个在场 + 已从发布面移除的席位不在场（禁数量断言）
  for (const aic of EXPECTED_AICS) assert.ok(aics.includes(aic), '发布面须含 aic：' + aic);
  // 集合恒等（**上界方向**，禁数量断言）：不得出现期望集之外的 aic。
  //   为什么必须有这一条：仅「逐个在场 + 一条具名排除」没有上界 ⇒ 装配多出任何别的席位
  //   （如 archivist）都会全绿（m1-domain F-2 实测）。集合相等用成员关系的反面表达，不用 length。
  for (const aic of aics) {
    assert.ok(EXPECTED_AICS.includes(aic), '发布面不得出现期望集之外的 aic：' + aic);
  }
  assert.equal(aics.includes('software-team.audit.doc-manager'), false,
    '`doc-manager` 已从发布面移除：不得再产出其 aic');
  // aic 全局唯一（自比关系判据，不是固定数量断言）
  assert.equal(new Set(aics).size, aics.length, 'aic 全局唯一');
  assert.equal(aics.some((a) => a.startsWith('punky-preset.')), false, 'punky-preset 团队装配已退役：不得再产出 punky-preset 前缀 aic');
  const coder = ds.find((d) => d.name === 'coder');
  assert.equal(coder.aic, 'software-team.exec.coder');
  assert.deepEqual(coder.skills.map((s) => s.name), ['test-driven-development', 'codebase-design', 'receiving-code-review', 'requesting-code-review'], 'coder 技能集 = software-team 装配声明（逐字）');
});

;

test('目录：buildAgentCatalog 只读快照（list 拷贝 / descriptors 冻结 / generatedAt 固定）', () => {
  const cat = buildAgentCatalog(DEFAULT_ASSEMBLY, fixedEngine);
  assert.equal(cat.generatedAt, '2026-08-22T00:00:00.000Z');
  const listed = cat.list();
  // 成员关系：目录须含全部期望席位（禁数量断言）
  const listedAics = listed.map((d) => d.aic);
  for (const aic of EXPECTED_AICS) assert.ok(listedAics.includes(aic), '目录须含席位：' + aic);
  listed.push('junk');
  assert.equal(cat.list().includes('junk'), false, 'list() 返回拷贝（外部 push 不进内部快照）');
  assert.ok(Object.isFrozen(cat.descriptors));
});

// 【⑧-3 · 2026-11-08 裁决甲】目录接口与 `buildToolCatalog` 对齐：补 `get(name)`。
//   此前工具目录能按名取、席位目录只能全量列，调用方被迫各自 `find`（同一语义两套写法）。
test('目录：buildAgentCatalog.get(name) 与 buildToolCatalog 同形（命中 → 描述符 / 未命中 → null）', () => {
  const cat = buildAgentCatalog(DEFAULT_ASSEMBLY, fixedEngine);
  const first = cat.list()[0];
  const hit = cat.get(first.name);
  assert.equal(hit?.name, first.name, 'get(name) 须命中同名描述符');
  assert.deepEqual(hit, first, '取回的必须是同一份描述符（不是投影副本）');
  assert.equal(cat.get('no-such-seat'), null, '未命中返回 null（与工具目录同形）');
});

// —— 接线层（register.js）——
;

test('接线：装配可注入（config.assembly 覆盖默认装配；aip.team 选装配团队）', () => {
  const custom = { team: 'custom', layers: { exec: { roles: ['coder'], skills: { coder: ['dev-coder'] } } } };
  const { made } = makeCtx(true, { team: 'custom' }, custom);
  const list = made.agentCatalog.list();
  assert.deepEqual(list.map((a) => a.aic), ['custom.exec.coder'], '自定义装配的角色身份集合（期望=测试自造的 custom.layers.exec.roles=[\'coder\'] 派生）');
  assert.equal(list[0].aic, 'custom.exec.coder');
  assert.equal(list[0].name, 'coder');
  // 未注入 assembly 时回退 DEFAULT_ASSEMBLY（team 键仅影响 resolveAssembly 分支）
  const { made: made2 } = makeCtx(true);
  const fallbackAics = made2.agentCatalog.list().map((a) => a.aic);
  for (const aic of EXPECTED_AICS) assert.ok(fallbackAics.includes(aic), '缺省回退 DEFAULT_ASSEMBLY 须含席位：' + aic);
});

test('接线：aip.enabled=false 时 agentCatalog 为 null、零生成', () => {
  const { made } = makeCtx(false);
  assert.equal(made.agentCatalog, null);
  const ctx2 = { tools: { register: () => {} }, logger: console };
  const made2 = createTools(ctx2, { store, root, config: { aip: { enabled: false } } });
  made2.buildCatalog();  // 【plan M-17】同上：`buildCatalog()` 替代 `register()`（未绑定态 register 必抛）
  assert.equal(made2.agentCatalog, null);
});

// —— 端点层（只读 GET /api/dsh-punky-swarm/agents）——
function apiWithAgentCatalog(agentCatalog) {
  const routes = [];
  const ctx = { webServer: { register: (r) => { routes.push(r); return () => {}; } } };
  const api = createApi(ctx, { store, root, agentCatalog });
  return { routes, api };
}

function invoke(route, url) {
  let status = 0, body = null;
  const res = { writeHead(s) { status = s; }, end(b) { body = JSON.parse(b); } };
  route.handler({ url }, res);
  return { status, body };
}

;

test('端点：enabled=false（agentCatalog null/缺省）时不注册 /agents（既有 7 路由契约保持）', () => {
  const { routes } = apiWithAgentCatalog(null);
  assert.ok(!routes.some((r) => r.path === '/api/dsh-punky-swarm/agents'), 'agentCatalog null 时不得注册 /agents');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm'), '缺路由 /api/dsh-punky-swarm');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/batches'), '缺路由 /api/dsh-punky-swarm/batches');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/sessions'), '缺路由 /api/dsh-punky-swarm/sessions');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/batch'), '缺路由 /api/dsh-punky-swarm/batch');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/mailbox'), '缺路由 /api/dsh-punky-swarm/mailbox');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/locks'), '缺路由 /api/dsh-punky-swarm/locks');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/stream'), '缺路由 /api/dsh-punky-swarm/stream');
  const { routes: r2 } = apiWithAgentCatalog(undefined);
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm'), '缺路由 /api/dsh-punky-swarm');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/batches'), '缺路由 /api/dsh-punky-swarm/batches');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/sessions'), '缺路由 /api/dsh-punky-swarm/sessions');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/batch'), '缺路由 /api/dsh-punky-swarm/batch');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/mailbox'), '缺路由 /api/dsh-punky-swarm/mailbox');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/locks'), '缺路由 /api/dsh-punky-swarm/locks');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/stream'), '缺路由 /api/dsh-punky-swarm/stream');
});
