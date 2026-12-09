# Planning Decisions · 追溯性 change 的建面偏离与取舍

> lane `p2-openspec-change`（plan / coordinator）｜批次 `sdflow-code-review-20261121`
> 本文件记录建立本 change 过程中的**规划层决策**，尤其是「与理想形态不一致」的地方 —— 如实登记，不粉饰。

## 1. 与 sdflow 四件套的关系

| 项 | 理想形态 | 实际形态 | 理由 |
|---|---|---|---|
| 时机 | 先有 change 四件套，后有实现 | 实现已在工作树，本 change **反向**建立 | 该仓此前无 `openspec/`，用户裁决（2026-11-21）采用方案 C：先 `openspec init` 再补四件套，作为本轮审计的权威意图源 |
| 内容来源 | 需求方书面承诺 | 逐条转写 `plan/intent.md` 的 `SP-01`…`SP-20`（代理意图源） | `git diff` 正文**未被阅读**，避免「从实现反推意图」的自证循环 |
| 效力 | 需求方签核 | 可机械校验的断言集 | 降级随产物传播，见 `proposal.md` 的 `## Impact` 末段 |

## 2. 切片偏离

切片偏离: 无

理由逐条：

1. `SP-01`…`SP-20` **全部 20 条**均已落入 `proposal.md` 的 `## What Changes` 表与 `tasks.md` 的 8 个任务组，
   覆盖面一一对齐，无遗漏、无合并、无改写语义。
2. `SP-21` / `SP-22` 按**跨批归属**排除（属 `provider-compat-sweep-drop-20261120` 批次，同一工作树），
   只出现在 `proposal.md` 的 `## Non-Goals`；这不是「本批漏做」，而是「本就不属本批」。
3. `SP-23`（subtasks checkpoint 方言）按前序 lane 已判的 `UNRESOLVABLE` 排除 —— 本批工作树无
   `lib/state/resume.js` / `lib/tools/lane-worktree-tools.js` 改动，零信号面。为其编造需求即造假。
4. capability 切为单一 `engine-identity`（4 条需求），未按四值涉及面拆成 4 个 capability：涉及面枚举
   （`工具面`/`渲染面`/`状态面`/`配置面`）是**判据面**的分类，不是 capability 边界；把同一能力按面拆成四个
   capability 会让「同一条行为」分散在四处，反而不利审计对账。

## 3. 取舍记录

| 决策点 | 选择 | 替代方案与被否理由 |
|---|---|---|
| 是否写 `## Capabilities` 段 | 写（`### New Capabilities` 一条） | 不写：违反 spec-driven 模板形态，且丢掉了 change 与 `specs/<capability>/` 的显式映射 |
| delta 需求条数 | 4 条（四层寻址 / 节流 observe / `activity` 渲染 / description 上限） | 按任务组拆 8 条：`MAX_DELTAS_PER_CHANGE=10` 虽容得下，但 SP 与 requirement 的粒度不同 —— 任务组是执行粒度，需求是行为粒度，硬拆会让同一行为出现多条近乎重复的需求 |
| `tasks.md` 勾选状态 | 全部 `[x]` | 全 `[ ]`：与「工作树已实现」的事实矛盾；勾选语义已在文件头注明「声称已落地 ≠ 已通过审计」 |
| 是否把 `AC`/`gap-list` 写进 spec | 不写 | 写：openspec spec 是**行为契约**，验收判定属 `plan/acceptance.md` 与 audit 层，混写会让两个真源打架 |
| 是否从 `git diff` 补细节 | 不补 | 补：一旦读了 diff 正文，声称与实现同源，scope 审计失去意义 |

## 4. 未决与交接

- 本 change **不含** `openspec/specs/engine-identity/spec.md`（主 spec 面）—— 该面由 `openspec archive` 在
  归档时从 delta 生成，本 lane 不预写，避免出现「两份主 spec 真源」。
- 本 change 的达成判定**不在** openspec 面：`SP-01`…`SP-22` 的逐条判定见 `plan/acceptance.md`（`AC-01`…`AC-22`），
  `SP-23` 见 `AC-23`（`不可核`）。openspec 只提供意图面，不提供验收面。
- 若后续要归档本 change，须先跑 `openspec archive` —— 那会写 `openspec/specs/`，属新的写动作，不在本 lane 授权内。
