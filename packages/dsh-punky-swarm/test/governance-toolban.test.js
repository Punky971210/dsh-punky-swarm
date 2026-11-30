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

// 第三类判定面（工具黑名单 → 写通道路由）专项测试（2026-09-14 用户裁决 Q1=A/Q2=A/Q3/Q4/Q5=B）：
//   F 段：判定内核 judgeFileWriteCommand 正反成对（写动作命中 / 执行·构建·只读放行 / 引号掩码 / fail-closed）
//   K 段：kernel 裁决接线（toolBan 命中 → 与 rules 同列汇入 → DENY(P2) + ruleRefs + 纠正文本）
//   R 段：resolve 装载语义（inline 热加载通道 / preset 展开 / 拼接 / 重复 id 回退 / 未知 behavior fail-closed）
//   A 段：装配级端到端（静态 preset 引用生效 + runtime.json 热更免重启生效 + 坏条目载入期告警）
// harness 形态对齐 governance-preset-config.test.js（assemblyCtx/freshRoot/writeRuntime/execOf）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyPatchRows as apply } from './helpers/panel-row.mjs';
import {
  judgeFileWriteCommand, judgeWaitSleepCommand, matchToolBan, WRITE_CHANNEL_HINT,
  UNIMPLEMENTED_BEHAVIOR_REASON_PREFIX, UNKNOWN_VIOLATION_CODE,
} from '../lib/guard/tool-ban.js';
import { createGovernanceKernel } from '../lib/guard/kernel.js';
import { resolveGovernanceConfig } from '../lib/governance/config.js';
import { loadPresetTable } from '../lib/governance/preset-loader.js';
import { readRefusals } from '../lib/governance/receipt-store.js';
// 【A-4 补体（2026-11-29）】子装配床三件：watcher（boot 载入 + 热更通道）、hook 入口（挂载面）、fakeCtx。
import { createConfigWatcher } from '../lib/hot/config-watch.js';
import { installGovernanceHook } from '../lib/guard/wiring.js';
import { writeRuntime, assemblyCtxHostFull, fakeCtx } from './helpers/gate-fixture.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HOT_SETTLE = 200;
const HOT_SLEEP = 1500;

