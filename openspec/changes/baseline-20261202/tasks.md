# Tasks · 基线四块的收编与复核

> 本 change 是**基线**：下列任务不是「要实现的改动」，而是「把当前系统既有事实写成可复核断言」的**收编动作**。
> 「已勾选」意为此项**已收编并实测复核**，**不**意为「已通过审计」—— 达成与否由 `spec-4blocks.md` 的 `AC-6` 逐条判定（audit 层）。
> 复核命令一律在 `packages/dsh-punky-swarm` 下执行；括号内是该命令在本基线的实测读数。
>
> **追溯口径**：本 change 的施工需求编号 = `R-6`（baseline change 五类件齐备且只描述当前系统）。
> 每条任务行末标注 `req:`（Requirement ID）、`blk:`（`spec-4blocks.md` 的内容锚节）、`spec:`（该任务落在哪份 delta 的哪条 Requirement），
> 构成「任务 ↔ 需求 ↔ 断言」双向追溯；无 `req:` 标注的任务行不得存在（防幽灵任务）。块内 Requirement 序号按各 delta spec 内 `### Requirement:` 出现序。

## 1. 块① 能力契约面

- [x] 1.1 把注册面九个键逐名收编进 `specs/capability-contract/spec.md`（复核：`node -e "import('./lib/assembly/schema.js').then(m=>console.log(m.CAPABILITY_REGISTRY.map(e=>e.key).sort().join(',')))"` ⇒ `aip,auditlog,discovery,injectBudget,logs,trajectory,verify,watch,worktree`，9 键） <!-- req: R-6 · blk: §3.1 · spec: capability-contract#R1 -->
- [x] 1.2 在 spec 内分清「注册面 9 键」与「装配声明面 7 段」，并登记两个走缺省的键（复核：数 `cordis.patch.yml` 引擎行 `config:` 段 ⇒ `aip` + `capabilities.{discovery,trajectory,watch,worktree,verify,logs}` = 7；`injectBudget` / `auditlog` 不在 patch） <!-- req: R-6 · blk: §3.1 · spec: capability-contract#R2 -->
- [x] 1.3 把 `discovery` 的「键保留 / 实现已删 / 零消费者 / 缺省 false」写成需求，防止被读成「可恢复能力」（复核：键集含该键；`cordis.patch.yml` 该段落 `enabled: false`，注释自述「已退役」「改回 true 只会恢复缺省读取」） <!-- req: R-6 · blk: §3.1 · spec: capability-contract#R3 -->
- [x] 1.4 把「`topic` 不在能力键集内」与「话题配置读取面归面板行」写成两条可核断言（复核：1.1 的键集输出不含 `topic`；`lib/panel/topic-assembly.js` 自持读取面） <!-- req: R-6 · blk: §3.1 · spec: capability-contract#R4 -->

## 2. 块② 层与依赖方向

- [x] 2.1 把三行行序（guard 前 / 引擎中 / 面板后）写成需求，并写清两种写反的**失效形态**（复核：`Select-String -Path cordis.patch.yml -Pattern '^\s+- id: (dsh-punky-(guard|swarm|panel))$'` ⇒ 行号 `19` / `21` / `182`，升序） <!-- req: R-6 · blk: §3.2 · spec: layering-and-ports#R1 -->
- [x] 2.2 把「只有引擎行写 `config:`」写成需求，并给出第二份配置的失效形态（复核：三行中仅 `dsh-punky-swarm` 行有 `config:`；面板行 import 只用 `corePort`） <!-- req: R-6 · blk: §3.2 · spec: layering-and-ports#R2 -->
- [x] 2.3 把九个端口键列成端口表，并与实现头注机械比对（复核：同正则跑两侧 ⇒ `IMPL_COUNT=9`、`SPEC_COUNT=9`、`EQUAL=True`） <!-- req: R-6 · blk: §3.2 · spec: layering-and-ports#R3 -->
- [x] 2.4 把四条端口语义（fail-closed / 一次性 / 原子 / 零依赖）收编，并给零依赖可核读数（复核：`Select-String -Path lib\core-ports.js -Pattern '^\s*import\s'` ⇒ 0 条） <!-- req: R-6 · blk: §3.2 · spec: layering-and-ports#R3 -->
- [x] 2.5 把「跨行只经 `corePort`、唯一合法热更面是 `corePort('config').subscribe`」写成需求，并收编话题能力扶正的越界零残留读数（复核：`lib/panel/topic-assembly.js` 的 import 只有 `node:os` / `node:path` / `../core-ports.js` / `./topic-runtime.js`，无引擎行模块） <!-- req: R-6 · blk: §3.2 · spec: layering-and-ports#R4 -->
- [x] 2.6 把「preset 插件清单唯一真源 = patch 第二段 `config.plugins`」写成需求（复核：`cordis.patch.yml` 第二段 `- insert:` 的 `dsh-agent-preset-punky` 行含 `config.plugins`；`presets/**` 为副本） <!-- req: R-6 · blk: §3.2 · spec: layering-and-ports#R5 -->
- [x] 2.7 把域依赖「棘轮」口径与现值登记入 spec，明确**不主张** `exit 0`、不改白名单（复核：`node scripts/arch-check.mjs` ⇒ `exit 1`，`files=201 specifiers=733 crossEdges=284 allowedPairs=72`，4 个未授权域对 / 5 条边） <!-- req: R-6 · blk: §3.2 · spec: layering-and-ports#R6 -->

