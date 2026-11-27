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

// P0-1 工具国标 6 属性描述生成器 + 工具列表同步端点（闭环用例，只增不碰既有测试）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createTools } from '../lib/tools/register.js';
import { createStore } from '../lib/state/store.js';
import { createApi } from '../lib/panel/api.js';
import { buildToolDescriptor, buildToolCatalog, toToolId, engineVersion } from '../lib/aip/tool-descriptor.js';
import { isToolSpec } from '../lib/tools/spec.js';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-aip-'));
const store = createStore(root);
const PKG_VERSION = engineVersion(); // 0.2.1（package.json）
// 缺省默认开：总数一律取 `TOOL_NAMES.length`（**派生，勿写字面量**）——名单 = core + lane + worktree 四件 +
//   lane_dispatch + swarm_report + swarm_cc + handoff_submit / handoff_view / handoff_accept +
//   task_pool + batch_tasks_add + task_update + role_guide。
// 【2026-10-30 G3 B1 删件】`mailbox_send`/`mailbox_read`/`mailbox_ack`/`lane_heartbeat`/`lane_longrun`
//   五名已删（31 → 26，展示位）；本名单与 `test/tools.test.js:58` 的折叠名单**必须逐名一致**。
// logs 缺省关（log_export 不在缺省清单，全开面 = 缺省面 + 1）。断言按新契约更新。
// 【2026-09-15 契约修订】+`lane_dispatch`（派发套件入口，发放一次性 lane 句柄；用户裁决「不写 token 即禁止派发」）。
// 【2026-09-16 P3a control lane 修订】+`batch_control`（最小干预面 pause/resume/abort）⇒ 23 → 24。
// 【2026-09-17 P1 修订】+`handoff_submit` / `handoff_view`（交接两件**常驻注册**；工具是机制、门是策略）⇒ 25 → 26。
// 【R-1/T-10 · 2026-10-09 批 `engine-techdebt-cleanup-r2-20261008`】名单补 `role_guide`（上批 D-1 新增工具）——
//   原名单 29 项**陈旧** ⇒ `DEFAULT_TOOL_COUNT` 派生为 29 而实测 **30** ⇒ 本文件 6 用例红。
//   名单来源 = `lib/tools/register.js:40` 四族合成结果的**实测枚举**（非手抄）。
// 【2026-10-13 G-10 修订 · 批 `g10-fix-20261012` · lane `e4-toolface`】名单补 `handoff_accept`
//   （受限反向声明，常驻注册）⇒ `DEFAULT_TOOL_COUNT` 派生 30 → **31**。
// 【批 `infra-guards` · lane `guard-impl`】名单补 `owns_coverage`（题二覆盖守卫的唯一写面）：
//   与 `test/tools.test.js` 的冻结名单同源同步（同一个「缺省默认开面」的两处列举）。
// 【批 `punky-engine-pure-spec` · W-3 同步】名单补 `suite_selfcheck`（28 → 29）：F-1 宿主内自检工具
//   默认注册 ⇒ 与 `test/tools.test.js` 的冻结名单同源同步（同一个「缺省默认开面」的两处列举）。
const TOOL_NAMES = ['wave_plan', 'batch_phase', 'batch_control', 'batch_status', 'assign_check', 'asset_claim', 'gate_status', 'artifact_types', 'lane_claim', 'lane_release', 'lane_dispatch', 'swarm_report', 'swarm_cc', 'member_set_status', 'member_settle', 'handoff_submit', 'handoff_accept', 'handoff_view', 'lane_worktree_create', 'lane_worktree_merge', 'lane_checkpoint', 'lane_checkpoint_status', 'task_pool', 'batch_tasks_add', 'task_update', 'owns_coverage', 'role_guide', 'taskpack_for', 'suite_selfcheck'];
const DEFAULT_TOOL_COUNT = TOOL_NAMES.length; // 派生（N1-R4-1a +task_pool；R4-1c +batch_tasks_add；R4-2 +task_update；R-1 +role_guide；G-10 +handoff_accept；2026-11-07 G-2 +taskpack_for；infra-guards guard-impl +owns_coverage）

