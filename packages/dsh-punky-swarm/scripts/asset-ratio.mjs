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

// scripts/asset-ratio.mjs —— 判据资产 vs 生产资产的**非阻断读数**
//
// 【定位（先读这段再决定要不要加功能）】
//   本件**只报数**：不设阈值、不阻断、不落盘、不接线、不改退出码语义（恒 0）。
//   它存在的理由是回答一个没有别处能回答的问题：**这个仓有多少代码在检查另外多少代码。**
//   刻意不做的事：不做回归断言。一旦它变成门，就会诱导「为了让读数好看而删测试」。
//
// 【口径（唯一，取用时不得改宽）】
//   · 行数 = `\n` 计数 +（文件末尾无换行时 +1）。
//     **禁用 `text.split('\n').length`**：末尾空串计入 ⇒ 对「以换行结尾」的文件恒比本口径多 1。
//     **禁用 `Get-Content f | Measure-Object -Line`**：那是非空行数（`lib/index.js` 1614 vs 1652）。
//     `(Get-Content -Encoding UTF8 f).Count` 与本口径**等价**，可作手工复核（实测 11/11 文件逐值相同）。
//   · 生产面 = `lib/**/*.js`；判据面 = `test/**` + `scripts/**` 的 `.js`/`.mjs`。
//   · 排除目录：`node_modules` / `.git` / `_archive`（归档不算在役）/ `out`（生成物）。
//
// 【用法】
//   node scripts/asset-ratio.mjs            # 人类可读
//   node scripts/asset-ratio.mjs --json     # 机读
//
// 【在册】scripts/README.md §4 记录当前读数；新增/归档脚本后应同步更新该表。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXCLUDED_DIRS = new Set(['node_modules', '.git', '_archive', 'out']);

function collectFiles(dir, extensions, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      collectFiles(full, extensions, out);
    } else if (extensions.includes(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function lineCount(file) {
  const text = fs.readFileSync(file, 'utf8');
  const newlines = text.match(/\n/g);
  const breaks = newlines ? newlines.length : 0;
  return text.length > 0 && !text.endsWith('\n') ? breaks + 1 : breaks;
}

function measure(dir, extensions) {
  const files = collectFiles(path.join(PKG_ROOT, dir), extensions);
  return { files: files.length, lines: files.reduce((sum, f) => sum + lineCount(f), 0) };
}

const production = measure('lib', ['.js']);
const tests = measure('test', ['.js', '.mjs']);
const scripts = measure('scripts', ['.js', '.mjs']);

const judgementLines = tests.lines + scripts.lines;
const ratioOf = (n, base) => (base === 0 ? 0 : n / base);
const report = {
  production: { ...production, ratioToProduction: 1 },
  tests: { ...tests, ratioToProduction: Number(ratioOf(tests.lines, production.lines).toFixed(3)) },
  scripts: { ...scripts, ratioToProduction: Number(ratioOf(scripts.lines, production.lines).toFixed(3)) },
  judgement: {
    files: tests.files + scripts.files,
    lines: judgementLines,
    ratioToProduction: Number(ratioOf(judgementLines, production.lines).toFixed(3)),
  },
  productionSharePercent: Number(((production.lines / (production.lines + judgementLines)) * 100).toFixed(1)),
};

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  process.exit(0);
}

const pad = (label, width) => label.padEnd(width);
const row = (label, files, lines, ratio) =>
  '  ' + pad(label, 10) + String(files).padStart(4) + ' 文件 ' + String(lines).padStart(7) + ' 行   ' + ratio.toFixed(3);

const lines = [];
lines.push('判据资产 vs 生产资产（非阻断读数·不设阈值·不阻断）');
lines.push('');
lines.push(row('lib', report.production.files, report.production.lines, report.production.ratioToProduction));
lines.push(row('test', report.tests.files, report.tests.lines, report.tests.ratioToProduction));
lines.push(row('scripts', report.scripts.files, report.scripts.lines, report.scripts.ratioToProduction));
lines.push('  ' + '-'.repeat(46));
lines.push('  ' + pad('判据合计', 10) + String(report.judgement.files).padStart(4) + ' 文件 '
  + String(report.judgement.lines).padStart(7) + ' 行   ' + report.judgement.ratioToProduction.toFixed(3));
lines.push('  ' + pad('生产占比', 10) + ' '.repeat(17) + report.productionSharePercent.toFixed(1) + '%');
lines.push('');
lines.push('  「判据合计 / lib」= 这个仓有多少代码在检查另外多少代码。');
lines.push('  口径：排除 node_modules / .git / _archive / out；行数按 \\n 计数。');
process.stdout.write(lines.join('\n') + '\n');
