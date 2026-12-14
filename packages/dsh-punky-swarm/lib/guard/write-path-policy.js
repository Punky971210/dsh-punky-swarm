/*
Copyright (C) 2025-2026 Punky

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/

// @ts-check

// 写通道路径域**策略登记表**（写通道鉴权 · 唯一登记真源）。
//
// 判据源（批次 `punky-write-channel-20261126`）：
//   · `plan/four-channels-escape.md` §需求 R-1…R-8（四条写通道测绘）
//   · `plan/whitelist-spec.md` §方案①（D1–D12 路径域）/ §②（三档策略）/ §④（不可区分错误）/ §5.1（登记表）
//
// ── 分工裁决（用户 2026-11-26 澄清，优先于 p2 的易误读表述）────────────────────────────────
//   运行期准入 = **黑名单**（`presets/hook-rules/l3-tool-ban.json` 的 `toolBan` 面，2026-09-14 用户裁决）
//                + **路径域白名单**（D1–D12，域外 deny）+ **D12 兜底 deny**。
//   本表**不是**运行期工具白名单：未登记工具**不会**因「未登记」被拒；只有当它的写目标落到域外时，
//   才按 D12 拒（那条判据是「路径不在可写域」，不是「工具不在白名单」）。
//   「未登记即红」只发生在**测试期**完备性探针（`e2-probe-suite` 承接）——这是 p2 §5.4 显式的分工裁决，
//   理由：未登记时无法判断它是不是写类，一律 deny 会误杀只读工具。
//
// ── 本文件的边界 ──────────────────────────────────────────────────────────────────────
//   纯数据 + 纯函数（零 IO、零宿主依赖）。判定实现（词法域判 / 收据 / waterfall 接线）在
//   `./write-path-guard.js`；本文件只被它与本文件的自检函数消费。
import { SUITE_TOOLS } from '../engine/suite.js';

/** 本面拒因的唯一对外码前缀（L-4：不新增任何「因何被拒」的可区分码）。 */
export const WRITE_PATH_DENIED = 'write-path-denied:';

/** 收据来源标识（写进 `receipt.source`；与 A/B/C 三通道的来源并列，不合并、不改义）。 */

/**
 * 策略行取值域（P-0 自洽面）。
 *
 * `verdict` 五值的**运行期**语义（纪律：不要把「有登记」读成「在拦」）：
 *   · `domain`      = 本面按 D1–D12 路径域判 —— 前提是该工具运行期真的派发 `fs/*-intent`；
 *   · `deny`        = 本面在 `tools/pre-execute` 面直接拒（本地无路径可判的通道）；
 *   · `defer`       = 本面委托给**另一既有判据面**；委托对象必须在 `reason` 里点名（点不出名字就别用本值）；
 *   · `unenforced`  = **本面运行期没有接管挂点**：写入发生在服务层 / 插件内直写 `node:fs`，
 *                     永不派发 `fs/*-intent`，插件内也没有本面（D1–D12）的路径判据
 *                     ⇒ 登记为了「工具面分类闭合」+「缺口可机检」，**不表示已拦**（GAP-WP-01）；
 *   · `engine`      = 写入不经工具参数面（治理套件 / 远端执行）⇒ 结构性豁免。
 *
 * 新增取值**必须同步本数组**，否则 P-0（`writePathPolicyShapeViolations`）逐行报「.verdict 非法」，并被 E2-1 锁红。
 */
const WRITE_PATH_FACES = Object.freeze(['file-path', 'shell-text', 'code-text', 'none']);
const WRITE_PATH_VERDICTS = Object.freeze(['domain', 'deny', 'defer', 'unenforced', 'engine']);
const WRITE_PATH_SUBJECTS = Object.freeze(['any', 'root', 'derived']);

/** MCP 前缀行（`mcp__*` 动态无界，不逐件登记；前缀行仅允许 1 条，理由见 reason 字段）。 */
const WRITE_PATH_MCP_PREFIX = 'mcp__*';

