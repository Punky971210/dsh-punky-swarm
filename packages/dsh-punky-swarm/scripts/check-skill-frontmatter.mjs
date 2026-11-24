#!/usr/bin/env node
// SKILL.md frontmatter 机检（批 punky-wave1-declaration-20261125 · B-J3）
//
// 判据对齐 ACE `src/lib/skill/frontmatter.ts` 的前 36 行；**执行口径** = 同批 spec §B-J3 的判据表：
//   前置        首行恰为 `---`，且有闭合 `---`（行式可解析）
//   name        必须存在，且为去空白后非空字符串
//   description 同上
//   tags        若在，必须是数组（inline `[...]` 或块序列 `- item`）
//   source      若在，必须是字符串（scalar 或 block scalar）
//
// 【最易做出假绿的一条：块标量的「值」是块体，不是标记】
//   `description: |` 里的 `|` / `>` / `|-` / `>-` 是**标记**不是值。把标记当值 ⇒ 读到字符串 "|"
//   ⇒ 去空白后非空 ⇒ 通过，于是「description 非空」这条核心判据对写块标量的语料形同虚设；
//   更坏的是 `description: |` 后接**空块**（真的没写描述）同样通过。
//   本件因此在解析层就把值落到块体（整块去首尾空白后判定），并用 `--selftest` 的成对构造钉住：
//   空块 ⇒ 必红 / 有内容块体 ⇒ 必绿 / `tags: "a,b"` ⇒ 必红。
//
// 扫描面 = 递归 `skills/**/SKILL.md`（跳 node_modules）。**不**写成 `skills/*/*/SKILL.md`：
//   实测该形态命中 0 件 —— 真实子技能在 `skills/software-team/references/vendor/speclang/…`（四级深），
//   照字面写会让子技能永久在面外（面是假的 ⇒ 假绿）。
//
// 退出码：0 全绿 / 1 有违规（逐条点名文件 + 字段）/ 2 参数或用法错。
//   2 含：未知参数、`--root` 目录不存在、扫描面根 `skills/` 缺失、扫描面 0 件、读文件失败。
//   2 的语义是**无法判定**，禁止折算成 0（假绿）或 1（假红）。
//
// 解析器是**行式**的（仓内无 `yaml` 依赖，不引第三方、不新增依赖）：只覆盖四字段判据需要的
//   `key: value` / `key: |`·`>` 块标量 / inline `[a, b]` / `- item` 块序列 / 空值五形态，
//   不追求通用 YAML。
//
// 用法：
//   node scripts/check-skill-frontmatter.mjs
//   node scripts/check-skill-frontmatter.mjs --root=<dir>
//   node scripts/check-skill-frontmatter.mjs --json
//   node scripts/check-skill-frontmatter.mjs --selftest
//   node scripts/check-skill-frontmatter.mjs -h | --help

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TAG = '[skill-frontmatter]';
const SELF = fileURLToPath(import.meta.url);
const PKG_HOME = path.resolve(path.dirname(SELF), '..');
const SKILL_FILE = 'SKILL.md';
const SKIP_DIRS = new Set(['node_modules', '.git']);

// 四字段 × 判法（kind: string 须为字符串形态；array 须为数组形态）
const FIELD_SPECS = Object.freeze([
  { key: 'name', required: true, kind: 'string', typeCode: 'type-not-string' },
  { key: 'description', required: true, kind: 'string', typeCode: 'type-not-string' },
  { key: 'tags', required: false, kind: 'array', typeCode: 'type-not-array' },
  { key: 'source', required: false, kind: 'string', typeCode: 'type-not-string' },
]);
const STRING_FORMS = new Set(['scalar', 'block-scalar']);
const ARRAY_FORMS = new Set(['inline-array', 'block-sequence']);
const FORM_LABEL = Object.freeze({
  scalar: 'scalar',
  'block-scalar': 'block-scalar',
  'inline-array': 'inline-array',
  'block-sequence': 'block-sequence',
  empty: 'empty',
});

const USAGE = `SKILL.md frontmatter 机检（扫描面内四字段合法性）

用法：
  node scripts/check-skill-frontmatter.mjs                在本包根扫描（本文件上一级）
  node scripts/check-skill-frontmatter.mjs --root=<dir>   换扫描根（诊断 / --selftest 夹具用）
  node scripts/check-skill-frontmatter.mjs --json         机读输出（逐文件四字段读数 + 违规清单）
  node scripts/check-skill-frontmatter.mjs --selftest     自证：正例/反例走真实 CLI + 判据活性消融
  node scripts/check-skill-frontmatter.mjs -h | --help    打印本用法，exit 0

扫描面：<root>/skills 下递归的全部 ${SKILL_FILE}（跳 node_modules / .git）
判据：前置 --- 围栏 ｜ name 非空字符串 ｜ description 非空字符串 ｜ tags 若在须为数组 ｜ source 若在须为字符串

退出码：
  0 = 全绿
  1 = 有违规（stdout 逐条「文件 字段: 原因」）
  2 = 无法判定（参数错 / --root 不存在 / skills 根缺失 / 面内 0 件 / 读文件失败）
`;

