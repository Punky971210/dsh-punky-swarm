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
// wavePlan 固定语义：DAG 拓扑分层，启动时确定并持久化，绝不在中途重算
// Tier3（dsh-punky-swarm 三层门禁）：任务可声明 layer/consume/produce/outputs/role/skills，
// 建批时做三层契约静态校验（跨层引用 / 有 exec 必有 audit / 路径契约一致性 / skill 声明）；
// cmd 由引擎注入 role/skill 前缀（装配可插拔，不绑定 punky-preset）。
// resume 契约：task 可声明 checkpoint:{steps}（总步数）与 resume:boolean
// （崩溃后新 worker 允许参考 checkpoint 跳过已完成步骤）——校验放行 + 字段透传（与 condition 同模式，
// 默认关场景仅存元数据，消费方按 capabilities.worktree.enabled 开关生效）；resumeClauseFor(task) 供
// 派发侧注入固定任务包条款（RESUME_CLAUSE）。
// 类型化说明：输入面 WavePlanTaskInput（id 必填其余可选）/ 持久面 WavePlanTask（缺省落 null/[]/false），
//   buildWavePlan 是两形态间的唯一规范化桥；topoWaves 产物 id 必命中 tasks（find 单点断言）；
// （历史注记：本处曾有 plan/audit 牵头角色判定，2026-09-26 用户裁决全链删除 —— 详见下方函数头）
//   全部消解路径均为类型适配，运行期语义零变更。
//
// r2 扩域（e2，**仅追加式最小编辑**）：建批期 presence 硬约束 + A1 悬空产物**主防线**（O-1 双点强制）。
//   判据同源：本文件**引用** `lib/state/gates.ts` 的 `presenceJudge`（唯一实现，`mode:'declare'`），
//   不自带任何 presence 判定逻辑。他方在建批期的 `GATE_AUDIT_INPUT_MISSING` 块（本 lane 追加前处于
//   `:469-488`；追加后落 `:555-578`，`throw` 在 `:576`）**逻辑逐字保留**，本批新增校验一律**追加**在其后
//   （既有拒因优先级/消息不变）。
import { BLIND_REVIEW_ROLES } from './assembly/schema.js';
// 团队角色集（可拔插）——各层声明角色 ∪ 扩展角色 ∪ 额外牵头角色，缺声明回落引擎基础集
// 【2026-09-27 · team-asset 全量退役】原角色读端 import（资产各层声明角色 ∪ `roles.extra`）**整体删除**：
//   `extraRoles` 恒 `[]` ⇒ 角色白名单 = **引擎基础集**（D-1 裁决：per-team roles 随资产退役一并消失）。
//   （A-5 判据：本文件对 `team-asset` 的间接读面归零。）
// 判据同源（O-4.3 / I-1 / I-2）：建批期**导入**运行期唯一 presence 判据实现（含「声明形态」判据），
//   禁两套逻辑（T35 L3 要求 `lib/wave-plan.js` 内 `presenceJudge` **定义处 = 0** 且**引用**该标识符）。
//   无环证明：`lib/**` 内导入 `wave-plan.js` 的只有 `lib/tools/core.js`（不在 gates.ts 的导入图内）。
import { presenceJudge, declaredKindOf } from './state/gates.js';
// 题二 lane 级认领声明面 `owns[]` 的**双根路径词法**单点（批 `infra-guards` · lane `guard-impl`；
//   `normalizeOwnsPath` 的唯一实现处 = `lib/state/owns-coverage.js`，本文件只调用、不另写一份判据）。
//   无环：`owns-coverage.js` **零 import**（纯函数模块）⇒ 加到 `wave-plan → gates → gates/owns → owns-coverage`
//   这条既有单向上的末端，不引入任何回边。
import { normalizeOwnsPath } from './state/owns-coverage.js';
import { isAbsPath } from './state/constants.js'; // 单点（自有实现收敛改 import）
// 【批 `punky-type-assert-purge-20261103`】类型守卫：替代 6 处 `Array.isArray(x) ? (x as …) : []`
//   里「靠断言补元素类型」的写法 —— `Array.isArray` 只窄化到 `any[]`，元素类型仍由断言声明；
//   谓词把「是数组**且**元素全是字符串」一次判掉 ⇒ 断言消失且元素类型由运行时真实保证。
import { isStringArray } from './types/guards.js';
// sig 任务内容指纹（N3-②）：唯一计算入口就在本函数（建批全量算；`addPoolTasks`/`addTaskEdges`
//   经同一次重归一化分别做「新任务补算」「受影响任务重算」）；读端口径 `sigOf` 同为该模块单点。
import { computeTaskSig, sigOf } from './sig-fingerprint.js';
// 已裁 B-2（F-8）· 建批期「未知席位名 ⇒ 只告警不拒建批」的比对基准 = **内建职位表**（唯一来源）。
//   为什么不取宿主 roster（用户裁决 Q-3=乙）：`buildWavePlan` 是**零 ctx 纯函数**（本文件全篇纪律），
//   宿主名册是运行期读端（`lib/tools/host-surface.js`）⇒ 引进来即把纯函数变成环境依赖。
//   `lib/roster.js` **零 import**（纯常量 + 纯函数，`:18` 头注自述）⇒ 本导入不引入环、不新增模块边风险。
import { BUILTIN_ROLES } from './roster.js';
const SCHEMA_VERSION = 1;
export const LAYERS = ['plan', 'exec', 'audit'];
// 合法角色集合（**角色标识**：lane 的 `role` 声明面；大小写兼容，内部归一化小写）。
// ⚠ 语义边界（2026-09-26 用户澄清 + 核对）：`role` = **team 中的角色**（如 software-team 的
//   coordinator / designer / coder / tester / reviewer / supervisor），与 team 通道的 `roster`
//   （成员名）**并列不替代**；**非 team 角色不入此集**。
// · `doc-manager` 保留为**历史/兼容角色名**（software-team 已裁为 6 席位、不再含它；
//   其他团队/存量批次声明该名仍走白名单，不误报 GATE_ROLE_INVALID）。
// · 团队自有角色名（如 design-planner / research-planner）曾由 `extraRoles` 扩展入集 ——
//   【2026-09-27 · team-asset 全量退役】该读端（各层声明角色 ∪ `roles.extra`）已删除 ⇒
//   **`extraRoles` 恒空**（= 引擎基础集），团队特有角色名触发 `GATE_ROLE_INVALID` 告警（非拒态，D-1 已裁决接受）。
export const VALID_ROLES = ['coordinator', 'designer', 'coder', 'tester', 'reviewer', 'supervisor', 'doc-manager'];
// 装配扩展角色（盲审三角色，与 assembly/schema.js BLIND_REVIEW_ROLES 同源；装配可插拔扩展点）
export const ROLE_EXTENSIONS = BLIND_REVIEW_ROLES;
// 校验白名单 = 7 角色 ∪ 装配扩展（既有合法装配角色不误报）
const ROLE_WHITELIST = new Set([...VALID_ROLES, ...ROLE_EXTENSIONS]);
// role 归一化：合法角色（大小写不敏感）→ 小写规范名；非法/未声明 → null
// `extraRoles` = 团队声明扩展角色（引擎基础集之外）——**并集**进白名单（可拔插而不削地基）
export function normalizeRole(role, extraRoles = null) {
    if (role == null)
        return null;
    if (typeof role !== 'string')
        return null;
    const norm = role.trim().toLowerCase();
    if (ROLE_WHITELIST.has(norm))
        return norm;
    if (Array.isArray(extraRoles) && extraRoles.some((r) => typeof r === 'string' && r.trim().toLowerCase() === norm))
        return norm;
    return null;
}
// layer → 缺省 role（task 未显式声明 role 时）：plan→designer / audit→supervisor / exec→coder；
// 未声明 layer（generic 任务）→ null（保持现状：不注入 role 前缀，不改变既有 generic 语义）
// 参数含 undefined：调用点（buildWavePlan）传 t.layer 可能为 undefined——宽松输入面，运行期语义零变更
export function defaultRoleForLayer(layer) {
    if (layer === 'plan')
        return 'designer';
    if (layer === 'audit')
        return 'supervisor';
    if (layer === 'exec')
        return 'coder';
    return null;
}
// C 类批次角色齐备门禁（GATE_ROLE_MISSING，warning 语义：事件留痕、不阻断建批，与 GATE_ROLE_INVALID 一致；后续可配 enforce）——
// 背景：实跑证实 C 类批次（多 wave/多 lane/跨层）常缺 plan 层 designer 与 audit 层 supervisor（被 planner/auditor 或 Leader 代劳）。
// C 类形态判定（复用 wavePlan 拓扑信息）：wave 数 >1 或 lane 数 >1 或存在跨 layer 依赖；单 lane 批次（非 C 类形态）不触发本门禁。
// 跨 layer 依赖：任一任务的 deps 中存在 layer 与自身不同的依赖（DAG 跨层编排）
function hasCrossLayerDep(tasks) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    return tasks.some((t) => {
        if (!t.layer)
            return false;
        return (t.deps ?? []).some((d) => {
            const dep = byId.get(d);
            return dep && dep.layer && dep.layer !== t.layer;
        });
    });
}
export function isCClassBatch(tasks, waves) {
    return waves.length > 1 || tasks.length > 1 || hasCrossLayerDep(tasks);
}
// 统计口径：仅按 task 的 layer 字段计（layer==='exec' 的 lane 数）
function countExecLanes(tasks) {
    return tasks.filter((t) => t.layer === 'exec').length;
}
// C+ 判定：任一 task 声明 layer ∈ {plan, exec, audit}（三层批形态）
// 且 layer==='exec' 的 lane 数 ≥ 3 → C+（建批必须携带装配声明）；exec<3 或 generic 批 → 不强制（零感知）
function isCPlusBatch(tasks) {
    const threeTier = tasks.some((t) => t.layer != null && LAYERS.includes(t.layer));
    return threeTier && countExecLanes(tasks) >= 3;
}
// 装配声明必备判定（三层批含 audit lane ⇒ 建批必须携带批次级装配声明）：
//   ① 声明里的 `auditLane` 必须指向 audit 层 lane ⇒「含 audit lane」是该声明可成立的前提；
//   ② 调度真源是任务黑板（`batch.lanes` / `batch.wavePlan`），声明只承载「验收 lane 是谁」这一事实。
//   不强制的形态：generic 批（无 layer 声明）与无 audit 层的批（零感知，与既有行为兼容）。
//   注：`isCPlusBatch`（exec≥3）**当前无任何读端**（2026-12-05 核实，审核批 `e4b-F03`：`Count-Ref` ⇒ 2 =
//   本行定义 + 下面这行注释；`requiresAssemblyDecl` 才是有调用方的那个，见 `:291`）。原注释称「既有读端/
//   测试仍用」与实测不符，已撤。该函数保留与否由后续批次裁决（`likely-dead`，见审核批 `e8-dead` ① 表）。
export function requiresAssemblyDecl(tasks) {
    const threeTier = tasks.some((t) => t.layer != null && LAYERS.includes(t.layer));
    const hasAudit = tasks.some((t) => t.layer === 'audit');
    return threeTier && hasAudit;
}
// assembly 归一化/校验（纯函数，导出供工具与测试共用）：input 缺省/undefined → { decl: null, warnings: [] }
// （非 C+ 批零感知）；结构非法 → throw 'GATE_ASSEMBLY_INVALID: assembly.<field> ...'（fail-closed 拒建批）——
//   非对象 / auditLane、coordinatorLane 非非空字符串；
// roles 词法非法（词条非字符串、或不在合法角色集合 VALID_ROLES∪扩展）→ warnings（GATE_ROLE_INVALID，
//   软告警不阻断建批；事件经既有 gate.role_invalid 通道留痕）。归一化 decl 供 createBatch 持久化（batch JSON 顶层可选字段）。
// 复核补齐：assembly.roles 的词法判定**曾**接受团队声明的角色
//  （若只认引擎基础集 ∪ 盲审三角色 ⇒ 非工程团队在装配声明里写自有角色会被误判 GATE_ROLE_INVALID）
// 【2026-09-27 · team-asset 全量退役】该「读端同源」已作废：资产声明面不存在 ⇒ 调用方 ExtraRoles 恒 `[]`
//  （= 引擎基础集）；`task.role` 与 `assembly.roles` 仍走**同一份** extraRoles，口径不分裂。
export function normalizeAssemblyDecl(input, extraRoles = null) {
    if (input == null)
        return { decl: null, warnings: [] };
    if (typeof input !== 'object' || Array.isArray(input)) {
        throw new Error('GATE_ASSEMBLY_INVALID: assembly must be an object { auditLane, coordinatorLane?, roles? } (got: ' + (Array.isArray(input) ? 'array' : typeof input) + ')');
    }
    const raw = input;
    const warnings = [];
    const auditLane = raw.auditLane;
    if (typeof auditLane !== 'string' || !auditLane.trim()) {
        throw new Error('GATE_ASSEMBLY_INVALID: assembly.auditLane must be a non-empty string (audit lane id, got: ' + String(auditLane) + ')');
    }
    const decl = { auditLane: auditLane.trim() };
    const coordinatorLane = raw.coordinatorLane;
    if (coordinatorLane != null) {
        if (typeof coordinatorLane !== 'string' || !coordinatorLane.trim()) {
            throw new Error('GATE_ASSEMBLY_INVALID: assembly.coordinatorLane must be a non-empty string when present');
        }
        decl.coordinatorLane = coordinatorLane.trim();
    }
    const roles = raw.roles;
    if (roles != null) {
        if (!Array.isArray(roles)) {
            warnings.push({ code: 'GATE_ROLE_INVALID', message: 'assembly.roles must be an array of role strings (got: ' + typeof roles + ')' });
        }
        else {
            const kept = [];
            for (const r of roles) {
                const s = typeof r === 'string' ? r : null;
                if (s === null || !s.trim() || normalizeRole(s, extraRoles) === null) {
                    warnings.push({
                        code: 'GATE_ROLE_INVALID',
                        role: s ?? String(r),
                        message: 'assembly.roles entry "' + (s ?? String(r)) + '" is not a valid role (' + [...VALID_ROLES, ...ROLE_EXTENSIONS].join('/') + ', or any role declared by the team asset)',
                    });
                }
                else {
                    kept.push(s);
                }
            }
            if (kept.length)
                decl.roles = kept; // 合法词条保留（信息性声明；大小写原样透传，词法判定大小写不敏感）
        }
    }
    return { decl, warnings };
}
// ── R-3（P4 授权修复批，2026-09-25 · `plan/fix-spec.md` §2.3）：roster 承载字段 ──
// `roster` = lane ← **roster 成员名**（team 通道执行者标识）。**不设唯一性约束**：
//   · 同类型多成员：`coder-1` / `coder-2` 各书其名（成员名在 `spawn_teammate` 时已固定）；
//   · 一成员多 lane：同一 roster 名出现在多条 lane 的 `roster` 上 ⇒ 合法，**不产告警**（不去重、不查重）。
// ⚠ 与 `owner` **并存互不替代**：`owner` 是公共池归属声明面（不参与门禁），`roster` 是写权判据的输入。
// ⚠ **不参与 `sig`**：`computeTaskSig` 输入面 `{id,layer,role,deps,produce,outputs,cmd}` 逐字不变 ⇒ 既有 sig 基线零漂移。
/** roster 合法形态：非空、无空白、lower-kebab-case 兼容（同 `plan/fix-spec.md` §2.3.4）。 */
export const ROSTER_NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** roster 归一化（纯函数，导出供读端与测试共用）：非字符串（含缺省）⇒ `null`；字符串 ⇒ `trim()`；
 *  trim 后空（空串/纯空白）⇒ `null`；非空 ⇒ `trim()` 原样保留。
 *  **非法形态在此不抛**（拒态须回显 `task`）——词法判据单点 = `buildWavePlan` 建批期，抛 `GATE_ROSTER_INVALID`。 */
