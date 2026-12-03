/**
 * ============================================================================
 * CÓDIGO VERDE — API Privada + Painel Admin PWA (Google Apps Script)
 * ============================================================================
 * Arquivos no projeto Apps Script:
 *   1. Código.gs  -> cole este arquivo inteiro
 *   2. Painel.html -> (opcional, fallback legado via ?page=admin)
 *
 * URLs após Implantar (App da Web: Executar como Eu / Qualquer pessoa):
 *   - API pública JSON (site):    https://script.google.com/macros/s/.../exec?season=2026
 *   - API Admin PWA (POST JSON):  https://script.google.com/macros/s/.../exec
 *   - Painel Web legado:          https://script.google.com/macros/s/.../exec?page=admin
 * ============================================================================
 */

var SHEET_NAMES = {
  CONFIG: 'Config',
  MATCHES: 'Jogos',
  SQUAD: 'Elenco',
  AWARDS: 'Awards_Categorias',
  VOTES: 'Votos_Awards',
  SUMULAS: 'Sumulas'
};

function normalizePhotoUrl_(raw) {
  var val = String(raw || '').trim();
  if (!val) return null;

  var m1 = val.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m1) return 'https://lh3.googleusercontent.com/d/' + m1[1] + '=s800';

  var m2 = val.match(/drive\.google\.com\/(?:open|uc)\?.*id=([a-zA-Z0-9_-]+)/);
  if (m2) return 'https://lh3.googleusercontent.com/d/' + m2[1] + '=s800';

  return val;
}

function slugify_(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function readSheetObjects_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];

  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var isEmpty = row.every(function (cell) { return cell === '' || cell === null || cell === undefined; });
    if (isEmpty) continue;
    var obj = { _row: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      if (headers[c]) obj[headers[c]] = row[c];
    }
    rows.push(obj);
  }
  return rows;
}

function readConfigMap_(ss) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.CONFIG);
  var map = {};
  rows.forEach(function (r) {
    var k = String(r.chave || r.key || '').trim();
    if (k) map[k] = r.valor !== undefined ? r.valor : r.value;
  });
  return map;
}

function upsertConfigKey_(ss, key, value, desc) {
  var sheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAMES.CONFIG);
    sheet.appendRow(['chave', 'valor', 'descricao']);
  }
  var vals = sheet.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0] || '').trim() === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value, desc || '']);
}

function getOrCreateSumulasSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_NAMES.SUMULAS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAMES.SUMULAS);
    sheet.appendRow(['season', 'matchId', 'timestamp', 'mvp', 'lineup_json', 'events_json', 'notes']);
  }
  return sheet;
}

function parseOptionalInt_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(v);
  return isNaN(n) ? null : n;
}

function safeJsonParse_(str, fallback) {
  try {
    if (!str) return fallback;
    return JSON.parse(String(str));
  } catch (e) {
    return fallback;
  }
}

function verifyAdminPin_(ss, pin) {
  var cfg = readConfigMap_(ss);
  var expected = String(cfg.adminPin || '2026').trim();
  if (String(pin || '').trim() !== expected) {
    throw new Error('PIN administrativo incorreto.');
  }
  return cfg;
}

function getAvailableYears_(ss, defaultSeason) {
  var seasonSet = {};
  seasonSet[defaultSeason] = true;
  readSheetObjects_(ss, SHEET_NAMES.MATCHES).forEach(function (r) {
    var yr = Number(r.season || defaultSeason);
    if (!isNaN(yr) && yr > 2000) seasonSet[yr] = true;
  });
  readSheetObjects_(ss, SHEET_NAMES.SQUAD).forEach(function (r) {
    var yr = Number(r.season || defaultSeason);
    if (!isNaN(yr) && yr > 2000) seasonSet[yr] = true;
  });
  return Object.keys(seasonSet).map(Number).sort(function (a, b) { return b - a; });
}