// 注册上下文（enabled 开关两态）
// 【批 `punky-engine-pure-spec` · plan M-17 改写】原此处调 `made.register()`：
//   旧形态下 `register()` 只做装配（宿主符号在 `createTools` 首行就绑上了，靠 vendor 闭包兜住），
//   故无宿主夹具也能拿到注册面。e1 起 `register()` 是「**使用才绑**」的唯一时点 ⇒ 未绑定态
//   **必抛 `HOST_SDK_UNBOUND`**（AC-3），夹具不该为了读 catalog 去触发它。
//   `buildCatalog()` 本就是独立导出面（与注册解耦：引擎要在挂 `/tools`、`/discover` 前读到它）
//   ⇒ 这里直接构建目录，语义与「register() 内的 buildCatalog()」逐字等价（enabled=false 时仍是 no-op）。
function makeCtx(enabled) {
  const registered = [];
  const ctx = { tools: { register: (t) => registered.push(t) }, logger: console };
  const deps = { store, root, config: enabled ? { aip: { enabled: true } } : {} };
  const made = createTools(ctx, deps);
  made.buildCatalog();
  return { ctx, made, registered };
}

test('生成：缺省清单（TOOL_NAMES 28 名）逐一产出 6 属性 JSON（字段齐全/类型正确/toolId 唯一）', () => {
  const { made } = makeCtx(true);
  const catalog = made.catalog;
  assert.ok(catalog, 'enabled=true 时 register() 后 catalog 非空');
  assert.equal(catalog.list().length, DEFAULT_TOOL_COUNT);
  assert.equal(catalog.descriptors.length, DEFAULT_TOOL_COUNT);
  const toolIds = catalog.list().map((d) => d.toolId);
  assert.equal(new Set(toolIds).size, DEFAULT_TOOL_COUNT, 'toolId 全局唯一');
  for (const d of catalog.list()) {
    assert.ok(d && typeof d === 'object');
    for (const k of ['toolId', 'name', 'description', 'version', 'inputParam', 'outputParam']) {
      assert.ok(k in d, '缺 6 属性字段 ' + k + ' @' + d.toolId);
    }
    assert.equal(typeof d.toolId, 'string');
    assert.equal(typeof d.name, 'string');
    assert.equal(typeof d.description, 'string');
    assert.equal(typeof d.version, 'string');
    assert.equal(typeof d.inputParam, 'object');
    assert.equal(typeof d.outputParam, 'object');
    assert.equal(d.inputParam.type, 'object');
    assert.ok(Array.isArray(d.inputParam.required));
  }
});

test('生成：toolId 命名规则 dsh.punky-swarm.<name>（双向可逆）', () => {
  const { made } = makeCtx(true);
  for (const d of made.catalog.list()) {
    assert.equal(d.toolId, toToolId(d.name));
    assert.ok(d.toolId.startsWith('dsh.punky-swarm.'));
    assert.equal(d.toolId.slice('dsh.punky-swarm.'.length), d.name);
    assert.ok(TOOL_NAMES.includes(d.name), '未知工具 ' + d.name);
  }
  assert.deepEqual(made.catalog.list().map((d) => d.name).sort(), [...TOOL_NAMES].sort());
});

