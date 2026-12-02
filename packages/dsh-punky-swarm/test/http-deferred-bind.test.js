/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/

// test/http-deferred-bind.test.js —— **S-执行层**：HTTP 面延迟绑定（方案 A）的行为判据。
//
// 判据源：`plan/http-deferred-bind.md`（AC-1..AC-8）。本件覆盖可在**单进程替身床**上判定的全部条目：
//   · AC-1 装配发生（`/mcp` 注册恰 1 次 + `[mcp] data plane mounted` 锚点恰 1 次）——**宿主 restart 侧**由
//     verdict 的 needHuman 行承担（约束 4：禁重启当前桌面端宿主）；
//   · AC-2 可达性（非网关假阳性）：路由表里有 `/mcp`，并**直接驱动**该路由的 handler 走
//     `initialize` → `tools/list` → `tools/call`，判据是**协议回包**（不是 HTTP 状态码）；
//   · AC-3 headless 不 pending、不报错、**零路由挂载**；
//   · AC-4 服务消失→再出现一个来回：`/mcp` 注册 2 次、无 `duplicate exact route`、第二次装配前第一次的
//     disposer 已被调用（事件序断言）＋**判别力自证**（同一判据对「双挂日志 / 乱序日志」必红）。
//   【未覆盖 · 已标注缺口（**不进**「已覆盖」口径）】
//   · AC-6 引擎侧幂等（连续两次 `internal/service` 只装配一次）——判据位在
//     `lib/index.js#bindHttpSurfaceDeferred` 的 `mounted` 守卫，**驱动它必须跑 `apply()`**；本环境无宿主 SDK
//     （`@deepseek-ai/dsh-tools` 未装 ⇒ `apply()` 抛 `HOST_SDK_UNBOUND`）⇒ 未覆盖。
//     缺口编号 **GAP-B-01**。预置保留（零使用是已知事实，不是遗漏）：`apply` 导入、`mkCtx` / `serviceEvent` /
//     `serviceAppear` / `serviceGone` 三个引擎级投递替身。
//   · AC-7 topic 接线 —— **缺口 GAP-B-02 已关闭（真退役，批 `punky-topic-migrate-20261202`）**：
//     原缺口 = 「延迟装配后需由 `lib/index.js#syncHttpSurfaceConsumers` 补接 `attachTopic('swarm.')`，
//     而驱动它必须跑 `apply()`」。该批把 topic 装配整块扶正到面板行（`lib/panel/topic-assembly.js`），
//     接线改在 hub 的**唯一出生点** `lib/panel/surface.js#build` 内经 `setHub` 完成 ⇒ 与 hub 同生共死，
//     天然覆盖「延迟装配 / 重挂 / 热更」三条路径，引擎行补接分支整段删除 ⇒ 「补接漏了即静默丢线」的
//     缺陷面不再存在，缺口消失。
//     替代判据（本件不再覆盖该面，改由下列两件承担）：`test/topic-attach.test.js` M1-A1/A2/A3
//     （装配级链路 / 零接线 / 退订对称）+ `test/stream.test.js` S7/S8（attach 语义：前缀隔离 / 双解析 / 退订幂等）。
//     预置件处置：`emitTopic` 导入随缺口关闭**删除**（零使用，登记为真退役）；`fakeSseRes` 替身保留为
//     未使用预备件（既有件、非本批引入、不属判据面 ⇒ 不删，避免越界改动）。
//   · AC-8 能力读数：纯函数面（AC-8a）已覆盖；「装配 / 释放两次刷新的**留痕**」面属 `apply()` 段 ⇒ GAP-B-01。
//
// ── 覆盖分档（2026-11-29 补体收口；此前本件 194 行只有 AC-8a 一条纯函数用例）──────────────────
//   【已补体 · **装配体级**（`lib/panel/surface.js#createPanelSurfaceBuilder`）】
//   `createPanelSurfaceBuilder(ctx)` 就是 `lib/panel/index.js#apply` 登记进 `panelSurface` 端口的那**同一个**
//   函数（core 侧只在 `bindHttpSurfaceDeferred#mount` 里 `build(deps)`）⇒ `/mcp` 唯一注册点、聚合释放序、
//   adopt-or-install 三条判据在此床上如实可判：
//   · AC-1 装配发生（`/mcp` 注册恰 1 次 + `[mcp] data plane mounted` 锚点恰 1 次、零 warn）；
//   · AC-1b 单一持有 / 装配体**不是**幂等边界（连续两次 build 不 dispose：`/mcp` 走 adopt 不重注册，
//     但 `/api` 会顶到 `duplicate exact route`）⇒ 「连续两次只装配一次」必须由 core 的 `mounted` 守卫保证
//     （= AC-6 / GAP-B-01 的存在理由）；
//   · AC-2 可达性（非网关假阳性）：路由表里有 `MCP_PATH`，并**直接驱动**该路由 handler 走
//     `initialize` → `tools/list` → `tools/call`，判据是**协议回包**（不是 HTTP 状态码）；
//   · AC-3 headless 不 pending、不报错、零路由挂载；
//   · AC-4 消失→再出现一个来回 + 判别力自证。
//   端口面按 `lib/core-ports.js` 头注释的明文允许方式显式登记（原文：「单测夹具可显式
//   `registerCorePort(name, 假实现)`」），不复制任何生产实现。
//
// 床的形状（为什么不复用 `test/mcp-data-plane.test.js` 的真 ToolRuntime 床）：
//   该条测的是**协议面**本身（已由 S4 验收层覆盖）；本件测的是**装配时序与持有权**，
//   故工具面用「常驻 7 件的 get 替身 + 批式 execute 替身」，`webServer` 用带
//   **同实例重复注册即抛**（复刻宿主 `webserver: duplicate exact route`）的计数替身。
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
// 【L1 拆分后】`apply` 语义升级为「宿主真实装配形态」= engine 行 → panel 行两行齐备（见 helper 头注）：
//   只 apply engine 行拿不到 `/api` 与 `/mcp`（core 按契约 §S-2.4 步骤 1 fail-loud）。
//   ⚠ 本环境**不可执行**（宿主 SDK 未装 ⇒ HOST_SDK_UNBOUND）⇒ 为 GAP-B-01 预置保留（GAP-B-02 已关闭）。
import { applyEngineAndPanel as apply } from './helpers/panel-row.mjs';
import { MCP_PATH } from '../lib/panel/mcp/data-plane-server.js';
import { refreshFaceReading } from '../lib/host-face-reading.js';
import { createPanelSurfaceBuilder } from '../lib/panel/surface.js';
import { hasCorePort, registerCorePort } from '../lib/core-ports.js';
import { assemblyCtx, tempRoot } from './helpers/gate-fixture.mjs';

