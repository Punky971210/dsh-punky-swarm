# Spec Delta · 完成判据（引擎侧证据 + 门链合取）

## Purpose

把「lane 完成」从 agent 自报降级为**触发信号**，并把「什么才算完成」写成可引用的成文判据：
完成 = 引擎侧证据的合取，且该合取由**逐门 `throw`** 的硬门链实现，软检查不计入合取面。

## ADDED Requirements

### Requirement: 完成判据成文且可引用

`presets/punky-preset/references/discipline.md` §0b SHALL 含一节「完成的判据：引擎侧证据 ＋ 门链合取」，
其中 SHALL 明写两条：① agent 自报只触发 Leader 去跑引擎侧核验，SHALL NOT 构成完成依据；
② 门链 = N 个硬门逐门 `throw`，任一拒即停在 `review`。

#### Scenario: 判据句在场

- **WHEN** 在 `packages/dsh-punky-swarm` 跑 `Select-String -Path presets/punky-preset/references/discipline.md -Pattern '8 硬门'`
- **THEN** 命中数 SHALL ≥ 1；`-Pattern '9 门'`（指把软 preflight 计进合取面的旧口径）SHALL 为 `0`

### Requirement: 硬门与软检查分列，不混算

成文判据 SHALL 把硬门数（当前 8）与软 preflight（`soft: true`，仅 `log.warn`、不参与合取）分列陈述，
并 SHALL 给出门链实现锚点 `lib/state/store/member-gates.js:184-360`。

#### Scenario: 门数与实现对齐

- **WHEN** 在 `lib/state/store/member-gates.js` 的 `runMergedGateChain` 内数 `gates.check*Gate(` 调用（排除批级 `checkCompleteGate`）
- **THEN** 读数 SHALL 为 `8`；且该段内 `throw new Error` 的处数 SHALL 为 `9`（其中 `checkCommandGate` 分支两处）、`soft: true` SHALL 恰在 `:350`

### Requirement: 判据不引入新拒码

本节只写判据与门链形态，SHALL NOT 新增任何 `GATE_*` 码，SHALL NOT 改变任何门的判定顺序与拒态文案。

#### Scenario: 无新码

- **WHEN** 对本次改动跑 `git diff 627d2f4..HEAD -- presets/punky-preset/references/discipline.md`
- **THEN** 新增行中 SHALL NOT 出现新的 `GATE_` 码名（只允许引用既有码）
