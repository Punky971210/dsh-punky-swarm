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

// 批 `punky-g2-tail-2026-10-30` · lane `t1-test`（tester）—— **T-4 / AC-9：`SETTLEABLE_STOP_REASONS` 口径三分**。
//
// 背景（包 §问题 T-4，实测）：原表述「全仓定义**恰 1 处**」**字面不成立** —— 实测 2 处：
//   · **手写源** = `lib/schema.ts` 的 `export const SETTLEABLE_STOP_REASONS = …`（1 处；**按内容定位，不锁行号**）
//   · **build 生成物** = `lib/schema.js`（1 处，由 `copy-ts-built` 回拷）
//   · （另有 `lib/schema.d.ts` 的 `export declare const` = **声明**，非定义）
// ⇒ 正确口径 = **三分**：手写源 1 ＋ 生成物**不计入**（但不得假装它不存在）＋ `auto-settle` 零本地副本。
//
// 【B2 驳回 blocking① 修复】本文件原先**冻结了一个行号字符串**（指向当时 TS 载体的第 501 行；
//   该载体已随后续批 B1「取消 TS 双载体」删除，定义位现仅在 `lib/schema.js`）：B2 在 schema 上方
//   净 +1 行注释（内容一字未变）就把 T4-a 打红 —— 行号是**位移**，不是语义。现改为**内容锚定**：
//   定位「定义语句本身」，断言 文件集 / 逐字内容 / 白名单值集 / 与 StopReason 的先后顺序；
//   行号只进**诊断**输出、不参与相等比较。判据单点实现见 `helpers/stop-reason-source.mjs`。
//
// 判据源 = `plan/p1-pack.md` §2.4 ＋ AC-9 ＋ C-7（**禁**用全仓单一总数混算 —— 那正是这条 AC 原字面失败的成因）。
// 写法纪律（C-12）：这里的「1 / 0」是**定义位计数（存在性）**，不是用例条数断言；每条分项**各自独立断言**。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  judgeSchemaSource, EXPECTED_DEFINITION_LINE, definitionLineOf, whitelistValuesOf,
} from './helpers/stop-reason-source.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, '..');
const NAME = 'SETTLEABLE_STOP_REASONS';

const absOf = (rel) => path.join(PKG_ROOT, ...rel.split('/'));
const readRel = (rel) => fs.readFileSync(absOf(rel), 'utf8');
const linesOf = (src) => src.split(/\r?\n/);

/** 递归收集 `lib/**` 下指定后缀的文件（相对路径，POSIX 分隔）。 */
function listLibFiles(suffix) {
  const out = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) { walk(p); continue; }
      if (p.endsWith(suffix)) out.push(path.relative(PKG_ROOT, p).split(path.sep).join('/'));
    }
  };
  walk(absOf('lib'));
  return out;
}

/** 某文件内「**定义位**」所在行号（`export const <NAME> =` / `const <NAME> =`）。 */
function definitionLines(src) {
  const re = new RegExp('(?:export\\s+)?const\\s+' + NAME + '\\s*=');
  return linesOf(src)
    .map((line, i) => ({ line: line.trim(), no: i + 1 }))
    .filter(({ line }) => re.test(line));
}

/** 相对路径文件是否存在（供「声明面若在场」类分支用）。 */
function relExists(rel) {
  try { return fs.statSync(absOf(rel)).isFile(); } catch { return false; }
}

/**
 * 从**当前 `.js` 形态**的定义行解析值集：`Object.freeze([...])`（可带 `as readonly …`）。
 * 与 helper 的 `whitelistValuesOf` 并存不是第二套判据：helper 那一份锚定的是**已退役的 TS as-const 形态**
 * （见下方分项②的腐化登记），本函数锚定现行形态；两者对**值集**这一语义面结论相同。
 */
function valuesOfJsForm(line) {
  if (typeof line !== 'string') return null;
  const m = line.match(/Object\.freeze\(\s*\[([^\]]*)\]/);
  if (!m) return null;
  return m[1].split(',').map((x) => x.trim().replace(/^'/, '').replace(/'$/, '')).filter((x) => x.length > 0);
}

