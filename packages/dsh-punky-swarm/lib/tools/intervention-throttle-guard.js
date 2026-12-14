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

// ── N-2 干预节流守卫（约束兼增强）────────────────────────────────────────────────────
//   问题：`#§16` 要求「一次干预等一轮」，但这条是**纯软建议** —— 骨架里没有任何机检。
//     Leader 在成员尚未回应时连发 `send_message`，既造噪音，也让 Q-5 的双写风险放大。
//   做法：在 `send_message` 调用**前**算目标 lane 的状态，据「距上次干预 + 自那之后有无新活动」判：
//     · 放行 ⇒ 落 `intervention.observed` 事件（状态快照，**纯观察、零行为变更**）
//     · 拒绝 ⇒ `recordGuardRefusal` 落收据 + 拒因事件流，拒因串**自带状态摘要**
//   ⇒ 约束与增强在同一处发生：被拒一次，Leader 就免费拿到了原本要额外查的读数。
//
//   **观察与强制拆开两条配置**（与 `handoffGate` 的 `enforced|observation` 同构）：
//     `throttle.observe` 缺省 **true** —— 只记录不拦，零行为变更；
//     `throttle.enforce` 缺省 **false** —— 真拒是新增拒绝路径，须显式开启（同 `escalation.enabled` 的缺省关惯例）。
//
//   **fail-open 纪律**：名字解析不到 lane（非本套件派发 / roster 不可用 / 查询失败）⇒ **放行**。
//     本守卫只对「确实是本批 dispatch 出去的成员」生效；解析不出就不猜、不拦。
//   关联：`lib/watch/heartbeat/primitives.js#stintRunningSinceOf` 与
//     `lib/watch/heartbeat/verdict.js#lastCheckpointTsOf` 是**纯函数只读原语**，此处只读引用，
//     不改冻结面（`docs/frozen-surfaces.md` 的禁令针对「加功能/扩测试/修非阻断缺陷」，不含「被引用」）。
//
// ── 【2026-11-22 基线解耦 · 用户裁决「真解耦」】──────────────────────────────────────────────
//   症状（U-3 / AG-08 的后遗症）：基线读数 `lastObservedTsOf` 读的是 `intervention.observed`，而该事件受
//     `throttle.observe` 门控 ⇒ `observe:false` 时**无基线** ⇒ `enforce` 永不触发。实测三连发：
//       `observe:true` ⇒ allow/deny/deny（落 1 条 observed）；`observe:false` ⇒ allow/allow/allow（0 条）。
//   做法（**不是**让 observe:false 偷写 observed —— 那是假修）：
//     · 基线真源 = 专用事件 `intervention.baseline`，**不受 observe 门控**（与 observed 分工见 event-types.js）；
//     · 读数改走 `lastBaselineTsOf`：优先新基线；**无新基线的存量批次**回落到旧口径读一次 observed，
//       且回落**必须可观测**（warn 留痕 + 事件载荷带 `baselineSource`），不得静默；
//     · 两个开关因此互相独立：observe 管「记不记状态快照」，enforce 管「拦不拦」。
//
// ── 【2026-11-22 基线写入时机 · AG-05】─────────────────────────────────────────────────────────
//   症状：守卫在 `execute` **之前**落事件 ⇒ 投递失败也建立基线 ⇒ enforce 下 Leader 修好后立即重试被拒，
//     且拒因谎称「自那之后无新活动」。
//   做法：pre 守卫只做判定与**登记**，落盘全部移到 `tools/post-execute` 订阅者，并以
//     `result.isError !== true` 作「投递成功」判据（宿主在 pre 拒绝时也会走 post-execute 且带 isError:true
//     ⇒ 拒绝档天然不落基线）。pre/post 之间用 `WeakMap` 以 **exec 对象身份**交接（宿主 prepare→dispatch→
//     complete 全程直传同一对象）—— 不依赖 callId，也不产生需要回收的表。
import { createToolsPort } from '../provider-dsh/tools-http.js';
import { createRosterPort } from '../provider-dsh/roster.js';
// 【本批 roster-selfhold-20261121 · S4】身份表解析（零 I/O 纯函数）：`name → 身份 → 批归属` 的第一档。
import { resolveIdentity } from '../bridge/identity-index.js';
import { recordGuardRefusal, GUARD_SOURCE } from '../governance/guard-receipt.js';
// 【P0 配置面 · AG-01 / AG-10】节流配置解析的**唯一**入口（与 `resolveGovernanceConfig` 内部同一个函数）：
//   守卫不再自写门限、也不再自找键域——两套口径曾是 AG-01（配置到不了守卫）与 AG-10（双面不同判）的共同成因。
import { resolveThrottleConfig } from '../governance/config.js';
// 【基线解耦】基线与观察分成两条事件：前者不受 observe 门控、且只在投递成功后写。
import { EVT_INTERVENTION_BASELINE, EVT_INTERVENTION_OBSERVED } from '../state/event-types.js';
// 【AG-05】后执行钩子的唯一合法入口是 hooks 端口（`ctx.on('tools/post-execute')` 只作无装配夹具的回落，
//   与 `guard/wiring.js#registerHook` / `verify/evidence.js` / `bridge/dispatch-register.js` 同款范式）。
import { corePort, hasCorePort } from '../core-ports.js';
import { stintRunningSinceOf } from '../watch/heartbeat/primitives.js';
import { lastCheckpointTsOf } from '../watch/heartbeat/verdict.js';

