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

// lib/tools/host-binding.js —— 工具面取宿主能力的**引擎内单点**
//
// 为什么需要这一层（批 `punky-provider-facade`）：12 个 `lib/tools/*.js` 原先把 `defineTool` 当**静态依赖**
//   （模块顶层以**字面量**形态静态 import 宿主 `dsh-tools` 包）⇒ 裸检出下任何 `import('./lib/tools/core.js')`
//   都撞 `ERR_MODULE_NOT_FOUND`。解耦后工具文件只认**注入位**（`cx.host` / `deps.host`，唯一写入方 =
//   `lib/tools/register.js#createTools`），不再各自承载宿主包 specifier。
//
// 为什么还要一个「未注入时的回落」：
//   · 生产路径由 `register.js` 首行 `loadHostSdk()` + `hostSdk()` 注入 `deps.host` ⇒ 恒走**注入优先**分支；
//   · 但仓内大量夹具**直调** `createCoreTools(ctx, {store, root})` / `build*Tools({ctx, deps, store, root})`
//     （不经 `createTools`，故没有 `deps.host`），它们需要同一个宿主 `defineTool` 才能构造工具对象。
//     ⇒ 注入缺席时回落 `hostSdk()`（门面的已绑定实例）；**门面也未绑定则照抛 `HOST_SDK_UNBOUND`**，
//     不返回空对象、不自造默认实现（禁静默降级）。
//
// 依赖方向（机核）：本文件是 `lib/tools/**` 内**唯一** import `provider-dsh/` 的点，且只为一个符号
//   （`bindHostSdk`，绑定动作在 provider 侧）；代价 = `test/deps-direction.test.js` 白名单**净增 1 条**（A3）。
//   ⚠ 不复用 `tools/shared.js`：它有「零 import 红线」用例（`test/lane-session-bind.test.js#AC-4`）。

import { bindHostSdk } from '../provider-dsh/host-bind.js';

export { bindHostSdk };

/** 注入位真源：`cx.host`（`createCoreTools` 构造的 `cx`）→ `cx.deps.host`（装配面透传）→ `deps.host`。 */
function injectedOf(cx, deps) {
  return cx?.host ?? cx?.deps?.host ?? deps?.host ?? null;
}

/**
 * 取宿主白名单对象（`build*Tools(cx)` 形态）。
 * 注入优先；注入缺席 ⇒ `bindHostSdk()`（发起绑定并取值）—— 与 `createTools` 首行同一入口，
 * 故「直调工厂」的夹具与生产走**同一条绑定路径**，未绑定同样 `HOST_SDK_UNBOUND` fail-fast。
 * @param {object} cx 工具工厂上下文（`{ ctx, deps, store, root, config, host? }`）
 * @returns {{defineTool: Function, Logger: object|null}}
 */
export function hostOf(cx) {
  return injectedOf(cx, null) ?? bindHostSdk();
}

/**
 * 取宿主白名单对象（`(ctx, deps)` 形态的工厂：`createLogTools` / `worktreeTool*`）。
 * @param {object} deps 装配依赖（含透传位 `host`）
 * @returns {{defineTool: Function, Logger: object|null}}
 */
export function hostOfDeps(deps) {
  return injectedOf(null, deps) ?? bindHostSdk();
}
