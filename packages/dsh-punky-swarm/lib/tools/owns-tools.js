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

// 题二「规格要了、没人产」守卫的**唯一写面**（批 `infra-guards` · lane `guard-impl`；判据源 =
//   `plan/infra-speclang.yaml` 的 `modularity_design.modules[owns_tools]`）。
//
// `owns_coverage` 三种模式（写面唯一 = `batch.owns`；其余一律只读）：
//   ① **落账**（传 `requiredCreated`）⇒ 写 `batch.owns` 台账（含 `source.specPath` + `sha256`）
//      + 落事件 `owns.recorded`；同批重复落账**以最后一次为准**（覆盖而非合并，`OwnsLedger` 是批级单点）。
//   ② **报告扫描**（不传 requiredCreated / 不传 clearOwns）⇒ 用既有台账算报告 + 落事件 `owns.scan`。
//      ⚠ 它**不是**零写入通道（要落一条 `owns.scan` 事件并推 `updatedAt`/`rev`）⇒ 与另外两模式一样过属主门；
//      真正的「零写入只读」= `dryRun:true`（R-4）。
//   ③ **清除**（`clearOwns: true`）⇒ 删批文件的 `batch.owns` 键 + 落事件 `owns.scan`（reason 记入载荷），
//      回到 `enabled:false` 零感知态 —— 这是 B-5/R-24 要求的**唯一停用口**。
//      「不声明 `owns` 即停用」在台账已落盘时**为假**（`enabled` 是 or）：删光 `owns[]` 只会落到
//      `GATE_OWNS_ORPHAN`（有 required 无人认领）或 `GATE_OWNS_UNRECORDED`（空集无由），两条都不是停用。
//   `dryRun: true` ⇒ **零写入**（不写台账、不改键、不落事件），只回报告。
//
// 互斥与不变量：
//   · `clearOwns` 与 `requiredCreated` **不得同传**（两种写面互斥，同传即拒）；
//   · `requiredCreated: []` 必须同时给非空 `noRequirementReason`（空集无由 = 静默关守卫）；
//   · `sha256` 是台账唯一的「对应哪份规格」依据 ⇒ 落账必须能算出它（`currentSpecSha` 或 `specPath`）。
//
// ⚠ **不解析 YAML**（C-IG-16）：引擎包 `package.json` 无 `dependencies` 段，没有 YAML 解析器；
//   规格 `impacted_files.created[]` 的抽取由能读规格的一方（spec lane）机械完成后**传进来**，
//   本工具只做「非空字符串数组 → 台账 + sha256 绑定」。

import { toolSpec } from './spec.js';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

import * as EVT from '../state/event-types.js';
import { scanOwnsCoverage } from '../state/owns-coverage.js';
import { assertNotSentinelSessionArg, authorizeBatchWrite } from '../state/session-authority.js';
import { TEXT_OUTPUT, sessionOf } from './shared.js';

const MODE_RECORD = 'record';
const MODE_SCAN = 'scan';
const MODE_CLEAR = 'clear';

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

/**
 * 只算 sha256，**不解析** YAML（`modules[owns_tools].main_api_signatures` 的第三条）。
 *
 * @param {string} specPath 规格文件路径（调用方给的落点，本工具不改写它）
 * @returns {string} 64 位小写十六进制
 */
export function readSpecSha256(specPath) {
    const buf = fs.readFileSync(specPath);
    return createHash('sha256').update(buf).digest('hex');
}

function stringListArg(v, name) {
    if (!Array.isArray(v)) {
        throw new Error('owns_coverage: `' + name + '` must be a string array');
    }
    for (const x of v) {
        if (typeof x !== 'string' || !x.trim()) {
            throw new Error('owns_coverage: `' + name + '` must contain only non-empty strings (got: ' + JSON.stringify(x) + ')');
        }
    }
    return v.map((x) => x.trim());
}