/** 拒因前缀（模型可见，宿主原样保留）。 */
const INTERVENTION_THROTTLED = 'intervention-throttled:';

/** 本守卫只作用于 `send_message`（其余工具一律放行）。 */
const GUARDED_TOOL = 'send_message';

/** post-execute 订阅者名（hooks 端口的同相位重名检测与诊断面按它定位）。 */
const POST_EXECUTE_SUBSCRIBER = 'intervention-throttle';
/** 声明序（数字是契约，不是偏好）：与 `lib/index.js#HOOK_ORDER` 的 verify:10 / dispatch:20 / governance:30
 *  错开且排在它们之后 —— 基线落盘是纯记账，不参与任何决策，落最后可避免与 ask 回填抢一次批写。 */
const POST_EXECUTE_ORDER = 40;

const installedOn = new WeakSet();

const isNonEmptyString = (v) => typeof v === 'string' && v.length > 0;

/**
 * 读节流参数。**读口径只有一套**：`governance.hook.throttle`。
 *
 * 【P0 配置面 · AG-01】旧的 `raw?.governance?.throttle ?? raw?.throttle` 旁路已删。
 *   为什么必须删：治理配置的唯一生产形态是 `governance.hook.*` —— `lib/index.js:1111,1141` 与
 *   `lib/guard/wiring.js:121` 都以 `config?.governance?.hook ?? {}` 进 `resolveGovernanceConfig`，
 *   而那条旁路让配置在真实装配下**永不到达**守卫（enforce 面整体死代码）。两套口径比任何一套都坏：
 *   测试夹具认旁路 / 生产走 hook 子树时，缺陷在单测里完全不可见。
 *
 * 【AG-10】解析**复用** `resolveThrottleConfig`（校验器用的同一个函数）⇒ 守卫与校验器对同一非法值
 *   必然同判（`500` / `"60000"` 双双回落缺省 + warn）；守卫自写 `win > 0` 曾让 `500` 被静默接受。
 *
 * @param {object} deps 需 `readConfig`（热更快照，优先取）或 `config`
 * @param {(msg:string)=>void} [warn] 非法值的响亮留痕通道（缺省无操作；留痕失败不得改变裁决）
 */
export function throttleConfigOf(deps, warn) {
  const raw = deps?.readConfig ? safeCall(() => deps.readConfig(), null) ?? deps?.config : deps?.config;
  return resolveThrottleConfig(raw?.governance?.hook?.throttle, warn);
}

function safeCall(fn, fallback) {
  try { return fn(); } catch { return fallback; }
}

/**
 * 名字 → lane 归属。**解析不出即返回 null（调用方据此放行）**。
 * 四档（批 `roster-selfhold-20261121` §S4；`why` 词表**只增不改**，C-4）：
 *   ① 身份表命中（`id` → `name` → `title`）⇒ `identity-by-<via>`；批归属仍取 `dispatchIndex`
 *      （C-2：身份表只回答「这个 worker 是谁」，**不得**当第二套 worker→批 索引）
 *   ② 按目标名直查派发索引（`index.get(targetName)`）⇒ `index-by-name`（历史键域网，保留）
 *   ③ 宿主名册可用 ⇒ 反查：命中 `roster` / 名缺 `roster-name-miss` / 查询失败 `roster-query-failed`
 *   ④ 全 miss **三分**（AG-07 拆词，旧词原义一律保留）：
 *      · ① 档命中过、但各键域都拿不到批条目 ⇒ `identity-hit-index-miss`（「引擎认识这人，派发索引里没有他的批」）
 *      · 有身份表但没有这个人 ⇒ `identity-miss`（「表里没这个人」）
 *      · 身份/名册面都不在 ⇒ `roster-unavailable`
 *
 * 【AG-06】两处 `resolveIdentity` 生产调用点必须接 `warn`：本文件这一处 + `provider-dsh/roster.js#sessionOf`。
 *   接的是**留痕 sink**，不是控制流：sink 内 `try/catch` 吞掉一切异常 —— 仓内守卫纪律
 *   「留痕失败不得改变裁决」，logger 抛错不得把寻址变成异常。
 *
 * 为什么身份表**不**透传给此处的 `createRosterPort`：透传会让 `roster.available` 恒真，
 *   第 ③ 档便再也分不出「宿主名册面不在」，④ 的归因会塌成 `roster-name-miss`（`identity-miss` 不可达）。
 *   身份解析已在第 ① 档独占完成，端口在第 ③ 档只需回答「宿主名册面在不在」。
 * @returns {{sessionId:string, batchId:string, lane:string}|null}
 */
