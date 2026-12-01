---
name: design-team
description: |
  设计团队指引（团队层 skill，与 software-team 平级）：3 层 4 角色
  （plan `design-planner` / exec `workflow-builder`·`producer` / audit
  `workflow-auditor`）的职责与产物契约 + 设计侧能力层装配 —— 执行侧能力
  指向 `comfyui-use`（技能加载名 = frontmatter `name`；部署目录名保持
  `Comfyui-use`）的 Layer A（自研配方驱动：配方 → 参数槽 → 板1 comfy_*
  工具序列 → 质检 → 审计回执），Layer A 正文与 recipes/ 全树已迁入
  references/comfyui/。
  角色 → 技能的装配数据面**已整体退役**（2026-09-27 用户裁决 ＋ 批
  retire-team-chain-20260927 清尾，**进退役锁**）：引擎不再解析团队资产，
  **现行装配 = 引擎基线 ＋ 成员槽位 ＋ 指引**；本技能只写用途、职责与纪律。
  生产走**新批次**（`producer` lane 必须 consume audit 产物，审核通过才开产）。
  当需要确定设计团队某角色"是谁/能做什么/不能做什么/成功标准/输出格式"，
  或需要按配方驱动链路产出设计产物/图像底图时加载本技能。
version: "1.1.0"
kind: skill
triggers:
  - "设计团队"
  - "设计角色"
  - "设计团队装配表"
  - "ComfyUI 配方"
  - "海报底图配方"
  - "设计任务派发"
  - "工作流搭建"
  - "工作流审核"
  - "设计生产批次"
---

# design-team — 设计团队指引（三层 4 角色 × 产物契约）

> roles 为子目录 `references/roles/`；三层产物契约沿用引擎既有 `plan/` `exec/` `audit/` 目录约定；行为层（hardening/rail / 治理工具）由 dsh-punky-swarm 承担。

## 装配面（已退役 · 先读这一条）

- **装配数据面已整体退役**（2026-09-27 用户裁决 ＋ 批 `retire-team-chain-20260927` 清尾，**进退役锁**）：引擎**不再解析**任何团队资产，按团队解析的「角色 × 层 × 技能 × flows」声明面**已不存在**。
- **现行装配面 = 引擎基线（引擎基础角色集与缺省门禁）＋ 成员槽位（roster / lane 角色）＋ 指引（本技能的角色编制表与 persona 纪律）**；本文件的「三层职责与产物契约」即这一层的**人读与角色选型**依据。
- 增删角色 / 调整技能集 / 改流程口径**只改本指引**（无资产文件可改）；角色名与产物路径以引擎既有 `plan/` `exec/` `audit/` 约定为准。
- 本技能只写**用途、职责与纪律**（口径同 `skills/software-team/SKILL.md` 的团队资产退役说明）。

## 团队定位

本技能是**团队层指引**，与软件工程团队 `software-team` 平级：二者共享引擎通用治理语义（persona 纪律 0–10、三层门禁 Tier3），差异只在**团队自身的角色编制、粒度口径与能力层装配**。

| 项 | 设计团队（本技能） | 软件工程团队（`software-team`） |
|---|---|---|
| 层数编制 | **3 层 4 角色**（plan 1 / exec 2 / audit 1） | 3 层 6 角色 |
| 角色 | `design-planner` / `workflow-builder` / `producer` / `workflow-auditor` | coordinator / designer / coder / tester / reviewer / supervisor |
| 粒度口径 | 配方与契约粒度（配方卡 / 参数槽 schema / 交付契约） | API 粒度（细拆为接口级任务） |
| 能力层 | ComfyUI **Layer A** 配方驱动（`references/comfyui/`） | dev-* / review* / doc* 操作手册映射 |
| 产物契约 | 沿用 `plan/` `exec/` `audit/`（**不新增产物类型**） | 同左 |
| 生产 | **另开新批次**派 `producer`（须 consume audit 产物） | 同批内 exec 层直接续跑 |

## 角色概览（三层 4 角色）

| 层 | 角色 | 职责 | 关键产物 |
|----|------|------|-----------|
| plan 🎯 | `design-planner` | 评估需求 → 研判风格 → 设计 ComfyUI 使用资产（模型/配方/LoRA/参数档、商用许可红线、可用性前提） | `plan/plan-designer-spec.md`（含 `## 验收标准` / `## 约束`）＋ `plan/task-tree.json` |
| exec ⚡ | `workflow-builder` | 搭建 ComfyUI 工作流 + **初步冒烟** | `exec/workflow.json` ＋ `exec/smoke-report.md` |
| exec ⚡ | `producer` | 实跑生产（**新批次**派发，consume audit 产物） | `exec/production/*` ＋ `exec/production-report.md` |
| audit 🛡️ | `workflow-auditor` | 审核工作流：工具使用是否合理、实操是否符合设计目的（只读不改） | `audit/workflow-review.md` ＋ `audit/gap-list.json` |