/**
 * Endpoint GET:
 * - ?page=admin     -> Abre o Painel Web legado (Painel.html)
 * - ?action=seasons -> Lista temporadas disponíveis para o site público
 * - ?season=2026    -> JSON completo da temporada para o site público (sem expor PIN)
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};

    if (params.page === 'admin') {
      return HtmlService.createTemplateFromFile('Painel')
        .evaluate()
        .setTitle('Código Verde — Painel Admin')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cfg = readConfigMap_(ss);
    var defaultSeason = Number(cfg.defaultSeason || cfg.season || 2026);
    var availableYears = getAvailableYears_(ss, defaultSeason);

    if (params.action === 'seasons') {
      return jsonResponse_({
        club: {
          name: String(cfg.clubName || 'Código Verde'),
          shortName: String(cfg.shortName || 'CV'),
          crestPath: String(cfg.crestPath || 'assets/escudo-cv.png')
        },
        defaultSeason: defaultSeason,
        seasons: availableYears.map(function (yr) {
          return {
            year: yr,
            label: 'Temporada ' + yr,
            title: String(cfg['title_' + yr] || cfg.title || ('CV ' + yr + ' — Além dos Números')),
            file: 'data/' + yr + '.json',
            active: yr === defaultSeason
          };
        })
      });
    }

    var targetSeason = Number(params.season || defaultSeason);
    var matchesRows = readSheetObjects_(ss, SHEET_NAMES.MATCHES);
    var matches = [];
    matchesRows.forEach(function (r) {
      var yr = Number(r.season || defaultSeason);
      if (yr !== targetSeason) return;
      var gf = Number(r.gf);
      var ga = Number(r.ga);
      var opp = String(r.opp || '').trim();
      if (!opp || isNaN(gf) || isNaN(ga)) return;

      var penCv = parseOptionalInt_(r.pen_cv);
      var penOpp = parseOptionalInt_(r.pen_opp);
      matches.push({
        id: parseOptionalInt_(r.id) || (matches.length + 1),
        comp: String(r.comp || 'Amistoso').trim(),
        gf: gf,
        ga: ga,
        opp: opp,
        pen: (penCv !== null && penOpp !== null) ? { cv: penCv, opp: penOpp } : null
      });
    });

    var squadRows = readSheetObjects_(ss, SHEET_NAMES.SQUAD);
    var squad = [];
    squadRows.forEach(function (r) {
      var yr = Number(r.season || defaultSeason);
      if (yr !== targetSeason) return;
      var name = String(r.name || '').trim();
      if (!name) return;
      squad.push({
        id: String(r.id || slugify_(name)).trim(),
        name: name,
        goals: Number(r.goals || 0),
        pos: String(r.pos || '').trim().toUpperCase(),
        games: parseOptionalInt_(r.games),
        assists: parseOptionalInt_(r.assists),
        photo: normalizePhotoUrl_(r.photo)
      });
    });

    var awardsRows = readSheetObjects_(ss, SHEET_NAMES.AWARDS);
    var awardsCategories = [];
    awardsRows.forEach(function (r) {
      var yr = Number(r.season || defaultSeason);
      if (yr !== targetSeason) return;
      var id = String(r.id || '').trim();
      var title = String(r.title || '').trim();
      if (!id || !title) return;
      var item = {
        id: id,
        title: title,
        desc: String(r.desc || '').trim(),
        lockedWinner: String(r.lockedWinner || '').trim() || null,
        humorous: String(r.humorous).toLowerCase() === 'true' || r.humorous === true
      };
      var ph = String(r.freeTextPlaceholder || '').trim();
      if (ph) item.freeTextPlaceholder = ph;
      awardsCategories.push(item);
    });

    var ownGoalsKey = 'ownGoals_' + targetSeason;
    var ownGoals = Number(cfg[ownGoalsKey] !== undefined ? cfg[ownGoalsKey] : (cfg.ownGoals || 0));

    return jsonResponse_({
      season: targetSeason,
      clubName: String(cfg.clubName || 'Código Verde'),
      shortName: String(cfg.shortName || 'CV'),
      title: String(cfg['title_' + targetSeason] || cfg.title || ('CV ' + targetSeason + ' — Além dos Números')),
      kicker: String(cfg['kicker_' + targetSeason] || cfg.kicker || ('Retrospectiva Oficial • Temporada ' + targetSeason)),
      heroLead: String(cfg['heroLead_' + targetSeason] || cfg.heroLead || ''),
      crestPath: String(cfg.crestPath || 'assets/escudo-cv.png'),
      ownGoals: ownGoals,
      awardsWebhookUrl: ScriptApp.getService().getUrl() || '',
      matches: matches,
      squad: squad,
      awardsCategories: awardsCategories,
      _source: 'google-sheets',
      _updatedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({ error: true, message: String(err) });
  }
}

/**
 * Endpoint POST:
 * 1. Se payload.adminAction existir -> API Admin PWA (protegida por PIN)
 * 2. Caso contrário -> Gravação pública de votos online do CV Awards na aba Votos_Awards
 */
