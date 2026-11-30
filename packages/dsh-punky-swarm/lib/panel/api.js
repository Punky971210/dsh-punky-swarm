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

// dsh-punky-swarm 只读治理 API：batches / batch / mailbox / locks / stream（全部按 session 隔离）
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHttpPort } from '../provider-dsh/tools-http.js';
import { join } from 'node:path';
import * as mailbox from '../comms/mailbox.js';
import { createStreamHub } from './stream.js';
// 面板读端增量（冻结节拍 §2.1）：三处判据投影**一律经端口取**（L1 拆分后墙内禁直取核心模块）——
//   唯一来源 = `corePort('store').project`（契约 §S-4.2：三函数与核心实现**同一引用**）；
//   禁在此重写一份等价的判定（否则两个读端各自解释池 / 冒烟 / 悬挂）。
//   无装配夹具（单测直调 `createApi`）可经 `deps.project` 注入同一函数引用；两者皆缺 ⇒ 端口 fail-closed 抛错。
import { corePort } from '../core-ports.js';
// 事件读端字面量收敛：EVT 常量单源 lib/state/event-types.js
import * as EVT from '../state/event-types.js';
// WebUI 治理配置写通道：/config 端点 trusted 判定（自复刻宿主 /api
//   护栏语义，宿主未导出故复刻——插件 exact 路由不经宿主护栏，写端点须自理，见 config-trust.js）
import { isTrustedConfigRequest } from './webui/config-trust.js';
// JSON 响应写端单点（(panel-root) 中立件；ACPs 端点移除后为唯一实现）
import { sendJson } from './json-response.js';

function q(url) {
  return Object.fromEntries(new URL(url, 'http://localhost').searchParams.entries());
}

/**
 * 无装配快照时的读音（`deps.governanceAssembly()` 返回 `null`：guard 行缺席 / 本进程尚未装配治理面）。
 * 语义 = 「治理面未生效」⇒ `phase: 'inert'`。**为什么不伪报 ok**：出口本身若在无数据时给绿，
 * 就变成了它要消灭的那种静默降级（AC-7）。四键与正常返回体同形，消费方可统一切换。
 */
const UNASSEMBLED_REPORT = Object.freeze({
  hook: { installed: false, inert: true, reason: 'no-assembly-snapshot' },
  // `disabled: false` 只为**键集同形**（无装配快照 ⇒ 谈不上「有意关闭」）：消费方可统一切换，
  //   不必逐键判存在（批 punky-writegate-config-20261130 的四态扩键，§D-7 ④）。
  writePath: { installed: false, disabled: false, missing: [] },
  phase: 'inert',
  configSource: 'default',
});

