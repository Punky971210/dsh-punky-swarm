# 技术债台账（跨批，截至 2026-10-21）

> **存在理由**：`punky-debt-sweep-20261020` 的 `audit/gap-list.json` 生成于 2026-10-21 01:40，之后又有多笔提交把其中 10 项处理掉了，但 JSON 未回写；且「后期订正」留痕原本只落在 **session artifacts**（可被清理）。
> 本件把跨批未闭合项收成**一份仓库内可版本化的总账**，避免台账散落与丢失。
> **本件只登记状态与证据指针，不复制正文**（正文在对应产物 / `discipline.md` 里）。

## 一、已闭合（10 项）

| 编号 | 原缺口 | 处置落点 | 证据 |
| --- | --- | --- | --- |
| `SWEEP-FU-SEG-2` | `segmentCommands` 非字符串分支无直接单测 | `test/shell-text.test.js`（5 例，含「恒返回 [] 必红」阳性对照） | commit `9c0bf45`；baseline 170→171 |
| `R4-prime-rollout` | R4′（连续块 ∧ 逐字全命中）未落地为口径 | `references/discipline.md` §0k「等价复算（R4′）」表 | commit `9c0bf45`；`discipline.md:212` |
| `isolated-home-standard` | 合跑必须带 `isolated-home.preload` 未标准化 | `references/discipline.md` §0k「合跑须隔离 HOME」表 | commit `9c0bf45`；`discipline.md:213` |
| `Q3-correction` | `impl-w7f.md` §9 O-2 写点 42 为笔误 | 该件 O-2 已订正为 **41**（34 直接 + 7 解构，`.current` 不计） | `punky-w7f-20261020/exec/impl-w7f.md:203` |
| `W7F-DOC-N2` | d1 §4.5 判据分工方向写反（L1 能抓「写点存在但运行时没走到」） | 该件追加「## 后期订正」节，**原文未改** | `punky-w7f-20261020/plan/rt-write-observability.md:305` |
| `M-1` | `scope.md` §6 T-1④「`ctx.effect` 注册数 ≥2」缺前提（默认 `sweepIntervalMs=0`） | 追加「## 后期订正」节，给出正确前提 | `punky-w7e-20261020/plan/scope.md:211` |
| `M-2` | `scope.md` §6 T-3①「`tracked: true`」缺前提（须 beat 一拍） | 同上 | `punky-w7e-20261020/plan/scope.md:211` |
| `SWEEP-DOC-AC4` | AC-4「+N/−0」与 §2.2「须改写头注释」互斥；AC-1「全文命中==1」实为 2（含测试注释） | 追加「## 后期订正」节 | `punky-debt-sweep-20261020/plan/scope.md:264` |
| `SWEEP-DOC-Q4` | `e4-s3` lane `cmd` 写「6/6 逐字（DEBT-2=甲）」，与 SWEEP-B=乙 冲突 | 同上：判定**以乙为准**，`cmd` 为建批期冻结字段不改 | `punky-debt-sweep-20261020/plan/scope.md:264` |
| `GAP-06` | 批次停在 `phase=planning`（未做相位迁移） | 该批已 `batch_phase(running)` → `complete` | 批次事件流 |

**口径说明**：`W7F-DOC-N2` / `M-1` / `M-2` / `SWEEP-DOC-*` 采用「**追加订正节、原文不动**」方式（用户裁决：历史判据源不改写）—— 保留「当时按什么标准验收」的可审计性，同时让读者看到正确口径。

## 二、有意保留（2 项，非遗漏；2026-10-21 经变异取证后**重新裁决**）

> **重裁背景**：批 `punky-sleep-assert-20261021` 曾把这两项合并、按「假绿」定性做改造（`30263a7` + `e421981`），随后 **`e2-mutation` 的变异取证推翻了「假绿」前提**，用户裁决**全部回退**（`c895e02`）。下述口径均为**取证后**的准确描述，不再含推测。