test('生成：4 项透传 2 项派生（inputParam 与作者面参数逐项一致 + required 提升）', () => {
  const { made } = makeCtx(true);
  const byName = Object.fromEntries(made.catalog.list().map((d) => [d.name, d]));
  // 派生 1：version 缺省取引擎版本
  for (const d of made.catalog.list()) assert.equal(d.version, PKG_VERSION);
  // 派生 2：toolId（上一用例已验）
  // 透传：name/description 与工具定义一致；inputParam 是 tools 的 `parameters` 经 `toInputParam`
  //   （`lib/aip/tool-descriptor.js` 的**既有 DSL 分支**：per-property `required:true` → 同级 `required:[]`）
  const source = makeCtx(false); // enabled=false 时 tools 数组不受影响，可作对照源
  const srcByName = Object.fromEntries(source.made.tools.map((t) => [t.name, t]));
  // 【批 `punky-engine-pure-spec` · plan M-16 实测修正】原断言拿 `t.parameters` 与 `d.inputParam` 全等，
  //   前提是 `t.parameters` 已由宿主 `defineTool` 归一化（同级 required 数组）。e1 之后 `t.parameters`
  //   是**作者面 DSL**（per-property 旗标）⇒ 两者形态不同，全等必然红（M-16 的「零改动」结论被实测证伪）。
  //   正确判据（强度不降）：`inputParam` 的 `type` 恒 `'object'`、`properties` 与作者面**逐键逐值**一致
  //   （只摘掉 `required` 旗标）、`required` 恰等于作者面标了 `required:true` 的键集（顺序即声明顺序）。
  for (const d of made.catalog.list()) {
    const t = srcByName[d.name];
    assert.equal(d.name, t.name);
    assert.equal(d.description, t.description);
    assert.equal(d.inputParam.type, 'object', '国标 inputParam 必须是 object 节点 @' + d.name);
    assert.ok(Array.isArray(d.inputParam.required), '国标要求 required 恒存在（数组）@' + d.name);
    const authorKeys = Object.keys(t.parameters ?? {});
    const wantRequired = authorKeys.filter((k) => t.parameters[k]?.required === true);
    assert.deepEqual(Object.keys(d.inputParam.properties ?? {}), authorKeys,
      'inputParam.properties 键序必须等于作者面参数键序 @' + d.name);
    assert.deepEqual(d.inputParam.required, wantRequired,
      'inputParam.required 必须等于作者面 required:true 的键集（顺序即声明顺序）@' + d.name);
    for (const k of authorKeys) {
      const { required: _flag, ...rest } = t.parameters[k] ?? {};
      void _flag;
      assert.deepEqual(d.inputParam.properties[k], rest, '属性 `' + k + '` 除 required 旗标外必须逐字透传 @' + d.name);
    }
    // 透传约束抽查：enum 保留 —— B1 后已无 `box` enum 工具（mailbox 三件套已删），
    //   该分支保留为**通用形态守卫**（任何带 `box` 属性的工具出现时才生效），不针对已删工具硬编码。
    if (t.parameters?.box) {
      assert.deepEqual(d.inputParam.properties.box.enum, ['inbox', 'outbox', 'broadcast']);
    }
  }
  // 抽样：wave_plan required=['batchId','tasks']（【2026-09-27 反转】`team` 降为**可选标签** ⇒ 退出 required 数组；
  //       原断言 ['batchId','tasks','team'] 的「P1 起必填」口径已按用户裁决退役，判据面（required 逐字）未删）；
  //       mailbox_read required=['batchId','box']（源码实标 req）—— 【2026-10-30 G3 B1】该工具已删 ⇒ 抽样随之移除
  assert.deepEqual(byName.wave_plan.inputParam.required, ['batchId', 'tasks']);
  assert.equal(byName.wave_plan.inputParam.type, 'object');
  // outputParam 与 output.schema 同构（深比较，键序无关）
  assert.deepEqual(byName.wave_plan.outputParam, srcByName.wave_plan.output.schema);
});

test('生成：toolVersion 可覆盖缺省版本', () => {
  const ctx = { tools: { register: () => {} }, logger: console };
  const made = createTools(ctx, { store, root, config: { aip: { enabled: true, toolVersion: '9.9.9' } } });
  made.buildCatalog();
  for (const d of made.catalog.list()) assert.equal(d.version, '9.9.9');
});

