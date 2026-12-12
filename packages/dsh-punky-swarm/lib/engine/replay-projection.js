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

// lib/engine/replay-projection.js —— I-2「事件 schema 版本化 + **只读** replay 投影」
// ─────────────────────────────────────────────────────────────────────────────
// 【批 `ext-survey-fix-20261211b` · lane `e2-i2` · 判据源 `plan/spec.md` §4.2】
// 【批 `anomaly-closure-and-i4-verify-20261212` · lane `e1-anomaly` · 判据源 `plan/spec.md` §方案 A-1…A-4】
//   F-02/F-03/F-04 闭集收口：`anomalies[].kind` 4 → 6（+ `schema-invalid` / `mixed-schema`）、
//   `source` 2 → 3（+ `initial`）；**声明段与实现同批同改**，不留第二套真源。
//
// **本模块是纯函数面**：零 IO、零事件写入、零派发、**不改入参**（不 import `state/store.js`、
//   不 import `state/store/member.js`、不 `push` 任何事件）⇒ 可对任意批对象反复投影，
//   投影本身不产生任何状态变更。写面（谁落盘、谁推进）**不在本模块**。
//
// 返回**恰好四键**：`{ verdict, lanes, anomalies, schemaVersion }`。
//
// ── 闭集声明（本模块的读面契约，改动须同改本段）──────────────────────────────────
// ① `verdict` 闭集（`VERDICT_VALUES`，只按 **lane 面**折叠；批相位 `batch.phase` 是独立读面，
//    不入本闭集 —— 相位失配由 `replay-verify.js#replayVerifyVerdict` 管，本函数不重复判）：
//      无任何 lane                ⇒ 'unknown'
//      存在非终态 lane            ⇒ 'running'（优先级最高：还在跑就没终态结论）
//      全终态且有 'conflict'      ⇒ 'conflict'
//      否则有 'failed'            ⇒ 'failed'
//      否则有 'merged'            ⇒ 'merged'
//      否则（全 'skipped'）       ⇒ 'skipped'
// ② 每条 lane 记录形状（`lanes` 为按 lane id 字典序排序的数组，保证投影可复算）：
//      `{ lane: string, state: string, terminal: boolean, events: number, source: 'events'|'declared'|'initial' }`
//    · `state`  = `member.settled` 事件折叠出的末态；该 lane **无**此类事件时回落 `batch.lanes[lane]`
//                 声明态（批次恢复会把 lane 直写 `idle` 而不发 `member.settled`，此时只能读声明态）；
//    · `events` = 该 lane 的事件条数（整数计数，**不是**正文搬运）；
//    · `source` = `state` 的取值来源，三值**穷尽且互斥**，与 `state` 的三个来源一一对应，不猜：
//      `'events'`   = 折叠态（`member.settled` 有该 lane 的末态）；
//      `'declared'` = 声明态（无折叠态，且 `batch.lanes[lane]` 是非空字符串）；
//      `'initial'`  = 常量初值（折叠态与声明态皆无 ⇒ `state` 取 `INITIAL_LANE_STATE`，
//                     此时来源**不是**批声明，旧实现标 `'declared'` 是读数失真）。
// ③ `anomalies` 闭集（`ANOMALY_KINDS`，元素形如 `{ kind, ... }`；无异常时 **`[]`**）：
//      `malformed-event`    事件非对象 / `type` 非非空字符串           → `{ kind, index, reason }`
//      `unknown-lane`       `member.settled` 的 lane 非法或不在批声明内 → `{ kind, index, lane }`
//      `illegal-transition` `member.settled` 的 to 不在成员态闭集内，
//                           或 from→to 在迁移表里非法                 → `{ kind, index, lane, from, to }`
//      `legacy-schema`      批内有事件但**无一**带合法 `schema`    → `{ kind, count, schemaVersion: 0 }`
//                           （语义 = 「本批无可用版本」，**不是**「结构完好但属旧格式」）
//      `schema-invalid`     事件的 `schema` 键**在场**但值不满足「整数且 >= 1」
//                           （字符串版本 / 浮点 / `0` / 负数）        → `{ kind, index, schema }`
//      `mixed-schema`       批内**部分**事件带合法 `schema`、部分不带  → `{ kind, bearing, total, schemaVersion }`
//    · 顺序 = 按事件序的逐事件异常，其后（若触发）为批级聚合槽：
//      `legacy-schema` 与 `mixed-schema` 二者**互斥**（`schemaBearing === 0` vs `> 0`，构造上不可能同真）；
//      `schema-invalid` 是**逐条**定位（哪条错、错成什么），`legacy-schema` 回答批级「整批有没有可用版本」，
//      故「全部事件都带非法 schema」的批会同时得到逐条 `schema-invalid` + 一条 `legacy-schema`（分工既定，非缺陷）。
//      两个批级槽**只答版本面、不答结构面**：全畸形批同样得一条 `legacy-schema`，
//      结构损坏一律看带 `index` 的 `malformed-event`；`count` / `total` 均**不是**「损坏事件数」。
//    · **取值域只覆盖 JSON 可表达值**（键缺席 / null / 数字 / 字符串 / 布尔 / 对象 / 数组）：
//      `newEvent` 恒写整数版本、批文件经 `JSON.parse` 读入 ⇒ `undefined` / `NaN` 在该链路上不可产生，
//      以内存构造传入时其读面表现（`schema` 键消失 / 变 `null`）属序列化属性，不构成判据缺陷。
//    · `illegal-transition` 只在「to 非法」或「from/to 皆为合法态且迁移表判非法」时记，
//      `from` 缺失/非法**不**记判据（宁漏不误：本模块不是门，不承担拒态语义）。
// ④ `schemaVersion` = 批内事件**合法** `schema` 字段的**最大值**；无任何事件带该字段（旧批）⇒ **`0`**，
//    **不抛错**（旧批全量仍可投影，`verdict` / `lanes` 照常算出）。
//    非法 `schema`（非整数或 `< 1`）**不计入** `schemaBearing` / `schemaVersion`（仅合法值参与取最大值），
//    只产一条逐条 `schema-invalid`；键**缺席**（旧批常态）⇒ 不产该异常，行为与旧版逐字一致。
//
// 【单点复用】成员态闭集 / 终态判定 / 迁移表**一律引** `lib/schema.js`（`MEMBER_STATES` /
//   `isMemberTerminal` / `canTransitionMember`），本模块**不另立字面量表**（禁第二套真源，
//   与 `lib/engine/replay-verify.js` 同口径）。
// 【命名避碰】`schemaVersion` 是**本投影的读面键名**；`scripts/dev/test-chain.mjs` 的 `READOUT`
//   另有一个同名键（测试链读面版本），二者**语义无关**，勿互相引用。

