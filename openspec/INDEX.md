# OpenSpec 工作流规则索引（punky-swarm 引擎仓）

> **本仓是「有本地规则副本」的形态**：`openspec/workflow/` 内置 47 件 bundle（`code-checklists` 10 / `spec-checklists` 10 / `prompts` 5 / `reference` 7 / 根文件 15），下表相对链接**可点**。
> 与母本 `sdflow-init/assets/snippets/index-section.md` 的差异：① 母本面向「无本地副本 ⇒ 走全局 canonical `~/.sdflow/workflow/`」的仓，本仓**不走全局**（用户裁决 `IS-3` 不碰全局）；② 母本称 `sdflow-guide.html`「不入消费仓」，本仓已随 bundle 铺入 `workflow/`，故列入下表。
> **裁剪口径**（2026-12-02 用户裁决）：母本 `assets/workflow/tools/` 的 20 件（`anchor_lint.py` / `hr_tg_intersect.py` / `lens_metric_emit.py` 等 + 7 个 Python 测试 + 7 fixtures）**与本仓无关，未铺**。
> 维护：`openspec/workflow/` 的规则本体只在母本升级时同步；本索引需随副本增删手动对齐。

## 规则索引

| 名称 | 文件 | 作用 |
|---|---|---|
| `workflow` | [workflow/workflow.md](./workflow/workflow.md) | 端到端流程总览（三阶段连续化）：/sdflow-spec 生成→设计审（sdflow-spec-review 编排器）→设计 GATE→实现（sdflow-implement）+代码审（sdflow-code-review）+收尾（sdflow-done）；阶段内部不用 /clear，仅两处阶段交界用（G1），连续跑到 merge |
| `trigger-catalog` | [workflow/trigger-catalog.md](./workflow/trigger-catalog.md) | 「按内容条件触发」单一权威源 TG-NN，驱动 约束/领域清单/画图/必填槽 四层 |
| `ff-generation-constraints` | [workflow/ff-generation-constraints.md](./workflow/ff-generation-constraints.md) | 生成起手强制：FF-0 开分支 + 生成硬约束 D-1~D-6 + 切片建议（`/sdflow-spec` 调用，或 `opsx:propose` 直呼） |
| `generation-process` | [workflow/generation-process.md](./workflow/generation-process.md) | 生成过程：发散(explore) + `/sdflow-spec`（澄清→拷问→生成三相位） |
| `design-diagrams` | [workflow/design-diagrams.md](./workflow/design-diagrams.md) | 设计/spec 阶段画哪些图、何时画、什么形态（C4 + 行为图，触发条件化） |
| `spec-review` | [workflow/spec-review.md](./workflow/spec-review.md) | spec 评审（Detection 层）：只做 prevention 残差，trigger 驱动 + 独立 + 读码核验 |
| `model-tiers` | [workflow/model-tiers.md](./workflow/model-tiers.md) | 模型档位映射（强/中/弱职责 + canonical 缺省 + config 覆盖语义） |
| `subagent-dispatch-contract` | [workflow/subagent-dispatch-contract.md](./workflow/subagent-dispatch-contract.md) | 已决定派发后的完整任务清单、容量分批、effort 回退、终态与本轮结果双门 |

## 规则集

| 用途 | 目录 | 内容 |
|---|---|---|
| 设计审（`/sdflow-spec-review`） | [workflow/spec-checklists/](./workflow/spec-checklists/) | base `BASE-NN` + domains，含 devex、frontend（+frontend-react）；10 件 |
| 代码审（`/sdflow-code-review`） | [workflow/code-checklists/](./workflow/code-checklists/) | base `CR-NN` + domains，含 frontend（+frontend-react）；10 件 |
| 说明类 + 规范文本 | [workflow/reference/](./workflow/reference/) | 多为说明类（可删不影响执行），另含 **change 拆分标准单一源**（`change-decomposition-standard.md`，被三处 SKILL 引为执行必需的规范文本）；7 件 |
| 提示词 | [workflow/prompts/](./workflow/prompts/) | 5 件 |

## 人读概念指南

`workflow/sdflow-guide.html`（自包含 HTML，浏览器直接打开）与 `workflow/checklists-guide.html`、`workflow/workflow-rules-guide.html` 均已随 bundle 铺入本仓，属**人读面**，不参与机检。

## 与 `openspec/specs/` 的关系