> 与基础计划角色（`coordinator` / `designer`）的关系：本团队 **plan 层牵头 = `design-planner`**（由本指引定义，语料见 `references/roles/`），细拆由 plan 层 lane 自履；`coordinator` / `designer` 属引擎基础角色，仅作 lane 层选型备选（其定义见 `references/roles/coordinator.md`、`references/roles/designer.md`）。角色是否被本团队认可**以本文件为准**。

## 三层职责与产物契约

### plan 🎯 — `design-planner`

- **职责**：读需求与约束 → 研判风格/用途 → 产出**设计规格与用资产**：模型档、配方选择（`poster-sdxl-base` / `controlnet-guide`）、LoRA、参数档（11 槽或 19 槽默认值）、商用许可红线核对、可用性前提（服务/ckpt/节点在册）。
- **产物**：`plan/plan-designer-spec.md`（**必含独立裸标题行** `## 验收标准` 与 `## 约束`，任何编号变体如 `## 5. 验收标准` 会被 `GATE_PLAN_CONTRACT` 拒）＋ `plan/task-tree.json`。
- **权限边界**：只出规格与判据；**不实跑**生成、**不搭工作流**（属 exec）；不得改引擎门禁。

### exec ⚡ — `workflow-builder`

- **职责**：按 `plan/plan-designer-spec.md` 把设计规格**搭成可执行的 ComfyUI 工作流**并做**初步冒烟**（RED→GREEN 中间 checkpoint，禁攒批到终验）：
  1. 工具面按宿主技能 `Comfyui-use` 执行（探测 → 槽校验 → 提交 → 取图归位），**团队技能不维护这些工具的参数口径**；
  2. 冒烟证据（提交标识 / seed / 参数快照 / 失败与修复轨迹）落 `exec/smoke-report.md`，**失败记录保留**、重提必得新标识。
- **产物**：`exec/workflow.json`（workflow 模板 + 槽位 schema/注入说明）＋ `exec/smoke-report.md`（冒烟记录与质检回执）。
- **权限边界**：不自定设计目的与验收标准（读 `plan/plan-designer-spec.md`）；不引用未经 plan 许可的模型/LoRA（商用许可红线见「设计硬口径」节）；不下载模型。

### audit 🛡️ — `workflow-auditor`

- **职责**：**审核工作流**：① 工具使用是否合理（探测/槽校验/提交/取图/记账链路齐备，参数档与配方契约一致）；② 实操是否符合**设计目的**（逐条对照 `plan/plan-designer-spec.md` 的风格、资产、验收标准）。**只读不改**，缺陷走报告不自行修复。
- **产物**：`audit/workflow-review.md`（结构化 verdict：approve / reject + blocking issues + followups，逐条对账验收标准）＋ `audit/gap-list.json`（未闭合项与 followups；本层是 gap-list 的唯一产出者）。
- **权限边界**：不改 `exec/` 产物、不改 plan 规格；不足则要求补证，不代替 exec 返工。
- **人工闸**：若存在需人工裁决项，产物以**独立行**声明 `needHuman: true`，`merged` 时须携带裁决证据契约 `human:<裁决人>:<时间>:<结论>`（audit 层 `needhuman: true` 口径）。

### exec（**新批次**）⚡ — `producer`

- **职责**：在**新批次**内经被指派档位**实跑生产**（按审核通过的工作流与规格批量出成品/中间素材，逐笔记账）。
- **进料**：其 lane 必须声明 `consume: ["audit/workflow-review.md","audit/gap-list.json"]`（路径相对批次产物根）。
- **产物**：`exec/production/*`（成品与中间素材，按 lane 独占目录）＋ `exec/production-report.md`（逐笔记账汇总：prompt_id / runLabel / seed / 参数快照 / 产物路径）。
- **权限边界**：不改工作流契约与设计规格（要改回搭建批）；不下载模型。

## 生产口径：团队搭资产，**生产由 Leader 在交接后执行**（2026-09-18 用户裁决）

