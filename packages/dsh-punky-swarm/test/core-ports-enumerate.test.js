// core-ports「登记表键集合」判据（F-9 / 台账 FU-NEW-1）
//
// 口径依据：`docs/criteria-ledger.md` §1.6.3 选型表
//   · 第一行 —— 有**只读枚举导出**时，`import()` 读导出对象、断言**键存在性 / 键集合**（本文件 E-1..E-5）
//   · 第四行 —— 头注里的**可读表**（无结构化面）走字形口径，但必须锚**完整行首含注释符**，
//     并给「删一行必红」对照（本文件 E-6 / E-7）
//
// 为什么需要这个文件：`AC-3①`（端口键比对）此前**没有任何现役执行体** ——
//   原判据锚在 `^|` 而头注行首是 `//`（结构性 0 命中），修了字形也只是「可达但依赖排版」。
//   补 `listCorePorts()` 之后，键集合第一次成为**运行期可问的事实**。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  corePort, hasCorePort, listCorePorts, registerCorePort, unregisterCorePort,
} from '../lib/core-ports.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', 'lib', 'core-ports.js');

// 头注 9 键表的标准行形：`//   | 1 | \`config\` | …`（行首是注释符，选型表第四行要求锚它）
const HEADER_KEY_ROW_RE = /^\/\/\s*\|\s*\d+\s*\|\s*`([A-Za-z][A-Za-z0-9]*)`/gm;
const headersOf = (text) => [...text.matchAll(HEADER_KEY_ROW_RE)].map((m) => m[1]);

const PROBE_A = 'probe-alpha';
const PROBE_B = 'probe-beta';

/** 清空登记表（本文件自清；模块是 ESM 单例，跨用例共享同一 Map）。 */
function resetRegistry() {
  for (const k of listCorePorts()) unregisterCorePort(k);
}

test('E-1 空装配返回 []（不抛 PORT_NOT_READY —— 与 corePort 语义故意相反）', () => {
  resetRegistry();
  assert.deepEqual(listCorePorts(), [], '空登记表应返回空数组');
  // 对照：同一状态下 corePort('config') 必抛（证明两函数语义确实分家）
  assert.throws(() => corePort('config'), (e) => e.code === 'PORT_NOT_READY');
  assert.equal(hasCorePort('config'), false);
});

test('E-2 登记后按键可见，且保持**登记序**（不排序）', () => {
  resetRegistry();
  registerCorePort(PROBE_B, { id: 'b' });
  registerCorePort(PROBE_A, { id: 'a' });
  assert.deepEqual(listCorePorts(), [PROBE_B, PROBE_A], '必须保持登记序，排序会掩盖装配顺序');
});

test('E-3 摘除后从键集合消失（幂等：再摘一次返回 false 且集合不变）', () => {
  resetRegistry();
  registerCorePort(PROBE_A, { id: 'a' });
  assert.deepEqual(listCorePorts(), [PROBE_A]);
  assert.equal(unregisterCorePort(PROBE_A), true);
  assert.deepEqual(listCorePorts(), []);
  assert.equal(unregisterCorePort(PROBE_A), false);
  assert.deepEqual(listCorePorts(), []);
});

test('E-4 与 hasCorePort 逐键一致（两个读面不许分叉）', () => {
  resetRegistry();
  registerCorePort(PROBE_A, { id: 'a' });
  for (const k of [PROBE_A, PROBE_B]) {
    assert.equal(hasCorePort(k), listCorePorts().includes(k), `键 ${k} 在两读面上不一致`);
  }
});

test('E-5 返回**新数组**：改它不影响登记表（只读导出的边界）', () => {
  resetRegistry();
  registerCorePort(PROBE_A, { id: 'a' });
  const listed = listCorePorts();
  listed.push('injected-by-caller');
  listed.length = 0;
  assert.deepEqual(listCorePorts(), [PROBE_A], '调用方改返回值不得影响 REGISTRY');
});

test('E-6 头注表恰 9 个键，且键名集合 = 逐名冻结的那 9 个', () => {
  const keys = headersOf(readFileSync(SRC, 'utf8'));
  assert.equal(keys.length, 9, `头注表应恰 9 行，实得 ${keys.length}`);
  assert.deepEqual(
    [...keys].sort(),
    ['batchFeed', 'config', 'guard', 'hooks', 'httpSurface', 'panelSurface', 'presets', 'store', 'toolFace'],
    '头注表的键名集合与冻结清单不符（改表必须同步本断言与 lib/index.js 的登记段）',
  );
});

test('E-7 对照组：头注表**删一行**必须变红（判据有牙的证明）', () => {
  const text = readFileSync(SRC, 'utf8');
  const full = headersOf(text);
  assert.equal(full.length, 9);
  // 删掉 `guard` 那一行 ⇒ 只剩 8，条数断言必红
  const mutilated = text.replace(/^\/\/\s*\|\s*\d+\s*\|\s*`guard`.*$/m, '//   （此行被删，对照组构造）');
  const after = headersOf(mutilated);
  assert.equal(after.length, 8, '删一行后应只剩 8 —— 若仍为 9 说明正则有回溯或锚错，判据无牙');
  assert.ok(!after.includes('guard'));
});
