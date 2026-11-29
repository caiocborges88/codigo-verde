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
  VOTES: 'Votos_Awards'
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
 * Endpoint POST: gravação de votos online do CV Awards na aba privada Votos_Awards
 */
function doPost(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(SHEET_NAMES.VOTES);
    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAMES.VOTES);
      sheet.appendRow(['timestamp', 'season', 'voterName', 'picks_json', 'resumo']);
    }

    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);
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
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/**
 * ============================================================================
 * APIs INTERNAS DO PAINEL WEB ADMIN (chamadas por google.script.run em Painel.html)
 * Todas protegidas pelo PIN privado salvo em Config!adminPin
 * ============================================================================
 */
function buildAdminState_(ss, seasonOverride) {
  var cfg = readConfigMap_(ss);
  var defaultSeason = Number(cfg.defaultSeason || 2026);
  var season = Number(seasonOverride || defaultSeason);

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

  var votesAll = readSheetObjects_(ss, SHEET_NAMES.VOTES);
  var votes = votesAll
    .filter(function (r) { return Number(r.season || defaultSeason) === season; })
    .map(function (r) {
      return {
        timestamp: String(r.timestamp || ''),
        voterName: String(r.voterName || 'Anônimo'),
        resumo: String(r.resumo || '')
      };
    })
    .reverse();

  var j = matches.length;
  var pts = v * 3 + emp;
  var aprov = j > 0 ? Number(((pts / (j * 3)) * 100).toFixed(1)) : 0;

  return {
    ok: true,
    season: season,
    clubName: String(cfg.clubName || 'Código Verde'),
    ownGoals: Number(cfg.ownGoals || 0),
    hasFotosFolder: Boolean(cfg.fotosFolderId),
    kpis: { j: j, v: v, e: emp, d: d, gp: gp, gc: gc, sg: gp - gc, cs: cs, aprov: aprov },
    matches: matches.reverse(),
    squad: squad,
    votes: votes
  };
}

function apiAdminLogin(pin, season) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);
  return buildAdminState_(ss, season);
}

function apiSaveMatch(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var jogos = ss.getSheetByName(SHEET_NAMES.MATCHES);
  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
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

  // Incrementa artilheiros informados [{ name, goals }]
  var scorers = Array.isArray(payload.scorers) ? payload.scorers : [];
  scorers.forEach(function (sc) {
    var pName = String(sc.name || '').trim();
    var qty = Number(sc.goals || 0);
    if (!pName || isNaN(qty) || qty <= 0) return;

    if (/^gol\s*contra$/i.test(pName)) {
      var cfgSheet = ss.getSheetByName(SHEET_NAMES.CONFIG);
      if (cfgSheet) {
        var cVals = cfgSheet.getDataRange().getValues();
        for (var i = 1; i < cVals.length; i++) {
          if (String(cVals[i][0]).trim() === 'ownGoals') {
            cfgSheet.getRange(i + 1, 2).setValue(Number(cVals[i][1] || 0) + qty);
            break;
          }
        }
      }
      return;
    }

    if (elenco) {
      var eLast = elenco.getLastRow();
      var foundRow = -1;
      if (eLast >= 2) {
        var eRows = elenco.getRange(2, 1, eLast - 1, 6).getValues();
        for (var r = 0; r < eRows.length; r++) {
          if (Number(eRows[r][0]) === season && String(eRows[r][2]).trim().toLowerCase() === pName.toLowerCase()) {
            foundRow = r + 2;
            elenco.getRange(foundRow, 6).setValue(Number(eRows[r][5] || 0) + qty);
            break;
          }
        }
      }
      if (foundRow === -1) {
        elenco.appendRow([season, slugify_(pName), pName, '', '', qty, '', '']);
      }
    }
  });

  var state = buildAdminState_(ss, season);
  state.message = 'Jogo #' + nextId + ' (CV ' + gf + ' x ' + ga + ' ' + opp + ') salvo com sucesso!';
  return state;
}

function apiDeleteMatch(pin, season, matchId) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  verifyAdminPin_(ss, pin);

  var jogos = ss.getSheetByName(SHEET_NAMES.MATCHES);
  var lastRow = jogos.getLastRow();
  var targetRow = -1;
  if (lastRow >= 2) {
    var rows = jogos.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (Number(rows[i][0]) === Number(season) && Number(rows[i][1]) === Number(matchId)) {
        targetRow = i + 2;
        break;
      }
    }
  }
  if (targetRow === -1) throw new Error('Jogo #' + matchId + ' não encontrado.');
  jogos.deleteRow(targetRow);

  var state = buildAdminState_(ss, season);
  state.message = 'Jogo #' + matchId + ' removido.';
  return state;
}

function apiSavePlayer(pin, payload) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cfg = verifyAdminPin_(ss, pin);

  var elenco = ss.getSheetByName(SHEET_NAMES.SQUAD);
  var season = Number(payload.season || 2026);
  var name = String(payload.name || '').trim();
  if (!name) throw new Error('Informe o nome do jogador.');

  var pos = String(payload.pos || '').trim().toUpperCase();
  var gamesVal = payload.games !== '' && payload.games !== null && payload.games !== undefined ? Number(payload.games) : '';
  var goalsVal = payload.goals !== '' && payload.goals !== null && payload.goals !== undefined ? Number(payload.goals) : null;
  var assistsVal = payload.assists !== '' && payload.assists !== null && payload.assists !== undefined ? Number(payload.assists) : '';
  var photoUrl = String(payload.photo || '').trim();

  // Upload direto de foto para a pasta Fotos_Elenco no Google Drive!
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
    // Remove versão anterior com mesmo nome para não duplicar
    var oldFiles = folder.getFilesByName(fileName);
    while (oldFiles.hasNext()) {
      oldFiles.next().setTrashed(true);
    }
    var created = folder.createFile(blob);
    created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    photoUrl = 'https://lh3.googleusercontent.com/d/' + created.getId() + '=s800';
  } else if (photoUrl) {
    photoUrl = normalizePhotoUrl_(photoUrl);
  }

  var eLast = elenco.getLastRow();
  var foundRow = -1;
  var existingRow = null;
  if (eLast >= 2) {
    var eRows = elenco.getRange(2, 1, eLast - 1, 8).getValues();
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
    var nextPhoto = photoUrl !== '' ? photoUrl : existingRow[7];
    elenco.getRange(foundRow, 4, 1, 5).setValues([[nextPos, nextGames, nextGoals, nextAssists, nextPhoto]]);
  } else {
    elenco.appendRow([season, slugify_(name), name, pos, gamesVal, goalsVal !== null ? goalsVal : 0, assistsVal, photoUrl]);
  }

  var state = buildAdminState_(ss, season);
  state.message = 'Jogador "' + name + '" salvo com sucesso!';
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