export function normalizeRoster(raw) {
    if (typeof raw !== 'string')
        return null;
    const trimmed = raw.trim();
    return trimmed ? trimmed : null;
}
// ── R-5（P4 授权修复批，2026-09-25 · `plan/fix-spec.md` §2.4）：批级通道归属声明的归一化与一致性校验 ──
// **单点判定**（§2.4.4「混用被拒还是告警」= **拒**；且「运行期不再二次判定，禁双重」）：
//   · 枚举非法（非 `dispatch|team|mixed`，含非字符串）⇒ throw `GATE_CHANNEL_INVALID`（回显原值）；
//   · 一致性三条（**仅显式声明时施加**）：
//       `team`     ⇒ **每条** lane 的 `roster` 非空，否则 throw `GATE_CHANNEL_UNRESOLVED`；
//       `dispatch` ⇒ **零条** lane 的 `roster` 非空（写了 roster 即矛盾）；
//       `mixed`    ⇒ 允许并存，但**至少一条** lane 的 `roster` 非空（否则应声明 team/dispatch）；
//   · 缺省（`undefined`/`null`）⇒ `{ channel: 'dispatch', declared: false }`：`channel` 是**归一化读端的有效值**
//     （「缺省 `dispatch`，存量语义零变化」），`declared:false` 指示调用方**不写 `batch.channel` 键**
//     （键不存在 ⇒ 存量读端零感知、零写入，满足 §6.4 R5-d；R5-a「未声明 ⇒ `undefined`/`'dispatch'`」取 **undefined**）。
//     ⚠ 一致性三条**只在显式声明时**施加：未声明（有效值 dispatch）却写了 roster 的形态**放行**——否则
//     「存量批零破坏」（§8）会被追溯性打破；该取舍记为**实现决定**，见 `exec/contract-change.md`。
// 调用点 = 建批路径（`lib/tools/core.js`：`normalizeChannelDecl(channel, tasks)` → 声明时落盘 `batch.channel`）；
// 本函数**零副作用**（不读写批次状态、不产事件），可被测试直调。
/** 批级通道归属声明的归一化 + 一致性校验（**单点判定**）。
 *  **实现与完整口径 = 上方源码的 `//` 详述块**（本行起的 JSDoc 是**指针** —— tsc 只把 JSDoc emit 到
 *  `lib/wave-plan.d.ts`，`//` 不会；故此处只给速查摘录、**不重复正文**，避免双真源漂移）。
 *  摘录：枚举非法 ⇒ throw `GATE_CHANNEL_INVALID`；`team` 缺 roster / `dispatch` 带 roster /
 *  `mixed` 零 roster ⇒ throw `GATE_CHANNEL_UNRESOLVED`；缺省（`undefined`/`null`）⇒
 *  `{ channel:'dispatch', declared:false }`（`declared:false` = 调用方**不写** `batch.channel` 键）。 */
