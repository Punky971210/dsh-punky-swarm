# 归档脚本（2026-12-01 · 批 `punky-slim-retire-20261201`）

> **本目录只作历史留档，不维护、不建议运行。**
> 在役脚本见 `scripts/README.md`。本目录内容若与在役实现不一致，**以在役实现为准**。
> 归档目录**不入发布包**（`package.json` 的 `files` 含 `!scripts/_archive`），仅存于仓库。

## 为什么归档

用户 2026-12-01 裁决（P-09 一族，批 `punky-slim-retire-20261201`）：词表 **72 条 `kind:'gate'` 词条**整表退役，`scripts/check-vocab-counts.mjs`（**266 行**）**同批退役**；`lib/state/vocabulary.js` 的 `gateCodeKnown` / `tokensOfKind` 两个**零生产消费**导出一并删除。

判定依据 = **两条职责的判据对象同时消失**（不是「没人跑」）：

| 职责 | 判据对象 | 词表空表後 |
|---|---|---|
| ① 发射码 ⊆ 词表 | `vocabulary.json` 的 `kind:'gate'` 码集 | 码集为空 ⇒ 缺口恒 = **全部**发射码 ⇒ 恒红（不可判） |
| ② 底料不含「仅标识符」token | 同上码集 ∩ 仅标识符 token 集 | 空集交集恒为 ∅ ⇒ 恒绿（不可判） |

⇒ 留着它只会得到一条「要么恒红、要么恒绿」的假判据，性质与 2026-11-16 归档的那 12 件一致。
另：脚本自身不写任何期望码数、两侧全运行期计算，**这一点是对的**（`docs/criteria-ledger.md` 曾把它列为「自指判据范本」）—— 归档的是它的**判据对象**，不是否定它的写法。

## 为什么是「归档」而不是「删除」

用户裁决口径：**退役 ≠ 删除**。归档后可随时复活：
`git show <sha>~1:scripts/check-vocab-counts.mjs`（`<sha>` = 本批提交）；或 `git checkout <sha>~1 -- scripts/check-vocab-counts.mjs`。
⚠ 复活**脚本本身不足以**复活判据：还需重建 72 条 gate 词条与 `gateCodeKnown` / `tokensOfKind` 两个导出（重建材料见 `lib/state/vocabulary.js` 的 Git 历史与本批产物 `exec/p09.md`）。

## 归档后同步修正的引用（6 处）

| 位置 | 原引用 | 改为 |
|---|---|---|
| `test/accept-pack2-vocabulary.test.js` `AC-pack2-1` | 「脚本在场 ＋ 两条职责齐备」（读源码四处正则） | **退役形态不变式**：在役面与归档本恰一在场（皆无 = 直接删除；皆有 = 退役未落地） |
| 同件 `AC-pack2-2` | `spawnSync` exit 0 ＋ 独立复算「发射码 ∖ 词表」= ∅ | **整例删除 ＋ 留痕块**（判据对象整体消失，不改成假通过的空断言） |
| 同件 `AC-pack2-9` 前半 | 读脚本源码断言「对 `counts` 零判定性引用」 | 删该半（载体已归档）；`test/` 侧「counts 不当真值」半原样保留 |
| `test/ts-gate-face.test.js` `AC-T4-f` | 真跑 CLI 取**运行期**面读数与单点现算逐轴对拍 | **整例删除 ＋ 留痕块**（生产侧零消费，对拍无对象） |
| `scripts/audit/fragility.mjs` `SN-5` | `file: 'scripts/check-vocab-counts.mjs'` | 归档路径（样本 `text` 内联、不读盘 ⇒ 自测不受影响；改的是 label 真实性），与 `SF-2` 同法 |
| `scripts/README.md` §1.2 登记行 | 「test 依赖（8 个）」清单里的 **266 行**行 | 移出该清单，登记进 §三「已归档」 |

## 未修正的历史引用（有意保留）

- `lib/state/gates/acceptance-coverage.js:230`、`lib/state/gates/owns.js:52`、`lib/state/gates/settle-output.js:92`、`lib/tools/handoff-assert-guard.js:53`、`lib/wave-plan.js:1241`：注释里仍以「`code: 'GATE_…'` 行内字面量是该机检唯一可见形态」解释**书写纪律**。那不是功能依赖，且「码以行内字面量写（不用常量间接）」这条纪律**本身仍成立**（不依赖机检也存在）；改动它们属别的 lane 的文件域。
- `docs/criteria-ledger.md`（C3 / E5 行）、`docs/quality-remediation-plan-20261116.md`、`reports/tech-debt-ledger-20261021.md`、`reports/code-review-20261125.md`：历史读数与台账口径（把本脚本当「自指判据范本」/退出码先例）—— 历史证据，改动即篡改。

## 代价（用户已决、知情接受）

**自本批起，新增 `GATE_*` 码不再有机检守护**：既不会被要求登记，也不会因未登记而被点名；「发射码 ⊆ 词表」这条判据面**整体退出本仓**。面单点 `scripts/lib/source-face.mjs` 仍在役（`test/ts-gate-face.test.js` 的面集合相等判据与 `test/retired-locks.test.js` 继续消费它）。

## 恢复方式

优先**重写一个更小的脚本**而不是复活整份历史脚本；确需原件则按上文 `git checkout` 追溯。

## 本批统计

**1 文件 / 266 行**。归档后 `scripts/` 在役面（`scripts/asset-ratio.mjs` 口径，不含 `_archive`/`out`）**32 → 31 件**、**13,301 → 13,035 行**。
