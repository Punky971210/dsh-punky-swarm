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
// 空产物门族（批 `punky-wave2b-settle-gates-20261125` · lane `E1`；判据源 = 本批 plan spec §方案·三）
//   **纯判定**：零写盘 / 零 git / 零事件 / 零归一化第二实现。
//   事件发射与 `commitBatch` 归调用方（`state/store/member-gates.js` 的 `runMergedGateChain`），
//   与 entry / exit / targets / command / checkpoints 诸门**同款契约** ⇒「拒前零写入」才可机械复验。
//
// ── 判据（两条子判据**并判**，不短路；problems 逐条留全）─────────────────────────────────────
//   ① note 轴：`typeof note === 'string' ? note.trim() : ''` 非空。
//     `merged` 此前**没有任何** note 要求（`GATE_SETTLE_NOTE_MISSING` 只管 failed/skipped/conflict，
//     且其注释明写 merged 不受约束）⇒ 本门填的正是这个缺口，不是第二份实现。
//     口径（Leader 裁决，本批 spec §附二 第 3 条）：note 轴对 audit lane **一致适用**（不豁免）——
//     本门语义是「不许拿空东西宣布完成」，而 note 是「本次结论是什么」的最小证据。
//   ② 在场轴：`produce ∪ outputs`（去重单点 = `declaredArtifactsOf`）逐件过 `presenceOfArtifact`，
//     **至少一件** `ok`。在场判据**只经** `presenceOfArtifact`（`presenceJudge` 的唯一薄壳）——
//     本门**禁**自己 `statSync` / 判根内，否则即第二套在场判据。
//     ⇒ `empty-reason: <非空文本>` 这一既有空内容合法通道**不被本门推翻**（在场判据返回 ok 即算在场）。
//
// ── 豁免与降级（全部**显式**，不静默）────────────────────────────────────────────────────────
//   · `smokeOf(batch)` ⇒ `{ ok:true, skipped:'smoke' }`（整条豁免；smoke 由批事件判定，不读字段）
//   · lane 不在 `wavePlan.tasks` ⇒ `skipped:'lane-not-in-plan'`（不抢答 exit 门的 `GATE_LANE_NOT_IN_PLAN`）
//   · `declared.length === 0`（零声明 lane）⇒ 只判 ① note 轴 ＋ `skipped:'no-declarations'`
//     （显式降级：**仍可因 note 空而拒**）
//
// ── 链上可达性（诚实登记，见本批 spec §方案·三 第 3 条）──────────────────────────────────────
//   exit 门对 exec/audit 已**逐件**判在场 ⇒ 子判据② 在真实 merged 链上难以触发（需要「exit 门放过了
//   但此刻产物全不在场」的中间态）。本门链上真实生效面 = **① note 轴** ＋ 零声明 lane 的 ① 轴；
//   ② 的生效面 = 纯函数直接调用与门序变动兜底。**禁**据此宣称「两轴都在链上生效」（假绿声明）。
import { taskOf, smokeOf } from './detect.js';

export function buildSettleOutput(cx) {
  const { declaredArtifactsOf, presenceOfArtifact } = cx;

  /**
   * merged 唯一通路上的空产物门（**拒**，码 `GATE_SETTLE_EMPTY_OUTPUT`）。
   * ⚠ 本门**只在 merged 链**（`runMergedGateChain`）被调用 ⇒「`to === 'merged'`」由调用位置结构性保证。
   * @param {string} sessionId
   * @param {string} batchId
   * @param {object} batch 已读批次对象（本函数**不改它**）
   * @param {string} lane
   * @param {string|null} note 调用方原样透传的 `member_settle` note（**不做任何归一化**）
   * @returns {{ok:boolean, lane:string, code:string|null, problems:string[], declared:string[],
   *   present:string[], skipped:'smoke'|'no-declarations'|'lane-not-in-plan'|null}}
   */
  function checkSettleOutputGate(sessionId, batchId, batch, lane, note = null) {
    const t = taskOf(batch, lane);
    if (!t) {
      return { ok: true, lane, code: null, problems: [], declared: [], present: [], skipped: 'lane-not-in-plan' };
    }
    if (smokeOf(batch)) {
      return { ok: true, lane, code: null, problems: [], declared: [], present: [], skipped: 'smoke' };
    }
    const declared = declaredArtifactsOf(t);
    const problems = [];
    // ① note 轴（所有 lane 一致适用，含 audit；smoke 批已在上面整条豁免）
    const noteText = typeof note === 'string' ? note.trim() : '';
    if (noteText.length === 0) {
      problems.push('note 去空白后为空（实测 note=' + JSON.stringify(note ?? null) + '）：'
        + '`member_settle` 的 `note` 必须交代「本 lane 交了什么、结论是什么」'
        + '（空东西不得宣布完成；note 是本次结论的最小证据）'
        + '【怎么做】note 写一句话实质：改了什么 / 验了什么 / 结论（只留元数据，不搬产物正文）。');
    }
    // ② 在场轴（只经 presenceOfArtifact，禁第二套在场判据）
    const present = [];
    const absent = [];
    for (const p of declared) {
      const v = presenceOfArtifact(sessionId, batchId, t.layer ?? null, p);
      if (v.ok) present.push(p);
      else absent.push(p);
    }
    if (declared.length > 0 && present.length === 0) {
      problems.push('声明产物无一在场（`produce ∪ outputs` 共 ' + declared.length + ' 件，逐件判在场后为 0 件）：'
        + '[' + absent.join(', ') + ']——「声明了但一件都没交」不得 merged'
        + '【怎么做】至少交一件声明的产物到批次产物根对应路径（相对路径按 `<产物根>/<声明路径>` 解析；`/` 结尾按目录判且须非空）。');
    }
    const skipped = declared.length === 0 ? 'no-declarations' : null;
    if (problems.length > 0) {
      // 码以**行内字符串字面量**形态出现（`code: 'GATE_…'`）。**禁**改成标识符/常量引用：
      //   原依据 `scripts/check-vocab-counts.mjs` 已于 2026-12-01 退役（批 `punky-slim-retire-20261201` · 用户裁决 P-09）
      //   并**已归档**到 `scripts/_archive/punky-slim-retire-20261201/`，其守护面「发射码 ⊆ 词表」
      //   当前**无任何机检守护**（口径见 `test/accept-pack2-vocabulary.test.js:205-214`）；约束语义照旧 =
      //   字面量直陈才可被 grep 与人工审查逐处认出（常量间接让码在扫描面不可见 ⇒ 假绿）。
      //   历史读数（前机检在役期）：改成常量形式后该件仍报发射码 55、缺口 0 —— 记的是当时判据失效的形态，非现役读数。
      return { ok: false, lane, code: 'GATE_SETTLE_EMPTY_OUTPUT', problems, declared, present, skipped };
    }
    return { ok: true, lane, code: null, problems: [], declared, present, skipped };
  }

  return { checkSettleOutputGate };
}
