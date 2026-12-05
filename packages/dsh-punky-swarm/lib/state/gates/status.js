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
import { flowOf, produceFieldsOf, entryRequiresOf } from '../../assembly/flows.js';
import { taskOf } from './detect.js';
import { SUBTASKS_DIALECT } from '../constants.js';
import * as EVT from '../event-types.js';
import fs from 'node:fs';

/**
 * subtask 计数：把「本 lane 声明的 subtask 项数」与「已覆盖的项数」压成一对数字，供 `gate_status` 的
 * lane 行透出（批 `punky-ckpt-followup-20261112` · lane `e1-impl` · s2，闭合 G-06/U-3）。
 *
 * 值域（spec RQ-B2 / C-3）：
 *   · 原料缺失 或 方言 `legacy` ⇒ `{declared: null, covered: null}`（**禁 0**：
 *     `0` 与「声明了 0 项」不可区分，会把 G1 拒派的形状误读成「已声明但没做」）；
 *   · 方言 `subtasks` ⇒ 整数，且 `0 ≤ covered ≤ declared`（`declared === 0` 正是 G1 要拒的形状，**必须能读出来**）。
 * 覆盖口径**逐条对齐 G2 判据⑤**（spec RQ-B3；批 `punky-g2-closeout-20261113` 裁定 H3=A）：
 *   `covered = |declared ∩ 事件面显式 ids|`（未声明的 id 不计入）。
 *   「序贯覆盖」特例已废除 —— 不再有「最新进度走到末项即视作全数覆盖」的第二算式。
 *
 * ⚠ 本函数是两键的**唯一计算处**（读面单点）：工具层 `lib/tools/query-tools.js` 只透出、不再遍历
 *   批对象/事件流（spec RQ-B1 / C-10：`execute` 内禁出现 `declaredSubtasksOf(` / `coveredSubtasksOf(`）。
 * ⚠ 判据原料走 **DI 缝**（`cx.checkpointPrimitives`）而**不是** `import '../resume.js'` —— 后者会
 *   形成 `gates.js → resume.js → wave-plan.js → gates.js` 环，破 `esm-first-eval` 全仓无环不变量（C-1）。
 * @param {object} batch 已读批次对象（纯读，不改）
 * @param {string} lane
 * @param {{dialectOfLane?:Function, declaredSubtasksOf?:Function, coveredSubtasksOf?:Function}|null} prims
 * @returns {{declared: number|null, covered: number|null}}
 */