// ── 行式解析 ──────────────────────────────────────────────────────────────────
function leadSpaces(line) {
  const m = /^[ \t]*/.exec(line);
  return m ? m[0].length : 0;
}

function stripQuotes(text) {
  const t = String(text).trim();
  if (t.length >= 2) {
    const a = t[0];
    const b = t[t.length - 1];
    if ((a === '"' && b === '"') || (a === "'" && b === "'")) return t.slice(1, -1);
  }
  return t;
}

function splitInline(text) {
  const parts = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      cur += ch;
      if (ch === '\\') { cur += text[i + 1] ?? ''; i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === ',') { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((s) => s.trim()).filter((s) => s !== '');
}

/** 收集自 index 起、缩进更深（或空行）的块行。 */
function collectIndentedBlock(lines, start) {
  const block = [];
  let i = start;
  while (i < lines.length && (lines[i].trim() === '' || leadSpaces(lines[i]) > 0)) {
    block.push(lines[i]);
    i += 1;
  }
  return { block, next: i };
}

/**
 * 解析 frontmatter。返回 { fence, entries: Map<key, {form, scalar, items}> }。
 * fence: 'ok' | 'open-missing' | 'close-missing'
 */
export function parseFrontmatter(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const entries = new Map();
  if (lines[0] !== '---') return { fence: 'open-missing', entries };
  let close = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trimEnd() === '---') { close = i; break; }
  }
  if (close < 0) return { fence: 'close-missing', entries };

  const body = lines.slice(1, close);
  let i = 0;
  while (i < body.length) {
    const line = body[i];
    if (line.trim() === '' || line.trimStart().startsWith('#')) { i += 1; continue; }
    const m = leadSpaces(line) === 0
      ? /^([A-Za-z0-9_][A-Za-z0-9_.-]*)[ \t]*:[ \t]*(.*)$/.exec(line)
      : null;
    if (!m) { i += 1; continue; }
    const key = m[1];
    const rest = m[2].replace(/[ \t]+$/, '');
    let entry;
    if (rest === '') {
      const { block, next } = collectIndentedBlock(body, i + 1);
      const content = block.map((l) => l.trim()).filter((l) => l !== '');
      const isSeq = content.length > 0 && content.every((l) => l === '-' || l.startsWith('- '));
      entry = isSeq
        ? { form: 'block-sequence', scalar: '', items: content.map((l) => stripQuotes(l.replace(/^-[ \t]*/, ''))) }
        : { form: 'empty', scalar: '', items: [] };
      i = next;
    } else if (/^[|>][+-]?$/.test(rest)) {
      // 块标量：值 = 其后缩进更深整块的**块体**（去首尾空白）；标记字符本身不是值
      const { block, next } = collectIndentedBlock(body, i + 1);
      entry = { form: 'block-scalar', scalar: block.join('\n').trim(), items: [] };
      i = next;
    } else if (rest.startsWith('[') && rest.endsWith(']')) {
      entry = { form: 'inline-array', scalar: '', items: splitInline(rest.slice(1, -1)).map(stripQuotes) };
      i += 1;
    } else {
      entry = { form: 'scalar', scalar: stripQuotes(rest), items: [] };
      i += 1;
    }
    entries.set(key, entry);
  }
  return { fence: 'ok', entries };
}

// ── 判定 ──────────────────────────────────────────────────────────────────────
/**
 * 判一篇文章。disabled 为判据消融集（--selftest 用它证明「关掉任一判据自测会变红」）。
 * @returns {{fence:string, readings:Object, violations:Array}}
 */
