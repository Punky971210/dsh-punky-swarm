# 归档脚本（2026-11-16）

> **本目录只作历史留档，不维护、不建议运行。**
> 这些文件已从 `scripts/audit/` 与 `scripts/lib/` 移出。在役脚本见 `scripts/README.md`。
> 本目录内容若与在役实现不一致，**以 `scripts/` 与包根 `cordis.patch.yml` 为准**。

## 为什么归档

用户 2026-11-16 裁决（Q-1 = B，全部归档）：`scripts/audit/` 下 12 个脚本**零外部入口**——不在 CI、不在 `package.json` scripts、无任何 `test/` import/spawn——构成一套自成一体的审计工具链，其审计动作均已完成。

判定标准两条，满足其一即可走：

- **A 类（使命完成）**：产出的文档已不存在 ⇒ 工具存在的理由消失
- **B 类（自述一次性）**：脚本头自述「一次性工具」，且硬编码了某次动作的清单

## A 类 · 产出文档已消失（7 个）

| 文件 | 行 | 归档理由 | 证据 |
|---|---|---|---|
| `gen-register.mjs` | 252 | **输出目标已不存在**；且自述「**无** `--check` / `--dry-run`，执行即写盘 ⇒ 缺省 = 就地覆写正档」⇒ 跑它等于往 `docs/` 撒垃圾 | 输出目标 `docs/frozen-register-2026-09-21.md` + 另引 3 个 docs，**全部 MISSING** |
| `reachability.mjs` | 236 | 为「三分类判读表」提供机器侧证据，判读表已不存在 | `docs/reachability-audit-2026-09-21.md` + `docs/gate-code-classification-2026-09-22.md` **MISSING** |
| `dead-code2.mjs` | 104 | 死管线根：输出 `scripts/audit/out/dead-code-classified.json` | `out/` 已被 `.gitignore:25`（`**/scripts/audit/out/`）忽略 ⇒ 产出从不入库 |
| `classify.mjs` | 64 | 同管线下游：消费 `dead-code-classified.json`，产 `unwired-summary.json` | 同上 |
| `plan-lists.mjs` | 51 | 同管线下游：消费 `unwired-summary.json` 归一为施工清单；**零引用** | 同上 |
| `fixtures.mjs` | 330 | 夹具台账；引用的审计报告已不存在 | `docs/fixture-audit-2026-09-21.md` **MISSING** |
| `probe-ctx.mjs` | 87 | 它服务的对象已归档 | 自述服务 `scripts/probe-sweep-defer.mjs` ⇒ 该文件已于 `20728bd`（2026-11-15）移入 `../scripts-cleanup-20261115/` |

## B 类 · 自述一次性，硬编码某次动作清单（2 个）

| 文件 | 行 | 归档理由 | 证据 |
|---|---|---|---|
| `prune-c1.mjs` | 71 | 自述「**一次性工具**，N2/C1 激进档」；硬编码 `PRUNE` 删除清单（`parseLabel` / `sweepExpiredHandles` / `clearSessionState` 等 19 项） | 脚本头自述 + 源码 `PRUNE` 常量 |
| `strip-dead-tests.mjs` | 73 | 自述「**一次性工具**：删除引用已删符号的整 test 块」；硬编码 `SYMBOLS` 清单（与上者同一批 19 项） | 脚本头自述 + 源码 `SYMBOLS` 常量 |

## C 类 · 有设计但从未接线，用户裁定一并归档（3 个）

| 文件 | 行 | 归档理由 | 证据 |
|---|---|---|---|
| `gates.mjs` | 372 | 门禁台账 + `--check` 漂移比对（自述「默认不阻断，退出码恒 0」），**从未接线** | 零 CI / 零 `package.json` / 零 test 依赖 |
| `strength.mjs` | 196 | 是 `gates.mjs --selftest` 的实现（断言强度四分 title/exact/weak/other）；随 `gates.mjs` 一体 | 被 `gates.mjs` import |
| `tool-face-count.mjs` | 520 | 工具定义面尺子（自述「只读、可原样重跑」），**从未接线** | 零 CI / 零 `package.json` / 零 test import |

**C 类的另一条路被明确否掉**：本可留作「常设·未接线」，但用户裁决认为——**说不清什么时候会用的尺子，留在在役目录等于未来的第二份技术债**。归档后可随时 `git checkout` 复活。

## 归档后同步修正的引用（3 处）

归档会让 3 处活引用指向不存在的路径，已在同一提交内修正：

| 位置 | 原引用 | 改为 |
|---|---|---|
| `scripts/audit/fragility.mjs` 自测样本 `SF-2` 的 `file` 字段 | `scripts/audit/tool-face-count.mjs` | `scripts/_archive/scripts-cleanup-20261116/tool-face-count.mjs`（该样本 `text` 内联，不读盘 ⇒ 自测不受影响，改的是 label 真实性） |
| 同上，边界清单注释（3 处） | `scripts/audit/{reachability,strength,tool-face-*}.mjs` | 归档路径 + 「已归档」标注 |
| `test/fixture-team-ledger.test.js:114` 注释 | `scripts/audit/fixtures.mjs` | 归档路径 + 「已归档」 |

## 未修正的历史引用（有意保留）

以下两处引用在归档**之前**就已失效，非本次动作造成，按「不擅自清理预先存在问题」保留：

- `scripts/audit/fragility.mjs` 边界清单里的 `scripts/docs-consistency.mjs`（已于 2026-11-15 归档）与 `scripts/build-sync-guard.mjs`（更早已不存在）
- `docs/baseline-requiredkeys-correction-20261015.md`（13 处）、`docs/m2-semantic-audit-20261015.md`（5 处）对 `tool-face-count.mjs` 的引用——**历史审计报告的原始读数记录，改动即篡改证据**。阅读时按本目录路径理解。

## 恢复方式

需要复跑某件时，优先**重写一个更小的脚本**而不是复活整份历史脚本；确需原件则
`git log --diff-filter=R -- <当前归档路径>` 追溯并 `git checkout <sha>~1 -- <原路径>`。

## 本批统计

12 文件 / 2356 行。归档后 `scripts/` 在役脚本由 37 个降至 **25 个**（11140 行 → 8787 行）。