const laneShapeOf = (hit) => (hit && isNonEmptyString(hit.sessionId) && isNonEmptyString(hit.batchId) && isNonEmptyString(hit.lane))
  ? { sessionId: hit.sessionId, batchId: hit.batchId, lane: hit.lane }
  : null;

export function laneOfTarget(ctx, deps, agent, targetName) {
  const index = deps?.dispatchIndex;
  if (!(index instanceof Map)) return { lane: null, why: 'dispatch-index-unavailable' };
  const identityIndex = deps?.identityIndex instanceof Map ? deps.identityIndex : null;
  //   ① **身份优先**（本批正解）：先按 id → name → title 认出「这是哪个 worker」，
  //      再向 `dispatchIndex` 要它的批归属（C-2：批归属真源不变）。
  //      为什么不是「直接返回身份行」：身份行没有批归属会话 id，读不到 batch ⇒ 必须与索引合流。
  //   【AG-06】第三参 `warn` 必须传：同名多行时 `resolveIdentity` 会「取插入序最后一条」，
  //     这件事在生产里**必须留痕**（否则两个 engine 同名的歧义永远不可见）。
  //     接的是留痕 sink 而非控制流：logger 抛错一律吞掉（留痕失败不得改变裁决）。
  const identWarn = (m) => { try { ctx?.logger?.warn?.(m); } catch { /* 留痕失败不得改变裁决 */ } };
  const ident = resolveIdentity(identityIndex, targetName, identWarn);
  if (ident) {
    // 两个键域都要试（与 ② 档同款理由）：常规情形键即真 id；键域漂移时键是名字、`name` 才是真 id
    //   ⇒ 索引可能落在任一域。漏一个就有一档会静默空转（本批实测即栽在这类「只试一次」上）。
    const bound = laneShapeOf(index.get(ident.workerSessionId)) ?? laneShapeOf(index.get(ident.name));
    if (bound) return { lane: bound, why: 'identity-by-' + ident.via };
  }
  //   ② **直按名查**（2026-11-21 活体验证后补）：`dispatchIndex` 的键在「引擎自派」路径是 worker
  //      会话 id，但 `bridge/dispatch-register.js#extractWorkerSessionId` 在结构化 id 缺失时会把结果
  //      文本里的 `subagent <name>` **当作 id 回填**（该文件 :66 那个正则）⇒ 此时键就是名字本身。
  //      两个键域都要试，漏一个就有一档会**静默空转**（本批实测即栽在这里）。
  const direct = laneShapeOf(index.get(targetName));
  if (direct) return { lane: direct, why: 'index-by-name' };
  //   ③ 宿主名册反查（面不在 ⇒ 直接落到 ④，不得在此冒充「名不在名册」）
  let roster = null;
  try {
    roster = createRosterPort(ctx, agent);
  } catch { return { lane: null, why: 'roster-query-failed' }; } // 不猜
  if (roster.available) {
    let workerSessionId = null;
    try {
      workerSessionId = roster.sessionOf(targetName);
    } catch { return { lane: null, why: 'roster-query-failed' }; } // 不猜
    if (!isNonEmptyString(workerSessionId)) return { lane: null, why: 'roster-name-miss' };
    const hit = index.get(workerSessionId);
    if (!hit) return { lane: null, why: 'index-miss-after-roster' };
    const viaRoster = laneShapeOf(hit);
    if (!viaRoster) return { lane: null, why: 'index-entry-incomplete' };
    return { lane: viaRoster, why: 'roster' };
  }
  //   ④ 全 miss **三分**（AG-07；仓内纪律「词表只增不改」⇒ `identity-miss` 原义保留，不挪用给新情形）：
  //      · ① 档命中过、但各键域都拿不到批条目 ⇒ `identity-hit-index-miss`
  //        （「引擎认识这人，派发索引里没有他的批」；旧实现与真全 miss 同词 ⇒ 事故时无法归因）
  //      · 有身份表但没有这个人 ⇒ `identity-miss`
  //      · 身份/名册面根本不在 ⇒ `roster-unavailable`（P3 的可观测性缺陷的正解）
  if (ident) return { lane: null, why: 'identity-hit-index-miss' };
  return { lane: null, why: identityIndex ? 'identity-miss' : 'roster-unavailable' };
}

