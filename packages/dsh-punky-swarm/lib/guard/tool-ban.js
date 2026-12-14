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
import { TOOL_BAN_BEHAVIORS } from '../governance/config.js';
import { segmentCommands, stripStreamMerges, ASSIGN_RE, maskQuoted, headToken } from '../shell-text.js';
// 写告示表定义单点在 `lib/shell-text.js`：此处按**原符号名**别名引用（别名即该 `Set` 实例）。
// 【2026-11-11 两表独立；2026-12-01 批 punky-slim-boundary-20261201 / B01 订正计数】
//   本侧取**宽表** `WRITE_HEADS_FILE_BAN`（45 项，语义 = 「这条命令是否会写盘」）；
//   命令 gate 侧取**窄表** `WRITE_HEADS_COMMAND_GATE`（13 项，语义 = 「是否破坏性写操作」）。
//   两表**禁合并**：语义域不同，合并会把 gate 面从 13 项拉到 45 项、混淆分域（见 shell-text.js ④ 段头注）。
import { WRITE_HEADS_FILE_BAN as WRITE_HEADS, WRITE_CMDLET_RE_FILE_BAN as WRITE_CMDLET_RE } from '../shell-text.js';
// ── 已知边界（⑤-2 · 2026-11-09 裁决乙「只消重复、词表不动」+ 解释器内联写不做启发式）────────
//   本判定的语义 = **「这条命令是不是在写文件」**（窄），与 `lib/tools/readonly.js` 的
//   「这条命令有没有任何副作用」（宽）**不是同一个判定** ⇒ 词表宽窄差异是设计选择，不是漂移。
//   实测（`punky-recon-20261108/probe-5-2-readonly-vs-toolban.mjs`，46 样本）：
//     · 危险组合「本判定判写 ∧ readonly 判只读」= **0**（只读旁路漏不出本判定认得的写）；
//     · 本判定不认的两类**文件写**（已知边界，故意不补）：
//       ① `find` 宽旗标：`-fprint/-fprintf/-fls/-ok/-okdir`（只认 `-exec/-execdir/-delete/-fdelete`）；
//       ② 内层命令：`cmd /c copy a b`（写命令不在段首，不做递归展开）；
//       ③ 解释器内联写：`node -e "...writeFileSync..."` / `python -c "open(...,'w')"`。
//   为什么不补 ③：文本启发式天然漏判（换行/拼接/变量）且易误伤，做它等于给一个"看起来在拦"的假面；
//   这三类仍被 readonly 挡在**只读旁路**之外（不能借此绕过难度门），只是 `file-write` 禁令不命中。
const OUTFILE_RE = /(?<![\w-])-outfile\b/i;
const FIND_WRITE_RE = /\s-(?:exec|execdir|delete|fdelete)\b/i;
const GLOBAL_WRITE = [
    [/>/, '含重定向（> / >>）'],
    [WRITE_CMDLET_RE, '含写文件 cmdlet（Set-Content / Out-File / New-Item / Remove-Item 等）'],
    [OUTFILE_RE, '含落盘参数 -OutFile'],
    [FIND_WRITE_RE, '含 find 的写侧动作（-exec / -delete）'],
];
const WAIT_SLEEP_HEADS = new Set([
    'start-sleep', 'sleep', 'wait-event', 'wait-process', 'wait-job', 'wait-service',
    'wait', 'timeout',
]);
export function judgeWaitSleepCommand(command) {
    if (typeof command !== 'string' || command.trim().length === 0) {
        return { hit: false, reason: '命令为空或非字符串（无等待动作可判）' };
    }
    const masked = maskQuoted(stripStreamMerges(command));
    if (!masked.ok) {
        return { hit: true, reason: '含未闭合引号，命令边界不明（fail-closed 按等待处理）' };
    }
    for (const seg of segmentCommands(masked.masked)) {
        let s = seg.trim();
        if (s.length === 0)
            continue;
        const afterAssign = s.replace(ASSIGN_RE, '');
        if (afterAssign !== s)
            s = afterAssign.trim();
        if (s.length === 0)
            continue;
        const head = headToken(s);
        if (head.length > 0 && WAIT_SLEEP_HEADS.has(head)) {
            return { hit: true, reason: '段首为等待/休眠命令: ' + head, segment: seg.trim() };
        }
    }
    return { hit: false, reason: '不含等待/休眠动作（执行 / 构建 / 只读命令，放行）' };
}
export const WRITE_CHANNEL_HINT = '；文件写请改用 edit / write / str-replace-editor 等在册工具（护栏写通道路由：shell 写盘易破坏文件编码头）';
export const UNIMPLEMENTED_BEHAVIOR_REASON_PREFIX = '行为面未实现或非法：';
export const UNKNOWN_VIOLATION_CODE = 'unknown';

