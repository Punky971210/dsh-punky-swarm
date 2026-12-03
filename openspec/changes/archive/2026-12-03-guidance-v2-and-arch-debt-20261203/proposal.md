# Proposal · 常驻指引瘦身、判据面退役与架构债消红

> **本 change 是「已完成改动的追溯性收编」**，不是待实现需求：它描述的九项改动已在
> `c5198eb..07a20f8` 的九个提交里落地并通过全量回归（`npm test` exit 0，六段全 GREEN）。
> 写下来的目的与 `baseline-20261202` 同构 —— **给代码审核与后续审计一个写下来的意图锚**：
> 没有它，`sdflow-code-review` 的 scope-drift 审计只能拿 commit message 猜意图，
> 而这正是本 change 要治的病之一（"汇报只有编号没有实质"）。
>
> 判据：本 change 的 proposal 与 tasks 逐条对得上 diff；对不上的即为 scope-creep，由审核镜判。

## Why

2026-12-03 的核实确认了两个反复出现的信息病，二者同源 —— **信息只在"有人去读"的地方存活，而没人读的地方自称有效**：

1. **病 A · followup 假需求**：批次执行期回传的 followup 条目大量无法核实（编号可解析但后果不可复现），
   被下游当既有缺口引用后，污染沿 DAG 扩散。两次独立度量显示 followup 同批探针率已高于 blocking，
   说明问题不在"档次失衡"而在**消费点没有核实义务**。
2. **病 B · 只有编号没有实质**：`F-1` / `D-4` 这类编号在不同批次里同号异义（实测同名跨 45 个批次），
   文档与回报里大量出现"见某文件 / 同上"式引用。实测 DANGLING 率：artifacts 1.30%、
   仓内文档 24.2%、openspec 29.3%、archive 48.1%。

根部原因：常驻指引当时是 **33 条**、细则面 `references/discipline.md` 达 112 KB。
后者**从不被自动注入** —— 写在里面的规则，模型在回合中根本看不到。所谓"有规则"是文档层的自证。

## What Changes

- **常驻指引 33 条 → 12 条（N1–N12）**：只保留"每回合必然需要"的判据；条数与正文双降
  （注入正文 2,086 字符，单条最长 230，限 260），`cordis.patch.yml` 与 `presets/punky-preset/agent.cordis.yml`
  两侧逐字同文。被移出的内容**不是删除**，是下沉到按需面（`references/discipline.md` 的 `#§0y` / `#§0z`），
  并由常驻面留指针。
- **呈现规范入全局常驻面**：`~/.dsh/AGENTS.md` 增「禁只写编号（全场合）」条 —— 任何编号必须同行带
  一句话实质 + 可核锚点；只给编号或写"见上/同上"按**未读**处理。落点为什么是全局而不是 persona：
  病 B 在写作与调研线同样发作，全局面才覆盖全部会话。
- **验收判据形态条入全局常驻面**：「只规定怎么核，不规定核出什么」；禁止对执行者产出的定性结论
  施加分布约束（"各档 ≥1"之类）；值域闭集 / 条目列表 / 逐项可核交叉约束三类允许。
- **30 件工具描述去沿革**：MCP 工具 `description` 里的历史演进叙述（"原为…后改为…"）删除，
  只留当前契约。A 档改写后合计 7,481 字符（原 8,659）。
- **两件 absence 锁测试退役（**BREAKING**，判据面）**：删除 `test/retired-locks.test.js`
  （624 行 / 10 用例 / 48,357 B）与 `test/hygiene-comment-literals.test.js`（130 行 / 1 用例 / 7,573 B）。
  **不引入替代护栏** —— 被锚定的内容已按用户裁决舍弃，"锚定已舍弃内容"本身就是假绿来源。
  连带清理 `accept-pack2-vocabulary.test.js` 的 13 处引用。
- **`scripts/arch-check.mjs` 消红并接入 CI**：删除无人消费的 `debtPairs` 解析与 `include_debt` 死键，
  `.punky/arch.yml` 的 `rules.debt` 段明确标注「仅供人读」；新增 4 条 `allowed` 白名单（各带三段式理由）。
  `.github/workflows/ci.yml` 新增独立 step 执行 arch-check（此前既不在 `npm test` 也不在 CI ⇒
  红了数月无人知）。