// 两类「干预记录」事件：基线（节流真源）与观察（状态快照）。
//   **二者都不是成员活动信号**——若把基线事件算成活动，它自己会把基线推平 ⇒ 守卫恒放行（自毁）；
//   若把观察事件算成活动同理（既有行为，此处一并保留）。
const isInterventionRecordEvent = (e) => e?.type === EVT_INTERVENTION_OBSERVED || e?.type === EVT_INTERVENTION_BASELINE;

/** 该 lane 最近一条「已放行干预」**观察**事件的 ts（无 ⇒ null）。
 *  ⚠ 自 2026-11-22 基线解耦后**不再**是节流基线（见 `lastBaselineTsOf`）；保留导出是因为它是既有消费者的
 *  读数面（`test/intervention-throttle.test.js` + 本文件模块面），删它属无关改动。 */
export function lastObservedTsOf(batch, lane) {
  const evs = batch?.events ?? [];
  for (let i = evs.length - 1; i >= 0; i--) {
    const e = evs[i];
    if (e?.lane === lane && e.ts && e.type === EVT_INTERVENTION_OBSERVED) return Date.parse(e.ts);
  }
  return null;
}

/**
 * 节流基线读数：**该 lane 上一次投递成功的干预发生在何时**。
 *
 * 两级来源（顺序不可交换）：
 *   ① `intervention.baseline`（新真源，不受 `throttle.observe` 门控）—— 命中即用，一次反向扫描；
 *   ② 存量回落：全批无 ① 时按旧口径读最近一条 `intervention.observed`，**带 `source` 标记**返回，
 *      供调用方留痕（本函数纯只读，不 warn、不写事件）。
 *
 * 为什么回落必须带 source：本仓纪律「静默回落等于没有回落」——存量批次（升级前建的批）只有 observation
 *   事件，静默沿用会让「基线取自哪一口径」在运行期不可归因；带上 source 后 warn 与事件载荷都能说出它。
 * @returns {{ms:number, source:'baseline'|'legacy-observed'}|null}
 */
export function lastBaselineTsOf(batch, lane) {
  const evs = batch?.events ?? [];
  let legacyMs = null;
  for (let i = evs.length - 1; i >= 0; i--) {
    const e = evs[i];
    if (e?.lane !== lane || !e.ts) continue;
    const ts = Date.parse(e.ts);
    if (!Number.isFinite(ts)) continue;
    if (e.type === EVT_INTERVENTION_BASELINE) return { ms: ts, source: 'baseline' };
    if (legacyMs === null && e.type === EVT_INTERVENTION_OBSERVED) legacyMs = ts;
  }
  return legacyMs === null ? null : { ms: legacyMs, source: 'legacy-observed' };
}

/**
 * 该 lane 在 `sinceMs` 之后有无**干预之外**的新活动事件。
 * 只数 lane 级事件（`e.lane === lane`）——批级事件（batch.phase 等）不代表本 lane 有进展，
 * 若把它们算成活动，「批从来没安静过」会让判据恒放行（等于守卫失效）。
 */
export function hasLaneActivityAfter(batch, lane, sinceMs) {
  const evs = batch?.events ?? [];
  for (let i = evs.length - 1; i >= 0; i--) {
    const e = evs[i];
    if (e?.lane !== lane || isInterventionRecordEvent(e)) continue;
    const ts = e.ts ? Date.parse(e.ts) : NaN;
    if (Number.isFinite(ts) && ts > sinceMs) return true;
  }
  return false;
}

const fmtMin = (ms) => (ms == null || !Number.isFinite(ms) ? '未知' : Math.round(ms / 60000) + ' 分钟');
const fmtSec = (ms) => (ms == null || !Number.isFinite(ms) ? '未知' : Math.round(ms / 1000) + 's');

/** 状态快照（观察事件与拒因串共用同一份，禁两处各算）。 */
export function snapshotOf(batch, lane, nowMs) {
  const startTs = stintRunningSinceOf(batch, lane);
  const cpTs = lastCheckpointTsOf(batch, lane);
  return {
    durationMs: startTs == null ? null : nowMs - startTs,
    sinceCheckpointMs: cpTs == null ? null : nowMs - cpTs,
    hasCheckpoint: cpTs != null,
  };
}

function reasonOf(lane, exitMs, snap) {
  return INTERVENTION_THROTTLED + ' lane ' + lane + ' 距上次干预 ' + fmtSec(exitMs)
    + '、自那之后无新活动（'
    + (snap.hasCheckpoint ? '最近 checkpoint ' + fmtMin(snap.sinceCheckpointMs) + '前' : '本 stint 无 checkpoint')
    + '；本 stint 已跑 ' + fmtMin(snap.durationMs) + '）。'
    + '「一次干预等一轮」：请等成员回应，或改用 member_settle 收口（结算不经过本守卫）。';
}