/** 有界等待（禁裸 sleep 定结论：谓词满足即返回，超时返回 false 由调用方判红）。 */
async function waitFor(predicate, { timeoutMs = 1500, intervalMs = 25 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (predicate()) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

// 最小合法黑名单条目（与 presets/hook-rules/l3-tool-ban.json 的 L3-W01 同构）
function banEntry(id, over = {}) {
  return {
    id, tool: 'pwsh', behavior: 'file-write', code: id, category: 'hard',
    message: `[preset L3] ${id} 测试条目：pwsh 命令含文件写动作`,
    ...over,
  };
}

// ── F 段：判定内核（纯函数，零 IO）──

const HIT_CASES = [
  ['Set-Content -Path a.txt -Value x', '写动词 cmdlet'],
  ['Out-File -FilePath a.txt', 'Out-File'],
  ['"hello" > a.txt', '重定向'],
  ['echo x >> log.txt', '追加重定向'],
  ['Get-Content a.txt | Set-Content b.txt', '管道中段的写 cmdlet'],
  ['rm -rf tmp', '段首 rm'],
  ['New-Item -ItemType File -Path a.txt', 'New-Item'],
  ['Remove-Item a.txt', 'Remove-Item'],
  ['Copy-Item a b', 'Copy-Item'],
  ['mkdir out', 'mkdir'],
  ['$c = Set-Content -Path a -Value x', '赋值前缀剥离后仍判写'],
  ['Get-ChildItem | Out-File list.txt', '管道末段写文件'],
  ['Set-Content "a > b" -Value x', 'cmdlet 在引号外（引号内字符不参与）'],
  ['Set-Content "a.txt', '未闭合引号 → fail-closed 按写处理'],
];

test('F-1 命中面：写文件动作（重定向 / 写动词 cmdlet / 段首写命令名）逐条命中', () => {
  for (const [cmd, tag] of HIT_CASES) {
    const v = judgeFileWriteCommand(cmd);
    assert.equal(v.hit, true, `应命中（${tag}）: ${cmd} → ${JSON.stringify(v)}`);
    assert.ok(typeof v.reason === 'string' && v.reason.length > 0, '命中理由非空（入收据可溯源）');
  }
});

const MISS_CASES = [
  ['Get-ChildItem -Recurse -Filter *.ts', '目录列举'],
  ['git status --porcelain', 'git 只读'],
  ['npm run build', '构建（tsc 落盘由构建进程自己做）'],
  ['npm test', '测试'],
  ['node scripts/build.mjs', '脚本执行'],
  ['tsc -p tsconfig.json', '编译'],
  ['Get-Content a.txt', '读文件'],
  ['Select-String -Path a.ts -Pattern "Set-Content"', '引号内提到 cmdlet 不误拦'],
  ['Write-Output "a > b"', '引号内重定向不误拦'],
  ['cmd /c foo 2>&1', '流合并（2>&1）不算落盘'],
  ['echo hello', '纯输出'],
  ['git log --oneline -5', 'git 只读'],
];

test('F-2 放行面：执行 / 构建 / 测试 / 只读命令与引号内文本一律放行（Q3/Q6 收窄口径）', () => {
  for (const [cmd, tag] of MISS_CASES) {
    const v = judgeFileWriteCommand(cmd);
    assert.equal(v.hit, false, `应放行（${tag}）: ${cmd} → ${JSON.stringify(v)}`);
  }
});

test('F-3 边界：空 / 非字符串 / 空白命令不命中（无写动作可判）', () => {
  for (const bad of ['', '   ', undefined, null, 42, {}]) {
    assert.equal(judgeFileWriteCommand(bad).hit, false, `非命令形态不命中: ${JSON.stringify(bad)}`);
  }
});

test('F-4 matchToolBan：工具名 / 行为面 fail-closed / 缺 code 退路 / 无条目零命中', () => {
  const entries = [banEntry('L3-W01')];
  const hit = matchToolBan(entries, { name: 'pwsh', arguments: { command: 'Set-Content -Path a -Value x' } });
  assert.deepEqual(hit.ruleRefs, ['L3-W01']);
  // 数量 → 身份集合（G1，外部锚 = 条目 id L3-W01）：既证「命中 1 条」，也证命中的是哪条 code
  assert.deepEqual(hit.violations.map((v) => v.code), ['L3-W01'],
    '命中 violation 集须恰为 L3-W01（实际: [' + hit.violations.map((v) => v.code).join(', ') + ']）');
  assert.equal(hit.violations[0].category, 'hard');
  assert.match(hit.violations[0].message, /改用 edit \/ write/);
  // 工具名不匹配（bash 未登记）→ 不命中（行为面非法也不外延到别的工具）
  assert.deepEqual(matchToolBan(entries, { name: 'bash', arguments: { command: 'Set-Content a' } }).ruleRefs, []);
  assert.deepEqual(matchToolBan([banEntry('L3-W10', { behavior: 'bogus' })],
    { name: 'bash', arguments: { command: 'rm -rf a' } }).ruleRefs, [],
  '工具名不匹配仍是零命中（fail-closed 只收在「条目工具名已匹配」的口上）');
  // 命令干净 → 不命中
  assert.deepEqual(matchToolBan(entries, { name: 'pwsh', arguments: { command: 'Get-ChildItem' } }).ruleRefs, []);
  // 无 command 字段（非 shell 形态）→ 不命中
  assert.deepEqual(matchToolBan(entries, { name: 'pwsh', arguments: {} }).ruleRefs, []);
  // 空 / 缺省条目 → 零命中
  assert.deepEqual(matchToolBan(undefined, { name: 'pwsh', arguments: { command: 'rm a' } }).ruleRefs, []);
  assert.deepEqual(matchToolBan([], { name: 'pwsh', arguments: { command: 'rm a' } }).ruleRefs, []);
});

// F-5（2026-09-15 B1）：未知 / 缺失 behavior ⇒ **fail-closed 命中**（此前 hit:false = fail-open 逃逸面）
test('F-5 未知 / 缺失 behavior ⇒ fail-closed 命中（对齐 readonly 面，拒绝文案写明行为面）', () => {
  const unknown = matchToolBan([banEntry('L3-W09', { behavior: 'interpreter-write' })],
    { name: 'pwsh', arguments: { command: 'rm -rf a' } });
  assert.deepEqual(unknown.ruleRefs, ['L3-W09'], '未知 behavior 不再静默放行（工具名已匹配即保守拒绝）');
  // 数量 → 身份集合（G1，外部锚 = 条目 id 退路 L3-W09）
  assert.deepEqual(unknown.violations.map((v) => v.code), ['L3-W09'],
    '命中 violation 集须恰为 L3-W09（实际: [' + unknown.violations.map((v) => v.code).join(', ') + ']）');
  assert.match(unknown.violations[0].message, new RegExp(UNIMPLEMENTED_BEHAVIOR_REASON_PREFIX), '拒绝文案写明行为面未实现（可溯源）');
  assert.match(unknown.violations[0].message, /interpreter-write/, '拒绝文案指名被告知的行为面值');
  assert.match(unknown.violations[0].message, /改用 edit \/ write/, '纠正文本照常携带');
  assert.equal(unknown.violations[0].code, 'L3-W09', '命中收据 code 非空');
  // 缺失 behavior（undefined / null）同口径 fail-closed
  for (const missing of [undefined, null]) {
    const v = matchToolBan([banEntry('L3-W08', { behavior: missing })],
      { name: 'pwsh', arguments: { command: 'rm -rf a' } });
    assert.deepEqual(v.ruleRefs, ['L3-W08'], `behavior=${String(missing)} ⇒ fail-closed 命中`);
  }
});

// F-6（2026-09-15 B1）：坏条目命中后 code 不留空——条目 id 退路 / 无 id 落显式 unknown
test('F-6 缺 code 条目命中：code 退路 = 条目 id，无 id 才落 unknown（拒绝文案绝不留空）', () => {
  const noCode = matchToolBan([banEntry('L3-W07', { code: undefined })],
    { name: 'pwsh', arguments: { command: 'rm -rf a' } });
  // 数量 → 身份集合（G1，外部锚 = 条目 id 退路 L3-W07）
  assert.deepEqual(noCode.violations.map((v) => v.code), ['L3-W07'],
    '缺 code 不影响命中判定：violation 集须恰为 L3-W07（实际: [' + noCode.violations.map((v) => v.code).join(', ') + ']）');
  assert.equal(noCode.violations[0].code, 'L3-W07', '缺 code → 退路为条目 id（与 ruleRefs 同源可回查）');
  const noCodeNoId = matchToolBan([{ tool: 'pwsh', behavior: 'file-write', message: 'm' }],
    { name: 'pwsh', arguments: { command: 'rm -rf a' } });
  // 数量 → 身份集合（G1，外部锚 = 引擎常量 UNKNOWN_VIOLATION_CODE）
  assert.deepEqual(noCodeNoId.violations.map((v) => v.code), [UNKNOWN_VIOLATION_CODE],
    '无 id 无 code ⇒ violation 集须恰为显式 unknown（实际: [' + noCodeNoId.violations.map((v) => v.code).join(', ') + ']）');
  assert.equal(noCodeNoId.violations[0].code, UNKNOWN_VIOLATION_CODE, '无 id 无 code → 显式 unknown（不传 undefined）');
  assert.notEqual(noCodeNoId.violations[0].code, undefined, '拒绝文案 code 不再为 undefined');
  const emptyCode = matchToolBan([banEntry('L3-W06', { code: '' })],
    { name: 'pwsh', arguments: { command: 'New-Item a.txt' } });
  assert.equal(emptyCode.violations[0].code, 'L3-W06', '空串 code 同按缺失处理');
});

// ── K 段：kernel 裁决接线 ──

test('K-1 toolBan 命中 → 与 rules 同列汇入 → DENY(P2) + ruleRefs + 纠正文本', () => {
  const kernel = createGovernanceKernel(resolveGovernanceConfig({ toolBan: [banEntry('L3-W01')] }));
  const d = kernel.decide({ name: 'pwsh', arguments: { command: 'Set-Content -Path a.txt -Value x' } });
  assert.equal(d.primitive, 'DENY');
  assert.equal(d.priority, 2, 'hard → P2');
  assert.deepEqual(d.ruleRefs, ['L3-W01']);
  assert.match(d.reason, /P2/);
  assert.match(d.reason, /改用 edit \/ write \/ str-replace-editor/, '拒绝正文携带写通道路由纠正文本');
  // 只读命令透传（Q2：pwsh 只读放行）
  assert.equal(kernel.decide({ name: 'pwsh', arguments: { command: 'Get-ChildItem -Recurse' } }).primitive, 'ALLOW');
});

test('K-2 零拦截基线：rules 空 + toolBan 空 → decide 恒 ALLOW（出厂默认不变）', () => {
  const kernel = createGovernanceKernel(resolveGovernanceConfig({}));
  assert.equal(kernel.decide({ name: 'pwsh', arguments: { command: 'Set-Content -Path a -Value x' } }).primitive, 'ALLOW');
});

test('K-3 两类判定面共存：同调用 rules 与 toolBan 双命中 → ruleRefs 两条保序', () => {
  const rule = {
    id: 'R-TEST', tools: ['pwsh'],
    match: { path: '/command', op: 'regex', pattern: 'Set-Content' },
    violations: [{ code: 'R-TEST', category: 'manual_review', message: '参数级规则命中' }],
  };
  const kernel = createGovernanceKernel(resolveGovernanceConfig({ rules: [rule], toolBan: [banEntry('L3-W01')] }));
  const d = kernel.decide({ name: 'pwsh', arguments: { command: 'Set-Content -Path a -Value x' } });
  assert.deepEqual(d.ruleRefs, ['L3-W01', 'R-TEST'], 'toolBan 命中先行、参数规则随后（保序）');
  assert.equal(d.primitive, 'DENY', 'hard（toolBan）优先于 manual_review');
});

test('K-4 条目可显式改档：category manual_review → REQUIRE_APPROVAL（不外延默认档语义）', () => {
  const kernel = createGovernanceKernel(resolveGovernanceConfig({ toolBan: [banEntry('L3-W99', { category: 'manual_review' })] }));
  const d = kernel.decide({ name: 'pwsh', arguments: { command: 'Remove-Item a.txt' } });
  assert.equal(d.primitive, 'REQUIRE_APPROVAL');
  assert.equal(d.priority, 1);
});

// K-5（2026-09-15 B1）：未知 behavior 的**双层**防线——装载层拒载（resolve 回退空表 + warn），
//   运行期（快照直喂内核的旁路/旧快照场景）fail-closed 命中 ⇒ DENY
test('K-5 未知 behavior：装载层拒载 + 内核层 fail-closed 命中（双层防线，均无透传）', () => {
  // 第一层：inline 通道装载期拒绝（坏条目不入表）
  const warns = [];
  const resolved = resolveGovernanceConfig({ toolBan: [banEntry('L3-W09', { behavior: 'interpreter-write' })] }, { warn: (m) => warns.push(m) });
  assert.deepEqual(resolved.toolBan, [], '装载层拒载未知 behavior（回退空表）');
  assert.ok(warns.some((m) => /behavior 非法: interpreter-write/.test(m)), '装载层告警指名原因');
  assert.equal(createGovernanceKernel(resolved).decide({ name: 'pwsh', arguments: { command: 'rm -rf tmp' } }).primitive, 'ALLOW',
    '回退空表 = 零拦截（不静默武装，也不误伤）');
  // 第二层：绕过装载层直喂内核（旧快照 / 内联构造）⇒ 运行期 fail-closed 命中
  const kernel = createGovernanceKernel({ ...resolved, toolBan: [banEntry('L3-W09', { behavior: 'interpreter-write' })] });
  const d = kernel.decide({ name: 'pwsh', arguments: { command: 'rm -rf tmp' } });
  assert.equal(d.primitive, 'DENY', '运行期未知 behavior 不再透传 ALLOW');
  assert.deepEqual(d.ruleRefs, ['L3-W09']);
  assert.match(d.reason, new RegExp(UNIMPLEMENTED_BEHAVIOR_REASON_PREFIX), '拒绝正文含行为面未实现说明');
  assert.match(d.reason, /改用 edit \/ write/, '拒绝正文含写通道路由纠正文本');
  assert.equal(kernel.decide({ name: 'pwsh', arguments: { command: 'Get-ChildItem' } }).primitive, 'DENY',
    '未知 behavior 条目对所有命令 fail-closed（该行为面无法判定命令是否写盘）');
});

// ── R 段：resolve 装载语义（热加载通道 / preset 展开 / 回退纪律）──

const REAL = loadPresetTable();

test('R-1 inline 通道（热加载主干）：toolBan 进 resolved 快照 → 与空配置 JSON 不同（remount 判据成立）', () => {
  const empty = resolveGovernanceConfig({});
  const withBan = resolveGovernanceConfig({ toolBan: [banEntry('L3-W01')] });
  assert.deepEqual(empty.toolBan, []);
  // 数量 → 身份集合（G1，外部锚 = 条目 id L3-W01）
  assert.deepEqual(withBan.toolBan.map((e) => e.id), ['L3-W01'],
    'inline toolBan 集须恰为 L3-W01（实际: [' + withBan.toolBan.map((e) => e.id).join(', ') + ']）');
  assert.notEqual(JSON.stringify(empty), JSON.stringify(withBan),
    '快照差异 = index.js remountGovernanceHook 的比较判据（免重启热更由此成立）');
});

test('R-2 preset 展开：preset:l3-tool-ban → toolBan 1 条、rules 空（两类判定面分派）', () => {
  const c = resolveGovernanceConfig({ preset: ['l3-tool-ban'] }, { presetTable: REAL.table, presetBanTable: REAL.banTable });
  assert.deepEqual(c.toolBan.map((e) => e.id), ['L3-W01']);
  assert.deepEqual(c.rules, [], 'l3 面不产生参数规则');
  assert.equal(c.toolBan[0].tool, 'pwsh');
  assert.equal(c.toolBan[0].behavior, 'file-write');
});

test('R-3 preset + inline 保序拼接：preset 条目在前、inline 在后（两表各自拼接）', () => {
  const c = resolveGovernanceConfig(
    { preset: ['l2-resource', 'l3-tool-ban'], toolBan: [banEntry('MY-BAN-1', { behavior: 'file-write' })] },
    { presetTable: REAL.table, presetBanTable: REAL.banTable },
  );
  // 数量 → 身份集合（G1，外部锚 = preset 源的 id 序列）：证明「rules 面不受 toolBan 面影响」是逐条一致，不只是条数相同
  assert.deepEqual(c.rules.map((r) => r.id), REAL.table['l2-resource'].map((r) => r.id),
    'l2 规则面须照常逐条展开（rules 面不受 toolBan 面影响）');
  assert.deepEqual(c.toolBan.map((e) => e.id), ['L3-W01', 'MY-BAN-1'], 'preset 展开在前、inline 在后');
});

test('R-4 重复 id 回退：preset 的 L3-W01 + inline 同 id → 双面回退空表 + warn（宁空勿半）', () => {
  const warns = [];
  const c = resolveGovernanceConfig(
    { preset: ['l3-tool-ban'], toolBan: [banEntry('L3-W01')] },
    { presetTable: REAL.table, presetBanTable: REAL.banTable, warn: (m) => warns.push(m) },
  );
  assert.deepEqual(c.toolBan, [], '重复 toolBan id → 回退空表');
  assert.deepEqual(c.rules, [], '同一 resolve 内两类面一并回退（不部分武装）');
  assert.ok(warns.some((m) => /duplicate toolBan id 'L3-W01'/.test(m)), 'warn 定位重复 id: ' + warns.join(' | '));
});

test('R-5 未知 preset id 回退：preset 引用查无（两表皆无）→ 回退空表 + warn', () => {
  const warns = [];
  const c = resolveGovernanceConfig({ preset: ['no-such'] }, { presetTable: REAL.table, presetBanTable: REAL.banTable, warn: (m) => warns.push(m) });
  assert.deepEqual(c.rules, []);
  assert.deepEqual(c.toolBan, []);
  assert.ok(warns.some((m) => /未知 preset id 'no-such'/.test(m)));
});

// R-6（2026-09-15 B1）：inline 通道坏条目 ⇒ 载入期 warn **指名条目索引与原因** + 回退空表（非静默接收）
test('R-6 inline 坏条目：warn 指名 toolBan[i] 与原因，回退空表（不再静默武装进内核）', () => {
  const warns = [];
  const c = resolveGovernanceConfig(
    { toolBan: [{ id: 'BAD-1', behavior: 'interpreter-write' }, { tool: 'pwsh', behavior: 'file-write' }] },
    { warn: (m) => warns.push(m) },
  );
  assert.deepEqual(c.toolBan, [], '坏条目 ⇒ 回退空表（宁空勿半）');
  assert.ok(warns.some((m) => /inline toolBan 形状校验失败/.test(m) && /toolBan\[0\]\(BAD-1\)\.code/.test(m)),
    'warn 指名条目索引 0 + 条目 id + 缺失字段: ' + warns.join(' | '));
  assert.ok(warns.some((m) => /toolBan\[0\]\(BAD-1\)\.behavior 非法: interpreter-write/.test(m)), 'warn 指名未知 behavior 值');
  assert.ok(warns.some((m) => /toolBan\[1\]\.id 缺失/.test(m)), '缺 id 条目同样被点名（索引 1）');
  const clean = resolveGovernanceConfig({ toolBan: [banEntry('L3-W01')] }, { warn: (m) => warns.push('UNEXPECTED:' + m) });
  // 数量 → 身份集合（G1，外部锚 = 条目 id L3-W01）
  assert.deepEqual(clean.toolBan.map((e) => e.id), ['L3-W01'],
    '合法条目零形状差：toolBan 集须恰为 L3-W01（实际: [' + clean.toolBan.map((e) => e.id).join(', ') + ']）');
  assert.equal(warns.filter((m) => m.startsWith('UNEXPECTED')).length, 0, '合法 inline 表不产生任何告警');
});

// R-7（2026-09-15 B1）：inline 通道 id 唯一性同受校验（与 preset 分支同纪律）
test('R-7 inline 重复 id：接 validateToolBanTable → 回退空表 + warn 定位重复 id', () => {
  const warns = [];
  const c = resolveGovernanceConfig({ toolBan: [banEntry('DUP-1'), banEntry('DUP-1')] }, { warn: (m) => warns.push(m) });
  assert.deepEqual(c.toolBan, [], '重复 inline id ⇒ 回退空表');
  assert.ok(warns.some((m) => /duplicate toolBan id 'DUP-1'/.test(m)), 'warn 定位重复 id: ' + warns.join(' | '));
  // 两条通道对称性：preset 分支同样拒绝（对照断言，防止单侧回退）
  const wk = [];
  const viaPreset = resolveGovernanceConfig({ preset: ['l3-tool-ban'], toolBan: [banEntry('L3-W01')] },
    { presetTable: REAL.table, presetBanTable: REAL.banTable, warn: (m) => wk.push(m) });
  assert.deepEqual(viaPreset.toolBan, [], 'preset×inline 同 id 走 preset 分支回退（既有纪律不变）');
});

// ── A 段：装配级端到端（静态 preset 引用 + runtime.json 热更）──

// ── 装配级 fake ctx：`assemblyCtxHostFull()` 基线 + `preCount()`（取自 'helpers/gate-fixture.mjs'；F4 收敛，原 11 份同名副本）
function freshRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'punky-toolban-'));
}
function execOf(name, args, sessionId) {
  return {
    name, arguments: args,
    callId: 'call-' + name + '-' + Math.random().toString(36).slice(2, 8),
    ...(sessionId ? { agent: { session: { id: sessionId } } } : {}),
  };
}

