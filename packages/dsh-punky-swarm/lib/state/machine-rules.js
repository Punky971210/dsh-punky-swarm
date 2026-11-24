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
// MachineRules：状态迁移规则表（棘轮形式化）
// 棘轮语义：默认规则 = 现行强约束（行为不变）；配置覆盖只许删（收紧）不许增（放宽）——
//   覆盖表出现默认表中不存在的迁移 → loadRules throw（启动即失败，fail-closed，棘轮不可绕过）；
import { createHash } from 'node:crypto';
import { MEMBER_TRANSITIONS, BATCH_TRANSITIONS } from '../schema.js';
export const DEFAULT_MEMBER_RULES = MEMBER_TRANSITIONS;
export const DEFAULT_BATCH_RULES = BATCH_TRANSITIONS;

// ── 迁移表完备性（批 `punky-wave2b-settle-gates-20261125` · lane `E1`；判据源 = 本批 plan spec §方案·四）──
//   背景：`validateOverride` 只保证「覆盖 ⊆ 默认」（棘轮），**默认表本身不完备时无人发现** ——
//   例如某非终态丢了唯一判定边 ⇒ 该态永久锁死（「既不能完成也无法推进」）。本断言补的就是这条轴。
//
//   与 ACE 原始完备性规则的**唯一实质差异**（照搬即误伤，见判据源 §A-6 裁决）：
//   蟛蜞的迁移表里存在三类**合法**但非终态的边 —— 判定边（通向终局）/ 控制边（暂停·恢复）/
//   推进边（工作流前进）。ACE 的「每个非终态须有成功+失败两条出边、不得有未绑定判定值的额外出边」
//   会把 `running→paused`、`paused→running`（批次暂停/恢复）与 `idle→running`（恢复专用源态）
//   一律判违规 ⇒ 本断言改为「三分类 + 每非终态 ≥1 条判定出边（全控制边的源态豁免）」。
//
//   三张分类表 = **具名冻结常量**（禁内联数组：内联即第二份真源，改一处不改另一处会静默漂移）。
//   失败一律 `throw new Error(...)`（普通 Error，**刻意不产 `GATE_` 码**：`GATE_` 的语义边界是
//   「拒建批 / 门禁裁决」，本断言是配置期不变量，与既有棘轮同形）。
export const VERDICT_TARGETS = Object.freeze({
    batch: Object.freeze(['complete', 'aborted']),
    member: Object.freeze(['merged', 'failed', 'skipped', 'conflict']),
});
/** `[[from, to], ...]` 冻结化（外层与每条边都冻结）。 */
const freezeEdgePairs = (pairs) => Object.freeze(pairs.map((pair) => Object.freeze([pair[0], pair[1]])));
/** 控制边（暂停 / 恢复）：**不得**被判为「未绑定判定值的额外出边」。 */
export const CONTROL_EDGES = Object.freeze({
    batch: freezeEdgePairs([['running', 'paused'], ['paused', 'running']]),
    member: freezeEdgePairs([['idle', 'running']]),
});
/** 推进边（工作流前进；不含终局）。 */
export const PROGRESS_EDGES = Object.freeze({
    batch: freezeEdgePairs([['planning', 'running']]),
    member: freezeEdgePairs([['pending', 'running'], ['running', 'review']]),
});

/**
 * 迁移表完备性断言（配置期不变量；失败即普通 Error）。
 * 判据（全部满足才静默返回）：
 *   C1 结构：plain object；值为去重非空字符串数组；每条出边的 target 在表内（闭合性）；无自环；
 *   C2 终态集（出边为空的键）与 `VERDICT_TARGETS[kind]` **集合相等**（双向：少一个/多一个都 throw）；
 *   C3 每条出边**恰属**三类之一（判定 / 控制 / 推进），多重归属亦 throw；
 *   C4 每个非终态 ≥1 条判定出边；唯一豁免 = 该态全部出边皆控制边。
 * @param {Record<string, string[]>} table
 * @param {{kind: 'batch'|'member', controlEdges: string[][]}} opts `controlEdges` **必填**
 *   （缺省/非法 ⇒ throw，禁静默按空数组放行 —— 否则控制边会被当成未绑定边）
 * @returns {void}
 */
