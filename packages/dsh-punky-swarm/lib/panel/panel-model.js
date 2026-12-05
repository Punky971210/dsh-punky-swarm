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

// ===== [panel-segment] panel-model.js =====
    // ================= 面板纯逻辑层（零 React / 零 tt / 零 T）=================
    // 存在理由：面板段经 window.__ModuleLoader__ 拼接执行、无运行时 harness ⇒ 把「引力条 0 值收起 /
    //   三层分区 / 契约行逐字一致 / 门禁徽章零噪音 / 人话事件映射」这些**可测语义**下沉到本段：
    //   段内只有纯函数（入参 → 数据或 locale key），测试用 marker 抽取 + new Function 独立求值。
    // 纪律（冻结节拍 §约束 6）：本段**不得**引用 React 组件、tt 翻译函数与 T 设计令牌（三者均属渲染段）
    //   —— 需要文案的调用方拿 key 自行翻译。
    // 本段置 SEGMENT_ORDER 首位（零跨段依赖 ⇒ 规避 const 初始化序风险）。
    const LAYER_ORDER = ['plan', 'exec', 'audit', 'unlayered'];
    const LANE_TERMINAL = ['merged', 'failed', 'skipped', 'conflict'];
    const EVENT_CATEGORIES = ['all', 'gate', 'member', 'phase', 'chain', 'handoff', 'mail'];

    // wavePlan（waves[] 形态）→ lane 元数据表；只读 tasks 字段，逐键原样（不做二次判定）
    function laneMetaOf(wavePlan) {
      const out = {};
      const waves = Array.isArray(wavePlan) ? wavePlan : [];
      for (const w of waves) {
        for (const t of (w && w.tasks) || []) {
          if (!t || typeof t.id !== 'string' || !t.id) continue;
          out[t.id] = {
            cmd: t.cmd || '',
            layer: t.layer || null,
            role: t.role || null,
            skills: Array.isArray(t.skills) ? t.skills : [],
            consume: Array.isArray(t.consume) ? t.consume : [],
            produce: Array.isArray(t.produce) ? t.produce : [],
            outputs: Array.isArray(t.outputs) ? t.outputs : [],
            deps: Array.isArray(t.deps) ? t.deps : [],
            // 【B-3】归属声明（出池唯一真源）：`null` = 在池内（未派发）；非空串 = 已派发给该 owner。
            //   归一化形状与引擎建批期**同源**（非字符串 ⇒ null），故面板不做二次判定、不自造「已派发」语义。
            owner: typeof t.owner === 'string' ? t.owner : null,
            condition: t.condition === undefined ? null : t.condition,
            targets: Array.isArray(t.targets) ? t.targets : []
          };
        }
      }
      return out;
    }

    // 三层泳道分组：层序恒 ['plan','exec','audit','unlayered']；未声明 layer 的 lane 落 unlayered（不吞不混层）；
    // 空层不产出组（零噪音）。
    function lanesByLayerOf(lanes, meta) {
      const groups = {};
      for (const layer of LAYER_ORDER) groups[layer] = [];
      for (const lane of Object.keys(lanes || {})) {
        const m = (meta || {})[lane] || null;
        const declared = m && m.layer;
        const layer = declared && LAYER_ORDER.indexOf(declared) >= 0 ? declared : 'unlayered';
        groups[layer].push({ lane: lane, state: lanes[lane], meta: m });
      }
      const out = [];
      for (const layer of LAYER_ORDER) {
        if (groups[layer].length) out.push({ layer: layer, lanes: groups[layer] });
      }
      return out;
    }

    // 契约行：consume / produce∪outputs 逐元素原样（与 wavePlan.tasks 全等，供验收 4 逐字比对）
    function contractLineOf(meta) {
      const m = meta || {};
      return {
        consume: Array.isArray(m.consume) ? m.consume : [],
        produce: Array.isArray(m.produce) ? m.produce : [],
        outputs: Array.isArray(m.outputs) ? m.outputs : []
      };
    }

    // 装配串 → 原文（B-7）：持久形态 `cmd` = 引擎装配产物 `[role=…] [skills=…] <原文>`。
    //   为什么本段要自带一份：客户端段经 `window.__ModuleLoader__` 拼接执行、**无 ESM import 能力** ⇒ 无法
    //   复用引擎的 stripCmdPrefix；本函数即其**同判据手工同步副本**（与 `main.js` 的 TERMINAL 副本同性质）。
    //   判据：只剥**与本次 role/skills 逐字相等**的行首前缀段，遇不等段即停 ⇒ 用户以同形文本开头的原文不被误剥。
    function plainCmdOf(cmd, role, skills) {
      let s = typeof cmd === 'string' ? cmd : '';
      const injected = [];
      if (role) injected.push('[role=' + role + ']');
      if (Array.isArray(skills) && skills.length) injected.push('[skills=' + skills.join(',') + ']');
      for (;;) {
        let hit = null;
        for (const p of injected) { if (s.slice(0, p.length) === p) { hit = p; break; } }
        if (!hit) break;
        s = s.slice(hit.length);
        if (s.charAt(0) === ' ') s = s.slice(1);
      }
      return s;
    }

    // 批次简述（B-6）：左栏 `/batches` 帧不含 tasks ⇒ **选中批次**改以 `/batch` 帧的 wavePlan 取简述
    //   （T-1=②：不动 `/batches` 帧的形状）。取**声明序首条**原文非空的任务（plan 层先行）——
    //   面板不猜「哪条像标题」，也不自造 title/brief 字段（wavePlan 无此字段）。
    function batchBriefOf(detail) {
      const waves = (detail && detail.wavePlan) || [];
      for (const w of waves) {
        for (const t of (w && w.tasks) || []) {
          if (!t || typeof t.id !== 'string') continue;
          const text = plainCmdOf(t.cmd, t.role, t.skills);
          if (text) return text;
        }
      }
      return '';
    }

    // 门禁徽章（有缺口才出，无缺口零噪音）：去重；!gate.layer ⇒ 早退（保留既有语义）
    function gateBadgesOf(gate) {
      if (!gate || !gate.layer) return [];
      const items = [];
      const seen = {};
      const add = (kind, p) => { if (!seen[p]) { seen[p] = 1; items.push({ kind: kind, path: p }); } };
      for (const p of gate.consumeMissing || []) add('consume', p);
      for (const p of gate.outputsMissing || []) add('outputs', p);
      for (const p of gate.produceMissing || []) add('produce', p);
      for (const p of gate.contractProblems || []) {
        const m = String(p).match(/^(.+?)\s+missing$/i);
        add('contract', m ? m[1] : String(p));
      }
      return items;
    }

    // 交接徽章三态：done = 入边全 submitted；pending = 有 pending 且本 lane 已开工；
    //   blocked = 有 pending 且本 lane 仍 pending（entry 门会拒 ⇒ 「待 X 交接解锁」）；无信息 ⇒ null（零噪音）
    function handoffBadgeOf(lane, handoffs, meta, state) {
      const mine = Array.isArray((handoffs || {})[lane]) ? handoffs[lane] : [];
      if (mine.length) {
        const pend = mine.filter((e) => e && e.status !== 'submitted');
        if (!pend.length) return { key: 'done' };
        const from = pend[0] && pend[0].from ? pend[0].from : null;
        return state === 'pending' ? { key: 'blocked', from: from } : { key: 'pending', from: from };
      }
      const deps = (meta && meta.deps) || [];
      if (deps.length) return { key: 'blocked', from: deps[0] };
      return null;
    }

    const EVENT_VIEW_RULES = [
      { re: /^member\.settled$/, key: 'event.member.settled', category: 'member', severity: 'info' },
      { re: /^member\.dispatch$/, key: 'event.member.dispatched', category: 'member', severity: 'info' },
      { re: /^lane\.skipped$/, key: 'event.member.skipped', category: 'member', severity: 'warn' },
      { re: /^lane\.needhuman$/, key: 'event.member.needhuman', category: 'member', severity: 'warn' },
      { re: /^lane\.recycled$/, key: 'event.member.recycled', category: 'member', severity: 'warn' },
      { re: /^lane\.stalled$/, key: 'event.member.stalled', category: 'member', severity: 'warn' },
      { re: /^lane\.longrun\./, key: 'event.member.longrun', category: 'member', severity: 'warn' },
      { re: /^lane\.exempt\./, key: 'event.member.exempt', category: 'member', severity: 'none' },
      { re: /^lane\.over-budget$/, key: 'event.member.overbudget', category: 'member', severity: 'warn' },
      { re: /^budget\./, key: 'event.member.overbudget', category: 'member', severity: 'warn' },
      { re: /^lane\.binding_gap$/, key: 'event.member.binding', category: 'member', severity: 'warn' },
      { re: /^human\.decision$/, key: 'event.member.decision', category: 'member', severity: 'info' },
      { re: /^asset\.claimed$/, key: 'event.member.claimed', category: 'member', severity: 'none' },
      { re: /^task\.owner\.assigned$/, key: 'event.member.assigned', category: 'member', severity: 'info' },
      { re: /^lane\.handoff\.gap$/, key: 'event.handoff.gap', category: 'handoff', severity: 'error' },
      { re: /^lane\.handoff$/, key: 'event.handoff.submitted', category: 'handoff', severity: 'info' },
      { re: /^handoff/, key: 'event.handoff.submitted', category: 'handoff', severity: 'info' },
      { re: /^worktree\./, key: 'event.member.worktree', category: 'member', severity: 'info' },
      { re: /^gate\.needhuman_blocked$/, key: 'event.gate.needhuman', category: 'gate', severity: 'warn' },
      { re: /^gate\.escape$/, key: 'event.gate.escape', category: 'gate', severity: 'warn' },
      { re: /^gate\.degrade$/, key: 'event.gate.degrade', category: 'gate', severity: 'warn' },
      { re: /^gate\.role_/, key: 'event.gate.role', category: 'gate', severity: 'error' },
      { re: /^gate\.target/, key: 'event.gate.target', category: 'gate', severity: 'warn' },
      { re: /^gate\.(passed|exit)$/, key: 'event.gate.passed', category: 'gate', severity: 'info' },
      { re: /^gate\./, key: 'event.gate.blocked', category: 'gate', severity: 'error' },
      { re: /^governance\./, key: 'event.governance', category: 'gate', severity: 'warn' },
      { re: /^auto\.settle\./, key: 'event.chain.settle', category: 'chain', severity: 'info' },
      { re: /^plan\.mutated$/, key: 'event.plan.mutated', category: 'phase', severity: 'info' },
      { re: /^batch\.created$/, key: 'event.phase.created', category: 'phase', severity: 'none' },
      { re: /^batch\.phase$/, key: 'event.phase.changed', category: 'phase', severity: 'info' },
      { re: /^batch\.smoke$/, key: 'event.phase.smoke', category: 'phase', severity: 'none' },
      { re: /^batch\.abort_dangling$/, key: 'event.phase.dangling', category: 'phase', severity: 'warn' },
      { re: /^batch\.(failed-escalate|governance-escalate)$/, key: 'event.phase.escalate', category: 'phase', severity: 'error' },
      { re: /^batch\./, key: 'event.phase.changed', category: 'phase', severity: 'info' },
      { re: /^swarm\.report$/, key: 'event.mail.report', category: 'mail', severity: 'info' },
      { re: /^swarm\.cc$/, key: 'event.mail.cc', category: 'mail', severity: 'none' },
      { re: /^(archive|system)\./, key: 'event.system', category: 'phase', severity: 'info' }
    ];

    function eventViewOf(e) {
      const raw = String((e && e.type) || '');
      const args = {
        lane: (e && e.lane) || null,
        from: (e && e.from) || null,
        to: (e && e.to) || null,
        path: (e && e.path) || null,
        // 【B-5】`task.owner.assigned` 的受派方（渲染层据此把「已派发」说成「派给谁」；其余事件恒 null）
        owner: (e && e.owner) || null
      };
      for (const r of EVENT_VIEW_RULES) {
        if (r.re.test(raw)) {
          return { key: r.key, category: r.category, severity: r.severity, raw: raw, args: args };
        }
      }
      return { key: null, category: 'other', severity: 'none', raw: raw, args: args };
    }

    // 协议值原样 + 中文括注的**文案 key**（协议字段不译；文案落 locales 段，本段保持零 tt）：
    //   merged/failed/conflict/skipped/「review>running」（返工） ⇒ verdict.* ；其余 ⇒ 空串（无括注）
    // 【B-9 · T-2=① 登记为**历史兼容读**】`review>running` 这一迁移已自引擎迁移表删除 ⇒ **新批不可达**；
    //   本行及其渲染链（`batch-detail.js` 的 `panelEventText` / `AttemptBadge`、`lib/api.js` 的
    //   laneAttempts/upgrades 推导）只为**存量批**保留可复盘面。**不得**据它推导新批行为。
    function verdictNoteOf(raw) {
      const v = String(raw || '');
      if (v === 'merged') return 'verdict.merged';
      if (v === 'failed') return 'verdict.failed';
      if (v === 'conflict') return 'verdict.conflict';
      if (v === 'skipped') return 'verdict.skipped';
      if (v === 'review>running') return 'verdict.running';
      return '';
    }

    // 事件过滤：类别（all = 不过滤）+ lane 过滤 → 逆序（保持既有「最新在前」语义）
    function eventFilterOf(evs, opt) {
      const o = opt || {};
      const list = Array.isArray(evs) ? evs : [];
      const out = [];
      for (const e of list) {
        if (o.lane && e && e.lane !== o.lane) continue;
        if (o.category && o.category !== 'all') {
          const v = eventViewOf(e);
          if (v.category !== o.category) continue;
        }
        out.push(e);
      }
      return out.slice().reverse();
    }

    // 待裁决 lane（面板口径，明示按 recentEvents 推导）：末条相关事件为 needhuman 且其后无 human.decision
    function needHumanLanesOf(evs, lanes) {
      const pending = {};
      for (const e of evs || []) {
        if (!e || !e.lane) continue;
        const t = String(e.type || '');
        if (t === 'lane.needhuman' || t === 'gate.needhuman_blocked') pending[e.lane] = true;
        else if (t === 'human.decision') pending[e.lane] = false;
      }
      return Object.keys(lanes || {}).filter((lane) => pending[lane] === true);
    }

    function gateGapCountOf(lanesGate) {
      const seen = {};
      let n = 0;
      for (const lane of Object.keys(lanesGate || {})) {
        const g = (lanesGate || {})[lane] || {};
        for (const kind of ['consumeMissing', 'outputsMissing', 'produceMissing']) {
          for (const p of g[kind] || []) { if (!seen[p]) { seen[p] = 1; n += 1; } }
        }
        for (const p of g.contractProblems || []) {
          const m = String(p).match(/^(.+?)\s+missing$/i);
          const key = m ? m[1] : String(p);
          if (!seen[key]) { seen[key] = 1; n += 1; }
        }
      }
      return n;
    }

    // 引力条：只返回 n > 0 的块（0 值收起 = 本函数契约）；块序固定
    function focusBlocksOf(d, mail, evs) {
      const out = [];
      const lanes = (d && d.lanes) || {};
      const need = needHumanLanesOf(evs, lanes).length;
      if (need > 0) out.push({ key: 'decision', n: need });
      let idle = 0;
      for (const lane of Object.keys(lanes)) { if (lanes[lane] === 'idle') idle += 1; }
      if (idle > 0) out.push({ key: 'stuck', n: idle });
      const gaps = gateGapCountOf((d && d.lanesGate) || {});
      if (gaps > 0) out.push({ key: 'gate', n: gaps });
      // 【B-10 同口径补点】本块与左栏筛选/主行动卡同问「该批是否进行中」⇒ 必须走同一相位单点；
      //   否则 planning 批在左栏算「进行中」、在其引力条上却零块（同一批两处读数互相打脸）。
      if (phaseInProgressOf(d)) out.push({ key: 'running', n: 1 });
      const m = mail || {};
      const mn = ((m.inbox || []).length) + ((m.broadcast || []).length);
      if (mn > 0) out.push({ key: 'mail', n: mn });
      return out;
    }

    function issueLanesOf(b) {
      let n = 0;
      for (const s of Object.values((b && b.lanes) || {})) { if (s === 'failed' || s === 'conflict') n += 1; }
      return n;
    }

    // 「进行中」相位单点（B-10）：`planning` 与 `running` 同档。修复的口径分裂 = 左栏筛选（`batch-list.js`
    //   原已把 planning 归「运行中」）vs 主行动卡排序（原把 planning 落到最后一档 = 与终态同语义）。
    //   两处此后共用本函数，禁止各自解释相位。
    function phaseInProgressOf(b) {
      const p = b && b.phase;
      return p === 'running' || p === 'planning';
    }

    function actionRankOf(b) {
      if (issueLanesOf(b) > 0) return 0;
      if (b && b.phase === 'paused') return 1;
      if (phaseInProgressOf(b)) return 2;
      return 3;
    }

    // 主行动卡：优先级 = 异常 lane > paused > running > 其余；sel 命中即以 sel 为准。
    // 只返回对象身份 + 文案 key/args + 序（渲染层负责文案与视觉）。
    function actionCardOf(list, sel, detail, mail, evs) {
      const items = Array.isArray(list) ? list : [];
      let pick = null;
      if (sel && sel.batchId) {
        pick = items.filter((b) => b.batchId === sel.batchId && (!sel.session || b.session === sel.session))[0] || null;
        if (!pick) {
          pick = { batchId: sel.batchId, session: sel.session || null, phase: (detail && detail.phase) || null, lanes: (detail && detail.lanes) || {} };
        }
      } else {
        let bestRank = 99;
        for (const b of items) {
          const r = actionRankOf(b);
          if (r < bestRank) { bestRank = r; pick = b; }
        }
      }
      if (!pick) return null;
      const scope = (detail && pick.batchId && detail.batchId === pick.batchId) ? detail : pick;
      const order = actionRankOf(scope);
      const args = {};
      let reasonKey = 'action.why.idle';
      if (order === 0) {
        reasonKey = 'action.why.issue';
        args.n = issueLanesOf(scope);
      } else if (order === 1) {
        reasonKey = 'action.why.paused';
      } else if (order === 2) {
        reasonKey = 'action.why.running';
        // 【B-10】「进行中」读数 = **未结算** lane 数：planning 批的 lane 多为 pending，按 `state === 'running'`
        //   计会得 0（与「planning 归进行中」自相矛盾）；此口径也与主行动卡的大数字（main.js 未结算计数）同源。
        args.n = Object.values(scope.lanes || {}).filter((s) => LANE_TERMINAL.indexOf(s) < 0).length;
      } else {
        const vals = Object.values(scope.lanes || {});
        reasonKey = vals.length && vals.every((s) => LANE_TERMINAL.indexOf(s) >= 0) ? 'action.why.done' : 'action.why.idle';
      }
      const dangling = Array.isArray(scope.danglingLanes) ? scope.danglingLanes.length : 0;
      if (dangling > 0) args.dangling = dangling;
      return {
        batchId: pick.batchId,
        session: pick.session || null,
        reasonKey: reasonKey,
        reasonArgs: args,
        order: order
      };
    }

    // 文案模板插值（单点，禁在段内调 tt —— 调用方传已翻译模板）：k 可含 {n}
    function fmtCount(k, n) {
      return String(k).replace('{n}', String(n));
    }

    // ============ 只读端点的容错归一（批 punky-panel-wire-c-20261205）============
    // 接线对象 = 三个**已存在**的只读端点（消费方在此，服务端一字不动）：
    //   GET /api/dsh-punky-swarm/governance/assembly  四键体（lib/panel/api.js:326 条件注册）
    //   GET /api/dsh-punky-swarm/tools                {count, tools[], generatedAt}（api.js:203 条件注册）
    //   GET /api/dsh-punky-swarm/agents               {count, agents[], generatedAt}（api.js:220 条件注册）
    // 三态语义（取件结果的判定，**不是**「健康度 / 评分」这类衍生结论）：
    //   · ok          = 2xx + JSON 可解析 + 形状过校验
    //   · unavailable = HTTP 404 —— 条件注册意味着「本进程未启用该面」，是**正常读数**不是故障
    //   · error       = 非 404 失败 / 坏 JSON / 网络 reject / 形状不符（phase 缺失等）
    // 纪律（段头 §约束 6）：本段不得引用 React / tt / T ⇒ 只回 locale key 与归一事实，文案由渲染段翻译。
    const READONLY_STATES = ['ok', 'unavailable', 'error'];

    function readonlyStateOf(res) {
      const s = res && res.state;
      return READONLY_STATES.indexOf(s) >= 0 ? s : 'error';
    }
    // 布尔位白名单搬运：只有真布尔落值，其余记 null（缺字段不补假值、不按配置反推——第二真源禁止）
    function boolOrNull(v) { return v === true ? true : v === false ? false : null; }
    function strOrNull(v) { return typeof v === 'string' && v.length > 0 ? v : null; }

    /**
     * 装配态读数归一：容错取件结果 → { state, report }。
     * 形状锚 = `phase` 字符串：正常四键体与 `UNASSEMBLED_REPORT`（api.js:46-58）都必有它；
     *   形状不符 ⇒ 降级为 error（渲染段显示「读取失败」，绝不白屏、不抛错）。
     * `hook` / `writePath` 内部只做白名单搬运，缺键记 null（不补 false —— `false` 是「装了一半」的事实，
     *   与「端点没给这个键」不是同一件事）。
     */
    function assemblyViewOf(res) {
      const state = readonlyStateOf(res);
      if (state !== 'ok') return { state: state, report: null };
      const d = res && res.data;
      if (!d || typeof d !== 'object' || Array.isArray(d) || !strOrNull(d.phase)) {
        return { state: 'error', report: null };
      }
      const h = d.hook && typeof d.hook === 'object' ? d.hook : null;
      const w = d.writePath && typeof d.writePath === 'object' ? d.writePath : null;
      const missing = [];
      if (w && Array.isArray(w.missing)) {
        for (const m of w.missing) { if (strOrNull(m)) missing.push(m); }
      }
      return {
        state: 'ok',
        report: {
          phase: d.phase,
          configSource: strOrNull(d.configSource),
          hook: h ? { installed: boolOrNull(h.installed), inert: boolOrNull(h.inert), reason: strOrNull(h.reason) } : null,
          writePath: w ? { installed: boolOrNull(w.installed), disabled: boolOrNull(w.disabled), missing: missing } : null
        }
      };
    }

    /**
     * 能力目录归一：容错取件结果 → { state, count, entries, generatedAt }。
     * 数组键由 kind 决定（'tools' → data.tools；'agents' → data.agents），两者键名不同是服务端事实。
     * 元素级白名单：`name` 非字符串的元素**丢弃**（不补占位名）；`toolId` / `aic` / `description`
     *   只在端点真给了非空字符串时保留（缺字段不补假值）。
     * `count` 只取端点给的数字（缺省 null，**不**用 entries.length 冒充读数）；两者不一致如实分开呈现。
     */
    function catalogViewOf(res, kind) {
      const state = readonlyStateOf(res);
      const listKey = kind === 'agents' ? 'agents' : 'tools';
      if (state !== 'ok') return { state: state, count: null, entries: [], generatedAt: null };
      const d = res && res.data;
      const raw = d && !Array.isArray(d) && Array.isArray(d[listKey]) ? d[listKey] : null;
      if (!d || typeof d !== 'object' || raw === null) {
        return { state: 'error', count: null, entries: [], generatedAt: null };
      }
      const entries = [];
      for (const it of raw) {
        if (!it || typeof it !== 'object' || !strOrNull(it.name)) continue;
        const e = { name: it.name };
        const tag = listKey === 'tools' ? strOrNull(it.toolId) : strOrNull(it.aic);
        if (tag) { if (listKey === 'tools') e.toolId = tag; else e.aic = tag; }
        const desc = strOrNull(it.description);
        if (desc) e.description = desc;
        entries.push(e);
      }
      return {
        state: 'ok',
        count: typeof d.count === 'number' && isFinite(d.count) ? d.count : null,
        entries: entries,
        generatedAt: strOrNull(d.generatedAt)
      };
    }
