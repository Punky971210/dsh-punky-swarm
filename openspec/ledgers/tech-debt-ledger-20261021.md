# 技术债台账（跨批，截至 2026-10-21）

> **存在理由**：`punky-debt-sweep-20261020` 的 `audit/gap-list.json` 生成于 2026-10-21 01:40，之后又有多笔提交把其中 10 项处理掉了，但 JSON 未回写；且「后期订正」留痕原本只落在 **session artifacts**（可被清理）。
> 本件把跨批未闭合项收成**一份仓库内可版本化的总账**，避免台账散落与丢失。
> **本件只登记状态与证据指针，不复制正文**（正文在对应产物 / `discipline.md` 里）。

> **时效声明（2026-11-29 批 `punky-fix-ag-20261129` 加 · AG-01/AG-09）**：本件是 **2026-10-21 时点**的跨批台账，表内所有
> `文件:行` 锚点**一律以各自标注的 `@commit` 为准**；未标 commit 的行内锚属「当时取数」。**行号漂移时以符号名为准**（本批把
> 两处 `discipline.md:NNN` 改成符号锚：`§0k「等价复算（R4′）」表行` / `§0k「合跑须隔离 HOME」表行`，行号降为附注）。
> 复核口径：`Get-Content -Encoding UTF8 presets/punky-preset/references/discipline.md` 全文检索该**表行标题字面量**，不按行号定位。

## 一、已闭合（10 项）

| 编号 | 原缺口 | 处置落点 | 证据 |
| --- | --- | --- | --- |
| `SWEEP-FU-SEG-2` | `segmentCommands` 非字符串分支无直接单测 | `test/shell-text.test.js`（5 例，含「恒返回 [] 必红」阳性对照） | commit `9c0bf45`；baseline 170→171 |
| `R4-prime-rollout` | R4′（连续块 ∧ 逐字全命中）未落地为口径 | `references/discipline.md` §0k「等价复算（R4′）」**表行**（符号锚；原行号 @`9c0bf45` = 212，@`e5beb63` 漂移至 217） | commit `9c0bf45`；`discipline.md` §0k「等价复算（R4′）」表行 |
| `isolated-home-standard` | 合跑必须带 `isolated-home.preload` 未标准化 | `references/discipline.md` §0k「合跑须隔离 HOME」**表行**（符号锚；原行号 @`9c0bf45` = 213，@`e5beb63` 漂移至 218） | commit `9c0bf45`；`discipline.md` §0k「合跑须隔离 HOME」表行 |
| `Q3-correction` | `impl-w7f.md` §9 O-2 写点 42 为笔误 | 该件 O-2 已订正为 **41**（34 直接 + 7 解构，`.current` 不计） | `punky-w7f-20261020/exec/impl-w7f.md:203` |
| `W7F-DOC-N2` | d1 §4.5 判据分工方向写反（L1 能抓「写点存在但运行时没走到」） | 该件追加「## 后期订正」节，**原文未改** | `punky-w7f-20261020/plan/rt-write-observability.md:305` |
| `M-1` | `scope.md` §6 T-1④「`ctx.effect` 注册数 ≥2」缺前提（默认 `sweepIntervalMs=0`） | 追加「## 后期订正」节，给出正确前提 | `punky-w7e-20261020/plan/scope.md:211` |
| `M-2` | `scope.md` §6 T-3①「`tracked: true`」缺前提（须 beat 一拍） | 同上 | `punky-w7e-20261020/plan/scope.md:211` |
| `SWEEP-DOC-AC4` | AC-4「+N/−0」与 §2.2「须改写头注释」互斥；AC-1「全文命中==1」实为 2（含测试注释） | 追加「## 后期订正」节 | `punky-debt-sweep-20261020/plan/scope.md:264` |
| `SWEEP-DOC-Q4` | `e4-s3` lane `cmd` 写「6/6 逐字（DEBT-2=甲）」，与 SWEEP-B=乙 冲突 | 同上：判定**以乙为准**，`cmd` 为建批期冻结字段不改 | `punky-debt-sweep-20261020/plan/scope.md:264` |
| `GAP-06` | 批次停在 `phase=planning`（未做相位迁移） | 该批已 `batch_phase(running)` → `complete` | 批次事件流 |

**口径说明**：`W7F-DOC-N2` / `M-1` / `M-2` / `SWEEP-DOC-*` 采用「**追加订正节、原文不动**」方式（用户裁决：历史判据源不改写）—— 保留「当时按什么标准验收」的可审计性，同时让读者看到正确口径。

**锚类别标注（E 类 · 批次产物 / 宿主路径，本仓不可核 —— 显式声明，勿当成腐化）**：本表 `Q3-correction`、`W7F-DOC-N2`、`M-1`、`M-2`、`SWEEP-DOC-AC4`、`SWEEP-DOC-Q4` 六行的最后一列指向**批次产物路径**（形如 `punky-<批名>-<日期>/exec|plan/<件>:<行>`，实在 `~/.dsh/punky-preset/sessions/<sid>/artifacts/<batchId>/` 下），不属本仓文件树 ⇒ 任何「路径是否存在」类探针都会判 `FILE_MISSING`，**这是类别属性而非锚腐化**。
同一类别另见 `docs/install.md` 第 126 行（`dsh.ps1` 报 `app-boot/index.js` 第 4000 行——指向**宿主安装目录**，非本仓路径）。
判据界：E 类锚**不计入**「行号锚→符号锚」的施工面；若日后要核，口径是「按批次产物根解析 + 内容哈希」，不是 `Test-Path`。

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

**⇒ 附带定位（不随回退丢失）**：冻结的变异注入点 C1 **不可达**，根因 = `lib/hot/config-watch.js:216-221` 对同值内容 `changed.length===0` 即 `return` ⇒ `onChange` 不触发 ⇒ `applyConfigChange`（定义点 `lib/hot/config-watch.js`）不执行。后续做同类变异须选「能产生 onChange 且不动 watch 生效面」的面。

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
> **2026-11-28 补（批 `punky-followup-pool-20261128`）**：该批已删 **4 条已腐化登记**（其控制点早前被有意删除、无后继条目），现值 **41 条 = `F-path` 35 / `F-count` 3 / `F-list` 2 / `F-line` 1**（当场实测）。上文记的 `37 / 5 / 2 / 1` 属**该判定时点**的分布，两数不同源、勿混读。腐化检测现由 `test/fragility-registry-exists.test.js` 的 G5 覆盖（**report-only**：只报警点名，不删条目、不进 `--check` 退出码）。

| 编号 | 内容 | 为何不在本波 | 触发条件（满足即重启评估） |
| --- | --- | --- | --- |
| `REG-1` | `family` 缺枚举校验：`attachRegistry`（`scripts/audit/fragility.mjs:910-927`）只判 `if (!family)`，不校验是否属 `FAMILY_NAME`（同文件 `:57-63`）那 5 个合法值 ⇒ `family:"F-listt"`（拼错）/`"f-list"`（小写）既不豁免命中、也不进 `invalid[]`/`conflictKeys`，两面静默。另：上一批加的 `.trim()` 使 `" F-list "` 生效（`punky-fragility-diagnostics-20261125` 的 gap-list `G-1`） | 计划外项，必要性判低 | 登记表出现第一条**非枚举**族名（含纯空白/前后空白/大小写变体）；或 `fragility --check` 出现「红了但说不出为什么」的实例 |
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

## 八、2026-11-25 代码评审遗留（sdflow 三镜）+ **原迭代计划冻结**

> **冻结声明（用户 2026-11-25 裁决）**：原已批准迭代计划（`punky-iter-arch-20261123` 的 9 项 / 3 波）**冻结**——
> Wave 3（`B-4` 探针三态 + `B-J6` `baselines/**` 守卫 + 0w 机械面）**不开工**；引擎侧另有一个外部对照项目
> （`https://github.com/agentscope-ai/AgentTeams`）在调研，结果出来再定后续。本节是**解冻时的最短入口**：
> 每条 finding 都带可复现判据，不需要重跑评审。
>
> 评审对象 = `8117e2b..6b7d804`（6 提交 / 91 文件 / +5915 / −146），索引 = codegraph 9611 节点 + code-review-graph
> （`built_at_sha=6b7d804`、`head_matches_build=true`）。报告全文：`reports/code-review-20261125.md`
> 由会话产物根另行落盘同名文件。**代码零改动**——本节只登记，不修。

### 8.1 结论与计数

**有条件通过**：block 0 / major 3 / minor 5 / nit 2。10 条 finding 全部由 Leader **独立复现**（不采信子代理自述），
子代理另报的 3 条 dismissed 经复核认可（corpus 读失败只可能误拒 / `acceptance` 缺省 opt-in / 非字符串断言链上不可达）。

**病根（一句话）**：三条 major 与两条 minor 同族 —— **新加的判据面各漏一个正交维度**
（layer / 能力位开关 / 人工裁决归属 / 模属主模式 / 计数 / 文案消费点）。说明「加门」这件事的失败模式
（判据面完备性）还没有自己的机检覆盖；这是比逐个修 finding 更值得做的一层。

### 8.2 遗留表

> **⚠ 读表前必看（2026-12-06 复核 · 本节原「处置」列的「修」建议已全部执行完毕）**
>
> 下表十条 finding 中 **6 条已由提交 `2ab303b`（"fix(state): 收口 R-1..R-9 七条 finding"）修完**，
> 但原「处置」列仍写「修」、`§8.3` 仍写「解冻时最短路径：修 `R-1..R-6` + `R-9`」——
> **照该路径排工等于重做一遍**。该污染由 2026-12-06 只读侦察发现并当场订正，逐条现状读数如下（均已现场复跑）：
>
> | 编号 | 现状读数（2026-12-06 现场复跑） | 结论 |
> | --- | --- | --- |
> | `R-1` | `lib/state/owns-coverage.js:148` 已有 `if (t.layer !== 'exec') continue;` | **已修** |
> | `R-2` | `lib/tools/handoff-assert-guard.js:30-32` 记「能力位开关（finding `R-2` ①）」；`:215-218` 逐字写「修前本函数只读两个字节阈值、不读 `enabled`」 | **已修** |
> | `R-3` | `lib/state/gates/acceptance-coverage.js:57` 写 `EVT_ACCEPTANCE_WAIVER`（**不是** `EVT_HUMAN_DECISION`）；`:442` 空理由拒绝保留 | **已修** |
> | `R-4` | `lib/tools/owns-tools.js:164` 【R-4】「属主门**不按模式分叉**」+ `:168` `authorizeBatchWrite(…)` 在 scan 模式同样生效 | **已修** |
> | `R-6` | `lib/state/store/member.js:91-96` 【R-6】文案与门面一致，且明写「`merged` 只是**不被本门**约束，其 note 由空产物门单独判」 | **已修** |
> | `R-9` | `lib/tools/owns-tools.js:171` 【R-9】清除前键在场读数；`:254-270` 三档文案（真删 / 无台账空操作 / dryRun 预演） | **已修** |
> | `R-5` | 判据**已失效**：`lib/state/vocabulary.json` 结构已换（顶层 `$schema/meta/sources/entries`，无 `gates`）；`meta.counts = {gateCodes:0, reasonTokens:0}` 是**声明占位**，`lib/state/vocabulary.js:219` 明写「只校 ≥0 整数，刻意不做真值比对」⇒ 原「`v.gates.length` vs `meta.counts.gateCodes`」命令**不可执行** | **判据作废**（口径变更，非缺陷） |
> | `R-7` | **判据成立（2026-12-06 实测）**：默认阈值 `perItemBytes=3072` / `perBlockBytes=12288`（`lib/assembly/schema.js:40`）⇒ blockShare 限 = `floor(12288/3)=4096` > 3072。实测 `assertionVerdictOf(['x'.repeat(3073)])` ⇒ 仅 `bytes-over-per-item`；`4097` ⇒ **两条同现**（`bytes-over-per-item` + `bytes-over-block-share`）⇒ **block-share 判据永不决定性**（per-item 先在 3072 就拦） | **判据成立，但无功能影响 ⇒ 判定错误（假需求），不修**（2026-12-06 按调用链核实，详见 §十九.2） |
> | `R-8` | **判据失效（2026-12-06 实测）**：原描述「`C443` 以真实用户目录 p-b/p-c/p-d 批次为前提，缺失即 `t.skip`」在本树**不成立** —— `test/owns-dispatch-gate.test.js` 全文 **零 `skip`**，`C443` 仅存于 `:30` 的用例清单注释，`:251` 的 `C445` 是「空集无由」用例（与真实目录无关）；实跑该文件 ⇒ **14 pass / 0 fail / 0 skipped / 396 ms** | **判据作废**（原锚不存在，非缺陷） |
> | `R-10` | 原判「不必修」 | **不修**（原判有效） |
>
> 订正纪律：本块以**现场复跑的代码读数**为准；下表「处置」列原文**保留不删**（供追溯当初判据），但**不再是待办**。