| 编号 | 内容 | 保留理由（取证后） | 触发条件 |
| --- | --- | --- | --- |
| `remaining-12-sleep` | `test/watch-hotconfig.test.js` 其余 12 处固定 `sleep` 未改 | ① 用户裁定 **DEBT-1 = 只修 H1**；② **「假绿」在整条用例层面不成立** —— 注入 1500ms 迟到 remount 后 **pre-fix 也红 3 例**（H2/H4/H7），因同一 test 后续几轮 `sleep(1000)`+断言会在 +2000ms 后把同一次迟到计入；③ 改双极后真实收益仅为**敏感度提升**（post-fix 4 红 vs pre-fix 3 红，多抓 H3），代价是该文件 **10.2s → 22.1s**（+11.9s/次，全量 guard 连带）⇒ 收益不值代价 | 该文件再出 flake、或测试时长预算放宽时重评；**改造前先读本行 ②③**（避免再次为「假绿」这个不成立的理由付时间代价） |
| `Q4-RISK` | 不强制 RED-first：测试无法自证「缺陷复发会变红」 | 用户否决 RED-first；且取证发现**该风险在当前判据形态下不可消除**：`waitFor` 的 `lastObserved` 记 `check()` **返回值**，本文件 12 处 check 全布尔 ⇒ 恒为 `"false"`，**拿不到「实际值 N−1」这类可诊断证据**（N-3）；`waitQuiet` 五字段**只在 timeout 出现**，单次迟到是「正常返回但读数错」⇒ 走 `assert.equal`（N-2） | 触碰相关测试的批次应**补阳性对照**（本批已按此执行）；要真正销号须先改判据形态（让 check 返回**实际值**而非布尔），属独立改造 |

**「假绿」判据的三层口径（取证结论，供后续自查复用）**

| 层 | 结论 | 证据形态 |
| --- | --- | --- |
| **单点断言**（那一刻） | **成立** | +1000ms 读 `len=1`、+3500ms 读 `len=2` |
| **整条用例** | **不成立** | pre-fix 也红 3 例（后续轮次会把同一次迟到计入） |
| **合跑** | 未涉 | — |

**⇒ 教训**：判「断言是否可证伪」**必须按层分别判断**，不能用「单点那一瞬的读数」代表整条用例。

**⇒ 附带定位（不随回退丢失）**：冻结的变异注入点 C1 **不可达**，根因 = `config-watch.js:216-221` 对同值内容 `changed.length===0` 即 `return` ⇒ `onChange` 不触发 ⇒ `applyConfigChange` 不执行。后续做同类变异须选「能产生 onChange 且不动 watch 生效面」的面。

## 三、已知问题（2 项，不阻断）

| 编号 | 内容 | 判定 |
| --- | --- | --- |
| `K-1` | guard 计数口径随批次变化（A=B 条目数会涨） | 非缺陷：guard 用**运行期枚举**，不写死期望值 |
| `K-2` | `HOST skip` 1 例（`lane-wake-autodispatch`） | 非缺陷：宿主级用例在本机环境 skip，`t.skip` 显式 |

## 四、跨批指引层变更（2026-10-21，供后人追溯）

| 变更 | 落点 | commit |
| --- | --- | --- |
| persona 两份定义对齐（patch 缺 `0i`、§0 旧短版 → 27 条 / 差异 0） | `cordis.patch.yml` + `presets/punky-preset/agent.cordis.yml` | `554418e` |
| persona 去重（工具能力归工具定义 / 调度指引与操作规范归 preset） | 同上，**净减**（读数一律现算，不写死数字） | `554418e`、`911603b` |
| 模板变量白名单（内核只注册 `provider` / `model`，其他双花括号变量启动即抛） | `agent.cordis.yml` 头注释 | `6dafe83` |
| 指引维护改回**三条判据**；persona 一致性为**人工自维护约定**（不设机器门禁） | `references/discipline.md` §13 | `911603b` |

