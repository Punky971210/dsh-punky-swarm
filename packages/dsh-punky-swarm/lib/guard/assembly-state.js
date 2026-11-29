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

// lib/guard/assembly-state.js —— 治理面**装配态**的只读读数单点（批 punky-fix-ag-20261129 / AG-02 / 规格 §2.3）
//
// 为什么必须有它：治理面可以「半装配」（`pre`/`post` 挂上、写路径护栏三个 intent 事件一个没挂），
//   而修前**没有任何对外读数出口** —— `lib/tools/**` 与 `lib/panel/**` 对 `governanceHook` 命中 0，
//   治理面唯一读点是 `lib/index.js:1124` 的一行 info 日志。⇒ 半装配对用户与巡检面都不可见。
//
// **只读纪律（规格 C-7，硬约束）**：本模块**只**记录装配**实际返回值**，**不读任何配置文件**。
//   `lib/panel/gov-config.js` 读的是磁盘 `runtime.json` 的 `governance` 段 = **配置态**；
//   两者不是同一件事（partial 档的实证就是「配置在、装配缺」），**禁混用**。
//
// 三态判据（`governanceAssemblyPhaseOf`，机械可判，AC-7 直接引用这三条）：
//   · `ok`      ：`hook.installed === true` **且** `writePath.installed === true`
//   · `inert`   ：`hook.inert === true`（装配被**拒绝** ⇒ 整条治理面零生效，可见故障）
//   · `partial` ：其余（装配**做了一半**：`hook` 或写路径护栏缺一）
//   ⚠ `partial` 取「其余」而不是单列 `hook.installed===true && writePath.installed===false`：
//     §2.1 收紧后半装配的 `hook.installed` 已是 `false`（AC-6 明确要求），若体检式并列三条件，
//     半装配就会掉出三态表变成「无态」—— 三态必须是**全序且覆盖全集**的。
//
// 语义边界：`inert` 与 `partial` 不是一回事。`inert` = 治理面**整体没装**（dispose 空实现、零拦截）；
//   `partial` = 治理面**装了一半**（部分判定面生效）。混同会让「装了一半」继续被当成「装好了」或「没装」。

/** 装配态单槽（进程内唯一 = ESM 模块单例）。`null` = 从未记录过任何一次装配。 */
let LAST_ASSEMBLY = null;

const boolOf = (v) => v === true;
const stringOrNull = (v) => (typeof v === 'string' && v.length > 0 ? v : null);

/**
 * 三态判定（纯函数，零 IO）。输入只取两条布尔链，不猜、不补默认值。
 * @param {{hook?: {installed?: boolean, inert?: boolean}, writePath?: {installed?: boolean}}} [snapshot]
 * @returns {'ok'|'partial'|'inert'}
 */
export function governanceAssemblyPhaseOf(snapshot) {
  const hook = snapshot?.hook;
  const writePath = snapshot?.writePath;
  if (boolOf(hook?.inert)) return 'inert';
  if (boolOf(hook?.installed) && boolOf(writePath?.installed)) return 'ok';
  return 'partial';
}

/**
 * 规范化成对外返回体（四键，**字段只增**；AC-7）。
 * @param {{hook?: object, writePath?: object, configSource?: string, at?: string}|null} snapshot
 * @returns {{hook: {installed: boolean, inert: boolean, reason: string|null},
 *            writePath: {installed: boolean, missing: string[]},
 *            phase: 'ok'|'partial'|'inert', configSource: string}}
 */
export function governanceAssemblyReportOf(snapshot) {
  const hook = {
    installed: boolOf(snapshot?.hook?.installed),
    inert: boolOf(snapshot?.hook?.inert),
    reason: stringOrNull(snapshot?.hook?.reason),
  };
  const srcMissing = Array.isArray(snapshot?.writePath?.missing) ? snapshot.writePath.missing : [];
  const writePath = {
    installed: boolOf(snapshot?.writePath?.installed),
    // 只保留字符串事件名：读数是**事件名集**（AC-8 的断言对象），混入非字符串会让调用方无从诊断
    missing: srcMissing.filter((name) => typeof name === 'string' && name.length > 0),
  };
  const normalized = {
    hook,
    writePath,
    phase: governanceAssemblyPhaseOf({ hook, writePath }),
    configSource: typeof snapshot?.configSource === 'string' && snapshot.configSource.length > 0
      ? snapshot.configSource : 'default',
  };
  return normalized;
}