/**
 * 域 id → 收据 `ruleRefs` 条目（内部裁决面用，**不进模型可见串**，L-4）。
 * 形态：`D3` → `WP-D03`（与 p2 §② 的 `ruleRefs: ['WP-D03']` 同形）。
 * @param {string} domainId 域 id（`D1`…`D12`）
 * @returns {string}
 */
export function domainRefOf(domainId) {
  const m = /^D(\d{1,2})$/.exec(String(domainId ?? ''));
  if (m === null) return 'WP-D12';
  return 'WP-D' + String(Number(m[1])).padStart(2, '0');
}

/**
 * 模型可见拒绝串（**逐字模板**，p2 §④）。单调用内除 `<tool>` 外恒等 ⇒ L-3 由构造保证；
 * 串内不含存在性词汇（L-2）、不含引擎绝对根（L-5）、只有一枚码（L-4）。
 * @param {string} toolName
 * @returns {string}
 */
export function writePathDeniedText(toolName) {
  const tool = typeof toolName === 'string' && toolName.length > 0 ? toolName : '(unknown)';
  return (
    WRITE_PATH_DENIED + ' ' + tool + ' 的目标路径不在本会话的可写域内。\n' +
    '可写域 = 本批产物根、本人 lane 工作树（工作区面另需会话直做权限）。\n' +
    '批次真源、锁、引擎配置、收据与证据台账、归档、通信落盘一律不可经工具面写入。\n' +
    '如属正当产物：改写到产物根 / 工作树之下的相对路径；如属治理状态：改用 wave_plan / member_settle / batch_phase 等治理工具。'
  );
}

