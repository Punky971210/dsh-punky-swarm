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
//   · AC-3 headless 不 pending、不报错、三面零挂载；
//   · AC-4 服务消失→再出现一个来回：`/mcp` 注册 2 次、无 `duplicate exact route`、第二次装配前第一次的
//     disposer 已被调用（事件序断言）；
//   · AC-6 连续两次 `value !== undefined` 只装配一次；
//   · AC-7 延迟装配后 topic 接线不静默丢线（面板流真收到一次 `swarm.` 前缀事件 + attach 只发生一次）；
//   · AC-8 能力读数不误导（纯函数单测 + 装配/释放两次刷新的留痕）。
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
import { applyEngineAndPanel as apply } from './helpers/panel-row.mjs';
import { MCP_PATH } from '../lib/panel/mcp/data-plane-server.js';
import { emitTopic } from '../lib/comms/topic.js';
import { refreshFaceReading } from '../lib/host-face-reading.js';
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

// ══ AC-3 headless（无 webServer）════════════════════════════════════════════════════════════
// ══ AC-1 / AC-2（webServer 后到 ⇒ 装配 + /mcp 协议面可达）═════════════════════════════════
// ══ AC-4 服务消失→再出现（duplicate route 不复发 + 单一持有）════════════════════════════════
// ══ AC-6 幂等（连续事件只装配一次）══════════════════════════════════════════════════════════
// ══ AC-7 topic 接线（延迟装配后不静默丢线；attach 幂等）════════════════════════════════════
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