function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);

    // 1. Rotas administrativas do PWA (enviadas com Content-Type: text/plain para evitar preflight CORS)
    if (payload && payload.adminAction) {
      return jsonResponse_(handleAdminAction_(payload));
    }

    // 2. Voto público do CV Awards
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAMES.VOTES);
    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAMES.VOTES);
      sheet.appendRow(['timestamp', 'season', 'voterName', 'picks_json', 'resumo']);
    }

    var season = payload.season || 2026;
    var voterName = String(payload.voterName || 'Anônimo').trim().slice(0, 80);
    var picks = payload.picks || {};

    var summaryParts = Object.keys(picks).map(function (k) {
      return k + ': ' + picks[k];
    });

    sheet.appendRow([
      new Date().toISOString(),
      season,
      voterName,
      JSON.stringify(picks),
      summaryParts.join(' | ')
    ]);

    return jsonResponse_({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

/**
 * Roteador de ações do Painel Admin PWA
 */
function handleAdminAction_(payload) {
  var action = String(payload.adminAction || '').trim();
  var pin = payload.pin;
  var data = payload.data || {};

  switch (action) {
    case 'login':
    case 'state':
      return apiAdminLogin(pin, data.season || payload.season || null);
    case 'saveMatch':
      return apiSaveMatch(pin, data);
    case 'updateMatch':
      return apiUpdateMatch(pin, data);
    case 'deleteMatch':
      return apiDeleteMatch(pin, data.season, data.matchId, Boolean(data.revertStats));
    case 'savePlayer':
      return apiSavePlayer(pin, data);
    case 'deletePlayer':
      return apiDeletePlayer(pin, data.season, data.name);
    case 'quickAdjustPlayer':
      return apiQuickAdjustPlayer(pin, data);
    case 'saveAwardCategory':
      return apiSaveAwardCategory(pin, data);
    case 'deleteVote':
      return apiDeleteVote(pin, data);
    case 'saveConfig':
      return apiSaveConfig(pin, data);
    case 'createSeason':
      return apiCreateSeason(pin, data);
    default:
      throw new Error('Ação administrativa desconhecida: ' + action);
  }
}

/**
 * ============================================================================
 * APIs INTERNAS DO PAINEL ADMIN (usadas pelo PWA via doPost e pelo legado via google.script.run)
 * ============================================================================
 */
function buildAdminState_(ss, seasonOverride) {
  var cfg = readConfigMap_(ss);
  var defaultSeason = Number(cfg.defaultSeason || cfg.season || 2026);
  var season = Number(seasonOverride || defaultSeason);
  var availableSeasons = getAvailableYears_(ss, defaultSeason);
  if (availableSeasons.indexOf(season) === -1) {
    availableSeasons.push(season);
    availableSeasons.sort(function (a, b) { return b - a; });
  }

  // Súmulas detalhadas por matchId
  var sumulasMap = {};
  readSheetObjects_(ss, SHEET_NAMES.SUMULAS).forEach(function (s) {
    if (Number(s.season || defaultSeason) !== season) return;
    var mid = Number(s.matchId);
    if (!isNaN(mid)) {
      sumulasMap[mid] = {
        timestamp: String(s.timestamp || ''),
        mvp: String(s.mvp || '').trim(),
        lineup: safeJsonParse_(s.lineup_json, []),
        events: safeJsonParse_(s.events_json, []),
        notes: String(s.notes || '').trim()
      };
    }
  });

  var matchesAll = readSheetObjects_(ss, SHEET_NAMES.MATCHES);
  var matches = [];
  var v = 0, emp = 0, d = 0, gp = 0, gc = 0, cs = 0;

  matchesAll.forEach(function (r) {
    if (Number(r.season || defaultSeason) !== season) return;
    var gf = Number(r.gf);
    var ga = Number(r.ga);
    var opp = String(r.opp || '').trim();
    if (!opp || isNaN(gf) || isNaN(ga)) return;
    if (gf > ga) v++;
    else if (gf === ga) emp++;
    else d++;
    gp += gf;
    gc += ga;
    if (ga === 0) cs++;
    var id = parseOptionalInt_(r.id) || (matches.length + 1);
    var penCv = parseOptionalInt_(r.pen_cv);
    var penOpp = parseOptionalInt_(r.pen_opp);
    matches.push({
      id: id,
      comp: String(r.comp || 'Amistoso').trim(),
      gf: gf,
      ga: ga,
      opp: opp,
      pen: (penCv !== null && penOpp !== null) ? { cv: penCv, opp: penOpp } : null,
      sumula: sumulasMap[id] || null
    });
  });

  var squadAll = readSheetObjects_(ss, SHEET_NAMES.SQUAD);
  var squad = [];
  squadAll.forEach(function (r) {
    if (Number(r.season || defaultSeason) !== season) return;
    var name = String(r.name || '').trim();
    if (!name) return;
    squad.push({
      id: String(r.id || slugify_(name)).trim(),
      name: name,
      pos: String(r.pos || '').trim().toUpperCase(),
      games: parseOptionalInt_(r.games),
      goals: Number(r.goals || 0),
      assists: parseOptionalInt_(r.assists),
      photo: normalizePhotoUrl_(r.photo) || ''
    });
  });
  squad.sort(function (a, b) {
    return (b.goals - a.goals) || a.name.localeCompare(b.name);
  });

  var awardsCategories = [];
  readSheetObjects_(ss, SHEET_NAMES.AWARDS).forEach(function (r) {
    if (Number(r.season || defaultSeason) !== season) return;
    var id = String(r.id || '').trim();
    var title = String(r.title || '').trim();
    if (!id || !title) return;
    awardsCategories.push({
      id: id,
      title: title,
      desc: String(r.desc || '').trim(),
      lockedWinner: String(r.lockedWinner || '').trim() || '',
      humorous: String(r.humorous).toLowerCase() === 'true' || r.humorous === true,
      freeTextPlaceholder: String(r.freeTextPlaceholder || '').trim()
    });
  });

  var votesAll = readSheetObjects_(ss, SHEET_NAMES.VOTES);
  var votes = [];
  var tallyRaw = {};
  votesAll.forEach(function (r) {
    if (Number(r.season || defaultSeason) !== season) return;
    var picks = safeJsonParse_(r.picks_json, {});
    Object.keys(picks).forEach(function (catId) {
      var val = String(picks[catId] || '').trim();
      if (!val) return;
      if (!tallyRaw[catId]) tallyRaw[catId] = {};
      tallyRaw[catId][val] = (tallyRaw[catId][val] || 0) + 1;
    });
    votes.push({
      row: r._row,
      timestamp: String(r.timestamp || ''),
      voterName: String(r.voterName || 'Anônimo'),
      picks: picks,
      resumo: String(r.resumo || '')
    });
  });
  votes.reverse();

  var awardsTally = {};
  Object.keys(tallyRaw).forEach(function (catId) {
    var counts = tallyRaw[catId];
    var total = 0;
    Object.keys(counts).forEach(function (k) { total += counts[k]; });
    var list = Object.keys(counts).map(function (name) {
      return {
        name: name,
        count: counts[name],
        pct: total > 0 ? Math.round((counts[name] / total) * 100) : 0
      };
    });
    list.sort(function (a, b) { return (b.count - a.count) || a.name.localeCompare(b.name); });
    awardsTally[catId] = { total: total, ranking: list };
  });

  var j = matches.length;
  var pts = v * 3 + emp;
  var aprov = j > 0 ? Number(((pts / (j * 3)) * 100).toFixed(1)) : 0;
  var ownGoalsKey = 'ownGoals_' + season;
  var ownGoals = Number(cfg[ownGoalsKey] !== undefined ? cfg[ownGoalsKey] : (cfg.ownGoals || 0));

  return {
    ok: true,
    season: season,
    defaultSeason: defaultSeason,
    availableSeasons: availableSeasons,
    clubName: String(cfg.clubName || 'Código Verde'),
    ownGoals: ownGoals,
    hasFotosFolder: Boolean(cfg.fotosFolderId),
    config: {
      clubName: String(cfg.clubName || 'Código Verde'),
      shortName: String(cfg.shortName || 'CV'),
      defaultSeason: defaultSeason,
      title: String(cfg['title_' + season] || cfg.title || ('CV ' + season + ' — Além dos Números')),
      kicker: String(cfg['kicker_' + season] || cfg.kicker || ('Retrospectiva Oficial • Temporada ' + season)),
      heroLead: String(cfg['heroLead_' + season] || cfg.heroLead || ''),
      ownGoals: ownGoals
    },
    kpis: { j: j, v: v, e: emp, d: d, gp: gp, gc: gc, sg: gp - gc, cs: cs, aprov: aprov },
    matches: matches.reverse(),
    squad: squad,
    awardsCategories: awardsCategories,
    awardsTally: awardsTally,
    votes: votes
  };
}

function apiAdminLogin(pin, season) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  return buildAdminState_(ss, season);
}

/**
 * Helper interno para ajustar estatísticas (jogos/gols/assistências) em lote no Elenco
 */
function applySquadDeltas_(ss, season, deltasMap, ownGoalsDelta) {
  if (ownGoalsDelta) {
    var cfg = readConfigMap_(ss);
    var ownKey = 'ownGoals_' + season;
    var hasSeasonKey = cfg[ownKey] !== undefined;
    var keyToUse = hasSeasonKey ? ownKey : 'ownGoals';
    var currentVal = Number(cfg[keyToUse] || 0);
    upsertConfigKey_(ss, keyToUse, Math.max(0, currentVal + ownGoalsDelta), 'Gols contra dos adversários');
  }

  var names = Object.keys(deltasMap || {});
  if (!names.length) return;

  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
  if (!elenco) return;

  var eLast = elenco.getLastRow();
  var rowIndexByLower = {};
  var eRows = [];
  if (eLast >= 2) {
    eRows = elenco.getRange(2, 1, eLast - 1, 8).getValues();
    for (var r = 0; r < eRows.length; r++) {
      if (Number(eRows[r][0]) === season) {
        var key = String(eRows[r][2] || '').trim().toLowerCase();
        if (key) rowIndexByLower[key] = r;
      }
    }
  }

  names.forEach(function (pName) {
    var d = deltasMap[pName];
    if (!d) return;
    var dg = Number(d.games || 0);
    var dgoals = Number(d.goals || 0);
    var da = Number(d.assists || 0);
    if (!dg && !dgoals && !da) return;

    var lower = pName.toLowerCase();
    if (rowIndexByLower[lower] !== undefined) {
      var idx = rowIndexByLower[lower];
      var rowNum = idx + 2;
      var curGames = parseOptionalInt_(eRows[idx][4]);
      var curGoals = Number(eRows[idx][5] || 0);
      var curAssists = parseOptionalInt_(eRows[idx][6]);

      var nextGames = dg !== 0 ? Math.max(0, (curGames || 0) + dg) : eRows[idx][4];
      var nextGoals = dgoals !== 0 ? Math.max(0, curGoals + dgoals) : curGoals;
      var nextAssists = da !== 0 ? Math.max(0, (curAssists || 0) + da) : eRows[idx][6];

      eRows[idx][4] = nextGames;
      eRows[idx][5] = nextGoals;
      eRows[idx][6] = nextAssists;
      elenco.getRange(rowNum, 5, 1, 3).setValues([[nextGames, nextGoals, nextAssists]]);
    } else if (dg > 0 || dgoals > 0 || da > 0) {
      elenco.appendRow([
        season,
        slugify_(pName),
        pName,
        '',
        dg > 0 ? dg : '',
        dgoals > 0 ? dgoals : 0,
        da > 0 ? da : '',
        ''
      ]);
    }
  });
}

function apiSaveMatch(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var jogos = ss.getSheetByName(SHEET_NAMES.MATCHES);
  var season = Number(payload.season || 2026);
  var comp = String(payload.comp || 'Amistoso').trim();
  var gf = Number(payload.gf);
  var ga = Number(payload.ga);
  var opp = String(payload.opp || '').trim();
  var penCv = payload.penCv !== '' && payload.penCv !== null && payload.penCv !== undefined ? Number(payload.penCv) : '';
  var penOpp = payload.penOpp !== '' && payload.penOpp !== null && payload.penOpp !== undefined ? Number(payload.penOpp) : '';

  if (!opp || isNaN(gf) || isNaN(ga)) {
    throw new Error('Preencha adversário e placar válidos.');
  }

  var lastRow = jogos.getLastRow();
  var nextId = 1;
  if (lastRow >= 2) {
    var rows = jogos.getRange(2, 1, lastRow - 1, 2).getValues();
    rows.forEach(function (r) {
      if (Number(r[0]) === season && Number(r[1]) >= nextId) nextId = Number(r[1]) + 1;
    });
  }

  jogos.appendRow([season, nextId, comp, gf, ga, opp, penCv, penOpp]);

  // Agrega deltas para Elenco: presença (+1J), artilheiros (+G) e assistências (+A)
  var deltas = {};
  var ownGoalsDelta = 0;

  function ensureDelta_(name) {
    var clean = String(name || '').trim();
    if (!clean) return null;
    if (!deltas[clean]) deltas[clean] = { games: 0, goals: 0, assists: 0 };
    return deltas[clean];
  }

  var lineup = Array.isArray(payload.lineup) ? payload.lineup : [];
  lineup.forEach(function (pName) {
    var d = ensureDelta_(pName);
    if (d) d.games += 1;
  });

  var scorers = Array.isArray(payload.scorers) ? payload.scorers : [];
  scorers.forEach(function (sc) {
    var pName = String(sc.name || '').trim();
    var qty = Number(sc.goals || 0);
    if (!pName || isNaN(qty) || qty <= 0) return;
    if (/^gol\s*contra$/i.test(pName)) {
      ownGoalsDelta += qty;
    } else {
      var d = ensureDelta_(pName);
      if (d) d.goals += qty;
    }
  });

  var assists = Array.isArray(payload.assists) ? payload.assists : [];
  assists.forEach(function (as) {
    var pName = String(as.name || '').trim();
    var qty = Number(as.assists || as.qty || 0);
    if (!pName || isNaN(qty) || qty <= 0) return;
    var d = ensureDelta_(pName);
    if (d) d.assists += qty;
  });

  applySquadDeltas_(ss, season, deltas, ownGoalsDelta);

  // Grava súmula detalhada se houver lineup, events, mvp ou notes
  var events = Array.isArray(payload.events) ? payload.events : [];
  var mvp = String(payload.mvp || '').trim();
  var notes = String(payload.notes || '').trim();
  if (lineup.length || events.length || mvp || notes) {
    var sumulasSheet = getOrCreateSumulasSheet_(ss);
    sumulasSheet.appendRow([
      season,
      nextId,
      new Date().toISOString(),
      mvp,
      JSON.stringify(lineup),
      JSON.stringify(events),
      notes
    ]);
  }

  var state = buildAdminState_(ss, season);
  state.savedMatchId = nextId;
  state.message = 'Jogo #' + nextId + ' (CV ' + gf + ' × ' + ga + ' ' + opp + ') salvo com sucesso!';
  return state;
}

function apiUpdateMatch(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var jogos = ss.getSheetByName(SHEET_NAMES.MATCHES);
  var season = Number(payload.season || 2026);
  var matchId = Number(payload.matchId);
  var comp = String(payload.comp || 'Amistoso').trim();
  var gf = Number(payload.gf);
  var ga = Number(payload.ga);
  var opp = String(payload.opp || '').trim();
  var penCv = payload.penCv !== '' && payload.penCv !== null && payload.penCv !== undefined ? Number(payload.penCv) : '';
  var penOpp = payload.penOpp !== '' && payload.penOpp !== null && payload.penOpp !== undefined ? Number(payload.penOpp) : '';

  if (!opp || isNaN(gf) || isNaN(ga) || isNaN(matchId)) {
    throw new Error('Dados inválidos para atualizar a partida.');
  }

  var lastRow = jogos.getLastRow();
  var targetRow = -1;
  if (lastRow >= 2) {
    var rows = jogos.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (Number(rows[i][0]) === season && Number(rows[i][1]) === matchId) {
        targetRow = i + 2;
        break;
      }
    }
  }
  if (targetRow === -1) throw new Error('Jogo #' + matchId + ' não encontrado.');

  jogos.getRange(targetRow, 3, 1, 6).setValues([[comp, gf, ga, opp, penCv, penOpp]]);

  var state = buildAdminState_(ss, season);
  state.message = 'Jogo #' + matchId + ' atualizado!';
  return state;
}

