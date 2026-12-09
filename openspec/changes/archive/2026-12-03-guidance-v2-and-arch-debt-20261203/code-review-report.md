# Code Review Report · `guidance-v2-and-arch-debt-20261203`

> 评审对象：`c5198eb..07a20f8`（9 个提交 / 42 个文件 / `+446 −945`）
> 方法论：`sdflow-code-review`（阶段三编排），执行位 = DSH 集群（**非** skill 支持面，见 §0）
> 报告落点：本文件；证据落批次产物根 `punky-sdflow-review-20261203b/`

## §0 宿主与形态声明（必读，先说清降级面）

- **`SDFLOW_HOST=unknown`**：`~/.sdflow/hack/resolve-models.sh` 判不出宿主（本机是 DSH，既无 `CLAUDECODE`
  也无 `CODEX_THREAD_ID`）。按 skill 原文，该值意味着「不 fan-out，Step1/Step2 均降级主 session 亲做」。
- **实际执行偏离**：经用户当轮裁决（`q2=A`），本 executor 用 **DSH subagent 等价实现 fan-out**
  （5 个 fresh-context 子代理：scope 审计 1 + 评审镜 4），而非主 session 亲做。
- **因此不落 `fanout-capability` 锚**：该锚的 `host=` 与 `mirrors=` 会自相矛盾（`host="unknown"` 却报多镜）；
  落它等于在结构化字段里写一句假话。此处以文字声明替代 —— **MUST NOT** 据此认为「多镜独立性已被机判证明」。
- **无跨模型第二意见**：HR-TG 命中 `TG-26`（见 §3），按 skill 应单开一次领域专属 cross-model 审核；
  本机所有子代理同模型，**无跨模型通道** ⇒ 该项降级为 `r2-adv-race` 同面覆盖，**未获跨模型第二意见**。
- `metrics.enabled: false`（`openspec/config.yaml:91`）⇒ 按 skill 门控，本轮**不落** `lens-metric` 与
  `ref-check` 锚；引用核的三态计数改以散文 + 表形式呈现（§4），不冒充机读锚。

<!-- sdflow:step1-broad-review v1 mode="subagent" -->

## §1 Step1 · 自持 scope 审计

产物 `plan/scope-audit.md`（32,719 B / 136 行，前批原产物 + 搬运核验节；前批 `s1-scope` 因建批漏
`consume` 被 B1 门拦、批 abort，本批用搬运 lane 承接，四条读数重跑确认基线未漂）。

| 轴 | 读数 |
|---|---|
| 完成度五态（27 条 tracked task） | DONE **20** / CHANGED **3** / PARTIAL **4** / NOT DONE 0 / UNVERIFIABLE 0 |
| scope-drift（42 个 diff 文件） | **35 有覆盖 / 7 出圈**（`CREEP-01..05`，每条带 proposal 行号对照面） |
| Non-Goals（5 条） | **逐条核过，无一被违反** |
| blocking 候选 | **0** |

CHANGED 3 条 = `1.4`（判据路径写成仓根，实为 `packages/dsh-punky-swarm/docs/`）、`1.5`（判据要「`只写元数据`
命中 3 处」，实测 1 处 —— 另两处旧短语按设计已被改写）、`3.4`（判据写 R100/内容不变，实测 R097）。

## §2 Step2 · 镜头规划与派发

**前置 `trivial_shape` 判定**（机判，非跳过）：

```
[trivial_shape] NOT_EXEMPT — logic-line:.github/workflows/ci.yml   (exit 1)
```

⇒ 有逻辑面，照常 fan-out（保守路径）。

| 镜 | lane | verdict | blocking | followup |
|---|---|---|---|---|
| 领域 | `r1-domain` | **reject** | 1（`F-1`） | 4 |
| 对抗·并发竞态 | `r2-adv-race` | refuted | 0 | 4 |
| 对抗·错误路径 | `r3-adv-errorpath` | approve | 0 | 10（5 中 / 5 低） |
| 历史（rename 条件命中） | `r4-history` | approve | 0 | 4 |
| 聚合复核 | `a1-verify` | —（机械核 + 合并） | — | — |

历史镜条件命中依据：`git diff --diff-filter=R --name-only c5198eb..HEAD` 非空（2 个 rename）。

## §3 HR-TG 判定

我判本轮命中的触发词集 = `{TG-01 后端服务变更, TG-15 新增 codepath, TG-26 并发/共享可变状态,
TG-28 developer-facing 交付面}`，交脚本做确定性交集：

```
hit:[TG-26]｜依据模型判定:[TG-01,TG-15,TG-26,TG-28]
```

<!-- sdflow:hr-tg v1 hit="TG-26" declared="TG-01,TG-15,TG-26,TG-28" evidence="dispatch-core.js 的 appendEvent / dispatchIndex / identityIndex 写入序、lane_claim 的 O_EXCL 锁、批 phase×member 状态机交叉 —— 属并发与共享可变状态面" -->

