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

// 成员句柄格式唯一真源（R-5；禁第二份格式解析）—— `bridge/identity-index.js` 与 `engine/dispatch-bind.js` 都从这里取。
//
// 定位（批 `punky-criteria-hygiene-fix-20261204` · lane `e4-identity-leaf` · 裁决 `N-2`）：`LABEL_PREFIX` /
//   `labelOf` / `labelPartsOf` 三件原在 `lib/engine/dispatch-bind.js`，2026-12-04 **逐字**下沉到本文件
//   （`(lib-root)` 域、零 import、零 I/O），目的是让 `lib/bridge/identity-index.js` 不再 import `engine/**`
//   ⇒ 断掉 `provider-dsh -> bridge -> engine` 的传递三角。**禁**在任何一端另写第二份格式拼接 / 解析。

const LABEL_PREFIX = 'punky-swarm:';

export function labelOf(batchId, lane) {
  return LABEL_PREFIX + String(batchId) + ':' + String(lane);
}
/** `labelOf` 的**逆函数**（单点同处，禁第二份格式解析）：`'punky-swarm:<batch>:<lane>'` ⇒ `{batchId, lane}`。
 *  ⚠ 命名刻意避开已删符号的公共前缀 —— `test/prune-verify.test.js` 用**子串计数**核残留，
 *    同前缀的新符号会被误判；且**本注释也不得复写该被删符号名**（复写即自相矛盾，实测踩过两次）。 */
export function labelPartsOf(label) {
  if (typeof label !== 'string') return null;
  if (!label.startsWith(LABEL_PREFIX)) return null;
  const rest = label.slice(LABEL_PREFIX.length);
  const at = rest.indexOf(':');
  if (at <= 0 || at === rest.length - 1) return null;
  const batchId = rest.slice(0, at);
  const lane = rest.slice(at + 1);
  if (!batchId || !lane || lane.includes(':')) return null;
  return { batchId, lane };
}