| 编号 | 级别 | 位置 | 现象 | 复现判据 | 处置 |
| --- | --- | --- | --- | --- | --- |
| `R-1` | **major** | `lib/state/owns-coverage.js:124` `ownsOfTasks` | 索引不看 `layer`：**plan/audit 层一句 `owns[]` 即可让 exec 派发门放行**（认领 ≠ 生产） | `{e1,exec}` + `{p1,plan,owns:['backend/x.py']}` + 台账 ⇒ 门 `ok:true, blocking:[]` | 修：索引只收 `layer==='exec'`（无 layer 的 generic 批需显式留注释）；补对照组「plan 层认领仍报 `GATE_OWNS_ORPHAN`」 |
| `R-2` | **major** | `lib/tools/handoff-assert-guard.js:86` | 读阈值但**无视 `injectBudget.enabled`**：关掉能力位写侧仍拒；且裸 `{enabled:false}` ⇒ **裸 `TypeError`**（非 `GATE_*`，违背工具对外契约）。装配层对 `enabled!==true` 零校验（`lib/assembly/schema.js:121`）⇒「只写 `{enabled:false}`」这种最自然的关法必崩 | ① `assertionVerdictOf(['x'*3073], {enabled:false, perItemBytes:3072, perBlockBytes:12288})` ⇒ `GATE_HANDOFF_ASSERTION_TOO_LONG`；② 同调用传 `{enabled:false}` ⇒ `TypeError: assertionVerdictOf: thresholds 须含有限正数字段` | 修：`enabled===false ⇒ skipped:'capability-disabled'`（与读侧同开关）；阈值非法改走 `GATE_*` 码。**注**：读侧另有既有缺陷 `§七 F3`（`handoff_view` 的 `const deps` 遮蔽闭包）⇒ **关掉 `injectBudget` 这条路今天两头都不通**，两条宜同批修 |
| `R-3` | **major** | `lib/state/gates/acceptance-coverage.js:88` + `lib/state/store/member-gates.js:303` | `acceptance-waiver:<任意非空>` 即放行，并把事件记成 **`EVT_HUMAN_DECISION`** ⇒ 一行 AI 文本与真人裁决在审计面上不可区分（同仓 `HUMAN_EVIDENCE_RE` 是更严先例） | `member_settle` note 含 `acceptance-waiver: ok` ⇒ 门放行 + 事件类型 = `human.decision` | 修：理由复用 `human:` 族格式（或至少要求前缀）；事件改独立类型，不打 `EVT_HUMAN_DECISION`；空理由 `waiverRejected:'empty-reason'` 保留 |
| `R-4` | minor | `lib/tools/owns-tools.js:162` | 属主门只挂 record/clear；**scan 模式照样 `commitBatch`**（写事件 + `updatedAt` + rev），文案却称「只读扫描」 | 传显式 `session` 指向他会话批 + 不带 `requiredCreated` ⇒ 事件写入成功且未过 `authorizeBatchWrite` | 修：属主门移到三模式之外统一施行（`dryRun` 已是真零写入通道） |
| `R-5` | minor | `lib/state/vocabulary.json:6` | `meta.counts.gateCodes=69`，实测 **72**（基线 `8117e2b` 是 64/64 自洽 ⇒ 本轮引入的算术漂移；`check-vocab-counts` 有意不读该字段，故机器不红） | `node -e "const v=require('./lib/state/vocabulary.json');[v.gates.length, v.meta.counts.gateCodes]"` | 修（一行改 72） |
| `R-6` | minor | `lib/state/store/member.js:91` | 文案仍称「`merged` 不受本要求约束」，与本轮 `GATE_SETTLE_EMPTY_OUTPUT`（note 轴对 merged 一致适用）**直接相反** ⇒ 会被拒的人按文案去踩下一道门 | 读该行 + 对照 `lib/state/gates/settle-output.js:72` | 修（改成「merged 由空产物门单独判 note 非空」） |
| `R-7` | minor | `lib/tools/handoff-assert-guard.js:117` 的 `assertionVerdictOf()`（判据取值源 = 阈值常量 `ASSERTION_BLOCK_DIVISOR`） | 默认 `perBlockBytes/3 = 4096 > perItemBytes = 3072` ⇒「超块三分之一」判据**永不决定性**（3073 只命中 per-item，4097 才两条同现）；两条同源数字之间无关系式 | `assertionVerdictOf(['x'*3073], 默认阈值)` 与 `4097` 的 `problems[].reason` 对比 | 缓。真要它生效需在 `schema.js` 加 `perBlockBytes/3 >= perItemBytes` 关系式；否则在描述里注明「默认被 per-item 支配」 |
| `R-8` | minor | `test/owns-dispatch-gate.test.js:254` 的 `C445`（`seed()` 调用行；原引的 `C443` 现树 0 命中 —— 2026-11-29 现算，行号只作线索） | `C443` 以**真实用户目录**下 p-b/p-c/p-d 批次为前提，缺失即 `t.skip` ⇒ 换机 / 清目录 / CI 上该面恒跳过（skip ≠ pass） | 隔离 HOME 跑该文件 ⇒ 该用例 skip | 缓/修：三批任务骨架脱敏成 `test/fixtures/` 最小样本，真实目录检查降为附加项 |
| `R-9` | nit | `lib/tools/owns-tools.js:250` | 台账不存在时 `clearOwns` 返回 `wrote:false`，文案仍称「已删」（幂等重试看到与事实不符的陈述） | 对无台账批调 `clearOwns` ⇒ `wrote:false` + note 含「已删」 | 修（一句三元） |
| `R-10` | nit | `lib/tools/owns-tools.js:61` | `specPath` 由入参直达 `readFileSync`，落进台账后又被派发门反复读，全程无路径约束（同机同权，失败已降级为「不判陈旧」） | 读 `readSpecSha256` + `member.js#currentSpecShaOf` | 不必修（若将来 `owns_coverage` 下放成员面再收紧） |

### 8.3 解冻时的最短路径

> **状态订正（2026-12-06）**：本节第 1 步**已于 2026-11-28 走完**（提交 `2ab303b`），不再是待办。保留原文供追溯当初判断。

1. ~~**修 `R-1..R-6` + `R-9`（≈25 行 + 4 条对照组用例）**，建议独立小批（勿并入 Wave 3）；`R-2` 与 `§七 F3` 同批修（同一个能力位的两头）。~~ ⇒ **已完成（`2ab303b`）**，逐条现状见 §8.2 顶部订正块。
2. 修完再解冻 Wave 3（`B-4` 探针三态 / `B-J6` `baselines/**` 守卫）—— 注意 `B-J6` 的前提已被两轮基线重冻改变，动工前先定「基线改写权归属」。
   **〔现状〕解冻前置已满足**（第 1 步完成），只差**一句解冻裁决**；用户 2026-11-25 的冻结令仍有效，2026-12-06 本轮未动。
3. 与本节同源的观察项（不属 finding）：词表 3 条新码标 `since: 0.6.3` 而 `package.json` 仍是 `0.6.2`；该批审计产物 `artifacts/infra-guards/audit/infra-accept.md` 仍写「不通过 / blocking 3」（事后已由 Leader 修掉，报告未复写）⇒ 读者须以 merged note + 相位事由为准。
   **〔现状 2026-12-06〕** 包版本已推进到 `0.6.4`（`packages/dsh-punky-swarm/package.json` 与根 `package.json` 均为 `0.6.4`），故「`since: 0.6.3` vs `0.6.2`」这条已自然失效（不再是待办）。

> **评审方法学的一条硬教训（供下一轮复用）**：本轮「加门」的产出质量与**门的骨架**高度正相关（纯函数 / 门序 / 拒态零写入 / 写面唯一 —— 四条都做对的模块零 major），
> 而与**判据面的正交维度是否被枚举**高度负相关（漏一个维度 = 一条 major）。⇒ 下一轮加门前应先列「判据涉及的全部维度」（层 / 开关 / 归属 / 模式 / 计数 / 文案），
> 再让每条维度都带一个可证伪用例，最后才写实现。

## 九、A-3 / A-6 失效判据收口（2026-11-28 · 批 `punky-r-closeout-20261127b` · lane `e4-a3a6`）

> **来源**：`A-3` / `A-6①②③` 系上游批 `punky-dep-link-repair` 的 `audit/gap-list.md`（`F-3` / `F-4` / `F-5` + AC-3 条款 4 的
> `RE_SPAWN` blocking），由本批 plan 层 `plan/a3a6-redefine.md` 重新测绘。本节是**复审/解冻时的最短入口**：
> 四项里 **3 项判「判据已失效」（关闭）**、**1 项判「仍成立」（已落修）**。
> **共同病根（一句话）**：判据以**符号名 / 行号**为锚（`RE_SPAWN`、`install-selfcheck:60`），量具更替与无关改动会让锚**静默失效**
> 而测试仍全绿。⇒ 本节口径一律改为 **锚 = 行为读数 + 可证伪对照**，不锚符号名与行号。
> **写域**：本批 `e4-a3a6` 只改 `test/**` 两文件与本台账；`lib/**` 行为零改动、`baselines/**` 零写入。

### 9.1 `A-3`（原锚 `RE_SPAWN`：量具用 shell 反查代码）· **已随量具更替解决 —— 关闭**

| 面 | 读数（2026-11-28 当场实跑，仓 HEAD `9421bdb`） |
| --- | --- |
| 符号面 | `RE_SPAWN` 全仓 **0 命中**（`lib/**`、`test/**`、`scripts/**`）⇒ 原判据本体已不存在 |
| 活体量具面 `child_process` 站点 | `scripts/dev/**` 3 个 import 站点 + 3 个调用点（`scripts/dev/baseline-capture.mjs:484`、`scripts/dev/test-chain.mjs:635`、`scripts/dev/probe-clean-import.mjs:132`），**全部** `process.execPath` + argv 形态；`scripts/audit/**` = **0** |
| 原判据针对的形态 | `shell: true` **0 处实码**（2 处命中均为**禁止性注释**：`scripts/dev/baseline-capture.mjs:468`、`scripts/dev/test-chain.mjs:75`）；`execSync` **0**；`execFileSync` **0**；shell 动词（`'grep'`/`'rg'`/`findstr`/`Select-String`/`git grep`）**0**；`git` 调用 **0** |
| 残留形态去向 | 仅存于**退役量具** `scripts/_archive/scripts-cleanup-20261116/`（`gates.mjs:104,123`、`tool-face-count.mjs:81,84` 的 `execFileSync('git', …)`），且 `_archive` **未接入任何活体链路** |

**判定依据（三条合一，缺一不可）**：① 符号消失 ∧ ② 形态在活体面零命中 ∧ ③ 残留形态已离线到 `_archive` 且未接线。

> **⚠ 不留活口（读本节者必看）**：**不要**照历史文本去找 `RE_SPAWN`、也不要「把它修回来」——
> 该符号与对应量具已被更替，仓内**无此物可改**；照文本施工只会造出第二个无主符号。

**替代覆盖（不锚符号名 ⇒ 量具改名/重排不失效）**：活体量具面禁 `shell: true` / `execSync` / `git` 调用，**三条 0 命中即绿**。

| 项 | 内容 |
| --- | --- |
| 可重跑命令 | `Get-ChildItem scripts/dev,scripts/audit -File -Filter *.mjs -Recurse \| Select-String -Pattern 'shell\s*:\s*true\|execSync\|execFileSync'` |
| 期望读数 | 仅 2 条命中且**均为注释行**（`scripts/dev/baseline-capture.mjs:468`、`scripts/dev/test-chain.mjs:75`）；实码 **0** |
| 对照组（证明命令能检出该形态，非空扫） | 同一命令对 `scripts/_archive/scripts-cleanup-20261116/tool-face-count.mjs` ⇒ 命中 `execFileSync('git', …)`（**≥1**） |
| 机检化状态 | **未落 `test/` 用例**（本批判「已解决 ⇒ 只改措辞、不硬造改动」）：替代覆盖以「0 命中读数 + 对照组」形式登记于本行。要机检化时建议落 `test/tooling-no-shell.test.js`，判据 = 上述三条 + 同款 `_archive` 对照组（禁写死命中数） |

### 9.2 `A-6①`（`tautologies` 是否已去基线依赖）· **已被 `A-2` 覆盖 —— 关闭**

| 项 | 内容（行号 2026-11-28 当场复核，非引台账旧值） |
| --- | --- |
| 覆盖用例 | `test/baseline-run-freshness.test.js:872`「B-8 旧量纲禁入」 |
| 扫描实现 | 同文件 `:877` `FORBIDDEN_OLD_KEYS.filter((key) => raw.includes('"' + key + '"'))`（**带引号**搜索：裸搜 `lines` 会命中值 `"baselines"` 造成假红，`:876` 注释已写明） |
| 键表 | 同文件 `:125-133`（7 键：`asserts`/`tautologies`/`blankLines`/`lines`/`metricSemantics`/`totals`/`durMs`；`tautologies` 在 `:127`） |
| 被测文件 | `baselines/run-baseline.json`（旧基线 `baselines/test-baseline.json` 已按 Q-B 删除且**禁复活**） |

**判定**：`tautologies` 既**不在**新基线内，且已被 B-8 作为**禁入键**显式守门 ⇒ 「恒真归零可被旧量纲伪造绿灯」的入口已封死，本条不再单独立判据。

| 项 | 内容 |
| --- | --- |
| 可重跑命令 | `node -e "const k=['asserts','tautologies','blankLines','lines','metricSemantics','totals','durMs'];const r=require('fs').readFileSync('baselines/run-baseline.json','utf8');console.log(k.filter(x=>r.includes('"'+x+'"')))"` |
| 期望读数 | `[]`（真基线零旧量纲键） |
| 对照组 | 同命令把源串换成 `'{"a":{"tautologies":0}}'` ⇒ `["tautologies"]`（**必红**，证明检测器有牙而非恒绿） |

### 9.3 `A-6②`（`install-selfcheck` 恒真断言）· **已不存在 + 残余缺口已修 —— 关闭**

| 面 | 读数（2026-11-28 当场实跑） |
| --- | --- |
| 锚点（符号/文本，不记行号） | 文件内 `function snapshotTree(root)` 的函数体含 `for (const e of fs.readdirSync(dir, { withFileTypes: true })) {` 循环，且循环体内有目录递归 `walk(p)` 与文件收集 `out.push([p, sha(fs.readFileSync(p))])` ⇒ 它是**只读快照函数**、**与恒真断言无关**；台账原记的「`:60` 恒真」**按行号已不可核**（行号随任何无关改动漂移，禁按行号去核） |
| 全文规模 | **不记绝对行数**（行数随任何无关改动漂移，需要时用探针现算）；`node:test` 用例 4 条：`I-6(a)`、`I-6(b)`、`I-6(c)`、`I-6(d)` |
| 恒真形态扫描 | 7 条形态正则（`assert.ok(true)` / `assert.equal(true,true)` / `assert.equal(1,1)` / `deepEqual([],[])` / `.length>=0` / `assert.equal(assert.*)` / `assert.ok(x===x)`）⇒ **0 命中** |
| 历史佐证 | 文件内含注释 `// 已删断言（D 夹具自证）…`（原文 `assert.ok(gaps.length > 0, …`）⇒ 该文件确曾有过自证型断言，已按 D 夹具自证口径删除 |

**判定：已不存在**（不是「漂移到别处仍在」，是确实无恒真形态；且**不要**按行号去核 —— 行号已漂）。

**残余缺口（本轮新发现并已修，补一句它的形态）**：`I-6(a)` 的守卫面下限原先**只判并集** `files > 0`
（`realHomeSnapshot` 把 `.agents/skills/**` 与 `.dsh/.agent-presets/punky-preset/**` 合并后只留一个总数）。
实测两面极不对称 —— **skills 面 13554 件 / preset 面仅 5 件**（并集 13559）⇒ **preset 面整体消失时并集仍 ≫ 0，守卫照样绿**，
即「单面缺失」在并集下限下静默。这与 A-6③ 是同一病根（下限颗粒度不够 ⇒ 空面被总量掩盖）。

| 项 | 内容 |
| --- | --- |
| 修法落点 | `test/install-selfcheck.test.js`：`realHomeSnapshot()` 的返回体新增 `faces:{skills,preset}` 字段（函数体内逐面取 `skills.files` / `preset.files`）；新增纯函数 `faceFloorViolations(faces, files)`（每面 `>0` + 总数 `>0`，返**违例名集**）；`I-6(a)` 用例改为逐面判（用例体内先 `realHomeSnapshot()` 再 `faceFloorViolations(before.faces, before.files)`）。**锚点一律按符号/函数名核，不记行号**（行号随任何无关改动漂移） |
| 期望读数 | 真仓 `faces={"skills":13554,"preset":5}` ⇒ 违例 `[]`（GREEN，`node --test test/install-selfcheck.test.js` 4/4 pass） |
| 对照组（空面 ⇒ 必红） | 从落地文件**抽取同一实现**跑三类夹具：仅 skills 面在场 ⇒ 旧并集判据 `GREEN` / 新逐面判据 `RED ["FACE_EMPTY:preset"]`；两面皆缺 ⇒ `RED ["FACE_EMPTY:skills","FACE_EMPTY:preset","SCAN_FLOOR:0"]`；两面在场 ⇒ `GREEN` |
| 口径 | 结构性下限（每面 `>0`），**不写死件数**（`13554` 只作对照读数出现，不作断言阈值） |

### 9.4 `A-6③`（comfyui 两条守卫的「断言空集」）· 判据**仍成立**，**已落修 —— 关闭**

| 项 | 内容 |
| --- | --- |
| 病根 | `A2-2`（零模块引用）与 `A2-3`（`files` 不含 docs）的断言对象都是**空数组** ⇒ 扫描根缺失/为空、`files:[]` 时同样通过：「检查没跑」与「检查通过」不可区分 |
| 修法落点 | `test/integration-comfyui-glue.test.js`：`unreachableRoots`（根可达性，逐根点名，删掉原 `if (!fs.existsSync(abs)) continue;`）+ `scanForToken` + `scanFloorViolations`（每根 `>0` + 总数 `>0`）+ `filesLowerBoundViolations`（`FILES_EMPTY` / `FILES_VIRTUAL` / `DOCS_IN_FILES:<rel>`）+ 两组检测器正控 |
| 真仓读数 | `node --test test/integration-comfyui-glue.test.js` ⇒ 2/2 pass（`offenders=[]`）。扫描面：p1 采集时 `perRoot={lib:212,test:311,scripts:63}`、`scanned=586`；本 lane 落盘时 **`scanned=590`（test 315）** —— 差额 = 并行 lane 新增的 4 个 `test/*.test.js`。**判据只用结构性下限，不写死总数，故该漂移不影响判定**（这是刻意设计，勿在后续把它改成固定总数） |
| 对照组（空扫根 ⇒ 必红） | 同一测试文件 + `package.json` 复制到 `%TEMP%` 空根（三根缺失）⇒ **新判据 RED**（`扫描根必须可达（逐根点名，禁静默跳过）：lib,scripts`）；**同夹具跑 HEAD 版旧文件 ⇒ GREEN（2 pass）** ⇒ 缺陷已复现、修法有牙 |
| 口径 | 只判**结构性**下限（每根 `>0` + 总数 `>0`），**刻意不设** `scanned>=586` 类固定总数：合法重构会移动文件，固定总数会假红 |