function apiDeleteMatch(pin, season, matchId, revertStats) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var yr = Number(season);
  var mid = Number(matchId);
  var jogos = ss.getSheetByName(SHEET_NAMES.MATCHES);
  var lastRow = jogos.getLastRow();
  var targetRow = -1;
  if (lastRow >= 2) {
    var rows = jogos.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (Number(rows[i][0]) === yr && Number(rows[i][1]) === mid) {
        targetRow = i + 2;
        break;
      }
    }
  }
  if (targetRow === -1) throw new Error('Jogo #' + mid + ' não encontrado.');
  jogos.deleteRow(targetRow);

  // Remove súmula associada e estorna estatísticas se solicitado
  var sumulasSheet = ss.getSheetByName(SHEET_NAMES.SUMULAS);
  var reverted = false;
  if (sumulasSheet && sumulasSheet.getLastRow() >= 2) {
    var sRows = sumulasSheet.getRange(2, 1, sumulasSheet.getLastRow() - 1, 7).getValues();
    for (var j = sRows.length - 1; j >= 0; j--) {
      if (Number(sRows[j][0]) === yr && Number(sRows[j][1]) === mid) {
        if (revertStats) {
          var lineup = safeJsonParse_(sRows[j][4], []);
          var events = safeJsonParse_(sRows[j][5], []);
          var deltas = {};
          var ownDelta = 0;
          lineup.forEach(function (n) {
            var k = String(n || '').trim();
            if (!k) return;
            if (!deltas[k]) deltas[k] = { games: 0, goals: 0, assists: 0 };
            deltas[k].games -= 1;
          });
          events.forEach(function (ev) {
            if (ev && ev.type === 'goal' && ev.team === 'cv') {
              var scorer = String(ev.player || '').trim();
              if (/^gol\s*contra$/i.test(scorer)) {
                ownDelta -= 1;
              } else if (scorer) {
                if (!deltas[scorer]) deltas[scorer] = { games: 0, goals: 0, assists: 0 };
                deltas[scorer].goals -= 1;
              }
              var assist = String(ev.assist || '').trim();
              if (assist) {
                if (!deltas[assist]) deltas[assist] = { games: 0, goals: 0, assists: 0 };
                deltas[assist].assists -= 1;
              }
            }
          });
          applySquadDeltas_(ss, yr, deltas, ownDelta);
          reverted = true;
        }
        sumulasSheet.deleteRow(j + 2);
      }
    }
  }

  var state = buildAdminState_(ss, yr);
  state.message = reverted
    ? 'Jogo #' + mid + ' removido e estatísticas estornadas.'
    : 'Jogo #' + mid + ' removido.';
  return state;
}

