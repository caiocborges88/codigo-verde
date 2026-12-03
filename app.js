(function () {
  'use strict';

  const DEFAULT_API_URL =
    'https://script.google.com/macros/s/AKfycbwlEFPRPfPrpaBZDrhT_WhlpJC4W6CzGfjVCxvMC9LgCCPtpkq35xR_1cKpbyUGOAS1/exec';
  const COMPS = ['TTA', 'SC', 'Coruja', 'Amistoso', 'TPM', 'Festival Cruz', 'JC', 'Outro'];
  const POSITIONS = [
    ['', 'Selecionar...'],
    ['GOL', 'GOL — Goleiro'],
    ['ZAG', 'ZAG — Zagueiro'],
    ['LAT', 'LAT — Lateral'],
    ['VOL', 'VOL — Volante'],
    ['MEI', 'MEI — Meio-campo'],
    ['ATA', 'ATA — Atacante'],
    ['TEC', 'TEC — Comissão']
  ];

  const KEYS = {
    PIN: 'cv_admin_pin_v2',
    API_URL: 'cv_admin_api_url_v2',
    CACHE: 'cv_admin_state_cache_v2',
    LIVE: 'cv_admin_live_match_v2',
    QUEUE: 'cv_admin_pending_matches_v2'
  };

  let apiUrl = localStorage.getItem(KEYS.API_URL) || DEFAULT_API_URL;
  let currentPin = localStorage.getItem(KEYS.PIN) || '';
  let pinDraft = '';
  let state = null;
  let activeTab = 'live';
  let liveSubMode = 'live'; // 'live' | 'quick'
  let awardsSubTab = 'tally'; // 'tally' | 'votes'
  let matchFilterComp = 'ALL';
  let matchFilterQuery = '';
  let squadFilterQuery = '';
  let timerInterval = null;
  let deferredInstallPrompt = null;

  // Quick retroactive match state
  let quickMatch = { comp: 'Amistoso', opp: '', gf: 0, ga: 0, hasPen: false, penCv: '', penOpp: '', scorers: [], assists: [] };

  // Live matchday state (auto-saved to localStorage)
  let liveMatch = loadLiveMatch();

  function defaultLiveMatch() {
    return {
      step: 'setup', // 'setup' | 'playing' | 'finish'
      comp: 'Amistoso',
      opp: '',
      lineup: [],
      gf: 0,
      ga: 0,
      period: '1ºT',
      timerRunning: false,
      timerBaseSec: 0,
      timerStartedAt: null,
      events: [],
      mvp: '',
      notes: '',
      hasPen: false,
      penCv: '',
      penOpp: ''
    };
  }

  function loadLiveMatch() {
    try {
      const raw = localStorage.getItem(KEYS.LIVE);
      if (raw) return Object.assign(defaultLiveMatch(), JSON.parse(raw));
    } catch (e) {}
    return defaultLiveMatch();
  }

  function persistLiveMatch() {
    try {
      localStorage.setItem(KEYS.LIVE, JSON.stringify(liveMatch));
    } catch (e) {}
    const badge = document.getElementById('liveBadge');
    if (badge) {
      const isOngoing = liveMatch.step !== 'setup' || liveMatch.events.length > 0;
      badge.classList.toggle('hidden', !isOngoing);
    }
  }

  function loadPendingQueue() {
    try {
      return JSON.parse(localStorage.getItem(KEYS.QUEUE) || '[]');
    } catch (e) {
      return [];
    }
  }

  function savePendingQueue(list) {
    try {
      localStorage.setItem(KEYS.QUEUE, JSON.stringify(list));
    } catch (e) {}
    renderPendingBanner();
  }

  function vibrate(ms) {
    try {
      if (navigator.vibrate) navigator.vibrate(ms || 25);
    } catch (e) {}
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getInitials(name) {
    const p = String(name || 'CV').trim().split(/\s+/);
    return p.length >= 2 ? (p[0][0] + p[1][0]).toUpperCase() : p[0].slice(0, 2).toUpperCase();
  }

  function showToast(msg, isErr) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast' + (isErr ? ' err' : '');
    clearTimeout(window._cvToastTimer);
    window._cvToastTimer = setTimeout(() => el.classList.add('hidden'), 3400);
  }

  function setStatus(online, text) {
    const dot = document.getElementById('statusDot');
    const lbl = document.getElementById('statusText');
    if (dot) dot.classList.toggle('offline', !online);
    if (lbl) lbl.textContent = text;
  }

  // ==================== API CLIENT (CORS-SAFE POST) ====================
  async function resolveApiUrlFromSite() {
    if (localStorage.getItem(KEYS.API_URL)) return;
    try {
      const res = await fetch('../data/seasons.json', { cache: 'no-cache' });
      if (res.ok) {
        const reg = await res.json();
        if (reg && reg.sheetsApiUrl) apiUrl = String(reg.sheetsApiUrl).trim();
      }
    } catch (e) {}
  }

  async function callAdminApi(adminAction, data, pinOverride) {
    const pinToUse = pinOverride !== undefined ? pinOverride : currentPin;
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        adminAction: adminAction,
        pin: pinToUse,
        data: data || {}
      }),
      redirect: 'follow'
    });
    if (!res.ok) throw new Error('Erro de conexão (HTTP ' + res.status + ')');
    const json = await res.json();
    if (json && (json.ok === false || json.error)) {
      throw new Error(json.error || json.message || 'Erro retornado pela API.');
    }
    if (adminAction !== 'login' && adminAction !== 'state' && window.parent && window.parent !== window) {
      try { window.parent.postMessage({ type: 'cv-admin-changed' }, window.location.origin); } catch (e) {}
    }
    return json;
  }

  function returnToPublicApp() {
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'cv-close-admin' }, window.location.origin);
        return;
      } catch (e) {}
    }
    window.location.href = '../index.html';
  }

  function saveStateCache(data) {
    try {
      localStorage.setItem(KEYS.CACHE, JSON.stringify(data));
    } catch (e) {}
  }

  function loadStateCache() {
    try {
      const raw = localStorage.getItem(KEYS.CACHE);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  // ==================== BOTTOM SHEET ====================
  function openSheet(title, html, onBind) {
    document.getElementById('sheetTitle').textContent = title;
    const body = document.getElementById('sheetBody');
    body.innerHTML = html;
    document.getElementById('sheetBackdrop').classList.remove('hidden');
    if (typeof onBind === 'function') onBind(body);
  }

  function closeSheet() {
    document.getElementById('sheetBackdrop').classList.add('hidden');
    document.getElementById('sheetBody').innerHTML = '';
  }

  // ==================== PIN LOGIN ====================
  function renderPinDots() {
    const box = document.getElementById('pinDots');
    const count = Math.max(4, pinDraft.length);
    let html = '';
    for (let i = 0; i < count; i++) {
      html += `<span class="pin-dot ${i < pinDraft.length ? 'filled' : ''}"></span>`;
    }
    box.innerHTML = html;
    document.getElementById('pinSubmitBtn').disabled = pinDraft.length < 4;
  }

  async function attemptLogin(pin, season) {
    const errEl = document.getElementById('pinError');
    const submitBtn = document.getElementById('pinSubmitBtn');
    errEl.textContent = '';
    submitBtn.disabled = true;
    submitBtn.textContent = '...';

    try {
      const data = await callAdminApi('login', { season: season || null }, pin);
      currentPin = pin;
      localStorage.setItem(KEYS.PIN, pin);
      saveStateCache(data);
      enterDashboard(data, true);
    } catch (err) {
      const isNetwork = !navigator.onLine || /Failed to fetch|NetworkError|conexão/i.test(err.message);
      const cached = loadStateCache();
      if (isNetwork && cached && currentPin && pin === currentPin) {
        enterDashboard(cached, false);
        showToast('Modo offline ativo (usando cache local).');
        return;
      }
      errEl.textContent = err.message || 'PIN incorreto ou erro de rede.';
      const dots = document.getElementById('pinDots');
      dots.classList.remove('shake');
      void dots.offsetWidth;
      dots.classList.add('shake');
      vibrate([40, 40, 40]);
      pinDraft = '';
      renderPinDots();
    } finally {
      submitBtn.textContent = 'OK';
      submitBtn.disabled = pinDraft.length < 4;
    }
  }

  function enterDashboard(data, isOnline) {
    state = data;
    document.getElementById('pinScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');
    setStatus(isOnline, isOnline ? 'Sincronizado' : 'Modo Offline');
    renderAll();
  }

  function lockApp() {
    localStorage.removeItem(KEYS.PIN);
    currentPin = '';
    pinDraft = '';
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('pinScreen').classList.remove('hidden');
    document.getElementById('pinError').textContent = '';
    renderPinDots();
  }

  async function refreshState(seasonOverride) {
    const btn = document.getElementById('refreshBtn');
    btn.classList.add('spinning');
    try {
      const data = await callAdminApi('state', { season: seasonOverride || (state ? state.season : null) });
      state = data;
      saveStateCache(data);
      setStatus(true, 'Sincronizado');
      renderAll();
      showToast('Dados atualizados!');
    } catch (err) {
      setStatus(false, 'Sem conexão');
      showToast(err.message || 'Falha ao sincronizar.', true);
    } finally {
      btn.classList.remove('spinning');
    }
  }

  // ==================== RENDER CORE ====================
  function renderPendingBanner() {
    const queue = loadPendingQueue();
    const banner = document.getElementById('pendingQueueBanner');
    if (!queue.length) {
      banner.classList.add('hidden');
      return;
    }
    banner.classList.remove('hidden');
    document.getElementById('pendingQueueText').textContent =
      queue.length === 1
        ? '1 partida salva offline aguardando envio'
        : `${queue.length} partidas salvas offline aguardando envio`;
  }

  function renderTopbarAndKpis() {
    if (!state) return;
    const sel = document.getElementById('seasonSelect');
    const seasons = state.availableSeasons || [state.season];
    sel.innerHTML = seasons
      .map((yr) => `<option value="${yr}" ${Number(yr) === Number(state.season) ? 'selected' : ''}>${yr}</option>`)
      .join('');

    const k = state.kpis;
    document.getElementById('kpiJ').textContent = k.j;
    document.getElementById('kpiNext').textContent = `Próx #${k.j + 1}`;
    document.getElementById('kpiAprov').textContent = String(k.aprov).replace('.', ',') + '%';
    document.getElementById('kpiVed').textContent = `${k.v}V ${k.e}E ${k.d}D`;
    document.getElementById('kpiGoals').textContent = k.gp;
    document.getElementById('kpiSg').textContent = `SG ${k.sg >= 0 ? '+' + k.sg : k.sg}`;
    document.getElementById('kpiSquad').textContent = (state.squad || []).length;
    document.getElementById('kpiVotes').textContent = `${(state.votes || []).length} votos`;
  }

  function renderAll() {
    renderTopbarAndKpis();
    renderPendingBanner();
    persistLiveMatch();
    renderLiveTab();
    renderMatchesTab();
    renderSquadTab();
    renderAwardsTab();
    renderConfigTab();
  }

  function switchTab(tab) {
    activeTab = tab;
    ['live', 'matches', 'squad', 'awards', 'config'].forEach((t) => {
      document.getElementById('view-' + t).classList.toggle('hidden', t !== tab);
    });
    document.querySelectorAll('[data-nav]').forEach((b) => {
      b.classList.toggle('active', b.dataset.nav === tab);
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ==================== TIMER HELPERS ====================
  function getElapsedSeconds() {
    let sec = liveMatch.timerBaseSec || 0;
    if (liveMatch.timerRunning && liveMatch.timerStartedAt) {
      sec += Math.floor((Date.now() - liveMatch.timerStartedAt) / 1000);
    }
    return Math.max(0, sec);
  }

  function formatClock(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function getCurrentMinute() {
    return Math.max(1, Math.ceil(getElapsedSeconds() / 60));
  }

  function syncTimerTick() {
    if (timerInterval) clearInterval(timerInterval);
    if (liveMatch.timerRunning) {
      timerInterval = setInterval(() => {
        const el = document.getElementById('liveClockDisplay');
        if (el) el.textContent = formatClock(getElapsedSeconds());
      }, 500);
    }
  }

  // ==================== TAB 1: AO VIVO & LANÇAMENTO RÁPIDO ====================
  function renderLiveTab() {
    const root = document.getElementById('view-live');
    if (!state) return;

    const modeSwitch = `
      <div class="segmented">
        <button type="button" class="seg-btn ${liveSubMode === 'live' ? 'active' : ''}" data-live-mode="live">⏱️ Partida ao Vivo</button>
        <button type="button" class="seg-btn ${liveSubMode === 'quick' ? 'active' : ''}" data-live-mode="quick">➕ Lançamento Rápido</button>
      </div>
    `;

    if (liveSubMode === 'quick') {
      root.innerHTML = modeSwitch + buildQuickMatchHtml();
      bindQuickMatchEvents(root);
      return;
    }

    if (liveMatch.step === 'setup') {
      root.innerHTML = modeSwitch + buildLiveSetupHtml();
      bindLiveSetupEvents(root);
    } else if (liveMatch.step === 'playing') {
      root.innerHTML = modeSwitch + buildLivePlayingHtml();
      bindLivePlayingEvents(root);
      syncTimerTick();
    } else {
      root.innerHTML = modeSwitch + buildLiveFinishHtml();
      bindLiveFinishEvents(root);
    }

    root.querySelectorAll('[data-live-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        liveSubMode = b.dataset.liveMode;
        renderLiveTab();
      });
    });
  }

  function buildLiveSetupHtml() {
    const squadSorted = [...(state.squad || [])].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    const selectedSet = new Set(liveMatch.lineup);

    return `
      <div class="card card-accent">
        <h2 class="card-title">1. Configurar Partida</h2>
        <p class="card-desc">Marque quem foi pro jogo — todos os selecionados ganham <strong>+1 Jogo</strong> automático ao finalizar.</p>
        <div class="grid-2">
          <div class="field">
            <label for="liveComp">Competição</label>
            <select id="liveComp" class="select">
              ${COMPS.map((c) => `<option value="${c}" ${liveMatch.comp === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="liveOpp">Adversário</label>
            <input id="liveOpp" type="text" class="input" placeholder="Ex: Rayo Proletário" value="${esc(liveMatch.opp)}" />
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">Lista de Presença</h3>
            <div style="font-size:12px;color:var(--lime);font-weight:700;">${liveMatch.lineup.length} jogadores selecionados</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" id="lineupAllBtn" class="btn btn-secondary btn-xs">Todos</button>
            <button type="button" id="lineupClearBtn" class="btn btn-ghost btn-xs">Limpar</button>
          </div>
        </div>
        <div class="lineup-grid">
          ${squadSorted
            .map((p) => {
              const sel = selectedSet.has(p.name);
              return `
                <button type="button" class="lineup-chip ${sel ? 'selected' : ''}" data-toggle-lineup="${esc(p.name)}">
                  <div class="avatar" style="width:32px;height:32px;font-size:11px;">
                    ${p.photo ? `<img src="${esc(p.photo)}" alt="" />` : getInitials(p.name)}
                  </div>
                  <div style="min-width:0;">
                    <div class="lineup-chip-name">${esc(p.name)}</div>
                    <div class="lineup-chip-sub">${esc(p.pos || 'ELENCO')} • ${p.goals}G</div>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <button type="button" id="startLiveMatchBtn" class="btn btn-primary btn-full" style="height:50px;font-size:15px;">
        ⚽ Iniciar Partida ao Vivo
      </button>
    `;
  }

  function bindLiveSetupEvents(root) {
    root.querySelector('#liveComp').addEventListener('change', (e) => {
      liveMatch.comp = e.target.value;
      persistLiveMatch();
    });
    root.querySelector('#liveOpp').addEventListener('input', (e) => {
      liveMatch.opp = e.target.value;
      persistLiveMatch();
    });
    root.querySelectorAll('[data-toggle-lineup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.toggleLineup;
        const idx = liveMatch.lineup.indexOf(name);
        if (idx >= 0) liveMatch.lineup.splice(idx, 1);
        else liveMatch.lineup.push(name);
        vibrate(12);
        persistLiveMatch();
        renderLiveTab();
      });
    });
    root.querySelector('#lineupAllBtn').addEventListener('click', () => {
      liveMatch.lineup = (state.squad || []).map((p) => p.name);
      persistLiveMatch();
      renderLiveTab();
    });
    root.querySelector('#lineupClearBtn').addEventListener('click', () => {
      liveMatch.lineup = [];
      persistLiveMatch();
      renderLiveTab();
    });
    root.querySelector('#startLiveMatchBtn').addEventListener('click', () => {
      if (!liveMatch.opp.trim()) {
        showToast('Informe o nome do adversário primeiro.', true);
        root.querySelector('#liveOpp').focus();
        return;
      }
      liveMatch.step = 'playing';
      liveMatch.timerRunning = true;
      liveMatch.timerStartedAt = Date.now();
      vibrate(40);
      persistLiveMatch();
      renderLiveTab();
    });
  }

  function buildLivePlayingHtml() {
    const eventsHtml = liveMatch.events.length
      ? [...liveMatch.events]
          .reverse()
          .map((ev) => {
            let icon = '📝';
            let text = esc(ev.note || '');
            if (ev.type === 'goal' && ev.team === 'cv') {
              icon = '⚽';
              text = `<strong>GOL CV — ${esc(ev.player)}</strong>` + (ev.assist ? ` <span style="color:var(--sub)">(assist. ${esc(ev.assist)})</span>` : '');
            } else if (ev.type === 'goal' && ev.team === 'opp') {
              icon = '🔴';
              text = `Gol ${esc(liveMatch.opp)}`;
            } else if (ev.type === 'card') {
              icon = ev.note === 'Vermelho' ? '🟥' : '🟨';
              text = `Cartão ${esc(ev.note || 'Amarelo')} — <strong>${esc(ev.player)}</strong>`;
            } else if (ev.type === 'save') {
              icon = '🧤';
              text = `Defesaça — <strong>${esc(ev.player)}</strong>`;
            }
            return `
              <div class="timeline-item">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <span class="timeline-min">${ev.min}'</span>
                  <span>${icon}</span>
                  <div style="font-size:13px;line-height:1.3;">${text}</div>
                </div>
                <button type="button" class="btn btn-ghost btn-xs" data-undo-ev="${esc(ev.id)}" title="Desfazer">✕</button>
              </div>
            `;
          })
          .join('')
      : `<div style="color:var(--muted);font-size:12px;text-align:center;padding:12px 0;">Nenhum lance anotado ainda. Use os botões acima durante o jogo.</div>`;

    return `
      <div class="scoreboard-hero">
        <div class="timer-row">
          <button type="button" id="togglePeriodBtn" class="pill lime" style="border:0;padding:5px 10px;">${esc(liveMatch.period)}</button>
          <span id="liveClockDisplay" class="timer-clock ${liveMatch.timerRunning ? 'running' : ''}">${formatClock(getElapsedSeconds())}</span>
          <button type="button" id="toggleTimerBtn" class="btn btn-secondary btn-xs">${liveMatch.timerRunning ? '⏸ Pausar' : '▶ Rodar'}</button>
          <button type="button" id="resetTimerBtn" class="btn btn-ghost btn-xs" title="Zerar cronômetro">↺</button>
        </div>

        <div style="font-size:11px;color:var(--muted);margin-bottom:6px;">${esc(liveMatch.comp)} • ${liveMatch.lineup.length} presentes</div>

        <div class="score-main">
          <div>
            <div class="score-team-lbl cv">CÓDIGO VERDE</div>
            <div class="score-big cv">${liveMatch.gf}</div>
          </div>
          <div class="score-x">×</div>
          <div>
            <div class="score-team-lbl">${esc(liveMatch.opp)}</div>
            <div class="score-big">${liveMatch.ga}</div>
          </div>
        </div>

        <div class="live-actions-grid">
          <button type="button" id="liveGoalCvBtn" class="goal-cta cv">⚽ + GOL CV</button>
          <button type="button" id="liveGoalOppBtn" class="goal-cta opp">+ GOL ADV</button>
        </div>

        <div class="quick-events-row">
          <button type="button" class="quick-ev-btn" id="evCardBtn">🟨 Cartão</button>
          <button type="button" class="quick-ev-btn" id="evSaveBtn">🧤 Defesaça</button>
          <button type="button" class="quick-ev-btn" id="evNoteBtn">📝 Anotação</button>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3 class="card-title">Lances da Partida (${liveMatch.events.length})</h3>
          <button type="button" id="editLineupMidBtn" class="btn btn-secondary btn-xs">👥 Presença (${liveMatch.lineup.length})</button>
        </div>
        <div class="timeline">${eventsHtml}</div>
      </div>

      <div class="grid-2">
        <button type="button" id="discardLiveBtn" class="btn btn-danger">Cancelar Jogo</button>
        <button type="button" id="finishLiveBtn" class="btn btn-primary">🏁 Encerrar &amp; Salvar</button>
      </div>
    `;
  }

  function getOrderedPlayerNamesForPicker() {
    const all = (state.squad || []).map((p) => p.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const inLineup = liveMatch.lineup.slice().sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const rest = all.filter((n) => !liveMatch.lineup.includes(n));
    return { inLineup, rest };
  }

  function openGoalCvSheet() {
    const { inLineup, rest } = getOrderedPlayerNamesForPicker();
    let pickedScorer = '';
    let pickedAssist = '';

    const renderPickerButtons = (selected, includeOwnGoal, includeNone) => {
      const renderGroup = (names) =>
        names
          .map(
            (n) =>
              `<button type="button" class="picker-btn ${selected === n ? 'selected' : ''}" data-pick="${esc(n)}">${esc(n)}</button>`
          )
          .join('');
      let html = '';
      if (includeNone) {
        html += `<button type="button" class="picker-btn ${selected === '' ? 'selected' : ''}" data-pick="">Sem assistência</button>`;
      }
      if (includeOwnGoal) {
        html += `<button type="button" class="picker-btn ${selected === 'Gol contra' ? 'selected' : ''}" data-pick="Gol contra">Gol contra (adv.)</button>`;
      }
      if (inLineup.length) html += renderGroup(inLineup);
      if (rest.length) html += renderGroup(rest);
      return html;
    };

    const drawStep1 = () => {
      openSheet(
        `⚽ Gol do CV (${getCurrentMinute()}') — Artilheiro`,
        `
          <p class="card-desc">Toque em quem marcou o gol:</p>
          <div class="picker-grid">${renderPickerButtons(pickedScorer, true, false)}</div>
        `,
        (body) => {
          body.querySelectorAll('[data-pick]').forEach((btn) => {
            btn.addEventListener('click', () => {
              pickedScorer = btn.dataset.pick;
              vibrate(20);
              if (pickedScorer === 'Gol contra') {
                commitGoalCv(pickedScorer, '');
              } else {
                drawStep2();
              }
            });
          });
        }
      );
    };

    const drawStep2 = () => {
      openSheet(
        `🎯 Assistência para ${pickedScorer}?`,
        `
          <p class="card-desc">Opcional — toque em quem deu o passe ou em "Sem assistência":</p>
          <div class="picker-grid">${renderPickerButtons(pickedAssist, false, true)}</div>
        `,
        (body) => {
          body.querySelectorAll('[data-pick]').forEach((btn) => {
            btn.addEventListener('click', () => {
              pickedAssist = btn.dataset.pick;
              commitGoalCv(pickedScorer, pickedAssist);
            });
          });
        }
      );
    };

    const commitGoalCv = (scorer, assist) => {
      liveMatch.gf += 1;
      liveMatch.events.push({
        id: 'ev_' + Date.now(),
        min: getCurrentMinute(),
        period: liveMatch.period,
        type: 'goal',
        team: 'cv',
        player: scorer,
        assist: assist || ''
      });
      vibrate([30, 30, 50]);
      persistLiveMatch();
      closeSheet();
      renderLiveTab();
      showToast(`⚽ GOL CV! ${scorer}` + (assist ? ` (assist. ${assist})` : ''));
    };

    drawStep1();
  }

  function openQuickEventSheet(type) {
    const { inLineup, rest } = getOrderedPlayerNamesForPicker();
    const allNames = [...inLineup, ...rest];

    if (type === 'note') {
      openSheet(
        `📝 Anotação (${getCurrentMinute()}')`,
        `
          <div class="field">
            <label for="evNoteInput">O que aconteceu no lance?</label>
            <textarea id="evNoteInput" class="textarea" placeholder="Ex: Bola na trave do Davi, golaço de falta..."></textarea>
          </div>
          <button type="button" id="saveEvNoteBtn" class="btn btn-primary btn-full">Salvar Anotação</button>
        `,
        (body) => {
          body.querySelector('#saveEvNoteBtn').addEventListener('click', () => {
            const txt = body.querySelector('#evNoteInput').value.trim();
            if (!txt) return;
            liveMatch.events.push({
              id: 'ev_' + Date.now(),
              min: getCurrentMinute(),
              period: liveMatch.period,
              type: 'note',
              team: 'cv',
              player: '',
              note: txt
            });
            persistLiveMatch();
            closeSheet();
            renderLiveTab();
          });
        }
      );
      return;
    }

    const isCard = type === 'card';
    let cardColor = 'Amarelo';
    openSheet(
      isCard ? `🟨 Cartão (${getCurrentMinute()}')` : `🧤 Defesaça (${getCurrentMinute()}')`,
      `
        ${
          isCard
            ? `<div class="segmented" style="margin-bottom:12px;">
                 <button type="button" class="seg-btn active" data-card-col="Amarelo">🟨 Amarelo</button>
                 <button type="button" class="seg-btn" data-card-col="Vermelho">🟥 Vermelho</button>
               </div>`
            : ''
        }
        <p class="card-desc">Selecione o jogador:</p>
        <div class="picker-grid">
          ${allNames.map((n) => `<button type="button" class="picker-btn" data-pick="${esc(n)}">${esc(n)}</button>`).join('')}
        </div>
      `,
      (body) => {
        body.querySelectorAll('[data-card-col]').forEach((b) => {
          b.addEventListener('click', () => {
            cardColor = b.dataset.cardCol;
            body.querySelectorAll('[data-card-col]').forEach((x) => x.classList.toggle('active', x === b));
          });
        });
        body.querySelectorAll('[data-pick]').forEach((b) => {
          b.addEventListener('click', () => {
            liveMatch.events.push({
              id: 'ev_' + Date.now(),
              min: getCurrentMinute(),
              period: liveMatch.period,
              type: type,
              team: 'cv',
              player: b.dataset.pick,
              note: isCard ? cardColor : ''
            });
            vibrate(25);
            persistLiveMatch();
            closeSheet();
            renderLiveTab();
          });
        });
      }
    );
  }

  function bindLivePlayingEvents(root) {
    root.querySelector('#togglePeriodBtn').addEventListener('click', () => {
      liveMatch.period = liveMatch.period === '1ºT' ? '2ºT' : '1ºT';
      persistLiveMatch();
      renderLiveTab();
    });

    root.querySelector('#toggleTimerBtn').addEventListener('click', () => {
      if (liveMatch.timerRunning) {
        liveMatch.timerBaseSec = getElapsedSeconds();
        liveMatch.timerRunning = false;
        liveMatch.timerStartedAt = null;
      } else {
        liveMatch.timerRunning = true;
        liveMatch.timerStartedAt = Date.now();
      }
      persistLiveMatch();
      renderLiveTab();
    });

    root.querySelector('#resetTimerBtn').addEventListener('click', () => {
      if (!confirm('Zerar o cronômetro?')) return;
      liveMatch.timerBaseSec = 0;
      liveMatch.timerStartedAt = liveMatch.timerRunning ? Date.now() : null;
      persistLiveMatch();
      renderLiveTab();
    });

    root.querySelector('#liveGoalCvBtn').addEventListener('click', openGoalCvSheet);

    root.querySelector('#liveGoalOppBtn').addEventListener('click', () => {
      liveMatch.ga += 1;
      liveMatch.events.push({
        id: 'ev_' + Date.now(),
        min: getCurrentMinute(),
        period: liveMatch.period,
        type: 'goal',
        team: 'opp',
        player: ''
      });
      vibrate(40);
      persistLiveMatch();
      renderLiveTab();
      showToast(`Gol de ${liveMatch.opp} anotado.`);
    });

    root.querySelector('#evCardBtn').addEventListener('click', () => openQuickEventSheet('card'));
    root.querySelector('#evSaveBtn').addEventListener('click', () => openQuickEventSheet('save'));
    root.querySelector('#evNoteBtn').addEventListener('click', () => openQuickEventSheet('note'));

    root.querySelector('#editLineupMidBtn').addEventListener('click', () => {
      const squadSorted = [...(state.squad || [])].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      openSheet(
        `Presença em Campo (${liveMatch.lineup.length})`,
        `<div class="picker-grid">
          ${squadSorted
            .map(
              (p) =>
                `<button type="button" class="picker-btn ${liveMatch.lineup.includes(p.name) ? 'selected' : ''}" data-mid-lu="${esc(p.name)}">${esc(p.name)}</button>`
            )
            .join('')}
        </div>
        <button type="button" id="closeMidLuBtn" class="btn btn-primary btn-full">Concluir</button>`,
        (body) => {
          body.querySelectorAll('[data-mid-lu]').forEach((b) => {
            b.addEventListener('click', () => {
              const n = b.dataset.midLu;
              const idx = liveMatch.lineup.indexOf(n);
              if (idx >= 0) liveMatch.lineup.splice(idx, 1);
              else liveMatch.lineup.push(n);
              b.classList.toggle('selected');
              persistLiveMatch();
            });
          });
          body.querySelector('#closeMidLuBtn').addEventListener('click', () => {
            closeSheet();
            renderLiveTab();
          });
        }
      );
    });

    root.querySelectorAll('[data-undo-ev]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.undoEv;
        const idx = liveMatch.events.findIndex((e) => e.id === id);
        if (idx === -1) return;
        const ev = liveMatch.events[idx];
        if (ev.type === 'goal' && ev.team === 'cv') liveMatch.gf = Math.max(0, liveMatch.gf - 1);
        if (ev.type === 'goal' && ev.team === 'opp') liveMatch.ga = Math.max(0, liveMatch.ga - 1);
        liveMatch.events.splice(idx, 1);
        persistLiveMatch();
        renderLiveTab();
      });
    });

    root.querySelector('#discardLiveBtn').addEventListener('click', () => {
      if (!confirm('Descartar esta partida em andamento?')) return;
      if (timerInterval) clearInterval(timerInterval);
      liveMatch = defaultLiveMatch();
      persistLiveMatch();
      renderLiveTab();
    });

    root.querySelector('#finishLiveBtn').addEventListener('click', () => {
      liveMatch.timerBaseSec = getElapsedSeconds();
      liveMatch.timerRunning = false;
      liveMatch.timerStartedAt = null;
      if (timerInterval) clearInterval(timerInterval);
      liveMatch.step = 'finish';
      persistLiveMatch();
      renderLiveTab();
    });
  }

  function aggregateLiveStats() {
    const scorersMap = {};
    const assistsMap = {};
    liveMatch.events.forEach((ev) => {
      if (ev.type === 'goal' && ev.team === 'cv') {
        if (ev.player) scorersMap[ev.player] = (scorersMap[ev.player] || 0) + 1;
        if (ev.assist) assistsMap[ev.assist] = (assistsMap[ev.assist] || 0) + 1;
      }
    });
    return {
      scorers: Object.entries(scorersMap).map(([name, goals]) => ({ name, goals })),
      assists: Object.entries(assistsMap).map(([name, assists]) => ({ name, assists }))
    };
  }

  function buildWhatsAppSummary(matchObj) {
    const penTxt =
      matchObj.pen && matchObj.pen.cv !== '' && matchObj.pen.opp !== ''
        ? ` (pên. ${matchObj.pen.cv}×${matchObj.pen.opp})`
        : '';
    const resEmoji = matchObj.gf > matchObj.ga ? '✅' : matchObj.gf === matchObj.ga ? '🟡' : '🔴';
    const lines = [
      `🟢 *CÓDIGO VERDE — SÚMULA OFICIAL*`,
      `${resEmoji} *CV ${matchObj.gf} × ${matchObj.ga} ${matchObj.opp}*${penTxt}`,
      `🏆 Competição: ${matchObj.comp}`
    ];

    const scorersMap = {};
    const assistsMap = {};
    (matchObj.events || []).forEach((ev) => {
      if (ev.type === 'goal' && ev.team === 'cv') {
        if (ev.player) scorersMap[ev.player] = (scorersMap[ev.player] || 0) + 1;
        if (ev.assist) assistsMap[ev.assist] = (assistsMap[ev.assist] || 0) + 1;
      }
    });

    const scorersArr = Object.entries(scorersMap).map(([n, q]) => (q > 1 ? `${n} (${q})` : n));
    const assistsArr = Object.entries(assistsMap).map(([n, q]) => (q > 1 ? `${n} (${q})` : n));
    if (scorersArr.length) lines.push(`⚽ Gols: ${scorersArr.join(', ')}`);
    if (assistsArr.length) lines.push(`🎯 Assistências: ${assistsArr.join(', ')}`);
    if (matchObj.mvp) lines.push(`⭐ Craque do Jogo: ${matchObj.mvp}`);
    if (matchObj.lineup && matchObj.lineup.length) lines.push(`👥 Presença (${matchObj.lineup.length}): ${matchObj.lineup.join(', ')}`);
    if (matchObj.notes) lines.push(`📝 ${matchObj.notes}`);
    return lines.join('\n');
  }

  function buildLiveFinishHtml() {
    const { scorers, assists } = aggregateLiveStats();
    const mvpCandidates = liveMatch.lineup.length ? liveMatch.lineup : (state.squad || []).map((p) => p.name);

    return `
      <div class="card card-accent">
        <div class="card-head">
          <h2 class="card-title">🏁 Fechamento da Partida</h2>
          <button type="button" id="backToLiveBtn" class="btn btn-secondary btn-xs">← Voltar ao Jogo</button>
        </div>
        <div style="text-align:center;padding:8px 0 14px;">
          <div style="font-size:12px;color:var(--sub);">${esc(liveMatch.comp)}</div>
          <div style="font-family:var(--font-display);font-size:30px;font-weight:700;margin-top:4px;">
            CV <span style="color:var(--lime)">${liveMatch.gf} × ${liveMatch.ga}</span> ${esc(liveMatch.opp)}
          </div>
        </div>

        <div style="background:var(--surface);border-radius:12px;padding:10px 12px;font-size:12px;color:var(--sub);margin-bottom:12px;">
          <div><strong>+1 Jogo:</strong> ${liveMatch.lineup.length} jogadores</div>
          <div><strong>Gols:</strong> ${scorers.length ? scorers.map((s) => `${esc(s.name)} (+${s.goals})`).join(', ') : 'Nenhum'}</div>
          <div><strong>Assistências:</strong> ${assists.length ? assists.map((a) => `${esc(a.name)} (+${a.assists})`).join(', ') : 'Nenhuma'}</div>
        </div>

        <div class="field">
          <label for="liveMvp">⭐ Craque do Jogo (MVP — opcional)</label>
          <select id="liveMvp" class="select">
            <option value="">Selecionar...</option>
            ${mvpCandidates.map((n) => `<option value="${esc(n)}" ${liveMatch.mvp === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
          </select>
        </div>

        <div class="field">
          <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;">
            <input id="liveHasPen" type="checkbox" ${liveMatch.hasPen ? 'checked' : ''} style="accent-color:var(--lime);width:16px;height:16px;" />
            Teve disputa de pênaltis?
          </label>
        </div>
        <div id="livePenWrap" class="grid-2 ${liveMatch.hasPen ? '' : 'hidden'}" style="margin-bottom:11px;">
          <div class="field"><label>Pênaltis CV</label><input id="livePenCv" type="number" min="0" class="input" value="${esc(liveMatch.penCv)}" /></div>
          <div class="field"><label>Pênaltis Adv.</label><input id="livePenOpp" type="number" min="0" class="input" value="${esc(liveMatch.penOpp)}" /></div>
        </div>

        <div class="field">
          <label for="liveNotes">Observações da partida (opcional)</label>
          <textarea id="liveNotes" class="textarea" placeholder="Resumo rápido, destaque do jogo...">${esc(liveMatch.notes)}</textarea>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;">
          <button type="button" id="copyWppLiveBtn" class="btn btn-whatsapp btn-full">📲 Copiar Resumo pro WhatsApp</button>
          <button type="button" id="commitLiveMatchBtn" class="btn btn-primary btn-full" style="height:48px;">💾 Salvar na Planilha e Atualizar Site</button>
        </div>
      </div>
    `;
  }

  function bindLiveFinishEvents(root) {
    root.querySelector('#backToLiveBtn').addEventListener('click', () => {
      liveMatch.step = 'playing';
      persistLiveMatch();
      renderLiveTab();
    });
    root.querySelector('#liveMvp').addEventListener('change', (e) => {
      liveMatch.mvp = e.target.value;
      persistLiveMatch();
    });
    root.querySelector('#liveHasPen').addEventListener('change', (e) => {
      liveMatch.hasPen = e.target.checked;
      root.querySelector('#livePenWrap').classList.toggle('hidden', !liveMatch.hasPen);
      persistLiveMatch();
    });
    root.querySelector('#livePenCv').addEventListener('input', (e) => {
      liveMatch.penCv = e.target.value;
      persistLiveMatch();
    });
    root.querySelector('#livePenOpp').addEventListener('input', (e) => {
      liveMatch.penOpp = e.target.value;
      persistLiveMatch();
    });
    root.querySelector('#liveNotes').addEventListener('input', (e) => {
      liveMatch.notes = e.target.value;
      persistLiveMatch();
    });

    root.querySelector('#copyWppLiveBtn').addEventListener('click', async () => {
      const txt = buildWhatsAppSummary({
        comp: liveMatch.comp,
        opp: liveMatch.opp,
        gf: liveMatch.gf,
        ga: liveMatch.ga,
        pen: liveMatch.hasPen ? { cv: liveMatch.penCv, opp: liveMatch.penOpp } : null,
        events: liveMatch.events,
        mvp: liveMatch.mvp,
        lineup: liveMatch.lineup,
        notes: liveMatch.notes
      });
      try {
        await navigator.clipboard.writeText(txt);
        showToast('Resumo copiado! Cole no grupo do WhatsApp.');
      } catch (e) {
        prompt('Copie o resumo abaixo:', txt);
      }
    });

    root.querySelector('#commitLiveMatchBtn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Salvando na planilha...';

      const { scorers, assists } = aggregateLiveStats();
      const payload = {
        season: state.season,
        comp: liveMatch.comp,
        gf: liveMatch.gf,
        ga: liveMatch.ga,
        opp: liveMatch.opp.trim(),
        penCv: liveMatch.hasPen ? liveMatch.penCv : '',
        penOpp: liveMatch.hasPen ? liveMatch.penOpp : '',
        lineup: liveMatch.lineup,
        scorers: scorers,
        assists: assists,
        events: liveMatch.events,
        mvp: liveMatch.mvp,
        notes: liveMatch.notes
      };

      try {
        const next = await callAdminApi('saveMatch', payload);
        state = next;
        saveStateCache(next);
        liveMatch = defaultLiveMatch();
        persistLiveMatch();
        renderAll();
        showToast(next.message || 'Partida salva com sucesso!');
      } catch (err) {
        const queue = loadPendingQueue();
        queue.push(payload);
        savePendingQueue(queue);
        liveMatch = defaultLiveMatch();
        persistLiveMatch();
        renderAll();
        showToast('Sem sinal! Partida guardada na fila offline para sincronizar depois.', true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ==================== QUICK RETROACTIVE MATCH ====================
  function buildQuickMatchHtml() {
    const names = (state.squad || []).map((p) => p.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return `
      <div class="card">
        <h2 class="card-title">Lançamento Rápido (Jogo Passado)</h2>
        <p class="card-desc">Para registrar uma partida já encerrada sem usar o cronômetro ao vivo.</p>
        <div class="grid-2" style="margin-bottom:10px;">
          <div class="field">
            <label>Gols CV</label>
            <input id="qGf" type="number" min="0" class="input" value="${quickMatch.gf}" />
          </div>
          <div class="field">
            <label>Gols Adv.</label>
            <input id="qGa" type="number" min="0" class="input" value="${quickMatch.ga}" />
          </div>
        </div>
        <div class="grid-2">
          <div class="field">
            <label>Competição</label>
            <select id="qComp" class="select">
              ${COMPS.map((c) => `<option value="${c}" ${quickMatch.comp === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Adversário</label>
            <input id="qOpp" type="text" class="input" placeholder="Ex: Unidos FC" value="${esc(quickMatch.opp)}" />
          </div>
        </div>

        <div class="field">
          <label>Adicionar Artilheiro (opcional)</label>
          <div style="display:flex;gap:6px;">
            <select id="qScorerSel" class="select" style="flex:1;">
              <option value="">Selecionar...</option>
              ${names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}
              <option value="Gol contra">Gol contra</option>
            </select>
            <input id="qScorerQty" type="number" min="1" value="1" class="input" style="width:66px;text-align:center;" />
            <button type="button" id="qAddScorerBtn" class="btn btn-secondary btn-sm">+ Gol</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
            ${quickMatch.scorers
              .map(
                (s, i) =>
                  `<span class="pill lime">${esc(s.name)} (+${s.goals}) <button type="button" data-qrm-s="${i}" style="border:0;background:none;color:var(--text);padding:0 2px;">×</button></span>`
              )
              .join('')}
          </div>
        </div>

        <button type="button" id="qSaveBtn" class="btn btn-primary btn-full">Salvar Partida</button>
      </div>
    `;
  }

  function bindQuickMatchEvents(root) {
    root.querySelectorAll('[data-live-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        liveSubMode = b.dataset.liveMode;
        renderLiveTab();
      });
    });
    root.querySelector('#qGf').addEventListener('input', (e) => (quickMatch.gf = Number(e.target.value || 0)));
    root.querySelector('#qGa').addEventListener('input', (e) => (quickMatch.ga = Number(e.target.value || 0)));
    root.querySelector('#qComp').addEventListener('change', (e) => (quickMatch.comp = e.target.value));
    root.querySelector('#qOpp').addEventListener('input', (e) => (quickMatch.opp = e.target.value));
    root.querySelector('#qAddScorerBtn').addEventListener('click', () => {
      const name = root.querySelector('#qScorerSel').value;
      const qty = Number(root.querySelector('#qScorerQty').value || 1);
      if (!name || qty <= 0) return;
      const ex = quickMatch.scorers.find((s) => s.name === name);
      if (ex) ex.goals += qty;
      else quickMatch.scorers.push({ name, goals: qty });
      renderLiveTab();
    });
    root.querySelectorAll('[data-qrm-s]').forEach((b) => {
      b.addEventListener('click', () => {
        quickMatch.scorers.splice(Number(b.dataset.qrmS), 1);
        renderLiveTab();
      });
    });
    root.querySelector('#qSaveBtn').addEventListener('click', async (e) => {
      if (!quickMatch.opp.trim()) {
        showToast('Informe o adversário.', true);
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      try {
        const next = await callAdminApi('saveMatch', {
          season: state.season,
          comp: quickMatch.comp,
          gf: quickMatch.gf,
          ga: quickMatch.ga,
          opp: quickMatch.opp.trim(),
          scorers: quickMatch.scorers
        });
        state = next;
        saveStateCache(next);
        quickMatch = { comp: 'Amistoso', opp: '', gf: 0, ga: 0, hasPen: false, penCv: '', penOpp: '', scorers: [], assists: [] };
        renderAll();
        showToast(next.message || 'Jogo salvo!');
      } catch (err) {
        showToast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ==================== TAB 2: JOGOS (HISTÓRICO, SÚMULA, EDIÇÃO) ====================
  function renderMatchesTab() {
    const root = document.getElementById('view-matches');
    if (!state) return;

    const compsPresent = ['ALL', ...new Set((state.matches || []).map((m) => m.comp))];
    const filtered = (state.matches || []).filter((m) => {
      if (matchFilterComp !== 'ALL' && m.comp !== matchFilterComp) return false;
      if (matchFilterQuery && !m.opp.toLowerCase().includes(matchFilterQuery.toLowerCase())) return false;
      return true;
    });

    root.innerHTML = `
      <div class="card">
        <div class="card-head">
          <h2 class="card-title">Jogos da Temporada (${filtered.length})</h2>
        </div>
        <div class="grid-2" style="margin-bottom:12px;">
          <input id="matchSearchInput" type="search" class="input" placeholder="Buscar adversário..." value="${esc(matchFilterQuery)}" />
          <select id="matchCompFilter" class="select">
            ${compsPresent.map((c) => `<option value="${esc(c)}" ${matchFilterComp === c ? 'selected' : ''}>${c === 'ALL' ? 'Todas competições' : esc(c)}</option>`).join('')}
          </select>
        </div>

        <div class="list-stack">
          ${
            filtered.length
              ? filtered
                  .map((m) => {
                    const r = m.gf > m.ga ? 'win' : m.gf === m.ga ? 'draw' : 'loss';
                    const rLbl = r === 'win' ? 'V' : r === 'draw' ? 'E' : 'D';
                    return `
                      <div class="match-card" data-open-match="${m.id}" style="cursor:pointer;">
                        <div style="min-width:0;">
                          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                            <span class="pill ${r}">${rLbl}</span>
                            <span class="pill">#${String(m.id).padStart(2, '0')}</span>
                            <span class="pill">${esc(m.comp)}</span>
                            ${m.pen ? `<span class="pill">pên. ${m.pen.cv}×${m.pen.opp}</span>` : ''}
                            ${m.sumula ? `<span class="pill lime">Súmula</span>` : ''}
                          </div>
                          <div class="match-score-line">CV <span style="color:var(--lime)">${m.gf} × ${m.ga}</span> ${esc(m.opp)}</div>
                        </div>
                        <span style="color:var(--muted);font-size:18px;">›</span>
                      </div>
                    `;
                  })
                  .join('')
              : `<div style="color:var(--muted);text-align:center;padding:18px 0;">Nenhuma partida encontrada.</div>`
          }
        </div>
      </div>
    `;

    root.querySelector('#matchSearchInput').addEventListener('input', (e) => {
      matchFilterQuery = e.target.value;
      renderMatchesTab();
    });
    root.querySelector('#matchCompFilter').addEventListener('change', (e) => {
      matchFilterComp = e.target.value;
      renderMatchesTab();
    });
    root.querySelectorAll('[data-open-match]').forEach((card) => {
      card.addEventListener('click', () => {
        const m = (state.matches || []).find((x) => Number(x.id) === Number(card.dataset.openMatch));
        if (m) openMatchDetailSheet(m);
      });
    });
  }

  function openMatchDetailSheet(m) {
    const sum = m.sumula;
    const sumulaHtml = sum
      ? `
        <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:14px;">
          <div style="font-size:11px;font-weight:700;color:var(--lime);text-transform:uppercase;margin-bottom:6px;">Súmula Registrada</div>
          ${sum.mvp ? `<div style="font-size:13px;margin-bottom:6px;">⭐ <strong>MVP:</strong> ${esc(sum.mvp)}</div>` : ''}
          ${sum.lineup && sum.lineup.length ? `<div style="font-size:12px;color:var(--sub);margin-bottom:8px;">👥 <strong>Presença (${sum.lineup.length}):</strong> ${esc(sum.lineup.join(', '))}</div>` : ''}
          ${
            sum.events && sum.events.length
              ? `<div class="timeline">${sum.events
                  .map(
                    (ev) =>
                      `<div style="font-size:12px;padding:4px 0;border-top:1px solid var(--border);">${ev.min}' ${
                        ev.type === 'goal' && ev.team === 'cv'
                          ? `⚽ <strong>${esc(ev.player)}</strong>` + (ev.assist ? ` (assist. ${esc(ev.assist)})` : '')
                          : ev.type === 'goal'
                          ? `🔴 Gol ${esc(m.opp)}`
                          : ev.type === 'card'
                          ? `${ev.note === 'Vermelho' ? '🟥' : '🟨'} ${esc(ev.player)}`
                          : ev.type === 'save'
                          ? `🧤 Defesaça ${esc(ev.player)}`
                          : `📝 ${esc(ev.note)}`
                      }</div>`
                  )
                  .join('')}</div>`
              : ''
          }
          ${sum.notes ? `<div style="font-size:12px;color:var(--sub);margin-top:8px;">📝 ${esc(sum.notes)}</div>` : ''}
          <button type="button" id="copySumulaWppBtn" class="btn btn-whatsapp btn-sm btn-full" style="margin-top:10px;">📲 Copiar Súmula pro WhatsApp</button>
        </div>
      `
      : '';

    openSheet(
      `Jogo #${String(m.id).padStart(2, '0')} — ${m.comp}`,
      `
        ${sumulaHtml}
        <form id="editMatchForm">
          <div class="grid-2">
            <div class="field"><label>Gols CV</label><input id="emGf" type="number" min="0" class="input" value="${m.gf}" required /></div>
            <div class="field"><label>Gols Adv.</label><input id="emGa" type="number" min="0" class="input" value="${m.ga}" required /></div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Competição</label>
              <select id="emComp" class="select">
                ${COMPS.map((c) => `<option value="${c}" ${m.comp === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Adversário</label><input id="emOpp" type="text" class="input" value="${esc(m.opp)}" required /></div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Pên. CV (opc.)</label><input id="emPenCv" type="number" min="0" class="input" value="${m.pen ? m.pen.cv : ''}" /></div>
            <div class="field"><label>Pên. Adv. (opc.)</label><input id="emPenOpp" type="number" min="0" class="input" value="${m.pen ? m.pen.opp : ''}" /></div>
          </div>
          <button type="submit" id="saveEditMatchBtn" class="btn btn-primary btn-full" style="margin-bottom:10px;">Salvar Alterações</button>
        </form>

        <div style="border-top:1px solid var(--border);padding-top:12px;">
          ${
            sum
              ? `<label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--sub);margin-bottom:8px;">
                   <input id="revertStatsChk" type="checkbox" checked style="accent-color:var(--lime);" />
                   Estornar jogos, gols e assistências desta súmula no Elenco
                 </label>`
              : ''
          }
          <button type="button" id="deleteMatchBtn" class="btn btn-danger btn-full">🗑️ Excluir Partida</button>
        </div>
      `,
      (body) => {
        const wppBtn = body.querySelector('#copySumulaWppBtn');
        if (wppBtn && sum) {
          wppBtn.addEventListener('click', async () => {
            const txt = buildWhatsAppSummary({
              comp: m.comp,
              opp: m.opp,
              gf: m.gf,
              ga: m.ga,
              pen: m.pen,
              events: sum.events,
              mvp: sum.mvp,
              lineup: sum.lineup,
              notes: sum.notes
            });
            try {
              await navigator.clipboard.writeText(txt);
              showToast('Súmula copiada!');
            } catch (e) {
              prompt('Copie a súmula:', txt);
            }
          });
        }

        body.querySelector('#editMatchForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = body.querySelector('#saveEditMatchBtn');
          btn.disabled = true;
          btn.textContent = 'Salvando...';
          try {
            const next = await callAdminApi('updateMatch', {
              season: state.season,
              matchId: m.id,
              comp: body.querySelector('#emComp').value,
              gf: Number(body.querySelector('#emGf').value),
              ga: Number(body.querySelector('#emGa').value),
              opp: body.querySelector('#emOpp').value.trim(),
              penCv: body.querySelector('#emPenCv').value,
              penOpp: body.querySelector('#emPenOpp').value
            });
            state = next;
            saveStateCache(next);
            closeSheet();
            renderAll();
            showToast(next.message || 'Partida atualizada!');
          } catch (err) {
            showToast(err.message, true);
            btn.disabled = false;
            btn.textContent = 'Salvar Alterações';
          }
        });

        body.querySelector('#deleteMatchBtn').addEventListener('click', async (e) => {
          if (!confirm(`Excluir o jogo #${m.id} (CV ${m.gf}×${m.ga} ${m.opp})?`)) return;
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = 'Excluindo...';
          const revertStats = Boolean(body.querySelector('#revertStatsChk') && body.querySelector('#revertStatsChk').checked);
          try {
            const next = await callAdminApi('deleteMatch', {
              season: state.season,
              matchId: m.id,
              revertStats: revertStats
            });
            state = next;
            saveStateCache(next);
            closeSheet();
            renderAll();
            showToast(next.message || 'Partida removida!');
          } catch (err) {
            showToast(err.message, true);
            btn.disabled = false;
            btn.textContent = '🗑️ Excluir Partida';
          }
        });
      }
    );
  }

  // ==================== TAB 3: ELENCO & FOTOS ====================
  function renderSquadTab() {
    const root = document.getElementById('view-squad');
    if (!state) return;

    const filtered = (state.squad || []).filter((p) =>
      p.name.toLowerCase().includes(squadFilterQuery.toLowerCase())
    );

    root.innerHTML = `
      <div class="card">
        <div class="card-head">
          <h2 class="card-title">Elenco (${filtered.length})</h2>
          <button type="button" id="addPlayerBtn" class="btn btn-primary btn-sm">+ Novo Jogador</button>
        </div>
        <input id="squadSearchInput" type="search" class="input" placeholder="Buscar jogador..." value="${esc(squadFilterQuery)}" style="margin-bottom:12px;" />

        <div class="list-stack">
          ${filtered
            .map(
              (p) => `
              <div class="squad-row">
                <button type="button" class="squad-main" data-edit-player="${esc(p.name)}">
                  <div class="avatar">
                    ${p.photo ? `<img src="${esc(p.photo)}" alt="" />` : getInitials(p.name)}
                  </div>
                  <div style="min-width:0;">
                    <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(p.name)}</div>
                    <div style="font-size:11px;color:var(--sub);">
                      ${esc(p.pos || '—')} • ${p.games !== null ? p.games + 'J' : '0J'} • <strong style="color:var(--lime)">${p.goals}G</strong> • ${p.assists !== null ? p.assists + 'A' : '0A'}
                    </div>
                  </div>
                </button>
                <div class="squad-quick">
                  <button type="button" class="btn btn-secondary btn-xs" data-qadj="${esc(p.name)}" data-field="goals" title="+1 Gol">+1G</button>
                  <button type="button" class="btn btn-ghost btn-xs" data-qadj="${esc(p.name)}" data-field="games" title="+1 Jogo">+1J</button>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;

    root.querySelector('#squadSearchInput').addEventListener('input', (e) => {
      squadFilterQuery = e.target.value;
      renderSquadTab();
    });
    root.querySelector('#addPlayerBtn').addEventListener('click', () => openPlayerSheet(null));
    root.querySelectorAll('[data-edit-player]').forEach((b) => {
      b.addEventListener('click', () => {
        const p = (state.squad || []).find((x) => x.name === b.dataset.editPlayer);
        if (p) openPlayerSheet(p);
      });
    });
    root.querySelectorAll('[data-qadj]').forEach((b) => {
      b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          const next = await callAdminApi('quickAdjustPlayer', {
            season: state.season,
            name: b.dataset.qadj,
            field: b.dataset.field,
            delta: 1
          });
          state = next;
          saveStateCache(next);
          vibrate(20);
          renderAll();
          showToast(next.message || 'Atualizado!');
        } catch (err) {
          showToast(err.message, true);
          b.disabled = false;
        }
      });
    });
  }

  function resizeImageToJpeg(file, maxSize) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const side = Math.min(img.width, img.height);
          const sx = (img.width - side) / 2;
          const sy = (img.height - side) / 2;
          const out = Math.min(maxSize || 600, side);
          canvas.width = out;
          canvas.height = out;
          canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, out, out);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function openPlayerSheet(p) {
    let pendingBase64 = '';
    let removePhotoFlag = false;

    openSheet(
      p ? `Editar: ${p.name}` : 'Novo Jogador',
      `
        <form id="playerSheetForm">
          <div style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:14px;background:var(--surface);border:1px dashed var(--border-accent);margin-bottom:14px;">
            <div id="psPhotoPrev" class="avatar avatar-lg">
              ${p && p.photo ? `<img src="${esc(p.photo)}" alt="" />` : getInitials(p ? p.name : 'CV')}
            </div>
            <div style="flex:1;min-width:0;">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                  📷 Escolher Foto
                  <input id="psPhotoFile" type="file" accept="image/*" class="hidden" />
                </label>
                ${p && p.photo ? `<button type="button" id="psRemovePhotoBtn" class="btn btn-ghost btn-sm">Remover</button>` : ''}
              </div>
              <div id="psPhotoNote" style="font-size:11px;color:var(--muted);margin-top:6px;">Sobe automático para Fotos_Elenco no Drive (600×600).</div>
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label>Nome</label>
              <input id="psName" type="text" class="input" value="${esc(p ? p.name : '')}" required />
            </div>
            <div class="field">
              <label>Posição</label>
              <select id="psPos" class="select">
                ${POSITIONS.map(([val, lbl]) => `<option value="${val}" ${p && p.pos === val ? 'selected' : ''}>${lbl}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="grid-3">
            <div class="field"><label>Jogos</label><input id="psGames" type="number" min="0" class="input" value="${p && p.games !== null ? p.games : ''}" /></div>
            <div class="field"><label>Gols</label><input id="psGoals" type="number" min="0" class="input" value="${p ? p.goals : 0}" /></div>
            <div class="field"><label>Assist.</label><input id="psAssists" type="number" min="0" class="input" value="${p && p.assists !== null ? p.assists : ''}" /></div>
          </div>

          <div class="field">
            <label>Ou link direto da foto (opcional)</label>
            <input id="psPhotoUrl" type="text" class="input" value="${esc(p ? p.photo : '')}" placeholder="https://..." />
          </div>

          <button type="submit" id="psSaveBtn" class="btn btn-primary btn-full">Salvar Jogador</button>
        </form>
        ${
          p
            ? `<button type="button" id="psDeleteBtn" class="btn btn-danger btn-full" style="margin-top:10px;">🗑️ Remover do Elenco</button>`
            : ''
        }
      `,
      (body) => {
        body.querySelector('#psPhotoFile').addEventListener('change', async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          try {
            pendingBase64 = await resizeImageToJpeg(file, 600);
            removePhotoFlag = false;
            body.querySelector('#psPhotoPrev').innerHTML = `<img src="${pendingBase64}" alt="" />`;
            body.querySelector('#psPhotoNote').textContent = 'Foto pronta para envio ao Google Drive!';
          } catch (err) {
            showToast('Erro ao processar imagem.', true);
          }
        });

        const rmBtn = body.querySelector('#psRemovePhotoBtn');
        if (rmBtn) {
          rmBtn.addEventListener('click', () => {
            pendingBase64 = '';
            removePhotoFlag = true;
            body.querySelector('#psPhotoUrl').value = '';
            body.querySelector('#psPhotoPrev').textContent = getInitials(body.querySelector('#psName').value || 'CV');
            body.querySelector('#psPhotoNote').textContent = 'Foto será removida ao salvar.';
          });
        }

        body.querySelector('#playerSheetForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = body.querySelector('#psSaveBtn');
          btn.disabled = true;
          btn.textContent = pendingBase64 ? 'Enviando foto e salvando...' : 'Salvando...';
          try {
            const next = await callAdminApi('savePlayer', {
              season: state.season,
              originalName: p ? p.name : '',
              name: body.querySelector('#psName').value.trim(),
              pos: body.querySelector('#psPos').value,
              games: body.querySelector('#psGames').value,
              goals: body.querySelector('#psGoals').value,
              assists: body.querySelector('#psAssists').value,
              photo: body.querySelector('#psPhotoUrl').value.trim(),
              photoBase64: pendingBase64,
              removePhoto: removePhotoFlag
            });
            state = next;
            saveStateCache(next);
            closeSheet();
            renderAll();
            showToast(next.message || 'Jogador salvo!');
          } catch (err) {
            showToast(err.message, true);
            btn.disabled = false;
            btn.textContent = 'Salvar Jogador';
          }
        });

        const delBtn = body.querySelector('#psDeleteBtn');
        if (delBtn && p) {
          delBtn.addEventListener('click', async () => {
            if (!confirm(`Remover "${p.name}" do elenco de ${state.season}?`)) return;
            delBtn.disabled = true;
            try {
              const next = await callAdminApi('deletePlayer', { season: state.season, name: p.name });
              state = next;
              saveStateCache(next);
              closeSheet();
              renderAll();
              showToast(next.message || 'Jogador removido.');
            } catch (err) {
              showToast(err.message, true);
              delBtn.disabled = false;
            }
          });
        }
      }
    );
  }

  // ==================== TAB 4: CV AWARDS (APURAÇÃO + VOTOS) ====================
  function renderAwardsTab() {
    const root = document.getElementById('view-awards');
    if (!state) return;

    const votes = state.votes || [];
    const cats = state.awardsCategories || [];
    const tally = state.awardsTally || {};

    const seg = `
      <div class="segmented">
        <button type="button" class="seg-btn ${awardsSubTab === 'tally' ? 'active' : ''}" data-aw-tab="tally">🏆 Apuração (${cats.length})</button>
        <button type="button" class="seg-btn ${awardsSubTab === 'votes' ? 'active' : ''}" data-aw-tab="votes">🗳️ Votos (${votes.length})</button>
      </div>
    `;

    if (awardsSubTab === 'tally') {
      root.innerHTML =
        seg +
        `<div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
           <button type="button" id="newAwardCatBtn" class="btn btn-secondary btn-sm">+ Nova Categoria</button>
         </div>` +
        cats
          .map((cat) => {
            const t = tally[cat.id];
            const topList = t ? t.ranking.slice(0, 4) : [];
            const leader = topList[0];
            return `
              <div class="card">
                <div class="card-head">
                  <div>
                    <h3 class="card-title">${esc(cat.title)}</h3>
                    <div style="font-size:11px;color:var(--sub);">${esc(cat.desc)}</div>
                  </div>
                  <button type="button" class="btn btn-secondary btn-xs" data-edit-cat="${esc(cat.id)}">Editar</button>
                </div>
                ${
                  cat.lockedWinner
                    ? `<div class="pill lime" style="margin-bottom:8px;">🏆 Vencedor Oficial: ${esc(cat.lockedWinner)}</div>`
                    : ''
                }
                ${
                  topList.length
                    ? `<div class="tally-bar-wrap">
                        ${topList
                          .map(
                            (r) => `
                            <div>
                              <div class="tally-row-head">
                                <span>${esc(r.name)}</span>
                                <span style="color:var(--lime)">${r.count} voto${r.count > 1 ? 's' : ''} (${r.pct}%)</span>
                              </div>
                              <div class="tally-track"><div class="tally-fill" style="width:${r.pct}%;"></div></div>
                            </div>
                          `
                          )
                          .join('')}
                       </div>`
                    : `<div style="font-size:12px;color:var(--muted);">Nenhum voto nesta categoria ainda.</div>`
                }
                ${
                  leader && !cat.lockedWinner
                    ? `<button type="button" class="btn btn-ghost btn-xs" style="margin-top:10px;" data-lock-leader="${esc(cat.id)}" data-leader-name="${esc(leader.name)}">🔒 Cravar "${esc(leader.name)}" como vencedor</button>`
                    : ''
                }
              </div>
            `;
          })
          .join('');
    } else {
      root.innerHTML =
        seg +
        `<div class="card">
          <h2 class="card-title" style="margin-bottom:10px;">Votos Recebidos (${votes.length})</h2>
          <div class="list-stack">
            ${
              votes.length
                ? votes
                    .map(
                      (v) => `
                      <div class="match-card" style="align-items:flex-start;">
                        <div style="min-width:0;flex:1;">
                          <div style="font-weight:700;color:var(--lime);">${esc(v.voterName)}</div>
                          <div style="font-size:10px;color:var(--muted);margin-bottom:4px;">${esc(v.timestamp ? new Date(v.timestamp).toLocaleString('pt-BR') : '')}</div>
                          <div style="font-size:12px;color:var(--sub);line-height:1.4;">${esc(v.resumo || '(sem detalhes)')}</div>
                        </div>
                        <button type="button" class="btn btn-danger btn-xs" data-del-vote="${v.row}">Excluir</button>
                      </div>
                    `
                    )
                    .join('')
                : `<div style="color:var(--muted);text-align:center;padding:16px 0;">Nenhum voto recebido ainda.</div>`
            }
          </div>
        </div>`;
    }

    root.querySelectorAll('[data-aw-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        awardsSubTab = b.dataset.awTab;
        renderAwardsTab();
      });
    });

    const newCatBtn = root.querySelector('#newAwardCatBtn');
    if (newCatBtn) newCatBtn.addEventListener('click', () => openAwardCategorySheet(null));

    root.querySelectorAll('[data-edit-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        const c = cats.find((x) => x.id === b.dataset.editCat);
        if (c) openAwardCategorySheet(c);
      });
    });

    root.querySelectorAll('[data-lock-leader]').forEach((b) => {
      b.addEventListener('click', async () => {
        const c = cats.find((x) => x.id === b.dataset.lockLeader);
        const winner = b.dataset.leaderName;
        if (!c || !confirm(`Definir "${winner}" como vencedor oficial de "${c.title}"?`)) return;
        b.disabled = true;
        try {
          const next = await callAdminApi('saveAwardCategory', {
            season: state.season,
            id: c.id,
            title: c.title,
            desc: c.desc,
            lockedWinner: winner,
            humorous: c.humorous,
            freeTextPlaceholder: c.freeTextPlaceholder
          });
          state = next;
          saveStateCache(next);
          renderAll();
          showToast(next.message || 'Vencedor definido!');
        } catch (err) {
          showToast(err.message, true);
          b.disabled = false;
        }
      });
    });

    root.querySelectorAll('[data-del-vote]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Remover este voto da planilha?')) return;
        b.disabled = true;
        try {
          const next = await callAdminApi('deleteVote', { season: state.season, row: Number(b.dataset.delVote) });
          state = next;
          saveStateCache(next);
          renderAll();
          showToast('Voto removido.');
        } catch (err) {
          showToast(err.message, true);
          b.disabled = false;
        }
      });
    });
  }

  function openAwardCategorySheet(cat) {
    openSheet(
      cat ? `Editar: ${cat.title}` : 'Nova Categoria do Awards',
      `
        <form id="awCatForm">
          <div class="field"><label>Título</label><input id="awTitle" type="text" class="input" value="${esc(cat ? cat.title : '')}" required /></div>
          <div class="field"><label>Descrição</label><input id="awDesc" type="text" class="input" value="${esc(cat ? cat.desc : '')}" /></div>
          <div class="field"><label>Vencedor Oficial (deixe vazio para votação aberta)</label><input id="awWinner" type="text" class="input" value="${esc(cat ? cat.lockedWinner : '')}" placeholder="Ex: Davi (18 gols)" /></div>
          <div class="field">
            <label style="display:inline-flex;align-items:center;gap:8px;">
              <input id="awHumorous" type="checkbox" ${cat && cat.humorous ? 'checked' : ''} style="accent-color:var(--lime);" />
              Categoria humorística (ex: Bagre de Ouro)
            </label>
          </div>
          <button type="submit" id="awSaveBtn" class="btn btn-primary btn-full">Salvar Categoria</button>
        </form>
      `,
      (body) => {
        body.querySelector('#awCatForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = body.querySelector('#awSaveBtn');
          btn.disabled = true;
          btn.textContent = 'Salvando...';
          try {
            const next = await callAdminApi('saveAwardCategory', {
              season: state.season,
              id: cat ? cat.id : '',
              title: body.querySelector('#awTitle').value.trim(),
              desc: body.querySelector('#awDesc').value.trim(),
              lockedWinner: body.querySelector('#awWinner').value.trim(),
              humorous: body.querySelector('#awHumorous').checked,
              freeTextPlaceholder: cat ? cat.freeTextPlaceholder : ''
            });
            state = next;
            saveStateCache(next);
            closeSheet();
            renderAll();
            showToast(next.message || 'Categoria salva!');
          } catch (err) {
            showToast(err.message, true);
            btn.disabled = false;
            btn.textContent = 'Salvar Categoria';
          }
        });
      }
    );
  }

  // ==================== TAB 5: CONFIG & TEMPORADAS ====================
  function renderConfigTab() {
    const root = document.getElementById('view-config');
    if (!state) return;
    const cfg = state.config || {};

    root.innerHTML = `
      <div class="card card-accent">
        <h2 class="card-title">📱 App Único — Código Verde</h2>
        <p class="card-desc">O <strong>Modo ADM</strong> faz parte do aplicativo oficial do Código Verde (protegido por PIN). Os jogadores instalam o app normalmente sem acesso às edições.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="backAppFromCfgBtn" class="btn btn-primary btn-sm">← Voltar ao App do Time</button>
          <button type="button" id="installPwaBtn" class="btn btn-secondary btn-sm">Dica de Instalação</button>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">Configurações — Temporada ${state.season}</h2>
          <button type="button" id="newSeasonBtn" class="btn btn-secondary btn-sm">+ Nova Temporada</button>
        </div>

        <form id="configForm">
          <div class="field"><label>Título do Site</label><input id="cfgTitle" type="text" class="input" value="${esc(cfg.title || '')}" /></div>
          <div class="field"><label>Subtítulo (Kicker)</label><input id="cfgKicker" type="text" class="input" value="${esc(cfg.kicker || '')}" /></div>
          <div class="field"><label>Texto de Abertura (Hero)</label><textarea id="cfgHero" class="textarea">${esc(cfg.heroLead || '')}</textarea></div>
          <div class="grid-2">
            <div class="field"><label>Gols Contra (Adv.)</label><input id="cfgOwnGoals" type="number" min="0" class="input" value="${cfg.ownGoals || 0}" /></div>
            <div class="field"><label>Novo PIN (opcional)</label><input id="cfgNewPin" type="password" inputmode="numeric" class="input" placeholder="Manter atual" /></div>
          </div>
          <button type="submit" id="saveCfgBtn" class="btn btn-primary btn-full">Salvar Configurações</button>
        </form>
      </div>

      <div class="card">
        <h3 class="card-title" style="margin-bottom:8px;">Sessão &amp; Conexão</h3>
        <div class="field">
          <label>Endpoint da API (Apps Script)</label>
          <input id="cfgApiUrl" type="url" class="input" value="${esc(apiUrl)}" />
        </div>
        <div class="grid-2">
          <button type="button" id="saveApiUrlBtn" class="btn btn-secondary">Salvar URL</button>
          <button type="button" id="lockAppBtn" class="btn btn-danger">🔒 Bloquear App</button>
        </div>
      </div>
    `;

    root.querySelector('#backAppFromCfgBtn').addEventListener('click', returnToPublicApp);
    root.querySelector('#installPwaBtn').addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
      } else {
        showToast('No Safari (iPhone): toque em Compartilhar → Adicionar à Tela de Início. No Chrome: menu ⋮ → Instalar app.');
      }
    });

    root.querySelector('#newSeasonBtn').addEventListener('click', openNewSeasonSheet);

    root.querySelector('#configForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = root.querySelector('#saveCfgBtn');
      const newPin = root.querySelector('#cfgNewPin').value.trim();
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      try {
        const next = await callAdminApi('saveConfig', {
          season: state.season,
          title: root.querySelector('#cfgTitle').value.trim(),
          kicker: root.querySelector('#cfgKicker').value.trim(),
          heroLead: root.querySelector('#cfgHero').value.trim(),
          ownGoals: Number(root.querySelector('#cfgOwnGoals').value || 0),
          newPin: newPin
        });
        if (newPin && newPin.length >= 4) {
          currentPin = newPin;
          localStorage.setItem(KEYS.PIN, newPin);
        }
        state = next;
        saveStateCache(next);
        renderAll();
        showToast(next.message || 'Configurações salvas!');
      } catch (err) {
        showToast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Salvar Configurações';
      }
    });

    root.querySelector('#saveApiUrlBtn').addEventListener('click', () => {
      const val = root.querySelector('#cfgApiUrl').value.trim();
      if (!val) return;
      apiUrl = val;
      localStorage.setItem(KEYS.API_URL, val);
      showToast('URL da API salva! Atualizando...');
      refreshState();
    });

    root.querySelector('#lockAppBtn').addEventListener('click', lockApp);
  }

  function openNewSeasonSheet() {
    const nextYear = Number(state.season || 2026) + 1;
    openSheet(
      'Iniciar Nova Temporada',
      `
        <form id="newSeasonForm">
          <div class="field"><label>Ano da Nova Temporada</label><input id="nsYear" type="number" min="2020" max="2100" class="input" value="${nextYear}" required /></div>
          <div class="field">
            <label style="display:flex;align-items:center;gap:8px;"><input id="nsCopySquad" type="checkbox" checked style="accent-color:var(--lime);" /> Copiar elenco atual (com stats zeradas)</label>
          </div>
          <div class="field">
            <label style="display:flex;align-items:center;gap:8px;"><input id="nsCopyAwards" type="checkbox" checked style="accent-color:var(--lime);" /> Copiar categorias do CV Awards</label>
          </div>
          <div class="field">
            <label style="display:flex;align-items:center;gap:8px;"><input id="nsSetDefault" type="checkbox" style="accent-color:var(--lime);" /> Definir como temporada padrão do site</label>
          </div>
          <button type="submit" id="nsCreateBtn" class="btn btn-primary btn-full">Criar Temporada</button>
        </form>
      `,
      (body) => {
        body.querySelector('#newSeasonForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = body.querySelector('#nsCreateBtn');
          btn.disabled = true;
          btn.textContent = 'Criando...';
          try {
            const next = await callAdminApi('createSeason', {
              year: Number(body.querySelector('#nsYear').value),
              copyFrom: state.season,
              copySquad: body.querySelector('#nsCopySquad').checked,
              copyAwards: body.querySelector('#nsCopyAwards').checked,
              setAsDefault: body.querySelector('#nsSetDefault').checked
            });
            state = next;
            saveStateCache(next);
            closeSheet();
            renderAll();
            showToast(next.message || 'Temporada criada!');
          } catch (err) {
            showToast(err.message, true);
            btn.disabled = false;
            btn.textContent = 'Criar Temporada';
          }
        });
      }
    );
  }

  // ==================== OFFLINE QUEUE SYNC ====================
  async function syncPendingMatches() {
    const queue = loadPendingQueue();
    if (!queue.length) return;
    const btn = document.getElementById('syncPendingBtn');
    btn.disabled = true;
    btn.textContent = 'Enviando...';

    const remaining = [];
    let synced = 0;
    for (const payload of queue) {
      try {
        const next = await callAdminApi('saveMatch', payload);
        state = next;
        saveStateCache(next);
        synced++;
      } catch (e) {
        remaining.push(payload);
      }
    }
    savePendingQueue(remaining);
    btn.disabled = false;
    btn.textContent = 'Sincronizar';
    renderAll();
    if (synced > 0) showToast(`${synced} partida(s) sincronizada(s) com a planilha!`);
    if (remaining.length > 0) showToast(`${remaining.length} partida(s) ainda aguardando sinal.`, true);
  }

  // ==================== GLOBAL INIT & EVENTS ====================
  function bindGlobalEvents() {
    // Keypad
    document.getElementById('pinKeypad').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-key]');
      if (!btn) return;
      const k = btn.dataset.key;
      vibrate(10);
      if (k === 'back') {
        pinDraft = pinDraft.slice(0, -1);
        renderPinDots();
      } else if (k === 'enter') {
        if (pinDraft.length >= 4) attemptLogin(pinDraft);
      } else if (pinDraft.length < 10) {
        pinDraft += k;
        renderPinDots();
      }
    });

    // Keyboard support on PC for PIN screen
    document.addEventListener('keydown', (e) => {
      if (document.getElementById('pinScreen').classList.contains('hidden')) return;
      if (!document.getElementById('pinManualForm').classList.contains('hidden')) return;
      if (/^[0-9]$/.test(e.key) && pinDraft.length < 10) {
        pinDraft += e.key;
        renderPinDots();
      } else if (e.key === 'Backspace') {
        pinDraft = pinDraft.slice(0, -1);
        renderPinDots();
      } else if (e.key === 'Enter' && pinDraft.length >= 4) {
        attemptLogin(pinDraft);
      }
    });

    document.getElementById('pinManualToggle').addEventListener('click', () => {
      const form = document.getElementById('pinManualForm');
      form.classList.toggle('hidden');
      document.getElementById('apiUrlOverrideInput').value = apiUrl;
    });

    document.getElementById('pinManualForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const customUrl = document.getElementById('apiUrlOverrideInput').value.trim();
      if (customUrl) {
        apiUrl = customUrl;
        localStorage.setItem(KEYS.API_URL, customUrl);
      }
      const p = document.getElementById('pinManualInput').value.trim();
      if (p) attemptLogin(p);
    });

    // Bottom nav
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        vibrate(8);
        switchTab(btn.dataset.nav);
      });
    });

    // Topbar actions
    const pinBackBtn = document.getElementById('pinBackToAppBtn');
    if (pinBackBtn) pinBackBtn.addEventListener('click', returnToPublicApp);
    const topBackBtn = document.getElementById('backToPublicAppBtn');
    if (topBackBtn) topBackBtn.addEventListener('click', returnToPublicApp);
    document.getElementById('refreshBtn').addEventListener('click', () => refreshState());
    document.getElementById('seasonSelect').addEventListener('change', (e) => refreshState(Number(e.target.value)));
    document.getElementById('syncPendingBtn').addEventListener('click', syncPendingMatches);

    // Sheet close
    document.getElementById('sheetCloseBtn').addEventListener('click', closeSheet);
    document.getElementById('sheetBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'sheetBackdrop') closeSheet();
    });

    // Online / Offline listeners
    window.addEventListener('online', () => {
      setStatus(true, 'Online');
      if (loadPendingQueue().length) showToast('Sinal voltou! Toque em Sincronizar para enviar jogos offline.');
    });
    window.addEventListener('offline', () => setStatus(false, 'Modo Offline'));

    // PWA Install prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
    });
  }

  async function init() {
    await resolveApiUrlFromSite();
    bindGlobalEvents();
    renderPinDots();

    if (currentPin) {
      const cached = loadStateCache();
      if (cached) {
        enterDashboard(cached, navigator.onLine);
        if (navigator.onLine) refreshState(cached.season);
      } else {
        attemptLogin(currentPin);
      }
    }
  }

  init();
})();