/**
 * 登记一次**真实装配结果**（唯一写入口）。调用方只能是装配路径本身：
 *   · `lib/guard/wiring.js#installGovernanceHook`（直调路径 / 端口路径共用）
 *   · `lib/guard/index.js#mount` 的 catch（mount 抛错 ⇒ inert 兜底）
 * 传的是**装配返回的句柄本体**，不是重新推导出来的状态（禁第二真源）。
 * 返回**同一句柄引用**（与 `registerCorePort` 同款语义）⇒ 调用点可 `return recordGovernanceAssembly(...)`，
 * 不出现「登记 + 另建一份返回值」的双写形态。
 * @param {object} handle `installGovernanceHook` 的返回值（或 inert 兜底句柄）
 * @param {{configSource?: string}} [meta]
 * @returns {object} 入参句柄本体
 */
export function recordGovernanceAssembly(handle, { configSource } = {}) {
  LAST_ASSEMBLY = {
    hook: { installed: handle?.installed, inert: handle?.inert, reason: handle?.reason },
    // ⚠ 只认句柄自带的 `writePath`：`inert` 句柄没有该键 ⇒ 记 `installed:false`（**不得**推成 true）
    writePath: {
      installed: handle?.writePath?.installed,
      missing: handle?.writePath?.missing,
    },
    configSource,
    at: new Date().toISOString(),
  };
  return handle;
}

/**
 * 读最近一次装配态（只读、零副作用）。`null` = 从未记录（调用方须如实报「无装配快照」，禁伪报 ok）。
 * @returns {{hook: object, writePath: object, phase: string, configSource: string}|null}
 */
export function readGovernanceAssembly() {
  return LAST_ASSEMBLY === null ? null : governanceAssemblyReportOf(LAST_ASSEMBLY);
}

/**
 * `configSource` 推导（规格 §2.3 的取值域 `runtime.json|static|default`）。
 *
 * 语义 = 「本次装配所依据的治理配置来自哪一层」，**不是**装配态本身（配置态 ≠ 装配态，C-7）。
 * 推导规则（机械可判）：
 *   · 调用方显式给了 `configSource` 字符串 ⇒ 原样采用（前向兼容位：core 侧若把「来自 runtime.json 覆盖层」
 *     传下来，即落在 `'runtime.json'`；本 lane 写域（AC-11：`lib/guard/**`+`lib/panel/**`+`test/**`）
 *     **不含** `lib/index.js` ⇒ 该传参不在本批施工面，已登记为交接项）；
 *   · 给了非空 `governance.hook` 段 ⇒ `'static'`（静态 config 段提供了治理配置）；
 *   · 其余 ⇒ `'default'`（未配置，全部走 `resolveGovernanceConfig` 的出厂缺省）。
 * @param {object} config 装配入参的 config 对象
 * @param {string} [explicit] 调用方显式声明的来源
 * @returns {'runtime.json'|'static'|'default'}
 */
export function configSourceOf(config, explicit) {
  if (typeof explicit === 'string' && explicit.length > 0) return explicit;
  const hook = config?.governance?.hook;
  if (hook !== null && typeof hook === 'object' && !Array.isArray(hook) && Object.keys(hook).length > 0) {
    return 'static';
  }
  return 'default';
}

/**
 * `guard` 端口的**只读读数面**（供 `lib/guard/index.js#apply` 展开进 `portImpl`）。
 *
 * 为什么单独成函数：`lib/guard/index.js` 是薄入口（契约 §S-1.4：≤ 120 行），读数面的注释与形状
 *   留在本模块可保住该上限；同时「登记 / 规范化 / 读取」三件事只有一个归属文件，不出现第二真源。
 * `null` = 本进程从未装配过治理面（消费方须如实报「无装配快照」，禁伪报 ok）。
 * @returns {{assemblyReport: () => object|null}}
 */
export function createAssemblyReadFace() {
  return { assemblyReport: () => readGovernanceAssembly() };
}
