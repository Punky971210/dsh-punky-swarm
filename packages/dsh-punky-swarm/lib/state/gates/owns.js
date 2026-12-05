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
// 题二 **exec 派发门**（批 `infra-guards` · lane `guard-impl`；判据源 =
//   `plan/infra-speclang.yaml` 的 `modularity_design.modules[owns_dispatch_gate]`）。
//
//   **纯判定**：零写盘 / 零事件 / **不读文件**（C-IG-22 保持门纯度、可单测）。
//   拒/放之后的「落事件 + `commitBatch` + throw」三件事归调用方（`state/store/member.js` 的 G2 插点），
//   与 entry / targets / command / checkpoints / settle-output / acceptance-coverage 诸门**同款契约**
//   ⇒「拒态零写入」可机械复验（C-IG-21）。
//
// ── 判定树（顺序固定；⓪ 层谓词优先于一切码）─────────────────────────────────────────────────────
//   ⓪ `task.layer !== 'exec'` ⇒ `{ok:true, enabled:false, code:null}`（零事件零写入）
//      —— **这一条是死锁解法（B-1）**：`owns[]` 经 `buildWavePlan` **建批期**写入，而台账只能从规格抽
//      （规格由 plan 层 lane 产出）⇒ 若门对 plan 层也启用，则产规格的那条 lane 自己必被
//      `GATE_OWNS_UNRECORDED` 拒 ⇒ 规格产不出 ⇒ 台账永远落不了。plan 层消费的是摸底卡/规格，
//      **此时台账本就未生成**，要求它有台账等于要求未卜先知；exec 层才是「规格列了要有人做」的承接方。
//   ① 批级 `enabled=false`（既无非空 `owns[]` 也无台账）⇒ `{ok:true, enabled:false, code:null}`
//      —— 存量批与无关批零感知（C-IG-5；本批 p-b/p-c/p-d 实测 `owns_decl=0` / `owns_ledger=false`）。
//   ② 有台账但 `requiredCreated` 为空且无 `noRequirementReason` ⇒ `GATE_OWNS_UNRECORDED`
//      —— 空集必须带理由，否则等于静默关掉守卫（R-24）。
//   ③ 有 `owns[]` 声明但**无台账** ⇒ `GATE_OWNS_UNRECORDED`（防「声明了但没算」，R-15）。
//   ④ **台账陈旧**：调用方传入的 `currentSpecSha` ≠ 台账 `source.sha256` ⇒ `GATE_OWNS_STALE_SOURCE`
//      —— 规格改过而未重落账，旧台账不可再当判据（R-22 / C-IG-24）。
//      **不得**并入 `GATE_OWNS_UNRECORDED`（修复动作不同：一个要落账、一个要重落账），
//      该态下也**不得混报** `GATE_OWNS_ORPHAN`（C-IG-24）。
//   ⑤ `blocking` 非空 ⇒ `GATE_OWNS_ORPHAN`，`problems` 逐条 = 「路径（无 lane 认领）」（R-9）。
//   ⑥ 否则 `ok`，并把 `reportOnly` / `duplicateOwners` / `deadWaiver` 原样带出（供调用方落事件与回显）。
//
// ── 门序 ───────────────────────────────────────────────────────────────────────────────────────
//   entry 门 → G1 checkpoint 派发门 → **本门（G2）**。放在 checkpoint 之后，避免两个码同时出现
//   （与既有 G1 的「门序」纪律一致）。

import { taskOf } from './detect.js';
import { scanOwnsCoverage } from '../owns-coverage.js';

// 码名口径：**逐字内联** `code: 'GATE_OWNS_*'`，不走常量间接 —— 形态理由 =「码要能被 grep 与人工审查
//   逐处认出」。原依据 `scripts/check-vocab-counts.mjs` 已于 2026-12-01 退役（批 `punky-slim-retire-20261201` ·
//   用户裁决 P-09）并**已归档**到 `scripts/_archive/punky-slim-retire-20261201/`，其守护面「发射码 ⊆ 词表」
//   当前**无任何机检守护**（口径见 `test/accept-pack2-vocabulary.test.js:205-214`）⇒ 常量间接不再是「被机检漏掉」，
//   而是**人工核时看不见**（同样假绿）。
//   历史读数（前机检在役期 `@6b7d804`）：「`code: 'GATE_…'` 字面量 ∪ `throw new Error('GATE_…: …')`」之外
//   的形态不进入发射码集合；`AC-IG-19` 的「发射码 57→60」即该期读数，**非现役判据**。

// 两条修复动作文案（R-9 要求拒消息逐条给出；工具面与门面**同源引用**，禁各写一份）。
export const OWNS_REPAIR_ACTIONS = Object.freeze([
    '补认领：`batch_tasks_add` 新增（或在建批时一并声明）带 `owns[]` 的 exec lane，把该路径写进它的 `owns[]`',
    '显式豁免：在规格 `impacted_files.created_waivers[]` 逐条登记（四要素 path/reason/approved_by/at），再由 `owns_coverage` 重落账',
]);

