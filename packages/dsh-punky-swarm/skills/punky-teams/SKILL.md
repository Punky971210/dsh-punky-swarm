---
name: punky-teams
description: |
  蟛蜞模式团队技能总入口（**唯一宿主安装的团队技能**）：五支团队（software / video / design /
  writing / research）的选队路由、各队子技能索引、Leader 必做四件、以及产物与验收的共用约定。
  子技能按队分文件放 `references/teams/<team>.md`，**只写「这支团队需要哪些角色、每个角色分到什么任务」**。
  本技能与子技能都**不描述引擎使用细节**（建批参数、留痕工具、交接命令、门禁码一律不写），
  那些由引擎任务包与纪律给出。当需要决定"该用哪支团队"或"这队怎么分工"时加载本技能。
version: "2.0.0"
tags: ["team", "分工", "交付"]
---

# punky-teams · 团队技能总入口

> **本技能的写法红线（也是给维护者的）**
>
> - 只写**人怎么分工、交什么件、怎么算验收完**；
> - **不写**引擎怎么派活、怎么留痕、怎么卡门禁、用哪个命令 —— 那些写进纪律与引擎任务包，写在这里只会过期；
> - 角色一律**一人一文件**放在 `skills/<team>/references/roles/`，增删角色 = 增删文件。

---

## 一、选队路由

| 团队 | 什么时候用 | 子技能 | 状态 |
|---|---|---|---|
| **software-team** | 改代码 / 补测试 / 评审 / 验收 | `references/teams/software-team.md` | 就绪 |
| **video-team** | 出片：分镜 / 配音 / 动效 / 字幕 / 合成 | `references/teams/video-team.md` | 就绪 |
| design-team | 设计规格 / 配方 / 视觉资产工作流 | `references/teams/design-team.md` | 待重写（现读 `skills/design-team/SKILL.md`） |
| writing-team | 长文 / 论稿 / 改稿 / 审校 | `references/teams/writing-team.md` | 待重写（现读 `skills/writing-team/SKILL.md`） |
| research-team | 调研 / 取证 / 来源分级 / 覆盖矩阵 | `references/teams/research-team.md` | 就绪 |

> 一个任务只用一支团队；串行跨队时**分两次建批**，不在一批里混两队。

---

## 二、Leader 必做四件

1. **派活前把子任务拆细**：每个执行 lane 要有可逐项核对的子任务清单，粗一点没关系，但不能空。
2. **每完成一项留一次痕**：不许攒到最后一次补 —— 攒批后补的记录在复核时按「没留」处理。
3. **上游出件就交下游，下游确认收到才开工**：交接要写清交了什么、下游凭什么能开工。
4. **成员结束必须显式收口**：验收 lane 不会自己结束，不显式收口批次永远挂着。

> 这四件的命令与判据在包内 `presets/punky-preset/references/discipline.md`；本技能只提醒「别漏」。

---

## 三、产物与验收约定（全队通用）

- **三层落盘**：`plan/`（想清楚）→ `exec/<lane>/`（做出来）→ `audit/`（验过）。不新增别的顶层前缀。
- **plan 规格六标题**：正文必须含 `## 概述` / `## 问题` / `## 方案` / `## 需求` / `## 验收标准` / `## 约束`
  六个**裸标题行**（行首就是这串，不带编号、不带 `###`）；内容可以空，标题一个不能缺。
- **三者不互替**：六标题只管「标题齐不齐」（引擎按行首匹配、内容不校）；真要「需求 → 契约 → 实现」三层对账、或验收要声称「规格与实现一致」并拿一条能红能绿的命令作证据时，才引入 **SpecLang**（触发条件与骨架见 `software-team/references/engineering/spec-templates/README.md:6-11`；**只写计划、不做规格对账的批不必引入**，用适配层 `S-7` 记分口径即可）；**消费方契约摸底**（引擎 `presets/punky-preset/references/discipline.md` §9：消费宿主 API / 第三方 DSL / 框架扩展点时，对被消费方报错分支做的摸底，属 plan 层职责、exec 只 consume）是第三件事——它管「被消费方的约束」，不管标题形态，也不管三层对账。
- **任务包是唯一验收单元**：包外临时追加的要求一律回 plan 补包，不下口头指令。
- **执行简报 = 产出件 + 交接时写的断言**：不再单设一份简报文件。
- **验收看三样**：plan 定的判据、exec 交的件、audit 自己的复现读数（不转述上游）。
- **未决项只进 gap-list**（标 blocking / followup），不得以「继续调查」收尾。

---

## 四、维护纪律

1. 改**共用约定** → 改本文件；子技能发现复写了共用段落 = 删。
2. 改**某队角色** → 动 `skills/<team>/references/roles/`（一人一文件）＋同步该队子技能的角色表。
3. 改完自检：`node scripts/check-skill-frontmatter.mjs`（`name`/`description` 非空、围栏合法）
   ＋ `node --test test/engine-dispatch.test.js`（角色语料可解析、三段标题齐备）。
4. **新技能要进宿主**：本技能落进资产清单（`presets/punky-preset/asset-manifest.json` 与 `lib/assets.js` 的
   `DEFAULT_ASSETS` 两处同形同序）之前，宿主看不到它。