## 十、2026-12-02 审计批承接（`punky-sdflow-audit-20261202` 的 `MU-5`）

> **来源**：`punky-sdflow-audit-20261202` 的 `audit/gap-list.md` 的 `MU-5` —— 上游记「某债务号无归属、零台账承接」。
> **实测更正（本批 `e1-docs` lane，@`e799098` 当场复核）**：该号在全仓有 **2 处**命中，均在 `reports/engine-known-issues-20261107.md`（`:18` 与 `:32`）；但**两处都是该件的分段局部编号**（该件 §二 `FU-1..FU-9`、§三 `FU-1..FU-5` **各自从 1 起**）⇒ 与本题的「`cmd /c` 前缀与 `git clean -f` 可绕 `L3-W01`」**互不相干**。
> ⇒ 真缺口不是「零命中」，而是「**编号空间冲突且本项无承接**」。故本节按**唯一化编号**登记，**不复用裸号** —— 否则等于在这份总账里造出第 3 个同名号。
> **本行刻意不复写该裸号字面**（写了就又是一处同形命中）：查法 = `Select-String reports/engine-known-issues-20261107.md -Pattern '^\| FU-'`。

| 编号 | 内容 | 状态 |
| --- | --- | --- |
| `AUDIT-FU-3` | 写动作门 `L3-W01` 可被绕过：`cmd /c <写命令>` 前缀与 `git clean -f` 均能执行写动作而不触发该门（门只识别直白的重定向与写动词 cmdlet）。**唯一化说明**：与 `reports/engine-known-issues-20261107.md` 的两个分段局部号（`:18` 的 `--mutate` 退出码、`:32` 的旧注释删除）**不同源 —— 勿合并、勿互引** | **未闭合 / 待立项** |

> **判据（可重跑，本批实测）**：`Select-String openspec/ledgers/tech-debt-ledger-20261021.md -Pattern 'L3-W01'` ⇒ **≥1**（2026-12-06 前该路径写作 `reports/`，迁址后已改）；该命中行含 `cmd /c` 或 `git clean` ⇒ **≥1**；本件内**非** `AUDIT-FU-3` 前缀的同形裸号命中 ⇒ **0**。
> **处置前提**：修的是门自身的识别面（守卫侧「写动作」判定口径，含 `cmd /c` 前缀与 `git clean -f` 两个绕法），属**独立小批**；本批只登记，**不改门**。
> **不做的事**：① 不把本项并进任何判据精简批；② 不以「批量登记」代替修门（同 §五 的纪律提醒：计划外缺陷须先给「危害 × 概率」再由用户裁决）。

## 十一、批 `punky-handoff-hardening-20261204` 的 followup 与留档（2026-12-04）

> **来源**：本批 `audit/accept.md` 的 gap 清单（7 条，`blocking` = 0），另有 2 条本批产出的操作/留档项。
> **编号纪律**：一律用 `HH-` 前缀。沿用 §十 的教训 —— 总账内**不复用裸号**（§七 有 `F3..F9`、§八 有 `R-1..R-10`、§十 有 `AUDIT-FU-3`，两份 `engine-known-issues` 又各有分段局部 `FU-*`）。
> **读数口径（重要）**：本批的绿读数取自提交 **`f8053ac`** 时点 —— 当时 `npm test` 为 **6 段**（含 `check-skill-frontmatter`），读数 `tests 2591 / pass 2586 / fail 0 / skipped 1 / todo 4`、`evidence-guard` GREEN。其后并行会话把段表改为 **5 段**（去 `check-skill-frontmatter`）并删了两个团队夹具用例 ⇒ **不得把上述读数直接搬到当前 HEAD**，需要时按当时段表复跑。

| 编号 | 内容 | 状态 / 复跑判据 |
| --- | --- | --- |
| `HH-FU-1` | 本批通过条件：提交后 `git status --porcelain lib/` 为空 ⇒ `npm test` 的 `fail=0`（销 `AC-X-4` 的 RESIDUAL-RED） | **已闭合**（`f8053ac` 后实测 `fail 0`、`evidence-guard` GREEN）。复跑：`git status --porcelain lib/` ⇒ 无输出，再跑 `npm test` |
| `HH-FU-2` | 审计窗口内 HEAD 由 `f437060` 位移到 `1077ded`（并发 `skills/video-team/**` 提交）；已核零影响 | 环境事实，不闭合。复跑：`git diff --name-only 70b12b6..HEAD -- lib test baselines` ⇒ 无输出 |
| `HH-FU-3` | 本批 `plan/spec.md` 首部记的基线 HEAD `70b12b6` 已过期（后续提交推进了 HEAD） | 文档陈旧；下次触碰该文件时改成「HEAD 由命令现取」的写法，不写死 |
| `HH-FU-4` | spec 的判据公式 `pass + skipped === tests` **恒不成立**（实测 `2586+1 ≠ 2591`，差额 = `todo:4`） | 公式缺陷（本批 AC-X-4 的判据已按实测三拆处理）。修法：改成 `pass + fail + skipped + cancelled + todo === tests` |
| `HH-FU-5` | `GATE_HANDOFF_ASSERTION_UNVERIFIABLE` 的 `reason` 比既有四档多一档 `claim-missing`，未在码表注释里单列 | 文档面；下次触碰 `handoff-assert-guard.js` 的 `REASON` 时补一行 |
| `HH-FU-6` | `audit/gap-list.*` 同时是「验收 corpus」与「gap 容器」⇒ `AC-D-4` 的端到端判据有隐含前提（两批夹具必须无 blocking 条目以外的差异） | 语义已明（audit 报告已记）；若将来给 gap-list 加门禁，须先拆这两个用途 |
| `HH-FU-7` | 对象断言（`{claim, verify}`）在真实工具面需**宿主重新注册工具**（新会话）才生效；当前证据为 engine-scope（单测端到端，真源保留对象） | 部署顺序约束。判据：新会话里 `handoff_submit` 传对象断言 ⇒ 不再报 `assertions[0] must be a string` |
| `HH-B-1` | 批级交接拓扑视图（一次看全批 from→to / submitted|pending / 产物在场 / 断言条数） | **用户裁决 2026-12-04：「交接视图的功能增量有限，先留档再议」** ⇒ 不排期。原评估见 `D:\蟛蜞小记\评估_任务状态机与交接管道_20261204.md` §4-B |
| `HH-OPS-1` | **`acceptance-cover:` 接住行必须行首、一条一行**。同行用 `·` 分隔必被 `GATE_ACCEPTANCE_UNCOVERED` 拒（本批 Leader 连拒两次才改对） | 按用户裁决**只登台账、不改纪律面**（`discipline.md §0k` 未动）。复跑：结算 note 里 `acceptance-cover: <subtaskId> -> …` 逐条成行 ⇒ 门通过 |

## 十二、Q-1 三条安全缺陷「只留档不修」＋ 批 A 改动去向（2026-12-05 · 批 `punky-audit-fixes-a-20261205` · lane `e4-ledger`）

> **来源**：审核批 `punky-fullrepo-audit-20261205` 的 `audit/code-review-report.md`（107 条 finding → 去重 96 议题）与 `audit/gap-list.md`（`blocking 4 / followup 8`）。两件实体路径在 `~/.dsh/punky-preset/sessions/<sid>/artifacts/punky-fullrepo-audit-20261205/audit/` 下（E 类锚，本仓不可核）。
> **用户裁决原文（逐字，禁转述）**：对 Q-1（三条安全缺陷：路径穿越 / 锁 token 外泄 / 请求体无界）——「**全部只留档不修**」（2026-12-05）。
> **读数时点**：本节所有行号为改前读物 @`ca61bde`（本批基线 HEAD）；改动落地后以**锚文本**为准，不以行号为准（承本件头部时效声明）。
> **编号纪律**：本节新增 `QSEC-` 前缀。总账内既有编号空间 = §七 `F3..F9`、§八 `R-1..R-10`、§十 `AUDIT-FU-3`、§十一 `HH-FU-1..7` / `HH-B-1` / `HH-OPS-1`；`QSEC-` 与前四族**零交集**（冲突核读数见本节「判据」）。

### 12.1 `QSEC-1..3`：已知风险、**主动不修**（承 Q-1 裁决）

**性质声明（禁被读成「已缓解」）**：三条缺陷的**功能面与可利用性仍然存在**，本批**一行代码都没改**（判据：`git -C D:\dsh\Punky-multi-agent-engine diff -- packages/dsh-punky-swarm/lib/panel/api.js packages/dsh-punky-swarm/lib/lock.js` ⇒ **空**，实测 `diff-exit=0`）。「留档」≠「已处置」；任何下游批不得据本节推断缺陷已消失，也不得把本节当作「已评估、故可忽略」的凭据。

| 编号 | 缺陷 | 锚点（`file:line`） | 一句后果 | 审核 finding |
| --- | --- | --- | --- | --- |
| `QSEC-1` | 面板 HTTP 路由把 URL 查询串的 `session` **不经 id 校验**直接 `join` 成文件路径 | `lib/panel/api.js:177`（`mailbox.readUnacked(join(root,'sessions',session,'mailbox',batchId), b)`）、`:191`（`const locksDir = join(root, 'sessions', session, '.locks')`） | `?session=../../escaped` 使 `join` 归一化到引擎根**之外** ⇒ 一个只读端点即可越根读任意目录的 mailbox / lock 内容，而仓内现成的 `SAFE_ID` 校验器被完全绕开 | `e3-F01`（高 · CR-10） |
| `QSEC-2` | `/locks` 把锁文件 JSON **整体展开**进 HTTP 响应，而 `token` 是锁释放的唯一凭据 | `lib/panel/api.js:193`（`...JSON.parse(readFileSync(join(locksDir, f), 'utf8'))`）、`lib/lock.js:134`（`JSON.stringify({ token, ts, pid, fence: 1 })` 明文落盘）、`lib/lock.js:300`（`if (cur.token !== token) return … 'token-mismatch'`） | 本机任意 HTTP 客户端读到全部锁凭据 ⇒ 可伪造 `release` / 接管他批锁，跨会话隔离形同虚设 | `e3-F03`（中 · CR-07） |
| `QSEC-3` | `/config` 读请求体**无字节上限**（字符串无限累加），而同包 MCP 面有硬上限 | `lib/panel/api.js:381`（`req.on('data', (chunk) => { data += chunk; });`）对照 `lib/panel/mcp/data-plane-server.js:92`（`const MAX_BODY_BYTES = 1 << 20; // 1 MiB`） | 超大 body 可把宿主进程内存打满 ⇒ 本机任意进程或失控前端可低成本触发宿主 OOM | `e3-F02`（中 · CR-BE-02） |

> **别名对照（防张冠李戴）**：本批任务包把同三条记作 `G-1`（路径穿越）/ `G-3`（锁 token 外泄）/ `G-2`（请求体无界）。审核产物侧**无 `G-` 编号**（`exec/e3-panel.md` 的 id 段只有 `e3-F01..F22`），权威 ID 为上表末列，引用时一律以 `e3-F*` 为准。

**「可利用性仍在」的三条实测读数（本 lane 亲跑，非转抄）**

