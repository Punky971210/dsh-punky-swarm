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

// 测试链分段执行器 + 汇总器（test chain · 在役工具 · 挂 npm scripts `test`）。
//
// ── 存在理由（本批 R-1 / R-2）──────────────────────────────────────────────────────────────
// 改造前 `scripts.test` 是 6 条命令的 `&&` 链 ⇒
//   ① 测试段一非零，后面 5 个守卫段**一个都不跑** ⇒ 「哪个守卫红」在输出与退出码上双双不可见；
//   ② 10 条已登记红（`baselines/test-baseline.json` 按用户裁决 Q-B 删除后，`test/helpers/baseline-guard.mjs`
//      把 10 个 `readBaseline` 承接点改成显式 RED，等 F-7 重冻）使 `npm test` **恒 exit 1**
//      ⇒ 「这次红了是新退化，还是已裁决的已知面」在退出码上不可区分。
// 本件把「跑」与「判」拆开：段**全部无条件执行**（唯一前置短路 = 用法错），
//   判定一律落在**名集**上（`失败名集 − 登记名集`），**禁**以失败数、`fail=0`、`✖0` 判绿。
//
// ── 码表（0 / 1 / 2 三值，承既有语义，不新造第四值）────────────────────────────────────────
// 沿用 `scripts/evidence-guard.mjs:47`、`test/readings-exitcode.test.js:114-126` 的既有三值口径：
//     0 = 无新增红   失败名集 ⊆ 登记名集 **且** 各段全 0
//     1 = 跑了且判红 `失败名集 − 登记名集 ≠ ∅` **或** 任一守卫段非 0
//         （测试段的**自身退出码不重复计入**「段红」—— 它的裁定面就是名集，这正是 R-1 的立意：
//           把「有失败」与「有新增红」分开；仅当它非零而 TAP 一个失败都没报时兜底判红。
//          唯一另一例外见「段级归因」段：evidence-guard 会重跑套件并再判一次用例失败，其非零若
//           **完全**由已登记面构成、且它独有的覆盖不变式齐备，则记为 `attributed`、不再计一次红。
//           两处均为**规格缺口的显式处置**，交 audit / Leader 裁决，不做静默处理。）
//     2 = 未测量 / 不可归因  TAP 名数与 `# fail` 不一致、登记集不可用（schema / 文件锚失效）、用法错
//   优先级：不可归因(2) > 新增红或段红(1) > 0。
//   **禁**把 2 折算成 1（「环境坏了」会被读成「代码坏了」），**禁**把 1 折算成 0。
//
// ── 环境段已在批 `punky-engine-pure-spec`（lane `e2-retire`）整段退役 ───────────────────────
// 历史：本件曾内置「环境段」——只读调用宿主依赖闭包的新鲜度判定器，把
//   `fresh` / `stale-blocked` / `unverifiable` / `absent` / `extracted` 五态折算成「阻断(exit 2)」
//   或「不阻断」，以便把「宿主依赖装载失败」与「代码红了」分开。
// 退役理由（vendor 链整链删除是本批目标）：宿主依赖闭包（`vendor/`）与解析钩子已整体删除，
//   引擎改为产出**纯 spec**、只在注册时点向宿主绑定 ⇒ 测试进程不再需要宿主包在场，
//   「闭包新鲜度」这个判据**失去对象**。留着它只会让链在每次运行时去找一个已不存在的目录。
// 替代面（不丢判据）：宿主内在场性由 **F-1 自检工具** `suite_selfcheck`（`lib/tools/selfcheck.js`）
//   在真宿主进程内给四类读数（binding / registry / schema-compile / wake-path），
//   其 `exitCode` 0/1/2 与本链同源（`0=全 pass / 1=有 fail / 2=有 unmeasurable|skipped`）。
//   ⇒ 「环境是否可用」不再由本链猜，改由那个工具在宿主内**实测**；本链只保留「跑没跑全 + 红在哪」。
//   **0/1/2 三值分义与登记红机读（`scripts/dev/known-red.json`）逐字保留**。
//
// ── 段清单的唯一真源 = `package.json` 的 `scripts.test` 值 ────────────────────────────────
// 本件**不内置缺省段清单**：缺 `--segments` ⇒ 用法错 exit 2。段清单留在 package.json 里有两个
//   非风格理由（既有判据不可改，见 C-5）：
//   · `test/housekeeping-h4.test.js:116-125` 断言 `scripts.test` **字面包含** `scripts/evidence-guard.mjs`；
//   · `test/readings-exitcode.test.js:235-241` 断言该值**不含** `cross-check`。
//   段清单同时是评审可见的链真源（不比原 `&&` 链更难审）。
//
// ── 段语法 ──────────────────────────────────────────────────────────────────────────────
//   `,` 分段；`@` 之后原样作为该段 argv（一个 `@` 一个参数，可多次）。
//   **不含 `/` 且不含 `.` 的段名 = 内建段**（当前仅 `tests`），其余按包根相对路径解析。
//   段路径解析三步（按序）：① 包根相对路径存在；② 去掉生成器可能加的
//   `./packages/<pkg>/` 前缀后再试；③ 绝对路径兜底。三步全落空 ⇒ 用法错 exit 2 并点名该段。
//
// ── git 重测串行相（内建 `tests` 段的第二相，段表行 id = `tests-git`）─────────────────────
// 病根（实测，非推断）：`test/*.test.js` 共 280 件、每件一个独立子进程；`node --test` 未设
//   `--test-concurrency` 时**同时跑 min(可用并行度, 文件数) 件**（本机 20）。其中若干件做**真实 git
//   写操作**（`git init` / `clone --shared` / `worktree add` / `commit` / `merge`），20 路并发下
//   `execFileSync('git')` 的 spawn 随机失败 ⇒ 用例红。症状特征：**每次红的位置不同**、被点名的件
//   单跑全过（worktree-tools 13/13、resume 7/7、provider-facade-guard 8/8）⇒ 是并发争用，不是断言缺陷。
// 处置（用户裁决）：把 git 重测件从并发相**拆出来单独跑**，串行相 `--test-concurrency=1`。
//   **不**用「全局调低 `--test-concurrency`」：那会把 268 件非 git 件一起串行化，代价是 Σ 全部件
//   单跑耗时（分钟级 ×N），却买不到任何额外确定性 —— 争用源只有做 git 写操作的那几件。
//
// 为什么段表是「一段两行」而不是新增一个 `--segments` 段：段清单的唯一真源是 `package.json` 的
//   `scripts.test` 值、本件**不内置缺省清单**（见上节）；本批改动面被限定在本文件内 ⇒ 拆相只能发生在
//   内建 `tests` 段的**内部**，对外仍是同一个段名。段表里显式落**两行**（`tests` / `tests-git`），
//   是为了不让「少跑了一件」被藏起来：两相各有自己的 exit / dur / TAP destination / 读数。
//   裁定面仍是**合并名集**（`mergeTapEvaluations`：两相失败名集取并、`# fail` 取和）—— 拆相不改变
//   「有没有新增红」的判据，只改变**并发度**。
//
// 与 `scripts/evidence-guard.mjs`（段 2）的关系（**本批最大的风险点，已核**）：
//   它**不消费测试段的 TAP**，也不看本件跑了什么 —— `runGuard()` 用 `listTargetFiles()` 自己
//   **运行期枚举** `<pkgRoot>/test/*.test.js` 得到目标集 A（`evidence-guard.mjs:538`），再**逐文件
//   一次 spawn**（`runOneFile`，`:466`）在自己的独立 destination 上取完成事件集 B。故本件把文件搬到
//   哪一相、拆成几次 spawn，对 A / B 的口径**零影响**：两相跑的文件都在 `test/` 目录里，它照样全枚举、
//   全跑、全核。⇒ 「拆段破坏覆盖核算」不成立，无需改它、也无需把两段合并喂给它。
//   （代价说明：它自己的并发度是 `DEFAULT_CONCURRENCY = 8` 且**与本链二次并发无关**——两段串行，
//    不同时跑；它的逐件 8 路并发不属于本批改动面。）
//
// ── 串行相文件集的判据（可复核，不靠猜）────────────────────────────────────────────────────
// 判据两条，**任一命中**即入串行相（清单 = `TEST_GIT_FILES`）：
//   ① **真实 git 写操作**：文件内 `execFileSync('git', …)` 且非只读 `show` / `status`，或经
//      `lib/tools/lane-worktree-*` / `lib/engine/dispatch-autoworktree.js` / `lib/tools/merge-agent.js`
//      真建仓 / 真合并（这些件的共同点是**会创建 git 仓并写索引**，争用面就在这里）；
//   ② **单跑耗时 > 5s**（本机 20 逻辑核，`node --import <preload> --test <file>` 逐件实测；
//      子进程 / 重模块密集件）：串行化既排开内存与 spawn 压力，也不再占并发相的位。
// 实测读数（逐件单跑，ms；实测日 2026-12 本机）：merge-agent 177120、worktree-tools 120308、
//   worktree-merge-stale-mergehead 56815、worktree-merge-fail-escapes 20421、install-selfcheck 17470、
//   worktree-checkpoint-degrade 10192、tool-schema-conformance 9849、checkpoints-gate 9578、
//   baseline-snapshot-cli 6419、command-exec 6293、resume 5686、esm-first-eval 5528。
//   ⚠ 同件复测有 3x 级抖动（merge-agent 177120 → 53761）：这正是「争用 / 磁盘 / AV 噪声」的指纹，
//     故门槛取 5s 这个**量级判据**、不按绝对耗时排序（排序只用于「长的先跑、早暴露」）。
//   （4–5s 带宽内的两件 baseline-run-freshness 4994 / provider-facade-guard 4752 **留在并发相**：
//    前者只 spawn node 子进程、后者是源码扫描，均不碰 git ⇒ 不是争用源。）
// 清单漂移的处置：改名 / 删除后在目标集里找不到 ⇒ 落 DEGRADED 显式点名（禁静默吞），
//   该件按「不在目标集」处理（`evidence-guard` 的 A 集合口径同样以目录枚举为准，不会为它造缺口）。
//
// ── cwd 纪律（C-4）───────────────────────────────────────────────────────────────────────
// 一律钉**包根**（由 `import.meta.url` 推导，**禁**依赖 `process.cwd()`）：仓根 `npm test` 与包内
//   `npm test` 两个入口都要绿，而 `test/root-pkg-derived-sync.test.js:28-33` 已记录
//   「同一个字符串无法两全两个 cwd」的坑（根那份是 `scripts/gen-root-pkg.mjs` 的派生物）。
//
// ── 取码纪律（C-6）───────────────────────────────────────────────────────────────────────
// `spawn` + `child.on('close', code)` **直取**；禁 `shell: true`、禁管道、禁 `$?`、禁 `execSync`
//   （与 `test/readings-exitcode.test.js:164-172` 的源码级断言同源）。
//
// ── 落点纪律（C-8）───────────────────────────────────────────────────────────────────────
// TAP 与探针临时件一律落 `fs.mkdtempSync(os.tmpdir())` 下自建目录并自清；
//   **禁**写真实主目录、禁往仓内落 `.tap`。
//
// 用法：
//   node scripts/dev/test-chain.mjs --segments=<csv>     # 正常入口（由 npm test 调用）
//   node scripts/dev/test-chain.mjs -h | --help          # 用法，exit 0
// 退出码：0 / 1 / 2，见上表。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CHAIN_TAG = '[test-chain]';
const SELF = fileURLToPath(import.meta.url);
/** 包根：本文件位于 `<包根>/scripts/dev/` ⇒ 上溯两级。**禁**用 `process.cwd()`（见文件头 cwd 纪律）。 */
const PKG_ROOT = path.resolve(path.dirname(SELF), '..', '..');
const PKG_DIR_NAME = path.basename(PKG_ROOT);

