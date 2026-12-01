---
name: video-team
description: |
  video-team 子技能（punky-teams 的队特性面）：四步前置决策（定风格 → 拆场次 → 找模版 → 定分工）
  ＋ 8 席位角色集（plan style-designer·coordinator·designer / exec producer·captioner·
  motion-designer·audio-engineer / audit supervisor）的职责与产物契约、六条交接边、
  每层动作序、视频制作硬约束（四层分离 / 字幕三来源 / 双账对齐 / 三轴重算 / 气口候选）、DoD 与队内坑。
  共用运转口径（建批 / 取件 / 留痕 / 交接 / 结算 / 图变更 / 监管）**以伞技能 `punky-teams` §二为准**。
---

# video-team · 视频制作团队（子技能）

> 前置：先读 `punky-teams` §二（共用口径）。本文件只写**本队特性**。

---

## 〇、四步前置决策（在建批之前定，写进任务包）

| 步 | 决策 | 主力技能（实机） | 产物落点 |
|---|---|---|---|
| ① **定风格** | 视觉腔调：色板 / 字号 / 母题 / 参考静帧编号 / 禁用措辞 | `code-animation-prompts`（341 风格号）· `design`（5 子技能）· `figma` | `plan/<name>-style.md`（`style-designer` 产） |
| ② **拆场次** | 场次线 + 写域矩阵 + 渲染纪律（分段渲染：每场 standalone → 合成） | `explainer-film`（分镜八拍/镜头表）· `launch-film`（发布片骨架）· `video-workflows/video-craft`（创作方法论） | `plan/<name>-recon.md`（`coordinator` 产） |
| ③ **找模版** | 逐场定体材：通用合成 / 无脸讲解 / PR 讲解 / 产品发布 / 音乐成片 / 动态图形 / 幻灯片 / 口播重剪 / 硬字幕 / 作品集 / 网页演示 / PPT | `video-workflows`（10 路线）· `motion-showreel` · `web-video-presentation` · `ppt` · `ui2v`（找现成动效包） | **写进每个场次的 subtask**：`target` 点名模版 + `acceptance` 写该模版的验收 |
| ④ **定分工** | 一人做还是开团队；席位与池化 | 本文件 §一 / §二 · 索引技能 `video-production-flow` | `wave_plan` 的 `role` + `roster` |

> **渲染入口**：HyperFrames（`hyperframes`，HTML→video）或 `remotion`（React 工程化）。所有路线最终产 **HyperFrames HTML composition**。
> **索引技能 `video-production-flow`** 给的是「路线 → 素材 → 分工」导航；本文件给的是**本队自己的运转**，两者不重复。

---

## 一、角色集（8 席位）

| 层 | 角色 | 语料 | 干什么 |
|---|---|---|---|
| plan | **`style-designer`** | `skills/video-team/references/roles/style-designer.md` | **产风格票**（色板/字号/母题/参考静帧/禁用）+ 视觉一致性判据 |
| plan | `coordinator` | `…/coordinator.md` | 只读侦察 + 拆场次线 + 写域矩阵 + 渲染纪律 + 依赖 DAG |
| plan | `designer` | `…/designer.md` | 场次规格 + **逐场任务包**（每场一份；含 `## 验收标准` / `## 约束` / 预算行） |
| exec | `producer` | `…/producer.md` | 单场可视产物（**一个写域 = 一场**，可池化） |
| exec | `captioner` | `…/captioner.md` | 字幕与气口口径执行（可池化） |
| exec | `motion-designer` | `…/motion-designer.md` | 动效与动画实现（可池化） |
| exec | `audio-engineer` | `…/audio-engineer.md` | 配音 / 气口裁剪 / BGM-SFX 许可登记（可池化） |
| audit | `supervisor` | `…/supervisor.md` | 全量验收 + 独立复现 + gap-list（**归档与记忆沉淀归 Leader**） |

