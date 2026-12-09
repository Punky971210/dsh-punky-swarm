#!/usr/bin/env node
// openspec/tools/gen-speclang-skeleton.mjs
//
// SpecLang as-built 骨架生成器（签名级 · 零叙事）。
//
// 做什么
//   扫描 packages/dsh-punky-swarm/lib/**/*.js，用 TypeScript 编译器 API 做**语法级**抽取
//   （导出面 + 函数签名 + 行锚点 + 相对 import 依赖），按 capability 分区生成
//   openspec/specs/as-built/<capability>/spec.yaml。
//
// 不做什么（边界，硬）
//   · 不写任何叙事性契约正文：behavioral_contracts（api_specs / use_case_specs）与 ui_layout
//     只留空标题占位，Hoare 契约由定点手写（e3-contracts）填。
//   · 不碰 lib/**、.gitignore、openspec/specs/<capability>/spec.md。
//
// 用法
//   node openspec/tools/gen-speclang-skeleton.mjs           # 生成/更新（仅内容变化时落盘）
//   node openspec/tools/gen-speclang-skeleton.mjs --check   # 幂等校验：零 diff 退出 0，有漂移退出 1，自检失败退出 2
//
// 幂等性：输出只依赖 lib 源码与下方常量表；无时间戳、无绝对路径、无随机顺序。

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..');
const PKG_DIR = path.join(REPO_ROOT, 'packages', 'dsh-punky-swarm');
const LIB_DIR = path.join(PKG_DIR, 'lib');
const OUT_DIR = path.join(REPO_ROOT, 'openspec', 'specs', 'as-built');

const SPEC_VERSION = '0.5';
// implementation_file / impacted_files 一律用**仓根相对**路径：骨架在仓根 openspec/ 下，
// 仓根相对比包内相对少一次心智换算，且与 `git ls-files` 输出同形。
const REPO_REL_PREFIX = 'packages/dsh-punky-swarm/lib/';

// 三个「定点手写」cap 的文件清单（plan/constraints.md §2.1 用户裁决的 gate 裁决链 / 成员状态迁移 /
// handoff 断言守卫）。这里把对应文件从所属 area 切出来，使 e3 有骨架可填。
// 表是唯一真源：归属判定不接受推测，改一行即重生成；未被列出的文件一律按 area 归档。
const PINNED_CAPABILITIES = new Map([
  ['gate-adjudication', ['tools/tier-gate.js']],
  ['handoff-assertion-guard', ['tools/handoff-assert-guard.js', 'tools/handoff-tools.js']],
  [
    'member-state-transition',
    [
      'state/lane-state.js',
      'state/machine.js',
      'state/machine-rules.js',
      'state/store/member.js',
      'state/store/member-exempt.js',
      'state/store/member-gates.js',
    ],
  ],
]);

function die(message) {
  process.stderr.write(`[gen-speclang-skeleton] FAILED: ${message}\n`);
  process.exit(2);
}

// ---------------------------------------------------------------- TypeScript 装载

function loadTypeScript() {
  const bases = [
    path.join(PKG_DIR, 'index.js'),
    path.join(REPO_ROOT, 'index.js'),
    path.join(HERE, 'index.js'),
  ];
  const paths = [PKG_DIR, REPO_ROOT, HERE];
  for (const base of bases) {
    try {
      const req = createRequire(pathToFileUrl(base));
      const resolved = req.resolve('typescript', { paths });
      // typescript 是 CJS 包，用 require 取默认导出最稳（不依赖 ESM interop 的具名导出探测）。
      return req(resolved);
    } catch {
      /* 继续尝试下一个基准 */
    }
  }
  return null;
}

function pathToFileUrl(p) {
  return `file:///${p.replace(/\\/g, '/')}`;
}

const ts = loadTypeScript();
if (!ts) {
  die(
    '无法解析 typescript（devDependency）。请在含 node_modules 的仓内运行：\n' +
      `  cd ${REPO_ROOT}\n  npm --prefix packages/dsh-punky-swarm install\n` +
      '本生成器刻意不做「正则兜底」——正则猜签名会在 `export const x = () => …` 这类写法上漂。'
  );
}

