/**
 * ============================================================================
 * CÓDIGO VERDE — API Privada + Painel Web Admin Responsivo (Google Apps Script)
 * ============================================================================
 * Arquivos no projeto Apps Script:
 *   1. Código.gs  -> cole este arquivo inteiro
 *   2. Painel.html -> clique em "+" → HTML, dê o nome exato "Painel" e cole Painel.html
 *
 * URLs após Implantar (App da Web: Executar como Eu / Qualquer pessoa):
 *   - API pública JSON (site):    https://script.google.com/macros/s/.../exec?season=2026
 *   - Painel Web Admin (celular): https://script.google.com/macros/s/.../exec?page=admin
 * ============================================================================
 */

var SHEET_NAMES = {
  CONFIG: 'Config',
  MATCHES: 'Jogos',
  SQUAD: 'Elenco',
  AWARDS: 'Awards_Categorias',
  VOTES: 'Votos_Awards',
  CARDS: 'Cartas_Especiais',
  RACHOES: 'Rachoes',
  AGENDA: 'Agenda',
  TOURNAMENTS: 'Torneios',
  WRAPPEDS: 'Wrappeds',
  ARTES: 'Artes'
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

function parseOptionalInt_(v) {
  if (v === '' || v === null || v === undefined) return null;
  var n = Number(v);
  return isNaN(n) ? null : n;
}

function verifyAdminPin_(ss, pin) {
  var cfg = readConfigMap_(ss);
  var expected = String(cfg.adminPin || '2026').trim();
  if (String(pin || '').trim() !== expected) {
    throw new Error('PIN administrativo incorreto.');
  }
  return cfg;
}

/**
 * Endpoint GET:
 * - ?page=admin     -> Abre o Painel Web Admin Responsivo (Painel.html)
 * - ?action=seasons -> Lista temporadas disponíveis para o site público
 * - ?season=2026    -> JSON completo da temporada para o site público (sem expor PIN)
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};

    // 1. Painel Web Admin Responsivo
    if (params.page === 'admin') {
      return HtmlService.createTemplateFromFile('Painel')
        .evaluate()
        .setTitle('Código Verde — Painel Admin')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1');
    }

    // 2. API Pública JSON (consumida pelo site oficial)
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var cfg = readConfigMap_(ss);
    var defaultSeason = Number(cfg.defaultSeason || cfg.season || 2026);
    var matchesRows = readSheetObjects_(ss, SHEET_NAMES.MATCHES);

    var seasonSet = {};
    seasonSet[defaultSeason] = true;
    matchesRows.forEach(function (r) {
      var yr = Number(r.season || defaultSeason);
      if (!isNaN(yr) && yr > 2000) seasonSet[yr] = true;
    });
    var availableYears = Object.keys(seasonSet).map(Number).sort(function (a, b) { return b - a; });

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
            title: 'CV ' + yr + ' — Além dos Números',
            file: 'data/' + yr + '.json',
            active: yr === defaultSeason
          };
        })
      });
    }

    var targetSeason = Number(params.season || defaultSeason);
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
        ovr: parseOptionalInt_(r.ovr),
        photo: normalizePhotoUrl_(r.photo)
      });
    });

    var specialCards = readSpecialCards_(ss, targetSeason, defaultSeason);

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
      specialCards: specialCards,
      rachoes: readRachoes_(ss, targetSeason, defaultSeason),
      agenda: readAgenda_(ss, targetSeason, defaultSeason),
      tournaments: readTournaments_(ss, targetSeason, defaultSeason),
      wrappeds: readWrappeds_(ss, targetSeason, defaultSeason),
      artes: readArtes_(ss, targetSeason, defaultSeason),
      awardsCategories: awardsCategories,
      _source: 'google-sheets',
      _updatedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({ error: true, message: String(err) });
  }
}

/**
 * Endpoint POST unificado (CORS-safe text/plain):
 * - Sem `action` (ou `action === 'submitVote'`): gravação pública de votos do CV Awards
 * - Com `action` administrativa: todas protegidas por PIN validado em Config!adminPin
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);
    var action = String(body.action || '').trim();

    if (action !== 'adminLogin') {
      locked = lock.tryLock(10000);
      if (!locked) {
        return jsonResponse_({ ok: false, error: true, message: 'Servidor ocupado salvando outra alteração. Tente novamente em 2 segundos.' });
      }
    }

    if (action && action !== 'submitVote') {
      var pin = body.pin;
      var p = body.payload || body;
      var result;
      if (action === 'adminLogin') result = apiAdminLogin(pin, p.season);
      else if (action === 'saveMatch') result = apiSaveMatch(pin, p);
      else if (action === 'updateMatch') result = apiUpdateMatch(pin, p);
      else if (action === 'deleteMatch') result = apiDeleteMatch(pin, p.season, p.matchId, p.reverseStats !== false);
      else if (action === 'savePlayer') result = apiSavePlayer(pin, p);
      else if (action === 'savePlayersBatch') result = apiSavePlayersBatch(pin, p);
      else if (action === 'deletePlayer') result = apiDeletePlayer(pin, p.season, p.name);
      else if (action === 'saveSpecialCard') result = apiSaveSpecialCard(pin, p);
      else if (action === 'deleteSpecialCard') result = apiDeleteSpecialCard(pin, p.season, p.cardId);
      else if (action === 'saveRachao') result = apiSaveRachao(pin, p);
      else if (action === 'deleteRachao') result = apiDeleteRachao(pin, p.season, p.rachaoId);
      else if (action === 'saveAgendaItem') result = apiSaveAgendaItem(pin, p);
      else if (action === 'deleteAgendaItem') result = apiDeleteAgendaItem(pin, p.season, p.agendaId);
      else if (action === 'saveTournament') result = apiSaveTournament(pin, p);
      else if (action === 'deleteTournament') result = apiDeleteTournament(pin, p.season, p.tournamentId);
      else if (action === 'saveWrapped') result = apiSaveWrapped(pin, p);
      else if (action === 'deleteWrapped') result = apiDeleteWrapped(pin, p.season, p.wrappedId);
      else if (action === 'saveArte') result = apiSaveArte(pin, p);
      else if (action === 'deleteArte') result = apiDeleteArte(pin, p.season, p.arteId);
      else if (action === 'setAwardWinner') result = apiSetAwardWinner(pin, p);
      else if (action === 'deleteVote') result = apiDeleteVote(pin, p.season, p.timestamp, p.voterName);
      else if (action === 'saveConfig') result = apiSaveConfig(pin, p);
      else throw new Error('Ação desconhecida: ' + action);
      return jsonResponse_(result);
    }

    // Fluxo público: voto do CV Awards
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAMES.VOTES);
    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAMES.VOTES);
      sheet.appendRow(['timestamp', 'season', 'voterName', 'picks_json', 'resumo']);
    }

    var season = body.season || 2026;
    var voterName = String(body.voterName || 'Anônimo').trim().slice(0, 80);
    var picks = body.picks || {};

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
    return jsonResponse_({ ok: false, error: true, message: String(err && err.message ? err.message : err) });
  } finally {
    if (locked) {
      try { lock.releaseLock(); } catch (e2) {}
    }
  }
}

/**
 * ============================================================================
 * APIs INTERNAS DO PAINEL ADMIN (PWA via doPost + Apps Script Painel.html)
 * Todas protegidas pelo PIN privado salvo em Config!adminPin
 * ============================================================================
 */
function buildAdminState_(ss, seasonOverride) {
  var cfg = readConfigMap_(ss);
  var defaultSeason = Number(cfg.defaultSeason || 2026);
  var season = Number(seasonOverride || defaultSeason);

  var matchesAll = readSheetObjects_(ss, SHEET_NAMES.MATCHES);
  var seasonSet = {};
  seasonSet[defaultSeason] = true;
  seasonSet[season] = true;
  var matches = [];
  var v = 0, emp = 0, d = 0, gp = 0, gc = 0, cs = 0;

  matchesAll.forEach(function (r) {
    var rYr = Number(r.season || defaultSeason);
    if (rYr) seasonSet[rYr] = true;
    if (rYr !== season) return;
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
    var penCv = parseOptionalInt_(r.pen_cv);
    var penOpp = parseOptionalInt_(r.pen_opp);
    var summary = null;
    if (r.summary_json) {
      try { summary = JSON.parse(String(r.summary_json)); } catch (e) {}
    }
    matches.push({
      id: parseOptionalInt_(r.id) || (matches.length + 1),
      comp: String(r.comp || 'Amistoso').trim(),
      gf: gf,
      ga: ga,
      opp: opp,
      pen: (penCv !== null && penOpp !== null) ? { cv: penCv, opp: penOpp } : null,
      summary: summary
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
      ovr: parseOptionalInt_(r.ovr),
      photo: normalizePhotoUrl_(r.photo) || ''
    });
  });
  squad.sort(function (a, b) {
    return (b.goals - a.goals) || a.name.localeCompare(b.name);
  });

  var specialCards = readSpecialCards_(ss, season, defaultSeason);
  var rachoes = readRachoes_(ss, season, defaultSeason);

  var awardsAll = readSheetObjects_(ss, SHEET_NAMES.AWARDS);
  var awardsCategories = awardsAll
    .filter(function (r) { return Number(r.season || defaultSeason) === season && String(r.id || '').trim(); })
    .map(function (r) {
      return {
        id: String(r.id).trim(),
        title: String(r.title || '').trim(),
        desc: String(r.desc || '').trim(),
        lockedWinner: String(r.lockedWinner || '').trim() || null,
        humorous: String(r.humorous).toLowerCase() === 'true' || r.humorous === true
      };
    });

  var votesAll = readSheetObjects_(ss, SHEET_NAMES.VOTES);
  var votes = votesAll
    .filter(function (r) { return Number(r.season || defaultSeason) === season; })
    .map(function (r) {
      var picks = {};
      try { picks = JSON.parse(String(r.picks_json || '{}')); } catch (e) {}
      return {
        timestamp: String(r.timestamp || ''),
        voterName: String(r.voterName || 'Anônimo'),
        picks: picks,
        resumo: String(r.resumo || '')
      };
    })
    .reverse();

  var j = matches.length;
  var pts = v * 3 + emp;
  var aprov = j > 0 ? Number(((pts / (j * 3)) * 100).toFixed(1)) : 0;
  var ownKey = 'ownGoals_' + season;
  var ownGoals = Number(cfg[ownKey] !== undefined ? cfg[ownKey] : (cfg.ownGoals || 0));

  return {
    ok: true,
    season: season,
    availableSeasons: Object.keys(seasonSet).map(Number).sort(function (a, b) { return b - a; }),
    clubName: String(cfg.clubName || 'Código Verde'),
    ownGoals: ownGoals,
    config: {
      title: String(cfg['title_' + season] || cfg.title || ('CV ' + season + ' — Além dos Números')),
      kicker: String(cfg['kicker_' + season] || cfg.kicker || ('Retrospectiva Oficial • Temporada ' + season)),
      heroLead: String(cfg['heroLead_' + season] || cfg.heroLead || ''),
      ownGoals: ownGoals
    },
    hasFotosFolder: Boolean(cfg.fotosFolderId),
    kpis: { j: j, v: v, e: emp, d: d, gp: gp, gc: gc, sg: gp - gc, cs: cs, aprov: aprov },
    matches: matches.reverse(),
    squad: squad,
    specialCards: specialCards,
    rachoes: rachoes,
    agenda: readAgenda_(ss, season, defaultSeason),
    tournaments: readTournaments_(ss, season, defaultSeason),
    wrappeds: readWrappeds_(ss, season, defaultSeason),
    artes: readArtes_(ss, season, defaultSeason),
    awardsCategories: awardsCategories,
    votes: votes
  };
}

function apiAdminLogin(pin, season) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  return buildAdminState_(ss, season);
}

