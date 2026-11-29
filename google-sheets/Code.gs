/**
 * ============================================================================
 * CÓDIGO VERDE — API Privada do Google Sheets (Google Apps Script)
 * ============================================================================
 * Como usar:
 * 1. Crie uma planilha PRIVADA no Google Drive (restrita a você e aos admins).
 * 2. Vá em Extensões → Apps Script, cole todo este arquivo e salve.
 * 3. No menu superior do Apps Script, selecione a função `setupEPopular2026`
 *    e clique em "Executar" (cria e preenche automaticamente as 5 abas!).
 * 4. Clique em "Implantar" → "Nova implantação" → Tipo: "App da Web":
 *      - Executar como: Eu (seu e-mail)
 *      - Quem pode acessar: Qualquer pessoa
 * 5. Copie a URL gerada (https://script.google.com/macros/s/.../exec) e cole
 *    no campo "sheetsApiUrl" de data/seasons.json (ou teste no painel Admin do site).
 *
 * PRIVACIDADE: A planilha continua 100% privada no seu Drive. Esta API expõe
 * somente o JSON público da temporada (jogos, elenco, config e categorias).
 * A aba Votos_Awards permanece privada (somente escrita via POST).
 * ============================================================================
 */

var SHEET_NAMES = {
  CONFIG: 'Config',
  MATCHES: 'Jogos',
  SQUAD: 'Elenco',
  AWARDS: 'Awards_Categorias',
  VOTES: 'Votos_Awards'
};

/**
 * Converte links de compartilhamento do Google Drive em URL direta de imagem
 * Ex: https://drive.google.com/file/d/FILE_ID/view -> https://lh3.googleusercontent.com/d/FILE_ID=s800
 */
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
    var obj = {};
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

/**
 * Endpoint GET (Somente Leitura)
 * - ?action=seasons -> lista temporadas existentes na planilha
 * - ?season=2026    -> retorna JSON completo da temporada no formato do site
 */
function doGet(e) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var params = (e && e.parameter) ? e.parameter : {};
    var cfg = readConfigMap_(ss);
    var defaultSeason = Number(cfg.defaultSeason || cfg.season || 2026);
    var matchesRows = readSheetObjects_(ss, SHEET_NAMES.MATCHES);

    // Descobre todas as temporadas presentes na aba Jogos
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

    // Jogos da temporada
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

    // Elenco da temporada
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

    // Categorias do CV Awards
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
 * Endpoint POST (Gravação segura de votos do CV Awards na aba privada Votos_Awards)
 * Recebe JSON como text/plain para evitar bloqueio CORS de preflight em sites estáticos.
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
 * SETUP AUTOMÁTICO EM 1 CLIQUE
 * Selecione `setupEPopular2026` no editor do Apps Script e clique em Executar.
 * Cria as 5 abas estilizadas e preenche todos os dados oficiais de 2026.
 * ============================================================================
 */