test('开关口径：缺省配置默认开启（catalog 非空）；显式 aip.enabled=false 关闭（catalog null）', () => {
  // 缺省配置（config 无 aip 键）→ readCapability 默认合并 {enabled:true} → 实际默认开启
  const { made } = makeCtx(false);
  assert.ok(made.catalog, '缺省配置必须实际默认开启（catalog 非空）');
  assert.equal(made.catalog.list().length, DEFAULT_TOOL_COUNT);
  // 显式 aip.enabled=false → 关闭，catalog 为 null
  const ctx2 = { tools: { register: () => {} }, logger: console };
  const made2 = createTools(ctx2, { store, root, config: { aip: { enabled: false } } });
  made2.buildCatalog();
  assert.equal(made2.catalog, null);
});

test('行为不变抽查：目录生成不替换/不包装 tools 数组本体；注册面名序 = tools 名序（本批起注册的是适配后定义）', () => {
  const off = makeCtx(false);
  const on = makeCtx(true);
  // ① 生成路径零替换：`buildCatalog()` 不得替换 `tools` 数组本体、也不得改写其元素引用
  const beforeTools = on.made.tools;
  const beforeElems = on.made.tools.slice();
  on.made.buildCatalog();
  assert.equal(on.made.tools, beforeTools, 'tools 数组本体不得被替换（生成器只读遍历）');
  assert.equal(on.made.tools.length, beforeElems.length);
  for (let i = 0; i < beforeElems.length; i++) {
    assert.equal(on.made.tools[i], beforeElems[i], '元素引用必须一致（未被包装/替换）@' + beforeElems[i].name);
  }
  // ② 两态工具名集合与顺序不变（enabled 只影响 catalog 是否构建，不影响 tools 本体）
  assert.deepEqual(on.made.tools.map((t) => t.name), off.made.tools.map((t) => t.name),
    'enabled 两态 tools 名序必须逐字相同');
  assert.equal(on.made.tools.length, DEFAULT_TOOL_COUNT);
  // ③ 【批 `punky-engine-pure-spec` · 语义变更显式登记（plan §S-4 变化 3）】
  //   旧断言「`register()` 注册的正是 tools 数组原对象」在本批**有意失去对象**：注册面现在吃的是
  //   `hostAdapter().adapt(spec)` 产出的宿主 `ToolDefinition`（适配必产新对象，否则就不叫适配）。
  //   spec 侧的等价不变量在此断言：每件 `tools` 元素是**纯 spec**（不持 `validate`、不带编译产物），
  //   即「注册面拿到的东西 = tools 里的原 spec」这一环没有被谁偷改。
  for (const t of on.made.tools) {
    assert.equal(isToolSpec(t), true, 'tools 元素必须是纯 spec @' + t.name);
    assert.equal('validate' in t, false, 'spec 不得自带 validate（由宿主编译时闭进 execute）@' + t.name);
    // 「已是编译后 JSON Schema」的判据必须与 `lib/aip/tool-descriptor.js#toInputParam` 同源：
    //   **顶层 `type === 'object'`**（不能只看「有没有 `type` 键」——`swarm_report` 恰有一个名叫
    //   `type` 的作者面参数，弱判据会误命中）。
    assert.notEqual(t.parameters?.type, 'object', 'spec 的 parameters 不得已是编译后 JSON Schema @' + t.name);
  }
});

// —— 端点层（只读 GET /api/dsh-punky-swarm/tools）——
function apiWithCatalog(catalog) {
  const routes = [];
  const ctx = { webServer: { register: (r) => { routes.push(r); return () => {}; } } };
  const api = createApi(ctx, { store, root, catalog });
  return { routes, api };
}

function invoke(route, url) {
  let status = 0, body = null;
  const res = { writeHead(s) { status = s; }, end(b) { body = JSON.parse(b); } };
  route.handler({ url }, res);
  return { status, body };
}

