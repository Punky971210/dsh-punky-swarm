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

// ===== [panel-segment] main.js =====
    const NS = 'dsh-punky-swarm';
    const inject = ['slots', 'locale'];
    async function api(path, session) {
      const base = '/api/dsh-punky-swarm' + path;
      const url = session
        ? base + (base.includes('?') ? '&' : '?') + 'session=' + encodeURIComponent(session)
        : base;
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }

    // ============ 只读端点容错取件（单点；三节共用）============
    // 批 punky-panel-wire-c-20261205：接线三个**已存在**的只读端点（/governance/assembly、/tools、/agents）。
    // 它们全部**条件注册**（lib/panel/api.js:203 / :220 / :326）⇒ 404 是「本进程未启用该面」的正常读数；
    //   与本函数之上 `api()` 的「失败即抛」不同：这三节是**只读附注面**，取不到就降级显示，绝不抛错、
    //   绝不白屏、绝不把 404 说成故障。
    // 归一信封（面板段内唯一形态）：{ state: 'ok' | 'unavailable' | 'error', status, data }。
    //   · unavailable = HTTP 404（未启用）
    //   · error       = 非 404 的失败 / 坏 JSON / 网络 reject（读取失败）
    // 判断细节（形状校验、字段白名单）不在此处，单点在 lib/panel/panel-model.js#assemblyViewOf / catalogViewOf。
    async function readonlyGet(path) {
      try {
        const res = await fetch('/api/dsh-punky-swarm' + path);
        if (res.status === 404) return { state: 'unavailable', status: 404, data: null };
        if (!res.ok) return { state: 'error', status: res.status, data: null };
        try {
          return { state: 'ok', status: res.status, data: await res.json() };
        } catch {
          return { state: 'error', status: res.status, data: null }; // 坏 JSON = 形状不符，同样降级
        }
      } catch {
        return { state: 'error', status: null, data: null }; // fetch reject（宿主流不可达）
      }
    }

    // 只读三态的统一降级行（装配节与能力目录共用一句文案来源；ok 且非空 ⇒ 不出块）
    function ReadonlyNotice({ state, empty }) {
      const key = state === 'unavailable' ? 'readonly.unavailable'
        : state === 'error' ? 'readonly.error'
          : empty ? 'readonly.empty' : null;
      if (!key) return null;
      return React.createElement('div', {
        role: 'status',
        'aria-live': 'polite',
        style: { fontSize: 10.5, color: state === 'error' ? T.warn : T.text3, lineHeight: 1.5 }
      }, tt(key));
    }

    // 批次列表取数（两档）：
    //   · own 档（sid 非空）= **只列当前对话会话**的批次 —— R1 硬约束：跨会话条目不得混入，
    //     且不得调用 /sessions（否则等于做了跨会话聚合）；
    //   · all 档（sid 为空）= 跨会话聚合：/sessions 取全部有批次的会话 → 逐会话 /batches 合并。
    // 列表项均携带 session 归属字段与 isOwnSession 标记。
    async function aggregateBatches(sid) {
      // own 档短路：只取当前会话，不触 /sessions（R1）
      if (sid) {
        let own = [];
        try {
          const r = await api('/batches', sid);
          own = (r && r.batches) || [];
        } catch {}
        return own.map((b) => Object.assign({}, b, {
          session: sid,
          sessionShort: String(sid).slice(0, 8),
          isOwnSession: true
        }));
      }
      let sessions = [];
      try {
        const r = await api('/sessions');
        sessions = (r && r.sessions) || [];
      } catch {}
      const ids = [];
      if (sid) ids.push(sid);
      for (const s of sessions) {
        if (s && s.sessionId && s.sessionId !== sid) ids.push(s.sessionId);
      }
      // 【性能】all 档原为 `for…of + await` **串行 N+1**（实测 28 次往返合计 32.5 s，载荷仅 51 KB）；
      //   改为 Promise.all 并发 —— 结果按 ids 顺序返回 ⇒ **行为等价**，仅把「N 次串行等待」压成一批并发。
      //   注：宿主 HTTP 层的「首触停顿」（冷态秒级 / 暖态毫秒级，**静态路由同样中招** ⇒ 与插件读端无关）
      //   不在本处修复范围，已单独立项。
      const parts = await Promise.all(ids.map(async (id) => {
        let items = [];
        try {
          const r = await api('/batches', id);
          items = (r && r.batches) || [];
        } catch {}
        return items.map((b) => Object.assign({}, b, {
          session: id,
          sessionShort: String(id).slice(0, 8),
          isOwnSession: id === sid
        }));
      }));
      const out = [];
      for (const part of parts) out.push(...part);
      return out;
    }

    // 浏览器端 TERMINAL 副本：Node 端单点 = lib/state/constants.js；
    // 面板段经 window.__ModuleLoader__ 拼接执行（无 ESM import 能力），此处为手工同步副本，
    // batch-list/batch-detail 段共享本作用域引用（渲染时求值）。
    const TERMINAL = ['merged', 'failed', 'skipped', 'conflict'];
    const cardBase = {
      get background() { return T.card; },
      get borderWidth() { return 1; },
      get borderStyle() { return 'solid'; },
      get borderColor() { return T.border; },
      borderRadius: 10
    };
    // 引力条（选中批次作用域）：块由 focusBlocksOf 产出（0 值已收起）；点选 → 设置左栏筛选
    function focusFilterOf(key) {
      if (key === 'gate' || key === 'decision') return 'issue';
      if (key === 'running') return 'running';
      return 'all';
    }

    function FocusStrip({ blocks, onPick }) {
      if (!blocks || !blocks.length) return null;
      const tone = (k) => (k === 'decision' ? pal().escFg : k === 'stuck' || k === 'gate' ? T.warn : k === 'running' ? T.info : T.text2);
      return React.createElement('div', {
        role: 'status',
        'aria-live': 'polite',
        style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }
      },
        React.createElement('span', { style: { fontSize: 10.5, color: T.text3, fontWeight: 600 } }, tt('focus.title')),
        blocks.map((b) => React.createElement(FocusBlock, {
          key: b.key, label: tt('focus.' + b.key), n: b.n, tone: tone(b.key),
          onClick: () => onPick(b.key)
        })),
        // 【波 A · A-1】「点选即筛选左栏」是操作说明正文（用户读它才知道引力块可点）⇒ 上调次级文本。
        React.createElement('span', { style: { fontSize: 10.5, color: T.text2 } }, tt('focus.pick'))
      );
    }

    // 主行动卡（整行，尖端诱导：关键数字 20px/700）；对象 = 列表范围最高优先批次（选中则以选中项为准）
    function ActionCard({ card, pending, onGo }) {
      if (!card) return null;
      const tone = card.order === 0 ? T.error : card.order === 1 ? T.info : card.order === 2 ? T.warn : T.success;
      const args = card.reasonArgs || {};
      const why = fmtCount(tt(card.reasonKey), args.n == null ? 0 : args.n)
        + (args.dangling ? ' · ' + fmtCount(tt('dangling.badge'), args.dangling) : '');
      return React.createElement('div', {
        className: 'psw-card',
        style: Object.assign({}, cardBase, { padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6, borderLeft: '3px solid ' + tone })
      },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' } },
          React.createElement('span', { style: { fontSize: 10.5, color: T.text3, fontWeight: 600 } }, tt('action.title')),
          React.createElement('span', { style: { fontSize: 16, fontWeight: 700, fontFamily: T.mono, color: T.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, card.batchId),
          React.createElement('span', { style: { flex: 1 } }),
          React.createElement('span', { style: { fontSize: 20, fontWeight: 700, fontFamily: T.mono, color: tone, fontVariantNumeric: 'tabular-nums' } }, pending),
          React.createElement('button', {
            type: 'button', className: 'psw-btn', onClick: () => onGo(card),
            style: { fontSize: 10.5, padding: '2px 10px', borderRadius: 999, cursor: 'pointer', border: '1px solid ' + T.accent, background: 'transparent', color: T.accent, fontFamily: 'inherit', fontWeight: 600 }
          }, tt('action.goto'))
        ),
        React.createElement('div', { style: { fontSize: 11, color: T.text2, lineHeight: 1.45 } },
          React.createElement('span', { style: { color: T.text3 } }, tt('action.why') + '：'), why),
        // 【波 A · A-1】「你能做什么」整句是行动指引正文 ⇒ 上调次级文本（与上一行「为什么最重要」的答案同级）。
        React.createElement('div', { style: { fontSize: 11, color: T.text2, lineHeight: 1.45 } },
          tt('action.next') + '：' + tt('focus.pick'))
      );
    }

    // 装配与门禁（簇视图只读节）：GET /governance/assembly 的四键**逐项直译**展示。
    //   phase = 治理装配相位（ok/partial/inert/disabled，值域见 lib/guard/assembly-state.js:28-46）；
    //   configSource = 配置来源（runtime.json/static/default）；hook / writePath = 两条护栏面的装配结果。
    // **不发明**「健康度 / 评分」这类衍生结论：只把端点给的布尔位与字符串翻成中文/英文词。
    // 缺键 ⇒ 该行不渲染（不补假值）；取件失败 ⇒ ReadonlyNotice 出「未启用 / 读取失败」一句。
    function GovernanceAssemblyCard() {
      const [view, setView] = useState(null);
      useEffect(() => {
        let alive = true;
        (async () => {
          const r = await readonlyGet('/governance/assembly');
          if (alive) setView(assemblyViewOf(r));
        })();
        return () => { alive = false; };
      }, []);
      const rep = view && view.report ? view.report : null;
      const items = [];
      // 三值词：真 / 假 / 端点未给（'—' 是中性占位，不是「未装」这个事实）
      const tri = (v, onKey, offKey) => (v === true ? tt(onKey) : v === false ? tt(offKey) : '—');
      if (rep && rep.hook) {
        items.push({
          k: 'assembly.hook',
          v: tri(rep.hook.installed, 'assembly.installed', 'assembly.notInstalled')
            + (rep.hook.inert === true ? ' · ' + tt('assembly.inert') : '')
            + (rep.hook.reason ? ' · ' + rep.hook.reason : '')
        });
      }
      if (rep && rep.writePath) {
        items.push({
          k: 'assembly.writePath',
          v: tri(rep.writePath.installed, 'assembly.installed', 'assembly.notInstalled')
            + (rep.writePath.disabled === true ? ' · ' + tt('assembly.disabled') : '')
            + (rep.writePath.missing.length ? ' · ' + fmtCount(tt('assembly.missing'), rep.writePath.missing.length) : '')
        });
      }
      if (rep && rep.phase) items.push({ k: 'assembly.phase', v: rep.phase });
      if (rep && rep.configSource) items.push({ k: 'assembly.configSource', v: rep.configSource });
      return React.createElement('div', {
        className: 'psw-card',
        style: Object.assign({}, cardBase, { padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 4 })
      },
        React.createElement(SectionTitle, null, tt('assembly.title')),
        view
          ? React.createElement(ReadonlyNotice, { state: view.state })
          : React.createElement(Skeleton, { h: 12 }),
        items.length
          ? React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 10 } },
              items.map((it, i) => React.createElement('span', { key: i, style: { fontSize: 10.5, color: T.text2 } },
                React.createElement('span', null, tt(it.k) + ' '),
                React.createElement('span', { style: { fontFamily: T.mono } }, it.v))))
          : null
      );
    }

    function ClusterWorkbench({ sessionId }) {
      const [batches, setBatches] = useState(null);
      const [sel, setSel] = useState(null);
      const [detail, setDetail] = useState(null);
      const [updated, setUpdated] = useState(null);
      const [mode, setMode] = useState('sse'); // 'sse' | 'poll'（SSE 降级回轮询状态）
      const [scope, setScope] = useState('own'); // 'own' 本会话 | 'all' 全部会话（跨会话聚合显式化）
      const [listFilter, setListFilter] = useState('all');
      const [loadErr, setLoadErr] = useState(null);
      const [staleAt, setStaleAt] = useState(null);
      const [copied, setCopied] = useState(false);
      const [, setThemeTick] = useState(0);
      const sid = sessionId || '';

      useEffect(() => {
        const apply = () => {
          const t = detectTheme();
          if (t !== CURRENT_THEME) { CURRENT_THEME = t; setThemeTick((x) => x + 1); }
        };
        apply();
        let mo = null;
        try {
          if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
            mo = new MutationObserver(apply);
            mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ds-dark-theme'], subtree: true });
          }
        } catch {}
        let mq = null;
        try {
          if (typeof matchMedia !== 'undefined') {
            mq = matchMedia('(prefers-color-scheme: light)');
            if (mq.addEventListener) mq.addEventListener('change', apply);
          }
        } catch {}
        return () => {
          if (mo) mo.disconnect();
          if (mq && mq.removeEventListener) mq.removeEventListener('change', apply);
        };
      }, []);

      useEffect(() => {
        let alive = true;
        let es = null;
        let pollIv = null;
        let lastBeat = 0;
        let degraded = false;
        const seen = new Map(); // batchId -> 已见 eventCount（服务端摘要去重，旧于当前忽略）
        const tick = async () => {
          try {
            const agg = await aggregateBatches(scope === 'all' ? '' : sid);
            if (!alive) return;
            setBatches(agg); setUpdated(new Date()); setLoadErr(null);
            for (const b of agg) {
              if (typeof b.eventCount === 'number') seen.set(b.batchId, Math.max(seen.get(b.batchId) || 0, b.eventCount));
            }
          } catch (e) {
            // 拉取失败**不清屏**：保留上次成功数据 + 标注「数据可能过期」（禁静默降级）
            if (alive) { setLoadErr(String((e && e.message) || e)); setStaleAt(new Date()); }
          }
        };
        const startPoll = () => { if (degraded || pollIv) return; degraded = true; setMode('poll'); pollIv = setInterval(tick, 3000); };
        const stopPoll = () => { degraded = false; if (pollIv) { clearInterval(pollIv); pollIv = null; } setMode('sse'); };
        const onBatch = (ev) => {
          lastBeat = Date.now();
          try {
            const d = JSON.parse(ev.data);
            const bid = d.batchId, n = d.eventCount;
            if (bid && typeof n === 'number' && seen.get(bid) != null && n <= seen.get(bid)) return; // 旧于当前忽略
            if (bid && typeof n === 'number') seen.set(bid, n);
            tick();
          } catch { tick(); }
        };
        const onHeartbeat = () => { lastBeat = Date.now(); if (degraded) stopPoll(); }; // 心跳恢复 → 回 SSE
        const connect = () => {
          try {
            if (typeof EventSource === 'undefined' || !sid) { startPoll(); return; }
            es = new EventSource('/api/dsh-punky-swarm/stream?session=' + encodeURIComponent(sid));
            es.addEventListener('batch', onBatch);
            es.addEventListener('heartbeat', onHeartbeat);
            es.onopen = () => { lastBeat = Date.now(); stopPoll(); };
            es.onerror = () => { lastBeat = Date.now(); if (!degraded) startPoll(); }; // 断流 → 轮询兜底（EventSource 自动重连）
          } catch { startPoll(); }
        };
        tick();
        connect();
        const stall = setInterval(() => {
          if (!degraded && es && lastBeat && Date.now() - lastBeat > 15000) startPoll(); // 15s 无心跳 → 降级轮询
        }, 5000);
        return () => { alive = false; if (es) { try { es.close(); } catch {} } if (pollIv) clearInterval(pollIv); clearInterval(stall); };
      }, [sid, scope]);

      // 深链读端：#cluster=<session>:<batchId>&view=... ⇒ 选中该批次（刷新后保持；仅读，不写引擎）
      useEffect(() => {
        try {
          const m = /(?:^|[#&])cluster=([^&]+)/.exec(String((typeof location !== 'undefined' && location.hash) || ''));
          if (!m || !m[1]) return;
          const raw = decodeURIComponent(m[1]);
          const i = raw.lastIndexOf(':');
          if (i > 0) setSel({ session: raw.slice(0, i), batchId: raw.slice(i + 1) });
        } catch {}
      }, []);

      // SSE 详情流：信号 → 回拉 /batch + 双 /mailbox（复用既有逻辑）；降级回轮询语义同列表流
      useEffect(() => {
        if (!sel) { setDetail(null); return; }
        let alive = true;
        let es = null;
        let pollIv = null;
        let lastBeat = 0;
        let degraded = false;
        let lastCount = null;
        const tick = async () => {
          try {
            const d = await api('/batch?batchId=' + encodeURIComponent(sel.batchId), sel.session);
            let mail = { inbox: [], broadcast: [] };
            try { mail.inbox = (await api('/mailbox?batchId=' + encodeURIComponent(sel.batchId) + '&box=inbox', sel.session)).items; } catch {}
            try { mail.broadcast = (await api('/mailbox?batchId=' + encodeURIComponent(sel.batchId) + '&box=broadcast', sel.session)).items; } catch {}
            if (alive) { setDetail(Object.assign({}, d, { mail })); lastCount = d.eventCount; setLoadErr(null); }
          } catch (e) {
            if (alive) { setLoadErr(String((e && e.message) || e)); setStaleAt(new Date()); }
          }
        };
        const startPoll = () => { if (degraded || pollIv) return; degraded = true; setMode('poll'); pollIv = setInterval(tick, 3000); };
        const stopPoll = () => { degraded = false; if (pollIv) { clearInterval(pollIv); pollIv = null; } setMode('sse'); };
        const onSignal = (ev) => {
          lastBeat = Date.now();
          try {
            const d = JSON.parse(ev.data);
            if (typeof d.eventCount === 'number' && lastCount != null && d.eventCount <= lastCount) return; // 旧于当前忽略
            tick();
          } catch { tick(); }
        };
        const onHeartbeat = () => { lastBeat = Date.now(); if (degraded) stopPoll(); };
        const connect = () => {
          try {
            if (typeof EventSource === 'undefined' || !sel.session) { startPoll(); return; }
            es = new EventSource('/api/dsh-punky-swarm/stream?session=' + encodeURIComponent(sel.session) + '&batchId=' + encodeURIComponent(sel.batchId));
            es.addEventListener('batch', onSignal);
            es.addEventListener('mailbox', onSignal); // 帧协议 event: mailbox（mailbox 目录变更信号，回拉双 /mailbox）
            es.addEventListener('heartbeat', onHeartbeat);
            es.onopen = () => { lastBeat = Date.now(); stopPoll(); };
            es.onerror = () => { lastBeat = Date.now(); if (!degraded) startPoll(); };
          } catch { startPoll(); }
        };
        tick();
        connect();
        const stall = setInterval(() => {
          if (!degraded && es && lastBeat && Date.now() - lastBeat > 15000) startPoll();
        }, 5000);
        return () => { alive = false; if (es) { try { es.close(); } catch {} } if (pollIv) clearInterval(pollIv); clearInterval(stall); };
      }, [sel]);

      const list = batches || [];
      const running = list.filter((b) => b.phase === 'running').length;
      const doneCnt = list.filter((b) => b.phase === 'complete').length;
      let issues = 0;
      for (const b of list) {
        const vals = Object.values(b.lanes || {});
        issues += vals.filter((s) => s === 'failed' || s === 'conflict').length;
      }
      const liveColor = !batches ? T.dim : running ? T.warn : T.success;
      const halo = !batches ? 'transparent' : running ? pal().haloWarn : pal().haloSuccess;
      const updatedText = updated
        ? updated.toTimeString().slice(0, 8)
        : '--:--:--';
      // 选中批次作用域：引力条 / 主行动卡 / 详情共用同一份数据（无选中 ⇒ 引力条不渲染，首屏焦点交主行动卡）
      const selDetail = detail && sel && detail.batchId === sel.batchId ? detail : null;
      const selMail = selDetail && selDetail.mail ? selDetail.mail : { inbox: [], broadcast: [] };
      const selEvs = selDetail ? (selDetail.recentEvents || []) : [];
      const focus = selDetail ? focusBlocksOf(selDetail, selMail, selEvs) : [];
      const card = actionCardOf(list, sel, selDetail, selMail, selEvs);
      const cardScope = card && selDetail && selDetail.batchId === card.batchId ? selDetail : (card ? list.filter((b) => b.batchId === card.batchId)[0] : null);
      const cardPending = cardScope ? Object.values(cardScope.lanes || {}).filter((s) => TERMINAL.indexOf(s) < 0).length : 0;
      const selectBatch = (b) => {
        const next = b && b.batchId ? { session: b.session || sid, batchId: b.batchId } : null;
        setSel(next);
        try {
          if (next && typeof location !== 'undefined') {
            location.hash = 'cluster=' + encodeURIComponent(next.session + ':' + next.batchId) + '&view=lanes';
          }
        } catch {}
      };
      const copyLink = () => {
        try {
          if (typeof location !== 'undefined' && navigator && navigator.clipboard) navigator.clipboard.writeText(location.href);
          setCopied(true);
        } catch {}
      };
      const rangeBtn = (key) => React.createElement('button', {
        key: key,
        type: 'button',
        className: 'psw-btn',
        'aria-pressed': scope === key,
        onClick: () => setScope(key),
        style: {
          fontSize: 10.5, padding: '1px 8px', borderRadius: 999, cursor: 'pointer',
          border: '1px solid ' + (scope === key ? T.accent : T.border),
          background: scope === key ? T.selBg : 'transparent',
          color: scope === key ? T.text : T.text3, fontFamily: 'inherit'
        }
      }, tt(key === 'own' ? 'view.range.own' : 'view.range.all'));

      return React.createElement('div', {
        'aria-busy': !batches,
        style: {
          flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10,
          padding: '14px 16px', color: T.text, fontFamily: T.font
        }
      },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, minHeight: 28, flexWrap: 'wrap' } },
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
            React.createElement('span', { style: { fontSize: 15, fontWeight: 700, letterSpacing: 0.2 } }, tt('view.cluster')),
            React.createElement('span', { className: 'psw-pulse', style: { width: 7, height: 7, borderRadius: 999, background: liveColor, boxShadow: '0 0 0 3px ' + halo } }),
            React.createElement('span', { style: { fontSize: 10.5, fontWeight: 600, letterSpacing: 0.8, color: liveColor } }, tt('live'))
          ),
          React.createElement('span', { style: { display: 'flex', alignItems: 'center', gap: 4 } }, rangeBtn('own'), rangeBtn('all')),
          React.createElement('span', { style: { flex: 1 } }),
          React.createElement('button', {
            type: 'button', className: 'psw-btn', onClick: copyLink,
            style: { fontSize: 10.5, padding: '1px 8px', borderRadius: 999, cursor: 'pointer', border: '1px solid ' + T.border, background: 'transparent', color: T.text3, fontFamily: 'inherit' }
          }, copied ? tt('view.copied') : tt('view.copy')),
          React.createElement('span', { style: { fontSize: 10.5, color: T.text3, fontFamily: T.mono } }, tt(mode === 'poll' ? 'stream.fallback' : 'stream.live')),
          React.createElement('span', { style: { fontSize: 10.5, color: T.text3, fontFamily: T.mono, fontVariantNumeric: 'tabular-nums' } }, '· ' + tt('updated') + ' ' + updatedText)
        ),
        React.createElement('div', { role: 'status', 'aria-atomic': 'true', style: { display: 'flex', gap: 8 } },
          React.createElement(Stat, { label: tt('stat.total'), value: list.length }),
          React.createElement(Stat, { label: tt('stat.running'), value: running, color: T.warn }),
          React.createElement(Stat, { label: tt('stat.done'), value: doneCnt, color: T.success }),
          React.createElement(Stat, { label: tt('stat.issues'), value: issues, color: issues ? T.error : T.text3 })
        ),
        // 【punky-panel-wire-c-20261205】装配与门禁（GET /governance/assembly 四键只读；
        //   404/网络/形状不符在组件内降级成一句文案，不开 SSE、失败不重试）
        React.createElement(GovernanceAssemblyCard, null),
        loadErr
          ? React.createElement('div', {
              role: 'status', 'aria-live': 'polite',
              style: Object.assign({}, cardBase, { padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 8, borderColor: T.error, flexWrap: 'wrap' })
            },
              React.createElement('span', { style: { fontSize: 11, color: T.error, fontWeight: 600 } }, tt('load.error') + ' · ' + loadErr),
              React.createElement('span', { style: { fontSize: 10.5, color: T.text3 } },
                (staleAt ? updatedText : '--:--:--') + ' · ' + tt('stale.data')),
              React.createElement('button', {
                type: 'button', className: 'psw-btn',
                onClick: () => { setLoadErr(null); setUpdated(null); },
                style: { fontSize: 10.5, padding: '1px 8px', borderRadius: 999, cursor: 'pointer', border: '1px solid ' + T.border, background: 'transparent', color: T.text2, fontFamily: 'inherit' }
              }, tt('load.retry'))
            )
          : null,
        React.createElement(FocusStrip, { blocks: focus, onPick: (key) => setListFilter(focusFilterOf(key)) }),
        React.createElement(ActionCard, { card: card, pending: cardPending, onGo: (c) => selectBatch({ batchId: c.batchId, session: c.session || sid }) }),
        React.createElement('div', { className: 'psw-panes' },
          // 【B-6】detail = 选中批次的 `/batch` 帧（T-1=②：左栏摘要只对选中项、只读已拉取的那一份，零额外请求）
          React.createElement(BatchList, { batches: batches, selected: sel, onSelect: selectBatch, loading: true, filter: listFilter, onFilter: setListFilter, detail: selDetail }),
          React.createElement(BatchDetail, { d: detail })
        )
      );
    }

    function apply(ctx) {
      if (typeof document !== 'undefined' && !document.getElementById('dsh-punky-swarm-ui')) {
        const el = document.createElement('style');
        el.id = 'dsh-punky-swarm-ui';
        el.textContent = "body{--psw-shimmer-a:#eef2f7;--psw-shimmer-b:rgba(120,140,170,.16)}\nbody[data-ds-dark-theme]{--psw-shimmer-a:#1d2740;--psw-shimmer-b:rgba(148,163,184,.14)}\n.psw-scroll::-webkit-scrollbar{width:8px;height:8px}\n.psw-scroll::-webkit-scrollbar-thumb{background:var(--dsw-alias-scrollbar-bg-l1,rgba(148,163,184,.35));border-radius:999px}\n.psw-scroll::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-scrollbar-hover-l1,rgba(148,163,184,.5))}\n.psw-btn{transition:background .15s ease,border-color .15s ease,transform .15s ease}\n.psw-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(148,163,184,.09))}\n.psw-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4f8cff);outline-offset:2px}\n.psw-card{transition:border-color .15s ease,background .15s ease}\n.psw-pulse{animation:pswPulse 2s ease-in-out infinite}\n@keyframes pswPulse{0%,100%{opacity:1}50%{opacity:.3}}\n.psw-shimmer{background:linear-gradient(90deg,var(--psw-shimmer-a) 30%,var(--psw-shimmer-b) 50%,var(--psw-shimmer-a) 70%);background-size:200% 100%;animation:pswShimmer 1.4s linear infinite}\n@keyframes pswShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}\n.psw-panes{display:flex;gap:12px;flex:1;min-height:0}\n@media (max-width:760px){.psw-panes{flex-direction:column}.psw-list{width:100%!important;max-height:240px}}\n@media (prefers-reduced-motion:reduce){.psw-pulse,.psw-shimmer{animation:none}.psw-btn,.psw-card{transition:none}}";
        document.head.appendChild(el);
      }
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-punky-swarm: dictionaries');
      const t = ctx.locale.bind(NS);
      ctx.slots.inject('conversation.view', () => ctx.slots.register({
        name: 'conversation.view',
        id: 'cluster',
        order: 20,
        locale: NS,
        label: () => t('view.cluster'),
        inject: (sessionId) => ({ sessionId })
      }, ClusterWorkbench));
      // 治理配置页 + 能力目录（settings.section；与 conversation.view 并存，两 seat 互不排他）。
      // order=16：出厂占用 0/10/15/20，16..19 空闲位取 16；
      // label thunk 随 locale 惰性重读；页面自带取数，inject 省略（owner 仅收 { close }）。
      // 【punky-panel-wire-c-20261205】渲染器 = GovernanceSection（gov-config.js）：配置页 + 能力目录两子块并列；
      //   为什么加这层薄包装：目录卡不得随配置页的 loading/error 早退分支一起消失（两处取数互不牵连）。
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'governance-config',
        order: 16,
        locale: NS,
        label: () => t('nav.governance')
      }, GovernanceSection));
    }

    module.exports = { apply, inject };
    return module.exports;