export function assertTransitionTableComplete(table, opts = {}) {
    const kind = opts && opts.kind;
    if (kind !== 'batch' && kind !== 'member')
        throw new Error('transition table: opts.kind must be "batch" | "member" (got ' + JSON.stringify(kind ?? null) + ')');
    const controlEdges = opts.controlEdges;
    if (!Array.isArray(controlEdges)
        || controlEdges.some((edge) => !Array.isArray(edge) || edge.length !== 2 || edge.some((x) => typeof x !== 'string')))
        throw new Error('transition table[' + kind + ']: opts.controlEdges must be a [[from, to]] array (got '
            + JSON.stringify(controlEdges ?? null) + ') —— 必填，缺省即拒（禁静默按空数组放行）');
    if (table === null || typeof table !== 'object' || Array.isArray(table))
        throw new Error('transition table[' + kind + ']: 结构非法（须 plain object { from: [to...] }）');
    const verdictTargets = VERDICT_TARGETS[kind];
    const progressEdges = PROGRESS_EDGES[kind];
    const isControl = (from, to) => controlEdges.some((edge) => edge[0] === from && edge[1] === to);
    const isProgress = (from, to) => progressEdges.some((edge) => edge[0] === from && edge[1] === to);
    // ── C1 结构 ＋ C3 未绑定边（逐边判，先于终态集判据：未知 target 属未绑定，不属终态集问题）──
    for (const [from, tos] of Object.entries(table)) {
        if (!Array.isArray(tos))
            throw new Error('transition table[' + kind + '][' + from + ']: 结构非法（值须为 string[]）');
        if (new Set(tos).size !== tos.length)
            throw new Error('transition table[' + kind + '][' + from + ']: 结构非法（target 重复）');
        for (const to of tos) {
            if (typeof to !== 'string' || to.length === 0)
                throw new Error('transition table[' + kind + '][' + from + ']: 结构非法（target 须为非空字符串，实测 '
                    + JSON.stringify(to) + '）');
            if (!(to in table))
                throw new Error('未绑定判定值的额外出边：' + kind + ' ' + from + ' -> ' + to
                    + '（target 不在表内 ⇒ 不属于判定边·控制边·推进边）');
            if (to === from)
                throw new Error('自环：' + kind + ' ' + from + ' -> ' + to + '（迁移表禁止自环）');
            const classCount = (verdictTargets.includes(to) ? 1 : 0)
                + (isControl(from, to) ? 1 : 0)
                + (isProgress(from, to) ? 1 : 0);
            if (classCount === 0)
                throw new Error('未绑定判定值的额外出边：' + kind + ' ' + from + ' -> ' + to
                    + '（不属于判定边·控制边·推进边 ⇒ 无可判归属）');
            if (classCount > 1)
                throw new Error('未绑定判定值的额外出边：' + kind + ' ' + from + ' -> ' + to
                    + '（多重归属：判定 / 控制 / 推进 三类只许占其一）');
        }
    }
    // ── C2 终态集双向相等 ──
    const states = Object.keys(table);
    const terminals = states.filter((state) => table[state].length === 0);
    const missingTerminals = verdictTargets.filter((t) => !terminals.includes(t));
    const extraTerminals = terminals.filter((t) => !verdictTargets.includes(t));
    if (missingTerminals.length > 0 || extraTerminals.length > 0)
        throw new Error('终态集与判定目标集不相等：' + kind + ' 终态=[' + terminals.join(', ') + '] vs VERDICT_TARGETS=['
            + [...verdictTargets].join(', ') + ']'
            + (missingTerminals.length > 0 ? '（缺终态：' + missingTerminals.join(', ') + '）' : '')
            + (extraTerminals.length > 0 ? '（多出的非判定终态：' + extraTerminals.join(', ') + '）' : ''));
    // ── C4 非终态须有可达终局（唯一豁免：全部出边皆控制边）──
    for (const from of states) {
        const tos = table[from];
        if (tos.length === 0)
            continue;
        if (tos.some((to) => verdictTargets.includes(to)))
            continue;
        if (tos.every((to) => isControl(from, to)))
            continue;
        throw new Error('非终态缺判定边（无可达终局、会锁死）：' + kind + ' 的 "' + from + '" 出边 [' + tos.join(', ')
            + '] 无一条通向终态 [' + [...verdictTargets].join(', ') + ']（唯一豁免 = 全部出边皆控制边）');
    }
}

// ── 加载期自跑（**加载即 throw** 的唯一面）─────────────────────────────────────────────────────────
//   接早的先例风险已按 spec 处置：纯函数与默认表合规性先在测试里跑通（L1），此处才接线（L2）。
//   默认表一旦被判不完备 ⇒ 本模块 import 即失败 ⇒ 插件起不来（与棘轮同款 fail-closed，**刻意如此**）。
assertTransitionTableComplete(DEFAULT_MEMBER_RULES, { kind: 'member', controlEdges: CONTROL_EDGES.member });
assertTransitionTableComplete(DEFAULT_BATCH_RULES, { kind: 'batch', controlEdges: CONTROL_EDGES.batch });

