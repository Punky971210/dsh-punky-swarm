# 编号台账（label ledger）

> 建立于 2026-12-03（批 `punky-info-hygiene-impl-20261203`）。纪律依据：§0s（编号自证归属）＋ §0y（呈现规范）。
> **本表是「编号 → 载体 → 一句话实质」的唯一跨批可解析面。** 权威定义面仍是各批的 `audit/gap-list.md`（§0s 坑一），
> 但那个载体在批次产物根、不入任何 git 仓 ⇒ 想在下一批解析一个编号，只能查这张表。
> 与 `docs/criteria-ledger.md` 的分工：**那份管"判据还值不值得信"，这份管"这个编号指向哪份产物、要说什么"。**

## 怎么读

| 列 | 含义 |
|---|---|
| 编号@批次短码 | 跨批引用一律带短码（`AG-04@realign`）；表内**同一编号可出现多次**，短码区分批次 |
| 首次登记批次 | 该编号第一次被定义的批次 id |
| 权威载体 | 相对批次产物根的路径（如 `audit/gap-list.md`）；**不入仓**，靠批次产物根定位。带 `:行号` 时指向该条目的标题行 |
| 分级 | 该编号在载体里的档位：`blocking` / `followup` / `裁决`（决策记录，非 gap 档） |
| 核实状态 | `已核实`（带可核锚点）／`待核实`／`UNKNOWN`；`待核实` 的行**不得**被引用为已成立事实 |
| 一句话实质 | 脱离该产物也能读懂的"这条编号要说什么"（现象 ＋ 后果） |
| 状态 | `open` / `closed` / `dropped`（判假需求）/ `merged`（并入别号） |
| 登记时间 | ISO 日期（`YYYY-MM-DD`） |

## 维护义务（不维护即变成第 N 个"存在但没人读"的东西）

| 谁会改它 | 什么时候必须改 | 改哪几列 |
|---|---|---|
| 定义新编号的批次（plan / audit 层） | 该编号首次落盘时 | 追加一行：编号@短码 / 首次登记批次 / 权威载体 / 一句话实质 / 状态 / 登记时间 |
| 关闭或判掉编号的批次 | 结算前 | 该行 `状态` 列（`closed` / `dropped` / `merged`），并在"一句话实质"末尾追加 `→ 处置：<一句>@<短码>` |
| 任何人 | 发现表内编号解析不到（载体路径不存在） | 就地标 `状态 = stale` 并注日期；**禁删行**（删行 = 让历史引用再次悬空） |

## 一、总表

| 编号@批次短码 | 首次登记批次 | 权威载体 | 分级 | 核实状态 | 一句话实质 | 状态 | 登记时间 |
|---|---|---|---|---|---|---|---|
| D-1@hygiene | punky-info-hygiene-20261203 | `plan/info-hygiene-spec.md` | 裁决 | 已核实 | 禁只写编号：每条编号须同行带一句话实质 ＋ 锚点，否则读端无法核 | closed | 2026-12-03 |
| D-2@hygiene | punky-info-hygiene-20261203 | `plan/info-hygiene-spec.md` | 裁决 | 已核实 | 汇总行必须自足：脱离正文可独立读懂，禁编号区间行 | closed | 2026-12-03 |
| D-3@hygiene | punky-info-hygiene-20261203 | `plan/info-hygiene-spec.md` | 裁决 | 已核实 | 骨架收敛为唯一形态，由模板承载不靠门 | closed | 2026-12-03 |
| D-4@hygiene | punky-info-hygiene-20261203 | `plan/info-hygiene-spec.md` | 裁决 | 已核实 | 先核实再排工：编号可解析 ＋ 后果可复现，核不到即假需求 | closed | 2026-12-03 |
| R-1@hygiene | punky-info-hygiene-20261203 | `decisions/leader-decisions.md` | 裁决（撤回） | 已核实 | 「followup 证据门槛低于 blocking」已撤回（两档探针率实测反向） | dropped | 2026-12-03 |
| F-1@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:36` | followup | 已核实 | 判据源的结论条款建立在已撤回的 R-1 命题上，照原文施工会把病错定成「两档失衡」 → 处置：`docs/criteria-ledger.md` §1.6.7① 立「写判据前须核命题未被上游撤回」@chfix | closed | 2026-12-04 |
| F-2@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:43` | followup | 已核实 | e1 按整提交净额而非文件组净额复算，把可判的 +69 记成 UNKNOWN，致 D-3 被错降为 pass-with-gap → 处置：§1.6.7② 立「净额须指明整提交 or 文件组」＋`+781` vs `+69` 反例@chfix | closed | 2026-12-04 |
| F-3@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:50` | followup | 已核实 | needle 探针扫描面含本批产物根，报告一写出读数即自污染（AA-4 由 2 涨到 6），跨人复算不一致 → 处置：`references/discipline.md` §0v 新增「四、扫描面不得含批次产物根」＋剔/不剔两读数@chfix | closed | 2026-12-04 |
| F-4@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:57` | followup | 已核实 | e2 产物缺证据强度轴（PROVED / SEMI_PROVED）与独立 SUMMARY 行，按「约束每个 exec 产物」读法即欠 2 项 → 处置：唯一骨架模板加 `^SUMMARY:` 机读行 ＋ 三值强度档（不加列）@chfix | closed | 2026-12-04 |
| F-5@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:64` | followup | 已核实 | 语料总量读数不带时点即不可复算：gap-list 文件数 135→136、blocking 频次 39→40 的单文件漂移 → 处置：§1.6.7③ 立「语料总量读数须带上界时间戳」@chfix | closed | 2026-12-04 |
| F-6@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:73` | followup | 已核实 | p2 把 4 个机械门＋静态检查当推荐主路径，与「去门化」裁决相抵，按它排工第一波就落新门码 | open | 2026-12-03 |
| F-7@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:80` | followup | 已核实 | p2 仍把已判假需求的 Q-4 / Q-5 列为活待裁，交接清单 6 条里 2 条失真 | open | 2026-12-03 |
| F-8@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:87` | followup | 已核实 | p2 十候选无一条指向已裁的模板与 reviewer 落点，按它排工会漏做实施批的必需改动 | open | 2026-12-03 |
| F-9@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:94` | followup | 已核实 | p2 自建 D-A* / D-B* 本地编号族，越出本批编号口径，存在与 p1 的 D-* 定义面分叉风险（已自限不流出本批） | open | 2026-12-03 |
| F-10@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:101` | followup | 已核实 | p2 六条待裁的要素⑥ 同时写「无默认，阻塞等待」与「默认 ①②」，不裁时到底走哪条无法判 | open | 2026-12-03 |
| F-11@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:110` | followup | 已核实 | 同名异义残差 ±2（误报 2 条交叉引用当定义、漏报 1 条 JSON 定义），使 F-1 的定义批数在 44–45 间摆动 | open | 2026-12-03 |
| F-12@hygiene | punky-info-hygiene-20261203 | `audit/gap-list.md:117` | followup | 已核实 | Leader 侧 19–21 漏检成因是粗体表格格未匹配＋json 载体未扫，以它为分母会把同字面复用规模低估约 2.2 倍 | open | 2026-12-03 |

## 二、失效条件

本表若连续两个批次零追加，即视为已死 —— 届时**要么把登记动作写进批次收批清单，要么删表**，不许留着当摆设。
