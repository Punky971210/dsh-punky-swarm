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

// 记忆载体残留守卫（批次 punky-dm-engine-20261123 · lane e1-impl · GF-1）
//
// 定位：把 `skills/software-team/references/engineering/memory-tool-mapping.md` 规则 1 的
//   **可验证口径**机械化 —— 「扫描面内除白名单外 0 命中」，并让「扫了没查出来」与「压根没扫」
//   在读数上可区分（前者 PASS，后者 UNKNOWN）。白名单口径不新造；逐字采用该映射表规则 1 的三类放行。
//
// 三态（**exit 码是契约**，与 `scripts/speclang-validate.mjs` / `scripts/evidence-guard.mjs` 的既有 2 档同构）：
//   0 = PASS       扫描面内的命中**全部落白名单**（= 期望读数成立）
//   1 = VIOLATION  存在非白名单命中，stdout 逐条给 `file:line: <词>`
//   2 = UNKNOWN    **无法判定**：扫描面根缺失 / 扫描到 0 个文件 / 读文件抛 EACCES·EBUSY / 文件字节非法 UTF-8
//                  stderr 明写 UNKNOWN。2 表示**未取证**，禁折算成 0 或 1 的任何一种结论。
//
// 用法：
//   node scripts/check-memory-caliber.mjs               # 在本包根（本文件上一级）扫描
//   node scripts/check-memory-caliber.mjs --root=<dir>  # 换扫描根（诊断 / --selftest 夹具用；扫描面四项不变）
//   node scripts/check-memory-caliber.mjs --selftest    # 三例自证：人造违规 ⇒ 1、全白名单 ⇒ 0、空扫描面 ⇒ 2
//   node scripts/check-memory-caliber.mjs -h | --help   # 打印用法，exit 0（零扫描）
//
// 禁项：禁 `shell: true`；禁把 2 改写成 0 保绿（`package.json` 的 test 是 && 链，2 即整链失败）；
//   禁把白名单扩成整目录放行（扩面 ⇒ `--selftest` 的人造违规反例会失去杀伤力而判红）。
//
// 自指陷阱（显式排除）：本文件在 `scripts/**`，**不在**四项扫描面内 ⇒ 本文件里出现的违禁词字面量不自伤。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const GUARD_TAG = '[memory-caliber]';
const SELF = fileURLToPath(import.meta.url);
const PKG_ROOT = path.resolve(path.dirname(SELF), '..');

// ── 扫描面（恰四项；缺一即缩面 ⇒ 判 UNKNOWN，不静默少扫） ────────────────────
const SCAN_SURFACE = Object.freeze(['skills', 'presets', 'cordis.patch.yml', 'lib']);
// 采集时跳过的目录（依赖树 / git 元数据，不属语料面）
const SKIP_DIRS = new Set(['node_modules', '.git']);
// ── 违禁词面（恰三项；字面子串匹配、区分大小写） ─────────────────────────────
const LEGACY_TOKENS = Object.freeze(['dsh-mneme', 'memory_save', 'memory_search']);
// ── 白名单 A（文件级）：映射表全文放行 —— 它必须提及旧工具名才成立 ─────────────
const WHITELIST_FILES = Object.freeze(['skills/software-team/references/engineering/memory-tool-mapping.md']);
// ── 白名单 B（行 / 注释块级）：带标注的历史句放行；现役表述必落违规 ─────────────
const ANNOTATION_WORDS = Object.freeze(['已退役', '已弃用', '已失效', '旧行为']);

const PASS = 'PASS';
const VIOLATION = 'VIOLATION';
const UNKNOWN = 'UNKNOWN';

const USAGE = `记忆载体残留守卫（扫描面内除白名单外 0 命中）

用法：
  node scripts/check-memory-caliber.mjs               在本包根扫描（本文件上一级）
  node scripts/check-memory-caliber.mjs --root=<dir>  换扫描根（诊断 / --selftest 夹具用）
  node scripts/check-memory-caliber.mjs --selftest    三例自证：1 / 0 / 2 各自命中
  node scripts/check-memory-caliber.mjs -h | --help   打印本用法，exit 0

扫描面（恰四项）：${SCAN_SURFACE.join('、')}
违禁词（字面、区分大小写）：${LEGACY_TOKENS.join('、')}
白名单 A（文件级）：${WHITELIST_FILES.join('、')}
白名单 B（行/块级）：命中行本身、或命中行所在连续同前缀注释块内，含 ${ANNOTATION_WORDS.join(' / ')} 之一

退出码：
  0 = PASS（命中全部落白名单）
  1 = VIOLATION（非白名单命中，stdout 逐条 file:line: 词）
  2 = UNKNOWN（根缺失 / 扫到 0 文件 / 读不动 EACCES·EBUSY / 非法 UTF-8）—— 未取证，禁折算成任何结论
`;

