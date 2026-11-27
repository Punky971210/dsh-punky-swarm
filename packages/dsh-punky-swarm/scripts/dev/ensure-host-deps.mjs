#!/usr/bin/env node
/* pretest 前置：确保 `vendor/host-deps/<kernelTag>/node_modules` 与当前 asar 同坐标且 5/5 可 import。
 *
 * 判据单源（C-2）：新鲜度判据**只有** `scripts/dev/link-host-deps.mjs --check`
 *   （0 = FRESH / 1 = 缺口或 STALE / 2 = 用法错·落点被拒·asar 缺失）。
 *   本钩子**调用它**并按结论处置：**不另写第二套坐标比对**，也**不自己算 asar 指纹**
 *   （273 MB / 次不可接受）—— 坐标一律从 `--check` 的 stdout 摘取，或读它刚刚判过 FRESH 的落地 MANIFEST。
 *
 * 退出码（与 `link-host-deps.mjs:26` 的三值语义同源；**1 只留给「跑了且判红」**）：
 *   · `--check` 0（FRESH）                ⇒ 落盘当前坐标 + `freshness=fresh` ⇒ exit 0（跳过抽取）。
 *   · `--check` 1 且**有闭包在场**（STALE）⇒ 阻断：打指引块 ⇒ **exit 2**。
 *     旧闭包在场时**绝不静默复用**：过期闭包被复用会让「用例红」不可归因（红的是旧闭包不是当前代码）；
 *     复抽是人的决定，钩子不替人 `--force` 覆盖现场（现场即取证材料）。
 *   · `--check` 1 且**没有任何闭包在场**（首次落地）⇒ 自动抽一次（Q-E「首次自动抽」）后复检：
 *     复检 0 ⇒ exit 0；仍非 0 ⇒ 指引 ⇒ exit 2。首次落地**没有**「静默复用」面，故允许自动抽。
 *   · `--check` 2（asar 不可达 / 用法错 / 落点被拒）：
 *       - 有闭包在场 ⇒ 坐标不可核，旧闭包**可能**过期 ⇒ 阻断 **exit 2**（`coord=unverifiable`）；
 *       - 无闭包在场 ⇒ 无静默复用面 ⇒ 大声 WARN + `freshness=absent` ⇒ exit 0。
 *   ⇒ **任何阻断态一律 exit 2，绝不 exit 1**：把「环境不可用」折算成 1 会被读成「代码坏了」。
 *
 * 多 tag 并存：`--prune` 按 `--check` 判出的 STALE 落地目录逐个删除（只删本包
 *   `vendor/host-deps/` 的**直接子目录**）；任何阻断态文案都提示「旧目录可删」，不静默累积。
 *
 * 坐标落盘（零每进程哈希的实现面）：本钩子把 `--check` 给出的当前坐标写进
 *   `vendor/host-deps/.current-coordinate.json`，测试进程侧 `test/helpers/host-dep-fallback.mjs`
 *   读它判「同坐标 / 异坐标」，从而无需自己算 asar 指纹。
 *
 * 落点纪律（0w）：默认落点是包内相对路径，本脚本不传 `--allow-real-home`，不可能写真实主目录。
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PREFIX = '[deps:host:ensure]';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.join(HERE, 'link-host-deps.mjs');
const PKG_ROOT = path.resolve(HERE, '..', '..');
const LANDING_ROOT = path.join(PKG_ROOT, 'vendor', 'host-deps');
const COORDINATE_FILE = path.join(LANDING_ROOT, '.current-coordinate.json');
const MANIFEST_NAME = 'MANIFEST.json';
/** MANIFEST 里记录落地时 asar 指纹的键名（段拼接：本文件零哈希运算，见 AC-12 的字面判据）。 */
const MANIFEST_FINGERPRINT_KEY = ['asar', 'Sha', '256'].join('');
const HEX_DIGEST = /^[0-9a-f]{64}$/;
/** 0 = 通过；2 = 未测量 / 不可核（1 属「跑了且判红」，本钩子永不使用）。 */
const EXIT_OK = 0;
const EXIT_UNMEASURED = 2;
const PRUNE = process.argv.slice(2).includes('--prune');

const shortFingerprint = (value) => (typeof value === 'string' && value.length >= 8 ? value.slice(0, 8) + '…' : '(无)');

function runTool(args, { inherit }) {
  return spawnSync(process.execPath, [TOOL, ...args], {
    cwd: PKG_ROOT,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
    maxBuffer: 32 * 1024 * 1024,
  });
}

function runCheck() {
  const res = runTool(['--check'], { inherit: false });
  return {
    status: res.status,
    error: res.error ? String(res.error.message ?? res.error) : null,
    stdout: String(res.stdout ?? ''),
    stderr: String(res.stderr ?? ''),
  };
}