export function createApi(ctx, deps) {
  const { store, root, catalog, agentCatalog, aipFormat, discovery } = deps;
  // 判据三纯函数（`danglingLanesOf` / `smokeOf` / `poolViewOf`）的**唯一来源**：
  //   装配态 = `corePort('store').project`（契约 §S-4.2，三函数与核心实现同一引用）；
  //   单测直调本工厂时经 `deps.project` 注入**同一函数引用**（不是复制品）。
  //   两者皆缺 ⇒ `corePort` 按端口纪律 fail-closed 抛 `PORT_NOT_READY`（禁静默走空分支）。
  const projectOf = () => deps.project ?? corePort('store').project;
  const disposers = [];
  // 裸取 `ctx.webServer`：`webServer` 是插件 `inject` 的**硬依赖**（宿主 cordis 4.0.5 的 inject 无 optional 位）
  //   ⇒ 该服务必然在场，本行不会拿到 `undefined`；缺服务的真实形态是插件整块 pending（本文件不被加载）。
  //   事实化理由与真降级路径见 `lib/index.js` 顶部 `inject` 上方注释（A1-P2-02）——此处**不复制**全文，防第二真源。
  const register = (route) => { const m = createHttpPort(ctx).mountRoute({ method: route.method, path: route.path, match: route.match, handler: route.handler }); if (m.mounted) disposers.push(m.dispose); };

  // SSE hub：随 webServer 挂载（无独立配置键；降级回轮询即运行时自适配开关）。
  // 装配点（index.js 层）预留时经 deps.panelStream 注入复用（含 topic 触发源 attachTopic 接线）；
  // 缺省自建（fs.watch 单通道先行交付），自建者负责 dispose。
  const panelStream = deps.panelStream || createStreamHub({ root, logger: ctx.logger });
  if (!deps.panelStream) disposers.push(() => { try { panelStream.dispose(); } catch {} });

  register({
    match: 'prefix',
    path: '/api/dsh-punky-swarm',
    handler(req, res) { sendJson(res, 404, { error: 'not-found' }); },
  });

  register({
    match: 'exact',
    path: '/api/dsh-punky-swarm/batches',
    handler(req, res) {
      try {
        const { session } = q(req.url);
        if (!session) return sendJson(res, 400, { error: 'session required' });
        const batches = store.listBatches(session).map((id) => {
          const b = store.readBatch(session, id);
          return { batchId: id, session, phase: b.phase, lanes: b.lanes, settled: store.batchSettled(b), eventCount: b.events.length };
        });
        sendJson(res, 200, { session, batches });
      } catch (e) { sendJson(res, 500, { error: String(e.message) }); }
    },
  });

  register({
    match: 'exact',
    path: '/api/dsh-punky-swarm/sessions',
    handler(req, res) {
      try {
        // 全部有批次的 session 概览（含每 session 批次计数）
        const sessions = store.listSessions().map((s) => ({ sessionId: s, batchCount: store.listBatches(s).length }));
        sendJson(res, 200, { sessions });
      } catch (e) { sendJson(res, 500, { error: String(e.message) }); }
    },
  });

  register({
    match: 'exact',
    path: '/api/dsh-punky-swarm/batch',
    handler(req, res) {
      try {
        const { batchId, session } = q(req.url);
        if (!batchId) return sendJson(res, 400, { error: 'batchId required' });
        if (!session) return sendJson(res, 400, { error: 'session required' });
        const b = store.readBatch(session, batchId);
        if (!b) return sendJson(res, 404, { error: 'batch-not-found' });
        const project = projectOf(); // 三判据投影：一次求值，三处共用（同源引用，非拷贝）
        // 每 lane attempt（review->running 返工计数）与升级标记（>=3）由事件推导
        //   【B-9 · T-2=① 登记为**历史兼容读**】该迁移（review → running）已自迁移表删除 ⇒ **新批不可达**；
        //   本段只为**存量批**保留可复盘面（删读端 = 主动丢历史，与下方 teamAsset 历史兼容读同一条纪律）。
        //   ⚠ **不得**据 laneAttempts / upgrades 推导新批行为、不得据其产出门禁结论。
        const laneAttempts = {};
        const upgrades = {};
        for (const e of b.events) {
          if (e.type === EVT.EVT_MEMBER_SETTLED && e.from === 'review' && e.to === 'running') {
            laneAttempts[e.lane] = (laneAttempts[e.lane] ?? 0) + 1;
          }
        }
        for (const lane of Object.keys(b.lanes)) {
          upgrades[lane] = (laneAttempts[lane] ?? 0) >= 3 && (b.lanes[lane] === 'review' || b.lanes[lane] === 'failed');
        }
        const danglingLanes = project.danglingLanesOf(b);
        sendJson(res, 200, {
          batchId: b.batchId, session, phase: b.phase, concurrency: b.concurrency,
          lanes: b.lanes, wavePlan: b.wavePlan,
          eventCount: b.events.length, recentEvents: b.events.slice(-20),
          settled: store.batchSettled(b),
          autoReleaseable: store.batchAutoReleaseable(b),
          viewSettled: (b.phase === 'complete' || b.phase === 'aborted') ? true : store.batchSettled(b),
          laneAttempts,
          upgrades,
          danglingLanes,
          handoffs: b.handoffs ?? {},
          ...(b.assembly ? { assembly: b.assembly } : {}),
          ...(b.teamAsset ? { teamAsset: b.teamAsset } : {}),
          ...(project.smokeOf(b) ? { smoke: true } : {}),
          lanesGate: store.gateStatusMapOfBatch(session, batchId),
          planRevision: b.planRevision ?? 1,
          // 【B-2 · 池化渲染读端】pool = 未派发任务视图（`owner == null`）+ 逐条可派发性/blockers。
          //   判据**单点**在 `lib/tools/task-tools.js#poolViewOf`（与 `task_pool` 工具面同一实现，见文件头
          //   import 注释）——本处只调用，**不复制**等价判定。恒在场（空池 = 0/0/[]），与 `handoffs` 同款。
          pool: project.poolViewOf(b),
          // 装配注入 aipFormat 时附 ACPs Session 投影（纯函数，不改存储；缺省不附 → 既有响应不变）
          ...(aipFormat ? { aipSession: aipFormat.toAipSession(b) } : {}),
        });
      } catch (e) { sendJson(res, 500, { error: String(e.message) }); }
    },
  });

  register({
    match: 'exact',
    path: '/api/dsh-punky-swarm/mailbox',
    handler(req, res) {
      try {
        const { batchId, box, lane, session } = q(req.url);
        if (!batchId || !box) return sendJson(res, 400, { error: 'batchId+box required' });
        if (!session) return sendJson(res, 400, { error: 'session required' });
        // box 枚举校验——非法 box 返回 400（含枚举提示）而非透传进 mailbox.readUnacked 抛错兜成 500
        const BOXES = ['inbox', 'outbox', 'broadcast'];
        if (!BOXES.includes(box)) {
          return sendJson(res, 400, { error: 'invalid box: ' + box + ' (allowed: ' + BOXES.join(' | ') + ')' });
        }
        // 可选加固：outbox 分支 lane 必填（readUnacked 按 lane 读 outbox，缺 lane 属调用错误）
        if (box === 'outbox' && !lane) return sendJson(res, 400, { error: 'lane required for outbox' });
        const b = box === 'outbox' ? { type: 'outbox', lane } : { type: box };
        const items = mailbox.readUnacked(join(root, 'sessions', session, 'mailbox', batchId), b);
        // 装配注入 aipFormat 时逐条附 ACPs Message 投影（纯函数投影，不改 mailbox 存储与 ack 语义）
        sendJson(res, 200, aipFormat ? { items: items.map((it) => ({ ...it, aip: aipFormat.toAipMessage(it) })) } : { items });
      } catch (e) { sendJson(res, 500, { error: String(e.message) }); }
    },
  });

  register({
    match: 'exact',
    path: '/api/dsh-punky-swarm/locks',
    handler(req, res) {
      try {
        const { session } = q(req.url);
        if (!session) return sendJson(res, 400, { error: 'session required' });
        const locksDir = join(root, 'sessions', session, '.locks');
        const locks = existsSync(locksDir) ? readdirSync(locksDir).map((f) => {
          try { return { lock: f, ...JSON.parse(readFileSync(join(locksDir, f), 'utf8')) }; }
          catch { return { lock: f }; }
        }) : [];
        sendJson(res, 200, { session, locks });
      } catch (e) { sendJson(res, 500, { error: String(e.message) }); }
    },
  });

  // 国标 AIP 工具列表同步（只读 API 端点）：catalog 非空（缺省默认开启）时注册 /tools；
  // 仅显式 aip.enabled=false 时 catalog 为 null，不注册该路由（保持既有 6 路由契约）。
  // catalog 由 register.js 经 readCapability 默认合并口径提供——本条件与 enabled 联动，此处零逻辑改动。
  if (catalog) {
    register({
      match: 'exact',
      path: '/api/dsh-punky-swarm/tools',
      handler(req, res) {
        try {
          const { name } = q(req.url);
          const tools = name ? catalog.list().filter((d) => d.name === name) : catalog.list();
          sendJson(res, 200, { count: tools.length, tools, generatedAt: catalog.generatedAt });
        } catch (e) { sendJson(res, 500, { error: String(e.message) }); }
      },
    });
  }

  // 智能体描述目录：enabled=true 时 agentCatalog 非空，注册 /agents；
  // 端点输出 ACS 字段集（AgentCapabilitySpec，逐字字段见 lib/aip/agent-descriptor.js）；只读、无参。
  // aip.enabled=false（显式关闭——aip 出厂默认开，readCapability 缺省合并 {enabled:true}）时 agentCatalog 为 null，不注册该路由（既有路由契约不变）。
  if (agentCatalog) {
    register({
      match: 'exact',
      path: '/api/dsh-punky-swarm/agents',
      handler(req, res) {
        try {
          const agents = agentCatalog.list();
          sendJson(res, 200, { count: agents.length, agents, generatedAt: agentCatalog.generatedAt });
        } catch (e) { sendJson(res, 500, { error: String(e.message) }); }
      },
    });
  }
  // 发现服务（ADP 语义）：discovery 服务实例注入时注册
  //   POST /api/dsh-punky-swarm/discover — 统一发现查询（DiscoveryRequest → DiscoveryResponse）
  //   GET  /.well-known/aip          — 发现服务预置信息（地址/协议版本/能力概要）
  if (discovery) {
    register({
      match: 'exact',
      path: '/api/dsh-punky-swarm/discover',
      handler(req, res) {
        return readJsonBody(req).then((body) => {
          const resp = discovery.discover(body);
          // 响应码映射：ADP 错误（result 缺省、error 存在）→ 400（客户端 4xxxx）/ 500（服务端 5xxxx）；成功 → 200
          const status = resp.error
            ? (String(resp.error.code).startsWith('5') ? 500 : 400)
            : 200;
          sendJson(res, status, resp);
        }).catch((e) => sendJson(res, 500, { error: { code: 50001, message: 'InternalError', data: String(e.message) } }));
      },
    });
    register({
      match: 'exact',
      path: '/.well-known/aip',
      handler(req, res) {
        try {
          sendJson(res, 200, discovery.wellKnown());
        } catch (e) { sendJson(res, 500, { error: { code: 50001, message: 'InternalError', data: String(e.message) } }); }
      },
    });
  }

  // WebUI 治理配置写通道（路由落点 = discover 段与 stream 段之间）：
  //   GET + POST /api/dsh-punky-swarm/config —— 配置页页载取数 / 受控字段集保存（写 <root>/config/runtime.json）。
  //   条件注册仿 discovery/agentCatalog（上方注入形态）：deps.configEndpoints.runtimeConfig
  //   注入时注册；未注入不注册 → 既有 7 路由/9 路由计数测试零回归（不改既有注册面，disposer 统一回收）。
  //   trusted 判定（GET/POST 共用）：Host loopback/trustedHosts + sec-fetch-site≠cross-site + Origin 同源
  //   （isTrustedConfigRequest，lib/webui/config-trust.js；trustedHosts 出厂 [] → loopback-only）。
  //   写逻辑全在 service（lib/webui/runtime-config.js）：白名单预检 400 → 读-改-写 → validateOverlay
  //   兜底 500 → tmp+rename 原子写；GET 取数 overlay（磁盘原样）/applied（装配侧解析快照）/presets（注册目录）。
  if (deps.configEndpoints?.runtimeConfig) {
    const cfgEp = deps.configEndpoints;
    const trustedHosts = Array.isArray(cfgEp.trustedHosts) ? cfgEp.trustedHosts : [];
    register({
      match: 'exact',
      path: '/api/dsh-punky-swarm/config',
      handler(req, res) {
        // trusted 护栏前置（GET/POST 共用；护栏语义非鉴权层、防 DNS-rebinding/跨站）
        if (!isTrustedConfigRequest(req, trustedHosts)) {
          const body = req.method === 'POST' ? { ok: false, error: 'forbidden' } : { error: 'forbidden' };
          return sendJson(res, 403, body);
        }
        if (req.method === 'GET') {
          try {
            const overlay = cfgEp.runtimeConfig.readOverlay();
            const gov = overlay && typeof overlay === 'object' && !Array.isArray(overlay)
              && overlay.governance && typeof overlay.governance === 'object' && !Array.isArray(overlay.governance)
              ? overlay.governance : null;
            // watch 段取数：overlayWatch = 磁盘 capabilities.watch 段原样
            //   （无 = null）；applied.watch = 装配侧解析生效快照（watchInstalledCfg，经 appliedWatch getter——
            //   未注入时省略该键，旧 harness/旧客户端零感知）。既有 overlay=governance 语义不动。
            const caps = overlay && typeof overlay === 'object' && !Array.isArray(overlay)
              && overlay.capabilities && typeof overlay.capabilities === 'object' && !Array.isArray(overlay.capabilities)
              ? overlay.capabilities : null;
            const overlayWatch = caps && typeof caps.watch === 'object' && !Array.isArray(caps.watch) ? caps.watch : null;
            const applied = typeof cfgEp.applied === 'function' ? cfgEp.applied() : null;
            const appliedWatch = typeof cfgEp.appliedWatch === 'function' ? cfgEp.appliedWatch() : null;
            const presets = typeof cfgEp.presets === 'function' ? (cfgEp.presets() ?? []) : [];
            // overlay = 磁盘 runtime.json governance 段原样（表单未保存改动基准；无 = null）；
            // overlayWatch = 磁盘 capabilities.watch 段原样（watch 开关表单基准；无 = null）；
            // applied = 装配侧已解析快照（默认补齐 + preset 展开 rules）；applied.watch = watch 生效快照
            //   （{ enabled, longrun:{enabled}, scanIntervalMinutes }——enabled/longrun.enabled 缺省 true）；
            // presets = 注册目录元数据 [{id,count}]
            const appliedOut = { hook: applied };
            if (appliedWatch !== null && appliedWatch !== undefined) appliedOut.watch = appliedWatch;
            sendJson(res, 200, { overlay: gov, overlayWatch, applied: appliedOut, presets });
          } catch (e) { sendJson(res, 500, { error: String(e?.message ?? e) }); }
          return;
        }
        if (req.method === 'POST') {
          let bodyPromise;
          try {
            bodyPromise = readJsonBody(req); // req.body 为 string 时 JSON.parse 同步抛 → 先包住归 400
          } catch (e) {
            return sendJson(res, 400, { ok: false, error: 'invalid-json: ' + String(e?.message ?? e) });
          }
          return bodyPromise.then((payload) => {
            try {
              // POST 按 body 键存在性分派：含 capabilities 段 → writeWatch
              //   （单保存合并 governance + capabilities.watch 双段同 body——writeWatch 内部
              //   同时处理可选 governance 段，分节校验 + 单次原子写）；仅 governance（旧客户端/既有测试契约）
              //   → writeGovernance 原路径（错误形态与路由零变化）。
              const hasCaps = payload && typeof payload === 'object' && !Array.isArray(payload) && 'capabilities' in payload;
              const out = hasCaps
                ? cfgEp.runtimeConfig.writeWatch(payload)
                : cfgEp.runtimeConfig.writeGovernance(payload);
              if (!out.ok) {
                if (out.status === 500 || !Array.isArray(out.errors)) {
                  return sendJson(res, out.status || 500, { ok: false, error: out.error ?? 'write-rejected' });
                }
                return sendJson(res, 400, { ok: false, errors: out.errors });
              }
              return sendJson(res, 200, { ok: true, written: out.written, ts: new Date().toISOString() });
            } catch (e) {
              // 读-改-写 IO 异常（坏 base JSON / rename 失败等）→ 500 不落盘（「不应发生」面）
              return sendJson(res, 500, { ok: false, error: String(e?.message ?? e) });
            }
          }).catch((e) => sendJson(res, 400, { ok: false, error: 'invalid-json: ' + String(e?.message ?? e) }));
        }
        return sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
      },
    });
  }

  // 只读装配态出口（批 punky-fix-ag-20261129 / AG-02 · 规格 §2.3 / AC-7）：
  //   GET /api/dsh-punky-swarm/governance/assembly —— 「治理面装到哪一步」的对外读数。
  //   · 数据源 = **装配态**（`corePort('guard').assemblyReport()`，即 mount 的真实返回）；
  //     **禁**读 `runtime.json` 的 `governance` 段充当装配态（那是配置态，C-7；partial 档正是「配置在、装配缺」）。
  //   · 为什么走既有 HTTP 面不新增工具：`test/tools.test.js` 持 39 件工具冻结名单，新增工具会打红与 AG-02
  //     无关的用例（规格 C-5）。
  //   · 条件注册仿 configEndpoints：`deps.governanceAssembly` 未注入 ⇒ 不注册（既有路由集零回归）。
  if (typeof deps.governanceAssembly === 'function') {
    register({
      match: 'exact',
      // 显式声明 `GET`（本文件其余路由靠宿主「未声明即任意方法」的宽松面，本端点**只读**，
      //   把只读性做成结构事实而不是注释承诺 —— 写方法由宿主按未匹配处理）。
      method: 'GET',
      path: '/api/dsh-punky-swarm/governance/assembly',
      handler(req, res) {
        try {
          const report = deps.governanceAssembly();
          // 无装配快照（guard 行缺席 / 本进程尚未装配）⇒ 如实报「未装配」，**不得**伪报 ok
          sendJson(res, 200, report ?? UNASSEMBLED_REPORT);
        } catch (e) { sendJson(res, 500, { error: String(e?.message ?? e) }); }
      },
    });
  }

  // SSE 端点（纯新增路由——既有 /api 路由一字不动）：
  //   GET /api/dsh-punky-swarm/stream?session=<sid>[&batchId=<bid>]
  //   SSE 帧协议：event: batch|mailbox|heartbeat + data:<JSON>；注释心跳帧每 10s（hub 内维护）。
  //   推送只发轻量摘要 {sessionId,batchId,eventCount,updatedAt}，客户端回拉既有只读 API 取全量。
  register({
    match: 'exact',
    path: '/api/dsh-punky-swarm/stream',
    handler(req, res) {
      try {
        const { session, batchId } = q(req.url);
        if (!session) return sendJson(res, 400, { error: 'session required' });
        const st = panelStream.subscribe(session, batchId || null, res);
        if (!st.ok) {
          // 会话级连接数上限（≤8）→ 503；其余（缺 session/handshake 失败）→ 400
          const status = st.reason === 'limit' ? 503 : 400;
          try { sendJson(res, status, { error: st.reason === 'limit' ? 'too many stream connections for session' : st.reason }); } catch {}
          return;
        }
      } catch (e) {
        try { res.end(); } catch {}
      }
    },
  });

  return { dispose() { for (const d of disposers) { try { d?.(); } catch {} } } };
}

// 读取请求体（POST JSON）：兼容 webServer 注入的 node req（流式）与测试直调形态（req.body 预置）
function readJsonBody(req) {
  if (req && typeof req.body === 'string') {
    return Promise.resolve(req.body ? JSON.parse(req.body) : {});
  }
  if (req && req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  if (req && typeof req.on === 'function') {
    return new Promise((resolve, reject) => {
      let data = '';
      req.on('data', (chunk) => { data += chunk; });
      req.on('end', () => {
        try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); }
      });
      req.on('error', reject);
    });
  }
  return Promise.resolve({});
}