test('A-3 提示文本常量与文档口径一致：WRITE_CHANNEL_HINT 指向在册写工具', () => {
  assert.match(WRITE_CHANNEL_HINT, /edit \/ write \/ str-replace-editor/);
  assert.match(WRITE_CHANNEL_HINT, /编码头/);
});

// A-4（2026-09-15 B1）：装配级 fail-closed——runtime.json 写坏条目 ⇒ boot 载入即 warn 指名条目、
//   hook 照常挂载（回退空表 = 零拦截，不因坏配置炸装配），随后热更合法条目照常生效
//   【2026-11-29 补体（此前只有注释、零用例体）】判据落在**子装配床**上，逐段与生产同源：
//     boot 载入 = `createConfigWatcher({root}).start()`（装配根用的同一个 watcher，含 `runtime.json` 初始
//     overlay 的逐键生效 + 坏键点名）；挂载 = `installGovernanceHook`（与 `lib/index.js` 同一入口）；
//     热更 = 同一 watcher 的 fs.watch → 防抖 → `onChange`（生产动作 = `applyConfigChange` 重挂，
//     本条断言其**输入面**：新快照里的合法条目已生效并能被内核判为 DENY）。
//   ⚠ 未覆盖面（缺口 **GAP-B-05**）：`lib/index.js#apply` 里由 onChange 驱动的**重挂动作**本身
//     （`installGovernanceHook` 的 dispose→re-mount 序列）需 `apply()`，本环境无宿主 SDK ⇒ 不在本条内。
test('A-4 装配级 fail-closed：坏 runtime.json 条目 ⇒ 载入 warn 指名 + 回退空表不炸 + hook 照挂；合法热更条目随后生效', async () => {
  const root = freshRoot();
  const warns = [];
  const logger = { info: () => {}, debug: () => {}, warn: (m) => warns.push(String(m)) };

  // ① boot 载入：runtime.json 写一条 behavior 未知的黑名单条目
  writeRuntime(root, {
    governance: { hook: { enabled: true, toolBan: [banEntry('BAD-1', { behavior: 'not-a-behavior' })] } },
  });
  const watcher = createConfigWatcher({ root, config: {}, logger, onChange: () => {} });
  const started = watcher.start();
  try {
    assert.ok(started?.snapshot?.governance?.hook,
      '前置：`governance` 顶层键须被 runtime.json 通道接受进快照（否则本条测不到坏条目路径）');
    // 坏条目：解析层 fail-closed ⇒ 回退空表 + warn 指名
    const resolveWarns = [];
    const resolvedBad = resolveGovernanceConfig(started.snapshot.governance.hook, { warn: (m) => resolveWarns.push(String(m)) });
    assert.deepEqual(resolvedBad.toolBan, [], 'A-4：坏条目 ⇒ 回退空表（= 零拦截；不因坏配置炸装配）');
    assert.ok(resolveWarns.some((m) => /BAD-1|toolBan\[0\]|not-a-behavior/.test(m)),
      'A-4：载入期 warn 须**指名**坏条目（实际 warn = ' + JSON.stringify(resolveWarns) + '）');

    // ② hook 照常挂载（用回退后的空表）：installed + pre 订阅在 + 写命令零拦截
    //   【写路径护栏独立开关 · 批 punky-writegate-config-20261130 · **判据 B**】本用例的判据是
    //   「坏配置**不得炸装配**」——它用 `hook.installed === true` 作装配成功的代理量。缺省关后该代理量
    //   如实转 `false`（写路径面确实没装），代理失效 ⇒ 夹具**显式打开**开关，让代理量重新可读；
    //   **不**把断言降级成 `inert === false`（那会把「装配完整」这件事从判据里删掉）。
    const hook = installGovernanceHook(fakeCtx(), {
      store: null,
      root,
      config: {
        governance: {
          hook: { enabled: true, writePathGuard: { enabled: true }, toolBan: resolvedBad.toolBan },
        },
      },
    });
    try {
      assert.equal(hook.installed, true, 'A-4：坏配置不得炸装配 —— hook 必须照常 mounted');
      // ③ 热更：把坏条目换成合法条目，走真实 fs.watch → 防抖 → onChange 通道
      const seen = [];
      const watcher2 = createConfigWatcher({ root, config: {}, logger, onChange: (payload) => seen.push(payload) });
      const boot2 = watcher2.start();
      try {
        assert.deepEqual(boot2.snapshot.governance.hook.toolBan.map((b) => b.id), ['BAD-1'],
          '前置：热更前快照里是坏条目原文（watcher 只做 overlay 合并，不在合并层判行为面）');
        writeRuntime(root, { governance: { hook: { enabled: true, toolBan: [banEntry('GOOD-1')] } } });
        const changed = await waitFor(() => seen.some((p) => p.key === 'governance'), { timeoutMs: HOT_SLEEP });
        assert.equal(changed, true, 'A-4：runtime.json 变更须经受 fs.watch → 防抖 → onChange 送达（超时 ' + HOT_SLEEP + 'ms）');
        const hotHook = resolveGovernanceConfig(seen.find((p) => p.key === 'governance').value.hook);
        assert.deepEqual(hotHook.toolBan.map((b) => b.id), ['GOOD-1'], 'A-4：热更后的合法条目须生效（不再是坏条目）');
        // 生效面：合法条目真的能被判定链命中（不是「登记了就算生效」）
        const kernel = createGovernanceKernel(hotHook);
        const d = kernel.decide({ name: 'pwsh', arguments: { command: 'Set-Content -Path a.txt -Value x' } });
        assert.equal(d.primitive, 'DENY', 'A-4：热更后的合法条目须真的判出 DENY（实际 ' + d.primitive + '）');
        assert.deepEqual(d.ruleRefs, ['GOOD-1'], 'A-4：裁决须溯源到热更进来的条目 id');
      } finally {
        watcher2.dispose();
      }
    } finally {
      hook.dispose();
    }
  } finally {
    watcher.dispose();
  }
});
// ═══════════════════════════════════════════════════════════════════════════════════
// DT-GAP-1 · T4：分隔符表驱动覆盖 tool-ban 两处 + `.ts` ↔ 回拷 `.js` 双跑一致性
//   （batch `punky-debt-fix-20261020` / lane `e2-test`；判据源 `plan/scope.md` §2 T4）
//
// 两处消费点（同一 `maskQuoted` + 同一套分隔符切段）：
//   ① 等待面 `judgeWaitSleepCommand`（wait-sleep 判定内核）；
//   ② 写盘面 `judgeFileWriteCommand`（file-write 判定内核）。
// 债面：`&` 作为命令分隔符时两处都必须切段——「只读前缀 & 违禁后缀」不得靠前缀掩护。
// 表结构（AC-4 阳性对照）：**同一张分隔符表**逐格给「后缀 = 违禁动作 ⇒ hit:true」与
//   「后缀 = 只读动作 ⇒ hit:false」两侧成对；另加「`&` 两侧只读 ⇒ 放行」的结构性阴性对照。
// 被检面 = `lib/guard/` 的护栏命令判定（wait-sleep / file-write 两族）；判据是「同分隔符下
//   后缀动作决定命中」，不是「见分隔符即拒」——故每组都配同分隔符的阴性对照。
// ═══════════════════════════════════════════════════════════════════════════════════