// ── 【写通道 · shell 工具名族归一 · 批 punky-write-channel-20261126 / lane e1-authz-impl】──────
//   缺陷（p1 G-3 活体实测）：`l3-tool-ban.json` 只登记 `tool: "pwsh"`，而 `bash` / `ops_bash` 在本机
//   **是同一个 PowerShell 后端**、且在成员活体工具面同时可见 ⇒ 换工具名即绕过「工具名严格相等」
//   （`entry.tool !== name`）。
//   修法（**在判定入场前做「族归一」准备步骤，仍不改规则表、不改 `matchToolBan` 的逐条匹配语义**）：
//   把「shell 后端」这一族的条目显式展开成同行为面的兄弟条目，再交给内核裁决。
//   为什么 **不** 直接改 `matchToolBan` 的 `entry.tool !== name`：`test/governance-toolban.test.js` F-4
//   （`:117-121`）把「条目 tool=pwsh 而调用名=bash ⇒ 零命中」写成结构锁，改匹配语义必致一条既有用例变红；
//   为什么 **不** 在 `l3-tool-ban.json` 里补 `L3-W02`：`test/preset-rules.test.js` P-1b（`:76-87`）与
//   `test/governance-toolban.test.js` R-2（`:245-250`）把「l3 恰 1 条、id 集合 = ['L3-W01']」写死，
//   新增条目同样必红；本 lane 不可改 `test/**`（基线 pass 数不得下降）。
//   ⇒ 取「入场前展开」这条等价收紧、零结构漂移的落法：收据仍点回原条目 id（L3-W01），
//     `matchToolBan` 的纯函数行为逐字不变。
//   逐条枚举而非否定式（R-2）：族成员**显式列出**，不在表内的工具名一律不适用。
//
// ── 【洞 A · 批 punky-r1-and-holes-20261129 / lane e1-holes】族内补入 `terminal_send` ─────────
//   缺陷（p0 实测 P-3）：`write-path-policy.js:139-143` 把 `terminal_send` 登为 `verdict:'defer'`
//   （委托「既有 shell 文本判定面」），而族内没有该名 ⇒ `entry.tool !== name` 一条也匹配不上，
//   委托对象在**名字侧**就不接 ⇒ 这条写通道今天无人管（探针 A1/A2 双发 0 违例）。
//   为什么**不**单列 `L3-W02` 条目（p0 的 A-乙）：`test/preset-rules.test.js` P-1b 与
//   `test/governance-toolban.test.js` R-2 把「l3 恰 1 条、id 集合 = ['L3-W01']」写死，新增条目必红
//   两处既有结构锁（与前批 bash 旁路的处置同理由）。取 p0 的 A-甲：**改一处常量、零表改动**。
//   连带行为（如实声明，p0 已列）：族展开对**所有** behavior 面生效 ⇒ L5 的 `wait-sleep` 也一并
//   展开到 `terminal_send`（终端里段首 sleep / timeout 同样被拒）。这与 L5「等待能力禁用」同向，
//   属**收紧**而非放宽；只触及等待/休眠面（`npm test` / `Get-ChildItem` / `git status` 等正常终端
//   调用零影响，见 `test/write-path-hole-a.test.js` 的负控项）。
//
// ── 【洞 · win_bash · 2026-12-14 用户报告「win_bash 仍可使用 sleep 命令」】族内补入 `win_bash` ──
//   缺陷（本批实测，探针读数见 `test/win-bash-tool-ban.test.js`）：`win_bash` 是宿主 Windows 会话的
//   持久 bash 工具（插件 `@linxin666/dsh-win-bash`，工具名 `win_bash`，载荷键 `command`），但不在
//   本族内 ⇒ `expandShellFamilyEntries` 不为它产出任何 L3/L5 条目：
//     · L5 等待栏：`win_bash{command:'sleep 5'}` 判 0 违例（禁用 sleep 的裁决在名字侧落空）；
//     · L3 写禁令：`win_bash{command:'echo x > f.txt'}` 判 0 违例（同一份族缺口连带）。
//   修法与洞 A（`terminal_send`）同形：**只补族成员位 + 取参键表**，不改规则表（`l5-wait-ban.json`
//   的 sha256 被 `test/tool-face-ledger.test.js` 锁定）、不改 `matchToolBan` 的逐条匹配语义（F-4 锁）。
//   连带行为（如实声明）：族展开对所有 behavior 面生效 ⇒ L3 `file-write` 与 L5 `wait-sleep`
//   一并覆盖 `win_bash`（收紧，非放宽）。取参键 `['command']` 取自插件真实 schema
//   （`@linxin666/dsh-win-bash/lib/index.js#parameters.command`；其 `workdir` 在插件内被拼成
//   `cd <dir> && <command>` 后执行，段首等待仍会被 `segmentCommands` 切段命中）。
export const SHELL_TOOL_FAMILY = Object.freeze(['pwsh', 'bash', 'ops_bash', 'terminal_send', 'win_bash']);

