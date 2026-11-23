# 记忆工具面映射（dsh-mneme → OpenViking）

> **状态**：`dsh-mneme` 已退役，宿主记忆载体为 **OpenViking**（`@openviking/dsh-memory-plugin`）。
> **用途**：旧文档/角色语料中出现的 `dsh-mneme` 与 `memory_save` / `memory_search` 一律按下表改写；本表是**唯一映射口径**，各文档不再各写各的。
> **裁决来源**：2026-11-23 用户裁决（记忆整理与复盘归档由 Leader 承接；`doc-manager` 角色作为旧设计弃用，引擎角色常量保留为存量批兼容名）。

## 一、工具映射表

| 旧（dsh-mneme，已失效） | 现（OpenViking，MCP 工具） | 用途 |
|---|---|---|
| `memory_save` | `mcp__openviking__remember` | 提交内容供长期记忆提取（写入侧） |
| `memory_search` | `mcp__openviking__search` | 带会话上下文的检索；`mode="context"` 出可注入块 |
| （无直接对应） | `mcp__openviking__find` | 免会话上下文的快速语义检索 |
| （无直接对应） | `mcp__openviking__read` / `write` / `edit` | 直接读写在 `viking://` 命名空间下的记忆与文档 |
| （无直接对应） | `mcp__openviking__forget` / `archive` | 可逆抑制（forget 隐藏于注入与检索；archive 仅隐藏于列表） |

## 二、语义字段映射（旧调用参数 → 现表达方式）

旧 `memory_save` 的类型化参数在新工具面没有一对一 API，改为**写进内容文本的语义标签**：

| 旧参数 | 现写法 |
|---|---|
| `type='history'` / `type='decision'` | 内容前置 `（type=history, ...）` / `（type=decision, ...）` |
| `importance=3` / `4` / `5` | 内容前置 `importance=N`（含义沿用旧打分，供检索排序参考） |
| `title='...'` | 内容首句写标题原文 |
| `content='...'` | 内容主体 |
| `source='batch:<id>/lane:<id>'` | 保留在内容尾部（约定式溯源，纪律 §0d） |

## 三、改写纪律

0. 🔴 **`mcp__*` 一律不得写进 role frontmatter 的 `tools.allow`**（硬约束，两侧同文：`cordis.patch.yml:313` / `presets/punky-preset/agent.cordis.yml:171`；另见 `lib/engine/suite.js:21`「`mcp__*` 不入表、不得扩到 deny 面」）。
   理由：`tools.allow` 会被 `roleToolVocabulary()` 收进全仓工具词汇表，而 `deriveDenyTools()` 用「词表 − 本角色 allow」做集合差 ⇒ 写进 MCP 名会把它变成**其它角色**的 deny 项，反禁别人。
   ⇒ 记忆工具的**可读指引**写在角色正文（prose，零消费点）与本映射表；**不写进 frontmatter allow 列表**。
1. **不得**在新文档里再写 `dsh-mneme` / `memory_save` / `memory_search`。**可验证口径**（字面「全仓 grep = 0」不可达，因 `reports/archive/**`、`docs/**`、`CHANGELOG.md` 等历史面保留原文）：
   - **扫描面**：`skills/**`、`presets/**`、`cordis.patch.yml`、`lib/**`
   - **白名单（允许命中）**：本文件全文；同行含「已退役」/「已弃用」/「已失效」标注的行；描述**旧行为**的历史注释（如 `lib/engine/dispatch-core.js:42-47` 的「旧行为（本批停用）」段）；`reports/archive/**`、`CHANGELOG.md`、`docs/**`
   - **期望读数**：扫描面内除白名单外 **0 命中**
2. 引用旧批次复盘结论时，照抄原文但加一句「原记录于 dsh-mneme，现已按本表映射」。
3. 记忆**写权归 Leader**：成员角色不承担记忆沉淀（原 `doc-manager` 职责已改派 Leader）。
4. 检索（读）面仍对成员开放：`mcp__openviking__search` / `find` 可按需使用。
5. 抑制动作可逆优先：能 `archive` / `forget` 的不要用 `delete`（`delete` 不可逆）。
