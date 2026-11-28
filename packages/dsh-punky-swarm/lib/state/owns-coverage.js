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
// 题二「规格要了、没人产」覆盖判据的**纯函数单点**（批 `infra-guards` · lane `guard-impl`；
//   判据源 = `plan/infra-speclang.yaml` 的 `modularity_design.modules[owns_coverage]` + `shared_data_types[CoverageReport]`）。
//
//   **零 IO / 零事件 / 零写盘**：不读批文件、不读规格内容（sha256 由调用方算好放进 `ledger.source`），
//   所有输入来自 `{tasks, ledger, currentSpecSha}`，输出是**新对象**。
//
// ── 与既有两处「覆盖/产物」面的语义边界（撞名排除，C-IG-6）──────────────────────────────────────
//   · `GATE_ORPHAN_*` 族（`lib/wave-plan.js` 的产物品门）= **产了没人消费**（plan 产物孤儿）；本判据是
//     **规格要了、没人产** —— 方向相反。复用会让 audit 按错误语义读红/读绿。
//     ⚠ 本文件与另两个 owns 模块（`state/gates/owns.js` / `tools/owns-tools.js`）**整词面零命中**
//     既有产物品门的码名（AC-IG-18 的机检口径：`reuse.orphan_product_in_owns_modules == 0`）——
//     故此处只以 `GATE_ORPHAN_*` 族名指代，不写全码名。
//   · 结算期 `GATE_TARGET_*`（`lib/state/gates/targets.js`）= **结算期**「声明的交付文件必须存在
//     且被改动过」（绝对路径）；本判据是**派发期**「谁认领写这个路径」（双根相对路径、不判存在性）。
//     两者语义不共享 ⇒ 不合并、不互相借用（一次误报不得同时打红结算门）。
//
// ── 路径口径（双根自描述，C-IG-8 / 偏离登记 8）─────────────────────────────────────────────────
//   · 裸路径 = **宿主仓相对**（`backend/tools/ci_lock.py`，与规格 `impacted_files.created[]` 同形）；
//   · `engine:` 前缀 = **引擎包根相对**（`engine:lib/state/owns-coverage.js`）；
//   · 绝对路径 / `..` / 空串 / 反斜杠 / `Engine:` 大小写变体一律抛错（fail-closed）。
//   · 引擎侧**不接收仓库根参数**：归属由前缀自描述（摸底卡 C-8 的反面，已登记为偏离 8；理由 = 引擎的
//     运行上下文是任意项目的 workspace，「仓库根」是宿主概念、不是引擎概念）。

const ENGINE_PREFIX = 'engine:';

/**
 * 双根路径词法（单参，**无仓库根入参** —— AC-IG-11 的 `length == 1`）。
 *
 * @param {string} raw 声明的路径（裸仓相对 或 `engine:` 前缀）
 * @returns {{root: 'repo'|'engine', path: string}}
 */
export function normalizeOwnsPath(raw) {
    if (typeof raw !== 'string') {
        throw new Error('owns path must be a string (got ' + typeof raw + ')');
    }
    const s = raw.trim();
    if (!s) {
        throw new Error('owns path must be a non-empty string');
    }
    if (s.includes('\\')) {
        throw new Error('owns path must use "/" separators (backslash rejected: ' + s + ')');
    }
    // `Engine:` 大小写变体**不得**被当成裸仓相对路径（否则 `Engine:lib/x` 会以 repo 根静默通过）。
    if (/^engine:/i.test(s) && !s.startsWith(ENGINE_PREFIX)) {
        throw new Error('owns path prefix is case-sensitive: use "engine:" (got: ' + s + ')');
    }
    const isAbsolute = s.startsWith('/') || /^[A-Za-z]:/.test(s);
    if (isAbsolute) {
        throw new Error('owns path must be repo-relative or "engine:"-prefixed (absolute rejected: ' + s + ')');
    }
    let root = 'repo';
    let p = s;
    if (s.startsWith(ENGINE_PREFIX)) {
        root = 'engine';
        p = s.slice(ENGINE_PREFIX.length);
        if (!p) {
            throw new Error('owns path "engine:" prefix requires a package-relative path');
        }
        if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) {
            throw new Error('owns path after "engine:" must be package-relative (got: ' + s + ')');
        }
    }
    const segments = p.split('/');
    if (segments.some((x) => x === '..')) {
        throw new Error('owns path must not contain ".." segments (got: ' + s + ')');
    }
    if (segments.some((x) => x === '')) {
        throw new Error('owns path must not contain empty segments (got: ' + s + ')');
    }
    return { root, path: p };
}

