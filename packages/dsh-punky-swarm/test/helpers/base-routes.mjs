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

// test/helpers/base-routes.mjs —— 面板「7 条协议路由存在性」的**唯一一份**前提校验（D-7 · e3 R-05）。
//
// 由来：同一 7 条路由的逐条 `assert.ok(routes.some(...))` 曾在三个用例里各写一遍
//   （`api.test.js` 一份、`agent-descriptor.test.js` 两份夹具、`tool-descriptor.test.js` 两份夹具，共 35 条）。
//   同主体 + 同期望 + 零增量 ⇒ 抽成本 helper，各夹具只留 1 次调用。
//
// 口径（与抽取前逐字同构，**不得**在此加严或放宽）：
//   · 判据是**存在性**，不是数量 —— 新增第 8 条路由**不得红**（用户裁定：只锚定存在性，不锚定数量）；
//   · 期望来源是 e35/p7 的实跑取证（探针四入口 allSameRouteSet=true、各 count=7），**不是**从 `routes` 反推
//     ⇒ 不构成同源恒真；
//   · `label` 必传且点名**夹具形态**：失败时消息同时给出「缺哪条路由」与「哪个夹具缺」，
//     使红灯落在**前提校验**而非后续行为断言上（丢定位点正是本条 D-7 被单列的风险）。

import assert from 'node:assert/strict';

/** 面板协议的 7 条基础路由（存在性判据，顺序无关）。 */
const BASE_ROUTES = [
  '/api/dsh-punky-swarm',
  '/api/dsh-punky-swarm/batches',
  '/api/dsh-punky-swarm/sessions',
  '/api/dsh-punky-swarm/batch',
  '/api/dsh-punky-swarm/mailbox',
  '/api/dsh-punky-swarm/locks',
  '/api/dsh-punky-swarm/stream',
];

/**
 * 断言注册面已含全部基础路由（前提校验）。
 * @param {Array<{path: string}>} routes `createApi` 注册进 `ctx.webServer.register` 的路由对象
 * @param {string} label 夹具标识（点名到哪个夹具/上下文，供失败信息定位）
 */
export function assertBaseRoutes(routes, label) {
  for (const route of BASE_ROUTES) {
    assert.ok(
      routes.some((r) => r.path === route),
      '缺路由 ' + route + '（夹具：' + label + '）',
    );
  }
}