// ── 冻结基准（不派生：本件是判据主体，禁从 `RESIDENT_TOOL_NAMES` 反推期望）────────────────
const EXPECTED_RESIDENT = Object.freeze([
  'batch_status', 'handoff_view', 'task_pool', 'taskpack_for', 'role_guide',
  'handoff_submit', 'handoff_accept',
]);

// ── 床：webServer 替身（**同实例**重复注册即抛，复刻宿主 `duplicate exact route`）────────────
function webServerRecord() {
  const events = []; // {type:'register'|'dispose', path} —— 保序，供「先 dispose 再重挂」判据
  const make = () => {
    const seen = new Set();
    const routes = [];
    const server = {
      routes,
      register(route) {
        const key = String(route?.method ?? 'GET') + '|' + String(route?.kind ?? 'exact') + '|' + String(route?.path);
        if (seen.has(key)) throw new Error('webserver: duplicate exact route "' + String(route?.path) + '"');
        seen.add(key);
        routes.push(route);
        events.push({ type: 'register', path: route.path });
        return () => { seen.delete(key); events.push({ type: 'dispose', path: route.path }); };
      },
    };
    return server;
  };
  const count = (type, routePath) => events.filter((e) => e.type === type && (routePath === undefined || e.path === routePath)).length;
  const indexOfNth = (type, routePath, n) => {
    let seen = 0;
    for (let i = 0; i < events.length; i += 1) {
      if (events[i].type !== type || events[i].path !== routePath) continue;
      seen += 1;
      if (seen === n) return i;
    }
    return -1;
  };
  return { events, make, count, indexOfNth };
}

/** 工具面替身：`get` 只认常驻 7 件（`tools/list` 的求交基准）；`execute` 走**批式**契约并记名。 */
function toolsStub(invocations = []) {
  return {
    register: () => () => {},
    get: (name) => (EXPECTED_RESIDENT.includes(name)
      ? { name, description: 'stub:' + name, parameters: { type: 'object', properties: {} } }
      : null),
    execute: async (batch) => {
      const call = batch?.calls?.[0] ?? {};
      invocations.push(call.name);
      return { results: [{ callId: call.id, result: { content: [{ type: 'text', text: 'ok:' + call.name }], isError: false } }] };
    },
  };
}

