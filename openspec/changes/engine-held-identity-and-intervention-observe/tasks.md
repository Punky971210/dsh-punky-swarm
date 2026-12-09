# Tasks · 引擎自持身份与干预节流观察面

> 追溯性任务清单：每条对应 `plan/intent.md` 的一条 `SP-xx`，行末 `<!-- src: <来源代号>:<定位> -->` 回指
> 代理意图源的行级锚点（`SPEC` = `roster-selfhold-20261121/plan/spec.md`；`RPT` =
> `reports/component-selection-and-adoption-plan-20261118.md`；`N2ACC` = `n2-live-verify-20261118/plan/acceptance.md`）。
>
> 全部 20 条在本批工作树中**已是实现态**，故一律勾选。勾选意为「声称已落地」，**不**意为「已通过审计」——
> 达成与否由 `plan/acceptance.md` 的 `AC-01`…`AC-22` 逐条判定。
>
> `SP-21`/`SP-22`（跨批归属）与 `SP-23`（`UNRESOLVABLE`，本批零信号面）**不在此列**，见 `proposal.md` 的 `## Non-Goals`。

## 1. 身份表模块（纯函数面）

- [x] 1.1 新增 `lib/bridge/identity-index.js`，导出 `createIdentityIndex` / `identityEntryOf` / `identityTitleOf` / `resolveIdentity` 四项；纯函数或工厂，零 I/O、零 `cx`、零宿主服务名 <!-- src: SPEC:138,SPEC:53-71 -->
- [x] 1.2 `resolveIdentity` 固定解析序 id → name → title → miss；`title` 字面量等于另一行 id 时仍先命中 id；同名 title 取插入序最后一条并落一条 warn；四层全 miss 返回 `null` <!-- src: SPEC:73-85,SPEC:159 -->
- [x] 1.3 `identityTitleOf(result)` 抽不到 `title` 时返回严格 `null`，禁止用 worker 会话 id 或空串充数 <!-- src: SPEC:61,SPEC:141,SPEC:188 -->

## 2. 装配与写入点

- [x] 2.1 `identityIndex` 在 `lib/index.js` 与 `dispatchIndex` 并列建为 `new Map()`，同一引用经 deps 透传到写点、工具面、守卫读点；不得用于批归属判定 <!-- src: SPEC:123-125,SPEC:139,SPEC:181 -->
- [x] 2.2 写入点落在 `lib/bridge/dispatch-register.js#register()` 内，与 `appendEvent(EVT_MEMBER_DISPATCH)` 及 `dispatchIndex.set(...)` 同函数、同一幂等守卫；已存在的 `workerSessionId` 不覆写 <!-- src: SPEC:140 -->
- [x] 2.3 `installDispatchRegistration` 返回面新增 `identityMapping()`（`Object.fromEntries([...identityIndex])` 只读投影），零工具面变化 <!-- src: SPEC:144,SPEC:169-172 -->

## 3. roster 端口

- [x] 3.1 `createRosterPort(ctx, agent, deps)` 第三参 `deps.identityIndex` 可选；`available = hostAvailable \|\| identityAvailable`，语义由「宿主方法在不在」变为「能力位在不在」 <!-- src: SPEC:87-96,SPEC:142,SPEC:160 -->
- [x] 3.2 `read()` 语义冻结只回宿主名册行；身份行一律走新方法 `identityRows()`，防身份行混入导致 `WARN_ROSTER_UNKNOWN` 刷屏与 handoff 身份面污染 <!-- src: SPEC:45-47,SPEC:94,SPEC:182,SPEC:107-108 -->
- [x] 3.3 `sessionOf(name)` 改为身份优先（命中即回 `workerSessionId`、不触宿主）→ 宿主反查（保留 `ROSTER_QUERY_FAILED` 抛出）→ `null`；两参调用行为与改造前逐字一致 <!-- src: SPEC:95-97,SPEC:184 -->

## 4. 守卫寻址与接线面

