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

// lib/provider-dsh/host-bind.js —— **绑定动作**（provider 侧；引擎侧只经 `lib/tools/host-binding.js` 取一个符号）
//
// 为什么单独成文件而不是塞进 `host-sdk.js`：门面的导出面被 AC-1 钉死为**恰三件**
//   （`HOST_SDK_SPECIFIERS` / `loadHostSdk` / `hostSdk`），再导出一个「绑定并取值」的组合入口即越界。
// 为什么放在 `provider-dsh/**`：绑定是 provider 自己的职责；本文件同时 import 门面两个符号，
//   而引擎侧的新增依赖面只算**一处**（`tools/host-binding.js:bindHostSdk`）——
//   `test/deps-direction.test.js` 对 `provider-dsh/**` 的出入边豁免，故这里不产生第二份白名单条目。
//
// 语义：发起绑定（同步快路径已绑定时恒 resolved）并**同步**返回已绑定实例。
//   未绑定 ⇒ `hostSdk()` 抛 `HOST_SDK_UNBOUND`（fail-fast：不返回空对象、不自造默认实现）。

import { loadHostSdk, hostSdk } from './host-sdk.js';

/**
 * 绑定并取宿主白名单对象（唯一调用方 = `lib/tools/host-binding.js`，供装配首行与直调夹具共用）。
 * @returns {{defineTool: Function, Logger: object|null}}
 * @throws {Error} `err.code === 'HOST_SDK_UNBOUND'`
 */
export function bindHostSdk() {
  // 绑定的拒绝语义只经 `hostSdk()` 暴露：`loadHostSdk()` 内部已挂「已处理」引用 ⇒ 这里忽略返回值
  // 也不会产生 unhandledRejection（真原因随 `hostSdk()` 的 `cause` 面给出）。
  loadHostSdk().catch(() => {});
  return hostSdk();
}
