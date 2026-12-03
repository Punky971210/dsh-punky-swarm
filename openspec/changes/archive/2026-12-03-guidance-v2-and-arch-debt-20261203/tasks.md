# Tasks

> 本 change 是追溯性收编，全部任务在 `c5198eb..07a20f8` 已落地并勾选。每条都写明**怎么核**
> （命令 / 读数 / 产物），不写"应该是绿的"这类无操作性的判据。

## 1. 呈现规范与编号台账（提交 `6e40e82` / `69d0643`）

- [x] 1.1 `~/.dsh/AGENTS.md` 增「禁只写编号（全场合）」条，写明「编号必须同行带一句话实质 + 可核锚点、
      只给编号或写见上/同上按未读处理」——验证：`Select-String -Path ~/.dsh/AGENTS.md -Pattern '禁只写编号'`
      命中 1 行且该行同时含「实质」「锚点」两个词。
- [x] 1.2 `~/.dsh/AGENTS.md` 增「验收判据只规定怎么核、不规定核出什么」条，写明禁止分布约束与三类允许约束
      ——验证：同上 grep `验收判据只规定` 命中，且同行可见「分布约束」字样。
- [x] 1.3 新建 `skills/software-team/references/templates/gap-list.md` 唯一骨架（`## 汇总` → `## blocking`
      → `## followup` → `## 验收结论`，五项列 + 每条四要素）——验证：`Select-String -Path <该文件>
      -Pattern '^## '` 命中恰 4 行且顺序如上。
- [x] 1.4 `docs/label-ledger.md` 编号台账入仓，`.gitignore` 加不忽略行——验证：`git ls-files docs/label-ledger.md`
      有输出，且 `git check-ignore -v docs/label-ledger.md` 退出码非 0。
