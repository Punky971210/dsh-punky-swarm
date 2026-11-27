// 旧基线删除后的**显式 RED 守卫**（批 `punky-dep-link-repair` / lane `e5-guard`，条目 E5-1 / E5-2 / E5-3）。
//
// 背景（为什么要这层，而不是直接读）：
//   `baselines/test-baseline.json` 已按用户裁决 Q-B（旧基线全废）删除，且 Q-C 裁决「新基线暂不落地」
//   ⇒ 本批**不可能**把闭包态做到 ✖0。而 `readBaseline()`（`scripts/baseline-snapshot-core.mjs:396-398`）
//   是 `JSON.parse(fs.readFileSync(...))`，缺文件即抛 ENOENT —— 那是「红得看不懂」而不是「红得可解释」：
//   报错只说 ENOENT，看不出这条红是**已裁决的已知面**（等修复批重冻基线）还是真实退化。
//
// 本模块给每个 `readBaseline` 承接点一条**前置显式守卫**：
//   · 文件缺席 ⇒ `assert.fail(<可归因消息>)`：点名裁决（Q-B）、点名修复出口（Leader 重冻）、点名禁 skip；
//   · 文件在场 ⇒ 原样 `readBaseline()`（**零行为变更**；修复批落新基线后这些用例自动回到原语义）。
//
// **不得**改成 `t.skip` / `{ skip: true }` / `{ skip: <条件> }`：静默跳过等于把「已裁决的面」藏进绿区。
//   Q-A 的「只记不管」管的是**本就不可达**的 skip 面（P-5 登记表 11 条），不含本面这 6 条。
//
// 谁在用（逐承接点见 `exec/e5-guard.md` 的承接表）：
//   `test/test-baseline.test.js`（8 处）/ `test/abort-dangling-and-warn-event.test.js`（1 处）
//   / `test/complete-outcomes-empty.test.js`（1 处）/ `test/complete-tier-gate-e2e.test.js`（1 处）
//   / `test/baseline-snapshot-cli.test.js`（sha tripwire 1 处，只用消息构造器）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BASELINE_REL_PATH, readBaseline } from '../../scripts/baseline-snapshot-core.mjs';

/** 基线相对 `root` 的绝对路径（与 `readBaseline` 默认 relPath 同源，防两处路径漂移）。 */
export function baselineAbsPath(root) {
  return path.join(root, BASELINE_REL_PATH);
}

/**
 * 缺席时的统一可归因消息。
 * @param {string} caller 承接点标识（如 `'e2-13 基线新鲜度'`），必须能反查到用例。
 */
export function baselineMissingMessage(caller) {
  return (
    `${caller}：${BASELINE_REL_PATH} 已按用户裁决 Q-B（旧基线全废）删除，`
    + '本批（punky-dep-link-repair）按 Q-C 不落新基线 ⇒ 显式 RED，禁静默 skip / 禁「缺则放行」。'
    + '修复出口：由 Leader 重跑 `node scripts/baseline-snapshot.mjs --reason "<事由>"` 重冻基线'
    + '（baselines/** 单写方 = Leader）后本用例自动恢复原语义。'
  );
}

/**
 * 断言基线在场（缺席即显式 RED）。返回绝对路径。
 * 在场时**不产生任何断言**（供「本来就自有存在性断言」的承接点复用消息与判定）。
 */
export function assertBaselinePresent(root, caller = 'readBaseline 承接点') {
  const abs = baselineAbsPath(root);
  if (!fs.existsSync(abs)) assert.fail(`${baselineMissingMessage(caller)}（缺：${abs}）`);
  return abs;
}

/**
 * `readBaseline` 的守卫版：缺席 ⇒ 显式 RED；在场 ⇒ 原样读取（零行为变更）。
 * @param {string} root 仓库根（`findRepoRoot(...)` 的结果）
 * @param {string} caller 承接点标识（写进失败消息，禁省略）
 */
export function requireBaseline(root, caller = 'readBaseline 承接点') {
  assertBaselinePresent(root, caller);
  return readBaseline(root);
}