export function normalizeChannelDecl(channel, tasks) {
    if (channel == null)
        return { channel: 'dispatch', declared: false };
    if (channel !== 'dispatch' && channel !== 'team' && channel !== 'mixed') {
        throw new Error('GATE_CHANNEL_INVALID: channel must be one of dispatch|team|mixed (got: ' + String(channel) + ')');
    }
    const declaredChannel = channel; // 上方三字面量守卫已把 channel 收窄为合法枚举 ⇒ 无需断言
    const laneList = Array.isArray(tasks) ? tasks : [];
    const withRoster = [];
    const withoutRoster = [];
    for (const t of laneList) {
        (normalizeRoster(t.roster) === null ? withoutRoster : withRoster).push(String(t.id));
    }
    if (declaredChannel === 'team' && withoutRoster.length) {
        throw new Error('GATE_CHANNEL_UNRESOLVED: channel "team" requires every lane to declare a non-empty roster (lanes missing roster: ' + withoutRoster.join(', ') + ')');
    }
    if (declaredChannel === 'dispatch' && withRoster.length) {
        throw new Error('GATE_CHANNEL_UNRESOLVED: channel "dispatch" forbids roster declarations (lanes with roster: ' + withRoster.join(', ') + ')');
    }
    if (declaredChannel === 'mixed' && !withRoster.length) {
        throw new Error('GATE_CHANNEL_UNRESOLVED: channel "mixed" requires at least one lane to declare a non-empty roster');
    }
    return { channel: declaredChannel, declared: true };
}
// 装配门禁裁决（纯函数，导出供工具与测试共用）：工具 execute 在 validateWavePlan 与 createBatch 之间调用——
//   - decl 悬空 lane id（auditLane/coordinatorLane 不在 tasks）→ throw GATE_ASSEMBLY_INVALID（引用悬空 = 声明无意义，fail-closed）；
//   - 层归属（结构前置）：三层批形态（任一 task 声明 layer）时 auditLane 须指向 audit 层 lane、
//     coordinatorLane 须指向 plan 层 lane；层错配 → throw GATE_ASSEMBLY_INVALID（含层错配明细）。generic 批（无 layer 声明）
//     跳过层归属（无层可归属；带 assembly 仅信息性持久化）；
//   - 非必备形态（generic 无 layer 声明，或无 audit 层的批）→ 'ok'（零感知，行为与现状一致）；
//   - 必备形态且缺 decl → { code: 'GATE_ROLE_ASSEMBLY_MISSING', message }（拒建批，消息自解释补法）；
//   - 必备形态且 decl 齐备 → 'ok'。
//   必备形态 = requiresAssemblyDecl(tasks)（三层批且含 audit 层，2026-09-14 起；此前仅 exec≥3 触发）。
export function assemblyGate(tasks, decl) {
    if (decl != null) {
        const byId = new Map(tasks.map((t) => [t.id, t]));
        // 层归属仅在批内存在声明 layer 的任务（三层批形态）时强制：generic 批无 audit/plan 层概念，跳过（声明无害仅持久化）
        const threeTier = tasks.some((t) => t.layer != null && LAYERS.includes(t.layer));
        const audit = byId.get(decl.auditLane);
        if (!audit) {
            throw new Error('GATE_ASSEMBLY_INVALID: assembly.auditLane "' + decl.auditLane + '" does not match any task id in this batch');
        }
        if (threeTier && audit.layer !== 'audit') {
            throw new Error('GATE_ASSEMBLY_INVALID: assembly.auditLane "' + decl.auditLane + '" must reference an audit-layer lane (found layer: ' + (audit.layer ?? 'none') + ')');
        }
        if (decl.coordinatorLane != null) {
            const coord = byId.get(decl.coordinatorLane);
            if (!coord) {
                throw new Error('GATE_ASSEMBLY_INVALID: assembly.coordinatorLane "' + decl.coordinatorLane + '" does not match any task id in this batch');
            }
            if (threeTier && coord.layer !== 'plan') {
                throw new Error('GATE_ASSEMBLY_INVALID: assembly.coordinatorLane "' + decl.coordinatorLane + '" must reference a plan-layer lane (found layer: ' + (coord.layer ?? 'none') + ')');
            }
        }
    }
    if (!requiresAssemblyDecl(tasks))
        return 'ok';
    if (decl == null) {
        return {
            code: 'GATE_ROLE_ASSEMBLY_MISSING',
            message: "three-tier batch with an audit lane requires an assembly declaration — pass assembly: { auditLane: '<audit lane id>', coordinatorLane?, roles? }",
        };
    }
    return 'ok';
}
export function topoWaves(tasks) {
    if (!Array.isArray(tasks) || tasks.length === 0) {
        throw new Error('tasks must be a non-empty array');
    }
    const ids = new Set();
    for (const t of tasks) {
        if (!t || typeof t.id !== 'string' || !t.id)
            throw new Error('task id required');
        if (ids.has(t.id))
            throw new Error('duplicate task id: ' + t.id);
        ids.add(t.id);
    }
    const deps = new Map();
    for (const t of tasks) {
        const d = Array.isArray(t.deps) ? t.deps : [];
        for (const dep of d) {
            if (!ids.has(dep))
                throw new Error('task ' + t.id + ' depends on unknown id: ' + dep);
        }
        deps.set(t.id, new Set(d));
    }
    const indegree = new Map();
    for (const id of ids) {
        // 【批 `punky-type-assert-purge-20261103`】原「Set 类型断言」由**显式判空**替代。
        //   「`get` 必命中」是**逻辑不变量**（上方 `deps.set(t.id, …)` 已为每个 id 建项），
        //   但 `Map.get` 的返回类型是 `Set<string> | undefined` ⇒ TS 看不到该不变量。
        //   ⚠ 收窄方式：**显式 throw**（不变量破了要响亮），而非 `!`/新 `as`（红区禁）。
        const d = deps.get(id);
        if (!d)
            throw new Error('wave-plan: topoWaves: 拓扑不变量被破坏 —— deps 缺 id ' + String(id));
        indegree.set(id, d.size);
    }
    const waves = [];
    let remaining = new Set(ids);
    const order = [];
    let guard = ids.size * ids.size + 1;
    while (remaining.size > 0) {
        if (--guard < 0)
            throw new Error('cycle detected in task deps');
        const ready = [...remaining].filter((id) => {
            // 【同上批】`remaining ⊆ ids` ⇒ `get` 必命中；同 :366 口径：显式判空替代断言（不变量破则响亮）。
            const d = deps.get(id);
            if (!d)
                throw new Error('wave-plan: topoWaves: 拓扑不变量被破坏 —— remaining 含不在 deps 的 id ' + String(id));
            for (const dep of d)
                if (remaining.has(dep))
                    return false;
            return true;
        });
        if (ready.length === 0)
            throw new Error('cycle detected in task deps');
        waves.push(ready);
        order.push(...ready);
        for (const id of ready)
            remaining.delete(id);
    }
    return { waves, order };
}
// condition 规范化（建批静态声明，两种等价形态 → 统一对象数组）：
//   condition: [{ path, exists: true }]（推荐主形态）/ condition: ['plan/spec.md']（字符串简写 = 存在即满足）
// 非法（非数组 / 元素非法 / path 非空字符串 / exists 非 true）→ throw（fail-closed 拒建批）
// 谓词唯一：exists（MVP 只做存在性判定）；exists: false 反向断言超出 MVP，拒建批。
function normalizeCondition(cond) {
    if (cond == null)
        return null;
    if (!Array.isArray(cond))
        throw new Error('condition must be an array (of {path, exists} objects or path strings)');
    const out = [];
    // 单点断言：Array.isArray 后 cond 为 ConditionClause[] | string[] 之一（元素并集形态），运行期遍历不变
    for (const c of cond) {
        if (typeof c === 'string') {
            if (!c.trim())
                throw new Error('condition path must be a non-empty string');
            out.push({ path: c, exists: true });
        }
        else if (c && typeof c === 'object' && !Array.isArray(c)) {
            if (typeof c.path !== 'string' || !c.path.trim())
                throw new Error('condition path must be a non-empty string');
            if (c.exists !== true)
                throw new Error('condition exists must be true (MVP supports existence predicate only)');
            out.push({ path: c.path, exists: true });
        }
        else {
            throw new Error('condition entries must be {path, exists} objects or path strings');
        }
    }
    return out.length ? out : null; // 空数组 = 无条件（恒满足）
}
// condition 路径契约（与 consume 同源）：相对路径必须在当前批次产物根内（plan/|exec/|audit/ 前缀）；artifacts/ 跨批次先禁；绝对路径放行
// 对所有声明 condition 的任务生效（含 generic 批次），建批入口统一校验（fail-closed 拒建批）
function checkConditionPaths(t, cond) {
    for (const c of cond ?? []) {
        const p = c.path;
        if (isAbsPath(p))
            continue;
        if (p.startsWith('artifacts/'))
            throw new Error('task ' + t.id + ' condition cross-batch reference is disabled in MVP : ' + p);
        if (!/^(plan|exec|audit)\//.test(p))
            throw new Error('task ' + t.id + ' condition must be under plan/|exec/|audit/ or absolute: ' + p);
    }
}
// resume 契约字段规范化（建批静态声明，与 condition 同模式）：
//   checkpoint: { steps: number }（声明本 lane 总步数，供 progress 校验与任务包注入；缺省 null）
//   resume: boolean（声明"崩溃后新 worker 允许参考 checkpoint 跳过已完成步骤"；缺省 false = 现状，行为不变）
// 非法（steps 非正整数 / resume 非 boolean）→ throw（fail-closed 拒建批）
export function normalizeResumeContract(t) {
    let checkpoint = null;
    if (t.checkpoint != null) {
        if (typeof t.checkpoint !== 'object' || Array.isArray(t.checkpoint)) {
            throw new Error('task ' + t.id + ' checkpoint must be an object { steps: number }');
        }
        const steps = t.checkpoint.steps;
        if (!Number.isInteger(steps) || steps < 1) {
            throw new Error('task ' + t.id + ' checkpoint.steps must be a positive integer');
        }
        checkpoint = { steps };
    }
    const resume = t.resume;
    if (resume != null && typeof resume !== 'boolean') {
        throw new Error('task ' + t.id + ' resume must be a boolean');
    }
    return { checkpoint, resume: resume === true };
}
// targets/targetsMarker 契约规范化（targets 声明契约，与 condition/resume 同模式）：
//   targets: string[]——批次产物根外目标文件（exec worker 承诺「修改/生成」的既有文件）的绝对路径数组；
//             相对路径建批拒绝（fail-closed，防把产物相对路径误当 targets）；
//   targetsMarker: string|null——可选内容声明标记（缺省 null = 纯 mtime 校验；非空时目标文件含独立行
//             `targets-claimed: true` 即视为已变更，见 gates.ts checkTargetsGate marker 逃生路径）。
//   targetsNoChange: boolean——零改动声明（缺省 false = 现状：走变更性判定；true 时只核存在性）。
// 非法（targets 非 string 数组 / 空 / 含非绝对路径 / targetsMarker 非 string|null / targetsNoChange 非 boolean）→ throw（fail-closed 拒建批）。
export function normalizeTargetsContract(t) {
    let targets = null;
    if (t.targets != null) {
        if (!Array.isArray(t.targets) || t.targets.length === 0) {
            throw new Error('task ' + t.id + ' targets must be a non-empty string array');
        }
        for (const p of t.targets) {
            if (typeof p !== 'string' || !p.trim()) {
                throw new Error('task ' + t.id + ' targets must be non-empty strings');
            }
            if (!isAbsPath(p)) {
                throw new Error('task ' + t.id + ' targets must be absolute paths (fail-closed, got: ' + p + ')');
            }
        }
        targets = [...t.targets];
    }
    let targetsMarker = null;
    if (t.targetsMarker != null) {
        if (typeof t.targetsMarker !== 'string') {
            throw new Error('task ' + t.id + ' targetsMarker must be a string or null');
        }
        targetsMarker = t.targetsMarker;
    }
    // 缺口修复：零改动声明位——lane 承诺「本 lane 不改动 targets，只核存在性」时置 true。
    //   语义等价于 marker 逃生（显式声明跳过"变更性"判定），但**无需改文件内容**（marker 需要往目标文件写行）；
    //   留痕：gate.target.passed 事件带 mode='no-change' + skippedChange=true（可审计「谁声明了零改动」）。
    let targetsNoChange = false;
    if (t.targetsNoChange != null) {
        if (typeof t.targetsNoChange !== 'boolean') {
            throw new Error('task ' + t.id + ' targetsNoChange must be a boolean');
        }
        targetsNoChange = t.targetsNoChange;
    }
    return { targets, targetsMarker, targetsNoChange };
}
// ── lane 级认领声明面 `owns[]` 归一化（批 `infra-guards` · lane `guard-impl`；判据源 =
//    `plan/infra-speclang.yaml` 的 `modularity_design.modules[owns_declaration]`）──────────────
//   语义**单一**：「本 lane 认领写这些路径」。与 `targets` / `produce` / `outputs` 的边界：
//     · `targets`   = **结算期**「声明的交付文件必须存在且被改动过」（绝对路径、`GATE_TARGET_*`）；
//     · `produce` / `outputs` = 「本 lane 交付的**报告产物**」（相对批次产物根，如 `exec/x.md`）；
//     · `owns`      = **派发期**「谁认领写这个路径」（双根相对路径、**不判存在性**）。
//   三者语义不共享 ⇒ 不合并、不互相借用（`declaredArtifactsOf` 一族**不**收 `owns`：它不是产物）。
//
//   风格照 `normalizeTargetsContract`：缺省 `null`（**未声明 ≠ 声明空**）、非法 fail-closed、
//   **普通 Error**（不新造 `GATE_*` 码 —— 与 targets 现有做法同款，形态错误不另造一套码）。
//
//   ⚠ **幂等是硬要求**（R-23 / C-IG-26）：`addPoolTasks` / `addTaskEdges` 会重跑 `buildWavePlan`
//   把**已落盘**任务再归一化一次；若二次归一改变元素次序或长度，`assertWavePlanImmutable`
//   （`state/store.js` IMM-2/IMM-3）会判「字段被改写: owns」⇒ **任何声明了 `owns[]` 的批永久无法
//   追加任务或补依赖边**（正是 `normalizeCheckpoints` 当初被修的形态）。故实现刻意是
//   「trim + 去重保序、不重排」：`normalizeOwns(normalizeOwns(x))` 与一次归一逐字相等。
export function normalizeOwns(t) {
    if (t.owns == null)
        return null; // 缺省 ⇒ null ⇒ return 字面量**不写该键**（存量批零感知）
    if (!Array.isArray(t.owns) || t.owns.length === 0) {
        throw new Error('task ' + t.id + ' owns must be a non-empty string array');
    }
    const seen = new Set();
    const out = [];
    for (const raw of t.owns) {
        if (typeof raw !== 'string' || !raw.trim()) {
            throw new Error('task ' + t.id + ' owns must be non-empty strings');
        }
        const p = raw.trim();
        // 双根词法 fail-closed（绝对路径 / `..` / 空串 / 反斜杠 / `Engine:` 变体一律抛普通 Error）。
        normalizeOwnsPath(p);
        if (seen.has(p))
            continue; // 去重**保序**（不重排 ⇒ 幂等）
        seen.add(p);
        out.push(p);
    }
    return out;
}
export function normalizeCheckpoints(raw) {
    try {
        if (raw == null)
            return null;
        // ── 【B-6 幂等修复 2026-11-06】已归一形态（`{ items: [...] }`）回灌时必须**原样返回** ──────────────
        // 为什么必须：本函数是**重归一化单点**——`store.addPoolTasks`（追加任务）与 `store.addTaskEdges`
        //   （加边）都会重跑 `buildWavePlan`，把**已落盘的归一产物**（`{ items }`，非数组）再喂进本函数。
        //   若继续走下一行 `Array.isArray(raw) ? raw : []`，`items` 会被静默重置为 `[]`
        //   ⇒ 持久化前后不等 ⇒ `wave-plan-immutable IMM-2「字段被改写: checkpoints」` 拒追加/拒加边
        //   ⇒ **任何声明了 checkpoints 的批永久无法追加任务或补依赖边**（实测：`punky-engine-fix-20261106`
        //   的 `batch_tasks_add` 与 `task_update` 双双被拒）。
        // 判据（幂等性）：`normalizeCheckpoints(normalizeCheckpoints(x))` 必须逐字等于 `normalizeCheckpoints(x)`。
        // ⚠ 只认「非数组对象且含数组型 `items`」这一种形态；其余非法输入仍走下方宽松归一（行为零变化）。
        if (!Array.isArray(raw) && typeof raw === 'object' && 'items' in raw && Array.isArray(raw.items)) {
            return raw;
        }
        const arr = Array.isArray(raw) ? raw : [];
        const out = [];
        const seen = new Set();
        const stringsOf = (v) => {
            const a = Array.isArray(v) ? v : [];
            const r = [];
            for (const x of a) {
                if (typeof x !== 'string')
                    continue;
                const s = x.trim();
                if (s)
                    r.push(s);
            }
            return r;
        };
        for (const item of arr) {
            if (!item || typeof item !== 'object' || Array.isArray(item))
                continue;
            const it = item;
            const id = typeof it.id === 'string' ? it.id.trim() : '';
            if (!id || seen.has(id))
                continue; // id 必填且唯一
            const targetRaw = typeof it.target === 'string' ? it.target.trim() : '';
            // 绝对路径项丢弃（与 targets 语义相反：本字段描述相对产物面，不收绝对路径）。
            if (targetRaw && isAbsPath(targetRaw))
                continue;
            seen.add(id);
            const roundsRaw = it.rounds;
            // 【批 `punky-type-assert-purge-20261103`】原「roundsRaw 数值断言」由 **`typeof` 收窄**替代
            //   （`Number.isInteger` 不是类型守卫，故补 `typeof === 'number'`；语义不变：`isInteger` 本就蕴含 number）。
            const rounds = typeof roundsRaw === 'number' && Number.isInteger(roundsRaw) && roundsRaw >= 1 ? roundsRaw : 1;
            const ctxBudgetRaw = it.ctxBudget;
            const ctxBudget = typeof ctxBudgetRaw === 'number' && Number.isFinite(ctxBudgetRaw) && ctxBudgetRaw > 0
                ? ctxBudgetRaw
                : null;
            // ⚠ 变量名不用 `item`：外层 `for (const item of arr)` 已占用（同块遮蔽会触发 TDZ）。
            const normalized = {
                id,
                // 缺 target ⇒ 保留并标空串（**不静默丢**：渲染层会写成「（未声明目标）」）。
                target: targetRaw,
                outputs: stringsOf(it.outputs),
                acceptance: typeof it.acceptance === 'string' ? it.acceptance.trim() : '',
                rounds,
                ctxBudget,
            };
            // 【e4-ckpt-aux · E4-K1/K2/K3】四段：**逐项**喂四段归一单点（与 `normalizePreflight` 同一实现）。
            //   · 全空 ⇒ **不写四键**（= 未声明；渲染层给恰一行建议性警示，E4-K5）；
            //   · 任一段非空 ⇒ 四键一起写（空段也是 `[]`，与 `PreflightDecl` 同形态，便于渲染层统一判空）；
            //   · 非法形态 ⇒ 归一单点内降级（零 throw，不拒建批，E4-K3）。
            const four = normalizeFourSectionsOf(it);
            if (four.kb.length > 0 || four.skills.length > 0 || four.mcp.length > 0 || four.checklist.length > 0) {
                normalized.kb = four.kb;
                normalized.skills = four.skills;
                normalized.mcp = four.mcp;
                normalized.checklist = four.checklist;
            }
            out.push(normalized);
        }
        return { items: out };
    }
    catch {
        return null; // 任何异常 ⇒ 视同未声明（不阻断建批）
    }
}
// `tasks[].subtasks` 归一化**入口别名**（批 `punky-checkpoint-enforce-20261112` · lane e1-schema）：
//   `subtasks` 与 `checkpoints` **同形同语义**（id 必填唯一 / target 必填非绝对路径 / rounds 默认 1 /
//   ctxBudget 可选 / 零 throw / 幂等），故**只许别名、不许第二份实现**（单点纪律 spec §RQ-3-1、X-8）。
//   ⚠ 写法上刻意**不带调用括号** ⇒ 不增加 `normalizeCheckpoints` 的调用式字面计数（spec V-1 以该计数作结构不变量探针）；
//     若写成包装函数，V-1 的探针读数就会因包装多一处而失真。
export const normalizeSubtasks = normalizeCheckpoints;
// 开工前必做 · 四段声明归一化（P0-1；与 `targetsContract` / `roster` 同族「可选字段 + 归一化恒写」惯用法）。
//   口径（判据源 §A.2 六条，逐条对码）：
//     ① 缺省 / `null` / 非 plain object / 数组 ⇒ `null`（= **未声明** ⇒ 渲染面走警示行，不静默）；
//     ② `kb` / `skills` / `checklist` 非数组 ⇒ `[]`；
//     ③ 数组元素非字符串或 `trim()` 后为空 ⇒ **丢弃该项**（不报错、不拒建批）；
//     ④ `mcp` 元素非对象 / `tool` 非非空字符串 ⇒ 丢弃该项；
//     ⑤ `mcp` 元素缺 `why` / `why` 非字符串 ⇒ **保留该项**、`why` 归一为 `''`
//        （渲染成显式「（用途未声明）」占位，**不静默丢**——丢项会让成员以为没声明过）；
//     ⑥ 四段归一后全空 ⇒ **仍写对象**（声明了就是声明了：渲染出四段 + 每段「本任务未声明此项」占位，
//        与「完全未声明」的警示行**形态可辨**）。
//   **零 throw**（全软）：任何非法形态一律降级，不拒建批、不打任何门禁码；读值异常（如 getter 抛错）
//   同样降级为 `null`——建批期抛错会让整批不可建，而本字段的**唯一**设计目的是提示。
export function normalizePreflight(raw) {
    try {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw))
            return null;
        return normalizeFourSectionsOf(raw);
    }
    catch {
        return null;
    }
}
// ── 【批 `punky-engine-fix2-20261106` · lane `e4-ckpt-aux`】四段归一化**单点**（抽取，非重写）───────
// 抽取理由（判据源 S5-2）：`tasks[].preflight`（任务级四段）与 `tasks[].checkpoints[].{skills,kb,mcp,checklist}`
//   （逐项四段）必须**行为一致**（E4-K2：同一非法夹具分别喂两处，归一结果逐字相等）⇒ 只允许一份实现，
//   禁在 `normalizeCheckpoints` 里再抄一遍 `stringsOf` / mcp 循环（抄一份就有一份漂移面）。
// 口径（原 `normalizePreflight` 的六个 `stringsOf`/mcp 表达式**逐字搬移**，一字未改）：
//   · `kb`/`skills`/`checklist` 非数组 ⇒ `[]`；元素非字符串或 `trim()` 空 ⇒ 丢弃；
//   · `mcp` 元素非对象 / `tool` 非非空字符串 ⇒ 丢弃；缺 `why` ⇒ 保留 + `why: ''`（渲染占位，不静默丢项）；
//   · **永不 null**（空段落 `[]`）：调用方各自决定「空」怎么表达（`normalizePreflight` 恒写对象；
//     `normalizeCheckpoints` 全空则不写键）。
//   ⚠ 入参必须是**已判定为 plain object** 的形态 —— 守卫（`null` / 非对象 / 数组 ⇒ `null`）留在
//     `normalizePreflight` 薄壳内，本函数**不做形态守卫**（逐项 checkpoints 的 `it` 本身必是对象）。
//   **零 throw**：读值异常（getter 抛错）由调用方的 try/catch 兜底降级。
//   返回 `Required<PreflightDecl>`：四键**恒在**（空段 `[]`）—— 调用方无需再判 `undefined`。
function normalizeFourSectionsOf(src) {
    const stringsOf = (v) => {
        const arr = Array.isArray(v) ? v : [];
        const out = [];
        for (const item of arr) {
            if (typeof item !== 'string')
                continue;
            const s = item.trim();
            if (s)
                out.push(s);
        }
        return out;
    };
    const mcpRaw = src.mcp;
    const mcp = [];
    for (const item of (Array.isArray(mcpRaw) ? mcpRaw : [])) {
        if (!item || typeof item !== 'object' || Array.isArray(item))
            continue;
        const tool = item.tool;
        if (typeof tool !== 'string' || !tool.trim())
            continue;
        const whyRaw = item.why;
        mcp.push({ tool: tool.trim(), why: typeof whyRaw === 'string' ? whyRaw.trim() : '' });
    }
    return { kb: stringsOf(src.kb), skills: stringsOf(src.skills), mcp, checklist: stringsOf(src.checklist) };
}
// ── 事前意图 / scope 声明面（批 `intent-scope-impl-20261212` · lane `e1-core`；R-1 / R-2）────────
// 判据源：`openspec/changes/intent-scope-declaration/specs/plan-intent-scope/spec.md` 的 R-1 / R-2；
//   实现语义见同 change 的 `design.md` D2（四档）/ D3（缺省 `null` 机理）/ D5（不新建模块）/ D6（告警）。
// 定位：**纯声明面，零门禁后果** —— 不新增 `GATE_*` 码、不进门链、**不进 `sig`**。
//
// `normalizeIntentScope(task)` 返回 `{ intent, scope, dropped, total }`：
//   · `intent`：`string | null` —— `trim()` 后空 / 非字符串 / 缺省 ⇒ `null`（**恒写**，禁落 `undefined`）；
//   · `scope`：`{ writes: string[], reads: string[] | null } | null` —— **整体 `null`** 当且仅当
//     `writes` 缺失 / 为空 / 全部条目被档④ 丢弃（**禁**落 `{writes: [], reads: null}` 这种「空但非 null」）；
//     `reads` 缺省 / 全丢 ⇒ `null`（**禁** `[]`，与 `consume`/`produce`/`outputs` 的数组缺省同形）；
//   · `dropped`：档④ 丢弃条目数（`writes` ＋ `reads` 合计；**去重不计入**——重复项不是非法条目）；
//   · `total`：参与归一化的条目总数（`writes ∪ reads` 原始条数，供告警读者判丢弃比例）。
//
// ⚠ **`scope` 整体必须能落成 `null`**（本设计最贵的坑）：`assertWavePlanImmutable` 按**顶层任务键的
//  并集**逐键做**整值**比较（`lib/state/store.js:359` 取 `Object.keys` 并集、`:361` 调 `same()` 的
//  `JSON.stringify(a ?? null)`）；存量批任务盘上**无 `scope` 键** ⇒ 旧值 `"null"` ⇒ 归一出**任何**非 `null`
//  的 `scope`（哪怕 `{writes: [], reads: null}`）都会得 `"{…}" !== "null"` ⇒ 误拒 `IMM-3`。
// ⚠ **零 throw**（全软）：任何非法形态只降级 / 丢弃，不拒建批、不打任何门禁码。
// ⚠ **不进 `sig`**：`computeTaskSig` 输入面 `{id,layer,role,deps,produce,outputs,cmd}` 逐字不含这两键
//  ⇒ 声明面增删 / 改写不移动任务内容指纹（R-4 的「sig 零漂移」Scenario 由此成立）；故调用点
//  （`buildWavePlan` 内的 `sig:` 字面量）**不动**——把两键塞进哈希输入会让既有批的 sig 集体漂移。
/** 档④ 丢弃判定（`null` = 丢弃）/ 档①②③ 归一化 —— 单条，判定一律在**正斜杠**路径上做。 */
function normalizeScopeEntry(raw) {
    if (typeof raw !== 'string')
        return null;
    const trimmed = raw.trim();
    if (!trimmed)
        return null; // ④ trim 后空（空串 / 纯空白）
    // 【R-2 增补 · 连续斜杠折叠】`a/b//` ⇒ `a/b/`、`a//b/` ⇒ `a/b/`。位置在逃逸判定**之前**：
    //   `//abs` ⇒ `/abs` 仍被下方「`/` 开头 ⇒ 绝对路径」分支拒（结果不变）。
    //   为什么必须先折：档② 只剥**一个**尾斜杠 ⇒ `a/b//` 得 `a/b//**`，段数组中间多一个空段
    //   （`['a','b','','**']`）⇒ 逐段比较对 `a/b/c.js` **永不命中**，且不属档④ ⇒ **不告警** ——
    //   与「dotfile 被补成 `x/**`」同一失败类（静默永不命中）。折叠纯语法、无例外。
    const s = trimmed.replace(/\/{2,}/g, '/');
    if (s.includes('\\'))
        return null; // ④ 含反斜杠（跨平台逃逸面：Windows 分隔符不进声明面）
    if (s.charAt(0) === '/')
        return null; // ④ 绝对路径（POSIX）
    if (/^[A-Za-z]:/.test(s))
        return null; // ④ 绝对路径（盘符 `X:`，与 `isAbsPath` 同判据的路径面）
    if (s.split('/').some((seg) => seg === '..'))
        return null; // ④ 含 `..` 路径段（仓外逃逸）
    // ③ / ② / ① 的判序：先剥**尾部** `/**`，再看残留有无 `*` ——
    //   只认「`x/**`」这一种通配形态；`a/*.js`（单星）、`a/**/b`（中段 `**`）、`a/b/**/x`（尾段后又跟段）
    //   都归 ④（不支持；判据源见 spec §R-2 档④ 的「含 `**` 但不以 `/**` 结尾」一条）。
    const hasRecursiveSuffix = s.endsWith('/**');
    const body = hasRecursiveSuffix ? s.slice(0, -3) : s;
    if (body.includes('*'))
        return null; // ④ 单星 / 非尾部通配
    if (hasRecursiveSuffix)
        return body + '/**'; // ③ 显式通配：原样（幂等：已归一化条目重归一化得同值）
    // ② 目录递归：**尾斜杠显式**声明目录。禁「basename 是否像扩展名」类推断 ——
    //   `.github`（目录）与 `.gitignore`（文件）在名字层面不可区分，任何推断都会把其中一类
    //   **静默反向处置**（把文件补成 `x/**` ⇒ 该声明永不命中且不告警）。
    if (s.endsWith('/')) {
        const dir = s.slice(0, -1);
        return dir ? dir + '/**' : null; // `'/'` 已在上方绝对路径分支被拒；此处兜 `'//'` 一类残留
    }
    // ① 精确文件：原样保留（匹配按**整串全等**，不做前缀扩展）
    return s;
}
/** 列表级归一化：逐条过 `normalizeScopeEntry`，**去重保序**（不排序），返回 `{ kept, dropped }`。 */
function normalizeScopeList(rawList) {
    const kept = [];
    const seen = new Set();
    let dropped = 0;
    for (const item of rawList) {
        const normalized = normalizeScopeEntry(item);
        if (normalized === null) {
            dropped += 1;
            continue;
        }
        if (seen.has(normalized))
            continue; // 去重（同一条重复声明不算「被丢弃的非法条目」，故不计 dropped）
        seen.add(normalized);
        kept.push(normalized);
    }
    return { kept, dropped };
}
/** 建批期 `tasks[].intent` / `tasks[].scope` 归一化**单点**（R-1 / R-2；零 throw、恒写、非导出局部函数）。 */
function normalizeIntentScope(task) {
    try {
        const intentRaw = task?.intent;
        const intent = typeof intentRaw === 'string' && intentRaw.trim() ? intentRaw.trim() : null;
        const scopeRaw = task?.scope;
        if (!scopeRaw || typeof scopeRaw !== 'object' || Array.isArray(scopeRaw))
            return { intent, scope: null, dropped: 0, total: 0 };
        const writesRaw = Array.isArray(scopeRaw.writes) ? scopeRaw.writes : [];
        const readsRaw = Array.isArray(scopeRaw.reads) ? scopeRaw.reads : [];
        const writes = normalizeScopeList(writesRaw);
        const reads = normalizeScopeList(readsRaw);
        // 不变式①：无有效 `writes` ⇒ `scope` **整体** `null`（IMM-3 硬要求，见上方块注释）；
        // 不变式②：`reads` 全丢 / 未声明 ⇒ `null`（**不是** `[]`）。
        const scope = writes.kept.length === 0
            ? null
            : { writes: writes.kept, reads: reads.kept.length > 0 ? reads.kept : null };
        return { intent, scope, dropped: writes.dropped + reads.dropped, total: writesRaw.length + readsRaw.length };
    }
    catch {
        return { intent: null, scope: null, dropped: 0, total: 0 }; // 读值异常（getter 抛错）⇒ 视同未声明
    }
}
/**
 * 段边界匹配（R-2 的**匹配语义**，供审计 / 读端判定「某目标路径是否落在声明写域内」）。
 *   · `pattern` 以 `/**` 结尾（档②③ 产物）⇒ 去掉尾缀后 `split('/')` 得段数组，与 `target` 的段数组做
 *     **逐段 `===` 前缀比较**（禁 `String.prototype.startsWith`：`a/b/**` 对 `a/bz/c.js` 在字符串前缀上
 *     成立、段边界上不成立 ⇒ 用字符串前缀会误判为命中）；
 *   · 否则（档① 精确文件）⇒ **整串全等**（不复用前缀扩展：`a/b/c.js` 不命中 `a/b/c.js.bak`）。
 * 入参口径：`pattern` 必须是**已归一化**条目（即 `scope.writes[i]` 落盘值）；`target` 为仓根相对、
 *   正斜杠路径。纯函数、零 IO、零 throw（非字符串 ⇒ `false`）。
 */