> **〔订正 2026-10-23 · 批 `punky-fix-house-20261023`（H-F2）〕** 上表原记的「某数 → 某数 字符」一对具体数字**不可复现**（旧读数未写明口径：整文件字符数、`prefix: >-` 块原样字节数、去缩进后码点数，三种口径均算不出旧读数）⇒ **该对数字不再复写**（避免不可复现读数被继续复制）；下方改为**可复算口径 + 实算读数**。
>
> **口径（本仓唯一）**：锚点 = `presets/punky-preset/agent.cordis.yml`（镜像载体 `cordis.patch.yml`）中 `- id: persona` 行 → 其后首个 `prefix: >-` 行 → 取其后**缩进更深**的块（遇缩进 ≤ `prefix:` 行的行终止）→ **去掉块内公共缩进**（= YAML `>-` 折叠语义）→ 数码点（`chars`）与 UTF-8 字节（`bytes`）。**不含** YAML 缩进、不含键名行。
>
> **复算**（`scripts/persona-count.mjs` 随包提供；未落地前用下列同口径内联版，二者判据相同）：
> ```bash
> node scripts/persona-count.mjs presets/punky-preset/agent.cordis.yml cordis.patch.yml
> # 同口径内联版（无脚本时可用）：
> node -e 'const fs=require("fs"),f=process.argv[1],L=fs.readFileSync(f,"utf8").split(/\r?\n/);
> const i=L.findIndex(l=>/^\s*-\s*id:\s*persona\s*$/.test(l));let j=-1;
> for(let k=i+1;k<L.length;k++){if(/^\s*prefix:\s*>-\s*$/.test(L[k])){j=k;break;}}
> const ind=L[j].match(/^\s*/)[0].length,b=[];for(let k=j+1;k<L.length;k++){if(L[k].trim()===""){b.push("");continue;}
> if(L[k].match(/^\s*/)[0].length<=ind)break;b.push(L[k]);}
> while(b.length&&b[b.length-1].trim()==="")b.pop();
> const m=Math.min(...b.filter(l=>l.trim()).map(l=>l.match(/^\s*/)[0].length)),s=b.map(l=>l.slice(m)).join("\n");
> console.log(f+": chars="+[...s].length+" bytes="+Buffer.byteLength(s,"utf8")+" lines="+b.length)' presets/punky-preset/agent.cordis.yml
> ```
>
> **2026-10-23 实测（本口径）**：两载体互为镜像、读数**逐字相等** ⇒ `chars=2976 / bytes=5697`。
> **历史快照同法复算**：`git show 554418e^:packages/dsh-punky-swarm/presets/punky-preset/agent.cordis.yml` 与 `git show 554418e:…` 各存临时文件后同法读 ⇒ `chars 3576 → 3051`、`bytes 6478 → 5788`（= 该次去重的真实净减幅度，与上方「净减」一致）。
> ⇒ **此后 persona 读数一律「口径 + 复算命令」，不写死数字。**

> **注意**：`cordis.patch.yml` 在 boot 期由 loader 组合进 profile ⇒ 上述指引改动**需重启宿主**才进入在役。

## 五、移至 backlog（2026-11-25 · 用户裁决：不在已批准计划内）

> **背景**：`punky-fragility-hardening-20261124` 与 `punky-fragility-diagnostics-20261125` 两批修的是 `scripts/audit/fragility.mjs` 自身的诊断质量，由「上一批 audit followup → Leader 提议」自生成，**不在** `punky-iter-arch-20261123` 批准的 9 条施工项里。用户核实后裁决**停该支线、回计划**，剩余三项登记于此。
> **必要性判定（Leader，2026-11-25）**：**低**。依据：① 存量 45 条登记族名全部合法（`F-path` 37 / `F-count` 5 / `F-list` 2 / `F-line` 1）⇒ 零现实暴露；② 登记骨架的 `family` 直接取 `h.family` 机器值（`--print-registry-candidates`）⇒ 族名**不是人敲的**，拼错只有手改才可能；③ 登记表全历史仅 6 次提交（2026-11-07→11-24），真正新增条目约 3 次；④ 非枚举条目的后果是「不生效 ⇒ 对应命中仍算未登记 ⇒ `--check` 转红」，下一轮重跑候选骨架会再列该命中 ⇒ 症状是**红灯多一轮**，不是假绿。
> **Leader 自纠**：原判「首要候选」只依据「缺陷形状是假绿方向」，未乘**触发概率**；风险 = 危害 × 概率，只算了一半。

| 编号 | 内容 | 为何不在本波 | 触发条件（满足即重启评估） |
| --- | --- | --- | --- |
| `REG-1` | `family` 缺枚举校验：`attachRegistry`（`fragility.mjs:910-927`）只判 `if (!family)`，不校验是否属 `FAMILY_NAME`（`:57-63`）那 5 个合法值 ⇒ `family:"F-listt"`（拼错）/`"f-list"`（小写）既不豁免命中、也不进 `invalid[]`/`conflictKeys`，两面静默。另：上一批加的 `.trim()` 使 `" F-list "` 生效（`punky-fragility-diagnostics-20261125` 的 gap-list `G-1`） | 计划外项，必要性判低 | 登记表出现第一条**非枚举**族名（含纯空白/前后空白/大小写变体）；或 `fragility --check` 出现「红了但说不出为什么」的实例 |
| `REG-2` | `loadRegistry`（`:879-887`）的 `catch` 把「文件不存在」与「JSON 解析失败」合并成 `present:false`，而 `registry.present` 仅在 `--json`（`:1102`）输出、`humanReport` 无提示 ⇒ 坏表被当空表，已登记命中全变未登记 | 同上 | 出现一次「登记表解析失败但无人察觉」的实例；或 `--registry` 被外部脚本传错路径引发误判 |
| `REG-3` | 仓根 `.openviking/`（宿主记忆插件写入的本地配置，含 `peer.id` 与 recall 参数，**无密钥**）未进 `.gitignore`，一次 `git add -A` 会误提交 | 仓务，混进计划批会污染改动面 | 已随 Wave 1（`punky-wave1-declaration-20261125`）作为仓务附加项落地；一行 `.gitignore` |