| 缺陷 | 命令（`cwd` = 包根） | 实测读数 |
| --- | --- | --- |
| `QSEC-1` | `node -e "const {join}=require('node:path');console.log(join('C:\\root\\sessions','../../escaped','mailbox','b1'))"` | `C:\escaped\mailbox\b1` —— 逃出 `C:\root\` 两层 |
| `QSEC-2` | `(Select-String -Path lib\panel\api.js -Pattern 'isTrustedConfigRequest\(').Count` | `1` —— 护栏只覆盖 11 条路由中的 `/config` 一条，`/locks`(`:186`) 及其余 10 条 0 处 |
| `QSEC-3` | `(Select-String -Path lib\panel\mcp\data-plane-server.js -Pattern 'MAX_BODY_BYTES').Count`；对照 `(Select-String -Path lib\panel\api.js -Pattern 'MAX_BODY\|size >\|byteLength').Count` | `2`；对照 `0` —— 同一发布包内两档读体实现并存，缺口只在 `api.js` |

**不做的事（显式，禁静默）**：① 不给 `QSEC-1` 的两处 `join` 补 `assertSafeId` / `isSafeId`；② 不在 `/locks` 响应里摘除 `token` 字段、也不给该路由补 `isTrustedConfigRequest` 护栏；③ 不给 `readJsonBody` 加 `MAX_BODY_BYTES` 上限与超限 `req.destroy()`。三条同属「面板只监听 loopback」这一前提下的残留风险，用户 2026-12-05 裁定**知情接受**；要动须另立批并重走裁决（禁在本件里「顺手修一半」）。

### 12.2 审核 finding → 实施去向（批 A 四项改动，逐行可核）

> **口径**：本表登记的是**去向**（`plan/spec.md` §4.8 改动面白名单所定落点）＋ 可核锚点，**不代述各 lane 的落地结论** —— 执行面读数在各自产物（`exec/e1-merge.md` / `exec/e2-docs.md` / `exec/e3-smoke.md`）与其验收项（`AC-2..AC-11`）里。本表只回答一个问题：「审核报的这条去哪了」。
> **「四项改动」的计数口径**：spec 概述按「Q-2 / Q-3（三子项合一项）/ Q-6」称四项，故下表 Q-3a / Q-3b / Q-3c 三行合起来算一项。

| 审核 finding | 议题（一句实质） | 本批去向（落点 `file:line`） | 产物锚点 |
| --- | --- | --- | --- |
| `e2-F11` ＋ `e5-F01`（合并 1 条） | **Q-2 · MERGE_HEAD 毒化**：`doMerge` 冲突返回时不在途 merge 不结束，`exit 128` 与真冲突 `exit 1` 同归 `conflict:true`，且 `--diff-filter=U` 把**前一 lane** 的冲突清单当本 lane 的返回 | `lib/tools/lane-worktree-ops.js:342-372`（`doMerge` 内四步：Y-1 `rev-parse -q --verify MERGE_HEAD` 检测 / Y-2 `merge --abort` 清理（失败回落 `reset --merge`，皆失败 fail-closed）/ Y-3 冲突判定收敛为「未合并清单非空」/ Y-4 两处注释改写）＋**新增** `test/worktree-merge-stale-mergehead.test.js` | `exec/e1-merge.md`；验收 `AC-2` / `AC-3` / `AC-4` / `AC-5` |
| `e1-F04` ＋ `e6-F04`（合并 1 条） | **Q-3a · 幽灵护栏①**：`scripts/check-vocab-counts.mjs` 已于 2026-12-01 退役归档（批 `punky-slim-retire-20261201` · 裁决 P-09），六处活注释仍把它当在役机检 | 六处注释：`lib/state/gates/acceptance-coverage.js:448-450`、`lib/state/gates/owns.js:52-54`、`lib/state/gates/settle-output.js:92-94`、`lib/state/vocabulary.js:206`、`lib/tools/handoff-assert-guard.js:60-63`、`lib/wave-plan.js:1241`（逐处给「退役事实 / 当前面无守护 / 为何仍要求字面量」三件事） | `exec/e2-docs.md`；验收 `AC-6` |
| `e9-F02` | **Q-3b · 幽灵护栏②**：`test/retired-codes-lock.test.js` 已于 `688aa51` 删除，`discipline.md` 9 行仍把它当「权威码表 + 防回生」 | `presets/punky-preset/references/discipline.md:90 / :141 / :509 / :535 / :1208 / :1229 / :1230 / :1235 / :1236` ＋ `skills/software-team/references/engineering/spec-contract.md:139` ＋ `test/capabilities-contract.test.js:37`（共 11 处，逐处「撤声称」或「改指 `git show 688aa51~1:…`」二选一；**禁**替换成同样不存在的 `retired-locks.test.js`） | `exec/e2-docs.md`；验收 `AC-7` |
| `e9-F01` | **Q-3c · 幽灵护栏③**：`discipline.md:618` 称「下游自动派发（入边齐即派）早已落地」，代码侧只有只读候选 + 唤醒 Leader，且明令禁自行派发 | `presets/punky-preset/references/discipline.md:618` 后半句改为含三要素的准确表述：只读候选（`lib/index.js:975-978`）＋`lib/**` 内 `autoDispatch` 零命中＋派发权仍在 Leader 单点 | `exec/e2-docs.md`；验收 `AC-8` |
| **无对应审核 finding** —— 审核批原判「`host-smoke.mjs` 的 7 项 SDK 依赖探针是假需求」已被该批自身**推翻**（`audit/code-review-report.md` §假需求清单「三条已推翻的原判」，实测成因是**环境未装依赖**而非探针无意义） | **Q-6 · host-smoke 删除**：`scripts/smoke/` 6 件宿主级冒烟（**实测 1753 行**：`host-smoke.mjs` 439 / `isolate.preload.mjs` 114 / `lib/checks-k.mjs` 229 / `lib/checks-s.mjs` 300 / `lib/checks-x.mjs` 270 / `lib/support.mjs` 401）经**用户裁决**「删掉，没有存在必要」而删 —— 去向由用户裁定，**不是**由审核 finding 驱动 | 删 `scripts/smoke/` 整目录 ＋ `package.json:39`（`"smoke:host": "node scripts/smoke/host-smoke.mjs"`）；连带面：`test/judging-toolcount.test.js`（段二 4 条：删 `CHECKS_K`、删三条 `ANCHORS`、整例删 `j1-3`、`j1-4` 镜像目标改指在役件）、`scripts/audit/fragility-registry.json:17-18` / `:121-122`、`scripts/audit/fragility.mjs:1304` / `:1359`、6 行 docs（`criteria-ledger.md:66`、`maintenance-plan-20261116.md:19` / `:93`、`quality-remediation-plan-20261116.md:74` / `:99`、`test-spec-compliance.md:55`）、`scripts/README.md:48` / `:137-150` / `:337` | `exec/e3-smoke.md`；验收 `AC-9` / `AC-10` / `AC-11` |
| `e3-F01` ＋ `e3-F02` ＋ `e3-F03` | **Q-1 · 三条安全缺陷**（路径穿越 / 锁 token 外泄 / 请求体无界） | **只留档不修** ⇒ 本件 §12.1 的 `QSEC-1..3`；`lib/panel/api.js` 与 `lib/lock.js` **零改动**（`AC-12` 判据：`git diff` 空） | `exec/e4-ledger.md`；验收 `AC-12` / `AC-14` |

**行数口径校正（勿当缺口）**：`scripts/smoke/` 本 lane 实测 **6 件 / 1753 行**；`docs/quality-remediation-plan-20261116.md:74` 的 `1646` 为旧读数，spec `C-2` 第 4 条已定「只标口径差、不回溯修正」。

### 12.3 审核批 4 条 `blocking` 的去向（补答「每个 blocking 去哪了」）

> 审核批的 4 条 `blocking` **全部落在该批自身的产物合规面**，无一条影响其已采纳 finding 的实质结论（`audit/gap-list.md` §汇总）。本批不改审核批产物（不在 §4.8 白名单），故逐条登记去向与现状。

| blocking | 一句实质 | 现状 / 去向 |
| --- | --- | --- |
| `B1` | `e7-history` 的 5 条 finding 无 `- id:` 字段，`类别` 填占位 `CR-NN` ⇒ 该批 `AC-5` 的 id 规范与唯一性无法判定 | 审核批已用 `H-1..H-5` **人工消歧**并采纳其实质（`audit/code-review-report.md` §特殊事项④）；**根因未修**（该产物文件不在任何已批准批的白名单内）⇒ 下游凡按 `^(e[1-9]\|a1)-F\d{2}$` 聚合会**静默漏掉整路历史镜**。未排期，留档待裁剪 |
| `B2` | `e4-core` 与 `e4b-libroot` 的 finding ID 空间交叉冲突（两者均用 `e4-F01..F09`，语义无交集） | 审核批已用限定 ID `e4-core-F01` / `e4b-F01` **全量消歧**；`e4b-libroot` 的前缀未改（改审核批产物不属任何已批准批）⇒ 引用裸 `e4-F01` 仍会取到错条目。未排期 |
| `B3` | `e8` ① 表 2 行 `keep` 判错（`unionRoleVocabulary` / `registerCorePorts` 实测零活消费方） | 审核批已**改判 `likely-dead`**（死代码三态由 `97/5/0` 修正为 `95/7/0`）；其「先降 `export` 再评估删符号」的**动作**属 **Q-5（批 B）**，见 §12.4 |
| `B4` | `e8` ① 表 2 行把**散文**当「机读锚」豁免消费面 ⇒ 取证不实（结论存续、理由须改） | 建议动作是「撤声称」改那 2 行备注（`presets/punky-preset/references/discipline.md:754` / `:76` 为被误当机读锚的散文）；改动对象是审核批产物 `exec/e8-dead.md`，不在本批白名单内。未排期 |

### 12.4 未纳入本批的两条待办去向（批 B / 批 C）

| 编号 | 一句实质 | 去向与锚点 |
| --- | --- | --- |
| **Q-5**（`95` 处 `export` 处置） | 死代码清单 `keep` 95 行里，**96 条**的备注写「导出面零外部消费者 ⇒ 可降 `export`（非删符号）」，但「建议动作」列全填 `观察` ⇒ 可执行建议退化为「什么都不做」 | **属批 B，本批不动**（spec `C-3` 第 3 条明确禁令）。锚：`audit/code-review-report.md` §死代码清单（`keep` 95 / `likely-dead` 7 / `provably-dead` 0）＋ `audit/gap-list.md` 的 `FU-3`（96 条动作填错的实测分布）＋ `exec/e8-dead.md:243`（表头对「`删除` = 降 `export`」的自述口径）。**未排期** |
| **Q-4**（三条路由接线） | 三条路由/投影「有承载无消费」：治理装配态路由仅 test 读、`/tools`+`/agents` 仅 test 读、`/batch` 的 `aipSession` 投影 GUI 零命中 | **属批 C，本批不动**（spec `C-3` 第 2 条明确禁令）。对应审核 finding 按「三条 + 路由 + 接线」三词唯一匹配为 `e3-F08` / `e3-F09` / `e3-F10`（`audit/code-review-report.md` §中严重度代表条目）。**未排期** |

### 12.5 元事实留档：**删除操作未闭合**（退役码锁双缺席案）

> 本批做 Q-3b 时发现的一条**方法学**事实（非缺陷、非本批改动面），登记为「删除提交不可只凭其 commit message 相信」的标本。

**事实链（四个读数，逐条可复跑）**

| # | 事实 | 命令（`cwd` = 仓根 / 包根，标注见列） | 实测读数 |
| --- | --- | --- | --- |
| 1 | 前者已删，且同批新建了「继任者」 | `git -C <仓根> show --stat 688aa51 -- packages/dsh-punky-swarm/test/`（`688aa51` = `refactor(slim): 瘦身执行批 — 发布面 -6.15% + lib -86 行 + 断言 -56 条`，2026-12-01） | `test/retired-codes-lock.test.js \| 115 -----` **＋同批** `test/retired-locks.test.js \| 518 +++` |
| 2 | **继任者也已删** | `git -C <仓根> show --stat 8b49a06 -- packages/dsh-punky-swarm/test/`（`8b49a06` = `chore(retire-tests): 删除两件 absence 锁测试及其连带引用`，2026-12-03） | `test/retired-locks.test.js \| 624 ----`、`test/hygiene-comment-literals.test.js \| 130 ----` |
| 3 | **双缺席**（两个文件名都不在册、不在盘） | 包根：`git -C <仓根> ls-files packages/dsh-punky-swarm/test/ \| Select-String 'retire'`；`Test-Path test\retired-codes-lock.test.js`；`Test-Path test\retired-locks.test.js` | **空（0 行）**；`False`；`False` |
| 4 | 删除提交自称已清连带，**实际漏 9 行** | 仓根（**锚在基线提交 `HEAD` 上，故不受后续批改动干扰、可复跑**）：`git -C <仓根> grep -n 'retired-codes-lock' HEAD -- packages/dsh-punky-swarm` | **14 处** = `discipline.md` **9 行**（`:90 :141 :509 :535 :1208 :1229 :1230 :1235 :1236`）＋`skills/software-team/references/engineering/spec-contract.md:139`＋`test/capabilities-contract.test.js:37`＋`test/gate-assertion-r32.test.js:164`＋`test/gate-event-const-e2e-r34.test.js:143`＋**1 处归档件** `scripts/_archive/scripts-cleanup-20261115/pkg-hashes.mjs:43`（按归档纪律不改）。**去掉归档件 = 13 处**，与 spec §2.3 的读数一致 |

**为什么算「未闭合」而不是「已归档」**：`8b49a06` 的 commit message 写「删除两件 absence 锁测试**及其连带引用**」，但它实际清理的是 **`retired-locks` 一族**的 3 处叙述（`ts-gate-face` / `verify-mount` / `gate-flows`）与 `accept-pack2-vocabulary` 的 13 处；而 **`retired-codes-lock` 一族（13 处）一处未动** —— 后者早在**两天前**的 `688aa51` 就已删除。⇒ 一条「连带引用已清」的声称，**自身成了新的不实声称**，并直接长出本批的 Q-3b（9 行把幽灵当权威码表）。**教训（写进本节供后续批复用）**：删除类提交的「连带引用已清」**必须附可复跑的零命中读数**，不能只写在 commit message 里；否则下一个批的 worker 会把幽灵当承载。

**历史可追（这正是 Q-3b 的合法修法，非「补一个新锁」）**

| 命令 | 读数 |
| --- | --- |
| `git -C <仓根> show 688aa51~1:packages/dsh-punky-swarm/test/retired-codes-lock.test.js` | exit 0，**107 行** |
| `git -C <仓根> show 8b49a06~1:packages/dsh-punky-swarm/test/retired-locks.test.js` | exit 0，**570 行** |
| `git -C <仓根> cat-file -e 8b49a06:packages/dsh-punky-swarm/test/retired-locks.test.js` | exit **128**，`fatal: path … does not exist`（⇒ 禁指向删除提交自身，必须用 `~1` 父提交） |

**本节只留档、不再扩面**：13 处中本批改 **11 处**（见 §12.2 的 `e9-F02` 行）；余 **2 处测试注释**（`test/gate-assertion-r32.test.js:164`、`test/gate-event-const-e2e-r34.test.js:143`）按 spec `C-2` 第 1 条 **登记不修**（`followup`，同缺陷类但不在本批任务包枚举范围），保留 13−11=2 的差额登记，**不得被算作本批缺口**。

### 12.6 本节判据（可重跑，逐条给期望读数）

| 判据 | 命令（`cwd` = 包根） | 期望读数 |
| --- | --- | --- |
| 三条各有其行（**不是命中数判据**） | `Select-String -Path reports\tech-debt-ledger-20261021.md -Pattern 'QSEC-'` | 命中行**逐条对应**路径穿越 / 锁 token 外泄 / 请求体无界三条，每条带 `file:line` 与一句后果 |
| 五项各被一行承接 | `Select-String -Path reports\tech-debt-ledger-20261021.md -Pattern 'Q-1\|Q-2\|Q-3\|Q-6'` | Q-2 / Q-3a / Q-3b / Q-3c / Q-6 **各至少被一行承接**（条目约束，非条数下限） |
| `QSEC-` 无编号冲突 | **判据已于 2026-12-06 重写（原判据是死的）**：原命令 `git show HEAD:packages/dsh-punky-swarm/reports/tech-debt-ledger-20261021.md` 自提交 `4da1a4e`（"Delete packages/dsh-punky-swarm/reports directory"）起就**取不到对象**，任何人在此之后复跑都只会得 `fatal: path … does not exist`。改为**内容范围**判据（不依赖历史、不依赖行号）：<br>`$h=(Select-String -Path openspec/ledgers/tech-debt-ledger-20261021.md -Pattern '^## 十二').LineNumber; ((Get-Content openspec/ledgers/tech-debt-ledger-20261021.md -Encoding UTF8)[0..($h-2)] -join "\`n") -match 'QSEC-'` | **`False`**（§十二 之前 0 命中）⇒ `QSEC-` 属新增空间；对照：全文 `Select-String 'QSEC-'` ⇒ **12** 命中行（证明 grep 有牙）。既有族判据同法：把 `QSEC-` 换成 `HH-FU-\d+` 等即可复算。**原判据读数（供追溯，禁作现判据）**：**0** 命中 ⇒ `QSEC-` 属新增空间（本节写入前，工作树同命令亦为 0；**但该读数在 `4da1a4e~1` 快照上复算为 12**，说明原口径「已提交版本」指向的树本就不含本节之前的干净态 ⇒ 原判据不仅不可执行，其期望值也不成立）。既有族在同一已提交版本上实测：`HH-FU-\d+` 7 / `HH-B-\d+` 1 / `HH-OPS-\d+` 1 / `AUDIT-FU-\d+` 3 / `R-\d+` 17 / `SWEEP-FU-SEG-\d+` 1 / `SWEEP-DOC-[A-Z0-9]+` 4 / `F\d+-` **0**（裸 `F3..F9` 只以表格首列单元格形态在册，不带 `F` + 连字符 + 数字的连写，故与 `QSEC-` 不同形） |
| Q-1 一行未改 | `git -C <仓根> diff -- packages/dsh-punky-swarm/lib/panel/api.js packages/dsh-punky-swarm/lib/lock.js` | **空** |

---

## 十三、批 B 的改动去向 与 `B-3`「不做」的实测依据（2026-12-05 · 批 `punky-audit-fixes-b-20261205`）

### 13.1 本批三项裁决的落地去向

| 项 | 用户裁决 | 去向 |
| --- | --- | --- |
| `B-1` 导出面降级 | **先试水 20 条** | ✅ 落地 `b15d02b`（13 文件、只删 `export ` 修饰符）。候选池口径 = 名字在 lib 其它文件 / test / scripts / presets+skills / docs / 根 md 六面**零命中**；实测 `zero external-hit names 55 → 35`（被改 20 条全部退出池、未改 35 条全部留存） |
| `B-1` 余量 | 未裁 | **留 `followup`**：候选池余 **35 条**未动（口径同上，复跑命令见 13.4）。是否继续降级待裁，**不得由后续批自行推定** |
| `B-2` 字面量去重 (a) 类 | **同批带上** | ✅ 落地 `b817891`：方言名（`resume.js` / `gates/checkpoints.js` / `engine/dispatch-autoworktree.js` 三份本地副本 + 3 处裸字面量 → 单点 `lib/state/constants.js` 的 `SUBTASKS_DIALECT`）、事件类型（`lib/state/dispatch-events.js` 自写副本 → 引 `lib/state/event-types.js:35` 的 `EVT_MEMBER_DISPATCH`）、面板行 id（`surface.js` / `topic-assembly.js` 两份 + `panel/index.js` 六处裸字面量 → 新增零依赖叶子 `lib/panel/panel-id.js`） |
| `B-3` test-chain 提速 + 修并发 | 原裁「两相并行 + `evidence-guard @--concurrency=2`」；**本轮实测后改判** | ⛔ **不做**。用户 2026-12-05 复裁：**「测试时间可忽略，生产环境实跑才比较关键」**；`evidence-guard` 并发**保持 8 不动**；两相**不并行**。实测依据见 13.2 |

### 13.2 `B-3` 为何不做：实测读数（复跑命令在 13.4）

| 读数 | 值 | 结论 |
| --- | --- | --- |
| 全量链合计（Σ 段耗时） | **311,148 ms**（另一次 310,944 ms） | 此前记录的「拆相后 471-476s」在当前 checkout **复现不到** |
| `tests` 并发相 268 件 | 26,127 ms（8%） | 不是瓶颈 |
| `tests-git` 串行相 12 件 | **189,912 ms（61%）** | 瓶颈；其中 `merge-agent` 65,645 / `worktree-tools` 50,197 / `stale-mergehead` 25,762 ms 三件占 78% |
| `evidence-guard` 并发 8（现状） | 94,218 ms（30%） | 它是**第二次全量跑**（逐文件一次 spawn、每文件独立 TAP destination） |
| `evidence-guard --concurrency=16` | 92,762 ms | 8→16 **零收益**（−1.5%，噪声内）⇒ 并发度不是它的瓶颈 |
| `evidence-guard --concurrency=2`（**原裁定档**） | **188,539 ms** | **+94 s 净损失** ⇒ 原裁定的方向与实测相反 |
| 串行相 12 件 `--test-concurrency=3` × 3 次 | 73,400 / 74,410 / 73,141 ms，**3/3 全绿 0 fail** | 可省 116 s（−61%）；**本轮不做**（用户裁定测试时间可忽略），登记为「已知可行、未采纳」 |

`B-3` 不做**不等于**判据缺失：上表 7 行读数构成「不做」的可核依据，后续批若要提速，直接按 `--test-concurrency=3` 档复核隔离性即可，无需重新摸底。
四件重 git 件各自 `fs.mkdtempSync(os.tmpdir(), 唯一前缀)` 建独立临时仓（`test/merge-agent.test.js:65`、`test/worktree-tools.test.js:65`、`test/worktree-merge-stale-mergehead.test.js:63`、`test/worktree-merge-fail-escapes.test.js:43`）⇒ 串行化是资源压力缓解，**不是正确性要求** —— 这是 `--test-concurrency=3` 可行的主因。

### 13.3 `evidence-guard` 瞬时红的现状（**登记，不修**）

现象：`provider-facade-guard.test.js` 偶发「incomplete 完成事件」（该件单独跑绿）。
用户 2026-12-05 裁：**并发保持 8、不加有界重跑**。⇒ 属 **known-flake**，红时人工复跑单件核验，**禁**据此改动门禁语义（该门的存在意义正是堵「早退被读成 pass」的假绿，降并发只是概率缓解且实测 +94s）。

### 13.4 本节判据（可重跑，逐条给期望读数）

| 判据 | 命令（`cwd` = 包根 `packages/dsh-punky-swarm`） | 期望读数 |
| --- | --- | --- |
| 导出面候选池余量 | 复跑本轮扫描脚本（`lib/**/*.js` 导出名 × 六面零命中；脚本本体属临时探针，**不入仓**） | `zero external-hit names: 35`（批量降级前为 55） |
| 资产比例重锚 | `node scripts/asset-ratio.mjs --json` | `production 203 / 41221`、`tests 305 / 77515`、`scripts 23 / 10873`、比值 **2.144**、生产占比 **31.8%** |
| 全量链分段耗时 | `node scripts/dev/test-chain.mjs --segments=tests,scripts/evidence-guard.mjs,scripts/check-memory-caliber.mjs,scripts/check-memory-caliber.mjs@--selftest,scripts/check-provider-caps.mjs` | `READOUT` 行给出各段 `durMs`；`tests-git` 约 190s、`evidence-guard` 约 94s |
| `evidence-guard` 并发对照 | `node scripts/evidence-guard.mjs --json --concurrency=2` 与 `--concurrency=16` | 前者约 **188s**、后者约 **93s**（⇒ 降并发是净损失、升并发无收益） |
| 两相并行**未**落地 | `git -C <仓根> log --oneline -3 -- packages/dsh-punky-swarm/scripts/dev/test-chain.mjs` | 最近一次改动仍是 `05d21ac`（拆相），**无**并行启动提交 |

---

## 十四、生产侧性能热点（2026-12-05 首次实测登记 · 用户裁「暂不优化，推进批 C」）

> 本节是**读数留档**，不是缺陷认定：两个条目都经真实落盘状态实测。后续批若要动生产性能，直接从这里的读数起步，不必重新摸底。

### 14.1 `PB-1`：成员回报路径全量解析所有批次（实测 ~414 ms/次）

| 项 | 内容 |
| --- | --- |
| 链路 | `swarm_report` / `swarm_cc` → `lib/tools/swarm-comms.js:47` → `lib/engine/dispatch-bind.js:95` `laneBindingOf` → `lib/state/dispatch-events.js:122` `firstBatchBindingOfSession` |
| 行为 | 该查找的入参只有 worker 会话 id（不含所属批次）⇒ 实现必须**枚举全部批次**，对每个批次做一次完整 `JSON.parse` 后逐事件比对 |
| 实测（真实落盘 427 批 / 33.7 MB / 79 会话） | `listAllBatches()` **27 ms**；逐批 `readBatch()` × 427 **382 ms**；`firstBatchBindingOfSession()` 未命中（最坏）**414 ms**；文本预筛替代（先 `includes` 再 parse，miss）**190 ms**（仅 2.1×，读盘本身即大头） |
| 为何不是「零引用假需求」 | 三个真实调用点：`lib/engine/auto-settle.js:232`（结算路径）、`lib/engine/dispatch-bind.js:71`、`lib/tools/swarm-comms.js:47`（每次成员回报） |
| 已核实的修法方向（**未实施**） | ① 扫描顺序：`store.recentBatches()` 已存在，绑定几乎必在近期批次 ⇒ 先扫近期、未命中再回落全扫（语义完全不变、无新增状态）；② 或落持久绑定索引（dispatch 时写、miss 回落），跨进程也快但有新状态与 GC 面 |
| 关键前提（便于判断可行性） | `createStore` 全仓**只有一处**调用（`lib/index.js:237`）⇒ store 是长生命周期单例，进程内 memo 天然可持久 |

### 14.2 `PB-2`：批次只增不减（存储无时间窗）

| 项 | 内容 |
| --- | --- |
| 现状读数 | 79 个会话 / **427 个批次文件** / **33.7 MB**（最大单件 388,815 B）；`lib/state/store.js#listAllBatches` 无时间窗、无归档策略 |
| 后果 | `PB-1` 的成本随生命周期**线性无上界**增长（今天 414 ms，批次翻倍即 ~800 ms） |
| 用户裁决 | 2026-12-05：**「另记议题，本轮不动」**（属「存储无限增长 / 归档策略」类，与性能修复不同层） |
| 登记要求 | 后续若开归档/清理议题，须满足：① 不破坏 `laneBindingOf` 的全扫回落路径（陈旧批次缺失会让历史绑定永久不可查）；② 归档须可逆（保留 `artifacts/` 与事件可读性）；③ 判据不得写「批次总数 ≤ N」这类数量断言 |