function apiSavePlayer(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = verifyAdminPin_(ss, pin);

  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
  var season = Number(payload.season || 2026);
  var name = String(payload.name || '').trim();
  var originalName = String(payload.originalName || name).trim();
  if (!name) throw new Error('Informe o nome do jogador.');

  var pos = String(payload.pos || '').trim().toUpperCase();
  var gamesVal = payload.games !== '' && payload.games !== null && payload.games !== undefined ? Number(payload.games) : '';
  var goalsVal = payload.goals !== '' && payload.goals !== null && payload.goals !== undefined ? Number(payload.goals) : null;
  var assistsVal = payload.assists !== '' && payload.assists !== null && payload.assists !== undefined ? Number(payload.assists) : '';
  var photoUrl = String(payload.photo || '').trim();
  var removePhoto = Boolean(payload.removePhoto);

  if (payload.photoBase64) {
    var folderId = String(cfg.fotosFolderId || '').trim();
    if (!folderId) throw new Error('Configure fotosFolderId na aba Config para subir fotos.');
    var parts = String(payload.photoBase64).split(',');
    var mimeMatch = parts[0].match(/data:([^;]+);base64/);
    var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    var ext = mimeType.indexOf('png') !== -1 ? 'png' : 'jpg';
    var bytes = Utilities.base64Decode(parts[1] || parts[0]);
    var fileName = slugify_(name) + '-' + season + '.' + ext;
    var blob = Utilities.newBlob(bytes, mimeType, fileName);

    var folder = DriveApp.getFolderById(folderId);
    var oldFiles = folder.getFilesByName(fileName);
    while (oldFiles.hasNext()) {
      oldFiles.next().setTrashed(true);
    }
    var created = folder.createFile(blob);
    created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    photoUrl = 'https://lh3.googleusercontent.com/d/' + created.getId() + '=s800';
  } else if (removePhoto) {
    photoUrl = '';
  } else if (photoUrl) {
    photoUrl = normalizePhotoUrl_(photoUrl);
  }

  var eLast = elenco.getLastRow();
  var foundRow = -1;
  var existingRow = null;
  if (eLast >= 2) {
    var eRows = elenco.getRange(2, 1, eLast - 1, 8).getValues();
    for (var r = 0; r < eRows.length; r++) {
      if (Number(eRows[r][0]) === season && String(eRows[r][2]).trim().toLowerCase() === originalName.toLowerCase()) {
        foundRow = r + 2;
        existingRow = eRows[r];
        break;
      }
    }
  }

  if (foundRow !== -1) {
    var nextId = slugify_(name);
    var nextPos = pos !== '' ? pos : existingRow[3];
    var nextGames = gamesVal !== '' ? gamesVal : (payload.games === '' ? '' : existingRow[4]);
    var nextGoals = goalsVal !== null ? goalsVal : existingRow[5];
    var nextAssists = assistsVal !== '' ? assistsVal : (payload.assists === '' ? '' : existingRow[6]);
    var nextPhoto = removePhoto ? '' : (photoUrl !== '' ? photoUrl : existingRow[7]);
    elenco.getRange(foundRow, 2, 1, 7).setValues([[nextId, name, nextPos, nextGames, nextGoals, nextAssists, nextPhoto]]);
  } else {
    elenco.appendRow([season, slugify_(name), name, pos, gamesVal, goalsVal !== null ? goalsVal : 0, assistsVal, photoUrl]);
  }

  var state = buildAdminState_(ss, season);
  state.message = 'Jogador "' + name + '" salvo com sucesso!';
  return state;
}