// ── 显式策略行（exec / 宿主面）────────────────────────────────────────────────────────
// 每行五要素：tool（唯一键）/ face（怎么取路径）/ pathParams / verdict（五值，语义见上方取值域注释）/ subject
//   + reason（为何这样裁，≥12 字）/ evidence（证据锚：宿主 file:line 或 host:registry）。
const EXPLICIT_ROWS = Object.freeze([
  // ① 四条写通道里被 p1 判为「零覆盖」的三条 fs 面：路径判定挂在 fs/{write,edit,delete}-intent。
  {
    tool: 'write', face: 'file-path', pathParams: ['file_path'], verdict: 'domain',
    reason: 'A-1 直写批次 JSON 的主通道，落点须落在 D1/D2（root 会话另含 D11）',
    evidence: 'dsh-tool-fs/lib/index.js:551（asar 抽取）；intent 挂点 :609',
  },
  {
    tool: 'edit', face: 'file-path', pathParams: ['file_path'], verdict: 'domain',
    reason: '同 write：护栏把 shell 写盘引导到的目标工具，必须自带路径鉴权（R-5）',
    evidence: 'dsh-tool-fs/lib/index.js:1461；intent 挂点 :1524',
  },
  {
    tool: 'apply_patch', face: 'code-text', pathParams: [], verdict: 'domain',
    reason: '路径写在补丁文本内而非参数，逐操作经 fs/{write,edit,delete}-intent 取解析后绝对路径判定',
    evidence: 'dsh-tool-fs/lib/index.js:1385；intent 挂点 :741 / :751',
  },
  {
    tool: 'str_replace_editor', face: 'file-path', pathParams: ['path'], verdict: 'domain',
    reason: '同族 fs 写工具（走 fs/write-intent），L3 纠正文本点名的第三个在册工具',
    evidence: 'asar:node_modules/@deepseek-ai/dsh-tool-str-replace-editor/lib/index.js（`name: \'str_replace_editor\'` 声明）；fs/write-intent 挂点',
  },
  // 【GAP-WP-07 处置 · 批 punky-write-channel-20261126 · lane e4b-fix-scope】**已删**两行凑数登记：
  //   ① `str-replace-editor`（连字符）：连字符形态在本机只出现在**包名 / 插件行 id**
  //      （`@deepseek-ai/dsh-tool-str-replace-editor` / `id: tool-str-replace-editor`），
  //      从来不是工具名 —— 工具名是上一条的下划线形态（`name: 'str_replace_editor'`）。
  //      app.asar 内 `str-replace-editor` 的 5 处命中逐条核过，全部是包名/行 id 语境。
  //   ② `ops_bash`：261.3 MB `app.asar` **零命中**、活体注册面（28 名）零命中、宿主安装面（197 名/154 文件）零命中
  //      ⇒ 不在活体面。它在 **L5 等待栏**（`presets/hook-rules/l5-wait-ban.json:58` 的 L5-W04）是另一套判定面的
  //      逐条登记（2026-10-29 用户指令，`test/l5-wait-ban.test.js:117-123` 锁定），与**写路径域**判定无关 ⇒
  //      本表不再重复登记（两个判据面各自登记，不互相担保）。
  // ② shell 文本面：既有 L3-W01（file-write 启发式）+ readonly 判定仍在，本面委托（defer）。
  {
    tool: 'pwsh', face: 'shell-text', pathParams: [], verdict: 'defer',
    reason: '既有 L3-W01 文件写禁令 + readonly 判定负责；本面不重复造第二套文本启发式',
    evidence: 'presets/hook-rules/l3-tool-ban.json:26-35；lib/guard/tool-ban.js',
  },
  {
    tool: 'bash', face: 'shell-text', pathParams: [], verdict: 'defer',
    reason: '同上；bash 侧的表内条目历史缺口由 tool-ban 的 shell 工具名族归一补上（非本表职责）',
    evidence: 'lib/guard/tool-ban.js#SHELL_TOOL_FAMILY；p1 §④ G-3（bash 旁路实测）',
  },
  {
    tool: 'win_bash', face: 'shell-text', pathParams: [], verdict: 'defer',
    reason: '持久 bash 工具（载荷键 command）；与 pwsh/bash 同栏委托既有 shell 文本判定面（L3-W01 + readonly 判定）',
    evidence: 'lib/guard/tool-ban.js#SHELL_TOOL_FAMILY + #COMMAND_ARG_KEYS（win_bash → command）；lib/tools/readonly.js#SHELL_TOOLS',
  },
  // 【洞 A 修复 · 批 punky-r1-and-holes-20261129 · lane e1-holes】本行的 `defer` 此前是**空头委托**：
  //   委托对象在「名字侧」（`SHELL_TOOL_FAMILY` 不含 `terminal_send`）与「取参侧」（只读 `args.command`，
  //   而本工具载荷键是 `text`）两处都不接 ⇒ 这条写通道实际无人管（p0 P-3 实测 A1/A2 双发 0 违例）。
  //   已按 A-甲补族 + 逐工具取参键表（`tool-ban.js#SHELL_TOOL_FAMILY` / `#COMMAND_ARG_KEYS`）⇒ 委托已接通。
  //   残留（**堵不住**，须按其读）：`terminal_send{submit:false}` 分次输入可把一条写命令拆成两次 send，
  //   任一次都不构成完整命令 ⇒ 单次文本判定天然不覆盖，只能靠 `lane_checkpoint` 的 `git add -A` 事后取证。
  {
    tool: 'terminal_send', face: 'shell-text', pathParams: [], verdict: 'defer',
    reason: '把命令送进持久终端（间接写通道），委托既有 shell 文本判定面；该委托已接通（族归一 + 取参键 text），残留为 submit:false 分次输入',
    evidence: 'lib/guard/tool-ban.js#SHELL_TOOL_FAMILY（族含 terminal_send）+ #COMMAND_ARG_KEYS（terminal_send → text）；批 punky-r1-and-holes-20261129/lane e1-holes',
  },
  // ③ 进程内拦不住的一条：独立 Node 进程（R-4 / Leader 裁决覆盖 p2 的 defer@root）。
  {
    tool: 'run_code', face: 'code-text', pathParams: [], verdict: 'deny',
    reason: 'PTC 在独立 Node 进程内求值，宿主进程内的 fs 判定够不到子进程 ⇒ 一律 deny（root 与 derived 同判）',
    evidence: 'dsh-ptc-runtime-node/lib/index.js:1147（confine 分支）；plan/probes/probe-ptc-child.mjs',
  },
  // ④ 无本地落点 / 落点由宿主 git 侧完成的执行型工具（engine：写入不经工具参数面）。
  {
    tool: 'workflow', face: 'code-text', pathParams: [], verdict: 'engine',
    reason: '脚本 guest 在宿主进程内求值且无 node:fs 能力（p1 X-1）；其内部工具调用各自再过本门',
    evidence: 'p1 §6 附加面（X-1 实测：dynamic import 失败）',
  },
  {
    tool: 'ralph', face: 'none', pathParams: [], verdict: 'engine',
    reason: '调度循环，本地无路径参数；其子轮的工具调用各自再过本门',
    evidence: 'host:registry（ralph 工具）',
  },
  {
    tool: 'ssh_exec', face: 'shell-text', pathParams: [], verdict: 'engine',
    reason: '命令在远端主机执行，本地无落点（远端写不在本地路径域）',
    evidence: 'host:dsh-ssh（ssh_exec / ssh_cluster）',
  },
  {
    tool: 'ssh_cluster', face: 'shell-text', pathParams: [], verdict: 'engine',
    reason: '同 ssh_exec：远端并发执行，本地无落点',
    evidence: 'host:dsh-ssh',
  },
  {
    tool: 'ssh_upload', face: 'file-path', pathParams: ['localPath'], verdict: 'engine',
    reason: '本地路径是**读**侧（上传源），写发生在远端 ⇒ 不属本面的写判定',
    evidence: 'host:dsh-ssh（ssh_upload.localPath）',
  },
  // 【GAP-WP-01 · 批 punky-wave2-fixes-b-20261126 · lane f2-wp01-label】**诚实标签**：
  //   原登记 `verdict:'domain'`（字面 = 本面按路径域判）与运行期能力不符 —— sftp 直传本地，永不派发
  //   `fs/*-intent`，插件内也没有本面的路径域判据 ⇒ 标签看起来在拦、实际不拦。改 `unenforced`。
  //   `face` / `pathParams` 一字不动（P-0 的 `face==='file-path' ⇔ pathParams 非空`，清空会双条违规）。
  //   下一批落点候选见 GAP-WP-02（产物 §4）。
  {
    tool: 'ssh_download', face: 'file-path', pathParams: ['localPath'], verdict: 'unenforced',
    reason: 'GAP-WP-01：本面运行期无接管挂点 —— sftp 直传本地（node:fs createWriteStream / sftp.fastGet），不派发 fs/*-intent，插件内无 ctx.fs 与路径域判据 ⇒ 标未接管，不表示已拦',
    evidence: 'dsh-ssh/lib/index.js:2888(name) → :1301(fastGet) → :1445/:1436(sftp.fastGet)；:2 顶部 node:fs；实测 fs-intent 串 0 处 / .waterfall( 0 处 / ctx.fs.* 0 处',
  },
  // 宿主工作树工具已改名：旧名 `create_worktree` 不在当前宿主工具表，现名 `enter_worktree`
  //   （仅改名、判定口径不变：仍由宿主 git 子进程创建，不经参数面写本地）。
  {
    tool: 'enter_worktree', face: 'none', pathParams: [], verdict: 'engine',
    reason: '工作树由宿主 enter_worktree 创建（git 子进程），不经工具参数面写本地文件',
    evidence: 'host:registry（enter_worktree）',
  },
  // ⑤ 宿主办公件 / 媒体落盘工具（本地写，路径参数名取自各自 schema）。
  //
  // 【GAP-WP-01 · 批 punky-wave2-fixes-b-20261126 · lane f2-wp01-label】以下六行由 `domain` 改 `unenforced`。
  //   为什么：这六个工具**运行期收不到**本面的三条 `fs/*-intent`。`installWritePathGuard` 只挂
  //   `['fs/write-intent','fs/edit-intent','fs/delete-intent']`（`write-path-guard.js:84/:393-400`），
  //   而 intent 由宿主**工具体**在自己的 `execute()` 内 dispatch，`ctx.fs` **服务本身不派发**
  //   ⇒ 办公件走 `ctx.fs.writeText(target, text, void 0, ...)`（intent 实参 `void 0`）、comfyui 走
  //   `node:fs` 直写，两者都不经过本面。故原 `domain` 标签字面「按路径域判」是假面。
  //   为什么不用 `defer`：`defer` 在本表里的既定语义是「本面委托给**另一既有判据面**，委托对象在
  //   reason 里点名」。办公件确有一面（`resolveOfficePath().assertLexicallyWithin` 的会话工作区词法
  //   约束 + 宿主 `sandboxPolicy`），但它不是 D1–D12 的替代判据；`comfyui_fetch_output` 更是**点不出
  //   任何委托面**（未给 targetDir 时直接落宿主默认下载目录）。硬套 `defer` = 把假标签换个更隐晦的写法。
  //   为什么不用「保留 domain + enforced:false」：主标签仍写 `domain`，读的人先看到「在拦」
  //   ⇒ 与「宁可标未管控，也不留看起来在拦的假标签」相悖。
  //   为什么只改 verdict 不改 face/pathParams：P-0 要求 `face==='file-path' ⇔ pathParams 非空`，
  //   顺手清空 pathParams 会同时触发两条违规（R-4）。`tool` 不动 ⇒ `WRITE_PATH_HOST_CENSUS` 与 P-3 恒绿。
  //   下一批落点候选见 GAP-WP-02（产物 §4）：唯一可能的运行期挂点是各工具的 `tools/pre-execute`。
  {
    tool: 'excel_create', face: 'file-path', pathParams: ['path'], verdict: 'unenforced',
    reason: 'GAP-WP-01：本面运行期无接管挂点 —— 走 ctx.fs.writeText（服务层落盘，intent 实参 void 0），不派发 fs/*-intent；办公件自带的会话工作区词法约束属另一判据面，替代不了 D1–D12',
    evidence: 'dsh-office-tools/lib/index.js:880(name) → :483/:485(saveOfficeText → ctx.fs.writeText(...,void 0,...))，调用点 :951；另一面 :438-450(assertLexicallyWithin)；实测 fs-intent 串 0 处 / .waterfall( 0 处',
  },
  {
    tool: 'excel_update', face: 'file-path', pathParams: ['path'], verdict: 'unenforced',
    reason: 'GAP-WP-01：same as excel_create —— 服务层落盘、无 fs/*-intent；改写面与新建面同一写入口，因此同样判不到',
    evidence: 'dsh-office-tools/lib/index.js:1033(name) → :483/:485(saveOfficeText)，调用点 :1135；实测 fs-intent 串 0 处',
  },
  {
    tool: 'word_create', face: 'file-path', pathParams: ['path'], verdict: 'unenforced',
    reason: 'GAP-WP-01：本面运行期无接管挂点 —— .docx 由办公件服务层落盘，不派发 fs/*-intent，本面判不到',
    evidence: 'dsh-office-tools/lib/index.js:2234(name) → :483/:485(saveOfficeText)，调用点 :2305；实测 fs-intent 串 0 处',
  },
  {
    tool: 'word_update', face: 'file-path', pathParams: ['path'], verdict: 'unenforced',
    reason: 'GAP-WP-01：本面运行期无接管挂点 —— 与 word_create 同一写入口，服务层落盘、无 fs/*-intent',
    evidence: 'dsh-office-tools/lib/index.js:1958(name) → :483/:485(saveOfficeText)，调用点 :2040；实测 fs-intent 串 0 处',
  },
  {
    tool: 'ppt_create', face: 'file-path', pathParams: ['path'], verdict: 'unenforced',
    reason: 'GAP-WP-01：本面运行期无接管挂点 —— .pptx 由办公件服务层落盘，不派发 fs/*-intent，本面判不到',
    evidence: 'dsh-office-tools/lib/index.js:1735(name) → :483/:485(saveOfficeText)，调用点 :1825；实测 fs-intent 串 0 处',
  },
  {
    tool: 'comfyui_fetch_output', face: 'file-path', pathParams: ['targetDir'], verdict: 'unenforced',
    reason: 'GAP-WP-01：本面运行期无接管挂点 —— node:fs 直写（mkdirSync + writeFileSync），且未给 targetDir 时落宿主默认下载目录（连参数面都没有）⇒ 标未接管',
    evidence: 'dsh-comfyui/lib/tools.js:1(node:fs)；:1909(targetDir 参数)；:1973-1975(缺省回落 runtime.downloadDir())；:2017 mkdirSync / :2022 writeFileSync；实测 fs-intent 串 0 处',
  },
  // ⑥ MCP 前缀行（唯一一条，防「前缀行变成万能挡箭牌」）。
  {
    tool: WRITE_PATH_MCP_PREFIX, face: 'none', pathParams: [], verdict: 'engine',
    reason: 'MCP 工具的参数面由各自 server 定义，本地路径面不适用；动态无界故用前缀行（上限 1 条）',
    evidence: 'host:registry（mcp__* 命名空间）',
  },
  // ⑦ **只读**治理工具的显式 `engine` 行（GAP-WP-08：补齐全工具面分类，spec §5.2 要求）。
  //   为什么 `engine`：它们**不产生写意图**（无路径参数、不经 fs intent）⇒ 不占路径域；
  //   登记只为让「活体注册面 28 名」在分类面上闭合（此前 8 名未分类）。
  //   反例纪律：`reason` 里不得写成「已审计无风险」这类断言 —— 这只是分类，不是安全证明。
  //   名单的**自校验**由 e2 探针 P-3 承担（登记了不在 census 的名字 ⇒ 必红）。
  {
    tool: 'batch_status', face: 'none', pathParams: [], verdict: 'engine',
    reason: '只读：批状态查询，无写路径参数 ⇒ 不占路径域（分类登记，非放行面）',
    evidence: 'S3a 活体注册面（e2 探针 E2-A5 读数）；lib/tools/query-tools.js',
  },
  {
    tool: 'taskpack_for', face: 'none', pathParams: [], verdict: 'engine',
    reason: '只读：lane 任务包取件，无写路径参数 ⇒ 不占路径域（分类登记，非放行面）',
    evidence: 'S3a 活体注册面（e2 探针 E2-A5 读数）；lib/tools/query-tools.js',
  },
  {
    tool: 'handoff_view', face: 'none', pathParams: [], verdict: 'engine',
    reason: '只读：入边交接视图，无写路径参数 ⇒ 不占路径域（分类登记，非放行面）',
    evidence: 'S3a 活体注册面（e2 探针 E2-A5 读数）；lib/tools/handoff-tools.js',
  },
  {
    tool: 'task_pool', face: 'none', pathParams: [], verdict: 'engine',
    reason: '只读：公共池视图，无写路径参数 ⇒ 不占路径域（分类登记，非放行面）',
    evidence: 'S3a 活体注册面（e2 探针 E2-A5 读数）；lib/tools/task-tools.js',
  },
  {
    tool: 'artifact_types', face: 'none', pathParams: [], verdict: 'engine',
    reason: '只读：产物类型注册表，无写路径参数 ⇒ 不占路径域（分类登记，非放行面）',
    evidence: 'S3a 活体注册面（e2 探针 E2-A5 读数）',
  },
  {
    tool: 'gate_status', face: 'none', pathParams: [], verdict: 'engine',
    reason: '只读：门禁状态查询，无写路径参数 ⇒ 不占路径域（分类登记，非放行面）',
    evidence: 'S3a 活体注册面（e2 探针 E2-A5 读数）；lib/tools/query-tools.js',
  },
  {
    tool: 'lane_checkpoint_status', face: 'none', pathParams: [], verdict: 'engine',
    reason: '只读：checkpoint 序列查询，无写路径参数 ⇒ 不占路径域（分类登记，非放行面）',
    evidence: 'S3a 活体注册面（e2 探针 E2-A5 读数）；lib/tools/query-tools.js',
  },
]);

