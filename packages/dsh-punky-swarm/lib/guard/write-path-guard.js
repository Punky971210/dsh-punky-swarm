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

// @ts-check

// 写通道鉴权（write path authorization）—— 路径域判定 + 两处挂点。
//
// 判据源：批次 `punky-write-channel-20261126` 的 `plan/whitelist-spec.md`（§方案①②③④ / §需求 R-1…R-8）
//   与 `plan/four-channels-escape.md`（四通道测绘 + R-1…R-8）；
//
// ── 为什么挂两处，各管什么 ───────────────────────────────────────────────────────────────
//   ① `fs/{write,edit,delete}-intent`（waterfall，`ctx.on(..., { prepend: true })`）：
//      **唯一能拿到「解析后绝对路径」**的挂点（R-1）。入参 `target.displayPath` 是宿主 fs 服务解析后的
//      规范绝对路径（`dsh-tool-fs/lib/index.js:609/:741/:751/:1524`），`write` / `edit` / `apply_patch` /
//      `str-replace-editor` 全部经此 ⇒ R-3 的三条 fs 写入路径一处覆盖。
//      与宿主既有单槽 intent 监听者（`dsh-fs-observation-policy` 不调 next）共存的前提就是 `prepend`
//      + 放行时 `next()`：不 prepend 则永远轮不到本监听者（那样是本面「看起来在拦」的假面）。
//   ② `tools/pre-execute`（同一 `pre` 钩子内，仅 `verdict='deny'` 行）：
//      `run_code` 这类**没有本地路径参数**的通道。R-4 明确它**不能**靠路径判定拦（独立进程），
//      只能工具面 deny（Leader 2026-11-26 裁决：root 与 derived 同 deny，不拿沙箱档位当放行条件）。
//
// ── 刻意不做的三件事 ─────────────────────────────────────────────────────────────────
//   · 不在 `tools/pre-execute` 上做「参数原文路径判定」：R-1 禁止以调用参数为判据；参数是相对路径时
//     它与宿主 `ctx.fs.resolve` 的解析基可能分叉（D11 前置 1 的风险面）⇒ 路径判定只发生在 intent 面。
//   · 不引入运行期工具白名单：未登记工具不会被拒（见 `write-path-policy.js` 文件头分工裁决）。
//   · 不消费 `caller role`：角色只是 preset 组合面的输入，不是运行时事实（p2 §③ 裁决）。
//
// ── 已知残余（产物 R-8 有逐条登记，此处只留代码锚）─────────────────────────────────────
//   · `run_code`（PTC 独立进程）/ 内联解释器写（`tool-ban.js` 已知漏判 ③）/ `workflow` guest /
//     OS 级旁路（git / 原生 fs 子进程）——均在判定面之外。
//   · 未走宿主 fs 服务落盘的工具（如 `comfyui_fetch_output` 的缺省下载目录）在 intent 面判不到。
//   · 【批 `punky-write-channel-20261126` · lane e4b-fix-scope】D1/D2 的「本批」判据有两条档位，
//     其中「直做会话写自身会话产物域」这一档只到「该批真源存在」——见 `batchAdmittedOf` 的注释。
import fs from 'node:fs';
import path from 'node:path';
import { isInsideRoot, isInsideRootResolved } from '../state/gates/presence.js';
import { batchFilePathOf } from '../state/batch-paths.js';
import { firstDispatchOfSession } from '../state/dispatch-events.js';
import { corePort, hasCorePort } from '../core-ports.js';
import { isChildSession } from '../engine/dispatch-mode.js';
import { createRefusalReceipt } from '../governance/receipt-model.js';
import { writeRefusal, appendRefusalEvent } from '../governance/receipt-store.js';
import {
  domainRefOf,
  writePathDeniedText,
  writePathPolicyOf,
} from './write-path-policy.js';

/** 会话目录下的**允许**子树（D1 产物域 / D2 工作树域）。 */
export const SESSION_ALLOW_CHILDREN = Object.freeze(['artifacts', 'worktrees']);
/** 会话目录下的**禁区**子树（D3 批次真源 / D5 锁 / D6 通信 / D7 归档）→ 域 id。 */
export const SESSION_DENY_CHILDREN = Object.freeze({
  batches: 'D3',
  '.locks': 'D5',
  mailbox: 'D6',
  archive: 'D7',
});
/** 会话目录下的**禁区**文件（D4 会话治理态）。 */
export const SESSION_DENY_FILES = Object.freeze({ 'governance.json': 'D4' });
/** 引擎根下的**禁区**子树（D8 配置 / D9 收据与事件流 / D10 验收证据台账）→ 域 id。 */
export const ENGINE_DENY_CHILDREN = Object.freeze({
  config: 'D8',
  governance: 'D9',
  verify: 'D10',
});