function failPlain(msg) {
    // 形态/参数错误一律抛**普通 Error**（不带 `GATE_` 前缀）—— 与 `owns[]` 归一化同款，
    //   不为「调用参数写错」另造一套码（C-IG-7）。
    return new Error('owns_coverage: ' + msg);
}

/** 生效快照：由 `batch.owns` + 批内 `owns[]` 现算（不缓存，`owns_dispatch_gate` 同源）。 */
function reportOf(batch, currentSpecSha) {
    const tasks = (Array.isArray(batch?.wavePlan) ? batch.wavePlan : [])
        .flatMap((w) => (Array.isArray(w?.tasks) ? w.tasks : []));
    const ledger = batch && batch.owns && typeof batch.owns === 'object' ? batch.owns : null;
    return scanOwnsCoverage({ tasks, ledger, currentSpecSha });
}

export function buildOwnsTools(cx) {
    const { deps, store } = cx;
    const { resolveBatchSession } = deps ?? {};
    return [
        toolSpec({
            name: 'owns_coverage',
            description: '题二覆盖守卫的唯一写面与报告扫描口。三模式：① 落账（传 requiredCreated，把规格 impacted_files.created[] 机械抽取结果写进 batch.owns 台账并绑定规格 sha256）；② 报告扫描（都不传，用既有台账算 blocking/reportOnly/waived/deadWaiver/staleSource；会落一条 `owns.scan` 事件，非零写入——要真零写入请加 dryRun:true）；③ 清除（clearOwns:true，删 batch.owns 键回到 enabled:false 零感知态，这是唯一停用口）。三种模式**一律**过属主门（非本批属主且无派发绑定 ⇒ GATE_SESSION_UNAUTHORIZED，零写入）。dryRun:true ⇒ 零写入只回报告。互斥：clearOwns 与 requiredCreated 不得同传；requiredCreated:[] 必须带 noRequirementReason。判据：blocking = requiredCreated − waivedCreated − ∪lane.owns（必覆盖）；reportOnly = reportOnlyModified − waivedCreated − ∪lane.owns（只报不拦）；deadWaiver = waivedCreated − (requiredCreated ∪ reportOnlyModified)。engine: 前缀 = 引擎包根相对，裸路径 = 宿主仓相对。',
            parameters: {
                // 写族溯源位（`lib/tools/write-provenance-guard.js` 的 `WRITE_FAMILY` 判据）：
                //   `suite.js` 里本工具 `write:true` ⇒ 参数面**必须**声明 `sourceRunId`（否则
                //   `test/write-provenance.test.js` 的 A1/A2 集合式对撞红）。与 `batch_tasks_add` /
                //   `task_update` 同款声明；实际判定由守卫承担，本工具不读它。
                sourceRunId: { type: 'string', description: '来源 run（缺省取 agent.session.id），缺失即拒' },
                batchId: { type: 'string', required: true, description: '批次 ID' },
                requiredCreated: { type: 'array', items: { type: 'string' }, description: '规格 `impacted_files.created[]`（落账模式必传；空数组须同时给 noRequirementReason）' },
                waivedCreated: { type: 'array', items: { type: 'string' }, description: '规格 `impacted_files.created_waivers[]` 的 path 投影（四要素登记在规格侧；本参数只搬 path）' },
                reportOnlyModified: { type: 'array', items: { type: 'string' }, description: '规格 `impacted_files.modified[]`（只报不拦通道）' },
                specPath: { type: 'string', description: '规格文件路径（落账时用它算 sha256；与 currentSpecSha 二选一）' },
                currentSpecSha: { type: 'string', description: '调用方已算好的规格 sha256（64 hex；与 specPath 二选一）' },
                noRequirementReason: { type: 'string', description: 'requiredCreated 为空时的停用理由（非空串；空集无由即拒）' },
                clearOwns: { type: 'boolean', description: '删除 batch.owns 台账（唯一停用口；与 requiredCreated 互斥）' },
                dryRun: { type: 'boolean', description: '零写入（不写台账 / 不改键 / 不落事件），只回报告' },
                reason: { type: 'string', description: '清除或落账的事由（落进事件载荷，供审计复盘）' },
                session: { type: 'string', description: '批次归属会话（缺省=当前执行会话）' },
            },
            output: {
                schema: {
                    type: 'object', additionalProperties: false,
                    properties: {
                        batchId: { type: 'string' },
                        sessionId: { type: 'string' },
                        mode: { type: 'string' },
                        wrote: { type: 'boolean' },
                        dryRun: { type: 'boolean' },
                        enabled: { type: 'boolean' },
                        blocking: { type: 'array', items: { type: 'string' } },
                        reportOnly: { type: 'array', items: { type: 'string' } },
                        waived: { type: 'array', items: { type: 'string' } },
                        covered: { type: 'array', items: { type: 'string' } },
                        duplicateOwners: { type: 'array', items: { type: 'object', additionalProperties: true } },
                        deadWaiver: { type: 'array', items: { type: 'string' } },
                        staleSource: { type: 'boolean' },
                        stats: { type: 'object', additionalProperties: true },
                        actions: { type: 'array', items: { type: 'string' } },
                        note: { type: 'string' },
                    },
                },
                render: (_args, value) => TEXT_OUTPUT('owns_coverage ' + value.batchId + ' [' + value.mode + ']'
                    + ' enabled=' + value.enabled
                    + ' blocking=' + (value.blocking ?? []).length
                    + ' reportOnly=' + (value.reportOnly ?? []).length
                    + ' waived=' + (value.waived ?? []).length
                    + ' deadWaiver=' + (value.deadWaiver ?? []).length
                    + (value.staleSource ? ' STALE-SOURCE' : '')
                    + (value.wrote ? ' (written)' : ' (read-only)')),
            },
            async execute(args, exec) {
                assertNotSentinelSessionArg(args, 'owns_coverage');
                const sessionId = sessionOf(args, exec, resolveBatchSession);
                const batchId = args.batchId;
                const batch = store.readBatch(sessionId, batchId);
                if (!batch) throw new Error('batch not found: ' + batchId + ' @' + sessionId);

                const dryRun = args.dryRun === true;
                const wantsClear = args.clearOwns === true;
                const wantsRecord = args.requiredCreated !== undefined;
                if (wantsClear && wantsRecord) {
                    throw failPlain('`clearOwns` 与 `requiredCreated` 互斥（两种写面不得同时出现：一个是停用、一个是落账）');
                }
                const mode = wantsClear ? MODE_CLEAR : (wantsRecord ? MODE_RECORD : MODE_SCAN);
                // 【R-4】属主门**不按模式分叉**：三种模式里 SCAN 也落 `owns.scan` 事件并推
                //   `updatedAt`/`rev`（`!dryRun` 档），旧写法把 SCAN 排除在门之外 ⇒ 非 owner 会话经显式
                //   `session` 指向他会话批即可写，与「只读」的对外承诺相反。
                //   真正的零写入只读通道是 `dryRun:true`（三处 `!dryRun` 守门既有），门与零写入面由此正交。
                authorizeBatchWrite({ store, sessionId, batchId, exec, where: 'owns_coverage' });

                let wrote = false;
                // 【R-9】清除前的键在场读数：返回体的 `note` 要按「原本有没有台账」分叉，
                //   否则无台账的空操作也自称「已删」（幂等重试方会读到与事实相反的陈述）。
                let clearHadLedger = null;
                // 【Lead 硬化 · 2026-11-25】提到分支外：返回体的 `note` 要按它判「陈旧判据是否还活着」。
                let specPathForLedger = null;
                if (mode === MODE_RECORD) {
                    const requiredCreated = stringListArg(args.requiredCreated, 'requiredCreated');
                    const waivedCreated = args.waivedCreated === undefined ? [] : stringListArg(args.waivedCreated, 'waivedCreated');
                    const reportOnlyModified = args.reportOnlyModified === undefined ? [] : stringListArg(args.reportOnlyModified, 'reportOnlyModified');
                    const reasonRaw = typeof args.noRequirementReason === 'string' ? args.noRequirementReason.trim() : '';
                    if (requiredCreated.length === 0 && reasonRaw.length === 0) {
                        // 空集无由 = 静默关掉守卫 ⇒ 拒写（`OwnsLedger.compatibility_constraints`）。
                        throw failPlain('`requiredCreated: []` 必须同时给非空 `noRequirementReason`（空集无由 = 静默关守卫）；'
                            + '若确要停用守卫，请用 `clearOwns: true`，或按规格 `created_waivers[]` 逐条显式豁免');
                    }
                    let sha = null;
                    const shaArg = typeof args.currentSpecSha === 'string' ? args.currentSpecSha.trim() : '';
                    if (shaArg) {
                        if (!SHA256_HEX_RE.test(shaArg)) throw failPlain('`currentSpecSha` must be a 64-char lowercase hex string');
                        sha = shaArg;
                    }
                    else {
                        const specPath = typeof args.specPath === 'string' ? args.specPath.trim() : '';
                        if (!specPath) {
                            throw failPlain('落账需要 `specPath` 或 `currentSpecSha` 之一（`source.sha256` 是台账唯一的「对应哪份规格」依据）');
                        }
                        sha = readSpecSha256(specPath);
                    }
                    specPathForLedger = typeof args.specPath === 'string' ? args.specPath.trim() : null;
                    if (!dryRun) {
                        batch.owns = {
                            source: {
                                specPath: specPathForLedger,
                                sha256: sha,
                                recordedAt: new Date().toISOString(),
                                recordedBy: (exec && exec.agent && exec.agent.session && exec.agent.session.id) || 'unidentified',
                            },
                            requiredCreated,
                            waivedCreated,
                            reportOnlyModified,
                            noRequirementReason: reasonRaw.length > 0 ? reasonRaw : null,
                        };
                        batch.events.push(newEvent(EVT.EVT_OWNS_RECORDED, {
                            lane: null,
                            required: requiredCreated.length,
                            waived: waivedCreated.length,
                            reportOnly: reportOnlyModified.length,
                            specPath: specPathForLedger,
                            sha256: sha,
                            reason: typeof args.reason === 'string' ? args.reason : null,
                        }));
                        batch.updatedAt = new Date().toISOString();
                        store.commitBatch(sessionId, batchId, batch);
                        wrote = true;
                    }
                }
                else if (mode === MODE_CLEAR) {
                    clearHadLedger = batch.owns !== undefined;
                    if (batch.owns !== undefined && !dryRun) {
                        delete batch.owns;
                        batch.events.push(newEvent(EVT.EVT_OWNS_SCAN, {
                            lane: null,
                            mode: MODE_CLEAR,
                            reason: typeof args.reason === 'string' ? args.reason : null,
                        }));
                        batch.updatedAt = new Date().toISOString();
                        store.commitBatch(sessionId, batchId, batch);
                        wrote = true;
                    }
                }
                else if (!dryRun) {
                    batch.events.push(newEvent(EVT.EVT_OWNS_SCAN, {
                        lane: null,
                        mode: MODE_SCAN,
                        reason: typeof args.reason === 'string' ? args.reason : null,
                    }));
                    batch.updatedAt = new Date().toISOString();
                    store.commitBatch(sessionId, batchId, batch);
                    wrote = true;
                }

                // 报告一律**现算**（按落账/清除之后的批对象），保证「写的」与「报的」同源。
                const report = reportOf(batch, typeof args.currentSpecSha === 'string' ? args.currentSpecSha : null);
                // 【R-9】清除面文案按**实际写读数**分叉（禁静态表：无台账时旧文案仍称「已删」，幂等重试方读到假陈述）。
                //   三档 = ① 真删（wrote:true）② 无台账空操作（wrote:false，键本来就不在）③ dryRun 预演（零写入）。
                const CLEAR_UNRECORDED_CAVEAT = '注意：批内若仍有非空 `owns[]`，门会走 `GATE_OWNS_UNRECORDED`（有声明无台账）——两条都不是「停用」。';
                const clearNoteOf = (() => {
                    if (mode !== MODE_CLEAR) return null;
                    if (dryRun) {
                        return (clearHadLedger
                            ? '**dryRun 预演**：未删任何键（`batch.owns` 键原样保留，零写入）；去掉 `dryRun` 才会真删。'
                            : '**dryRun 预演**：台账本不存在（`batch.owns` 键本来就缺席），本次未删任何键；'
                                + '去掉 `dryRun` 也不会删（幂等空操作）。')
                            + CLEAR_UNRECORDED_CAVEAT;
                    }
                    if (!wrote) {
                        return '台账本不存在：`batch.owns` 键本来就缺席，本次**未删任何键**（幂等空操作）。'
                            + CLEAR_UNRECORDED_CAVEAT;
                    }
                    return '已删 `batch.owns` 键 ⇒ 回到 `enabled:false` 零感知态（guard 的真正停用口）。' + CLEAR_UNRECORDED_CAVEAT;
                })();
                const noteOf = mode === MODE_CLEAR ? clearNoteOf : {
                    [MODE_RECORD]: '台账已落盘（批级单点：重复落账以最后一次为准并留痕 `owns.recorded`）。'
                        + '门（exec 派发）此刻起对该批生效；`reportOnly` 只报不拦，`deadWaiver` 是豁免了未被要求路径的线索。',
                    [MODE_SCAN]: '报告扫描：未改 `batch.owns` 台账，但**本次已落一条 `owns.scan` 事件**（`updatedAt`/`rev` 随之推进）——'
                        + '这是写面，须过属主门；要零写入只读请用 `dryRun:true`。blocking 非空即 exec 派发会被拒。',
                }[mode];
                // 【Lead 硬化 · 2026-11-25】台账无 `source.specPath` ⇒ 派发门的「台账陈旧」判据**永久失效**
                //   （门侧 `currentSpecShaOf` 只能按 `source.specPath` 现算当前 sha，取不到即传 null ⇒「不判陈旧」）。
                //   这条原先是**静默**的：只给 `currentSpecSha` 落账也能过，而 `GATE_OWNS_STALE_SOURCE` 从此不会再响。
                //   不改落账契约（`currentSpecSha` 仍是合法入参），只把失效面写进返回体 —— 静默失效变可见。
                const staleInertWarning = (mode === MODE_RECORD && specPathForLedger === null)
                    ? ' ⚠ 本次落账未带 `specPath`（只给了 `currentSpecSha`）⇒ 台账无 `source.specPath`，'
                    + '派发门的「台账陈旧」判据（GATE_OWNS_STALE_SOURCE）对本批**不会生效**'
                    + '（门侧只能按 specPath 现算当前 sha；取不到 ⇒ 不判陈旧）。'
                    + '要保留陈旧检出，请带 `specPath` 重落账。'
                    : '';
                return {
                    batchId,
                    sessionId,
                    mode,
                    wrote,
                    dryRun,
                    enabled: report.enabled,
                    blocking: report.blocking,
                    reportOnly: report.reportOnly,
                    waived: report.waived,
                    covered: report.covered,
                    duplicateOwners: report.duplicateOwners,
                    deadWaiver: report.deadWaiver,
                    staleSource: report.staleSource,
                    stats: report.stats,
                    actions: [
                        '补认领：`batch_tasks_add` 新增（或在建批时一并声明）带 `owns[]` 的 exec lane，把该路径写进它的 `owns[]`',
                        '显式豁免：规格 `impacted_files.created_waivers[]` 逐条登记（path/reason/approved_by/at 四要素）后重落账',
                    ],
                    note: noteOf + staleInertWarning,
                };
            },
        }),
    ];
}

function newEvent(type, fields = {}) {
    return { ts: new Date().toISOString(), type, ...fields };
}
