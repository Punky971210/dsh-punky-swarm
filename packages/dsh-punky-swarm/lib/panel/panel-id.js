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

// 面板行 id **单点**。
//
// 值 = `cordis.patch.yml` 里本行（`name: 'dsh-punky-swarm/panel'`）的**行 id**，不是插件名
//   （插件名见 `lib/panel/index.js` 的 `name = 'dsh-punky-panel'`）。此前三条入口文件各写一遍字面量，
//   后果是日志前缀与 `panelSurface` 端口 id 会随文件漂移 ⇒「哪一行报的警」「哪个端口被摘」对不上号。
//
// 为什么不塞进 `./surface.js`：它是入口 A 的装配体（拉 api / stream / mcp 整片），`./topic-assembly.js`
//   是入口 B 的装配体 —— 谁 import 谁都会把对方的整片依赖拖进来，还会造成入口间环。本文件**零 import**，
//   两条入口都只多一条**墙内**叶子边（不新增跨墙边 ⇒ `test/deps-direction.test.js` 的 D-7 棘轮不动）。
export const PANEL_ID = 'dsh-punky-swarm/panel';
