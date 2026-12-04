/**
 * CÓDIGO VERDE — Modo "Partida ao Vivo" (Súmula em Campo — Etapa 2)
 * Fluxo rápido de 1 toque em 3 etapas:
 *  1) Pré-jogo: Adversário, Torneio e Lista de Presença (+1J automático)
 *  2) Em Campo: Placar + Cronômetro + (+GOL CV com assistência) + (+GOL ADV) + Extras + Timeline c/ Desfazer
 *  3) Pós-jogo: Pênaltis, MVP, Salvar na Planilha e Copiar Resumo pro WhatsApp
 * Proteção offline: cada toque salva imediatamente no localStorage.
 */
(function () {
  const LIVE_STORAGE_KEY = 'cv_pwa_live_match_v1';
  const KNOWN_COMPS = [
    'Amistoso',
    'Copa 1º de Maio',
    'Copa Coruja',
    'Copa Lima Barreto',
    'TTA',
    'TPM',
    'Pepe Mujica',
    'Jogos da Cidade',
    'Liega',
    'Festival'
  ];

  let containerEl = null;
  let overlayEl = null;
  let sheetEl = null;
  let ctx = null;
  let clockInterval = null;
  let sheetMode = null; // { kind: 'goal_scorer' | 'goal_assist' | 'yellow' | 'red' | 'save', scorer?: string, showAll?: boolean }
  let savedSnapshot = null; // keeps last saved match for WhatsApp copy even after clearing draft

  function defaultDraft() {
    return {
      step: 1, // 1=pre, 2=live, 3=post
      opp: '',
      comp: 'Amistoso',
      attendance: [],
      gf: 0,
      ga: 0,
      period: '1ºT', // '1ºT' | 'INT' | '2ºT'
      clockRunning: false,
      clockStartedAt: null,
      clockAccumSec: 0,
      events: [],
      hasPenalties: false,
      penCv: '',
      penOpp: '',
      mvp: '',
      updatedAt: null
    };
  }

  let draft = loadDraft();

  function loadDraft() {
    try {
      const raw = localStorage.getItem(LIVE_STORAGE_KEY);
      if (!raw) return defaultDraft();
      const parsed = JSON.parse(raw);
      return Object.assign(defaultDraft(), parsed);
    } catch (e) {
      return defaultDraft();
    }
  }

  function persistDraft() {
    draft.updatedAt = Date.now();
    try {
      localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(draft));
    } catch (e) {}
    updateLiveTabDot();
  }

  function clearDraft() {
    draft = defaultDraft();
    try {
      localStorage.removeItem(LIVE_STORAGE_KEY);
    } catch (e) {}
    updateLiveTabDot();
  }

  function hasActiveDraft() {
    return Boolean(
      draft.opp.trim() ||
      draft.attendance.length > 0 ||
      draft.events.length > 0 ||
      draft.gf > 0 ||
      draft.ga > 0 ||
      draft.clockAccumSec > 0 ||
      draft.clockRunning
    );
  }

  function updateLiveTabDot() {
    const tabBtn = document.querySelector('[data-adm-tab="live"]');
    if (!tabBtn) return;
    tabBtn.classList.toggle('has-live-dot', hasActiveDraft());
  }

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getInitials(name) {
    const p = String(name || 'CV').trim().split(/\s+/);
    return p.length >= 2 ? (p[0][0] + p[1][0]).toUpperCase() : p[0].slice(0, 2).toUpperCase();
  }

  function getElapsedSeconds() {
    let sec = Number(draft.clockAccumSec || 0);
    if (draft.clockRunning && draft.clockStartedAt) {
      sec += Math.max(0, Math.floor((Date.now() - draft.clockStartedAt) / 1000));
    }
    return Math.max(0, sec);
  }

  function getCurrentMinute() {
    return Math.max(1, Math.floor(getElapsedSeconds() / 60) + 1);
  }

  function formatClock(totalSec) {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function toggleClock() {
    if (draft.clockRunning) {
      draft.clockAccumSec = getElapsedSeconds();
      draft.clockRunning = false;
      draft.clockStartedAt = null;
    } else {
      draft.clockRunning = true;
      draft.clockStartedAt = Date.now();
    }
    persistDraft();
    renderClockOnly();
    const btn = document.getElementById('liveClockToggleBtn');
    if (btn) btn.innerHTML = draft.clockRunning ? '⏸ Pausar' : '▶ Iniciar';
  }

  function adjustClock(deltaMin) {
    const cur = getElapsedSeconds();
    draft.clockAccumSec = Math.max(0, cur + deltaMin * 60);
    if (draft.clockRunning) {
      draft.clockStartedAt = Date.now();
    }
    persistDraft();
    renderClockOnly();
  }

  function renderClockOnly() {
    const el = document.getElementById('liveClockDisplay');
    if (el) el.textContent = formatClock(getElapsedSeconds());
  }

  function startClockTicker() {
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = setInterval(renderClockOnly, 500);
  }

  function getSquadList() {
    const state = ctx && ctx.getState ? ctx.getState() : null;
    return (state && state.squad) ? state.squad : [];
  }

  function getAllSelectablePlayers() {
    const squad = getSquadList();
    const byName = new Map();
    squad.forEach((p) => byName.set(p.name, p));
    draft.attendance.forEach((name) => {
      if (!byName.has(name)) {
        byName.set(name, { name, pos: '', goals: 0, games: 0, photo: '' });
      }
    });
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  function aggregateSummary(src) {
    const scorerMap = new Map();
    const assistMap = new Map();
    const yellowList = [];
    const redList = [];
    const saveList = [];

    (src.events || []).forEach((ev) => {
      if (ev.type === 'goal_cv') {
        const who = ev.player || 'Gol contra';
        scorerMap.set(who, (scorerMap.get(who) || 0) + 1);
        if (ev.assist) {
          assistMap.set(ev.assist, (assistMap.get(ev.assist) || 0) + 1);
        }
      } else if (ev.type === 'yellow' && ev.player) {
        yellowList.push(ev.player);
      } else if (ev.type === 'red' && ev.player) {
        redList.push(ev.player);
      } else if (ev.type === 'save' && ev.player) {
        saveList.push(ev.player);
      }
    });

    const scorers = Array.from(scorerMap.entries())
      .map(([name, goals]) => ({ name, goals }))
      .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name, 'pt-BR'));

    const assists = Array.from(assistMap.entries())
      .map(([name, qty]) => ({ name, assists: qty }))
      .sort((a, b) => b.assists - a.assists || a.name.localeCompare(b.name, 'pt-BR'));

    return { scorers, assists, yellowList, redList, saveList };
  }

  function buildWhatsAppText(src, kpisAfter) {
    const agg = aggregateSummary(src);
    const resultEmoji = src.gf > src.ga ? '🟢 VITÓRIA DO CV!' : (src.gf === src.ga ? '🟡 EMPATE!' : '🔴 DERROTA');
    const lines = [
      `⚽ *CÓDIGO VERDE — SÚMULA DA PARTIDA*`,
      `${resultEmoji}`,
      ``,
      `🏆 *${src.comp || 'Amistoso'}*`,
      `📊 *CV ${src.gf} × ${src.ga} ${src.opp || 'Adversário'}*`
    ];
    if (src.hasPenalties && src.penCv !== '' && src.penOpp !== '') {
      lines.push(`🎯 Pênaltis: *CV ${src.penCv} × ${src.penOpp} ${src.opp}*`);
    }
    if (agg.scorers.length) {
      lines.push(``);
      lines.push(`⚽ *Gols do CV:*`);
      agg.scorers.forEach((s) => {
        lines.push(`• ${s.name}${s.goals > 1 ? ` (${s.goals}x)` : ''}`);
      });
    }
    if (agg.assists.length) {
      lines.push(``);
      lines.push(`👟 *Assistências:*`);
      agg.assists.forEach((a) => {
        lines.push(`• ${a.name}${a.assists > 1 ? ` (${a.assists}x)` : ''}`);
      });
    }
    if (src.mvp) {
      lines.push(``);
      lines.push(`⚡ *Craque do Jogo:* ${src.mvp}`);
    }
    if (agg.saveList.length) {
      lines.push(`🧤 *Defesaças:* ${agg.saveList.join(', ')}`);
    }
    if (src.attendance && src.attendance.length) {
      lines.push(``);
      lines.push(`👥 *Elenco em campo (${src.attendance.length}):* ${src.attendance.join(', ')}`);
    }
    if (kpisAfter && kpisAfter.j) {
      const ap = String(kpisAfter.aprov).replace('.', ',');
      lines.push(``);
      lines.push(`📈 *Temporada:* ${kpisAfter.j}J · ${kpisAfter.v}V ${kpisAfter.e}E ${kpisAfter.d}D · ${ap}% aprov.`);
    }
    return lines.join('\n');
  }

  async function copyWhatsApp(src) {
    const state = ctx && ctx.getState ? ctx.getState() : null;
    const text = buildWhatsAppText(src, state ? state.kpis : null);
    try {
      await navigator.clipboard.writeText(text);
      ctx.toast('Resumo copiado! Cole no grupo do WhatsApp.');
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      ctx.toast('Resumo copiado pro WhatsApp!');
    }
  }

  // ==================== QUICK BOTTOM SHEET ====================
  function ensureSheet() {
    if (sheetEl) return;
    sheetEl = document.createElement('div');
    sheetEl.id = 'admLiveSheet';
    sheetEl.className = 'live-sheet-backdrop hidden';
    sheetEl.innerHTML = `<div class="live-sheet-panel" id="admLiveSheetPanel"></div>`;
    sheetEl.addEventListener('click', (e) => {
      if (e.target === sheetEl) closeSheet();
    });
    (overlayEl || document.body).appendChild(sheetEl);
  }

  function closeSheet() {
    sheetMode = null;
    if (sheetEl) sheetEl.classList.add('hidden');
  }

  function openSheet(mode) {
    ensureSheet();
    sheetMode = mode;
    renderSheet();
    sheetEl.classList.remove('hidden');
  }

  function renderSheet() {
    if (!sheetMode || !sheetEl) return;
    const panel = document.getElementById('admLiveSheetPanel');
    const allPlayers = getAllSelectablePlayers();
    const presentSet = new Set(draft.attendance);
    const hasPresent = presentSet.size > 0;
    const listToShow = (hasPresent && !sheetMode.showAll)
      ? allPlayers.filter((p) => presentSet.has(p.name))
      : allPlayers;

    let title = '';
    let subtitle = '';
    let extraTop = '';

    if (sheetMode.kind === 'goal_scorer') {
      title = '⚽ Quem fez o GOL do CV?';
      subtitle = hasPresent && !sheetMode.showAll
        ? `Mostrando os ${listToShow.length} jogadores em campo`
        : 'Selecione o artilheiro do lance';
      extraTop = `<button type="button" class="live-sheet-special" data-sheet-pick="__OWN_GOAL__">🔄 Gol contra (adversário)</button>`;
    } else if (sheetMode.kind === 'goal_assist') {
      title = `👟 Quem deu a assistência?`;
      subtitle = `Gol de ${sheetMode.scorer} • ${getCurrentMinute()}' (${draft.period})`;
      extraTop = `<button type="button" class="live-sheet-special primary" data-sheet-pick="__NO_ASSIST__">⚡ Sem assistência (jogada individual)</button>`;
    } else if (sheetMode.kind === 'yellow') {
      title = '🟨 Cartão Amarelo';
      subtitle = `Minuto ${getCurrentMinute()}' (${draft.period})`;
    } else if (sheetMode.kind === 'red') {
      title = '🟥 Cartão Vermelho';
      subtitle = `Minuto ${getCurrentMinute()}' (${draft.period})`;
    } else if (sheetMode.kind === 'save') {
      title = '🧤 Defesaça!';
      subtitle = `Minuto ${getCurrentMinute()}' (${draft.period})`;
    }

    const filteredList = sheetMode.kind === 'goal_assist'
      ? listToShow.filter((p) => p.name !== sheetMode.scorer)
      : listToShow;

    panel.innerHTML = `
      <div class="live-sheet-head">
        <div>
          <h4 class="live-sheet-title">${title}</h4>
          <p class="live-sheet-sub">${esc(subtitle)}</p>
        </div>
        <button type="button" class="adm-icon-btn" id="liveSheetCloseBtn" aria-label="Fechar">✕</button>
      </div>
      ${extraTop}
      <div class="live-sheet-grid">
        ${filteredList.map((p) => `
          <button type="button" class="live-pick-tile" data-sheet-pick="${esc(p.name)}">
            <div class="adm-avatar-sm">${p.photo ? `<img src="${esc(p.photo)}" alt="" />` : getInitials(p.name)}</div>
            <span>${esc(p.name)}</span>
          </button>
        `).join('')}
      </div>
      ${hasPresent && !sheetMode.showAll ? `<button type="button" class="btn btn-ghost btn-sm" id="liveSheetShowAllBtn" style="width:100%;margin-top:8px;">Mostrar todo o elenco (${allPlayers.length})</button>` : ''}
    `;

    document.getElementById('liveSheetCloseBtn').addEventListener('click', closeSheet);
    const showAllBtn = document.getElementById('liveSheetShowAllBtn');
    if (showAllBtn) {
      showAllBtn.addEventListener('click', () => {
        sheetMode.showAll = true;
        renderSheet();
      });
    }

    panel.querySelectorAll('[data-sheet-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.sheetPick;
        const minute = getCurrentMinute();
        if (sheetMode.kind === 'goal_scorer') {
          if (val === '__OWN_GOAL__') {
            addEvent({ type: 'goal_cv', player: 'Gol contra', assist: '', minute, period: draft.period });
            closeSheet();
          } else {
            sheetMode = { kind: 'goal_assist', scorer: val, showAll: sheetMode.showAll };
            renderSheet();
          }
          return;
        }
        if (sheetMode.kind === 'goal_assist') {
          const assist = val === '__NO_ASSIST__' ? '' : val;
          addEvent({ type: 'goal_cv', player: sheetMode.scorer, assist, minute, period: draft.period });
          closeSheet();
          return;
        }
        addEvent({ type: sheetMode.kind, player: val, minute, period: draft.period });
        closeSheet();
      });
    });
  }

  function addEvent(ev) {
    const fullEv = Object.assign({ id: 'ev_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) }, ev);
    draft.events.push(fullEv);
    if (fullEv.type === 'goal_cv') {
      draft.gf += 1;
      ctx.toast(`⚽ GOL DO CV! ${fullEv.player}${fullEv.assist ? ` (assist. ${fullEv.assist})` : ''}`);
    } else if (fullEv.type === 'goal_adv') {
      draft.ga += 1;
      ctx.toast(`Gol adversário registrado (${fullEv.minute}')`);
    } else if (fullEv.type === 'yellow') {
      ctx.toast(`🟨 Amarelo: ${fullEv.player}`);
    } else if (fullEv.type === 'red') {
      ctx.toast(`🟥 Vermelho: ${fullEv.player}`);
    } else if (fullEv.type === 'save') {
      ctx.toast(`🧤 Defesaça: ${fullEv.player}!`);
    }
    persistDraft();
    render();
  }

  function removeEvent(evId) {
    const idx = draft.events.findIndex((e) => e.id === evId);
    if (idx === -1) return;
    const [removed] = draft.events.splice(idx, 1);
    if (removed.type === 'goal_cv') draft.gf = Math.max(0, draft.gf - 1);
    if (removed.type === 'goal_adv') draft.ga = Math.max(0, draft.ga - 1);
    persistDraft();
    render();
    ctx.toast('Lance desfeito.');
  }

  // ==================== MAIN RENDER ====================
  function render() {
    if (!containerEl) return;
    updateLiveTabDot();

    // If user just saved a match and hasn't started a new one, show success card with WhatsApp button
    if (savedSnapshot && !hasActiveDraft()) {
      containerEl.innerHTML = `
        <div class="adm-card live-saved-card">
          <div style="font-size:40px;margin-bottom:6px;">✅⚽</div>
          <h3 class="section-title" style="font-size:19px;">Partida salva na Planilha!</h3>
          <p class="section-subtitle" style="margin:6px auto 14px;max-width:340px;">
            <strong>CV ${savedSnapshot.gf} × ${savedSnapshot.ga} ${esc(savedSnapshot.opp)}</strong> (${esc(savedSnapshot.comp)}) gravada com sucesso — jogos, gols e assistências já atualizados no elenco.
          </p>
          <div style="display:flex;flex-direction:column;gap:8px;max-width:320px;margin:0 auto;">
            <button type="button" id="liveSavedCopyWaBtn" class="btn btn-primary btn-lg" style="width:100%;">📲 Copiar Resumo pro WhatsApp</button>
            <button type="button" id="liveStartNewBtn" class="btn btn-secondary" style="width:100%;">+ Iniciar Nova Partida</button>
          </div>
        </div>
      `;
      document.getElementById('liveSavedCopyWaBtn').addEventListener('click', () => copyWhatsApp(savedSnapshot));
      document.getElementById('liveStartNewBtn').addEventListener('click', () => {
        savedSnapshot = null;
        render();
      });
      return;
    }

    const stepperHtml = `
      <div class="live-stepper-bar">
        <div class="live-steps">
          <button type="button" class="live-step-pill ${draft.step === 1 ? 'active' : ''}" data-live-step="1">1. Presença</button>
          <button type="button" class="live-step-pill ${draft.step === 2 ? 'active' : ''}" data-live-step="2">2. Em Campo</button>
          <button type="button" class="live-step-pill ${draft.step === 3 ? 'active' : ''}" data-live-step="3">3. Fechar</button>
        </div>
        ${hasActiveDraft() ? `<button type="button" id="liveResetBtn" class="btn btn-ghost btn-sm adm-danger-text" title="Descartar partida atual">Descartar</button>` : ''}
      </div>
    `;

    let bodyHtml = '';
    if (draft.step === 1) bodyHtml = renderStep1Html();
    else if (draft.step === 2) bodyHtml = renderStep2Html();
    else bodyHtml = renderStep3Html();

    containerEl.innerHTML = stepperHtml + bodyHtml;
    bindRenderedEvents();
  }

  function renderStep1Html() {
    const allPlayers = getAllSelectablePlayers();
    const presentSet = new Set(draft.attendance);
    return `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">1. Dados do Jogo &amp; Presença</h3>
            <p class="section-subtitle">Toque nos atletas que foram pro jogo (+1J automático ao salvar)</p>
          </div>
          <span class="live-offline-badge">💾 Offline OK</span>
        </div>

        <div class="adm-form">
          <div class="adm-grid-2">
            <div class="adm-field">
              <label for="liveOppInput">Adversário</label>
              <input id="liveOppInput" type="text" class="field-input" placeholder="Ex: Ursal, TAP, Havana..." value="${esc(draft.opp)}" />
            </div>
            <div class="adm-field">
              <label for="liveCompInput">Competição</label>
              <input id="liveCompInput" type="text" list="liveCompDatalist" class="field-input" placeholder="Ex: Amistoso" value="${esc(draft.comp)}" />
              <datalist id="liveCompDatalist">
                ${KNOWN_COMPS.map((c) => `<option value="${esc(c)}"></option>`).join('')}
              </datalist>
            </div>
          </div>

          <div class="live-att-header">
            <strong class="tabular-nums" style="color:var(--cv-lime);font-size:13px;">${draft.attendance.length} em campo</strong>
            <div style="display:flex;gap:6px;">
              <button type="button" id="liveAttClearBtn" class="btn btn-ghost btn-sm">Limpar</button>
            </div>
          </div>

          <div class="live-att-grid" id="liveAttGrid">
            ${allPlayers.map((p) => {
              const on = presentSet.has(p.name);
              return `
                <button type="button" class="live-att-tile ${on ? 'present' : ''}" data-att-name="${esc(p.name)}">
                  <div class="adm-avatar-sm">${p.photo ? `<img src="${esc(p.photo)}" alt="" />` : getInitials(p.name)}</div>
                  <div class="live-att-info">
                    <span class="live-att-name">${esc(p.name)}</span>
                    <span class="live-att-pos">${p.pos || 'CV'}</span>
                  </div>
                  <span class="live-att-check">${on ? '✓' : '+'}</span>
                </button>
              `;
            }).join('')}
          </div>

          <div style="display:flex;gap:6px;">
            <input id="liveGuestInput" type="text" class="field-input" placeholder="Adicionar convidado / estreante..." style="flex:1;" />
            <button type="button" id="liveAddGuestBtn" class="btn btn-secondary btn-sm">+ Incluir</button>
          </div>

          <button type="button" id="liveGoStep2Btn" class="btn btn-primary btn-lg" style="width:100%;">⚽ Iniciar Partida (Ir para Súmula)</button>
        </div>
      </div>
    `;
  }

  function renderStep2Html() {
    const evs = draft.events.slice().reverse();
    return `
      <div class="adm-card live-scoreboard-card">
        <div class="live-match-meta">
          <span class="comp-pill">${esc(draft.comp || 'Amistoso')}</span>
          <span class="live-offline-badge">💾 Salvo no aparelho</span>
        </div>

        <div class="live-score-row tabular-nums">
          <div class="live-team-col">
            <span class="live-team-tag cv">CÓDIGO VERDE</span>
            <strong class="live-score-big cv">${draft.gf}</strong>
          </div>
          <span class="live-score-x">×</span>
          <div class="live-team-col">
            <span class="live-team-tag">${esc(draft.opp || 'ADVERSÁRIO').toUpperCase()}</span>
            <strong class="live-score-big">${draft.ga}</strong>
          </div>
        </div>

        <!-- Cronômetro + Período -->
        <div class="live-clock-bar">
          <div class="live-period-pills">
            ${['1ºT', 'INT', '2ºT'].map((per) => `
              <button type="button" class="live-period-btn ${draft.period === per ? 'active' : ''}" data-live-period="${per}">${per === 'INT' ? 'Intervalo' : per}</button>
            `).join('')}
          </div>
          <div class="live-clock-controls">
            <button type="button" class="live-min-btn" id="liveClockSubMin" title="-1 minuto">−1'</button>
            <strong id="liveClockDisplay" class="live-clock-num tabular-nums">${formatClock(getElapsedSeconds())}</strong>
            <button type="button" class="live-min-btn" id="liveClockAddMin" title="+1 minuto">+1'</button>
            <button type="button" class="btn btn-secondary btn-sm" id="liveClockToggleBtn">${draft.clockRunning ? '⏸ Pausar' : '▶ Iniciar'}</button>
          </div>
        </div>

        <!-- Botões de 1 Toque -->
        <div class="live-goal-actions">
          <button type="button" id="liveGoalCvBtn" class="live-big-btn cv">
            <span class="live-big-ico">⚽</span>
            <span>+ GOL CV</span>
          </button>
          <button type="button" id="liveGoalAdvBtn" class="live-big-btn adv">
            <span class="live-big-ico">🥅</span>
            <span>+ GOL ADV</span>
          </button>
        </div>

        <!-- Extras opcionais -->
        <div class="live-extra-actions">
          <button type="button" class="live-extra-btn" data-live-extra="yellow">🟨 Amarelo</button>
          <button type="button" class="live-extra-btn" data-live-extra="red">🟥 Vermelho</button>
          <button type="button" class="live-extra-btn" data-live-extra="save">🧤 Defesaça</button>
        </div>
      </div>

      <!-- Timeline com Desfazer -->
      <div class="adm-card">
        <div class="adm-card-head">
          <h3 class="section-title" style="font-size:15px;">Timeline da Partida (${draft.events.length})</h3>
          <button type="button" id="liveGoStep3Btn" class="btn btn-primary btn-sm">🏁 Encerrar</button>
        </div>
        ${!evs.length ? `<div class="adm-empty">Toque em <strong>+ GOL CV</strong> ou <strong>+ GOL ADV</strong> para registrar os lances ao vivo.</div>` : `
          <div class="live-timeline">
            ${evs.map((ev) => {
              let icon = '⚽';
              let text = '';
              let cls = '';
              if (ev.type === 'goal_cv') {
                icon = '⚽';
                cls = 'cv';
                text = `<strong>${esc(ev.player)}</strong>${ev.assist ? ` <span class="live-ev-sub">(assist. ${esc(ev.assist)})</span>` : ''}`;
              } else if (ev.type === 'goal_adv') {
                icon = '🥅';
                cls = 'adv';
                text = `Gol ${esc(draft.opp || 'Adversário')}`;
              } else if (ev.type === 'yellow') {
                icon = '🟨';
                text = `Amarelo — ${esc(ev.player)}`;
              } else if (ev.type === 'red') {
                icon = '🟥';
                text = `Vermelho — ${esc(ev.player)}`;
              } else if (ev.type === 'save') {
                icon = '🧤';
                text = `Defesaça — ${esc(ev.player)}`;
              }
              return `
                <div class="live-ev-row ${cls}">
                  <span class="live-ev-min tabular-nums">${ev.minute}' <small>${esc(ev.period || '')}</small></span>
                  <span class="live-ev-body">${icon} ${text}</span>
                  <button type="button" class="live-ev-undo" data-undo-ev="${esc(ev.id)}" title="Desfazer lance">✕</button>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  }

  function renderStep3Html() {
    const agg = aggregateSummary(draft);
    const allPlayers = getAllSelectablePlayers();
    const presentSet = new Set(draft.attendance);
    const mvpCandidates = presentSet.size
      ? allPlayers.filter((p) => presentSet.has(p.name))
      : allPlayers;
    const showPen = draft.hasPenalties || draft.gf === draft.ga;

    return `
      <div class="adm-card">
        <h3 class="section-title" style="font-size:16px;margin-bottom:4px;">3. Fechamento da Partida</h3>
        <p class="section-subtitle" style="margin-bottom:14px;">Revise o placar, pênaltis e Craque do Jogo antes de gravar na planilha.</p>

        <div class="adm-form">
          <div class="adm-score-board">
            <div class="adm-stepper">
              <span class="adm-kpi-lbl" style="color:var(--cv-lime);">CÓDIGO VERDE</span>
              <div class="adm-stepper-row">
                <button type="button" class="adm-step-btn" data-live-score="gf" data-delta="-1">−</button>
                <strong class="adm-step-num tabular-nums">${draft.gf}</strong>
                <button type="button" class="adm-step-btn" data-live-score="gf" data-delta="1">+</button>
              </div>
            </div>
            <span style="font-family:var(--font-display);font-size:20px;color:var(--text-muted);font-weight:700;">×</span>
            <div class="adm-stepper">
              <span class="adm-kpi-lbl">${esc(draft.opp || 'ADVERSÁRIO').toUpperCase()}</span>
              <div class="adm-stepper-row">
                <button type="button" class="adm-step-btn" data-live-score="ga" data-delta="-1">−</button>
                <strong class="adm-step-num tabular-nums">${draft.ga}</strong>
                <button type="button" class="adm-step-btn" data-live-score="ga" data-delta="1">+</button>
              </div>
            </div>
          </div>

          <label class="checkbox-chip">
            <input id="liveHasPenCheck" type="checkbox" ${showPen ? 'checked' : ''} />
            <span>Houve decisão nos pênaltis</span>
          </label>

          <div id="livePenFields" class="adm-grid-2 ${showPen ? '' : 'hidden'}">
            <div class="adm-field">
              <label for="livePenCv">Pênaltis CV</label>
              <input id="livePenCv" type="number" min="0" max="30" class="field-input" placeholder="Ex: 5" value="${esc(draft.penCv)}" />
            </div>
            <div class="adm-field">
              <label for="livePenOpp">Pênaltis ${esc(draft.opp || 'Adv')}</label>
              <input id="livePenOpp" type="number" min="0" max="30" class="field-input" placeholder="Ex: 4" value="${esc(draft.penOpp)}" />
            </div>
          </div>

          <div class="adm-field">
            <label for="liveMvpSelect">⚡ Craque do Jogo (MVP — opcional)</label>
            <select id="liveMvpSelect" class="field-select">
              <option value="">Selecionar MVP...</option>
              ${mvpCandidates.map((p) => `<option value="${esc(p.name)}" ${draft.mvp === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
          </div>

          <!-- Resumo do que será gravado -->
          <div class="live-summary-box">
            <div><strong>Torneio:</strong> ${esc(draft.comp || 'Amistoso')} • <strong>Adversário:</strong> ${esc(draft.opp || '(não informado)')}</div>
            <div><strong>Presenças (+1J):</strong> ${draft.attendance.length ? esc(draft.attendance.join(', ')) : 'Nenhum marcado'}</div>
            <div><strong>Gols CV:</strong> ${agg.scorers.length ? agg.scorers.map((s) => `${esc(s.name)} (${s.goals})`).join(', ') : 'Nenhum'}</div>
            <div><strong>Assistências:</strong> ${agg.assists.length ? agg.assists.map((a) => `${esc(a.name)} (${a.assists})`).join(', ') : 'Nenhuma'}</div>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" id="liveSaveSheetBtn" class="btn btn-primary btn-lg" style="width:100%;">💾 Salvar na Planilha</button>
            <button type="button" id="liveCopyWaBtn" class="btn btn-secondary btn-lg" style="width:100%;">📲 Copiar Resumo pro WhatsApp</button>
          </div>
        </div>
      </div>
    `;
  }

  function bindRenderedEvents() {
    containerEl.querySelectorAll('[data-live-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draft.step = Number(btn.dataset.liveStep);
        persistDraft();
        render();
      });
    });

    const resetBtn = document.getElementById('liveResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (!confirm('Descartar o rascunho desta partida ao vivo?')) return;
        clearDraft();
        render();
        ctx.toast('Rascunho descartado.');
      });
    }

    if (draft.step === 1) {
      const oppIn = document.getElementById('liveOppInput');
      const compIn = document.getElementById('liveCompInput');
      oppIn.addEventListener('input', () => { draft.opp = oppIn.value; persistDraft(); });
      compIn.addEventListener('input', () => { draft.comp = compIn.value; persistDraft(); });

      containerEl.querySelectorAll('[data-att-name]').forEach((tile) => {
        tile.addEventListener('click', () => {
          const name = tile.dataset.attName;
          const i = draft.attendance.indexOf(name);
          if (i >= 0) draft.attendance.splice(i, 1);
          else draft.attendance.push(name);
          persistDraft();
          render();
        });
      });

      document.getElementById('liveAttClearBtn').addEventListener('click', () => {
        draft.attendance = [];
        persistDraft();
        render();
      });

      document.getElementById('liveAddGuestBtn').addEventListener('click', () => {
        const inp = document.getElementById('liveGuestInput');
        const name = inp.value.trim();
        if (!name) return;
        if (!draft.attendance.includes(name)) draft.attendance.push(name);
        inp.value = '';
        persistDraft();
        render();
        ctx.toast(`${name} adicionado à presença!`);
      });

      document.getElementById('liveGoStep2Btn').addEventListener('click', () => {
        if (!draft.opp.trim()) {
          ctx.toast('Informe o nome do adversário antes de iniciar.', true);
          oppIn.focus();
          return;
        }
        draft.step = 2;
        if (!draft.clockRunning && draft.clockAccumSec === 0) {
          draft.clockRunning = true;
          draft.clockStartedAt = Date.now();
        }
        persistDraft();
        render();
      });
    } else if (draft.step === 2) {
      containerEl.querySelectorAll('[data-live-period]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.period = btn.dataset.livePeriod;
          if (draft.period === 'INT' && draft.clockRunning) {
            draft.clockAccumSec = getElapsedSeconds();
            draft.clockRunning = false;
            draft.clockStartedAt = null;
          }
          persistDraft();
          render();
        });
      });

      document.getElementById('liveClockToggleBtn').addEventListener('click', toggleClock);
      document.getElementById('liveClockSubMin').addEventListener('click', () => adjustClock(-1));
      document.getElementById('liveClockAddMin').addEventListener('click', () => adjustClock(1));

      document.getElementById('liveGoalCvBtn').addEventListener('click', () => openSheet({ kind: 'goal_scorer' }));
      document.getElementById('liveGoalAdvBtn').addEventListener('click', () => {
        addEvent({ type: 'goal_adv', minute: getCurrentMinute(), period: draft.period });
      });

      containerEl.querySelectorAll('[data-live-extra]').forEach((btn) => {
        btn.addEventListener('click', () => openSheet({ kind: btn.dataset.liveExtra }));
      });

      containerEl.querySelectorAll('[data-undo-ev]').forEach((btn) => {
        btn.addEventListener('click', () => removeEvent(btn.dataset.undoEv));
      });

      document.getElementById('liveGoStep3Btn').addEventListener('click', () => {
        if (draft.clockRunning) {
          draft.clockAccumSec = getElapsedSeconds();
          draft.clockRunning = false;
          draft.clockStartedAt = null;
        }
        if (draft.gf === draft.ga) draft.hasPenalties = true;
        draft.step = 3;
        persistDraft();
        render();
      });
    } else if (draft.step === 3) {
      containerEl.querySelectorAll('[data-live-score]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const f = btn.dataset.liveScore;
          const d = Number(btn.dataset.delta);
          draft[f] = Math.max(0, Number(draft[f] || 0) + d);
          persistDraft();
          render();
        });
      });

      const penCheck = document.getElementById('liveHasPenCheck');
      penCheck.addEventListener('change', () => {
        draft.hasPenalties = penCheck.checked;
        if (!penCheck.checked) { draft.penCv = ''; draft.penOpp = ''; }
        persistDraft();
        document.getElementById('livePenFields').classList.toggle('hidden', !penCheck.checked);
      });

      const penCvIn = document.getElementById('livePenCv');
      const penOppIn = document.getElementById('livePenOpp');
      penCvIn.addEventListener('input', () => { draft.penCv = penCvIn.value; persistDraft(); });
      penOppIn.addEventListener('input', () => { draft.penOpp = penOppIn.value; persistDraft(); });

      const mvpSel = document.getElementById('liveMvpSelect');
      mvpSel.addEventListener('change', () => { draft.mvp = mvpSel.value; persistDraft(); });

      document.getElementById('liveCopyWaBtn').addEventListener('click', () => copyWhatsApp(draft));

      document.getElementById('liveSaveSheetBtn').addEventListener('click', async () => {
        if (!draft.opp.trim()) {
          ctx.toast('Volte à etapa 1 e informe o adversário.', true);
          return;
        }
        const btn = document.getElementById('liveSaveSheetBtn');
        btn.disabled = true;
        btn.textContent = 'Salvando na Planilha...';
        try {
          const state = ctx.getState();
          const agg = aggregateSummary(draft);
          const snap = JSON.parse(JSON.stringify(draft));
          const payload = {
            season: state ? state.season : 2026,
            comp: draft.comp.trim() || 'Amistoso',
            opp: draft.opp.trim(),
            gf: Number(draft.gf),
            ga: Number(draft.ga),
            penCv: draft.hasPenalties && draft.penCv !== '' ? Number(draft.penCv) : '',
            penOpp: draft.hasPenalties && draft.penOpp !== '' ? Number(draft.penOpp) : '',
            attendance: draft.attendance.slice(),
            scorers: agg.scorers,
            assists: agg.assists,
            events: draft.events.slice(),
            mvp: draft.mvp || ''
          };
          const next = await ctx.apiCall('saveMatch', payload);
          savedSnapshot = snap;
          clearDraft();
          ctx.onSaved(next);
          ctx.toast(next.message || 'Partida salva com sucesso!');
        } catch (err) {
          ctx.toast(err.message, true);
          btn.disabled = false;
          btn.textContent = '💾 Salvar na Planilha';
        }
      });
    }
  }

  function mount(container, overlay, callbacks) {
    containerEl = container;
    overlayEl = overlay;
    ctx = callbacks;
    startClockTicker();
    render();
  }

  window.CVAdminLive = {
    mount,
    render,
    hasActiveDraft
  };
})();