export function judgeDocument(text, disabled = new Set()) {
  const parsed = parseFrontmatter(text);
  const violations = [];
  if (parsed.fence !== 'ok') {
    if (!disabled.has('fence')) {
      violations.push({
        field: '---',
        code: parsed.fence,
        detail: parsed.fence === 'open-missing' ? '首行不是 `---`（无 frontmatter）' : '缺少闭合 `---`',
      });
    }
    // 前置不成立 ⇒ 字段无从判定，不叠加字段级假违规
    return { fence: parsed.fence, readings: readFields(parsed.entries), violations };
  }
  const readings = readFields(parsed.entries);
  for (const spec of FIELD_SPECS) {
    if (disabled.has(spec.key)) continue;
    const entry = parsed.entries.get(spec.key);
    if (!entry) {
      if (spec.required) violations.push({ field: spec.key, code: 'missing', detail: '字段缺失' });
      continue;
    }
    if (spec.kind === 'string') {
      if (!STRING_FORMS.has(entry.form)) {
        violations.push({
          field: spec.key,
          code: spec.typeCode,
          detail: `类型应为字符串，实为 ${FORM_LABEL[entry.form]}`,
        });
        continue;
      }
      if (entry.scalar.trim() === '') {
        violations.push({
          field: spec.key,
          code: 'empty-value',
          detail: `值为空（形态 ${FORM_LABEL[entry.form]}，去首尾空白后为空）`,
        });
      }
      continue;
    }
    if (!ARRAY_FORMS.has(entry.form)) {
      violations.push({
        field: spec.key,
        code: spec.typeCode,
        detail: `类型应为数组，实为 ${FORM_LABEL[entry.form]}`,
      });
    }
  }
  return { fence: parsed.fence, readings, violations };
}

function readFields(entries) {
  const out = {};
  for (const spec of FIELD_SPECS) {
    const entry = entries.get(spec.key);
    if (!entry) { out[spec.key] = { present: false, form: null, nonEmpty: false, preview: '' }; continue; }
    const isString = STRING_FORMS.has(entry.form);
    const nonEmpty = entry.form === 'inline-array' || entry.form === 'block-sequence'
      ? entry.items.length > 0
      : isString && entry.scalar.trim() !== '';
    out[spec.key] = {
      present: true,
      form: entry.form,
      nonEmpty,
      preview: (isString ? entry.scalar : entry.items.join(', ')).replace(/\s+/g, ' ').slice(0, 60),
    };
  }
  return out;
}

function readoutOf(readings) {
  return FIELD_SPECS.map((spec) => {
    const r = readings[spec.key];
    if (!r.present) return `${spec.key}=absent`;
    return `${spec.key}=${r.nonEmpty ? 'ok' : 'EMPTY'}(${r.form})`;
  }).join(' ');
}

// ── 扫描 ──────────────────────────────────────────────────────────────────────
function walkSkillFiles(dir, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const child = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      walkSkillFiles(child, out);
      continue;
    }
    if (ent.isFile() && ent.name === SKILL_FILE) out.push(child);
  }
}

function toRelPosix(root, abs) {
  return path.relative(root, abs).split(path.sep).join('/');
}

/** @returns {{state:'GREEN'|'VIOLATION'|'UNKNOWN', root:string, files:Array, issues:Array}} */
export function scanSkills(root) {
  const verdict = { state: 'GREEN', root, files: [], issues: [] };
  const skillsDir = path.join(root, 'skills');
  let stat = null;
  try {
    stat = fs.statSync(skillsDir);
  } catch {
    verdict.issues.push(`扫描面根缺失（无法判定）：${skillsDir}`);
    verdict.state = 'UNKNOWN';
    return verdict;
  }
  if (!stat.isDirectory()) {
    verdict.issues.push(`扫描面根不是目录（无法判定）：${skillsDir}`);
    verdict.state = 'UNKNOWN';
    return verdict;
  }
  const absFiles = [];
  try {
    walkSkillFiles(skillsDir, absFiles);
  } catch (error) {
    verdict.issues.push(`扫描面枚举失败（无法判定）：${String(error?.message ?? error)}`);
    verdict.state = 'UNKNOWN';
    return verdict;
  }
  if (absFiles.length === 0) {
    verdict.issues.push('扫描面内 0 件 ' + SKILL_FILE + '（没有可判的文件 ≠ 判过之后干净）');
    verdict.state = 'UNKNOWN';
    return verdict;
  }
  absFiles.sort();
  for (const abs of absFiles) {
    const rel = toRelPosix(root, abs);
    let text;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch (error) {
      verdict.issues.push(`读文件失败（无法判定）${rel}：${String(error?.code ?? error?.message ?? error)}`);
      verdict.state = 'UNKNOWN';
      continue;
    }
    const judged = judgeDocument(text);
    verdict.files.push({ file: rel, ...judged });
  }
  if (verdict.state === 'UNKNOWN') return verdict;
  const total = verdict.files.reduce((sum, f) => sum + f.violations.length, 0);
  verdict.state = total > 0 ? 'VIOLATION' : 'GREEN';
  return verdict;
}