/** 装配 ctx：`assemblyCtx()`（tools / subagents / on / logger 收集器，**无 webServer** = headless 起点）。 */
function mkCtx({ tools, rtWriteLog } = {}) {
  const ctx = assemblyCtx();
  if (tools) ctx.tools = tools;
  else ctx.tools = toolsStub();
  if (rtWriteLog) ctx.rtWriteLog = rtWriteLog;
  return ctx;
}

/** 驱动宿主 `internal/service`（监听器实收 `(name, value)`——宿主 `dispatch` 先 shift 掉 self 与事件名）。 */
function serviceEvent(ctx, value) {
  for (const fn of [...(ctx.listeners.get('internal/service') ?? [])]) fn('webServer', value);
}

/** 服务出现：装配替身 server 并投一条 `internal/service` 事件。 */
function serviceAppear(ctx, record) {
  const server = record.make();
  ctx.webServer = server;
  serviceEvent(ctx, server);
  return server;
}

/** 服务消失：摘掉 `webServer` 后投一条 `value === undefined` 的事件（注销路径先 delete 再 notify）。 */
function serviceGone(ctx) {
  delete ctx.webServer;
  serviceEvent(ctx, undefined);
}

// ── MCP 协议面驱动（真实 handler，假 req/res 走同一 readDataPlaneRequestBody/sendJson 路径）────────
function reqOf(body) {
  const stream = Readable.from([Buffer.from(body, 'utf8')]);
  stream.method = 'POST';
  stream.socket = { remoteAddress: '127.0.0.1' };
  // 【Leader L-2 · 2026-11-10】补真实请求头：HTTP/1.1 的 `Host` 是强制头（RFC 9110 §7.2），
  //   `content-type: application/json` 是 MCP over HTTP 的媒体类型要求。缺头的假 req 属**桩失真**：
  //   QA-01 在 `createMcpHandler` 首段加了来源可信判据（`isTrustedConfigRequest` 要求 Host 可解析），
  //   缺头会被正确拒为 `-32600 untrusted origin`，从而误伤本文件的 `initialize` 断言。
  //   补头**不是放宽断言**：本文件零行 assert 改动；补头后的请求仍受 `sec-fetch-site`/`Origin` 判据约束。
  stream.headers = { host: '127.0.0.1:3918', 'content-type': 'application/json' };
  return stream;
}
function resOf() {
  return {
    statusCode: 0, headers: {}, chunks: [], body: undefined,
    setHeader(k, v) { this.headers[k] = v; },
    writeHead(status, headers) { this.statusCode = status; if (headers) Object.assign(this.headers, headers); return this; },
    end(s) { if (s !== undefined) { this.chunks.push(String(s)); this.body = this.chunks.join(''); } },
  };
}
async function rpc(handler, frame) {
  const res = resOf();
  await handler(reqOf(JSON.stringify(frame)), res);
  return { statusCode: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
}

/** 假 SSE res（hub.subscribe 需要 writeHead/flushHeaders/write/end/on）。 */
function fakeSseRes() {
  const frames = [];
  return {
    frames,
    destroyed: false,
    writableEnded: false,
    writeHead() {},
    flushHeaders() {},
    write(chunk) { frames.push(String(chunk)); return true; },
    end() { this.writableEnded = true; },
    on() {},
  };
}

const infoText = (ctx) => ctx.calls.info.join('\n');
const countMatches = (text, re) => (text.match(re) ?? []).length;

// ── 装配体级床（本批新增；本件 4 条 AC 的判据全落在这里）──────────────────────────────────────
/**
 * 造装配体级床：显式登记装配体消费的三个 core 端口（登记方式见 `lib/core-ports.js` 头注释的明文允许项），
 * 返回 `{ calls, rec, appear, build }`。**不跑 `apply()`**（本环境无宿主 SDK，见头注 GAP-B-01）。
 */
const PANEL_PORTS = { store: { read: () => null, project: () => null }, presets: { list: () => [] }, config: { read: () => ({}) } };
function ensurePanelPorts() {
  for (const [name, impl] of Object.entries(PANEL_PORTS)) {
    if (!hasCorePort(name)) registerCorePort(name, impl);
  }
}
function panelBedOf() {
  ensurePanelPorts();
  const calls = { info: [], warn: [], error: [], debug: [] };
  const logger = {
    info: (...a) => calls.info.push(a.join(' ')),
    warn: (...a) => calls.warn.push(a.join(' ')),
    error: (...a) => calls.error.push(a.join(' ')),
    debug: (...a) => calls.debug.push(a.join(' ')),
  };
  const invocations = [];
  const ctx = { logger, calls, tools: toolsStub(invocations) };
  const deps = {
    root: tempRoot('punky-deferred-'),
    catalog: null, agentCatalog: null, agentDescriptors: [], aipFormat: null,
    getWatchInstalledCfg: () => null,
    getGovernanceInstalledCfg: () => null,
  };
  const build = createPanelSurfaceBuilder(ctx);
  const rec = webServerRecord();
  return {
    ctx, calls, invocations, rec, build: () => build(deps),
    /** 宿主服务出现：把带「重复注册即抛」语义的计数替身挂到 ctx.webServer。 */
    appear() { ctx.webServer = rec.make(); return ctx.webServer; },
  };
}

// ══ AC-1（装配发生：`/mcp` 注册恰 1 次 + 挂载锚点恰 1 次）════════════════════════════════════
test('AC-1 装配发生（装配体级）：webServer 在场 ⇒ `/mcp` 注册恰 1 次、`[mcp] data plane mounted` 锚点恰 1 次、零 warn', () => {
  const bed = panelBedOf();
  bed.appear();
  const surface = bed.build();
  const mcpRegisters = bed.rec.count('register', MCP_PATH);
  // 两向拆开（禁单侧「恰 1」含糊）：存在性 + 上界，失败时各自点名。
  assert.ok(mcpRegisters >= 1, 'AC-1 存在性：`/mcp` 必须在装配时被注册一次（实际 ' + mcpRegisters + ' 次）');
  assert.ok(mcpRegisters <= 1, 'AC-1 上界：`/mcp` 不得重复注册（宿主会抛 duplicate exact route；实际 ' + mcpRegisters + ' 次）');
  const anchors = countMatches(infoText(bed.ctx), /\[mcp\] data plane mounted at \/mcp/g);
  assert.ok(anchors >= 1, 'AC-1 存在性：`[mcp] data plane mounted` 装配锚点必须在场（实际 ' + anchors + ' 条）');
  assert.ok(anchors <= 1, 'AC-1 上界：装配锚点不得重复（重复 = 装了两次；实际 ' + anchors + ' 条）');
  assert.deepEqual(bed.calls.warn, [], 'AC-1：正常装配面零 warn（任何 warn 都说明本次装配有问题）');
  surface.dispose();
});

// ══ AC-1b 单一持有 / 装配体不是幂等边界 ═══════════════════════════════════════════════════════
test('AC-1b 单一持有：同实例二次装配 `/mcp` 走 adopt 不重注册；`/api` 顶到 duplicate route（幂等边界属 core 的 mounted 守卫）', () => {
  const bed = panelBedOf();
  bed.appear();
  const first = bed.build();
  assert.ok(bed.rec.count('register', MCP_PATH) <= 1, 'AC-1b：首次装配后 `/mcp` 注册数不得超 1');
  // 二次 build 不 dispose：`/mcp` 由 adopt 接管（不重注册），`/api` 撞宿主同名路由 ⇒ 抛。
  // 这条**不是**「要求它抛」，而是把「装配体自身不幂等」钉成事实：AC-6 的幂等必须由 core 保证（GAP-B-01）。
  assert.throws(() => bed.build(), /duplicate exact route "\/api\//,
    'AC-1b：装配体不是幂等边界——二次装配（未释放）须在 `/api` 上如实撞宿主 duplicate route，'
    + '从而暴露「幂等只能由 core 的 mounted 守卫提供」这一契约');
  assert.ok(bed.rec.count('register', MCP_PATH) <= 1, 'AC-1b：即便二次 build 抛错，`/mcp` 也不得被重注册（adopt 生效）');
  first.dispose();
});

// ══ AC-3 headless（无 webServer）════════════════════════════════════════════════════════════
test('AC-3 headless：无 webServer ⇒ 零路由挂载、不抛、`/mcp` 入口 A 未挂载须 warn 指名（不得假装已装）', () => {
  const bed = panelBedOf(); // 刻意不 appear（= headless 起点）
  const surface = bed.build();
  assert.deepEqual(bed.rec.events, [], 'AC-3：无 webServer ⇒ 三面（/api、/mcp、/.well-known/aip）零注册');
  assert.equal(countMatches(infoText(bed.ctx), /data plane mounted/g), 0,
    'AC-3：未挂载时**不得**出现 `data plane mounted` 锚点（否则是「假装已装」）');
  assert.ok(bed.calls.warn.some((m) => /\/mcp 入口 A 未挂载/.test(m)),
    'AC-3：`/mcp` 未挂载必须留 warn 并指名「入口 A」（禁静默）；实际 warn = ' + JSON.stringify(bed.calls.warn));
  surface.dispose();
});

// ══ AC-2 可达性（非网关假阳性）════════════════════════════════════════════════════════════════
test('AC-2 可达性：直接驱动 `MCP_PATH` 的 handler —— initialize / tools/list / tools/call 判据是**协议回包**', async () => {
  const bed = panelBedOf();
  const server = bed.appear();
  const surface = bed.build();
  const route = (server.routes ?? []).find((r) => r.path === MCP_PATH);
  assert.ok(route && typeof route.handler === 'function', 'AC-2 前置：路由表里必须有 `MCP_PATH` 且带 handler（网关假阳性只验路径不验 handler）');

  const init = await rpc(route.handler, {
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'deferred-bind', version: '0' } },
  });
  assert.equal(init.statusCode, 200, 'AC-2：initialize 须 200（实际 ' + init.statusCode + '）');
  assert.ok(init.json?.result?.protocolVersion, 'AC-2：回包里必须有 protocolVersion（判据是协议面，不是状态码）');

  const list = await rpc(route.handler, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  const declared = (list.json?.result?.tools ?? []).map((t) => t.name);
  // 名单两向（F08 口径：必含 + 不许多）——期望值来自上方**冻结基准**，不从生产的 RESIDENT_TOOL_NAMES 反推。
  assert.deepEqual(EXPECTED_RESIDENT.filter((n) => !declared.includes(n)), [],
    'AC-2 必含：常驻件缺一即红；实际宣告 = ' + JSON.stringify(declared));
  assert.deepEqual(declared.filter((n) => !EXPECTED_RESIDENT.includes(n)), [],
    'AC-2 不许多：宣告集不得超出冻结基准（新增须改本文件基准并登记）；实际宣告 = ' + JSON.stringify(declared));

  const called = await rpc(route.handler, {
    jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'batch_status', arguments: {} },
  });
  assert.equal(called.json?.result?.content?.[0]?.text, 'ok:batch_status',
    'AC-2：tools/call 必须真的打到工具面（回包 text 来自 execute 替身；通路断则取不到）');
  surface.dispose();
});