function apiDeletePlayer(pin, season, name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var yr = Number(season);
  var target = String(name || '').trim().toLowerCase();
  if (!target) throw new Error('Informe o jogador a remover.');

  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
  var lastRow = elenco.getLastRow();
  var foundRow = -1;
  if (lastRow >= 2) {
    var rows = elenco.getRange(2, 1, lastRow - 1, 3).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (Number(rows[i][0]) === yr && String(rows[i][2]).trim().toLowerCase() === target) {
        foundRow = i + 2;
        break;
      }
    }
  }
  if (foundRow === -1) throw new Error('Jogador não encontrado.');
  elenco.deleteRow(foundRow);

  var state = buildAdminState_(ss, yr);
  state.message = 'Jogador "' + name + '" removido do elenco.';
  return state;
}

function apiQuickAdjustPlayer(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var season = Number(payload.season || 2026);
  var name = String(payload.name || '').trim();
  var field = String(payload.field || '').trim();
  var delta = Number(payload.delta || 0);
  if (!name || !delta || ['games', 'goals', 'assists'].indexOf(field) === -1) {
    throw new Error('Ajuste inválido.');
  }

  var d = {};
  d[name] = { games: 0, goals: 0, assists: 0 };
  d[name][field] = delta;
  applySquadDeltas_(ss, season, d, 0);

  var state = buildAdminState_(ss, season);
  state.message = name + ': ' + (delta > 0 ? '+' : '') + delta + ' ' + field;
  return state;
}