const KNOWN_RED_REL = path.join('scripts', 'dev', 'known-red.json');
/** 测试段的 preload 钩子（按序注入；**不存在则跳过**）。
 *  【批 `punky-engine-pure-spec` · lane `e2-retire`】原第二项 = 宿主依赖解析钩子（把宿主包映射到
 *  `vendor/` 闭包的 510 行 hook），**随 vendor 链整链删除**；用户裁决（2026-11-27）明确**不引入宿主桩**
 *  ⇒ 本列回到**只有隔离 home**。后果：测试进程内无宿主面，依赖 `apply()`/`register()` 的用例整族删除
 *  （净损登记见 `exec/e2-retire.md`）。 */
const PRELOAD_RELS = Object.freeze([
  path.join('test', 'helpers', 'isolated-home.preload.mjs'),
]);
/** 目标文件集口径：`test/` 下**非递归**的 `*.test.js`（与历史 `TEST_GLOB = 'test/*.test.js'`
 *  逐件等价）。改为运行期枚举 + 显式文件列表传入运行器，是因为内建 `tests` 段要按相拆成两个文件集
 *  （见文件头「git 重测串行相」）；`node --test` 收显式文件列表与收 glob 的判定语义相同。 */
const TEST_DIR_REL = 'test';
const TEST_FILE_SUFFIX = '.test.js';
const TAP_DEST_NAME = 'tests.tap';
const TAP_DEST_NAME_GIT = 'tests-git.tap';
const BUILTIN_SEGMENTS = Object.freeze(['tests']);
/** 串行相并发度：1 = 逐件串行（把 git 争用源物理排开，这就是本批的处置手段）。 */
const TEST_GIT_CONCURRENCY = 1;
/**
 * 串行相（段表行 id = `tests-git`）的文件集。判据与实测耗时见文件头「串行相文件集的判据」。
 * 顺序即执行顺序（串行相**逐件**跑，最长的两件排在前面，便于长跑早暴露）。
 */
const TEST_GIT_FILES = Object.freeze([
  // ① 真实 git 写操作（真建仓 / clone --shared / worktree add / commit / merge）
  'test/merge-agent.test.js',
  'test/worktree-tools.test.js',
  'test/worktree-merge-stale-mergehead.test.js',
  'test/worktree-merge-fail-escapes.test.js',
  'test/checkpoints-gate.test.js',
  'test/resume.test.js',
  // ② 单跑耗时 > 5s（子进程 / 重模块密集件）
  'test/install-selfcheck.test.js',
  'test/worktree-checkpoint-degrade.test.js',
  'test/tool-schema-conformance.test.js',
  'test/baseline-snapshot-cli.test.js',
  'test/command-exec.test.js',
  'test/esm-first-eval.test.js',
]);

/** 生成器可能给段路径加的前缀（`scripts/gen-root-pkg.mjs` 的 `prefixedScript`）。 */
const GENERATOR_PREFIX_RE = new RegExp(
  '(?:^|/)packages/' + PKG_DIR_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/',
);

// 码表常量（单一来源：判定函数与打印面都读这三个值）
const EXIT_GREEN = 0;
const EXIT_RED = 1;
const EXIT_UNMEASURED = 2;

/**
 * 中立名集读数：段清单**未声明**内建 `tests` 段时使用。
 * 语义是「本列无可判之名」，既不是「无新增红」也不是「不可归因」——
 * 若误用 `unattributable`，则「只跑守卫的探针段清单」会被读成环境/归因失败（exit 2），
 * 而它其实是「跑了且守卫红」（exit 1）。
 */
const NEUTRAL_EVALUATION = Object.freeze({
  failNames: [],
  failCount: null,
  plan: null,
  registeredHit: [],
  newRed: [],
  registryStale: [],
  unattributable: false,
  exitCode: 0,
});

const USAGE = `${CHAIN_TAG} 测试链分段执行器 + 汇总器

用法：
  node scripts/dev/test-chain.mjs --segments=<csv>
  node scripts/dev/test-chain.mjs -h | --help

段语法：
  \`,\` 分段；\`@\` 之后原样作为该段 argv（一个 @ 一个参数，可多次）。
  不含 \`/\` 且不含 \`.\` 的段名 = 内建段（当前仅 tests），其余按包根相对路径解析。
  内建 \`tests\` 段**内部拆两相**（见下），段表落两行：
    tests      并发相：非 git 重测件（运行器默认并发）
    tests-git  串行相：真实 git 写操作 / 单跑 > 5s 的件（\`--test-concurrency=1\`）

段清单真源 = package.json 的 scripts.test 值（本件不内置缺省清单）。

退出码（三值，不新造第四值）：
  0 = 无新增红（失败名集 ⊆ 登记名集，且各段全 0）
  1 = 跑了且判红（新增红 ≠ ∅，或任一段非 0）
  2 = 未测量 / 不可归因（TAP 名数与 # fail 不一致、登记集不可用、用法错）

注：宿主依赖闭包新鲜度这一历史「环境段」已随 vendor 链整链退役（批 \`punky-engine-pure-spec\`）；
    宿主内在场性改由自检工具 \`suite_selfcheck\` 在真宿主进程内实测（其 exitCode 0/1/2 与本链同源）。`;