// ══ AC-4 服务消失→再出现（duplicate route 不复发 + 单一持有）═══════════════════════════════════
test('AC-4 消失→再出现：`/mcp` 注册 2 次、无 duplicate route、第二次装配前第一次的 disposer 已被调用（事件序）', () => {
  const bed = panelBedOf();
  bed.appear();
  const first = bed.build();
  const registered = bed.rec.events.filter((e) => e.type === 'register').map((e) => e.path);
  first.dispose(); // = core `release('webServer gone')` 里的聚合释放
  const disposed = bed.rec.events.filter((e) => e.type === 'dispose').map((e) => e.path);
  assert.deepEqual(registered.filter((p) => !disposed.includes(p)), [],
    'AC-4 单一持有：聚合释放必须回收**每一个**已注册路由（漏一个 = 孤儿路由）');

  const second = bed.build(); // 服务再出现 ⇒ 真重装（旧持有者已置空，adopt 不再成立）
  assert.ok(bed.rec.count('register', MCP_PATH) >= 2,
    'AC-4：服务再出现后 `/mcp` 必须**真重装**（实际注册数 ' + bed.rec.count('register', MCP_PATH) + '）');
  const firstDisposeAt = bed.rec.indexOfNth('dispose', MCP_PATH, 1);
  const secondRegisterAt = bed.rec.indexOfNth('register', MCP_PATH, 2);
  assert.ok(firstDisposeAt >= 0, 'AC-4 事件序：第一次装配的 `/mcp` disposer 必须被调用过');
  assert.ok(secondRegisterAt > firstDisposeAt,
    'AC-4 事件序：必须先摘旧路由再挂新路由（乱序 = 宿主 duplicate exact route；实测 dispose@'
    + firstDisposeAt + ' register@' + secondRegisterAt + '）');
  // 全程零异常即「duplicate route 不复发」：替身在同实例重复注册时会直接抛。
  second.dispose();
});