### 14.3 本节判据（可重跑）

| 判据 | 命令（`cwd` 任意） | 期望读数 |
| --- | --- | --- |
| 落盘规模 | `find "C:/Users/Administrator/.dsh/punky-preset/sessions" -path '*/batches/*.json' -type f -printf '%s\n' \| awk '{s+=$1} END {print s/1048576" MB"}'` | 约 **33.7 MB**（批次条数用同命令 `wc -l` ⇒ 约 **427**） |
| 查找成本 | `node --input-type=module -e "const {createStore}=await import('file:///…/lib/state/store.js');const s=createStore('C:/Users/Administrator/.dsh/punky-preset');const t=Date.now();s.listAllBatches().forEach(b=>s.readBatch(b.sessionId,b.batchId));console.log(Date.now()-t,'ms')"` | 逐批全读约 **382 ms**（`listAllBatches` 单独约 **27 ms**） |
| store 生命周期 | `grep -rn 'createStore(' packages/dsh-punky-swarm/lib --include=*.js \| grep -v state/store.js` | **一处**：`lib/index.js:237` |

---

## 十五、批 C 面板接线（2026-12-05 · 批 `punky-panel-wire-c-20261205`）落地与 4 条 followup

### 15.1 核实结果：**「三条 idle 路由」的原始声称不成立**

| 声称 | 实测 | 判定 |
| --- | --- | --- |
| 三条路由「待接线」 | `lib/panel/api.js:207` `/tools`、`:224` `/agents`、`:332` `/governance/assembly` **三处均已注册**，各有条件注入（`catalog` / `agentCatalog` / `deps.governanceAssembly`） | 路由侧无缺口 |
| 「接线到面板」 | 改动前 `lib/panel/*.js` 与 `lib/client.js` 对三个 path **零命中** | 真实缺口在**浏览器端消费者** |
| `/governance/assembly` 的设计意图 | `lib/guard/index.js:107` 原文「**面板** `GET /api/dsh-punky-swarm/governance/assembly` 的唯一数据源」 | 明确为面板设计 |
| `/tools`、`/agents` 的归属 | 二者在 `if (catalog)` / `if (agentCatalog)` 内，属 `lib/aip/*` 国标互操作面（同族 `/.well-known/aip`，见 `docs/escape-hatch-policy.md:28`） | **AIP 协议面**；进人类 UI 属产品裁决（用户 2026-12-05 裁「三条都接」） |

### 15.2 落地读数（**Leader 独立复跑，不复用 worker 回执**）

| 项 | 读数 | 命令 |
| --- | --- | --- |
| 提交 | `f181a70`，6 文件 **+988 / −6** | `git show --stat f181a70` |
| 全量链（提交后） | **GREEN（exit=0）**：并发相 **269 件** 0 失败、串行相 12 件 0 失败、`evidence-guard` GREEN、三段 check 全 GREEN | `node scripts/dev/test-chain.mjs --segments=tests,scripts/evidence-guard.mjs,scripts/check-memory-caliber.mjs,scripts/check-memory-caliber.mjs@--selftest,scripts/check-provider-caps.mjs` |
| 提交前对照 | 唯一红 `AC-pack3-9b`（`lib/` 脏态判据，设计如此）；提交后该件 **pass 2 / fail 0** | 同上 + `node --test test/accept-pack3-spec-contract.test.js` |
| 工作树 | `git status --porcelain lib/` = **0 行**；仅两条外来未跟踪件 `skills/research-team/references/roles/{auditor,synthesizer}.md` | `git status --porcelain` |
| 探针入仓 | **0** 命中（`probe` / `.tap` / `.tmp`） | `git ls-files --others --exclude-standard \| grep -i 'probe\\|\.tap$\|\.tmp$'` |
| 规格件编码 | 无 BOM、**零 CRLF**、9943 字节 | `od -An -tx1 -N4 <spec>` + node 读字节 |
| 硬编码中文纪律 | 新增**非注释**行中文 19 处，**全部**在 `lib/panel/locales.js` 的 zh 文案数据行；`main.js` / `gov-config.js` / `panel-model.js` **零**命中 | `git diff 66ba951 f181a70 -- lib/panel` 逐行筛 |

### 15.3 四条 followup（**均未修，登记待裁**）

> **状态订正（2026-12-06）**：四条**全部已闭环**，下表「均未修」的标题不再成立。逐条去向（均已现场/台账复核）：
>
> | 编号 | 去向 | 依据 |
> | --- | --- | --- |
> | `PW-F01` / `PW-F03` / `PW-F02` | **用户裁「不做 / 判死关闭」**，不是待修缺陷 | `backlog-20261205.md` §二（`PW-F01` 面板非审计面；`PW-F03` UX 微缺；`PW-F02` 已不成立：`lib/panel/panel-model.js:417` 明写「两者不一致**如实分开呈现**」） |
> | `PW-F04` | **已闭合**：两条外来件已被纳入跟踪（`git ls-files` ∩ `skills/research-team/references/roles/` = 5 件，含 `auditor.md` / `synthesizer.md`），工作树 `git status --porcelain` = 0 行 | 2026-12-06 现场复跑 |
>
> 下表原文保留供追溯，**不再是待办**。

| 编号 | 内容 | 锚点 | 类型 |
| --- | --- | --- | --- |
| `PW-F01` | 装配态的 `phase`（`ok/partial/inert/disabled`）与 `configSource`（`runtime.json/static/default`）现按端点原值显示英文协议值，未中文化 | 渲染点 `lib/panel/main.js:222` | followup（译名属定性结论，须人裁口径，worker 不代拍） |
| `PW-F02` | 能力目录只渲染端点 `count`，不比对 `entries.length`；今天 `api.js:207/224` 的 `count = list().length` 恒等故无冲突，将来端点若分页/过滤则面板不会提示差异 | `lib/panel/panel-model.js:440`、`lib/panel/gov-config.js:789` | followup（不新增「读数不一致」提示，避免给恒等关系造判据） |
| `PW-F03` | 装配节只在簇视图挂载时拉一次（`useEffect(…, [])`），治理面若在**本进程内热装配**，读数须刷新页面才更新 | `lib/panel/main.js:191`；对照：治理配置页自身有 remount 轮询 `lib/panel/gov-config.js:432` 附近 | followup（手动刷新入口属产品面裁决） |
| `PW-F04` | 两条外来未跟踪文件仍在工作树，归属未定，本批**未 add / 未改 / 未删** | `packages/dsh-punky-swarm/skills/research-team/references/roles/{auditor,synthesizer}.md` | 待上级裁决（与本批无关） |

### 15.4 本节判据（可重跑）

| 判据 | 命令（`cwd` = 包根） | 期望读数 |
| --- | --- | --- |
| 面板确有消费者 | `grep -rn "governance/assembly\\\\|/tools'\\\\|/agents'" lib/panel/*.js lib/client.js` | 命中出现在 **`main.js` / `gov-config.js` / `panel-model.js` / `locales.js`**（改前为零命中） |
| 段↔bundle 一致 | `node --test test/panel-render.test.js test/client-sync.test.js` | 全 pass（T-S1 逐字节锁） |
| 资产比例 | `node scripts/asset-ratio.mjs --json` | `production 203 / 41811`、`tests 306 / 77907`、比值 **2.123**、占比 **32.0%** |

---

## 十六、8 条遗留「假需求」小项的核实结论（2026-12-05 · 批 `punky-fakereq-verify-d-20261205`）

> 完整核实报告：`artifacts/punky-fakereq-verify-d-20261205/plan/verify.md`（逐条命令 + 期望读数 + 对照组）。
> **本节只记结论与去向**；核实纪律 = 「编号可解析 ⇒ 载体 ⇒ 行」+「命令 + 期望读数 + 对照组」，核实责任归引用方。

### 16.1 结论分布（值域闭集，禁读成「都修了」）