function flatTasksOf(batch) {
    const wp = Array.isArray(batch?.wavePlan) ? batch.wavePlan : [];
    const out = [];
    for (const w of wp) {
        if (!w || !Array.isArray(w.tasks)) continue;
        for (const t of w.tasks) if (t && typeof t === 'object') out.push(t);
    }
    return out;
}

function ownsDeclaredAnywhere(tasks) {
    for (const t of tasks) {
        if (!Array.isArray(t.owns)) continue;
        if (t.owns.some((x) => typeof x === 'string' && x.trim().length > 0)) return true;
    }
    return false;
}

/** 未启用 / 不适用时的**同形**放行返回（`enabled:false, code:null`，零事件零写入）。 */
function notEnabled(report) {
    return {
        ok: true,
        enabled: false,
        code: null,
        problems: [],
        reportOnly: [],
        waived: [],
        duplicateOwners: [],
        deadWaiver: [],
        staleSource: false,
        stats: report?.stats ?? { required: 0, waived: 0, covered: 0, blocking: 0, reportOnly: 0 },
    };
}

/**
 * 门的工厂（与 `lib/state/gates/*.js` 同款：`buildX(cx) => { checkXGate }`）。
 * 本门不消费 `cx` 的任何槽位（无 IO、无 flows 读取）—— 形参保形以维持装配同构。
 */
export function buildOwns() {
    /**
     * @param {string} sessionId 会话（仅用于与其它门同形；本门不读盘）
     * @param {string} batchId 批次
     * @param {object} batch 批对象（只读）
     * @param {string} lane 目标 lane
     * @param {string|null} currentSpecSha 派发点读规格后传入的当前 sha256；`null` = 无规格可读（此时不判 stale）
     */
    function checkOwnsDispatchGate(sessionId, batchId, batch, lane, currentSpecSha = null) {
        const t = taskOf(batch, lane);
        // ⓪ lane 层谓词（B-1 死锁解法；优先于一切码）
        if (!t || t.layer !== 'exec') return notEnabled(null);

        const tasks = flatTasksOf(batch);
        const ledger = batch && batch.owns && typeof batch.owns === 'object' ? batch.owns : null;
        const declared = ownsDeclaredAnywhere(tasks);

        // ① 批级 enabled=false ⇒ 零感知
        if (ledger === null && !declared) return notEnabled(null);

        const report = scanOwnsCoverage({ tasks, ledger, currentSpecSha });
        const tail = {
            reportOnly: report.reportOnly,
            waived: report.waived,
            duplicateOwners: report.duplicateOwners,
            deadWaiver: report.deadWaiver,
            staleSource: report.staleSource,
            stats: report.stats,
        };

        // ② 空 required 且无理由（台账存在时的静默关守卫形态）
        if (ledger !== null) {
            const required = Array.isArray(ledger.requiredCreated) ? ledger.requiredCreated : [];
            const reason = typeof ledger.noRequirementReason === 'string' ? ledger.noRequirementReason.trim() : '';
            if (required.length === 0 && reason.length === 0) {
                return {
                    ok: false, enabled: true, code: 'GATE_OWNS_UNRECORDED', ...tail,
                    problems: [
                        '台账 `requiredCreated` 为空且未给 `noRequirementReason`（空集无由 = 静默关掉守卫）',
                        ...OWNS_REPAIR_ACTIONS,
                    ],
                };
            }
        }

        // ③ 有 owns[] 声明但无台账
        if (declared && ledger === null) {
            return {
                ok: false, enabled: true, code: 'GATE_OWNS_UNRECORDED', ...tail,
                problems: [
                    '批内有 `owns[]` 认领声明，但 `batch.owns` 台账缺失（declared but unrecorded）⇒ 无法判覆盖',
                    '修复：跑 `owns_coverage` 落账（把规格 `impacted_files.created[]` 机械抽取为 `requiredCreated` 并绑定规格 sha256）',
                ],
            };
        }

        // ④ 台账陈旧（规格改过而未重落账）
        if (report.staleSource) {
            return {
                ok: false, enabled: true, code: 'GATE_OWNS_STALE_SOURCE', ...tail,
                problems: [
                    '台账陈旧：门拿到的 `currentSpecSha` 与台账 `source.sha256` 不等（规格改过而未重落账）',
                    '修复：重跑 `owns_coverage` 落账，使台账重新绑定当前规格版本',
                ],
            };
        }

        // ⑤ 有孤儿（blocking 非空）
        if (report.blocking.length > 0) {
            return {
                ok: false, enabled: true, code: 'GATE_OWNS_ORPHAN', ...tail,
                problems: [
                    ...report.blocking.map((p) => p + '（无 lane 认领）'),
                    ...OWNS_REPAIR_ACTIONS,
                ],
            };
        }

        // ⑥ 通过
        return { ok: true, enabled: true, code: null, problems: [], ...tail };
    }

    return { checkOwnsDispatchGate };
}