// ── 引擎治理套件写工具（S1 派生，禁手抄）──────────────────────────────────────────────
// 派生源 = `lib/engine/suite.js#SUITE_TOOLS` 的 `write === true` 位（与 WRITE_FAMILY 同源）。
// 语义：它们的写入全部发生在引擎代码内（`store.writeBatch` / `lock.acquire` / `receipt-store` /
// `verify/evidence` / `asset_claim` 复制 / `lane_worktree_merge` 的 git 调用）⇒ **不在工具参数面**
// ⇒ 轴一「结构性豁免」：登记为 `engine` 是为了让测试期完备性探针能把它归到「已分类」，而不是运行期放行面。
function engineRows() {
  const explicit = new Set(EXPLICIT_ROWS.map((r) => r.tool));
  return SUITE_TOOLS
    .filter((t) => t.write === true && !explicit.has(t.name))
    .map((t) => Object.freeze({
      tool: t.name,
      face: 'none',
      pathParams: Object.freeze([]),
      verdict: 'engine',
      reason: '治理套件写工具：写入由引擎代码完成（不经工具参数面）⇒ 结构性豁免，不在路径判定面',
      evidence: 'lib/engine/suite.js#SUITE_TOOLS write 位（' + t.name + '）',
    }));
}

/** 策略登记表（冻结）。顺序：显式行在前，S1 派生行在后。 */
export const WRITE_PATH_POLICY = Object.freeze([...EXPLICIT_ROWS, ...engineRows()]);