| 状态 | 条数 | 条目与去向 |
| --- | --- | --- |
| **真缺陷** | **4** | `e1-F09`（词表两条证据锚行号都错）· `e4-F05`（`verify/blobs` 内容寻址层已退役、注释未跟）· `e4b-F05`（消费方注释指到 `core.js`，实为 `asset-tools.js`）· `e4b-F06`（`ConfigCapabilitiesInput` 全仓不存在）⇒ **本批 `7a59561` 已订正** |
| **判定错误** | **3** | `e4-F09`（verify 台账「进程内不提供读端」是代码自述的设计）· `e3-F10`（`aipSession`/`aip` 是 AIP 协议投影，缺省不附）· `e3-F11`（README:52 的「只读监控面板」是并列功能项，不是 auditlog 声称）⇒ **不改代码**，理由见 §16.2 |
| **已被批 C 闭合** | **2** | `e3-F08`、`e3-F09`（面板 UI 现已消费三端点，`f181a70`） |
| **观察，无动作** | **1** | `e9-F05`（`listCorePorts()` 测试独占；删掉会让键集合判据失去取件面，保留零运行时成本） |

### 16.2 三条「判定错误」的共同成因（**供后续审核批复用**）

这三条把**日志面 / 协议面**当成**代码面**来要求消费者：

- 日志/台账（`verify/ledger-*.jsonl`、auditlog 落盘）的消费者在**仓库之外**（人、外部工具）；代码里同时写着「进程内不提供读端」(`lib/verify/evidence.js:19`) 与职责边界（`lib/index.js:262`）⇒「仓内零读端」是**设计自述**，不是缺口；强行加仓内读端才是「为实现而实现」。
- 协议投影（`aipSession` / `aip`，`lib/panel/api.js:155`）只在装配注入 `aipFormat` 时出现、缺省不附且不改存储 ⇒ 内部零消费正是「设备/协议面」的定义特征。
  ⚠ 与它同源的 `e3-F08`/`e3-F09`（两条路由）经用户裁决「三条都接」而由批 C 落地了 UI 消费者 —— **这是产品裁决，不是缺陷修复**；记录以免后批把「接了」读成「本来是缺陷」。
- 引用张冠李戴（`e3-F11`）：`README.md:52` 是**并列功能清单**（「…本地审计日志（默认开、不外发）· 只读监控面板。」），被读成「auditlog 有监控面板」的声称。

### 16.3 残余登记（**不是缺陷，是新需求候选**）

| 编号 | 内容 | 立项前提 |
| --- | --- | --- |
| `FV-NEW-1` | 仓内确实没有 auditlog 的查看面（面板不显示任何审计日志内容） | 若产品要「面板可读审计日志」须单独立项；**禁**以「补齐假需求」名义开工 |
| `FV-NEW-2` | `sources[]` 的 `line` 只被核「正整数」，行号漂移无人拦（本批已漂移两条并订正） | 若要做机核，须先定「按符号名而非行号锚」的口径；按行文本启发式核会误判真锚 |

### 16.4 本节判据（可重跑）

| 判据 | 命令（`cwd` = 包根） | 期望读数 |
| --- | --- | --- |
| 四真缺陷已订正 | `grep -n 'function checkEntryGate' lib/state/gates/entry.js` 与 `node -e "console.log(require('./lib/state/vocabulary.json').sources.map(s=>s.line))"` | `:26`；`[26, 21]` |
| 退役层残句已清 | `grep -n '内容寻址' cordis.patch.yml` | 命中行带「**已退役**」字样，且指到 `test/verify-mount.test.js:80` |
| 类型面声称已撤 | `grep -rn 'ConfigCapabilitiesInput' lib/ test/ docs/ \| wc -l` | **0** |
| 消费方锚已改 | `grep -n 'artifactTypesView' lib/artifact-types.js lib/tools/asset-tools.js lib/tools/core.js` | 注释指 `asset-tools.js`；`core.js` 零命中 |
| 三判定错误未改代码 | `git show --stat 7a59561` | 只 5 件：`vocabulary.json` / `vocabulary.js` / `artifact-types.js` / `schema.js` / `cordis.patch.yml`（**无** `verify/**`、**无** `panel/**`） |

---

## 十七、「假需求污染」首轮台账交付与验收链（2026-12-05 · 批 `punky-fakereq-ledger-20261205b`）

> 交付件：`openspec/ledgers/fakereq-ledger-20261205.md`（26 行台账，从批次产物根 `exec/ledger.md` 拷入；原落点为 `reports/`，2026-12-06 迁址）。
> 口径来源：旁路会话搁置方案 `openspec/changes/engineering-hardening-20261205/proposal.md` 的**阶段 3「账」**（每行 `来源｜现状(文件:行)｜是否还成立｜处置｜证据`；首轮 ≤30 条；目标是判死而非补规格；禁给历史 change 补 spec）。

### 17.1 结果读数（值域闭集）

| 值域 | 条数 |
| --- | --- |
| `是否还成立` = 已失效 | **16** |
| `是否还成立` = 成立 | **7**（其中真缺陷待修 1 条 = `e1-F12`；已订正 5 条；观察 1 条） |
| `是否还成立` = 判定错误 | **3**（`e4-F09` / `e3-F10` / `e3-F11`） |
| `处置` = 删除 / 合并 / 保留 | **1 / 2 / 23** |

**判死+合并 = 3/26 ≈ 12%，远低于提案所述「判死大部分」**。原因已在台账汇总段写明：底账不是新鲜脏需求——26 议题中 **18 条已被更早提交实际处置过**（`c50c62c` / `55e18ea` / `16ee9f1` / `7a59561` / `f181a70` 等），本批只做核实与记账。**禁把 12% 读成「本批不合格」**（spec `ND-1` 明令禁止分布约束：判死率是执行结果，不是验收门槛）。

### 17.2 验收链（**audit 驳回 → 修复 → 人裁接受**，不可只留结果）

| 环节 | 读数 |
| --- | --- |
| audit lane `A-ledger` 首轮 | **reject**（9 pass / 4 fail），`audit/accept.md`（117 行）+ `audit/gap-list.md`（四节定式） |
| 四条 blocking 性质 | **全部成立**：`B-1` 证据列 6 行读数不可复现；`B-2` 锚 `lib/core-ports.js:152` 指空行（实为 `:149`）；`B-3` 首列 `#` 使表 6 列与自述「恰 5 列」矛盾；`B-4` 未核段未声明背书人 |
| 元事实（值得记住的教训） | **台账自己再现了它正在编目的缺陷类**：`B-2` 的行号漂移与 `e1-F09` 同型，`B-1` 的「未复跑就写读数」正是假需求的生成机制。⇒ 编目者必须先自治 |
| 修复 | 六处读数改实测值并注明「订正前误记」；锚改 `:149`；**去掉 `#` 列**（首列即 ID）；未核段改「0 条 + 8 条背书表」；`FR-5` 表头锚 `:372`→`:373`；六条 `FR` 加级别列；补版本声明段与 9 条口径建议核销表 |
| 独立复审状态 | **未做成**：`A-ledger-2`/`A-ledger-3` 均被 `GATE_AUDIT_INPUT_MISSING` 拒 —— 真因不是路径，而是 **audit lane 的 `consume` 必须有产出方 lane 的 handoff 记录**，而台账是 Leader 直做件（无产出 lane）。要做独立复审须先把台账改成 lane 产物（加 `L-ledger` lane），属结构改造 |
| 用户裁决 | **2026-12-05 接受自核修后的版本**（`human:用户:2026-12-05:接受自核修后版本`）⇒ 本批按人裁收口，不走第二次独立审 |

### 17.3 六条残余登记（`FR-1..FR-6`，均未修）

> **状态订正（2026-12-06 复核）**：标题「均未修」**已不成立**。六条 = **5 条已修**（`FR-1`/`FR-5`/`FR-6`/`FR-2`/`FR-3`，其中 `FR-2`/`FR-3` 的锚点因仓库收窄已不可复跑）+ **1 条已裁不做**（`FR-4`）。
> 下表原文保留供追溯，**不再是待办**（判据见 `openspec/ledgers/README.md` §二：修完必须当批回写）。
>
> | 编号 | 现状（2026-12-06 现场复跑） | 结论 |
> | --- | --- | --- |
> | `FR-1` | `lib/state/store.js:448-450` 注释三条纪律 ①②③ **齐备**（原「标称三条只列两条 + 行尾悬空 `／`」已不存在） | **已修** |
> | `FR-5` | `presets/punky-preset/references/discipline.md:377` 与 `:417` 均已统一为「**引擎执行自派**」，`:618` 明确「无自动**决策**派发路径」⇒ 术语不再撞词 | **已修** |
> | `FR-6` | `lib/panel/mcp/data-plane-server.js:38-40` 已加「⚠ 仓内侧文档，`package.json#files` 不含 `reports/` ⇒ **不随 npm 分发**」警告 | **已修** |
> | `FR-2` | **已修 + 锚点失效**：`a3b6551` 的 stat 含 `.../docs/quality-remediation-plan-20261116.md \| 4 ++--`（即该条已被订正）；但仓于 2026-12-07 收窄后 `docs/` 已离仓（实体在本地 `docs/docs/`，多一层）⇒ **原锚不可复跑** | **已修**；复跑须改按内容搜索 |
> | `FR-3` | **已修 + 锚点失效**：`a3b6551` 的 stat 含 `.gitignore \| 4 +++-`（该行已被订正）；但 `.gitignore:43` 现为 `.code-review-graph/`（行号被仓库收窄改写）⇒ **原锚不可复跑** | **已修**；复跑须改按内容搜索 |
> | `FR-4` | 用户 2026-12-05 裁：审计走事件流即可，面板只做任务进度与主要事件流 | **已裁不做** |
>
> 三条已修件的提交归属需按判据反查（`git log -S` 或 `git log --oneline -1 -- <file>`）；`backlog-20261205.md:11` 记其归属为 `a3b6551`。

| 编号 | 级别 | 内容 | 锚点 |
| --- | --- | --- | --- |
| `FR-1` | followup（低） | 「三条缺一不可」注释残缺（标称三条只列两条 + 行尾悬空 `／`）；本批只登记不修 | `lib/state/store.js:448` |
| `FR-2` | followup（低） | 把已删文档当活文档（现在时） | `docs/quality-remediation-plan-20261116.md:328` / `:333` |
| `FR-3` | followup（低） | `.gitignore:43` 的「随 npm 包分发」理由不成立（`npm pack` 不含 docs/reports） | `.gitignore:43` |
| `FR-4` | 新需求候选 | auditlog 无仓内查看面（要做须单独立项） | 承 `verify.md` §三 `e3-F11` |
| `FR-5` | followup（中） | 术语撞词（非事实矛盾）：`:377`「引擎自动派发」= 引擎**执行**自派，`:618`「无自动派发路径」= 无自动**决策**路径 | `presets/punky-preset/references/discipline.md:377` / `:417` / `:618` |
| `FR-6` | followup（低） | 分发面注释引用未分发路径 | `lib/panel/mcp/data-plane-server.js:38`、`package.json:19` |

### 17.4 本节判据（可重跑）

> **路径订正（2026-12-06）**：台账落点已由 `reports/`（gitignore 面）迁到 `openspec/ledgers/`（入库面），
> 下列命令的 `cwd` 与路径已同步改写；照旧路径跑会得 `No such file`。

| 判据 | 命令（`cwd` = 仓根） | 期望读数 |
| --- | --- | --- |
| 台账行数与首列 ID 集 | `grep -cE '^\| `?(e[0-9]+b?-F[0-9]+)`? \|' openspec/ledgers/fakereq-ledger-20261205.md` | **26**；且与 `plan/spec.md` 表 A 的 26 个 ID 集合相等（`plan/` 为包内 gitignore 面，仅本机可跑） |
| 台账五列 | 按未转义管道符切列（证据列含 `\|` 转义，`awk -F'\|'` 会误切） | 每行恰 5 列 |
| 入库面 | `git ls-files openspec/ledgers/fakereq-ledger-20261205.md` | **1 行**（2026-12-06 起为真：`openspec/**` 是入库例外；此前落 `reports/` 时该命令恒 0 行，属判据与事实相反） |
| 归档副本一致 | `diff <产物根>/exec/ledger.md openspec/ledgers/fakereq-ledger-20261205.md` | **不再成立**：2026-12-06 已按 §17.3 状态回写（文件头注释块 + 汇总 1 处 + `e1-F12`/`e9-F04` 处置列），差异非「仅文件头 5 行」。该判据降级为「差异须可由 §17.3 回写清单逐条解释」 |
| 已修件已回写 | `Select-String -Path openspec/ledgers/*.md -Pattern 'a3b6551'` | ≥ 3 文件命中（2026-12-06 起；此前全库仅 `backlog` 2 命中） |

---

## 十八、台账自治：12 条失效登记一次性订正（2026-12-06 · 本轮 T-1 · **无批次**，Leader 直做）

> **起因**：规划下一批时按纪律先做只读侦察（「先核实再排工」），结果在**台账自身**查到
> **12 条 finding 级失效登记**——若照台账排工，会把已修项重做一遍。这是台账第二次犯
> 「编目者再现所编目缺陷」的错（首次见 §17.2 元事实）。
> **本批性质**：只改台账**状态类**内容 + 落点；**零** `lib/` 改动、零行为变更。

### 18.1 结果读数（值域闭集，禁合并读成「都修好了」）

| 值域 | 条数 | 条目 |
| --- | --- | --- |
| 已修 · 台账未回写（本次补记） | **9** | `R-1` `R-2` `R-3` `R-4` `R-6` `R-9`（承 `2ab303b`）；`FR-1` `FR-5` `FR-6`（承 `a3b6551`） |
| 已修 · 但**锚点已不可复跑** | **2** | `FR-2`（`docs/` 已离仓）、`FR-3`（`.gitignore:43` 行号语义已换） |
| 判据本身失效（非缺陷） | **1** | `R-5`（`vocabulary.json` 结构已换；`meta.counts` 改为声明占位） |
| 已裁不做（本次补标） | **4** | `PW-F01` `PW-F02` `PW-F03`（`backlog §二`）、`FR-4` |
| 已闭合（他因） | **1** | `PW-F04`（两条外来件已纳入跟踪，`git ls-files` 5 件） |
| **判据成立 · 待处置** | **0** | `R-7` 已按调用链核实为**判定错误（假需求）**，转 §十九.2 结案，不进排期 |
| **判据失效**（同 `R-5` 类） | **1** | `R-8`（原锚「真实目录缺失即 skip」不成立：全文零 `skip`，实跑 14 pass / 0 fail / 0 skipped） |
| **仍未判（`UNVERIFIED`，不进排期）** | **0** | 2026-12-06 全部复测完毕；`R-7`/`R-8` 结论见 §8.2 订正块与 §18.7 |

### 18.2 落点变更（用户 2026-12-06 裁决 Q-2 = B）

| 项 | 变更前 | 变更后 |
| --- | --- | --- |
| 活台账落点 | `packages/dsh-punky-swarm/reports/`（`.gitignore:79` 忽略） | **`openspec/ledgers/`**（入库面；`openspec/**` 为「仓库 == npm 发布面」的唯一例外） |
| `reports/` | 活台账 + 时点报告混放 | **仅时点历史归档**（写完即冻结，不再被引用为活源） |
| idx 登记 | `openspec/INDEX.md` 无 `ledgers/` 行 | 已补一行（含「活台账 vs 时点归档」消歧） |
| 发布面 | `openspec` 不入 tarball | **不变**（`package.json#files` 不含 `openspec`） |

### 18.3 本节判据（可重跑，`cwd` = 仓根）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| 六条 `R-*` 已闭合可核 | `git log --oneline -1 -S"t.layer !== 'exec'" -- packages/dsh-punky-swarm/lib/state/owns-coverage.js` | `2ab303b fix(state): 收口 R-1..R-9 七条 finding…` |
| 三条 `FR-*` 提交归属 | `git show --stat --oneline a3b6551 -- packages/dsh-punky-swarm/lib/state/store.js packages/dsh-punky-swarm/presets/punky-preset/references/discipline.md packages/dsh-punky-swarm/lib/panel/mcp/data-plane-server.js` | 三件均在 stat 内（`4 +++-` / `4 ++--` / `3 ++-`） |
| 失效判据已立 | `Test-Path openspec/ledgers/README.md` | `True`，且含「复跑命令 + 期望读数」两列要求 |
| 台账已入版本控制 | `git ls-files openspec/ledgers \| wc -l` | ≥ 5（注：须先 `git add`，否则 0） |
| `reports/` 已降为归档 | `git ls-files packages/dsh-punky-swarm/reports \| wc -l` | **0** |