function apiSaveAwardCategory(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var sheet = ss.getSheetByName(SHEET_NAMES.AWARDS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAMES.AWARDS);
    sheet.appendRow(['season', 'id', 'title', 'desc', 'lockedWinner', 'humorous', 'freeTextPlaceholder']);
  }

  var season = Number(payload.season || 2026);
  var id = String(payload.id || slugify_(payload.title)).trim();
  var title = String(payload.title || '').trim();
  if (!id || !title) throw new Error('Informe o título da categoria.');

  var desc = String(payload.desc || '').trim();
  var lockedWinner = String(payload.lockedWinner || '').trim();
  var humorous = Boolean(payload.humorous);
  var placeholder = String(payload.freeTextPlaceholder || '').trim();

  var lastRow = sheet.getLastRow();
  var foundRow = -1;
  if (lastRow >= 2) {
    var rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (Number(rows[i][0]) === season && String(rows[i][1]).trim() === id) {
        foundRow = i + 2;
        break;
      }
    }
  }

  if (foundRow !== -1) {
    sheet.getRange(foundRow, 3, 1, 5).setValues([[title, desc, lockedWinner, humorous, placeholder]]);
  } else {
    sheet.appendRow([season, id, title, desc, lockedWinner, humorous, placeholder]);
  }

  var state = buildAdminState_(ss, season);
  state.message = 'Categoria "' + title + '" atualizada!';
  return state;
}

function apiDeleteVote(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var season = Number(payload.season || 2026);
  var rowNum = Number(payload.row);
  var sheet = ss.getSheetByName(SHEET_NAMES.VOTES);
  if (!sheet || isNaN(rowNum) || rowNum < 2 || rowNum > sheet.getLastRow()) {
    throw new Error('Voto não encontrado.');
  }
  sheet.deleteRow(rowNum);

  var state = buildAdminState_(ss, season);
  state.message = 'Voto removido.';
  return state;
}

function apiSaveConfig(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var season = Number(payload.season || 2026);
  var cfg = readConfigMap_(ss);
  var defaultSeason = Number(cfg.defaultSeason || 2026);

  if (payload.title !== undefined) {
    upsertConfigKey_(ss, season === defaultSeason ? 'title' : ('title_' + season), String(payload.title).trim(), 'Título da temporada');
  }
  if (payload.kicker !== undefined) {
    upsertConfigKey_(ss, season === defaultSeason ? 'kicker' : ('kicker_' + season), String(payload.kicker).trim(), 'Subtítulo da temporada');
  }
  if (payload.heroLead !== undefined) {
    upsertConfigKey_(ss, season === defaultSeason ? 'heroLead' : ('heroLead_' + season), String(payload.heroLead).trim(), 'Texto de apresentação');
  }
  if (payload.ownGoals !== undefined && payload.ownGoals !== '') {
    var og = Math.max(0, Number(payload.ownGoals) || 0);
    upsertConfigKey_(ss, season === defaultSeason ? 'ownGoals' : ('ownGoals_' + season), og, 'Gols contra dos adversários');
  }
  if (payload.defaultSeason !== undefined && !isNaN(Number(payload.defaultSeason))) {
    upsertConfigKey_(ss, 'defaultSeason', Number(payload.defaultSeason), 'Temporada padrão aberta no site');
  }
  if (payload.newPin && String(payload.newPin).trim().length >= 4) {
    upsertConfigKey_(ss, 'adminPin', String(payload.newPin).trim(), 'PIN de acesso do Painel Admin');
  }

  var state = buildAdminState_(ss, season);
  state.message = 'Configurações salvas!';
  return state;
}