test('端点：enabled=true 时 /tools 已注册并返回 {count:DEFAULT_TOOL_COUNT, tools} HTTP 200', () => {
  const { made } = makeCtx(true);
  const { routes } = apiWithCatalog(made.catalog);
  const route = routes.find((r) => r.path === '/api/dsh-punky-swarm/tools');
  assert.ok(route, 'enabled=true 时 /tools 路由已注册');
  const r = invoke(route, '/api/dsh-punky-swarm/tools');
  assert.equal(r.status, 200);
  assert.equal(r.body.count, DEFAULT_TOOL_COUNT);
  assert.equal(r.body.tools.length, DEFAULT_TOOL_COUNT);
  assert.ok(typeof r.body.generatedAt === 'string');
  assert.ok(r.body.tools.every((d) => d.toolId && d.inputParam && d.outputParam));
});

test('端点：?name= 过滤返回单工具；未知 name 返回空', () => {
  const { made } = makeCtx(true);
  const { routes } = apiWithCatalog(made.catalog);
  const route = routes.find((r) => r.path === '/api/dsh-punky-swarm/tools');
  const r = invoke(route, '/api/dsh-punky-swarm/tools?name=wave_plan');
  assert.equal(r.status, 200);
  assert.equal(r.body.count, 1);
  assert.equal(r.body.tools[0].toolId, 'dsh.punky-swarm.wave_plan');
  const r2 = invoke(route, '/api/dsh-punky-swarm/tools?name=nope');
  assert.equal(r2.body.count, 0);
  assert.deepEqual(r2.body.tools, []);
});

test('端点：enabled=false（catalog null）时不注册 /tools（路由数不变）', () => {
  const { routes } = apiWithCatalog(null);
  assert.ok(!routes.some((r) => r.path === '/api/dsh-punky-swarm/tools'), 'catalog null 时不得注册 /tools');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm'), '缺路由 /api/dsh-punky-swarm');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/batches'), '缺路由 /api/dsh-punky-swarm/batches');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/sessions'), '缺路由 /api/dsh-punky-swarm/sessions');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/batch'), '缺路由 /api/dsh-punky-swarm/batch');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/mailbox'), '缺路由 /api/dsh-punky-swarm/mailbox');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/locks'), '缺路由 /api/dsh-punky-swarm/locks');
  assert.ok(routes.some((r) => r.path === '/api/dsh-punky-swarm/stream'), '缺路由 /api/dsh-punky-swarm/stream');
  // 无 catalog 参数（createApi 缺省调用形态）同样不注册
  const { routes: r2 } = apiWithCatalog(undefined);
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm'), '缺路由 /api/dsh-punky-swarm');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/batches'), '缺路由 /api/dsh-punky-swarm/batches');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/sessions'), '缺路由 /api/dsh-punky-swarm/sessions');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/batch'), '缺路由 /api/dsh-punky-swarm/batch');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/mailbox'), '缺路由 /api/dsh-punky-swarm/mailbox');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/locks'), '缺路由 /api/dsh-punky-swarm/locks');
  assert.ok(r2.some((r) => r.path === '/api/dsh-punky-swarm/stream'), '缺路由 /api/dsh-punky-swarm/stream');
});

test('目录快照：buildToolCatalog 只读（list 拷贝 / descriptors 冻结 / get 精确命中）', () => {
  const { made } = makeCtx(true);
  const cat = made.catalog;
  const l1 = cat.list();
  l1.push('junk');
  assert.equal(cat.list().length, DEFAULT_TOOL_COUNT, 'list() 返回拷贝，外部修改不影响快照');
  assert.equal(cat.get('wave_plan').toolId, 'dsh.punky-swarm.wave_plan');
  assert.equal(cat.get('nope'), null);
  // 单工具生成器独立可用
  const d = buildToolDescriptor({ name: 'x', description: 'd', parameters: { a: { type: 'string', required: true } }, output: { schema: { type: 'object' } } }, { version: '1.0.0' });
  assert.deepEqual(d.inputParam, { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] });
  assert.equal(d.version, '1.0.0');
  assert.equal(d.toolId, 'dsh.punky-swarm.x');
});