/**
 * 注释前缀识别：**按文件扩展名分派**，不跨语言猜（2026-11-23 对抗镜 S-3 修正）。
 *   为什么必须分派：`#` 在 .yml 里是注释，在 **.md 里是标题**；`*` 在 .js 里是块注释续行，
 *   在 **.md 里是项目符号**。旧实现不区分扩展名 ⇒ markdown 标题/项目符号会被当成「注释块」，
 *   使相邻含标注词的标题把**现役表述**一并放行（fail-open，探针 B1/B2 曾 exit 0）。
 * 同 kind ＋ 同缩进宽度 ⇒ 同前缀（换行或非注释行即断块）。
 */
const COMMENT_PREFIXES = Object.freeze([
  { kind: 'slash', re: /^(\s*)\/\//, exts: ['.js', '.mjs', '.cjs', '.ts', '.tsx'] },
  { kind: 'star', re: /^(\s*)\*/, exts: ['.js', '.mjs', '.cjs', '.ts', '.tsx'] },
  { kind: 'hash', re: /^(\s*)#/, exts: ['.yml', '.yaml', '.sh', '.py', '.conf', '.ini', '.toml'] },
  { kind: 'html', re: /^(\s*)<!--/, exts: ['.md', '.html', '.htm', '.vue'] },
  { kind: 'dash', re: /^(\s*)--/, exts: ['.sql', '.lua'] },
]);

function extOfFile(file) {
  const base = String(file ?? '');
  const dot = base.lastIndexOf('.');
  return dot < 0 ? '' : base.slice(dot).toLowerCase();
}

function commentKeyOf(line, ext = '') {
  if (line.trim() === '') return null;
  for (const c of COMMENT_PREFIXES) {
    if (!c.exts.includes(ext)) continue;
    const m = c.re.exec(line);
    if (m) return c.kind + '@' + m[1].length;
  }
  return null;
}

function hasAnnotation(text) {
  return ANNOTATION_WORDS.some((w) => text.includes(w));
}

/** 行所在**连续同前缀注释块**的文本（含本行；遇空行 / 非注释行 / 别的注释前缀即断块）。 */
function commentBlockTextOf(lines, index, ext = '') {
  const key = commentKeyOf(lines[index], ext);
  if (key === null) return lines[index];
  let start = index;
  while (start - 1 >= 0 && commentKeyOf(lines[start - 1], ext) === key) start -= 1;
  let end = index;
  while (end + 1 < lines.length && commentKeyOf(lines[end + 1], ext) === key) end += 1;
  return lines.slice(start, end + 1).join('\n');
}

function toRelPosix(root, abs) {
  return path.relative(root, abs).split(path.sep).join('/');
}

/** 递归采集：文件 → 单件；目录 → 深度优先（跳 SKIP_DIRS）。读不动即抛（由调用方折成 UNKNOWN）。 */
function walkInto(abs, out) {
  const entries = fs.readdirSync(abs, { withFileTypes: true });
  for (const ent of entries) {
    const child = path.join(abs, ent.name);
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      walkInto(child, out);
      continue;
    }
    if (ent.isFile()) out.push(child);
  }
}

/**
 * 扫描一个根：返回 CaliberVerdict。
 * @returns {{state:'PASS'|'VIOLATION'|'UNKNOWN', root:string, scannedFileCount:number,
 *   hits:Array<{file:string,line:number,token:string}>, whitelisted:number,
 *   whitelistedByFile:number, whitelistedByBlock:number, issues:string[]}}
 */
export function scanSurface(root) {
  const verdict = {
    state: PASS,
    root,
    scannedFileCount: 0,
    hits: [],
    whitelisted: 0,
    whitelistedByFile: 0,
    whitelistedByBlock: 0,
    issues: [],
  };

  const files = [];
  const missing = [];
  try {
    for (const entry of SCAN_SURFACE) {
      const abs = path.join(root, entry);
      let stat = null;
      try {
        stat = fs.statSync(abs);
      } catch (error) {
        if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
          missing.push(entry);
          continue;
        }
        throw error;
      }
      if (stat.isFile()) files.push(abs);
      else if (stat.isDirectory()) walkInto(abs, files);
    }
  } catch (error) {
    verdict.issues.push('扫描面枚举失败：' + String(error?.message ?? error));
    verdict.state = UNKNOWN;
    return verdict;
  }

  if (missing.length > 0) {
    verdict.issues.push('扫描面根缺失（缩面即未取证）：' + missing.join('、'));
    verdict.state = UNKNOWN;
    return verdict;
  }

  files.sort();
  verdict.scannedFileCount = files.length;
  if (files.length === 0) {
    verdict.issues.push('扫描面内文件数 == 0（没有可扫的文件 ≠ 扫过之后干净）');
    verdict.state = UNKNOWN;
    return verdict;
  }

  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (const abs of files) {
    const rel = toRelPosix(root, abs);
    let text;
    try {
      text = decoder.decode(fs.readFileSync(abs));
    } catch (error) {
      const code = error?.code ?? null;
      // 解码失败与读失败（EACCES / EBUSY …）一律折成 UNKNOWN：取证中断不是结论。
      // Node 22 的解码失败带 code = ERR_ENCODING_INVALID_ENCODED_DATA（非无 errno），故按前缀判定。
      const isEncoding = typeof code === 'string' && code.startsWith('ERR_ENCODING');
      verdict.issues.push((isEncoding ? '字节非法 UTF-8' : (code ? '读文件失败 ' + code : '未知失败')) + '：' + rel);
      verdict.state = UNKNOWN;
      continue;
    }
    if (WHITELIST_FILES.includes(rel)) {
      // 白名单 A：文件级全文放行（仍计入文件数，便于判「扫了没查出来」）
      const lines = text.split(/\r\n|\n|\r/);
      for (let i = 0; i < lines.length; i += 1) {
        for (const token of LEGACY_TOKENS) {
          if (lines[i].includes(token)) verdict.whitelistedByFile += 1;
        }
      }
      continue;
    }
    const lines = text.split(/\r\n|\n|\r/);
    const ext = extOfFile(rel);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      for (const token of LEGACY_TOKENS) {
        if (!line.includes(token)) continue;
        if (hasAnnotation(line) || hasAnnotation(commentBlockTextOf(lines, i, ext))) {
          verdict.whitelistedByBlock += 1;
          continue;
        }
        verdict.hits.push({ file: rel, line: i + 1, token });
      }
    }
  }

  verdict.whitelisted = verdict.whitelistedByFile + verdict.whitelistedByBlock;
  if (verdict.state === UNKNOWN) return verdict; // UNKNOWN 优先：取证中断不得降级成部分通过
  verdict.state = verdict.hits.length > 0 ? VIOLATION : PASS;
  return verdict;
}