function apiCreateSeason(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var newYear = Number(payload.year);
  var fromYear = Number(payload.copyFrom || 2026);
  if (isNaN(newYear) || newYear < 2020 || newYear > 2100) {
    throw new Error('Informe um ano válido para a temporada.');
  }

  if (payload.copySquad) {
    var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
    var existing = readSheetObjects_(ss, SHEET_NAMES.SQUAD);
    var alreadyHas = existing.some(function (r) { return Number(r.season) === newYear; });
    if (elenco && !alreadyHas) {
      existing.forEach(function (r) {
        if (Number(r.season) === fromYear && String(r.name || '').trim()) {
          elenco.appendRow([newYear, r.id || slugify_(r.name), r.name, r.pos || '', 0, 0, 0, r.photo || '']);
        }
      });
    }
  }

  if (payload.copyAwards) {
    var awards = ss.getSheetByName(SHEET_NAMES.AWARDS);
    var existingAw = readSheetObjects_(ss, SHEET_NAMES.AWARDS);
    var alreadyAw = existingAw.some(function (r) { return Number(r.season) === newYear; });
    if (awards && !alreadyAw) {
      existingAw.forEach(function (r) {
        if (Number(r.season) === fromYear && String(r.id || '').trim()) {
          awards.appendRow([newYear, r.id, r.title, r.desc || '', '', r.humorous || false, r.freeTextPlaceholder || '']);
        }
      });
    }
  }

  if (payload.setAsDefault) {
    upsertConfigKey_(ss, 'defaultSeason', newYear, 'Temporada padrão aberta no site');
  }

  var state = buildAdminState_(ss, newYear);
  state.message = 'Temporada ' + newYear + ' pronta!';
  return state;
}

/**
 * ============================================================================
 * MENU DENTRO DO GOOGLE SHEETS
 * ============================================================================
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('⚽ Código Verde')
    .addItem('🎛️ Abrir Painel Web Moderno', 'abrirPainelWebModal')
    .addSeparator()
    .addItem('➕ Salvar Novo Jogo da Aba Painel', 'salvarNovoJogoDoPainel')
    .addItem('👤 Salvar Jogador da Aba Painel', 'salvarJogadorDoPainel')
    .addItem('🧹 Limpar Formulários da Aba Painel', 'limparFormulariosPainel')
    .addToUi();
}

function abrirPainelWebModal() {
  var html = HtmlService.createTemplateFromFile('Painel')
    .evaluate()
    .setWidth(920)
    .setHeight(680);
  SpreadsheetApp.getUi().showModalDialog(html, 'Código Verde — Painel Admin');
}

function salvarNovoJogoDoPainel() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();
  var painel = ss.getSheetByName('Painel');
  if (!painel) { ui.alert('Aba Painel não encontrada.'); return; }
  var cfg = readConfigMap_(ss);
  var vals = painel.getRange('C10:C17').getValues().map(function (r) { return r[0]; });
  var scorers = [];
  String(vals[7] || '').split(/[,;]+/).forEach(function (item) {
    var seg = item.trim();
    if (!seg) return;
    var p = seg.split(':');
    scorers.push({ name: String(p[0] || '').trim(), goals: p.length > 1 ? Number(p[1]) : 1 });
  });
  try {
    var res = apiSaveMatch(cfg.adminPin || '2026', {
      season: vals[0], comp: vals[1], gf: vals[2], ga: vals[3], opp: vals[4],
      penCv: vals[5], penOpp: vals[6], scorers: scorers
    });
    painel.getRange('C12:C17').clearContent();
    ss.toast(res.message, '⚽ Código Verde', 5);
  } catch (err) {
    ui.alert(String(err));
  }
}

function salvarJogadorDoPainel() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();
  var painel = ss.getSheetByName('Painel');
  if (!painel) { ui.alert('Aba Painel não encontrada.'); return; }
  var cfg = readConfigMap_(ss);
  var vals = painel.getRange('F10:F17').getValues().map(function (r) { return r[0]; });
  try {
    var res = apiSavePlayer(cfg.adminPin || '2026', {
      season: vals[0], name: vals[1], pos: vals[2], games: vals[3],
      goals: vals[4], assists: vals[5], photo: vals[6]
    });
    painel.getRange('F11:F16').clearContent();
    ss.toast(res.message, '⚽ Código Verde', 5);
  } catch (err) {
    ui.alert(String(err));
  }
}

function limparFormulariosPainel() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var painel = ss.getSheetByName('Painel');
  if (!painel) return;
  painel.getRange('C12:C17').clearContent();
  painel.getRange('F11:F16').clearContent();
  ss.toast('Campos dos formulários limpos.', '⚽ Código Verde', 3);
}