function applySquadDelta_(ss, season, deltas, sign) {
  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
  if (!elenco) return;
  if (String(elenco.getRange(1, 9).getValue() || '').trim().toLowerCase() !== 'ovr') {
    elenco.getRange(1, 9).setValue('ovr').setFontWeight('bold');
  }
  var mult = sign < 0 ? -1 : 1;

  Object.keys(deltas).forEach(function (rawName) {
    var d = deltas[rawName];
    var pName = String(rawName || '').trim();
    if (!pName) return;

    if (/^gol\s*contra$/i.test(pName)) {
      if (d.goals) {
        var cfgSheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
        if (cfgSheet) {
          var cVals = cfgSheet.getDataRange().getValues();
          var keySeason = 'ownGoals_' + season;
          var targetRow = -1;
          var fallbackRow = -1;
          for (var i = 1; i < cVals.length; i++) {
            var k = String(cVals[i][0]).trim();
            if (k === keySeason) { targetRow = i + 1; break; }
            if (k === 'ownGoals') fallbackRow = i + 1;
          }
          var rowToUse = targetRow !== -1 ? targetRow : fallbackRow;
          if (rowToUse !== -1) {
            var cur = Number(cfgSheet.getRange(rowToUse, 2).getValue() || 0);
            cfgSheet.getRange(rowToUse, 2).setValue(Math.max(0, cur + d.goals * mult));
          } else if (d.goals * mult > 0) {
            cfgSheet.appendRow([keySeason, d.goals * mult]);
          }
        }
      }
      return;
    }

    var eLast = elenco.getLastRow();
    var foundRow = -1;
    var existing = null;
    if (eLast >= 2) {
      var eRows = elenco.getRange(2, 1, eLast - 1, 9).getValues();
      for (var r = 0; r < eRows.length; r++) {
        if (Number(eRows[r][0]) === season && String(eRows[r][2]).trim().toLowerCase() === pName.toLowerCase()) {
          foundRow = r + 2;
          existing = eRows[r];
          break;
        }
      }
    }

    if (foundRow !== -1) {
      var curG = existing[4] !== '' && existing[4] !== null ? Number(existing[4]) : 0;
      var curGoals = Number(existing[5] || 0);
      var curA = existing[6] !== '' && existing[6] !== null ? Number(existing[6]) : 0;
      var nextG = d.games ? Math.max(0, curG + d.games * mult) : existing[4];
      var nextGoals = d.goals ? Math.max(0, curGoals + d.goals * mult) : curGoals;
      var nextA = d.assists ? Math.max(0, curA + d.assists * mult) : existing[6];
      elenco.getRange(foundRow, 5, 1, 3).setValues([[nextG, nextGoals, nextA]]);
    } else if (mult > 0) {
      elenco.appendRow([
        season,
        slugify_(pName),
        pName,
        '',
        d.games ? d.games : '',
        d.goals ? d.goals : 0,
        d.assists ? d.assists : '',
        '',
        ''
      ]);
    }
  });
}

