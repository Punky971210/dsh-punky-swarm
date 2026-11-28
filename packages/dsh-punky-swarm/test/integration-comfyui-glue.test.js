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

// 集成声明守卫测试：comfyui-glue 子模块关系（docs/integrations/comfyui-glue.md）
// A2-1 ~~工具名集合逐字（取自声明文档正文，防文档漂移）~~ ——【R-2 已删除，2026-11-09，见下注】
// A2-2 punky 代码目录零 comfyui-glue 模块引用（R1 解耦硬约束，静态扫描）
// A2-3 package.json.files **不含** docs 条目（Q-10@closeout：22 条 docs 全出包；原口径是 P-3「已登记进发布白名单」）
// 【A-6③ 已落地 · 2026-11-28 · 批 `punky-r-closeout-20261127b` · lane `e4-a3a6`】两条用例各补「扫描面下限」三件套
//   （根可达性 / 结构性下限 / 检测器正控）。原形态是「断言空集」：扫描根缺失或为空时 `offenders=[]`、
//   `docsEntries=[]` 同样成立 ⇒「检查没跑」与「检查通过」不可区分。判据源 = 该批 `plan/a3a6-redefine.md` §A-6③。
// 本测试只读本仓自身文件：不 import 外部包、不连网络、不读仓外路径。
//   例外：A-6③ 的正控夹具建在 `os.tmpdir()` 下（只写临时目录并即时清理，不读仓外既有路径）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

const DOC_REL = 'docs/integrations/comfyui-glue.md';
const DOC_EN_REL = 'docs/integrations/comfyui-glue.en.md';
const THIS_TEST = path.resolve(fileURLToPath(import.meta.url));
const TOKEN = 'comfyui-glue';

// 能力名集合（逐字，大小写敏感）── 【R-2 随 A2-1 删除】
//   【2026-11-09 · 批 `punky-gate-fix` · lane `e3-docs-unlink`】原常量 `EXPECTED_TOOLS`（4 名
//   `comfy_*`）唯一的使用者是 `A2-1`（「声明文档的工具名集合逐字等于这 4 名」）；A2-1 整例删除后
//   该常量**孤儿化** ⇒ 一并删除。**代码面守卫未削**：这 4 名由宿主/MCP 侧提供，本仓 `lib/` 内
//   `comfy_` 命中 = 0（见同文件 `A2-2` 的 R1 静态扫描）。

// R1：代码目录（文档与测试自身除外）
const CODE_DIRS = ['lib', 'test', 'scripts'];

function listFilesRecursive(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out; // 缺失根返回空集，由「根可达性」单独判红（不在此静默吞掉）
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name === '.git') continue;
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.isFile()) out.push(full);
    }
  };
  walk(dir);
  return out;
}

// ── A-6③「断言空集」修法：三件套（纯函数，真判据与正控共用同一实现）──────────────────────────
// ① 根可达性：逐根点名，**禁** `continue` 静默跳过（旧实现在缺根时直接跳过 ⇒ 缺根静默变绿）。
// ② 扫描面下限：**结构性**判据（每根 >0 + 总数 >0）。刻意**不**写死总数（如 `scanned >= 586`）——
//    仓内合法重构会移动文件，固定总数会假红；「每根 >0」已足以排除「根缺失 / 根为空」两类空扫。
// ③ 检测器正控：用**同一扫描函数**跑临时夹具，证明「检测器坏了」与「仓内确实干净」可区分。
function unreachableRoots(scanRoot) {
  return CODE_DIRS.filter((relDir) => {
    const abs = path.join(scanRoot, relDir);
    return !fs.existsSync(abs) || !fs.statSync(abs).isDirectory();
  });
}

/** 扫描 token 引用：逐根文件数 + 总扫描数 + 命中行（`selfPath` 为白名单：本守卫测试自身的断言字面量）。 */
function scanForToken(scanRoot, token, selfPath) {
  const perRoot = {};
  const offenders = [];
  let scanned = 0;
  for (const relDir of CODE_DIRS) {
    const files = listFilesRecursive(path.join(scanRoot, relDir));
    perRoot[relDir] = files.length;
    for (const file of files) {
      scanned += 1;
      if (selfPath && path.resolve(file) === selfPath) continue;
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, i) => {
        if (line.includes(token)) {
          offenders.push(`${path.relative(scanRoot, file)}:${i + 1}: ${line.trim()}`);
        }
      });
    }
  }
  return { perRoot, scanned, offenders };
}

