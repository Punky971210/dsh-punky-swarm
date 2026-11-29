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

// test/accept-pack3-spec-contract.test.js —— 批 `punky-iter-a-20261024` · **pack3 验收套件**（lane `t3-spec`）
// ─────────────────────────────────────────────────────────────────────────────
//
// ⚠ **【2026-11-15 用户裁决「测试件不再检验文档，手动维护文档」】本件由 12 例收缩为 2 例。**
//   删除的 10 例全部是「判定对象 = 文档正文/文档目录」的判据，逐例去向如下（全部 5 条裁决口径见
//   `discipline.md#§13` 与 `skills/software-team/SKILL.md`「注入面声明纪律」）：
//
//   | 原用例 | 判定对象 | 处置 |
//   |---|---|---|
//   | `AC-pack3-1` | `skills/software-team` 树 19 件在场 + 计数 ≥20 | **删**（文档目录结构） |
//   | `AC-pack3-4` | 角色表集合 ↔ role 文件集合 对称差 | **删**（文档内容 ↔ 目录结构） |
//   | `AC-pack3-5` | 新细则 ≤ 300 行且 ≤ 16 KB | **删**（文档体积） |
//   | `AC-pack3-8` | role frontmatter 合法性（原「丙案硬断言①」） | **删**（文档内容；丙案① 随本裁决一并作废） |
//   | `AC-pack3-15c` | `references/vendor/speclang/*` 指针逐条在场（原「丙案硬断言②」） | **删**（文档内引用可达性；丙案② 一并作废） |
//   | `AC-pack3-11` | `skills/**` 只许 `.md` 变更 + `baselines/docs/reports` 零变更 | **删**（文档目录守卫） |
//   | `AC-pack3-11b` | `package.json` / `CHANGELOG.md` / `README*` 零变更 | **删**（文档目录守卫） |
//
//   ⚠ **丙案两条硬断言（2026-11-09 R-2 明确保留）自此作废** —— 这是对那条裁决的**显式推翻**，
//   不是遗忘。文档面一律人工维护，任何未来「文档一致性」机检需求须重新立裁决，不得沿用丙案。
//
//   **保留的 2 例都判代码面，不读任何 `.md`**：
//   · `AC-pack3-9`：`lib/` 内 `spec-contract` 命中 = 0（能力层不进引擎 = 红线 1）；
//   · `AC-pack3-9b`：`git status --porcelain lib/` = 0 行（守护对象是**代码目录**，非文档目录）。
//
// 只读纪律：本件**不改**仓内任何文件；**禁跑** `npm run build` / `npm test`。
// 执行方式：`node --test test/accept-pack3-spec-contract.test.js`
//
// 四态纪律：每条用例正文首行写明**失败条件**；跳过只用于「并行窗口内结构性不可判」，不折算通过。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(PKG_ROOT, '..', '..');

// 【2026-11-15 孤儿清理（本裁决连带的死码）】只清理本次删除造成的死码：
//   `SKILLS_REL` / `SKILL_MD_REL` / `NEW_REL` / `ROLES_DIR_REL` 四个路径常量、
//   `absOf` / `readRel` / `existsRel` 三个只在被删用例里用到的辅助、
//   `BASELINE_SKILLS_19` 名单、`tableRolesHoldingSpecContract` / `roleFilesHoldingSpecContract` 两个枚举，
//   以及只为「丙案硬断言①」引入的 `parseRoleFrontmatter` / `ROLE_MANDATORY_FIELDS` 导入。
//   保留 `gitPorcelain`（`AC-pack3-9b` 用）、`walkFiles`（`AC-pack3-9` 用）、`spawnSync`（前者用）。