function buildDeltasFromSummary_(payload) {
  var deltas = {};
  function add(name, field, qty) {
    var n = String(name || '').trim();
    if (!n || !qty) return;
    if (!deltas[n]) deltas[n] = { games: 0, goals: 0, assists: 0 };
    deltas[n][field] += Number(qty);
  }
  (payload.attendance || []).forEach(function (n) { add(n, 'games', 1); });
  (payload.scorers || []).forEach(function (sc) { add(sc.name, 'goals', Number(sc.goals || 0)); });
  (payload.assists || []).forEach(function (as) { add(as.name, 'assists', Number(as.assists || as.qty || 0)); });
  return deltas;
}

function apiSaveMatch(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var jogos = ss.getSheetByName(SHEET_NAMES.MATCHES);
  if (String(jogos.getRange(1, 9).getValue() || '').trim().toLowerCase() !== 'summary_json') {
    jogos.getRange(1, 9).setValue('summary_json').setFontWeight('bold');
  }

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

  var summaryObj = payload.summary || {
    attendance: Array.isArray(payload.attendance) ? payload.attendance : [],
    scorers: Array.isArray(payload.scorers) ? payload.scorers : [],
    assists: Array.isArray(payload.assists) ? payload.assists : [],
    events: Array.isArray(payload.events) ? payload.events : [],
    mvp: String(payload.mvp || '').trim()
  };

  jogos.appendRow([season, nextId, comp, gf, ga, opp, penCv, penOpp, JSON.stringify(summaryObj)]);
  applySquadDelta_(ss, season, buildDeltasFromSummary_(summaryObj), 1);

  var state = buildAdminState_(ss, season);
  state.message = 'Jogo #' + nextId + ' (CV ' + gf + ' x ' + ga + ' ' + opp + ') salvo com sucesso!';
  return state;
}

function apiUpdateMatch(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var jogos = ss.getSheetByName(SHEET_NAMES.MATCHES);
  if (String(jogos.getRange(1, 9).getValue() || '').trim().toLowerCase() !== 'summary_json') {
    jogos.getRange(1, 9).setValue('summary_json').setFontWeight('bold');
  }

  var season = Number(payload.season || 2026);
  var matchId = Number(payload.matchId || payload.id);
  var lastRow = jogos.getLastRow();
  var targetRow = -1;
  var oldSummaryRaw = '';
  if (lastRow >= 2) {
    var cols = Math.min(9, Math.max(2, jogos.getLastColumn()));
    var rows = jogos.getRange(2, 1, lastRow - 1, cols).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (Number(rows[i][0]) === season && Number(rows[i][1]) === matchId) {
        targetRow = i + 2;
        if (cols >= 9 && rows[i][8]) oldSummaryRaw = String(rows[i][8]);
        break;
      }
    }
  }
  if (targetRow === -1) throw new Error('Jogo #' + matchId + ' não encontrado.');

  var comp = String(payload.comp || 'Amistoso').trim();
  var gf = Number(payload.gf);
  var ga = Number(payload.ga);
  var opp = String(payload.opp || '').trim();
  var penCv = payload.penCv !== '' && payload.penCv !== null && payload.penCv !== undefined ? Number(payload.penCv) : '';
  var penOpp = payload.penOpp !== '' && payload.penOpp !== null && payload.penOpp !== undefined ? Number(payload.penOpp) : '';
  if (!opp || isNaN(gf) || isNaN(ga)) throw new Error('Placar ou adversário inválido.');

  var hasNewSummary = payload.summary !== undefined && payload.summary !== null;
  var recalcSquad = hasNewSummary && payload.recalcSquad !== false;

  if (hasNewSummary) {
    if (recalcSquad && oldSummaryRaw) {
      try {
        var oldSum = JSON.parse(oldSummaryRaw);
        applySquadDelta_(ss, season, buildDeltasFromSummary_(oldSum), -1);
      } catch (e) {}
    }

    var newSummary = {
      attendance: Array.isArray(payload.summary.attendance) ? payload.summary.attendance : [],
      scorers: Array.isArray(payload.summary.scorers) ? payload.summary.scorers : [],
      assists: Array.isArray(payload.summary.assists) ? payload.summary.assists : [],
      events: Array.isArray(payload.summary.events) ? payload.summary.events : [],
      mvp: String(payload.summary.mvp || '').trim()
    };

    jogos.getRange(targetRow, 3, 1, 7).setValues([[comp, gf, ga, opp, penCv, penOpp, JSON.stringify(newSummary)]]);

    if (recalcSquad) {
      applySquadDelta_(ss, season, buildDeltasFromSummary_(newSummary), 1);
    }
  } else {
    jogos.getRange(targetRow, 3, 1, 6).setValues([[comp, gf, ga, opp, penCv, penOpp]]);
  }

  var state = buildAdminState_(ss, season);
  state.message = recalcSquad
    ? 'Jogo #' + matchId + ' e súmula atualizados (Elenco recalculado)!'
    : 'Jogo #' + matchId + ' atualizado!';
  return state;
}