export function scopeMatchesPath(pattern, target) {
    if (typeof pattern !== 'string' || typeof target !== 'string')
        return false;
    if (!pattern.endsWith('/**'))
        return pattern === target; // 档① 整串全等
    const prefixSegs = pattern.slice(0, -3).split('/');
    const targetSegs = target.split('/');
    if (targetSegs.length < prefixSegs.length)
        return false;
    for (let i = 0; i < prefixSegs.length; i += 1) {
        if (prefixSegs[i] !== targetSegs[i])
            return false; // 逐段相等（段边界敏感）
    }
    return true;
}
// 任务包 resume 契约固定条款：resume: true 时注入 worker 派发提示词——
//   新 worker 先查 checkpoint 历史（lane_checkpoint_status），从最后已 checkpoint 步骤之后继续，禁止重做；
//   每完成一个子步骤立即 lane_checkpoint（携带 progress），禁止攒批。
export const RESUME_CLAUSE = '若本 lane 存在 checkpoint（lane_checkpoint_status 可查），须先查询 checkpoint 历史，从最后已 checkpoint 的步骤之后继续，禁止重做已完成步骤；每完成一个子步骤立即 lane_checkpoint（携带 progress），禁止攒批。';
// 任务包 resume 条款注入：task.resume === true → 返回固定条款文本（注入派发提示词）；否则 null（不注入，现状）
export function resumeClauseFor(task) {
    return task?.resume === true ? RESUME_CLAUSE : null;
}
// ── 建批期 presence / A1 主防线（r2 新增；O-1 双点强制的主防线）───────────────────────────────
// 依据：`convergence-design.md` §5.1（P1 声明在场 / P2 路径契约 / P5 A1 悬空）· §5.2（建批期落点与两码）
//   · §11.A（A1 双点：主防线 = 建批期，二级防线 = 运行期 `checkCompleteGate`）；
//   `plan/spec.md` §3（`GATE_PLAN_PRESENCE_MISSING` / `GATE_ORPHAN_PRODUCT`）· §验收标准 17 / 21b / 21c。
// 判据同源（O-4.3 / I-2）：逐件调用 `presenceJudge({mode:'declare'})` —— **唯一实现**在
//   `lib/state/gates.ts`（运行期以同一函数的 `mode:'runtime'` 调用）；本文件**不自带**presence 判定
//   （T35 L3 口径：`wave-plan.js` 内该函数的**定义处计数必须 = 0**，只允许**引用**该标识符——故本文件的
//   注释文字也不得出现「定义处」形态的该标识符字面量，避免被正则计数误命中）。
// 可达性（Leader 裁定 R-3）：本组校验由 `validateLayerContract` 调用，而后者在 `buildWavePlan`
//   （`lib/tools/core.js:192`）与 `validateWavePlan`（`:193`）两处被调用 ⇒ 抛出点在 `wave_plan.execute`
//   内**真跑可达**（不是 schema/语法层校验，也不是只在 `validateWavePlan` 的旁路里）。
// 形态保真（Leader 裁定 R-1）：声明字符串**原样**读取；`declaredKindOf` 按**声明原文**判 `/` 结尾，
//   本文件**不做**任何尾斜杠规范化 / strip（`buildWavePlan` 亦以 `[...t.produce]` 原样复制）——
//   这是 e1 目录语义二分（`/` 结尾 = 目录语义）可用的前提。
/** 声明面「文本数组」字段名（`produce` / `outputs`）：**类型化常量**，两处共用 ⇒
 *  免去各自的 TaskArrayField 断言（批 `punky-type-assert-purge-20261103`）。 */
const TASK_ARRAY_FIELDS = ['produce', 'outputs'];
/** 任务声明面并集（`produce ∪ outputs`，**保留声明原文**，去重保序）。 */
export function declaredArtifactsOf(t) {
    const out = [];
    for (const field of TASK_ARRAY_FIELDS) {
        for (const p of isStringArray(t[field]) ? t[field] : []) {
            if (typeof p === 'string' && p.trim().length > 0 && !out.includes(p))
                out.push(p);
        }
    }
    return out;
}
/**
 * A1 悬空产物（plan 层）：被声明的 plan 产物**无任何 lane 的 `consume` 引用**（纯读声明面，不读文件正文）。
 * 有意不对称（`design §11.A`）：exec / audit 层产物悬空**不在此列**（exec 产物可能本就是终端交付物）；
 * 它们由运行期 `gateStrength.orphanProducts` 强告警可见（不拒）。
 */
function orphanPlanProductsOf(tasks) {
    const consumed = new Set();
    for (const t of tasks) {
        for (const c of t.consume ?? [])
            if (typeof c === 'string')
                consumed.add(c);
    }
    const orphans = [];
    for (const t of tasks) {
        if (t.layer !== 'plan')
            continue;
        for (const p of declaredArtifactsOf(t))
            if (!consumed.has(p))
                orphans.push(p);
    }
    return orphans;
}
/**
 * 建批期 presence 硬约束 + A1 主防线（fail-closed 拒建批）。两码分工（spec §3 / design §5.2）：
 *   · `GATE_PLAN_PRESENCE_MISSING`：plan lane **未声明**产物 / 声明违反 presence 契约（P1 / P2）；
 *   · `GATE_ORPHAN_PRODUCT`：声明了但**无人 consume**（P5 / A1）⇒ 主防线拒建批。
 * 仅 plan 层（`design §11.A`/A2：exec/audit 的「无产物声明」归运行期 `GATE_EXIT_NO_DECLARATION`，
 * 建批期不扩张该面）；非三层批（无 plan lane）零感知。
 */