- **池化**：exec 四席位均可多实例（`producer-1/2`…）；复用须登记 `exec/roster-deviation.md` 并在 lane 记录注明实际执行者。
- **`style-designer` 不在引擎 `VALID_ROLES` 白名单内**：声明 `role: style-designer` 会落一条「not a valid role」**告警**（`lib/wave-plan.js:1219` 只告警不拒批），派发按语料文件名解析照常生效 ⇒ **该告警属预期，不是缺陷**。

## 二、运转图（六条交接边）

```
style-designer ──①──┐
                    ├──▶ designer ──③──▶ producer ‖ captioner ‖ motion-designer ‖ audio-engineer ──④──▶ supervisor ──⑤──▶ Leader
coordinator ────②──┘                        （exec 四面并行，一场一写域）
```

| 边 | 交出方 → 接收方 | 交什么 |
|---|---|---|
| ① | style-designer → designer | 风格票 + 视觉一致性判据 |
| ② | coordinator → designer | 场次线清单 + 写域矩阵 + 渲染纪律 |
| ③ | designer → exec 四面 | 逐场任务包（一场一份，含体材点名与 subtask 细节） |
| ④ | exec → supervisor | 场次产物 + 各面实现报告 |
| ⑤ | supervisor → Leader | `audit/acceptance-report.md` + `audit/gap-list.json` + 复盘 |

- ① 与 ② **可并行**：两条都齐了 designer 才出规格（风格不定 = 猜；场次不清 = 切错）。
- 交接一律 `handoff_submit`（`artifacts` 逐个在场、`assertions` 禁正文），下游 `handoff_view` 报 **READY** 才开工。
- **建批一次性建全 N 场 exec lane**（引擎 lane 图建批即定），派发按上述边**滚动**：上游结算即派下游。

## 三、每层动作序

### plan · style-designer
1. 读文案定稿 + 体裁意向；2. 从风格库选型（给风格号 + 来源路径）+ 列排除项；3. 出风格票 + 一致性判据表；4. 逐 subtask `lane_checkpoint`；5. `handoff_submit` 交 designer。

### plan · coordinator
1. 只读侦察（现状 / 素材盘点 / **消费方契约摸底**：目标平台编码与时长约束）；
2. 拆场次线，逐线判**写域**（写域互斥）；定**渲染纪律**（分段渲染、每场 standalone）；标依赖 DAG；
3. 落 `plan/<name>-recon.md`；4. `handoff_submit` 交 designer。

### plan · designer
1. 读风格票 + 场次线；
2. **逐场出包**：体材点名（第③步结论）+ 分镜/时间轴/素材清单/字幕口径 + `## 验收标准`（带限定量词与可核读数）+ `## 约束` + 预算行；
3. 出 `plan/<lane>-subtask-spec.md`（逐 subtask 的细节与验收规范，**`subtaskId` 必须与建批时写入的逐字一致**）；
4. 含动效 / 字幕 / 音频面时**分别指向** `motion-designer` / `captioner` / `audio-engineer`，不混写成一个「实现」；
5. `handoff_submit` 交 exec。

> ⚠ 引擎的 `subtasks[]` **建批即固定、批内无写面**：designer 不改 `subtasks`，只产出细节件；增删场次只能由 Leader 走图变更。

### exec · 四面（并行，互不等待）
1. `batch_status({ batchId, session: '<批次 session 键>' })` 读批（不带 `session` 会 `batch not found`）；
2. `consume` 读 `plan/<lane>-subtask-spec.md` 取细节，读风格票取硬值；
3. **每完成一个 subtask 即一次 `lane_checkpoint({ subtaskId })`**（禁攒批；不另落 progress 文件）；
4. 落盘只用 `write` / `edit`；自证配原始回显；
5. `handoff_submit` → 再 `swarm_report` + `send_message`（双写回报）。