/**
 * 宿主写类工具的**显式 census 子集**（S3 的最小可机检面）。
 *
 * 为什么需要它：`EXEC_TOOLS`（S2）与 `SUITE_TOOLS`（S1）都不含 p1 点名的 `apply_patch` /
 * `str_replace_editor` / 办公件 / 媒体落盘工具 —— 而 R-3 要求覆盖 `apply_patch`，p2 §5.1 样本又把
 * 办公件登记为 domain。⇒ 反向完备（P-3「登记了 census 不存在的工具」）若只拿 S1∪S2 当 census，
 * 会与 R-3 直接冲突（把必须覆盖的工具判成「凑数登记」）。本常量把宿主面显式列出，
 * 供完备性探针以 `S1 ∪ S2 ∪ WRITE_PATH_HOST_CENSUS` 为 census（口径差异已在 e1 产物登记）。
 */
const WRITE_PATH_HOST_CENSUS = Object.freeze([
  'apply_patch', 'str_replace_editor',
  'excel_create', 'excel_update', 'word_create', 'word_update', 'ppt_create',
  'ssh_download', 'comfyui_fetch_output', 'terminal_send', 'enter_worktree',
]);

/**
 * 按工具名 + 主体查策略行。查找规则（p2 §5.1）：**先精确匹配 subject 行，无则回落 any 行**；
 * 另支持 `mcp__*` 前缀行。
 * @param {string} toolName
 * @param {'root'|'derived'} [subject]
 * @param {readonly object[]} [policy] 供完备性/变异探针注入替代表（缺省 = 冻结真源）
 * @returns {object|null}
 */