/** 比对用的规范键（`repo:` / `engine:` 前缀 + 归一化后的相对路径）。 */
function canonicalOf(raw) {
    try {
        const n = normalizeOwnsPath(raw);
        // 【Lead 硬化 · 2026-11-25】`.` 段不改变所指文件（`./a/b.js` ≡ `a/b.js` ≡ `a/./b.js`）⇒ **键面剔除**。
        //   不改 `normalizeOwnsPath` 的返回（它按原样回显、其五反例口径已由 C429/C430 锁住），只在比对键上归一：
        //   否则 lane 声明 `./backend/x.py`、台账写 `backend/x.py` 时两键不等 ⇒ **假报 `GATE_OWNS_ORPHAN`**
        //   （误拒方向：守卫会把已覆盖的路径判成无人认领）。实测量：`./a/b.js` 被词法接受但判孤儿 —— 见
        //   `test/owns-hardening.test.js` H-1。
        //   只剔 `.`：**不碰大小写**（`A/x` 与 `a/x` 在 Windows 同一文件、在 Linux 不同文件 ⇒ 保原样，不猜平台）。
        const stripped = n.path.split('/').filter((seg) => seg !== '.').join('/');
        // 整条路径就是 `.` / `./` 时剔除后为空 —— 无从归一，退化为原值比对（拿不准就不额外拒）。
        if (stripped.length === 0) return 'raw:' + String(raw);
        return n.root + ':' + stripped;
    }
    catch {
        // 归一化失败的条目（手工构造的坏台账）**不得**让扫描器抛错中断整批判定：
        //   退化为按原值比对（误报率优先于召回率：拿不准就不额外拒），路径仍在 blocking 里逐条列出。
        return 'raw:' + String(raw);
    }
}

function stringListOf(v) {
    if (!Array.isArray(v)) return [];
    return v.filter((x) => typeof x === 'string');
}

/**
 * 「路径 → 认领它的 lane 列表」索引（`owns[]` 归一化后的比对面）。
 *
 * ── 层维度：**只收 `layer === 'exec'`**（finding R-1；「认领 ≠ 生产」）────────────────────────────
 *   修前本函数只判 `Array.isArray(t.owns)`、全函数无 `layer` 字样 ⇒ plan / audit 层（只读层，
 *   不产代码）写一句 `owns: ['backend/x.py']` 就能进索引，exec 派发门把「有人声称写了它」读成
 *   「有 lane 认领」⇒ `blocking` 清空 ⇒ **门放行**（`gates/owns.js` ⑤ 的 `GATE_OWNS_ORPHAN` 不再触发）。
 *   可证伪对照（`test/owns-coverage-layer.test.js`）：
 *   `[{id:'e1',layer:'exec'}, {id:'p1',layer:'plan',owns:['backend/x.py']}]` + 台账
 *   ⇒ 修前 `blocking:[]`（放行）/ 修后 `blocking:['backend/x.py']`（拒）；
 *   把同一条 `owns[]` 挪到 exec 层 lane 上 ⇒ 修后重新 `blocking:[]`（证明红来自层、不来自路径或台账）。
 *
 *   取舍（**generic 批**：`layer` 缺省。`wave-plan.js` 的 return 白名单恒写 `layer: t.layer ?? null`，
 *   故「无 layer」在持久化后是 `layer === null`，不是 `undefined`）：**无 layer 的 lane 同样不收**。
 *     ① 无 layer ⇒ **无法证明**它是 exec 层（该批未声明三层纪律）⇒ fail-closed 下不得把认领当真；
 *     ② 对门**零回归**：`gates/owns.js` 的 lane 谓词本就要求 `t.layer === 'exec'` 才判本门，
 *        全 generic 批（无任一 exec lane）结构上根本不会跑本门 ⇒ 收不收它都不改变任何门的结论。
 *   代价（显式登记，不静默）：全 generic 批若单独跑 `owns_coverage` **报告**，`requiredCreated` 会
 *   整列显示为 blocking —— 这是**可见的误报**且不触任何门，优于「非 exec 层的认领被当生产」。
 *   批级量 `enabled`（`ownsDeclaredByAnyTask`）**不随本处收窄**：与门侧 `ownsDeclaredAnywhere`
 *   同口径（任一任务声明非空 `owns[]` 即算），使 plan 层误写 `owns[]` 落 `GATE_OWNS_UNRECORDED`
 *   或 `GATE_OWNS_ORPHAN` 而非静默退化成「批级零感知」。
 *
 * @param {Array<object>} tasks wavePlan 扁平任务数组
 * @returns {Map<string, {path: string, lanes: string[]}>}
 */
export function ownsOfTasks(tasks) {
    const index = new Map();
    for (const t of Array.isArray(tasks) ? tasks : []) {
        if (!t || typeof t !== 'object') continue;
        if (t.layer !== 'exec') continue;
        if (!Array.isArray(t.owns)) continue;
        const lane = typeof t.id === 'string' ? t.id : '';
        for (const raw of t.owns) {
            if (typeof raw !== 'string') continue;
            const key = canonicalOf(raw);
            const hit = index.get(key);
            if (hit) {
                if (lane && !hit.lanes.includes(lane)) hit.lanes.push(lane);
                continue;
            }
            index.set(key, { path: raw, lanes: lane ? [lane] : [] });
        }
    }
    return index;
}

