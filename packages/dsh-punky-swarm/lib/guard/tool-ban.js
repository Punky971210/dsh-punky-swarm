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
// 【2026-11-11 两表独立】本侧取**宽表** `WRITE_HEADS_FILE_BAN`（44 项，语义 = 「这条命令是否会写盘」）；
//   命令 gate 侧取**窄表** `WRITE_HEADS_COMMAND_GATE`（8 项，语义 = 「是否破坏性写操作」）。
//   两表**禁合并**：语义域不同，合并会把 gate 面从 8 项拉到 44 项、混淆分域（见 shell-text.js ④ 段头注）。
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
export const SHELL_TOOL_FAMILY = Object.freeze(['pwsh', 'bash', 'ops_bash']);

/**
 * shell 工具名族归一：把族内某工具名的条目**展开**成同行为面的兄弟条目（入场前准备步骤）。
 *
 * 语义边界（三条）：
 *   ① 只对 `SHELL_TOOL_FAMILY` 成员生效，其它工具名零变化；
 *   ② 表内**已显式登记**同一 (工具名, 行为面) 时不展开 —— 否则 L5 那种「逐工具登记」的层会被
 *      重复命中成多条拒因（收据 `ruleRefs` 会从 1 条变多条，属悄悄改行为）；
 *   ③ 不复制 `id` 之外的任何字段差异：展开条目与源条目除 `tool` 外逐字相同 ⇒ 收据点回**同一条**规则。
 * @param {readonly object[]} entries
 * @returns {object[]} 展开后的新数组（源数组不被修改）
 */
export function expandShellFamilyEntries(entries) {
    if (!Array.isArray(entries) || entries.length === 0)
        return [];
    const declared = (tool, behavior) => entries.some((e) => e && e.tool === tool && e.behavior === behavior);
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
            if (declared(sibling, entry.behavior))
                continue;
            out.push(Object.freeze({ ...entry, tool: sibling }));
        }
    }
    return out;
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
        // 工具名逐条匹配（语义不动）：bash / ops_bash 的覆盖由入场前的族归一负责
        // （`expandShellFamilyEntries`，见上方常量注释；不在此处放宽匹配语义）。
        if (entry.tool !== name)
            continue;
        const verdict = judgeBehavior(entry.behavior, args?.command);
        if (!verdict.hit)
            continue;
        ruleRefs.push(entry.id);
        const code = typeof entry.code === 'string' && entry.code.length > 0 ? entry.code : (entry.id || UNKNOWN_VIOLATION_CODE);
        violations.push({
            code,
            category: entry.category ?? 'hard',
            message: entry.message + '（判定依据：' + verdict.reason + '）' + WRITE_CHANNEL_HINT,
            path: '/command',
        });
    }
    return { violations, ruleRefs };
}