> **证据指针**：裁决包与必要性原始读数在 session artifacts `_leader/decision-pack-20261125-fragility-vs-plan.md`（**可被清理**，故关键结论已复写入本节）；`REG-1`/`REG-2` 的探针读数见批次 `punky-fragility-diagnostics-20261125` 的 `audit/code-review-report.md` §三与 `exec/e1-fragility-source.md`。
> **纪律提醒（本节的真正价值）**：计划外发现的缺陷**不得**因为「形状危险」就自动排进下一批；须先说明「不在已批准计划内」并给出**危害 × 概率**的读数，由用户裁决。

## 六、Wave 1 落地后的 followup（2026-11-25 · 批 `punky-wave1-declaration-20261125`）

> 来源：该批 audit 的 `gap-list.md`（verdict=approve、blocking=0、V-1..V-17 全 pass）。本节只登记**未闭合项与处置前提**，正文与探针在批次产物根。

| 编号 | 内容 | 级别 | 处置前提 / 触发条件 |
| --- | --- | --- | --- |
| `G-1` | **能力位机检的证据面含注释提及**：`check-provider-caps.mjs` 按原文文本匹配，`caps.<key>` 直连 ∪ `contractOf('<key>')` 表读的并集，**注释里提过也算** ⇒ 往注释写一个键即可让 C-1 放行（探针 `A1-caps-scope.mjs`：A 对照组红 / B 仅加注释即绿 / C 文件名蹭正确红）。当前表**无假绿**（`depthLimit` 有真实代码位） | followup（**Wave 2 硬前提**） | **在向契约表追加任何 `caps.*` 键之前**必须收口（剥注释后扫描，注意勿误伤 `contractOf('x')` 的字符串实参；仓内 `fragility` 的 `bodyBlank` 是同类手法可参照）。文档半已落地：`provider-caps.js` 头注释已如实写明该口径 |
| `G-2` | spec md §约束 #2 曾写「provider 判定正则原样保留」，与 §约束清单 C-3 冲突 | **已修** | Leader 于验收期订正，md 两处不再出现该表述；yaml 侧本无残留（其「保持原样」指向另一个 provider 正则，本就该保留） |
| `G-3` | `onUnavailable` / `consumers` **无运行期消费点**（纯声明面）⇒ 可能出现「表写 `reject`、运行时却 degrade」的漂移 | followup | Wave 2 使用该表追加不变量时，须同时给出「谁读 `onUnavailable`」的消费点，否则形态模板只剩形式 |
| `G-4` | 两条新机检（`check-provider-caps` / `check-skill-frontmatter`）的 `--selftest` **未接入** `scripts.test`（只接了正跑；`check-memory-caliber` 是先例，正跑与 `--selftest` 都接） | followup | 低频但真实：判据本身失效时没人跑自测。建议与下一次改 `package.json` 的批次合并落地 |
| `G-5` | frontmatter 块标量**同族变体**未覆盖：`description: \|2`、`\| #注释` 的空块被放行（规格只枚举了 `\|` / `>` / `\|-` / `>-` 四形态） | followup | 出现该类写法时触发；补判据须带「空块 ⇒ 红」对照组 |
| `G-6` | 仓内**无** `test/provider-caps.test.js` 回归守护 B-J1 的零行为变更（现仅有批次产物根里的一次性探针） | followup | **用户 2026-11-25 裁「本批不改」**（规格 `D-9`）。风险：下次有人改 `dispatch-core` 拒码路径时无守护 |
| `G-7..G-10` | FYI：原型链快照 1 例差异 ／ ACE `frontmatter.ts` 不在仓 ⇒「对齐 ACE」不可核 ／ `vocabulary.json` 的 `note` 里文件名过期 ／ E1 产物「五段」口径陈旧（实为六段） | FYI | 不单独排期 |

