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

// `member.dispatch` 事件的**唯一读取点**。
//
// 为什么单点：此前五个消费面（派发绑定 / 交接授权 / lane 反查 / 自动结算 / 索引重建）各写一遍
//   扫描循环，而「取最近一次」与「取首个命中」两种口径在代码里长得一模一样 —— 读代码看不出差别，
//   改一处就会静默改掉派发归属。⇒ 口径升为**显式参数**（`order` / 专门的 `firstDispatchOfSession`），
//   调用点必须自己声明要哪一种。
//
// 【批 `punky-guard-writeface-20261129` · lane workset-writedomain】**枚举面也收进本文件**：
//   「worker 会话 → 本批」的反查原先只存在 `lib/engine/dispatch-bind.js#laneBindingOf` 一处，
//   而 D13 写域判定（`lib/guard/**` 墙）也需要同一反查 —— 但 guard 墙**不得** import engine 墙。
//   ⇒ 把「枚举 `listAllBatches` + 逐批 `readBatch` + `firstDispatchOfSession` 首个命中」上提为本文件的
//   `firstBatchBindingOfSession` / `firstBatchRecordOfSession`（**同一个内部循环**，两个薄出口），
//   engine 的 `laneBindingOf` 改为委托 ⇒ 口径**同源**，不会出现第二份实现。
//   失败留痕（`batch-enum-failed:` / `batch-read-failed:`）随枚举一起上提，文案逐字不变。

const DISPATCH_TYPE = 'member.dispatch';

const asSessionId = (v) => (typeof v === 'string' && v.length > 0 ? v : null);

/** 全量事件 → 派发记录（保持事件序；缺 lane 或 workerSessionId 的一律丢弃）。 */
export function dispatchRecordsOf(events) {
  const out = [];
  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev || ev.type !== DISPATCH_TYPE) continue;
    if (typeof ev.lane !== 'string' || ev.lane.length === 0) continue;
    if (typeof ev.workerSessionId !== 'string' || ev.workerSessionId.length === 0) continue;
    out.push(ev);
  }
  return out;
}

/** lane 的期望 worker 会话。
 *  @param {'latest'|'first'} [order] `latest`（缺省）= 重派以最后一条为准；`first` = 首派归属。 */
export function expectedWorkerSessionOf(batch, lane, order = 'latest') {
  if (typeof lane !== 'string' || lane.length === 0) return null;
  const hits = dispatchRecordsOf(batch?.events).filter((ev) => ev.lane === lane);
  if (hits.length === 0) return null;
  return (order === 'first' ? hits[0] : hits[hits.length - 1]).workerSessionId;
}

/** 某 worker 会话被派发过的 lane（首次出现序，已去重）。 */
export function workerLanesOf(batch, sessionId) {
  if (typeof sessionId !== 'string' || sessionId.length === 0) return [];
  const lanes = dispatchRecordsOf(batch?.events)
    .filter((ev) => ev.workerSessionId === sessionId)
    .map((ev) => ev.lane);
  return [...new Set(lanes)];
}

/** 某 worker 会话的**首个**派发记录（「首个命中」口径的专用入口；跨批由调用方自行遍历）。
 *  与 `expectedWorkerSessionOf(..., 'latest')` 是两种口径 —— 需要「最近」的调用点不得用本函数。 */
export function firstDispatchOfSession(batch, sessionId) {
  if (typeof sessionId !== 'string' || sessionId.length === 0) return null;
  return dispatchRecordsOf(batch?.events).find((ev) => ev.workerSessionId === sessionId) ?? null;
}

/** 派发记录里的 owner 会话 id（字段口径单点；engine 侧的 `ownerSessionIdOf` 转调此函数）。 */
export function dispatchOwnerSessionIdOf(record) {
  return asSessionId(record?.ownerSessionId);
}