// ══ AC-1 / AC-4 判别力自证（否则上面两条不可证伪）════════════════════════════════════════════
test('AC-1/AC-4 判据自证：同一 ownership 判据对「双挂无释放」「先挂后摘」两份坏日志必红', () => {
  // 判据单点（与上方两条用例同一语义）：`/mcp` 的注册上界 + 「重注册前已释放」。
  const ownershipOf = (events) => {
    const mcp = events.filter((e) => e.path === MCP_PATH);
    const registers = mcp.filter((e) => e.type === 'register').length;
    let sawRegister = false;
    let sawDisposeBefore = false;
    let disposeBeforeReRegister = true;
    for (const e of mcp) {
      if (e.type === 'register') { if (sawRegister) disposeBeforeReRegister = sawDisposeBefore; sawRegister = true; }
      if (e.type === 'dispose') sawDisposeBefore = true;
    }
    return { registers, disposeBeforeReRegister };
  };
  const real = [
    { type: 'register', path: MCP_PATH }, { type: 'dispose', path: MCP_PATH },
    { type: 'register', path: MCP_PATH }, { type: 'dispose', path: MCP_PATH },
  ];
  const doubleMount = [{ type: 'register', path: MCP_PATH }, { type: 'register', path: MCP_PATH }];
  const reorder = [
    { type: 'register', path: MCP_PATH }, { type: 'register', path: MCP_PATH }, { type: 'dispose', path: MCP_PATH },
  ];
  const okLog = ownershipOf(real);
  assert.equal(okLog.disposeBeforeReRegister, true, '原文形态必绿：一个来回 = 先摘后挂');
  assert.equal(ownershipOf(doubleMount).disposeBeforeReRegister, false, '双挂（无释放）⇒ 必红（AC-4 有牙）');
  assert.equal(ownershipOf(reorder).disposeBeforeReRegister, false, '先挂后摘（乱序）⇒ 必红（AC-4 有牙）');
  // 上界判据的牙：3 次注册不可能被判「恰 1」
  const triple = ownershipOf([...real, { type: 'register', path: MCP_PATH }]);
  assert.ok(triple.registers > 1, '上界判据的输入面可区分（3 次注册读数 > 1）');
});