//     而其它数组可能有序）⇒ 保守取「顺序变了也算变」：宁可多报一次「需复核」，不可漏报。
function canonicalJson(value) {
    if (value === null || typeof value !== 'object')
        return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value))
        return '[' + value.map(canonicalJson).join(',') + ']';
    const entries = Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + canonicalJson(v)).join(',') + '}';
}
/** 对任意规则载荷取内容指纹（sha256 前 16 hex）。**单一计算点**（传播模块复用本函数，禁第二套）。 */
export function rulesFingerprint(payload) {
    return createHash('sha256').update(canonicalJson(payload)).digest('hex').slice(0, 16);
}
/** 默认规则表的内容指纹（模块加载期算一次即固定）——「规则是否非默认」的判据锚点。 */
export const DEFAULT_RULES_VERSION = rulesFingerprint({
    memberRules: DEFAULT_MEMBER_RULES,
    batchRules: DEFAULT_BATCH_RULES,
});
// 棘轮校验：覆盖表 must be 默认表的子集（按 from 键逐项：值必须是字符串数组且 ⊆ 默认 to 列表）。
function validateOverride(defaultTable, override, kind, allowRelax) {
    if (override == null)
        return null;
    if (typeof override !== 'object' || Array.isArray(override)) {
        throw new Error('ratchet ' + kind + ' must be an object of { from: [to...] }');
    }
    const next = { ...defaultTable };
    for (const [from, tos] of Object.entries(override)) {
        if (!(from in defaultTable)) {
            throw new Error('ratchet ' + kind + ': unknown state "' + from + '" (ratchet cannot add states)');
        }
        const fromKey = from;
        if (!Array.isArray(tos) || tos.some((t) => typeof t !== 'string' || !t)) {
            throw new Error('ratchet ' + kind + '[' + from + '] must be an array of non-empty strings');
        }
        if (new Set(tos).size !== tos.length) {
            throw new Error('ratchet ' + kind + '[' + from + '] has duplicate targets');
        }
        if (!allowRelax) {
            for (const to of tos) {
                if (!defaultTable[fromKey].includes(to)) {
                    throw new Error('ratchet ' + kind + ': relaxing transition "' + from + ' -> ' + to + '" is not allowed (ratchet; set allowRelax: true to override)');
                }
            }
        }
        next[fromKey] = [...tos];
    }
    return next;
}
// 未配置 → 默认表（= 现行约束，行为不变）；配置覆盖 → 棘轮校验（非法 throw，fail-closed）。
export function loadRules(config) {
    const ratchet = config && typeof config === 'object' ? config.ratchet : undefined;
    const allowRelax = ratchet?.allowRelax === true;
    const memberOverride = ratchet?.memberRules;
    const batchOverride = ratchet?.batchRules;
    const changedAt = new Date().toISOString();
    if (memberOverride == null && batchOverride == null) {
        // 默认分支：返回前对两张默认表各断言一次（与加载期那次**同源同判据**；此处是「读时」而非「载入时」，
        //   因为默认表是模块级常量，载入后仍可能被就地改写 —— 断言在此兜住这种改写）。
        assertTransitionTableComplete(DEFAULT_MEMBER_RULES, { kind: 'member', controlEdges: CONTROL_EDGES.member });
        assertTransitionTableComplete(DEFAULT_BATCH_RULES, { kind: 'batch', controlEdges: CONTROL_EDGES.batch });
        return {
            memberRules: DEFAULT_MEMBER_RULES,
            batchRules: DEFAULT_BATCH_RULES,
            source: 'default',
            version: DEFAULT_RULES_VERSION,
            changedAt,
        };
    }
    const memberRules = validateOverride(DEFAULT_MEMBER_RULES, memberOverride, 'memberRules', allowRelax) ?? DEFAULT_MEMBER_RULES;
    const batchRules = validateOverride(DEFAULT_BATCH_RULES, batchOverride, 'batchRules', allowRelax) ?? DEFAULT_BATCH_RULES;
    // 覆盖分支**刻意不加**完备性断言（偏差登记，已上报 Leader）：棘轮收紧可合法产生「全部出边为推进边」的
    //   中间态（如 `pending: ['running']`，仍可经 running→review→merged 到终局），`allowRelax` 逃逸还可引入
    //   表外 target（既有用例明确要求放行）⇒ 在此套用完备性断言即改动棘轮语义，违本批 spec §R-1「零改动面」。
    //   取证与选项见本批 `exec/e1-settle-gates.md`「B-3.b · 覆盖表边界」。
    return {
        memberRules,
        batchRules,
        source: 'config',
        version: rulesFingerprint({ memberRules, batchRules }),
        changedAt,
    };
}
