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


import { createHash } from 'node:crypto';
import * as EVT from '../event-types.js';



const ESCAPE_PAYLOAD_KEYS = ['kind', 'lane', 'reason', 'gate', 'path', 'artifact'];
const DEGRADE_PAYLOAD_KEYS = ['kind', 'declaredField', 'effective', 'layers', 'lanes', 'reason'];

function pickPayload(keys, src) {
  const out = {};
  for (const k of keys) {
    if (src && src[k] !== undefined && src[k] !== null) out[k] = src[k];
  }
  return out;
}

/** `lane.handoff.gap` 的**唯一载荷形态**：所有发射点共用（禁各点自行拼装 ⇒ 键集不得漂移）。
 *  **本注释刻意不写死站点数** —— 数字会腐烂（本次实测：原写「五个」时已实为六个）。
 *  复算口径：在 `lib/**` 内数 `laneHandoffGapPayload(` 的调用点数。
 *  2026-11-25 实测 **8 处** = 既有 6 处 + 交接断言守卫 2 处（二者同在 `handoff_submit` 内，是**同一判据的两态**：新批拒态 / 存量批告警态）。
 *  `callerRole` / `legacy` 是显式可选位，其余四键恒定。 */
export function laneHandoffGapPayload({ lane = null, code, missing = [], problems = [], callerRole = null, legacy = false } = {}) {
  const payload = {
    lane,
    code,
    missing: Array.isArray(missing) ? missing : [],
    problems: Array.isArray(problems) ? problems : [],
  };
  if (callerRole) payload.callerRole = callerRole;
  if (legacy === true) payload.legacy = true;
  return payload;
}

// ── 锁事件（批 `punky-handoff-hardening-20261204` · 方案 C）────────────────────────────────────
// 三类事件的**唯一载荷形态**（同 `laneHandoffGapPayload` 口径：禁各发射点自行拼装 ⇒ 键集不得漂移）。
// ⚠ 载荷里**只给 holder 摘要，禁 token 明文**：事件日志是长期留痕面，明文 token 等于把释放凭据写进日志。
//   `holder` 由 `lockHolderDigestOf` 给出（不可逆）；token 本身只落交接真源 `contract.lockBorrow`
//   （那本就是权限内的写面，且需持 token 才能释放）。
// ⚠ `type` 键承载事件名，载荷字段不得占用它（与全仓既有约定一致）。

/**
 * 锁持有者的**不可逆摘要**：`sha256(token)` 的十六进制前 12 位。
 *
 * 为什么截 12 位：审计面只需要「同一把锁的两条事件能否对上」，不需要抗碰撞强度；
 *   12 hex = 48 bit，够区分同批内并存的少数几把锁，且短到能直接读。
 * @param {unknown} token
 * @returns {string|null} 非字符串 / 空串 ⇒ `null`（不抛：摘要失败不应让主路径失败）
 */
export function lockHolderDigestOf(token) {
  if (typeof token !== 'string' || token.length === 0) return null;
  try {
    return createHash('sha256').update(token, 'utf8').digest('hex').slice(0, 12);
  } catch {
    return null;
  }
}

/** `lane.lock.claim` 载荷：`{lane, batchId, force, waitMs, holder}`。 */
export function laneLockClaimPayload({ lane = null, batchId = null, force = false, waitMs = 0, holder = null } = {}) {
  return { lane, batchId, force: force === true, waitMs: Number.isFinite(waitMs) ? waitMs : 0, holder };
}

/** `lane.lock.release` 载荷：`{lane, batchId, holder}`。 */
export function laneLockReleasePayload({ lane = null, batchId = null, holder = null } = {}) {
  return { lane, batchId, holder };
}

/** `lane.lock.handoff-borrow` 载荷：`{from, to, batchId, holder}`；
 *  `lane` 冗余填 `to`（下游锁的 lane），让三类锁事件在审计面有**同一个** lane 维度可聚合。 */