/**
 * 判定单次调用。**纯判定**：不写状态、不落事件（副作用全在 `installInterventionThrottle` 的守卫体内）。
 * @returns {{verdict:'allow', observed:object, recordObserved:boolean}
 *   |{verdict:'deny', reason:string, snapshot:object}
 *   |{verdict:'skip', why:string}}
 *   `skip` = 本守卫不适用。**必须带 `why`**（2026-11-21 活体验证后改）：
 *   原先七条早退分支一律 `return null`，导致「零命中」在实现内部**不可归因**——
 *   a1-audit 的 `B-2`/`F-3` 把这一条判为可观测性缺陷。早退可以有，但必须能说出是哪一条。
 *   `recordObserved` = 本次放行是否**该**落观察事件（取自 `throttle.observe`）。判定层只回答
 *   「要不要」，落不落仍由守卫体执行 —— 这样 `observe` 才是**真开关**而不是只在一条早退分支里生效（AG-08）。
 */
export function interventionDecision(execution, ctx, deps, nowMs = Date.now()) {
  if (execution?.name !== GUARDED_TOOL) return { verdict: 'skip', why: 'not-guarded-tool' };
  // 非法配置值必须留痕（响亮 warn）：守卫是唯一现取的读点，静默回落会让「配错」看起来像「没配」。
  const cfg = throttleConfigOf(deps, (m) => { try { ctx?.logger?.warn?.('[dsh-punky-swarm] ' + m); } catch { /* 留痕失败不得改变裁决 */ } });
  if (!cfg.observe && !cfg.enforce) return { verdict: 'skip', why: 'observe-and-enforce-off' };
  //   宿主签名 `{agent, message}`；`agent_id`/`subagent_id` 是 `dispatch-register.js:52` 的旧口径，
  //   一并兼容（该文件当时按此键取，属键名漂移的历史痕迹）——三键都试，避免守卫静默空转。
  const a = execution?.arguments ?? {};
  const targetName = a.agent ?? a.agent_id ?? a.subagent_id;
  if (!isNonEmptyString(targetName)) return { verdict: 'skip', why: 'target-name-missing' };
  const resolved = laneOfTarget(ctx, deps, execution?.agent, targetName);
  const laneRef = resolved.lane;
  if (!laneRef) return { verdict: 'skip', why: resolved.why };
  const store = deps?.store;
  if (!store || typeof store.readBatch !== 'function') return { verdict: 'skip', why: 'store-unavailable' };
  const batch = safeCall(() => store.readBatch(laneRef.sessionId, laneRef.batchId), null);
  if (!batch) return { verdict: 'skip', why: 'batch-not-found' };

  const snap = snapshotOf(batch, laneRef.lane, nowMs);
  // 【基线解耦】基线与观察事件分离：基线读 `intervention.baseline`（不受 observe 门控），
  //   仅当存量批次尚无新基线时才回落到 `intervention.observed` 并带 `source` 标记（回落可观测，非静默）。
  const baseline = lastBaselineTsOf(batch, laneRef.lane);
  const lastMs = baseline?.ms ?? null;
  const observed = {
    ...laneRef,
    ...snap,
    ...(lastMs == null ? {} : { sinceLastInterventionMs: nowMs - lastMs }),
    ...(baseline == null ? {} : { baselineSource: baseline.source }),
  };
  // 放行档统一带上 `recordObserved`（= `throttle.observe`）：三条放行分支必须同口径，
  //   否则「关掉观察」只在其中一条上生效（AG-08 的形态就是开关只接到一条早退分支）。
  const allow = { verdict: 'allow', observed, recordObserved: cfg.observe, baselineSource: baseline?.source ?? null };
  // 首次干预 ⇒ 无基线，放行（投递成功后才以此建立基线，见 installInterventionThrottle 的 post 订阅）
  if (lastMs == null) return allow;
  const exitMs = nowMs - lastMs;
  // 兜底：超过窗口 ⇒ 放行（防永久锁死；成员真卡死时 Leader 必须还能追问/升级）
  if (!cfg.enforce || exitMs >= cfg.windowMs) return allow;
  // 上次干预后成员已有新动作 ⇒ 那一轮已过，放行
  if (hasLaneActivityAfter(batch, laneRef.lane, lastMs)) return allow;
  return { verdict: 'deny', reason: reasonOf(laneRef.lane, exitMs, snap), snapshot: observed };
}