/** 三态 → 退出码（单一判定点）。 */
export function exitCodeOf(verdict) {
  if (verdict.state === UNKNOWN) return 2;
  if (verdict.state === VIOLATION) return 1;
  return 0;
}

function renderVerdict(verdict) {
  const lines = [];
  lines.push(GUARD_TAG + ' 扫描面 = ' + SCAN_SURFACE.join(' | ') + '（根 = ' + verdict.root + '）');
  lines.push(GUARD_TAG + ' 文件数 = ' + verdict.scannedFileCount
    + ' ｜ 白名单命中 = ' + verdict.whitelisted
    + '（文件级 ' + verdict.whitelistedByFile + ' / 行或注释块级 ' + verdict.whitelistedByBlock + '）');
  if (verdict.state === VIOLATION) {
    for (const hit of verdict.hits) lines.push(hit.file + ':' + hit.line + ': ' + hit.token);
  }
  if (verdict.state === UNKNOWN) {
    for (const issue of verdict.issues) lines.push(GUARD_TAG + '   原因：' + issue);
  }
  lines.push(GUARD_TAG + ' 结论：' + verdict.state + '（exit=' + exitCodeOf(verdict) + '）');
  return lines.join('\n');
}

function report(verdict) {
  const rendered = renderVerdict(verdict);
  if (verdict.state === UNKNOWN) {
    process.stderr.write(rendered + '\n');
    process.stderr.write(GUARD_TAG + ' UNKNOWN = 未取证：不得据此判「合规」，也不得判「违规」。\n');
    return;
  }
  process.stdout.write(rendered + '\n');
}

// ── --selftest：三例自证（走到真实 CLI 路径，不是内部函数自证） ────────────────

const SELFTEST_MARKER = {
  violation: 'memory_save',
  whitelist: '旧行为',
};