- **成员名可读**（新行为）：引擎自派 worker 时向宿主传 `name`，形态 `<lane-slug>-<sha256(batchId) 前 4 hex>`，
  取代宿主默认的 `agent-<序数>`。撞名时剥 name 重试一次（fail-open 回落默认名）。
- **锚用段位置不用行号**：`.punky/arch.yml` 与 `scripts/arch-check.mjs` 里 `rules.debt` 的锚由 `:143`
  改为「文件末尾的 `debt:` 段」，并把 `member.dispatch` 事件缺 `name` 一事的判定与重评触发条件留档在写入点。

## Capabilities

### New Capabilities

- `dispatch-identity`：引擎自派 worker 的成员身份契约 —— 名字形态、宿主要求、撞名降级、事件面可复算性。
- `guidance-injection`：指引注入面分层契约 —— 哪些规则必须在每回合上下文里，哪些可以按需读，
  以及两类内容各自的篇幅与形态约束。

### Modified Capabilities

（无。`criteria-discipline` / `frozen-surfaces` / `layering-and-ports` / `capability-contract` 四块的
Requirement 文本本次一字未改；判据面的变化是新 capability `dispatch-identity` 与 `guidance-injection`
所辖的行为，不是对既有 Requirement 的改写。）

## Impact

- **代码**：`lib/engine/dispatch-core.js`（新增 `workerNameOf` + 事件面留档注释）、
  `lib/provider-dsh/agent.js`（`NAME_REJECTED` 处理 + `withName` + 撞名重试）、
  `lib/engine/dispatch-mode.js` → `lib/dispatch-mode.js`（移动，字节不变）、
  `lib/engine/dispatch.js` / `lib/guard/write-path-guard.js`（import 路径跟改）、
  `lib/engine/dispatch-taskpack.js`（**任务包规则第 4 条文本 +102 B**：加「不搬产物正文原文——实质必留：
  改了什么/验了什么/结论 ＋ 锚点」；影响每个被派发 worker 收到的指令，并连带两件黄金基线重冻）、
  `lib/tools/*.js` 9 件（工具 `description` 去沿革，A 档改写）、
  `scripts/arch-check.mjs`（删死键 + 锚改段位置 + **空扫描面 fail-closed 守卫**）、
  `scripts/dev/check-clean-import.mjs`（由 `probe-` 更名，R097：354 行不变、8 行自指文本随改名而改）。
- **判据面**：`test/` **净 −686 行**（`+134 / −820`：删两件共 754 行 + 新增 `worker-name.test.js` 105 行 +
  其余零星净值；原写「净减 754 行」只算了被删两件的体量，忽略了新增与其余改动 —— 见审核批 `DRIFT-02`）；
  `test/worker-name.test.js` 新增 6 用例。**HEAD 实测 302 文件 / 76,765 行**，与 `scripts/README.md`
  表值（301 / 76,660，锚 `@8b49a06`）的差额正是本 change 自己新增的那个测试文件 —— 故表在收批时
  **必须按最终 HEAD 重锚一次**（README `:154` 的并行 lane 单点重锚条款；本行读数即该重锚的输入）。
- **注入面**：`cordis.patch.yml` + `presets/punky-preset/agent.cordis.yml`（persona，两侧同文）、
  30 件工具 `description`（合计 **7,256** 字符）、`~/.dsh/AGENTS.md`（4,433 字符）。
- **台账与消费面**：新增 `packages/dsh-punky-swarm/docs/label-ledger.md`（53 行）＋ `.gitignore` 反取回行（+6）；
  新增 `skills/software-team/references/templates/gap-list.md`；改 `roles/reviewer.md`（「禁只写编号」入 MUST 面）、
  `roles/supervisor.md`（gap-list 载体 `.json` → `.md`）、`references/workflow.md`（模板映射 6 → 7）；
  `test/_archive/g10-probes-20261012/README.md`（+1 行，标为 N12 样例）。
  （原 Impact 未列这一段，属声明粒度缺口 —— 见审核批 `CREEP-04`/`CREEP-05`。）
- **CI**：新增 arch-check 独立 step，`exit≠0` 即红。
- **依赖**：无新增运行时依赖；`createHash` 来自 node 内置 `crypto`。
- **破坏面**：删测试是判据面破坏性变更 —— 依赖那两个文件存在的外部脚本会断（实测全仓 0 处引用）。
