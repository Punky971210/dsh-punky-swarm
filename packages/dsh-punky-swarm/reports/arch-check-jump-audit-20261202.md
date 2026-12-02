# `arch-check` 5 条跳墙 · 只读审计定性（2026-12-02）

> 批次 `punky-debt-fix-20261202` ｜ lane `e4-arch` ｜ 角色 `reviewer`（exec 层对抗式审查）
> 性质：**只读分析**。本件是纸面产物，**零施工**。
> 依赖上游产物：`plan/debt-spec.md` §2.4 / §3.4 / `AC-4`（批产物根）。
>
> **禁令（本报告正文与规格 `## 约束` 两处同文在场）**：
> `C-1` **禁改 `lib/**`**；`C-2` **禁改 `.punky/arch.yml`**；`C-3` `arch-check` **只定性**，本批零改动、禁接 CI。
> ⚠ 编号注：规格 §2.4 / §3.4 用的是旧编号（写作「`C-2` 禁改 lib／`C-3` 禁改 arch.yml」），
> 与规格 `## 约束` 表的现行编号（`C-1` / `C-2` / `C-3`）**错位一格**。本报告按 `## 约束` 表取号，
> 错位本身已登记为待处置项（§十 `D-1`）。

---

## 零、结论摘要

**5 条边 = 有意 3 / 意外 1 / 待裁 1（三档闭集，无第四档）。判据本身工作正常，不是闸门坏了；坏的是「没人读」。**

| 项 | 结论 |
|---|---|
| 判据是否失效 | **否**。`.punky/arch.yml` 是 `mode: ratchet`，白名单冻结在 `922b9e0`（2026-11-15）；4 个引入提交**全部不是** `922b9e0` 的祖先 ⇒ 5 条边**确为白名单外新增**，判据判定正确 |
| 为什么红了 5 天无人知 | `arch-check` **既不在 `npm test`、也不在 CI**；且真源 `.punky/arch.yml` 有活的读者（注入任务包），而**校验器零读者**。按 `openspec/specs/criteria-discipline/spec.md:30-34`，此类判据「有效但无读者，MUST NOT 计入可信层」 |
| 本批该怎么办 | **零改动**（理由见 §七）。给白名单补条目 = 让这条零读者棘轮继续无人看守地变绿，不解决病灶 |
| 进 CI 前必须先做 | ① 先裁决**待裁项**（Edge 5）② 先把**唯一零白名单新增即可转绿**的那条（Edge 1）做掉 ③ 再给 3 条「有意」边补条目＋理由 ④ 最后才接 CI（§六） |

---

## 一、复跑与基线（命令原文 + 原始输出）

在包根 `D:\dsh\Punky-multi-agent-engine\packages\dsh-punky-swarm` 执行：

```powershell
& node scripts/arch-check.mjs; "ARCH_EXIT=$LASTEXITCODE"
```

原始输出（逐字）：

```
[arch-check] mode=ratchet files=201 specifiers=733 crossEdges=284 allowedPairs=72
[error] arch/layer-violation: 新增 4 个未授权域对，共 5 条边
  · 未授权域对: guard -> engine（2 条）
  · 未授权域对: provider-dsh -> assembly（1 条）
  · 未授权域对: provider-dsh -> auditlog（1 条）
  · 未授权域对: provider-dsh -> bridge（1 条）
[error] arch/edge: guard -> engine @ lib\guard\write-path-guard.js → lib\engine\dispatch-mode.js
[error] arch/edge: guard -> engine @ lib\guard\write-path-policy.js → lib\engine\suite.js
[error] arch/edge: provider-dsh -> assembly @ lib\provider-dsh\agent.js → lib\assembly\provider-caps.js
[error] arch/edge: provider-dsh -> auditlog @ lib\provider-dsh\host-sdk.js → lib\auditlog\sink-format.js
[error] arch/edge: provider-dsh -> bridge @ lib\provider-dsh\roster.js → lib\bridge\identity-index.js
[warn] unresolved specifiers = 3（不判定，避免误报）
ARCH_EXIT=1
```

**④ 关于 `unresolved specifiers = 3`**：这 3 条是 `[warn]`，判定器**不参与红项计数**（`scripts/arch-check.mjs:129` 收 `unresolved`，`judge()` 只用 `scan.edges`）。
本报告**不把它们折算进红项**；红项恒为 **4 个域对 / 5 条边**。

**基线时点关系（棘轮是否为「新增」的判定证据）**：

| 事实 | 命令 | 读数 |
|---|---|---|
| 真源最后改动 | `git log -1 -- .punky/arch.yml` | `ed342e9` 2026-11-15 `chore(arch): 架构基线从 c17c5e1 推到 922b9e0，清 21 条误报` |
| 冻结基线 | `git log -1 922b9e0` | `922b9e0` 2026-11-15 |
| 4 个引入提交是否为 `922b9e0` 祖先 | `git merge-base --is-ancestor <c> 922b9e0` | `46c848a`/`67fad42`/`89f15f8`/`5bd0d4f` **全部 exit 1（不是祖先）** |

⇒ 5 条边均在白名单冻结**之后**引入。**棘轮语义成立，判据无缺陷。**

---

## 二、5 条边逐条定性（`J-1` … `J-5`）

判据取自规格 §3.4（`J-1` 方向性 / `J-2` 在役性 / `J-3` 是否在设计内 / `J-4` 白名单注解 / `J-5` 可替代性）。
三档闭集：`有意` / `意外` / `待裁`（**无第四档**）。

### 表 1 · 判据矩阵