export function writePathPolicyOf(toolName, subject, policy = WRITE_PATH_POLICY) {
  if (typeof toolName !== 'string' || toolName.length === 0) return null;
  const want = subject === 'derived' ? 'derived' : 'root';
  const rows = Array.isArray(policy) ? policy : [];
  const matches = rows.filter((row) => (
    row?.tool === toolName || (row?.tool === WRITE_PATH_MCP_PREFIX && toolName.startsWith('mcp__'))
  ));
  if (matches.length === 0) return null;
  return matches.find((row) => row.subject === want)
    ?? matches.find((row) => (row.subject ?? 'any') === 'any')
    ?? null;
}

/** 工具名是否已被策略表覆盖（含 `mcp__*` 前缀行）。 */
export function isClassifiedTool(toolName, policy = WRITE_PATH_POLICY) {
  return writePathPolicyOf(toolName, 'root', policy) !== null;
}

/**
 * P-0 行自洽判据（纯函数）：每行 tool 非空、face/verdict 在取值域、reason ≥12 字、evidence 非空、
 * `face='file-path'` ⇔ `pathParams` 非空、（tool, subject）唯一。
 * @param {readonly object[]} [policy]
 * @returns {string[]} 违规描述（空 = 自洽）
 */
export function writePathPolicyShapeViolations(policy = WRITE_PATH_POLICY) {
  const problems = [];
  if (!Array.isArray(policy)) return ['P-0 策略表不是数组'];
  const seen = new Set();
  policy.forEach((row, i) => {
    const at = 'P-0[' + i + '](' + String(row?.tool) + ')';
    if (row === null || typeof row !== 'object') { problems.push(at + ' 不是对象'); return; }
    if (typeof row.tool !== 'string' || row.tool.length === 0) problems.push(at + '.tool 缺失');
    if (!WRITE_PATH_FACES.includes(row.face)) problems.push(at + '.face 非法: ' + String(row.face));
    if (!WRITE_PATH_VERDICTS.includes(row.verdict)) problems.push(at + '.verdict 非法: ' + String(row.verdict));
    if (row.subject !== undefined && !WRITE_PATH_SUBJECTS.includes(row.subject)) {
      problems.push(at + '.subject 非法: ' + String(row.subject));
    }
    const params = row.pathParams;
    if (row.face === 'file-path') {
      if (!Array.isArray(params) || params.length === 0) problems.push(at + '.pathParams 须为非空数组（face=file-path）');
    } else if (!Array.isArray(params) || params.length !== 0) {
      problems.push(at + '.pathParams 须为空数组（face≠file-path）');
    }
    if (typeof row.reason !== 'string' || row.reason.trim().length < 12) problems.push(at + '.reason 不足 12 字');
    if (typeof row.evidence !== 'string' || row.evidence.trim().length === 0) problems.push(at + '.evidence 为空');
    const key = String(row.tool) + '\u0000' + String(row.subject ?? 'any');
    if (seen.has(key)) problems.push(at + ' 重复登记（tool + subject 须唯一）');
    seen.add(key);
  });
  return problems;
}

