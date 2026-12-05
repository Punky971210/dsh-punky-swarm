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

// lib/core-ports.js — core 端口注册表（P0 端口化 X-1 … X-7 的**唯一**登记面）
//
// 为什么存在：七项「单点」若各自发明一套「谁读谁是唯一」的约定，就退化成七套互不相认的口头纪律。
//   本模块把「谁提供能力」变成一次显式登记：**只由 core 装配根写入，其余模块只读**——
//   同一 npm 包 ⇒ 同一模块实例 ⇒ 天然进程内单点（无需宿主服务、无需 inject 面变更）。
//
// 语义（逐条是硬约束，不是建议）：
//   ① **fail-closed**：未登记的键 `corePort(name)` **抛错**（`PORT_NOT_READY`），**禁止**返回
//      `undefined` —— 让调用方静默走空分支正是本批要消灭的缺陷形态（门禁静默 fail-open 的历史坑）。
//   ② **一次性**：同键重复登记抛 `DUPLICATE_CORE_PORT`（防热重载双挂 / 两个建点互相覆盖）。
//      确需换持有者 ⇒ 先 `unregisterCorePort(name)`（幂等）再登记，属**有意接管**，须在调用点写明理由。
//   ③ ~~**原子**：`registerCorePorts(entries)` 任一键冲突 ⇒ 整批不生效（不留半登记态）。~~
//      **已撤（2026-12-05）**：该批量登记入口零调用点、零测试、未注册为工具 ⇒ 按审核批 `e4b-F07` 删除。
//      现役登记面只有单点 `registerCorePort(name, impl)`；**如需批量**，请在调用方自己先全量校验再逐个登记，
//      或重建该入口但必须保留「先全量校验冲突、再统一写」的顺序（旧实现的正确部分）。
//   ④ **零依赖**：本模块**不得** import 任何东西（含 node 内建）——它是全仓 import 图上的叶子，
//      否则 `hot/config-watch.js` 与 `lib/index.js` 同时 import 它就会引入首求值环（`esm-first-eval` 冻结 SCC = 0）。
//
// **端口键清单（9 个，逐名冻结）**——前 7 个是 P0 端口化 X-1…X-7 的计划键，后 2 个是拆分批（L1 面板 / 护栏）
//   追加的键；追加同样走本表登记，**不得**在别处另起一套「谁读谁是唯一」的口头约定。
//
//   | # | 键 | 对应单点 | 登记点（实现归属） |
//   |---|---|---|---|
//   | 1 | `config` | X-1 runtime.json 快照 | `lib/hot/config-watch.js#start` |
//   | 2 | `store` | X-2 批状态与事件流 | `lib/index.js`（`createStorePort`，见 `createEngineStore`） |
//   | 3 | `hooks` | X-3 三订阅者冻结节序 | `lib/index.js`（`createHooksPort`） |
//   | 4 | `presets` | X-4 presetCatalog | `lib/index.js`（`loadPresetTable` 之后） |
//   | 5 | `toolFace` | X-5 常驻工具名单 | `lib/index.js`（`registerResident` 之前） |
//   | 6 | `httpSurface` | X-6 延迟绑定 HTTP 面 | `lib/index.js`（`bindHttpSurfaceDeferred`） |
//   | 7 | `batchFeed` | X-7 批次文件读面 | `lib/index.js`（`createBatchFeed`） |
//   | 8 | `panelSurface` | L1 面板装配体 | `lib/panel/index.js#apply` |
//   | 9 | `guard` | 护栏装配入口 | `lib/guard/index.js#apply` |
//
//   ⚠ 改本表必须同时核 `lib/index.js` 顶部导入段的「登记段 = …」那一行：两处是同一份事实的两份抄写，
//   **历史上已分叉过一次**（表列 7 键、实现已 9 键，而 `index.js` 只写了 3 键）。
//
//   本文件**不**定义任何端口实现：实现归各装配点，
//   本模块只管「登记 / 读 / 在场判定 / 摘除」四件事。

/** 登记表：键 → 能力实现对象。进程内唯一（ESM 模块单例）。 */
const REGISTRY = new Map();

function portNameOf(name) {
  if (typeof name !== 'string' || name.trim() === '') {
    throw new TypeError('core port name must be a non-empty string (got: ' + String(name) + ')');
  }
  return name;
}