### 18.4 同批附带结案：`GAP-7` 撤回（结论与登记时的怀疑**相反**）

| 项 | 内容 |
| --- | --- |
| **原登记** | 批次 `punky-spec-index-r2-20261206` 的 `audit/gap-list.md` GAP-7 称：Leader「必核七条」编号为 `1→2→3→4→5→7`，第 6 条内容缺失 ⇒ 该条判据不可核，audit 记 `L-6 = UNMEASURED` |
| **核实动作** | 引擎 `member.dispatch` 事件**不落提示词**（见下 `ENG-4`）⇒ 改由会话记录反查派发原文：`session_history` 检索「必核七条」命中 `16dd24#124`，即 `lane_dispatch` 的 `input.prompt` 原文 |
| **核实读数** | 派发原文**七条齐全、编号连续 `1..7`**；第 6 条逐字为「**禁把单件读成回归**：本批无全量回归网（`npm test` 入口悬空）。三条 lane 的 `node --test` 单件读数只能证明对应单件，谁写成「回归通过」即 blocking。请逐份检查三份 exec 报告有无这类措辞。」 |
| **结论** | **判据并未缺失** ⇒ GAP-7 **撤回**，属 **audit 侧记录偏差**（非通道截断、非 Leader 漏写）。**不补第 6 条，不改编号**；本批维持「按实核 6 条」的既有裁定不变（因为 audit 确实没核第 6 条，产量即事实） |
| **元教训** | 这是本轮发现的**第三类**「假需求」：**审核方自产**的假缺口。它的危险在于方向相反——它让 Leader 去补一条本来就在的判据，补了等于把记录偏差固化成「规则」 |

### 18.5 新引擎观察 `ENG-4`：派发提示词不落事件面（**只登记，不修**）

- **现象**：`batchStatus.events` 里的 `member.dispatch` 事件键集仅 `ts / type / lane / workerSessionId / ownerSessionId`，**无 `prompt`**；worker 会话目录亦不在 `~/.dsh/punky-preset/sessions/` 下持久化。
- **后果**：「成员到底收到了什么」在**引擎事件面事后不可查**——GAP-7 这种「Leader 说发了 / audit 说没收到」的争议只能靠外部会话记录反查才结案。这属**可观测性缺口**，不属功能缺陷。
- **建议方向（未实施）**：`member.dispatch` 事件增落 `promptSha256` + `promptBytes`（**不落正文**，避免事件面膨胀与正文泄露），争议时用外部记录重算 sha 即可对齐。判据形态：同一批两次派发 ⇒ 两 sha 不同即证明通道未复用旧包。
- **为何不修**：改 `lib/` 需先过 `Q-3` 的网口径；本轮 `Q-1 = A` 不含 `lib/` 改动。
- **2026-12-07 用户裁决：不做。** 原话「不做，蟛蜞插件不太需要」。⇒ 本条由「只登记，不修」转为 **留档不做**；**禁再当待办复报**，仅作可观测性缺口的记录保留。反向条件：若将来出现「成员到底收到什么」的争议而外部会话记录也不可得，再重开。

### 18.6 同批附带：第 4 类失效 —— **判据依赖「某个已提交版本」，而该版本已被删**

**收尾自查**（改完落点后全库搜旧路径 `reports/<台账>`）又抓出 6 处死引用，其中一处不是路径问题而是**判据本身死了**：

| 位置 | 原判据 | 现状 | 处置 |
| --- | --- | --- | --- |
| `§12.6`「`QSEC-` 无编号冲突」行 | `git show HEAD:packages/dsh-punky-swarm/reports/tech-debt-ledger-20261021.md \| Select-String 'QSEC'` ⇒ 期望 `0` | 自提交 `4da1a4e`（"Delete packages/dsh-punky-swarm/reports directory"）起该对象**不存在** ⇒ 复跑只得 `fatal: path … does not exist`。**更糟**：拿删除前快照 `4da1a4e~1` 复算，`QSEC` 命中 **12** ⇒ 原期望值本身也不成立（那棵树已含 §十二） | 重写为**内容范围**判据（`§十二` 之前的内容 `-match 'QSEC-'` ⇒ `False`），不依赖历史、不依赖行号；对照全文 `12` 命中证明 grep 有牙 |

> **元教训（第 4 类失效）**：判据**禁锚 `HEAD:<路径>`** —— 路径一旦被仓库收窄删除，判据静默变死而报告仍写着「本批实测」。
> 可接受两种锚：① **内容范围**（截到某节前再 grep）；② **显式不变 sha**（`git show <40位sha>:<路径>`，且该 sha 不得被 gc）。
>
> 另 5 处旧路径引用（`backlog` §一 1 处、`fakereq-ledger` `e9-F01` 证据列 1 处、`iteration-plan` §2.1 第 9 行 1 处、`tech-debt` §12.6 / §17 各 1 处）已同批改写；
> 其中 `fakereq-ledger` 那处原本用**行号**引 `tech-debt:342`，改写后改用**内容锚**（该行现位于 §9.x，行号已因本节追加而漂）。

### 18.7 收尾：`R-7` / `R-8` 从 `UNVERIFIED` 复测结案（2026-12-06）

| 编号 | 复测读数（现场实跑） | 结论 |
| --- | --- | --- |
| `R-7` | 默认阈值 `perItemBytes=3072` / `perBlockBytes=12288`（`lib/assembly/schema.js:40`）⇒ blockShare 限 `floor(12288/3)=4096`。`assertionVerdictOf(['x'.repeat(3073)])` ⇒ `[{reason:'bytes-over-per-item'}]`；`4097` 同调用 ⇒ `[{reason:'bytes-over-per-item'},{reason:'bytes-over-block-share'}]` | **判据成立**：`block-share` 判据**永不决定性**（per-item 在 3072 先拦），两阈值间无关系式。**待处置**，两条路：① `schema.js` 加关系式 `perBlockBytes/3 >= perItemBytes`；② 只在描述里注明「默认被 per-item 支配」 |
| `R-8` | `test/owns-dispatch-gate.test.js` 全文 **零 `skip`**；`C443` 仅在 `:30` 的用例清单注释里；`:251` 的 `C445` 是「空集无由」用例。实跑 ⇒ **14 pass / 0 fail / 0 skipped / 396 ms** | **判据作废**（原锚与前提双失效，同 `R-5`/`R-8` 类）。**不修**：既无对象，且该文件本身是健康的 |

> **本节的方法论要点**：`R-7` 与 `R-8` 在本轮之前都是 `UNVERIFIED`（台账原判「缓」）。复测后一个**成立**、一个**作废** ——
> 说明「缓存判断」（缓 / 缓修）**不能代替测量**；台账若长期停在「缓」，就等于把一个未知状态当成已知。

---

## 十九、契约面收尾（2026-12-06 · 用户裁决 `Q-1 = B` / `Q-2 = B` · **无批次**，Leader 直做）

> 本批原定两件：`GAP-6` 生成器注释策略 + `R-7` 加关系式。
> 按用户对 `Q-3` 的指令（「疑似是假需求，根据调用链进行核实」）先核 `R-7` —— **核实结论推翻了原提案**，
> 故 `R-7` 侧**零改动**，本批实际只落 `GAP-6`。

### 19.1 `GAP-6` 落地：生成器按注释类型分流（`Q-2 = B`）

| 项 | 内容 |
| --- | --- |
| 改动 | `openspec/tools/gen-speclang-skeleton.mjs` 的 `PRINTER` 由 `removeComments: true` 改为 `false`，并新增**引号感知**的 `stripNarrative()`：剥 `// …` 与不含 `@type` 的 `/* … */`，**保留** `/** @type … */`；`paramText()` 改为 `norm(stripNarrative(...))` |
| 为什么不能用正则 | 参数缺省值里可能有 `'http://…'`，行注释正则会把它之后半行吃掉 ⇒ 改逐字符扫描 + 引号状态机 |
| 改动面 | **2 文件**：生成器 + `openspec/specs/as-built/guard/spec.yaml`（其余 20 件逐字未变，`git status` 可证） |

**读数（全部现场复跑）**

| 判据 | 期望 | 实测 |
| --- | --- | --- |
| 重生成后幂等 | `drift=0` 且 on-disk == generated | `mode=check drift=0` / `idempotent: 0 diff` |
| `@type` 已保留 | `guard/spec.yaml` 命中 ≥1 | **4**（`:152` `:168` `:169` `:170`） |
| 与源码同形 | 4 条逐字含 `= /** @type {any} */ ({})` | 一致 |
| 叙述型注释仍被剥 | 签名行内 `// ` 命中 = 0 | **0**；`/**` 但非 `@type` 的签名行 = **0** |
| 骨架不带中文 | 1005 条签名行中文命中 = 0 | **0**（`scanned_signature_lines=1005`） |
| 21 件骨架不回归 | 各 `0 failures` | **21/21 红 0** |
| 3 份手写契约不回归 | 各 `0 failures` | **3/3** `0 failures, 0 warnings` |
| `@L` 锚点真准（反证） | 4 条回源命中对应声明 | `write-path-policy.js:398/411/426` = 三个 `writePath*Violations`；`write-path-guard.js:474` = `installWritePathGuard` |

> **一处必须写清的口径**：`@L` 的价值在于「回源能看到同一行」。本条 4 个锚点最初我按同一文件核，得 `:398` 是 `return verdict;`
> —— **不是锚错，是我核错了文件**（前三条属 `guard-write-path-policy` 模块，`implementation_file` 是 `write-path-policy.js`）。
> ⇒ 复核 `@L` 必须先读该 module 的 `implementation_file`，**不能假定同一 capability 下同文件**。

### 19.2 `R-7` 核实结论：**判定错误（假需求），不修**

**调用链（全链已读码核实）**：`handoff_submit` → `lib/tools/handoff-tools.js:109 assertionGuardRejectionOf` → `:110 assertionVerdictOf` → 返回 `{ok, code, problems}`。

| 环节 | 读数 | 含义 |
| --- | --- | --- |
| `:111` | `if (verdict.ok) return null;` | **只有 `ok` 决定放行/拒** |
| `:112` | `problems.map(...)` 仅用于拼 gap 事件与报错文案 | `BLOCK_SHARE` 多一条纯属**诊断信息** |
| `:120-122` | gap 事件 `code` 取 `verdict.code` | 码由 `handoff-assert-guard.js:264` 的固定优先序 `TOO_LONG → EMBEDDED_BODY → UNVERIFIABLE` 决定 |
| `handoff-assert-guard.js:242-248` | per-item 先判（`:242`），`BLOCK_SHARE` 只是 `bodyReasons` 之一（`:248`） | 默认阈值下凡是超 4096B 的断言必然已超 3072B ⇒ `code` **恒为 `TOO_LONG`** |

**三条结论**

1. **无功能影响**：`BLOCK_SHARE` 既不改变 `ok`，也不改变 `code`，只让 `problems[]` 多一条。原 finding 称「判据永不决定性」在**默认配置**下成立，但这不是代码不变量 —— 若部署把 `perItemBytes` 设为 > `perBlockBytes/3`（例 8192 vs 4096），一条 5000B 断言就**只**命中 `BLOCK_SHARE`，那时它是决定性的。**实测反证**：`perItemBytes=8192 / perBlockBytes=12288` + `'x'.repeat(5000)` ⇒ `code=GATE_HANDOFF_ASSERTION_EMBEDDED_BODY`，`problems` 仅 `bytes-over-block-share` ⇒ 该配置下 `BLOCK_SHARE` **是决定性的**。
2. **原提案方向相反**：台账原处置列写「真要它生效需加关系式 `perBlockBytes/3 >= perItemBytes`」。但默认已满足 `4096 ≥ 3072`，加这条只会**永久禁掉**使 `BLOCK_SHARE` 成为决定性的那些配置 —— 与「让它生效」恰好相反。
3. **设计自述已声明正交**：`handoff-assert-guard.js:49` 原文「正文判据：`assertionVerdictOf(['x```y'])` ⇒ EMBEDDED_BODY（**短，不命中长度 ⇒ 两码不互相兜住**）」⇒ 两码分工本就不是「双保险」，而是「正文特征 / 长度」两类不同判据。

⇒ **判定错误（假需求）**。不修 `lib/`、不加关系式、不改描述（描述已在 `:49` 说清）。原提案两条 remedy 均不成立。

> **第 5 类失效（本次新识别）**：前四类是「已修未回写 / 锚点失效 / 判据失效 / 判据锚 `HEAD:<路径>`」。
> `R-7` 属第五类 —— **判据成立、但处置提案方向相反**。它的危险形态是「测量是对的，结论是错的」：
> 只核测量会判「成立待处置」，照提案施工反而会把一个可用配置面永久关掉。

### 19.3 本节判据（可重跑，`cwd` = 仓根）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| 生成器幂等 | `node openspec/tools/gen-speclang-skeleton.mjs --check` | `drift=0` 且 `idempotent: 0 diff` |
| `@type` 已保留 | `grep -c '@type' openspec/specs/as-built/guard/spec.yaml` | **4**（改前为 **0**） |
| 叙述型注释已剥 | `grep -rh "^\s*- '.*'" openspec/specs/as-built/ \| grep -c '// '` | **0** |
| `R-7` 无功能影响 | `node -e "import('./packages/dsh-punky-swarm/lib/tools/handoff-assert-guard.js').then(m=>{const T={enabled:true,perItemBytes:3072,perBlockBytes:12288};console.log(m.assertionVerdictOf(['x'.repeat(4097)],T).code)})"` | `GATE_HANDOFF_ASSERTION_TOO_LONG`（**不是** EMBEDDED_BODY ⇒ 优先序证明 `BLOCK_SHARE` 不决定码） |
| `R-7` 决定性配置反证 | 同上，但阈值改 `{perItemBytes:8192, perBlockBytes:12288}` 且长度 `5000` | `code=GATE_HANDOFF_ASSERTION_EMBEDDED_BODY`、`problems` 仅 `bytes-over-block-share` ⇒ 该配置下它是决定性的 ⇒ 原提案的关系式方向相反 |

---

## 二十、待迭代内容（2026-12-06 · **无批次**，Leader 直做 · 只登记不动 `lib/`）

> 用户 2026-12-06 指示：「`lane_claim` 缺陷未进台账 ⇒ 补充进项目待迭代内容」。
> 本条此前只存在于整理台账侧栏（`kb-alignment §8.5`），**不进台账就等于没有活债**。本节即其转正登记。

### 20.1 `LC-1`：`lane_claim` 不校验批次存在性即建单写者锁（**成立 · 待迭代**）

| 面 | 读数 | 锚点 |
| --- | --- | --- |
| 放行分支 | 批不存在 ⇒ `authorizeBatchWrite` 返回 `{ok:true, role:'absent'}`（**放行**，不抛越权码） | `lib/state/session-authority.js:136`（`if (!batch) return { ok: true, role: 'absent' };`） |
| 调用点 | `lane_claim` 在取锁前**只**过这一道属主门，门放行后直接 `lock.acquire` | `lib/tools/member-tools.js:53` 门 → `:56` `lock.acquire(lockPath(root, sessionId, batchId, lane))` |
| 锁本体 | `lock.acquire` 对**不存在的批次路径**照常 `mkdir` + 建锁，返回 `ok:true` + token | 探针 D（下方判据表） |
| 对外信号 | 工具面渲染固定为 `'lane claimed'` ⇒ 调用方看到的是**成功** | `lib/tools/member-tools.js:46` |