function apiDeleteMatch(pin, season, matchId, reverseStats) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var jogos = ss.getSheetByName(SHEET_NAMES.MATCHES);
  var lastRow = jogos.getLastRow();
  var targetRow = -1;
  var summaryRaw = '';
  if (lastRow >= 2) {
    var cols = Math.min(9, jogos.getLastColumn());
    var rows = jogos.getRange(2, 1, lastRow - 1, cols).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (Number(rows[i][0]) === Number(season) && Number(rows[i][1]) === Number(matchId)) {
        targetRow = i + 2;
        if (cols >= 9 && rows[i][8]) summaryRaw = String(rows[i][8]);
        break;
      }
    }
  }
  if (targetRow === -1) throw new Error('Jogo #' + matchId + ' não encontrado.');

  if (reverseStats !== false && summaryRaw) {
    try {
      var sumObj = JSON.parse(summaryRaw);
      applySquadDelta_(ss, Number(season), buildDeltasFromSummary_(sumObj), -1);
    } catch (e) {}
  }

  jogos.deleteRow(targetRow);
  var state = buildAdminState_(ss, season);
  state.message = 'Jogo #' + matchId + ' removido' + (reverseStats !== false && summaryRaw ? ' (estatísticas estornadas).' : '.');
  return state;
}

function uploadPhotoToDrive_(cfg, photoBase64, fileSlug, sizeSuffix) {
  var folderId = String(cfg.fotosFolderId || '').trim();
  if (!folderId) throw new Error('Configure fotosFolderId na aba Config para subir fotos.');
  var parts = String(photoBase64).split(',');
  var mimeMatch = parts[0].match(/data:([^;]+);base64/);
  var mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  var ext = mimeType.indexOf('png') !== -1 ? 'png' : (mimeType.indexOf('webp') !== -1 ? 'webp' : 'jpg');
  var bytes = Utilities.base64Decode(parts[1] || parts[0]);
  var fileName = fileSlug + '.' + ext;
  var blob = Utilities.newBlob(bytes, mimeType, fileName);

  var folder = DriveApp.getFolderById(folderId);
  var oldFiles = folder.getFilesByName(fileName);
  while (oldFiles.hasNext()) {
    oldFiles.next().setTrashed(true);
  }
  var created = folder.createFile(blob);
  created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://lh3.googleusercontent.com/d/' + created.getId() + (sizeSuffix || '=s800');
}

function readSpecialCards_(ss, targetSeason, defaultSeason) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.CARDS);
  var list = [];
  rows.forEach(function (r) {
    var yr = Number(r.season || defaultSeason);
    if (yr !== targetSeason) return;
    var player = String(r.player || '').trim();
    if (!player) return;
    var rarity = String(r.rarity || 'motm').trim().toLowerCase();
    if (['motm', 'tots', 'icon'].indexOf(rarity) === -1) rarity = 'motm';
    list.push({
      id: String(r.id || slugify_(player + '-' + rarity + '-' + (r.title || ''))),
      season: yr,
      player: player,
      rarity: rarity,
      ovr: parseOptionalInt_(r.ovr),
      title: String(r.title || '').trim(),
      subtitle: String(r.subtitle || '').trim(),
      matchId: parseOptionalInt_(r.matchId),
      photo: normalizePhotoUrl_(r.photo) || ''
    });
  });
  return list;
}

function ensureCardsSheet_(ss) {
  var sh = ss.getSheetByName(SHEET_NAMES.CARDS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAMES.CARDS);
    sh.appendRow(['id', 'season', 'player', 'rarity', 'ovr', 'title', 'subtitle', 'matchId', 'photo']);
    sh.getRange(1, 1, 1, 9).setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    sh.setFrozenRows(1);
  }
  return sh;
}

