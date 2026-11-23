# 施工验证报告 — caliber / doc-manager / S1

> 规格：`plan/spec-20261123-caliber-dm-s1.yaml`（SpecLang，机械校验 GREEN）
> 三段式：段A 写规格 →（段B）机械校验 GREEN →（段C）按规格施工 → 本报告
> 基线：`refactor/quality-20261108` @ `6395385`（工作树原为 clean，唯一未跟踪项 `.openviking/` 属宿主记忆插件运行时产物，未纳入本批）

## 一、三段式执行记录

| 段 | 动作 | 结果 |
|---|---|---|
| A | 写 `plan/spec-20261123-caliber-dm-s1.yaml`（六段 + version 0.5，4 modules / 4 api_specs / 1 use_case） | 落盘 |
| B | `node scripts/speclang-validate.mjs plan/spec-...yaml` | **SUMMARY: 0 failures, 0 warnings. [PROCEED]**，exit 0（ruby 4.0.9 真实执行，未走 `exit 2` 未取证分支） |
| C | 按规格施工 18 个文件 + 2 新建 | 见下 |

## 二、验收项实测（对应 spec `acceptance_check`）

| # | 判据 | 实测 | 结论 |
|---|---|---|---|
| 1 | `dsh-mneme` 命中仅落白名单行（映射表 + 「已退役」标注） | 现役表述 **0 处**；残留仅 4 行「已退役」标注 + 映射表本体 | ✅ |
| 2 | `memory_save` / `memory_search` 仅命中白名单 | ⚠ **初版此处标 ✅ 是假绿**（当时 grep 跑在「doc-manager.md 已删」的状态，其后 `git checkout` 还原出旧正文、只改了 frontmatter 没清正文）⇒ 经对抗镜查出 `doc-manager.md:46,67` 仍把死工具名当现役可执行面，**已修**；现按口径复扫：扫描面（`skills/**`+`presets/**`+`cordis.patch.yml`+`lib/**`）内非白名单命中 **0 处**（唯一余项 `dispatch-core.js:46` 属「旧行为」历史注释，已列入白名单） | ✅（修后） |
| 3 | `doc-manager.md` 为【已弃用】存根且结构可解析 | 首段含弃用声明；`title` / `responsibilities` / `deliverables` / `tools.allow` 齐备 | ✅ |
| 4 | software-team 面 `doc-manager`/`docManager` 仅出现在「已弃用」标注行 | 角色表、流程图、回馈循环、牵头集、必读表全部清理；残留均为弃用标注 | ✅ |
| 5 | 三处引擎常量仍含 `doc-manager`（存量批兼容） | `schema.js:57` / `wave-plan.js:70` / `roster.js:35` 原样保留 | ✅ |
| 6 | 两侧注入面 0d 行逐字相同 | `0d-identical=True`；两侧纪律条数 **31 / 31** | ✅ |
| 7 | S1：`store.js` 补转发 + `handoff-tools` 走门面 | `store.js:46-47` 已导出 `laneHandoffGapPayload`；`handoff-tools.js:30` 的 target 由 `state/store/events.js` 变为 **`state/store.js`**（探针实测） | ✅ |
| 8 | 静态 ESM 环 = 0 | `test/esm-first-eval.test.js`「全仓 SCC 数 = 0」通过 | ✅ |
| 9 | 全量测试无新增失败 | 见第三节基线对照 | ✅ |

## 三、测试基线对照

| 跑法 | tests | pass | fail | exit |
|---|---|---|---|---|
| **规范跑法**（`package.json` 的 `test` 脚本：`node --import ./test/helpers/isolated-home.preload.mjs --test test/*.test.js`） | **2634** | **2626** | **0** | **0** |
| 误用跑法（裸 `node --test` 递归） | 2663 | 2645 | 9 | 1 |

**结论：规范跑法 fail 0、exit 0，且 `scripts/evidence-guard.mjs` GREEN（sum-check 齐、越界 B\A = []）。本次改动未引入任何失败。**

**关于「误用跑法」的差异来源（已实地核清，非猜测）**：裸 `node --test` 会递归收集 `test/**` 下的 `.mjs`，把 29 个辅助/探针脚本（`test/_archive/g10-probes-20261012/*`、`test/helpers/*.preload.mjs` 等）当成测试文件（2634 + 29 = 2663，算术自洽），其中 2 项还因缺少 `isolated-home` preload 而红。**这 9 项与本次改动无关**，属跑法形态问题，不是「改前既有失败」。

> 本条为二次更正：初版报告基于误用跑法写成「改前 10 / 改后 9 均既有」，经对抗镜独立复跑与 Leader 复核后更正为**规范跑法 0 fail**。

## 四、施工中三次纠偏（如实记录）