function checkPlanPresenceContract(tasks) {
    const planLanes = tasks.filter((t) => t.layer === 'plan');
    if (planLanes.length === 0)
        return;
    for (const t of planLanes) {
        const declared = declaredArtifactsOf(t);
        if (declared.length === 0) {
            throw new Error('GATE_PLAN_PRESENCE_MISSING: plan lane ' + t.id
                + ' declares no produce/outputs — plan 产物必须指导下游执行（拒绝免检：缺声明即拒，无 legacy 回落）'
                + ' ｜【怎么做】给该 plan lane 补 `produce`/`outputs`（至少一件 `plan/` 前缀件，如 `plan/spec.md`），'
                + '并在建批时让下游 lane 的 `consume` 引用它（否则下一道门会以 `GATE_ORPHAN_PRODUCT` 拒）。');
        }
        for (const p of declared) {
            // 逐件走唯一实现（`declaredKind: 'array'` = 声明以数组形态给出；形态按声明原文判 `/` 结尾）
            const v = presenceJudge({
                mode: 'declare', layer: 'plan', declared: [p], declaredKind: 'array', abs: null, content: null,
            });
            if (!v.ok) {
                throw new Error('GATE_PLAN_PRESENCE_MISSING: plan lane ' + t.id + ' declaration ' + JSON.stringify(p)
                    + ' violates the presence contract (mode=declare, declaredKind=' + declaredKindOf(p) + '): '
                    + (v.problems ?? []).join('; ')
                    + ' ｜【怎么做】按 presence 契约改声明形态：`/` 结尾按**目录**判（须非空）、其余按**文件**判；'
                    + '路径须落在本批产物根内的 `plan/` · `exec/` · `audit/` 前缀下，禁 `artifacts/` 跨批前缀。');
            }
        }
    }
    const orphans = orphanPlanProductsOf(tasks);
    if (orphans.length > 0) {
        throw new Error('GATE_ORPHAN_PRODUCT: plan product(s) declared but consumed by no lane: ' + JSON.stringify(orphans)
            + ' — A1 主防线（O-1）：plan 产物必须被至少一条 lane 的 consume 引用；exec/audit 层悬空仅告警不拒（有意不对称）'
            + ' ｜【怎么做】二选一：① 建批时在消费方 lane 的 `consume` 引用该 plan 件（exec/audit 均可）；'
            + '② 去掉该 plan 产物声明（无下游消费者的 plan 件不产出）。产物契约类门可经 `wave_plan({ smoke:true })` 整批豁免（冒烟/探针批专用）。');
    }
}
/** 逐 lane 逐 `consume` 项求缺边并按域分流（**单点判定**，口径见上方注释块）。 */
export function consumeDepsAsymmetryOf(tasks) {
    // 声明面索引：`artifact` → 声明它的 lane（`declaredArtifactsOf` 已去重 ⇒ 同一 lane 不会重复计一条缺口）
    const declared = tasks.map((t) => ({
        id: t.id,
        layer: t.layer ?? null,
        artifacts: declaredArtifactsOf(t),
    }));
    const rows = [];
    for (const l of tasks) {
        const lLayer = l.layer ?? null;
        const deps = new Set(isStringArray(l.deps) ? l.deps : []);
        for (const c of l.consume ?? []) {
            if (typeof c !== 'string' || c.trim().length === 0)
                continue;
            for (const d of declared) {
                if (d.id === l.id)
                    continue; // 自消费不构成边（不判，与「deps 不得自指」同族）
                if (!d.artifacts.includes(c))
                    continue;
                if (deps.has(d.id))
                    continue; // 边已声明 ⇒ 无缺口
                if (d.layer !== 'plan')
                    rows.push({ lane: l.id, from: d.id, artifact: c, domain: 'forced' });
                else if (lLayer !== 'audit')
                    rows.push({ lane: l.id, from: d.id, artifact: c, domain: 'observed' });
                // else：静默豁免（上游 plan ∧ 下游 audit）——不拒、不落事件
            }
        }
    }
    return rows;
}
/** 强制域（域 A ∪ 域 C）缺边 ⇒ **一次聚合拒建批**（新拒码，消息逐缺口回显；本文件内唯一 throw 点）。 */
function checkConsumeDepsSymmetry(tasks) {
    const forced = consumeDepsAsymmetryOf(tasks).filter((r) => r.domain === 'forced');
    if (forced.length === 0)
        return;
    throw new Error('GATE_CONSUME_DEPS_ASYMMETRY: consume references product(s) of lane(s) not declared in deps'
        + ' (audit face / same-tier chain require the edge) — '
        + forced.map((r) => 'lane ' + r.lane + ' consumes ' + JSON.stringify(r.artifact) + ' of ' + r.from).join('; ')
        + ' ｜【怎么做】给消费方 lane 补 `deps` 边（`deps` 建批即固定 ⇒ 只能重建批次改声明；`task_update` 仅对**未派发**任务加边，已派发 lane 冻结）；'
        + '或若该产物本不与消费方构成真实依赖，改由同层/上游 lane 声明它——判据核的是「consume 的产物必须由 deps 入边的 lane 产出」。');
}
// 三层契约静态校验（仅当任一 lane 声明 layer 时启用；generic 批次跳过）
function validateLayerContract(tasks, opts = {}) {
    const plan = tasks.filter((t) => t.layer === 'plan');
    const exec = tasks.filter((t) => t.layer === 'exec');
    const audit = tasks.filter((t) => t.layer === 'audit');
    const used = tasks.some((t) => t.layer != null && LAYERS.includes(t.layer));
    if (!used)
        return;
    if (exec.length === 0 && audit.length === 0 && plan.length === 0) {
        throw new Error('three-tier: layer must be one of plan/exec/audit');
    }
    // 有 exec 必有 audit
    if (exec.length > 0 && audit.length === 0) {
        throw new Error('three-tier: exec layers require at least one audit lane');
    }
    // P1（**全局严格**）：**audit 的判据来源是设计不变量**——三层批中，
    //   只要有 audit lane 声明了 `consume`，就必须**至少一条** audit lane 消费到 **plan 层产物**（验收标准载体）；
    //   否则拒建批 `GATE_AUDIT_INPUT_MISSING`。
    //   语义依据（2026-09-14 用户澄清）：audit 层对的是**总体任务验收**，判据来自 plan 的验收标准；
    //   exec 层的 `reviewer` 只是「初步 audit」（消费 tester 结果），**不外延到总体验收** ⇒ 不能替代本锚定。
    //   判据口径：① 路径在 `plan/` 前缀内，或 ② 由某条 plan lane 显式声明产出（覆盖绝对路径/自定义布局）；
    //   落**批级**而非逐 lane——多 audit lane 设计（panel/aggregate/critic）不必每条都直接消费 spec。
    //   边界：未声明 `consume` 的 audit lane 不在本检查内（由团队 `entry_requires: ['consume']` 在派发面拦）。
    //   内容面（产物正文须含裸标题 `## 验收标准`）在建批时产物尚未生成 ⇒ 落在 entry 期（state/gates.ts）。
    if (audit.length > 0 && plan.length > 0) {
        const planProducts = new Set();
        for (const p0 of plan) {
            for (const f of TASK_ARRAY_FIELDS) {
                for (const p of p0[f] ?? [])
                    planProducts.add(p);
            }
        }
        const isPlanProduct = (p) => (typeof p === 'string' && p.startsWith('plan/')) || planProducts.has(p);
        const consuming = audit.filter((a) => Array.isArray(a.consume) && a.consume.length > 0);
        const anchored = consuming.some((a) => (a.consume ?? []).some((p) => isPlanProduct(p)));
        if (consuming.length > 0 && !anchored) {
            const detail = consuming.map((a) => a.id + ':' + JSON.stringify(a.consume ?? [])).join('; ');
            throw new Error('GATE_AUDIT_INPUT_MISSING: no audit lane consumes a plan-layer product (criteria source) — audit lanes: ' + detail
                + ' ｜【怎么做】在**至少一条** audit lane 的 `consume` 里加一件 plan 产物（`plan/` 前缀件，或由 plan 层 lane 在 produce/outputs 声明的件）；'
                + '该 plan 件正文须含裸标题行 `## 验收标准`（内容可空），否则下一道门 `GATE_AUDIT_CRITERIA_MISSING` 仍拒。'
                + '判据落**批级**（多 audit lane 不必每条都消费 plan 件），改声明须重建批次。');
        }
    }
    // 路径契约一致性：相对路径必须在当前批次产物根内（plan/exec/audit 前缀）；跨批次 artifacts/ 先禁；绝对路径放行（由运行时 gate 校验存在性）
    const checkPaths = (t, field) => {
        for (const p of t[field] ?? []) {
            if (typeof p !== 'string' || !p.trim())
                throw new Error('task ' + t.id + ' ' + field + ' must be non-empty strings');
            if (isAbsPath(p))
                continue;
            if (p.startsWith('artifacts/'))
                throw new Error('task ' + t.id + ' ' + field + ' cross-batch reference is disabled in MVP : ' + p);
            if (!/^(plan|exec|audit)\//.test(p))
                throw new Error('task ' + t.id + ' ' + field + ' must be under plan/|exec/|audit/ or absolute: ' + p);
        }
    };
    for (const t of tasks) {
        if (t.layer != null && LAYERS.includes(t.layer)) {
            checkPaths(t, 'consume');
            checkPaths(t, 'produce');
            checkPaths(t, 'outputs');
            // condition 结构/路径校验在建批入口对所有任务统一做（见 buildWavePlan），此处不重复
        }
    }
    // 跨层引用：exec.consume 的相对 plan/ 路径必须由 plan 层 produce 提供（建批静态校验）
    const planProduces = new Set(plan.flatMap((t) => t.produce ?? []));
    for (const t of exec) {
        for (const p of t.consume ?? []) {
            if (p.startsWith('plan/') && !planProduces.has(p)) {
                throw new Error('task ' + t.id + ' consumes "' + p + '" which is not produced by any plan lane'
                    + ' ｜【怎么做】二选一：① 让 plan lane 的 `produce` 声明该路径（跨层引用必须有生产者）；'
                    + '② 把本 lane 的 `consume` 改成 plan 层真实产出的路径（以 plan lane 的 `produce` 为准，别按预期文件名猜）。');
            }
        }
    }
    // skill 声明校验：非空字符串；真实存在性由装配/技能库在注册侧保证
    for (const t of tasks) {
        if (t.skills != null) {
            if (!Array.isArray(t.skills) || t.skills.length === 0 || t.skills.some((s) => typeof s !== 'string' || !s.trim())) {
                throw new Error('task ' + t.id + ' skills must be a non-empty string array');
            }
        }
        if (t.role != null && (typeof t.role !== 'string' || !t.role.trim())) {
            throw new Error('task ' + t.id + ' role must be a non-empty string');
        }
    }
    // r2 建批期 presence 硬约束 + A1 主防线（**追加在全部既有 throw 之后**）——
    //   位置刻意置于函数末尾：既有拒因（跨层引用 / 路径契约 / 有 exec 必有 audit / audit 判据锚定 /
    //   skills 声明）的触发优先级与消息逐字不变（`contract.test.js` 的 `/not produced by any plan lane/`
    //   等既有断言不受影响），新增两道码只在既有检查全通过后才可能触发。
    // **冒烟/探针批**（`smoke: true`，显式豁免键）跳过本段：
    //   `GATE_PLAN_PRESENCE_MISSING` / `GATE_ORPHAN_PRODUCT` 均属**产物契约类**门，而冒烟批的全部意义就是
    //   「无产物契约地跑通一条通路」（单 lane、不声明产物）⇒ 硬拦即自相矛盾（本轮 Leader 实测两次被此两码拒）。
    //   边界（明示，防扩权）：只跳本段——本函数内其余拒因（有 exec 必有 audit / audit 判据锚定 / 路径契约 /
    //   skills 声明）与**行为安全门**（派发准入 lane 存在性、单写者锁、终态冻结 `GATE_BATCH_TERMINAL`）一字不动。
    //   【2026-10-04 · 批 `consume-deps-guard-20261004`】同分支**追加** `consume` × `deps` 不对称门
    //   （`GATE_CONSUME_DEPS_ASYMMETRY`，域 A ∪ 域 C）。追加位置 = 本函数内**全部既有 throw 之后**（C-4：
    //   既有拒因的触发优先级与消息逐字不变）；与 `checkPlanPresenceContract` **同键豁免**（同属产物契约类门）。
    if (opts.smoke !== true) {
        checkPlanPresenceContract(tasks);
        checkConsumeDepsSymmetry(tasks);
    }
}
// 引擎注入 cmd 前缀：按 role 契约 + 装配的 skill 能力，Leader 只写任务内容
export function assembleCmd(role, skills, cmd) {
    const parts = [];
    if (role)
        parts.push('[role=' + role + ']');
    if (Array.isArray(skills) && skills.length)
        parts.push('[skills=' + skills.join(',') + ']');
    return parts.length ? parts.join(' ') + ' ' + stripCmdPrefix(cmd, role, skills) : (cmd ?? '');
}
/** 引擎注入前缀剥离（`assembleCmd` 的**幂等性**助手）：把 `cmd` **开头**连续出现的、且
 *  **与本次装配值逐字相等**的 `[role=…]` / `[skills=…]` 段剥掉，返回剩余原文。
 *
 *  为什么必须幂等（本函数存在理由）：`buildWavePlan` 是**重归一化单点**——`store.addPoolTasks` /
 *  `store.addTaskEdges` 会把**已落盘**的 wavePlan 任务（其 `cmd` 已含引擎前缀）重新喂进来。
 *  旧实现无条件再拼一次前缀 ⇒ `cmd` 每被归一化一次就多长一截（`[role=coder] run` →
 *  `[role=coder] [role=coder] run` …）。这既让任务包文本随无关操作变脏，也让**基于持久内容**的
 *  sig 在「无关任务」上发生漂移（sig 的语义 = 内容变才变）。
 *
 *  A-1 加固（2026-09-22 修复轮）：**剥的条件从"形态"收紧为"值与本次装配逐字一致"**。
 *  旧实现（无条件剥）的缺陷：用户自己的 `cmd` 原文恰好以 `[role=…]`/`[skills=…]` 开头时被**误剥**，
 *  用户内容**丢失**（`'[role=other] 做某事'` → `'[role=coder] 做某事'`）。
 *  判据（三段）：
 *    · 只剥段字面量 ∈ { `[role=<本次 role>]`（role 非空时）, `[skills=<本次 skills 逗号拼接>]`（skills 非空时）}；
 *    · **允许多次**（覆盖历史重复注入 `[role=coder] [role=coder] run` ⇒ `run`）；
 *    · 遇到**不等于**本次装配值的同形段 ⇒ **停止剥离**，该段及其后原文逐字保留（"逐段停止"语义）。
 *      选"逐段停止"而非"整体放弃"的理由：整体放弃会让 `'[role=coder] [role=other] run'` 每次
 *      重归一化再累一段 ⇒ 前缀膨胀复发；逐段停止既清掉引擎注入面，又逐字保住用户自己的同形文本。
 *  未传 `role` / `skills`（或二者均空）时**可剥集为空 ⇒ 原样返回**（不再有任何无条件剥面）。
 *  已知边界（明示取舍，非缺陷）：同一批内**装配值变更**（如 skills 表变化）时，旧前缀段不再命中可剥集
 *  ⇒ 该段保留（宁可留一段历史前缀，也不误剥用户同形原文）；装配表在批内稳定是既有前提。
 *  非行首的同形文本（如 `见 [role=x]`）不受影响。 */
export function stripCmdPrefix(cmd, role = null, skills = null) {
    let s = typeof cmd === 'string' ? cmd : '';
    const injected = new Set();
    if (role)
        injected.add('[role=' + role + ']');
    if (Array.isArray(skills) && skills.length)
        injected.add('[skills=' + skills.join(',') + ']');
    if (injected.size === 0)
        return s;
    for (;;) {
        const m = s.match(/^\[(?:role|skills)=[^\]\n]*\](\s*)/);
        if (!m)
            return s;
        if (!injected.has(m[0].trim()))
            return s; // 非本次装配值 ⇒ 停止剥离（用户同形原文逐字保留）
        s = s.slice(m[0].length);
    }
}
// P1（2026-09-16）曾把 `team` 改为**必填**；【2026-09-27 用户裁决 + 批 3 资产面全量退役】`team` 降为**可选自由标签**：
//   `null` = 无团队标签，由工具面就地归一化（**纯归类字段**，不参与任何解析）。
//   本函数**不代造默认值**（落 `team: team`，可为 `null`）；读端（store/gates）按「非字符串 = 无团队」处理。
// ── P1/P2 交接门开关（`task-27` 2026-09-17 设计修正）：**唯一解析点** ────────────────────────────
// 【A1-P2-01 补丁③】整块（含设计注释与判据）已**下沉到零依赖叶子** `lib/state/handoff-gate.js`：
//   原实装住在本文件时，`state/gates/entry.js` 与 `state/gates/handoff.js` 只为取本组函数而 import
//   本文件，而本文件 import `state/gates.js` ⇒ 4 模块 SCC（`state/gates.js` / `entry.js` / `handoff.js` /
//   `wave-plan.js`）。下沉后两道门直连叶子，SCC 消失。
//   本文件**保形再导出**下列三符号（导出名 / 参数个数 / 语义逐字不变；`test/handoff-gate-hotconfig.test.js`
//   与 `lib/tools/query-tools.js` 的 import 面逐字不动即通过）。**禁**在此重新实现判据（禁两套读取）。
//   grep 判据口径同步变更：**env 兜底的读取点已唯一化到 `lib/state/handoff-gate.js`**
//   （该文件是唯一消费 `HANDOFF_GATE_ENV` 做 env 取值的地方；本文件只做保形再导出）。
import { handoffGateEnabledOf, handoffGateStateOf, HANDOFF_GATE_ENV } from './state/handoff-gate.js';
export { handoffGateEnabledOf, handoffGateStateOf, HANDOFF_GATE_ENV };
// ── P1 交接门：建批期校验 ─────────────────────────────────────────────
// 判据（**只判一件事**，避免把「DAG 有依赖」误判成「缺交接」）：
//   下游 lane 的某条 `deps` 入边，其**上游 lane 未声明任何交付产物**（`produce ∪ outputs` 皆空）
//   ⇒ 该入边**不可能**产出交接（`handoff_submit` 的 artifacts 必填 ⇒ 无件可交）⇒ 下游永远拿不到依赖 ⇒ **建批期即拒**。
//   反例说明（为什么不否掉「有 deps 但未交接」本身）：**建批期种子**（`store.createBatch` 按每条 deps 入边种
//   `status:'pending'` 的交接条）正是「交接声明来源」——把常态判成缺口会误拒**所有** DAG 批（实测：一次性
//   159 例回归）。「未交接」的拒态属**运行期** entry 门（`GATE_HANDOFF_MISSING`），不属建批期。
// 注：`deps` 指向**不存在的 id** 由 `topoWaves` 报（`depends on unknown id`），本函数不抢答其语义。
// `smoke:true`（冒烟/探针批，gate-lite Q-G1）⇒ 与产物契约类门同键豁免。
function checkHandoffDeclarations(tasks, opts = {}) {
    if (opts.smoke === true)
        return;
    // 策略值由**调用方**解析后传入（工具面持 liveConfig ⇒ 传 `handoffGateEnabledOf(readLiveConfig(deps),'entry')`）；
    //   缺省（直调 `buildWavePlan` / 单测）走**缺省配置**的兜底解析（env → 缺省关）—— 单一解析点不变。
    const gateOn = opts.handoffGate ?? handoffGateEnabledOf({}, 'entry');
    if (!gateOn)
        return; // 门关 ⇒ 建批期零行为变化
    const byId = new Map();
    for (const t of tasks)
        if (t && typeof t.id === 'string' && t.id.length > 0)
            byId.set(t.id, t);
    const delivers = (t) => {
        const up = t;
        const ok = (v) => Array.isArray(v) && v.some((p) => typeof p === 'string' && p.length > 0);
        return !!up && (ok(up.produce) || ok(up.outputs));
    };
    const gaps = [];
    for (const t of tasks) {
        if (!t || typeof t.id !== 'string')
            continue;
        const deps = isStringArray(t.deps) ? t.deps : [];
        for (const d of deps) {
            if (typeof d !== 'string' || d.length === 0)
                continue;
            if (d === t.id)
                continue; // 自指由 topoWaves 报（同一家族）
            if (!byId.has(d))
                continue; // 悬空 id 由 topoWaves 报（不抢答）
            if (!delivers(byId.get(d)))
                gaps.push('edge:' + d + '->' + t.id + ' (上游 lane ' + d + ' 未声明任何交付产物 `produce`/`outputs` ⇒ 无件可交)');
        }
    }
    if (gaps.length > 0) {
        throw new Error('GATE_HANDOFF_MISSING: 下游 lane 的 deps 入边**无交接声明来源**（上游未声明交付产物 ⇒ 交接不可能成立）'
            + ' ⇒ 拒建批（零批次落盘）；缺口：' + gaps.join(', ')
            + ' ——请为上游 lane 声明 `produce`/`outputs`（交接件来源），或经 `smoke: true` 显式声明冒烟/探针批豁免。');
    }
}
// ── N1-R4-1d：`deps` 结构约束（**全局**，2026-09-21 用户裁定）─────────────────────────
/**
 * 结构约束（两条，缺一不可）：
 *   ① **已声明在先**：`deps` 只许指向 tasks 数组中**位于自身之前**的任务（声明顺序 = 拓扑序依据）。
 *   ② **同层或上游层**：只许指向层级 ≤ 自身层级的任务（`plan(0) < exec(1) < audit(2)`）；
 *      `layer == null`（generic）**不参与**层序判定（既有批大量使用 generic，收紧会破坏存量）。
 *   ⇒ 两者成立 ⇒ 依赖图是**严格偏序** ⇒ **成环在结构上不可能** ⇒ 无需运行期成环断言
 *      （用户裁定：不给定「拒绝环」断言，引擎内不设成环回路即可）。
 *   违反 ⇒ 抛**普通 Error**（**不带 `GATE_` 前缀**：2026-09-21 裁定「暂不新建拒码，迁移门禁再议」）。
 */