/**
 * shell 工具名族归一：把族内某工具名的条目**展开**成同行为面的兄弟条目（入场前准备步骤）。
 *
 * 语义边界（三条）：
 *   ① 只对 `SHELL_TOOL_FAMILY` 成员生效，其它工具名零变化；
 *   ② 表内**已显式登记**同一 (工具名, 行为面) 时不展开 —— 否则 L5 那种「逐工具登记」的层会被
 *      重复命中成多条拒因（收据 `ruleRefs` 会从 1 条变多条，属悄悄改行为）；
 *      【洞 A 补充 · 批 punky-r1-and-holes-20261129】「已登记」的口径含**本次已展开出的兄弟条目**。
 *      为什么必须补：族成员达 4 个、而某行为面的 3 个成员各有一条源条目时，这三条**各自**都会看见
 *      同一个缺失兄弟 —— 不合并就会把**一条**命令记成 **3 条**拒因（三份 ruleRefs）。
 *      L3（恰 1 条源条目）不受影响；L5（3 条 wait-sleep 源条目）在族补入新成员后才暴露此点。
 *      口径仍与 ② 的原意逐字一致：同一 (工具名, 行为面) 在展开结果里**只出现一次**。
 *   ③ 不复制 `id` 之外的任何字段差异：展开条目与源条目除 `tool` 外逐字相同 ⇒ 收据点回**同一条**规则。
 * @param {readonly object[]} entries
 * @returns {object[]} 展开后的新数组（源数组不被修改）
 */
export function expandShellFamilyEntries(entries) {
    if (!Array.isArray(entries) || entries.length === 0)
        return [];
    const pairKey = (tool, behavior) => String(tool) + '\u0000' + String(behavior);
    // ② 的前置：先按**全表**播种已登记的 (工具名, 行为面)（跨条目比对，与原 `entries.some` 同义）。
    const present = new Set();
    for (const entry of entries) {
        if (entry && typeof entry === 'object')
            present.add(pairKey(entry.tool, entry.behavior));
    }
    const out = [];
    for (const entry of entries) {
        out.push(entry);
        if (!entry || typeof entry !== 'object')
            continue;
        if (!SHELL_TOOL_FAMILY.includes(entry.tool))
            continue;
        for (const sibling of SHELL_TOOL_FAMILY) {
            if (sibling === entry.tool)
                continue;
            // ② 的补充：已登记（含本次已展开出）的 (兄弟, 行为面) 不再重复产出。
            const key = pairKey(sibling, entry.behavior);
            if (present.has(key))
                continue;
            present.add(key);
            out.push(Object.freeze({ ...entry, tool: sibling }));
        }
    }
    return out;
}