// ---------------------------------------------------------------------------
// 目标文件集与两相拆分（纯函数；串行相依据见文件头）
// ---------------------------------------------------------------------------

/**
 * 运行期枚举目标文件集：`<pkgRoot>/test/` 下**非递归**的 `*.test.js`（与历史 `TEST_GLOB` 同口径）。
 * 不写任何期望数量（与 `evidence-guard` 的「A 集合运行期枚举、不写期望数」同源纪律）。
 * @param {string} [pkgRoot]
 * @returns {string[]} 包根相对路径（`/` 分隔，已排序）
 */
export function listTestFiles(pkgRoot = PKG_ROOT) {
  try {
    return fs
      .readdirSync(path.join(pkgRoot, TEST_DIR_REL), { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(TEST_FILE_SUFFIX))
      .map((entry) => TEST_DIR_REL + '/' + entry.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

/**
 * 把目标文件集拆成「并发相」与「串行相」。
 *   · 两相**不相交、并集 = 目标文件集**（漏一件 = 少跑，故用显式集差而不是两条独立过滤）；
 *   · `serial` 按**声明顺序**返回（Set 的插入序 = 声明序）⇒ 串行相的执行顺序可复核、可预期；
 *   · 清单里声明了但目标集里没有的件落 `missingDeclared`（改名 / 删除 ⇒ 调用方须显式点名，禁静默吞）。
 * @param {string[]} files 目标文件集
 * @param {string[]} [serialDecl] 串行相清单（缺省 = `TEST_GIT_FILES`）
 * @returns {{parallel: string[], serial: string[], missingDeclared: string[]}}
 */
export function splitTestFiles(files, serialDecl = TEST_GIT_FILES) {
  const all = Array.isArray(files) ? files : [];
  const declared = Array.isArray(serialDecl) ? serialDecl : [];
  const present = new Set(all);
  const serialSet = new Set(declared.filter((rel) => present.has(rel)));
  return {
    parallel: all.filter((rel) => !serialSet.has(rel)),
    serial: [...serialSet],
    missingDeclared: declared.filter((rel) => !present.has(rel)),
  };
}

// ---------------------------------------------------------------------------
// 段语法解析（纯函数）
// ---------------------------------------------------------------------------

/**
 * 解析 `--segments` 值。**不内置缺省清单**（段清单唯一真源 = `scripts.test` 值）。
 * @param {string} raw
 * @returns {{segments: object[], errors: string[]}}
 */
export function parseSegmentsSpec(raw) {
  const segments = [];
  const errors = [];
  const parts = String(raw ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    errors.push('--segments= 为空（段清单真源是 package.json 的 scripts.test 值，本件不内置缺省清单）');
    return { segments, errors };
  }
  for (const part of parts) {
    const pieces = part.split('@');
    const head = String(pieces[0] ?? '').trim();
    const argv = pieces.slice(1).map((item) => item.trim()).filter((item) => item.length > 0);
    if (head.length === 0) {
      errors.push('段清单出现空段：' + JSON.stringify(part));
      continue;
    }
    // 内建段判据：不含 `/` 且不含 `.`（路径段必带扩展名，故两条互斥）
    const looksLikePath = head.includes('/') || head.includes('.');
    if (!looksLikePath) {
      if (!BUILTIN_SEGMENTS.includes(head)) {
        errors.push(
          '未知内建段「' + head + '」（内建段仅 ' + BUILTIN_SEGMENTS.join(' / ') + '；路径段须含 / 或 .）',
        );
        continue;
      }
      segments.push({ kind: 'builtin', name: head, id: head, argv, raw: part, scriptPath: null });
      continue;
    }
    const base = path.basename(head).replace(/\.[cm]?js$/i, '');
    segments.push({
      kind: 'file',
      name: head,
      id: argv.length > 0 ? base + '@' + argv.join(',') : base,
      argv,
      raw: part,
      scriptPath: null, // 由 resolveSegments 填
    });
  }
  return { segments, errors };
}

/**
 * 段路径解析（三步，按序）。
 *   ① 包根相对路径存在；② 去掉生成器可能加的 `packages/<pkg>/` 前缀后再试；③ 绝对路径兜底。
 * @param {string} target 段名（路径形态）
 * @param {string} [pkgRoot]
 * @returns {string|null} 绝对路径；三步全落空 ⇒ null
 */
export function resolveSegmentScript(target, pkgRoot = PKG_ROOT) {
  const candidates = [];
  candidates.push(path.resolve(pkgRoot, target));
  const normalized = String(target).replace(/\\/g, '/');
  const match = GENERATOR_PREFIX_RE.exec(normalized);
  if (match) {
    const stripped = normalized.slice(match.index + match[0].length);
    if (stripped.length > 0) candidates.push(path.resolve(pkgRoot, stripped));
  }
  if (path.isAbsolute(target)) candidates.push(path.normalize(target));
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* 该候选不存在 ⇒ 下一个 */
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// TAP 名集解析（词法与 scripts/evidence-guard.mjs:174-177 同源）
// ---------------------------------------------------------------------------

const RE_SUBTEST = /^(\s*)# Subtest: (.*)$/;
const RE_RESULT = /^(\s*)(not ok|ok) (\d+) - (.*)$/;
const RE_SUMMARY = /^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/;
const RE_PLAN = /^1\.\.(\d+)$/;

/** TAP 名字转义还原（只按规格要求处理 `\\` → `\`）。 */
export function unescapeTapName(raw) {
  return String(raw ?? '').replace(/\\\\/g, '\\').trim();
}

/**
 * 从 TAP 文本提取**失败名集**与 `# fail` 计数。
 *
 * 叶子名口径（规格 R-1）：`not ok <n> - <leaf>` 的 `<leaf>` = **最近一层** `# Subtest:` 的末元素；
 *   扁平流下即其自身。嵌套按 **indent** 判层：`# Subtest:` 与它的结果行同 indent。
 * ⚠ 本件只做「名集提取」，**不出「有没有跑全」的判据** —— 那仍归 `scripts/evidence-guard.mjs` 段（C-2）。
 * @param {string} text
 * @returns {{failNames: string[], failCount: number|null, plan: number|null}}
 */
export function parseTapFailNames(text) {
  const stack = [];
  const failNames = [];
  let failCount = null;
  let plan = null;
  for (const line of String(text ?? '').split('\n')) {
    const subtest = RE_SUBTEST.exec(line);
    if (subtest) {
      const indent = subtest[1].length;
      while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
      stack.push({ indent, name: unescapeTapName(subtest[2]) });
      continue;
    }
    const result = RE_RESULT.exec(line);
    if (result) {
      if (result[2] === 'not ok') {
        const indent = result[1].length;
        let leaf = null;
        for (let i = stack.length - 1; i >= 0; i -= 1) {
          if (stack[i].indent === indent) {
            leaf = stack[i].name;
            break;
          }
        }
        if (leaf === null || leaf.length === 0) leaf = unescapeTapName(result[4]);
        failNames.push(leaf);
      }
      continue;
    }
    const summary = RE_SUMMARY.exec(line);
    if (summary) {
      if (summary[1] === 'fail') failCount = Number(summary[2]);
      continue;
    }
    const planLine = RE_PLAN.exec(line);
    if (planLine) plan = Number(planLine[1]);
  }
  return { failNames, failCount, plan };
}

// ---------------------------------------------------------------------------
// 登记红名集：边界匹配 + 集合差（纯函数）
// ---------------------------------------------------------------------------

/**
 * 边界字符集：`<id>` 之后紧跟这些字符即视为「同一条名」的延续 ⇒ **不算命中**。
 * 存在理由：`e2-1` 不得吃掉 `e2-13`（AC-4）。故 `-` 也在集合内。
 */
const ID_CONTINUATION = /[A-Za-z0-9_-]/;

/**
 * 边界匹配（字面量比对，**禁**正则 / 通配 —— 一条登记只吃一条名）。
 * @param {string} failName
 * @param {string} id
 * @returns {boolean}
 */
export function matchEntryId(failName, id) {
  if (typeof id !== 'string' || id.length === 0) return false;
  const name = String(failName ?? '');
  if (!name.startsWith(id)) return false;
  if (name.length === id.length) return true;
  return !ID_CONTINUATION.test(name[id.length]);
}

/**
 * 名集比较（**集合差**，不看失败数）。
 *   newRed        = failNames − registered
 *   registeredHit = failNames ∩ registered
 *   registryStale = registered − failNames（应销账，**不阻断**）
 * @param {string[]} failNames
 * @param {object[]} entries
 */
export function classifyFailNames(failNames, entries) {
  const list = Array.isArray(entries) ? entries : [];
  const registeredHit = [];
  const newRed = [];
  for (const name of failNames) {
    const hit = list.find((entry) => matchEntryId(name, entry?.id));
    if (hit) registeredHit.push(name);
    else newRed.push(name);
  }
  const registryStale = list
    .filter((entry) => !failNames.some((name) => matchEntryId(name, entry?.id)))
    .map((entry) => entry.id);
  return { registeredHit, newRed, registryStale };
}

/**
 * 一次调用走完「TAP 文本 → 名集比对 → 退出码」的纯函数面（AC-2 / AC-3 / AC-4 的夹具驱动入口）。
 *
 * 一致性护栏（AC-3）：解析出的失败名数与 TAP `# fail` 不一致 ⇒ `unattributable` ⇒ exit 2 ——
 *   名集不可信时**既不判绿也不判红**（缺 `# fail` 行同样不可归因）。
 * @param {string} tapText
 * @param {object} registry
 */
export function evaluateTap(tapText, registry) {
  const parsed = parseTapFailNames(tapText);
  const entries = Array.isArray(registry?.entries) ? registry.entries : [];
  const { registeredHit, newRed, registryStale } = classifyFailNames(parsed.failNames, entries);
  const unattributable = parsed.failCount === null || parsed.failNames.length !== parsed.failCount;
  const exitCode = unattributable
    ? EXIT_UNMEASURED
    : newRed.length > 0
      ? EXIT_RED
      : EXIT_GREEN;
  return {
    failNames: parsed.failNames,
    failCount: parsed.failCount,
    plan: parsed.plan,
    registeredHit,
    newRed,
    registryStale,
    unattributable,
    exitCode,
  };
}

/**
 * 多相 TAP 的**合并读数**（内建 `tests` 段拆两相后的裁定面；单一实现点）。
 *
 * 语义必须是「与一次跑全时同口径」，否则拆相会**改变判据**（那正是本批要避免的次生缺陷）：
 *   · `failNames` = 各相失败名集**并集**（顺序 = 相序，故读数可复现）；
 *   · `failCount` = 各相 `# fail` **求和**；**任一相缺 `# fail` ⇒ 整体 null**（不可归因，不是「当 0」）；
 *   · `plan` = 各相计划行求和（同一次跑全时 `1..N` 也是总和，可对照）；
 *   · `newRed` / `registeredHit` = 各相按**同一登记集**判出的结果取并（登记集相同 ⇒ 集合差可分离）；
 *   · `registryStale` 必须在**合并后**重算（某条登记项只被 A 相命中也算命中，逐相算会把它误报成「应销账」）；
 *   · `unattributable`：任一相不可归因 ⇒ 整体不可归因（**禁**把「一半不可信」读成可信）。
 * @param {object[]} parts 各相 `evaluateTap` 结果（按相序；`null`/`undefined` 项被丢弃）
 * @param {object[]} [entries] 登记项（用于重算 `registryStale`）
 * @returns {object} 与 `evaluateTap` 同形
 */
export function mergeTapEvaluations(parts, entries) {
  const list = (Array.isArray(parts) ? parts : []).filter(Boolean);
  const failNames = list.flatMap((part) => part.failNames ?? []);
  const counts = list.map((part) => part.failCount);
  const failCount =
    list.length > 0 && counts.every((count) => typeof count === 'number')
      ? counts.reduce((acc, count) => acc + count, 0)
      : null;
  const plans = list.map((part) => part.plan).filter((planValue) => typeof planValue === 'number');
  const plan = plans.length > 0 ? plans.reduce((acc, value) => acc + value, 0) : null;
  const registeredHit = list.flatMap((part) => part.registeredHit ?? []);
  const newRed = list.flatMap((part) => part.newRed ?? []);
  const { registryStale } = classifyFailNames(failNames, entries);
  const unattributable =
    list.length === 0 ||
    list.some((part) => part.unattributable === true) ||
    failCount === null ||
    failNames.length !== failCount;
  const exitCode = unattributable
    ? EXIT_UNMEASURED
    : newRed.length > 0
      ? EXIT_RED
      : EXIT_GREEN;
  return {
    failNames,
    failCount,
    plan,
    registeredHit,
    newRed,
    registryStale,
    unattributable,
    exitCode,
  };
}

// ---------------------------------------------------------------------------
// 登记名集指纹（**唯一实现点**）
// ---------------------------------------------------------------------------

/**
 * 登记名集指纹：`sha256( ids.sort().join('\n') + '\n' )`，UTF-8 无 BOM，小写十六进制。
 *
 * 【R-3 的单一实现点】采集器（`e1-capture`）与新运行基线守卫（`e2-guard`）都**必须** import 本函数，
 *   **禁**各自再写一份算法。理由不是风格：两侧各写一份就会漂出两个「都合法」的 64 位十六进制，
 *   随即产生第二套量纲（旧基线坑①的复发形态，且比坑①更隐蔽 —— 两边都是合法 sha）。
 *
 * 算法细节写死在本条（规格 §二「轨一坐标」表）：
 *   · `ids` 先 `slice()` 拷贝再 `sort()` —— 排序结果不得回写调用方的数组（纯函数纪律）；
 *   · 逐项 `String()` 化后再排序，避免 `mixed` 数组的比较语义不确定；
 *   · 连接符 `\n`、末尾**必补** `\n`（空集也补 ⇒ 空集的 sha = `sha256('\n')`，不是 `sha256('')`）；
 *   · 不做去重：重复 id 是 `validateRegistry` 的判红面，指纹不该替它吞掉这个信号。
 * @param {string[]} ids 登记名集（任意顺序）
 * @returns {string} 64 位小写十六进制
 */
export function registrySha256(ids) {
  const sorted = (Array.isArray(ids) ? ids : []).map((id) => String(id)).sort();
  return createHash('sha256').update(sorted.join('\n') + '\n', 'utf8').digest('hex');
}

// ---------------------------------------------------------------------------
// 登记集可用性（缺一条即不可用 ⇒ exit 2）
// ---------------------------------------------------------------------------

/**
 * 登记集纪律校验（缺一条即**登记集不可用** ⇒ exit 2，不是「无新增红」）。
 * 口径见规格 §R-1「登记项纪律」：id 唯一非空字面量、`file` 必须存在（文件级）、`cause` 非空；
 *   `line` / `title` 只是溯源元数据 —— **本件不校验行号与标题**（改标题不得致红）。
 * @param {object} registry
 * @param {string} [pkgRoot]
 */
export function validateRegistry(registry, pkgRoot = PKG_ROOT) {
  const reasons = [];
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    return { ok: false, reasons: ['登记集不可解析（不是对象）'], entries: [] };
  }
  if (registry.schemaVersion !== 1) {
    reasons.push('schemaVersion ≠ 1（当前 ' + JSON.stringify(registry.schemaVersion) + '）');
  }
  if (registry.match !== 'prefix-boundary') {
    reasons.push(
      'match ≠ prefix-boundary（当前 ' + JSON.stringify(registry.match) + '）⇒ 禁把登记做成正则 / 通配',
    );
  }
  if (!Array.isArray(registry.entries)) {
    reasons.push('entries 不是数组');
    return { ok: false, reasons, entries: [] };
  }
  const seen = new Set();
  registry.entries.forEach((entry, index) => {
    const at = 'entries[' + index + ']';
    if (!entry || typeof entry !== 'object') {
      reasons.push(at + ' 不是对象');
      return;
    }
    if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
      reasons.push(at + '.id 缺失或空（须为字面量）');
    } else if (seen.has(entry.id)) {
      reasons.push(at + '.id 重复：' + entry.id);
    } else {
      seen.add(entry.id);
    }
    if (typeof entry.cause !== 'string' || entry.cause.trim().length === 0) {
      reasons.push(at + '.cause 缺失或空（须可归因到裁决或缺陷，不许占位）');
    }
    if (typeof entry.file !== 'string' || entry.file.trim().length === 0) {
      reasons.push(at + '.file 缺失或空');
    } else if (!fs.existsSync(path.resolve(pkgRoot, entry.file))) {
      reasons.push(at + '.file 在场性不成立（文件级）：' + entry.file);
    }
  });
  // 【批 `punky-run-baseline` · 待裁决 Q-2 = A】空集**合法**，语义 = 「当前无登记项 ⇒ 任何红都是新增红」。
  //
  //   原实现在此处 `reasons.push(...)` ⇒ `ok:false` ⇒ `decideExitCode({registryOk:false})` ⇒ **EXIT_UNMEASURED(2)**。
  //   后果是把「登记红全部转绿」这件**变好**的事读成「环境坏了 / 未测量」—— 与旧基线坑③「变好没有出口」
  //   是同一病根的第二个出口（规格 §问题 P-6：清理登记红与处置空集语义必须同批落地，否则本批自造的绿
  //   会立刻变成 2）。
  //
  //   为什么删掉这条 reason 不会退化成「空集 ⇒ 恒绿」：灵敏度不在本函数，而在名集比较 ——
  //   `classifyFailNames(failNames, [])` 把**每一条**失败名都落进 `newRed` ⇒ `evaluateTap` 判 `EXIT_RED(1)`。
  //   空集只影响「有没有已登记面」，不影响「新增红判据」本身。
  //   负例（喂 1 条未知失败名 ⇒ 仍判 1）见 `test/baseline-run-freshness.test.js` 的 P-6-3。
  return { ok: reasons.length === 0, reasons, entries: registry.entries };
}

// ---------------------------------------------------------------------------
// 段级归因：evidence-guard 的非零**可能不是**新的缺口
// ---------------------------------------------------------------------------
//
// ⚠ 这是一处**必须显式登记的规格缺口**（交 audit / Leader 裁决，不做静默处理）：
//   规格 §R-1 码表把 1 的触发条件写成「新增红 ≠ ∅ **或** 任一守卫段非 0」，同时 AC-1① 要求
//   「当前树默认态 ⇒ exit 0」。两条**同时成立不可达** —— 因为 `scripts/evidence-guard.mjs`
//   会**重跑全量套件并再判一次用例失败**（其 `decideVerdict` 的 `ok` 含 `failedFiles.length === 0`），
//   于是 10 条已登记红会让它同样 exit 1 ⇒ 默认态恒 1，R-1 的立意（区分新增红）落空。
//
//   处置（窄口径，且打印面显式点名，禁静默）：**只**对 evidence-guard 做一次归因尝试 ——
//   若它的非零**完全**由「已登记红的文件失败」构成，且它**独有的**判据（覆盖不变式 ①：
//   目标集 A ≡ 完成事件集 B、无 A\B / B\A 缺口、无 incomplete、未 spawn 前拒绝、|A|>0）全部齐备，
//   同时测试段自身已判 newRed = ∅ ⇒ 该非零记为 `attributed: registered-reds`，**不**再计一次红。
//   其余任何形态（缺口 / 越界 / incomplete / rejected / 失败文件不在登记面 / 测试段已有新增红）
//   一律**照常判红**。
//
//   为什么要读它的 `--json` 而不自己重算：C-2 明令「有没有跑全」的判据**单源** = evidence-guard；
//   本件只消费它的 verdict 字段，不复制它的任何判定。

/** 解析 evidence-guard 的 `--json` 判定面（解析失败 ⇒ null，归因随即不成立）。 */
export function parseGuardVerdict(text) {
  try {
    const parsed = JSON.parse(String(text ?? ''));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** 路径归一（跨盘符 / 大小写 / 分隔符比较用）。 */
function normalizeForCompare(target, base) {
  return path.resolve(base ?? PKG_ROOT, String(target)).replace(/\\/g, '/').toLowerCase();
}

/**
 * 尝试把 evidence-guard 的非零归因为「已登记红的第二次表述」。
 * @param {object} input
 * @param {string} input.segmentId
 * @param {string|null} input.scriptPath
 * @param {number|null} input.exit
 * @param {object|null} input.verdict evidence-guard 的 `--json` 判定面
 * @param {object[]} input.entries 登记项（用其 `file` 建登记文件面）
 * @param {string[]} input.newRed 测试段已判出的新增红（空集才可能归因）
 * @returns {{attributed: boolean, reason: string, detail: object}|null} 不适用 ⇒ null
 */
export function attributeGuardRed(input) {
  const { scriptPath, exit, verdict, entries = [], newRed = [] } = input ?? {};
  const basename = scriptPath ? path.basename(scriptPath).replace(/\.[cm]?js$/i, '') : '';
  if (basename !== 'evidence-guard') return null;
  if (exit === 0) return null;

  const blockers = [];
  if (!verdict) blockers.push('未取到 verdict（--json 解析失败）');
  const failedFiles = verdict?.failedFiles ?? [];
  if (verdict) {
    if (verdict.rejected === true) blockers.push('rejected（spawn 前拒绝 ⇒ 环境/用法级）');
    if (!(Number(verdict.aSize) > 0)) blockers.push('目标文件集为空（|A| > 0 不成立）');
    if ((verdict.missingInB ?? []).length > 0) blockers.push('覆盖缺口 A\\B = ' + verdict.missingInB.length);
    if ((verdict.extraInB ?? []).length > 0) blockers.push('越界完成事件 B\\A = ' + verdict.extraInB.length);
    if ((verdict.incompleteFiles ?? []).length > 0) {
      blockers.push('incomplete 完成事件 = ' + verdict.incompleteFiles.length);
    }
    if (failedFiles.length === 0) blockers.push('无失败文件（非零却不报失败面 ⇒ 不可归因）');
  }
  if (newRed.length > 0) blockers.push('测试段已判新增红 ' + newRed.length + ' 条 ⇒ 非「已登记面」');

  // 失败文件必须**全部**落在登记项声明的 file 面内（登记项本身就带 file 锚）
  const registeredFiles = new Set(entries.map((entry) => normalizeForCompare(entry?.file)));
  const outsideRegistered = failedFiles
    .map((file) => path.resolve(PKG_ROOT, String(file)))
    .filter((file) => !registeredFiles.has(normalizeForCompare(file)));
  if (outsideRegistered.length > 0) {
    blockers.push('失败文件不在登记面：' + outsideRegistered.map((file) => path.basename(file)).join('、'));
  }

  const detail = {
    failedFiles: failedFiles.length,
    aSize: verdict?.aSize ?? null,
    bSize: verdict?.bSize ?? null,
    registeredFiles: registeredFiles.size,
  };
  if (blockers.length > 0) {
    return { attributed: false, reason: blockers.join('；'), detail };
  }
  return {
    attributed: true,
    reason:
      '非零仅由已登记红的 ' +
      failedFiles.length +
      ' 个文件失败构成；覆盖不变式齐备（A=' +
      detail.aSize +
      ' ≡ B=' +
      detail.bSize +
      '，无 A\\B / B\\A / incomplete）',
    detail,
  };
}

// ---------------------------------------------------------------------------
// 退出码判定（唯一判定点）
// ---------------------------------------------------------------------------

/**
 * 三值码表判定（**唯一实现点**；优先级见文件头）。
 *
 * ⚠ 两处**必须显式**的口径（否则码表自相矛盾，见「段级归因」段的规格缺口登记）：
 *   ① **测试段的自身退出码不进「段红」判据** —— 它的裁定就是**名集**（R-1 的立意正是把
 *      「有失败」与「有新增红」分开）。故 `segments` 由调用方传入**非测试段**（守卫段）。
 *      但它的非零**不得**被静默忽略：TAP 一个失败都没报时按 `testsExitRed`（=1）处理。
 *   ② `attributed: registered-reds` 的守卫段不再计一次红（只对 evidence-guard，窄口径）。
 * @param {object} input
 * @param {boolean} [input.usageError]
 * @param {boolean} [input.registryOk]
 * @param {boolean} [input.unattributable]
 * @param {string[]} [input.newRed]
 * @param {boolean} [input.testsExitRed] 测试段非零但名集为空（不可归因到名集的红）
 * @param {{exit: number|null}[]} [input.segments] **非测试段**（守卫段）
 */
export function decideExitCode(input) {
  const {
    usageError = false,
    registryOk = true,
    unattributable = false,
    newRed = [],
    testsExitRed = false,
    segments = [],
  } = input ?? {};
  if (usageError) return EXIT_UNMEASURED;
  if (!registryOk) return EXIT_UNMEASURED;
  if (!registryOk) return EXIT_UNMEASURED;
  if (unattributable) return EXIT_UNMEASURED;
  if (newRed.length > 0) return EXIT_RED;
  if (testsExitRed) return EXIT_RED;
  // 守卫段红：`attributed: registered-reds` 的段（仅 evidence-guard，且经窄口径归因）**不**再计一次红，
  //   理由见上方「段级归因」段的规格缺口登记。
  if (segments.some((segment) => segment.exit !== 0 && segment.attributed !== true)) return EXIT_RED;
  return EXIT_GREEN;
}

// ---------------------------------------------------------------------------
// 子进程（取码纪律：spawn + close 直取）
// ---------------------------------------------------------------------------

/**
 * 跑一个子进程并直取其退出码（`child.on('close', code)`，**不经 shell / 管道 / `$?`**）。
 * @param {string} command
 * @param {string[]} args
 * @param {object} options spawn 选项
 * @param {{captureStdout?: boolean}} [io] `captureStdout` ⇒ stdout 改为 pipe 并随结果返回（判定面仍只认退出码）
 * @returns {Promise<{exit: number|null, durMs: number, error: string|null, stdout: string}>}
 */
function runChild(command, args, options, io = {}) {
  const captureStdout = io.captureStdout === true;
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const chunks = [];
    let settled = false;
    const settle = (payload) => {
      if (settled) return;
      settled = true;
      resolve({ stdout: Buffer.concat(chunks).toString('utf8'), ...payload });
    };
    let child;
    try {
      child = spawn(
        command,
        args,
        captureStdout ? { ...options, stdio: ['ignore', 'pipe', 'inherit'] } : options,
      );
    } catch (error) {
      settle({ exit: null, durMs: Date.now() - startedAt, error: String(error?.message ?? error) });
      return;
    }
    if (captureStdout && child.stdout) {
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => chunks.push(Buffer.from(chunk, 'utf8')));
    }
    child.on('error', (error) => {
      settle({ exit: null, durMs: Date.now() - startedAt, error: String(error?.message ?? error) });
    });
    child.on('close', (code) => {
      settle({ exit: code, durMs: Date.now() - startedAt, error: null });
    });
  });
}

/** 子进程环境：剔除会让运行器**静默退化**的继承标记（与 evidence-guard 同源理由）。 */
export function buildChainEnv(baseEnv) {
  const env = { ...(baseEnv ?? process.env) };
  // `NODE_TEST_CONTEXT` = 运行器给「测试子进程」打的标记；继承下来会让本段拉起的运行器
  //   不产出 TAP / 不报用例，而退出码仍可为 0 —— 正是本链要消除的「假绿」形态。
  delete env.NODE_TEST_CONTEXT;
  return env;
}

// ---------------------------------------------------------------------------
// 渲染面（人类可读 + 机器可读）
// ---------------------------------------------------------------------------

function padRight(text, width) {
  const value = String(text ?? '');
  return value + ' '.repeat(Math.max(0, width - value.length));
}

function exitLabel(code) {
  if (code === null || code === undefined) return 'SPAWN-ERROR';
  return String(code);
}

/** 段级关键读数（人类块用；不参与判定）。 */
function segmentReading(segment) {
  if (segment.error) return 'spawn 失败：' + segment.error;
  if (segment.exit === null) return '取码失败（未测量）';
  if (segment.kind === 'builtin') return segment.reading ?? '（见汇总块）';
  if (segment.exit === 0) return 'GREEN';
  if (segment.attributed === true) {
    return 'RED 但归因=已登记红（覆盖不变式齐备，不计新增缺口）';
  }
  if (segment.exit === 1) return 'RED';
  return 'UNMEASURED（守卫自身未能判定：usage / 环境错）';
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function parseCli(argv) {
  const options = { segments: null, help: false, errors: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i]);
    if (arg === '-h' || arg === '--help') {
      options.help = true;
      continue;
    }
    if (arg === '--segments') {
      const next = argv[i + 1];
      if (next === undefined || String(next).startsWith('--')) {
        options.errors.push('--segments 需要一个值');
        continue;
      }
      i += 1;
      if (options.segments !== null) options.errors.push('--segments 重复给值（只允许一处）');
      options.segments = String(next);
      continue;
    }
    if (arg.startsWith('--segments=')) {
      if (options.segments !== null) options.errors.push('--segments 重复给值（只允许一处）');
      options.segments = arg.slice('--segments='.length);
      continue;
    }
    options.errors.push('未知参数：' + arg);
  }
  return options;
}

/**
 * 多 reporter 能力探测（一次性；不支持则降级为单 tap 并记入 `degraded[]`）。
 * 判据只看**退出码**（直取），不看输出文本。
 */
async function probeMultiReporter(workDir) {
  const probeFile = path.join(workDir, 'reporter-probe.test.js');
  const probeTap = path.join(workDir, 'reporter-probe.tap');
  fs.writeFileSync(probeFile, "import test from 'node:test';\ntest('reporter-probe', () => {});\n", 'utf8');
  const result = await runChild(
    process.execPath,
    [
      '--test',
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=tap',
      '--test-reporter-destination=' + probeTap,
      probeFile,
    ],
    { cwd: PKG_ROOT, env: buildChainEnv(), stdio: ['ignore', 'ignore', 'ignore'] },
  );
  let tapWritten = false;
  try {
    tapWritten = fs.statSync(probeTap).size > 0;
  } catch {
    tapWritten = false;
  }
  return result.exit === 0 && tapWritten;
}

/**
 * 内建 `tests` 段的运行器 argv（同一函数供两相使用，只差**文件集**与 `--test-concurrency`）。
 * @param {string} tapDest 该相自己的 TAP destination（两相各一个文件 ⇒ 名集可分离，不互相覆盖）
 * @param {boolean} multiReporter
 * @param {string[]} files 该相文件集（显式列表；**不得为空** —— 空列表会让 `node --test` 发现并跑
 *   cwd 下的全部测试，是比「空跑」更危险的形态，调用方须在 spawn 前拦掉空相）
 * @param {number|null} concurrency `null` ⇒ 不给该开关（运行器默认并发）
 */
function buildTestArgs(tapDest, multiReporter, files, concurrency) {
  const args = [];
  for (const rel of PRELOAD_RELS) {
    const abs = path.join(PKG_ROOT, rel);
    // `--import` 收的是 **ESM 说明符**：Windows 盘符绝对路径不是合法说明符（实测
    //   `ERR_UNSUPPORTED_ESM_URL_SCHEME: Received protocol 'd:'`）⇒ 一律转 `file://` URL。
    if (fs.existsSync(abs)) args.push('--import', pathToFileURL(abs).href);
  }
  args.push('--test');
  if (Number.isInteger(concurrency) && concurrency > 0) {
    // 串行相的唯一开关（`--test-concurrency=1` ⇒ 同一时刻只有一件 git 重测件在跑）。
    args.push('--test-concurrency=' + concurrency);
  }
  if (multiReporter) {
    args.push(
      '--test-reporter=spec',
      '--test-reporter-destination=stdout',
      '--test-reporter=tap',
      '--test-reporter-destination=' + tapDest,
    );
  } else {
    args.push('--test-reporter=tap', '--test-reporter-destination=' + tapDest);
  }
  args.push(...files);
  return args;
}

async function main() {
  const options = parseCli(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(USAGE + '\n');
    process.exitCode = EXIT_GREEN;
    return;
  }

  const spec = parseSegmentsSpec(options.segments);
  const usageErrors = [...options.errors, ...spec.errors];
  if (usageErrors.length > 0) {
    process.stderr.write(CHAIN_TAG + ' 用法错（未做任何测量，exit 2）：\n');
    for (const reason of usageErrors) process.stderr.write(CHAIN_TAG + '   - ' + reason + '\n');
    process.stderr.write('\n' + USAGE + '\n');
    process.exitCode = EXIT_UNMEASURED;
    return;
  }

  // 段路径解析：全部先解析，任一落空 ⇒ 用法错（点名该段），未 spawn 任何东西。
  const unresolved = [];
  for (const segment of spec.segments) {
    if (segment.kind === 'builtin') continue;
    const resolved = resolveSegmentScript(segment.name);
    if (resolved === null) unresolved.push(segment);
    else segment.scriptPath = resolved;
  }
  if (unresolved.length > 0) {
    process.stderr.write(CHAIN_TAG + ' 用法错：段路径三步解析全落空（未做任何测量，exit 2）：\n');
    for (const segment of unresolved) {
      process.stderr.write(CHAIN_TAG + '   - ' + segment.name + '（包根相对 / 去 packages 前缀 / 绝对路径 均不存在）\n');
    }
    process.exitCode = EXIT_UNMEASURED;
    return;
  }

  const knownRedPath = path.join(PKG_ROOT, KNOWN_RED_REL);
  let registry = null;
  let registryReadError = null;
  try {
    registry = JSON.parse(fs.readFileSync(knownRedPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    registryReadError = String(error?.message ?? error);
  }
  const registryCheck = registryReadError
    ? { ok: false, reasons: ['登记集不可读：' + knownRedPath + '（' + registryReadError + '）'], entries: [] }
    : validateRegistry(registry);

  /** 段清单里是否声明了内建 `tests` 段（没声明 ⇒ 名集判定整体不适用，见下方 neutral 读数）。 */
  const testsDeclared = spec.segments.some(
    (segment) => segment.kind === 'builtin' && segment.name === 'tests',
  );

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'punky-chain-'));
  const tapPath = path.join(workDir, TAP_DEST_NAME);
  const tapPathGit = path.join(workDir, TAP_DEST_NAME_GIT);
  const degraded = [];
  const segmentsDone = [];
  /** 各测试相的 `evaluateTap` 结果（按相序；裁定面 = 它们的合并读数，见 `mergeTapEvaluations`）。 */
  const testPhaseEvals = [];
  /** 各测试相的段表行（用于「测试段自身退出码」兜底判红与汇总打印）。 */
  const testPhaseRecords = [];
  /** 测试段的合并裁定面（跑到哪一相就重算到哪一相；evidence-guard 的归因要读它的 `newRed`）。
   *  初值 = `null`（≠ NEUTRAL）：两相**都空**（目标集为空）时必须落到 `mergeTapEvaluations([])`
   *  的「不可归因」读数，**不得**沿用中立读数 —— 否则「一件都没跑」会被读成 GREEN（假绿）。 */
  let testEvaluation = null;
  try {

    // ── 多 reporter 能力探测（一次性）──
    const multiReporter = await probeMultiReporter(workDir);
    if (!multiReporter) {
      degraded.push(
        '测试段：宿主不支持多 reporter（spec+tap 双 destination）⇒ 降级为单 tap，人类可读性由汇总块承担',
      );
    }

    // ── 段执行：**无条件全跑**（唯二前置短路已在上面走完）──
    const total = spec.segments.length;
    for (let index = 0; index < total; index += 1) {
      const segment = spec.segments[index];
      const isTests = segment.kind === 'builtin' && segment.name === 'tests';
      // evidence-guard 会**重跑全量套件并再判一次用例失败** ⇒ 需读它的 `--json` 判定面做归因
      //   （见上方「段级归因」段；其余守卫不适用，一律照常判红）。
      const isEvidenceGuard =
        segment.kind === 'file' && path.basename(segment.scriptPath).replace(/\.[cm]?js$/i, '') === 'evidence-guard';
      // ── 内建 `tests` 段**拆两相**（见文件头「git 重测串行相」）────────────────────────────
      //   并发相：非 git 重测件，运行器默认并发（本次改动**不动**它的并发度）；
      //   串行相：`TEST_GIT_FILES`，`--test-concurrency=1` 逐件跑。
      //   两相各一次 spawn、各一个 TAP destination、各一行段表；裁定面 = 合并名集（下方 mergeTapEvaluations）。
      let phases = [null];
      if (isTests) {
        const { parallel, serial, missingDeclared } = splitTestFiles(listTestFiles());
        for (const rel of missingDeclared) {
          degraded.push(
            '串行相清单声明的件不在目标文件集内（改名 / 删除 ⇒ 清单需同步；该件本次未跑）：' + rel,
          );
        }
        phases = [
          { id: 'tests', label: '并发相', files: parallel, concurrency: null, tapDest: tapPath },
          { id: 'tests-git', label: '串行相', files: serial, concurrency: TEST_GIT_CONCURRENCY, tapDest: tapPathGit },
        ];
      }

      for (const phase of phases) {
        const phaseId = phase ? phase.id : segment.id;
        if (phase && phase.files.length === 0) {
          // 空相**不得** spawn：`node --test` 收不到位置参数时会**发现并跑 cwd 下的全部测试**
          //   （比「空跑」更危险：会把整棵树跑一遍而段表只记 0 件）。故显式落一行 0 件读数。
          const emptyRecord = {
            index: index + 1,
            total,
            id: phaseId,
            kind: 'builtin',
            exit: 0,
            durMs: 0,
            error: null,
            reading: phase.label + ' 0 件（空相，未 spawn）',
            attributed: null,
            attribution: null,
          };
          segmentsDone.push(emptyRecord);
          if (isTests) testPhaseRecords.push(emptyRecord);
          process.stdout.write(
            'SEG ' + emptyRecord.index + '/' + emptyRecord.total + ' ' + emptyRecord.id + ' exit=0 dur=0ms\n',
          );
          continue;
        }
        const command = process.execPath;
        const args = isTests
          ? buildTestArgs(phase.tapDest, multiReporter, phase.files, phase.concurrency)
          : isEvidenceGuard
            ? [segment.scriptPath, ...segment.argv, '--json']
            : [segment.scriptPath, ...segment.argv];
        const segmentEnv = buildChainEnv();
        const result = await runChild(
          command,
          args,
          { cwd: PKG_ROOT, env: segmentEnv, stdio: 'inherit' },
          { captureStdout: isEvidenceGuard },
        );
        if (isEvidenceGuard && result.stdout.length > 0) {
          // 它的 stdout 是它自己的 `--json` verdict（本件只转述，不改写、不重算）
          process.stdout.write(result.stdout.endsWith('\n') ? result.stdout : result.stdout + '\n');
        }
        const record = {
          index: index + 1,
          total,
          id: phaseId,
          kind: segment.kind === 'builtin' ? 'builtin' : 'file',
          exit: result.exit,
          durMs: result.durMs,
          error: result.error,
          reading: null,
          attributed: null,
          attribution: null,
        };
        // TAP 名集解析紧贴测试段（后续段与它无关，但读数要尽早缺省可判）
        if (isTests) {
          let tapText = '';
          try {
            tapText = fs.readFileSync(phase.tapDest, 'utf8');
          } catch {
            tapText = '';
          }
          const evaluated = evaluateTap(tapText, registry);
          testPhaseEvals.push(evaluated);
          testPhaseRecords.push(record);
          testEvaluation = mergeTapEvaluations(testPhaseEvals, registryCheck.entries);
          record.reading =
            phase.label +
            ' ' +
            phase.files.length +
            ' 件：失败名集 ' +
            evaluated.failNames.length +
            ' / TAP #fail ' +
            String(evaluated.failCount) +
            ' / 登记命中 ' +
            evaluated.registeredHit.length +
            ' / 新增红 ' +
            evaluated.newRed.length +
            (tapText.length === 0 ? '（TAP 未产出 ⇒ 不可归因）' : '');
          if (tapText.length === 0) {
            degraded.push('测试段「' + phaseId + '」：TAP 通道未产出内容（名集不可信 ⇒ 按不可归因处理）');
          }
        }
        if (isEvidenceGuard) {
          const attribution = attributeGuardRed({
            segmentId: segment.id,
            scriptPath: segment.scriptPath,
            exit: result.exit,
            verdict: parseGuardVerdict(result.stdout),
            entries: registryCheck.entries,
            newRed: (testEvaluation ?? NEUTRAL_EVALUATION).newRed,
          });
          if (attribution) {
            record.attributed = attribution.attributed;
            record.attribution = attribution;
          }
          if (result.exit !== 0 && !(attribution && attribution.attributed)) {
            // 归因不成立时把它自己的原因行抬到显眼处（禁静默降级）
            degraded.push(
              'evidence-guard 判红且**不可**归因为已登记面：' +
                (attribution ? attribution.reason : '未取到 --json verdict'),
            );
          }
        }
        segmentsDone.push(record);
        process.stdout.write(
          'SEG ' + record.index + '/' + record.total + ' ' + record.id + ' exit=' + exitLabel(record.exit) + ' dur=' + record.durMs + 'ms\n',
        );
      }
    }
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      /* noop */
    }
  }

  // ── 汇总块 ──
  // 名集判定只在声明了内建 `tests` 段时适用：没声明 ⇒ 本列无可判之名（不是「无新增红」，
  //   也不是「不可归因」）⇒ 取中立读数，退出码只由各段退出码决定。
  // 声明了 ⇒ 裁定面 = **两相合并名集**（拆相只改并发度，不改判据；见 mergeTapEvaluations）。
  const evaluated = testsDeclared
    ? (testEvaluation ?? mergeTapEvaluations([], registryCheck.entries))
    : NEUTRAL_EVALUATION;
  // 测试段的裁定面是**名集**（见 decideExitCode 注释①）；其退出码只在「一个失败都没报」时兜底判红。
  //   拆相后**两相都算**「测试段的退出码」：任何一相非零而名集为空 ⇒ 仍判红（否则串行相的红会被吞掉）。
  const testsSegmentRecord = testPhaseRecords.find((segment) => segment.id === 'tests') ?? null;
  const redTestPhases = testPhaseRecords.filter((segment) => segment.exit !== 0);
  const testsExitRed =
    testsDeclared && redTestPhases.length > 0 && evaluated.failNames.length === 0;
  if (testsExitRed) {
    degraded.push(
      '测试段退出码非零（' +
        redTestPhases.map((segment) => segment.id + '=' + exitLabel(segment.exit)).join(' / ') +
        '）但 TAP 一个失败都没报 ⇒ 按「跑了且判红」处理（不可归因到名集，禁判绿）',
    );
  }
  const exitCode = decideExitCode({
    registryOk: registryCheck.ok,
    unattributable: evaluated.unattributable,
    newRed: evaluated.newRed,
    testsExitRed,
    segments: segmentsDone.filter((segment) => segment.kind !== 'builtin'),
  });

  // 段表按**行**打印（内建 `tests` 段拆两相 ⇒ 行数 > 段数），两处都写明，避免「少跑一件」被行数掩盖。
  const segmentCount = new Set(segmentsDone.map((segment) => segment.index)).size;
  const totalDurMs = segmentsDone.reduce((acc, segment) => acc + (segment.durMs ?? 0), 0);
  process.stdout.write(
    '\n' +
      CHAIN_TAG +
      ' === 段表（' +
      segmentsDone.length +
      ' 行 / ' +
      segmentCount +
      ' 段' +
      (segmentsDone.length === segmentCount
        ? ''
        : '；内建 tests 段拆两相：tests / tests-git') +
      '）===\n',
  );
  const idWidth = Math.max(
    4,
    ...segmentsDone.map((segment) => String(segment.id).length),
  );
  process.stdout.write('  ' + padRight('#', 3) + padRight('段', idWidth + 2) + padRight('exit', 7) + '关键读数\n');
  for (const segment of segmentsDone) {
    process.stdout.write(
      '  ' +
        padRight(String(segment.index), 3) +
        padRight(segment.id, idWidth + 2) +
        padRight(exitLabel(segment.exit), 7) +
        segmentReading(segment) +
        '\n',
    );
  }

  // 段级归因必须显式（禁静默）：evidence-guard 会再判一次用例失败，其非零可能是已登记红的第二次表述。
  for (const segment of segmentsDone) {
    if (!segment.attribution) continue;
    process.stdout.write(
      CHAIN_TAG +
        ' ATTRIBUTED ' +
        segment.id +
        ' exit=' +
        exitLabel(segment.exit) +
        ' ⇒ ' +
        (segment.attributed ? '已登记红' : '不可归因') +
        '（' +
        segment.attribution.reason +
        '）\n',
    );
  }
  if (testsDeclared) {
    process.stdout.write(
      CHAIN_TAG +
        ' 登记红命中 ' +
        evaluated.registeredHit.length +
        '/' +
        registryCheck.entries.length +
        '\n',
    );
    if (evaluated.newRed.length === 0) {
      process.stdout.write(CHAIN_TAG + ' 新增红 0（无）\n');
    } else {
      process.stdout.write(CHAIN_TAG + ' 新增红 ' + evaluated.newRed.length + '\n');
    }
  } else {
    process.stdout.write(CHAIN_TAG + ' 新增红（未判定：段清单未声明内建 tests 段 ⇒ 本列无可判之名）\n');
  }
  if (!registryCheck.ok) {
    process.stdout.write(CHAIN_TAG + ' 登记集不可用（入 2 档：未测量 / 不可归因）\n');
    for (const reason of registryCheck.reasons) process.stdout.write(CHAIN_TAG + '   ⚠ ' + reason + '\n');
  }
  if (evaluated.unattributable) {
    process.stdout.write(
      CHAIN_TAG +
        ' ⚠ 不可归因：失败名集 ' +
        evaluated.failNames.length +
        ' ≠ TAP #fail ' +
        String(evaluated.failCount) +
        ' ⇒ 名集不可信（既不判绿也不判红）\n',
    );
  }

  // 登记红逐条明细：**登记红仍要打印**（不许因为「不算失败」就不打）
  if (evaluated.registeredHit.length > 0) {
    process.stdout.write(CHAIN_TAG + ' === 登记红明细（已裁决面，不算失败）===\n');
    const entries = registryCheck.entries;
    for (const name of evaluated.registeredHit) {
      const entry = entries.find((candidate) => matchEntryId(name, candidate?.id));
      process.stdout.write(
        CHAIN_TAG + ' REGISTERED-RED ' + name + '   ← ' + (entry?.cause ?? '（登记项缺失）') + '\n',
      );
    }
  }

  // 新增红点名（逐名一行）
  for (const name of evaluated.newRed) {
    process.stdout.write(CHAIN_TAG + ' NEW-RED ' + name + '\n');
  }

  // 应销账点名（不阻断，exit 不变）
  for (const id of evaluated.registryStale) {
    process.stdout.write(CHAIN_TAG + ' REGISTRY_STALE ' + id + '（已转绿，应销账）\n');
  }

  if (testsSegmentRecord) {
    process.stdout.write(
      CHAIN_TAG +
        ' TESTS-SEGMENT ' +
        testPhaseRecords
          .map((segment) => segment.id + ' exit=' + exitLabel(segment.exit))
          .join(' / ') +
        ' 裁定面=合并名集（新增红 ' +
        evaluated.newRed.length +
        '）⇒ ' +
        (testsExitRed ? '不可归因到名集，判红' : '不重复计入「段红」') +
        '\n',
    );
  }
  // 降级必须显式（人类块 + 机读 degraded[]）
  for (const note of degraded) {
    process.stdout.write(CHAIN_TAG + ' DEGRADED ' + note + '\n');
  }

  const readout = {
    schemaVersion: 1,
    segments: segmentsDone.map((segment) => {
      const row = { id: segment.id, exit: segment.exit, durMs: segment.durMs };
      if (segment.attribution) {
        row.attributed = segment.attributed === true;
        row.attribution = segment.attribution.reason;
      }
      return row;
    }),
    failNames: evaluated.failNames,
    newRed: evaluated.newRed,
    registeredHit: evaluated.registeredHit,
    registryStale: evaluated.registryStale,
    unattributable: evaluated.unattributable,
    degraded,
    exitCode,
  };
  // 墙钟与段耗时合计（人类块；**不参与判定**）：验收要比「改前 vs 改后」的全量耗时，
  //   而 SEG 行只给单段读数，Σ 段 ≠ 墙钟（探针 / 汇总面各占一点）⇒ 两个数都印出来。
  process.stdout.write(
    CHAIN_TAG + ' 段耗时合计 = ' + totalDurMs + 'ms（Σ 各段 dur，不参与判定）\n',
  );
  process.stdout.write(CHAIN_TAG + ' 结论：' + (exitCode === 0 ? 'GREEN' : exitCode === 1 ? 'RED' : 'UNMEASURED') + '（exit=' + exitCode + '）\n');
  process.stdout.write('READOUT ' + JSON.stringify(readout) + '\n');
  process.exitCode = exitCode;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
const selfPath = path.resolve(SELF).toLowerCase();
if (invokedPath && invokedPath === selfPath) {
  main().catch((error) => {
    process.stderr.write(CHAIN_TAG + ' 执行器自身异常（未测量，exit 2）：' + String(error?.stack ?? error) + '\n');
    process.exitCode = EXIT_UNMEASURED;
  });
}