function validateDepsStructure(tasks) {
    const LIDX = { plan: 0, exec: 1, audit: 2 };
    const byId = new Map();
    for (const t of tasks)
        if (t && typeof t.id === 'string' && t.id)
            byId.set(t.id, t);
    const seen = new Set();
    for (const t of tasks) {
        if (!t || typeof t.id !== 'string' || !t.id)
            continue;
        const cur = t.layer == null ? null : LIDX[String(t.layer)];
        for (const d of isStringArray(t.deps) ? t.deps : []) {
            if (typeof d !== 'string' || !d)
                continue;
            // 分工（**不抢答**既有判据，与 `checkHandoffDeclarations` 同纪律）：
            //   · 自指 ⇒ 由 `topoWaves` 报（cycle detected）
            //   · 悬空 id（deps 指向不存在的任务）⇒ 由 `topoWaves` 报（depends on unknown id）
            //   ⇒ 本函数**只**约束「已存在且声明在先」的依赖顺序与层序。
            if (d === t.id)
                continue;
            if (!byId.has(d))
                continue;
            if (!seen.has(d)) {
                throw new Error('deps 结构约束违反：任务 ' + t.id + ' 的 deps `' + d
                    + '` 未在此前声明（只许指向**已声明在先**的任务；这是「不成环」的结构性保证，非断言检查）');
            }
            const up = byId.get(d);
            const upl = up && up.layer != null
                ? LIDX[String(up?.layer)]
                : null;
            if (cur != null && upl != null && upl > cur) {
                throw new Error('deps 结构约束违反：任务 ' + t.id + '（层 ' + String(t.layer)
                    + '）不得依赖下游层任务 ' + d + '（层 ' + String(up?.layer)
                    + '）；deps 只许指向**同层或上游层**');
            }
        }
        seen.add(t.id);
    }
}
// ── §5.0 第四轴（Wave 2a · B-2）：同一席位**跨层兼任**（**只产记录，不承载通道策略**）─────────────
/**
 * 判据（迭代计划 §B-2 ① / spec `API-SEAT-LAYER-COLLECT`，**只读、零副作用**）：
 *   身份载体 = `lanes[].roster`（席位名，经 `normalizeRoster` 归一）；按席位分组求「该席位涉及的层集」，
 *   层集大小 ≥ 2 ⇒ 该席位在本批内**跨层兼任** ⇒ 产一条记录。
 *
 * **与既有三轴并存、不得合并**（四轴各管一个面；合并任两者 ⇒ 读数不可分辨）：
 *   · 词法 fail-closed 拒 `GATE_ROSTER_INVALID`：席位名**写得对不对**；
 *   · 存在性告警 `WARN_ROSTER_UNKNOWN`：该名在「内建职位表 ∪ 宿主 roster」里**有没有**；
 *   · 消费覆盖告警 `GATE_PAIRING_CARDINALITY_DRIFT`：audit 认领 exec 后**有没有**声明消费其产物；
 *   · **本轴**：同一个席位被排在**不同层**（跨层兼任）。
 *
 * 可达构造（正例，1 条）：`p1`(plan) / `e1`(exec) / `a1`(audit) 三层，其中 `e1` 与 `a1` 同写
 *   `roster: 'coder'` ⇒ `coder` 的层集 = [exec, audit] ⇒ 恰一条记录，`pair = { a:'e1', b:'a1' }`。
 * 三层兼任（正例，**仍 1 条**）：三条 lane 同写 `roster: 'coder'` ⇒ 层集 = [plan, exec, audit] ⇒ 一条记录
 *   （记录基数 = **每席位一条**，不按层对展开；否则下游「恰一条告警」的读数不可判）。
 * 反例（合法复用，禁误伤，0 条）：同一席位写**两条 exec lane**（`e1`/`e2` 皆 `roster: 'coder'`）⇒ 层集 = [exec]；
 *   空 tasks / 全部无 roster / 层值不在 `LAYERS` 内 ⇒ 同样 0 条。
 *
 * 为什么身份载体不是实例 id：实例 id 每次派发都变（会话 id），跨批不可对账；`roster` 是长期身份，
 *   且建批期即全量在内存 ⇒ 同函数内做分组零新增 IO。
 * 为什么本函数**不 throw**：「跨层兼任该不该拒」属**通道策略**（dispatch 拒 / team·mixed 降级），
 *   策略位在建批工具层的通道分档处；纯函数承载它会让 team 档在建批期先炸。
 */
export function collectSeatLayerCollisions(tasks) {
    const list = Array.isArray(tasks) ? tasks : [];
    // 席位 → { lanes（按 tasks 声明序）, byLayer }；`Map` 保持席位首次出现序 ⇒ 返回顺序 = 席位首次出现序
    const seats = new Map();
    for (const t of list) {
        if (!t || typeof t.id !== 'string' || t.id.length === 0)
            continue;
        const seat = normalizeRoster(t.roster);
        if (seat === null)
            continue; // 未声明 roster ⇒ 该 lane 不参与本判据（席位身份无从比较）
        if (!LAYERS.includes(t.layer))
            continue; // 未声明层 / 非 plan|exec|audit ⇒ 该 lane 不参与层集比较
        let rec = seats.get(seat);
        if (!rec) {
            rec = { lanes: [], byLayer: new Map() };
            seats.set(seat, rec);
        }
        rec.lanes.push(t.id);
        const bucket = rec.byLayer.get(t.layer);
        if (bucket)
            bucket.push(t.id);
        else
            rec.byLayer.set(t.layer, [t.id]);
    }
    const out = [];
    for (const [seat, rec] of seats) {
        // 层集按 `LAYERS` 声明序（plan → exec → audit），与声明顺序无关 ⇒ 读数稳定
        const layers = LAYERS.filter((l) => rec.byLayer.has(l));
        if (layers.length < 2)
            continue; // 同层同席位 = 合法复用（不去重、不查重、不告警）
        const repA = rec.byLayer.get(layers[0])[0];
        const repB = rec.byLayer.get(layers[1])[0];
        out.push({
            code: 'GATE_ROLE_INSTANCE_COLLISION',
            seat,
            layers,
            lanes: [...rec.lanes],
            pair: { a: repA, b: repB },
            message: 'seat "' + seat + '" 在本批内**跨层兼任**：layers=' + layers.join('/')
                + '，lanes=' + rec.lanes.join('/') + '（代表对 ' + repA + '×' + repB + '）'
                + ' ⇒ 同一席位被排在多个不同层（第四轴）。拒建批与否由建批工具层按 channel 分档：'
                + 'dispatch ⇒ 拒（GATE_ROLE_INSTANCE_COLLISION）；team|mixed ⇒ 降 WARN_SEAT_LAYER_COLLISION。',
        });
    }
    return out;
}
// ── §5.1 配对基数软校验（`pair_with` 退役后的替代面；**只告警不拒**） ─────────────────────────
/**
 * 判据（规格 `plan/debt-spec.md` §2.1 方案 R，**只读、零副作用**）：对每条 `layer === 'audit'` 的 task，
 * 取其 `deps` 中每条 `layer === 'exec'` 的入边 `E`（= 本 audit lane **认领**了一条 exec lane），
 * 若本 lane 的 `consume` **未覆盖 `E` 的任何交付产物**（`E.produce ∪ E.outputs`；两者皆空 ⇒ 视为覆盖缺失）
 * ⇒ 产一条**告警**（「疑似配对基数漂移：认领即须声明消费该 exec 的产物」+ 建议）。
 *
 * 【2026-09-18 · 替换判据（G-08）】**旧判据已退役**：它比较的是「上游 exec lane 的 `deps` 是否覆盖本 audit
 * lane 的 `deps` 且严格更大」——该判据在**任何合法拓扑下不可满足**（本 audit lane 的 `deps` 含该 exec lane
 * 自身，而任何 lane 的 `deps` 都不含自身；要满足覆盖即须自指环，而该构造在建批期先被 `topoWaves` 以
 * `cycle detected in task deps` 拒绝）⇒ 旧判据恒 `false`，是**零可达性的空转校验**（退役表达式原文与原始读数见
 * `exec/pairing-panel.md` §U-7 与探针 `exec-pairing-panel/probe/u7-reachability.json`，本 docstring 不复制该表达式）。
 * 替换判据与旧判据**注释自述的语义**同旨（「一条 exec lane 被 ≥2 条 audit lane 认领且认领集不同」）：
 * 认领集 = `deps ∩ exec`，覆盖面 = 本 lane 的 `consume`。可达性实证见 `test/wave-plan-pairing.test.js`
 * （六格构造：不可达 3 + 可达 3，逐格断言 + 原始读数）。
 *
 * **不得升级为拒建批**（与容忍口径同纪律）：现网 `leader-direct` 批的 audit lane 常为**单条聚合**
 * （`docs/engine-design-adjudication-20260918.md:46` 实证：声明 3 exec 分支 + `pair_with:"exec"`，实批 1 条聚合
 * audit lane）⇒ 硬拒会**立刻**打断既有建批。`pair_with` 退役后 1:1 配对改由 audit lane 显式 `deps` 表达
 * （`deps` **恰为** `[<对应 exec lane>]`）**并显式消费其交付产物**；跨层聚合由该 audit lane 显式声明全部目标 lane
 * 且逐条消费其产物（认领即须消费）。
 */