function exitCodeOf(verdict) {
  if (verdict.state === 'UNKNOWN') return 2;
  return verdict.state === 'VIOLATION' ? 1 : 0;
}

function renderVerdict(verdict) {
  const lines = [];
  lines.push(`${TAG} 扫描面 = skills/**/${SKILL_FILE}（根 = ${verdict.root}）`);
  lines.push(`${TAG} 面内文件 = ${verdict.files.length}`);
  for (const f of verdict.files) {
    lines.push(`${TAG}   ${f.file}  ${readoutOf(f.readings)}`);
    for (const v of f.violations) lines.push(`${TAG} VIOLATION ${f.file} ${v.field}: ${v.detail}`);
  }
  for (const issue of verdict.issues) lines.push(`${TAG}   原因：${issue}`);
  const total = verdict.files.reduce((sum, f) => sum + f.violations.length, 0);
  lines.push(`${TAG} 结论：${verdict.state} violations=${total}（exit=${exitCodeOf(verdict)}）`);
  return lines.join('\n');
}

// ── --selftest ────────────────────────────────────────────────────────────────
// 两组构造：
//   ① 正例/反例**走真实 CLI**（spawn 本文件 + 临时夹具）—— 证明判据在真实入口上生效；
//   ② 判据活性**消融**：逐条关掉一个判据，对应反例必须由「红」变「绿」。
//      若某判据被删掉/被写死，消融后结论不变 ⇒ 这一组必红 ⇒ `SELFTEST PASS` 不是恒真字符串。
const SELFTEST_CASES = Object.freeze([
  {
    slug: 'block-scalar-empty-body',
    expect: 1,
    field: 'description',
    text: '---\nname: demo\ndescription: |\n---\n',
  },
  {
    slug: 'block-scalar-with-body',
    expect: 0,
    // 块体后紧跟一个缩进更浅的键：块体必须在此收束，不能把下一字段吞进描述
    text: '---\nname: demo\ndescription: |\n  一句话说明这个技能做什么。\nversion: "1.0.0"\n---\n',
  },
  {
    slug: 'tags-as-string',
    expect: 1,
    field: 'tags',
    text: '---\nname: demo\ndescription: "ok"\ntags: "a,b"\n---\n',
  },
  {
    slug: 'missing-name',
    expect: 1,
    field: 'name',
    text: '---\ndescription: "ok"\n---\n',
  },
  {
    slug: 'missing-description',
    expect: 1,
    field: 'description',
    text: '---\nname: demo\n---\n',
  },
  {
    slug: 'source-as-array',
    expect: 1,
    field: 'source',
    text: '---\nname: demo\ndescription: "ok"\nsource: [vendor, mirror]\n---\n',
  },
  {
    slug: 'fence-open-missing',
    expect: 1,
    field: '---',
    text: 'name: demo\ndescription: "ok"\n',
  },
  {
    slug: 'fence-close-missing',
    expect: 1,
    field: '---',
    text: '---\nname: demo\ndescription: "ok"\n',
  },
  {
    slug: 'all-green-inline',
    expect: 0,
    text: '---\nname: "demo"\ndescription: ok\ntags: [a, b]\nsource: vendor\n---\n\n# 正文\n',
  },
  {
    slug: 'all-green-block-sequence-tags',
    expect: 0,
    text: '---\nname: demo\ndescription: |\n  描述。\ntags:\n  - a\n  - "b"\n---\n',
  },
  {
    // 递归面真实性：四级深也要在面内（P-6 的假绿来源）
    slug: 'all-green-deep-nesting',
    expect: 0,
    rel: 'skills/a/references/vendor/deep/SKILL.md',
    text: '---\nname: deep\ndescription: "ok"\n---\n',
  },
]);

const ABLATIONS = Object.freeze([
  { criterion: 'fence', caseSlug: 'fence-open-missing' },
  { criterion: 'name', caseSlug: 'missing-name' },
  { criterion: 'description', caseSlug: 'block-scalar-empty-body' },
  { criterion: 'tags', caseSlug: 'tags-as-string' },
  { criterion: 'source', caseSlug: 'source-as-array' },
]);

const DEFAULT_REL = 'skills/demo/SKILL.md';

function caseRelativePath(item) {
  return item.rel ?? DEFAULT_REL;
}