// ══ AC-8 能力读数不误导 ═════════════════════════════════════════════════════════════════════
test('AC-8a 刷新语义（纯函数）：true ⇒ reason=null 且退出 unavailable；false ⇒ 回落到不可用成因并重回集合；同值幂等', () => {
  const report = {
    host: [
      { key: 'toolSurface', available: true, reason: null, channels: null },
      { key: 'httpSurface', available: false, reason: 'face-unavailable: httpSurface', channels: null },
    ],
    unavailable: ['httpSurface'],
  };
  assert.equal(refreshFaceReading(report, 'httpSurface', true), true, '真实变化必须报 true（调用方据此留痕）');
  const face = report.host.find((h) => h.key === 'httpSurface');
  assert.equal(face.available, true, 'http 面读数必须刷成可用');
  assert.equal(face.reason, null, 'available:true 时 reason 必须为 null（禁「可用但带不可用成因」）');
  assert.deepEqual(report.unavailable, [], '派生 unavailable 必须随之重算');
  assert.equal(refreshFaceReading(report, 'httpSurface', true), false, '同值刷新 = 幂等 no-op（报 false）');
  assert.equal(refreshFaceReading(report, 'httpSurface', false), true, '反向刷新（服务消失）必须同样生效');
  assert.equal(face.available, false, '释放后读数回落 false');
  assert.equal(face.reason, 'face-unavailable: httpSurface', '回落时必须有成因词（不得留 null）');
  assert.deepEqual(report.unavailable, ['httpSurface'], '派生集合必须重新包含该面');
  // 非法入参不写：三态里的 `null`（未探明）不属「变化」
  assert.equal(refreshFaceReading(report, 'httpSurface', null), false, '`null`（未探明）不得被当作可用性刷新');
  assert.equal(refreshFaceReading(null, 'httpSurface', true), false, '缺报告 ⇒ no-op（不抛）');
});

// ══ R-3 / 单一持有：卸载时 disposer 全部回收，且不重复释放 ═══════════════════════════════════