function seedViolationFixture(root) {
  fs.mkdirSync(path.join(root, 'skills'), { recursive: true });
  fs.mkdirSync(path.join(root, 'presets'), { recursive: true });
  fs.mkdirSync(path.join(root, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(root, 'cordis.patch.yml'), 'plugins: []\n', 'utf8');
  // 现役表述（无任何标注）⇒ 必落违规
  fs.writeFileSync(path.join(root, 'skills', 'live-doc.md'), '> 结论写入走 memory_save，检索走 memory_search\n', 'utf8');
  fs.writeFileSync(path.join(root, 'presets', 'live-doc.yml'), 'note: dsh-mneme 仍是现役载体\n', 'utf8');
  fs.writeFileSync(path.join(root, 'lib', 'live-doc.js'), '// 现役调用 memory_search\nconst x = 1;\n', 'utf8');
}

function seedWhitelistFixture(root) {
  fs.mkdirSync(path.join(root, 'skills', 'software-team', 'references', 'engineering'), { recursive: true });
  fs.mkdirSync(path.join(root, 'presets'), { recursive: true });
  fs.mkdirSync(path.join(root, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(root, 'cordis.patch.yml'), 'plugins: []\n', 'utf8');
  // 白名单 A：映射表全文（提及旧工具名是它的职责）
  fs.writeFileSync(
    path.join(root, 'skills', 'software-team', 'references', 'engineering', 'memory-tool-mapping.md'),
    '# 映射表\n\n| 旧 | 现 |\n|---|---|\n| `memory_save` | remember |\n| `memory_search` | search |\n',
    'utf8',
  );
  // 白名单 B · 行级（同行含标注）
  fs.writeFileSync(path.join(root, 'skills', 'history.md'), '> `dsh-mneme` 已退役，载体为 OpenViking。\n', 'utf8');
  fs.writeFileSync(path.join(root, 'presets', 'history.yml'), '# memory_save 已失效，改用 remember\nnote: x\n', 'utf8');
  // 白名单 B · 注释块级（标注在相邻同前缀注释行，**不在**命中行本行）
  fs.writeFileSync(
    path.join(root, 'lib', 'history.js'),
    'export const a = 1;\nfunction f() {\n  // 旧行为（本批停用）\n  // 把 memory_search 从成员面剜掉\n  return 0;\n}\n',
    'utf8',
  );
}

function seedEmptyFixture(root) {
  // 什么都不建 ⇒ 四项扫描面根全缺 ⇒ UNKNOWN
  fs.mkdirSync(root, { recursive: true });
}

function runSelftest() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-caliber-selftest-'));
  const cases = [
    { slug: 'violation', expect: 1, seed: seedViolationFixture, expectOut: SELFTEST_MARKER.violation, expectErr: null },
    { slug: 'whitelist', expect: 0, seed: seedWhitelistFixture, expectOut: 'PASS', expectErr: null },
    { slug: 'empty-surface', expect: 2, seed: seedEmptyFixture, expectOut: null, expectErr: 'UNKNOWN' },
  ];
  let failures = 0;
  try {
    for (const item of cases) {
      const caseRoot = path.join(tempRoot, item.slug);
      item.seed(caseRoot);
      const res = spawnSync(process.execPath, [SELF, '--root=' + caseRoot], { encoding: 'utf8' });
      const out = String(res.stdout ?? '');
      const err = String(res.stderr ?? '');
      const codeOk = res.status === item.expect;
      const outOk = item.expectOut === null ? true : out.includes(item.expectOut);
      const errOk = item.expectErr === null ? true : err.includes(item.expectErr);
      const ok = codeOk && outOk && errOk;
      if (!ok) failures += 1;
      process.stdout.write(GUARD_TAG + ' selftest ' + (ok ? 'OK  ' : 'FAIL') + ' ' + item.slug
        + '：exit=' + res.status + '（期望 ' + item.expect + '）'
        + '；stdout 含 ' + JSON.stringify(item.expectOut) + ' = ' + String(outOk)
        + '；stderr 含 ' + JSON.stringify(item.expectErr) + ' = ' + String(errOk) + '\n');
      if (!ok) {
        process.stdout.write(GUARD_TAG + '   --stdout--\n' + out + '\n');
        process.stdout.write(GUARD_TAG + '   --stderr--\n' + err + '\n');
      }
    }
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
  if (failures > 0) {
    process.stdout.write(GUARD_TAG + ' selftest 结论：FAIL（' + failures + ' 例不符）—— 自检不是恒绿\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write(GUARD_TAG + ' selftest 结论：PASS（三态 1 / 0 / 2 全中）\n');
  process.exitCode = 0;
}

function parseArgs(argv) {
  const options = { help: false, selftest: false, root: PKG_ROOT, error: null };
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') options.help = true;
    else if (arg === '--selftest') options.selftest = true;
    else if (arg.startsWith('--root=')) {
      const v = arg.slice('--root='.length);
      if (!v) options.error = '`--root=` 缺少路径';
      else options.root = path.resolve(v);
    } else options.error = '未知参数（拒绝静默降级）：' + arg;
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.error) {
    process.stderr.write(GUARD_TAG + ' 参数错误：' + options.error + '\n\n' + USAGE);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    process.stdout.write(USAGE);
    process.exitCode = 0;
    return;
  }
  if (options.selftest) {
    runSelftest();
    return;
  }
  const verdict = scanSurface(options.root);
  report(verdict);
  process.exitCode = exitCodeOf(verdict);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
if (invokedPath && invokedPath === path.resolve(SELF).toLowerCase()) {
  main();
}

export { SCAN_SURFACE, LEGACY_TOKENS, WHITELIST_FILES, ANNOTATION_WORDS };