<!-- sdflow:outside-voice v1 host="unknown" runner="none" reason_code="host-unknown" site="code-voice" findings="0" truncated="false" -->
<!-- sdflow:outside-voice v1 host="unknown" runner="none" reason_code="host-unknown" site="hr-tg" findings="0" truncated="false" -->
<!-- sdflow:declared-sites v1 declared="code-voice,hr-tg" -->

命中即意味着应有一次跨模型第二意见 —— 本机无该通道，已在 §0 声明降级。

## §4 Findings 与机械引用核

**引用核**（`findings_ref_check.py`，脚本 sha256 `ce0add8e…`，`--root` = 仓根）：42 条 →
**pass 35 / fail 1 / uncheckable 6**。

- 唯一 `fail` = `HIST-02` 指向的 `design.md:107` —— 该行**已被 Leader 当轮修改**（把「有既有测试锚」
  改成「且无机械锚」），第二遍现状补核 `P2-HIST02-now`/`-trail` **均 pass** ⇒ 属锚点被改走，**不是** finding 失效。
- 6 条 `uncheckable` 全是 `evidence_pack` 形态，逐条用单行命令复跑，读数与源报告一致。

**合并去重**：42 → **38**（`MP-01..38`，0 删除），取重后 **MUST 2 / SHOULD 6 / 中 12 / 低 18**。
三组按同址合并：`MP-03`=`F-2`+`RRC-1`+`ERR-07`（三镜同址 `agent.js:299/:305-316`，取最重）、
`MP-14`=`GAP-04`+`HIST-06`、`MP-15`=`DRIFT-01`+`HIST-09`。分列互指：`MP-05`↔`MP-31`。
**禁合并**：`MP-01`↔`MP-02`（同锚点但「改台账」≠「改文案」）。

**抽核**：8 条 findings 的 `quote` **8/8** 真指向所声明行；5 条 dismissed 中 4/5 相符；
`D-4` 因实读为删除留痕注释、不承载其所指的退役锁断言，按反静默压制登记 `OBS-D-4` **未删**。

## §5 四态裁决与修复台账（Leader 面）

| 合并池 | 裁决 | 处置 | 可核读数 |
|---|---|---|---|
| `MP-01` F-1 授权缺位 | **采纳→已修** | `tasks.md` 新增 2.7（+102 B 与三数算术 `2229−2127=2752−2650=102`、重冻理由、影响面、代价） | 变更目录 `grep dispatch-taskpack` **0→2 命中**；`openspec validate` valid；两件黄金基线 36/36 pass |
| `MP-02` HIST-01 判据名撒谎 | **采纳→已修** | `checkpoint-resume-wire.test.js` 改注释 / `BASELINE_HEAD` 行内注 / 测试名 / 失败文案；`inject-budget.test.js:510` 加括注 | 36/36 pass；测试名不再称「与改前相同」，改为「与**当前冻结基线**相同」 |
| `MP-07` HIST-02 假锚 | **采纳→已修** | `design.md` 改为「**无机械锚**」并写明门禁已于 `911603b`「撤回（用户裁决）」撤除 | 同上 36/36 pass |
| `MP-12` GAP-01 判据面域 | **采纳→已修** | tasks `3.2`/`4.1`/`6.1` 三条 grep 判据加 `':!.../reports'`、`':!.../test/_archive'` 排除，并写明「历史面算进活面会让判据天生跑不过」 | — |
| `MP-13` GAP-02 无复算命令 | **采纳→已修** | tasks `2.4` 的 `7,481` → 实测 **7,256** 并补逐文件复算读数，如实标注「Δ225 之差未追」 | — |
| `MP-14` GAP-04 R100 | **采纳→已修** | tasks `3.4` 改为 **R097**，写明「354 行不变、8 行自指文本随改名而改，逻辑零改动」 | `git diff --name-status` 显示 R097 |
| `MP-16` ERR-01 空扫描面判绿 | **采纳→已修** | `arch-check.mjs` 的 `scanEdges` 增 `files.length === 0` fail-closed 守卫，返回 error ⇒ 上层 exit 2 | 正控（真仓）`files=201` exit **0**；反控（空 lib）修前 exit **0** → 修后 exit **2**；`--self-test` 6/6 GREEN |
| `MP-09/10/11` CREEP-01/02/03 | **采纳→已修** | `proposal.md` Impact 补齐 `dispatch-taskpack.js`（+102 B 规则文本 + 连带两件基线重冻）与 `lib/tools/*.js` 9 件；判据面读数由「净减 754」改实测 **−686**（`+134/−820`） | — |
| `MP-15` DRIFT-01 表漂移 | **采纳→待收批重锚** | 依 `scripts/README.md:154` 的「并行 lane 单点重锚」条款：**重锚只在全部修改合并后的最终 HEAD 做一次**，此刻重锚会造第二份读数源 | 当前实测 `production 200/40,524`、`tests 302/76,771`、`scripts 30/12,912`、`judgement 332/89,683`、占比 31.1% |
| `MP-08` HIST-03 删件无兜底 | **既有（接受）** | 处置合法性由前批 `deletion.md:165-170` 的 L-1..L-5 + 用户裁决背书 | `git grep -c RETIRED_CODES` exit 1 |
| `MP-06` RRC-4 早退留 running | **既有**（越界声明，非本 diff hunk） | 进下一批 | — |
| `MP-03` 三镜同址（agent.js 互斥回退） | **defer** | 可达性 **UNKNOWN**（三种拒因出自不同宿主代际，本机无老宿主对照）；无对照即动手等于猜 | 进 `buglist` |
| `MP-04` F-3 恒真断言 | **defer** | 改断言属判据面变更，需与「删测试不建替代护栏」的既有裁决对齐后再动 | 进 `buglist` |
| `MP-05` RRC-3 两通道命名不同源 | **defer** | D 通道实机读数 UNKNOWN，无对照 | 进 `todolist` |
| `MP-17..38`（中的余项 + 低 18 条） | **defer** | 其中 `MP-16..20` 同面域（判据健壮性）宜成组做「判据面补牙」批 | 进 `todolist` |

