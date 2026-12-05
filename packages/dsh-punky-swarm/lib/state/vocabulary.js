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

// @ts-check

// ─────────────────────────────────────────────────────────────────────────────
// 语义：登记义务——**新增**的 `GATE_*` 码 / `reason` token 必须先入表（`enabled:true`）再落代码；
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VOCABULARY_REL = 'lib/state/vocabulary.json';

// ⚠ **值域 ≠ 判定面**（2026-12-05 核实，审核批 `e1-F17`）：本数组只用于 `kind` **取值合法性**判定
//   （`validateVocabulary` 的 `VOCABULARY_KINDS.includes(e.kind)`）；六类中**只有 `reason` 有判定器**
//   （`reasonVocabularyVerdict` / `knownOf` 只认 `kind:'reason'`），`gate` / `event` / `role` /
//   `section` / `element` 五类目前**只登记、不校验**。禁把本数组读成「六类均已受判」。
export const VOCABULARY_KINDS = Object.freeze(['gate', 'event', 'reason', 'role', 'section', 'element']);

// `@2`（2026-12-01 批 punky-slim-exec-20261201 · D-05）：删「弃用重定向」列 ⇒ $schema 语义变化、版本必须前移（恢复需重建列并回溯 72 条，不可逆）。
const VOCABULARY_SCHEMA = 'dsh-punky-swarm/vocabulary@2';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const ID_RE = /^[a-z][a-z0-9-]*$/;
const CODE_RE = /^[A-Za-z][A-Za-z0-9_.:-]*$/;
const VERSION_RE = /^v?\d+\.\d+\.\d+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LABEL_MAX = 40;

const CACHE = new Map();

function rootOf(opts) {
  const root = opts?.root;
  return (root == null || root === '') ? PACKAGE_ROOT : path.resolve(String(root));
}

/**
 * 词表绝对路径（供读端自证「读的是哪一份」；零副作用）。
 * @param {{root?: string|null}} [opts]
 * @returns {string}
 */
function vocabularyAbsPath(opts = {}) {
  return path.join(rootOf(opts), ...VOCABULARY_REL.split('/'));
}

function fingerprintOf(abs) {
  try {
    const st = fs.statSync(abs, { bigint: true });
    return { mtimeNs: st.mtimeNs, size: st.size };
  } catch {
    return null;
  }
}

/**
 * 加载词表（进程内单例；**读取/schema 失败 → fail-closed 返回 `ok:false`，不抛**）。
 * @param {{root?: string|null, force?: boolean}} [opts]
 * @returns {{ok: boolean, problems: string[], $schema?: string, meta?: object, sources?: object[], entries?: object[]}}
 */
