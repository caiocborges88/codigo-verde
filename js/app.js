/**
 * CV 2026 — Além dos Números
 * Lógica modular multi-temporada (Etapa 2: JSON histórico, analytics dinâmicos, Admin CSV/JSON e PWA)
 */
(function () {
  const Loader = window.CVDataLoader;
  const AwardsEngine = window.CVAwardsEngine;
  const VALID_TABS = ['agenda', 'season', 'squad', 'more'];
  const LEGACY_TAB_MAP = {
    overview: { tab: 'season', sub: 'summary' },
    stats: { tab: 'season', sub: 'games' },
    artes: { tab: 'more', sub: 'artes' },
    wrapped: { tab: 'more', sub: 'wrapped' },
    awards: { tab: 'more', sub: 'awards' }
  };

  let seasonsRegistry = null;
  let currentSeason = null;
  let analytics = null;
  let wrappedSlides = [];

  let activeTab = 'agenda';
  let activeSeasonSub = 'summary';
  let activeMoreSub = 'artes';
  let wrappedIndex = 0;
  let evolutionChartInstance = null;
  let compChartInstance = null;

  let votesState = { voterName: '', includeBagre: true, picks: {} };
  let cardCustomState = {};
  let extraSquad = [];
  let awardsMode = 'vote';
  let tallyState = { rawText: '', result: null };
  let ceremonyIdx = 0;
  let revealedCats = {};

  function storageKey(kind, year) {
    return `cv_${year}_${kind}_v2`;
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return fallback;
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      if (key.includes('cards')) {
        const light = {};
        Object.keys(value).forEach((k) => {
          const { photoDataUrl, ...rest } = value[k];
          light[k] = rest;
        });
        try {
          localStorage.setItem(key, JSON.stringify(light));
        } catch (_) {}
      }
    }
  }

  function fmtDec(num, digits = 1) {
    return Number(num).toFixed(digits).replace('.', ',');
  }

  function getInitials(name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  let toastTimeout = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    const txt = document.getElementById('toastMsg');
    txt.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.classList.add('hidden'), 3000);
  }

  // ==================== MOBILE HELPERS ====================
  const mqMobile = window.matchMedia('(max-width: 767px)');
  const mqSheet = window.matchMedia('(max-width: 1023px)');
  function isMobile() { return mqMobile.matches; }
  function isSheetLayout() { return mqSheet.matches; }

  function haptic(ms = 8) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }

  // Overlays (Wrapped tela cheia, card em sheet) integrados ao botão "voltar" do celular
  const openOverlays = [];
  const overlayClosers = {};

  function registerOverlay(name, closeFn) {
    overlayClosers[name] = closeFn;
  }

  function pushOverlay(name) {
    if (openOverlays.includes(name)) return;
    openOverlays.push(name);
    document.body.classList.add('overlay-lock');
    try { history.pushState({ cvOverlay: name }, '', window.location.hash || '#' + activeTab); } catch (e) {}
  }

  function popOverlay(name, fromHistory) {
    const idx = openOverlays.indexOf(name);
    if (idx === -1) return;
    openOverlays.splice(idx, 1);
    if (!openOverlays.length) document.body.classList.remove('overlay-lock');
    if (!fromHistory && history.state && history.state.cvOverlay === name) {
      suppressPop = Math.max(suppressPop, 1);
      try { history.back(); } catch (e) { suppressPop = 0; }
    }
  }

  let suppressPop = 0;
  let afterPopCallback = null;
  window.addEventListener('popstate', () => {
    if (suppressPop > 0) {
      suppressPop--;
      if (suppressPop === 0 && afterPopCallback) {
        const cb = afterPopCallback;
        afterPopCallback = null;
        cb();
      }
      return;
    }
    const top = openOverlays[openOverlays.length - 1];
    if (top && overlayClosers[top]) overlayClosers[top](true);
  });

  // Resultado da entrega do PNG (compartilhar no celular / baixar no computador)
  function handleExportResult(result, label) {
    if (result === 'shared') showToast(`${label} compartilhado! 🚀`);
    else if (result === 'downloaded') showToast(`${label} salvo em PNG!`);
    else if (result === 'pending') { /* o prompt "Imagem pronta" assume */ }
  }

  let pendingShare = null;
  function showShareReady(detail) {
    pendingShare = detail;
    document.getElementById('shareReadyName').textContent = detail.title || 'Toque para enviar';
    document.getElementById('shareReady').classList.remove('hidden');
  }
  function hideShareReady() {
    pendingShare = null;
    document.getElementById('shareReady').classList.add('hidden');
  }

  function applyShareLabels() {
    const native = window.CVExporter && window.CVExporter.shouldUseNativeShare();
    document.body.classList.toggle('can-native-share', Boolean(native));
    if (!native) return;
    document.querySelectorAll('.export-label[data-share-label]').forEach((el) => {
      el.textContent = el.dataset.shareLabel;
    });
    const hint = document.querySelector('.share-copy-hint');
    if (hint) hint.textContent = 'compartilhe direto no WhatsApp ou Stories';
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => showToast(successMsg))
        .catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg);
    } catch (e) {
      showToast('Não foi possível copiar automaticamente.');
    }
    document.body.removeChild(ta);
  }

  function getAllSquad() {
    return (currentSeason && currentSeason.squad) ? currentSeason.squad.map((p) => ({ ...p })) : [];
  }

  function getPlayerMerged(player) {
    return {
      ...player,
      pos: player.pos || '',
      ovr: player.ovr !== null && player.ovr !== undefined && player.ovr !== '' ? Number(player.ovr) : null,
      games: player.games !== null && player.games !== undefined ? String(player.games) : '',
      assists: player.assists !== null && player.assists !== undefined ? String(player.assists) : '',
      photoSrc: player.photo || ''
    };
  }

  // ==================== NAVIGATION ====================
  function switchSeasonSubTab(sub) {
    activeSeasonSub = sub === 'games' ? 'games' : 'summary';
    document.querySelectorAll('[data-season-sub]').forEach((btn) => {
      const on = btn.dataset.seasonSub === activeSeasonSub;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const ovPane = document.getElementById('tab-overview');
    const stPane = document.getElementById('tab-stats');
    if (ovPane) ovPane.classList.toggle('hidden', activeSeasonSub !== 'summary');
    if (stPane) stPane.classList.toggle('hidden', activeSeasonSub !== 'games');
    if (activeTab === 'season') {
      if (activeSeasonSub === 'summary') renderEvolutionChart();
      if (activeSeasonSub === 'games') renderCompChart();
    }
  }

  function switchMoreSubTab(sub) {
    const valid = ['artes', 'wrapped', 'awards'];
    activeMoreSub = valid.includes(sub) ? sub : 'artes';
    document.querySelectorAll('[data-more-sub]').forEach((btn) => {
      const on = btn.dataset.moreSub === activeMoreSub;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const arPane = document.getElementById('artesSubPane');
    const wrPane = document.getElementById('tab-wrapped');
    const awPane = document.getElementById('tab-awards');
    if (arPane) arPane.classList.toggle('hidden', activeMoreSub !== 'artes');
    if (wrPane) wrPane.classList.toggle('hidden', activeMoreSub !== 'wrapped');
    if (awPane) awPane.classList.toggle('hidden', activeMoreSub !== 'awards');

    if (activeMoreSub !== 'wrapped') stopWrappedAutoplay();
    if (activeTab === 'more' && activeMoreSub === 'wrapped') renderWrappedSlide();
    if (activeTab === 'more' && activeMoreSub === 'artes' && typeof window.markSeasonArtesSeen === 'function') {
      window.markSeasonArtesSeen();
    }
  }

  function switchTab(tabName, updateHash = true) {
    // Se houver overlay aberto (Wrapped tela cheia / card), fecha e volta o histórico antes de trocar
    if (openOverlays.length) {
      const n = openOverlays.length;
      [...openOverlays].reverse().forEach((name) => overlayClosers[name] && overlayClosers[name](true));
      suppressPop = 1;
      afterPopCallback = () => switchTab(tabName, updateHash);
      history.go(-n);
      setTimeout(() => {
        if (afterPopCallback) {
          suppressPop = 0;
          const cb = afterPopCallback;
          afterPopCallback = null;
          cb();
        }
      }, 450);
      return;
    }

    let targetSub = null;
    if (LEGACY_TAB_MAP[tabName]) {
      targetSub = LEGACY_TAB_MAP[tabName].sub;
      tabName = LEGACY_TAB_MAP[tabName].tab;
    }
    if (!VALID_TABS.includes(tabName)) tabName = 'agenda';
    activeTab = tabName;

    VALID_TABS.forEach((t) => {
      const el = document.getElementById('tab-' + t);
      if (el) el.classList.toggle('hidden', t !== tabName);
    });

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-current', isActive ? 'page' : 'false');
    });

    if (tabName !== 'more') stopWrappedAutoplay();
    if (tabName === 'season') switchSeasonSubTab(targetSub || activeSeasonSub);
    if (tabName === 'more') switchMoreSubTab(targetSub || activeMoreSub);

    if (updateHash && window.location.hash !== '#' + tabName) {
      history.replaceState(null, '', '#' + tabName);
    }
    window.scrollTo({ top: 0, behavior: isMobile() ? 'auto' : 'smooth' });
  }

  // ==================== SEASON BOOTSTRAP & RENDER ALL ====================
  function updateDataSourceStatus() {
    const badge = document.getElementById('dataSourceBadge');
    const src = currentSeason && currentSeason._dataSource;
    let label = 'Dados oficiais';
    if (src === 'google-sheets') {
      label = 'Dados oficiais • ao vivo';
    } else if (src === 'google-sheets-cache') {
      label = 'Dados oficiais • cache';
    }
    if (badge) badge.textContent = label;
  }

  function populateSeasonSelector() {
    const selectors = [
      document.getElementById('seasonSelector'),
      document.getElementById('squadSeasonSelector')
    ].filter(Boolean);
    if (!selectors.length) return;
    const activeVal = currentSeason ? String(currentSeason.season) : String(seasonsRegistry.defaultSeason);
    const hasMulti = (seasonsRegistry.seasons || []).length > 1;
    const allOpt = hasMulti
      ? `<option value="ALL" ${activeVal === 'ALL' ? 'selected' : ''}>Geral</option>`
      : '';
    const html = allOpt + seasonsRegistry.seasons
      .map((s) => `<option value="${s.year}" ${String(s.year) === activeVal ? 'selected' : ''}>${s.year}</option>`)
      .join('');
    selectors.forEach((sel) => { sel.innerHTML = html; });
  }

  let seasonLoadSeq = 0;

  function applySeasonData(data) {
    currentSeason = data;
    votesState = loadJson(storageKey('votes', currentSeason.season), loadJson('cv2026_awards_votes', { voterName: '', includeBagre: true, picks: {} }));
    tallyState = loadJson(storageKey('tally', currentSeason.season), { rawText: '', result: null });
    ceremonyIdx = 0;
    revealedCats = {};

    recomputeAndRenderAll();
    updateDataSourceStatus();
    populateSeasonSelector();
  }

  async function loadAndRenderSeason(year) {
    const seq = ++seasonLoadSeq;
    let loadedData;
    if (String(year) === 'ALL') {
      loadedData = await Loader.loadAllTimeSeasonData(seasonsRegistry);
    } else {
      const entry = seasonsRegistry.seasons.find((s) => Number(s.year) === Number(year)) || seasonsRegistry.seasons[0];
      loadedData = await Loader.loadSeasonData(entry, seasonsRegistry);
    }
    if (seq !== seasonLoadSeq) return;
    applySeasonData(loadedData);
  }

  function recomputeAndRenderAll() {
    analytics = Loader.computeSeasonAnalytics({
      ...currentSeason,
      squad: getAllSquad()
    });
    activeWrappedEditionId = 'DEFAULT';
    wrappedSlides = buildWrappedSlides(null);
    wrappedIndex = 0;
    renderWrappedEditionsBar();

    // Destroy old charts before re-rendering a new season
    if (evolutionChartInstance) {
      evolutionChartInstance.destroy();
      evolutionChartInstance = null;
    }
    if (compChartInstance) {
      compChartInstance.destroy();
      compChartInstance = null;
    }

    renderSeasonShell();
    if (typeof window.renderAgendaSection === 'function') window.renderAgendaSection();
    renderOverviewTopScorers();
    renderRecordsGrid();
    populateCompFilter();
    renderCompetitionsTable();
    renderMatchesList();
    renderRachoesSection();
    populatePlayerSelect();
    renderScorersFullList();
    renderSpecialCardsShowcase();
    const all = getAllSquad();
    if (all.length) updatePlayerCard(all[0].name);
    renderAwards();

    if (activeTab === 'season' && activeSeasonSub === 'summary') renderEvolutionChart();
    if (activeTab === 'season' && activeSeasonSub === 'games') renderCompChart();
    if (activeTab === 'more' && activeMoreSub === 'wrapped') renderWrappedSlide();
  }

  function renderSeasonShell() {
    const isAll = Boolean(currentSeason.isAllTime);
    const yr = isAll ? currentSeason.seasonRange : currentSeason.season;
    const o = analytics.overall;
    const compsCount = analytics.competitions.length;

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    const setHtml = (id, val) => { const el = document.getElementById(id); if (el) el.innerHTML = val; };
    const setW = (id, pct) => { const el = document.getElementById(id); if (el) el.style.width = `${pct.toFixed(1)}%`; };

    document.title = `${currentSeason.title || `CV ${yr} — Além dos Números`} | Retrospectiva Oficial ${currentSeason.clubName}`;
    setTxt('brandSeasonSub', isAll ? `Histórico ${yr}` : `Central Oficial • ${yr}`);
    setTxt('heroKicker', currentSeason.kicker || `Retrospectiva Oficial • Temporada ${yr}`);
    setHtml('heroHeading', isAll
      ? `CV <span class="accent">Geral (${yr})</span>`
      : `CV ${yr} — <span class="accent">Além dos Números</span>`);
    setTxt('heroLead', currentSeason.heroLead || `${o.j} partidas, ${o.gp} gols e uma identidade nos trilhos.`);

    setTxt('campaignBoxLabel', isAll ? `Campanha Geral ${yr}` : `Campanha ${yr}`);
    setTxt('heroWins', o.v);
    setTxt('heroDraws', o.e);
    setTxt('heroLosses', o.d);
    const wPct = o.j ? (o.v / o.j) * 100 : 0;
    const dPct = o.j ? (o.e / o.j) * 100 : 0;
    const lPct = Math.max(0, 100 - wPct - dPct);
    setW('wdlBarWin', wPct);
    setW('wdlBarDraw', dPct);
    setW('wdlBarLoss', lPct);
    setTxt('heroPointsText', `${o.pts} de ${o.maxPts} pontos disputados`);

    document.getElementById('kpiMatches').textContent = o.j;
    document.getElementById('kpiMatchesNote').textContent = isAll
      ? `Em ${compsCount} temporadas oficiais`
      : `Em ${compsCount} frentes diferentes`;
    document.getElementById('kpiAprov').textContent = `${fmtDec(o.aprov)}%`;
    document.getElementById('kpiAprovNote').textContent = isAll
      ? `${fmtDec(analytics.secondHalf.aprov)}% na 2ª metade da história`
      : `${fmtDec(analytics.secondHalf.aprov)}% na 2ª metade do ano`;
    document.getElementById('kpiGoals').textContent = o.gp;
    document.getElementById('kpiGoalsNote').textContent = `Média de ${fmtDec(o.avgGF, 2)} por partida`;
    document.getElementById('kpiGoalDiff').textContent = o.sg >= 0 ? `+${o.sg}` : String(o.sg);
    document.getElementById('kpiGoalDiffNote').textContent = `${o.gc} sofridos • ${o.cleanSheets} jogos sem vazar`;

    document.getElementById('evolutionTitle').textContent = isAll
      ? `Evolução Histórica (Jogos #1 a #${o.j})`
      : `Evolução na Temporada (Jogos #1 a #${o.j})`;
    document.getElementById('half1Badge').innerHTML = `1ª metade: <strong style="color:var(--text-primary)">${fmtDec(analytics.firstHalf.aprov)}%</strong>`;
    document.getElementById('half2Badge').textContent = `2ª metade: ${fmtDec(analytics.secondHalf.aprov)}%`;

    document.getElementById('duoNames').textContent = `Dupla ${analytics.topDuo.names}`;
    document.getElementById('duoStats').textContent = `${analytics.topDuo.goals} gols (${fmtDec(analytics.topDuo.pct)}% do time)`;

    document.getElementById('wrappedHeading').textContent = isAll ? `CV Wrapped Histórico (${yr})` : `CV Wrapped ${yr}`;
    const coverTitle = document.getElementById('wrappedCoverTitle');
    if (coverTitle) coverTitle.innerHTML = isAll ? `CV Histórico <span class="accent">${yr}</span>` : `CV Wrapped <span class="accent">${yr}</span>`;
    document.getElementById('squadHeading').textContent = isAll ? `Artilharia Global (${yr})` : `Artilharia & Elenco ${yr}`;
    const ownG = currentSeason.ownGoals || 0;
    document.getElementById('squadSubtitle').textContent = `${analytics.scorers.length} goleadores confirmados${ownG ? ` (+ ${ownG} gols contra)` : ''} — toque em um jogador para ver o card oficial`;
    document.getElementById('cardFooterLine').textContent = isAll ? `Histórico ${yr} • ${currentSeason.clubName}` : `Temporada ${yr} • ${currentSeason.clubName}`;
    document.getElementById('awardsHeading').textContent = `${currentSeason.clubName} Awards ${yr}`;

    if (analytics.bestComp) {
      const bc = analytics.bestComp;
      const invTag = bc.d === 0 ? 'Invicto ' : '';
      document.getElementById('bestCompBadge').textContent = `${bc.comp}: ${invTag}(${fmtDec(bc.aprov)}%)`;
    }

    document.getElementById('footerBrandText').innerHTML = `<strong style="color:var(--text-primary)">${currentSeason.clubName}</strong> • Central Histórica • ${isAll ? `Geral ${yr}` : `Temporada ${yr}`}`;
    document.getElementById('footerStatsLine').textContent = `${o.j} jogos • ${o.v}V ${o.e}E ${o.d}D • ${o.gp} GP • ${o.gc} GC • ${o.sg >= 0 ? '+' + o.sg : o.sg} SG`;
  }

  // ==================== TAB 1: OVERVIEW ====================
  function renderOverviewTopScorers() {
    const container = document.getElementById('overviewTopScorers');
    const top5 = analytics.scorers.slice(0, 5);
    const maxG = top5[0]?.goals || 1;
    container.innerHTML = top5.map((s, idx) => {
      const pct = analytics.totalGoals ? fmtDec((s.goals / analytics.totalGoals) * 100) : '0,0';
      const barW = Math.round((s.goals / maxG) * 100);
      return `
        <div>
          <div class="scorer-row-top">
            <div class="scorer-name-wrap">
              <span class="rank-chip ${idx === 0 ? 'top' : ''}">${idx + 1}</span>
              <strong>${s.name}</strong>
            </div>
            <span class="tabular-nums" style="font-weight:800; color:${idx === 0 ? 'var(--cv-lime)' : 'var(--text-primary)'}">
              ${s.goals} <span style="font-size:11px; font-weight:500; color:var(--text-muted)">(${pct}%)</span>
            </span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${idx === 0 ? 'lead' : ''}" style="width:${barW}%"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderRecordsGrid() {
    const unb = analytics.streaks.unbeaten;
    const wins = analytics.streaks.wins;
    const o = analytics.overall;
    const bw = analytics.biggestWins;
    const fav = analytics.perfectOpponents;
    const nextYr = Number(currentSeason.season) + 1;

    const bigWinHeadline = bw.length >= 2 && bw[0].gf === bw[1].gf && bw[0].ga === bw[1].ga
      ? `${bw[0].gf} x ${bw[0].ga} (duas vezes)`
      : (bw[0] ? `${bw[0].gf} x ${bw[0].ga}` : '—');
    const bigWinDesc = bw.length
      ? `Destaques: ${bw.map((m) => `${m.gf} x ${m.ga} ${m.opp} (${m.comp})`).join(', ')}.`
      : 'Sem goleadas registradas.';

    const favHeadline = fav[0] ? `${fav[0].opp} (${fav[0].v}V)` : 'Invicto';
    const favDesc = fav.length
      ? `100% contra ${fav.map((f) => `${f.opp} (${f.j}J, ${f.gp}x${f.gc})`).join(', ')}.`
      : 'Nenhum adversário com 2+ derrotas em 100%.';

    const records = [
      {
        label: 'Maior Invencibilidade',
        val: `${unb.len} jogos seguidos`,
        desc: unb.start ? `Do jogo #${unb.start.id} (${unb.start.gf}x${unb.start.ga} ${unb.start.opp}) ao #${unb.end.id} (${unb.end.gf}x${unb.end.ga} ${unb.end.opp}) sem saber o que é perder.` : ''
      },
      {
        label: 'Embalados nos Trilhos',
        val: `${wins.len} vitórias seguidas`,
        desc: wins.start ? `Sequência arrasadora entre os jogos #${wins.start.id} e #${wins.end.id}, com ${wins.gf} gols marcados e só ${wins.ga} sofridos.` : ''
      },
      {
        label: 'Ataque Imparável',
        val: `${analytics.streaks.closingScoring} jogos marcando`,
        desc: `O time fechou a temporada balançando a rede em todas as últimas ${analytics.streaks.closingScoring} partidas (#${analytics.streaks.closingStartId} a #${o.j}).`
      },
      {
        label: 'Maiores Goleadas',
        val: bigWinHeadline,
        desc: bigWinDesc
      },
      {
        label: 'Freguesia Oficial',
        val: favHeadline,
        desc: favDesc
      },
      {
        label: `Meta pra ${nextYr} (Resenha)`,
        resenha: true,
        val: o.penTotal > 0 ? 'Treinar Pênaltis' : 'Manter o Ritmo',
        desc: o.penTotal > 0
          ? `${o.penWins} vitória${o.penWins === 1 ? '' : 's'} e ${o.penLosses} derrota${o.penLosses === 1 ? '' : 's'} na marca da cal em ${o.penTotal} disputas na temporada.`
          : 'Nenhuma disputa de pênaltis registrada nesta temporada.'
      }
    ];

    document.getElementById('recordsGrid').innerHTML = records.map((r) => `
      <article class="record-card">
        <div class="record-label ${r.resenha ? 'resenha' : ''}">${r.label}</div>
        <div class="record-value">${r.val}</div>
        <p class="record-desc">${r.desc}</p>
      </article>
    `).join('');
  }

  function renderEvolutionChart() {
    const ctx = document.getElementById('evolutionChart');
    if (!ctx || typeof Chart === 'undefined') return;
    if (evolutionChartInstance) {
      evolutionChartInstance.resize();
      return;
    }

    let cumPts = 0;
    const labels = [];
    const cumAprov = [];
    currentSeason.matches.forEach((m, i) => {
      const r = Loader.matchResult(m);
      cumPts += r === 'V' ? 3 : r === 'E' ? 1 : 0;
      labels.push('#' + m.id);
      cumAprov.push(Number(((cumPts / ((i + 1) * 3)) * 100).toFixed(1)));
    });

    evolutionChartInstance = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Aproveitamento acumulado (%)',
          data: cumAprov,
          borderColor: '#B2D933',
          backgroundColor: 'rgba(178, 217, 51, 0.14)',
          borderWidth: 2.5,
          fill: true,
          tension: 0.3,
          pointRadius: 2.5,
          pointHoverRadius: 6,
          pointBackgroundColor: '#C8F048',
          pointBorderColor: '#080A09'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#101512',
            borderColor: 'rgba(178, 217, 51, 0.35)',
            borderWidth: 1,
            titleColor: '#B2D933',
            bodyColor: '#F2F5F3',
            callbacks: {
              title: (items) => {
                const m = currentSeason.matches[items[0].dataIndex];
                return `Jogo #${m.id} (${m.comp}): CV ${m.gf} x ${m.ga} ${m.opp}`;
              },
              label: (item) => ` Aproveitamento acumulado: ${String(item.formattedValue).replace('.', ',')}%`
            }
          }
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: { color: '#6C7D72', font: { size: 11 }, maxTicksLimit: 12 }
          },
          y: {
            min: 30,
            max: 100,
            grid: { color: 'rgba(255,255,255,0.06)' },
            ticks: { color: '#9AABA0', font: { size: 11 }, callback: (v) => v + '%' }
          }
        }
      }
    });
  }

  // ==================== TAB 2: CV WRAPPED (DINÂMICO POR TEMPORADA + EDIÇÕES EXTRAS) ====================
  let activeWrappedEditionId = 'DEFAULT';

  function getActiveWrappedEdition() {
    if (!currentSeason || !Array.isArray(currentSeason.wrappeds) || activeWrappedEditionId === 'DEFAULT') return null;
    return currentSeason.wrappeds.find((w) => String(w.id) === String(activeWrappedEditionId)) || null;
  }

  function renderWrappedEditionsBar() {
    const bar = document.getElementById('wrappedEditionsBar');
    if (!bar) return;
    const list = (currentSeason && Array.isArray(currentSeason.wrappeds)) ? currentSeason.wrappeds : [];
    if (!list.length) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }
    const yrLabel = currentSeason.isAllTime ? (currentSeason.seasonRange || 'Geral') : currentSeason.season;
    bar.classList.remove('hidden');
    bar.innerHTML = [
      `<button type="button" class="filter-pill ${activeWrappedEditionId === 'DEFAULT' ? 'active' : ''}" data-wr-edition="DEFAULT">🎬 ${yrLabel} Completo</button>`,
      ...list.map((w) => `<button type="button" class="filter-pill ${String(activeWrappedEditionId) === String(w.id) ? 'active' : ''}" data-wr-edition="${String(w.id).replace(/"/g, '&quot;')}">✨ ${String(w.title || '').replace(/</g, '&lt;')}</button>`)
    ].join('');

    bar.querySelectorAll('[data-wr-edition]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeWrappedEditionId = btn.dataset.wrEdition;
        wrappedSlides = buildWrappedSlides(getActiveWrappedEdition());
        wrappedIndex = 0;
        renderWrappedEditionsBar();
        const ed = getActiveWrappedEdition();
        const titleTxt = ed ? ed.title : `CV Wrapped ${yrLabel}`;
        const coverTitle = document.getElementById('wrappedCoverTitle');
        const heading = document.getElementById('wrappedHeading');
        if (coverTitle) coverTitle.innerHTML = ed ? `${ed.title} <span class="accent">${ed.badge || ''}</span>` : `CV Wrapped <span class="accent">${yrLabel}</span>`;
        if (heading) heading.textContent = titleTxt;
        renderWrappedSlide();
      });
    });
  }

  function buildWrappedSlides(edition) {
    const yr = currentSeason.season;
    const nextYr = Number(yr) + 1;
    let a = analytics;
    if (edition) {
      let scopedMatches = (currentSeason.matches || []).slice();
      if (edition.scopeType === 'comp' && edition.scopeValue) {
        scopedMatches = scopedMatches.filter((m) => String(m.comp || '').toLowerCase() === String(edition.scopeValue).toLowerCase());
      } else if (edition.scopeType === 'range' && edition.scopeValue) {
        const parts = String(edition.scopeValue).split('-').map(Number);
        const startId = parts[0] || 1;
        const endId = parts[1] || 9999;
        scopedMatches = scopedMatches.filter((m) => Number(m.id) >= startId && Number(m.id) <= endId);
      }
      if (scopedMatches.length) {
        a = Loader.computeSeasonAnalytics({
          ...currentSeason,
          matches: scopedMatches,
          squad: getAllSquad()
        });
      }
    }
    const o = a.overall;
    const s1 = a.scorers[0] || { name: '—', goals: 0 };
    const s2 = a.scorers[1] || { name: '—', goals: 0 };
    const s3 = a.scorers[2] || { name: '—', goals: 0 };
    const s1Pct = a.totalGoals ? fmtDec((s1.goals / a.totalGoals) * 100) : '0,0';
    const s2Pct = a.totalGoals ? fmtDec((s2.goals / a.totalGoals) * 100) : '0,0';
    const s3Pct = a.totalGoals ? fmtDec((s3.goals / a.totalGoals) * 100) : '0,0';
    const bw = a.biggestWins;
    const fav = a.perfectOpponents;
    const h1 = a.firstHalf;
    const h2 = a.secondHalf;
    const bc = a.bestComp;
    const crest = currentSeason.crestPath || 'assets/escudo-cv.png';
    const openKicker = edition ? `${currentSeason.clubName} • ${edition.badge || yr}` : `${currentSeason.clubName} • ${yr}`;
    const openTitleHtml = edition
      ? `${String(edition.title).replace(/</g, '&lt;')}<br><span style="color:var(--cv-lime)">${o.j} jogos.</span>`
      : `Uma temporada.<br><span style="color:var(--cv-lime)">${o.j} histórias.</span>`;
    const openCaption = (edition && edition.highlight)
      ? edition.highlight
      : 'Deslize para o lado ou toque nas bordas para explorar o ano do CV.';

    return [
      {
        tag: edition ? (edition.badge || 'ESPECIAL') : 'ABERTURA',
        bg: 'radial-gradient(circle at 50% 20%, rgba(178,217,51,0.22), #090c0a 72%)',
        exportMeta: {
          showCrest: true,
          kicker: openKicker,
          bigValue: `${o.j} JOGOS`,
          headline: edition ? edition.title : `Uma temporada. ${o.j} histórias.`,
          caption: (edition && edition.highlight) ? edition.highlight : 'O resumo oficial do ano dentro e fora das quatro linhas.',
          rows: []
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <img src="${crest}" alt="Escudo ${currentSeason.clubName}" style="width:112px;height:112px;margin:0 auto;object-fit:contain;" />
            <div class="wrapped-kicker">${openKicker}</div>
            <h3 class="wrapped-title">${openTitleHtml}</h3>
            <p class="section-subtitle" style="max-width:300px;margin:0 auto;">${String(openCaption).replace(/</g, '&lt;')}</p>
          </div>
        `
      },
      {
        tag: 'RAIO-X',
        bg: 'radial-gradient(circle at 80% 25%, rgba(178,217,51,0.2), #090c0a 70%)',
        exportMeta: {
          showCrest: false,
          kicker: 'Aproveitamento Geral',
          bigValue: `${fmtDec(o.aprov)}%`,
          headline: `${o.pts} de ${o.maxPts} pontos disputados`,
          caption: `Em ${Math.round(o.pctPointed)}% das partidas o ${currentSeason.clubName} saiu de campo pontuando.`,
          rows: [
            { left: 'Vitórias', right: `${o.v} (${fmtDec((o.v / o.j) * 100)}%)`, accent: true },
            { left: 'Empates', right: `${o.e} (${fmtDec((o.e / o.j) * 100)}%)`, accent: false },
            { left: 'Derrotas', right: `${o.d} (${fmtDec((o.d / o.j) * 100)}%)`, accent: false }
          ]
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <div class="wrapped-kicker">Aproveitamento Geral</div>
            <div class="wrapped-hero-num tabular-nums" style="color:var(--cv-lime)">${fmtDec(o.aprov)}%</div>
            <div style="font-size:14px;font-weight:700;">${o.pts} de ${o.maxPts} pontos possíveis</div>
            <div class="wrapped-grid-3">
              <div class="wrapped-tile"><div class="tri-num win">${o.v}</div><div class="tri-cap">Vitórias</div></div>
              <div class="wrapped-tile"><div class="tri-num draw">${o.e}</div><div class="tri-cap">Empates</div></div>
              <div class="wrapped-tile"><div class="tri-num loss">${o.d}</div><div class="tri-cap">Derrotas</div></div>
            </div>
            <p class="section-subtitle">Em ${Math.round(o.pctPointed)}% das partidas o CV saiu de campo pontuando.</p>
          </div>
        `
      },
      {
        tag: 'PODER OFENSIVO',
        bg: 'radial-gradient(circle at 20% 25%, rgba(200,240,72,0.22), #090c0a 70%)',
        exportMeta: {
          showCrest: false,
          kicker: 'Bola na Rede',
          bigValue: `${o.gp} GOLS`,
          headline: `Média de ${fmtDec(o.avgGF, 2)} gols por jogo`,
          caption: `O time marcou em ${o.scoredMatches} dos ${o.j} jogos e fechou com ${analytics.streaks.closingScoring} partidas seguidas balançando a rede.`,
          rows: [
            { left: 'Jogos marcando gol', right: `${o.scoredMatches} de ${o.j}`, accent: true },
            { left: 'Sequência final marcando', right: `${analytics.streaks.closingScoring} jogos`, accent: false }
          ]
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <div class="wrapped-kicker">Bola na Rede</div>
            <div class="wrapped-hero-num tabular-nums">${o.gp}</div>
            <div class="wrapped-title" style="color:var(--cv-lime);font-size:22px;text-transform:uppercase;">Gols Marcados</div>
            <div class="wrapped-tile highlight" style="display:inline-block;margin:0 auto;padding:8px 16px;">
              Média de <strong style="color:var(--cv-lime)">${fmtDec(o.avgGF, 2)} gols</strong> por partida
            </div>
            <p class="section-subtitle">O time marcou em ${o.scoredMatches} dos ${o.j} jogos e fechou o ano com <strong style="color:var(--text-primary)">${analytics.streaks.closingScoring} partidas seguidas</strong> balançando a rede.</p>
          </div>
        `
      },
      {
        tag: 'ARTILHARIA',
        bg: 'radial-gradient(circle at 50% 80%, rgba(178,217,51,0.22), #090c0a 70%)',
        exportMeta: {
          showCrest: false,
          kicker: `Chuteira de Ouro ${yr}`,
          bigValue: s1.name.toUpperCase(),
          headline: `${s1.goals} gols (${s1Pct}% do time)`,
          caption: `Ao todo, ${analytics.scorers.length} jogadores diferentes deixaram sua marca em ${yr}.`,
          rows: [
            { left: `2º lugar — ${s2.name}`, right: `${s2.goals} gols (${s2Pct}%)`, accent: false },
            { left: `3º lugar — ${s3.name}`, right: `${s3.goals} gols (${s3Pct}%)`, accent: false },
            { left: `Dupla ${analytics.topDuo.names}`, right: `${analytics.topDuo.goals} gols (${fmtDec(analytics.topDuo.pct)}%)`, accent: true }
          ]
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <div class="wrapped-kicker">Chuteira de Ouro ${yr}</div>
            <div class="wrapped-hero-num">${s1.name.toUpperCase()}</div>
            <div style="font-family:var(--font-display);font-size:28px;font-weight:700;color:var(--cv-lime);">${s1.goals} gols <span style="font-size:14px;color:var(--text-secondary)">(${s1Pct}%)</span></div>
            <div class="wrapped-list-item"><span>2º — ${s2.name}</span><strong>${s2.goals} gols (${s2Pct}%)</strong></div>
            <div class="wrapped-list-item"><span>3º — ${s3.name}</span><strong>${s3.goals} gols (${s3Pct}%)</strong></div>
            <div class="wrapped-list-item accent"><strong style="color:var(--cv-lime)">Dupla ${analytics.topDuo.names}</strong><strong style="color:var(--cv-lime)">${analytics.topDuo.goals} gols (${fmtDec(analytics.topDuo.pct)}%)</strong></div>
          </div>
        `
      },
      {
        tag: 'ATROPELOS',
        bg: 'radial-gradient(circle at 80% 75%, rgba(178,217,51,0.2), #090c0a 72%)',
        exportMeta: {
          showCrest: false,
          kicker: 'Maiores Goleadas',
          bigValue: bw[0] ? `${bw[0].gf} x ${bw[0].ga}` : '—',
          headline: 'Quando o trem passou por cima',
          caption: 'As maiores vitórias do Código Verde na temporada.',
          rows: bw.map((m, i) => ({
            left: `${m.comp} #${m.id} — CV x ${m.opp}`,
            right: `${m.gf} x ${m.ga}`,
            accent: i < 2
          }))
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <div class="wrapped-kicker">Maiores Goleadas</div>
            <h3 class="wrapped-title">Quando o trem passou por cima</h3>
            ${bw.map((m, i) => `
              <div class="wrapped-list-item ${i < 2 ? 'accent' : ''}">
                <div><div style="font-size:11px;color:${i < 2 ? 'var(--cv-lime)' : 'var(--text-secondary)'};font-weight:700">${m.comp} • Jogo #${m.id}</div><strong>CV x ${m.opp}</strong></div>
                <strong style="font-family:var(--font-display);font-size:24px;color:${i < 2 ? 'var(--cv-lime)' : 'var(--text-primary)'}">${m.gf} x ${m.ga}</strong>
              </div>
            `).join('')}
          </div>
        `
      },
      {
        tag: 'RESENHA',
        bg: 'radial-gradient(circle at 20% 80%, rgba(178,217,51,0.22), #090c0a 70%)',
        exportMeta: {
          showCrest: false,
          kicker: `Freguesia Oficial ${yr}`,
          bigValue: '100%',
          headline: 'Zero piedade contra os fregueses',
          caption: 'Adversários enfrentados mais de uma vez com 100% de vitórias do Código Verde.',
          rows: fav.map((f) => ({
            left: `${f.opp} (${f.j}J • ${f.v}V)`,
            right: `${f.gp} GP • ${f.gc} GC`,
            accent: true
          }))
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <div class="wrapped-kicker">Freguesia Oficial ${yr}</div>
            <h3 class="wrapped-title">100% de aproveitamento</h3>
            ${fav.map((f) => `
              <div class="wrapped-list-item">
                <div><strong>${f.opp}</strong><div class="section-subtitle">${f.j} jogos • ${f.v} vitórias</div></div>
                <div style="text-align:right"><strong style="color:var(--cv-lime)">${f.gp} GP • ${f.gc} GC</strong><div style="font-size:11px;color:var(--text-muted)">Saldo +${f.sg}</div></div>
              </div>
            `).join('')}
          </div>
        `
      },
      {
        tag: 'EVOLUÇÃO',
        bg: 'radial-gradient(circle at 50% 20%, rgba(178,217,51,0.22), #090c0a 70%)',
        exportMeta: {
          showCrest: false,
          kicker: 'Virada de Chave',
          bigValue: `${fmtDec(h2.aprov)}%`,
          headline: 'O time voou na 2ª metade',
          caption: `${analytics.streaks.unbeaten.len} jogos invictos seguidos${bc ? ` e destaque em ${bc.comp} (${fmtDec(bc.aprov)}%)` : ''}.`,
          rows: [
            { left: `1ª metade (#${h1.startId} a #${h1.endId})`, right: `${fmtDec(h1.aprov)}% (${h1.v}V ${h1.e}E ${h1.d}D)`, accent: false },
            { left: `2ª metade (#${h2.startId} a #${h2.endId})`, right: `${fmtDec(h2.aprov)}% (${h2.v}V ${h2.e}E ${h2.d}D)`, accent: true }
          ]
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <div class="wrapped-kicker">Virada de Chave</div>
            <h3 class="wrapped-title">O time voou na 2ª metade</h3>
            <div class="wrapped-grid-2">
              <div class="wrapped-tile">
                <div style="font-size:11px;color:var(--text-muted);font-weight:700;text-transform:uppercase;">Jogos #${h1.startId} a #${h1.endId}</div>
                <div class="tri-num" style="margin-top:6px;">${fmtDec(h1.aprov)}%</div>
                <div class="section-subtitle">${h1.v}V • ${h1.e}E • ${h1.d}D</div>
              </div>
              <div class="wrapped-tile highlight">
                <div style="font-size:11px;color:var(--cv-lime);font-weight:700;text-transform:uppercase;">Jogos #${h2.startId} a #${h2.endId}</div>
                <div class="tri-num win" style="margin-top:6px;">${fmtDec(h2.aprov)}%</div>
                <div style="font-size:12px;margin-top:3px;">${h2.v}V • ${h2.e}E • ${h2.d}D</div>
              </div>
            </div>
            <div class="wrapped-tile" style="font-size:12px;color:var(--text-secondary);">
              Destaque: <strong style="color:var(--text-primary)">${analytics.streaks.unbeaten.len} jogos invictos</strong>${bc ? ` e campanha ${bc.d === 0 ? 'invicta ' : ''}no <strong style="color:var(--cv-lime)">${bc.comp} (${fmtDec(bc.aprov)}%)</strong>` : ''}.
            </div>
          </div>
        `
      },
      {
        tag: 'DEFESA & DRAMA',
        bg: 'radial-gradient(circle at 50% 50%, rgba(229,184,75,0.14), #090c0a 72%)',
        exportMeta: {
          showCrest: false,
          kicker: 'Muralha & Pênaltis',
          bigValue: `${o.cleanSheets} JOGOS`,
          headline: 'Sem sofrer gol na temporada',
          caption: `Saldo ${o.sg >= 0 ? '+' + o.sg : o.sg} e defesa firme. Recado oficial: treino de pênaltis liberado em ${nextYr}.`,
          rows: [
            { left: 'Jogos sem vazar (clean sheets)', right: `${o.cleanSheets} (${fmtDec((o.cleanSheets / o.j) * 100)}%)`, accent: true },
            { left: 'Disputas de pênaltis', right: `${o.penWins}V / ${o.penLosses}D (${o.penTotal} disputas)`, accent: false }
          ]
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <div class="wrapped-kicker">Muralha &amp; Pênaltis</div>
            <div class="wrapped-grid-2">
              <div class="wrapped-tile">
                <div class="tri-num win" style="font-size:36px;">${o.cleanSheets}</div>
                <div style="font-size:12px;font-weight:700;margin-top:6px;">Jogos sem vazar</div>
                <div style="font-size:11px;color:var(--text-muted)">${fmtDec((o.cleanSheets / o.j) * 100)}% das partidas</div>
              </div>
              <div class="wrapped-tile" style="border-color:rgba(229,184,75,0.4);">
                <div class="tri-num draw" style="font-size:32px;">${o.penWins}V / ${o.penLosses}D</div>
                <div style="font-size:12px;font-weight:700;margin-top:6px;">Nos Pênaltis</div>
                <div style="font-size:11px;color:var(--text-muted)">${o.penTotal} disputas no ano</div>
              </div>
            </div>
            <p class="section-subtitle">Defesa firme (${o.sg >= 0 ? '+' + o.sg : o.sg} de saldo!), mas fica o recado oficial: <strong style="color:var(--status-draw)">treino de pênaltis liberado em ${nextYr}</strong>.</p>
          </div>
        `
      },
      {
        tag: `ATÉ ${nextYr}`,
        bg: 'radial-gradient(circle at 50% 30%, rgba(178,217,51,0.26), #080a09 74%)',
        exportMeta: {
          showCrest: true,
          kicker: `${currentSeason.clubName} • Temporada ${yr}`,
          bigValue: `ATÉ ${nextYr}`,
          headline: `${yr} entrou pra história.`,
          caption: `Obrigado a cada jogador que honrou o manto do ${currentSeason.clubName} nos ${o.j} jogos do ano.`,
          rows: []
        },
        html: () => `
          <div class="wrapped-stack wrapped-anim">
            <img src="${crest}" alt="Escudo CV" style="width:96px;height:96px;margin:0 auto;object-fit:contain;" />
            <h3 class="wrapped-title">${yr} entrou<br><span style="color:var(--cv-lime)">pra história.</span></h3>
            <p class="section-subtitle">Escolha os melhores no CV Awards ou baixe este story para postar no grupo!</p>
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">
              <button type="button" id="wrappedGoAwardsBtn" class="btn btn-primary">Ir para o CV Awards ${yr}</button>
              <button type="button" id="wrappedCopyBtn" class="btn btn-secondary">Copiar Resumo pro WhatsApp</button>
            </div>
          </div>
        `
      }
    ];
  }

  // Duração de cada story no autoplay (ms)
  const STORY_MS = 5500;
  let wrappedAutoplay = false;
  let wrappedPaused = false;
  let wrappedImmersive = false;
  let suppressTapUntil = 0;

  function renderWrappedSlide() {
    if (!wrappedSlides.length) return;
    if (wrappedIndex >= wrappedSlides.length) wrappedIndex = 0;
    const slide = wrappedSlides[wrappedIndex];
    const stage = document.getElementById('wrappedStage');
    const frame = document.getElementById('wrappedSlideContent');
    const bars = document.getElementById('wrappedProgressBars');
    const num = document.getElementById('wrappedSlideNum');
    const total = document.getElementById('wrappedSlideTotal');
    const tag = document.getElementById('wrappedTag');

    stage.style.background = slide.bg;
    num.textContent = String(wrappedIndex + 1).padStart(2, '0');
    if (total) total.textContent = String(wrappedSlides.length).padStart(2, '0');
    tag.textContent = slide.tag;

    bars.innerHTML = wrappedSlides.map((_, i) => {
      const doneClass = i < wrappedIndex || (i === wrappedIndex && !wrappedAutoplay) ? 'done' : '';
      const activeClass = i === wrappedIndex && wrappedAutoplay ? 'autoplay-active' : '';
      return `
        <button type="button" data-slide="${i}" class="story-bar-btn" aria-label="Ir para slide ${i + 1}">
          <div class="story-bar-fill ${doneClass} ${activeClass}" style="--story-ms:${STORY_MS}ms"></div>
        </button>
      `;
    }).join('');

    if (wrappedAutoplay) {
      const currentBar = bars.querySelectorAll('.story-bar-fill')[wrappedIndex];
      if (currentBar) currentBar.addEventListener('animationend', onStoryBarEnd, { once: true });
    }

    bars.querySelectorAll('.story-bar-btn').forEach((b) => {
      b.addEventListener('click', () => {
        wrappedIndex = Number(b.dataset.slide);
        renderWrappedSlide();
      });
    });

    frame.innerHTML = slide.html();

    const prevBtn = document.getElementById('wrappedPrevBtn');
    const nextBtn = document.getElementById('wrappedNextBtn');
    prevBtn.disabled = wrappedIndex === 0;
    prevBtn.style.opacity = wrappedIndex === 0 ? '0.45' : '1';
    nextBtn.textContent = wrappedIndex === wrappedSlides.length - 1 ? 'Recomeçar' : 'Próximo';

    const goAwards = document.getElementById('wrappedGoAwardsBtn');
    if (goAwards) goAwards.addEventListener('click', () => switchTab('awards'));
    const copyBtn = document.getElementById('wrappedCopyBtn');
    if (copyBtn) copyBtn.addEventListener('click', shareWhatsAppSummary);

    stage.classList.toggle('paused', wrappedAutoplay && wrappedPaused);
    updateWrappedControlsUI();

    if (wrappedIndex === wrappedSlides.length - 1 && typeof confetti === 'function') {
      confetti({ particleCount: 45, spread: 60, origin: { y: 0.7 }, colors: ['#B2D933', '#C8F048', '#FFFFFF'], zIndex: 120 });
    }
  }

  function onStoryBarEnd() {
    if (!wrappedAutoplay) return;
    if (wrappedIndex < wrappedSlides.length - 1) {
      wrappedIndex++;
      renderWrappedSlide();
    } else {
      stopWrappedAutoplay();
    }
  }

  function updateWrappedControlsUI() {
    const lbl = document.getElementById('wrappedAutoplayLabel');
    if (lbl) lbl.textContent = wrappedAutoplay ? 'Pausar' : 'Autoplay';
    const pauseBtn = document.getElementById('storyPauseBtn');
    if (pauseBtn) {
      const playing = wrappedAutoplay && !wrappedPaused;
      pauseBtn.innerHTML = playing
        ? '<svg class="icon-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
        : '<svg class="icon-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"/></svg>';
      pauseBtn.setAttribute('aria-label', playing ? 'Pausar' : 'Reproduzir');
    }
  }

  function nextWrapped() {
    if (wrappedImmersive && wrappedIndex === wrappedSlides.length - 1) {
      closeWrappedImmersive();
      return;
    }
    wrappedIndex = (wrappedIndex + 1) % wrappedSlides.length;
    wrappedPaused = false;
    renderWrappedSlide();
  }

  function prevWrapped() {
    if (wrappedIndex > 0) {
      wrappedIndex--;
      wrappedPaused = false;
      renderWrappedSlide();
    }
  }

  function startWrappedAutoplay() {
    if (wrappedIndex === wrappedSlides.length - 1) wrappedIndex = 0;
    wrappedAutoplay = true;
    wrappedPaused = false;
    renderWrappedSlide();
  }

  function toggleWrappedAutoplay() {
    if (wrappedAutoplay) stopWrappedAutoplay();
    else startWrappedAutoplay();
  }

  function stopWrappedAutoplay() {
    wrappedAutoplay = false;
    wrappedPaused = false;
    const stage = document.getElementById('wrappedStage');
    if (stage) stage.classList.remove('paused');
    document.querySelectorAll('#wrappedProgressBars .story-bar-fill.autoplay-active').forEach((el) => {
      el.classList.remove('autoplay-active');
      el.classList.add('done');
    });
    updateWrappedControlsUI();
  }

  function setWrappedPaused(paused) {
    if (!wrappedAutoplay) return;
    wrappedPaused = paused;
    document.getElementById('wrappedStage').classList.toggle('paused', paused);
    updateWrappedControlsUI();
  }

  // ---------- Wrapped em tela cheia (celular) ----------
  function openWrappedImmersive() {
    if (wrappedImmersive || !wrappedSlides.length) return;
    wrappedImmersive = true;
    document.body.classList.add('wrapped-immersive');
    pushOverlay('wrapped');
    if (wrappedIndex === wrappedSlides.length - 1) wrappedIndex = 0;
    wrappedAutoplay = true;
    wrappedPaused = false;
    renderWrappedSlide();
  }

  function closeWrappedImmersive(fromHistory) {
    if (!wrappedImmersive) return;
    wrappedImmersive = false;
    document.body.classList.remove('wrapped-immersive');
    const stage = document.getElementById('wrappedStage');
    if (stage) stage.style.transform = '';
    stopWrappedAutoplay();
    popOverlay('wrapped', fromHistory === true);
  }

  async function exportCurrentStory() {
    const wasPlaying = wrappedAutoplay && !wrappedPaused;
    if (wasPlaying) setWrappedPaused(true);
    try {
      const res = await window.CVExporter.exportWrappedSlidePng(wrappedIndex, wrappedSlides[wrappedIndex], currentSeason.crestPath);
      handleExportResult(res, `Story #${String(wrappedIndex + 1).padStart(2, '0')}`);
    } catch (e) {
      showToast('Erro ao gerar PNG do Story.');
    }
    if (wasPlaying) setWrappedPaused(false);
  }

  function bindWrappedGestures() {
    const stage = document.getElementById('wrappedStage');
    let sx = 0;
    let sy = 0;
    let holdTimer = null;
    let held = false;
    let dragging = false;

    const resetDrag = () => {
      dragging = false;
      stage.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      stage.style.transform = '';
    };

    stage.addEventListener('touchstart', (e) => {
      if (!e.touches.length) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      held = false;
      clearTimeout(holdTimer);
      if (e.target.closest('.story-icon-btns, .story-body button, .story-body a, .story-progress')) return;
      holdTimer = setTimeout(() => {
        held = true;
        if (wrappedAutoplay && !wrappedPaused) setWrappedPaused(true);
      }, 230);
    }, { passive: true });

    stage.addEventListener('touchmove', (e) => {
      if (!e.touches.length) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) clearTimeout(holdTimer);
      if (wrappedImmersive && dy > 12 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        dragging = true;
        stage.style.transition = 'none';
        stage.style.transform = `translateY(${dy * 0.55}px) scale(${1 - Math.min(dy, 320) / 2400})`;
      }
    }, { passive: true });

    stage.addEventListener('touchend', (e) => {
      clearTimeout(holdTimer);
      if (!e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;

      if (dragging) {
        suppressTapUntil = Date.now() + 400;
        resetDrag();
        if (dy > 110) closeWrappedImmersive();
        return;
      }
      if (held) {
        held = false;
        suppressTapUntil = Date.now() + 400;
        if (wrappedAutoplay && wrappedPaused) setWrappedPaused(false);
        return;
      }
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        suppressTapUntil = Date.now() + 400;
        if (dx < 0) nextWrapped();
        else prevWrapped();
      }
    }, { passive: true });

    stage.addEventListener('touchcancel', () => {
      clearTimeout(holdTimer);
      if (held && wrappedAutoplay) setWrappedPaused(false);
      held = false;
      if (dragging) resetDrag();
    }, { passive: true });

    // Evita o menu de "pressionar e segurar" do celular durante os Stories
    stage.addEventListener('contextmenu', (e) => {
      if (wrappedImmersive) e.preventDefault();
    });

    document.getElementById('tapZonePrev').addEventListener('click', () => {
      if (Date.now() < suppressTapUntil) return;
      prevWrapped();
    });
    document.getElementById('tapZoneNext').addEventListener('click', () => {
      if (Date.now() < suppressTapUntil) return;
      nextWrapped();
    });

    document.getElementById('storyPauseBtn').addEventListener('click', () => {
      if (!wrappedAutoplay) startWrappedAutoplay();
      else setWrappedPaused(!wrappedPaused);
      haptic();
    });
    document.getElementById('storyShareBtn').addEventListener('click', exportCurrentStory);
    document.getElementById('storyCloseBtn').addEventListener('click', () => closeWrappedImmersive());
    document.getElementById('wrappedCoverPlayBtn').addEventListener('click', openWrappedImmersive);
  }

  // ==================== TAB 3: JOGOS & TORNEIOS ====================
  function populateCompFilter() {
    const sel = document.getElementById('filterComp');
    const prev = sel.value;
    sel.innerHTML = `<option value="ALL">Todas as competições</option>` +
      analytics.competitions.map((c) => `<option value="${c.comp}">${c.comp}</option>`).join('');
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }

  function renderCompetitionsTable() {
    const rows = analytics.competitions;
    const activeComp = document.getElementById('filterComp').value;
    const tbody = document.getElementById('competitionsTableBody');

    tbody.innerHTML = rows.map((r) => `
      <tr data-comp-row="${r.comp}" class="${activeComp === r.comp ? 'selected-comp' : ''}">
        <td><strong>${r.comp}</strong></td>
        <td class="tabular-nums" style="color:var(--text-secondary)">${r.j}</td>
        <td class="tabular-nums" style="color:var(--status-win);font-weight:700">${r.v}</td>
        <td class="tabular-nums" style="color:var(--status-draw)">${r.e}</td>
        <td class="tabular-nums" style="color:var(--status-loss)">${r.d}</td>
        <td class="tabular-nums">${r.gp}</td>
        <td class="tabular-nums" style="color:var(--text-secondary)">${r.gc}</td>
        <td class="tabular-nums" style="font-weight:700;color:${r.sg >= 0 ? 'var(--status-win)' : 'var(--status-loss)'}">${r.sg >= 0 ? '+' + r.sg : r.sg}</td>
        <td class="tabular-nums" style="font-weight:800">${fmtDec(r.aprov)}%</td>
      </tr>
    `).join('');

    const cards = document.getElementById('competitionsCards');
    if (cards) {
      cards.innerHTML = rows.map((r) => {
        const sgStr = r.sg >= 0 ? '+' + r.sg : r.sg;
        const sgCls = r.sg >= 0 ? 'pos' : 'neg';
        const inv = r.d === 0 && r.j > 1 ? '<span class="comp-card-inv">Invicto</span>' : '';
        const barW = Math.max(4, Math.min(100, Math.round(r.aprov)));
        return `
          <button type="button" data-comp-row="${r.comp}" class="comp-card ${activeComp === r.comp ? 'selected-comp' : ''}">
            <div class="comp-card-top">
              <div class="comp-card-name"><strong>${r.comp}</strong>${inv}</div>
              <span class="comp-card-aprov tabular-nums">${fmtDec(r.aprov)}%</span>
            </div>
            <div class="comp-card-bar"><div style="width:${barW}%"></div></div>
            <div class="comp-card-stats tabular-nums">
              <span>${r.j}J</span>
              <span class="win">${r.v}V</span>
              <span class="draw">${r.e}E</span>
              <span class="loss">${r.d}D</span>
              <span class="sep">•</span>
              <span>GP ${r.gp} · GC ${r.gc}</span>
              <span class="sg ${sgCls}">SG ${sgStr}</span>
            </div>
          </button>
        `;
      }).join('');
    }

    document.querySelectorAll('#competitionsTableBody [data-comp-row], #competitionsCards [data-comp-row]').forEach((el) => {
      el.addEventListener('click', () => {
        const current = document.getElementById('filterComp').value;
        const target = current === el.dataset.compRow ? 'ALL' : el.dataset.compRow;
        document.getElementById('filterComp').value = target;
        renderCompetitionsTable();
        renderMatchesList();
        haptic();
        showToast(target === 'ALL' ? 'Filtro de competição removido' : `Filtrado por: ${target}`);
      });
    });
  }

  function renderCompChart() {
    const ctx = document.getElementById('compChart');
    if (!ctx || typeof Chart === 'undefined') return;
    if (compChartInstance) {
      compChartInstance.resize();
      return;
    }

    const rows = [...analytics.competitions].sort((a, b) => b.aprov - a.aprov);
    compChartInstance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: rows.map((r) => r.comp),
        datasets: [{
          label: 'Aproveitamento (%)',
          data: rows.map((r) => Number(r.aprov.toFixed(1))),
          backgroundColor: rows.map((r) => r.aprov >= 60 ? '#B2D933' : r.aprov >= 45 ? '#7E9E20' : '#39463E'),
          borderRadius: 7,
          maxBarThickness: 26
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#101512',
            borderColor: 'rgba(178, 217, 51, 0.35)',
            borderWidth: 1,
            callbacks: { label: (item) => ` ${String(item.formattedValue).replace('.', ',')}% de aproveitamento` }
          }
        },
        scales: {
          x: {
            min: 0,
            max: 100,
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#9AABA0', font: { size: 11 }, callback: (v) => v + '%' }
          },
          y: {
            grid: { display: false },
            ticks: { color: '#F2F5F3', font: { size: 12, weight: 'bold' } }
          }
        }
      }
    });
  }

  function renderMatchesList() {
    const compVal = document.getElementById('filterComp').value;
    const resVal = document.getElementById('filterResult').value;
    const q = document.getElementById('filterSearch').value.trim().toLowerCase();

    document.querySelectorAll('#resultPills .filter-pill').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.result === resVal);
    });

    const filtered = currentSeason.matches.filter((m) => {
      if (compVal !== 'ALL' && m.comp !== compVal) return false;
      if (resVal === 'PEN' && !m.pen) return false;
      if (['V', 'E', 'D'].includes(resVal) && Loader.matchResult(m) !== resVal) return false;
      if (q && !m.opp.toLowerCase().includes(q) && !m.comp.toLowerCase().includes(q)) return false;
      return true;
    });

    const st = Loader.calcStats(filtered);
    document.getElementById('filteredSummaryStrip').innerHTML = `
      <span style="color:var(--text-secondary)">Exibindo <strong style="color:var(--text-primary)">${st.j}</strong> de ${currentSeason.matches.length} jogos</span>
      <div class="summary-metrics tabular-nums">
        <strong style="color:var(--status-win)">${st.v}V</strong>
        <strong style="color:var(--status-draw)">${st.e}E</strong>
        <strong style="color:var(--status-loss)">${st.d}D</strong>
        <span>GP <strong>${st.gp}</strong> • GC <strong>${st.gc}</strong> • SG <strong style="color:${st.sg >= 0 ? 'var(--status-win)' : 'var(--status-loss)'}">${st.sg >= 0 ? '+' + st.sg : st.sg}</strong></span>
        <span class="split-tag highlight">${fmtDec(st.aprov)}%</span>
      </div>
    `;

    const listEl = document.getElementById('matchesList');
    if (filtered.length === 0) {
      listEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:32px;color:var(--text-muted)">Nenhuma partida encontrada com esses filtros.</div>`;
      return;
    }

    const specialByMatch = new Map();
    (currentSeason.specialCards || []).forEach((c) => {
      if (c.matchId) specialByMatch.set(Number(c.matchId), c);
    });

    listEl.innerHTML = filtered.map((m) => {
      const r = Loader.matchResult(m);
      const noteTag = m.note
        ? `<span class="pen-pill" style="color:#f7d66d;border-color:rgba(245,200,66,0.45);background:rgba(245,200,66,0.12);">🏆 ${m.note}</span>`
        : '';
      const penTag = m.pen
        ? `<span class="pen-pill ${m.pen.cv > m.pen.opp ? 'win' : 'loss'}">pên. ${m.pen.cv}x${m.pen.opp}</span>`
        : '';
      const motmCard = specialByMatch.get(Number(m.id));
      const motmTag = motmCard
        ? `<button type="button" class="motm-match-pill" data-open-special="${motmCard.id}">⚡ ${motmCard.player}</button>`
        : '';
      return `
        <article class="match-card">
          <div style="min-width:0;">
            <div class="match-meta">
              <span class="tabular-nums">#${String(m.id).padStart(2, '0')}</span>
              <span class="comp-pill">${m.comp}</span>
              ${noteTag}
              ${penTag}
              ${motmTag}
            </div>
            <div class="match-scoreline">
              CV <span class="score tabular-nums">${m.gf} x ${m.ga}</span> ${m.opp}
            </div>
          </div>
          <span class="result-badge ${r}" title="Resultado">${r}</span>
        </article>
      `;
    }).join('');

    listEl.querySelectorAll('[data-open-special]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const card = (currentSeason.specialCards || []).find((c) => String(c.id) === btn.dataset.openSpecial);
        if (card) openSpecialCard(card);
      });
    });
  }

  function renderRachoesSection() {
    const sec = document.getElementById('rachoesSection');
    if (!sec) return;
    const r = currentSeason.rachoes;
    if (!r || !Array.isArray(r.matches) || !r.matches.length) {
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    document.getElementById('rachoesTitle').textContent = r.title || `Rachões do Código Verde ${currentSeason.season}`;
    document.getElementById('rachoesSubtitle').textContent = r.subtitle || 'Contabilizados separadamente dos jogos oficiais';
    document.getElementById('rachoesCountBadge').textContent = `${r.matches.length} ${r.matches.length === 1 ? 'Rachão' : 'Rachões'}`;

    document.getElementById('rachoesMatchesList').innerHTML = r.matches.map((m) => `
      <article class="match-card">
        <div style="min-width:0;">
          <div class="match-meta">
            <span class="comp-pill">${m.label || 'Rachão #' + m.id}</span>
            <span style="color:var(--text-muted)">Interno</span>
          </div>
          <div class="match-scoreline">
            ${m.teamA || 'Preto'} <span class="score tabular-nums">${m.scoreA} x ${m.scoreB}</span> ${m.teamB || 'Branco'}${m.pen ? ` <span class="pen-badge tabular-nums">(pên. ${m.pen.a}×${m.pen.b})</span>` : ''}
          </div>
        </div>
        <span class="comp-pill" style="font-weight:800;color:var(--cv-lime);">Rachão</span>
      </article>
    `).join('');

    const scWrap = document.getElementById('rachoesScorersWrap');
    if (Array.isArray(r.scorers) && r.scorers.length) {
      const totalG = r.scorers.reduce((acc, s) => acc + (Number(s.goals) || 0), 0);
      scWrap.innerHTML = `
        <div class="rachoes-scorers-head">
          <strong>Artilharia dos Rachões</strong>
          <span class="tabular-nums">${totalG} gols • ${r.scorers.length} jogadores</span>
        </div>
        <div class="rachoes-scorers-pills">
          ${r.scorers.map((s) => `<span class="rachao-scorer-pill tabular-nums">${s.name} <strong>${s.goals}</strong></span>`).join('')}
        </div>
      `;
    } else {
      scWrap.innerHTML = '';
    }
  }

  // ==================== TAB 4: ARTILHARIA & CARDS ====================
  function getSelectedPlayer() {
    const sel = document.getElementById('cardPlayerSelect');
    const all = getAllSquad();
    return all.find((p) => p.name === sel.value) || all[0];
  }

  function renderScorersFullList() {
    const q = document.getElementById('scorerSearch').value.trim().toLowerCase();
    const container = document.getElementById('scorersFullList');
    const selectedName = document.getElementById('cardPlayerSelect').value;
    const allPlayers = getAllSquad().sort((a, b) => (b.goals || 0) - (a.goals || 0) || a.name.localeCompare(b.name, 'pt-BR'));
    const filtered = allPlayers.filter((s) => s.name.toLowerCase().includes(q));
    const maxG = analytics.scorers[0]?.goals || 1;

    let html = filtered.map((s) => {
      const merged = getPlayerMerged(s);
      const scorerIdx = analytics.scorers.findIndex((p) => p.name === s.name);
      const isScorer = s.goals > 0 && scorerIdx !== -1;
      const rankLabel = isScorer ? `${scorerIdx + 1}º` : 'EL';
      const pct = analytics.totalGoals ? fmtDec((s.goals / analytics.totalGoals) * 100) : '0,0';
      const barW = s.goals > 0 ? Math.max(6, Math.round((s.goals / maxG) * 100)) : 0;
      const posBadge = merged.pos ? `<span class="comp-pill" style="margin-left:6px;font-size:10px;">${merged.pos}</span>` : '';

      const seasonBreakdown = currentSeason.isAllTime && s.bySeason && Object.keys(s.bySeason).length
        ? `<div class="scorer-seasons-line tabular-nums">${Object.entries(s.bySeason).sort((a, b) => Number(a[0]) - Number(b[0])).map(([y, g]) => `${y}: <strong>${g}</strong>`).join(' · ')}</div>`
        : '';

      return `
        <button type="button" data-select-player="${s.name}" class="scorer-btn ${selectedName === s.name ? 'selected' : ''}">
          <div class="scorer-row-top">
            <div class="scorer-name-wrap">
              <span class="rank-chip ${isScorer && scorerIdx < 3 ? 'top' : ''}">${rankLabel}</span>
              <strong>${s.name}</strong>${posBadge}
            </div>
            <div class="tabular-nums">
              <strong style="color:${s.goals > 0 ? 'var(--cv-lime)' : 'var(--text-secondary)'}">${s.goals} ${s.goals === 1 ? 'gol' : 'gols'}</strong>
              ${s.goals > 0 ? `<span style="font-size:11px;color:var(--text-muted);margin-left:4px;">(${pct}%)</span>` : ''}
            </div>
          </div>
          ${seasonBreakdown}
          <div class="progress-track">
            <div class="progress-fill ${scorerIdx === 0 ? 'lead' : ''}" style="width:${barW}%"></div>
          </div>
        </button>
      `;
    }).join('');

    const ownG = currentSeason.ownGoals || 0;
    if (ownG > 0 && (!q || 'gol contra'.includes(q))) {
      const ogPct = analytics.totalGoals ? fmtDec((ownG / analytics.totalGoals) * 100) : '0,0';
      html += `
        <div class="own-goals-row">
          <span>Gols contra (adversários)</span>
          <strong style="color:var(--text-primary)">${ownG} gols (${ogPct}%)</strong>
        </div>
      `;
    }

    container.innerHTML = html;
    container.querySelectorAll('[data-select-player]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.selectPlayer;
        document.getElementById('cardPlayerSelect').value = name;
        updatePlayerCard(name);
        renderScorersFullList();
        haptic();
        if (isSheetLayout()) {
          openCardSheet();
        } else {
          showToast(`Card atualizado: ${name}`);
        }
      });
    });
  }

  let cardSheetOpen = false;
  function openCardSheet() {
    if (cardSheetOpen) return;
    cardSheetOpen = true;
    document.body.classList.add('card-sheet-open');
    pushOverlay('card');
  }

  function closeCardSheet(fromHistory) {
    if (!cardSheetOpen) return;
    cardSheetOpen = false;
    document.body.classList.remove('card-sheet-open');
    const panel = document.getElementById('cardPanel');
    if (panel) panel.style.transform = '';
    popOverlay('card', fromHistory === true);
  }

  function stepPlayer(delta) {
    const sel = document.getElementById('cardPlayerSelect');
    const opts = [...sel.options];
    if (!opts.length) return;
    const cur = Math.max(0, opts.findIndex((o) => o.value === sel.value));
    const next = (cur + delta + opts.length) % opts.length;
    sel.value = opts[next].value;
    updatePlayerCard(sel.value);
    renderScorersFullList();
    haptic();
  }

  function bindCardSheetGestures() {
    const panel = document.getElementById('cardPanel');
    let sx = 0;
    let sy = 0;
    let dragging = false;

    panel.addEventListener('touchstart', (e) => {
      if (!cardSheetOpen || !e.touches.length) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      dragging = false;
    }, { passive: true });

    panel.addEventListener('touchmove', (e) => {
      if (!cardSheetOpen || !e.touches.length) return;
      const dx = e.touches[0].clientX - sx;
      const dy = e.touches[0].clientY - sy;
      if (panel.scrollTop <= 0 && dy > 12 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        dragging = true;
        panel.style.transition = 'none';
        panel.style.transform = `translateY(${dy}px)`;
      }
    }, { passive: true });

    panel.addEventListener('touchend', (e) => {
      if (!cardSheetOpen || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (dragging) {
        panel.style.transition = '';
        panel.style.transform = '';
        dragging = false;
        if (dy > 95) closeCardSheet();
        return;
      }
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3 && !e.target.closest('select')) {
        stepPlayer(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }

  function populatePlayerSelect(keepName) {
    const sel = document.getElementById('cardPlayerSelect');
    const all = getAllSquad().sort((a, b) => (b.goals || 0) - (a.goals || 0) || a.name.localeCompare(b.name, 'pt-BR'));
    sel.innerHTML = all.map((p) => {
      const tag = p.goals > 0 ? `${p.goals} ${p.goals === 1 ? 'gol' : 'gols'}` : `Elenco ${currentSeason.season}`;
      return `<option value="${p.name}">${p.name} (${tag})</option>`;
    }).join('');
    if (keepName && all.some((p) => p.name === keepName)) {
      sel.value = keepName;
    }
  }

  function buildPlayerSubtitle(player, pct) {
    const yr = currentSeason.isAllTime ? currentSeason.seasonRange : currentSeason.season;
    if (analytics.scorers[0] && player.name === analytics.scorers[0].name) return `${currentSeason.isAllTime ? 'Maior Artilheiro' : 'Artilheiro ' + yr} • ${pct}%`;
    if (analytics.scorers[1] && player.name === analytics.scorers[1].name) return `Vice-artilheiro • ${pct}%`;
    if (player.goals > 0) return `${currentSeason.isAllTime ? 'Histórico ' + yr : 'Elenco ' + yr} • ${player.goals} ${player.goals === 1 ? 'gol' : 'gols'}`;
    return `Elenco Oficial ${yr}`;
  }

  function formatCardGames(player) {
    const g = Number(player.games);
    const goals = Number(player.goals) || 0;
    if (!g || isNaN(g) || g <= 0) return '—';
    if (goals > 0 && g < goals) return '—';
    return String(g);
  }

  const CARD_RARITIES = {
    base: { key: 'base', label: 'Base', icon: '🟢', pill: (yr) => `BASE ${yr}`, frame: 'assets/cards/base.webp' },
    motm: { key: 'motm', label: 'Craque do Jogo', icon: '⚡', pill: () => 'CRAQUE DO JOGO', frame: 'assets/cards/motm.webp' },
    tots: { key: 'tots', label: 'Seleção / Awards', icon: '🏆', pill: (yr) => `SELEÇÃO ${yr}`, frame: 'assets/cards/tots.webp' },
    icon: { key: 'icon', label: 'Lenda', icon: '👑', pill: () => 'LENDA CV', frame: 'assets/cards/icon.webp' }
  };

  let activeCardEdition = null;

  function computePlayerOvr(player) {
    if (player.ovr && !isNaN(Number(player.ovr))) {
      return Math.max(50, Math.min(99, Math.round(Number(player.ovr))));
    }
    const maxG = Math.max(1, analytics?.scorers?.[0]?.goals || 18);
    const goals = Number(player.goals) || 0;
    const assists = Number(player.assists) || 0;
    const games = Number(player.games) || 0;
    const base = 76 + Math.round((goals / maxG) * 14) + Math.min(3, Math.floor(assists / 2)) + Math.min(2, Math.floor(games / 12));
    return Math.max(76, Math.min(92, base));
  }

  function getPlayerEditions(player) {
    const yr = currentSeason.isAllTime ? currentSeason.seasonRange : currentSeason.season;
    const pct = analytics.totalGoals ? fmtDec((player.goals / analytics.totalGoals) * 100) : '0,0';
    const baseEdition = {
      id: 'base',
      rarity: 'base',
      ovr: computePlayerOvr(player),
      pill: currentSeason.isAllTime ? `HISTÓRICO ${yr}` : `BASE ${yr}`,
      tabLabel: currentSeason.isAllTime ? `🟢 Geral ${yr}` : `🟢 Base ${yr}`,
      subtitle: buildPlayerSubtitle(player, pct),
      photoSrc: player.photoSrc,
      matchId: null
    };

    const specials = (currentSeason.specialCards || [])
      .filter((c) => String(c.player || '').trim().toLowerCase() === player.name.trim().toLowerCase())
      .map((c) => {
        const rKey = CARD_RARITIES[c.rarity] ? c.rarity : 'motm';
        const meta = CARD_RARITIES[rKey];
        const shortTab = c.title ? `${meta.icon} ${c.title}` : `${meta.icon} ${meta.label}`;
        return {
          id: String(c.id || `${rKey}-${c.title || ''}`),
          rarity: rKey,
          ovr: c.ovr ? Math.max(50, Math.min(99, Math.round(Number(c.ovr)))) : Math.min(99, baseEdition.ovr + (rKey === 'icon' ? 5 : 3)),
          pill: (c.badge || meta.pill(yr)).toUpperCase(),
          tabLabel: shortTab,
          subtitle: c.subtitle || c.title || `${meta.label} • ${yr}`,
          photoSrc: c.photo || player.photoSrc,
          matchId: c.matchId || null
        };
      });

    return [baseEdition, ...specials];
  }

  function renderSpecialCardsShowcase() {
    const strip = document.getElementById('specialCardsShowcase');
    if (!strip) return;
    const specials = currentSeason.specialCards || [];
    if (!specials.length) {
      strip.classList.add('hidden');
      strip.innerHTML = '';
      return;
    }

    strip.classList.remove('hidden');
    strip.innerHTML = specials.map((c) => {
      const rKey = CARD_RARITIES[c.rarity] ? c.rarity : 'motm';
      const meta = CARD_RARITIES[rKey];
      return `
        <button type="button" class="special-chip-btn" data-rarity="${rKey}" data-showcase-card="${c.id}">
          <span>${meta.icon}</span>
          <span class="special-chip-ovr tabular-nums">${c.ovr || '★'}</span>
          <span>${c.player}</span>
          ${c.title ? `<span style="color:var(--text-muted);font-weight:600;">• ${c.title}</span>` : ''}
        </button>
      `;
    }).join('');

    strip.querySelectorAll('[data-showcase-card]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const card = specials.find((c) => String(c.id) === btn.dataset.showcaseCard);
        if (card) openSpecialCard(card);
      });
    });
  }

  function openSpecialCard(card) {
    if (!card) return;
    const targetName = card.player;
    const sel = document.getElementById('cardPlayerSelect');
    if (sel && [...sel.options].some((o) => o.value.toLowerCase() === String(targetName).toLowerCase())) {
      const opt = [...sel.options].find((o) => o.value.toLowerCase() === String(targetName).toLowerCase());
      sel.value = opt.value;
    }
    if (activeTab !== 'squad') switchTab('squad');
    updatePlayerCard(sel.value || targetName, String(card.id));
    renderScorersFullList();
    haptic();
    if (isSheetLayout()) openCardSheet();
  }

  function updatePlayerCard(playerName, editionId) {
    const all = getAllSquad();
    const rawPlayer = all.find((p) => p.name === playerName) || all[0];
    if (!rawPlayer) return;
    const player = getPlayerMerged(rawPlayer);
    const pct = analytics.totalGoals ? fmtDec((player.goals / analytics.totalGoals) * 100) : '0,0';
    const editions = getPlayerEditions(player);
    const edition = editions.find((e) => e.id === editionId) || editions[0];
    activeCardEdition = edition;

    const rMeta = CARD_RARITIES[edition.rarity] || CARD_RARITIES.base;
    const futCard = document.getElementById('futCard');
    futCard.setAttribute('data-rarity', edition.rarity);
    document.getElementById('cardFrameImg').src = rMeta.frame;

    document.getElementById('cardOvrBig').textContent = String(edition.ovr);
    document.getElementById('cardPosBadge').textContent = (player.pos || 'CV').toUpperCase();
    document.getElementById('cardRarityPill').textContent = edition.pill;

    document.getElementById('cardPlayerName').textContent = player.name.toUpperCase();
    document.getElementById('cardInitials').textContent = getInitials(player.name);
    document.getElementById('cardPlayerSub').textContent = edition.subtitle;

    document.getElementById('cardStatGoals').textContent = String(player.goals ?? 0);
    document.getElementById('cardStatGames').textContent = formatCardGames(player);
    document.getElementById('cardStatAssists').textContent = player.assists || '—';
    document.getElementById('cardStatShare').textContent = pct + '%';

    const img = document.getElementById('cardPhotoImg');
    const ph = document.getElementById('cardPhotoPlaceholder');
    if (edition.photoSrc) {
      img.src = edition.photoSrc;
      img.classList.remove('hidden');
      ph.classList.add('hidden');
    } else {
      img.src = '';
      img.classList.add('hidden');
      ph.classList.remove('hidden');
    }

    // Editions bar (only visible when player owns > 1 card)
    const edBar = document.getElementById('cardEditionsBar');
    if (edBar) {
      if (editions.length > 1) {
        edBar.classList.remove('hidden');
        edBar.innerHTML = editions.map((ed) => `
          <button type="button" class="card-edition-pill ${ed.id === edition.id ? 'active' : ''}" data-rarity="${ed.rarity}" data-edition-id="${ed.id}" role="tab" aria-selected="${ed.id === edition.id}">
            ${ed.tabLabel}
          </button>
        `).join('');
        edBar.querySelectorAll('[data-edition-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            haptic();
            updatePlayerCard(player.name, btn.dataset.editionId);
          });
        });
      } else {
        edBar.classList.add('hidden');
        edBar.innerHTML = '';
      }
    }
  }

  // ==================== TAB 5: CV AWARDS (3 MODOS — ETAPA 3) ====================
  function computeDynamicTopScorerLabel() {
    const scorers = (analytics && analytics.scorers) ? analytics.scorers : [];
    if (!scorers.length) return null;
    const topGoals = Number(scorers[0].goals || 0);
    if (topGoals <= 0) return null;
    const leaders = scorers.filter((s) => Number(s.goals || 0) === topGoals).map((s) => s.name);
    return `${leaders.join(' & ')} (${topGoals} ${topGoals === 1 ? 'gol' : 'gols'})`;
  }

  function resolveAwardCategory(cat) {
    if (!cat) return cat;
    const isTopScorerCat = cat.id === 'chuteira' || /chuteira|artilheir/i.test(cat.title || '');
    const rawLocked = String(cat.lockedWinner || '').trim();
    const wantsAuto = rawLocked.toUpperCase() === 'AUTO'
      || (isTopScorerCat && /\(\d+\s*gols?\)/i.test(rawLocked));
    if (isTopScorerCat && wantsAuto) {
      const dyn = computeDynamicTopScorerLabel();
      if (dyn) return { ...cat, lockedWinner: dyn, _dynamicWinner: true };
    }
    return cat;
  }

  function getActiveAwardCategories() {
    const includeBagre = votesState.includeBagre !== false;
    return (currentSeason.awardsCategories || [])
      .filter((c) => includeBagre || !c.humorous)
      .map(resolveAwardCategory);
  }

  function switchAwardsMode(mode) {
    if (!['vote', 'tally', 'ceremony'].includes(mode)) mode = 'vote';
    awardsMode = mode;

    ['vote', 'tally', 'ceremony'].forEach((m) => {
      const view = document.getElementById('awards-view-' + m);
      if (view) view.classList.toggle('hidden', m !== mode);
    });

    document.querySelectorAll('[data-awards-mode]').forEach((btn) => {
      const isAct = btn.dataset.awardsMode === mode;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });

    if (mode === 'tally') renderTallyView();
    if (mode === 'ceremony') renderCeremonyView();
  }

  function renderAwards() {
    const grid = document.getElementById('awardsGrid');
    const includeBagre = votesState.includeBagre !== false;
    document.getElementById('toggleBagre').checked = includeBagre;
    document.getElementById('voterNameInput').value = votesState.voterName || '';

    // Show optional webhook button only if configured in season JSON
    const webhookBtn = document.getElementById('sendWebhookBallotBtn');
    if (webhookBtn) {
      webhookBtn.classList.toggle('hidden', !currentSeason.awardsWebhookUrl);
    }

    const activeCats = getActiveAwardCategories();
    const playerOptions = getAllSquad().map((p) => p.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));

    grid.innerHTML = activeCats.map((cat) => {
      const currentVal = votesState.picks[cat.id] || '';
      if (cat.lockedWinner) {
        return `
          <article class="award-card locked">
            <div class="award-card-head">
              <div>
                <div class="award-kicker accent">Vencedor Definido</div>
                <h3 class="award-title">${cat.title}</h3>
                <p class="award-desc">${cat.desc}</p>
              </div>
            </div>
            <div class="locked-winner-box">
              <span>${cat.lockedWinner}</span>
              <span style="font-size:10px;text-transform:uppercase;color:var(--text-secondary)">Oficial</span>
            </div>
          </article>
        `;
      }

      const isFreeText = Boolean(cat.freeTextPlaceholder);
      const isOtherSelected = currentVal && !playerOptions.includes(currentVal) && !isFreeText;

      return `
        <article class="award-card ${currentVal ? 'filled' : ''}">
          <div class="award-card-head">
            <div>
              <div class="award-kicker ${cat.humorous ? 'humorous' : ''}">${cat.humorous ? 'Resenha Opcional' : 'Votação do Elenco'}</div>
              <h3 class="award-title">${cat.title}</h3>
              <p class="award-desc">${cat.desc}</p>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${isFreeText ? `
              <input type="text" class="field-input" data-award-input="${cat.id}" value="${currentVal.replace(/"/g, '&quot;')}" placeholder="${cat.freeTextPlaceholder}" />
            ` : `
              <select class="field-select" data-award-select="${cat.id}">
                <option value="">Selecionar jogador...</option>
                ${playerOptions.map((p) => `<option value="${p}" ${currentVal === p ? 'selected' : ''}>${p}</option>`).join('')}
                <option value="__OTHER__" ${isOtherSelected ? 'selected' : ''}>Outro jogador do elenco (digitar)...</option>
              </select>
              <input type="text" class="field-input ${isOtherSelected ? '' : 'hidden'}" data-award-other="${cat.id}" value="${isOtherSelected ? currentVal.replace(/"/g, '&quot;') : ''}" placeholder="Digite o nome do jogador..." />
            `}
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-award-select]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = sel.dataset.awardSelect;
        const otherInput = grid.querySelector(`[data-award-other="${id}"]`);
        if (sel.value === '__OTHER__') {
          otherInput.classList.remove('hidden');
          otherInput.focus();
          votesState.picks[id] = otherInput.value.trim();
        } else {
          otherInput.classList.add('hidden');
          votesState.picks[id] = sel.value;
        }
        saveJson(storageKey('votes', currentSeason.season), votesState);
        updateAwardsProgress();
      });
    });

    grid.querySelectorAll('[data-award-other]').forEach((inp) => {
      inp.addEventListener('input', () => {
        votesState.picks[inp.dataset.awardOther] = inp.value.trim();
        saveJson(storageKey('votes', currentSeason.season), votesState);
        updateAwardsProgress();
      });
    });

    grid.querySelectorAll('[data-award-input]').forEach((inp) => {
      inp.addEventListener('input', () => {
        votesState.picks[inp.dataset.awardInput] = inp.value.trim();
        saveJson(storageKey('votes', currentSeason.season), votesState);
        updateAwardsProgress();
      });
    });

    updateAwardsProgress();
    if (awardsMode === 'tally') renderTallyView();
    if (awardsMode === 'ceremony') renderCeremonyView();
  }

  function updateAwardsProgress() {
    const activeCats = getActiveAwardCategories();
    let filled = 0;
    activeCats.forEach((c) => {
      if (c.lockedWinner || (votesState.picks[c.id] && votesState.picks[c.id].trim().length > 0)) filled++;
    });
    const pct = activeCats.length ? Math.round((filled / activeCats.length) * 100) : 0;
    document.getElementById('awardsProgressText').textContent = `${filled}/${activeCats.length}`;
    document.getElementById('awardsProgressBar').style.width = pct + '%';
    const miniTxt = document.getElementById('awardsProgressMini');
    const miniBar = document.getElementById('awardsProgressBarMini');
    if (miniTxt) miniTxt.textContent = `${filled}/${activeCats.length}`;
    if (miniBar) miniBar.style.width = pct + '%';
  }

  function buildBallotText() {
    return AwardsEngine.buildBallotText(currentSeason, votesState);
  }

  function runAwardsTally(rawText) {
    const squadNames = getAllSquad().map((p) => p.name);
    const parsed = AwardsEngine.parseWhatsAppBallots(rawText, currentSeason.awardsCategories || [], squadNames);
    if (parsed.totalBallotsRead === 0) {
      showToast('Nenhuma cédula válida encontrada no texto colado.');
      return;
    }
    tallyState = { rawText, result: parsed };
    saveJson(storageKey('tally', currentSeason.season), tallyState);
    renderTallyView();
    showToast(`Apuração concluída: ${parsed.uniqueVoters.length} votantes consolidados!`);
  }

  function renderTallyView() {
    const ta = document.getElementById('tallyInputTextarea');
    if (ta && !ta.value && tallyState.rawText) ta.value = tallyState.rawText;

    const wrap = document.getElementById('tallyResultsWrapper');
    if (!tallyState.result || tallyState.result.totalBallotsRead === 0) {
      wrap.classList.add('hidden');
      return;
    }

    wrap.classList.remove('hidden');
    const res = tallyState.result;
    const dupInfo = res.duplicatesIgnored.length
      ? `<span style="color:var(--status-draw);font-weight:700;">• ${res.duplicatesIgnored.length} duplicado(s) substituído(s) (${res.duplicatesIgnored.join(', ')})</span>`
      : `<span style="color:var(--cv-lime);font-weight:700;">• Zero duplicados</span>`;

    document.getElementById('tallySummaryBar').innerHTML = `
      <div>
        <strong>${res.uniqueVoters.length} votantes válidos</strong> (${res.totalBallotsRead} cédulas lidas) ${dupInfo}
      </div>
      <div style="font-size:12px;color:var(--text-secondary)">
        Elenco votante: ${res.uniqueVoters.join(', ')}
      </div>
    `;

    const activeCats = getActiveAwardCategories();
    document.getElementById('tallyGrid').innerHTML = activeCats.map((cat) => {
      const catRes = res.resultsByCategory[cat.id];
      if (!catRes) return '';

      if (catRes.locked) {
        return `
          <article class="tally-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h4 class="award-title" style="margin:0;">${cat.title}</h4>
              <span class="split-tag highlight">Oficial</span>
            </div>
            <div class="locked-winner-box">
              <span>${catRes.winner}</span>
              <span style="font-size:11px;color:var(--text-secondary)">Definido em campo</span>
            </div>
          </article>
        `;
      }

      if (!catRes.ranking.length) {
        return `
          <article class="tally-card">
            <h4 class="award-title" style="margin:0;">${cat.title}</h4>
            <p class="section-subtitle">Nenhum voto registrado nesta categoria.</p>
          </article>
        `;
      }

      return `
        <article class="tally-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <h4 class="award-title" style="margin:0;">${cat.title}</h4>
            <span style="font-size:11px;color:var(--text-muted)">${catRes.totalVotes} ${catRes.totalVotes === 1 ? 'voto' : 'votos'}</span>
          </div>
          ${catRes.ranking.slice(0, 4).map((cand, idx) => `
            <div class="tally-row">
              <div class="tally-row-head">
                <div class="scorer-name-wrap">
                  <span class="rank-chip ${idx === 0 ? 'top' : ''}">${idx + 1}º</span>
                  <strong>${cand.name}</strong>
                </div>
                <span class="tabular-nums" style="font-weight:700;color:${idx === 0 ? 'var(--cv-lime)' : 'var(--text-secondary)'}">
                  ${cand.votes} (${fmtDec(cand.pct)}%)
                </span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${idx === 0 ? 'lead' : ''}" style="width:${Math.max(4, Math.round(cand.pct))}%"></div>
              </div>
            </div>
          `).join('')}
        </article>
      `;
    }).join('');
  }

  function renderCeremonyView() {
    const activeCats = getActiveAwardCategories();
    if (!activeCats.length) return;
    if (ceremonyIdx >= activeCats.length) ceremonyIdx = 0;

    const cat = activeCats[ceremonyIdx];
    const hasTally = Boolean(tallyState.result && tallyState.result.totalBallotsRead > 0);
    const catRes = hasTally ? tallyState.result.resultsByCategory[cat.id] : null;

    // Pills navigation
    const pillsEl = document.getElementById('ceremonyPills');
    pillsEl.innerHTML = activeCats.map((c, i) => {
      const isRev = Boolean(revealedCats[c.id] || c.lockedWinner);
      return `
        <button type="button" data-ceremony-idx="${i}" class="ceremony-pill ${i === ceremonyIdx ? 'active' : ''} ${isRev ? 'revealed' : ''}">
          ${String(i + 1).padStart(2, '0')}. ${c.title}
        </button>
      `;
    }).join('');

    pillsEl.querySelectorAll('[data-ceremony-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ceremonyIdx = Number(btn.dataset.ceremonyIdx);
        renderCeremonyView();
      });
    });

    const stage = document.getElementById('ceremonyStage');
    const isRevealed = Boolean(revealedCats[cat.id]);
    const winnerName = cat.lockedWinner || (catRes && catRes.winner) || null;

    if (!hasTally && !cat.lockedWinner) {
      stage.innerHTML = `
        <img src="${currentSeason.crestPath}" alt="Escudo CV" style="width:76px;height:76px;object-fit:contain;" />
        <div>
          <p class="hero-kicker" style="margin-bottom:6px;">Apuração Pendente</p>
          <h3 class="wrapped-title">Nenhuma cédula apurada ainda</h3>
          <p class="section-subtitle" style="max-width:440px;margin:8px auto 0;">
            Vá até a aba <strong>2. Apuração</strong> para colar os votos do grupo do WhatsApp (ou clique em <em>Carregar Exemplo de Teste</em> para experimentar a cerimônia agora).
          </p>
        </div>
        <button type="button" id="ceremonyGoTallyBtn" class="btn btn-primary">Ir para Apuração</button>
      `;
      document.getElementById('ceremonyGoTallyBtn').addEventListener('click', () => switchAwardsMode('tally'));
      renderWinnersBoard();
      return;
    }

    const topEntry = catRes && catRes.ranking && catRes.ranking[0];
    const runnersUp = catRes && catRes.ranking ? catRes.ranking.slice(1, 3) : [];
    const subtitle = cat.lockedWinner
      ? 'Vencedor oficial definido em campo'
      : topEntry
        ? `${topEntry.votes} ${topEntry.votes === 1 ? 'voto' : 'votos'} (${fmtDec(topEntry.pct)}% de ${catRes.totalVotes} votos)${catRes.isTie ? ' • Empate oficial' : ''}`
        : 'Sem votos registrados';

    const nomineesLine = (!cat.lockedWinner && catRes && catRes.ranking.length)
      ? `<p class="section-subtitle" style="margin:0;">Finalistas mais votados: <strong style="color:var(--text-primary)">${catRes.ranking.slice(0, 3).map((r) => r.name).join(' • ')}</strong></p>`
      : '';

    stage.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;">
        <img src="${currentSeason.crestPath}" alt="" style="width:42px;height:42px;object-fit:contain;" />
        <span class="wrapped-kicker">Categoria ${String(ceremonyIdx + 1).padStart(2, '0')} de ${String(activeCats.length).padStart(2, '0')}</span>
      </div>
      <div>
        <h3 class="wrapped-title">${cat.title}</h3>
        <p class="section-subtitle">${cat.desc}</p>
      </div>

      ${!isRevealed ? `
        <div class="envelope-box">
          <div style="font-family:var(--font-display);font-size:15px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:var(--cv-lime);">
            Envelope Oficial Lacrado
          </div>
          ${nomineesLine}
          <button type="button" id="revealWinnerBtn" class="btn btn-primary">
            Revelar Vencedor
          </button>
        </div>
      ` : `
        <div class="winner-spotlight ${cat.humorous ? 'humorous' : ''}">
          <div class="award-kicker ${cat.humorous ? 'humorous' : 'accent'}">Vencedor Oficial ${currentSeason.season}</div>
          <div class="winner-name-big">${winnerName || 'Sem votos'}</div>
          <div style="font-size:13px;color:var(--text-secondary);font-weight:600;">${subtitle}</div>
        </div>

        ${runnersUp.length ? `
          <div class="podium-list">
            ${runnersUp.map((r, i) => `
              <div class="podium-row tabular-nums">
                <span><strong>${i + 2}º lugar</strong> • ${r.name}</span>
                <span style="color:var(--text-secondary);font-weight:700;">${r.votes} ${r.votes === 1 ? 'voto' : 'votos'} (${fmtDec(r.pct)}%)</span>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${winnerName ? `
          <button type="button" id="downloadAwardWinnerPngBtn" class="btn btn-primary btn-sm">
            ${window.CVExporter && window.CVExporter.shouldUseNativeShare() ? 'Compartilhar Card do Vencedor' : 'Baixar Card do Vencedor (PNG 1080×1350)'}
          </button>
        ` : ''}
      `}

      <div style="display:flex;gap:10px;width:100%;max-width:440px;justify-content:center;margin-top:4px;">
        <button type="button" id="ceremonyPrevBtn" class="btn btn-secondary btn-sm" style="flex:1;" ${ceremonyIdx === 0 ? 'disabled' : ''}>Anterior</button>
        <button type="button" id="ceremonyNextBtn" class="btn btn-secondary btn-sm" style="flex:1;">${ceremonyIdx === activeCats.length - 1 ? 'Voltar ao 1º' : 'Próxima Categoria'}</button>
      </div>
    `;

    const revBtn = document.getElementById('revealWinnerBtn');
    if (revBtn) {
      revBtn.addEventListener('click', () => {
        revealedCats[cat.id] = true;
        renderCeremonyView();
        if (typeof confetti === 'function') {
          confetti({
            particleCount: 75,
            spread: 80,
            origin: { y: 0.65 },
            colors: cat.humorous ? ['#E5B84B', '#FFFFFF', '#B2D933'] : ['#B2D933', '#C8F048', '#FFFFFF']
          });
        }
      });
    }

    const dlBtn = document.getElementById('downloadAwardWinnerPngBtn');
    if (dlBtn) {
      dlBtn.addEventListener('click', async () => {
        try {
          const res = await window.CVExporter.exportAwardWinnerPng(
            {
              categoryTitle: cat.title,
              winner: winnerName,
              subtitle,
              humorous: Boolean(cat.humorous),
              runnersUp
            },
            {
              crestPath: currentSeason.crestPath,
              season: currentSeason.season
            }
          );
          handleExportResult(res, `Card de ${cat.title}`);
        } catch (err) {
          showToast('Erro ao gerar PNG do vencedor.');
        }
      });
    }

    document.getElementById('ceremonyPrevBtn').addEventListener('click', () => {
      if (ceremonyIdx > 0) {
        ceremonyIdx--;
        renderCeremonyView();
      }
    });
    document.getElementById('ceremonyNextBtn').addEventListener('click', () => {
      ceremonyIdx = (ceremonyIdx + 1) % activeCats.length;
      renderCeremonyView();
    });

    renderWinnersBoard();
  }

  function renderWinnersBoard() {
    const section = document.getElementById('winnersBoardSection');
    const grid = document.getElementById('winnersBoardGrid');
    const activeCats = getActiveAwardCategories();
    const hasAnyRevealed = activeCats.some((c) => revealedCats[c.id]);

    if (!hasAnyRevealed) {
      section.classList.add('hidden');
      return;
    }

    section.classList.remove('hidden');
    grid.innerHTML = activeCats.map((cat) => {
      const rev = Boolean(revealedCats[cat.id]);
      const catRes = tallyState.result ? tallyState.result.resultsByCategory[cat.id] : null;
      const win = cat.lockedWinner || (catRes && catRes.winner) || '—';
      return `
        <div class="podium-row">
          <div>
            <div style="font-size:11px;text-transform:uppercase;color:var(--text-muted);font-weight:700;">${cat.title}</div>
            <strong style="color:${rev ? 'var(--cv-lime)' : 'var(--text-muted)'}">${rev ? win : 'Envelope lacrado'}</strong>
          </div>
          <span class="comp-pill">${rev ? 'Revelado' : 'Aguardando'}</span>
        </div>
      `;
    }).join('');
  }

  async function shareWhatsAppSummary() {
    const yr = currentSeason.season;
    const o = analytics.overall;
    const s = analytics.scorers;
    const bw = analytics.biggestWins.slice(0, 3).map((m) => `${m.gf}x${m.ga} ${m.opp}`).join(', ');
    const txt = [
      `🟢⚫ *CV ${yr} — ALÉM DOS NÚMEROS*`,
      `Retrospectiva Oficial do ${currentSeason.clubName}`,
      '',
      '📊 *Resumo Geral:*',
      `• ${o.j} jogos | ${o.v}V • ${o.e}E • ${o.d}D (${fmtDec(o.aprov)}%)`,
      `• ${o.gp} GP (${fmtDec(o.avgGF, 2)}/jogo) | ${o.gc} GC | SG ${o.sg >= 0 ? '+' + o.sg : o.sg}`,
      `• ${o.cleanSheets} jogos sem sofrer gol • ${analytics.streaks.unbeaten.len} jogos de invencibilidade`,
      `• ${fmtDec(analytics.secondHalf.aprov)}% de aproveitamento na 2ª metade!`,
      '',
      '⚽ *Top Artilheiros:*',
      ...s.slice(0, 3).map((p, idx) => `${idx + 1}º ${p.name} — ${p.goals} gols`),
      '',
      `🔥 *Maiores Goleadas:* ${bw}`
    ].join('\n');

    if (isMobile() && navigator.share) {
      try {
        await navigator.share({ title: `CV ${yr} — Além dos Números`, text: txt });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    copyText(txt, `Resumo ${yr} copiado para o WhatsApp!`);
  }

  // ==================== INIT ====================
  document.addEventListener('DOMContentLoaded', async () => {
    // Bloqueia pinch-to-zoom (inclusive no iOS Safari) para manter comportamento de app nativo
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });

    registerOverlay('wrapped', closeWrappedImmersive);
    registerOverlay('card', closeCardSheet);
    applyShareLabels();

    window.addEventListener('cv:share-ready', (e) => showShareReady(e.detail));
    document.getElementById('shareReadyBtn').addEventListener('click', async () => {
      if (!pendingShare) return;
      const d = pendingShare;
      hideShareReady();
      try {
        await window.CVExporter.shareFile(d.file, d.title, d.text);
        showToast('Compartilhado! 🚀');
      } catch (_) {}
    });
    document.getElementById('shareReadyClose').addEventListener('click', hideShareReady);

    mqMobile.addEventListener('change', (e) => {
      if (!e.matches && wrappedImmersive) closeWrappedImmersive();
    });
    mqSheet.addEventListener('change', (e) => {
      if (!e.matches && cardSheetOpen) closeCardSheet();
    });

    seasonsRegistry = await Loader.loadLocalSeasonsRegistry();

    populateSeasonSelector();
    ['seasonSelector', 'squadSeasonSelector'].forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      sel.addEventListener('change', (e) => {
        const val = e.target.value;
        loadAndRenderSeason(val === 'ALL' ? 'ALL' : Number(val));
        showToast(val === 'ALL' ? 'Contabilidade Global carregada! 🏆' : `Temporada ${val} carregada.`);
      });
    });

    // Tabs & nav
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic();
        switchTab(btn.dataset.tab);
      });
    });
    document.querySelectorAll('[data-season-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic();
        switchSeasonSubTab(btn.dataset.seasonSub);
      });
    });
    document.querySelectorAll('[data-more-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic();
        switchMoreSubTab(btn.dataset.moreSub);
      });
    });
    document.getElementById('brandHomeBtn').addEventListener('click', () => switchTab('agenda'));
    const openWrappedHeroBtn = document.getElementById('openWrappedHeroBtn');
    const openAwardsHeroBtn = document.getElementById('openAwardsHeroBtn');
    if (openWrappedHeroBtn) openWrappedHeroBtn.addEventListener('click', () => switchTab('wrapped'));
    if (openAwardsHeroBtn) openAwardsHeroBtn.addEventListener('click', () => switchTab('awards'));
    document.getElementById('goToSquadBtn').addEventListener('click', () => switchTab('squad'));
    document.getElementById('shareSummaryBtn').addEventListener('click', shareWhatsAppSummary);

    // Wrapped controls + swipe + PNG export
    document.getElementById('wrappedNextBtn').addEventListener('click', nextWrapped);
    document.getElementById('wrappedPrevBtn').addEventListener('click', prevWrapped);
    document.getElementById('wrappedAutoplayBtn').addEventListener('click', toggleWrappedAutoplay);
    document.getElementById('wrappedDownloadBtn').addEventListener('click', exportCurrentStory);
    bindWrappedGestures();

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (wrappedImmersive) return closeWrappedImmersive();
        if (cardSheetOpen) return closeCardSheet();
      }
      if (activeTab === 'squad' && cardSheetOpen) {
        if (e.key === 'ArrowRight') stepPlayer(1);
        if (e.key === 'ArrowLeft') stepPlayer(-1);
        return;
      }
      if (activeTab !== 'more' || activeMoreSub !== 'wrapped') return;
      if (e.key === 'ArrowRight') nextWrapped();
      if (e.key === 'ArrowLeft') prevWrapped();
    });

    // Stats filters + quick result pills
    document.getElementById('filterComp').addEventListener('change', () => {
      renderCompetitionsTable();
      renderMatchesList();
    });
    document.getElementById('filterResult').addEventListener('change', renderMatchesList);
    document.querySelectorAll('#resultPills .filter-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        const sel = document.getElementById('filterResult');
        const next = sel.value === pill.dataset.result && pill.dataset.result !== 'ALL' ? 'ALL' : pill.dataset.result;
        sel.value = next;
        haptic();
        renderMatchesList();
      });
    });
    document.getElementById('filterSearch').addEventListener('input', renderMatchesList);
    document.getElementById('resetFiltersBtn').addEventListener('click', () => {
      document.getElementById('filterComp').value = 'ALL';
      document.getElementById('filterResult').value = 'ALL';
      document.getElementById('filterSearch').value = '';
      renderCompetitionsTable();
      renderMatchesList();
    });

    // Squad & Card viewer (read-only + PNG export + mobile sheet)
    document.getElementById('cardPlayerSelect').addEventListener('change', (e) => {
      updatePlayerCard(e.target.value);
      renderScorersFullList();
    });
    document.getElementById('scorerSearch').addEventListener('input', renderScorersFullList);
    document.getElementById('cardSheetCloseBtn').addEventListener('click', () => closeCardSheet());
    document.getElementById('cardSheetBackdrop').addEventListener('click', () => closeCardSheet());
    document.getElementById('cardPrevPlayerBtn').addEventListener('click', () => stepPlayer(-1));
    document.getElementById('cardNextPlayerBtn').addEventListener('click', () => stepPlayer(1));
    bindCardSheetGestures();

    document.getElementById('downloadCardBtn').addEventListener('click', async () => {
      const raw = getSelectedPlayer();
      const player = getPlayerMerged(raw);
      const pct = analytics.totalGoals ? fmtDec((player.goals / analytics.totalGoals) * 100) : '0,0';
      const ed = activeCardEdition || getPlayerEditions(player)[0];
      const rMeta = CARD_RARITIES[ed.rarity] || CARD_RARITIES.base;
      try {
        const res = await window.CVExporter.exportPlayerCardPng(
          {
            name: player.name,
            goals: player.goals,
            pos: player.pos,
            games: player.games,
            assists: player.assists,
            photoDataUrl: ed.photoSrc || player.photoSrc
          },
          {
            crestPath: currentSeason.crestPath,
            initials: getInitials(player.name),
            subtitle: ed.subtitle || buildPlayerSubtitle(player, pct),
            totalGoals: analytics.totalGoals,
            season: currentSeason.season,
            rarity: ed.rarity,
            rarityLabel: ed.pill,
            ovr: ed.ovr,
            framePath: rMeta.frame
          }
        );
        handleExportResult(res, `Card de ${player.name}`);
      } catch (err) {
        showToast('Erro ao gerar PNG do card.');
      }
    });

    // Awards controls (3 modos — Etapa 3)
    document.querySelectorAll('[data-awards-mode]').forEach((btn) => {
      btn.addEventListener('click', () => switchAwardsMode(btn.dataset.awardsMode));
    });
    document.getElementById('voterNameInput').addEventListener('input', (e) => {
      votesState.voterName = e.target.value.trim();
      saveJson(storageKey('votes', currentSeason.season), votesState);
    });
    document.getElementById('toggleBagre').addEventListener('change', (e) => {
      votesState.includeBagre = e.target.checked;
      saveJson(storageKey('votes', currentSeason.season), votesState);
      renderAwards();
    });
    document.getElementById('clearVotesBtn').addEventListener('click', () => {
      votesState.picks = {};
      saveJson(storageKey('votes', currentSeason.season), votesState);
      renderAwards();
      showToast('Votos limpos.');
    });

    const copyBallotAction = () => {
      copyText(buildBallotText(), 'Cédula do CV Awards copiada para o WhatsApp!');
      if (typeof confetti === 'function') {
        confetti({ particleCount: 55, spread: 70, origin: { y: 0.7 }, colors: ['#B2D933', '#C8F048', '#FFFFFF'] });
      }
    };
    document.getElementById('copyBallotBtn').addEventListener('click', copyBallotAction);

    document.getElementById('sendWhatsAppBallotBtn').addEventListener('click', () => {
      const url = AwardsEngine.buildWhatsAppUrl(buildBallotText());
      window.open(url, '_blank', 'noopener,noreferrer');
      showToast('Abrindo WhatsApp com sua cédula pronta!');
    });

    document.getElementById('sendWebhookBallotBtn').addEventListener('click', async () => {
      if (!currentSeason.awardsWebhookUrl) return;
      try {
        await AwardsEngine.submitBallotToWebhook(currentSeason.awardsWebhookUrl, {
          season: currentSeason.season,
          voterName: votesState.voterName || 'Anônimo',
          picks: votesState.picks,
          submittedAt: new Date().toISOString()
        });
        showToast('Voto enviado online com sucesso!');
      } catch (err) {
        showToast('Não foi possível enviar online. Use Copiar ou Abrir no WhatsApp.');
      }
    });

    // Tally controls
    document.getElementById('runTallyBtn').addEventListener('click', () => {
      runAwardsTally(document.getElementById('tallyInputTextarea').value);
    });
    document.getElementById('loadSampleTallyBtn').addEventListener('click', () => {
      const sample = AwardsEngine.generateSampleBallots(currentSeason.season);
      document.getElementById('tallyInputTextarea').value = sample;
      runAwardsTally(sample);
    });
    document.getElementById('clearTallyBtn').addEventListener('click', () => {
      document.getElementById('tallyInputTextarea').value = '';
      tallyState = { rawText: '', result: null };
      revealedCats = {};
      saveJson(storageKey('tally', currentSeason.season), tallyState);
      renderTallyView();
      showToast('Apuração limpa.');
    });
    const copyOfficialResultsAction = () => {
      if (!tallyState.result) {
        showToast('Apure os votos antes de copiar o resultado.');
        return;
      }
      const txt = AwardsEngine.buildOfficialResultsText(currentSeason, tallyState.result, votesState.includeBagre !== false);
      copyText(txt, 'Resultado Oficial do CV Awards copiado para o WhatsApp!');
    };
    document.getElementById('copyOfficialResultsBtn').addEventListener('click', copyOfficialResultsAction);
    document.getElementById('copyBoardResultsBtn').addEventListener('click', copyOfficialResultsAction);
    document.getElementById('goToCeremonyBtn').addEventListener('click', () => switchAwardsMode('ceremony'));

    // Ceremony controls
    document.getElementById('revealAllBoardBtn').addEventListener('click', () => {
      getActiveAwardCategories().forEach((c) => { revealedCats[c.id] = true; });
      renderCeremonyView();
      showToast('Todos os vencedores revelados no Quadro Geral!');
    });
    document.getElementById('resetCeremonySealsBtn').addEventListener('click', () => {
      revealedCats = {};
      ceremonyIdx = 0;
      renderCeremonyView();
      showToast('Envelopes lacrados novamente para a cerimônia.');
    });

    // Overview mobile segmented switcher (Resumo | Evolução | Artilheiros)
    function switchOverviewPane(pane) {
      const ov = document.getElementById('tab-overview');
      if (!ov) return;
      ov.setAttribute('data-overview-pane', pane);
      document.querySelectorAll('.overview-seg-btn').forEach((btn) => {
        const active = btn.dataset.ovPane === pane;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (pane === 'evolution') {
        requestAnimationFrame(() => renderEvolutionChart());
      }
    }

    document.querySelectorAll('.overview-seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic();
        switchOverviewPane(btn.dataset.ovPane);
      });
    });

    // ==================== PWA: APP INSTALÁVEL DO CÓDIGO VERDE ====================
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    let deferredInstallPrompt = null;
    const installBanner = document.getElementById('pwaInstallBanner');
    const installBtn = document.getElementById('pwaInstallBtn');
    const installDismiss = document.getElementById('pwaInstallDismiss');
    const iosModal = document.getElementById('iosInstallModal');
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);

    function isInstallDismissed() {
      try {
        const ts = Number(localStorage.getItem('cv_pwa_dismiss_v1') || 0);
        return ts && (Date.now() - ts) < 7 * 24 * 60 * 60 * 1000;
      } catch (e) {
        return false;
      }
    }

    function maybeShowInstallBanner() {
      if (!installBanner || isStandalone || !isMobile() || isInstallDismissed()) return;
      if (deferredInstallPrompt || isIos) {
        installBanner.classList.remove('hidden');
      }
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      maybeShowInstallBanner();
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installBanner) installBanner.classList.add('hidden');
      showToast('App do Código Verde instalado! ⚽💚');
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        haptic();
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          const choice = await deferredInstallPrompt.userChoice;
          deferredInstallPrompt = null;
          if (choice && choice.outcome === 'accepted') {
            installBanner.classList.add('hidden');
          }
        } else if (iosModal) {
          iosModal.classList.remove('hidden');
        }
      });
    }

    if (installDismiss) {
      installDismiss.addEventListener('click', () => {
        installBanner.classList.add('hidden');
        try { localStorage.setItem('cv_pwa_dismiss_v1', String(Date.now())); } catch (e) {}
      });
    }

    const closeIosModal = () => iosModal && iosModal.classList.add('hidden');
    const iosCloseBtn = document.getElementById('iosInstallClose');
    const iosOkBtn = document.getElementById('iosInstallOk');
    if (iosCloseBtn) iosCloseBtn.addEventListener('click', closeIosModal);
    if (iosOkBtn) iosOkBtn.addEventListener('click', closeIosModal);
    if (iosModal) {
      iosModal.addEventListener('click', (e) => {
        if (e.target === iosModal) closeIosModal();
      });
    }

    // No iPhone/iPad Safari não existe beforeinstallprompt — mostra o banner discreto com o passo a passo
    if (isIos) maybeShowInstallBanner();

    // ==================== AGENDA DO TIME (HOME TOP-3 + ABA COMPLETA) ====================
    let agendaScopeFilter = 'upcoming';
    let agendaTypeFilter = 'ALL';

    const MONTHS_SHORT = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
    const MONTHS_LONG = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const AGENDA_TYPE_META = {
      jogo: { icon: '⚽', label: 'Jogo Oficial', cls: 'jogo' },
      rachao: { icon: '🔥', label: 'Rachão', cls: 'rachao' },
      evento: { icon: '🎉', label: 'Evento', cls: 'evento' }
    };

    function parseLocalIsoDate(iso) {
      if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
      const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
      return new Date(y, m - 1, d);
    }

    function todayIsoStr() {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    }

    function escAg(str) {
      return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function renderAgendaCardHtml(item, compact) {
      const dt = parseLocalIsoDate(item.date);
      const dayNum = dt ? String(dt.getDate()).padStart(2, '0') : '--';
      const monShort = dt ? MONTHS_SHORT[dt.getMonth()] : '---';
      const wday = dt ? WEEKDAYS_PT[dt.getDay()] : '';
      const meta = AGENDA_TYPE_META[item.type] || AGENDA_TYPE_META.jogo;
      const isPast = item.date && item.date < todayIsoStr();
      const mapsHref = item.mapsUrl || (item.location ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.location)}` : '');

      return `
        <article class="agenda-item ${isPast ? 'is-past' : ''} ${compact ? 'is-compact' : ''}">
          <div class="agenda-date-box">
            <span class="agenda-date-mon">${monShort}</span>
            <strong class="agenda-date-day tabular-nums">${dayNum}</strong>
            <span class="agenda-date-wk">${wday}</span>
          </div>
          <div class="agenda-item-body">
            <div class="agenda-item-tags">
              <span class="agenda-type-pill ${meta.cls}">${meta.icon} ${meta.label}</span>
              ${item.comp ? `<span class="comp-pill">${escAg(item.comp)}</span>` : ''}
              ${item.time ? `<span class="agenda-time-tag tabular-nums">🕐 ${escAg(item.time)}</span>` : ''}
            </div>
            <h3 class="agenda-item-title">${escAg(item.title)}</h3>
            ${item.location ? `<div class="agenda-item-loc">📍 ${escAg(item.location)}</div>` : ''}
            ${item.notes && !compact ? `<div class="agenda-item-notes">${escAg(item.notes)}</div>` : ''}
            ${mapsHref && !compact ? `
              <div class="agenda-item-actions">
                <a href="${escAg(mapsHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">🗺️ Abrir Mapa</a>
              </div>
            ` : ''}
          </div>
        </article>
      `;
    }

    window.renderAgendaSection = function renderAgendaSectionImpl() {
      const items = (currentSeason && Array.isArray(currentSeason.agenda)) ? currentSeason.agenda.slice() : [];
      const today = todayIsoStr();
      const upcoming = items.filter((it) => !it.date || it.date >= today);

      // 1. Home Top-3 Card
      const homeCard = document.getElementById('homeAgendaCard');
      const homeList = document.getElementById('homeAgendaList');
      if (homeCard && homeList) {
        const top3 = upcoming.slice(0, 3);
        const headingEl = homeCard.querySelector('.hero-heading');
        homeCard.classList.toggle('is-empty', top3.length === 0);
        if (!top3.length) {
          if (headingEl) headingEl.innerHTML = `📅 Sem compromissos futuros na agenda`;
          homeList.innerHTML = '';
        } else {
          if (headingEl) headingEl.innerHTML = `📅 Próximos <span class="accent">Compromissos</span>`;
          homeList.innerHTML = top3.map((it) => renderAgendaCardHtml(it, true)).join('');
        }
      }

      // 2. Dedicated Full-Year Agenda Tab
      const heading = document.getElementById('agendaHeading');
      const badge = document.getElementById('agendaCountBadge');
      const fullList = document.getElementById('agendaFullList');
      if (!fullList) return;

      const yrLabel = currentSeason && currentSeason.isAllTime ? (currentSeason.seasonRange || '2023–2026') : (currentSeason ? currentSeason.season : 2026);
      if (heading) heading.textContent = `📅 Agenda Oficial ${yrLabel}`;
      if (badge) badge.textContent = `${items.length} ${items.length === 1 ? 'compromisso' : 'compromissos'}`;

      const filtered = items.filter((it) => {
        if (agendaScopeFilter === 'upcoming' && it.date && it.date < today) return false;
        if (agendaScopeFilter === 'past' && (!it.date || it.date >= today)) return false;
        if (agendaTypeFilter !== 'ALL' && (it.type || 'jogo') !== agendaTypeFilter) return false;
        return true;
      });

      if (!filtered.length) {
        fullList.innerHTML = `<div class="agenda-empty-inline" style="padding:28px 16px;">Nenhum compromisso encontrado neste filtro.</div>`;
        return;
      }

      // Group chronologically by Month/Year
      const groups = new Map();
      filtered.forEach((it) => {
        const dt = parseLocalIsoDate(it.date);
        const key = dt ? `${MONTHS_LONG[dt.getMonth()]} ${dt.getFullYear()}` : 'Data a definir';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(it);
      });

      fullList.innerHTML = Array.from(groups.entries()).map(([monthLabel, list]) => `
        <div class="agenda-month-group">
          <div class="agenda-month-head">${monthLabel} <span>(${list.length})</span></div>
          <div class="agenda-month-items">${list.map((it) => renderAgendaCardHtml(it, false)).join('')}</div>
        </div>
      `).join('');

      if (window.renderArtesSection) window.renderArtesSection();
    };

    const goToAgendaBtn = document.getElementById('goToAgendaBtn');
    if (goToAgendaBtn) goToAgendaBtn.addEventListener('click', () => {
      switchAgendaSubTab('compromissos');
      switchTab('agenda');
    });

    // ==================== GALERIA DE ARTES & AVISOS ====================
    const DEFAULT_ARTES_2026 = [
      {
        id: 'arte-final-ouro-ii-paulista',
        season: 2026,
        category: 'confronto',
        title: 'Final Ouro II — Código Verde × Paulista',
        caption: 'Pepe Mujica 35+ • Dia 06/12 às 15h • Campo Ipiranguinha (Guarulhos) — Rua Pedro Álvares Cabral, 304',
        image: 'assets/artes/final-ouro-ii-paulista.jpg',
        featured: true,
        createdAt: '2026-12-05T18:55:00.000Z'
      }
    ];
    const ARTE_CAT_META = {
      confronto: { icon: '⚔️', label: 'Confronto' },
      tabela: { icon: '📊', label: 'Tabela' },
      aviso: { icon: '📢', label: 'Aviso' }
    };
    const SEEN_ARTES_KEY = 'cv_seen_artes_v1';
    const DISMISSED_NOTIFS_KEY = 'cv_dismissed_notifs_v1';
    let activeAgendaSub = 'compromissos';
    let arteCatFilter = 'ALL';
    let lightboxArte = null;

    function getDismissedNotifs() {
      try {
        const arr = JSON.parse(localStorage.getItem(DISMISSED_NOTIFS_KEY) || '[]');
        return new Set(Array.isArray(arr) ? arr.map(String) : []);
      } catch (e) {
        return new Set();
      }
    }

    function dismissNotif(id) {
      try {
        const set = getDismissedNotifs();
        set.add(String(id));
        localStorage.setItem(DISMISSED_NOTIFS_KEY, JSON.stringify(Array.from(set).slice(-80)));
      } catch (e) {}
      renderHomeNotifications();
    }

    function getSeenArteIds() {
      try {
        const arr = JSON.parse(localStorage.getItem(SEEN_ARTES_KEY) || '[]');
        return new Set(Array.isArray(arr) ? arr.map(String) : []);
      } catch (e) {
        return new Set();
      }
    }

    function markArtesSeen(ids) {
      if (!ids || !ids.length) return;
      try {
        const seen = getSeenArteIds();
        ids.forEach((id) => seen.add(String(id)));
        localStorage.setItem(SEEN_ARTES_KEY, JSON.stringify(Array.from(seen).slice(-80)));
      } catch (e) {}
      updateUnreadArtesIndicators();
    }

    function isArteActiveOnHome(arte, today) {
      if (!arte) return false;
      const exp = String(arte.expiresAt || '').trim().slice(0, 10);
      if (exp && /^\d{4}-\d{2}-\d{2}$/.test(exp) && today > exp) return false;
      return true;
    }

    function updateUnreadArtesIndicators() {
      const today = todayIsoStr();
      const list = getSeasonArtes().filter((a) => isArteActiveOnHome(a, today));
      const seen = getSeenArteIds();
      const unseen = list.filter((a) => !seen.has(String(a.id)));
      const hasNew = unseen.length > 0;

      document.querySelectorAll('[data-tab="more"]').forEach((btn) => {
        btn.classList.toggle('has-unread-arte', hasNew);
      });
      const subArtesBtn = document.querySelector('[data-more-sub="artes"]');
      if (subArtesBtn) subArtesBtn.classList.toggle('has-unread-arte', hasNew);

      const agCard = document.getElementById('agendaFeaturedArteCard');
      const newBadge = document.getElementById('agendaArteNewBadge');
      if (agCard) agCard.classList.toggle('is-new', hasNew);
      if (newBadge) {
        if (hasNew) {
          const firstCat = (unseen[0] && unseen[0].category) || 'confronto';
          newBadge.textContent = firstCat === 'aviso' ? '📢 NOVO AVISO' : (firstCat === 'tabela' ? '📊 NOVA TABELA' : '🔥 NOVA ARTE');
          newBadge.classList.remove('hidden');
        } else {
          newBadge.classList.add('hidden');
        }
      }
    }

    function renderHomeNotifications() {
      const wrap = document.getElementById('homeNotifications');
      if (!wrap) return;
      const dismissed = getDismissedNotifs();
      const seenArtes = getSeenArteIds();
      const today = todayIsoStr();

      const artes = getSeasonArtes().filter((a) => isArteActiveOnHome(a, today));
      const notifs = [];

      // Na tela inicial (Agenda), exibimos apenas Avisos e Tabelas ativos para não duplicar a agenda de jogos logo abaixo
      artes.forEach((a) => {
        if (a.category !== 'aviso' && a.category !== 'tabela') return;
        const nid = `arte:${a.id}`;
        if (dismissed.has(nid)) return;
        notifs.push({
          id: nid,
          icon: a.category === 'aviso' ? '📢' : '📊',
          badge: a.category === 'aviso' ? 'AVISO' : 'TABELA',
          title: a.title || (a.category === 'aviso' ? 'Novo Aviso Oficial' : 'Tabela Atualizada'),
          extra: a.caption || '',
          isNew: !seenArtes.has(String(a.id)),
          actionLabel: 'Abrir →',
          onOpen: () => openArteLightbox(a)
        });
      });

      if (!notifs.length) {
        wrap.classList.add('hidden');
        wrap.innerHTML = '';
        return;
      }

      const visible = notifs.slice(0, 3);
      const hiddenCount = notifs.length - visible.length;
      wrap.classList.remove('hidden');
      wrap.innerHTML = visible.map((n, i) => `
        <div class="home-notif-bar ${n.isNew ? 'is-new' : ''}">
          <button type="button" class="home-notif-main" data-notif-open="${i}">
            <span class="home-notif-icon" aria-hidden="true">${n.icon}</span>
            <span class="home-notif-copy">
              <span class="home-notif-head">
                ${n.isNew ? `<span class="home-notif-dot" aria-hidden="true"></span>` : ''}
                <span class="home-notif-badge">${escAg(n.badge)}</span>
                <strong class="home-notif-title">${escAg(n.title)}</strong>
              </span>
              ${n.extra ? `<span class="home-notif-sub">${escAg(n.extra)}</span>` : ''}
            </span>
            <span class="home-notif-cta">${escAg(n.actionLabel)}</span>
          </button>
          <button type="button" class="home-notif-close" data-notif-dismiss="${escAg(n.id)}" aria-label="Dispensar notificação">✕</button>
        </div>
      `).join('') + (hiddenCount > 0 ? `
        <button type="button" class="home-notif-more" id="homeNotifMoreBtn">+ ${hiddenCount} ${hiddenCount === 1 ? 'outro aviso' : 'outros avisos'} em Artes →</button>
      ` : '');

      wrap.querySelectorAll('[data-notif-open]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = visible[Number(btn.dataset.notifOpen)];
          if (item && item.onOpen) item.onOpen();
        });
      });
      wrap.querySelectorAll('[data-notif-dismiss]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          dismissNotif(btn.dataset.notifDismiss);
        });
      });
      const moreBtn = document.getElementById('homeNotifMoreBtn');
      if (moreBtn) moreBtn.addEventListener('click', () => switchTab('artes'));
    }

    function switchAgendaSubTab(sub) {
      if (sub === 'artes') {
        switchTab('artes');
      } else {
        switchTab('agenda');
      }
    }

    window.markSeasonArtesSeen = () => markArtesSeen(getSeasonArtes().map((a) => a.id));

    function getSeasonArtes() {
      const fromData = (currentSeason && Array.isArray(currentSeason.artes)) ? currentSeason.artes : [];
      if (fromData.length) return fromData;
      const yr = currentSeason ? Number(currentSeason.season) : 2026;
      if (yr === 2026 || (currentSeason && currentSeason.isAllTime)) return DEFAULT_ARTES_2026;
      return [];
    }

    async function shareOrDownloadArte(arte, forceDownload) {
      if (!arte || !arte.image) return;
      const slug = String(arte.title || 'arte-cv').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'arte-cv';
      const fileName = `${slug}.jpg`;
      try {
        const res = await fetch(arte.image, { mode: 'cors' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const mime = blob.type || 'image/jpeg';
        const ext = mime.includes('png') ? 'png' : (mime.includes('webp') ? 'webp' : 'jpg');
        const finalName = `${slug}.${ext}`;

        if (!forceDownload && navigator.share && navigator.canShare) {
          const file = new File([blob], finalName, { type: mime });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: arte.title || 'Código Verde',
              text: arte.caption || arte.title || 'Código Verde'
            });
            return;
          }
        }
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = finalName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
        showToast('Arte baixada!');
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        window.open(arte.image, '_blank', 'noopener,noreferrer');
        showToast('Arte aberta em nova aba para salvar/compartilhar.');
      }
    }

    function openArteLightbox(arte) {
      if (!arte) return;
      lightboxArte = arte;
      markArtesSeen([arte.id]);
      const modal = document.getElementById('arteLightboxModal');
      if (!modal) return;
      const cm = ARTE_CAT_META[arte.category] || ARTE_CAT_META.confronto;
      document.getElementById('arteLightboxCat').textContent = `${cm.icon} ${cm.label}`;
      document.getElementById('arteLightboxTitle').textContent = arte.title || 'Arte Oficial CV';
      const img = document.getElementById('arteLightboxImg');
      img.src = arte.image;
      img.alt = arte.title || 'Arte Oficial CV';
      const cap = document.getElementById('arteLightboxCaption');
      cap.textContent = arte.caption || '';
      cap.classList.toggle('hidden', !arte.caption);
      modal.classList.remove('hidden');
    }

    function closeArteLightbox() {
      const modal = document.getElementById('arteLightboxModal');
      if (modal) modal.classList.add('hidden');
      lightboxArte = null;
    }

    window.renderArtesSection = function renderArtesSectionImpl() {
      const list = getSeasonArtes();
      const tabCount = document.getElementById('artesTabCount');
      const countBadge = document.getElementById('artesCountBadge');
      if (tabCount) tabCount.textContent = String(list.length);
      if (countBadge) countBadge.textContent = `${list.length} ${list.length === 1 ? 'arte' : 'artes'}`;

      // 1. Destaque da Arte do Próximo Evento no topo da aba Agenda (respeita data limite)
      const agCard = document.getElementById('agendaFeaturedArteCard');
      const today = todayIsoStr();
      const activeList = list.filter((a) => isArteActiveOnHome(a, today));
      const featured = activeList.find((a) => a.featured) || activeList[0] || null;
      if (agCard) {
        if (!featured) {
          agCard.classList.add('hidden');
        } else {
          const cm = ARTE_CAT_META[featured.category] || ARTE_CAT_META.confronto;
          agCard.classList.remove('hidden');
          const img = document.getElementById('agendaArteImg');
          if (img) { img.src = featured.image; img.alt = featured.title || 'Arte do Próximo Evento'; }
          const catEl = document.getElementById('agendaArteCatPill');
          if (catEl) catEl.textContent = `${cm.icon} ${cm.label}`;
          const titleEl = document.getElementById('agendaArteTitle');
          if (titleEl) titleEl.textContent = featured.title || 'Arte Oficial CV';
          const capEl = document.getElementById('agendaArteCaption');
          if (capEl) {
            capEl.textContent = featured.caption || 'Toque na arte para ver em tela cheia ou compartilhar no WhatsApp e Stories.';
          }
          const openFn = () => openArteLightbox(featured);
          const shareFn = () => { markArtesSeen([featured.id]); shareOrDownloadArte(featured, false); };
          const thumbBtn = document.getElementById('agendaArteThumbBtn');
          const viewBtn = document.getElementById('agendaArteViewBtn');
          const shareBtn = document.getElementById('agendaArteShareBtn');
          if (thumbBtn) thumbBtn.onclick = openFn;
          if (viewBtn) viewBtn.onclick = openFn;
          if (shareBtn) shareBtn.onclick = shareFn;
        }
      }
      renderHomeNotifications();
      updateUnreadArtesIndicators();

      // 2. Gallery Grid inside Agenda & Artes
      const grid = document.getElementById('artesGalleryGrid');
      if (!grid) return;
      const filtered = list.filter((a) => arteCatFilter === 'ALL' || (a.category || 'confronto') === arteCatFilter);
      if (!filtered.length) {
        grid.innerHTML = `<div class="agenda-empty-inline" style="grid-column:1/-1;padding:28px 16px;">Nenhuma arte publicada nesta categoria ainda.</div>`;
        return;
      }

      grid.innerHTML = filtered.map((a) => {
        const cm = ARTE_CAT_META[a.category] || ARTE_CAT_META.confronto;
        return `
          <article class="arte-card">
            <button type="button" class="arte-card-media" data-arte-open="${escAg(a.id)}" aria-label="Ampliar ${escAg(a.title || 'arte')}">
              <img src="${escAg(a.image)}" alt="${escAg(a.title || 'Arte Oficial')}" loading="lazy" />
              ${a.featured ? `<span class="arte-featured-badge">★ Destaque</span>` : ''}
            </button>
            <div class="arte-card-body">
              <span class="agenda-type-badge ${a.category === 'tabela' ? 'rachao' : a.category === 'aviso' ? 'evento' : 'jogo'}">${cm.icon} ${cm.label}</span>
              <h3 class="arte-card-title">${escAg(a.title || 'Arte Oficial CV')}</h3>
              ${a.caption ? `<p class="arte-card-caption">${escAg(a.caption)}</p>` : ''}
              <div class="arte-card-actions">
                <button type="button" class="btn btn-primary btn-sm" style="flex:1;" data-arte-share="${escAg(a.id)}">📲 Compartilhar</button>
                <button type="button" class="btn btn-secondary btn-sm" data-arte-dl="${escAg(a.id)}" aria-label="Baixar arte">⬇️</button>
              </div>
            </div>
          </article>
        `;
      }).join('');

      grid.querySelectorAll('[data-arte-open]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = list.find((x) => String(x.id) === btn.dataset.arteOpen);
          if (item) openArteLightbox(item);
        });
      });
      grid.querySelectorAll('[data-arte-share]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = list.find((x) => String(x.id) === btn.dataset.arteShare);
          if (item) shareOrDownloadArte(item, false);
        });
      });
      grid.querySelectorAll('[data-arte-dl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = list.find((x) => String(x.id) === btn.dataset.arteDl);
          if (item) shareOrDownloadArte(item, true);
        });
      });
    };

    document.querySelectorAll('[data-agenda-sub]').forEach((btn) => {
      btn.addEventListener('click', () => switchAgendaSubTab(btn.dataset.agendaSub));
    });
    document.querySelectorAll('[data-arte-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        arteCatFilter = btn.dataset.arteCat;
        document.querySelectorAll('[data-arte-cat]').forEach((b) => b.classList.toggle('active', b.dataset.arteCat === arteCatFilter));
        window.renderArtesSection();
      });
    });

    const arteLbModal = document.getElementById('arteLightboxModal');
    const arteLbClose = document.getElementById('arteLightboxClose');
    const arteLbShare = document.getElementById('arteLightboxShareBtn');
    const arteLbDl = document.getElementById('arteLightboxDownloadBtn');
    if (arteLbClose) arteLbClose.addEventListener('click', closeArteLightbox);
    if (arteLbModal) arteLbModal.addEventListener('click', (e) => { if (e.target === arteLbModal) closeArteLightbox(); });
    if (arteLbShare) arteLbShare.addEventListener('click', () => shareOrDownloadArte(lightboxArte, false));
    if (arteLbDl) arteLbDl.addEventListener('click', () => shareOrDownloadArte(lightboxArte, true));

    // ==================== MODAL SOBRE (CBT STUDIO & SOLUÇÕES) ====================
    const aboutModal = document.getElementById('aboutModal');
    const openAboutBtn = document.getElementById('openAboutBtn');
    const aboutCloseBtn = document.getElementById('aboutModalClose');
    const aboutCopyBtn = document.getElementById('aboutCopyEmailBtn');
    if (openAboutBtn && aboutModal) {
      openAboutBtn.addEventListener('click', () => aboutModal.classList.remove('hidden'));
    }
    if (aboutCloseBtn && aboutModal) {
      aboutCloseBtn.addEventListener('click', () => aboutModal.classList.add('hidden'));
    }
    if (aboutModal) {
      aboutModal.addEventListener('click', (e) => { if (e.target === aboutModal) aboutModal.classList.add('hidden'); });
    }
    if (aboutCopyBtn) {
      aboutCopyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText('cbtstudio.app@gmail.com');
          showToast('E-mail copiado: cbtstudio.app@gmail.com');
        } catch (e) {
          showToast('Contato: cbtstudio.app@gmail.com');
        }
      });
    }

    document.querySelectorAll('[data-ag-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        agendaScopeFilter = btn.dataset.agScope;
        document.querySelectorAll('[data-ag-scope]').forEach((b) => b.classList.toggle('active', b.dataset.agScope === agendaScopeFilter));
        window.renderAgendaSection();
      });
    });

    document.querySelectorAll('[data-ag-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        agendaTypeFilter = btn.dataset.agType;
        document.querySelectorAll('[data-ag-type]').forEach((b) => b.classList.toggle('active', b.dataset.agType === agendaTypeFilter));
        window.renderAgendaSection();
      });
    });

    // Ponte leve para o Painel ADM integrado (js/admin-app.js) e Estúdio de Cartas (js/card-studio.js)
    window.CVApp = {
      getSheetsApiUrl: () => Loader.getActiveSheetsUrl(seasonsRegistry),
      getActiveSeason: () => (currentSeason && currentSeason.isAllTime ? 'ALL' : (currentSeason ? currentSeason.season : seasonsRegistry.defaultSeason)),
      getAvailableSeasons: () => (seasonsRegistry && seasonsRegistry.seasons ? seasonsRegistry.seasons.map((s) => s.year) : [2026]),
      getStudioContext: () => {
        const gp = (currentSeason && Array.isArray(currentSeason.matches))
          ? currentSeason.matches.reduce((acc, m) => acc + Number(m.gf || 0), 0)
          : 0;
        return {
          season: currentSeason ? currentSeason.season : seasonsRegistry.defaultSeason,
          seasonLabel: currentSeason && currentSeason.isAllTime ? (currentSeason.seasonRange || '2023–2026') : String(currentSeason ? currentSeason.season : 2026),
          isAllTime: Boolean(currentSeason && currentSeason.isAllTime),
          totalGoals: gp,
          squad: (currentSeason && currentSeason.squad) ? currentSeason.squad.slice() : [],
          computeOvr: (p) => computePlayerOvr(p)
        };
      },
      showToast,
      reloadPublicApp: async () => {
        const target = currentSeason ? currentSeason.season : seasonsRegistry.defaultSeason;
        await loadAndRenderSeason(target);
      }
    };

    // Boot instantâneo com cache/JSON local (evita tela inicial vazia aguardando Apps Script)
    const defaultEntry = (seasonsRegistry.seasons || []).find((s) => Number(s.year) === Number(seasonsRegistry.defaultSeason))
      || (seasonsRegistry.seasons && seasonsRegistry.seasons[0]);
    const instantData = defaultEntry ? await Loader.loadCachedOrStaticSeasonData(defaultEntry) : null;
    if (instantData) {
      applySeasonData(instantData);
    }

    const initialHash = window.location.hash.replace('#', '');
    if (initialHash === 'admin' && window.CVAdmin && window.CVAdmin.open) {
      window.CVAdmin.open();
    } else if (VALID_TABS.includes(initialHash) || LEGACY_TAB_MAP[initialHash]) {
      switchTab(initialHash, false);
    }

    // Sincronização ao vivo em segundo plano com a Planilha Google
    (async () => {
      try {
        const freshRegistry = await Loader.loadSeasonsRegistry();
        seasonsRegistry = freshRegistry;
        populateSeasonSelector();
        const activeTarget = currentSeason
          ? (currentSeason.isAllTime ? 'ALL' : currentSeason.season)
          : seasonsRegistry.defaultSeason;
        await loadAndRenderSeason(activeTarget);
      } catch (e) {
        if (!currentSeason) {
          await loadAndRenderSeason(seasonsRegistry.defaultSeason);
        }
      }
    })();
  });
})();