/** 扫描面下限违例名集（返回名集而非布尔：违例可诊断，「为何红」不必再猜）。 */
function scanFloorViolations(perRoot, scanned) {
  const out = [];
  for (const relDir of CODE_DIRS) {
    if (!((perRoot[relDir] ?? 0) > 0)) out.push('ROOT_EMPTY:' + relDir);
  }
  if (!(scanned > 0)) out.push('SCAN_FLOOR:0');
  return out;
}

/** 临时夹具根：`CODE_DIRS` 三根齐备（可为空），按 `{相对路径: 内容}` 落文件。 */
function mkScanFixture(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'comfyui-glue-scan-'));
  for (const relDir of CODE_DIRS) fs.mkdirSync(path.join(dir, relDir), { recursive: true });
  for (const [rel, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, rel), body, 'utf8');
  return dir;
}

// 【R-2 移出 · 2026-11-09 · 批 `punky-gate-fix` · lane `e3-docs-unlink`】原用例
//   `A2-1 声明文档的工具名集合逐字等于 4 名（防文档漂移）`（§2.3-A `#4`，原 `:63-78`）**整例删除**。
//   判定对象 = `docs/integrations/comfyui-glue{,.en}.md` 的**正文工具名集合** = 文档内容一致性
//   （用户裁决：测试链只绑代码）。上批削弱评估（W-5）判「代码面另有承接」的结论复核后仍成立：
//   ① `lib/` 内 `comfy_` 命中 = 0（宿主/MCP 侧提供，本仓不注册）⇒ 代码面无同名漂移风险；
//   ② 本文件 `A2-2`（R1 零模块引用静态扫描）与 `A2-3`（`package.json.files` 不含 docs 条目）
//      两条**代码面/发行面**判据保留在链上。
//   守卫去向：**接受失守**（文档 ↔ 契约的 4 名同步），文档由项目内人工维护。

test('A2-2 punky 代码目录零 comfyui-glue 模块引用（R1 静态扫描）', () => {
  // ① 根可达性：逐根点名（缺根 ⇒ 红；旧实现 `if (!fs.existsSync(abs)) continue;` ⇒ 缺根静默变绿）
  const missing = unreachableRoots(root);
  assert.deepEqual(missing, [], '扫描根必须可达（逐根点名，禁静默跳过）：' + missing.join(','));

  const { perRoot, scanned, offenders } = scanForToken(root, TOKEN, THIS_TEST);

  // ② 扫描面下限：结构性（每根 >0 + 总数 >0）—— 空集不得因「没扫到」而通过
  const floors = scanFloorViolations(perRoot, scanned);
  assert.deepEqual(floors, [],
    '扫描面下限违例（空扫描根不得判绿）：' + floors.join(',')
    + '；实测 perRoot=' + JSON.stringify(perRoot) + ' scanned=' + String(scanned));

  // ③ 检测器正控（与真判据共用同一 `scanForToken` / 同一 token）
  //    正控 A：空扫描根（三根在场但无文件）⇒ 下限必红；同一根下 `offenders=[]` 正是旧判据的缺陷基线。
  const emptyRoot = mkScanFixture({});
  try {
    const s = scanForToken(emptyRoot, TOKEN, THIS_TEST);
    assert.deepEqual(
      scanFloorViolations(s.perRoot, s.scanned),
      ['ROOT_EMPTY:lib', 'ROOT_EMPTY:test', 'ROOT_EMPTY:scripts', 'SCAN_FLOOR:0'],
      '正控 A：空扫描根 ⇒ 下限守卫必红（旧判据此场景为 GREEN —— 缺陷即在此）',
    );
    assert.deepEqual(s.offenders, [], '正控 A：同一空根下 offenders=[]，故旧判据判绿 —— 与「真干净」不可区分');
  } finally {
    fs.rmSync(emptyRoot, { recursive: true, force: true });
  }
  //    正控 B：三根各有 1 个干净文件 + `lib/` 植入 1 条污染 ⇒ 检测器恰命中该 1 条（自证有牙）。
  const dirtyRoot = mkScanFixture({
    'lib/clean.js': 'export const a = 1;\n',
    'test/clean.test.js': 'const b = 2;\n',
    'scripts/clean.mjs': 'const c = 3;\n',
    'lib/dirty.js': 'import glue from "' + TOKEN + '";\n',
  });
  try {
    const s = scanForToken(dirtyRoot, TOKEN, THIS_TEST);
    assert.equal(s.offenders.length, 1,
      '正控 B：植入 1 条污染须恰命中 1 条（检测器有牙）；实测=' + JSON.stringify(s.offenders));
    assert.ok(s.offenders[0].includes('dirty.js'), '正控 B：命中的须是植入文件；实测=' + String(s.offenders[0]));
    assert.deepEqual(scanFloorViolations(s.perRoot, s.scanned), [], '正控 B：陪跑的扫描面下限须为绿（命中不因缺根）');
  } finally {
    fs.rmSync(dirtyRoot, { recursive: true, force: true });
  }

  // ④ 真判据
  assert.deepEqual(
    offenders,
    [],
    `lib/ test/ scripts/ 内不得出现 comfyui-glue 引用（R1 零模块引用）：\n${offenders.join('\n')}`,
  );
});