## 3. 块③ 不可变面

- [x] 3.1 把 19 件冻结面逐名（相对路径）收编进 `specs/frozen-surfaces/spec.md`（复核：marker 扫描 ⇒ `MARKER_COUNT=19`；逐件在 spec 内可查 ⇒ `MISSING_IN_SPEC=0`） <!-- req: R-6 · blk: §3.3 · spec: frozen-surfaces#R1 -->
- [x] 3.2 在 spec 内钉住三面件数守恒（复核：按面归组 ⇒ `WATCH=14 MAILBOX=3 AIP=2 TOTAL=19`） <!-- req: R-6 · blk: §3.3 · spec: frozen-surfaces#R1 -->
- [x] 3.3 把三面各自删除前置写成需求，并钉住顺序不可颠倒（复核：`spec` 内逐面列前置；mailbox 前置 = 23 引用方迁移） <!-- req: R-6 · blk: §3.3 · spec: frozen-surfaces#R2 -->
- [x] 3.4 把解冻三步程序（改登记节 → 撤短头；先移归档再删；`FROZEN-FIX:` 前缀）写成需求（复核：`spec` 内 `FROZEN-FIX:` 与 `先移归档再删` 短语在场） <!-- req: R-6 · blk: §3.3 · spec: frozen-surfaces#R3 -->
- [x] 3.5 把四条边界事实收编：`lib/comms/` 四件只两件冻结、mailbox 23 个引用方、heartbeat 渗透 9 件在冻结面外、2026-11-29 部分解冻不构成通行解冻（复核：`lib/comms` 实测 4 件；全文含 `mailbox` 子串的 `lib/**/*.js` = 26 件，26 − 自身 3 = 23） <!-- req: R-6 · blk: §3.3 · spec: frozen-surfaces#R4 -->
- [x] 3.6 把「6 个月零改动即重评弃用裁定」的自省条款写进 spec，防冻结面被固化成永久状态（复核：spec 内含该条款的 `#### Scenario:`） <!-- req: R-6 · blk: §3.3 · spec: frozen-surfaces#R6 -->

## 4. 块④ 判据纪律

- [x] 4.1 把 Q1/Q2/Q3 三问原文与「判定不了必须写未核」收编（复核：spec 内 8 个关键词逐项在场 ⇒ 全 `True`） <!-- req: R-6 · blk: §3.4 · spec: criteria-discipline#R1 -->
- [x] 4.2 把「判定不了写未核」写成三态取值需求（复核：spec 内含「可信 / 可疑 / 未核」三态与「不得写正常」） <!-- req: R-6 · blk: §3.4 · spec: criteria-discipline#R2 -->
- [x] 4.3 把「不设比例阈值」与裁决锚 `Q-P05-1`（2026-12-01）写成需求，并限定引用读数的唯一合法形态（锚 + 复跑命令 + 现值）（复核：反向模式 `比例阈值\s*[=＝]\s*\d` ⇒ 命中 `0`） <!-- req: R-6 · blk: §3.4 · spec: criteria-discipline#R3 -->
- [x] 4.4 把判据自指两形态分辨写清：禁 E2 型（断言自身存在 / 自身文本）、留 E5 型（运行期双向核算），并给「能否写出等价行为断言」的判别规则（复核：`E2` / `E5` 两形态各 ≥1 场景，判别规则留痕为独立场景） <!-- req: R-6 · blk: §3.4 · spec: criteria-discipline#R4 -->
- [x] 4.5 把「读数单一真源 + 禁抄表，只做指针式引用」写成需求，防本基线自己长出第三份抄写（复核：spec 内不含台账表格体的成段复制，只指针 `docs/criteria-ledger.md` / `scripts/README.md`） <!-- req: R-6 · blk: §3.4 · spec: criteria-discipline#R5 -->

## Workflow follow-up

- 评审通过后由 CLI 归档（archive）本 change，四份 delta 抬升为 `openspec/specs/<capability>/spec.md` 的主 spec 内容。
- 归档后若主 spec 与本 change 的措辞出现差异，以**同源事实锚**为准（同 HEAD、同复跑命令），当场收敛数字与键集，不留两说。
