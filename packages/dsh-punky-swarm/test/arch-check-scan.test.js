// arch-check 扫描面判据（ERR-04 / ERR-01 的负向对照）
//
// 存在理由：`scripts/arch-check.mjs` 是架构棘轮门，却在 2026-12 之前**零单元测试**
//   （唯一引用是 `gate-lane-snapshot.test.js:26` 的一句注释），漏了什么都无人知。
//   本文件只锚「扫描面覆盖哪些形态」这一类有确定性信号的判据，不锚数字分布
//   （工具描述条数、白名单对数等会随批次变化的值一律不在此断言）。
//
// 三个被静默漏掉的形态（ERR-04，实测见 `scripts/arch-check.mjs` 的 CODE_RE/SPEC_RE 注释）：
//   ① side-effect `import '../b/y.js'`（无 `from`）
//   ② CJS `require('../b/y.js')`
//   ③ `.cjs` / `.mts` / `.cts` 文件（整个文件不进扫描）
// 以及一个假绿通道（ERR-01）：`lib/` 为空时 `files=0` 曾被判 `[ok]` exit 0。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

import { scanEdges, parseArch, judge } from '../scripts/arch-check.mjs';

const ARCH_EMPTY = 'mode: ratchet\ndomains:\n  a:\n  b:\nrules:\n  mode: ratchet\n  allowed:\n';

/** 在系统临时目录造一个最小包；调用方负责 rmSync 清理。 */
function makePkg(files) {
  const root = join(tmpdir(), `arch-check-t-${process.pid}-${Math.random().toString(36).slice(2)}`);
  for (const [rel, body] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, body, 'utf8');
  }
  return root;
}

/** 跑一次扫描并返回跨域边集合（pair 字符串，去重排序）。 */
function pairsOf(root) {
  const scan = scanEdges(root);
  assert.equal(scan.error, undefined, `扫描不应报错：${scan.error}`);
  return [...new Set(scan.edges.map((e) => e.pair))].sort();
}

test('S-1 side-effect `import "…"`（无 from）产生跨域边', () => {
  // 改前：SPEC_RE 只认 `from …` 与 `import(…)` ⇒ 本形态 specifiers=0、无边（静默漏）
  const root = makePkg({
    'lib/b/y.js': 'export const y = 1;\n',
    'lib/a/x.js': "import '../b/y.js';\nexport const x = 1;\n",
  });
  try {
    assert.deepEqual(pairsOf(root), ['a -> b']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('S-2 CJS `require("…")` 产生跨域边', () => {
  // 改前：同上，`require(` 不在 SPEC_RE 的 alternation 里 ⇒ 静默漏
  const root = makePkg({
    'lib/b/y.js': 'module.exports = { y: 1 };\n',
    'lib/a/x.js': "const { y } = require('../b/y.js');\nmodule.exports = { x: y };\n",
  });
  try {
    assert.deepEqual(pairsOf(root), ['a -> b']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('S-3 `.cjs` / `.mts` 文件本身参与扫描', () => {
  // 改前：CODE_RE 只认 .ts|.js|.mjs ⇒ 这两件整文件不读 ⇒ 里面的依赖一条都看不见
  const root = makePkg({
    'lib/b/y.js': 'export const y = 1;\n',
    'lib/a/x.cjs': "const { y } = require('../b/y.js');\nmodule.exports = { x: y };\n",
    'lib/a/z.mts': "import { y } from '../b/y.js';\nexport const z = y;\n",
  });
  try {
    // 两件同属 a 域 ⇒ 边集仍是 a -> b 一条（去重），但 specifiers 必须 ≥2 才证明两件都被读到
    const scan = scanEdges(root);
    assert.equal(scan.error, undefined);
    assert.deepEqual([...new Set(scan.edges.map((e) => e.pair))].sort(), ['a -> b']);
    assert.ok(scan.specifiers >= 2, `两件 .cjs/.mts 的依赖都应被数到，实得 specifiers=${scan.specifiers}`);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('S-4 对照组：ESM `from` 形态与 `.js` 扩展名照旧被扫（回归面）', () => {
  const root = makePkg({
    'lib/b/y.js': 'export const y = 1;\n',
    'lib/a/x.js': "import { y } from '../b/y.js';\nexport const x = y;\n",
  });
  try {
    const scan = scanEdges(root);
    assert.deepEqual([...new Set(scan.edges.map((e) => e.pair))].sort(), ['a -> b']);
    assert.equal(scan.specifiers, 1, '一条 from 说明符');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('S-5 同域内依赖不产生跨域边（判据不能把同域当越界）', () => {
  const root = makePkg({
    'lib/a/p.js': 'export const p = 1;\n',
    'lib/a/q.js': "import { p } from './p.js';\nexport const q = p;\n",
  });
  try {
    assert.deepEqual(pairsOf(root), []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('S-6 `lib/` 为空 ⇒ error（空扫描面不得判绿，ERR-01）', () => {
  // 改前：files=0 ⇒ judge 零 violations ⇒ `[ok]` exit 0，把「没东西可核」读成「没有越界」
  const root = makePkg({ 'lib/.keep': '' });
  try {
    const scan = scanEdges(root);
    assert.ok(scan.error, '空 lib 必须返回 error 而不是空扫描面');
    assert.match(scan.error, /未扫到任何可分析文件/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('S-7 白名单外的跨域边被判违规（judge 的牙还在）', () => {
  const root = makePkg({
    'lib/b/y.js': 'export const y = 1;\n',
    'lib/a/x.js': "import '../b/y.js';\n",
  });
  try {
    const scan = scanEdges(root);
    const arch = parseArch(ARCH_EMPTY);
    const v = judge(scan, arch);
    assert.deepEqual(v.newPairs, ['a -> b'], '白名单为空 ⇒ a -> b 应判为新对');
    assert.equal(v.violations.length, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