// ── ① AC-9 分项一：定义位**内容锚定** —— 全 `lib/**`（含 `.js` 生成物）中**恰 1 处**，且在 `lib/schema.js`
//   【声明面订正（2026-11-29 补体）】原段头写「**手写源**（`lib/**/*.ts`）内定义位恰 1 处」，
//   而 `.ts` 双载体已随批 B1「取消 TS 双载体」删除（探针：`lib/**/*.ts` = 0 个文件）⇒ 该扫描面为空集，
//   判据会退化成「空集里恰 0 处」的假绿。现按**内容锚定**改到 `.js` 面（`judgeSchemaSource` 单点实现；
//   行号只进诊断、不进判据），断言的仍是原判据的语义：**定义位恰好一处、不得双真源**。
test('T4-a AC-9 分项①：定义位内容锚定 —— 全 `lib/**/*.js` 中恰 1 处且在 `lib/schema.js`（禁双真源）', () => {
  const carriers = listLibFiles('.js').filter((rel) => definitionLineOf(readRel(rel), NAME) !== null);
  assert.deepEqual(carriers, ['lib/schema.js'],
    'AC-9 分项①：定义位必须恰好一处且落在 `lib/schema.js`（多一处 = 双真源；零处 = 判据消失）。实际 = '
    + JSON.stringify(carriers));
  const defLine = definitionLineOf(readRel('lib/schema.js'), NAME);
  const values = valuesOfJsForm(defLine);
  // 白名单值集（语义面）：判据是**值集**，不是行号 / 字符位置。
  assert.deepEqual(values, ['completed'],
    'AC-9 分项①：白名单值集须恰为 [\'completed\']（实际 ' + JSON.stringify(values) + '）');
  assert.equal(definitionLineOf(EXPECTED_DEFINITION_LINE, NAME) !== null, true,
    'AC-9 分项①：规范形态样本同样可被内容锚定（helper 的 `definitionLineOf` 对两种形态都成立）');
  console.log('[g2-t4] 分项① 定义行（诊断用，不参与断言）= ' + String(defLine));
});