// ---------------------------------------------------------------- 文件遍历

function walkJs(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJs(abs, out);
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(abs);
  }
  return out;
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function norm(text) {
  return text.replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- 语法级抽取

function hasModifier(node, kind) {
  if (!ts.canHaveModifiers(node)) return false;
  const mods = ts.getModifiers(node) ?? [];
  return mods.some((m) => m.kind === kind);
}

// 参数文本必须走 printer，但**注释策略要分型**（finding `GAP-6`，2026-12-06 用户裁决 `Q-2 = B`）：
//   · **叙述型**注释（`// …`、不含 `@type` 的 `/* … */`）必须剥 —— 源码里多行解构参数常夹带叙事，
//     直接进签名行就是把正文混进骨架（本批明令禁止，也是 `e2` 收敛要修掉的那 6 行）。
//   · **类型断言型**注释（`/** @type … */`）必须**保留** —— 它是签名的一部分语义
//     （`installWritePathGuard({…} = /** @type {any} */ ({}))`）；剥掉会让骨架与源码字面不同形，
//     读者按 `@L` 锚回源会看到差一行。
//   ⇒ 先用 keepComments 打印，再 `stripNarrative` 只留含 `@type` 的块注释。
//   反证（可复跑）：`grep -c '@type' openspec/specs/as-built/guard/spec.yaml` 改前 **0**、改后 **≥1**。
const PRINTER = ts.createPrinter({ removeComments: false });

const TYPE_ASSERT_RE = /@type\b/;

/**
 * 剥掉叙述型注释、保留类型断言型块注释。**引号感知**（逐字符扫描）：
 * 不能用「行注释正则」直接干 —— 参数缺省值里的 `'http://…'` 会被当成行注释吃掉后半行。
 */
function stripNarrative(text) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\') { out += next ?? ''; i += 2; continue; }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; out += ch; i += 1; continue; }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      out += ' ';
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      const block = text.slice(i, stop);
      out += TYPE_ASSERT_RE.test(block) ? block : ' ';
      i = stop;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function paramText(sourceFile, fnLike) {
  const params = fnLike.parameters ?? [];
  if (params.length === 0) return '';
  const printed = params.map((p) => PRINTER.printNode(ts.EmitHint.Unspecified, p, sourceFile)).join(', ');
  return norm(stripNarrative(printed));
}

function isFunctionLike(node) {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

/**
 * 抽取单文件的导出面与相对 import 依赖。
 * 返回 { rel, area, exports: [{name, signature, line}], deps: [rel...], declSeen }
 * declSeen 与 exports.length 必须相等（自检：防止「认出了语句却漏推条目」）。
 */
function extractFile(abs) {
  const rel = toPosix(path.relative(LIB_DIR, abs));
  const source = fs.readFileSync(abs, 'utf8');
  const sourceFile = ts.createSourceFile(abs, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const lineOf = (node) => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

  const exports = [];
  const deps = [];
  let declSeen = 0;

  for (const statement of sourceFile.statements) {
    // --- 相对 import ⇒ 依赖边（解析到文件的用模块 id，解析不了的直接报错，绝不静默丢弃）
    if (ts.isImportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
      const specifier = statement.moduleSpecifier.text;
      if (specifier.startsWith('.')) {
        const target = path.resolve(path.dirname(abs), specifier);
        if (!fs.existsSync(target)) die(`${rel}: 相对 import 无法解析到文件 —— ${specifier}`);
        deps.push(toPosix(path.relative(LIB_DIR, target)));
      }
      continue;
    }

    const exported = hasModifier(statement, ts.SyntaxKind.ExportKeyword);
    const isDefault = hasModifier(statement, ts.SyntaxKind.DefaultKeyword);

    if (exported && ts.isFunctionDeclaration(statement)) {
      declSeen += 1;
      const name = isDefault ? 'default' : statement.name ? statement.name.getText(sourceFile) : 'default';
      const asyncPrefix = hasModifier(statement, ts.SyntaxKind.AsyncKeyword) ? 'async ' : '';
      exports.push({ name, signature: `${asyncPrefix}${name}(${paramText(sourceFile, statement)})`, line: lineOf(statement) });
      continue;
    }

    if (exported && ts.isClassDeclaration(statement)) {
      declSeen += 1;
      const name = isDefault ? 'default' : statement.name ? statement.name.getText(sourceFile) : 'default';
      exports.push({ name, signature: `class ${name}`, line: lineOf(statement) });
      continue;
    }

    if (exported && ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        declSeen += 1;
        const name = declaration.name.getText(sourceFile);
        const init = declaration.initializer;
        if (init && isFunctionLike(init)) {
          const asyncPrefix = hasModifier(init, ts.SyntaxKind.AsyncKeyword) ? 'async ' : '';
          exports.push({ name, signature: `${asyncPrefix}${name}(${paramText(sourceFile, init)})`, line: lineOf(declaration) });
        } else {
          // 非函数导出（常量/对象/缓存）：签名只有绑定名，不猜结构。
          exports.push({ name, signature: name, line: lineOf(declaration) });
        }
      }
      continue;
    }

    if (ts.isExportDeclaration(statement)) {
      if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          declSeen += 1;
          const name = element.name.getText(sourceFile);
          exports.push({ name, signature: name, line: lineOf(element) });
        }
      } else if (!statement.exportClause) {
        // `export * from '…'`：仓内当前零例；一旦出现即命名不可静态确定，记 `*` 并由自检兜住。
        declSeen += 1;
        exports.push({ name: '*', signature: `* from ${norm(statement.moduleSpecifier.getText(sourceFile))}`, line: lineOf(statement) });
      }
      continue;
    }

    if (ts.isExportAssignment(statement)) {
      declSeen += 1;
      const expression = statement.expression;
      if (expression && isFunctionLike(expression)) {
        exports.push({ name: 'default', signature: `default(${paramText(sourceFile, expression)})`, line: lineOf(statement) });
      } else {
        exports.push({ name: 'default', signature: 'default', line: lineOf(statement) });
      }
      continue;
    }
  }

  return { rel, exports, deps, declSeen, abs };
}