### audit · supervisor
1. 读判据源（各场任务包 `## 验收标准`）+ 执行简报（产物件 + handoff assertions）；
2. **逐条核对**（不做二次评审）+ **独立复现**关键读数（测试/渲染自己重跑，不转述）；
3. **逐场核视觉一致性**：按风格票的硬值清单判「同/不同」；
4. 出 `audit/acceptance-report.md` + `audit/gap-list.json`；未决项只进 gap-list（标 blocking / followup）；
5. **归档与记忆沉淀归 Leader**（`supervisor` 只出验收与复盘建议）；
6. **显式结算**：`member_set_status(review)` → `member_settle(merged|conflict, note)`。

## 四、产物契约

| 层 | 目录 | 典型产物 |
|---|---|---|
| plan | `plan/` | `<name>-style.md`、`<name>-style-criteria.md`、`<name>-recon.md`、`<name>-spec.md`、`<name>-taskpack-<n>.md`、`<lane>-subtask-spec.md` |
| exec | `exec/<lane>/` | 场次 **HyperFrames HTML composition**、字幕件、动效件、音频件、各面实现报告 |
| audit | `audit/` | `acceptance-report.md`、`gap-list.json` |

## 五、视频制作硬约束（用户口径，优先级高于技能默认）

1. **四层分离**：**文案**只进配音与字幕，不得作为大字/标题上画面；**演示**只出视觉（图形/结构/图表/运动），不复述旁白；**分镜**管段落与时长（按配音逐字戳对齐），不决定文案与风格；**聚焦**只做高亮/放大/变暗/描边/变焦，不新增文字。
   - 可上屏**只有三类例外**：引文（旁白正在念的原文）、画面标签（极短结构标注）、列举词（弱化处理的词表）。
2. **字幕三来源分工**：文本取**定稿原文**；边界取**逐字 ASR 戳**；显示按**句合并**（每行 ≤18 字、按标点断开）。ASR 只作校验，不作制作素材。
3. **素材唯一入口**：一律经 `media-use` ingest 进 `.media/manifest.jsonl`；**绝不直引 ComfyUI 的 output 缓存目录**（清理即断链）。
4. **双账对齐**：`manifest.jsonl` 的 `voice_*` 条目 `duration` 必须与项目侧 `voice-manifest.json` 一致；**时间轴按配音时长排，账本不对齐 = 整片错位**。
5. **改配音必须重算三条轴**：逐字轴、演示动画播放、字幕时间轴。只替换音频**不算完成**。
6. **气口判据只是候选**：`voice-breath-trim` 的 `--kept` 取 0.4；残余误报须**人工点认**，不得静默批量裁。

## 六、DoD（完成判据）

1. 风格票在场且被下游 consume；跨场硬值可逐场复核；
2. 每场 subtask 都有 `lane_checkpoint(subtaskId)` 留痕（缺一项拒 settle）；
3. 六条交接边全部 `submitted`；
4. 四层分离可核：逐场核「画面上出现的每句中文是否也出现在 srt 里」，重叠即不合格；
5. 双账对齐 + 三轴重算有读数（不是口头声明）；
6. `supervisor` 已显式 settle；批相位才可 `complete`。

## 七、队内坑

| # | 坑 | 真相 |
|---|---|---|
| 1 | 拿 `progress/NN-*.md` 当留痕凭证 | 引擎只认 `worktree.checkpoint` 事件的 `subtaskId` 覆盖 |
| 2 | 建批后想补场次 | 建批即固定、无写面；补场次只能 `batch_tasks_add` 新任务或开下一批 |
| 3 | 直引 ComfyUI output | 清理即断链；必须 ingest 进台账 |
| 4 | 只换音频不改轴 | 三轴不重算 = 音画不同步 |
| 5 | 把气口候选当许可 | 误报不为零，须人工点认 |
| 6 | 把 `role: style-designer` 的告警当缺陷 | 只告警不拒批，语料解析照常 |
| 7 | 画面上复述旁白 | 违反四层分离；字幕是旁白唯一落点 |
