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
import fs from 'node:fs';

// ── 产物正文读取单点（批 `punky-slim-boundary-20261201` · lane `e2-b04`；判据源 §3.2）──────
//   收敛前 10 处各写一份「(可选 stat) + 读 + utf8 + catch」样板，档位分三档
//   （显式拒 / 显式留痕不拒 / 静默跳过）。本模块**只收「读」**，**不收「判」**：
//     返回判别结果，由调用点各自决定「拒 / 留痕 / 跳过」—— 三档分布与门禁码逐处保持不变。
//
//   **禁做三件事**（任一做即改变门禁判定，判据源 §3.2.3）：
//   ① 禁统一 stat 前置：`preStat:'none'` 的站点现无 stat，加了会把「0 字节读成 ''」改成「判空跳过」，
//      门禁码与判定文案随之变（`GATE_PLAN_CONTRACT` / `GATE_AUDIT_CRITERIA_MISSING` 会被换掉）；
//   ② 禁严格解码：Node `'utf8'` 对非法字节**替换为 U+FFFD 且不抛**，全仓现无一处校验编码；
//   ③ 禁剥字节序标记（首字符 U+FEFF）：`sectionLineHit`（`presence.js:37-42`）用行首锚 `^section[ \t]*$`，
//      文件首行带该标记时 `## 概述` 现为**不命中**（实测）；顺手剥掉等于把「红」改「绿」。
//
//   **不纳入本单点**（语义域不同，判据源 §3.2.2）：
//     `gates/command.js:50`（无 encoding 的 Buffer 哈希）/ `gates/helpers.js:34`（批次 JSON，非产物根）/
//     `gates/targets.js:76`（工作区目标文件，非产物根）。

/** `preStat` 取值域：`none` = 直接读（当前无 stat 前置的站点）；`dir-or-empty` = 先 stat，目录/0 字节直接判不可读（**不读**）。 */
export const PRE_STAT = Object.freeze({
    NONE: 'none',
    DIR_OR_EMPTY: 'dir-or-empty',
});

/** `ok:false` 的判别码（**仅供参考/留痕**：10 处收敛点均不消费它，档位映射留在调用点）。 */
export const READ_FAIL = Object.freeze({
    EISDIR: 'EISDIR',
    EMPTY: 'EMPTY',
});

/** 单点读盘：**永不抛出**，`fs` 抛错一律收进返回值（全仓唯一的产物正文读调用）。 */
function readOnce(abs) {
    try {
        return { ok: true, text: fs.readFileSync(abs, 'utf8'), error: null, code: null };
    }
    catch (error) {
        return { ok: false, text: null, error: error ?? null, code: errorOf(error) };
    }
}

/**
 * 读一个产物正文。**只会「读出」或「返回分类失败」，永不抛出**。
 * @param {string} abs 产物绝对路径（调用方自行 `resolveArtifactIn` / `path.join`）
 * @param {{preStat?: 'none'|'dir-or-empty'}} [options] `preStat` 缺省 `'none'`
 * @returns {{ok: true, text: string, error: null, code: null}
 *   | {ok: false, text: null, error: Error|null, code: string}} `error` 为底层 `fs` 原错（合成判别时为 `null`）
 */
export function readArtifactText(abs, options) {
    const preStat = options?.preStat ?? PRE_STAT.NONE;
    if (preStat !== PRE_STAT.NONE && preStat !== PRE_STAT.DIR_OR_EMPTY) {
        // 编程错误：拼错的档位会静默改变门禁语义 ⇒ 宁可首调即炸（调用点一律用 PRE_STAT 常量，此分支不可达）
        throw new TypeError('readArtifactText: unknown preStat ' + JSON.stringify(preStat));
    }
    if (preStat === PRE_STAT.DIR_OR_EMPTY) {
        let st;
        try {
            st = fs.statSync(abs);
        }
        catch (error) {
            return { ok: false, text: null, error: error ?? null, code: errorOf(error) };
        }
        if (st.isDirectory())
            return { ok: false, text: null, error: null, code: READ_FAIL.EISDIR };
        if (st.size === 0)
            return { ok: false, text: null, error: null, code: READ_FAIL.EMPTY };
    }
    return readOnce(abs);
}

/** 底层 `fs` 错误码（`ENOENT` / `EACCES` / `EISDIR` …）；无 `code` 字段时回落 `'READ_FAILED'`。 */
function errorOf(error) {
    const code = error?.code;
    return typeof code === 'string' && code.length > 0 ? code : 'READ_FAILED';
}
