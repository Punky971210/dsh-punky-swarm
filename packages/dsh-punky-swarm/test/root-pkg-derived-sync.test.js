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
// 只做「跑 `--check`，正常断言 exit 0 且 stdout 含 OK」一件事：不读包内 package.json（避免触发
// fragility 的 F-path 判据形态）、不写盘、不改脚本链。
// 失败时按生成器 stderr 标记分流「真漂移 / 生成器自身故障」两条归因，修法只在真漂移路径给出（§A-3）。

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// 本文件位于 `<仓根>/packages/dsh-punky-swarm/test/` ⇒ 上溯**三级**才是仓根
//   （`test/` → `dsh-punky-swarm/` → `packages/` → 仓根）。规格文本里的 `../../scripts/…` 少算一级，
//   实测解析成 `packages/scripts/gen-root-pkg.mjs` ⇒ Cannot find module，故此处按实际层级写 `../../../`。
const GEN = fileURLToPath(new URL('../../../scripts/gen-root-pkg.mjs', import.meta.url));
const REPAIR = 'node scripts/gen-root-pkg.mjs';

// ── 失败分流：为什么判别位是「stderr 标记文本」而不是退出码 ──────────────────────────────
// 生成器（`scripts/gen-root-pkg.mjs` 的 `--check` 分支）在 `--check` 下只有两种收场：
//   · 真漂移   ⇒ stderr 打出 `[gen-root-pkg] FAIL：根 package.json 已与真源漂移。` + 修法 + 差异行，exit 1；
//   · 一致     ⇒ stdout 打出 `[gen-root-pkg] OK：…`，exit 0。
// 但**生成器自身跑不起来**（入口文件缺失 / 语法错 / 权限拒 / 未捕获异常）时，是 node 本体报错、
//   **同样 exit 1**，且 stderr 里**没有任何 `[gen-root-pkg]` 标记**。
// ⇒ 用退出码分流等于没分流（两种情形都是 1）；唯一可用判别位是 stderr 里的 FAIL 标记。
// 归因错了会把人引到错误方向：让「门禁自己坏了」看起来像「被检对象坏了」，还附一条在该场景下
// 必然同样失败的再生命令。（本批判据源 §A-3 / AC-4）
const DRIFT_MARK = '[gen-root-pkg] FAIL：';

/** 从噪声（node 栈）里挑出第一行能当故障线索的文本。 */
function faultClue(text) {
  const lines = (text || '').split('\n').map((line) => line.trim()).filter(Boolean);
  return (
    lines.find((line) => /^(Error|TypeError|SyntaxError|RangeError|ReferenceError|EACCES|EPERM|ENOENT)\b/.test(line)) ||
    lines.find((line) => /Cannot find module|ERR_[A-Z_]+|EACCES|EPERM|Permission denied/i.test(line)) ||
    lines[0] ||
    ''
  );
}

test('根 package.json 派生副本与真源一致（npm test 链上的同步门）', () => {
  let stdout = '';
  try {
    stdout = execFileSync(process.execPath, [GEN, '--check'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const stderrText = err.stderr || '';
    const detail = `${err.stdout || ''}${stderrText}`.trim();
    if (stderrText.includes(DRIFT_MARK)) {
      // 真漂移：生成器跑到了比对环节并自报不一致 ⇒ 该修的是派生副本
      assert.fail(
        '根 package.json 已与真源 packages/dsh-punky-swarm/package.json 漂移。\n' +
          `修法：${REPAIR}   （重新生成派生副本后再提交）\n\n${detail}`,
      );
    }
    // 生成器自身故障（缺文件 / 语法 / 权限 / 未捕获异常）：它根本没跑到比对环节
    //   ⇒ 该修的是门禁这一侧；被检对象（根 package.json）没被判定过，也没问题
    assert.fail(
      '生成器自身没跑起来：scripts/gen-root-pkg.mjs 未能执行到比对环节（stderr 中没有任何 [gen-root-pkg] 输出标记）。\n' +
        '这不是「根 package.json 与真源不一致」的判定 —— 被检对象没被读到，别按重新生成的方向修；\n' +
        '该修的是门禁这一侧：确认生成器脚本存在、语法与文件权限正常，再重跑本用例。\n' +
        `故障线索：${faultClue(stderrText) || faultClue(err.message) || '<stderr 为空，生成器可能根本没启动>'}\n\n${detail}`,
    );
  }
  assert.match(stdout, /\[gen-root-pkg\] OK/, '生成器未报 OK ⇒ 判据面可能已失效，需人工核对');
});
