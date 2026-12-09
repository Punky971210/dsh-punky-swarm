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

// lib/engine/guidance.js —— **层级指引单点**（批 `layer-guidance-impl-20261208` · 设计 §2.1/§2.2/§2.3）。
//
// 职责边界（两层分离，Q1=A）：
//   · 本文件 = **内核策略层**：读三层语料、做「只追加不覆盖」合并、给出通道候选与降级记录形状；
//   · provider 适配层（`lib/provider-dsh/agent.js`）= **通道实现层**：声明能承载什么、怎么灌。
//   · **本文件不读能力位快照**（`host.*` 的读数恒 `unknown` ⇒ 把降级判据建在它上面就是假判据）；
//     降级是否发生**只由真调用失败（catch）决定**，见 `lib/engine/dispatch-core.js`。
//
// 单点纪律：`layerGuidanceOf` 的定义点**恒为本文件**（AC-6a），调用点**只有一处**
//   （`lib/engine/dispatch-taskpack.js#composeWorkerPrompt`，经 namespace import 只出现一次名字，AC-6b）；
//   两个派发入口（`dispatch-core.js` 自派／`query-tools.js` 取件）都经该单点，禁各自再算一遍。
//
// 语料形态（与 role 语料同构，设计 §2.1）：
//   · 基线：`presets/punky-preset/references/layers/<layer>.md`（运行时资产，随 `package.json#files` 发布）；
//   · 团队追加：`skills/<team>/references/layers/<layer>.md`（若存在），**只能追加**；
//   · frontmatter 必填 `id` / `layer` / `version`；正文三固定裸标题
//     `## 边界与职责` / `## 红线` / `## 交付与验收口径`。
//
// 通道三态（设计 §2.3）与首版裁剪（Q3=A）：
//   · `system`：经 provider 的 persona 字段承载（`lib/engine/dispatch-core.js#buildStartRequest`）；
//   · `prompt`：任务包兜底块 `## 层级指引（引擎注入）`（**永不失败**）；
//   · **`preset` 态首版不做**（Q3=A 已裁决延后）：provider 的 `activation` 表单不承载 persona/toolFilter
//     （`lib/provider-dsh/agent.js` 的 `startActivation` 分支），若在此处假装能选它，只会造出
//     「声明了却灌不进去」的假通道。⇒ 本层把 `preset` 登记为**未实现态**、不入选、不做静默回退：
//     通道闭集恒为 `{system, prompt}`（`guidance.channel.selected` 的载荷值域同此闭集）。
//
// 策略位：`config.dispatch.layerGuidancePolicy` 缺省 `degrade`（首版只降级不拒派）；
//   `reject` 只**保留位置**（读得到、不生效、不发射 `guidance.rejected` —— 发射位不存在）。

import fs from 'node:fs';
import path from 'node:path';
import { parseRoleFrontmatter, renderRoleText, resolveRoleRef, roleCorpusRoot } from './dispatch-role.js';
// 依赖方向说明（**无 ESM 环**，仓内门禁 `A1-P2-01 / AC-8` 要求全仓 SCC = 0）：
//   本文件 → `dispatch-role.js`（零内部依赖）→ node 内置；
//   `dispatch-taskpack.js` → 本文件 + `dispatch-role.js`。
//   角色三段的**实现**因此下沉在 `dispatch-role.js#renderRoleText`，`renderRoleGuide` 只是那一层的一行委托
//   （AC-1c 要求它在 `dispatch-taskpack.js` 里以 `export function` 形态存在，形态未变）。

export const LAYERS = Object.freeze(['plan', 'exec', 'audit']);

/** 正文三固定裸标题（顺序即语义：边界与职责 → 红线 → 交付与验收口径）。 */
export const LAYER_SECTION_TITLES = Object.freeze(['## 边界与职责', '## 红线', '## 交付与验收口径']);

/** 层级语料 frontmatter 必填字段（缺任一 ⇒ 该层语料判不可用，落 `{ empty: true }`）。 */
export const LAYER_MANDATORY_FIELDS = Object.freeze(['id', 'layer', 'version']);

/** 任务包兜底块的裸标题（**注入到达性**的唯一判定锚，AC-3a/3d）。 */
export const GUIDANCE_HEADING = '## 层级指引（引擎注入）';