export function laneLockBorrowPayload({ from = null, to = null, batchId = null, holder = null } = {}) {
  return { lane: to, from, to, batchId, holder };
}
export function gateEscapeEvents(res, lane) {
  if (!res || typeof res !== 'object') return [];
  const raw = [
    ...(res.escape ? [res.escape] : []),
    ...(Array.isArray(res.escapes) ? res.escapes : []),
  ];
  return raw
    .filter((e) => e && typeof e === 'object' && typeof e.kind === 'string' && e.kind.length > 0)
    .map((e) => ({ payload: { ...pickPayload(ESCAPE_PAYLOAD_KEYS, e), lane: e.lane ?? lane } }));
}
export function gateDegradeEvents(res, lane) {
  if (!res || !Array.isArray(res.degrades)) return [];
  return res.degrades
    .filter((d) => d && typeof d === 'object' && typeof d.kind === 'string' && d.kind.length > 0)
    .map((d) => ({ payload: { ...pickPayload(DEGRADE_PAYLOAD_KEYS, d), lane: d.lane ?? lane } }));
}

const CONTRACT_MISSING_PAYLOAD_KEYS = ['cause', 'gateKind', 'layer', 'lane', 'declared', 'source', 'degrade', 'problems'];
export function contractMissingEvents(batch, res, lane) {
  const cm = res && typeof res === 'object' ? res.contractMissing : null;
  if (!cm || typeof cm !== 'object') return [];
  const gateKind = typeof cm.gateKind === 'string' ? cm.gateKind : '';
  if (gateKind.length === 0) return [];
  const layer = typeof cm.layer === 'string' ? cm.layer : null;
  const key = gateKind + '@' + (layer ?? '-');
  const events = batch && Array.isArray(batch.events) ? batch.events : [];
  for (const e of events) {
    if (!e || e.type !== EVT.EVT_GATE_CONTRACT_MISSING) continue;
    if (String(e.gateKind ?? '') + '@' + (e.layer ?? '-') === key) return [];
  }
  return [{
    payload: {
      ...pickPayload(CONTRACT_MISSING_PAYLOAD_KEYS, cm),
      cause: typeof cm.cause === 'string' ? cm.cause : 'undeclared',
      gateKind,
      layer,
      lane: cm.lane ?? lane ?? null,
      declared: cm.declared === true,
      problems: Array.isArray(cm.problems) ? [...cm.problems] : [],
    },
  }];
}

export function countConsecutiveFailedSettles(events) {
  const evs = events ?? [];
  let count = 0;
  for (let i = evs.length - 1; i >= 0; i--) {
    const e = evs[i];
    if (!e || e.type !== EVT.EVT_MEMBER_SETTLED) continue;
    if (e.to === 'failed') count++;
    else break;
  }
  return count;
}

export function buildEvents(cx) {
  const { onStateChange, log, resolveGateEventTypes } = cx;

  // `schema` = 事件载荷结构版本（`EVT.EVENT_SCHEMA_VERSION`，批 `ext-survey-fix-20261211b` · I-2）：
  //   **纯追加键**、位于 `type` 之后 `...fields` 之前 ⇒ `ts`/`type` 语义与字段覆盖次序均不变
  //   （调用方显式传 `schema` 时仍以其为准，与既有 `...fields` 覆盖行为一致）。
  //   全仓 `events.push(...)` 一律推本函数返回值 ⇒ 仅此一处即覆盖全部事件写入。
  function newEvent(type, fields = {}) {
    return { ts: new Date().toISOString(), type, schema: EVT.EVENT_SCHEMA_VERSION, ...fields };
  }

  function emitStateChange(ev) {
    try { onStateChange?.(ev); } catch { }
  }

  function makeContractMissingSink(getBatch, getLane) {
    return (res) => {
      const batch = getBatch();
      const items = contractMissingEvents(batch, res, getLane());
      if (items.length === 0) return 0;
      const type = resolveGateEventTypes().contractMissing;
      for (const item of items) {
        batch.events.push(newEvent(type, item.payload));
        log.warn?.('[dsh-punky-swarm] gate.contract_missing: ' + item.payload.gateKind + '@' + (item.payload.layer ?? '-')
          + '(lane=' + String(item.payload.lane ?? '-') + ') —— 团队资产未声明该检查项 ⇒ 引擎缺省接管；'
          + '首触留痕，只报一次/批（degrade=' + String(item.payload.degrade?.kind ?? '-') + '）');
      }
      return items.length;
    };
  }

  function escalatePausedWrite(batch, { reason, eventType, fields }) {
    batch.phase = 'paused';
    batch.events.push(newEvent(EVT.EVT_BATCH_PHASE, { from: 'running', to: 'paused', reason }));
    batch.events.push(newEvent(eventType, fields));
  }

  return { newEvent, emitStateChange, makeContractMissingSink, escalatePausedWrite };
}