| 阶段 | 谁做 | 形态 |
|---|---|---|
| **搭建批**（团队） | plan lane → exec lane → audit lane（三条 lane 用 deps 串成链；audit 恰 1 条配对 lane） | 团队 lane **不含生产**；收口判据 = audit verdict approve + `gap-list.json` 无 blocking |
| **交接** | 团队 → Leader | 走 `handoff_submit`（交付件 = 工作流资产 + audit 结论） |
| **生产（跑资产）** | **Leader** | 交接后**在后台执行**——**不占团队 lane、不派 lane**；`producer` 仍作为能力声明保留（技能映射），但**不是团队 lane** |

- 固定形态 = plan lane → exec lane → audit lane（deps 串联）；audit 恰 **1 条**配对 lane。
- 「**审核通过才开产**」仍是**硬要求**：团队 lane 先收口（audit verdict approve），Leader 才接手跑资产；缺 audit 结论不进入生产。
- 该口径与 writing-team 一致（其「发布」同样改为 Leader 执行）——**两家都把最后交付动作移出团队 lane**。

## ComfyUI 面：指路（不再由团队技能维护）

自 2026-12-01 起，`comfy_*` 工具口径、`runs.json` 记账、配方选型与参数槽细则**退出团队技能面**，需要时按宿主技能 `Comfyui-use` 自行取用。团队技能只保留两条：

- **配方资料树保留为只读参考**：`references/comfyui/recipes/` 原地保留（不再要求与源侧同步，撤销原「变更时双改」纪律）。
- **能力层变体资料**：Layer B（`expert/`）从未迁入，权威路由仍是宿主技能目录下 `Comfyui-use/expert/SKILL.md`。

## 设计硬口径（保留，原 Layer A A5 的非 ComfyUI 部分）

- **商用许可档**：仅可用「可商用档」模型与素材。FLUX-dev 系衍生（非商用许可）与 NovelAI 系（专有/禁入）一律禁入，不得作为 ckpt 或素材来源。
- **不下载模型**：模型档仅限已就位且经核对命中的那几个；任何动作不得触网下载模型或大文件；未就位即拒绝执行并上报，不触发下载。
- **A1111 冻结**：本机 A1111 安装目录（不入包、不入库）不修改、不启动、不共享资产。
- **双路径文字承载**（2026-09-13「文字走 CSS 层」已作废）：两条路径均**不把文字交给生成模型**，出图区留白。
  - **路径一「一步渲染」**：文字由**文字图层**（`text` 层，版式 JSON）承载；不产出独立矢量/栅格素材。
  - **路径二「素材分离」**：矢量类素材（图标/框/字形/文字）以 **SVG** 输出（落 `path` 层）；**底图保持 PNG**，不转格式；栅格中间素材为 RGBA PNG。
- **路径二素材归属规则（P-1…P-6，逐条判据见 `plan/recycle-spec.md` §2.2）**：
  - **P-1** 判「矢量类」的唯一依据是素材的**几何性质**、不是来源——字形/图标/框/线 → SVG；照片向/纹理向/连续色调 → PNG。
  - **P-2** 字形与文字在路径二下**必须**落 `path` 层（SVG `d` 矢量路径）；**禁止**把字形渲成 PNG 当 `image` 层兜底。
  - **P-3** 底图在两条路径下均为 PNG（`mode ∈ {RGB,RGBA}`、尺寸 == canvas）；路径二**不**把底图转 SVG。
  - **P-4** 路径一（及路径二 `text` 层）字体族**必须**命中字体白名单；发布物**不内嵌**字体文件。
  - **P-5** 路径二把文字转矢量**不豁免许可留痕**——`path` 层仍须带 `glyphSetSrc` 溯源，glyph-set 仍须落 `licenseClass` / `licenseName` / `licenseURL`。
  - **P-6** 两条路径**共用同一 layout 契约**（`image`/`rect`/`text`/`path` 混排，`LAYER_TYPES` 为唯一事实源）；差异只在「哪些层被物化成交付物」。
- **字体白名单（硬口径，非商用一律排除）**：权威清单 = `plan/font-whitelist.md`。
  - **Tier A（本机已验证）**：`Noto Sans SC`、`Noto Serif SC`、`HarmonyOS Sans SC`（后者内嵌许可文本为空，不得作为发布路径的唯一字体）。
  - **Tier B（可商用，本机无文件 → 落地前须下载并复验内嵌许可）**：`LXGW WenKai`、`Alibaba PuHuiTi`(+2.0/3.0)、`Source Han Serif`、`MiSans`、`Smiley Sans`。
  - **Tier C（非商用/系统受限，硬拦）**：`Microsoft YaHei`、`SimSun`/`NSimSun`、`SimHei`、`KaiTi`/`FangSong`，以及任何无官方许可页/无内嵌许可的「免费下载站」字体。
  - **字面量口径**：`fontFamily` 一律用字体**内嵌英文族名**（`nameID 1`），不用中文别名——否则 Node canvas 静默回落 `sans-serif`（`lib/render.js:35`，实测）。