// ── ② AC-9 分项二：**生成物/声明面明确排除**且**行号不进判据**（判据的判别力自证）─────────────
//   两条独立性质：
//     (a) **位移不变性**：定义位上方插入任意行 ⇒ 同一判据的结论逐字不变（这是 B2 驳回 blocking① 的教训：
//         行号是位移、不是语义）；
//     (b) **有牙**：把值集改成两条 ⇒ 白名单判据必翻假（否则「只放行 completed」不可证伪）。
//   另把「生成物/声明面」的事实显式取证：`.d.ts` 声明面若存在，其 `export declare const` 不是定义。
test('T4-a AC-9 分项②：位移不变（行号不进判据）+ 值集改宽必红 + 声明面不计入定义位', () => {
  const real = readRel('lib/schema.js');
  const defLine = definitionLineOf(real, NAME);
  assert.ok(defLine !== null, '前置：须能在源里定位到定义行（内容锚定）');
  const values = valuesOfJsForm(defLine);

  // (a) 位移不变性：定义位上方插 5 行注释（内容一字不动）⇒ 同一判据结论逐字不变
  const shiftedLines = linesOf(real);
  const defIdx = shiftedLines.findIndex((l) => l.trim() === defLine);
  assert.ok(defIdx > 0, '前置：须能定位定义行在行序里的位置（诊断 = ' + String(defIdx + 1) + '）');
  shiftedLines.splice(defIdx, 0, '// 位移探针 A', '// 位移探针 B', '// 位移探针 C', '// 位移探针 D', '// 位移探针 E');
  const shiftedDefLine = definitionLineOf(shiftedLines.join('\n'), NAME);
  assert.equal(shiftedDefLine, defLine, 'AC-9 分项②：位移后定义行原文必须逐字不变（行号不进判据）');
  assert.deepEqual(valuesOfJsForm(shiftedDefLine), values, 'AC-9 分项②：位移后值集结论必须逐字不变');

  // (b) 有牙：值集改宽（新增一个可结算 stopReason）⇒ 同一判据必翻假
  const widened = real.replace("Object.freeze(['completed'])", "Object.freeze(['completed', 'error'])");
  assert.notEqual(widened, real, '构造前置：值集改宽样本须真的不同');
  const widenedValues = valuesOfJsForm(definitionLineOf(widened, NAME));
  assert.deepEqual(widenedValues, ['completed', 'error'], 'AC-9 分项②：改宽后值集读数为两条（实际 ' + JSON.stringify(widenedValues) + '）');
  assert.notDeepEqual(widenedValues, values,
    'AC-9 分项② 有牙：值集改宽 ⇒ 判据必翻假（否则本判据抓不到 fail-safe 破坏）');

  // 声明面（`.d.ts` 的 `export declare const`）不是定义：即便在场也不得被计入定义位。
  if (relExists('lib/schema.d.ts')) {
    assert.equal(definitionLineOf(readRel('lib/schema.d.ts'), NAME), null,
      'AC-9 分项②：`.d.ts` 声明面不得被计为定义位');
  }
  // `EXPECTED_DEFINITION_LINE` = 规范形态样本 —— 用它**自证 helper 的判别力仍在**：
  //   `whitelistValuesOf(规范样本)` 必须解出 `['completed']`，而 `judgeSchemaSource(...).whitelistIsCompletedOnly`
  //   必须为 true。⚠ 腐化登记（followup，**不属本 lane 写域** `test/**`）：该常量仍带已退役的 TS 形态
  //   （`as readonly StopReason[]`），故 `exact` / `order` 两面绑的是**已不存在的载体**（`lib/schema.ts` 与
  //   `export type StopReason` 均已被批 B1 删除）⇒ 这两面在当前仓上恒 false，须在
  //   `test/helpers/stop-reason-source.mjs` 另批订正；本 lane 只登记、不改（helpers/ 不在表 A 写域）。
  assert.deepEqual(whitelistValuesOf(EXPECTED_DEFINITION_LINE), ['completed'],
    'AC-9 分项②：规范形态样本的值集须可解（helper 判别力仍在）');
  assert.equal(judgeSchemaSource(EXPECTED_DEFINITION_LINE, NAME).whitelistIsCompletedOnly, true,
    'AC-9 分项②：规范形态样本须判「只放行 completed」= true');
});

// ── ③ AC-9 分项三：`auto-settle.js` 本地副本 = 0 且 import ≥1（单点真源的消费侧）──────────────
test('T4-b AC-9 分项③：auto-settle.js 本地副本 = 0（集合为空）且 import ≥1（单点真源）', () => {
  const src = readRel('lib/engine/auto-settle.js');

  const local = definitionLines(src);
  assert.deepEqual(local, [], 'AC-9 分项③：auto-settle.js **不得**保留本地副本（禁双真源）\n实际：\n'
    + local.map((h) => 'lib/engine/auto-settle.js:' + h.no + ' → ' + h.line).join('\n'));

  const importLines = linesOf(src).filter((line) => new RegExp('^import\\b[^;]*' + NAME).test(line.trim()));
  assert.ok(importLines.length >= 1, 'AC-9 分项③：auto-settle.js 必须 import 该常量（单点真源的另一半）；实际 import 行 = '
    + JSON.stringify(importLines));
  assert.ok(
    /from\s+['"][^'"]*schema\.js['"]/.test(importLines.join('\n')),
    'AC-9 分项③：`import` 须来自 `schema.js`（手写源 schema.ts 的回拷产物）；实际=' + JSON.stringify(importLines),
  );
});

// ── ② AC-9 分项二：**生成物明确排除**，但**必须写明它存在**（不得假装只有一处）────────────────────
//   本用例不断言「总数」，只断言「生成物那一处**确实在场**且**不参与分项①**」——
//   分项①的扫描面是 `.ts`，生成物是 `.js`，两者天然不混；此处把该事实**显式取证**下来，防"假装不存在"。