/**
 * P-1 完备性（绿侧，纯函数）：`census` 里每个工具都必须被策略表分类。
 * @param {{census: readonly string[], policy?: readonly object[]}} input
 * @returns {string[]}
 */
export function writePathCompletenessViolations({ census, policy = WRITE_PATH_POLICY } = /** @type {any} */ ({})) {
  const list = Array.isArray(census) ? census : [];
  return list
    .filter((name) => typeof name === 'string' && name.length > 0 && !isClassifiedTool(name, policy))
    .map((name) => 'P-1 未分类工具: ' + name);
}

/**
 * P-3 反向完备（纯函数）：策略表登记的工具必须在 census 里存在（防「登记不存在的工具凑数」）。
 * 前缀行（`mcp__*`）不参与本判据（它代表一个命名空间，不是具体工具）。
 * @param {{census: readonly string[], policy?: readonly object[]}} input
 * @returns {string[]}
 */
export function writePathReverseViolations({ census, policy = WRITE_PATH_POLICY } = /** @type {any} */ ({})) {
  const set = new Set(Array.isArray(census) ? census : []);
  return (Array.isArray(policy) ? policy : [])
    .filter((row) => row?.tool !== WRITE_PATH_MCP_PREFIX)
    .map((row) => String(row?.tool))
    .filter((name) => !set.has(name))
    .map((name) => 'P-3 登记了 census 不存在的工具: ' + name);
}

/**
 * P-2 红侧变异（纯函数，供探针注入）：census 追加一个未登记的工具 ⇒ 必须被点名。
 * @param {string} fakeTool
 * @param {{census: readonly string[], policy?: readonly object[]}} input
 * @returns {string[]}
 */
export function writePathMutationViolations(fakeTool, { census, policy = WRITE_PATH_POLICY } = /** @type {any} */ ({})) {
  const name = typeof fakeTool === 'string' && fakeTool.length > 0 ? fakeTool : 'brand_new_write_tool';
  return writePathCompletenessViolations({ census: [...(Array.isArray(census) ? census : []), name], policy })
    .filter((line) => line.includes(name));
}