import { MEMBER_STATES, isMemberTerminal, canTransitionMember } from '../schema.js';
import { EVT_MEMBER_SETTLED } from '../state/event-types.js';

/** `verdict` 闭集（声明见文件头 ①；`Object.freeze` 兜运行期误改）。 */
export const VERDICT_VALUES = Object.freeze(['merged', 'failed', 'skipped', 'conflict', 'running', 'unknown']);

/** `anomalies[].kind` 闭集（声明见文件头 ③；前四值位置不动，新增两值追加在后）。 */
export const ANOMALY_KINDS = Object.freeze([
  'malformed-event', 'unknown-lane', 'illegal-transition', 'legacy-schema', 'schema-invalid', 'mixed-schema',
]);

/** 成员态初始态：取 `lib/schema.js#MEMBER_STATES` 首项（`pending`），不另写字面量。 */
const INITIAL_LANE_STATE = MEMBER_STATES[0];

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function eventsOf(batch) {
  const evs = isPlainObject(batch) ? batch.events : null;
  return Array.isArray(evs) ? evs : [];
}

function declaredLanesOf(batch) {
  const lanes = isPlainObject(batch) ? batch.lanes : null;
  return isPlainObject(lanes) ? lanes : {};
}

/**
 * 只读 replay 投影：把批对象折叠成 `{ verdict, lanes, anomalies, schemaVersion }`。
 *
 * **纯函数**：不读盘、不写盘、不 push 事件、不改入参；入参为 `null` / 非对象 / 残批时按「空批」投影
 *   （`verdict: 'unknown'`、`lanes: []`、`anomalies: []`、`schemaVersion: 0`）而**不抛错**。
 *
 * @param {unknown} batch 批次对象（含 `events: Array` 与 `lanes: Record<string, string>`）
 * @returns {{ verdict: string, lanes: Array<{lane: string, state: string, terminal: boolean, events: number, source: string}>, anomalies: Array<Record<string, unknown>>, schemaVersion: number }}
 */
