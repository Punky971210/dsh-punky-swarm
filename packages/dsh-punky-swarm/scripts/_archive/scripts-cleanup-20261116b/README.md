# `scripts/_archive/scripts-cleanup-20261116b/` —— 判据可信度台账清理批（2026-11-16）

> 归档依据：`docs/criteria-ledger.md` 一、1.2 的 B2 / 1.4 的 D5，用户 2026-11-16 裁决 = 归档。
> 判定规则来自 `scripts/README.md` §二「新增脚本的准入规则」第 1 条：
> **写不出「何时跑」就不要提交** —— 下面两件的共同问题是「有设计、无复跑时机、无消费者」。

| 文件 | 行 | 归档理由 | 证据 |
|---|---|---|---|
| `neighbor-scan.mjs` | 570 | 与 `baseline` 棘轮功能疑似重叠；触发只有 `npm run quantity:scan`，**无人自动跑**，台账「何时跑」列写不出具体时机 | `scripts/README.md` 原 §1.1 状态 `有入口·需手动`；全仓引用面只剩自身 + `audit/fragility.mjs` 的说明性注释（无 import、无 spawn、无 test 依赖） |
| `tool-face-audit.mjs` | 169 | 自述「⚠ 无明确复跑时机」；产 `reports/tool-face-audit.json` 后无任何消费方 | 全仓引用面只剩自身 + `tool-face-diff.mjs` 的一行说明性注释（无 import） |

## 归档前核实（可重跑）

```bash
cd packages/dsh-punky-swarm

# 零 test 依赖：两个文件名在 test/ 下零命中
grep -rn "neighbor-scan\|tool-face-audit" test/ | wc -l     # 期望 0

# 零 lib 依赖
grep -rn "neighbor-scan\|tool-face-audit" lib/ | wc -l      # 期望 0
```

## 连带影响（已处置）

1. `package.json` 的 `quantity:scan` script **已移除**（唯一入口随脚本归档）。
2. `scripts/audit/fragility.mjs` 头注中原指 `scripts/neighbor-scan.mjs` 的说明已改标归档路径。
3. **订正（2026-11-17）**：原记「`tool-face-diff.mjs` 归档后零消费者」——**错**。它另有真行为消费者 `test/tool-face-ledger.test.js`（`:105` 动态 import + `:125` 子进程探针）⇒ 属 `test 依赖`，**不待裁、不应归档**。
4. 归档件 `tool-face-audit.mjs` 内的 `import { diffToolFace, DELETED_5 } from './tool-face-diff.mjs'` 已成**断链**（归档后目录不同）——归档件按定义不再运行，属预期；**若将来要复活它，须先把该 import 改回 `../tool-face-diff.mjs`**。

## 恢复方式

移回 `scripts/` 即恢复代码；`quantity:scan` 入口需同时在 `package.json` 补回。