/**
 * 后执行订阅（AG-05 的唯一挂载点）。范式与 `guard/wiring.js#registerHook` 逐字同族：
 *   有 hooks 端口且本 ctx 被端口认领 ⇒ 走端口（序表 / 重名 / 漂移三校验对子插件同样生效）；
 *   否则回落宿主总线 `ctx.on`（无装配夹具与半装配宿主不得因缺端口而静默丢掉基线写入）。
 *
 * ── 装配序事实（2026-11-22 **实测订正**，本节只说一条，不与别的说法并存）──────────────────
 *   本守卫由 `installTools` 装配，位置 `lib/index.js:1475`；hooks 端口在 `lib/index.js:1575` 才登记。
 *   装配根在 install 后**无条件**调用 `ensurePostExecute()`（本文件末尾 `:462`）⇒ install 那一刻
 *   `hasCorePort('hooks') === false` ⇒ 本函数走 `ctx.on` 回落分支并当场完成订阅。
 *
 *   ⇒ **生产首启走的是 `ctx.on` 回落，且订阅发生在 install 期**（不是端口分支，也不是「首次放行时再订阅」）。
 *     端口分支只在「端口先于本守卫就位」的三种场景可达：① 热重挂换了新 ctx（同 ctx 被 `installedOn` 挡住）；
 *     ② 装配序未来前移（端口在 1475 之前登记）；③ 已登记消费方自己的 ctx（`registerConsumer` 后 `owns` 为真）。
 *   代价（可核差异，不是偏好）：这三次 §X-3 校验对**本订阅者**在生产首启不生效 ——
 *     ① 同相位重名机检（`DUPLICATE_HOOK_SUBSCRIBER`）：fallback 面无此概念，重复订阅会静默叠加 ⇒
 *        同一次工具调用落两遍账；补偿 = 本模块 `installedOn` WeakSet 挡同 ctx 重装。
 *     ② 消费方归属（`entries.consumer`）：fallback 下归属恒等价于「装配根」，无归属可读。
 *     ③ 序表约束：本订阅者名 `intervention-throttle` **不在** `HOOK_ORDER` 冻结表内（order 40 非冻结名）
 *        ⇒ 端口即便被走到也只校验「必须显式数字 order」，序值本身不受契约约束。
 *   为什么**不**改成「端口缺席时推迟到首次放行再订阅」：那要押注「宿主 waterfall 在调用时解析监听者名单」，
 *     而该假设在本仓属**未验证轴**（守卫的 ctx 与宿主 `ToolRuntime` 的 ctx 是否同一，只能由活体读数回答）；
 *     押错则生产**永不建基线**而单测仍全绿 —— 那比「§X-3 少三道机检」严重得多。两分支各自的判别力由
 *     `test/intervention-throttle-assembly.test.js` 三例锁住（两例分别对应一支，一例锁本条装配序事实）。
 */
function registerPostExecute(ctx, name, listener, order) {
  const port = hasCorePort('hooks') ? corePort('hooks') : null;
  if (port?.owns?.(ctx) === true && typeof port.postExecute === 'function') {
    return port.postExecute(name, listener, { order });
  }
  if (typeof ctx?.on !== 'function') return null;
  return ctx.on('tools/post-execute', listener);
}

/**
 * 注册守卫。与 `installDifficultyGuard` / `installWriteProvenanceGuard` **并列**（不改它们、不并入它们）。
 * @param {object} ctx 插件上下文
 * @param {object} deps 需 `store` / `config` / `readConfig` / `root` / `dispatchIndex`
 * @returns {boolean} 本次是否真的注册了（幂等 ⇒ 重复调用返回 false）
 */