// ── 【洞 A 第二刀 · 同一批同一 lane】逐工具取参键表（`matchToolBan` 取命令文本的唯一入口）──────
//   为什么必须与族归一成对做（p0 实测 A5/A6 的实证）：族归一解决了「工具名侧不接」，但取参侧原本
//   只读 `args?.command`；而 `terminal_send` 的载荷键是 `text`（`{sessionId, text, submit}`）⇒
//   「只补族」的探针 A5 仍 **0 违例**，把参数键改成 `command` 才命中（A6）。
//   ⇒ 两个缺口缺任一，结果都只是「看起来在拦」的假面。
//   取值域 = 逐工具**显式列出**（禁否定式兜底）；不在表内的工具名回落 `['command']`，
//   与改动前的 `args?.command` 逐字同义 ⇒ 其余工具的判定行为**零变化**（K-3 `entry.tool !== name`
//   逐条匹配语义也未动；本表只回答「这个工具把命令放在哪个键」）。
//   `terminal_send` 列 `text` 在前、`command` 在后：`text` 是它真实的载荷键；`command` 是别名位
//   （工具 schema 不认该键 ⇒ 读它只会**更严**，不会放过任何真实写通道）。
//   语义边界（两条）：
//   ① 候选逐个判、任一命中即拒（fail-closed）—— 同一调用里出现第二个疑似命令载荷时不猜「哪个会被执行」；
//   ② 一个候选键都不在场时回落 `[undefined]`，与改动前 `judgeBehavior(behavior, args?.command)` 的
//      入参逐字同义 ⇒ `tool-disabled` 这类「不看参数」的行为面行为不变（L5-K-9 / L5-K-14 照旧成立）。
export const COMMAND_ARG_KEYS = Object.freeze({
    pwsh: Object.freeze(['command']),
    bash: Object.freeze(['command']),
    ops_bash: Object.freeze(['command']),
    terminal_send: Object.freeze(['text', 'command']),
    // win_bash（2026-12-14）：真实载荷键就是 `command`（`@linxin666/dsh-win-bash/lib/index.js`
    // 的 `parameters.command`，required:true）；显式登记以与族成员逐一对应（缺省回落虽同值，
    // 但「逐工具显式列出」的口径要求这一步不省）。
    win_bash: Object.freeze(['command']),
});
const DEFAULT_COMMAND_ARG_KEYS = Object.freeze(['command']);

/** 取该工具的候选命令键（原型链上的同名键一律不认 —— 只认表内自有键，防 `constructor` 之类的假命中）。 */
function commandKeysOf(toolName) {
    if (typeof toolName === 'string' && Object.hasOwn(COMMAND_ARG_KEYS, toolName)) {
        return COMMAND_ARG_KEYS[toolName];
    }
    return DEFAULT_COMMAND_ARG_KEYS;
}

/**
 * 取该工具调用的**候选命令文本**（逐工具键表见上方 `COMMAND_ARG_KEYS`）。
 * 返回值恒为非空数组：无任何候选键在场时回落 `[undefined]`（语义见上方边界 ②）。
 * @param {string} toolName
 * @param {unknown} args
 * @returns {unknown[]}
 */
export function commandArgsOf(toolName, args) {
    if (args === null || typeof args !== 'object')
        return [undefined];
    const present = commandKeysOf(toolName)
        .map((key) => args[key])
        .filter((v) => typeof v === 'string');
    return present.length > 0 ? present : [undefined];
}

