# 已归档探针（2026-11-16）

> **本目录只作历史留档，不维护、不建议运行。** 在役测试见 `test/*.test.js`（273 件）。

## 为什么归档

这 6 个文件在 `test/` 根目录下，但**从不被执行**：`npm test` 的发现口径是
`node --test test/*.test.js`，它们的扩展名是 `.mjs`，**不匹配通配符**。
同时**零外部引用**（test/lib/scripts/docs/package.json/README 全域核实，0 处）。

后果是它们既没有产出价值，又让 `test/` 目录看起来比实际大 —— 按 `scripts/README.md`
「新增脚本准入规则」同一口径处理：**说不清「何时跑」的东西不该留在在役目录**。
**本目录形态（已归档、不参与装载）即纪律 N12 的样例**：探针不进 `scripts/`、不进 `test/` 在册目录。

## 清单

| 文件 | 行 | 来源批次 | 性质（自述） |
|---|---|---|---|
| `g10-reach-probe.mjs` | 123 | `g10-fix-20261012` · lane `e1-g10` | 可达构型探针，取「修前逐字读数」 |
| `g10-toolface-probe.mjs` | 151 | 同批 · lane `e3-toolface` | 工具面接线定向探针，取「修前口径 / 修后读数」 |
| `g10-toolface2-probe.mjs` | 168 | 同批 · lane `e4-toolface` | 工具面接线定向探针（**读数件，非断言件**） |
| `g10-toolface-accept-smoke.mjs` | 70 | 同批 · lane `e3-toolface` | 在册工具真调回执（一手读数） |
| `g10-accept-probe.mjs` | 192 | 同批 · lane `e2-g10` | 修后 GREEN 列，与修前 RED 列对照 |
| `smoke-gate-v14.mjs` | 119 | V14 集成冒烟 | 独立脚本（自述「**非 test 套件**」）：gate 事件顺序核对 |

合计 **823 行**。5 个属同一批 `g10-fix-20261012`（该批已完结），1 个是独立冒烟脚本。

## 恢复方式

这些探针的价值在于「当时的 RED/GREEN 对照读数」，读数已落在当时的批次产物中；
需要复跑时优先**重写一个更小的探针**，确需原件则
`git log --diff-filter=R -- test/_archive/g10-probes-20261012/<文件>` 追溯并 `git checkout`。

## 不在本目录的东西（别再动）

`test/helpers/**`（21 件，在役夹具，被大量测试 import）、`test/fixtures/**`（在役数据）、
`test/*.test.js`（273 件，全员在 `npm test` 链路上）。
