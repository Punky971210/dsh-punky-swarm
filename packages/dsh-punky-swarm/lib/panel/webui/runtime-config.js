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
import { join } from 'node:path';
// L1 拆分后缀：本文件在 `lib/panel/webui/` ⇒ 墙外共享叶子一律 `../../`。
//   ⚠ 这两条是契约 §S-4.1 的 **B 档叶子**（带债务号，只许减不许增）：
//     D-1 `hot/config-watch.js` 只取 `splitOverlay`/`stripBom` 两个纯工具（与 watcher 生命周期无关）；
//     D-2 `governance/preset-loader.js` 只取 `PRESET_IDS` 纯常量。
//     后续批把它们提纯到无副作用的常量/纯函数模块后，这两条边即可删除。
import { splitOverlay, stripBom } from '../../hot/config-watch.js';
import { PRESET_IDS } from '../../governance/preset-loader.js';

// 受控表单 escalation.primitives 合法值域 = 引擎 resolve 合法域（governance/config.js resolveEscalationConfig
//   ——DENY/NARROW/DEFER/PAUSE；REQUIRE_APPROVAL 与状态门收据不可配入，config.js resolve 红线）。
//   config.ts 未导出该枚举（governance/*.js 为 .ts 编译产物，不动源防环）——此处本地持字面量 +
//   交叉引用注释；改引擎枚举须同步此处（两端同源）。
const ESCALATION_PRIMITIVE_SET = new Set(['DENY', 'NARROW', 'DEFER', 'PAUSE']);

// 受控字段集白名单：body 顶层仅 governance；governance 仅 hook；hook 仅表单五键。
const TOP_KEYS = new Set(['governance']);
const GOV_KEYS = new Set(['hook']);
const HOOK_FORM_KEYS = new Set(['enabled', 'preset', 'escalation', 'flags', 'throttle']);
// watch 写通道受控键：capabilities 段
//   白名单仅 watch；watch 仅 enabled/longrun；longrun 仅 enabled + 四阈值（maxDurationMs/noProgressWindowMs
//   ——值域允许正整数 ms≥1）+ 两档新开关（staleBatchMs/unconsumedTimeoutMs ——值域允许**非负整数**，
//   显式 0 = 关闭该档，逃生阀语义；故不可与上面两键共用「≥1」判据）。watch 其它键
//   （scanIntervalMinutes/intervalsMinutes/maxMissed/probeTemplate）不经写通道（扫描/探针模板等走手工
//   runtime.json 或静态 config——热更生效面 7 键 {enabled, longrun.enabled, scanIntervalMinutes,
//   longrun.maxDurationMs, longrun.noProgressWindowMs, longrun.staleBatchMs, longrun.unconsumedTimeoutMs}，
//   装配侧 remountWatchEngine 比对）。
const WATCH_CAPS_KEYS = new Set(['watch']);
const WATCH_KEYS = new Set(['enabled', 'longrun']);
const WATCH_LONGRUN_KEYS = new Set(['enabled', 'maxDurationMs', 'noProgressWindowMs', 'staleBatchMs', 'unconsumedTimeoutMs']);
const WATCH_LONGRUN_POS_KEYS = ['maxDurationMs', 'noProgressWindowMs'];
const WATCH_LONGRUN_ZERO_OFF_KEYS = ['staleBatchMs', 'unconsumedTimeoutMs'];
// windowSeconds（秒，新语义提交字段）= UI 输入单位；后端 ×1000 归一
//   windowMs（毫秒）落盘——runtime.json 存储契约（windowMs ms）不变。windowMs（ms）字段保留旧语义
//   向后兼容（既有 api-config/webui-runtime-config 测试与调用方不破）。
const ESC_FORM_KEYS = new Set(['enabled', 'threshold', 'windowMs', 'windowSeconds', 'primitives']);
const FLAG_FORM_KEYS = new Set(['narrow']);
// 【P0 配置面 · AG-01】干预节流段（hook 第五个表单键）：三键 observe / enforce / windowMs。
//   为什么必须开放：守卫读的就是 `governance.hook.throttle`，而它此前三层白名单（TOP/GOV/HOOK）
//   一层都放不下 ⇒ 任何受支持的面板写入路径都打不开 `enforce`（配置面结构性不可达）。
//   值域判据 = 引擎 resolve 合法域（governance/config.js#resolveThrottleConfig）：
//   两开关 boolean、windowMs 有限毫秒数 ≥1000 ⇒ 与守卫**同门限**（AG-10 的双面同判由两端共同保证）。
const THROTTLE_FORM_KEYS = new Set(['observe', 'enforce', 'windowMs']);
const THROTTLE_MIN_WINDOW_MS = 1000;