/**
 * 覆盖报告（`CoverageReport` 形态，同时是门返回体的超集）。
 *
 * 判据（顺序无关，全部由集合差给出）：
 *   · `blocking      = requiredCreated − waivedCreated − ∪owns`（**必覆盖**，R-11 / P-C 类）
 *   · `reportOnly    = reportOnlyModified − waivedCreated − ∪owns`（**只报不拦**，R-11 / P-D 类）
 *   · `waived        = requiredCreated ∩ waivedCreated`（参与阻断判定的那部分豁免）
 *   · `covered       = requiredCreated − waived − blocking`（`covered ∪ blocking ∪ waived == requiredCreated`）
 *   · `deadWaiver    = waivedCreated − (requiredCreated ∪ reportOnlyModified)`（豁免了不存在/未被要求的路径必报，R-26/B-2）
 *   · `duplicateOwners` = 被 ≥2 条 lane 认领的路径（**线索、非拒因**，R-16）
 *   · `staleSource   = currentSpecSha ≠ ledger.source.sha256`（规格改过而未重落账；本模块不读文件，C-IG-22）
 *   · `enabled       = 存在非空 owns[] 或存在台账`（**批级量**；lane 层谓词在门里施加，见 `gates/owns.js`）
 *
 * @param {{tasks?: Array<object>, ledger?: object|null, currentSpecSha?: string|null}} input
 * @returns {{enabled: boolean, blocking: string[], waived: string[], covered: string[], reportOnly: string[],
 *            duplicateOwners: Array<{path: string, lanes: string[]}>, deadWaiver: string[], staleSource: boolean,
 *            stats: {required: number, waived: number, covered: number, blocking: number, reportOnly: number}}}
 */
export function scanOwnsCoverage(input) {
    const tasks = Array.isArray(input?.tasks) ? input.tasks : [];
    const ledger = input && input.ledger && typeof input.ledger === 'object' ? input.ledger : null;
    const currentSpecSha = typeof input?.currentSpecSha === 'string' && input.currentSpecSha.length > 0
        ? input.currentSpecSha
        : null;

    const index = ownsOfTasks(tasks);
    const ownedKeys = new Set(index.keys());
    const enabled = ownsDeclaredByAnyTask(tasks) || ledger !== null;

    const requiredCreated = stringListOf(ledger?.requiredCreated);
    const waivedCreated = stringListOf(ledger?.waivedCreated);
    const reportOnlyModified = stringListOf(ledger?.reportOnlyModified);
    const waivedKeys = new Set(waivedCreated.map(canonicalOf));

    const waived = [];
    const blocking = [];
    const covered = [];
    for (const raw of requiredCreated) {
        const key = canonicalOf(raw);
        if (waivedKeys.has(key)) { waived.push(raw); continue; }
        if (ownedKeys.has(key)) { covered.push(raw); continue; }
        blocking.push(raw);
    }

    const reportOnly = [];
    for (const raw of reportOnlyModified) {
        const key = canonicalOf(raw);
        if (waivedKeys.has(key)) continue;
        if (ownedKeys.has(key)) continue;
        reportOnly.push(raw);
    }

    const requiredKeys = new Set(requiredCreated.map(canonicalOf));
    const reportOnlyKeys = new Set(reportOnlyModified.map(canonicalOf));
    const deadWaiver = waivedCreated.filter((raw) => {
        const key = canonicalOf(raw);
        return !requiredKeys.has(key) && !reportOnlyKeys.has(key);
    });

    const duplicateOwners = [...index.values()]
        .filter((v) => v.lanes.length > 1)
        .map((v) => ({ path: v.path, lanes: [...v.lanes] }));

    const ledgerSha = typeof ledger?.source?.sha256 === 'string' ? ledger.source.sha256 : null;
    const staleSource = currentSpecSha !== null && ledgerSha !== null && currentSpecSha !== ledgerSha;

    return {
        enabled,
        blocking,
        waived,
        covered,
        reportOnly,
        duplicateOwners,
        deadWaiver,
        staleSource,
        stats: {
            required: requiredCreated.length,
            waived: waived.length,
            covered: covered.length,
            blocking: blocking.length,
            reportOnly: reportOnly.length,
        },
    };
}

/** 「批内是否存在非空 `owns[]`」——与索引分离的显式判据（空数组 / 坏元素不算声明）。 */
function ownsDeclaredByAnyTask(tasks) {
    for (const t of Array.isArray(tasks) ? tasks : []) {
        if (!t || !Array.isArray(t.owns)) continue;
        if (t.owns.some((x) => typeof x === 'string' && x.trim().length > 0)) return true;
    }
    return false;
}