function apiSavePlayer(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = verifyAdminPin_(ss, pin);

  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
  // Garante coluna 9 ("ovr") na aba Elenco automaticamente
  if (String(elenco.getRange(1, 9).getValue() || '').trim().toLowerCase() !== 'ovr') {
    elenco.getRange(1, 9).setValue('ovr').setFontWeight('bold');
  }

  var season = Number(payload.season || 2026);
  var name = String(payload.name || '').trim();
  if (!name) throw new Error('Informe o nome do jogador.');

  var pos = String(payload.pos || '').trim().toUpperCase();
  var gamesVal = payload.games !== '' && payload.games !== null && payload.games !== undefined ? Number(payload.games) : '';
  var goalsVal = payload.goals !== '' && payload.goals !== null && payload.goals !== undefined ? Number(payload.goals) : null;
  var assistsVal = payload.assists !== '' && payload.assists !== null && payload.assists !== undefined ? Number(payload.assists) : '';
  var ovrVal = payload.ovr !== '' && payload.ovr !== null && payload.ovr !== undefined ? Math.max(50, Math.min(99, Math.round(Number(payload.ovr)))) : '';
  var photoUrl = String(payload.photo || '').trim();

  if (payload.photoBase64) {
    photoUrl = uploadPhotoToDrive_(cfg, payload.photoBase64, slugify_(name) + '-' + season);
  } else if (photoUrl) {
    photoUrl = normalizePhotoUrl_(photoUrl);
  }

  var eLast = elenco.getLastRow();
  var foundRow = -1;
  var existingRow = null;
  if (eLast >= 2) {
    var eRows = elenco.getRange(2, 1, eLast - 1, 9).getValues();
    for (var r = 0; r < eRows.length; r++) {
      if (Number(eRows[r][0]) === season && String(eRows[r][2]).trim().toLowerCase() === name.toLowerCase()) {
        foundRow = r + 2;
        existingRow = eRows[r];
        break;
      }
    }
  }

  if (foundRow !== -1) {
    var nextPos = pos !== '' ? pos : existingRow[3];
    var nextGames = gamesVal !== '' ? gamesVal : existingRow[4];
    var nextGoals = goalsVal !== null ? goalsVal : existingRow[5];
    var nextAssists = assistsVal !== '' ? assistsVal : existingRow[6];
    var nextPhoto = payload.clearPhoto ? '' : (photoUrl !== '' ? photoUrl : existingRow[7]);
    var nextOvr = ovrVal !== '' ? ovrVal : existingRow[8];
    elenco.getRange(foundRow, 4, 1, 6).setValues([[nextPos, nextGames, nextGoals, nextAssists, nextPhoto, nextOvr]]);
  } else {
    elenco.appendRow([season, slugify_(name), name, pos, gamesVal, goalsVal !== null ? goalsVal : 0, assistsVal, photoUrl, ovrVal]);
  }

  var state = buildAdminState_(ss, season);
  state.message = 'Jogador "' + name + '" salvo com sucesso!';
  return state;
}

function apiSavePlayersBatch(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
  if (String(elenco.getRange(1, 9).getValue() || '').trim().toLowerCase() !== 'ovr') {
    elenco.getRange(1, 9).setValue('ovr').setFontWeight('bold');
  }

  var season = Number(payload.season || 2026);
  var rawList = Array.isArray(payload.players) ? payload.players : [];
  if (!rawList.length) throw new Error('Nenhum jogador informado na lista.');

  var existingMap = {};
  var eLast = elenco.getLastRow();
  if (eLast >= 2) {
    var eRows = elenco.getRange(2, 1, eLast - 1, 3).getValues();
    for (var r = 0; r < eRows.length; r++) {
      if (Number(eRows[r][0]) === season) {
        var key = String(eRows[r][2] || '').trim().toLowerCase();
        if (key) existingMap[key] = true;
      }
    }
  }

  var toAppend = [];
  rawList.forEach(function (item) {
    var name = String(typeof item === 'string' ? item : (item && item.name || '')).trim();
    var pos = String(typeof item === 'object' && item && item.pos ? item.pos : '').trim().toUpperCase();
    if (!name) return;
    var key = name.toLowerCase();
    if (existingMap[key]) return;
    existingMap[key] = true;
    toAppend.push([season, slugify_(name), name, pos, '', 0, '', '', '']);
  });

  if (toAppend.length) {
    elenco.getRange(elenco.getLastRow() + 1, 1, toAppend.length, 9).setValues(toAppend);
  }

  var state = buildAdminState_(ss, season);
  state.addedCount = toAppend.length;
  state.message = toAppend.length
    ? (toAppend.length + (toAppend.length === 1 ? ' jogador cadastrado!' : ' jogadores cadastrados no elenco!'))
    : 'Todos os jogadores da lista já estavam cadastrados.';
  return state;
}

function apiDeletePlayer(pin, season, name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
  var target = String(name || '').trim().toLowerCase();
  if (elenco && target && elenco.getLastRow() >= 2) {
    var rows = elenco.getRange(2, 1, elenco.getLastRow() - 1, 3).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (Number(rows[i][0]) === Number(season) && String(rows[i][2]).trim().toLowerCase() === target) {
        elenco.deleteRow(i + 2);
        break;
      }
    }
  }
  var state = buildAdminState_(ss, Number(season || 2026));
  state.message = 'Jogador "' + name + '" removido.';
  return state;
}

function apiSaveSpecialCard(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = verifyAdminPin_(ss, pin);

  var sh = ensureCardsSheet_(ss);
  var season = Number(payload.season || 2026);
  var player = String(payload.player || '').trim();
  if (!player) throw new Error('Selecione um jogador.');

  var rarity = String(payload.rarity || 'motm').trim().toLowerCase();
  if (['motm', 'tots', 'icon'].indexOf(rarity) === -1) rarity = 'motm';
  var ovrVal = payload.ovr !== '' && payload.ovr !== null && payload.ovr !== undefined ? Math.max(50, Math.min(99, Math.round(Number(payload.ovr)))) : 88;
  var title = String(payload.title || '').trim();
  var subtitle = String(payload.subtitle || '').trim();
  var matchId = payload.matchId !== '' && payload.matchId !== null && payload.matchId !== undefined ? Number(payload.matchId) : '';
  var cardId = String(payload.id || '').trim() || ('card-' + Date.now());
  var photoUrl = String(payload.photo || '').trim();

  if (payload.photoBase64) {
    photoUrl = uploadPhotoToDrive_(cfg, payload.photoBase64, slugify_(player) + '-' + rarity + '-' + Date.now());
  } else if (photoUrl) {
    photoUrl = normalizePhotoUrl_(photoUrl);
  }

  sh.appendRow([cardId, season, player, rarity, ovrVal, title, subtitle, matchId, photoUrl]);

  var state = buildAdminState_(ss, season);
  state.message = 'Carta especial de ' + player + ' publicada!';
  return state;
}