export function installInterventionThrottle(ctx, deps = {}) {
  if (installedOn.has(ctx)) return false;
  // 【2026-11-21 活体验证后补】早退留痕（按 caller+target+why 去重，同对只报一次，不刷屏）。
  //   为什么必须有：本批活体验证里 `intervention.observed` 零命中，而七条早退分支**全都不打日志**
  //   ⇒ 「零命中」在实现内部不可归因，只能靠猜（a1-audit 的 B-2 / F-3 判的就是这一条）。
  //   早退本身是设计内的；**不可观测**不是。
  //
  //   【r1 · 对外标识】留痕里的**成员身份位改用 `handle`**（`punky-swarm:<batchId>:<lane>`），
  //     不再以宿主 `agent-N` 作标识展示（批 `punky-wave2-fixes-b-20261126` · lane `r1-roster-handle`）。
  //     认不出来时（身份表 miss / 非本套件成员）只能回显入参 —— 那是此时**唯一**可用的标识信息，
  //     此时显式标 `handle=未登记` 并保留 `入参 target=`，不留空白也不假装认得。
  const handleOfTarget = (target) => {
    if (!isNonEmptyString(target)) return null;
    const index = deps?.identityIndex instanceof Map ? deps.identityIndex : null;
    if (index === null) return null;
    // 不传 warn：本处只做标识取用，歧义留痕已由 `laneOfTarget` 的 identWarn 在判定面落过一次
    //   （重复落痕只会把同一件事说两遍）。
    try { return resolveIdentity(index, target)?.handle ?? null; } catch { return null; }
  };
  const skipNoted = new Set();
  const noteSkipOnce = (execution, why) => {
    const caller = execution?.agent?.session?.id ?? 'cli';
    const a = execution?.arguments ?? {};
    const target = a.agent ?? a.agent_id ?? a.subagent_id ?? '';
    const key = caller + '|' + target + '|' + why;
    if (skipNoted.has(key)) return;
    if (skipNoted.size >= 200) skipNoted.clear();
    skipNoted.add(key);
    const handle = handleOfTarget(target);
    ctx?.logger?.warn?.('[dsh-punky-swarm] intervention.observe skipped: why=' + why
      + ' · caller=' + caller
      + ' · handle=' + (handle ?? '未登记')
      + (handle === null ? ' · 入参 target=' + JSON.stringify(target) : '')
      + '（设计内早退，但必须留痕——否则「零命中」不可归因）');
  };
  // 【基线解耦 · 回落可观测性】存量批次（只有 observation 事件）的基线按旧口径读，**必须留痕**：
  //   静默回落 = 无法回答「这条基线取自哪一口径」（本仓「静默回落等于没有回落」纪律）。
  //   与 `skipNoted` 同款去重：同 (session, batch, lane) 只报一次，不刷屏；留痕失败不得改变裁决。
  const legacyBaselineNoted = new Set();
  const noteLegacyBaselineOnce = (o) => {
    if (o?.baselineSource !== 'legacy-observed') return;
    const key = String(o.sessionId) + '|' + String(o.batchId) + '|' + String(o.lane);
    if (legacyBaselineNoted.has(key)) return;
    if (legacyBaselineNoted.size >= 200) legacyBaselineNoted.clear();
    legacyBaselineNoted.add(key);
    try {
      ctx?.logger?.warn?.('[dsh-punky-swarm] intervention baseline 回落旧口径: batch=' + String(o.batchId)
        + ' · lane=' + String(o.lane)
        + ' —— 该批尚无 intervention.baseline 事件，节流基线暂取最近一条 intervention.observed（存量兼容）；'
        + '本次投递成功后会写入新基线，此后不再回落。');
    } catch { /* 留痕失败不得改变裁决 */ }
  };

  // 【AG-05】pre 只判定 + 登记，落盘全在 post。交接以 **exec 对象身份**为键（宿主 prepare→dispatch→complete
  //   全程直传同一对象）⇒ 不依赖 callId 是否在场，也不需要回收：WeakMap 键随 exec 对象回收。
  const pendingRecords = new WeakMap();

  /** 落盘：基线（无门控）+ 观察快照（受 `throttle.observe` 门控）。**只在投递成功后调用**。
   *  写入失败不得改变裁决（记账者纪律）：吞掉异常，只 warn。 */
  const writeInterventionRecords = (rec) => {
    const o = rec?.observed;
    if (!o || typeof deps?.store?.appendEvent !== 'function') return;
    // ① 基线：**不受 observe 门控**（解耦的核心面）。载荷只带 lane 与口径来源，时间取自事件 ts。
    try {
      deps.store.appendEvent(o.sessionId, o.batchId, EVT_INTERVENTION_BASELINE, {
        lane: o.lane,
        baselineSource: rec.baselineSource ?? 'none',
      });
    } catch (e) {
      ctx?.logger?.warn?.('[dsh-punky-swarm] intervention.baseline append failed (record keeper, decision unaffected): '
        + String(e?.message ?? e));
    }
    // ② 观察快照：**仅当 `throttle.observe` 打开**（AG-08）：`observe:false` 时观察面必须为空集，
    //   但基线照建 —— 两开关互不遮蔽：observe 管「记不记状态快照」，enforce 管「拦不拦」。
    if (rec.recordObserved !== true) return;
    try {
      deps.store.appendEvent(o.sessionId, o.batchId, EVT_INTERVENTION_OBSERVED, {
        lane: o.lane,
        durationMs: o.durationMs,
        sinceCheckpointMs: o.sinceCheckpointMs,
        hasCheckpoint: o.hasCheckpoint,
        ...(o.sinceLastInterventionMs == null ? {} : { sinceLastInterventionMs: o.sinceLastInterventionMs }),
        ...(o.baselineSource == null ? {} : { baselineSource: o.baselineSource }),
      });
    } catch (e) {
      ctx?.logger?.warn?.('[dsh-punky-swarm] intervention.observed append failed (observer, decision unaffected): ' + String(e?.message ?? e));
    }
  };

  // 【AG-05 · 后执行订阅】宿主在 pre 拒绝时**也会**走 post-execute（`pipeline.js` 的 denial 分支是
  //   `post-result`），且结果带 `isError:true` ⇒ 拒绝档天然不落基线；只有真正投递成功才记账。
  //   宿主 waterfall 语义：必须 `return next()` 才把调用交给下游（不调即断链）；任何异常一律吞掉
  //   （记账失败不得影响工具结果），但仍然 `return next()`。
  const onPostExecute = (execution, result, next) => {
    try {
      const rec = pendingRecords.get(execution);
      if (rec !== undefined) {
        // 先取后删：同一 exec 只可能有一次 post，删了才不会在异常路径上重复记账。
        pendingRecords.delete(execution);
        // 「投递成功」判据 = 宿主结果非错误态。跳过不计基线：本轮干预没有落地，不该占掉下一轮的时间窗。
        if (result?.isError !== true) writeInterventionRecords(rec);
        else {
          ctx?.logger?.info?.('[dsh-punky-swarm] intervention baseline 未建立：本次 send_message 未投递成功'
            + '（isError=true，lane=' + String(rec.observed?.lane ?? '-') + '）—— 基线只在投递成功后建立（AG-05）');
        }
      }
    } catch (e) {
      ctx?.logger?.warn?.('[dsh-punky-swarm] intervention baseline post-execute failed (record keeper, result unaffected): '
        + String(e?.message ?? e));
    }
    return next();
  };
  // 订阅状态：`null` = 尚未订阅；否则为 disposer（`false` 表示宿主无该面）。
  let postDispose = null;
  /** 幂等订阅（见 `registerPostExecute` 头的装配序说明：install 期无条件调用一次 ⇒ 生产首启即回落 `ctx.on` 完成订阅）。 */
  const ensurePostExecute = () => {
    if (postDispose !== null) return;
    const d = registerPostExecute(ctx, POST_EXECUTE_SUBSCRIBER, onPostExecute, POST_EXECUTE_ORDER);
    if (d === null) return; // ctx 连总线都没有（伪 ctx 夹具）⇒ 保持未订阅，下次再试
    postDispose = d === undefined ? true : d;
  };

  const installed = createToolsPort(ctx).installGuard((execution) => {
    const dec = interventionDecision(execution, ctx, deps);
    if (dec.verdict === 'skip') { noteSkipOnce(execution, dec.why); return undefined; }
    if (dec.verdict === 'deny') {
      // 守卫拒绝留痕（收据 + 事件流；不接升级链、不改变裁决）——与同族守卫同一入口。
      recordGuardRefusal(deps?.root, execution, {
        reason: dec.reason,
        source: GUARD_SOURCE.INTERVENTION_THROTTLE,
        log: ctx?.logger,
      });
      return dec.reason;
    }
    // 放行 ⇒ **只登记待写记录，不落盘**（AG-05）：基线必须只在「投递成功之后」建立，否则投递失败也建基线，
    //   Leader 修好后立即重试会被拒，且拒因谎称「自那之后无新活动」。落盘交 post-execute 订阅者。
    // 订阅先于登记：保证首次放行自己那一轮 post-execute 也覆盖到。生产路径上这一步其实已是 no-op
    //   （install 期 :474 已订阅成功）；唯一有效场景是 install 期 ctx 连 `on` 都没有的伪 ctx 夹具。
    ensurePostExecute();
    pendingRecords.set(execution, {
      observed: dec.observed,
      recordObserved: dec.recordObserved === true,
      baselineSource: dec.baselineSource ?? null,
    });
    // 回落留痕在这里而不是判定函数里：`interventionDecision` 是纯判定面，不得产生日志副作用。
    noteLegacyBaselineOnce(dec.observed);
    return undefined;
  });
  if (!installed) return false; // 工具面不可用 / 宿主无 guard 面 ⇒ 不注册
  // **install 期无条件订阅一次**（不是「端口就位才订阅」）：生产装配序下此刻端口尚未登记
  //   （`lib/index.js:1475` < `:1575`）⇒ 这一次就走 `ctx.on` 回落，详见 `registerPostExecute` 头的订正说明。
  ensurePostExecute();

  installedOn.add(ctx);
  // fiber 卸载（tools 服务换代触发 `ctx.inject` 回调重跑）时复位幂等标记 ⇒ 重跑能重新注册到新 tools 面。
  if (typeof ctx?.effect === 'function') {
    ctx.effect(() => () => { installedOn.delete(ctx); }, 'punky-swarm: intervention-throttle-guard idempotence reset');
  }
  return true;
}