/** 通道闭集（Q3=A：首版只有这两态；`preset` 已延后，见文件头说明）。 */
export const GUIDANCE_CHANNELS = Object.freeze(['system', 'prompt']);

/** 策略位闭集与缺省值（`reject` 只留位置，首版不生效）。 */
export const GUIDANCE_STRATEGY_DEFAULT = 'degrade';
export const GUIDANCE_STRATEGY_REJECT = 'reject';

const BASELINE_DIR = Object.freeze(['presets', 'punky-preset', 'references', 'layers']);
const TEAM_DIR = Object.freeze(['skills']);

/** frontmatter 之后的正文（无 frontmatter 时按全文处理；CRLF 归一为 LF；**前后空行归分隔符**）。 */
function bodyOf(text) {
  const raw = String(text ?? '').replace(/\r\n/g, '\n');
  const m = /^---\n[\s\S]*?\n---\n?/.exec(raw);
  return (m ? raw.slice(m[0].length) : raw).replace(/^\n+/, '');
}

/** 去掉文件末尾的换行（**分隔符归调用方**，与 `renderRoleGuide` 的「尾随空行归调用方」同一纪律）。 */
function trimTrailingNewlines(text) {
  return String(text ?? '').replace(/\n+$/, '');
}

/** 按 `## ` 裸标题切段；标题前的散文（若有）作为一段（`title: null`）保留，不静默丢内容。 */
function sectionsOf(body) {
  const lines = String(body ?? '').split('\n');
  const out = [];
  let current = { title: null, lines: [] };
  for (const line of lines) {
    if (/^##\s/.test(line)) {
      if (current.title !== null || current.lines.some((l) => l.trim() !== '')) out.push(current);
      current = { title: line, lines: [] };
      continue;
    }
    current.lines.push(line);
  }
  if (current.title !== null || current.lines.some((l) => l.trim() !== '')) out.push(current);
  return out.map((section) => ({
    title: section.title,
    text: trimTrailingNewlines(section.lines.join('\n')),
  })).filter((section) => section.title !== null || section.text.trim() !== '');
}

function warnSafely(warn, message) {
  try {
    warn?.('[dsh-punky-swarm] 层级指引：' + message);
  } catch { /* 告警面零副作用 */ }
}

/**
 * 取某层的层级指引（**单点**）。
 *
 * 合并语义 = **只追加不覆盖**（设计 §2.2）：
 *   1. 基线语料**全文**出现在结果中，三段裸标题顺序不变；
 *   2. 团队追加件只能以**新增段**形式追加到基线之后；团队件重复声明基线段名 ⇒ 该段**改名为
 *      `## 补充：<原名>`** 并**落 WARN**（不得覆盖基线）；
 *   3. 团队件「删掉基线某一行」在语义上不可能生效——基线只从 `presets/` 读，团队件只作追加源；
 *   4. 缺基线 / 层值非法 ⇒ `{ empty: true }` + WARN（**不拒派**：指引是增强面）。
 *
 * @param {string} layer 层级（闭集 `plan|exec|audit`）
 * @param {{ team?: string|null, root?: string, fsImpl?: object, warn?: Function }} [opts]
 * @returns {{ empty: boolean, layer: string|null, version: string|null, text: string, bytes: number,
 *   sources: string[], appended: string[], reason?: string }}
 */
