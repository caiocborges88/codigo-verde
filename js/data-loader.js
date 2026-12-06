/**
 * Camada de Dados Multi-Temporada & Motor de Estatísticas Dinâmicas
 * Carrega data/seasons.json + data/<ano>.json (com fallback offline para window.SEASON_2026)
 */
(function () {
  function matchResult(m) {
    if (m.gf > m.ga) return 'V';
    if (m.gf === m.ga) return 'E';
    return 'D';
  }

  function calcStats(list) {
    let v = 0, e = 0, d = 0, gp = 0, gc = 0, cleanSheets = 0, scoredMatches = 0;
    let penTotal = 0, penWins = 0, penLosses = 0;

    list.forEach((m) => {
      const r = matchResult(m);
      if (r === 'V') v++;
      else if (r === 'E') e++;
      else d++;
      gp += m.gf;
      gc += m.ga;
      if (m.ga === 0) cleanSheets++;
      if (m.gf > 0) scoredMatches++;
      if (m.pen) {
        penTotal++;
        if (m.pen.cv > m.pen.opp) penWins++;
        else penLosses++;
      }
    });

    const j = list.length;
    const pts = v * 3 + e;
    const maxPts = j * 3;
    const aprov = maxPts > 0 ? (pts / maxPts) * 100 : 0;
    const avgGF = j > 0 ? gp / j : 0;
    const avgGA = j > 0 ? gc / j : 0;
    const pctPointed = j > 0 ? ((v + e) / j) * 100 : 0;

    return {
      j, v, e, d, gp, gc, sg: gp - gc, pts, maxPts, aprov,
      avgGF, avgGA, cleanSheets, scoredMatches, pctPointed,
      penTotal, penWins, penLosses
    };
  }

  function computeSeasonAnalytics(seasonData) {
    const matches = seasonData.matches || [];
    const squad = seasonData.squad || [];
    const overall = calcStats(matches);
    const totalGoals = overall.gp;

    // Halves
    const splitIdx = Math.floor(matches.length / 2);
    const firstHalfList = matches.slice(0, splitIdx);
    const secondHalfList = matches.slice(splitIdx);
    const firstHalf = { ...calcStats(firstHalfList), startId: firstHalfList[0]?.id || 1, endId: firstHalfList[firstHalfList.length - 1]?.id || splitIdx };
    const secondHalf = { ...calcStats(secondHalfList), startId: secondHalfList[0]?.id || splitIdx + 1, endId: secondHalfList[secondHalfList.length - 1]?.id || matches.length };

    // Streaks
    let curUnb = 0, curUnbStart = 0;
    let bestUnb = { len: 0, start: null, end: null };
    let curWin = 0, curWinStart = 0;
    let bestWin = { len: 0, start: null, end: null, gf: 0, ga: 0 };

    matches.forEach((m, idx) => {
      const r = matchResult(m);
      if (r !== 'D') {
        if (curUnb === 0) curUnbStart = idx;
        curUnb++;
        if (curUnb > bestUnb.len) {
          bestUnb = { len: curUnb, start: matches[curUnbStart], end: m };
        }
      } else {
        curUnb = 0;
      }

      if (r === 'V') {
        if (curWin === 0) curWinStart = idx;
        curWin++;
        if (curWin > bestWin.len) {
          const slice = matches.slice(curWinStart, idx + 1);
          bestWin = {
            len: curWin,
            start: matches[curWinStart],
            end: m,
            gf: slice.reduce((a, x) => a + x.gf, 0),
            ga: slice.reduce((a, x) => a + x.ga, 0)
          };
        }
      } else {
        curWin = 0;
      }
    });

    // Closing scoring streak
    let closingScoring = 0;
    for (let i = matches.length - 1; i >= 0; i--) {
      if (matches[i].gf > 0) closingScoring++;
      else break;
    }

    // Competitions breakdown
    const compMap = {};
    matches.forEach((m) => {
      if (!compMap[m.comp]) compMap[m.comp] = [];
      compMap[m.comp].push(m);
    });
    const competitions = Object.entries(compMap)
      .map(([comp, list]) => ({ comp, ...calcStats(list) }))
      .sort((a, b) => b.j - a.j || b.pts - a.pts);

    const bestComp = [...competitions]
      .filter((c) => c.j >= 3)
      .sort((a, b) => b.aprov - a.aprov)[0] || competitions[0] || null;

    // Biggest wins
    const biggestWins = [...matches]
      .filter((m) => m.gf > m.ga)
      .sort((a, b) => (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.id - b.id)
      .slice(0, 3);

    // Opponent head-to-head
    const oppMap = {};
    matches.forEach((m) => {
      if (!oppMap[m.opp]) oppMap[m.opp] = [];
      oppMap[m.opp].push(m);
    });
    const opponents = Object.entries(oppMap).map(([opp, list]) => ({ opp, ...calcStats(list) }));
    const perfectOpponents = opponents
      .filter((o) => o.j >= 2 && o.v === o.j)
      .sort((a, b) => b.v - a.v || b.sg - a.sg)
      .slice(0, 3);

    // Scorers sorted
    const scorers = [...squad]
      .filter((p) => (p.goals || 0) > 0)
      .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name, 'pt-BR'));

    const topDuoGoals = (scorers[0]?.goals || 0) + (scorers[1]?.goals || 0);

    return {
      overall,
      totalGoals,
      firstHalf,
      secondHalf,
      streaks: {
        unbeaten: bestUnb,
        wins: bestWin,
        closingScoring,
        closingStartId: matches[matches.length - closingScoring]?.id || 1
      },
      competitions,
      bestComp,
      biggestWins,
      perfectOpponents,
      scorers,
      topDuo: {
        names: [scorers[0]?.name, scorers[1]?.name].filter(Boolean).join(' + '),
        goals: topDuoGoals,
        pct: totalGoals > 0 ? (topDuoGoals / totalGoals) * 100 : 0
      }
    };
  }

  const SHEETS_URL_KEY = 'cv_sheets_api_url_v1';

  function getLocalSheetsUrl() {
    try {
      return (localStorage.getItem(SHEETS_URL_KEY) || '').trim();
    } catch (e) {
      return '';
    }
  }

  function setLocalSheetsUrl(url) {
    try {
      const clean = String(url || '').trim();
      if (clean) localStorage.setItem(SHEETS_URL_KEY, clean);
      else localStorage.removeItem(SHEETS_URL_KEY);
    } catch (e) {}
  }

  function getActiveSheetsUrl(registry) {
    return (registry && registry.sheetsApiUrl) ? String(registry.sheetsApiUrl).trim() : '';
  }

  function normalizeDrivePhotoUrl(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    const m1 = val.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (m1) return `https://lh3.googleusercontent.com/d/${m1[1]}=s800`;
    const m2 = val.match(/drive\.google\.com\/(?:open|uc)\?.*id=([a-zA-Z0-9_-]+)/);
    if (m2) return `https://lh3.googleusercontent.com/d/${m2[1]}=s800`;
    return val;
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 6500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { cache: 'no-cache', signal: controller.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function buildSheetsEndpoint(baseUrl, params) {
    const sep = baseUrl.includes('?') ? '&' : '?';
    const qs = Object.entries(params)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    return `${baseUrl}${sep}${qs}`;
  }

  const REGISTRY_CACHE_KEY = 'cv_sheets_registry_v1';

  async function loadLocalSeasonsRegistry() {
    let localRegistry = {
      club: { name: 'Código Verde', shortName: 'CV', crestPath: 'assets/escudo-cv.png' },
      sheetsApiUrl: '',
      defaultSeason: 2026,
      seasons: [
        { year: 2026, label: 'Temporada 2026', title: 'CV 2026 — Além dos Números', file: 'data/2026.json', active: true }
      ]
    };

    if (!window.CV_STANDALONE_PREVIEW) {
      try {
        const res = await fetch('data/seasons.json', { cache: 'no-cache' });
        if (res.ok) localRegistry = await res.json();
      } catch (e) {}
    }

    const sheetsUrl = getActiveSheetsUrl(localRegistry);
    try {
      const cachedRaw = localStorage.getItem(REGISTRY_CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Array.isArray(cached.seasons) && cached.seasons.length) {
          return { ...localRegistry, ...cached, sheetsApiUrl: sheetsUrl, _registrySource: 'google-sheets-cache' };
        }
      }
    } catch (e) {}

    return { ...localRegistry, sheetsApiUrl: sheetsUrl, _registrySource: 'static-json' };
  }

  async function loadSeasonsRegistry() {
    const baseRegistry = await loadLocalSeasonsRegistry();
    const sheetsUrl = getActiveSheetsUrl(baseRegistry);
    if (sheetsUrl) {
      try {
        const remote = await fetchJsonWithTimeout(buildSheetsEndpoint(sheetsUrl, { action: 'seasons' }), 6500);
        if (remote && Array.isArray(remote.seasons) && remote.seasons.length) {
          // Mescla temporadas locais (ex.: arquivo histórico 2023-2025) com as da Planilha Google
          const byYear = new Map();
          (baseRegistry.seasons || []).forEach((s) => byYear.set(Number(s.year), s));
          remote.seasons.forEach((s) => {
            const yr = Number(s.year);
            const prev = byYear.get(yr) || {};
            byYear.set(yr, { ...prev, ...s, year: yr, file: prev.file || `data/${yr}.json` });
          });
          const mergedSeasons = Array.from(byYear.values()).sort((a, b) => b.year - a.year);
          const merged = {
            ...baseRegistry,
            ...remote,
            seasons: mergedSeasons,
            sheetsApiUrl: sheetsUrl,
            _registrySource: 'google-sheets'
          };
          try {
            localStorage.setItem(REGISTRY_CACHE_KEY, JSON.stringify({
              ...remote,
              seasons: mergedSeasons
            }));
          } catch (e) {}
          return merged;
        }
      } catch (e) {
        // Fallback silencioso para o registro local
      }
    }

    return baseRegistry;
  }

  async function loadCachedOrStaticSeasonData(seasonEntry) {
    const year = seasonEntry.year;
    const cacheKey = `cv_sheets_cache_${year}_v1`;
    try {
      const cachedRaw = localStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Array.isArray(cached.matches) && cached.matches.length > 0) {
          cached._dataSource = 'google-sheets-cache';
          return cached;
        }
      }
    } catch (_) {}

    if (!window.CV_STANDALONE_PREVIEW) {
      try {
        const res = await fetch(seasonEntry.file, { cache: 'no-cache' });
        if (res.ok) {
          const data = await res.json();
          data._dataSource = 'static-json';
          return data;
        }
      } catch (e) {}
    }

    if (window.SEASON_2026 && Number(year) === 2026) {
      const copy = JSON.parse(JSON.stringify(window.SEASON_2026));
      copy._dataSource = 'offline-fallback';
      return copy;
    }
    return null;
  }

  async function loadSeasonData(seasonEntry, registry) {
    const year = seasonEntry.year;
    const cacheKey = `cv_sheets_cache_${year}_v1`;
    const sheetsUrl = getActiveSheetsUrl(registry);

    // 1. Tenta buscar ao vivo na Planilha Privada (Google Apps Script) se configurada e se tiver jogos daquele ano
    if (sheetsUrl) {
      try {
        const live = await fetchJsonWithTimeout(buildSheetsEndpoint(sheetsUrl, { season: year }), 7000);
        if (live && !live.error && Array.isArray(live.matches) && live.matches.length > 0) {
          live.squad = (live.squad || []).map((p) => ({
            ...p,
            photo: p.photo ? normalizeDrivePhotoUrl(p.photo) : null
          }));
          live.specialCards = (live.specialCards || []).map((c) => ({
            ...c,
            photo: c.photo ? normalizeDrivePhotoUrl(c.photo) : null
          }));
          live._dataSource = 'google-sheets';
          live._syncedAt = new Date().toISOString();
          try {
            localStorage.setItem(cacheKey, JSON.stringify(live));
          } catch (e) {}
          return live;
        }
      } catch (e) {
        // Tenta cache recente da planilha antes de cair para o JSON estático
        try {
          const cachedRaw = localStorage.getItem(cacheKey);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            cached._dataSource = 'google-sheets-cache';
            return cached;
          }
        } catch (_) {}
      }
    }

    // 2. Fallback para JSON estático local (data/2026.json)
    if (!window.CV_STANDALONE_PREVIEW) {
      try {
        const res = await fetch(seasonEntry.file, { cache: 'no-cache' });
        if (res.ok) {
          const data = await res.json();
          data._dataSource = 'static-json';
          return data;
        }
      } catch (e) {}
    }

    // 3. Fallback offline (file:// ou prévia standalone)
    if (window.SEASON_2026 && Number(year) === 2026) {
      const copy = JSON.parse(JSON.stringify(window.SEASON_2026));
      copy._dataSource = 'offline-fallback';
      return copy;
    }
    throw new Error('Não foi possível carregar os dados da temporada ' + year);
  }

  function canonicalPlayerName(raw) {
    const clean = String(raw || '').trim();
    const low = clean.toLowerCase();
    if (low === 'davizinho' || low === 'davi') return 'Davi';
    if (low === 'peixinho' || low === 'vini peixinho') return 'Vini Peixinho';
    return clean;
  }

  /**
   * Contabilidade Global (Histórico Geral — todas as temporadas somadas em tempo real)
   */
  async function loadAllTimeSeasonData(registry) {
    const entries = [...(registry.seasons || [])].sort((a, b) => a.year - b.year);
    const loaded = [];
    for (const entry of entries) {
      try {
        const d = await loadSeasonData(entry, registry);
        loaded.push(d);
      } catch (e) {}
    }
    if (!loaded.length) throw new Error('Nenhuma temporada disponível para o Histórico Geral.');

    const years = loaded.map((d) => Number(d.season)).sort((a, b) => a - b);
    const rangeLabel = years.length > 1 ? `${years[0]}–${years[years.length - 1]}` : String(years[0]);
    const latest = loaded[loaded.length - 1];

    // 1. Jogos em ordem cronológica (comp = ano da temporada para comparativo automático por ano!)
    const matches = [];
    let seqId = 1;
    loaded.forEach((s) => {
      (s.matches || []).forEach((m) => {
        matches.push({
          ...m,
          id: seqId++,
          comp: String(s.season),
          origComp: m.comp,
          seasonYear: s.season
        });
      });
    });

    // 2. Elenco & Artilharia Global unificados (mantendo detalhamento por temporada)
    const squadMap = new Map();
    loaded.forEach((s) => {
      const yr = Number(s.season);
      (s.squad || []).forEach((p) => {
        const name = canonicalPlayerName(p.name);
        if (!name) return;
        const key = name.toLowerCase();
        const cur = squadMap.get(key) || {
          id: slugifyId(name),
          name,
          goals: 0,
          pos: '',
          games: null,
          assists: null,
          ovr: null,
          photo: null,
          bySeason: {}
        };
        const g = Number(p.goals || 0);
        cur.goals += g;
        if (g > 0) cur.bySeason[yr] = (cur.bySeason[yr] || 0) + g;
        if (p.games !== null && p.games !== undefined && p.games !== '') {
          cur.games = (cur.games || 0) + Number(p.games);
        }
        if (p.assists !== null && p.assists !== undefined && p.assists !== '') {
          cur.assists = (cur.assists || 0) + Number(p.assists);
        }
        if (p.pos) cur.pos = p.pos;
        if (p.photo) cur.photo = p.photo;
        if (p.ovr !== null && p.ovr !== undefined && p.ovr !== '') cur.ovr = Number(p.ovr);
        squadMap.set(key, cur);
      });
    });

    const squad = Array.from(squadMap.values()).sort((a, b) => (b.goals - a.goals) || a.name.localeCompare(b.name, 'pt-BR'));
    const ownGoals = loaded.reduce((acc, s) => acc + (Number(s.ownGoals) || 0), 0);

    // 3. Cartas Especiais de todas as temporadas
    const specialCards = [];
    loaded.forEach((s) => {
      (s.specialCards || []).forEach((c) => {
        specialCards.push({
          ...c,
          player: canonicalPlayerName(c.player),
          title: c.title ? `${c.title} (${s.season})` : `${s.season}`
        });
      });
    });

    // 4. Rachões acumulados (separados dos jogos oficiais)
    const rachaoMatches = [];
    const rachaoScorersMap = new Map();
    loaded.forEach((s) => {
      if (s.rachoes && Array.isArray(s.rachoes.matches)) {
        s.rachoes.matches.forEach((rm) => {
          rachaoMatches.push({ ...rm, label: `${rm.label} (${s.season})` });
        });
        (s.rachoes.scorers || []).forEach((rs) => {
          const n = canonicalPlayerName(rs.name);
          const k = n.toLowerCase();
          const cur = rachaoScorersMap.get(k) || { name: n, goals: 0 };
          cur.goals += Number(rs.goals || 0);
          rachaoScorersMap.set(k, cur);
        });
      }
    });
    const rachoes = rachaoMatches.length
      ? {
          title: `Rachões Históricos (${rangeLabel})`,
          subtitle: 'Contabilizados separadamente dos jogos oficiais',
          matches: rachaoMatches,
          scorers: Array.from(rachaoScorersMap.values()).sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name, 'pt-BR'))
        }
      : null;

    const topAll = squad[0];
    const awardsCategories = (latest.awardsCategories || []).map((c) =>
      c.id === 'artilheiro' && topAll
        ? { ...c, desc: `Maior artilheiro da história (${rangeLabel})`, lockedWinner: `${topAll.name} (${topAll.goals} gols)` }
        : { ...c }
    );

    const hasLive = loaded.some((s) => s._dataSource === 'google-sheets');

    return {
      isAllTime: true,
      season: 'ALL',
      seasonRange: rangeLabel,
      years,
      clubName: latest.clubName || 'Código Verde',
      shortName: latest.shortName || 'CV',
      title: `CV Histórico (${rangeLabel}) — Contabilidade Global`,
      kicker: `Central Histórica • ${years.length} Temporadas (${rangeLabel})`,
      heroLead: `A história completa do Código Verde de ${rangeLabel}: ${matches.length} partidas oficiais, ${matches.reduce((a, m) => a + m.gf, 0)} gols marcados e toda a artilharia acumulada do clube.`,
      crestPath: latest.crestPath || 'assets/escudo-cv.png',
      ownGoals,
      awardsWebhookUrl: '',
      matches,
      squad,
      specialCards,
      rachoes,
      awardsCategories,
      _dataSource: hasLive ? 'google-sheets' : 'static-json'
    };
  }

  function slugifyId(name) {
    return name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }

  /**
   * Importa CSV simples de elenco (Nome,Posicao,Jogos,Gols,Assistencias)
   * Aceita vírgula ou ponto-e-vírgula (padrão Excel pt-BR)
   */
  function parseSquadCsv(csvText, currentSquad) {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (!lines.length) return { updated: 0, added: 0, squad: currentSquad };

    const sep = lines[0].includes(';') ? ';' : ',';
    const mapByLower = new Map();
    const nextSquad = currentSquad.map((p) => {
      const copy = { ...p };
      mapByLower.set(copy.name.toLowerCase(), copy);
      return copy;
    });

    let updated = 0;
    let added = 0;

    lines.forEach((line, idx) => {
      const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (!cols[0]) return;
      if (idx === 0 && /^(nome|jogador|player)/i.test(cols[0])) return;

      const name = cols[0];
      const pos = (cols[1] || '').toUpperCase().slice(0, 6);
      const games = cols[2] !== undefined && cols[2] !== '' && !isNaN(Number(cols[2])) ? Number(cols[2]) : null;
      const goals = cols[3] !== undefined && cols[3] !== '' && !isNaN(Number(cols[3])) ? Number(cols[3]) : null;
      const assists = cols[4] !== undefined && cols[4] !== '' && !isNaN(Number(cols[4])) ? Number(cols[4]) : null;

      const existing = mapByLower.get(name.toLowerCase());
      if (existing) {
        if (pos) existing.pos = pos;
        if (games !== null) existing.games = games;
        if (goals !== null) existing.goals = goals;
        if (assists !== null) existing.assists = assists;
        updated++;
      } else {
        const created = {
          id: slugifyId(name),
          name,
          goals: goals !== null ? goals : 0,
          pos,
          games,
          assists,
          photo: null
        };
        nextSquad.push(created);
        mapByLower.set(name.toLowerCase(), created);
        added++;
      }
    });

    return { updated, added, squad: nextSquad };
  }

  window.CVDataLoader = {
    matchResult,
    calcStats,
    computeSeasonAnalytics,
    loadLocalSeasonsRegistry,
    loadSeasonsRegistry,
    loadCachedOrStaticSeasonData,
    loadSeasonData,
    loadAllTimeSeasonData,
    canonicalPlayerName,
    parseSquadCsv,
    slugifyId,
    getLocalSheetsUrl,
    setLocalSheetsUrl,
    getActiveSheetsUrl,
    normalizeDrivePhotoUrl
  };
})();