function apiDeleteSpecialCard(pin, season, cardId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var sh = ss.getSheetByName(SHEET_NAMES.CARDS);
  if (sh && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][0]).trim() === String(cardId).trim()) {
        sh.deleteRow(i + 2);
        break;
      }
    }
  }

  var state = buildAdminState_(ss, Number(season || 2026));
  state.message = 'Carta especial removida.';
  return state;
}

function ensureRachoesSheet_(ss) {
  var sh = ss.getSheetByName(SHEET_NAMES.RACHOES);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAMES.RACHOES);
    sh.appendRow(['id', 'season', 'label', 'teamA', 'scoreA', 'scoreB', 'teamB', 'scorers_json', 'penA', 'penB']);
    sh.getRange(1, 1, 1, 10).setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    sh.setFrozenRows(1);
  } else {
    if (String(sh.getRange(1, 9).getValue() || '').trim().toLowerCase() !== 'pena') {
      sh.getRange(1, 9).setValue('penA').setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    }
    if (String(sh.getRange(1, 10).getValue() || '').trim().toLowerCase() !== 'penb') {
      sh.getRange(1, 10).setValue('penB').setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    }
  }
  return sh;
}

function readRachoes_(ss, targetSeason, defaultSeason) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.RACHOES);
  var matches = [];
  var scorerMap = {};
  rows.forEach(function (r) {
    var yr = Number(r.season || defaultSeason);
    if (yr !== targetSeason) return;
    var scList = [];
    try { scList = JSON.parse(String(r.scorers_json || '[]')); } catch (e) {}
    var hasPen = r.penA !== '' && r.penA !== undefined && r.penA !== null && r.penB !== '' && r.penB !== undefined && r.penB !== null;
    matches.push({
      id: String(r.id || ('rachao-' + (matches.length + 1))),
      label: String(r.label || ('Rachão #' + (matches.length + 1))).trim(),
      teamA: String(r.teamA || 'Preto').trim(),
      scoreA: Number(r.scoreA || 0),
      scoreB: Number(r.scoreB || 0),
      teamB: String(r.teamB || 'Branco').trim(),
      pen: hasPen ? { a: Number(r.penA), b: Number(r.penB) } : null,
      scorers: scList
    });
    scList.forEach(function (s) {
      var n = String(s.name || '').trim();
      var g = Number(s.goals || 0);
      if (!n || g <= 0 || /^gol\s*contra$/i.test(n)) return;
      scorerMap[n] = (scorerMap[n] || 0) + g;
    });
  });
  if (!matches.length) return null;
  var scorers = Object.keys(scorerMap).map(function (n) { return { name: n, goals: scorerMap[n] }; });
  scorers.sort(function (a, b) { return (b.goals - a.goals) || a.name.localeCompare(b.name); });
  return {
    title: 'Rachões do Código Verde ' + targetSeason,
    subtitle: 'Contabilizados separadamente dos jogos oficiais (Preto × Branco)',
    matches: matches,
    scorers: scorers
  };
}

function apiSaveRachao(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var sh = ensureRachoesSheet_(ss);
  var season = Number(payload.season || 2026);
  var label = String(payload.label || 'Rachão CV').trim();
  var teamA = String(payload.teamA || 'Preto').trim();
  var teamB = String(payload.teamB || 'Branco').trim();
  var scoreA = Number(payload.scoreA || 0);
  var scoreB = Number(payload.scoreB || 0);
  var penA = payload.penA !== '' && payload.penA !== null && payload.penA !== undefined ? Number(payload.penA) : '';
  var penB = payload.penB !== '' && payload.penB !== null && payload.penB !== undefined ? Number(payload.penB) : '';
  var scorers = Array.isArray(payload.scorers) ? payload.scorers : [];
  var id = 'rachao-' + Date.now();

  sh.appendRow([id, season, label, teamA, scoreA, scoreB, teamB, JSON.stringify(scorers), penA, penB]);
  var state = buildAdminState_(ss, season);
  var penTxt = (penA !== '' && penB !== '') ? (' (pên. ' + penA + '×' + penB + ')') : '';
  state.message = label + ' (' + teamA + ' ' + scoreA + '×' + scoreB + ' ' + teamB + penTxt + ') salvo!';
  return state;
}

function apiDeleteRachao(pin, season, rachaoId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var sh = ss.getSheetByName(SHEET_NAMES.RACHOES);
  if (sh && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][0]).trim() === String(rachaoId).trim()) {
        sh.deleteRow(i + 2);
        break;
      }
    }
  }
  var state = buildAdminState_(ss, Number(season || 2026));
  state.message = 'Rachão removido.';
  return state;
}

function apiSetAwardWinner(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var sh = ss.getSheetByName(SHEET_NAMES.AWARDS);
  var season = Number(payload.season || 2026);
  var catId = String(payload.categoryId || '').trim();
  var winner = String(payload.winner || '').trim();
  if (sh && catId && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (Number(rows[i][0]) === season && String(rows[i][1]).trim() === catId) {
        sh.getRange(i + 2, 5).setValue(winner);
        break;
      }
    }
  }
  var state = buildAdminState_(ss, season);
  state.message = winner ? ('Vencedor oficial definido: ' + winner) : 'Vencedor removido.';
  return state;
}

function apiDeleteVote(pin, season, timestamp, voterName) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var sh = ss.getSheetByName(SHEET_NAMES.VOTES);
  if (sh && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][0]) === String(timestamp) && String(rows[i][2]).trim() === String(voterName).trim()) {
        sh.deleteRow(i + 2);
        break;
      }
    }
  }
  var state = buildAdminState_(ss, Number(season || 2026));
  state.message = 'Voto removido.';
  return state;
}

function setConfigKey_(cfgSheet, key, value) {
  var vals = cfgSheet.getDataRange().getValues();
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === key) {
      cfgSheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  cfgSheet.appendRow([key, value]);
}