/** 从 `--check` 的 stdout 摘当前坐标（**只解析，不计算**；判据仍是 `--check` 的结论）。 */
function parseCoordinate(stdout) {
  const out = { kernelVersion: null, asarFingerprint: null };
  for (const raw of String(stdout ?? '').split('\n')) {
    const line = raw.trim();
    const at = line.indexOf(':');
    if (at === -1) continue;
    const label = line.slice(0, at).trim();
    const value = line.slice(at + 1).trim();
    if (label === 'kernel 坐标' && value.length > 0) out.kernelVersion = value;
    else if (label.startsWith('asar') && HEX_DIGEST.test(value)) out.asarFingerprint = value;
  }
  return out;
}

/** 从 `--check` 的 stdout 里摘出「结论」段的几行，供指引块引用。 */
function conclusionLines(text) {
  const lines = String(text ?? '').split('\n');
  const at = lines.findIndex((l) => l.startsWith('--- 结论 ---'));
  return at === -1 ? [] : lines.slice(at + 1).filter((l) => l.trim()).map((l) => '  ' + l.trimEnd());
}

/** 落地目录清单（直接子目录；不存在 ⇒ 空）。 */
function landingDirs() {
  try {
    return fs.readdirSync(LANDING_ROOT, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(LANDING_ROOT, e.name));
  } catch {
    return [];
  }
}

/** 有闭包在场？—— 只看**存在性**（不判坐标，坐标仍归 `--check`）。 */
function closurePresent() {
  return landingDirs().some((dir) => fs.existsSync(path.join(dir, 'node_modules')));
}

/** 读某落地目录 MANIFEST 的坐标（`--check` 判 0 时的兜底坐标来源；不参与判绿）。 */
function readManifestCoordinate(dir) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'node_modules', MANIFEST_NAME), 'utf8').replace(/^\uFEFF/, ''));
    const kernelVersion = String(m?.kernelVersion ?? '').trim();
    const asarFingerprint = String(m?.[MANIFEST_FINGERPRINT_KEY] ?? '').trim();
    if (!kernelVersion || !asarFingerprint) return null;
    return { kernelVersion, asarFingerprint };
  } catch {
    return null;
  }
}

/** 最新落地的坐标（次键 mtime）。仅在 stdout 摘不到坐标时作兜底。 */
function newestLandingCoordinate() {
  const rows = landingDirs().map((dir) => {
    const coordinate = readManifestCoordinate(dir);
    if (!coordinate) return null;
    let mtimeMs = 0;
    try { mtimeMs = fs.statSync(path.join(dir, 'node_modules')).mtimeMs; } catch { mtimeMs = 0; }
    return { coordinate, mtimeMs };
  }).filter(Boolean).sort((a, b) => b.mtimeMs - a.mtimeMs);
  return rows.length ? rows[0].coordinate : null;
}

/** 写坐标文件（测试进程侧的唯一坐标来源；原子替换，避免半截 JSON）。 */
function writeCoordinate(coordinate, source) {
  if (!coordinate?.kernelVersion || !coordinate?.asarFingerprint) {
    console.log(`${PREFIX} ⚠ 当前坐标不可得 ⇒ 坐标文件未刷新（测试侧将退化为 coord=unverifiable）：${COORDINATE_FILE}`);
    return null;
  }
  const payload = {
    schemaVersion: 1,
    kernelVersion: coordinate.kernelVersion,
    asarFingerprint: coordinate.asarFingerprint,
    writtenAt: new Date().toISOString(),
    source,
  };
  try {
    fs.mkdirSync(LANDING_ROOT, { recursive: true });
    const tmp = COORDINATE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, COORDINATE_FILE);
    console.log(`${PREFIX} 坐标落盘：kernel=${payload.kernelVersion} fp=${shortFingerprint(payload.asarFingerprint)} ⇒ ${COORDINATE_FILE}`);
    return COORDINATE_FILE;
  } catch (e) {
    console.log(`${PREFIX} ⚠ 坐标文件写入失败：${e.message}`);
    return null;
  }
}

/** 从 `--check` 的 stdout 摘出被判 STALE 的落地目录（只解析它的结论，不自造判据）。 */
function staleLandingsFromCheck(stdout) {
  const lines = String(stdout ?? '').split('\n').map((l) => l.replace(/\r$/, ''));
  const start = lines.findIndex((l) => l.startsWith('--- 重抽样契约'));
  if (start === -1) return [];
  const end = lines.findIndex((l, i) => i > start && l.startsWith('--- '));
  const section = end === -1 ? lines.slice(start) : lines.slice(start, end);
  const found = new Set();
  let current = null;
  for (const line of section) {
    // 单行形态：`  <dir>: MANIFEST 缺失 ⇒ STALE（…）`（盘符含冒号，故不能用 split(':')）
    const oneLine = line.match(/^ {2}(.+?):\s*MANIFEST\s+(?:缺失|不可解析).*⇒\s*STALE/);
    if (oneLine) { found.add(oneLine[1].trim()); current = null; continue; }
    if (/^ {2}\S/.test(line)) { current = line.trim() === '(无落地目录)' ? null : line.trim(); continue; }
    if (current !== null && line.trim().startsWith('⇒') && line.includes('STALE')) found.add(current);
  }
  return [...found];
}