- [x] 1.5 细则面 `references/discipline.md` 的 P5 三处"只写元数据 / 只报关键状态 / 参数最小化"各加实质限定语，
      与常驻面 `#§0y` / `#§0z` 不再互斥——验证：`Select-String -Path <discipline.md> -Pattern '只写元数据'
      返回 3 处命中，逐处含"实质"或"锚点"或"命令"之一。

## 2. 常驻指引瘦身与工具描述去沿革（提交 `ab70bb4` / `b42f037` / `cd7b657`）

- [x] 2.1 `cordis.patch.yml` 的 persona 由 33 条改为 N1–N12，索引行写「纪律索引（12 条）」，
      仅保留 `#§0y` / `#§0z` 两个指针——验证：`Select-String -Path packages/dsh-punky-swarm/cordis.patch.yml
      -Pattern '^\s*N\d+\. '` 命中 12 行、编号连续；且 `-Pattern '纪律索引（12 条）'` 命中 1 行。
- [x] 2.2 `presets/punky-preset/agent.cordis.yml` 镜像同步，两侧逐字同文——验证：取出两侧 persona 块求
      sha256 相等（本次实测 `identical=True`），且两侧 `N12` 行均在场。
- [x] 2.3 条数与篇幅收口：注入正文 2,086 字符、单条最长 230（限 260）——验证：脚本切出 N1–N12 块后
      `Length` 求和 = 2,086；逐条 `Length` 最大值 = 230。
- [x] 2.4 30 件工具 `description` 去沿革（只留当前契约），A 档改写后合计 **7,256** 字符——验证：
      切出各 `lib/tools/*.js` 的 `toolSpec(` 块后累加 `description` 长度 = 7,256（逐文件读数 handoff 3/1107、
      member 5/1218、owns 1/651、lane-worktree 4/1053 等，共 30 件）；且 `Select-String -Pattern '原为|后改为|此前是'`
      在工具描述面命中 0。（原写「7,481」既无复算命令又与实测不符，按审核批 `GAP-02` 订正为 7,256；Δ225 之差未追。）
- [x] 2.5 `handoff_view` 描述补回「存量批回 `legacy:true` 表示门放行」语义（a1 判定该批唯一 fail：
      必要语义丢失）——验证：`Select-String -Path lib/tools/handoff-tools.js -Pattern 'legacy'` 命中，
      且同处可见「门放行」或「放行」。
- [x] 2.6 persona N6 显式点名 `member_set_status` 与 `member_settle` 两个结算工具——验证：
      `Select-String -Path cordis.patch.yml -Pattern 'member_set_status'` 与 `-Pattern 'member_settle'`
      各命中 ≥1（N6 所在行内）。
- [x] 2.7 **两件黄金基线随任务包规则文本刻意重冻，授权在此登记**（CR-12 例外条款要求的四件套对应件）：
      `test/checkpoint-resume-wire.test.js` 的 `NEUTRAL_SHA256` 换新、字节数 `2127 → 2229`；
      `test/inject-budget.test.js` 的 `GOLDEN_COMPOSE` `bytes 2650 → 2752`。
      **对应改动** = `lib/engine/dispatch-taskpack.js`（提交 `6e40e82`）把 worker 任务包规则文本增 +102 B
      （加「不搬产物正文原文——实质必留：改了什么/验了什么/结论 ＋ 锚点」），三数算术自洽：
      `2229−2127 = 2752−2650 = 102`。**重冻理由** = 判据守的是「任务包与注入预算的可复现性」，规则文本
      刻意变更后旧期望必然失配，不重冻会假红；**影响面** = 仅这两件守卫的期望常量，产品行为无变化。
      **代价（须知情）** = 重冻后这两条从「拦行为回归」退化为「记录当前输出」——本批之后若有人再改
      任务包文案，它们不会红。为此本批不新增替代守卫（见 design Non-Goals），风险由审核镜与人读承担。
      ——验证：`node --test test/checkpoint-resume-wire.test.js test/inject-budget.test.js` 全绿；
      `git show --stat 6e40e82 -- lib/engine/dispatch-taskpack.js` 可见该 +102 B 改动。

## 3. 判据面退役（提交 `8b49a06` / `8611647`）

- [x] 3.1 删 `test/retired-locks.test.js`（624 行 / 10 用例）与 `test/hygiene-comment-literals.test.js`
      （130 行 / 1 用例），**不建替代护栏**——验证：`Test-Path` 两文件均为 False；且
      `git show --stat 8b49a06` 显示两文件为删除（非改名）。
- [x] 3.2 清理连带引用：`test/accept-pack2-vocabulary.test.js` 13 处、`ts-gate-face` / `verify-mount` /
      `gate-flows` 三件叙述——验证：`git grep -n 'retired-locks\|hygiene-comment-literals' --
      packages/dsh-punky-swarm ':!packages/dsh-punky-swarm/reports' ':!packages/dsh-punky-swarm/test/_archive'`
      在**活面**命中 0 行。（`reports/` 历史审计报告与 `test/_archive/` 按设计保留旧串 —— 把历史面算进
      活面会让本判据天生跑不过，属判据面域写错，见审核批 `GAP-01`/`MP-12`。）
- [x] 3.3 `scripts/README.md` 的 asset-ratio 按删除后实测重锚：test 301 文件 / 76,660 行 / 比值 1.894，
      合计 331 / 89,560 / 2.213，生产占比 31.1%——验证：复跑 README 里给出的测数命令，读数逐项相等。
- [x] 3.4 `scripts/dev/probe-clean-import.mjs` 更名为 `check-clean-import.mjs`——实测**不是**纯改名：
      354 行不变，但其中 **8 行是自指文本**随改名一并改了（`TAG` 常量、文件头路径注释、用法 4 行、readout 注释），
      逻辑面零改动 ⇒ 相似度 **R097** 而非 R100——验证：`git diff --name-status c5198eb..HEAD` 显示
      `R097`；`git show -M --stat ab70bb4` 可见 `similarity index 97%`。（原判据写「R100 / 内容不变」，
      原样执行会失败；「行数不变」对、「内容不变」错，见审核批 `GAP-04`/`MP-14`。）

## 4. 架构债消红与 CI 接入（提交 `7ded2e8`）

- [x] 4.1 `scripts/arch-check.mjs` 删除无人消费的 `debtPairs` 与 `include_debt` 死键——验证：
      `git grep -c 'debtPairs\|include_debt' -- packages/dsh-punky-swarm ':!packages/dsh-punky-swarm/reports'`
      在**活面**命中 0（`reports/arch-check-jump-audit-20261202.md:3` 是历史审计报告，按设计保留旧串，
      算进活面会让本判据天生跑不过 —— 见审核批 `GAP-01`/`MP-12`）；且 `node scripts/arch-check.mjs` exit 0。
- [x] 4.2 `.punky/arch.yml` 的 `rules.debt` 段与文件头明写「仅供人读、不参与 judge()、不注入任务包」，
      并给出复算命令而非再产一次性快照——验证：该段可见「仅供人读」且可见 `exec/debt.md` 复算指针。
- [x] 4.3 新增 4 条 `allowed` 白名单，每条带三段式理由（依据面 / 反证面 / 方向与上限）——验证：
      `node scripts/arch-check.mjs` 报 `allowedPairs` 增量与新增条数一致、exit 0；逐条理由行三段齐全。
- [x] 4.4 `.github/workflows/ci.yml` 新增 arch-check 独立 step，`working-directory` 为
      `packages/dsh-punky-swarm`，位置在 `Run tests` 之前——验证：`Select-String -Path .github/workflows/ci.yml
      -Pattern 'arch-check'` 命中，且其行号小于 `-Pattern 'Run tests'` 的行号。
- [x] 4.5 `node scripts/arch-check.mjs --self-test` 六项全 GREEN——验证：命令 exit 0 且输出含 `6/6`。

## 5. 成员身份（提交 `7ded2e8`）

- [x] 5.1 `lib/engine/dispatch-core.js` 新增 `workerNameOf(batchId, lane)`，产出宿主合法串
      `<slug(lane)>-<sha256(batchId)[0:4]>`，长度 ≤32、首字符字母、≠`lead`——验证：
      `node -e` 复算 `punky-skill-merge-20261203` → `224b` 与活体 worker 名 `p1-spec-224b` 尾段一致。
- [x] 5.2 `lib/provider-dsh/agent.js` 把 name 带到宿主 activation spec 顶层（flat 与 nested 两种 spec 各带一份），
      撞名 `DUPLICATE_AGENT_NAME` 时剥 name 重试一次——验证：`node --test test/worker-name.test.js`
      6 用例全绿（含 N-5 顶层带 name、N-6 撞名 fail-open）。
- [x] 5.3 lane `label` 格式**不动**（`labelOf` / `labelPartsOf` 逆函数锚 + 既有测试锁）——验证：
      `git show 7ded2e8 -- lib/engine/dispatch-bind.js` 无输出（该文件未被本批修改）。

## 6. 锚与留档（提交 `07a20f8`）

- [x] 6.1 `.punky/arch.yml:11` 与 `scripts/arch-check.mjs` 的 `rules.debt` 锚由行号 `:143` 改为
      「文件末尾的 `debt:` 段」——验证：`git grep -n 'arch.yml:143' -- packages/dsh-punky-swarm
      ':!packages/dsh-punky-swarm/reports'` 在**活面**命中 0（`reports/arch-check-jump-audit-20261202.md:418`
      是历史审计报告原文，按设计保留 —— 见审核批 `GAP-01`/`MP-12`）；
      `Select-String -Pattern '末尾的 \`debt:\` 段'` 两处各命中 1。
- [x] 6.2 `member.dispatch` 写入点上方留档：事件不带 `name` 的两条依据 + 重评触发条件——验证：
      `Select-String -Path lib/engine/dispatch-core.js -Pattern 'FU-2'` 命中，且同块含「可复算」与「判定输入」。

## 7. 集成验证

- [x] 7.1 全量回归在**统一提交后**跑（premise 类判据必须干净树）：`npm test` exit 0、六段全 GREEN
      （tests / evidence-guard / check-memory-caliber / @--selftest / check-skill-frontmatter /
      check-provider-caps），`failNames=[]`、`newRed=[]`。
- [x] 7.2 代码索引更新到 HEAD：codegraph `sync` 与 code-review-graph 增量均指向 `07a20f8`
      （后者 `head_matches_build: true`）。

## Workflow follow-up

- 本 change 的代码审核由 `sdflow-code-review` 执行，报告落 `code-review-report.md`。
- 审核通过后按项目要求走 archive，把两个新 capability 收编进 `openspec/specs/`。