| # | 边（文件 → 目标） | 域对 | `J-1` 方向性 | `J-2` 在役性 | `J-3` 在设计内 | `J-4` 白名单注解 | `J-5` 可替代性 | **三档定性** |
|---|---|---|---|---|---|---|---|---|
| 1 | `lib\guard\write-path-guard.js` → `lib\engine\dispatch-mode.js` | `guard -> engine` | **非必须**：只要「会话是否派生」这一纯谓词，不要引擎派发策略 | 在役（3 处调用） | 不在禁止面 | **无** | **有低成本替代**（白名单零新增） | **意外** |
| 2 | `lib\guard\write-path-policy.js` → `lib\engine\suite.js` | `guard -> engine` | 必需（单源，禁手抄） | 在役（派生冻结表） | 不在禁止面 | **无** | 无低成本替代 | **有意** |
| 3 | `lib\provider-dsh\agent.js` → `lib\assembly\provider-caps.js` | `provider-dsh -> assembly` | 合理（契约表单点持有语义） | 在役（进对外读数） | 不在禁止面 | **无** | 替代与既有判据相抵 | **有意** |
| 4 | `lib\provider-dsh\host-sdk.js` → `lib\auditlog\sink-format.js` | `provider-dsh -> auditlog` | 合理且是**唯一**方向 | 在役（绑定路径无条件执行） | 不在禁止面 | **无** | 无可替代（反向即破设计目标） | **有意** |
| 5 | `lib\provider-dsh\roster.js` → `lib\bridge\identity-index.js` | `provider-dsh -> bridge` | 可辩（适配层读引擎身份） | 在役（`sessionOf` 分支） | 不在禁止面 | **无** | **判不了**（两条候选都缺裁决） | **待裁** |

### `J-3` 的判定依据（5 条同结论，先总后分）

`openspec/specs/layering-and-ports/spec.md:123-126` 的跨行硬约束是：
「**引擎行与面板行** MUST NOT import 对方实现模块。一行要另一行的能力 SHALL **只能**经 `corePort(name)` 取得。」（`LP-C3` 同义，`:213`）

三行中**引擎行的实现 glob 就是 `lib/**`**（`spec.md:22`，护栏行 `lib/guard/**` 是其子集、另经 `exports['./guard']` 单列一行，`package.json:16`）。
⇒ 这 5 条边的两端**全部落在 `lib/**` 内**，且无一以 `lib/panel/**` 为任一端。

**结论：`J-3` = 不在禁止面（5/5）。** 「守卫依赖引擎」在 `arch.yml` 的**域标签**上是逆向的，但在 `layering-and-ports` 的**跨行契约**上**不构成违反**——两套口径不同源，这是本报告要求 Leader 注意的第一处口径错位（§十 `D-7`）。

### 逐条取证

#### Edge 1 · `guard -> engine`（`write-path-guard.js` → `dispatch-mode.js`）—— **意外**

- **import 原文**（`lib/guard/write-path-guard.js:54`）：
  ```js
  import { isChildSession } from '../engine/dispatch-mode.js';
  ```
- **上下文**（`:86-89`）：
  ```js
  /** 主体轴：派生会话（worker / subagent）vs 直做会话。判据取既有单点 `isChildSession`（不新造第二套）。 */
  export function writePathSubjectOf(exec) {
    return isChildSession(exec) ? 'derived' : 'root';
  }
  ```
- **`J-1` 非必须**：`guard` 域描述 = 「工具护栏执行面」（`arch.yml:43`），`engine` 域描述 = 「派发引擎（dispatch / auto-settle / **引擎策略**）」（`arch.yml:37`）。
  守卫真正要的只是「这个 exec 是派生会话还是直做会话」这一**会话形状谓词**，不含任何派发策略。
  而 `lib/engine/dispatch-mode.js` 是 **77 行、零 `import`** 的纯函数叶子 ⇒ 语义上属「共享词汇」，把它算作 `engine` 域是**域标签问题，不是依赖必要性问题**。
- **`J-2` 在役**：`isChildSession` 经 `writePathSubjectOf()`（`:87`）被 `:230` / `:447` / `:486` 三处在役调用，非 dead code、非 type-only、非仅测试用。
- **`J-4` 无注解**：`arch.yml` 的 `allowed` 段（`:57-141`，72 条）**无** `guard -> engine` 条目，无任何理由注释。
  对照：`guard` 的既有 3 条（`:121-123`）各有理由（「guard 是执行面，依赖策略/收据面（governance）与状态常量（state）是设计方向」）——`engine` **未被列入该理由句**。
- **`J-5` 有低成本替代**：`dispatch-mode.js` 全仓仅 **2** 个 importer：
  `lib/engine/dispatch.js:51`（同域）与 `lib/guard/write-path-guard.js:54`（即本违规边）。
  把它移到 `lib/` 根（域变 `(lib-root)`）后：
  `guard -> (lib-root)` **已在册**（`arch.yml:121`）、`engine -> (lib-root)` **已在册**（`:78`）
  ⇒ **白名单零新增即可同时满足两端**，改动 = 1 次文件移动 + 2 行 import 路径。
- **最小改动（只写不改）**：`lib/engine/dispatch-mode.js` → `lib/dispatch-mode.js`，同步改 `lib/engine/dispatch.js:51` 与 `lib/guard/write-path-guard.js:54` 两条 import；`test/` 面无引用（已核，无测试按该路径引用）。
- **定性**：`J-1` 非必须 ∧ `J-2` 在役 ∧ `J-5` 有低成本替代 ⇒ **意外**（按 §3.4 的机械规则：`J-5` 有低成本替代即落 `意外`）。