function notReadyError(name) {
  const err = new Error(
    'core port not ready: ' + name
    + ' —— 该端口尚未由 core 装配根登记。禁止把未就绪当空实现（返回 undefined 会让调用方'
    + '静默走空分支，正是端口化要消灭的缺陷形态）。'
    + '修复：① 确认对应装配段已执行（config → hot/config-watch.js#start；store → lib/index.js#createEngineStore；'
    + '其余见 lib/core-ports.js 头注释的七个键）；② 若在装配前求值，改用 hasCorePort(name) 判在场；'
    + '③ 单测夹具可显式 registerCorePort(name, 假实现)。',
  );
  err.code = 'PORT_NOT_READY';
  err.port = name;
  err.registered = [...REGISTRY.keys()];
  return err;
}

function duplicateError(name) {
  const err = new Error(
    'duplicate core port: ' + name
    + ' —— 该键已登记（端口一旦登记即代表「唯一持有者」，重复登记意味着两个建点互相覆盖或热重载双挂）。'
    + '修复：确需换持有者时先 unregisterCorePort(' + JSON.stringify(name) + ') 再登记，并在调用点写明接管理由。',
  );
  err.code = 'DUPLICATE_CORE_PORT';
  err.port = name;
  return err;
}

/**
 * 登记单个端口。
 * @param {string} name 端口键（非空字符串）
 * @param {object} impl 能力实现（本模块不检查形状：键的语义由契约冻结，不由运行时猜）
 * @returns {object} 登记进去的同一引用
 */
export function registerCorePort(name, impl) {
  portNameOf(name);
  if (REGISTRY.has(name)) throw duplicateError(name);
  REGISTRY.set(name, impl);
  return impl;
}

/**
 * 批量登记（原子）：任一键已存在 ⇒ **整批不生效**（不留半登记态）。
 * @param {Record<string, object>} entries 键 → 实现
 * @returns {string[]} 本次实际登记的键（登记完成序）
 */
// 【2026-12-05 删除 `registerCorePorts(entries)`】审核批判其为 likely-dead，Leader 复核确认：全仓仅剩
//   「定义 + 自身注释 + 错误文案里的自身名字」，零调用点、零测试引用、未注册为 MCP 工具、`docs` 仅
//   `criteria-ledger.md` 一处（且那是代码围栏里的一份导出清单，不构成消费方，审核批 `e1-F06` 已裁）。
//   ⇒ 属「为假想的原子批量登记能力而写、从未接线」的实现，删除。
//   若将来确需原子批量登记：`REGISTRY.set` 前必须**先全量校验冲突**（旧实现的正确部分，见下注），
//   不要退回「边校验边写」的半步登记形态。

/**
 * 读端口。未登记 ⇒ 抛 `PORT_NOT_READY`（**禁**返回 undefined）。
 * @param {string} name 端口键
 * @returns {object} 已登记的实现（同一引用，非拷贝）
 */
export function corePort(name) {
  portNameOf(name);
  if (!REGISTRY.has(name)) throw notReadyError(name);
  return REGISTRY.get(name);
}

/** 在场判定（装配前/夹具两态可分用；不抛）。 */
export function hasCorePort(name) {
  return typeof name === 'string' && name.trim() !== '' && REGISTRY.has(name);
}

/**
 * **只读枚举**：返回当前已登记的端口键（登记序）。
 *
 * 存在理由（`F-9` / 台账 `FU-NEW-1`）：本模块此前只有 5 个导出、`REGISTRY` 是模块私有 `Map`，
 * 外部**无法**取到键集合 ⇒ 判据只能按源码字形数行（`^//\s*\|\s*\d+\s*\|\s*` 之类），
 * 排版一变即假红/假绿（见 `docs/criteria-ledger.md` §1.6.1）。补本导出后，判据口径从
 * 「读源码文本数字形」改为「`import()` 读导出对象断言键集合」（同文件 §1.6.3 选型表第一行）。
 *
 * 语义边界（**故意与 `corePort` 相反**）：
 *   · 不抛 —— 空装配时返回 `[]` 而不是 `PORT_NOT_READY`（判据要能问「现在有哪些」，不是「读某个」）
 *   · 只读 —— 返回**新数组**（`[...REGISTRY.keys()]`），调用方改它不影响 `REGISTRY`
 *   · 不改 `Map` 语义 —— 不排序、不去重、保持登记序（顺序本身是装配序的可观察面）
 *
 * @returns {string[]} 已登记的端口键（登记序；空装配时为空数组）
 */
export function listCorePorts() {
  return [...REGISTRY.keys()];
}


/** 摘除（幂等：未登记返回 false，不抛）。仅用于「接管」与「卸载」两个有名称的场景。 */
export function unregisterCorePort(name) {
  portNameOf(name);
  return REGISTRY.delete(name);
}