export function projectReplay(batch) {
  const events = eventsOf(batch);
  const declaredLanes = declaredLanesOf(batch);

  const anomalies = [];
  const foldedState = {};   // lane → member.settled 折叠末态
  const laneEventCount = {}; // lane → 事件条数
  let schemaVersion = 0;
  let schemaBearing = 0;

  for (let index = 0; index < events.length; index++) {
    const ev = events[index];
    if (!isPlainObject(ev)) {
      anomalies.push({ kind: 'malformed-event', index, reason: 'not-an-object' });
      continue;
    }
    const type = ev.type;
    if (typeof type !== 'string' || type.length === 0) {
      anomalies.push({ kind: 'malformed-event', index, reason: 'missing-type' });
      continue;
    }

    // 键**在场**才进版本判定：值须「整数且 >= 1」才算合法（非法值不静默落旧批，也不计入版本）。
    if (Object.hasOwn(ev, 'schema')) {
      const rawSchema = ev.schema;
      if (Number.isInteger(rawSchema) && rawSchema >= 1) {
        schemaBearing += 1;
        if (rawSchema > schemaVersion) schemaVersion = rawSchema;
      } else {
        // 逐条定位「哪条错、错成什么」；`schema` 记原值不转换（`'1'` 仍是字符串）。
        // 该事件**不**跳过后续处理（与 `malformed-event` 的 continue 语义相反）：
        // 它若是 `member.settled`，其态折叠照常发生。
        anomalies.push({ kind: 'schema-invalid', index, schema: rawSchema });
      }
    }

    const lane = typeof ev.lane === 'string' && ev.lane.length > 0 ? ev.lane : null;
    if (lane !== null) laneEventCount[lane] = (laneEventCount[lane] ?? 0) + 1;

    if (type !== EVT_MEMBER_SETTLED) continue;

    // lane 归属：批声明了 lane 集合时，settled 事件的 lane 必须在其中（批声明为空 ⇒ 不判，避免对
    //   最小手工夹具假红）。
    const declaredKeys = Object.keys(declaredLanes);
    if (lane === null) {
      anomalies.push({ kind: 'unknown-lane', index, lane: null });
    } else if (declaredKeys.length > 0 && !Object.hasOwn(declaredLanes, lane)) {
      anomalies.push({ kind: 'unknown-lane', index, lane });
    }

    const to = ev.to;
    const fromState = Object.hasOwn(foldedState, lane ?? '') ? foldedState[lane] : INITIAL_LANE_STATE;
    if (typeof to !== 'string' || !MEMBER_STATES.includes(to)) {
      anomalies.push({ kind: 'illegal-transition', index, lane, from: fromState, to: to ?? null });
      continue;
    }
    const from = typeof ev.from === 'string' && MEMBER_STATES.includes(ev.from) ? ev.from : fromState;
    if (!canTransitionMember(from, to)) {
      anomalies.push({ kind: 'illegal-transition', index, lane, from, to });
    }
    if (lane !== null) foldedState[lane] = to;
  }

  // 旧批（有事件但无一带合法 schema）⇒ 一条**聚合**异常，不按事件逐条刷屏；空事件批不算异常。
  if (events.length > 0 && schemaBearing === 0) {
    anomalies.push({ kind: 'legacy-schema', count: events.length, schemaVersion: 0 });
  }
  // 混合批（部分事件带合法 schema、部分不带）⇒ 一条**聚合**异常；与 `legacy-schema` 互斥
  //   （`schemaBearing === 0` vs `> 0`）。`total` 取事件总数（含 malformed 事件：它必不携带合法
  //   schema ⇒ 参与混合判定在语义上正确），`schemaVersion` 取本批最终值。
  if (events.length > 0 && schemaBearing > 0 && schemaBearing < events.length) {
    anomalies.push({ kind: 'mixed-schema', bearing: schemaBearing, total: events.length, schemaVersion });
  }

  const laneNames = [...new Set([
    ...Object.keys(declaredLanes),
    ...Object.keys(foldedState),
    ...Object.keys(laneEventCount),
  ])].sort();

  const lanes = laneNames.map((lane) => {
    const fromEvents = Object.hasOwn(foldedState, lane) ? foldedState[lane] : null;
    const declared = typeof declaredLanes[lane] === 'string' && declaredLanes[lane].length > 0 ? declaredLanes[lane] : null;
    const state = fromEvents ?? declared ?? INITIAL_LANE_STATE;
    // 来源三值穷尽且互斥，与 `state` 的三个来源一一对应（旧实现把兜底初值也标 'declared'，读数失真）。
    const source = fromEvents !== null ? 'events' : (declared !== null ? 'declared' : 'initial');
    return {
      lane,
      state,
      terminal: isMemberTerminal(state),
      events: laneEventCount[lane] ?? 0,
      source,
    };
  });

  let verdict = 'unknown';
  if (lanes.length > 0) {
    if (lanes.some((l) => !l.terminal)) verdict = 'running';
    else if (lanes.some((l) => l.state === 'conflict')) verdict = 'conflict';
    else if (lanes.some((l) => l.state === 'failed')) verdict = 'failed';
    else if (lanes.some((l) => l.state === 'merged')) verdict = 'merged';
    else verdict = 'skipped';
  }

  return { verdict, lanes, anomalies, schemaVersion };
}