- **门禁脚本模板（v2 / 双守门）**：`ACCEPTED_VERSIONS=("0.2","0.3")`（append-only，`0.1` 不入集）、`PATH_LAYER_MIN_VERSION="0.3"`、`path` 层 z 带 `[10,19]`；**G-α 版本门**（版本集 + `path` 与版本相容 + z 带）与 **G-β 指纹门**（非 `path` 层指纹逐字不变）并用；换族/重排另有 **G-β′ 字体掩蔽指纹门**（掩蔽 `fontFamily`）。**基线禁止自比**：两条指纹门只比常量基线，禁 `ensure_baseline()` 式「先以当前 layout 覆写基线再自比」。模板名 `gate-check.py`（v2 实现，幂等、本地、零网络），只在技能库内提法同步、不内嵌实现。
- **不 push、不重启宿主**：git 改动只本地 commit 不 push；不重启/重载 dsh web 宿主进程。
- **审计可复跑**：每次 job 记账齐备（seed / 参数快照 / ts / status / files），seed 写定、旧失败记录保留、重提必得新记录。

## 三层产物契约（沿用引擎既有目录，不新增产物类型）

| 层 | 产物落点 | 设计团队适用产物 |
|---|---|---|
| plan 🎯 | `plan/` | `plan/plan-designer-spec.md`（含 `## 验收标准` / `## 约束`）、`plan/task-tree.json`、设计侧细拆、参数槽规格、被消费方契约摸底（`survey/<target>-contract.md`） |
| exec ⚡ | `exec/<lane>/` | `exec/workflow.json`、`exec/smoke-report.md`、`exec/production/*`、`exec/production-report.md`、质检回执、步骤级留痕（每个 subtask 完成即一次 `lane_checkpoint(subtaskId)`，`progress/NN-*.md` 为可选人读补充） |
| audit 🛡️ | `audit/` | `audit/workflow-review.md`、`audit/gap-list.json`（验收结论与未闭合项） |

- **角色编制以本指引为准**：本团队 4 个角色（`design-planner` / `workflow-builder` / `producer` / `workflow-auditor`）是**团队指引层的事实编制**（装配面已退役 ⇒ 无资产声明面）；另可用引擎基础角色（`coordinator` / `designer` 用作计划角色，`reviewer` / `supervisor` 用作审核角色）。建批 `role` 取值落在**引擎基础集**之外时，引擎按**告警**（`GATE_ROLE_INVALID`）处置、**不阻断建批**——故 `task.cmd` 须**内联**本团队角色的职责边界（这正是本文件的价值）。**本文件不复述任何装配声明字段**。
- **不新增产物类型**：产物目录只用既有 `plan/` `exec/` `audit/` 前缀。
- **禁止**产出名为 `spec.md` 的 plan 产物：Plan Contract 门禁对任何 `spec.md` 强制软件工程体裁的两章（`## 验收标准` / `## 约束`），设计团队以**其他命名**承载设计规格（`design-spec.md` / `<配方>-contract.md`），**不改引擎门禁**。
- `exec/` 下产物按 lane 独占目录书写；`references/comfyui/recipes/` 为**只读**参考树，实机产物不写回该树。

## 使用方式

1. **查装配**：装配面**已退役**（无资产文件）⇒ 角色集回落**引擎基础集**；本团队的角色编制与产物契约以本文件「三层职责与产物契约」一节为准。
2. **查角色**：读本文件「三层职责与产物契约」；基础角色另有 `references/roles/<role>.md`（Persona / 职责与产出 / 权限边界 / 协作方式）。
3. **查能力层**：读「ComfyUI 面：指路」节与 `references/comfyui/recipes/<配方>/*.md` 配方卡。
4. **建批**：Leader 按资产装配面派 lane —— plan 层 `design-planner`、exec 层 `workflow-builder`、audit 层 `workflow-auditor`；生产另开批次派 `producer` 并 `consume` 两个 audit 产物。角色边界要点内联进 `task.cmd`。
5. **纪律**：引擎通用治理纪律见 persona（纪律 0–10）；本团队差异仅「粒度口径 = 配方/契约粒度」与「生产另开新批次」两条。