function apiSaveConfig(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var cfgSheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
  var season = Number(payload.season || 2026);
  if (payload.title !== undefined) setConfigKey_(cfgSheet, 'title_' + season, String(payload.title).trim());
  if (payload.kicker !== undefined) setConfigKey_(cfgSheet, 'kicker_' + season, String(payload.kicker).trim());
  if (payload.heroLead !== undefined) setConfigKey_(cfgSheet, 'heroLead_' + season, String(payload.heroLead).trim());
  if (payload.ownGoals !== undefined && payload.ownGoals !== '') {
    setConfigKey_(cfgSheet, 'ownGoals_' + season, Math.max(0, Number(payload.ownGoals)));
    if (season === 2026) setConfigKey_(cfgSheet, 'ownGoals', Math.max(0, Number(payload.ownGoals)));
  }
  if (payload.newPin && String(payload.newPin).trim().length >= 4) {
    setConfigKey_(cfgSheet, 'adminPin', String(payload.newPin).trim());
  }

  var state = buildAdminState_(ss, season);
  state.message = payload.newPin ? 'Configurações e novo PIN salvos!' : 'Configurações salvas!';
  return state;
}

/* ==================== ARTES & AVISOS ==================== */
function ensureArtesSheet_(ss) {
  var sh = ss.getSheetByName(SHEET_NAMES.ARTES);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAMES.ARTES);
    sh.appendRow(['id', 'season', 'category', 'title', 'caption', 'image', 'featured', 'createdAt', 'expiresAt']);
    sh.getRange(1, 1, 1, 9).setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    sh.setFrozenRows(1);
  } else {
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h || '').trim(); });
    if (headers.indexOf('expiresAt') === -1) {
      var nextCol = lastCol + 1;
      sh.getRange(1, nextCol).setValue('expiresAt').setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    }
  }
  return sh;
}

function readArtes_(ss, targetSeason, defaultSeason) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.ARTES);
  var list = [];
  rows.forEach(function (r) {
    var yr = Number(r.season || defaultSeason);
    if (yr !== targetSeason) return;
    var image = normalizePhotoUrl_(r.image);
    if (!image) return;
    var cat = String(r.category || 'confronto').trim().toLowerCase();
    if (['confronto', 'tabela', 'aviso'].indexOf(cat) === -1) cat = 'confronto';
    list.push({
      id: String(r.id || ('arte-' + r._row)),
      season: yr,
      category: cat,
      title: String(r.title || '').trim(),
      caption: String(r.caption || '').trim(),
      image: image,
      featured: String(r.featured).toLowerCase() === 'true' || r.featured === true,
      createdAt: String(r.createdAt || ''),
      expiresAt: normalizeDateIso_(r.expiresAt)
    });
  });
  return list.reverse();
}

function apiSaveArte(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = verifyAdminPin_(ss, pin);
  var sh = ensureArtesSheet_(ss);

  var season = Number(payload.season || 2026);
  var category = String(payload.category || 'confronto').trim().toLowerCase();
  if (['confronto', 'tabela', 'aviso'].indexOf(category) === -1) category = 'confronto';
  var title = String(payload.title || '').trim();
  var caption = String(payload.caption || '').trim();
  var featured = Boolean(payload.featured);
  var expiresAt = normalizeDateIso_(payload.expiresAt);
  var imageUrl = String(payload.image || '').trim();
  var id = 'arte-' + Date.now();

  if (payload.imageBase64) {
    imageUrl = uploadPhotoToDrive_(cfg, payload.imageBase64, 'arte-' + slugify_(title || category) + '-' + Date.now(), '=s1400');
  } else if (imageUrl) {
    imageUrl = normalizePhotoUrl_(imageUrl);
  }
  if (!imageUrl) throw new Error('Selecione uma imagem para publicar a arte.');

  if (featured && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (Number(rows[i][1]) === season && (String(rows[i][6]).toLowerCase() === 'true' || rows[i][6] === true)) {
        sh.getRange(i + 2, 7).setValue(false);
      }
    }
  }

  sh.appendRow([id, season, category, title || 'Arte Oficial CV', caption, imageUrl, featured, new Date().toISOString(), expiresAt]);
  var state = buildAdminState_(ss, season);
  state.message = 'Arte publicada com sucesso!';
  return state;
}

function apiDeleteArte(pin, season, arteId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  var sh = ss.getSheetByName(SHEET_NAMES.ARTES);
  if (sh && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][0]).trim() === String(arteId).trim()) {
        sh.deleteRow(i + 2);
        break;
      }
    }
  }
  var state = buildAdminState_(ss, Number(season || 2026));
  state.message = 'Arte removida.';
  return state;
}

/* ==================== AGENDA DO TIME ==================== */
function ensureAgendaSheet_(ss) {
  var sh = ss.getSheetByName(SHEET_NAMES.AGENDA);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAMES.AGENDA);
    sh.appendRow(['id', 'season', 'date', 'time', 'type', 'title', 'comp', 'location', 'mapsUrl', 'notes']);
    sh.getRange(1, 1, 1, 10).setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    sh.setFrozenRows(1);
  }
  return sh;
}

function normalizeDateIso_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) {
    var y = v.getFullYear();
    var m = ('0' + (v.getMonth() + 1)).slice(-2);
    var d = ('0' + v.getDate()).slice(-2);
    return y + '-' + m + '-' + d;
  }
  var s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

function readAgenda_(ss, targetSeason, defaultSeason) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.AGENDA);
  var list = [];
  rows.forEach(function (r) {
    var yr = Number(r.season || defaultSeason);
    if (yr !== targetSeason) return;
    var title = String(r.title || '').trim();
    var date = normalizeDateIso_(r.date);
    if (!title && !date) return;
    list.push({
      id: String(r.id || ('ag-' + (list.length + 1))).trim(),
      season: yr,
      date: date,
      time: String(r.time || '').trim(),
      type: String(r.type || 'jogo').trim().toLowerCase(),
      title: title,
      comp: String(r.comp || '').trim(),
      location: String(r.location || '').trim(),
      mapsUrl: String(r.mapsUrl || '').trim(),
      notes: String(r.notes || '').trim()
    });
  });
  list.sort(function (a, b) {
    return (a.date + ' ' + a.time).localeCompare(b.date + ' ' + b.time);
  });
  return list;
}