// 【判据更新 · 留痕】原断言编码 **P-3 发布白名单**（「`docs/integrations/comfyui-glue{,.en}.md` 必须出现在
//   `package.json.files`」）。该裁定已被 **Q-10@closeout 覆盖**（批 `punky-closeout-20261023`，2026-10-23：
//   22 条 `docs/*` 全移出 `files`）⇒ 方向**反转**：不再要求「必须含」，而是要求「必须不含」。
//   注意两面都要有才是完整判据：docs 文件**仍在仓内**，只是**不随包发布**（`files` 白名单形态）。
//   ⚠ 【R-2 · 2026-11-09】原此处写「A2-1 已断言在场」作「仓内面」的旁证 —— A2-1 已按 R-2 删除
//   （它判的是文档内容），故本句改为「仓内面不再由测试断言」（`docs/**` 按 `.gitignore` 不入库，
//   断言其内容只会造假绿）。本条判「发布面」，始终是 `package.json` 的**代码面**事实。

/** A2-3 下限违例名集：`files` 非空 ∧ 至少 1 条在盘上（禁虚集）∧ 仍不含 `docs/` 前缀。 */
function filesLowerBoundViolations(files) {
  const out = [];
  const list = Array.isArray(files) ? files : [];
  for (const rel of list) {
    if (typeof rel === 'string' && rel.startsWith('docs/')) out.push('DOCS_IN_FILES:' + rel);
  }
  if (list.length === 0) out.push('FILES_EMPTY(不含docs恒真)');
  if (!list.some((rel) => typeof rel === 'string' && fs.existsSync(path.join(root, rel)))) {
    out.push('FILES_VIRTUAL(无一条在盘上)');
  }
  return out;
}

test('A2-3 package.json.files 不含任何 docs 条目（Q-10@closeout：22 条 docs 全出包）', () => {
  assert.ok(Array.isArray(pkg.files), 'package.json.files 必须是数组（逐文件白名单形态）');
  // 下限（同 A-6③ 的形态）：白名单**退化**的两类（空集 / 虚集）会让「不含 docs」恒真 ⇒ 逐条判。
  const floors = filesLowerBoundViolations(pkg.files);
  assert.deepEqual(floors, [],
    'files 白名单不得退化（空集 / 虚集 / 含 docs 三类必红）：' + floors.join(',')
    + '；实测 files=' + JSON.stringify(pkg.files));
  // 逐条点名这两条（本文件被测的集成文档）：它们是 Q-10 的实例，不是泛泛的「docs 前缀」污染。
  for (const rel of [DOC_REL, DOC_EN_REL]) {
    assert.equal(
      pkg.files.includes(rel),
      false,
      `package.json.files 不得再含 ${rel}（Q-10@closeout 已移出；机制 = files 白名单，不是 .gitignore）`,
    );
  }
  // 正控（同一 `filesLowerBoundViolations`；读数逐字可预期 —— 证明下限对三类退化都有牙）
  const controlCases = [
    [[], ['FILES_EMPTY(不含docs恒真)', 'FILES_VIRTUAL(无一条在盘上)']],
    [['nonexistent/path.js'], ['FILES_VIRTUAL(无一条在盘上)']],
    [['lib', DOC_REL], ['DOCS_IN_FILES:' + DOC_REL]],
  ];
  for (const [input, expected] of controlCases) {
    assert.deepEqual(filesLowerBoundViolations(input), expected,
      'A2-3 下限正控：' + JSON.stringify(input) + ' ⇒ ' + JSON.stringify(expected));
  }
});
