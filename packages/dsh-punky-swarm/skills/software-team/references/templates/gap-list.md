# gap-list 骨架模板（唯一形态 · `audit/gap-list.md`）

> 用法：复制本文件到 `audit/gap-list.md`，**只替换占位符与样例行，不改节名、不改表头、不改顺序**。
> 五条硬规：① 四节名与顺序定死（`## 汇总` → `## blocking` → `## followup` → `## 验收结论`）；② 汇总表**恰五列**（强度档不另立列：它随条目走进「证据锚点」格，见下「证据强度档」）；③ 每条条目**四要素**齐（一句话实质 ＋ 核实状态 ＋ 可核锚点 ＋ 后果/对照组），其中**可核锚点内必带证据强度档**（`PROVED` / `SEMI_PROVED` / `UNKNOWN` 三值闭集，判定口径见下「证据强度档」）；④ 汇总行脱离正文可独立读懂；⑤ **机读结论行**：`## 汇总` 表后**必须**紧跟一行独立成行、行首锚定的 `SUMMARY:`（`blocking=<N> followup=<M> anchors=<K>/<N>`），一行一值、禁散文（口径同 `presets/punky-preset/references/discipline.md` §0k 的报告级机读行）。
> 归属由编号自证：跨批引用写 `编号@批次短码`（如 `G-01@impl`），不另立「归属」列。
> 禁编号区间行：不得用 `G-01..G-05`、`F-1～F-9` 一类区间一条带过 —— 区间行脱离正文不可读，正是本模板要治的退化形态；一条一行，逐条自足。
> 本文件的 2 条 `@demo` 样例行是**格式示范**（假数据）：照抄形态、替换内容；示范本身满足它声明的全部要求。

## 汇总

| 编号@批次短码 | 分级 | 一句话实质 | 核实状态 | 证据锚点 |
|---|---|---|---|---|
| `G-01@demo` | blocking | 条目只写编号时跨批读者读不出后果，会把「疑似」当「已存在缺口」排进施工 | 已核实 | `skills/punky-teams/references/teams/research-team.md:41`；`Select-String -Pattern 'gap-list.json' skills/punky-teams/references/teams` 命中 3 行（强度 `PROVED`） |
| `F-01@demo` | followup | 三支队伍的验收行仍只指向 `gap-list.json`，唯一骨架模板在那三支无人指名 | 已核实 | `skills/punky-teams/references/teams/video-team.md:58`；`Select-String -Pattern 'gap-list\.md' skills/punky-teams/references/teams` 命中 0 行（强度 `PROVED`） |

SUMMARY: blocking=1 followup=1 anchors=2/2.

> 上一行是**机读结论行**的模板位：必填字段 = `blocking=<N>`（`blocking` 条目数）、`followup=<M>`（`followup` 条目数）、`anchors=<K>/<N>`（别名 `anchors_verified`：带可重跑命令的条目数 / 条目总数）；值须按实际条目重算，一行一值、禁散文。汇总表**不加列**：强度档随条目走。

**证据强度档（三值闭集；随条目走，不进汇总表）**

| 档 | 判定口径（怎么核，不核「核出什么」） |
|---|---|
| `PROVED` | 命令原文已跑，读数**逐值命中**期望值（锚点行内附命令与命中数） |
| `SEMI_PROVED` | 命令原文已跑，读数**部分命中**或需人工剔除/归因才成立（须写明剔除了什么） |
| `UNKNOWN` | 命令**未跑**或**不可复跑**（环境不可达 / 构造不可表达）；该条须给补证计划，否则落回 `blocking` |

## blocking

### `G-01@demo` — 条目只写编号，跨批读者读不出后果

- **分级**：blocking（不满足即无法判定某条验收标准）
- **一句话实质**：条目只给标号时，跨批读者无法判断该条后果的严重度，于是把「疑似问题」当「已存在缺口」排进施工 —— 现象与后果各一句，脱离正文可读懂。
- **核实状态**：已核实（未核实的条目不得进排期）。
- **证据锚点**：可核锚点 = `skills/punky-teams/references/teams/research-team.md:41`（验收行只列 `audit/gap-list.json`，无骨架指名）；命令 `Select-String -Pattern 'gap-list.json' skills/punky-teams/references/teams` 期望命中 `3` 行（`research-team.md:41` ／ `video-team.md:58` ／ `software-team.md:46`）。（强度 `PROVED`：命令已跑，命中 `3` 行 = 期望值）
- **后果**：误排一条并不存在的缺口 ⇒ 白花一整个 lane，而真问题不动。
- **对照组**：红侧 = 汇总行只写 `| G-01@demo | blocking |` 两格（无实质、无锚点）⇒ 读不出后果；绿侧 = 本行形态（五列齐、实质 ＋ 锚点）。

## followup

### `F-01@demo` — 三支队伍模板的验收行无人指向唯一骨架

- **分级**：followup（其余一律此档）
- **一句话实质**：`punky-teams` 三支队伍的验收行只列 `gap-list.json`，md 骨架只在 `software-team` 被指名 ⇒ 那三支仍会各写各的骨架。
- **核实状态**：已核实。
- **证据锚点**：可核锚点 = `skills/punky-teams/references/teams/video-team.md:58`（验收行只列 `audit/gap-list.json`）；命令 `Select-String -Pattern 'gap-list\.md' skills/punky-teams/references/teams` 期望命中 `0` 行（三支均未指名骨架）—— 反向对照：同目录 `Select-String -Pattern 'gap-list.json'` 命中 `3` 行。（强度 `PROVED`：命令已跑，命中 `0` 行 = 期望值）
- **后果**：骨架覆盖率停在 1/4 支队伍，跨队阅读仍需重新识别形状。
- **对照组**：红侧 = 把三条压成区间行 `F-01@demo..F-03@demo` 一条带过（各自锚点全部丢失）；绿侧 = 一条一行、各带锚点（本行）。

## 验收结论

| 维度 | 读数 |
|---|---|
| blocking / followup | N / M（逐条有结论，禁留「待定」） |
| 未闭合项去向 | 全部在本文条目内，无第二载体 |