1. **判据过严 → 白名单化**：初版 spec 要求「全仓 `dsh-mneme` 命中 = 0」，但映射表必须提及旧工具名才能成立。改为「白名单行（映射表 + 同行含『已退役』标注）」，并**重跑机械校验仍 GREEN**。这不是凑实现，而是把判据修成真正想要的不变量：*不得存在把旧工具当现役的表述*。
2. **删语料文件 → 破坏引擎解析**：按初版规格删除 `roles/doc-manager.md` 后，`test/engine-dispatch.test.js` 的 RO-3/RO-4/RO-11/RO-12 **4 项红**（`ROLE_IDS` 含 `doc-manager`，`resolveRoleRef` 解析不到语料）。因 Q-5=C 明定「引擎常量保留兼容」，正解是**保留弃用存根**而非删除 —— 已 `git checkout` 还原并改造为存根，4 项全绿。
3. **漏改面 → 补**：首轮后 `workflow.md` 的 mermaid 审计层节点 `DM[doc-manager]`、⑨复盘沉淀、⑩回馈循环三处仍把 Doc-Manager 当现役角色；已改为 Leader，并把节点归属句由「7 个节点（2+3+2）」修正为「6 个（2+3+1）」。

## 五、改动清单

**修改 18 件**（`git diff --stat` 合计 83 insertions / 88 deletions）：
注入面 3（`cordis.patch.yml` / `agent.cordis.yml` / `discipline.md`）｜团队语料 8（software-team `SKILL.md`/`workflow.md`/`constitution.md`/`supervisor.md`/`doc-manager.md`/`designer.md`、design-team `SKILL.md`/`designer.md`、video-team `SKILL.md`/`workflow.md`、`success-pattern-seeds.md`）｜README 2｜引擎 2（`lib/state/store.js`、`lib/tools/handoff-tools.js`）

**新建 2 件**：
- `skills/software-team/references/engineering/memory-tool-mapping.md`（dsh-mneme → OpenViking 映射表，唯一口径）
- `plan/spec-20261123-caliber-dm-s1.yaml`（本批规格）

## 六、明确未做（留待后续批）

| 项 | 原因 |
|---|---|
| 引擎级移除 `doc-manager`（三常量 + defaults + 6 处测试） | Q-5=C 裁决：本轮只做文档/团队面弃用，引擎移除另起独立批。**理由已订正**：对抗镜实测 `REQUIRED_ROLES` 生产调用点 = **0**（仅存在于零调用的 `assertAssemblyCompleteness` 内），`VALID_ROLES`/`BUILTIN_ROLES` 只做白名单放行 ⇒ 三常量的「存量批解析兼容」理由成立；但 **`assembly/defaults.js:34,37` 的保留理由不成立**——它不服务存量批解析，只服务**机器可读发布面**（`lib/tools/register.js:61` 的 AIP agentCatalog 与 `lib/index.js:660` 面板回落），实测 `buildAgentCatalog(DEFAULT_ASSEMBLY)` 仍产出 **7 个描述符含 `software-team.audit.doc-manager`** ⇒ 属真实口径差，须下批处理（GAP-4） |
| `lib/engine/dispatch-core.js:46` 注释中的 `memory_search` / `memory_save` | 该行是「旧行为（本批停用）」的历史说明，非现役工具声明；已列入映射表白名单（描述旧行为的历史注释），不改写 |
| `skills/video-team/scripts/check-video-team-density.mjs` 的 `docManager` 禁例语义 | 该脚本把 `docManager` 当**禁例**（本团队不要它），与弃用方向一致，改动反会破坏其检查语义 |
| `reports/archive/**` 历史报告中的 `doc-manager` | 历史存档，不改写 |

## 七、回滚方式

**改动已提交**（三笔：`bf8e679` 主改动 → `ea55b75` 评审修正 → `6448675` 评审修正），工作树干净（仅未跟踪的 `.openviking/` 运行时目录）。

- 回滚到本批之前（保历史）：`git revert --no-commit 6448675 ea55b75 bf8e679` 然后 `git commit`
- 或硬回退：`git reset --hard 6395385`（**不可逆面**：丢弃三笔提交，仅在确认不要历史时使用）
- ⚠ 初版此处写「改动未提交、留在工作树 `git checkout -- <path>`」——提交后**已失真**，照做会成为空操作并误报回滚完成（复审发现项 A1-3）。

## 八、复跑命令

```powershell
cd D:\dsh\Punky-multi-agent-engine\packages\dsh-punky-swarm
node scripts\speclang-validate.mjs plan\spec-20261123-caliber-dm-s1.yaml            # 期望 exit 0 / 0 failures
node --import ./test/helpers/isolated-home.preload.mjs --test test/*.test.js      # 项目规范跑法：期望 2634 tests / pass 2626 / fail 0 / exit 0
node scripts/evidence-guard.mjs                                                    # 期望 GREEN（exit 0，sum-check 齐）
Select-String -Path cordis.patch.yml,presets\punky-preset\agent.cordis.yml -Pattern '0d\. 记忆语义' -Encoding UTF8  # 期望 2 行且逐字相同
```

> ⚠ 初版本段写「`node --test` … 期望 fail 9（均改前既有）」——那是**错误跑法**且属指令式假绿（复审发现项 A1-2），已改为项目规范命令与真实期望值。