export function loadVocabulary({ root = null, force = false } = {}) {
  const abs = vocabularyAbsPath({ root });
  const fp = fingerprintOf(abs);
  if (fp == null) return { ok: false, problems: [`词表不可读（缺文件或权限不足）：${abs}`] };

  const key = `${abs}|${fp.mtimeNs}|${fp.size}`;
  if (!force) {
    const hit = CACHE.get(key);
    if (hit !== undefined) return hit;
    // 文件已换版 ⇒ 逐出旧指纹，防同一路径多份缓存堆叠
    for (const k of [...CACHE.keys()]) if (k.startsWith(`${abs}|`)) CACHE.delete(k);
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (e) {
    return { ok: false, problems: [`词表 JSON 解析失败：${abs}（${(e && e.message) || String(e)}）`] };
  }

  const schemaCheck = validateVocabulary(parsed);
  if (!schemaCheck.ok) return { ok: false, problems: schemaCheck.problems };

  const doc = Object.freeze({
    ok: true,
    problems: [],
    $schema: parsed.$schema,
    meta: parsed.meta,
    sources: parsed.sources,
    entries: parsed.entries,
  });
  CACHE.set(key, doc);
  return doc;
}

/** 取「已加载且 schema 通过」的词条表；未通过 ⇒ 空数组（fail-closed：不产索引、不放宽）。 */
function entriesOf(opts) {
  const doc = loadVocabulary(opts);
  if (!doc.ok) return [];
  return Array.isArray(doc.entries) ? doc.entries : [];
}

/** 判定单点（`reasonTokenKnown` 单点消费，防两套口径；原与 `gateCodeKnown` 共用，后者已退役）。 */
function knownOf(kind, token, opts) {
  const unknown = { known: false, entry: null, restated: false };
  if (typeof token !== 'string' || token.trim() === '') return unknown;
  for (const e of entriesOf(opts)) {
    if (!e || e.kind !== kind || e.code !== token) continue;
    const restated = e.enabled !== true;   // 停用 ⇒ true（调用方据此告警而非拒绝）
    return { known: true, entry: e, restated };
  }
  return unknown;
}

/**
 * 校验一条 `kind:'reason'` 的 token 原文。
 * @param {string} token
 * @param {{root?: string|null, force?: boolean}} [opts]
 * @returns {{known: boolean, entry: object|null, restated: boolean}}
 */
export function reasonTokenKnown(token, opts = {}) {
  return knownOf('reason', token, opts);
}

// ── 内部一致性自检（schema + 唯一性）──────────────────────────────────────────

const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isNonBlankString = (v) => typeof v === 'string' && v.trim() !== '';

// ⚠ **校验边界（2026-12-05 核实，审核批 `e1-F09`）**：本函数只核 `sources[]` 四要素的**在场与类型**
//   （`id` kebab / `path` 在真包根在场 / `line` 正整数 / `note` 非空），**不核 `line` 指向的内容是否与
//   `note` 相符** ⇒ 行号会随代码漂移而无人拦（实测已有两条漂移：`entry.js` 42→26、`presence.js` 25→21，
//   本批已订正）。故本数组是**人读的证据提示**，不是**可机核的锚**；禁把「validate 通过」读成「锚点仍正确」。
//   不新增内容核的理由：核内容只能靠「行文本包含 note 里的标识符」这类启发式，代码一重排就误判，
//   比行号漂移更糟（把真锚判成假锚）。
function checkSources(sources, repoRoot, problems) {
  if (!Array.isArray(sources) || sources.length === 0) {
    problems.push('sources 必填且非空（每条 = 一个待收敛读端的证据锚）');
    return;
  }
  const seen = new Set();
  for (const [i, s] of sources.entries()) {
    const at = `sources[${i}]`;
    if (!isPlainObject(s)) { problems.push(`${at} 须为对象`); continue; }
    if (!isNonBlankString(s.id)) problems.push(`${at}.id 必填（非空字符串）`);
    else if (!ID_RE.test(s.id)) problems.push(`${at}.id 须为 kebab-case：${s.id}`);
    else if (seen.has(s.id)) problems.push(`${at}.id 重复：${s.id}`);
    else seen.add(s.id);
    if (!isNonBlankString(s.path)) problems.push(`${at}.path 必填（包根相对路径）`);
    else if (!fs.existsSync(path.join(repoRoot, s.path))) problems.push(`${at}.path 证据锚不在场：${s.path}`);
    if (typeof s.line !== 'number' || !Number.isInteger(s.line) || s.line < 1) problems.push(`${at}.line 必填（1-based 整数）`);
    if (!isNonBlankString(s.note)) problems.push(`${at}.note 必填（非空）`);
  }
}

function checkEntryShape(e, at, problems) {
  if (!isPlainObject(e)) { problems.push(`${at} 须为对象`); return false; }
  if (!isNonBlankString(e.id)) problems.push(`${at}.id 必填（非空字符串）`);
  else if (!ID_RE.test(e.id)) problems.push(`${at}.id 须为 kebab-case：${e.id}`);
  if (!isNonBlankString(e.code)) problems.push(`${at}.code 必填（非空字符串）`);
  else if (!CODE_RE.test(e.code)) problems.push(`${at}.code 形态不合法：${e.code}`);
  if (!isNonBlankString(e.label)) problems.push(`${at}.label 必填（非空）`);
  else if (e.label.length > LABEL_MAX) problems.push(`${at}.label 超长（>${LABEL_MAX} 字）：${e.label.length}`);
  if (typeof e.kind !== 'string' || !VOCABULARY_KINDS.includes(e.kind)) {
    problems.push(`${at}.kind 须 ∈ ${VOCABULARY_KINDS.join('|')}（实得：${JSON.stringify(e.kind)}）`);
  }
  if (typeof e.enabled !== 'boolean') problems.push(`${at}.enabled 必填（布尔）`);
  if (!isNonBlankString(e.since)) problems.push(`${at}.since 必填（非空字符串）`);
  else if (!VERSION_RE.test(e.since)) problems.push(`${at}.since 须为版本号：${e.since}`);
  if (e.note !== undefined && !isNonBlankString(e.note)) problems.push(`${at}.note 若在场须非空`);
  return true;
}

/**
 * 内部一致性自检（schema + 唯一性）。
 * **纯函数**：只看传入对象，不读盘、不写盘、不改缓存。
 * @param {any} doc
 * @returns {{ok: boolean, problems: string[]}}
 */
export function validateVocabulary(doc) {
  const problems = [];
  if (!isPlainObject(doc)) return { ok: false, problems: ['词表根须为对象'] };

  if (doc.$schema !== VOCABULARY_SCHEMA) {
    problems.push(`$schema 须恒为 ${JSON.stringify(VOCABULARY_SCHEMA)}（实得：${JSON.stringify(doc.$schema)}）`);
  }

  // `sources` 证据锚（非空 + id 唯一 + path 在场 + line 1-based）：与 `entries` 判据并列，必检。
  checkSources(doc.sources, PACKAGE_ROOT, problems);

  const meta = doc.meta;
  if (!isPlainObject(meta)) problems.push('meta 必填（对象）');
  else {
    if (typeof meta.version !== 'number' || !Number.isInteger(meta.version) || meta.version < 1) {
      problems.push('meta.version 必填（≥1 整数）');
    }
    if (!isNonBlankString(meta.updated) || !DATE_RE.test(meta.updated)) problems.push('meta.updated 必填（YYYY-MM-DD）');
    // `meta.counts` 口径（2026-10-24 订正 · 声明值而非实测判据）：
    //   两键 = **本表条目数**的声明值（口径 = 本文件 `entries` 按 `kind` 计数），用于人读与形状自检；
    //   **不是运行时判据**：本读端只校验「≥0 整数」形状（见下），**任何代码/测试都不得把声明值与
    //   实测规模做强比对**——该面设计上刻意不做真值比对（写死数值会让邻居 lane 合法新增误红，
    //   即造出「必假红的第二真源」）；规模真值**当前无任何机检**——原两侧计算的承载件
    //   `scripts/check-vocab-counts.mjs` 已于 2026-12-01（批 `punky-slim-retire-20261201` · 用户裁决 P-09）退役并
    //   **已归档**到 `scripts/_archive/punky-slim-retire-20261201/`。在役事实源只剩本文件 `validateVocabulary` 的
    //   形状自检（`meta.counts` 只校「≥0 整数」，刻意不做真值比对）；复活真值判据前，规模由人工核。
    if (!isPlainObject(meta.counts)) problems.push('meta.counts 必填（对象，只读统计）');
    else {
      for (const k of ['gateCodes', 'reasonTokens']) {
        const v = meta.counts[k];
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) problems.push(`meta.counts.${k} 必填（≥0 整数）`);
      }
    }
  }

  if (!Array.isArray(doc.entries)) {
    problems.push('entries 必填（数组；空表合法，但语义 = 全部 token 未登记 ⇒ 全拒，不是放行）');
    return { ok: problems.length === 0, problems };
  }

  const ids = new Set();
  const codes = new Set();
  for (const [i, e] of doc.entries.entries()) {
    const at = `entries[${i}]`;
    if (!checkEntryShape(e, at, problems)) continue;
    if (ids.has(e.id)) problems.push(`${at}.id 全表唯一性冲突：${e.id}`);
    else ids.add(e.id);
    if (codes.has(e.code)) problems.push(`${at}.code 全表唯一性冲突：${e.code}`);
    else codes.add(e.code);
  }

  return { ok: problems.length === 0, problems };
}