// ── 【词法收紧 · 批 punky-guard-writeface-20261129 / lane workset-lexical】解释器执行脚本判定 ───
//   缺陷（批 `plan/scope.md` §P-1 实测）：`node <脚本>.mjs` 本是「护栏声明内放行」的常规执行形态，
//   实际却是**任意写通道** —— 子进程里的 `fs` 写不进 shell 文本判定面（`GLOBAL_WRITE` 只看文本），
//   于是写路径护栏的「会话域限制」（成员写仓被拒）被一条 `node x.mjs` 整片绕过。
//   修法三条都不许动（各有既有结构锁挡着，动了必红）：
//     · **不入宽表** `WRITE_HEADS_FILE_BAN`（2026-12-01 B01 起为 45 项；`test/command-exec.test.js`
//       已由「表宽冻结」改为「既有项逐项在场的 ⊆ 判据 + 新增项逐个在场」，故合法新增不红）；
//     · **不新增 behavior 值**（`test/governance-toolban.test.js` F-5 / `test/preset-rules.test.js` P-1b
//       与 `test/p2-single-point.test.js` 把 behavior 集合与 `node -e` 判定钉死）；
//     · **不动 `matchToolBan` 的 `entry.tool !== name` 匹配语义**（F-4 结构锁）。
//   ⇒ 只在段循环里加一处独立判断（`judgeInterpreterScript`），收据仍点回 `L3-W01`（不新增条目 id）。
//
//   为什么按「脚本位置」判而不按「脚本内容」判：静态上无法得知某个脚本落地后会不会写仓
//   （`node x.mjs` 可能只读）。故本面的语义 = 「这一段是 `node <可疑位置的脚本>`，落地后**可能**写盘」，
//   判据落在四类可静态核的事实上：绝对路径 / 含 `..` / 首段目录不在白名单 / 引号包裹无法定位。
//   白名单取「仓内工具目录」而不是「仓内任意目录」，理由是本批第一号风险是**误杀断链**：
//   构建与测试链本身大量跑 `node scripts/…`、`node test/…`，拦掉它们比原本的洞更糟。
//   逐条枚举（禁否定式兜底）：解释器集 / 内联旗标集 / 语法检查旗标集 / 脚本白名单**四张字面量集合**，
//   不在表内的形态一律不适用本判定（例如 python 不在本批范围，扩面须另裁）。
export const INTERPRETER_HEADS = new Set(['node', 'node.exe']);
// 洞 B 契约（`test/p2-single-point.test.js` ⑤-2 把 `node -e "…writeFileSync…"` 钉为 `hit === false`）：
// 内联求值形态豁免 —— 本批**不碰**洞 B，只做 `node <脚本文件>` 这一条。
export const INTERPRETER_EVAL_FLAGS = new Set(['-e', '--eval', '-p', '--print']);
// 语法检查形态（`node --check` / `node -c`）：只解析不执行，零执行即零写盘 ⇒ 放行。
// `test/command-exec.test.js` 的分域对照也用它（`node --check lib/a.js` 必须在放行侧）。
export const INTERPRETER_CHECK_FLAGS = new Set(['-c', '--check']);
// 脚本白名单 = **仓内工具目录**（构建 / 测试 / 依赖工具的实际布局），逐条留痕；新增一条等于放开该目录下
// 任意脚本，故每条都要写理由：
//   · `scripts`：仓自身工具链（`npm test` / `test-chain` / `fragility` / 各守卫段），不可拦；
//   · `test`：用例文件（`node test/x.test.js` 与 `node --test` 的目标集），不可拦；
//   · `node_modules`：依赖自带的 bin 脚本，不可拦。
//   **不得**加入 `lib` / `packages` / `docs` 等仓内容器目录：`packages` 放进来的话本仓整仓都成了
//   「合法执行」，词法收紧当场失效（与被修的那个洞等价）。
//   ⚠ 「monorepo 根相对写法」`packages/<pkg>/scripts|x` 不靠加白名单解决，而是由
//     `normalizeScriptPath` **剥一层** `packages/<单段>/` 前缀后再按本表判（受限归一，不递归、不放开容器目录）：
//     `packages/<pkg>/scripts/x.mjs` ⇒ 放行；`packages/<pkg>/lib/x.mjs` ⇒ 仍拦；`packages/a/b/x.mjs` ⇒ 仍拦。
export const SCRIPT_ALLOW_DIRS = new Set(['scripts', 'test', 'node_modules']);