function gitPorcelain() {
  const r = spawnSync('git', ['status', '--porcelain'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, 'git status 必须可用');
  return (r.stdout ?? '').split(/\r?\n/).filter(Boolean).map((line) => {
    const m = /^(..)\s(.*)$/.exec(line);
    assert.ok(m, 'porcelain 行无法解析：' + JSON.stringify(line));
    let p = m[2];
    if (p.includes(' -> ')) p = p.split(' -> ').pop();
    return p.replace(/^"|"$/g, '');
  });
}

function walkFiles(dirAbs, out = []) {
  for (const d of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    if (['node_modules', '.git', '.tsbuild', 'out'].includes(d.name)) continue;
    const p = path.join(dirAbs, d.name);
    if (d.isDirectory()) walkFiles(p, out); else out.push(p);
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════════
// AC-9 引擎面零改动（红线 1）—— **代码面**，保留
// ═══════════════════════════════════════════════════════════════════════════════
test('AC-pack3-9 引擎面零改动：`lib/` 内 `spec-contract` 命中 = 0', () => {
  // 失败条件：规格细则被接进引擎功能面（= 第二本账，红线 1）。
  const hits = walkFiles(path.join(PKG_ROOT, 'lib'))
    .filter((p) => /\.(js|ts|d\.ts)$/.test(p))
    .filter((p) => fs.readFileSync(p, 'utf8').includes('spec-contract'));
  assert.deepEqual(hits.map((p) => path.relative(PKG_ROOT, p)), [], 'lib/ 内不得出现 spec-contract（能力层不进引擎）');
});

test('AC-pack3-9b `git status --porcelain lib/` = 0 行（前提不满足即失败并点名脏件，不 skip）', () => {
  // 失败条件：pack3 自己动了 lib/**（任一 lib 脏项 ⇒ 红并逐条点名）。
  // 守护对象 = **代码目录 `lib/`**，不是文档目录 ⇒ 不属 2026-11-15「文档守卫清除」范围。
  //
  // 【A 类改写 · TA-F04 / SD-01】原形态在 `libDirty` 非空时 `t.skip(...)` 早退，剩下那句
  //   `assert.deepEqual(libDirty, [], …)` 只在「脏项为空」分支可达 ⇒ 走到断言时左右必然同为 `[]`，**恒真**；
  //   而「并行窗口内不可判 ⇒ 跳过」又被读成通过（四态纪律「跳过不折算通过」在此失守）。
  //   现形态两面都不可恒真：
  //     ① 阳性前置 —— `gitPorcelain()` 自身必须**能看见**脏件：造一个 lib/ 下临时件 ⇒ 必须出现在 porcelain 里，
  //        删掉后必须消失。否则「零脏项」不可区分于「porcelain 探针失效」；
  //     ② 无任何早退 —— lib/ 非空即失败并逐条点名（不再用 skip 把「不可判」折成绿）。
  //   ⚠ 显式登记的语义变化：并行 build 窗口若真把 lib/ 写脏，本条会**红**而不是跳过 —— 这是本处置的意图
  //   （让「不可判」可见而非静默），收口态复跑即绿。目录前缀由 `REPO_ROOT`/`PKG_ROOT` **派生**（不硬编码布局）。
  const libRel = path.relative(REPO_ROOT, path.join(PKG_ROOT, 'lib')).split(path.sep).join('/');
  const underLib = (p) => p === libRel || p.startsWith(libRel + '/');
  const libDirty = () => gitPorcelain().filter(underLib);

  const probeAbs = path.join(PKG_ROOT, 'lib', '__ac9b-dirty-probe__.tmpdata');
  const probeRel = path.relative(REPO_ROOT, probeAbs).split(path.sep).join('/');
  let seenWhileDirty = [];
  fs.writeFileSync(probeAbs, 'dirty-probe\n', 'utf8');
  try { seenWhileDirty = libDirty(); } finally { fs.rmSync(probeAbs, { force: true }); }
  assert.equal(seenWhileDirty.includes(probeRel), true,
    '阳性前置：`git status --porcelain` 必须能看见刚造的 lib/ 脏件（porcelain 探针失效 ⇒ 本条红）；实际='
    + JSON.stringify(seenWhileDirty));
  assert.equal(libDirty().includes(probeRel), false,
    '阳性前置：探针件删除后须立刻从 porcelain 消失；实际=' + JSON.stringify(libDirty()));

  const dirty = libDirty();
  assert.deepEqual(dirty, [], 'lib/ 须零脏项（前提不满足不跳过，逐条点名）：' + JSON.stringify(dirty));
});