#### Edge 2 · `guard -> engine`（`write-path-policy.js` → `suite.js`）—— **有意**

- **import 原文**（`lib/guard/write-path-policy.js:37`）：
  ```js
  import { SUITE_TOOLS } from '../engine/suite.js';
  ```
- **上下文**（`:296-316`）：
  ```js
  // ── 引擎治理套件写工具（S1 派生，禁手抄）────────────────────────────
  // 派生源 = `lib/engine/suite.js#SUITE_TOOLS` 的 `write === true` 位（与 WRITE_FAMILY 同源）。
  function engineRows() {
    const explicit = new Set(EXPLICIT_ROWS.map((r) => r.tool));
    return SUITE_TOOLS
      .filter((t) => t.write === true && !explicit.has(t.name))
      ...
  }
  export const WRITE_PATH_POLICY = Object.freeze([...EXPLICIT_ROWS, ...engineRows()]);
  ```
- **`J-1` 必需（非「省一次转手」）**：策略表要把「引擎治理套件写工具」归到 `verdict:'engine'`（结构性豁免），其派生源**必须**是套件清单的 `write === true` 位。
  就地重复维护即违反 `:296` 明写的「**禁手抄**」单源纪律（第二份清单会漂移成假绿）。
- **`J-2` 在役**：`engineRows()`（`:301`）产出的 `WRITE_PATH_POLICY`（`:316`，冻结导出）被 `test/write-path-probe-suite.test.js:37` 等消费，属活路径。
- **`J-4` 无注解**：同 Edge 1（`guard -> engine` 整对不在册）。
- **`J-5` 无低成本替代**：`lib/engine/suite.js` 有 **17** 个 importer（10 个 `lib/**` + 7 个 `test/**`）。
  搬移它是**引擎内核 relocation**，远超「最小改动」，且会牵动 `test/suite-consistency-and-hot.test.js` 这类结构锁。
- **定性**：**有意**。
- **⚠ 风险留痕（followup，不在本批）**：这条是「执行面依赖引擎内的套件定义」。一旦 `guard` 要真正独立成插件（已有 `exports['./guard']` 与独立装配行 `cordis.patch.yml:19-20`），这条会成为第一块绊脚石。

#### Edge 3 · `provider-dsh -> assembly`（`agent.js` → `provider-caps.js`）—— **有意**

- **import 原文**（`lib/provider-dsh/agent.js:23`）：
  ```js
  import { contractOf, readoutOf } from '../assembly/provider-caps.js';
  ```
- **上下文**（`:21-25` 与 `:114-118`）：
  ```js
  // 深度通道的判据 = 契约表读数（严格等于 `false` 语义由 `readoutOf` 单点持有，禁在本文件写真值判断）。
  import { contractOf, readoutOf } from '../assembly/provider-caps.js';
  ...
  const depthVia = subagentChannel.available
    ? (readoutOf(contractOf('depthLimit'), caps) === 'unavailable' ? 'none' : 'request')
    : 'none';
  ```
- **`J-1` 合理**：`assembly/provider-caps.js` 是 **131 行、零 `import`** 的真叶子；它是「宿主能力位两栏契约表」，与 `lib/assembly/schema.js` 的 `CAPABILITY_REGISTRY` **并列不同源、禁并表**（`67fad42` 提交信息原文）。
  适配层按契约表取读数，是把「严格等于 `false`」这层语义收敛到**单点**，不是省转手。
- **`J-2` 在役**：`:117` 产出的 `depthVia` 经 `:240` / `:263` / `:300` 进对外读数，被 `test/host-ports.test.js:297-310`、`test/ring1-or-aggregate.test.js` 等处锁住。
- **`J-4` 无注解**：`provider-dsh -> assembly` 不在册（`provider-dsh` 在册的只有 `-> engine`，`arch.yml:138`）。
- **`J-5` 替代与既有判据相抵**：唯一低成本形态是「把读表上移给调用方」（`lib/engine/dispatch-core.js:30` 已 import 同一契约表），
  但那等于把 `depthVia` 的判定归属从契约表搬到调用方，与 `scripts/check-provider-caps.mjs:36` 的 `R-3`
  （把 `depthVia` 对 `caps.depthLimit` 的唯一一处读**收敛进契约表**）直接相抵 ⇒ **不满足「不损语义」**。
- **定性**：**有意**。

#### Edge 4 · `provider-dsh -> auditlog`（`host-sdk.js` → `sink-format.js`）—— **有意**

- **import 原文**（`lib/provider-dsh/host-sdk.js:58`）：
  ```js
  import { setHostLoggerFormat } from '../auditlog/sink-format.js';
  ```
- **上下文**（`:50-54` 的**方向理由** + `:106-118` 的调用点）：
  ```js
  // 绑定的副作用（显式登记，勿当隐式魔术）：把宿主 `Logger.format` 交给 auditlog 的渲染取值器
  //   （`lib/auditlog/sink-format.js#setHostLoggerFormat`），使已绑定态的审计行与内核渲染**逐字等价**。
  //   为什么方向是「provider → auditlog」而不是 auditlog import 本门面：`test/deps-direction.test.js` 的棘轮
  //   对 `lib/**`（除 `index.js` / `provider-dsh/**`）**新增** `provider-dsh/` 依赖判红，
  //   而 auditlog 白名单净增会突破 plan AC-13 的「净增 ≤ 1 条」。provider 依赖 engine 是本仓既有方向。
  ...
  function adopt(host) {
    ...
    setHostLoggerFormat(
      logger && typeof logger.format === 'function' ? (context, message) => logger.format(context, message) : null,
    );
  ```
- **`J-1` 合理且唯一**：功能必需（宿主 `Logger.format` 必须进 auditlog 渲染器）。
  反向（`auditlog -> provider-dsh`）会同时破三件事：`89f15f8` 的设计目标「**auditlog 保持零 provider 依赖**」、
  `test/deps-direction.test.js` 棘轮、以及该批 `plan AC-13` 的净增上限。
- **`J-2` 在役**：`:114` 在 `adopt()` 内**无条件**执行，是绑定路径的必经点。
- **`J-4` 无注解**：`provider-dsh -> auditlog` 不在册（`auditlog` 在册的入边只有 `assembly -> auditlog`（`:87`）与 `(lib-root) -> auditlog`（`:100`））。
- **`J-5` 无可替代**：当前**就是**反转形态（auditlog 暴露 setter 槽位，provider 调用注入）。
  唯一「替代」是把宿主知识下沉进 auditlog，直接破坏 `89f15f8` 目标 ⇒ 不可取。
- **定性**：**有意**。

#### Edge 5 · `provider-dsh -> bridge`（`roster.js` → `identity-index.js`）—— **待裁**

- **import 原文**（`lib/provider-dsh/roster.js:27`）：
  ```js
  import { resolveIdentity } from '../bridge/identity-index.js'; // 零 I/O 纯函数模块（只做名字→身份解析，不读宿主）
  ```
- **上下文**（`:101-113`）：
  ```js
  // ── 反查（S3）：**身份优先**（命中即返回，不触宿主、不抛）→ 宿主面在则走原反查 → `null` ──
  sessionOf(name) {
    ...
    if (identityIndex) {
      const ident = resolveIdentity(identityIndex, name, (m) => { ... });
      if (ident) return ident.workerSessionId;
    }
  ```
- **`J-1` 可辩**：适配层要「名字 → worker 会话 id」反查，身份表由引擎侧持有 ⇒ 方向可辩。
  但 **`identity-index.js` 不是叶子**：它 import `../engine/dispatch-bind.js`（`lib/bridge/identity-index.js:65` 的 `labelOf`），
  并在 `:57-59` 自述「**只** import 派发标签单点 `labelOf`」——即 `provider-dsh -> bridge -> engine` 是传递三角，而非点到叶子。
- **`J-2` 在役**：`:109` 在 `sessionOf()` 的 `identityIndex` 分支内，`identityIndex` 缺席时短路（`:104`），属活路径。
- **`J-4` 无注解** —— 且**这一条比其它四条严重**：
  `bridge -> provider-dsh` **已在册**（`arch.yml:128`）。本条 `provider-dsh -> bridge` 会形成 **`bridge ↔ provider-dsh` 双向对（新环）**。
  而本文件的既有结构把双向对登记在 **`rules.debt`**（`:144-174`，14 对，带 `counts` + `note`），不在 `allowed`。
  ⚠ 更关键：`scripts/arch-check.mjs:52` 解析了 `debtPairs`，但 `judge()`（`:139-147`）**只读 `arch.allowed`、从不使用 `debtPairs`**
  ⇒ **即使按本文件自己的 debt 语义登记，也无法转绿**。真源结构与判据不同源（§十 `D-4`）。
- **`J-5` 判不了 —— 缺裁决**。候选替代有两条，均**无仓内裁决记录**：
  1. **经既有注入通道承载 resolver**：`createRosterPort(ctx, agent, deps)` 的 `deps` 已承载 `identityIndex`（`:42`、`:46`），
     `lib/tools/member-tools.js:155` → `lib/provider-dsh/agent.js:223` 已有透传链 ⇒ 形状上可加 `deps.resolveIdentity`。
     **但** `lib/tools/intervention-throttle-guard.js:125` 明文警告：「为什么身份表**不**透传给此处的 `createRosterPort`：**透传会让 `roster.available` 恒真**」
     ⇒ 把 resolver 塞进同一通道**是否不损 `available` 语义**，需裁决。
  2. **把 `identity-index.js` 迁为叶子域**：它横跨 4 个域共 **9** 个 importer（`bridge` / `engine` / `tools` / `(lib-root)`）⇒ 语义最干净但成本最高。
- **缺什么（`待裁` 必写）**：
  缺 **「`identity-index` 的域归属」或「`roster` 注入通道可否承载 `resolveIdentity` 而不改 `roster.available` 语义」的裁决**；
  两者在仓内均无记录（`git log` 对 `identity-index.js` 的引入/搬迁无设计留痕，`arch.yml` 亦无相关注解）。
- **定性**：**待裁**。

---

## 三、机制归因：为什么红了 5 天无人知

这是本次审计**比 5 条边本身更重要**的结论。

| # | 事实 | 证据（命令 / 读数） |
|---|---|---|
| `A-1` | `arch-check` **不进 `npm test`** | `package.json:35` 的 `test` 段 = 6 段链（`tests` + `evidence-guard` + `check-memory-caliber` ×2 + `check-skill-frontmatter` + `check-provider-caps`），**无 `arch-check`** |
| `A-2` | `arch-check` **不进 CI** | `.github/workflows/ci.yml` 的 step 全集 = `gen-root-pkg.mjs --check` / `fragility:check` / `npm test`，**无 `arch-check`** |
| `A-3` | 真源**17 天未动**、校验器**零读者** | `.punky/arch.yml` 最后改动 `ed342e9` 2026-11-15；唯一外部引用是 `docs/` 里的三处台账陈述（`criteria-ledger.md` / `test-spec-compliance.md` / `quality-remediation-plan-20261116.md`）+ `scripts/README.md` 一行，**无任何自动化入口** |
| `A-4` | **真源有活读者，校验器没有** | `.punky/arch.yml` 被 `lib/engine/arch-context.js#renderArchContext` 读入 → `lib/engine/dispatch-taskpack.js:83` 注入 worker 任务包（并被 `test/taskpack-single-source.test.js` 锁住）；而 `scripts/arch-check.mjs` 无人调用 |
| `A-5` | 引入批**账到了另一把棘轮、没账到这一把** | `89f15f8` 批（`punky-provider-facade`）为 Edge 4 的方向选择专门算过 `test/deps-direction.test.js` 的净增上限（`lib/provider-dsh/host-sdk.js:50-54` 注释原文），而 `reports/decision-20261127-host-dep-decouple.md:89` 记「Leader 门禁裁决：`deps-direction` 棘轮**净增 1 条**（`A3:10→11`）」——**该批知道自己新增了跨域边，只记在了另一把棘轮上** |
| `A-6` | 台账**早已登记**为「事实上不生效」 | `docs/criteria-ledger.md:114`（第三层「事实已不定」）与 `B4` 行：「保留（用户已裁）。但需在台账里承认：**这条判据当前事实上不生效**」 |

**规格背书**：`openspec/specs/criteria-discipline/spec.md:30-34` 的 `Scenario: 无读者不得算作覆盖` —
「**WHEN** 某判据红了但无人（人或 CI）会知道（Q2 = 没人）**THEN** 结论 SHALL 为「有效但无读者」，**MUST NOT** 计入可信层；
**AND** MUST NOT 以「判据存在」冒充「能力已被检查」。」

⇒ **`arch-check` 的病灶不在 5 条边，而在 Q2（有没有人在读）= 没人。**

**由此推出的关键判断（Leader 补充要求的判断，此处明确写死）**：

> **给白名单补 5 条边 = 只是把一条无人看守的棘轮变绿，不改变它无人看守。**
> 棘轮的全部价值来自「新增即拒」的**读者**；没有读者时，白名单是**一份没人核对的账**。
> 因此：**「补条目」在任何情况下都不得单独作为处置**——它必须与「接 CI（造出读者）」**成对**出现，
> 否则本仓就是把 `B4` 从第三层「事实已不定」升级成更坏的形态：**账面上绿了，实际上仍无人核**（假绿）。

---

## 四、`.punky/arch.yml` 白名单现状与理由写法（供未来加条目照抄）

### 4.1 现状

| 项 | 值 | 位置（符号名双写） |
|---|---|---|
| 真源路径 | **仓根** `D:/dsh/Punky-multi-agent-engine/.punky/arch.yml`（**非包根**） | 由 `lib/engine/arch-context.js#findArchFile` 向上找 |
| 模式 | `mode: ratchet`（两份：顶层 `:29` 与 `rules.mode: ratchet` `:53`） | `arch.yml:29` / `:53` |
| 冻结基线 | `basis_head: "922b9e0"`，`generated_at: "2026-11-16"` | `arch.yml:26-27` |
| `domain_root` | `packages/dsh-punky-swarm/lib` | `arch.yml:28` |
| 域数 | **19**（`(lib-root)` + 18 个命名域） | `arch.yml:32-50` |
| `allowed` 条数 | **72** = 基线段 **54**（`:57-110`）+ 0.6.1 重构后新增 **18**（`:121-141`，分两批 9+9） | 与实跑 `allowedPairs=72` 一致 |
| `debt` 条数 | **14** 对双向依赖（带 `counts` + `note`） | `arch.yml:144-174` |
| `exceptions` | `[]`（**空**，文件级例外从未使用） | `arch.yml:177` |
| 上下文注入参数 | `max_domains_per_lane: 4` / `include_debt: false` / `include_domains_desc: true` | `arch.yml:180-183` |
| 维护纪律（原文） | 「新增白名单条目**必须**在提交信息里给出理由；本文件改动应由人/Leader 审核。」 | `arch.yml:23` |

当前 4 个待接纳域对（= 红项）**均不在册**：`guard -> engine`（0 条）、`provider-dsh -> assembly`（0 条）、`provider-dsh -> auditlog`（0 条）、`provider-dsh -> bridge`（0 条）。

### 4.2 既有条目的理由写法特征（8 条，可照抄）

从 `:112-141` 与 `:144-174`、`:23` 归纳出的**可复制风格**：

1. **分组块 + 块首两段式**：每个新增波次一个注释块，块首写 **「背景：…」**（谁在哪个提交里拆/合了域），再写 **「判据：…」**（为什么这些边方向合理）。范例 `:113-120`。
2. **显式自我约束语**：块内必须有一句否认「放宽」的话，如 `:116`「以下每一对都是**重构后真实存在且方向合理**的依赖，**不是放宽**」。这条是本文件的灵魂，缺了就退化成橡皮图章。
3. **逐对点名 + 语义角色**：理由句按 `·` 分行，每条点明**域的角色**而非「因为要 import」，如 `:117`「guard 是执行面，依赖策略/收据面（governance）与状态常量（state）是设计方向」、`:120`「bridge 读 provider-dsh 的 roster；lib-root 装配 provider-dsh」。
4. **附增量归因与可复跑读数**：`:15-21` 写出历史读数、当前读数、实跑命令原文、增量归因（「ACPs 面删除（−4503 行）与 guard/panel 拆分带来的域重划」）。
5. **条目格式严格**：`"<from> -> <to>"`（双引号 + 单空格 `->` + 单空格），域名为 `domains:` 的键名，包级根用占位符 `(lib-root)`。判定侧按**字符串精确匹配**（`scripts/arch-check.mjs:144` `arch.allowed.has(e.pair)`），格式差一个空格即失效。
6. **双向对进 `debt` 不进 `allowed`**：形如 `- pair: ["a","b"]` + `counts: { "a -> b": N }` + `note`。`:144-174` 共 14 对。
7. **`exceptions: []` 保持空**：文件级例外（`{ file, to_domain, reason, expires }`）从未启用；本条建议**维持不用**。
8. **维护纪律写进文件头**：`:23` 的三句（必须给理由 / 由人审 / 改动须审核）就是提交门规。

### 4.3 未来补条目时的形状（**提案，本批不执行**）

若 Leader 日后裁决给「有意」边补条目，建议按上述风格写成（仅示意形状，**非本批动作**）：

```yaml
    # ── 2026-12 债批后新增的 N 对（基线 922b9e0 → 当前 HEAD）───────────────
    # 背景：<哪个批 / 哪个提交> 引入了这些跨域依赖；对应 `arch-check` 的 4 域对 / 5 条边。
    # 判据：以下每一对都是**真实存在且方向可辩**的依赖，**不是放宽**：
    #   · provider-dsh 是宿主适配门面，按契约表取能力位读数（单点持有语义）；
    #   · provider-dsh 把宿主 Logger.format 反注入 auditlog 渲染槽（auditlog 保持零 provider 依赖）；
    - "provider-dsh -> assembly"
    - "provider-dsh -> auditlog"
```

⚠ **顺序纪律**：条目**必须与「接 CI」成对**（§三 / §六）。单独补条目 = 假绿。

---

## 五、处置建议排序（按风险 / 成本）

风险 = 「放着不管会怎样」；成本 = 「改起来多大」。「建议动作」列区分 **本批（不做）** 与 **后续批**。

| 序 | Edge | 定性 | 风险 | 成本 | 建议动作（后续批） | 为什么排这个位置 |
|---|---|---|---|---|---|---|
| **P0** | **5** `provider-dsh -> bridge` | **待裁** | **高**：唯一**制造新环**的边。环一旦成形，后续任何拆环都要同时动 4 个域的 importer；`identity-index` 躺 9 个 importer 里，越晚越贵 | **裁决**（非改动成本）+ 实施 ≤3 文件 | **先裁决**（`identity-index` 域归属 or 注入通道语义），再决定「补条目 + 登记 `debt`」还是「迁叶子」 | 环是**持续增值**的债；其余 4 条都只是单边 |
| **P1** | **1** `guard -> engine`（`isChildSession`） | **意外** | 中高：`guard` 是**安全面**（写通道鉴权），却静态依赖引擎派发面；`guard` 已有独立装配行与 `exports['./guard']`，这条是它「真独立」的硬阻断 | **最低**：1 次文件移动 + 2 行 import，**白名单零新增** | 把 `lib/engine/dispatch-mode.js` 上移到 `lib/` 根（两端域对均**已在册**） | **唯一一条「不碰白名单就能转绿」的边**——先做它，能把「需要人为接纳的域对」从 4 个压到 3 个，直接缩小橡皮图章面 |
| **P2** | **4** `provider-dsh -> auditlog` | **有意** | 低：方向唯一且已是反转形态；只欠账面 | 低：1 条 allowed + 理由 | 补条目 + 理由；**必须与接 CI 同批** | 零结构争议，纯账务，可排在结构项之后 |
| **P3** | **3** `provider-dsh -> assembly` | **有意** | 低：契约表是零 import 真叶子，方向可辩；唯一风险是与 `check-provider-caps.mjs` 的 `R-3` 解耦纪律口径要一并复述 | 低：1 条 allowed + 理由 | 同上；建议在理由里显式引 `R-3`，防将来有人「为了消边」把读表上移 | 与 P2 同质，可一并提交 |
| **P4** | **2** `guard -> engine`（`SUITE_TOOLS`） | **有意** | 中（长期）：与 P1 同域对，但依赖对象是**引擎自有的套件定义**；「禁手抄」单源纪律已为其背书 | 中：补条目成本低，但结构债留给将来 | 补条目 + 理由，并**同时**记一条 followup：「`guard` 若要独立插件化，`SUITE_TOOLS` 必须先下沉为共享叶子」 | 账务上必须跟 P1 一起处理（同域对），但结构上不急 |

**排序一句话**：**先断环（P0）、再消唯一可零成本消掉的边（P1）、后账务（P2/P3/P4）**。
`P1` 之后，`guard -> engine` 只剩 1 条边，该域对的性质从「意外 + 有意混装」变成「纯有意」，理由才好写。

---

## 六、若进 CI，必须先做哪几条

用户已裁：`arch-check` **要进 CI，但先消红**。给 Leader 的**强制顺序**（前置依赖，不是偏好）：

| 步 | 必须完成什么 | 为什么必须是这一步 |
|---|---|---|
| **① 先裁决** | `Edge 5` 的 `待裁` 转为 `有意` 或 `意外` | **待裁项无法转绿**。而进 CI 后任何一条红都会阻塞全部提交；带着待裁进 CI = 每天阻塞 |
| **② 再做 `Edge 1` 的结构修法**（或显式裁决「保留并补条目」） | `dispatch-mode.js` 上移，或明确记「接受该依赖」 | 它是**唯一「零白名单新增即可转绿」**的边。先做它 ⇒ 需要人为接纳的域对从 4 → 3，**且消掉的恰是最不该被接纳的那条**（守卫依赖引擎派发面）。这一步直接决定「棘轮是否退化成橡皮图章」 |
| **③ 然后给 `Edge 2/3/4` 补条目 + 理由** | 按 §4.2 的 8 条风格，一次提交，块首写「背景/判据」+ 否认放宽句 | 只有 `J-5` 无低成本替代的边才配进白名单；理由不写 = 违反 `arch.yml:23` |
| **④ 最后才接 CI** | `.github/workflows/ci.yml` 在 `Run tests` **之后**加一步（与 `fragility:check` 并列），命令 `& node scripts/arch-check.mjs` 形态（或经 npm script 包一层） | 顺序反了就是「先红后治」——CI 红的第一天起就没人敢合代码，判定必然被临时绕过，绕过一次就永久失效 |
| **⑤ 同时给判据造读者（与 ④ 是同一件事）** | 接 CI 本身就是「读者」 | 按 `criteria-discipline/spec.md:30-34`，进 CI **前**它属「有效但无读者」，进 CI **后**才有资格进可信层 |

**必须先做的「哪几条」直接回答**：**`Edge 5`（裁决）+ `Edge 1`（结构）**。
这两条做完，剩下的 3 条（`Edge 2/3/4`）都是**纯账务**，可以一次性补齐；反之若跳过 ①②，直接给 5 条边补条目进 CI，就等于：
**把 4 个域对的人工接纳一次做满，然后让这条棘轮继续无人区分「哪些接纳是合理的」。**

**反向约束（写给将来的人）**：`arch-check` 若迟迟不进 CI，则「补条目」这个动作在任何批里都**不得**被视为已闭合——
它只把 `docs/criteria-ledger.md:114` 的第三层变成第二层（有效但无读者），**不改变它仍在第二层**。

---

## 七、本批零改动的理由

**三句话写定（规格 §3.4 ③ 要求的那句）**：

> **棘轮白名单的唯一价值是「不许放宽」，放宽 5 条边 = 把新增坏边永久合法化；**
> **而改 `lib/**` 需扩写域且触发全量回归 ⇒ 两者都越出债批边界。**
> **⇒ 本批（`punky-debt-fix-20261202`）对 5 条边零改动：不补白名单、不改 `lib/**`、不接 CI。**

补充（本报告追加，非规格原文）：
本批是**债批**，其价值在「把已有债务定性清楚、可追溯」，不在「顺手把它转绿」。
把 5 条边转绿的两条路各自都会**降低**后续批的可见性：补白名单让它们从 `exit 1` 变成 `exit 0`（消失），改 `lib/**` 会让本批扩成产品改造批。
**两个动作都必须在「`arch-check` 有了读者（进 CI）」之后再做，否则做完也没人核。**

---

## 八、约束与禁令（复述，两处同文）

| # | 约束（原文口径） | 本报告的自证 |
|---|---|---|
| `C-1` | **禁改 `lib/**`** | 本 lane 全程零写 `lib/`；`git status --porcelain -- packages/dsh-punky-swarm/lib` = **0 行** |
| `C-2` | **禁改 `.punky/arch.yml`** | 本 lane 全程零写 `.punky/`；`git status --porcelain -- .punky` = **0 行** |
| `C-3` | `arch-check` **只定性**：只写 `reports/**` 一件新报告，**禁**接 CI、**禁**改白名单、**禁**改 `lib/**` | 本 lane 只产出本文件（+ 批产物根 `exec/e4-arch.md`）；未改 `.github/`、未改 `scripts/`、未改白名单 |

**优先级**（规格 §约束）：`C-1` ＝ `C-2` > `C-3` > `C-4`（写域）> `C-9`/`C-10`（读数与重锚）。
`ARCH_EXIT=1` 是**预期现值**（`C-9`），禁当回归失败处置。

---

## 九、机检读数（`AC-4` 判据复跑）

```powershell
Set-Location D:\dsh\Punky-multi-agent-engine\packages\dsh-punky-swarm
$R = 'reports\arch-check-jump-audit-20261202.md'
"REPORT_EXISTS=$(Test-Path $R)"
"EDGE_HITS=$( (Select-String -Path $R -Pattern 'write-path-guard\.js|write-path-policy\.js|provider-dsh\\\\agent\.js|provider-dsh\\\\host-sdk\.js|provider-dsh\\\\roster\.js').Count )"
"JUDGE_COLUMNS=$( (Select-String -Path $R -Pattern 'J-1|J-2|J-3|J-4|J-5').Count )"
"TRIAGE_有意=$( (Select-String -Path $R -Pattern '有意').Count )"
"TRIAGE_意外=$( (Select-String -Path $R -Pattern '意外').Count )"
"TRIAGE_待裁=$( (Select-String -Path $R -Pattern '待裁').Count )"
"BAN_LIB=$( (Select-String -Path $R -Pattern '禁改 `lib/|禁改 lib/').Count )"
"BAN_ARCHYML=$( (Select-String -Path $R -Pattern '禁改 `\.punky/arch\.yml`|禁改 .punky/arch.yml').Count )"
Set-Location D:\dsh\Punky-multi-agent-engine
(git status --porcelain -- packages/dsh-punky-swarm/lib .punky).Count
Set-Location packages\dsh-punky-swarm
& node scripts/arch-check.mjs 2>&1 | Select-Object -First 1
"ARCH_EXIT=$LASTEXITCODE"
```

期望与实测见 §十一。

---

## 十、本报告自身的缺陷登记（待 Leader 处置，`D-*`）

审查者在报告自己里也登记缺口——这是本仓「判定不了时必须写未核」的纪律（`criteria-discipline/spec.md:42-45`）。

| # | 缺陷 | 证据 | 建议 |
|---|---|---|---|
| `D-1` | **规格章内编号错位**：`plan/debt-spec.md` §2.4（`:174`）与 §3.4（`:353`）写「`C-2` 禁改 lib／`C-3` 禁改 arch.yml」，而 `## 约束` 表（`:543-545`）是 `C-1` 禁改 lib / `C-2` 禁改 arch.yml / `C-3` 只定性 ⇒ **错位一格** | 规格文本三处自相矛盾 | 以 `## 约束` 表为准，回改 §2.4 与 §3.4 的编号；本报告按 `## 约束` 表取号 |
| `D-2` | **`AC-4` 的「三档定性词各 ≥1」在「`待裁` 合法为 0」时会假红**：若五条边证据齐备，正确结论可能是 `有意 5 / 意外 0 / 待裁 0`，机器判据却要求 `TRIAGE_待裁 ≥ 1` ⇒ **迫使执行者编造一个「待裁」** | `plan/debt-spec.md:530` 的期望读数原文 | 改为「三词闭集 ∧ `有意+意外+待裁` 总数 = 5」，删掉「各 ≥1」。（本报告实测 `待裁 = 1` 且为**真待裁**，故本次不触发该假红，但条款应改） |
| `D-3` | **lane 任务包与规格写域字面冲突**：lane 的 `t4-readonly` 验收写「全程零仓内写入（`git status` 自证）」，而规格 §3.5（`:362`）**要求**本 lane 在仓内新写 `reports/arch-check-jump-audit-20261202.md` | 两处文本 | 建议 lane 措辞改为「**`lib/` 与 `.punky/` 零写入**」——这正是 `AC-4` 实际使用的零施工核口径（`git status --porcelain -- packages/dsh-punky-swarm/lib .punky`）。本报告按 `AC-4` 口径自证 |
| `D-4` | **真源结构与判据不同源**：`scripts/arch-check.mjs:52` 解析了 `rules.debt` 的 `debtPairs`，但 `judge()`（`:139-147`）**只读 `arch.allowed`，从不使用 `debtPairs`** ⇒ 双向对无论登记在 `debt` 还是 `allowed` 都不放行 | 读源码可核 | 二选一：① `debt` 也参与放行（语义：已登记的双向债不阻断）② 在 `arch.yml:143` 的注释里明写「`debt` 仅供人读与上下文注入，不参与判定」。现状是**注释暗示它有用、代码不给用** |
| `D-5` | **同一真源两个解析器，域判定口径写法不同**：`lib/engine/arch-context.js#parseArchRules`（**活**，注入任务包）与 `scripts/arch-check.mjs#parseArch`（**零读者**）。域判定：前者 `seg.includes('.') ? '(lib-root)' : seg`（`arch-context.js:74`），后者 `parts.length > 1 ? parts[0] : '(lib-root)'`（`arch-check.mjs:109`） | 两处源码 | 两条实现在 `lib/index.js` / `lib/types/*` 等形状上等价，但**逻辑不同源**，将来加嵌套子域即可能分叉。建议 `arch-check.mjs` 改为 import 活解析器（但会引入 `scripts/ → lib/` 依赖，需先裁决） |
| `D-6` | `unresolved specifiers = 3` 属 `[warn]`，**不判定**；本报告**未**折算进红项 | `arch-check.mjs:129` 收入 `unresolved`，`judge()` 不用它；输出行 `[warn]` 前缀 | 无需动作，仅按规格 §3.4 ④ 明写于此 |
| `D-7` | **两套依赖方向口径不同源**：`layering-and-ports`（跨行：引擎行 ↔ 面板行，`LP-C3`）与 `.punky/arch.yml`（域对：19 个域任意跨域）。5 条边在后者是违规、在前者**不构成违反** | `openspec/specs/layering-and-ports/spec.md:123-126` / `:213` vs `.punky/arch.yml:57-141` | 两份口径应互标引用：`arch.yml` 头部注明「域对违规 ≠ 跨行违规；跨行契约见 `layering-and-ports` `LP-C3`」，避免审阅者按错口径裁定 |

---

## 十一、`AC-4` 实测读数（自证）

见批产物根 `exec/e4-arch.md` 的同名小节（两处读数一致，避免双份读数源）。
核心两条：

- `git status --porcelain -- packages/dsh-punky-swarm/lib .punky` = **0**（零施工；`lib/**` 与 `.punky/arch.yml` 均未动）
- `& node scripts/arch-check.mjs` 首行 = `[arch-check] mode=ratchet files=201 specifiers=733 crossEdges=284 allowedPairs=72`，`ARCH_EXIT=1`（**预期现值**，`C-9`）
- 本文件是**新增未跟踪文件**（`?? reports/arch-check-jump-audit-20261202.md`）—— 这是规格 §3.5 指定的 lane 写域，**不是**施工；提交权归 Leader（`C-6`）。

---

## 十二、签署

| 项 | 内容 |
|---|---|
| lane | `e4-arch`（exec 层 · `reviewer`） |
| 结论 | 5 条边：**有意 3 / 意外 1 / 待裁 1**（三档闭集） |
| blocking issues | 无（本 lane 只读定性；`会阻塞「arch-check 进 CI」的前置项` = §六 ①②） |
| followups | `F-1` Edge 5 裁决（`identity-index` 域归属 / 注入通道语义）｜`F-2` Edge 1 叶子上移｜`F-3` Edge 2 的 `guard` 插件化前置｜`F-4` `D-4` `debt` 与判据同源｜`F-5` `D-5` 双解析器合一｜`F-6` `D-7` 口径互标 |
| 未做的（明写） | 本批**不**裁决 Edge 5 的两条候选（属 Leader/用户裁量面）；**不**给白名单补条目；**不**接 CI |