本文件是 **workflow 规则的索引**（「怎么写 spec / 怎么审」的流程面）；`openspec/specs/` 下的四块是**本仓系统的基线契约**（能力契约面 / 层与依赖方向 / 不可变面 / 判据纪律）。两者不同层：前者是方法，后者是被描述的对象。

## 目录约定（sdflow 配套）

> 本节是**硬约定**：新增 capability、change、as-built 骨架一律按此落位；要改本节须用户裁决，不得按单批方便自行变更。

### `openspec/specs/` —— 能力基线契约

| 形态 | 路径 | 约定 |
|---|---|---|
| 能力契约 | `specs/<capability>/spec.md` | `<capability>` = kebab-case（全小写、连字符分隔，如 `capability-contract` / `layering-and-ports`）；**一层目录、不嵌套**；文件名固定 `spec.md` |
| SpecLang as-built 骨架 | `specs/as-built/<capability>/spec.yaml` | 同一 `<capability>` 命名法；文件名固定 `spec.yaml`，**不用 `spec.md`** —— `spec.md` 是 openspec 自己的能力规格位，两套格式不得争同一路径 |
| SpecLang 手写行为契约 | `specs/contracts/<对象>.spec.yaml` | `<对象>` = kebab-case（如 `gate-adjudication` / `member-state-transition` / `handoff-assertion-guard`）；**与 `as-built/` 并存、禁止合并**：`as-built/**` 是生成器产物（整文件覆盖写），手写契约搬进去等于下次重生成即被抹；且同名不同义（`as-built/gate-adjudication` 1 模块 vs `contracts/gate-adjudication` 10 模块）。用户 2026-12-06 裁决登记 |

### `openspec/changes/` —— change 三件套

| 形态 | 路径 | 约定 |
|---|---|---|
| 进行中的 change | `changes/<change-id>/` | `<change-id>` = kebab-case，可带日期后缀（如 `baseline-20261202` / `engineering-hardening-20261205`） |
| **三件套（必需）** | `changes/<change-id>/proposal.md` · `design.md` · `tasks.md` | 提案（为什么改）／设计（怎么改）／任务（分步与完成判据）。三者同名同层，**不放进子目录** |
| 可选扩展 | `.openspec.yaml` · `specs/<capability>/spec.md`（本 change 的 delta 规格）· `impl-reports/` | 均为可选；delta 规格的 `<capability>` 与 `specs/` 顶层同名 |
| 归档 | `changes/archive/<YYYY-MM-DD>-<change-id>/` | change 收尾后整体移入，目录名加日期前缀，内部结构不变 |

### `openspec/ledgers/` —— 活台账（**唯一事实源**）

| 形态 | 路径 | 约定 |
|---|---|---|
| 活台账 | `ledgers/<名称>.md` | 会被后续批次**继续修改**、且修改本身需被追溯的台账 / 待办 / 缺陷档。文件名保持 `<名称>-<YYYYMMDD>.md` 形态，**不设子目录** |
| 时点归档 | （**不在此目录**）`packages/dsh-punky-swarm/reports/` | 时点审计报告、评审结论、基线快照、复盘稿 —— **写完即冻结，不得被引用为活源**。该目录被 `.gitignore` 忽略，故其内容**无版本保护**，读者须自行判断其是否仍成立 |
| 纪律（硬） | `ledgers/README.md` §二「失效判据」 | 每条「待办 / 未修」必须带 `复跑命令` + `期望读数` 两列，缺任一列 ⇒ 标 `UNVERIFIED` 且**不得进入排期**；禁止只记行号；修完必须**当批回写**（提交 sha 须出现在台账里） |

> 迁入理由（用户 2026-12-06 裁决 `Q-2 = B`）：`reports/` 无 diff、无评审、`git log` 查不到条目何时失效，
> 直接导致 2026-12-06 一次侦察查出 **12 条 finding 级失效登记**（明细见 `ledgers/tech-debt-ledger-20261021.md` §十八）。
> **发布面不变**：`openspec` 不进 `package.json#files`，不进 tarball。

现状偏差（如实记）：`changes/engineering-hardening-20261205/` 只有一个 `proposal.md`，缺 `design.md` / `tasks.md` 与 `specs/` delta，因而 `openspec validate --all` 报 `✗ Change must have at least one delta`。该红是本文件落笔前既有，本节只声明约定，不追溯修它。
