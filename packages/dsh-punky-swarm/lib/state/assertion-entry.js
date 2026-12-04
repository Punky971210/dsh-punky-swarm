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

// lib/state/assertion-entry.js —— 交接断言元素的**归一单点**（对象形态 ↔ 字符串形态）。
//
// 为什么需要它：交接断言的载荷自本批起允许两种形态 ——
//   ① 存量字符串：`"下游可直接消费 exec/e1.md"`；
//   ② 结构化对象：`{ claim: "…", verify: "lib/lock.js:117" }`。
// 仓内对同一批 `assertions` 有**四处**读点（写侧过滤 / 真源写入过滤 / 结算期非空判定 /
// 读侧回显与预算），任一处只认字符串就会把对象元素**静默滤空**（实测后果：真源写入抛
// 「contract.assertions 必填」、或结算期入口/出口门误红）。故归一只许一处实现，其余全部复用本模块。
//
// 落点为什么在 `state/` 而不是 `tools/`（与 plan 的「建议」不同，理由可核）：
//   · 消费方横跨两域：`tools/handoff-tools.js`（tools 域）与 `state/store/handoff.js` +
//     `state/gates/helpers.js`（state 域）；
//   · `state -> tools` **不在** `.punky/arch.yml` 的 `rules.allowed` 白名单内（该文件 `:60-114` 逐条列出），
//     归一若落 `tools/` 则 state 侧必须 import ⇒ 新增未授权域对 ⇒ `node scripts/arch-check.mjs` 转红；
//   · 落 `state/` 后：state 侧是同域引用（零新边）、tools 侧是既已放行的 `tools -> state`（`.punky/arch.yml:64`）。
//
// 纯函数契约：零 IO、零 ctx、不 import 任何模块（含 node 内建）。**只做形态归一，不做任何判定** ——
//   「可核性」判定属写侧守卫 `tools/handoff-assert-guard.js#assertionVerdictOf`，不得在此另起一套。

/** 对象形态回显时 claim 与 verify 的分隔串（读侧 `handoff_view` 与预算路径共用，防两处写法漂移）。 */
export const ASSERTION_VERIFY_ARROW = ' \u27f6 '; // ' ⟶ '

/**
 * 把一个断言元素归一到 `{claim, verify, structured}`。
 *
 * @param {unknown} raw
 * @returns {{claim:string, verify:string, structured:boolean}|null}
 *   `null` = 该元素**不携带任何断言内容**（空串 / 只有空白 / 非字符串且非普通对象 / 两键皆空），
 *   调用方据此把它过滤掉（与改动前「`typeof === 'string' && trim().length > 0` 才留」的净效果一致）。
 *   `structured:false` = 存量字符串形态（`claim` 即原串、`verify` 恒空串，**不得**把原串塞进 verify，
 *     否则存量字符串会被判成「结构化但无可核锚点」——那会打断回放，见 AC-A-1 的 W-5 对照）。
 *   `structured:true`  = 对象形态。两键缺失一律降级为空串（**不抛、不丢元素**）：缺失本身是
 *     「可核性判据」的输入（`claim` 空 ⇒ `claim-missing`；`verify` 空 ⇒ `unverifiable`），
 *     在该处判定才能让「缺 verify」与「verify 不是锚点」两读可分。
 */
export function assertionEntryOf(raw) {
  if (typeof raw === 'string') {
    return raw.trim().length > 0 ? { claim: raw, verify: '', structured: false } : null;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const claim = typeof raw.claim === 'string' ? raw.claim : '';
  const verify = typeof raw.verify === 'string' ? raw.verify : '';
  // 多余键一律忽略（A-1）；两键皆空 ⇒ 该元素无内容，与空串同待遇。
  if (claim.trim().length === 0 && verify.trim().length === 0) return null;
  return { claim, verify, structured: true };
}

/**
 * 把一个断言元素渲染成**可读字符串**（读侧回显 / 预算路径的唯一形态）。
 *
 * 为什么不能直接 `String(x)` / `join()`：对象会退化成 `"[object Object]"`，
 *   `comms/inject-budget.js#applyInjectionBudget` 见非字符串即原样返回（`:104`）⇒ 预算面静默失效。
 * 非携带内容的元素返回空串（调用方已在过滤阶段剔除，此处只是兜底）。
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function assertionTextOf(raw) {
  const entry = assertionEntryOf(raw);
  if (entry === null) return '';
  if (entry.structured !== true) return entry.claim;
  return entry.verify.trim().length > 0 ? entry.claim + ASSERTION_VERIFY_ARROW + entry.verify : entry.claim;
}