function runSelftest() {
  const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-frontmatter-selftest-'));
  const failures = [];
  try {
    for (const item of SELFTEST_CASES) {
      const root = path.join(tempBase, item.slug);
      const absFile = path.join(root, ...caseRelativePath(item).split('/'));
      fs.mkdirSync(path.dirname(absFile), { recursive: true });
      fs.writeFileSync(absFile, item.text, 'utf8');
      const res = spawnSync(process.execPath, [SELF, '--root=' + root], { encoding: 'utf8' });
      const out = String(res.stdout ?? '');
      const codeOk = res.status === item.expect;
      const pathOk = item.expect !== 1 ? true : out.includes(caseRelativePath(item));
      const fieldOk = item.expect !== 1 ? true : out.includes(item.field);
      const ok = codeOk && pathOk && fieldOk;
      if (!ok) failures.push(`${item.slug}: exit=${res.status}（期望 ${item.expect}）点位=${pathOk} 字段=${fieldOk}`);
      process.stdout.write(`${TAG} selftest ${ok ? 'OK  ' : 'FAIL'} ${item.slug}：exit=${res.status}（期望 ${item.expect}）`
        + `；点名文件=${pathOk}；点名字段=${fieldOk}\n`);
      if (!ok) {
        process.stdout.write(`${TAG}   --stdout--\n${out}\n${TAG}   --stderr--\n${String(res.stderr ?? '')}\n`);
      }
    }

    // 面为空 ⇒ 必须 2（假绿的另一个来源）
    const emptyRoot = path.join(tempBase, 'empty-surface');
    fs.mkdirSync(path.join(emptyRoot, 'skills'), { recursive: true });
    const emptyRes = spawnSync(process.execPath, [SELF, '--root=' + emptyRoot], { encoding: 'utf8' });
    const emptyOk = emptyRes.status === 2;
    if (!emptyOk) failures.push(`empty-surface: exit=${emptyRes.status}（期望 2）`);
    process.stdout.write(`${TAG} selftest ${emptyOk ? 'OK  ' : 'FAIL'} empty-surface：exit=${emptyRes.status}（期望 2）\n`);

    for (const ab of ABLATIONS) {
      const item = SELFTEST_CASES.find((c) => c.slug === ab.caseSlug);
      const on = judgeDocument(item.text, new Set()).violations;
      const off = judgeDocument(item.text, new Set([ab.criterion])).violations;
      const ok = on.length > 0 && off.length === 0;
      if (!ok) failures.push(`${ab.criterion}: 消融前后 ${on.length}→${off.length}（期望 >0→0）`);
      process.stdout.write(`${TAG} selftest ${ok ? 'OK  ' : 'FAIL'} 判据活性 ${ab.criterion}：`
        + `启用时违规=${on.length}｜消融后=${off.length}\n`);
    }
  } finally {
    fs.rmSync(tempBase, { recursive: true, force: true });
  }
  if (failures.length > 0) {
    process.stdout.write(`${TAG} selftest 结论：FAIL（${failures.length} 例不符）\n`);
    for (const f of failures) process.stdout.write(`${TAG}   ${f}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`${TAG} SELFTEST PASS（正例/反例走真实 CLI + 判据活性消融全中）\n`);
  process.exitCode = 0;
}

// ── 入口 ──────────────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const options = { help: false, json: false, selftest: false, root: PKG_HOME, error: null };
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') options.help = true;
    else if (arg === '--json') options.json = true;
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
    process.stderr.write(`${TAG} 参数错误：${options.error}\n\n${USAGE}`);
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
  let rootStat = null;
  try {
    rootStat = fs.statSync(options.root);
  } catch {
    process.stderr.write(`${TAG} --root 目录不存在（无法判定）：${options.root}\n`);
    process.exitCode = 2;
    return;
  }
  if (!rootStat.isDirectory()) {
    process.stderr.write(`${TAG} --root 不是目录（无法判定）：${options.root}\n`);
    process.exitCode = 2;
    return;
  }
  const verdict = scanSkills(options.root);
  if (options.json) {
    process.stdout.write(JSON.stringify({
      state: verdict.state,
      root: verdict.root,
      fileCount: verdict.files.length,
      files: verdict.files,
      issues: verdict.issues,
    }, null, 2) + '\n');
  } else if (verdict.state === 'UNKNOWN') {
    process.stderr.write(renderVerdict(verdict) + '\n');
    process.stderr.write(`${TAG} UNKNOWN = 未判定：不得据此判「合规」，也不得判「违规」。\n`);
  } else {
    process.stdout.write(renderVerdict(verdict) + '\n');
  }
  process.exitCode = exitCodeOf(verdict);
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
if (invokedPath && invokedPath === path.resolve(SELF).toLowerCase()) {
  main();
}