## 边界

- 本技能**不含**操作流程手册本体（用 speclang / interaction-design-principles 等能力层）与运行时调度（用 dsh-punky-swarm 工具）。
- 本技能**不承载**装配数据：装配面**已整体退役**（**进退役锁**）⇒ **无资产文件**；**现行装配面 = 引擎基线 ＋ 成员槽位 ＋ 本指引**。
- 本技能**不复制** Layer B（`expert/`）任何文件，只写引用指针。
- 角色职责与产物契约**以本文件「三层职责与产物契约」为准**（装配面已退役 ⇒ 无资产文件可为准）。

---

> **ComfyUI 面不再由团队技能维护**：`comfy_*` 工具与 `runs.json` 记账口径自 2026-12-01 起退出团队技能面，需要时按 `Comfyui-use` 技能自行取用。

## 三层门禁（Tier3 · 引擎强制）

| 门 | 触发点 | 拒绝码 |
|---|---|---|
| Plan 契约 | plan lane merged 前：产物含**独立裸标题行** `## 验收标准` / `## 约束` | `GATE_PLAN_CONTRACT` |
| Entry | exec/audit lane 派发前：`consume` 齐备且逐个在场；DAG 入边须已 `handoff_submit` | `GATE_ENTRY_MISSING` / `GATE_HANDOFF_MISSING`（**仅当 `gates.handoff.entry` 开启（runtime `gates.handoff.*` 或 env `PSWARM_HANDOFF_GATE`）时拦截**） |
| Exit | merged 前：`produce ∪ outputs` 在场（以 `/` 结尾者按**目录**判：存在且非空） | `GATE_ARTIFACT_MISSING` / `GATE_ARTIFACT_NOT_A_FILE` |
| Targets | lane 声明 `targets` 时逐一核落盘（存在性 + 变更性） | `GATE_TARGET_MISSING` / `GATE_TARGET_UNCHANGED` |
| 命令 gate | exec 产物独立行 `gate: <命令>` ⇒ merged 前执行，exit 0 通过 | `GATE_EXIT_*` |
| 人工闸 | audit 产物独立行 `needHuman: true` ⇒ merged 须带 `human:<裁决人>:<时间>:<结论>` | `GATE_NEEDHUMAN_PENDING` |
| 终态冻结 | 批次终态（`complete`/`aborted`）后任何成员态迁移一律拒 | `GATE_BATCH_TERMINAL` |

## 蟛蜞治理集成（worker 视角）

- **lane id 纪律**：须逐字等于资产 `branches[].id`，否则链推进落 `no-lane-for-step`。
- **交接顺序**：产出后**先 `handoff_submit`、再发 `settle-request`**（顺序反了 auto-settle 判 `GATE_HANDOFF_MISSING` 并使批暂停）——**仅当 `gates.handoff.entry` 开启（runtime `gates.handoff.*` 或 env `PSWARM_HANDOFF_GATE`）时拦截**。
- **exec ↔ plan 依赖（**三道门**）**：**exec 分支之间无 `deps`**（可高并发并行、lane 数不限），但**每个 exec lane 必须消费 plan 产物**——由引擎在建批期强制：`flows.exec.consumes_required_per_lane: ["plan/"]`（**逐 lane**，任一 exec lane 缺该前缀 ⇒ 拒建批 `GATE_EXEC_INPUT_MISSING`）＋ `flows.exec.consumes_required: ["plan/"]`（**批级**覆盖）；另 `GATE_ORPHAN_PRODUCT` 保证 plan 产物不被孤儿化（plan 层硬拒），entry 门 `GATE_ENTRY_MISSING` 保证声明的 consume **逐个在场**后才派发。⇒ **exec 形态自由（无 deps），但与 plan 的依赖是硬门禁**；lane 间真实依赖由建批 `tasks[].deps` 声明。
- **通信**：`swarm_report` 回 Leader；`swarm_cc` 抄送 Leader（**只写元数据**，不复制正文）。
- **进度**：每个 subtask 完成即一次 `lane_checkpoint({ batchId, laneId, message, subtaskId })`（**禁攒批**；`progress/NN-*.md` 为可选人读补充，lane 域，勿落层域）。
- **止轮与收口**：需止住自动推进用 `batch_control(pause)`（非终态、可逆）；**先了结成员态（`member_settle`）→ 再迁相位到终态**（写成员态属 C 档动作）。