const TOOLBAN_SEPARATORS = [
  { name: '&', join: (a, b) => a + ' & ' + b },
  { name: '&&', join: (a, b) => a + ' && ' + b },
  { name: ';', join: (a, b) => a + ' ; ' + b },
  { name: '|', join: (a, b) => a + ' | ' + b },
  { name: '换行', join: (a, b) => a + '\n' + b },
];

test('T4-1 等待面（wait-sleep）：5 分隔符 × 「后缀 sleep⇒hit」「后缀只读⇒放行」成对', () => {
  for (const sep of TOOLBAN_SEPARATORS) {
    const hitCmd = sep.join('Get-ChildItem', 'sleep 5');
    const v = judgeWaitSleepCommand(hitCmd);
    assert.equal(v.hit, true, '[' + sep.name + '] 后缀 sleep 须命中: ' + JSON.stringify(hitCmd));
    assert.ok(String(v.reason).includes('sleep'), '[' + sep.name + '] 命中原因须点名 sleep 段: ' + v.reason);

    // **同分隔符阴性对照**：只换后缀 ⇒ 必须放行（否则「见分隔符即拒」不可证伪）
    const okCmd = sep.join('Get-ChildItem', 'Select-Object -First 1');
    assert.equal(judgeWaitSleepCommand(okCmd).hit, false,
      '[' + sep.name + '] 阳性对照：同分隔符后缀只读 ⇒ 放行: ' + JSON.stringify(okCmd));
  }
  // 结构性阴性对照：`&` 两侧只读 ⇒ 放行（证明命中的是后缀动作，不是 `&` 本身）
  assert.equal(judgeWaitSleepCommand('Get-ChildItem & Get-Date').hit, false, '阳性对照：`&` 两侧只读 ⇒ 放行');
});

test('T4-2 写盘面（file-write）：5 分隔符 × 「后缀写⇒hit」「后缀只读⇒放行」成对', () => {
  for (const sep of TOOLBAN_SEPARATORS) {
    const hitCmd = sep.join('Get-ChildItem', 'Set-Content -Path a.txt -Value x');
    assert.equal(judgeFileWriteCommand(hitCmd).hit, true, '[' + sep.name + '] 后缀写盘须命中: ' + JSON.stringify(hitCmd));

    const okCmd = sep.join('Get-ChildItem', 'Get-Date');
    assert.equal(judgeFileWriteCommand(okCmd).hit, false,
      '[' + sep.name + '] 阳性对照：同分隔符后缀只读 ⇒ 放行: ' + JSON.stringify(okCmd));
  }
  // 段首写命令名形态（与写指示符形态互补，与 command-exec 的 WRITE_HEADS 同口径）
  assert.equal(judgeFileWriteCommand('Get-ChildItem & rm -rf x').hit, true, '`&` 后缀段首 rm ⇒ 命中');
  assert.equal(judgeFileWriteCommand('Get-ChildItem & xargs rm').hit, false, '阳性对照：`rm` 在参数位 ⇒ 放行');
});