/**
 * 跨批枚举 + 首个命中：`visit(ownerSessionId, batchId, batch)` 返回 `true` 即停止。
 *
 * 失败留痕两态**必须可辨**（`degrade-warns.test.js` 的 S-4 锁定）：
 *   · 枚举失败 ⇒ 一条 `batch-enum-failed:` warn 后**整体放弃**（返 null，调用方按「无绑定」降级）；
 *   · 单批读坏 ⇒ 一条 `batch-read-failed:` warn 后**跳过该批继续**（其余批仍可命中）；
 *   · 正常但无命中 ⇒ **零 warn**（否则无法区分「没有」与「坏了」）。
 * @returns {boolean} true = visit 命中并停止
 */
function forEachBatchCandidate(store, sessionId, logger, visit) {
  if (!sessionId || !store || typeof store.listAllBatches !== 'function') return false;
  let all = [];
  try {
    all = store.listAllBatches() ?? [];
  } catch (e) {
    logger?.warn?.('[dsh-punky-swarm] batch-enum-failed: ' + String(e?.message ?? e)
      + '（laneBindingOf · session=' + sessionId + '）⇒ 返 null；这是**枚举失败**，不是「无批绑定」');
    return false;
  }
  for (const { sessionId: ownerSession, batchId } of all) {
    let b = null;
    try {
      b = store.readBatch(ownerSession, batchId);
    } catch (e) {
      logger?.warn?.('[dsh-punky-swarm] batch-read-failed: ' + String(ownerSession) + '/' + String(batchId)
        + '（' + String(e?.message ?? e) + '）⇒ 跳过该批继续；这是**读失败**，不是「批不存在」');
      continue;
    }
    if (visit(ownerSession, batchId, b) === true) return true;
  }
  return false;
}

/**
 * 某 worker 会话**首个命中**的批绑定（口径 = `listAllBatches` + `readBatch` + `firstDispatchOfSession`）。
 *
 * 返回形状与 `lib/engine/dispatch-bind.js#laneBindingOf` **逐字一致**：枚举键恒 3 键
 * （`sessionId` / `batchId` / `lane`），`ownerSessionId` 为**非枚举**自有属性
 * （`test/f1-dispatch-owner-backfill.test.js` 锁定「枚举键恒 3 键」）。
 * @param {{listAllBatches?: Function, readBatch?: Function}|null|undefined} store
 * @param {string} sessionId
 * @param {object} [logger]
 * @returns {{sessionId: string, batchId: string, lane: string}|null}
 */
export function firstBatchBindingOfSession(store, sessionId, logger) {
  if (!sessionId || !store || typeof store.listAllBatches !== 'function') return null;
  let out = null;
  forEachBatchCandidate(store, sessionId, logger, (ownerSession, batchId, batch) => {
    const hit = firstDispatchOfSession(batch, sessionId);
    if (!hit) return false;
    const bind = { sessionId: ownerSession, batchId, lane: hit.lane };
    const owner = dispatchOwnerSessionIdOf(hit);
    if (owner) {
      Object.defineProperty(bind, 'ownerSessionId', {
        value: owner, enumerable: false, writable: true, configurable: true,
      });
    }
    out = bind;
    return true;
  });
  return out;
}

/**
 * 某 worker 会话**首个命中**的批 + **批真源本体**（D13 写域声明读入口用）。
 *
 * 与 `firstBatchBindingOfSession` 共用**同一内部循环**（口径同源）；差别只在出口多带 `batch`，
 * 免得调用方再读一次真源（少一次 IO，也避免两次读之间真源被改）。
 * @returns {{sessionId: string, batchId: string, lane: string, batch: object|null}|null}
 */
export function firstBatchRecordOfSession(store, sessionId, logger) {
  if (!sessionId || !store || typeof store.listAllBatches !== 'function') return null;
  let out = null;
  forEachBatchCandidate(store, sessionId, logger, (ownerSession, batchId, batch) => {
    const hit = firstDispatchOfSession(batch, sessionId);
    if (!hit) return false;
    out = { sessionId: ownerSession, batchId, lane: hit.lane, batch };
    return true;
  });
  return out;
}