export function collectAuditPairingWarnings(tasks) {
    const out = [];
    const byId = new Map();
    for (const t of tasks)
        if (t && typeof t.id === 'string' && t.id.length > 0)
            byId.set(t.id, t);
    const strsOf = (v) => Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.length > 0) : [];
    // 字段访问走单点断言（`WaveTask` = 输入/持久两形态并集，与同文件既有写法同款）
    const depsOf = (t) => strsOf(t?.deps);
    const consumeOf = (t) => strsOf(t?.consume);
    /** 交付产物 = `produce ∪ outputs`（去重；两侧皆空 ⇒ 空集 = 无件可被消费）。 */
    const deliveredOf = (t) => [...new Set([
            ...strsOf(t?.produce),
            ...strsOf(t?.outputs),
        ])];
    for (const t of tasks) {
        if (!t || t.layer !== 'audit')
            continue;
        const own = depsOf(t);
        if (own.length === 0)
            continue;
        const consumed = new Set(consumeOf(t));
        for (const d of own) {
            const up = byId.get(d);
            if (!up || up.layer !== 'exec')
                continue; // 只认领 exec lane（plan/audit 入边不属本判据）
            const delivered = deliveredOf(up);
            // 覆盖判据：该 exec lane 的交付产物**至少一件**被本 audit lane 显式 consume；交付面为空 ⇒ 视为未覆盖
            if (delivered.length > 0 && delivered.some((p) => consumed.has(p)))
                continue;
            out.push({
                code: 'GATE_PAIRING_CARDINALITY_DRIFT',
                task: t.id,
                message: 'audit lane ' + t.id + ' 的 deps 认领了 exec lane ' + d + '（认领即须声明消费该 exec 的产物），'
                    + '但本 lane 的 consume(' + [...consumed].join(',') + ') 未覆盖 ' + d + ' 的任何交付产物'
                    + (delivered.length > 0
                        ? '（' + d + ' 交付：' + delivered.join(',') + '）'
                        : '（' + d + ' **未声明任何交付产物** `produce`/`outputs` ⇒ 视为覆盖缺失）')
                    + ' ⇒ 疑似配对基数漂移：`pair_with` 已退役（Q-A=C），认领集 `deps ∩ exec` 与消费面 `consume` 须逐条对齐'
                    + '（跨层聚合的 audit lane 请把每条目标 exec lane 的交付产物显式写进 `consume`）。'
                    + '**本告警不拒建批**（软校验：只告警，交 Leader/审计裁量）。',
            });
        }
    }
    return out;
}
// ── 建批主函数 ──────────────────────────────────────────────────────────────
export function buildWavePlan({ batchId, tasks, concurrency = 5, team, assembly, smoke = false, handoffGate = undefined, hostRoster = [] }) {
    if (!batchId || typeof batchId !== 'string')
        throw new Error('batchId required');
    // P1 交接门建批期判据（裁决 ②=A）**先于** `topoWaves`：deps 悬空在本门是 `GATE_HANDOFF_MISSING`
    //   （给出「缺哪条边 / 缺哪件来源」），若后置会被 `topoWaves` 的 `depends on unknown id` 抢答 ⇒
    //   调用方拿不到新码语义（码面契约见 §7 判据 1/2）。非 deps 的其它拓扑违规仍由 `topoWaves` 原样报。
    checkHandoffDeclarations(tasks, { smoke: smoke === true, ...(handoffGate === undefined ? {} : { handoffGate }) });
    // N1-R4-1d：**deps 结构约束**（已声明在先 + 同层或上游）——**全局**（建批期 + 追加期 + 加边期同一套）。
    //   2026-09-21 用户裁定「全局化」；撞到的**团队资产**用例整块搁置（等引擎形态），见蓝图 §7.4.1c。
    validateDepsStructure(tasks);
    const { waves } = topoWaves(tasks);
    validateLayerContract(tasks, { smoke: smoke === true });
    // R-3（`plan/fix-spec.md` §2.3.4）：`roster` 词法**建批期 fail-closed 拒**——与 `role` 的**软告警**口径不同：
    //   roster 是 team 通道写权判据的输入，非法值只能拒。**先于任何产物构造**抛 ⇒ 「命中即零批次落盘」（R3-e）。
    //   可达构造（反例）：`roster: 'Coder One'`（含空格/大写）⇒ `GATE_ROSTER_INVALID`（回显 `task` 与 `value`）。
    //   准入形态（正例）：`'coder-1'` / `'  coder-1  '`（trim 后合法）⇒ 放行；`'coder-1'` 书两条 lane ⇒ 放行且零告警。
    for (const t of tasks) {
        const rosterTrimmed = normalizeRoster(t.roster);
        if (rosterTrimmed !== null && !ROSTER_NAME_RE.test(rosterTrimmed)) {
            throw new Error('GATE_ROSTER_INVALID: task ' + t.id + ' roster "' + rosterTrimmed + '" must be non-empty lower-kebab-case matching ^[a-z0-9]+(-[a-z0-9]+)*$');
        }
    }
    // 角色词法集（【2026-09-27 · team-asset 全量退役】）：
    //   原读端 `resolveTeamRoles(team, {root: teamsRoot})` → `unionRoleVocabulary(...)` **已删除**
    //   （资产面不存在 ⇒ `team` / `teamsRoot` 均不再参与角色解析）。
    //   现语义 = **引擎基础角色集**：`extraRoles` 恒空 ⇒ 仅 `VALID_ROLES` ∪ `ROLE_EXTENSIONS` 可用；
    //   团队特有角色名触发 `GATE_ROLE_INVALID` **告警**（非拒态，D-1 已裁决接受）。
    const extraRoles = [];
    // role 集合校验（GATE_ROLE_INVALID，warning 语义：事件留痕、不阻断建批、保持兼容）——
    // 仅「显式声明且非空、但不在合法集合」的 role 触发告警；未声明（走默认值）与归一化后合法的角色不告警
    const warnings = [];
    for (const t of tasks) {
        if (typeof t.role === 'string' && t.role.trim() && normalizeRole(t.role, extraRoles) === null) {
            warnings.push({
                code: 'GATE_ROLE_INVALID',
                task: t.id,
                role: t.role,
                message: 'task ' + t.id + ' role "' + t.role + '" is not a valid role (' + [...VALID_ROLES, ...ROLE_EXTENSIONS].join('/') + ', or any role declared by the team asset); kept as-is for compatibility, layer default applies only when role is omitted',
            });
        }
    }
    // ── 已裁 B-2 / D-3（F-8 返工）：roster 席位名不在「内建职位表 ∪ 宿主 roster」⇒ 只告警不拒建批 ──
    // 与上方 `GATE_ROSTER_INVALID`（`:1152-1157` 词法 fail-closed **拒**）**是两个面，不得混一**：
    //   · 词法非法（含空格/大写）⇒ 上方 throw（**先跑完**：非法形态连告警都不该进）；
    //   · 词法合法但查无此席位 ⇒ **本段**：只落 `warnings[]`（批 `punky-engine-fix2-20261106` · D-2=乙：
    //     **不落任何事件** —— 发射侧由 `lib/tools/wave-plan-tools.js#WARN_SILENT_CODES` 显式跳过），建批照常成功。
    // 基准（用户裁决 2026-11-06，**覆盖** Q-3=乙）：`BUILTIN_ROLES` **∪ 宿主 roster 成员名**（`hostRoster`）。
    //   为什么必须取并集：`lanes[].roster` 的语义是 **roster 成员名**（正例 `coder-1`），而 `BUILTIN_ROLES`
    //   是**职位名**表 ⇒ 只查内建表会把全部成员名形态判成未知席位 ⇒ 上一批实测 1484 条 roster 声明里
    //   1419 条（95.6%）命中告警，告警彻底成噪声 ⇒ 用户裁「不可接受，基准改为并集」。
    //   ⚠ `hostRoster` 是**纯数据形参**（`string[]`，缺省 `[]`）：本函数**至今是零 ctx 纯函数**
    //     （不读 ctx、不做 IO、不 import provider）；宿主 roster 的读取由**调用方**完成后再传入
    //     （唯一接线点 = `lib/tools/wave-plan-tools.js#planArgs` 的 `createRosterPort`）。
    //   ⚠ **不写「宿主 roster 不可用 ⇒ 不告警」的降级分支**（用户裁决 D-3：Harness 几乎不存在 roster
    //     不可用，再不济有 Subagent ID 兜底，该场景现实中不存在）⇒ 读失败的唯一正确行为 =
    //     调用方传 `[]`（**基准退化**）+ **本段告警照旧** + 一行 `logger.warn`。
    // 三条缓冲（不变）：① 永不阻断：不 throw、不进 `GateErrorCode`（`lib/types/contracts.ts` 本批冻结）、
    //   不参与任何 gate 判定；码名用 **`WARN_` 前缀、不是 `GATE_`**（D-2=乙 落地形态）：`GATE_*` 在本仓
    //   承载「拒建批 / 门禁」语义，而本码永不阻断；且不登记词表（用户已裁）⇒ 若仍以 `GATE_` 字面量出现在
    //   `lib/**`，会与「`GATE_` = 门禁语义」的读面冲突 ⇒ 前缀约束**照旧**（该约束**已无机检可依**：
    //   原扫描件 `scripts/check-vocab-counts.mjs` 已于 2026-12-01 退役并**已归档**到
    //   `scripts/_archive/punky-slim-retire-20261201/`；它曾报的缺口 `AC-pack2-2` 用例亦已在同批
    //   **显式删除**，见 `test/accept-pack2-vocabulary.test.js:206-214` ⇒ 本面现由人工审查承载）。
    //   ② 载荷带 `basis` + `hostRosterCount` ⇒ 读端可辨「基准实际只用了内建表」（`hostRosterCount === 0`）；
    //   ③ 噪声面读数落在 `exec/e2-f8.md`，不用「实现正确」一句话带过。
    // 类型：`WavePlanDoc['warnings']` 元素是**闭集**（`lib/types/contracts.ts:266-273`，写入域外+冻结）
    //   ⇒ 用交叉类型承载 `roster` / `basis` / `hostRosterCount` 三键（**不加类型断言**，不碰 contracts）。
    const hostRosterEntries = Array.isArray(hostRoster) ? hostRoster : [];
    // 基准单点（`S3-2`）：`Set` 拼并集 —— **不借用** `lib/roster.js#reconcileRoster`（它返回
    //   `{matched,builtinOnly,hostOnly}` 的**对账**语义，拿它拼并集等于让读端二次解释三集合）。
    const seatSet = new Set(BUILTIN_ROLES);
    for (const entry of hostRosterEntries) {
        const name = typeof entry === 'string' ? entry.trim() : '';
        if (name)
            seatSet.add(name);
    }
    const hostRosterCount = Array.isArray(hostRoster) ? hostRoster.length : 0;
    for (const t of tasks) {
        const rosterSeat = normalizeRoster(t.roster);
        if (rosterSeat !== null && !seatSet.has(rosterSeat)) {
            const unknownSeatWarning = {
                code: 'WARN_ROSTER_UNKNOWN',
                task: t.id,
                roster: rosterSeat,
                basis: 'BUILTIN_ROLES+hostRoster',
                hostRosterCount,
                message: 'task ' + t.id + ' roster "' + rosterSeat + '" is neither in the builtin seat table (BUILTIN_ROLES) nor in the host roster ('
                    + hostRosterCount + ' member name(s)); warned only — batch is still created',
            };
            warnings.push(unknownSeatWarning);
        }
    }
    // §5.1 配对基数软校验（`pair_with`/`perLane` 退役后的替代面）——**只告警不拒**（与容忍口径同纪律）。
    warnings.push(...collectAuditPairingWarnings(tasks));
    const wavePlan = waves.map((ids, idx) => ({
        wave: idx + 1,
        tasks: ids.map((id) => {
            // ids 来自 topoWaves(tasks)（同一 tasks 的拓扑序），理论上必命中；
            // 但**不得用断言掩盖落空**（R-2）：撤掉 `as WavePlanTaskInput` 后 `find` 返回
            //   `WavePlanTaskInput | undefined` ⇒ 显式判空并抛**可读**错误。
            //   仓内**无** `GATE_TASK_NOT_FOUND` 既有约定（实测 0 命中）⇒ 用**普通 Error**，
            //   **不新造 `GATE_*` 码**（避免另造一套错误码体系）。
            const tFound = tasks.find((x) => x.id === id);
            if (!tFound) {
                throw new Error('wave-plan: task id ' + String(id) + ' is referenced by topoWaves but absent from tasks');
            }
            const t = tFound;
            const layer = t.layer ?? undefined;
            // 默认值修正：task 未显式声明 role → 按 layer 取缺省（plan→designer / audit→supervisor / exec→coder；generic 无 layer → null 现状）
            const rawRole = t.role ?? defaultRoleForLayer(layer);
            // 大小写归一化：合法角色（Designer→designer）存小写规范名；非法角色保留原值（兼容，GATE_ROLE_INVALID 告警暴露）
            const role = normalizeRole(rawRole, extraRoles) ?? rawRole;
            let skills = t.skills;
            // 装配补全（可插拔）：未显式声明 skills 时，按 team 装配表的 role → skills 补全（assembly 可选）
            // layer 为 Layer|undefined：undefined 时索引装配表 miss（JS 属性键字符串化语义一致）
            // 【批 `punky-type-assert-purge-20261103`】原「`layer` 断言成 `Layer`」由**守卫收窄**替代：
            //   下方条件加 `layer !== undefined` ⇒ TS 自行窄化，断言消失。
            //   ⚠ 行为等价：原实现 `layers[undefined]` 取到 undefined（属性访问键字符串化后 miss），
            //     与本守卫「直接不进分支」同结果。
            if (assembly && role && skills === undefined && layer !== undefined) {
                const entry = assembly?.layers?.[layer]?.skills?.[role];
                if (entry)
                    skills = entry;
            }
            // condition 结构 + 路径校验（对所有任务，含 generic），fail-closed 拒建批
            const condition = normalizeCondition(t.condition);
            checkConditionPaths(t, condition);
            // resume 契约字段校验 + 透传（checkpoint{steps}/resume 布尔；默认关场景仅存元数据，消费方按开关生效）
            const resumeContract = normalizeResumeContract(t);
            // targets/targetsMarker 契约校验 + 透传（绝对路径 fail-closed 拒建批；未声明 = null = 零感知，
            // 仿 condition 可选字段模式，不升 batch schema 版本）
            const targetsContract = normalizeTargetsContract(t);
            // standalone 契约——lane 声明「无上游消费」（`entry_requires: ['consume']` 强制时的**显式逃生**）。
            //   语义：该 lane 不消费任何上游产物（如批次首 lane、纯取证 lane）；缺省 false = 走 consume 校验。
            //   留痕：entry gate 放行时返回值带 `standalone: true`（store 侧事件可审计「谁声明了无上游」）。
            if (t.standalone != null && typeof t.standalone !== 'boolean') {
                throw new Error('task ' + t.id + ' standalone must be a boolean');
            }
            // B4 逃生阀**可达化**（R-01b，本批 e1 扩面唯一用途）：`standaloneReason` 必须随归一化**落盘**——
            //   entry 门的 standalone 事实核验读该字段（`gates.ts` `standaloneVerdict`）⇒ 归一化丢弃它
            //   会让**任何真实批次**的 standalone 逃生阀恒判 `GATE_STANDALONE_UNJUSTIFIED`（逃生阀不可达）。
            //   类型面说明：`lib/types/contracts.ts` **不在本 lane 白名单写域**（仅 gates.ts / event-types.js /
            //   wave-plan.ts / flows.js）⇒ 以**单点断言**读取该字段（断言纯类型层、运行期零额外语义），
            //   与 `gates.ts` `standaloneVerdict` 的同款断言一致。
            //   取值：非字符串（含缺省）⇒ `null`（与 `targetsMarker` 同风格：缺省落 null 不落 undefined）；
            //   「非空」义务不在建批期判（建批期只判布尔类型；非空 + 无可用上游的语义判据在 entry 门）。
            const standaloneReason = typeof t.standaloneReason === 'string'
                ? t.standaloneReason
                : null;
            // N1-R4-1（K1 公共池）：归属声明——非字符串（含缺省）⇒ `null`（= **在池内**，未派发）。
            //   ⚠ 只作声明面：池 = `owner == null` 的**视图**，不是容器；不引入认领语义，派发仍 Leader 单点。
            // sig 冻结判据（N3-②）与 owner 取值**同源**（单点读取，避免两处各自解释「已派发」）。
            const ownerDecl = typeof t.owner === 'string'
                ? t.owner
                : null;
            // 归一化产物（下面是 sig 的**哈希输入面**与持久面同一份值——顺序约束：先归一化、后取 sig 输入）：
            //   · `cmd` = `assembleCmd` 产物（`[role=…] [skills=…] <原文>`）——**持久形态里的 `cmd` 就是它**；
            //     sig 必须建立在持久字段上，才能让「读回落盘任务 → 重算 sig ⇒ 与落盘 sig 相等」成为**可机检不变量**
            //     （消费点判等、增删任务重归一化、审计复算三处都依赖它）。**不含 `assemblyRef`**；
            //     `role`/`skills` 经 `cmd` 进入（`cmd` 是持久面字段）——装配前缀因此**入指纹**：
            //     role/skills 变 ⇒ 任务包内容变 ⇒ sig 变（与 D-sig-1「只含任务信息」不冲突：
            //     `skills` 是**已解析进任务内容**的字段，`assemblyRef` 那类装配表签名才被 D-sig-1 排除）。
            //   · `layer`/`role`：声明/归一化后的规范值（未声明 layer ⇒ null）；`deps/produce/outputs` 逐字保序。
            // ── 【pk-impl】两处声明面归一（`checkpoints` 全软 / `contract` fail-closed）────────────
            // 【批 `punky-type-assert-purge-20261103`】上批为绕「红区只许改 .ts」而造的 `tDecl`
            //   **交叉扩面已删除**：`checkpoints` / `contract` 现已在 `WavePlanTaskInput` 正式声明
            //   ⇒ 直接读 `t.*`，不再需要任何断言（断言只减不增）。
            const checkpointsRef = normalizeCheckpoints(t.checkpoints); // 未声明 ⇒ null ⇒ **不写键**
            // 【批 `punky-checkpoint-enforce-20261112` · lane e1-schema】`subtasks`（checkpoint **强制面**）：
            //   结构与 `checkpoints` 逐字段同形 ⇒ 归一化**复用同一单点**（本行即 V-1 要求的第 2 处调用点，
            //   禁在本文件内另起去重集 / `isAbsPath` items 循环 —— spec §RQ-3-1 / X-8）。
            //   零 throw（全软）：坏项丢弃、不拒建批、不打门禁码；幂等由 `normalizeCheckpoints` 的
            //   `{items:[…]}` 原样返回分支（:474-476）保证 ⇒ `addPoolTasks`/`addTaskEdges` 重归一化
            //   不会触发 IMM-2/3「字段被改写」双拒（spec V-2 / V-5）。
            const subtasksRef = normalizeCheckpoints(t.subtasks); // 未声明 ⇒ null ⇒ **不写键**
            // 【批 `infra-guards` · lane `guard-impl`】`owns[]` 认领声明面的归一化（题二）。
            //   ⚠ 这里只**算**不**落**——落盘必须靠下方 return 字面量里的 `...(ownsRef !== null ? { owns: ownsRef } : {})`。
            //   同一文件已因「只归一化、不写进白名单 return」踩过两次（`:1336-1340` subtasks /
            //   `:1364-1367` singleArtifactWrite）；这是第三次机会，两处**必须同时存在**。
            const ownsRef = normalizeOwns(t);
            const contractRef = (() => {
                if (t.contract == null)
                    return null; // 缺省 ⇒ 不写键（读取方按 null 处理，兼容存量批）
                const cid = t.contract.id;
                if (typeof cid !== 'string' || !cid.trim()) {
                    // 非法 ⇒ **抛**（fail-closed）：契约缺失/非法是安全问题，与 checkpoints 的「全软」不同。
                    // ⚠ 用**普通 Error**，不新造 `GATE_*` 前缀（验收 5）。
                    throw new Error('task ' + t.id + ' contract.id must be a non-empty string');
                }
                const sha = t.contract.sha256;
                if (sha != null && (typeof sha !== 'string' || !/^[0-9a-f]{64}$/.test(sha))) {
                    throw new Error('task ' + t.id + ' contract.sha256 must be a 64-char lowercase hex string or null');
                }
                return { id: cid, sha256: typeof sha === 'string' ? sha : null }; // typeof 收窄替代 string|null 断言
            })();
            const cmdAssembled = assembleCmd(role, skills, t.cmd ?? '');
            // 【R-1/R-2 · 事前意图 / scope 声明面】归一化**单点**（与 `preflight` / `context` 同为
            //   「可选字段 + 归一化恒写」族）；此处算一次、投影与告警共用，避免二次归一出现两个读面。
            //   ⚠ 丢弃只**告警**、不拒建批（R-5）：码名 `WARN_INTENT_SCOPE_DROPPED` 必须同批登记进
            //     `lib/tools/wave-plan-tools.js#WARN_SILENT_CODES`（否则该文件的兜底会把它落成
            //     `gate.role_invalid` 错标签事件）——登记由 lane `e3-tools` 做，本 lane 只负责 push。
            //   ⚠ 告警**只在当次 `wave_plan` 返回体**内可见（不落盘、不发事件）：`warnings` 仅是本函数
            //     返回值（见函数尾 `warnings`），`lib/state/store/*.js` 不写该键。
            const intentScope = normalizeIntentScope(t);
            if (intentScope.dropped > 0) {
                warnings.push({
                    code: 'WARN_INTENT_SCOPE_DROPPED',
                    dropped: intentScope.dropped,
                    total: intentScope.total,
                });
            }
            return {
                id: t.id,
                cmd: cmdAssembled,
                deps: Array.isArray(t.deps) ? [...t.deps] : [],
                model: t.model ?? null,
                tools: Array.isArray(t.tools) ? [...t.tools] : null,
                // 【pk-impl】`checkpoints`：**缺省不写键**（存量批零感知，不照 `normalizeResumeContract`
                //   的「恒写 null」）；已声明 ⇒ 写归一结果（`items` 可能为空 ⇒ 渲染层给一行降级警示）。
                ...(checkpointsRef !== null ? { checkpoints: checkpointsRef } : {}),
                // 【批 `punky-checkpoint-enforce-20261112` · lane e1-schema】`subtasks` **必须显式落盘**：
                //   漏了这一行 ⇒ 归一结果在持久化时被白名单丢弃 ⇒ 方言判定恒 `legacy`（`'subtasks' in task`
                //   恒 false）⇒ 强制面形同未声明。缺省**不写键**（存量批零感知：未声明的任务上
                //   `'subtasks' in task === false`，spec V-4 逐字可核）。
                ...(subtasksRef !== null ? { subtasks: subtasksRef } : {}),
                // 【批 `infra-guards` · lane `guard-impl`】**`tasks[].owns` 真落盘**（B-8 的第三处同型坑）：
                //   本 return 是**逐字段枚举**的字面量（没有 `...t` 展开）⇒ 少了这一行，`normalizeOwns`
                //   的结果在持久化时被白名单**静默丢弃** ⇒ 派发门 `scanOwnsCoverage` 恒读不到 `owns[]`
                //   ⇒ 守卫 `enabled` 永远 false ⇒ 题二全部 AC 绿而功能不存在（且**不报错**）。
                //   缺省**不写键**（`ownsRef === null` ⇒ 存量批的 `'owns' in task === false`，读面零变化）。
                //   判据：`spec/probe/owns-persist-probe.mjs` 的 `persist.owns_in_task=true`
                //   （同探针的 `persist.subtasks_in_task=true` 是对照组：同一机制下的既有落盘字段）。
                ...(ownsRef !== null ? { owns: ownsRef } : {}),
                // 【pk-impl · R-4】**`tasks[].contract` 真落盘**：缺省不写键；非法在上方 `contractRef` 处
                //   fail-closed 抛（普通 Error）。
                ...(contractRef !== null ? { contract: contractRef } : {}),
                layer: t.layer ?? null,
                role: role ?? null,
                skills: skills ? [...skills] : null,
                consume: Array.isArray(t.consume) ? [...t.consume] : null,
                standalone: t.standalone === true, // true = 声明无上游消费（entry 强制的显式逃生）
                standaloneReason, // B4/R-01b：归一化**保留**理由字段（逃生阀可达化；缺省 null）
                produce: Array.isArray(t.produce) ? [...t.produce] : null,
                outputs: Array.isArray(t.outputs) ? [...t.outputs] : null,
                condition, // lane 条件（统一对象数组形态；缺省 null = 恒满足）
                checkpoint: resumeContract.checkpoint, // { steps } | null（总步数声明，供 progress 校验与任务包注入）
                resume: resumeContract.resume, // boolean（缺省 false = 现状，行为不变）
                targets: targetsContract.targets, // string[] | null（绝对路径目标文件声明；未声明 null = 零感知）
                targetsMarker: targetsContract.targetsMarker, // string | null（内容声明标记；缺省 null = 纯 mtime 校验）
                targetsNoChange: targetsContract.targetsNoChange, // true = 零改动声明（跳过变更性判定，仅核存在性）
                owner: ownerDecl,
                // R-3（`plan/fix-spec.md` §2.3.1/§2.3.2）：roster **恒写**（缺省/非字符串/空串/纯空白 ⇒ `null`，
                //   与 `targetsMarker` 同风格：缺省落 `null` 不落 `undefined`）；非空 ⇒ `trim()` 原样保留。
                //   ⚠ **不进 `sig`**（下方哈希输入面逐字不含 `roster` ⇒ 既有 sig 基线零漂移）。
                //   ⚠ **不设唯一性约束**：同 roster 名书多条 lane 合法（不去重、不告警）。
                roster: normalizeRoster(t.roster),
                // 【2026-09-29 · 批 `cleanup-settle-20260929` G-4（**甲 · 补持久化**）】「单件写盘 lane」的**显式声明位**
                //   **归一化保留**：原实现只在 `composeWorkerPrompt` 的入参面读该字段，而建批归一化**不落**它 ⇒
                //   派发路径（`lib/engine/dispatch.js` 的直读点）**恒读 `undefined`** ⇒ 声明面「写了不生效」。
                //   本批把声明面**接通**：声明 `true` 的 lane 经建批后于批次 JSON 内**可见**，派发时即可走显式抑制支。
                //   ⚠ **不进 `sig`**（下方哈希输入面逐字不含本字段 ⇒ 既有 sig 基线零漂移；与 `roster` 同款处置）。
                //   ⚠ **不改变抑制语义本身**（`composeWorkerPrompt` 内「audit 层 + 写盘面恰一件」的**自动判定**保留）。
                singleArtifactWrite: t.singleArtifactWrite === true,
                // 【批 `punky-guidance-preflight-20261025` · lane `c1-preflight`】P0-1 开工前必做 · 四段声明
                //   **归一化恒写**（缺省/非法形态 ⇒ `null`，与 `targetsMarker` 同风格：不落 `undefined`）。
                //   ⚠ **不进 `sig`**（下方哈希输入面逐字不含本字段 ⇒ 既有 sig 基线零漂移）、**不进 `cmd`**、
                //   **不回写 `skills`**（D3：第三条渲染通道，与装配声明 `[skills=…]` / role 三段并存不合并）。
                //   ⚠ 归一化**零 throw**（全软）：形态不合法只降级，不拒建批、不打任何门禁码。
                preflight: normalizePreflight(t.preflight),
                // 【批 `ctx-fidelity-bing-20261108`】**项目上下文**（本 lane 执行时须知的背景知识）。
                //   归一化**恒写**（缺省/非字符串/空/纯空白 ⇒ `null`，与 `targetsMarker`/`roster` 同风格）。
                //   ⚠ **不进 `sig`**（下方哈希输入面逐字不含本字段 ⇒ 既有 sig 基线零漂移）、**不进 `cmd`**、
                //     **不回写 `skills`**（第五条渲染通道，与装配声明 / role 三段 / preflight 并存不合并）。
                //   ⚠ IMM-2/3 兼容：**恒写 `null`** 是关键 —— 旧批盘上无此键（`p.context === undefined`），
                //     重归一化后 `n.context === null`，而 guard 的 `same()` 是 `JSON.stringify(a ?? null)` 比较
                //     ⇒ `"null" === "null"` 成立 ⇒ 不触发「字段被改写」拒。若改成「缺省不写键」同样安全，
                //     但恒写能让读端少一个 `undefined` 分支（与 roster 同款取舍）。
                //   ⚠ 归一化**零 throw**（全软）：形态不合法只降级，不拒建批、不打任何门禁码。
                context: (() => {
                    const raw = t.context;
                    if (typeof raw !== 'string')
                        return null;
                    const s = raw.trim();
                    return s.length > 0 ? s : null;
                })(),
                // 【批 `intent-scope-impl-20261212` · lane `e1-core` · R-1】**事前意图 / scope 声明面**：
                //   归一化**恒写**这两键（缺省/非法形态 ⇒ `null`，禁落 `undefined`）。
                //   ⚠ 这里是**逐键白名单投影**（本 return 是字面量、无 `...t` 展开）⇒ 少了这两行，归一结果
                //     会被持久化时静默丢弃（`additionalProperties:true` 不报错、无告警）⇒ 下游三读端读到
                //     `undefined`。**漏改即静默失效**，是本 change 最贵的失败形态。
                //   ⚠ **不进 `sig`**（下方 `sig:` 的哈希输入面逐字不含这两键 ⇒ 既有 sig 基线零漂移）。
                //     `scope` 整体 `null` 亦是与 IMM-3 兼容的前提（存量批无该键 ⇒ `"null" === "null"`）。
                intent: intentScope.intent,
                scope: intentScope.scope,
                // sig 任务内容指纹（N3-②）：**唯一计算入口**。两条分支（顺序即语义）：
                //   ① **已派发即冻结**（`owner` 非空，K1 内容冻结的结构推论）：读旧值原样落盘，**不重算**
                //      ——本分支只对「持久形态入参」（`addPoolTasks`/`addTaskEdges` 以落盘 wavePlan 重归一化）
                //      可达；建批输入面无 owner，故正常建批恒走 ②；旧值非 16 hex ⇒ `sigOf` 落 `null` 后回落 ②（自愈）；
                //   ② 计算 `sha256(canonicalJSON({id,layer,role,deps,produce,outputs,cmd}))` 前 16 hex
                //      （D-sig-1 = 不含 `assemblyRef`；D-sig-3 = 16 hex）。
                //   加边重算（D-sig-4）：`addTaskEdges` 改的是**受影响任务**的 `deps` ⇒ 该任务输入变 ⇒ sig 变；
                //   其余任务输入逐字不变 ⇒ 重算得**同值**（「无关任务 sig 不变」的机理，非靠跳算保证）。
                sig: (ownerDecl ? sigOf(t) : null) ?? computeTaskSig({
                    // 哈希输入 = **归一化后、即将落盘的同一份值**（`cmd` 用 `cmdAssembled`，其余同上文字面量）：
                    //   这条约束使「重算 = 落盘值」可机检，禁把未归一化输入混进来（否则同一任务有两个 sig 面）。
                    id: t.id,
                    layer: t.layer,
                    role: role ?? null,
                    deps: Array.isArray(t.deps) ? t.deps : [],
                    produce: Array.isArray(t.produce) ? t.produce : null,
                    outputs: Array.isArray(t.outputs) ? t.outputs : null,
                    cmd: cmdAssembled,
                }),
            };
        }),
    }));
    // 【2026-09-18 · Q-B 取消并发闸】`concurrency` **保留为纯声明 + 回显、零判定**（上游裁决
    //   `docs/engine-design-adjudication-20260918.md:182`）：本行**归一**与下方**回显**逐字不变（改回显/删参数会破
    //   `wave-plan.test.js:44,49,73-75` 与 `gates.test.js:40` 的既有断言），但引擎内**不再有任何分支读它做准入**
    //   （原唯一执行点 = `lib/engine/dispatch.js` 的并发闸，已随 Q-B 整体删除）。
    const concurrencyN = Number.isInteger(concurrency) && concurrency > 0 ? concurrency : 5;
    return {
        schema: SCHEMA_VERSION,
        batchId,
        team: team, // 不代造默认值（`|| 'generic'` 兜底已清退）；`null` = 无团队标签（2026-09-27 起可选、不拒建批）
        wavePlan,
        concurrency: concurrencyN,
        warnings, // role 校验告警（GATE_ROLE_INVALID，warning 语义：不阻断建批；事件留痕由调用方落批次）
    };
}
export function validateWavePlan(plan, opts = {}) {
    if (!plan || typeof plan !== 'object')
        throw new Error('wavePlan must be an object');
    if (plan.schema !== SCHEMA_VERSION)
        throw new Error('unsupported wavePlan schema: ' + String(plan.schema));
    if (!plan.batchId || typeof plan.batchId !== 'string')
        throw new Error('wavePlan.batchId required');
    if (!Array.isArray(plan.wavePlan) || plan.wavePlan.length === 0)
        throw new Error('wavePlan.wavePlan required');
    const seen = new Set();
    for (const w of plan.wavePlan) {
        if (!Number.isInteger(w.wave) || w.wave < 1)
            throw new Error('wave number invalid');
        if (!Array.isArray(w.tasks))
            throw new Error('wave tasks must be an array');
        for (const t of w.tasks) {
            if (!t || typeof t.id !== 'string' || seen.has(t.id))
                throw new Error('task id invalid/duplicate');
            seen.add(t.id);
            if (t.model !== null && typeof t.model !== 'string')
                throw new Error('task model must be string or null');
            // sig（N3-②）形态校验：非 16 hex（含旧批脏值）**不拒**——只作类型面护栏（string 或 null/缺省），
            //   读取一律走 `sigOf`（非 16 hex ⇒ null）。**不得**在此新增拒码（D-sig-2：拒码 union 恒 29）。
            if (t.sig != null && typeof t.sig !== 'string')
                throw new Error('task sig must be string or null');
            if (t.cmd !== undefined && typeof t.cmd !== 'string')
                throw new Error('task cmd must be string');
            if (t.tools !== undefined && t.tools !== null && (!Array.isArray(t.tools) || t.tools.some((x) => typeof x !== 'string')))
                throw new Error('task tools must be string array or null');
            if (t.layer != null && !LAYERS.includes(t.layer))
                throw new Error('task layer invalid: ' + t.layer);
            for (const f of ['consume', 'produce', 'outputs', 'skills']) {
                if (t[f] != null && (!Array.isArray(t[f]) || t[f].some((x) => typeof x !== 'string')))
                    throw new Error('task ' + f + ' must be string array');
            }
            // condition 规范化形态校验（建批后 wavePlan JSON 应为对象数组或 null）
            if (t.condition != null) {
                if (!Array.isArray(t.condition) || t.condition.some((c) => !c || typeof c !== 'object' || Array.isArray(c) || typeof c.path !== 'string' || c.exists !== true)) {
                    throw new Error('task condition must be [{path, exists: true}, ...] array or null');
                }
                checkConditionPaths(t, t.condition);
            }
            // checkpoint/resume 形态校验（建批后 wavePlan JSON 应为 {steps} | null / boolean）
            if (t.checkpoint != null && (typeof t.checkpoint !== 'object' || Array.isArray(t.checkpoint) || !Number.isInteger(t.checkpoint.steps) || t.checkpoint.steps < 1)) {
                throw new Error('task checkpoint must be { steps: positive int } or null');
            }
            if (t.resume != null && typeof t.resume !== 'boolean') {
                throw new Error('task resume must be boolean');
            }
            // targets/targetsMarker 形态校验（与建批规范化同语义，防伪造/篡改）：
            // targets 为绝对路径 string 数组（相对路径 fail-closed 拒）；targetsMarker 为 string|null
            if (t.targets != null && (!Array.isArray(t.targets) || t.targets.length === 0 || t.targets.some((x) => typeof x !== 'string' || !x.trim() || !isAbsPath(x)))) {
                throw new Error('task targets must be a non-empty string array of absolute paths');
            }
            if (t.targetsMarker != null && typeof t.targetsMarker !== 'string') {
                throw new Error('task targetsMarker must be string or null');
            }
        }
    }
    const flat = plan.wavePlan.flatMap((w) => w.tasks);
    topoWaves(flat);
    validateLayerContract(flat, { smoke: opts.smoke === true });
    return true;
}