/**
 * 脚本路径**归一**（单点，白名单判定的唯一前置步骤）。
 *
 * 两类写法在这里一并处理，**不各开一套逻辑**（两处规则必然漂移）：
 *   ① 显式当前目录前缀：剥「可叠加」的 `./` / `.\` —— 让 `node ./scripts/x.mjs`、`node .\scripts\x.mjs`
 *      与 `node scripts/x.mjs` 同判（Windows 下 `.\` 是最常见的相对写法，不归一会直接误杀）；
 *   ② monorepo 根相对前缀：**只剥一层** `packages/<单段>/` —— 让从仓根跑的
 *      `node ./packages/<pkg>/scripts/x.mjs` 与「包内 cwd 相对」的 `node scripts/x.mjs` 同判。
 *
 * ⚠ ② 为什么**不是**「把 `packages` 加进白名单」：那会让 `packages/任意/任意/…` 全部放行 = 放开整仓
 *   （恰是本批要堵的那个洞）。受限归一的**放行集合没变大**，只是把同一个目录的另一种写法认出来 ——
 *   能过归一的路径，剥完必定落在白名单里；白名单外的路径剥完仍在白名单外：
 *
 *   | 脚本 token（归一前）                        | 剥后               | 白名单判定 |
 *   |---------------------------------------------|--------------------|------------|
 *   | `packages/dsh-punky-swarm/scripts/x.mjs`    | `scripts/x.mjs`    | 在 `scripts/` 下 ⇒ **放行** |
 *   | `packages/dsh-punky-swarm/lib/x.mjs`        | `lib/x.mjs`        | 不在白名单 ⇒ **仍拦** |
 *   | `packages/foo/bar/scripts/x.mjs`            | `bar/scripts/x.mjs`| 不在白名单 ⇒ **仍拦**（只剥一层） |
 *
 *   补两条同类边界（同样只剥一层、不递归）：`packages/a/packages/b/scripts/x.mjs` 剥后首段仍是
 *   `packages` ⇒ 仍拦；`packages/x.mjs`（`packages` 后没有「单段目录 + 分隔符」）不剥 ⇒ 首段
 *   `packages` ∉ 白名单 ⇒ 仍拦。故本函数只做「写法等价化」，判定权仍 100% 落在 `SCRIPT_ALLOW_DIRS`。
 * @param {string} target 脚本 token（已 maskQuoted）
 * @returns {string} 归一后的路径（仍可能是任意值；白名单外由调用方判）
 */
