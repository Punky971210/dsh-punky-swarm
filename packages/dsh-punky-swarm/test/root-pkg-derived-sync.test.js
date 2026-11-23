#!/usr/bin/env node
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

// 根 package.json 派生副本一致性 —— npm test 链上的**一条腿**（S-4）
//
// ── 为什么需要它 ───────────────────────────────────────────────────────────────────────────
// 根 `package.json` 是 `scripts/gen-root-pkg.mjs` 的**派生物**（真源 = 包内 package.json）。
// 这道闸门原先**只存在于 CI**（`.github/workflows/ci.yml` 的 `Check root package.json in sync`）
// ⇒ 本地 `npm test` 全绿也可能 PR 红。本单测把同一脚本、同一判据接到 `npm test` 链上，
// 不引入第二处真源、不改任何 scripts 链。
//
// ── 为什么是「包内单测」而不是「在 test 链里跨目录调脚本」──────────────────────────────────
// 实测：一个字符串无法同时满足两个 cwd ——
//   · 仓根 cwd 下写 `node ../../scripts/…` ⇒ `Cannot find module '<盘符>:\scripts\…'`；
//   · 包内 cwd 下写 `node scripts/…` 会被 `prefixedScript` 改写为
//     `./packages/dsh-punky-swarm/scripts/…`（包内不存在该文件）⇒ 同样 Cannot find module。
// 本文件改由 `import.meta.url` 定位生成器（**cwd 无关**；`gen-root-pkg.mjs` 自身亦以
// `import.meta.url` 推 REPO_ROOT）⇒ 包内与仓根两条 `npm test` 入口都绿。
//
// ── 边界 ─────────────────────────────────────────────────────────────────────────────────
// 只做「跑 `--check`，断言 exit 0 且 stdout 含 OK」一件事：不读包内 package.json（避免触发
// fragility 的 F-path 判据形态）、不写盘、不改脚本链。

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// 本文件位于 `<仓根>/packages/dsh-punky-swarm/test/` ⇒ 上溯**三级**才是仓根
//   （`test/` → `dsh-punky-swarm/` → `packages/` → 仓根）。规格文本里的 `../../scripts/…` 少算一级，
//   实测解析成 `packages/scripts/gen-root-pkg.mjs` ⇒ Cannot find module，故此处按实际层级写 `../../../`。
const GEN = fileURLToPath(new URL('../../../scripts/gen-root-pkg.mjs', import.meta.url));
const REPAIR = 'node scripts/gen-root-pkg.mjs';

test('根 package.json 派生副本与真源一致（npm test 链上的同步门）', () => {
  let stdout = '';
  try {
    stdout = execFileSync(process.execPath, [GEN, '--check'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const detail = `${err.stdout || ''}${err.stderr || ''}`.trim();
    assert.fail(
      '根 package.json 已与真源 packages/dsh-punky-swarm/package.json 漂移。\n' +
        `修法：${REPAIR}   （重新生成派生副本后再提交）\n\n${detail}`,
    );
  }
  assert.match(stdout, /\[gen-root-pkg\] OK/, '生成器未报 OK ⇒ 判据面可能已失效，需人工核对');
});