- [x] 4.1 `laneOfTarget` 改四档寻址：identity（`via` = id/name/title）→ `dispatchIndex`（`index-by-name`）→ 宿主 roster（命中 / `roster-name-miss` / `roster-query-failed`）→ 全 miss（有表 `identity-miss`，无表 `roster-unavailable`）；`why` 词表只增不改 <!-- src: SPEC:110-121,SPEC:143,SPEC:183,SPEC:161 -->
- [x] 4.2 接线面纪律：只接身份消费者（`dispatch-register.js` 两处、`intervention-throttle-guard.js#laneOfTarget`、`provider-dsh/agent.js#sessionOf`）；名册消费者 `wave-plan-tools.js` / `host-surface.js` 源码零 diff <!-- src: SPEC:99-108,SPEC:132 -->

## 5. 干预节流本体

- [x] 5.1 每次放行的 `send_message` 落一条 `intervention.observed`，载荷含 `durationMs` / `sinceCheckpointMs` / `hasCheckpoint` / `sinceLastInterventionMs`；缺省 `observe:true` / `enforce:false` / `windowMs:300000` <!-- src: RPT:499-505,RPT:503,N2ACC:109,N2ACC:132 -->
- [x] 5.2 拒绝面基础设施：`GUARD_SOURCE` 加 `INTERVENTION_THROTTLE` 枚举 + `sourceOfGuardReason` 前缀映射；`event-types.js` 加 `EVT_INTERVENTION_OBSERVED`；第三守卫在 `register.js` 并列装配，不改、不并入既有两条 <!-- src: RPT:474-478,RPT:214 -->
- [x] 5.3 判据 fail-open：「活动」只数 `e.lane === lane` 的事件（批级事件、他 lane 事件、`intervention.observed` 自身均不计）；无基线 / 超窗口 / 自基线后有干预外事件 ⇒ 放行；目标解析不回本批 lane ⇒ 放行且不落事件 <!-- src: RPT:485-497 -->
- [x] 5.4 `governance.throttle.{observe,enforce,windowMs}` 进配置面，配 `resolveThrottleConfig` 与非法值处理：非法回落缺省并响亮 warn；`windowMs ≤ 0` 必须回落缺省而非静默失效 <!-- src: RPT:499-505,RPT:477 -->

## 6. 读面与渲染面

- [x] 6.1 `batch_status` 单批读面新增 `laneActivity`：每 lane `state` / `terminal` / `runningSince` / `durationMs`；键集等于 `lanes` 键集；终态 `terminal:true` 且 `durationMs:null`；未派发 lane 双 `null`；因 `output.schema` 为 `additionalProperties:false`，必须同步声明键 <!-- src: RPT:446-447,N2ACC:35,N2ACC:65,N2ACC:77 -->
- [x] 6.2 渲染面回执文本出现 `activity=` 段：非终态 lane 形如 `<lane>=<N>m` 或 `<lane>=n/a`；终态只计数形如 `(+N terminal)`；`runningSince` 为 `null` 时禁渲染成 `0m` <!-- src: N2ACC:83,N2ACC:105,SPEC:131,SPEC:164 -->
- [x] 6.3 读面边界：多批列表读面不投影 `laneActivity`（避免整目录扫描放大成 O(lanes)）；未派发 lane 仍留在单批投影内且 `runningSince`/`durationMs` 双 `null` <!-- src: N2ACC:77,RPT:185 -->

## 7. 使用指引落点

- [x] 7.1 使用指引写进工具定义而非 `discipline.md`：`batch_status.description` 提及 `laneActivity`（每 lane 已跑时长、终态标 `terminal`）且长度 ≤ 220 字符；`log_export` 描述含「成员停摆取证用本工具」；`member_settle` 描述含「只能喊 / 才能收 / 不经过干预节流守卫 / `settle(failed)` 不代表成员已停」 <!-- src: RPT:537-552,RPT:552 -->

## 8. 台账棘轮

- [x] 8.1 `test/deps-direction.test.js` 白名单 A3 由 8 增至 10，两条新增均须有同族复用对照、无新依赖方向；该白名单「只许减不许增」须显式留痕 <!-- src: RPT:519,RPT:532 -->
- [x] 8.2 `baselines/test-baseline.json` 重生成并记录 before/after 差值；该台账不得被读作功能判据 <!-- src: RPT:519,SPEC:191 -->