function setupEPopular2026() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  function getOrCreateClean(name, headers, rows) {
    var sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    sh.clearContents();
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    if (rows && rows.length) {
      sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
    }
    var headerRange = sh.getRange(1, 1, 1, headers.length);
    headerRange.setBackground('#101512').setFontColor('#B2D933').setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.autoResizeColumns(1, headers.length);
  }

  // 1. Config
  getOrCreateClean(SHEET_NAMES.CONFIG, ['chave', 'valor', 'descricao'], [
    ['clubName', 'Código Verde', 'Nome oficial do time'],
    ['shortName', 'CV', 'Sigla exibida nos placares'],
    ['defaultSeason', 2026, 'Temporada padrão aberta no site'],
    ['title', 'CV 2026 — Além dos Números', 'Título principal da retrospectiva'],
    ['kicker', 'Retrospectiva Oficial • Temporada 2026', 'Subtítulo acima do título'],
    ['heroLead', '35 partidas, 73 gols e uma identidade nos trilhos. O balanço completo da temporada do Código Verde — rigor de clube profissional com a resenha de quem joga junto o ano inteiro.', 'Texto de apresentação no topo'],
    ['crestPath', 'assets/escudo-cv.png', 'Caminho do escudo no site (ou link do Drive)'],
    ['ownGoals', 2, 'Gols contra marcados pelos adversários em 2026']
  ]);

  // 2. Jogos (35 jogos oficiais revisados de 2026)
  getOrCreateClean(SHEET_NAMES.MATCHES, ['season', 'id', 'comp', 'gf', 'ga', 'opp', 'pen_cv', 'pen_opp'], [
    [2026, 1,  'Coruja',        3, 0, 'Rayo Proletário',        '', ''],
    [2026, 2,  'Coruja',        3, 3, 'Formigueiro',            '', ''],
    [2026, 3,  'Amistoso',      1, 4, 'Autônomos (veterano)',   '', ''],
    [2026, 4,  'Festival Cruz', 1, 1, 'Família Rangel',         3,  2],
    [2026, 5,  'Amistoso',      1, 3, 'Formigueiro (mesclado)', '', ''],
    [2026, 6,  'TTA',           3, 1, 'Ursal',                  '', ''],
    [2026, 7,  'Coruja',        3, 1, 'Brasil',                 '', ''],
    [2026, 8,  'TTA',           6, 0, 'Clandestinos',           '', ''],
    [2026, 9,  'Coruja',        2, 0, 'Juventude Sincoverg',    '', ''],
    [2026, 10, 'Amistoso',      6, 0, 'Libertários',            '', ''],
    [2026, 11, 'Coruja',        0, 2, 'Inker',                  '', ''],
    [2026, 12, 'Festival Cruz', 0, 2, 'Cruz da Esperança',      '', ''],
    [2026, 13, 'TTA',           1, 1, 'Autônomos',              '', ''],
    [2026, 14, 'SC',            0, 0, 'Proletariado Alviverde', '', ''],
    [2026, 15, 'TTA',           2, 0, 'União Lapa',             '', ''],
    [2026, 16, 'JC',            1, 1, 'Rio Branco',             3,  4],
    [2026, 17, 'TTA',           0, 0, 'Subúrbio Geral',         '', ''],
    [2026, 18, 'SC',            3, 1, 'Rayo Proletário',        '', ''],
    [2026, 19, 'SC',            0, 0, 'Corote & Molotov',       '', ''],
    [2026, 20, 'TPM',           0, 0, 'Havana',                 '', ''],
    [2026, 21, 'TTA',           4, 2, 'Rayo Proletário',        '', ''],
    [2026, 22, 'SC',            5, 1, 'Só de Virada',           '', ''],
    [2026, 23, 'TPM',           4, 2, 'Clandestinos',           '', ''],
    [2026, 24, 'SC',            2, 3, 'TAP',                    '', ''],
    [2026, 25, 'TTA',           2, 1, 'TAP',                    '', ''],
    [2026, 26, 'TPM',           3, 0, 'Libertários',            '', ''],
    [2026, 27, 'TTA',           2, 0, 'Celeste',                '', ''],
    [2026, 28, 'SC',            2, 2, 'Corote & Molotov',       3,  5],
    [2026, 29, 'Amistoso',      2, 1, 'Futnoia',                '', ''],
    [2026, 30, 'TPM',           3, 0, 'Catadão',                '', ''],
    [2026, 31, 'TTA',           2, 3, 'Barão',                  '', ''],
    [2026, 32, 'SC',            3, 1, 'SeVira',                 '', ''],
    [2026, 33, 'SC',            1, 0, 'Havana',                 '', ''],
    [2026, 34, 'SC',            1, 1, 'Subúrbio Geral',         2,  3],
    [2026, 35, 'Amistoso',      1, 1, 'Subúrbio Geral',         '', '']
  ]);

  // 3. Elenco (20 artilheiros oficiais + adicione goleiros/linha com gols = 0)
  getOrCreateClean(SHEET_NAMES.SQUAD, ['season', 'id', 'name', 'pos', 'games', 'goals', 'assists', 'photo'], [
    [2026, 'davi',          'Davi',          '', '', 18, '', ''],
    [2026, 'peixinho',      'Peixinho',      '', '', 15, '', ''],
    [2026, 'costinha',      'Costinha',      '', '', 6,  '', ''],
    [2026, 'caue',          'Cauê',          '', '', 4,  '', ''],
    [2026, 'chico',         'Chico',         '', '', 4,  '', ''],
    [2026, 'vini-mello',    'Vini Mello',    '', '', 4,  '', ''],
    [2026, 'raul',          'Raul',          '', '', 3,  '', ''],
    [2026, 'waltinho',      'Waltinho',      '', '', 3,  '', ''],
    [2026, 'bolo',          'Bolo',          '', '', 2,  '', ''],
    [2026, 'inacio',        'Inácio',        '', '', 2,  '', ''],
    [2026, 'andre',         'André',         '', '', 1,  '', ''],
    [2026, 'betao',         'Betão',         '', '', 1,  '', ''],
    [2026, 'bocalini',      'Bocalini',      '', '', 1,  '', ''],
    [2026, 'candido',       'Cândido',       '', '', 1,  '', ''],
    [2026, 'carioca',       'Carioca',       '', '', 1,  '', ''],
    [2026, 'clebert',       'Clebert',       '', '', 1,  '', ''],
    [2026, 'diego-andrade', 'Diego Andrade', '', '', 1,  '', ''],
    [2026, 'diogenes',      'Diógenes',      '', '', 1,  '', ''],
    [2026, 'dourado',       'Dourado',       '', '', 1,  '', ''],
    [2026, 'felipe',        'Felipe',        '', '', 1,  '', '']
  ]);

  // 4. Awards_Categorias
  getOrCreateClean(SHEET_NAMES.AWARDS, ['season', 'id', 'title', 'desc', 'lockedWinner', 'humorous', 'freeTextPlaceholder'], [
    [2026, 'chuteira',   'Chuteira de Ouro',      'Artilheiro da temporada (definido em campo)', 'Davi (18 gols)', false, ''],
    [2026, 'bola',       'Bola de Ouro',          'Melhor jogador do Código Verde em 2026',      '',               false, ''],
    [2026, 'muralha',    'Muralha Verde',         'Melhor goleiro (13 jogos sem sofrer gol!)',   '',               false, ''],
    [2026, 'xerife',     'Xerife do Ano',         'Melhor defensor da temporada',                '',               false, ''],
    [2026, 'motorzinho', 'Motorzinho',            'Melhor meio-campista / pulmão do time',       '',               false, ''],
    [2026, 'revelacao',  'Revelação do Ano',      'Jogador que mais cresceu ou surpreendeu',     '',               false, ''],
    [2026, 'espirito',   'Espírito Código Verde', 'Companheirismo, raça e dedicação ao grupo',   '',               false, ''],
    [2026, 'gol',        'Gol do Ano',            'Qual pintura merece o Puskás do CV?',         '',               false, 'Descreva o autor e o jogo (ex: Davi vs Rayo)'],
    [2026, 'resenha',    'Craque da Resenha',     'A alma do pós-jogo e do grupo no WhatsApp',   '',               false, ''],
    [2026, 'bagre',      'Bagre de Ouro',         'Premiação humorística (com muito respeito)',  '',               true,  '']
  ]);

  // 5. Votos_Awards (aba privada para receber votos enviados online pelo site)
  var votesSheet = ss.getSheetByName(SHEET_NAMES.VOTES);
  if (!votesSheet) {
    getOrCreateClean(SHEET_NAMES.VOTES, ['timestamp', 'season', 'voterName', 'picks_json', 'resumo'], []);
  }

  // Remove a aba padrão vazia "Página1" / "Sheet1" se existir
  ['Página1', 'Sheet1'].forEach(function (defName) {
    var defSh = ss.getSheetByName(defName);
    if (defSh && ss.getSheets().length > 1) {
      ss.deleteSheet(defSh);
    }
  });
}