> **本批的规格卫生教训（值得复用）**：该批规格出现**两处**自相矛盾，成因同一个 —— 把「保留**语义**」与「保留**表达式**」混着说（`C-3`：「正则原样保留」vs「正则 0 残留」；`C-1`：「`caps.<key>` 须真实出现」vs「改表读后该字面量必然消失」）。写冻结类约束时，**必须分别写明冻结的是语义还是表达式**，否则执行 lane 无论怎么做都违规。

## 七、Wave 2a 落地后的 followup（2026-11-25 · 批 `punky-wave2a-gate-guards-20261125`）

> 来源：该批 audit 的 `gap-list.md`（verdict=approve 有条件、blocking ∅、6/6 变异体被杀、带 HEAD 对照组）。

| 编号 | 内容 | 级别 | 处置前提 / 触发条件 |
| --- | --- | --- | --- |
| `F3` | **`handoff_view` 的 `const deps = laneTask?.deps` 遮蔽闭包 `deps`**（`lib/tools/handoff-tools.js`）⇒ 该处 `readCapability(readLiveConfig(deps), …)` 读到的是 lane 的 deps 数组而非插件 deps ⇒ **能力位恒读缺省值**。实测后果两条：① `capabilities.injectBudget.enabled:false` **关不掉**读侧预算降级；② `injectBudget` 热更对读侧不生效。而该处注释却写「与写侧同源」 | **SHOULD（配置面真缺陷，非本批引入）** | **独立小批**。证据：HEAD 同形（行 219→261）⇒ 非本批引入；audit 已用最小改名在副本上验证「修后读侧 4000/无标记/omissions 0 ⇒ 配置生效」。不建议并入任何冻结读侧面的批（会把 AC-B1-1 对照的一半抽掉） |
| `F4` | 词表机检对**裸常量形态**不可见：`const X='GATE_…'; … code: X` ⇒ `check-vocab-counts` 报 `GREEN`（看不见）；只有 `code:` 位字面量与 `throw new Error('GATE_…: …')` 可见。本批三码均落在可见侧，纪律未被绕过 | SHOULD | 下次有人以常量间接持有码时触发。修法需同时防假阳性（别把 `WARN_` 前缀与退役码扫进来） |
| `F6` | `channel:'mixed'` 无回归用例（今日行为正确仅由 audit 探针补证） | SHOULD | 触碰 `wave-plan-tools.js` 的批顺手补一格；用例形态照抄 `test/wave-plan-seat-collision.test.js` 的 team 正例 |
| `F7` | `lib/assembly/schema.js` 该能力位表项**上方注释**的「消费点」三项未含新增的 `handoff-assert-guard.js`（spec 冻结该注释，未动） | FYI | 下次触碰该文件时同句补一项 |
| `F8` | `CAPABILITY_REGISTRY.consumers` 仍**无「点名文件须在场」机检**（`check-provider-caps` 的 C-1 只兜「必须点名」这一半） | FYI | 与 `G-3`（`onUnavailable` 无运行期消费点）同源，宜合并设计 |
| `F9` | 席位跨层互斥（第四轴）**只在建批期**跑；批内**追加 lane**（`batch_tasks_add`）不复跑该判据 | FYI | 追加 lane 成为常规用法时触发 |

> **本批已就地修掉的两条（不留 followup）**：`F1` `events.js` 发射点计数不实（原写「五个」时实为 6、接线后 8）—— 改为**不写死数字 + 给复算口径**（在 `lib/**` 内数 `laneHandoffGapPayload(` 调用点）+ 记当前实测 8；`F5` `handoff_submit` 的 description 写「多行（≥3 行）」而代码是「换行 ≥3（= 4 行）」—— 已按代码口径改文案。
> **一条流程教训**：该批规格把 docstring 里**已经腐烂的「五个」当事实**，于是要求「同步为 6」—— 把腐烂数字又抄了一遍。**规格里凡出现站点数/条数这类会漂移的量，一律写成「口径 + 复算命令 + 当前实测值」，不写死。**
> **一条操作事实（不可宣称面）**：断言守卫的切点 `HANDOFF_ASSERTION_STRICT_SINCE = 2026-11-26T00:00:00.000Z` 在**未来** ⇒ 本机 10/10 真实批当前 `strict=false`，即**新判据对现存批只告警、不拒**。任何「fail-closed 已在生产生效」的说法在切点之前都不成立。
