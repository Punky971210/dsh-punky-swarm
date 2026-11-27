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

// lib/tools/host-binding.js —— 工具面取宿主**适配面**的引擎内单点（批 `punky-engine-pure-spec`）
//
// 本批之前（批 `punky-provider-facade`）这里的形态是 `hostOf(cx)` / `hostOfDeps(deps)`：12 个工具文件
//   各自向工厂上下文索要宿主 `defineTool`，**构造即绑**（`createTools` 首行 fail-fast）。那让「引擎产出什么」
//   与「宿主如何执行它」耦在同一个调用里 —— 裸检出下连工具对象都造不出来。
//
// 现在：工具文件只产**纯 spec**（`tools/spec.js#toolSpec`，零宿主依赖），本文件是引擎侧
//   取**适配面**的唯一入口；适配实现全在 provider 侧（`provider-dsh/host-bind.js#hostFace`）。
//   ⇒ 依赖方向与改造前同向同量：`lib/tools/**` 内**唯一** import `provider-dsh/` 的点仍是本文件，
//     仍只为一个符号（现为 `hostFace`），`test/deps-direction.test.js` 白名单**条数不变**、净增 0。
//
// 边界（逐条可机核）：
//   · 本文件**不**导出 `hostOf` / `hostOfDeps` / `bindHostSdk`（三者在本批成为孤儿并删除；grep 零引用为证）。
//   · `hostAdapter()` 返回的是**惰性 face**：取它不绑定、不抛错；真正 `HOST_SDK_UNBOUND` 在
//     `face.adapt(spec)` 上（「构造产 spec、使用才绑」）。
//   · ⚠ 不复用 `tools/shared.js`：它有「零 import 红线」用例（`test/lane-session-bind.test.js#AC-4`）。

import { hostFace } from '../provider-dsh/host-bind.js';

/**
 * 取宿主适配面（引擎侧单点、单符号）。
 *
 * @returns {{bound: () => boolean, adapt: (spec: object) => object, validate: (spec: object, args: unknown) => (string[]|null)}}
 *   `bound` = 只用诊断；`adapt` = spec → 宿主 `ToolDefinition`（未绑定抛 `HOST_SDK_UNBOUND`）；
 *   `validate` = 宿主 `validateArgs` 口径（宿主未导出 ⇒ `null`，调用方判 `unmeasurable`）
 */
export function hostAdapter() {
  return hostFace();
}