function apiSaveAgendaItem(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  var sh = ensureAgendaSheet_(ss);
  var season = Number(payload.season || 2026);
  var id = String(payload.id || '').trim() || ('ag-' + Date.now());
  var date = normalizeDateIso_(payload.date);
  var time = String(payload.time || '').trim();
  var type = String(payload.type || 'jogo').trim().toLowerCase();
  var title = String(payload.title || '').trim();
  var comp = String(payload.comp || '').trim();
  var location = String(payload.location || '').trim();
  var mapsUrl = String(payload.mapsUrl || '').trim();
  var notes = String(payload.notes || '').trim();
  if (!date || !title) throw new Error('Informe data e título/adversário do compromisso.');

  var foundRow = -1;
  if (sh.getLastRow() >= 2) {
    var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]).trim() === id) { foundRow = i + 2; break; }
    }
  }
  var rowVals = [id, season, date, time, type, title, comp, location, mapsUrl, notes];
  if (foundRow !== -1) sh.getRange(foundRow, 1, 1, 10).setValues([rowVals]);
  else sh.appendRow(rowVals);

  var state = buildAdminState_(ss, season);
  state.message = 'Compromisso "' + title + '" salvo na Agenda!';
  return state;
}

function apiDeleteAgendaItem(pin, season, agendaId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  var sh = ss.getSheetByName(SHEET_NAMES.AGENDA);
  if (sh && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][0]).trim() === String(agendaId).trim()) {
        sh.deleteRow(i + 2);
        break;
      }
    }
  }
  var state = buildAdminState_(ss, Number(season || 2026));
  state.message = 'Compromisso removido da Agenda.';
  return state;
}

/* ==================== TORNEIOS ==================== */
function ensureTournamentsSheet_(ss) {
  var sh = ss.getSheetByName(SHEET_NAMES.TOURNAMENTS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAMES.TOURNAMENTS);
    sh.appendRow(['id', 'season', 'name', 'type', 'status']);
    sh.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readTournaments_(ss, targetSeason, defaultSeason) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.TOURNAMENTS);
  var list = [];
  rows.forEach(function (r) {
    var yr = Number(r.season || defaultSeason);
    if (yr !== targetSeason) return;
    var name = String(r.name || '').trim();
    if (!name) return;
    list.push({
      id: String(r.id || slugify_(name)).trim(),
      season: yr,
      name: name,
      type: String(r.type || 'Copa').trim(),
      status: String(r.status || 'Em andamento').trim()
    });
  });
  return list;
}

function apiSaveTournament(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  var sh = ensureTournamentsSheet_(ss);
  var season = Number(payload.season || 2026);
  var name = String(payload.name || '').trim();
  if (!name) throw new Error('Informe o nome do torneio.');
  var id = String(payload.id || '').trim() || ('tourn-' + Date.now());
  var type = String(payload.type || 'Copa').trim();
  var status = String(payload.status || 'Em andamento').trim();

  var foundRow = -1;
  if (sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === id || (Number(rows[i][1]) === season && String(rows[i][2]).trim().toLowerCase() === name.toLowerCase())) {
        foundRow = i + 2;
        break;
      }
    }
  }
  var rowVals = [id, season, name, type, status];
  if (foundRow !== -1) sh.getRange(foundRow, 1, 1, 5).setValues([rowVals]);
  else sh.appendRow(rowVals);

  var state = buildAdminState_(ss, season);
  state.message = 'Torneio "' + name + '" salvo!';
  return state;
}

function apiDeleteTournament(pin, season, tournamentId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  var sh = ss.getSheetByName(SHEET_NAMES.TOURNAMENTS);
  if (sh && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][0]).trim() === String(tournamentId).trim()) {
        sh.deleteRow(i + 2);
        break;
      }
    }
  }
  var state = buildAdminState_(ss, Number(season || 2026));
  state.message = 'Torneio removido.';
  return state;
}

/* ==================== WRAPPEDS PERSONALIZADOS ==================== */
function ensureWrappedsSheet_(ss) {
  var sh = ss.getSheetByName(SHEET_NAMES.WRAPPEDS);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAMES.WRAPPEDS);
    sh.appendRow(['id', 'season', 'title', 'badge', 'scopeType', 'scopeValue', 'highlight', 'createdAt']);
    sh.getRange(1, 1, 1, 8).setFontWeight('bold').setBackground('#101512').setFontColor('#B2D933');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readWrappeds_(ss, targetSeason, defaultSeason) {
  var rows = readSheetObjects_(ss, SHEET_NAMES.WRAPPEDS);
  var list = [];
  rows.forEach(function (r) {
    var yr = Number(r.season || defaultSeason);
    if (yr !== targetSeason) return;
    var title = String(r.title || '').trim();
    if (!title) return;
    list.push({
      id: String(r.id || ('wr-' + (list.length + 1))).trim(),
      season: yr,
      title: title,
      badge: String(r.badge || ('CV ' + yr)).trim(),
      scopeType: String(r.scopeType || 'all').trim(),
      scopeValue: String(r.scopeValue || '').trim(),
      highlight: String(r.highlight || '').trim(),
      createdAt: String(r.createdAt || '')
    });
  });
  return list;
}

function apiSaveWrapped(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  var sh = ensureWrappedsSheet_(ss);
  var season = Number(payload.season || 2026);
  var title = String(payload.title || '').trim();
  if (!title) throw new Error('Informe o título do Wrapped.');
  var id = String(payload.id || '').trim() || ('wr-' + Date.now());
  var badge = String(payload.badge || ('ESPECIAL ' + season)).trim();
  var scopeType = String(payload.scopeType || 'all').trim();
  var scopeValue = String(payload.scopeValue || '').trim();
  var highlight = String(payload.highlight || '').trim();
  var createdAt = new Date().toISOString();

  sh.appendRow([id, season, title, badge, scopeType, scopeValue, highlight, createdAt]);
  var state = buildAdminState_(ss, season);
  state.message = 'Wrapped "' + title + '" publicado!';
  return state;
}

function apiDeleteWrapped(pin, season, wrappedId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  var sh = ss.getSheetByName(SHEET_NAMES.WRAPPEDS);
  if (sh && sh.getLastRow() >= 2) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][0]).trim() === String(wrappedId).trim()) {
        sh.deleteRow(i + 2);
        break;
      }
    }
  }
  var state = buildAdminState_(ss, Number(season || 2026));
  state.message = 'Wrapped removido.';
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