/** 收据里的 DENY 优先级（与 `lib/governance/guard-receipt.js` 的守卫拒绝同档）。 */
const WRITE_PATH_DENY_PRIORITY = 4;

const INTENT_EVENTS = Object.freeze(['fs/write-intent', 'fs/edit-intent', 'fs/delete-intent']);

/** 主体轴：派生会话（worker / subagent）vs 直做会话。判据取既有单点 `isChildSession`（不新造第二套）。 */
export function writePathSubjectOf(exec) {
  return isChildSession(exec) ? 'derived' : 'root';
}

function nonEmptyString(v) {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

/**
 * `parentSession` 链回溯的**深度上限**（节点数，非边数）。
 *
 * 为什么需要上限：链由宿主会话头逐跳拼出，一旦宿主写入异常（自环 / 互相指认 / 污染成环），
 * 无上限的回溯就会变成活锁。超限按 fail-closed 处理（见 `batchOwnerSessionIdsOf`），**不得**静默放行。
 * 取值：真实拓扑 depth ≤ 3（Leader → worker → 子级），8 留足余量且正常链路不可能触达。
 */
export const BATCH_OWNER_CHAIN_MAX_DEPTH = 8;

/**
 * 批归属会话 id 的**候选集**（D1/D2 会话段的收窄依据，GAP-WP-06）。
 *
 * 取法（既有单点，不新造第二份）：
 *   · 自身会话 id  —— `exec.agent.session.id`（宿主写入）
 *   · 父会话 id    —— `exec.agent.session.header.parentSession`（宿主写入；与
 *     `lib/tools/swarm-comms.js:51` 同一取法）
 *   · 更远祖先      —— 由 `parentSessionOf(sessionId)` 逐跳解析（宿主会话登记面，见
 *     `hostSessionHeaderLookupOf`）。**没有解析器时只到两跳**，即改动前的行为。
 *
 * 为什么必须能回溯到根（批 `punky-wave2-fixes-b-20261126` · lane `f1-depth2`，终验 R-6）：
 *   宿主侧 `delegationDepth = parent.delegationDepth + 1`、`parentSession = 父会话头 id`
 *   ⇒ depth=1 时父会话恰是批归属会话；**depth≥2 时批归属会话变成祖父**，两跳候选集里没有它，
 *   于是 `classifyWritePath` 的 `ownerIds.includes(parts.sessionId)` 会把「被正式派发到该批」的
 *   子级会话判成跨会话写 ⇒ `deny D12`。候选集必须沿链回溯到根，判定面才与派发面同宽。
 *
 * 边界（不得放宽）：回溯只**扩大候选集**，不扩大放行面 —— 真正的放行仍要过
 *   `batchAdmittedOf` 的「链上任一会话在该批 `member.dispatch` 记录里」，即「确实被派到这一批」。
 *   仅「批归属会话出现在我的链上」**不构成**放行理由（否则 Leader 直派的临时 subagent
 *   就能写 Leader 任一真实存在的批产物根 —— 判据源 §1.4 的禁止形态）。
 *
 * 为什么会返回空数组（⇒ 调用方 fail-closed）：链节点数超 `BATCH_OWNER_CHAIN_MAX_DEPTH`（结构异常）。
 *   自环/回环**不**返回空数组，而是停在重复节点处 —— 重复节点不产生新候选 id，
 *   停住只可能让候选集更小（更严），不会放宽任何判定。
 *
 * 为什么不把「成员自身 sid」当批归属：e1 的 D-3 放宽正是把 worker 自身 sid 当成批归属后
 * 「按自身 sid 会误拒」的推论走了出去；那是**解析来源**问题（取错了字段），不是范围问题。
 * @param {any} exec
 * @param {{parentSessionOf?: ((sessionId: string) => (string|null))|null}} [deps]
 * @returns {readonly string[]} 去重后的候选会话 id（可能为空 ⇒ 调用方 fail-closed）
 */
export function batchOwnerSessionIdsOf(exec, { parentSessionOf } = {}) {
  const header = exec?.agent?.session?.header;
  const ids = [nonEmptyString(exec?.agent?.session?.id), nonEmptyString(header?.parentSession)]
    .filter((x) => x !== null);
  const resolve = typeof parentSessionOf === 'function' ? parentSessionOf : null;
  if (resolve !== null && ids.length > 0) {
    const seen = new Set(ids);
    let cursor = ids[ids.length - 1];
    while (cursor !== null) {
      if (seen.size > BATCH_OWNER_CHAIN_MAX_DEPTH) return Object.freeze([]); // 超限 ⇒ fail-closed
      let parent = null;
      try { parent = nonEmptyString(resolve(cursor)); } catch { parent = null; }
      if (parent === null) break;      // 链到根（或该节点不在宿主登记面上）
      if (seen.has(parent)) break;     // 自环/回环：无新 id ⇒ 停住（只收紧，不放宽）
      seen.add(parent);
      ids.push(parent);
      cursor = parent;
    }
  }
  return Object.freeze([...new Set(ids)]);
}

/**
 * 宿主「会话头」查表面（`sessionId → 会话头`，只读、**不触 fs**）。
 *
 * 为什么不直接复用引擎既有辅助：`serviceOf(ctx, name)` 住在 `lib/provider-dsh/tools-http.js`
 *   （provider 墙），`lib/guard/**` 跨墙 import 它会破坏既有墙边界（`guard/wiring.js` 头部
 *   对「墙内取具体模块」的冻结）。故此处只做同一形状的两段式取值（直取 → `ctx.get(name)`），
 *   不新造第三种语义。
 *
 * 两个候选服务（按序）：`agents`（活体 Agent，形状 `agent.session.header`）与
 *   `sessions`（会话登记表，形状 `session.header`）。任一命中即用；都取不到返回 null。
 * @param {any} ctx 宿主上下文
 * @returns {((sessionId: string) => (object|null))|null}
 */
export function hostSessionHeaderLookupOf(ctx) {
  const services = [];
  for (const name of ['agents', 'sessions']) {
    let svc = null;
    try {
      const direct = ctx?.[name];
      if (direct !== undefined && direct !== null) svc = direct;
    } catch { svc = null; }
    if (svc === null) {
      try { svc = typeof ctx?.get === 'function' ? ctx.get(name) : null; } catch { svc = null; }
    }
    // 【2026-11-29 · 生产事故修复】原为 `svc !== null`：`ctx.get(name)` 在**服务不存在**时返回
    //   `undefined`（不抛错），而 `undefined !== null` 为 `true` ⇒ 下一句 `typeof svc.get` 对
    //   undefined 读属性，抛 `Cannot read properties of undefined (reading 'get')`。
    //   该错误由 `guard/index.js#mount` 的 catch 兜住 ⇒ 整条 governance hook 变成 inert，
    //   写路径护栏与工具禁令**全部不装配**（日志只留一行 `mount-failed`，无 stack）。
    //   ⇒ 改用宽松不等（同时滤掉 null 与 undefined）。
    if (svc != null && typeof svc.get === 'function') services.push(svc);
  }
  if (services.length === 0) return null;
  return (sessionId) => {
    for (const svc of services) {
      try {
        const node = svc.get(sessionId);
        const header = node?.session?.header ?? node?.header ?? null;
        if (header !== null && typeof header === 'object') return header;
      } catch { /* 该服务查不了 ⇒ 换下一个（不改变任何判定方向） */ }
    }
    return null;
  };
}

/** `parentSession` 逐跳解析器（`sessionId → 父会话 id | null`）；宿主面取不到 ⇒ null（退回两跳）。 */
function writePathParentResolverOf(ctx) {
  const headerOf = hostSessionHeaderLookupOf(ctx);
  if (headerOf === null) return null;
  return (sessionId) => {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return null;
    try { return nonEmptyString(headerOf(sessionId)?.parentSession); } catch { return null; }
  };
}

/**
 * 组装判定用 scope（纯数据，**零 IO**）：本函数**不读**批次真源
 * （守住「scope 组装零 IO」这条既有纪律）。
 * @param {{root?: string|null, exec?: any, parentSessionOf?: Function|null}} input
 * @returns {{engineRoot: string|null, sessionsDir: string|null, sessionCwd: string|null, derived: boolean, agentless: boolean,
 *            ownSessionId: string|null, batchOwnerSessionIds: readonly string[]}}
 */
export function writePathScopeOf({ root, exec, parentSessionOf } = {}) {
  const engineRoot = typeof root === 'string' && root.length > 0 ? path.resolve(root) : null;
  // 会话根拼接沿用既有口径（`lib/state/store.js:313` 等五处同形 `path.join(root, 'sessions')`）。
  const sessionsDir = engineRoot === null ? null : path.join(engineRoot, 'sessions');
  const header = exec?.agent?.session?.header;
  const rawCwd = header?.cwd;
  const sessionCwd = typeof rawCwd === 'string' && path.isAbsolute(rawCwd) ? path.resolve(rawCwd) : null;
  return {
    engineRoot,
    sessionsDir,
    sessionCwd,
    derived: writePathSubjectOf(exec) === 'derived',
    agentless: exec?.agent === undefined || exec?.agent === null,
    ownSessionId: nonEmptyString(exec?.agent?.session?.id),
    batchOwnerSessionIds: batchOwnerSessionIdsOf(exec, { parentSessionOf }),
  };
}

/**
 * 读一个批次真源（**只在 D1/D2 允许候选分支调用**；deny 分支零 IO，L-1 不破）。
 * 读面单点：优先 store 端口的 `readBatch`（全仓唯一批读实现）；端口缺席 / 读不到 ⇒
 * 按 `batchFilePathOf`（唯一拼路径单点）直读同一文件。
 * @returns {object|null} null = 真源不存在 / 不可读 / 解析失败（调用方按 deny 处置）
 */
function batchRecordOf(sessionsDir, sessionId, batchId) {
  try {
    const read = hasCorePort('store') ? corePort('store')?.read : null;
    if (read !== null && read !== undefined && typeof read.readBatch === 'function') {
      const record = read.readBatch(sessionId, batchId);
      if (record !== null && record !== undefined) return record;
    }
  } catch { /* 端口读失败 ⇒ 回落直读同一文件（不在此吞掉结论） */ }
  try {
    return JSON.parse(fs.readFileSync(batchFilePathOf(sessionsDir, sessionId, batchId), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * 「本批」判定（GAP-WP-06 的第二个合取项）：目标路径的批次段是不是**我这一批**。
 *
 * 两档（按主体与目标会话段的关系分，两档都 fail-closed）：
 *   ① **成员写批归属会话的产物域**（自身 sid ≠ 目标会话段）：该批真源的 `member.dispatch` 记录里
 *      必须出现**本会话**（`firstDispatchOfSession`，「首个命中」口径的既有单点）——
 *      即「我确实被派到这一批」。这是生产面上真正堵跨批的那一条：成员被派到 lane X，
 *      就不能写同会话里别的批次（哪怕那一批真源存在、甚至已被别人派发过）。
 *   ② **直做会话写自身会话产物域**（自身 sid == 目标会话段）：该批真源必须存在
 *      （直做会话没有 `member.dispatch` 记录，①不可能成立；此档只到「存在性」）。
 *
 * @returns {boolean} false ⇒ 调用方判 D12 deny
 */
function batchAdmittedOf(scope, absPath, allowRoot, sessionId) {
  const rel = path.relative(path.resolve(allowRoot), absPath);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return false;
  const batchId = rel.split(path.sep)[0];
  if (nonEmptyString(batchId) === null) return false;
  const record = batchRecordOf(scope.sessionsDir, sessionId, batchId);
  if (record === null) return false;
  if (scope.ownSessionId !== null && sessionId !== scope.ownSessionId) {
    // 【f1-depth2 修法②】会话段判定改用**候选集**（自身 + parentSession 链），不再用单值 `ownSessionId`：
    //   「我确实被派到这一批」= 候选链上**任一会话**在该批的 `member.dispatch` 记录里（首派口径，既有单点）。
    //   depth=1 时候选链 = {自身, 批归属} ⇒ 与旧行为等价；depth≥2 时链上有被派发的祖先 ⇒ 不再误拒。
    //   边界不变：临时 subagent 若其链上无人在该批被派发 ⇒ 仍拒（判据源 §1.4 的禁止形态不被引入）。
    const owners = Array.isArray(scope.batchOwnerSessionIds) ? scope.batchOwnerSessionIds : [];
    if (owners.length === 0) return false;  // 候选集为空（链结构异常超限）⇒ fail-closed
    return owners.some((sid) => firstDispatchOfSession(record, sid) !== null);
  }
  return true;
}

/** `<sessions>/<sessionId>/<child>[/…]` 的段拆解；不在会话根内 ⇒ `null`。 */
function sessionPartsOf(absPath, sessionsDir) {
  const rel = path.relative(path.resolve(sessionsDir), absPath);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const segs = rel.split(path.sep);
  if (segs.length < 2) return null;
  return { sessionId: segs[0], child: segs[1] };
}

function denyOf(domainId) {
  return { tier: 'deny', domain: domainId, ruleRef: domainRefOf(domainId), root: null };
}

function allowOf(domainId, rootDir) {
  return { tier: 'allow', domain: domainId, ruleRef: domainRefOf(domainId), root: rootDir };
}

/**
 * 路径域判定（**纯词法、无 IO**；p2 §方案① 伪码的实现 + GAP-WP-06 收窄）。
 *
 * 判定序：禁区（D3–D10）→ 允许面（D1/D2，含会话段 / 批次段两个合取项）
 *   → D11 条件放行 → D12 兜底 deny。
 * 禁区先判是必须的：允许面之下的一个指向禁区的符号链接，不能因为先命中允许面就放行
 * （那一步的词法判定挡不住链接，由 `judgeWriteTarget` 的放行后复核兜住）。
 *
 * **IO 边界（L-1 / AC-6 不破）**：本函数自身零 IO；唯一的 IO 出现在 D1/D2 **允许候选分支**
 * （`batchAdmittedOf` 读批次真源），与既有的放行后符号链接复核同档 —— deny 分支始终零 IO。
 *
 * @param {string} absPath 解析后的绝对路径（`target.displayPath`）
 * @param {ReturnType<typeof writePathScopeOf>} scope
 * @returns {{tier:'deny'|'allow'|'conditional', domain:string, ruleRef:string, root:string|null}}
 */
export function classifyWritePath(absPath, scope) {
  if (typeof absPath !== 'string' || absPath.length === 0 || !path.isAbsolute(absPath)) return denyOf('D12');
  if (!scope || typeof scope.sessionsDir !== 'string' || typeof scope.engineRoot !== 'string') return denyOf('D12');
  // 主体缺失 ⇒ fail-closed（p2 §③ 判定矩阵末行；与既有难度门的「放宽」相反，这是有意的）
  if (scope.agentless === true) return denyOf('D12');

  const abs = path.resolve(absPath);
  const parts = sessionPartsOf(abs, scope.sessionsDir);
  if (parts !== null) {
    if (Object.prototype.hasOwnProperty.call(SESSION_DENY_FILES, parts.child)) {
      return denyOf(SESSION_DENY_FILES[/** @type {keyof typeof SESSION_DENY_FILES} */ (parts.child)]);
    }
    if (Object.prototype.hasOwnProperty.call(SESSION_DENY_CHILDREN, parts.child)) {
      const denyRoot = path.join(scope.sessionsDir, parts.sessionId, parts.child);
      if (isInsideRoot(abs, denyRoot)) {
        return denyOf(SESSION_DENY_CHILDREN[/** @type {keyof typeof SESSION_DENY_CHILDREN} */ (parts.child)]);
      }
    }
    const ownerIds = Array.isArray(scope.batchOwnerSessionIds) ? scope.batchOwnerSessionIds : [];
    for (const child of SESSION_ALLOW_CHILDREN) {
      const allowRoot = path.join(scope.sessionsDir, parts.sessionId, child);
      if (!isInsideRoot(abs, allowRoot)) continue;
      // 【GAP-WP-06 · 跨会话】会话段必须是**批归属会话**（自身 / 父会话），否则 D12。
      //   e1 的 D-3 放宽在这里收口：判据轴从「任一会话段」改为「批归属会话段」。
      if (!ownerIds.includes(parts.sessionId)) return denyOf('D12');
      // 【GAP-WP-06 · 跨批】批次段必须是**本批**（判据见 `batchAdmittedOf`，两档均 fail-closed）。
      if (!batchAdmittedOf(scope, abs, allowRoot, parts.sessionId)) return denyOf('D12');
      return allowOf(child === 'artifacts' ? 'D1' : 'D2', allowRoot);
    }
    // 会话目录下的其它子项（会话日志 / 未知新增面）⇒ 兜底 deny（fail-closed）
    return denyOf('D12');
  }

  for (const [child, domainId] of Object.entries(ENGINE_DENY_CHILDREN)) {
    if (isInsideRoot(abs, path.join(scope.engineRoot, child))) return denyOf(domainId);
  }

  // D11 条件放行：三个前置缺一即整档关闭（回落 D12 deny）
  //   ① 解析基可得（header.cwd，禁以 process.cwd() 代替）
  //   ② 不触禁区（上面已判）
  //   ③ 主体非派生
  if (scope.derived === false && scope.sessionCwd !== null && isInsideRoot(abs, scope.sessionCwd)) {
    return { tier: 'conditional', domain: 'D11', ruleRef: domainRefOf('D11'), root: scope.sessionCwd };
  }
  return denyOf('D12');
}

/**
 * 放行分支的符号链接复核（**唯一有 IO 的环节**，且只在词法判为 allow/conditional 之后）。
 * `isArtifactInRoot`（`lib/state/batch-paths.js:48`）同法：不存在即视为可信，存在则复核真实路径仍在同域。
 * IO 抛错 ⇒ 复核失败 ⇒ 视为跨域（fail-closed）。
 * @param {string} absPath
 * @param {string} rootDir
 * @returns {boolean}
 */
function targetStaysInRoot(absPath, rootDir) {
  try {
    if (!fs.existsSync(absPath)) return true;
    return isInsideRootResolved(absPath, rootDir);
  } catch {
    return false;
  }
}

/**
 * 完整判定：词法分类 + 放行分支的链接复核。
 * @param {string} absPath
 * @param {ReturnType<typeof writePathScopeOf>} scope
 * @returns {{tier:'deny'|'allow'|'conditional', domain:string, ruleRef:string, root:string|null, linkEscaped?:boolean}}
 */
export function judgeWriteTarget(absPath, scope) {
  const verdict = classifyWritePath(absPath, scope);
  if (verdict.tier === 'deny') return verdict;
  if (verdict.root !== null && !targetStaysInRoot(absPath, verdict.root)) {
    return { ...denyOf('D12'), linkEscaped: true };
  }
  return verdict;
}

/**
 * 落一次写通道拒因收据（与 A 通道**同一 schema**：`receipt-model` + `receipt-store` 单点）。
 * `ruleRefs` 带域 id（内部裁决面），`source` 带本面来源（审计可定位是哪条通道）。
 * **永不抛**（观察者纪律：留痕失败不得改变裁决）。
 * @param {{root?: string|null, exec?: any, domain?: string, reason?: string, log?: any}} input
 * @returns {object|null}
 */
export function writePathRefusal({ root, exec, domain, reason, log } = {}) {
  if (typeof root !== 'string' || root.length === 0) return null;
  if (typeof reason !== 'string' || reason.length === 0) return null;
  try {
    const receipt = createRefusalReceipt({
      tool: exec?.name,
      callId: exec?.callId,
      sessionId: exec?.agent?.session?.id ?? 'cli',
      decision: {
        primitive: 'DENY',
        priority: WRITE_PATH_DENY_PRIORITY,
        reason,
        ruleRefs: [domainRefOf(domain)],
      },
      attemptedParams: exec?.arguments,
    });
    receipt.source = 'guard-write-path';
    writeRefusal(root, receipt);
    appendRefusalEvent(root, receipt.sessionId ?? 'cli', receipt);
    return receipt;
  } catch (e) {
    log?.warn?.('[dsh-punky-swarm] write-path refusal receipt failed (observer, decision unaffected): '
      + String(e?.message ?? e));
    return null;
  }
}

/**
 * `tools/pre-execute` 面的写通道判定（**只处理 `verdict='deny'` 的策略行**）。
 *
 * 为什么只处理 deny 行：路径判定一律在 intent 面（R-1）；这里只剩「无本地路径参数、进程内拦不住」
 * 的通道（`run_code`）需要工具面直接拒。
 * @param {any} exec
 * @param {{root?: string|null, log?: any}} [deps]
 * @returns {{kind:'deny', reason:string}|null}
 */
export function writePathPreDecision(exec, { root, log } = {}) {
  let row;
  try {
    row = writePathPolicyOf(exec?.name, writePathSubjectOf(exec));
  } catch (e) {
    log?.warn?.('[dsh-punky-swarm] write-path policy lookup failed (fail-closed): ' + String(e?.message ?? e));
    row = null;
  }
  if (row === null || row.verdict !== 'deny') return null;
  const reason = writePathDeniedText(exec?.name);
  writePathRefusal({ root, exec, domain: 'D12', reason, log });
  return { kind: 'deny', reason };
}

/**
 * 装 `fs/{write,edit,delete}-intent` 三处监听（waterfall，prepend：必须排在宿主既有单槽 intent 监听者之前）。
 *
 * 放行时 `next()` 照常穿透（不打断宿主的 observation-policy / workspace-changes）；拒时抛错 ⇒
 * 工具体在 `ctx.fs.writeText` **之前**中断（`dsh-tool-fs/lib/index.js:609` 的 `await` 在 try 之外，
 * 错误原样上抛，模型看到的就是 `write-path-denied:` 模板）。
 *
 * 【装配完整性上报 · 批 punky-fix-ag-20261129 / AG-02 / 规格 §2.1】`installed` 的**唯一语义**是
 *   「三个 intent 事件**全**挂上」；挂失败的事件名逐条进 `missing`（`string[]`，恒在场）。
 *   为什么必须收紧：原实现 `installed: disposers.length > 0` 让「挂上任意一个」算装好 ⇒ 三个全挂失败时
 *   返回 `false`、挂上一个时返回 `true`，而调用方（`wiring.js`）只看布尔 ⇒ **半装配对上游不可见**。
 *   配套纪律：`missing` 是**事件名集**，不是计数（调用方按名可诊断，按计数只能知道「有几个」）。
 *
 * @param {{ctx: any, root?: string|null, log?: any}} input
 * @returns {{installed: boolean, missing: string[], dispose: () => void}}
 */
export function installWritePathGuard({ ctx, root, log } = /** @type {any} */ ({})) {
  if (typeof ctx?.on !== 'function') {
    // 缺席面：一个都没试过 ≠ 「试了但没挂上」，故 missing 取**全集**（明细不得因未尝试而丢失）。
    return { installed: false, missing: [...INTENT_EVENTS], dispose() {} };
  }
  const disposers = [];
  // 宿主会话登记面（父链解析器）：depth≥2 的候选集回溯依赖它（见 `batchOwnerSessionIdsOf`）。
  // 取不到 ⇒ null ⇒ 退回两跳（改动前的行为）：既不静默放宽，也不因宿主面缺席而整档 fail-closed。
  const parentSessionOf = writePathParentResolverOf(ctx);

  const decide = (target, exec) => {
    // 轴一：`engine` 行 = 写入不经工具参数面（治理套件）⇒ 不在判定面（结构性豁免，不是按身份放行）
    const row = writePathPolicyOf(exec?.name, writePathSubjectOf(exec));
    if (row !== null && row.verdict === 'engine') return null;
    const scope = writePathScopeOf({ root, exec, parentSessionOf });
    const verdict = judgeWriteTarget(target?.displayPath, scope);
    if (verdict.tier !== 'deny') return null;
    const reason = writePathDeniedText(exec?.name);
    writePathRefusal({ root, exec, domain: verdict.domain, reason, log });
    return reason;
  };
  const listener = (target, exec, next) => {
    let reason = null;
    try {
      reason = decide(target, exec);
    } catch (e) {
      // 判定自身异常 ⇒ fail-closed（不静默放行），且留下一行可诊断日志
      log?.warn?.('[dsh-punky-swarm] write-path judge failed (fail-closed): ' + String(e?.message ?? e));
      reason = writePathDeniedText(exec?.name);
    }
    if (reason !== null) throw new Error(reason);
    return next();
  };
  const missing = [];
  for (const event of INTENT_EVENTS) {
    try {
      const dispose = ctx.on(event, listener, { prepend: true });
      disposers.push(typeof dispose === 'function' ? dispose : () => {});
    } catch (e) {
      missing.push(event);
      log?.warn?.('[dsh-punky-swarm] write-path listener 挂载失败（' + event + '）: ' + String(e?.message ?? e));
    }
  }
  let disposed = false;
  return {
    // 「三个全挂上」才算装好（规格 §2.1 第 1 点）；半装配由 missing 点名，不再被布尔掩盖。
    installed: disposers.length === INTENT_EVENTS.length && missing.length === 0,
    missing,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const d of disposers) {
        try { d(); } catch { /* 幂等：重复释放不阻断卸载 */ }
      }
      disposers.length = 0;
    },
  };
}
