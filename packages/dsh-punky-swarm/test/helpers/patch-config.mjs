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

// test/helpers/patch-config.mjs —— **`cordis.patch.yml` 解析**的共享单点（批 punky-debt-fix-20261202 · B-1 抽取）
// ─────────────────────────────────────────────────────────────────────────────
// 由来（真实批次缺陷 · 同族复制）：`patchConfigOf`（`test/assembly-schema.test.js`，`BL-5` 已换真 YAML 解析器）
//   与 `hookSubtreeOf`（`test/governance-config.test.js`，仍是 `BL-5` 修掉前的自研缩进树）是**同族两份实现**。
//   旧自研缩进树把 `key: |` / `key: >` 当普通标量赋值、**不推进缩进栈** ⇒ 块标量正文行会被当作邻键赋值：
//   `hook.enabled: false` 在前、`note: |` 正文写 `enabled: true` 在后 ⇒ 解析出 `hook.enabled === true`
//   （断言 PASS），而真 YAML 读 `false` ⇒ **可构造假绿**。
// 抽取缘由：本模块是该维度的**唯一实现**，两处消费方一律引用；后续新增 patch 解析需求复用（**禁再复制一份**）。
//
// **落点为什么是 `test/helpers/` 而不是 `lib/**` / `scripts/**`（硬理由，不是风格）**：
//   `yaml` 只在 `devDependencies`，而 `package.json` 的 `files` **含 `"scripts"`、不含 `test`**
//   ⇒ 共享件若落 `lib/**` 或 `scripts/**`，发布包会 import 一个不随包安装的 dev-only 依赖
//   ⇒ 消费者侧 `ERR_MODULE_NOT_FOUND`。`test/helpers/` 不进 `files`，天然无此风险。
//   这就是「`lib/**` 零 import」约束的真实内容：发布完整性，不是洁癖。
//
// 两个导出（最小面）：
//   ① `patchConfigOf(yamlText)` —— 整文件 → 顶层 patch 列表里引擎行（`id === 'dsh-punky-swarm'`）的 `.config`；
//   ② `hookSubtreeOf(yamlText)` —— 上者取 `governance.hook` 子树（旧实现的 fail-closed 语义保留，缺则抛错）。
import { parse as parseYaml } from 'yaml';

/**
 * 取 `cordis.patch.yml` 引擎行的 `config:` 子树 —— **真 YAML 解析器**（`yaml`，只进 `devDependencies`）。
 *
 * 【批 punky-audit-fix-20261202 · lane e4-yaml · BL-5】原自研缩进解析把 `key: |` / `key: >` 当普通标量
 * 赋值、**不推进缩进栈** ⇒ 块标量正文行会被当作邻键赋值：`aip.enabled: false` 在前、`note: |` 正文写
 * `enabled: true` 在后 ⇒ 解析出 `aip.enabled === true`（断言 PASS），而更早的文本正则
 * `/aip:\n\s+enabled: true/` 在该文本上**不命中**（旧红）⇒ 换尺子换来的是**净退化**。折叠标量 `>` 同构。
 * 真解析器下块标量正文不参与键解析，同族四盲区（块序列 / 内联嵌套数组 / `null` / 引号内 `#`）一并消失。
 *
 * 解析口径：整文件解析 → **顶层 patch 列表**（根序列项 ∪ 其 `insert:` 列表项；`config` / `plugins` 等
 * 子树不参与导航）里 `id === 'dsh-punky-swarm'` 的那一项 → `.config`。**不得**按「首个 `- id:`」抓取：
 * `cordis.patch.yml` 有嵌套 `- id:`（`agent-preset` 的 `config.plugins[*]` 等）。
 * @param {string} yamlText `cordis.patch.yml` 全文（调用方已归一化换行）
 * @returns {object} 引擎行 `config:` 子树
 */
export function patchConfigOf(yamlText) {
  // 仓库层有自定义标签（`disabled: !!js process.platform === 'win32'`），本文件零消费 ⇒ 静音其 warning
  const doc = parseYaml(yamlText, { logLevel: 'silent' });
  const topEntries = [];
  const collect = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) collect(item);
      return;
    }
    if (!node || typeof node !== 'object') return;
    topEntries.push(node);
    if (Array.isArray(node.insert)) for (const item of node.insert) collect(item);
  };
  collect(doc);
  const row = topEntries.find((e) => e.id === 'dsh-punky-swarm');
  if (!row) throw new Error('cordis.patch.yml 未找到 `id: dsh-punky-swarm` 引擎行');
  if (!row.config || typeof row.config !== 'object' || Array.isArray(row.config)) {
    throw new Error('cordis.patch.yml 引擎行缺 config: 子树');
  }
  return row.config;
}

/**
 * 取 `cordis.patch.yml` 的 `governance.hook` 子树（解析后断结构，不是整文件文本正则）。
 *
 * 断言口径：`Select-String 'throttle'` 命中只证明字符串在文件里，不证明旋钮落在 `governance.hook` 这一层
 *   （这条正是 AC-19 假绿的成因）⇒ 一律解析后取子树再断字段。
 *
 * **fail-closed**：`governance` 或 `hook` 缺席一律**抛错**，**禁**静默返回 `{}`（否则缺段会被读成「全默认」，
 *   断言随空对象静默通过 ⇒ 又一条假绿路径）。
 * @param {string} yamlText `cordis.patch.yml` 全文（调用方已归一化换行）
 * @returns {object} `governance.hook` 子树
 */
export function hookSubtreeOf(yamlText) {
  const cfg = patchConfigOf(yamlText);
  const gov = cfg.governance;
  if (!gov || typeof gov !== 'object' || Array.isArray(gov)) {
    throw new Error('cordis.patch.yml 未找到 `governance:` 子树');
  }
  const hook = gov.hook;
  if (!hook || typeof hook !== 'object' || Array.isArray(hook)) {
    throw new Error('cordis.patch.yml 的 governance 子树内未找到 `hook:` 子树');
  }
  return hook;
}