function subtaskCountsOf(batch, lane, prims) {
    if (!prims || typeof prims.dialectOfLane !== 'function'
        || typeof prims.declaredSubtasksOf !== 'function'
        || typeof prims.coveredSubtasksOf !== 'function')
        return { declared: null, covered: null };
    if (prims.dialectOfLane(batch, lane) !== SUBTASKS_DIALECT)
        return { declared: null, covered: null };
    const declared = prims.declaredSubtasksOf(batch, lane);
    const cov = prims.coveredSubtasksOf(batch, lane);
    const covered = declared.filter((id) => cov.ids.has(id)).length;
    return { declared: declared.length, covered };
}
export function buildStatus(cx) {
    const { batchFile, checkPlanContract, completeOutcomesOf, consumeFieldNameOf, flowsOf, laneStartedAt, layersOf, orphanProductsOf, presenceOfArtifact, readBatch, unwiredEntriesOf, vocabOpts, vocabularyViewOf, gateEnv, checkpointPrimitives } = cx;
    function gateStrengthOf(batch) {
        const layers = layersOf(batch);
        const flows = flowsOf(batch).flows;
        const layerFlow = (l) => flowOf(flows, l);
        const declaredProduce = {};
        const entryRequires = {};
        for (const l of ['plan', 'exec', 'audit']) {
            const f = layerFlow(l);
            declaredProduce[l] = f && typeof f.produce_field === 'string' ? f.produce_field : null;
            entryRequires[l] = entryRequiresOf(f);
        }
        const af = layerFlow('audit');
        const ef = layerFlow('exec');
        const disabled = [];
        if (af && af.needhuman === false)
            disabled.push('needhuman@team-asset');
        if (ef && ef.gate_command === false)
            disabled.push('gate_command@team-asset');
        if (ef && ef.targets === false)
            disabled.push('targets@team-asset');
        // env 阀经单点取判定投影（RQ-8 / N-06）：本文件**不再**直接读环境
        if (gateEnv().allGatesDisabled)
            disabled.push('all-gates@env');
        const evs = (batch.events ?? []);
        const escapes = evs.filter((e) => e && e.type === EVT.EVT_GATE_ESCAPE).map((e) => ({ kind: typeof e.kind === 'string' ? e.kind : null }));
        const degrades = evs.filter((e) => e && e.type === EVT.EVT_GATE_DEGRADE).map((e) => ({ kind: typeof e.kind === 'string' ? e.kind : null }));
        const outcomes = completeOutcomesOf(batch);
        return {
            level: layers.exec.length === 0 && layers.audit.length === 0 ? 'none' : 'strict',
            lanes: { plan: layers.plan.length, exec: layers.exec.length, audit: layers.audit.length },
            produceField: {
                plan: [...produceFieldsOf(layerFlow('plan'), 'plan')],
                exec: [...produceFieldsOf(layerFlow('exec'), 'exec')],
                audit: [...produceFieldsOf(layerFlow('audit'), 'audit')],
            },
            produceFieldDeclared: declaredProduce,
            entryRequires,
            consumeField: {
                exec: consumeFieldNameOf(flows, 'exec'),
                audit: consumeFieldNameOf(flows, 'audit'),
            },
            escapes,
            degrades,
            disabled,
            unwired: unwiredEntriesOf(batch),
            evaluatedAt: ['running', 'merged'],
            orphanProducts: orphanProductsOf(batch),
            // （2026-12-05 撤除 `emptyNoted: []` 与 `auditContract: null`：两字段在本投影里**恒空且全仓零读点**
            //   —— 真实 `emptyNoted` 落在 `gates/plan-contract.js:170` 的 pass 返回体，不在此处聚合。
            //   审核批 `e1-F07`/`e1-F08`。⚠ 禁按旧文档再从 `gateStatus.gateStrength` 取这两个字段。）
            completeOutcomes: outcomes,
            completeSemantics: 'Q-7：complete = 执行完成且通过验收 ⇒ 仅 pass / skip 可 complete；fail / conflict 恒拒且带 escapeRoute{phase:"aborted"}（D-8 终态可退出）',
        };
    }
    /**
     * gap-list 读数的**取值点**（只展示、不参与任何判定；与 `vocabulary` 展示位同形）。
     *   ⚠ **禁**写进上方 `const {...} = cx` 构建期解构：`buildStatus`（`gates.js:389`）早于
     *   `buildAcceptanceCoverage`（`:400`）⇒ 解构会拿到 `undefined`（spec 裁定 R-3 / 约束 C-8）。
     *   本函数只在**工具执行期**被调，此时 `assembleGates` 已把 `cx.gapViewOf` 并入。
     *   槽位缺失（MCP 直连 / 局部构造）时回 `null` —— 与 `subtasksDeclared: null` 同一「读数不冒充」口径。
     */
    function gapViewForBatch(sessionId, batchId) {
        return (typeof cx.gapViewOf === 'function') ? cx.gapViewOf(sessionId, batchId) : null;
    }
    function gateStatus(sessionId, batchId, lane) {
        const batch = readBatch(sessionId, batchId);
        if (!batch) {
            if (fs.existsSync(batchFile(sessionId, batchId))) {
                return { lane, layer: null, state: null, team: null, corrupt: true, consume: [], produce: [], outputs: [], consumeMissing: [], outputsMissing: [], produceMissing: [], contractProblems: null, targets: [], targetsMissing: [], targetsUnchanged: [], subtasksDeclared: null, subtasksCovered: null };
            }
            throw new Error('batch not found: ' + batchId);
        }
        return gateStatusOfLane(sessionId, batchId, batch, lane, gapViewForBatch(sessionId, batchId));
    }
    function gateStatusOfLane(sessionId, batchId, batch, lane, gapView) {
        // 缺省（外部直调本函数）⇒ 自行取一次；批级入口（`gateStatusOfBatch`）显式透传 ⇒ 一次批投影只读一次（RK-8）
        const gap = gapView === undefined ? gapViewForBatch(sessionId, batchId) : gapView;
        const t = taskOf(batch, lane);
        if (!t) {
            return {
                lane, layer: null, state: batch.lanes[lane], gates: 'orphan', team: batch.team,
                consume: [], produce: [], outputs: [], consumeMissing: [], outputsMissing: [], produceMissing: [],
                contractProblems: null, targets: [], targetsMissing: [], targetsUnchanged: [],
                subtasksDeclared: null, subtasksCovered: null,
                gateStrength: gateStrengthOf(batch),
                vocabulary: vocabularyViewOf(vocabOpts),
                gapList: gap,
            };
        }
        const missing = (field) => {
            const list = Array.isArray(t[field]) ? t[field] : [];
            return list.filter((p) => !presenceOfArtifact(sessionId, batchId, t.layer ?? null, p).ok);
        };
        const contract = t.layer === 'plan' ? checkPlanContract(sessionId, batchId, batch, lane) : null;
        const targets = Array.isArray(t.targets) ? [...t.targets] : [];
        const startAt = laneStartedAt(batch, lane);
        const startMs = Date.parse(startAt);
        const statFile = (p) => { try {
            const st = fs.statSync(p);
            return st.isFile() ? st : null;
        }
        catch {
            return null;
        } };
        const targetsMissing = targets.filter((p) => statFile(p) === null);
        const targetsUnchanged = targets.filter((p) => {
            if (targetsMissing.includes(p))
                return false;
            const st = statFile(p);
            if (!st)
                return true;
            const mtimeMs = new Date(st.mtime).getTime();
            return !(Number.isFinite(mtimeMs) && Number.isFinite(startMs) && mtimeMs > startMs);
        });
        const counts = subtaskCountsOf(batch, lane, checkpointPrimitives);
        return {
            lane, layer: t.layer ?? null, state: batch.lanes[lane], team: batch.team,
            gates: t.layer ? 'in-plan' : 'no-layer',
            consume: t.consume ?? [], produce: t.produce ?? [], outputs: t.outputs ?? [],
            consumeMissing: missing('consume'), outputsMissing: missing('outputs'), produceMissing: missing('produce'),
            contractProblems: contract && !contract.ok ? contract.problems : null,
            targets, targetsMissing, targetsUnchanged,
            subtasksDeclared: counts.declared, subtasksCovered: counts.covered,
            gateStrength: gateStrengthOf(batch),
            vocabulary: vocabularyViewOf(vocabOpts),
            gapList: gap,
        };
    }
    function gateStatusOfBatch(sessionId, batchId) {
        const batch = readBatch(sessionId, batchId);
        if (!batch) {
            if (fs.existsSync(batchFile(sessionId, batchId)))
                return {};
            throw new Error('batch not found: ' + batchId);
        }
        const view = {};
        // 一次批投影只取一次 gap-list 读数，逐 lane 透传（禁逐 lane 重读：读放大，spec RK-8）
        const gap = gapViewForBatch(sessionId, batchId);
        for (const lane of Object.keys(batch.lanes ?? {}))
            view[lane] = gateStatusOfLane(sessionId, batchId, batch, lane, gap);
        return view;
    }
    function gateStatusMapOfBatch(sessionId, batchId) {
        return gateStatusOfBatch(sessionId, batchId);
    }
    return { gateStrengthOf, gateStatus, gateStatusOfBatch, gateStatusMapOfBatch, gateStatusOfLane };
}
