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

// 归一化退役码守卫（批 `cleanup-settle-20260929` · lane `exec-hygiene` · 判据 G-1）：
//   **把匹配从「纯逐字 includes」升级为「剥离转义反斜杠后逐字比对」**。
//
// 动机（实测漏网，已复发 2 次）：退役码若以**转义变体**写进注释（正则源码形态：每个分隔符前带反斜杠），
//   旧锁的 `String.includes(code)` 返回 **false** ⇒ 锁仍绿，而退役码已写进注释 ⇒ **防回生有洞**。
//   实证漏网点（清障前）：`lib/panel/panel-model.js` 与其拼装产物 `lib/client.js` 各 1 处。
//
// 口径（判据源 `## 需求` §一）：
//   · 扫描面 = `lib/**` 递归，只收 `*.js` / `*.ts`，排除 `*.d.ts` / `node_modules` / `.tsbuild`（与旧锁同口径）；
//   · 码表 = **只读解析** `test/retired-locks.test.js` 的 `RETIRED_CODES`（**唯一真源**；
//     不另立第二份码表 —— 判据 D-10）；解析失败或条数异常即 fail（防「静默空表」假绿）；
//   · 归一化 = 剥离「紧邻 `.` / `-` / `/` 的转义反斜杠」⇒ 转义变体回落为逐字形态后比对；
//   · 断言 = 命中数 **= 0**（**断言**，非 warn）。
//
// ⚠ 本文件自身位于 `test/**`（**不在**扫描面内）⇒ 其中出现码值示例不影响守卫。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 包根（**基于本文件位置**派生，不依赖 cwd —— e1 A2 实测：cwd=仓库根时 `lib` / 锁文件均 ENOENT 假红）。 */
const PKG_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');

const LOCK_REL = join('test', 'retired-locks.test.js');

/** 只读解析锁用例的 `RETIRED_CODES`（跳过 `//` 注释行，仅取数组块内的引号字面量）。 */
function retiredCodesOf(lockPath) {
  const text = readFileSync(lockPath, 'utf8');
  // 【批 punky-criteria-trim-20261201 · lane e1-text · F1 改造站点 `:48`】原形态
  //   `text.indexOf('const RETIRED_CODES = [')` 锁的是**逐字文本**（等号两侧空格/换行/`let`→`const` 之外的
  //   任何格式重排都会假红）。⇒ 改**词法无关的定位**：空白量不限、允许跨行。语义等价（定位不到仍判红），
  //   且对「代码被格式化成多行」这种无语义改动免疫。
  const anchor = /const\s+RETIRED_CODES\s*=\s*\[/.exec(text);
  const start = anchor ? anchor.index : -1;
  assert.ok(start >= 0, '未能定位 RETIRED_CODES（锁用例结构已变）');
  const end = text.indexOf('];', start);
  assert.ok(end > start, 'RETIRED_CODES 数组未闭合（锁用例结构已变）');
  const block = text.slice(start, end);
  const out = [];
  for (const line of block.split('\n')) {
    if (line.trim().startsWith('//')) continue;
    for (const m of line.matchAll(/['"]([^'"]*)['"]/g)) out.push(m[1]);
  }
  return out;
}

/** 扫描面（与 `retired-locks.test.js` 的 `libSources` 同口径）。 */
function libSources(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.tsbuild') continue;
      libSources(p, out);
    } else if (/\.(js|ts)$/.test(e.name) && !/\.d\.ts$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

/** 转义归一化：剥离「紧邻 `.` / `-` / `/` 的反斜杠」⇒ 转义变体回落为逐字形态。 */
function unescapeSeparators(text) {
  return text.replace(/\\(?=[.\-/])/g, '');
}

test('归一化退役码守卫：lib/** 内退役码（含转义变体）命中数 = 0', () => {
  const lockPath = join(PKG_ROOT, LOCK_REL);
  const codes = retiredCodesOf(lockPath);
  // 【本批改造 F06】原形态 `codes.length >= 30` 是**码表条数快照**：码表合法增删即假红，
  //   而它真正要防的是「解析失败 ⇒ 静默空表 ⇒ 守卫恒绿」。改为**解析自证**：
  //   ① 非空（必含）；② 无重复；③ 每条都能在锁文件原文内逐字回找（防解析器把注释/示例当码）。
  assert.equal(codes.length > 0, true, '码表解析为空 ⇒ 本件恒绿（RETIRED_CODES 结构变了？）');
  assert.deepEqual(codes.filter((c, i, a) => a.indexOf(c) !== i), [], '码表不得有重复条目（重复会让命中数判据失真）');
  const lockText = readFileSync(lockPath, 'utf8');
  // 【本批改造 F06 / 批 punky-criteria-trim-20261201 · lane e1-text · F1 站点 `:89`】原形态
  //   `lockText.includes("'" + c + "'")` 把**引号样式**写进了判据（码表整体改用双引号即假红）。
  //   ⇒ 改**引号无关**的回找（单/双引号等价），语义等价：解析器若把注释/示例当码仍会红。
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const quotedIn = (text, code) => new RegExp('[\'"]' + escapeRe(code) + '[\'"]').test(text);
  assert.deepEqual(codes.filter((c) => !quotedIn(lockText, c)), [],
    '解析出的每条码必须能在锁文件里以**引号字面量**回找（防解析器把注释/示例当码；引号样式不限）');

  const sources = libSources(join(PKG_ROOT, 'lib'));
  // 【本批改造 F06】原形态 `sources.length > 100` 是**lib 文件数快照**：模块合法拆并即假红，
  //   而它真正要防的是「某子树被静默跳过 ⇒ 扫描面残缺 ⇒ 假绿」。改为**两次独立遍历互校**：
  //   手写递归（libSources）vs `readdirSync(recursive:true)`，两侧得出的扫描面必须逐条相同。
  assert.equal(sources.length > 0, true, '扫描面为空 ⇒ 本件恒绿（lib 路径变了？）');
  const norm = (p) => String(p).replace(/\\/g, '/');
  const walked = sources.map(norm).sort();
  const recursive = readdirSync(join(PKG_ROOT, 'lib'), { recursive: true })
    .map((p) => norm(join(PKG_ROOT, 'lib', String(p))))
    .filter((p) => !/(^|\/)(node_modules|\.tsbuild)\//.test(p))
    .filter((p) => /\.(js|ts)$/.test(p) && !/\.d\.ts$/.test(p))
    .sort();
  assert.deepEqual(walked, recursive,
    '两次独立遍历必须得到同一扫描面（差异 = 有一侧静默跳过了子树）；递归侧独有='
    + JSON.stringify(recursive.filter((p) => !walked.includes(p))) + ' 手写侧独有='
    + JSON.stringify(walked.filter((p) => !recursive.includes(p))));

  const normalized = sources.map((f) => ({ f, t: unescapeSeparators(readFileSync(f, 'utf8')) }));
  const hits = [];
  for (const code of codes) {
    for (const { f, t } of normalized) {
      if (t.includes(code)) hits.push(code + ' @ ' + f);
    }
  }
  assert.equal(
    hits.length, 0,
    '退役码（含**转义变体**）不得出现在 lib/**（含注释）—— 命中 ' + hits.length + ' 处：\n  ' + hits.join('\n  '),
  );
});