export function layerGuidanceOf(layer, { team = null, root = roleCorpusRoot(), fsImpl = fs, warn = null } = {}) {
  const emptyOf = (reason) => {
    warnSafely(warn, reason);
    return { empty: true, layer: layer ?? null, version: null, text: '', bytes: 0, sources: [], appended: [], reason };
  };
  if (!LAYERS.includes(layer)) {
    return emptyOf('layer 不在闭集 {plan,exec,audit} 内：' + JSON.stringify(layer) + '（不注入、不拒派）');
  }
  const baseAbs = path.join(root, ...BASELINE_DIR, layer + '.md');
  let baseRaw;
  try {
    baseRaw = fsImpl.readFileSync(baseAbs, 'utf8');
  } catch {
    return emptyOf('基线语料缺失：' + baseAbs + '（不注入、不拒派）');
  }
  const frontmatter = parseRoleFrontmatter(baseRaw);
  if (!frontmatter) return emptyOf('基线语料无可用 frontmatter：' + baseAbs);
  const missing = LAYER_MANDATORY_FIELDS.filter((key) => {
    const value = frontmatter[key];
    return value === undefined || value === null || String(value).trim() === '';
  });
  if (missing.length > 0) return emptyOf('基线语料缺必填 frontmatter ' + missing.join(' / ') + '：' + baseAbs);
  if (String(frontmatter.layer).trim() !== layer) {
    return emptyOf('基线语料 `layer` 值与目录不符（' + String(frontmatter.layer) + ' ≠ ' + layer + '）：' + baseAbs);
  }

  const sources = [baseAbs];
  const appended = [];
  let text = trimTrailingNewlines(bodyOf(baseRaw));

  // 【批 `layer-guidance-impl-20261208` · audit FYI-2 修复】`team` 是**自由标签**（批级 / lane 级 `team`，
  //   建批时只做字符串校验）⇒ 直接 `path.join` 会让 `../..` 之类逃出 `skills/` 面、读到任意 `.md`。
  //   归一化判据：必须是**单段目录名**（无 `/`、`\`，不是 `.` / `..`）；不满足 ⇒ 当「无团队追加」处理
  //   并 warn，**不拒派**（指引是增强面，与 R5「缺语料不拒派」同口径）。
  const teamSeg = typeof team === 'string' ? team.trim() : '';
  const teamOk = teamSeg !== '' && !/[/\\]/.test(teamSeg) && teamSeg !== '.' && teamSeg !== '..';

  if (typeof team === 'string' && team.trim() !== '') {
    if (!teamOk) {
      warnSafely(warn, '团队名 ' + JSON.stringify(teamSeg) + ' 不是单段目录名 ⇒ 忽略团队追加语料（不拒派）');
    }
  }

  if (teamOk) {
    const teamAbs = path.join(root, ...TEAM_DIR, teamSeg, 'references', 'layers', layer + '.md');
    let teamRaw = null;
    try {
      teamRaw = fsImpl.readFileSync(teamAbs, 'utf8');
    } catch {
      teamRaw = null;
    }
    if (teamRaw !== null) {
      sources.push(teamAbs);
      for (const section of sectionsOf(bodyOf(teamRaw))) {
        if (section.title === null) {
          // 无标题散文：只能作为追加段原样接在末尾（不改基线）。
          if (section.text.trim() !== '') {
            appended.push('(无标题段)');
            text += '\n\n' + section.text;
          }
          continue;
        }
        const bare = section.title.replace(/^##\s+/, '');
        if (LAYER_SECTION_TITLES.includes(section.title)) {
          appended.push('## 补充：' + bare);
          warnSafely(warn, '团队追加件重复声明基线段「' + bare + '」⇒ 该段改名为「## 补充：' + bare
            + '」追加（不覆盖基线）：' + teamAbs);
          text += '\n\n## 补充：' + bare + (section.text.trim() !== '' ? '\n' + section.text : '');
          continue;
        }
        appended.push(section.title);
        text += '\n\n' + section.title + (section.text.trim() !== '' ? '\n' + section.text : '');
      }
    }
  }

  return {
    empty: false,
    layer,
    version: String(frontmatter.version).trim(),
    text,
    bytes: Buffer.byteLength(text, 'utf8'),
    sources,
    appended,
  };
}

/**
 * 两段合并（设计 §2.2 末条：**层级段在前、角色段在后**）。
 * 只做拼接，不做第二套渲染（角色段仍由 `dispatch-taskpack.js#renderRoleGuide` 单点产出）。
 *
 * @param {{ layer?: string|null, role?: string|object|null, team?: string|null, root?: string, warn?: Function }} [input]
 */
export function collectGuidance({ layer = null, role = null, team = null, root = roleCorpusRoot(), warn = null } = {}) {
  const layerResult = layerGuidanceOf(layer, { team, root, warn });
  let roleText = '';
  try {
    const roleData = resolveRoleRef(role, { root, warn });
    roleText = roleData ? renderRoleText(roleData) : '';
  } catch (error) {
    warnSafely(warn, '角色段渲染失败（只影响合并结果，不拒派）：' + String(error?.message ?? error));
  }
  const parts = [layerResult.text, roleText].filter((part) => typeof part === 'string' && part.trim() !== '');
  return { layer: layerResult, role: { text: roleText }, text: parts.join('\n\n') };
}

/**
 * 策略位读取（**缺省 `degrade`**，AC-8f）。
 * `reject` 只留位置：本批**不生效**、也不发射任何 `guidance.rejected` 事件。
 * @param {object|null} config 引擎 live config（读 `config.dispatch.layerGuidancePolicy`）
 */
export function guidanceStrategyOf(config) {
  // 缺省 = **'degrade'**（首版只降级不拒派）；`reject` 只留位置：读得到、不生效、无任何 rejected 发射位。
  const configured = config?.dispatch?.layerGuidancePolicy;
  if (configured === GUIDANCE_STRATEGY_REJECT) return GUIDANCE_STRATEGY_REJECT;
  return GUIDANCE_STRATEGY_DEFAULT;
}

/**
 * 通道候选（**内核策略**；纯函数）。
 * 首版规则：有本体载荷 ⇒ 先试 `system`（真失败再降级，见 dispatch-core）；无载荷 ⇒ 直接 `prompt`。
 * **不读能力位快照**：provider 能不能承载 persona 是**真调用**才回答的问题。
 *
 * @param {{ lane?: string|null, layer?: string|null, guidance?: object|null }} [input]
 * @returns {{ lane: string|null, layer: string|null, channel: string, bytes: number, version: string|null }}
 */
export function selectGuidanceChannel({ lane = null, layer = null, guidance = null } = {}) {
  const info = guidance !== null && typeof guidance === 'object' ? guidance : {};
  const hasPayload = info.empty !== true && typeof info.text === 'string' && info.text.length > 0;
  return {
    lane: lane ?? null,
    layer: layer ?? null,
    channel: hasPayload ? 'system' : 'prompt',
    bytes: Number.isFinite(info.bytes) ? info.bytes : 0,
    version: typeof info.version === 'string' ? info.version : null,
  };
}

/**
 * `system` 通道的 persona 承载面（纯函数）：基 persona ＋ 空行 ＋ 层级块。
 * 空载荷 ⇒ 原样返回基 persona（不产空块）。
 *
 * @param {{ persona?: unknown, guidance?: object|null }} [input]
 * @returns {string|undefined} 未命中任何内容时返回 `undefined`（与 `buildStartRequest` 的「缺省取 role persona」同义）
 */
export function personaCarrierOf({ persona = undefined, guidance = null } = {}) {
  const base = typeof persona === 'string' ? persona.trim() : '';
  const text = guidance !== null && typeof guidance === 'object' && typeof guidance.text === 'string'
    ? guidance.text.trim()
    : '';
  if (text === '') return base !== '' ? base : undefined;
  const block = GUIDANCE_HEADING + '\n\n' + text;
  return base !== '' ? base + '\n\n' + block : block;
}

/**
 * 降级记录形状（`guidance.degraded` 的载荷；**发射位在 `dispatch-core.js`**，本文件只产形状）。
 * 首版只有一条可能路径：`system → prompt`。
 *
 * 【批 `layer-guidance-impl-20261208` · audit SHOULD-1/2 修复】
 *   · `reason` 缺省不再写死 `provider-no-persona`：catch 捕获的是 system 首派的**任何**异常
 *     （宿主 push 失败 / 句柄失效 / 网络错误），写死就把多数成因归错。现在由调用点传入
 *     `system-attempt-failed: <异常首行>`，本函数只保留一个不含归因承诺的缺省值。
 *   · `policy` 是 `config.dispatch.layerGuidancePolicy` 的**真读**：原先该值在 dispatch-core 赋值后
 *     无人引用（死绑定），读得到却零效果。现把它写进事件载荷，成为可观测事实；
 *     **行为不变**——首版无论 `degrade` 还是 `reject` 都只降级不拒派（Q3=A），`reject` 的拒派分支
 *     留待后续批接在这一处（改点即本函数与调用点，不存在第二处）。
 *
 * @param {{ lane?: string|null, layer?: string|null, reason?: string, policy?: string }} [input]
 */
export function degradeGuidanceChannel({ lane = null, layer = null, reason = 'system-attempt-failed', policy = GUIDANCE_STRATEGY_DEFAULT } = {}) {
  return {
    lane: lane ?? null,
    layer: layer ?? null,
    from: 'system',
    to: 'prompt',
    reason: String(reason),
    policy: String(policy),
  };
}
