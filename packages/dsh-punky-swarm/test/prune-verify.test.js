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

// 批 3 · 未接线导出删除辅助（N2/C1 激进档，docs/c1-wiring-audit-2026-09-22.md）：
//   枚举 lib 内指定符号的**残留引用**（供删除后核对清零；机器底稿，非行为测试）。
//
// ⚠ **名实锚（AD-03，本批加锚）**：本件 **≠ 清理逻辑校验**。「prune」在此处 = 「从代码里剪掉未接线导出」，
//   与 `lib/auditlog/sink.js` 的「按天龄/按总量删旧审计分卷」是**同形异义**：
//     · `pruneByTotal` 的行为覆盖在 `test/auditlog-sinkfid.test.js:164`（直调）＋ `:326-360`（断言）；
//     · `pruneByAge`（`lib/auditlog/sink-retention.js` 的定义；生产调用在 `lib/auditlog/sink-write.js` / `lib/auditlog/sink.js`）**全仓零行为覆盖**（e2 K4 实测：
//       阉成 `return 0` 后相关 4 件 37/37 全绿）⇒ 真覆盖缺口，登记下一批 `punky-auditlog-prune-coverage`。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 包根（**基于本文件位置**派生，不依赖 cwd —— e1 A1 实测：cwd=仓库根时 `lib` 解析成
 *  `D:\dsh\Punky-plugin-onto\lib` ⇒ ENOENT 假红）。 */
const PKG_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');

const PRUNED = [
  ['lib/engine/dispatch.js', 'parseLabel'],
  ['lib/bridge/lane-handle.js', 'sweepExpiredHandles'],
  ['lib/guard/state-store.js', 'clearSessionState'],
  // 【判读更正（2026-09-22；2026-10-23 批 punky-logfix-20261023 二次更正）】
  //   DEFAULT_ESCALATION_WINDOW_MS（escalation.js 同文件默认参数消费，生产在役）与
  //   auditlogStats（**探针真依赖**：test/auditlog-mount.test.js 解构导入并在多场景断言）已从删除清单移出并恢复。
  //   ⚠ 原句把「只算当日主卷路径」的那个 sink 导出与 auditlogStats 并列称「probe 依赖」= 失实：
  //     探针从未导入它（全仓零调用）；该导出已按 L-13（Q-21b）删除，**不属于「恢复」面**。
  //   此处**刻意不复写**该被删符号名 —— 批级判据要求它在 `lib/` 与 `test/` 零命中，复写即自相矛盾。
  ['lib/acps/registry-client.js', 'decryptEabCredential'],
  ['lib/acps/registry-client.js', 'API_BASE_PATH'],
  ['lib/acps/registry-client.js', 'ATR_BASE_PATH'],
  ['lib/acps/discovery-client.js', 'flattenAgentSkills'],
  ['lib/aip/agent-descriptor.js', 'ACS_REQUIRED_FIELDS'],
  ['lib/aip/agent-descriptor.js', 'ACS_SKILL_REQUIRED_FIELDS'],
  ['lib/aip/identity.js', 'isEntityAic'],
  ['lib/assembly/audit-blind-review.js', 'BLIND_REVIEW_ORDER'],
  ['lib/state/lane-exempt.js', 'DEFAULT_THRESHOLD_MULTIPLIER'],
  ['lib/state/machine.js', 'RATCHET_RULES'],
  ['lib/wave-plan.js', 'MANAGER_PLANS'],
  ['lib/schema.js', 'assertMemberTransition'],
  ['lib/schema.js', 'assertBatchTransition'],
  ['lib/artifact-types.js', 'artifactTypeOf'],
  ['lib/artifact-types.js', 'typesOfLayer'],
];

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

test('批 3 删除核对：被删符号在 lib/** 零引用（导出与残留一并清除，**含所属文件内**）', () => {
  const sources = libSources(join(PKG_ROOT, 'lib'));
  // 阳性前置（防「空名单 / 空扫描面」把本件退化成恒真）
  assert.equal(sources.length > 0, true, '扫描面为空 ⇒ 本件恒真（lib 路径变了？）');
  assert.equal(PRUNED.length > 0, true, '名单为空 ⇒ 本件恒真');
  assert.deepEqual(
    PRUNED.filter((e) => !Array.isArray(e) || e.length !== 2 || typeof e[0] !== 'string' || typeof e[1] !== 'string').map(String),
    [], '每个条目必须是 [文件, 符号] 二元组（结构坏了 ⇒ 该条目不可判）',
  );
  // 必含：条目所属文件**在场**者必须落在扫描面内 —— 否则扫描器漏树时该条目恒绿
  const scannedRel = sources.map((p) => p.replace(/\\/g, '/'));
  const outOfScan = [...new Set(
    PRUNED.map(([f]) => f).filter((f) => existsSync(join(PKG_ROOT, f)))
      .filter((f) => !scannedRel.some((p) => p.endsWith('/' + f))),
  )];
  assert.deepEqual(outOfScan, [], '条目所属文件在场却不在扫描面内（扫描器漏树 ⇒ 条目恒绿）：' + JSON.stringify(outOfScan));

  const residue = [];
  for (const [file, sym] of PRUNED) {
    for (const f of sources) {
      const t = readFileSync(f, 'utf8');
      const hits = t.split(sym).length - 1;
      // 【本批改造 F08】原式对**条目所属文件**放宽 1 次出现（`? 1 : 0`）⇒ 符号在其原文件被重新导出（回生）仍绿，
      //   这是本件唯一的「改宽失效」口子。改为**零容忍**（所属文件同样不许出现）：实测 18 项在全 lib
      //   （含各自文件）本就 0 命中 ⇒ 收紧不改读数、只堵口子。
      if (hits > 0) residue.push(sym + ' @ ' + f.replace(/\\/g, '/') + ' ×' + hits);
    }
  }
  assert.deepEqual(residue, [], '被删符号仍有 lib 引用（含所属文件内）：\n' + residue.join('\n'));
});