function normalizeScriptPath(target) {
    let out = target;
    // ① 当前目录前缀可叠加（`././x` 等价 `x`）
    while (/^\.\//.test(out) || /^\.\\/.test(out))
        out = out.slice(2);
    // ② monorepo 根相对前缀：**恰好一层** `packages/<单段>/`（`packages` 后必须再跟一段目录才算前缀；
    //    `packages/x.mjs`、`packages/a/b/x.mjs` 这种「包段之后不是目录」/「只到 pkg 段」的形态不剥）。
    out = out.replace(/^packages[\\/][^\\/]+[\\/]/i, '');
    return out;
}

/**
 * 脚本 token 分类：`suspect:true` ⇒ 视为「可能写盘的脚本」（fail-closed）。
 * 判据三条（逐条可读，禁正则兜底）：
 *   ① 绝对形态：盘符（`C:`）/ POSIX 根 `/` / UNC 或反斜杠根 `\`；
 *   ② 含 `..`（父目录回溯，含「白名单目录 + 回溯」这种 `scripts/../../x.mjs`）；
 *   ③ 归一（`normalizeScriptPath`：`./` / `.\` 前缀 + 一层 `packages/<pkg>/` 前缀）后首段目录
 *      ∉ `SCRIPT_ALLOW_DIRS`。引号包裹的脚本在 `maskQuoted` 后已成掩码 token（`__Q__`），
 *      首段目录必不在白名单 ⇒ 命中。**不假装能解析引号内路径**：宁可在引号形态上保守拒。
 * @param {string} script 脚本 token（已 maskQuoted）
 * @returns {{suspect: boolean, why: string}}
 */
function classifyScriptToken(script) {
    if (/^[A-Za-z]:/.test(script) || script.startsWith('/') || script.startsWith('\\'))
        return { suspect: true, why: '绝对路径' };
    if (script.includes('..'))
        return { suspect: true, why: '含 ..' };
    const normalized = normalizeScriptPath(script);
    const firstDir = (normalized.split(/[\\/]/)[0] ?? '').toLowerCase();
    if (!SCRIPT_ALLOW_DIRS.has(firstDir))
        return { suspect: true, why: '首段目录不在 SCRIPT_ALLOW_DIRS' };
    return { suspect: false, why: '' };
}

/**
 * 解释器执行脚本判定（段级纯函数；调用方须先做 `maskQuoted` / 去赋值前缀，与 `judgeFileWriteCommand` 同源）。
 * 语义 = 「这一段是否是 `node <可疑位置的脚本>`」。判定顺序（与批规格 I-1…I-8 同序）：
 *   I-1 段首 ∈ `INTERPRETER_HEADS`；I-2 收旗标；I-3 内联旗标豁免（洞 B）；I-4 语法检查豁免；
 *   I-5 取第一个非旗标 token 作脚本；I-6/I-7 按 `classifyScriptToken` 判；I-8 引号形态保守命中。
 *
 * ⚠ 与规格 I-2/I-3 的口径差（**收紧**，不是放宽，故不影响任何阴性对照）：旗标只在**脚本 token 之前**
 *   收集。原因：脚本之后的 `-` token 是该脚本自己的参数（`node <x>.mjs -e foo` 里 `-e` 不会传给 node），
 *   若按「段内任意位置的 `-` token 都算旗标」，一条 `node <可疑路径>.mjs -e pwn` 就能靠假旗标自我豁免
 *   —— 那会凭空造一个新洞。故本实现把「脚本之后」的 token 一律当数据处理。
 * @param {string} segment 已 trim / 已去赋值前缀的单段命令文本
 * @returns {{hit: boolean, reason: string, head: string, script: string|null}}
 */
export function judgeInterpreterScript(segment) {
    if (typeof segment !== 'string' || segment.trim().length === 0) {
        return { hit: false, reason: '段为空或非字符串（无解释器执行可判）', head: '', script: null };
    }
    // 与 `headToken` 同源地剥掉 `&` / `(` / `.` 包裹（否则 `& node x.mjs` 会漏判）。
    const body = segment.trim().replace(/^[&.(]*\s*/, '');
    const head = headToken(body);
    if (!INTERPRETER_HEADS.has(head)) {
        return { hit: false, reason: '段首不在 INTERPRETER_HEADS（本判定不适用）', head, script: null };
    }
    const tokens = body.split(/\s+/).filter((token) => token.length > 0);
    const flags = new Set();
    let script = null;
    let positionalOnly = false;
    for (let i = 1; i < tokens.length; i += 1) {
        const token = tokens[i];
        // `--` 之后的 token 一律按位置参数处理（node 的选项终止符）。
        if (!positionalOnly && token === '--') {
            positionalOnly = true;
            continue;
        }
        if (!positionalOnly && token.startsWith('-')) {
            flags.add(token.toLowerCase());
            continue;
        }
        script = token;
        break;
    }
    for (const flag of flags) {
        if (INTERPRETER_EVAL_FLAGS.has(flag)) {
            return { hit: false, reason: '解释器内联求值形态（洞 B 已知边界，本判定不覆盖）', head, script };
        }
        if (INTERPRETER_CHECK_FLAGS.has(flag)) {
            return { hit: false, reason: '解释器语法检查形态（只解析不执行，零写盘）', head, script };
        }
    }
    if (script === null) {
        return { hit: false, reason: '段内无脚本 token（如 `node --test` 全仓发现式，无载荷路径）', head, script: null };
    }
    const verdict = classifyScriptToken(script);
    if (verdict.suspect) {
        return { hit: true, reason: '段首为解释器执行脚本（可能写盘）: ' + head, head, script };
    }
    return { hit: false, reason: '解释器执行仓内工具目录脚本（构建/测试链）: ' + script, head, script };
}

// 引号掩码 / 段首 token：单点在 `lib/shell-text.js`（⑤-2 去重后两处共用同一实现）
export function judgeFileWriteCommand(command) {
    if (typeof command !== 'string' || command.trim().length === 0) {
        return { hit: false, reason: '命令为空或非字符串（无写动作可判）' };
    }
    const masked = maskQuoted(stripStreamMerges(command));
    if (!masked.ok) {
        return { hit: true, reason: '含未闭合引号，命令边界不明（fail-closed 按写文件处理）' };
    }
    const text = masked.masked;
    for (const [re, why] of GLOBAL_WRITE) {
        if (re.test(text))
            return { hit: true, reason: why };
    }
    for (const seg of segmentCommands(text)) {
        let s = seg.trim();
        if (s.length === 0)
            continue;
        const afterAssign = s.replace(ASSIGN_RE, '');
        if (afterAssign !== s)
            s = afterAssign.trim();
        if (s.length === 0)
            continue;
        const head = headToken(s);
        if (head.length > 0 && WRITE_HEADS.has(head)) {
            return { hit: true, reason: '段首为写文件命令: ' + head, segment: seg.trim() };
        }
        // 词法收紧（本批 §一·1.1）：宽表既有 44 项不动（B01 另增 `shred` 1 项，共 45），另起一条**段级**判据判「解释器执行脚本」。
        // 顺序放在段首写命令判定之后：两表不相交（`node` 不在宽表），此序只为不改变既有命中理由文案。
        const interpreter = judgeInterpreterScript(s);
        if (interpreter.hit) {
            return { hit: true, reason: interpreter.reason, segment: seg.trim() };
        }
    }
    return { hit: false, reason: '不含写文件动作（执行 / 构建 / 只读命令，放行）' };
}
function judgeBehavior(behavior, command) {
    if (behavior === 'file-write')
        return judgeFileWriteCommand(command);
    if (behavior === 'wait-sleep')
        return judgeWaitSleepCommand(command);
    if (behavior === 'tool-disabled') {
        return { hit: true, reason: '工具已被护栏整体禁用（tool-disabled：不看参数）' };
    }
    return {
        hit: true,
        reason: UNIMPLEMENTED_BEHAVIOR_REASON_PREFIX +
            String(behavior) +
            '（该行为面无判定实现，保守按命中处理；合法值: ' +
            TOOL_BAN_BEHAVIORS.join(' / ') +
            '）',
    };
}
export function matchToolBan(entries, exec) {
    const violations = [];
    const ruleRefs = [];
    if (!Array.isArray(entries) || entries.length === 0)
        return { violations, ruleRefs };
    const name = exec?.name;
    const args = exec?.arguments;
    for (const entry of entries) {
        if (!entry || typeof entry !== 'object')
            continue;
        // 工具名逐条匹配（语义不动）：bash / ops_bash / win_bash 的覆盖由入场前的族归一负责
        // （`expandShellFamilyEntries`，见上方常量注释；不在此处放宽匹配语义）。
        if (entry.tool !== name)
            continue;
        // 命令文本按**工具面**取（洞 A 第二刀，见上方 `COMMAND_ARG_KEYS`）：候选逐个判、任一命中即拒。
        // 取参键表外的工具名回落 `['command']` ⇒ 与改动前的 `args?.command` 逐字同义。
        let verdict = null;
        for (const command of commandArgsOf(name, args)) {
            verdict = judgeBehavior(entry.behavior, command);
            if (verdict.hit)
                break;
        }
        if (verdict === null || !verdict.hit)
            continue;
        ruleRefs.push(entry.id);
        const code = typeof entry.code === 'string' && entry.code.length > 0 ? entry.code : (entry.id || UNKNOWN_VIOLATION_CODE);
        // 写通道提示**只挂在写通道族**（`L3-W*`）上：修前无条件拼给全部条目 ⇒ `wait_agent` 被 L5 拒时
        //   也会收到「文件写请改用 edit / write」，是**与本条无关的做法**（2026-12-08 核实：收据
        //   `governance/refusals/*.json` 的 L5-W01 记录尾部落着该句）。按族门控后 L3 面逐字不变。
        const isWriteChannelRule = typeof entry.id === 'string' && entry.id.startsWith('L3-W');
        violations.push({
            code,
            category: entry.category ?? 'hard',
            message: entry.message + '（判定依据：' + verdict.reason + '）' + (isWriteChannelRule ? WRITE_CHANNEL_HINT : ''),
            path: '/command',
        });
    }
    return { violations, ruleRefs };
}