**采纳 11 条（10 已修 + 1 待收批重锚）/ defer 20 条 / 既有 2 条**。

## §6 复审（自动修复后的边界）

本轮有自动修复 ⇒ 按 skill 须复审修复 diff。范围限定为**本轮修复本身**：`arch-check.mjs` 的 9 行守卫 +
两件测试的文案 + 四个 `.md` 文档改动。复审结论以**可复跑读数为准**（不另派镜，理由：修复面为注释/守卫/文档，
无不涉及行为分支）：

- `node scripts/arch-check.mjs` → 正控 exit 0（`allowedPairs=76`）、反控 exit 2、`--self-test` 6/6 GREEN；
- `node --test test/checkpoint-resume-wire.test.js test/inject-budget.test.js` → 36/36 pass；
- 全量 `npm test` → 见 §7。

## §7 集成验证

修复完成后在**干净树**（全部改动已提交）跑全量回归：

```
npm test  →  exit 0，六段全 GREEN
  1 tests                            exit 0   失败名集 0 / TAP #fail 0 / 登记命中 0 / 新增红 0  (93.7s)
  2 evidence-guard                   exit 0   GREEN  (105.4s)
  3 check-memory-caliber             exit 0   GREEN
  4 check-memory-caliber@--selftest  exit 0   GREEN
  5 check-skill-frontmatter          exit 0   GREEN
  6 check-provider-caps              exit 0   GREEN
READOUT: failNames=[] / newRed=[] / registeredHit=[] / degraded=[] / exitCode=0
```

提交链：`07a20f8`（被审终点）→ `5aae81c`（批 B 的 `punky-teams` 指针）→ `41adf29`（本报告 §5 的
Step4 修复 + change 四件套）→ `8c21ab7`（asset-ratio 单点重锚，`MP-15` 收口）。

`MP-15` 的重锚读数（`@41adf29`，与 `scripts/README.md` 表值逐项相等）：`lib/ 200 / 40,524`、
`test/ 302 / 76,771`、`scripts/ 30 / 12,912`、合计 `332 / 89,683`、比值 **2.213**、生产占比 **31.1%**；
其中 `277` 个 `.test.js` ＋ `25` 个 helper ＝ `302` 已单独计数核实。

**本报告自身通过机检**（不是自称合规）：

```
python …/tools/anchor_lint.py --report <本文件> --layer code-review \
  --trigger-catalog openspec/workflow/trigger-catalog.md --root <仓根>
→ {"result": "CLEAN"}   exit 0
```

三轮才清：初版把锚写成行内代码（反引号包裹）⇒ 4 条 `missing-anchor`；去掉反引号后 ⇒ 2 条
`field="truncated" missing-field`（`outside-voice` 锚必带 `truncated ∈ {true,false}`）⇒ 补
`truncated="false"` 后 CLEAN。这三次都是**格式**问题，不是内容问题；但如实记下来，因为
「锚行写错格式 = 机检读不到 = 等于没落锚」正是本批要治的那类假合规。

## §8 未修项与质量声明

- **未修的 MUST/SHOULD 均为「无对照不敢动」或「需另立判据面变更」**，不是漏掉：`MP-03` 的 `agent.js`
  互斥回退要老宿主对照才能证明第三种跳法安全；`MP-04` 改恒真断言会碰「删测试不建替代护栏」的既有裁决。
- **质量声明（不可省）**：本报告的独立性来自 **fresh-context 子代理**，不来自跨模型；`TG-26` 要求的
  跨模型第二意见**缺席**。`fanout-capability` 机判锚**未落**（理由见 §0），故「多镜独立性」在本轮
  **没有机械保证**，只有执行记录。
- **反假绿自检**：`ERR-01` 修完后 arch-check 的绿不再是「扫不到东西也绿」；但 `ERR-04`（漏 side-effect
  import / CJS `require` / `.mts` `.cjs` 三形态）**未修**，仍在下批 —— 现役 HEAD 三查不可达，故不判 blocking。