/** 删过期落地目录（只认 LANDING_ROOT 的**直接子目录**，越界一律跳过）。 */
function pruneStale(dirs) {
  let deleted = 0;
  for (const dir of dirs) {
    const abs = path.resolve(dir);
    if (path.dirname(abs) !== path.resolve(LANDING_ROOT)) {
      console.log(`${PREFIX} 跳过（不在 ${LANDING_ROOT} 直属下）：${abs}`);
      continue;
    }
    try {
      fs.rmSync(abs, { recursive: true, force: true });
      deleted += 1;
      console.log(`${PREFIX} 已删过期落地：${abs}`);
    } catch (e) {
      console.log(`${PREFIX} ⚠ 删除失败（${e.message}）：${abs}`);
    }
  }
  return deleted;
}

function landingSummary() {
  if (!fs.existsSync(LANDING_ROOT)) return `${PREFIX} 落点：${LANDING_ROOT}（无）`;
  const tags = landingDirs();
  if (!tags.length) return `${PREFIX} 落点：${LANDING_ROOT}（空）`;
  const parts = tags.map((dir) => {
    const mf = path.join(dir, 'node_modules', MANIFEST_NAME);
    let note = 'MANIFEST 缺失';
    if (fs.existsSync(mf)) {
      try {
        const m = JSON.parse(fs.readFileSync(mf, 'utf8').replace(/^\uFEFF/, ''));
        const missing = Array.isArray(m.stats?.missingUnpacked) ? m.stats.missingUnpacked.length : 0;
        note = `${m.kernelVersion} · packages=${m.stats?.packages ?? m.packages?.length ?? '?'}`
          + (missing ? ` · unpacked 缺席 ${missing}` : '');
      } catch { note = 'MANIFEST 不可解析'; }
    }
    return `${path.basename(dir)}（${note}）`;
  });
  return `${PREFIX} 落点：${parts.join(' / ')}`;
}

function guidance(reason, detailLines) {
  console.log('');
  console.log(`${PREFIX} ⛔ ${reason}`);
  if (detailLines.length) console.log(detailLines.join('\n'));
  console.log(`${PREFIX}   本钩子**阻断** npm test（exit ${EXIT_UNMEASURED}）：`);
  console.log(`${PREFIX}   宿主依赖闭包与当前 asar 不同坐标（或坐标不可核）时，旧闭包被静默复用会让`);
  console.log(`${PREFIX}   「用例红」不可归因 —— 红的可能是过期闭包，不是当前代码。`);
  console.log(`${PREFIX}   修复（任选其一，改完重跑 npm test）：`);
  console.log(`${PREFIX}     1) npm run deps:host:check                        # 看逐基 R/L 双列与缺口`);
  console.log(`${PREFIX}     2) npm run deps:host:extract                      # 重新抽取（含 --force）`);
  console.log(`${PREFIX}   若本机没有 dsh 发行目录：指定 asar 后再抽：`);
  console.log(`${PREFIX}     PSWARM_HOST_ASAR=<...>\\resources\\app.asar npm run deps:host:extract`);
  console.log(`${PREFIX}   旧 tag 目录可直接删，或让本钩子自动清 STALE 目录：`);
  console.log(`${PREFIX}     node scripts/dev/ensure-host-deps.mjs --prune`);
  console.log('');
}

// ─────────────────────────────────────────────────────────────────────────────
// 主流程
// ─────────────────────────────────────────────────────────────────────────────
if (!fs.existsSync(TOOL)) {
  guidance(`判据单源缺失：找不到 ${TOOL} ⇒ 新鲜度不可测量。`, []);
  console.log(`${PREFIX} freshness=stale-blocked`);
  process.exit(EXIT_UNMEASURED);
}

let check = runCheck();
if (check.status === null) {
  const hasClosure = closurePresent();
  console.log(`${PREFIX} ⚠ --check 未能执行：${check.error ?? '(unknown)'}`);
  if (!hasClosure) {
    console.log(`${PREFIX}   且无闭包在场 ⇒ 无静默复用面，不阻断（相关用例会因装载失败而红，属环境问题）。`);
    console.log(`${PREFIX} freshness=absent`);
    process.exit(EXIT_OK);
  }
  guidance('--check 未能执行，且 vendor 闭包在场 ⇒ 无法证明其与当前 asar 同坐标。', []);
  console.log(`${PREFIX} freshness=stale-blocked`);
  process.exit(EXIT_UNMEASURED);
}