// ---------------------------------------------------------------- 分区

function moduleIdOf(rel) {
  return rel.replace(/\.js$/, '').replace(/\//g, '-');
}

function capabilityOf(rel) {
  for (const [capability, files] of PINNED_CAPABILITIES) {
    if (files.includes(rel)) return capability;
  }
  const segments = rel.split('/');
  return segments.length > 1 ? segments[0] : 'lib-root';
}

// ---------------------------------------------------------------- YAML 渲染（自研最小发射器）

function yamlScalar(value) {
  if (value === '') return "''";
  if (/^[A-Za-z0-9_./@-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "''")}'`;
}

function renderSpec(capability, modules, filePaths) {
  const lines = [];
  lines.push('# SpecLang as-built 骨架 —— 自动生成，请勿手改');
  lines.push('# 生成器：openspec/tools/gen-speclang-skeleton.mjs');
  lines.push('# 重生成：node openspec/tools/gen-speclang-skeleton.mjs');
  lines.push('# 幂等校验：node openspec/tools/gen-speclang-skeleton.mjs --check');
  lines.push('# 手写位：behavioral_contracts（api_specs / use_case_specs）与 ui_layout —— 骨架期只留空标题');
  lines.push(`# 覆盖：${capability} · ${modules.length} 模块 / ${modules.reduce((n, m) => n + m.signatures.length, 0)} 条签名`);
  lines.push(`version: ${SPEC_VERSION}`);
  lines.push('feature_context:');
  lines.push(`  feature_id: ${yamlScalar(`FEATURE-AS-BUILT-${capability.toUpperCase()}`)}`);
  lines.push('  source_event_ids: []');
  lines.push("  feature_goal: ''");
  lines.push('  success_signals: []');
  lines.push('  out_of_scope: []');
  lines.push('modularity_design:');
  lines.push('  modules:');
  for (const mod of modules) {
    lines.push(`    - module_id: ${yamlScalar(mod.moduleId)}`);
    lines.push("      responsibility: ''");
    if (mod.dependencies.length === 0) {
      lines.push('      dependencies: []');
    } else {
      lines.push('      dependencies:');
      for (const dep of mod.dependencies) lines.push(`        - ${yamlScalar(dep)}`);
    }
    if (mod.signatures.length === 0) {
      lines.push('      main_api_signatures: []');
    } else {
      lines.push('      main_api_signatures:');
      for (const sig of mod.signatures) lines.push(`        - ${yamlScalar(sig)}`);
    }
    lines.push('      internal_states: []');
    // is_new 是机械字段：骨架期没有扩展叙事，取 true 以不触发 MC-7 的 extension_note 必填；
    // e3 手写时若判定为「扩展既有模块」，改 false 并补 extension_note。
    lines.push('      is_new: true');
    lines.push(`      implementation_file: ${yamlScalar(REPO_REL_PREFIX + mod.rel)}`);
  }
  lines.push('  shared_data_types: []');
  lines.push('behavioral_contracts:');
  lines.push('  api_specs: []');
  lines.push('  use_case_specs: []');
  lines.push('ui_layout:');
  lines.push('  screens: []');
  lines.push('reuse_and_boundary:');
  lines.push('  related_code_artifacts: []');
  lines.push('  api_dependency: []');
  lines.push('  extended_modules_summary: []');
  lines.push('  impacted_files:');
  lines.push('    modified:');
  for (const rel of filePaths) lines.push(`      - ${yamlScalar(REPO_REL_PREFIX + rel)}`);
  lines.push('    created: []');
  lines.push('traceability_and_validation:');
  lines.push('  pm_to_spec_trace: []');
  lines.push('  nl_to_intent_trace: []');
  // spec_to_code_trace 的左侧被 validator 当 contract_id 核（MC-3），骨架期无契约 ⇒ 必须留空；
  // module → implementation_file 的追溯已由 modularity_design.modules[].implementation_file 承载并被 MC-6 机检。
  lines.push('  spec_to_code_trace: []');
  lines.push('  spec_to_test_trace: []');
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------- 主流程

function build() {
  const absFiles = walkJs(LIB_DIR);
  if (absFiles.length === 0) die(`lib 目录下没有 .js：${LIB_DIR}`);

  const extracted = absFiles.map(extractFile);

  // 自检 1：每个文件「认出的导出声明数」必须等于「推出的条目数」
  for (const file of extracted) {
    if (file.declSeen !== file.exports.length) {
      die(`${file.rel}: 导出声明 ${file.declSeen} 条但只推出 ${file.exports.length} 条签名条目（抽取逻辑漏了某种语句形态）`);
    }
  }

  // 自检 2：PINNED 表里的文件必须真实存在
  const relSet = new Set(extracted.map((f) => f.rel));
  for (const [capability, files] of PINNED_CAPABILITIES) {
    for (const rel of files) {
      if (!relSet.has(rel)) die(`PINNED_CAPABILITIES['${capability}'] 指向不存在的文件：${rel}`);
    }
  }

  // 分区（partition：每个文件恰好进一个 capability）
  const byCapability = new Map();
  const moduleIdOwner = new Map();
  for (const file of extracted) {
    const capability = capabilityOf(file.rel);
    const moduleId = moduleIdOf(file.rel);
    if (moduleIdOwner.has(moduleId)) {
      die(`module_id 冲突：${moduleId} 同时来自 ${moduleIdOwner.get(moduleId)} 与 ${file.rel}`);
    }
    moduleIdOwner.set(moduleId, file.rel);
    if (!byCapability.has(capability)) byCapability.set(capability, []);
    byCapability.get(capability).push(file);
  }

  const fileToModuleId = new Map(extracted.map((f) => [f.rel, moduleIdOf(f.rel)]));

  const specs = [];
  let signatureEntries = 0;
  for (const capability of [...byCapability.keys()].sort()) {
    const files = byCapability.get(capability).sort((a, b) => (a.rel < b.rel ? -1 : 1));
    const modules = files.map((file) => {
      const dependencies = [...new Set(file.deps)].map((rel) => {
        const id = fileToModuleId.get(rel);
        if (!id) die(`${file.rel}: 依赖 ${rel} 不在 lib 扫描面内`);
        return id;
      });
      dependencies.sort();
      const signatures = file.exports.map((entry) => `${entry.signature} @L${entry.line}`);
      signatureEntries += signatures.length;
      return { moduleId: moduleIdOf(file.rel), rel: file.rel, dependencies, signatures };
    });
    specs.push({
      capability,
      modules,
      filePaths: files.map((f) => f.rel).sort(),
      content: renderSpec(capability, modules, files.map((f) => f.rel).sort()),
    });
  }

  // 自检 3：骨架条目数 == lib 导出面规模（声明数 + 具名再导出数）
  const exportSurface = extracted.reduce((n, f) => n + f.exports.length, 0);
  if (signatureEntries !== exportSurface) {
    die(`骨架条目数 ${signatureEntries} != lib 导出面 ${exportSurface}`);
  }

  return {
    specs,
    stats: {
      files: extracted.length,
      modules: extracted.length,
      signatures: signatureEntries,
      export_surface: exportSurface,
      capabilities: specs.length,
    },
  };
}

function listExistingSpecs() {
  if (!fs.existsSync(OUT_DIR)) return [];
  const out = [];
  for (const entry of fs.readdirSync(OUT_DIR, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (!entry.isDirectory()) continue;
    const specPath = path.join(OUT_DIR, entry.name, 'spec.yaml');
    if (fs.existsSync(specPath)) out.push({ capability: entry.name, specPath });
  }
  return out;
}

function main() {
  const checkMode = process.argv.includes('--check');
  const { specs, stats } = build();

  const banner =
    `[gen-speclang-skeleton] files=${stats.files} modules=${stats.modules} ` +
    `signatures=${stats.signatures} export_surface=${stats.export_surface} capabilities=${stats.capabilities}`;

  if (checkMode) {
    const drifted = [];
    const generated = new Set(specs.map((s) => s.capability));
    for (const spec of specs) {
      const specPath = path.join(OUT_DIR, spec.capability, 'spec.yaml');
      if (!fs.existsSync(specPath)) drifted.push(`MISSING ${toPosix(path.relative(REPO_ROOT, specPath))}`);
      else if (fs.readFileSync(specPath, 'utf8') !== spec.content) drifted.push(`CHANGED ${toPosix(path.relative(REPO_ROOT, specPath))}`);
    }
    for (const existing of listExistingSpecs()) {
      if (!generated.has(existing.capability)) drifted.push(`STALE ${toPosix(path.relative(REPO_ROOT, existing.specPath))}`);
    }
    process.stdout.write(`${banner}\n[gen-speclang-skeleton] mode=check drift=${drifted.length}\n`);
    for (const line of drifted) process.stdout.write(`  ${line}\n`);
    if (drifted.length === 0) {
      process.stdout.write('[gen-speclang-skeleton] idempotent: on-disk == generated (0 diff)\n');
      process.exit(0);
    }
    process.exit(1);
  }

  let written = 0;
  let unchanged = 0;
  for (const spec of specs) {
    const dir = path.join(OUT_DIR, spec.capability);
    const specPath = path.join(dir, 'spec.yaml');
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(specPath) && fs.readFileSync(specPath, 'utf8') === spec.content) {
      unchanged += 1;
      continue;
    }
    fs.writeFileSync(specPath, spec.content, 'utf8');
    written += 1;
  }
  process.stdout.write(`${banner}\n[gen-speclang-skeleton] mode=write written=${written} unchanged=${unchanged}\n`);
  for (const spec of specs) {
    process.stdout.write(
      `  openspec/specs/as-built/${spec.capability}/spec.yaml  modules=${spec.modules.length} signatures=${spec.modules.reduce((n, m) => n + m.signatures.length, 0)}\n`
    );
  }
}

main();