// 规则表冲突守卫的错误文案——表单不改写/清空手工 rules 的静默覆盖防护
const INLINE_RULES_CONFLICT_MSG = '检测到手工 rules（governance.hook.rules 非空）；preset 切换会与手工规则并存/冲突——'
  + '请先手工移除 rules 或保持 preset 不变（受控表单不提供清空 rules 动作）';

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function validateGovernancePayload(payload, curHook) {
  const errors = [];
  const push = (field, code, message) => errors.push({ field, code, message });

  if (!isPlainObject(payload)) {
    push('payload', 'invalid-value', 'request body must be a JSON object');
    return { ok: false, errors };
  }
  // ① 顶层键预检：body 顶层仅允许 governance
  for (const k of Object.keys(payload)) {
    if (!TOP_KEYS.has(k)) push(k, 'unknown-top-level', `unknown top-level key '${k}'（受控写通道仅接受 governance）`);
  }
  if (!isPlainObject(payload.governance)) {
    push('governance', 'invalid-value', 'governance must be a JSON object');
    return { ok: false, errors };
  }
  for (const k of Object.keys(payload.governance)) {
    if (!GOV_KEYS.has(k)) push(`governance.${k}`, 'field-not-allowed', `governance 仅接受 hook 子键（got '${k}'）`);
  }
  if (!isPlainObject(payload.governance.hook)) {
    push('governance.hook', 'invalid-value', 'governance.hook must be a JSON object');
    return { ok: false, errors };
  }
  const hook = payload.governance.hook;
  // ② hook 子键白名单：enabled | preset | escalation | flags（rules/defaults/pause/defer 等表单外键拒绝）
  for (const k of Object.keys(hook)) {
    if (!HOOK_FORM_KEYS.has(k)) {
      push(`governance.hook.${k}`, 'field-not-allowed',
        `form field '${k}' not allowed（受控表单不开放任意规则 JSON——编辑 rules/defaults 走手工 runtime.json 路径，不会被表单误清）`);
    }
  }

  // ③ 逐字段值域（值域判据 = 引擎 resolve 合法域：governance/config.js resolveEscalationConfig / preset-loader.js）
  if ('enabled' in hook && typeof hook.enabled !== 'boolean') {
    push('governance.hook.enabled', 'invalid-value', 'enabled must be boolean');
  }
  if ('preset' in hook && hook.preset !== undefined) {
    const badPreset = (field, message) => push(field, 'invalid-value', message);
    const p = hook.preset;
    if (typeof p === 'string') {
      badPreset('governance.hook.preset',
        `preset must be an array of registered ids（单值字符串形态已废除，请改 preset: ["${p}"]；多选可叠加多项）`);
    } else if (Array.isArray(p)) {
      if (p.length === 0) badPreset('governance.hook.preset', 'preset array must not be empty（空引用无意义；省略该键 = 出厂空表）');
      p.forEach((el, i) => {
        if (typeof el !== 'string') {
          badPreset(`governance.hook.preset[${i}]`, `preset element must be a string（got ${JSON.stringify(el)}）`);
        } else if (el.length === 0) {
          badPreset(`governance.hook.preset[${i}]`, 'preset element must not be an empty string');
        } else if (!PRESET_IDS.includes(el)) {
          push('governance.hook.preset', 'unknown-preset',
            `unknown preset id '${el}'（注册 id 枚举：${PRESET_IDS.join(' / ')}）`);
        }
      });
    } else {
      badPreset('governance.hook.preset', `preset must be a registered id string | string[]（got ${JSON.stringify(p)}）`);
    }
  }
  if ('escalation' in hook) {
    const esc = hook.escalation;
    if (!isPlainObject(esc)) {
      push('governance.hook.escalation', 'invalid-value', 'escalation must be a JSON object');
    } else {
      for (const k of Object.keys(esc)) {
        if (!ESC_FORM_KEYS.has(k)) push(`governance.hook.escalation.${k}`, 'field-not-allowed',
          `escalation form key '${k}' not allowed（仅 ${[...ESC_FORM_KEYS].join(' / ')}）`);
      }
      if ('enabled' in esc && typeof esc.enabled !== 'boolean') {
        push('governance.hook.escalation.enabled', 'invalid-value', 'escalation.enabled must be boolean');
      }
      if ('threshold' in esc) {
        const t = esc.threshold;
        if (typeof t !== 'number' || !Number.isInteger(t) || t < 1) {
          push('governance.hook.escalation.threshold', 'invalid-value', 'threshold must be an integer >= 1');
        }
      }
      // 窗口单位：windowSeconds（秒，新语义，≥1s）+ windowMs（毫秒，旧语义
      //   ≥1000ms，向后兼容）互斥——同送拒绝（歧义）；换算在写路径 ×1000 归一（毫秒存储契约不变）。
      if ('windowMs' in esc && 'windowSeconds' in esc) {
        push('governance.hook.escalation.windowSeconds', 'invalid-value',
          'windowSeconds (s) and windowMs (ms) are mutually exclusive — send either the new windowSeconds (UI seconds) or the legacy windowMs (ms)');
      } else {
        if ('windowMs' in esc) {
          const w = esc.windowMs;
          if (typeof w !== 'number' || !Number.isFinite(w) || w < 1000) {
            push('governance.hook.escalation.windowMs', 'invalid-value', 'windowMs must be a finite number >= 1000 (ms)');
          }
        }
        if ('windowSeconds' in esc) {
          const s = esc.windowSeconds;
          if (typeof s !== 'number' || !Number.isFinite(s) || s < 1) {
            push('governance.hook.escalation.windowSeconds', 'invalid-value', 'windowSeconds must be a finite number >= 1 (s)');
          }
        }
      }
      if ('primitives' in esc) {
        const pr = esc.primitives;
        if (!Array.isArray(pr)) {
          push('governance.hook.escalation.primitives', 'invalid-value', 'primitives must be an array');
        } else if (pr.length === 0) {
          push('governance.hook.escalation.primitives', 'invalid-value',
            'primitives must not be empty（空列表引擎会回退默认；省略该键保持现状）');
        } else {
          pr.forEach((p2, i) => {
            if (typeof p2 !== 'string' || !ESCALATION_PRIMITIVE_SET.has(p2)) {
              push('governance.hook.escalation.primitives', 'invalid-value',
                `invalid primitive ${JSON.stringify(p2)}（仅可配 ${[...ESCALATION_PRIMITIVE_SET].join(' / ')}；REQUIRE_APPROVAL 与状态门收据不可配入）`);
            }
          });
        }
      }
    }
  }
  if ('flags' in hook) {
    const f = hook.flags;
    if (!isPlainObject(f)) {
      push('governance.hook.flags', 'invalid-value', 'flags must be a JSON object');
    } else {
      for (const k of Object.keys(f)) {
        if (!FLAG_FORM_KEYS.has(k)) push(`governance.hook.flags.${k}`, 'field-not-allowed',
          `flags form key '${k}' not allowed（仅 narrow 可经表单；pause/defer 走手工 runtime.json 路径）`);
      }
      if ('narrow' in f && typeof f.narrow !== 'boolean') {
        push('governance.hook.flags.narrow', 'invalid-value', 'flags.narrow must be boolean');
      }
    }
  }
  // 【P0 配置面 · AG-01 / AG-10】throttle 段：子键白名单 + 与 resolve 同门限的值域。
  //   注意此处**必须**用 `>= 1000`（与 resolveThrottleConfig 一致）：写通道放行 500 会让
  //   「面板写进去的配置」和「守卫实际用的配置」再次分叉——那正是 AG-10 的形状。
  if ('throttle' in hook) {
    const th = hook.throttle;
    if (!isPlainObject(th)) {
      push('governance.hook.throttle', 'invalid-value', 'throttle must be a JSON object');
    } else {
      for (const k of Object.keys(th)) {
        if (!THROTTLE_FORM_KEYS.has(k)) push(`governance.hook.throttle.${k}`, 'field-not-allowed',
          `throttle form key '${k}' not allowed（仅 ${[...THROTTLE_FORM_KEYS].join(' / ')}）`);
      }
      for (const k of ['observe', 'enforce']) {
        if (k in th && typeof th[k] !== 'boolean') {
          push(`governance.hook.throttle.${k}`, 'invalid-value', `throttle.${k} must be boolean`);
        }
      }
      if ('windowMs' in th) {
        const w = th.windowMs;
        if (typeof w !== 'number' || !Number.isFinite(w) || w < THROTTLE_MIN_WINDOW_MS) {
          push('governance.hook.throttle.windowMs', 'invalid-value',
            `windowMs must be a finite number >= ${THROTTLE_MIN_WINDOW_MS} (ms)`);
        }
      }
    }
  }

  // ④ 规则表冲突守卫（受控写入的静默覆盖防护）：现有 overlay rules 非空（用户手工规则）且
  //   本次 preset 相对现有引用有变化 → 拒绝。preset 省略 = 删键 = 引用变化（回静态）。
  if (errors.length === 0 && curHook !== undefined) {
    const curRules = Array.isArray(curHook?.rules) ? curHook.rules : [];
    if (curRules.length > 0) {
      const curRefKey = presetRefKey(curHook?.preset);
      const nextRef = 'preset' in hook ? hook.preset : undefined; // 省略 = 删键
      if (presetRefKey(nextRef) !== curRefKey) {
        push('governance.hook.preset', 'preset-conflicts-inline-rules', INLINE_RULES_CONFLICT_MSG);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

// preset 引用比较键（cur=文件现态，含非法形态——容错映射为 distinct 键，非法即变化）
function presetRefKey(ref) {
  if (ref === undefined || ref === null) return 'none';
  if (typeof ref === 'string') return 's:' + ref;
  if (Array.isArray(ref)) return 'a:' + ref.map(String).join(',');
  return 'x:' + JSON.stringify(ref);
}

// ── watch 受控白名单预检（纯函数、零 IO）──
// payload = POST body 的 capabilities 段（{ watch?: { enabled?, longrun?: {...} } }）；curWatch = 当前
//   文件 capabilities.watch（可选——签名与 validateGovernancePayload(payload, curHook) 对称；watch 无规则表类
//   守卫，当前不使用，仅占位预留）。错误码沿用 governance 同枚举（UI 双语映射零新增）：
//   field-not-allowed（段/键白名单越界）/ invalid-value（值域非法）。返回 { ok, errors: [{ field, code, message }] }。
export function validateWatchPayload(payload, curWatch) {
  const errors = [];
  const push = (field, code, message) => errors.push({ field, code, message });
  if (payload === undefined || payload === null) return { ok: true, errors }; // 无 capabilities 段 = 无事可写
  if (!isPlainObject(payload)) {
    push('capabilities', 'invalid-value', 'capabilities must be a JSON object');
    return { ok: false, errors };
  }
  // ① capabilities 段子键白名单：仅 watch（capabilities.discovery 等其它能力键不经写通道——写手工 runtime.json 路径）
  for (const k of Object.keys(payload)) {
    if (!WATCH_CAPS_KEYS.has(k)) push('capabilities.' + k, 'field-not-allowed',
      `capabilities 段仅接受 watch 子键（got '${k}'；其它能力键走手工 runtime.json 路径，不被表单误清）`);
  }
  if ('watch' in payload) {
    const w = payload.watch;
    if (!isPlainObject(w)) {
      push('capabilities.watch', 'invalid-value', 'capabilities.watch must be a JSON object');
    } else {
      // ② watch 子键白名单：enabled | longrun（scanIntervalMinutes 等 watch 级键表单外，走手工路径）
      for (const k of Object.keys(w)) {
        if (!WATCH_KEYS.has(k)) push('capabilities.watch.' + k, 'field-not-allowed',
          `watch form key '${k}' not allowed（仅 enabled / longrun 可经表单；scanIntervalMinutes/intervalsMinutes/maxMissed/probeTemplate 走手工 runtime.json 路径）`);
      }
      // ③ 逐字段值域（值域判据 = 引擎 resolve 合法域：resolveWatchConfig / resolveLongrunConfig）
      if ('enabled' in w && typeof w.enabled !== 'boolean') {
        push('capabilities.watch.enabled', 'invalid-value', 'watch.enabled must be boolean');
      }
      if ('longrun' in w) {
        const lr = w.longrun;
        if (!isPlainObject(lr)) {
          push('capabilities.watch.longrun', 'invalid-value', 'longrun must be a JSON object');
        } else {
          for (const k of Object.keys(lr)) {
            if (!WATCH_LONGRUN_KEYS.has(k)) push('capabilities.watch.longrun.' + k, 'field-not-allowed',
              `longrun key '${k}' not allowed（仅 enabled / maxDurationMs / noProgressWindowMs / staleBatchMs / unconsumedTimeoutMs）`);
          }
          if ('enabled' in lr && typeof lr.enabled !== 'boolean') {
            push('capabilities.watch.longrun.enabled', 'invalid-value', 'longrun.enabled must be boolean');
          }
          // 阈值写通道：正整数 ms ≥1（写通道值域允许、
          //   可经表单——UI 分钟输入换算 ms 提交；面板回显与热更经 remount 生效面 7 键）
          for (const k of WATCH_LONGRUN_POS_KEYS) {
            if (k in lr) {
              const v = lr[k];
              if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
                push('capabilities.watch.longrun.' + k, 'invalid-value', k + ' must be a positive integer >= 1 (ms)');
              }
            }
          }
          // 两档开关：非负整数 ms ≥0——**显式 0 合法且语义为关闭该档**（关闭该档的逃生阀）；
          //   判据必须放行 0（若与上面两键共用「≥1」会把 0 判非法 → 逃生阀写不进）
          for (const k of WATCH_LONGRUN_ZERO_OFF_KEYS) {
            if (k in lr) {
              const v = lr[k];
              if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
                push('capabilities.watch.longrun.' + k, 'invalid-value', k + ' must be an integer >= 0 (ms; 0 disables this gate)');
              }
            }
          }
        }
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

// governance 段受控合并（writeGovernance 与 writeWatch 共用；payload.governance 须已通过
//   validateGovernancePayload 校验）：仅替换 hook 表单键，hook 内非表单键（rules/defaults/pause/defer）
//   经 curHook 展开原样保留——preset 省略 = 删键（回静态出厂空表）；escalation/flags 整段合并仅覆盖提交子键
function mergeGovernance(curGov, gov) {
  const curHook = isPlainObject(curGov?.hook) ? curGov.hook : {};
  const hook = gov.hook;
  const nextHook = { ...curHook };
  if ('enabled' in hook) nextHook.enabled = hook.enabled;
  if (!('preset' in hook)) delete nextHook.preset;
  else if (hook.preset !== undefined) nextHook.preset = hook.preset;
  if ('escalation' in hook) {
    const esc = isPlainObject(curHook.escalation) ? curHook.escalation : {};
    nextHook.escalation = { ...esc, ...pickEscalationSubset(hook.escalation) };
  }
  if ('flags' in hook) {
    const flags = isPlainObject(curHook.flags) ? curHook.flags : {};
    const narrow = 'narrow' in hook.flags ? { narrow: hook.flags.narrow } : {};
    nextHook.flags = { ...flags, ...narrow };
  }
  // 【P0 配置面 · AG-01】throttle 整段合并（与 escalation 同款）：**只覆写显式提交的子键**。
  //   为什么必须有这一段：光把 `throttle` 放进 `HOOK_FORM_KEYS` 只让校验放行——本函数以
  //   `{...curHook}` 起手且不认 `throttle` ⇒ 值写得进校验、存不进盘（静默丢弃，比直接拒更难查）。
  if (isPlainObject(hook.throttle)) {
    const th = isPlainObject(curHook.throttle) ? curHook.throttle : {};
    nextHook.throttle = { ...th, ...pickThrottleSubset(hook.throttle) };
  }
  return { ...curGov, hook: nextHook };
}

// 写通道服务：<root>/config/runtime.json（governance 段受控写键；读-改-写 + validateOverlay 兜底 + 原子写）
export function createRuntimeConfigService({ root, logger } = {}) {
  const configDir = join(root, 'config');
  const runtimeFile = join(configDir, 'runtime.json');

  // 读现有 runtime.json（缺失 = {}）；坏 JSON/非对象 → throw（错误信息含路径）——
  // 写路径拒写不吞：其它顶层键无法保全时宁 500 不落盘（坏 base 属运维错误，「不应发生」）
  function readOverlay() {
    if (!fs.existsSync(runtimeFile)) return {};
    const raw = fs.readFileSync(runtimeFile, 'utf8');
    const parsed = JSON.parse(stripBom(raw)); // 坏 JSON → SyntaxError 上抛
    if (!isPlainObject(parsed)) throw new Error('runtime.json must be a JSON object: ' + runtimeFile);
    return parsed;
  }

  // 写通道公共落盘段：**逐键**兜底（D-07 / RQ-7）→ 同目录 tmp + rename 原子写
  //   （rename 需同卷原子；watch 只看到完整文件）
  // 口径（与 `lib/hot/config-watch.js#splitOverlay` 同一判据，禁第二套）：
  //   · 本次写入**触及**的段（`touched` 前缀）逐条严判 —— 自己写坏的值一律 500 不落盘（fail-closed 不减）；
  //   · 盘上**既有**的坏键（非本次写入）不再整份 500：写回时按合法键重建 ⇒ 顺手修复，
  //     用户得以经面板修掉历史坏键（改前只能手改文件，D-07 的第二条不可恢复面）。
  function commitOverlay(overlay, touched) {
    const split = splitOverlay(overlay);
    if (split.fatal) {
      return { ok: false, status: 500, error: 'overlay-rejected: runtime overlay must be a JSON object' };
    }
    const prefixes = Array.isArray(touched) ? touched.filter((t) => typeof t === 'string' && t.length > 0) : [];
    const ours = split.rejected.filter((r) => prefixes.some((t) => r.key === t || r.key.startsWith(t + '.')));
    if (ours.length > 0) {
      return { ok: false, status: 500, error: 'overlay-rejected: ' + ours.map((r) => r.reason).join('; ') };
    }
    fs.mkdirSync(configDir, { recursive: true });
    const tmp = join(configDir, '.runtime.json.tmp');
    fs.writeFileSync(tmp, JSON.stringify(split.accepted, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, runtimeFile);
    return { ok: true, dropped: split.rejected.map((r) => r.key) };
  }

  // 保存 governance 受控字段集：{ ok:true, written } | { ok:false, status:400|500, errors|error }
  function writeGovernance(payload) {
    let overlay;
    try {
      overlay = readOverlay(); // 坏 base JSON → 归一到 500 不落盘（其它顶层键无法保全）
    } catch (e) {
      return { ok: false, status: 500, error: 'runtime.json unreadable: ' + String(e?.message ?? e) };
    }
    const curGov = isPlainObject(overlay.governance) ? overlay.governance : {};
    const curHook = isPlainObject(curGov.hook) ? curGov.hook : {};
    const v = validateGovernancePayload(payload, curHook);
    if (!v.ok) return { ok: false, status: 400, errors: v.errors };

    // 读-改-写保留：仅替换 governance 段（hook 内非表单键经 mergeGovernance 展开原样保留）
    const mergedGov = mergeGovernance(curGov, payload.governance);
    const r = commitOverlay({ ...overlay, governance: mergedGov }, ['governance']);
    if (!r.ok) return r;
    return { ok: true, written: mergedGov };
  }

  // watch 写通道：端点按 body 键分派——含 capabilities 段走本函数。
  //   单保存合并 governance + capabilities.watch 双段同 body，故同时处理可选 governance 段
  //   （governance-only 旧客户端 → writeGovernance 原路径，本函数不经手）。读-改-写保留：capabilities 段只
  //   合并 watch 子对象（{...curWatch, enabled?, longrun:{...curLongrun, 显式子键}}），其余顶层键与
  //   capabilities 其余子键原样；validateOverlay 全量兜底；tmp+rename 原子写。返回
  //   { ok:true, written: { governance?, capabilities? } }（written 仅含本次实际提交段）| { ok:false, status:400|500, errors|error }
  function writeWatch(payload) {
    let overlay;
    try {
      overlay = readOverlay(); // 坏 base JSON → 归一到 500 不落盘（其它顶层键无法保全）
    } catch (e) {
      return { ok: false, status: 500, error: 'runtime.json unreadable: ' + String(e?.message ?? e) };
    }
    if (!isPlainObject(payload)) {
      return { ok: false, status: 400, errors: [{ field: 'payload', code: 'invalid-value', message: 'request body must be a JSON object' }] };
    }
    // 顶层键白名单：仅 governance | capabilities（与 writeGovernance 的 unknown-top-level 拒绝口径一致）
    const topErrors = [];
    for (const k of Object.keys(payload)) {
      if (k !== 'governance' && k !== 'capabilities') {
        topErrors.push({ field: k, code: 'unknown-top-level',
          message: `unknown top-level key '${k}'（watch 写通道仅接受 governance / capabilities）` });
      }
    }
    if (topErrors.length) return { ok: false, status: 400, errors: topErrors };

    const curGov = isPlainObject(overlay.governance) ? overlay.governance : {};
    const curHook = isPlainObject(curGov.hook) ? curGov.hook : {};
    const curCap = isPlainObject(overlay.capabilities) ? overlay.capabilities : {};
    const curWatch = isPlainObject(curCap.watch) ? curCap.watch : {};

    // 分节校验（先全量预检再落盘——任一节 400 则整写拒绝，不做部分写）
    const errors = [];
    const errorsOf = (r) => { for (const e of r.errors) errors.push(e); };
    if ('governance' in payload) {
      const vg = validateGovernancePayload({ governance: payload.governance }, curHook);
      if (!vg.ok) errorsOf(vg);
    }
    let capRequested = false;
    if ('capabilities' in payload) {
      const cap = payload.capabilities;
      if (!isPlainObject(cap)) {
        errors.push({ field: 'capabilities', code: 'invalid-value', message: 'capabilities must be a JSON object' });
      } else if ('watch' in cap) {
        capRequested = true;
        const vw = validateWatchPayload(cap, curWatch);
        if (!vw.ok) errorsOf(vw);
      }
    }
    if (errors.length) return { ok: false, status: 400, errors };

    // 读-改-写保留合并
    const nextOverlay = { ...overlay };
    const written = {};
    if ('governance' in payload) {
      const mergedGov = mergeGovernance(curGov, payload.governance);
      nextOverlay.governance = mergedGov;
      written.governance = mergedGov;
    }
    if (capRequested) {
      const watch = payload.capabilities.watch;
      const nextWatch = { ...curWatch }; // capabilities 段只合并 watch 子对象，其余子键（discovery 等）原样
      if ('enabled' in watch) nextWatch.enabled = watch.enabled;
      if ('longrun' in watch) {
        const curLr = isPlainObject(curWatch.longrun) ? curWatch.longrun : {};
        const sub = {};
        for (const k of WATCH_LONGRUN_KEYS) {
          if (k === 'enabled') continue; // enabled 单独处理（boolean，上面已有赋值分支）
          // 仅覆盖**显式提交**的子键（省略/undefined = 不动，保留现值）——不可写成 `sub[k] = watch.longrun[k]`，
          //   否则未提交的键会以 undefined 形式落盘（JSON.stringify 掉键 → 未提交键被删，违反 merge-only 语义）
          if (watch.longrun[k] !== undefined) sub[k] = watch.longrun[k];
        }
        nextWatch.longrun = { ...curLr, ...sub };
        // enabled 单独处理：显式提交才覆盖（boolean；省略 = 保留现值）
        if ('enabled' in watch.longrun) nextWatch.longrun.enabled = watch.longrun.enabled;
      }
      const nextCap = { ...curCap, watch: nextWatch };
      nextOverlay.capabilities = nextCap;
      written.capabilities = nextCap;
    }

    const r = commitOverlay(nextOverlay, [
      ...('governance' in payload ? ['governance'] : []),
      ...(capRequested ? ['capabilities.watch'] : []),
    ]);
    if (!r.ok) return r;
    return { ok: true, written };
  }

  return { runtimeFile, readOverlay, writeGovernance, writeWatch };
}

// 从已验证的 escalation 段摘出「显式提交」的子键（仅本表单键，逐字段值域已在 validate 保证）。
// 窗口单位归一：windowSeconds（秒）→ ×1000 换算为 windowMs 落盘
//   （runtime.json 毫秒存储契约不变，windowSeconds 为线协议键不落盘）；旧 windowMs（毫秒）原样
//   透传（向后兼容——不二次换算）。两者同送已在 validate 阶段互斥拒绝。
function pickEscalationSubset(esc) {
  const sub = {};
  for (const k of ['enabled', 'threshold', 'primitives']) {
    if (k in esc) sub[k] = esc[k];
  }
  if ('windowSeconds' in esc) sub.windowMs = esc.windowSeconds * 1000;
  else if ('windowMs' in esc) sub.windowMs = esc.windowMs;
  return sub;
}

// 从已验证的 throttle 段摘出「显式提交」的子键（merge-only：省略的子键保留盘上现值，
//   undefined 不得落盘——`{...cur, ...sub}` 里出现 undefined 会把键写没）。
function pickThrottleSubset(th) {
  const sub = {};
  for (const k of THROTTLE_FORM_KEYS) {
    if (k in th) sub[k] = th[k];
  }
  return sub;
}
