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
import { taskOf, smokeOf } from './detect.js';
import { handoffGateEnabledOf } from '../handoff-gate.js';
import { humanEvidenceOf } from '../constants.js';
export function buildHandoff(cx) {
    // 【批 `gate-info-align-20261208` · lane `engine-fix` · D-1-①】出边集合**只经单点**
    //   `downstreamLanesOf`（`./helpers.js`，判据 = 下游 deps ∪ 下游声明入边 ∪ next）。
    //   原实现是在本闭包内自行遍历 `batch.wavePlan` 求下游 ⇒ 与任务包模板、写入面各自一套口径；
    //   该遍历**已删除**，本文件不得再出现第二份（同一真源同时供任务包渲染与本门判定）。
    const { handoffRecordVerdict, readCfg, downstreamLanesOf } = cx;
    function checkSettleHandoffGate(sessionId, batchId, batch, lane, note) {
        if (!handoffGateEnabledOf(readCfg(), 'settle'))
            return { ok: true, code: null, missing: [], problems: [], disabled: true };
        if (smokeOf(batch))
            return { ok: true, code: null, missing: [], problems: [], smoke: true };
        const t = taskOf(batch, lane);
        const downstream = downstreamLanesOf(batch, lane);
        if (downstream.length === 0)
            return { ok: true, code: null, missing: [], problems: [], downstream: [] };
        const map = batch.handoffs;
        if (map === undefined || map === null) {
            return { ok: true, code: null, missing: [], problems: [], legacy: true, downstream };
        }
        const records = [];
        if (map && typeof map === 'object' && !Array.isArray(map)) {
            for (const list of Object.values(map)) {
                if (!Array.isArray(list))
                    continue;
                for (const r of list)
                    if (r && typeof r === 'object' && !Array.isArray(r))
                        records.push(r);
            }
        }
        const problems = [];
        const missing = [];
        let anySatisfied = false;
        for (const rec of records) {
            if (rec.from !== lane)
                continue;
            const to = typeof rec.to === 'string' && rec.to.length > 0 ? rec.to : '?';
            const vr = handoffRecordVerdict(sessionId, batchId, t?.layer ?? null, rec, lane, to);
            if (vr.ok) {
                anySatisfied = true;
                break;
            }
            missing.push(...vr.missing);
            problems.push(...vr.problems);
        }
        if (anySatisfied)
            return { ok: true, code: null, missing: [], problems: [], downstream };
        const evidence = humanEvidenceOf(note);
        if (evidence)
            return { ok: true, code: null, missing: [], problems: [], downstream, humanException: true };
        missing.unshift('handoff:' + lane + '->(' + downstream.join('/') + ')');
        // 【批 `gate-info-align-20261208` · lane `engine-fix` · S-3（audit 复查补）】结算侧与写入面
        //   （`store/handoff.js:125-132`）、入口侧（`gates/entry.js:74-86`）必须同口径：有出边却无交接，
        //   先给「怎么看缺口」再给「怎么补」；边结构上不存在 ⇒ 明说不要重试（同参数必同拒）。
        problems.unshift(
            'lane ' + lane + ' 在 DAG 中有下游（' + downstream.join('/') + '）但**无一条已成立交接**'
                + '（`handoff_submit` 须 status=submitted + artifacts 逐个在场 + contract{consumedFrom,assertions} 合规）'
                + ' ——Leader 例外：merged 的 note 含 `human:<裁决人>:<时间>:<结论>` 可放行并留痕',
            '【怎么做】先 `handoff_view({batchId, lane:"' + lane + '"})` 看 blocking 逐条补齐：边**已声明** ⇒ 逐边 `handoff_submit`'
                + '（`artifacts` 逐件在场、`assertions` 非空）；边**未声明** ⇒ 结构上不存在，**不要重试**（同参数必同拒），'
                + '唯一修法是重建批次（`deps` 建批即定；`handoff_accept` 只收「运行中追加的后置 lane → audit」，建批期上游一律拒）。',
        );
        return { ok: false, code: 'GATE_HANDOFF_MISSING', missing, problems, downstream };
    }
    return { checkSettleHandoffGate };
}