**探针读数（本回合实跑，临时目录探针未入库）**：

| # | 输入 | 读数 | 性质 |
| --- | --- | --- | --- |
| A | 批次不存在（`readBatch` ⇒ `null`） | `{"ok":true,"role":"absent"}` | **缺陷本体**：无批次也放行 |
| B | 对照组 · 批次存在但属主是别人 | `THREW GATE_SESSION_UNAUTHORIZED` | 证明属主门**有牙**，不是空转 |
| C | 对照组 · 自己的批 | `{"ok":true,"role":"owner"}` | 证明正常路径行为不变 |
| D | 不存在批次的锁路径 | `{"ok":true,"hasToken":true}` + 锁文件 `EXISTS` | 证明放行之后**真的落了锁** |

**危害分级（如实，不夸大）**：**不构成数据破坏**——下游 `lane_dispatch` / `batch_status` 各自校验批次，误建锁不会让错误批次被推进。
真实危害是**信号不可信 + 垃圾落盘**：① `batchId` 拼错（人或模型笔误）时锁照建、回执照说 `lane claimed`，调用方以为自己「已认领」，实际批不存在，事后要靠 `batch_status` 对不上才发现；② 锁目录落在 `<stateRoot>/<sessionId>/<batchId>/<lane>/lock`，无批可结 ⇒ **永不释放的残骸**；③ 它使「单写者锁」这一层不能兼作批次存在性守卫，语义上容易被误读成「认领成功 ⇒ 批在」。

**建议方向（未实施，待排期裁）**：
- 甲案（最小）：`authorizeBatchWrite` 的 `absent` 分支不改（它对**所有**写工具生效，改成抛码会影响 `wave_plan` 建批前的路径），改在 `lane_claim` 内**在建锁前**显式读批，缺则 `ok:false` + 拒码（如 `GATE_BATCH_NOT_FOUND`）。代价：`member-tools.js` 一段 + 1 条单测；风险：若有无批建锁的合法用途会误拒 ⇒ 须先核 `lane_claim` 的全部调用面。
- 乙案：在 `lock.acquire` 前加 `--dry-run` 式预检，不加码只打日志。代价更小，但**信号仍不可信**，等于只治落盘。
- 倾向甲案，**只加拒不改任何正常路径**；具体取舍留给排期时的用户裁决（本条只登记，Leader 不自裁）。

### 20.2 本节判据（可重跑，`cwd` = 仓根；探针须落系统临时目录，**不进仓**）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| `absent` 分支放行 | `sed -n '135,137p' packages/dsh-punky-swarm/lib/state/session-authority.js` | 含 `if (!batch) return { ok: true, role: 'absent' };` |
| `lane_claim` 只过一道门 | `grep -n 'authorizeBatchWrite\|lock.acquire' packages/dsh-punky-swarm/lib/tools/member-tools.js` | 两行相邻（`:53` 门 / `:56` 取锁），中间**无**批次存在性检查 |
| 无批仍建锁（A/D 两读数） | 临时目录探针调用 `authorizeBatchWrite({store:{readBatch:()=>null}, …})` ⇒ 期望 `{"ok":true,"role":"absent"}`；再对同一 batchId 调 `lock.acquire(<tmp 根>)` ⇒ 期望 `ok:true` 且落文件 | 见 §20.1 探针表 A / D |
| 反证：属主门有牙（B） | 同上探针，`readBatch` 返回他人批 | **必须抛** `GATE_SESSION_UNAUTHORIZED`；若不抛则说明属主门失效，本条判据需重写 |

### 20.3 同节附带结案：`B-J3` 退役死引用**已清理**（用户 2026-12-06 定性：脚本删除属有意为之）

- 用户定性：**非运行时文件一律不进测试**，故 `scripts/check-skill-frontmatter.mjs` 于 `65099d0` 被删属**有意退役**，不是「漏做 `B-J3`」。
- 因此遗留的不是「脚本缺失」而是「文档还在教人跑它」⇒ 处置为**删指令**，不是重建脚本。
- 已改：`skills/punky-teams/SKILL.md` 维护纪律第 3 条去掉脚本半条，只留 `node --test test/engine-dispatch.test.js`（该件在 `packages/dsh-punky-swarm/test/` 真实存在）。
- 读数：`grep -rn 'check-skill-frontmatter' packages/dsh-punky-swarm/skills/` ⇒ **0 命中**（改前 1 命中 `:65`）；保留下来的那半条**实跑** `node --test test/engine-dispatch.test.js` ⇒ **40 pass / 0 fail**（即剩余指令不是新的死指令）。

---

## 二十一、层级指引实施批交付与未决登记（2026-12-09 · 批 `layer-guidance-impl-20261208`）

> **本节存在理由**：该批三个提交（`f32e5da` / `0b16353` / `bf3e3ff`）**一个都没写 `openspec/ledgers`**
> （复核 `git log -- openspec/ledgers` 最新仍为 `0e23948`；`grep -rln '层级指引' openspec/ledgers/` ⇒ 0 命中）。
> 其裁决与交付读数此前只存在于 `artifacts/layer-guidance-impl-20261208/decisions/leader-rulings.md`
> （session 产物，会被清理）。**本节按用户 2026-12-09 指示「台账按旧基线补充」写**：
> 口径一律取**提交态 `bf3e3ff`**，不采工作树里旁路会话正在进行、尚未提交的纪律文本改动（见 §21.4）。

### 21.1 交付面（值域闭集：三个提交，不是「一批改动」）

| 提交 | 内容 | 触及面 |
| --- | --- | --- |
| `f32e5da` | 拒码消息补「怎么做」+ 压缩超长文案 | `lib/` 拒码文案 12 文件 |
| `0b16353` | 出边口径收成单点 + 任务包打印实算出边；治理信息三面分离（`references/runbook.md` 新建、`discipline.md` 留指针、原件归档） | `lib/engine/**` + `presets/**` + `references/**` |
| `bf3e3ff` | 层级指引主动注入 + 退役 `role_guide` / `suite_selfcheck` | `lib/engine/guidance.js` 等 + `presets/**` + `test/**`（未入 git） |

批账本：`phase=complete`、`danglingLanes=[]`（磁盘读，非回执）。三 lane（`spec` → `impl`〔3 subtask 串行〕→ `audit`）。

### 21.2 用户裁决（2026-12-08 grilling，Q1/Q2/Q3 全选 A）

| 编号 | 议题 | 裁决 |
| --- | --- | --- |
| `Q1` | 退役 `role_guide` 后连带判据面怎么处置 | **A 全删判据、只留渲染器断言**（`AC-P9` 不转测；`test/engine-dispatch.test.js:751` RO-16 保留） |
| `Q2` | `suite_selfcheck` 退役后四类宿主自检怎么办 | **A 按裁决退役、如实登记能力消失**（不造替代物） |
| `Q3` | 通道首版做到哪一态 | **A 只做 `system` + `prompt`**，`preset` 延后；降级靠适配层真调用失败，不读能力位 |

### 21.3 audit reject → Leader 裁决（12 条，只留元数据与锚点，正文在批产物）

| 编号 | 类 | 处置 |
| --- | --- | --- |
| `LR-1` | MUST-1 | **采信并已修**：`test/install-selfcheck.test.js` 覆盖的是**活脚本** `scripts/selfcheck-install.mjs`，与退役工具同名不同物；从 `471afd6` 恢复（14,402 B），加回 `test-chain` 串行相首位，实跑 4 pass / 0 fail。**同时纠正我自己的错误前提**：「`test/` 未入 git ⇒ 不可恢复」不成立——blob 在历史里 |
| `LR-2` | SHOULD-1/2 | **已修**：降级事件 `reason` 改取真实异常；`guidanceStrategy` 写进 `guidance.degraded` 载荷的 `policy` 键成为真读 |
| `LR-3` | SHOULD-3/4 | **已改**：`exec/changes.md` 追加「复核修正」节（保留原读数不改）；`collectGuidance` **暂不删、不接主路径** ⇒ 见 §21.5-3 |
| `LR-4` | SHOULD-5 | **已修**：`test/` 内 8 文件 9 行注释改为「**原**由 … 承接；该工具已退役 ⇒ 此面此后无入口」 |
| `LR-5` | FYI-2 | **已修**：`layerGuidanceOf` 对 `team` 加单段目录名判据（禁 `/` `\` `.` `..`），不满足 ⇒ 无追加 + warn，**不拒派** |
| `LR-10/12` | 审计署名 | audit 第三次回执已自行落盘（`audit/report.md` 291 行），`grep -c '^## 增量复验'` ⇒ 1（无重复节）⇒ 报告署名正确，不再挂 Leader 署名豁免 |
| `LR-6/7/8/9` | FYI/followup | 均接受为 followup 或登记不消除，明细见 §21.5 |

### 21.4 交付读数（Leader 本回合复跑，不转引回执）

| 面 | 读数 | 判 |
| --- | --- | --- |
| `npm test` | **GREEN（exit=0）**，6 段全 0；`tests` 段 **270 并发件 0 红**、`tests-git` **12 串行件 0 红**；`failNames=[]` / `newRed=[]` / `evidence-guard` GREEN；段耗时合计 **477.4 s** | 绿 |
| `arch-check` | **RED（exit=1）**：`files=204 specifiers=754 crossEdges=293 allowedPairs=76`，违规 `comms -> state @ lib/comms/mailbox.js` → `lib/state/constants.js` | 红（**非本批引入**，见 §21.6） |
| `asset-ratio` | production 203 件 / 41,809 行；判据 330 件 / 88,723 行；比值 2.122；生产占比 **32.0%** | 可用 |
| 批账本 | `phase=complete`、`danglingLanes=[]` | 收口 |
| 退役零残留 | 上一批已核：`grep -rn 'role_guide' lib presets skills scripts` ⇒ 0；`grep -rn 'suite_selfcheck' lib scripts` ⇒ 0 | 绿 |

> ⚠ **旁路会话的纪律文本改动（已核清，不计入本批）**：`cordis.patch.yml` 与 `presets/punky-preset/agent.cordis.yml`
> 的 **N4 条** 由另一会话改（「向全部出边」→「向本 lane 的实际出边，**以任务包【交接】段打印的清单为准**」，两副本同步 +1/−1），
> 并于 **`fbf2528`（2026-12-09 18:38）落库** —— 该提交**不是本批三件之一**，提交时间落在我补录台账的过程中
> ⇒ 本节读数口径一律取本批末提交 `bf3e3ff`，**未把 `fbf2528` 计入本批交付**；该会话已提交，工作树随之干净。
> （本条曾按「未提交、不采」写过一次，发现对方已落库后即时更正——**台账不得留与事实相反的陈述**。）

### 21.5 未决（**五条，均未处置**；owner 与阻塞如实标注）

| # | 项 | 现状读数 | 阻塞 / 归属 |
| --- | --- | --- | --- |
| 1 | `AC-8e` 真运行面 | 需宿主重载后重新派发一次、核 `guidance.*` 事件；替代读数 LG-5b 已绿 | **阻塞在宿主不重载**；宿主进程未重载时 `taskpack_for` 回执仍是批前 71 行 |
| 2 | `baselines/run-baseline.json` 轨二旧键重冻 | `track2` 仍是 `checks / exitCode / ok / specCount / summary`（`suite_selfcheck` 退役后的旧形）；形态校验只核 22 必填键故仍绿 | **Leader 写域**（`baselines/**` 单写者），未做 |
| 3 | `collectGuidance` 死绑定 | `lib/engine/guidance.js:225` 有定义、`lib/engine/dispatch.js:87` 有 import，**全仓 0 处调用** | 二选一未定：接主路径（`preset` 态落地时）或删 |
| 4 | 判据强度两处（FYI-3/4） | `type` 键断言恒真、`AC-9b` 自比对 | 属判据强度、非行为缺陷；未做 |
| 5 | `system` 成功时层级内容双份（+1522 B） | persona 与任务包各一份 | **接受不消除**：消除会让同一 lane 两档任务包不同形，与 `AC-6d` 冲突 |

### 21.6 同节观察：`arch-check` 的红与本批无关（跨批既有）

`comms -> state` 由 `544c063`（`D-1` lane id 放行的收敛手段：删掉 `mailbox` 自带正则、改消费 `state/constants.js#assertLaneId`+`laneSlug`）引入，
不是本批三个提交造成的。处置两案（甲：`.punky/arch.yml` 白名单增列；乙：helper 提 `lib/` 顶层共享件）**用户 2026-12-09 跳过未裁**
⇒ 按纪律「跳过不算许可」，**不落地**，维持红。

### 21.7 本节判据（可重跑，`cwd` = 仓根）

| 判据 | 命令 | 期望读数 |
| --- | --- | --- |
| 本批台账已回写 | `grep -c 'layer-guidance-impl-20261208' openspec/ledgers/tech-debt-ledger-20261021.md` | > 0（本节） |
| 回归网仍绿 | `cd packages/dsh-punky-swarm && npm test` | `结论：GREEN（exit=0）`；`tests` 段并发 270 / 串行 12；`failNames=[]` |
| 架构棘轮仍红（既有） | `cd packages/dsh-punky-swarm && node scripts/arch-check.mjs` | 头行 `allowedPairs=76`；违规仅 `comms -> state` 一条 |
| 死绑定仍在 | `grep -rn 'collectGuidance(' packages/dsh-punky-swarm/lib \| grep -v 'guidance.js:225' \| wc -l` | **0** |
| 轨二旧键仍在 | `node -e "console.log(Object.keys(require('./packages/dsh-punky-swarm/baselines/run-baseline.json').track2).join(','))"` | `checks,exitCode,ok,specCount,summary` |

## 二十二、发布债：0.6.7 安装行去钉后仓侧 tarball 与线上不同形（2026-12-12 · **无批次**，Leader 直做）

**债的形态**：用户裁决「README 三处去 tag 钉 + 只推 git、不 bump 版本号」，故 `main` 上出现 `packages/dsh-punky-swarm/README.md` 的改动，而该文件在发布面内（根 `package.json#files` 列 `packages/dsh-punky-swarm/README.md`；根 `README.md` / `README.en.md` 另由 npm 默认规则一并入包）⇒ **仓侧 `npm pack` 产物与线上 0.6.7 tarball 不同形**。

**实测读数（可重跑，`cwd` = 仓根）**：

| 判据 | 命令 | 读数 |
| --- | --- | --- |
| 文件数同形 | `npm pack --pack-destination <tmp>` → `tar -xzf *.tgz` → `find package -type f \| wc -l` | 仓侧 **323** ＝ 线上 0.6.7 **323** |
| 内容差异面 | `diff -rq <仓侧解包> <线上 0.6.7 解包>` | **3 件**，且**全为 README**：`README.md` / `README.en.md` / `packages/dsh-punky-swarm/README.md`；其余 **320 件逐字相同** |
| 线上发布源未变 | `npm view dsh-punky-swarm@0.6.7 dist.shasum` | `09a01a9e334b49c6e861051f2bf24d115bb5f766`（＝ 0.6.7 `npm publish` 输出） |

**已知后果**：npm 页（registry 上的 README 渲染）在下次发版前仍显示装 `#v0.6.0` 的旧命令；GitHub 首页与英文页已更正。

**清理路径**：下次发版（0.6.8 及以后）自然同形，无需专门动作。因安装行已去钉，此后 README 不再随版本过期，本类债不应再产生。

**未采用的两条替代路径（备查）**：① 顺带发 0.6.8 —— 一次性把 npm 页修正，但要多一个版本号与一条 CHANGELOG；② 只改根两份 README、包内 README 不动 —— 无债，但 npm 页继续错误。