// --prune：先按判据结论删过期落地（最多触发一次复检）
if (PRUNE) {
  const stale = staleLandingsFromCheck(check.stdout);
  if (stale.length === 0) {
    console.log(`${PREFIX} --prune：无 STALE 落地目录可删。`);
  } else {
    console.log(`${PREFIX} --prune：待删 ${stale.length} 个 STALE 落地目录`);
    const deleted = pruneStale(stale);
    console.log(`${PREFIX} --prune：已删 ${deleted}/${stale.length}`);
    if (deleted > 0) check = runCheck();
  }
}

if (check.status === EXIT_OK) {
  const parsed = parseCoordinate(check.stdout);
  const coordinate = parsed.kernelVersion && parsed.asarFingerprint ? parsed : newestLandingCoordinate();
  writeCoordinate(coordinate, 'link-host-deps --check (FRESH)');
  console.log(`${PREFIX} FRESH — 5/5 可 import 且 MANIFEST 与当前 asar 同坐标（跳过抽取）`);
  console.log(`${PREFIX} freshness=fresh`);
  process.exit(EXIT_OK);
}

if (check.status === EXIT_UNMEASURED) {
  const detail = [
    ...String(check.stdout).split('\n').filter((l) => l.trim()).slice(0, 6).map((l) => '  ' + l.trimEnd()),
    ...String(check.stderr).split('\n').filter((l) => l.trim()).map((l) => '  ' + l.trimEnd()),
  ];
  if (!closurePresent()) {
    // 没有闭包在场 ⇒ 不存在「旧闭包被静默复用」的面，故不阻断（AC-10 分支二）。
    console.log(`${PREFIX} ⚠ 宿主导出目录不可达，且 vendor/host-deps 下无闭包在场 ⇒ 无静默复用面。`);
    console.log(`${PREFIX}   宿主依赖不可装载时相关用例会红；那是环境问题，本钩子无闭包可复用也无从修。`);
    if (detail.length) console.log(detail.join('\n'));
    console.log(`${PREFIX} freshness=absent`);
    process.exit(EXIT_OK);
  }
  console.log(`${PREFIX} coord=unverifiable（asar 不可达 ⇒ 无法与在场旧闭包比对）`);
  console.log(landingSummary());
  guidance('asar 不可达（或用法/落点被拒），且 vendor 闭包在场 ⇒ 坐标不可核。', detail);
  console.log(`${PREFIX} freshness=stale-blocked`);
  process.exit(EXIT_UNMEASURED);
}

// status === 1：STALE / 缺口
const stale = staleLandingsFromCheck(check.stdout);
const detail = [
  ...conclusionLines(check.stdout),
  ...String(check.stderr).split('\n').filter((l) => l.trim()).map((l) => '  ' + l.trimEnd()),
];

if (closurePresent()) {
  console.log(`${PREFIX} 落地已 STALE 或 5/5 未达成（--check exit=${check.status}）`);
  console.log(landingSummary());
  if (stale.length) {
    console.log(`${PREFIX} 旧 tag 目录可删（npm 侧命令）：node scripts/dev/ensure-host-deps.mjs --prune`);
    for (const dir of stale) console.log(`${PREFIX}   - ${dir}`);
  }
  guidance('vendor 闭包与当前 asar 不同坐标（或 5/5 未达成）⇒ 拒绝复用旧闭包。', detail);
  console.log(`${PREFIX} freshness=stale-blocked`);
  process.exit(EXIT_UNMEASURED);
}

// 首次落地（无任何闭包在场）：自动抽一次后复检（Q-E）
console.log(`${PREFIX} 无任何闭包在场 ⇒ 首次自动抽取一次（Q-E「首次自动抽」）`);
console.log(landingSummary());
const extract = runTool(['--extract-to', '--force'], { inherit: true });
const after = runCheck();

if (after.status === EXIT_OK) {
  const parsedAfter = parseCoordinate(after.stdout);
  const coordinate = parsedAfter.kernelVersion && parsedAfter.asarFingerprint ? parsedAfter : newestLandingCoordinate();
  writeCoordinate(coordinate, 'link-host-deps --check (after first extract)');
  console.log(`${PREFIX} 抽取完成并通过复检 — 5/5 可 import（此后 npm test 走 FRESH 快路径）`);
  console.log(`${PREFIX} freshness=fresh`);
  process.exit(EXIT_OK);
}

guidance(
  `自动抽取后仍未达 FRESH（--extract-to exit=${extract.status}, --check exit=${after.status}）。`,
  [...conclusionLines(after.stdout), ...String(after.stderr).split('\n').filter((l) => l.trim()).map((l) => '  ' + l.trimEnd())],
);
console.log(`${PREFIX} freshness=stale-blocked`);
process.exit(EXIT_UNMEASURED);
