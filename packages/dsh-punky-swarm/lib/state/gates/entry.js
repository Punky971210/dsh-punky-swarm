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
import { flowOf, entryRequiresOf, globMatchesPath, ENGINE_BASELINE_CRITERIA_SECTION } from '../../assembly/flows.js';
import { taskOf, smokeOf, contractMissingPayload } from './detect.js';
import { sectionLineHit } from './presence.js';
import { reasonVocabularyNote } from './reason-vocabulary.js';
import { handoffGateEnabledOf } from '../handoff-gate.js';
import { readArtifactText } from './artifact-read.js';
import { resolveArtifactIn } from '../batch-paths.js';
export function buildEntry(cx) {
    const { artifactsDirOf, consumeArtifactsOf, consumeFieldNameOf, declaredArtifactsOf, flowsOf, handoffVerdictOf, presenceOfArtifact, readCfg, reasonVocabularyVerdict, resolveArtifact, standaloneVerdict, vocabOpts } = cx;
    function checkEntryGate(sessionId, batchId, batch, lane) {
        const t = taskOf(batch, lane);
        if (!t)
            return { ok: false, code: 'GATE_LANE_NOT_IN_PLAN', lane, missing: [], problems: [lane + ' not in wavePlan.tasks'] };
        if (t.layer !== 'exec' && t.layer !== 'audit')
            return { ok: true, lane };
        const flows = flowsOf(batch).flows;
        const flow = flowOf(flows, t.layer);
        const teamNote = { requiredBy: entryRequiresOf(flow).source };
        const hv = handoffGateEnabledOf(readCfg(), 'entry')
            ? handoffVerdictOf(sessionId, batchId, batch, lane, t)
            : { ok: true, legacy: false, missing: [], problems: [], pending: [] };
        const hvLegacy = hv.legacy === true;
        const cmEntry = entryRequiresOf(flow).source === 'tighten-only-default'
            ? contractMissingPayload('entry_requires', t.layer, entryRequiresOf(flow).source, 'entry-requires-tighten-only-default', '团队资产未声明 flows.<layer>.entry_requires ⇒ 引擎 tighten-only 缺省接管（入口 consume 强制恒生效）；本事件为首触留痕，不改判定')
            : null;
        const state = batch.lanes ? batch.lanes[lane] : null;
        const recovery = state === 'idle';
        const reject = (payload) => {
            if (recovery) {
                return {
                    ok: true, lane, recovered: true, state,
                    missing: payload.missing ?? [], problems: payload.problems ?? [],
                    escape: {
                        kind: 'idle-recovery-passthrough', lane,
                        reason: 'G-1 空闲态不堵：lane 处于 idle（空闲态——返工/续跑可调用；进程重启亦会把在途 lane 落回 idle），严进条件不满足（' + payload.code + '）⇒ 降级为告警放行 + 留痕；首次派发（pending）仍严格',
                    },
                    ...(cmEntry ?? {}),
                };
            }
            return { ok: false, lane, ...payload, ...teamNote, handoffLegacy: hvLegacy, missing: payload.missing ?? [] };
        };
        const vocabE1 = reasonVocabularyVerdict(artifactsDirOf(sessionId, batchId), declaredArtifactsOf(t), vocabOpts);
        const vocabNote = reasonVocabularyNote(vocabE1);
        if (!vocabE1.ok) {
            const first = vocabE1.unknown[0];
            return reject({
                code: 'GATE_TOKEN_UNKNOWN', source: 'reason', token: first.token, path: first.path, missing: [],
                problems: vocabE1.unknown.map((u) => u.path + ' declares unregistered reason token "' + u.token
                    + '"（词表未登记 ⇒ 拒：Q-3=B 只对**新增写点**强制注册）'
                    + '【怎么做】改用 `lib/state/vocabulary.json` 已登记的 token，或把该 token 登记进词表后再跑。'),
            });
        }
        const bAsm = batch;
        void bAsm;
        if (smokeOf(batch)) {
            return { ok: true, lane, smoke: true, smokeSkipped: 'entry-consume', ...(cmEntry ?? {}), ...vocabNote };
        }
        if (!hv.ok) {
            return reject({
                code: 'GATE_HANDOFF_MISSING',
                missing: hv.missing,
                problems: [
                    ...hv.problems,
                    '【怎么做】用 `handoff_submit({ batchId, from: "<本 lane>", to: "<下游 lane>", '
                        + 'artifacts: [<产物相对路径…>], assertions: [<下游可核断言…>] })` 向**由 `deps` 反查出的出边**交接 —— '
                        + '**可交的边以任务包【交接】段列出的实际清单为准**（本门判的是入边声明面；'
                        + '清单外的 lane（含 audit）不是你的出边，缺验收面请 `swarm_report` 报 Leader）。'
                        + ' `artifacts` 里每个路径**必须已在场**（缺则仍拒）；`assertions` 不得为空。',
                ],
            });
        }
        if (hvLegacy) {
            teamNote.handoffLegacy = true;
        }
        const consume = consumeArtifactsOf(t, consumeFieldNameOf(flows, t.layer));
        if (consume.length === 0) {
            const s = standaloneVerdict(batch, t);
            if (s.ok)
                return { ok: true, lane, standalone: true, escape: { kind: 'standalone', lane, reason: s.reason }, ...teamNote, ...(cmEntry ?? {}), ...vocabNote };
            if (s.declared) {
                return reject({ code: 'GATE_STANDALONE_UNJUSTIFIED', missing: [], problems: [
                    lane + ': standalone 声明不成立（须布尔 true + 非空 standaloneReason + 批次内确实无可用上游）',
                    '【怎么做】① 批次内已有 plan 产物 ⇒ 本 lane 改 `consume` 它（`consume` 建批即固定 ⇒ 只能重建批次改声明，`task_update` 只加 deps）；'
                        + '② 确无可用上游 ⇒ 重建时写 `standalone:true` 且 `standaloneReason` 非空，说明「为何无上游可消费」。',
                ] });
            }
            return reject({ code: 'GATE_ENTRY_MISSING', missing: [], problems: [
                lane + ': no consume declared（B1 零依赖拒派）',
                '【怎么做】exec/audit lane 必须消费一件上游产物，二选一：① 常规 ⇒ **重建批次**并在本 lane 的 `consume` 写一件 plan 层产物'
                    + '（`plan/spec.md` 由 Leader 预置或 plan lane 产出；audit lane 所消费的 plan 件正文须含裸标题 `## 验收标准`），文件须在派发前已落盘；'
                    + '② 确无上游 ⇒ 重建时声明 `standalone:true` + 非空 `standaloneReason`。'
                    + '`consume` 建批即固定 —— `task_update` 只能加 deps、改不了它，建批后再想改只能重建。',
            ] });
        }
        const failed = [];
        const shapeProblems = [];
        for (const p of consume) {
            const v = presenceOfArtifact(sessionId, batchId, t.layer, p);
            if (!v.ok) {
                failed.push(p);
                for (const pr of v.problems)
                    shapeProblems.push(pr);
            }
        }
        if (failed.length) {
            return reject({
                code: 'GATE_ENTRY_MISSING',
                missing: failed,
                problems: [
                    ...shapeProblems,
                    '【怎么做】本 lane 的入口门要求**上游产物已在场**：'
                        + '① 先用 `handoff_view({ batchId, lane })` 看入边是否 `submitted` —— 未交则等上游交；'
                        + '② 若上游 lane 还没派 ⇒ 报 Leader 派（本 lane 不自行派发）；'
                        + '③ 若 `consume` 的路径声明本身就写错 ⇒ `consume` 建批即固定：由 Leader **重建批次**改正（`task_update` 只能加 deps，改不了 `consume`）。',
                ],
            });
        }
        if (t.layer === 'audit') {
            const planProducts = new Set();
            for (const w of batch.wavePlan ?? []) {
                for (const x of w.tasks ?? []) {
                    if (x.layer !== 'plan')
                        continue;
                    for (const p of [...(x.produce ?? []), ...(x.outputs ?? [])])
                        planProducts.add(p);
                }
            }
            const isPlanProduct = (p) => (typeof p === 'string' && p.startsWith('plan/')) || planProducts.has(p);
            const ac = flow?.audit_contract ?? null;
            const criteriaFrom = ac && typeof ac.criteria_from === 'string' && ac.criteria_from.trim() ? ac.criteria_from.trim() : null;
            const anchors = criteriaFrom
                ? consume.filter((p) => globMatchesPath(criteriaFrom, p))
                : consume.filter((p) => isPlanProduct(p));
            if (anchors.length === 0) {
                return reject({ code: 'GATE_AUDIT_INPUT_MISSING', missing: [], problems: [
                    lane + ': `consume` 里没有 **plan 层判据源**（判据源 = `plan/` 前缀件，或由 `layer:"plan"` lane 在 produce/outputs 声明的件）；'
                        + '本 lane 现声明：' + (consume.length ? consume.join(', ') : '(空)'),
                    '【怎么做】重建批次，在该 audit lane 的 `consume` 里加一件 plan 产物（Leader 预置 `plan/<…>spec.md`，正文须含裸标题 `## 验收标准`，内容可空）；'
                        + '审计 lane 不吃 plan 判据源就派不出去（盲审在引擎上不可能）。`consume` 建批即固定，建批后再改只能重建。',
                ], ...(criteriaFrom ? { criteriaFrom } : {}) });
            }
            const criteriaSection = ac && typeof ac.criteria_section === 'string' && ac.criteria_section.trim()
                ? ac.criteria_section.trim()
                : ENGINE_BASELINE_CRITERIA_SECTION;
            const problems = [];
            let okAnchor = false;
            // R-1（批 `punky-gate-fix` / lane `e2-plan-tighten`；判据源 §修复 3 · AC-10/AC-11）：
            //   修前 `.includes(criteriaSection)` 是**子串**判据 ⇒ `### 验收标准`、行内提及皆命中，
            //   与同一门下方 `:163` 的文案「**行首恰为该串**，非 `###`、无编号前缀」**自相矛盾**。
            //   现改走 `presence.js:37-42` 的 `sectionLineHit`（行首锚 + 整行；**匹配器本体不改**）⇒ 判据与文案同源。
            for (const p of anchors) {
                let abs;
                try {
                    abs = resolveArtifactIn(artifactsDirOf(sessionId, batchId), p);
                }
                catch {
                    problems.push(p + ' unreadable');
                    continue;
                }
                const read = readArtifactText(abs);
                if (!read.ok) {
                    problems.push(p + ' unreadable');
                    continue;
                }
                if (sectionLineHit(read.text, criteriaSection)) {
                    okAnchor = true;
                    break;
                }
                problems.push(p + ' lacks "' + criteriaSection + '"');
            }
            if (!okAnchor) {
                return reject({
                    code: 'GATE_AUDIT_CRITERIA_MISSING',
                    problems: [
                        ...problems,
                        '【怎么做】audit lane 的判据源只能是 **plan 层产物**（本 lane `consume` 里 `plan/` 前缀的件），'
                            + '其正文须含裸标题行 `' + criteriaSection + '`（**行首恰为该串**，非 `###`、无编号前缀；'
                            + '**代码围栏内的标题同样计** —— 本门只判行首形态，不判代码块上下文）。'
                            + ' plan 产物缺它 ⇒ **回 plan 层补该标题**（内容可空），**不得在本 lane 自造判据**。',
                    ],
                });
            }
        }
        return { ok: true, lane, handoffLegacy: hvLegacy, ...(cmEntry ?? {}), ...vocabNote };
    }
    return { checkEntryGate };
}
