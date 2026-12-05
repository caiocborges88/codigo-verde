/**
 * CÓDIGO VERDE — Estúdio de Cartas CV (100% local no navegador)
 * Permite que qualquer jogador ou familiar (filho, esposa, torcida) monte sua
 * própria carta EA FC com foto da galeria, controle de zoom/posição e todas as
 * 4 molduras oficiais — sem alterar nenhum dado oficial na Planilha ou Drive.
 */
(function () {
  const FRAMES = {
    base: { label: 'Base', icon: '🟢', pill: 'BASE', frame: 'assets/cards/base.webp' },
    motm: { label: 'Craque', icon: '⚡', pill: 'CRAQUE DO JOGO', frame: 'assets/cards/motm.webp' },
    tots: { label: 'Seleção', icon: '🏆', pill: 'SELEÇÃO CV', frame: 'assets/cards/tots.webp' },
    icon: { label: 'Lenda', icon: '👑', pill: 'LENDA CV', frame: 'assets/cards/icon.webp' }
  };

  const FAMILY_PRESETS = {
    filho: {
      name: 'MINI CRAQUE',
      pos: 'MINI',
      ovr: 99,
      rarity: 'tots',
      subtitle: 'Futuro craque do Código Verde',
      stats: [
        { val: '99', label: 'FOFURA' },
        { val: '99', label: 'ALEGRIA' },
        { val: '99', label: 'TORCIDA' },
        { val: '100%', label: 'CV' }
      ]
    },
    esposa: {
      name: 'TORCEDORA Nº1',
      pos: 'MUSA',
      ovr: 99,
      rarity: 'icon',
      subtitle: 'Torcida Oficial • Código Verde',
      stats: [
        { val: '99', label: 'AMOR' },
        { val: '99', label: 'APOIO' },
        { val: '99', label: 'RAÇA' },
        { val: '100%', label: 'CV' }
      ]
    }
  };

  let mounted = false;
  let isOpen = false;
  let mode = 'squad'; // 'squad' | 'family'
  let rarity = 'tots';
  let customPhotoDataUrl = '';
  let photoZoomDelta = 0; // -50 a +150 (0 = 100%)
  let photoOffsetX = 0;   // -100 a +100 (0 = centro)
  let photoOffsetY = 0;   // -100 a +100 (0 = centro)

  function fmtSigned(n, suffix) {
    const num = Math.round(Number(n) || 0);
    return (num > 0 ? '+' + num : String(num)) + (suffix || '');
  }

  let heicLibPromise = null;
  function loadHeic2Any() {
    if (typeof window.heic2any === 'function') return Promise.resolve(window.heic2any);
    if (heicLibPromise) return heicLibPromise;
    heicLibPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
      s.onload = () => {
        if (typeof window.heic2any === 'function') resolve(window.heic2any);
        else reject(new Error('Falha ao inicializar conversor HEIC.'));
      };
      s.onerror = () => reject(new Error('Sem conexão para converter foto HEIC. Converta para JPG/PNG ou tente com internet.'));
      document.head.appendChild(s);
    });
    return heicLibPromise;
  }

  async function normalizeHeicIfNeeded(file) {
    const isHeic = /\.(heic|heif)$/i.test(file.name || '') || /image\/hei[cf]/i.test(file.type || '');
    if (!isHeic) return file;
    toast('Convertendo foto HEIC... aguarde um instante.');
    const converter = await loadHeic2Any();
    const out = await converter({ blob: file, toType: 'image/jpeg', quality: 0.9 });
    return Array.isArray(out) ? out[0] : out;
  }

  window.CVImageUtils = { normalizeHeicIfNeeded };

  // Family mode fields
  let famName = 'MINI CRAQUE';
  let famPos = 'MINI';
  let famOvr = 99;
  let famSub = 'Futuro craque do Código Verde';
  let famStats = JSON.parse(JSON.stringify(FAMILY_PRESETS.filho.stats));

  // Squad mode fields
  let selectedPlayerName = '';
  let squadSubOverride = '';

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getInitials(name) {
    const p = String(name || 'CV').trim().split(/\s+/);
    return p.length >= 2 ? (p[0][0] + p[1][0]).toUpperCase() : p[0].slice(0, 2).toUpperCase();
  }

  function toast(msg) {
    if (window.CVApp && window.CVApp.showToast) window.CVApp.showToast(msg);
  }

  function getStudioCtx() {
    if (window.CVApp && window.CVApp.getStudioContext) return window.CVApp.getStudioContext();
    return { season: 2026, seasonLabel: '2026', isAllTime: false, totalGoals: 0, squad: [], computeOvr: () => 80 };
  }

  async function decodeAndDownscaleFile(file, maxSide) {
    maxSide = maxSide || 1080;
    const readyBlob = await normalizeHeicIfNeeded(file);
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(readyBlob);
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) throw new Error('Imagem inválida');
          const scale = Math.min(1, maxSide / Math.max(w, h));
          const cw = Math.max(1, Math.round(w * scale));
          const ch = Math.max(1, Math.round(h * scale));
          const c = document.createElement('canvas');
          c.width = cw;
          c.height = ch;
          const cctx = c.getContext('2d');
          cctx.drawImage(img, 0, 0, cw, ch);
          const dataUrl = c.toDataURL('image/jpeg', 0.9);
          URL.revokeObjectURL(url);
          resolve({ dataUrl, img: null });
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        const reader = new FileReader();
        reader.onload = () => resolve({ dataUrl: String(reader.result || ''), img: null });
        reader.onerror = () => reject(new Error('Formato de imagem não suportado. Tente JPG, PNG ou HEIC.'));
        reader.readAsDataURL(readyBlob);
      };
      img.src = url;
    });
  }

  let loadedPreviewImg = null;
  let loadedPreviewSrc = '';

  function ensurePreviewImageLoaded(src) {
    if (!src) {
      loadedPreviewImg = null;
      loadedPreviewSrc = '';
      return;
    }
    if (loadedPreviewSrc === src && loadedPreviewImg) {
      drawPhotoCanvas();
      return;
    }
    loadedPreviewSrc = src;
    const im = new Image();
    if (!src.startsWith('data:')) im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (loadedPreviewSrc !== src) return;
      loadedPreviewImg = im;
      drawPhotoCanvas();
    };
    im.onerror = () => {
      if (loadedPreviewSrc !== src) return;
      loadedPreviewImg = null;
      toast('Não foi possível exibir esta foto. Tente outra imagem JPG/PNG.');
    };
    im.src = src;
  }

  function drawPhotoCanvas() {
    const canvas = document.getElementById('studioPhotoCanvas');
    if (!canvas || !loadedPreviewImg) return;
    const cctx = canvas.getContext('2d');
    const stW = canvas.width;
    const stH = canvas.height;
    cctx.clearRect(0, 0, stW, stH);

    const img = loadedPreviewImg;
    const imgRatio = (img.naturalWidth || img.width) / (img.naturalHeight || img.height);
    const boxRatio = stW / stH;
    let baseW, baseH;
    if (imgRatio > boxRatio) {
      baseH = stH;
      baseW = baseH * imgRatio;
    } else {
      baseW = stW;
      baseH = baseW / imgRatio;
    }
    const zoomScale = Math.max(0.4, Math.min(2.6, 1 + photoZoomDelta / 100));
    const dw = baseW * zoomScale;
    const dh = baseH * zoomScale;
    const dx = (stW - dw) / 2 + (photoOffsetX / 100) * (stW * 0.55);
    const dy = (stH - dh) / 2 + (photoOffsetY / 100) * (stH * 0.55);
    cctx.drawImage(img, dx, dy, dw, dh);
  }

  function ensureMounted() {
    if (mounted) return;
    mounted = true;

    const overlay = document.createElement('div');
    overlay.id = 'cardStudioOverlay';
    overlay.className = 'adm-overlay hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Estúdio de Cartas Código Verde');

    overlay.innerHTML = `
      <div class="adm-shell">
        <header class="adm-topbar">
          <div class="adm-topbar-left">
            <img src="assets/escudo-cv.png" alt="" class="adm-topbar-crest" />
            <div>
              <div class="adm-topbar-title">ESTÚDIO DE CARTAS</div>
              <div class="adm-topbar-sub">Crie e baixe sua carta • 100% no seu aparelho</div>
            </div>
          </div>
          <div class="adm-topbar-actions">
            <button id="studioCloseBtn" type="button" class="btn btn-secondary btn-sm">Voltar</button>
          </div>
        </header>

        <div class="adm-body">
          <!-- Mode Switcher -->
          <div class="studio-mode-bar" role="tablist" aria-label="Modo do Estúdio">
            <button type="button" class="studio-mode-btn active" data-studio-mode="squad">⚽ Meu Card (Elenco)</button>
            <button type="button" class="studio-mode-btn" data-studio-mode="family">💚 Família &amp; Torcida</button>
          </div>

          <!-- Live EA FC Card Preview -->
          <div class="adm-card studio-preview-card">
            <div class="studio-frame-pills" role="group" aria-label="Escolher moldura">
              ${Object.entries(FRAMES).map(([k, f]) => `
                <button type="button" class="studio-frame-pill ${k === rarity ? 'active' : ''}" data-studio-frame="${k}">${f.icon} ${f.label}</button>
              `).join('')}
            </div>

            <div class="adm-card-preview-stage" style="margin-top:10px;">
              <div id="studioFutCard" class="fut-card" data-rarity="${rarity}" style="width:248px;max-width:248px;">
                <img id="studioFrameImg" src="${FRAMES[rarity].frame}" alt="" class="fut-frame-bg" />
                <div class="fut-dynamic-stage">
                  <canvas id="studioPhotoCanvas" width="440" height="390" class="fut-photo-img hidden" aria-label="Prévia da foto da carta"></canvas>
                  <div id="studioPlaceholder" class="fut-placeholder">
                    <div id="studioInitials" class="fut-initials" style="width:62px;height:62px;font-size:24px;">CV</div>
                    <span class="fut-placeholder-note">Escolha sua foto abaixo</span>
                  </div>
                </div>
                <div class="fut-rating-col">
                  <div id="studioOvr" class="fut-ovr-big tabular-nums">91</div>
                  <div id="studioPos" class="fut-pos-code">ATA</div>
                  <div class="fut-rating-sep"></div>
                  <img src="assets/escudo-cv.png" alt="" class="fut-crest-sm" />
                </div>
                <div class="fut-lower-block">
                  <div id="studioPill" class="fut-rarity-pill">SELEÇÃO CV</div>
                  <div id="studioName" class="fut-name">DAVI</div>
                  <div id="studioSub" class="fut-sub">Temporada 2026</div>
                  <div class="fut-stats-row tabular-nums">
                    <div><div id="studioS0V" class="fut-stat-val">18</div><div id="studioS0L" class="fut-stat-cap">GOLS</div></div>
                    <div><div id="studioS1V" class="fut-stat-val">—</div><div id="studioS1L" class="fut-stat-cap">JOGOS</div></div>
                    <div><div id="studioS2V" class="fut-stat-val">—</div><div id="studioS2L" class="fut-stat-cap">ASSIST</div></div>
                    <div><div id="studioS3V" class="fut-stat-val">24,7%</div><div id="studioS3L" class="fut-stat-cap">% CV</div></div>
                  </div>
                  <div id="studioFooter" class="fut-footer-line">Temporada 2026 • Código Verde</div>
                </div>
              </div>
            </div>

            <!-- Foto + Controles de Zoom & Posição -->
            <div class="studio-photo-controls">
              <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;">
                <label class="btn btn-primary btn-sm" style="cursor:pointer;">
                  📷 Escolher Foto
                  <input id="studioPhotoFile" type="file" accept="image/*,.heic,.heif" class="hidden" />
                </label>
                <button id="studioResetPosBtn" type="button" class="btn btn-secondary btn-sm">🎯 Centralizar</button>
                <button id="studioClearPhotoBtn" type="button" class="btn btn-ghost btn-sm hidden">Remover Foto</button>
              </div>

              <div id="studioSlidersWrap" class="studio-sliders hidden">
                <div class="studio-slider-row">
                  <label for="studioZoom">🔍 Zoom <strong id="studioZoomVal" class="tabular-nums">0%</strong></label>
                  <input id="studioZoom" type="range" min="-50" max="150" step="2" value="0" />
                </div>
                <div class="studio-slider-row">
                  <label for="studioPosY">↕️ Subir / Descer <strong id="studioPosYVal" class="tabular-nums">0</strong></label>
                  <input id="studioPosY" type="range" min="-100" max="100" step="1" value="0" />
                </div>
                <div class="studio-slider-row">
                  <label for="studioPosX">↔️ Esquerda / Direita <strong id="studioPosXVal" class="tabular-nums">0</strong></label>
                  <input id="studioPosX" type="range" min="-100" max="100" step="1" value="0" />
                </div>
              </div>
            </div>
          </div>

          <!-- MODO 1: MEU CARD (ELENCO) -->
          <div id="studioPanelSquad" class="adm-card">
            <h3 class="section-title" style="font-size:15px;margin-bottom:10px;">Dados Oficiais do Elenco</h3>
            <div class="adm-form">
              <div class="adm-field">
                <label for="studioPlayerSelect">Escolha seu nome</label>
                <select id="studioPlayerSelect" class="field-select"></select>
              </div>
              <div class="adm-field">
                <label for="studioSquadSub">Frase / Subtítulo (opcional)</label>
                <input id="studioSquadSub" type="text" class="field-input" placeholder="Deixe vazio para usar o padrão da temporada" maxlength="42" />
              </div>
            </div>
          </div>

          <!-- MODO 2: FAMÍLIA & TORCIDA -->
          <div id="studioPanelFamily" class="adm-card hidden">
            <div class="adm-card-head">
              <h3 class="section-title" style="font-size:15px;">Personalizar Carta Livre</h3>
              <div style="display:flex;gap:6px;">
                <button type="button" class="adm-qbtn" data-fam-preset="filho">👶 Filho(a)</button>
                <button type="button" class="adm-qbtn" data-fam-preset="esposa">💚 Esposa / Torcida</button>
              </div>
            </div>

            <div class="adm-form">
              <div class="adm-grid-2">
                <div class="adm-field">
                  <label for="studioFamName">Nome na Carta</label>
                  <input id="studioFamName" type="text" class="field-input" maxlength="22" value="MINI CRAQUE" />
                </div>
                <div class="adm-grid-2">
                  <div class="adm-field">
                    <label for="studioFamPos">Posição / Tag</label>
                    <input id="studioFamPos" type="text" class="field-input" maxlength="5" value="MINI" />
                  </div>
                  <div class="adm-field">
                    <label for="studioFamOvr">OVR</label>
                    <input id="studioFamOvr" type="number" min="50" max="99" class="field-input" value="99" />
                  </div>
                </div>
              </div>

              <div class="adm-field">
                <label for="studioFamSub">Subtítulo / Homenagem</label>
                <input id="studioFamSub" type="text" class="field-input" maxlength="42" value="Futuro craque do Código Verde" />
              </div>

              <div class="adm-field">
                <label>4 Atributos da Carta (editáveis)</label>
                <div class="studio-stats-edit">
                  ${[0, 1, 2, 3].map((i) => `
                    <div class="studio-stat-pair">
                      <input type="text" class="field-input studio-st-val" data-st-idx="${i}" data-st-field="val" maxlength="5" placeholder="99" />
                      <input type="text" class="field-input studio-st-lbl" data-st-idx="${i}" data-st-field="label" maxlength="8" placeholder="RAÇA" />
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          </div>

          <!-- Export CTA -->
          <button id="studioExportBtn" type="button" class="btn btn-primary btn-lg" style="width:100%;">
            📲 Compartilhar / Baixar Carta (PNG 1080×1440)
          </button>
          <p class="section-subtitle" style="text-align:center;font-size:11.5px;margin:0;">
            🔒 Sua foto fica apenas no seu aparelho e não altera os dados oficiais do clube.
          </p>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    bindEvents();
  }

  function syncFamilyInputs() {
    document.getElementById('studioFamName').value = famName;
    document.getElementById('studioFamPos').value = famPos;
    document.getElementById('studioFamOvr').value = famOvr;
    document.getElementById('studioFamSub').value = famSub;
    document.querySelectorAll('.studio-st-val').forEach((inp) => {
      inp.value = famStats[Number(inp.dataset.stIdx)].val;
    });
    document.querySelectorAll('.studio-st-lbl').forEach((inp) => {
      inp.value = famStats[Number(inp.dataset.stIdx)].label;
    });
  }

  function getActiveCardModel() {
    const sc = getStudioCtx();
    const fMeta = FRAMES[rarity] || FRAMES.base;

    if (mode === 'squad') {
      const player = sc.squad.find((p) => p.name === selectedPlayerName) || sc.squad[0] || {
        name: 'JOGADOR', pos: 'CV', goals: 0, games: null, assists: null, photo: ''
      };
      const pct = sc.totalGoals ? ((player.goals / sc.totalGoals) * 100).toFixed(1).replace('.', ',') + '%' : '0%';
      const ovr = player.ovr || sc.computeOvr(player) || 82;
      const defaultSub = sc.isAllTime
        ? `Histórico ${sc.seasonLabel} • ${pct}`
        : `Temporada ${sc.seasonLabel} • ${pct}`;
      const gNum = Number(player.games);
      const glNum = Number(player.goals) || 0;
      const gamesVal = (gNum > 0 && !(glNum > 0 && gNum < glNum)) ? String(gNum) : '—';
      return {
        player,
        name: player.name,
        pos: (player.pos || 'CV').toUpperCase(),
        ovr,
        rarityLabel: rarity === 'base' ? `BASE ${sc.seasonLabel}` : `${fMeta.pill} ${sc.seasonLabel}`,
        subtitle: squadSubOverride.trim() || defaultSub,
        photoSrc: customPhotoDataUrl || player.photo || '',
        stats: [
          { val: String(player.goals ?? 0), label: 'GOLS' },
          { val: gamesVal, label: 'JOGOS' },
          { val: player.assists ? String(player.assists) : '—', label: 'ASSIST' },
          { val: pct, label: 'DO TIME' }
        ],
        customStats: null,
        footerText: `${sc.isAllTime ? 'HISTÓRICO' : 'TEMPORADA'} ${sc.seasonLabel} • CÓDIGO VERDE`
      };
    }

    return {
      player: { name: famName.trim() || 'TORCEDOR CV', pos: famPos.trim() || 'CV', goals: 0 },
      name: famName.trim() || 'TORCEDOR CV',
      pos: (famPos.trim() || 'CV').toUpperCase(),
      ovr: Math.max(50, Math.min(99, Number(famOvr) || 99)),
      rarityLabel: rarity === 'base' ? `FAMÍLIA CV ${sc.seasonLabel}` : `${fMeta.pill}`,
      subtitle: famSub.trim() || 'Família & Torcida • Código Verde',
      photoSrc: customPhotoDataUrl || '',
      stats: famStats,
      customStats: famStats,
      footerText: 'EDIÇÃO FAMÍLIA & TORCIDA • CÓDIGO VERDE'
    };
  }

  function updatePreview() {
    const model = getActiveCardModel();
    const fMeta = FRAMES[rarity] || FRAMES.base;

    const card = document.getElementById('studioFutCard');
    card.setAttribute('data-rarity', rarity);
    document.getElementById('studioFrameImg').src = fMeta.frame;
    document.getElementById('studioOvr').textContent = model.ovr;
    document.getElementById('studioPos').textContent = model.pos;
    document.getElementById('studioPill').textContent = model.rarityLabel;
    document.getElementById('studioName').textContent = model.name.toUpperCase();
    document.getElementById('studioSub').textContent = model.subtitle;
    document.getElementById('studioFooter').textContent = model.footerText;

    model.stats.forEach((s, i) => {
      document.getElementById(`studioS${i}V`).textContent = s.val || '—';
      document.getElementById(`studioS${i}L`).textContent = (s.label || '').toUpperCase();
    });

    const canvas = document.getElementById('studioPhotoCanvas');
    const ph = document.getElementById('studioPlaceholder');
    const sliders = document.getElementById('studioSlidersWrap');
    const clearBtn = document.getElementById('studioClearPhotoBtn');

    if (model.photoSrc) {
      canvas.classList.remove('hidden');
      ph.classList.add('hidden');
      sliders.classList.remove('hidden');
      ensurePreviewImageLoaded(model.photoSrc);
    } else {
      canvas.classList.add('hidden');
      ph.classList.remove('hidden');
      sliders.classList.add('hidden');
      loadedPreviewImg = null;
      loadedPreviewSrc = '';
      document.getElementById('studioInitials').textContent = getInitials(model.name);
    }

    clearBtn.classList.toggle('hidden', !customPhotoDataUrl);
    document.getElementById('studioZoomVal').textContent = fmtSigned(photoZoomDelta, '%');
    document.getElementById('studioPosYVal').textContent = fmtSigned(photoOffsetY, '');
    document.getElementById('studioPosXVal').textContent = fmtSigned(photoOffsetX, '');
  }

  function bindEvents() {
    document.getElementById('studioCloseBtn').addEventListener('click', closeStudio);

    document.querySelectorAll('[data-studio-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.studioMode;
        document.querySelectorAll('[data-studio-mode]').forEach((b) => b.classList.toggle('active', b.dataset.studioMode === mode));
        document.getElementById('studioPanelSquad').classList.toggle('hidden', mode !== 'squad');
        document.getElementById('studioPanelFamily').classList.toggle('hidden', mode !== 'family');
        updatePreview();
      });
    });

    document.querySelectorAll('[data-studio-frame]').forEach((btn) => {
      btn.addEventListener('click', () => {
        rarity = btn.dataset.studioFrame;
        document.querySelectorAll('[data-studio-frame]').forEach((b) => b.classList.toggle('active', b.dataset.studioFrame === rarity));
        updatePreview();
      });
    });

    // Photo upload + sliders
    document.getElementById('studioPhotoFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const decoded = await decodeAndDownscaleFile(f, 1080);
        customPhotoDataUrl = decoded.dataUrl;
        loadedPreviewImg = null;
        loadedPreviewSrc = '';
        photoZoomDelta = 0;
        photoOffsetX = 0;
        photoOffsetY = 0;
        document.getElementById('studioZoom').value = '0';
        document.getElementById('studioPosX').value = '0';
        document.getElementById('studioPosY').value = '0';
        updatePreview();
        toast('Foto carregada! Ajuste o zoom e posição se quiser.');
      } catch (err) {
        toast((err && err.message) || 'Erro ao carregar foto. Tente uma imagem JPG, PNG ou HEIC.');
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('studioResetPosBtn').addEventListener('click', () => {
      photoZoomDelta = 0;
      photoOffsetX = 0;
      photoOffsetY = 0;
      document.getElementById('studioZoom').value = '0';
      document.getElementById('studioPosX').value = '0';
      document.getElementById('studioPosY').value = '0';
      updatePreview();
    });

    document.getElementById('studioClearPhotoBtn').addEventListener('click', () => {
      customPhotoDataUrl = '';
      document.getElementById('studioPhotoFile').value = '';
      updatePreview();
    });

    document.getElementById('studioZoom').addEventListener('input', (e) => {
      photoZoomDelta = Number(e.target.value);
      updatePreview();
    });
    document.getElementById('studioPosY').addEventListener('input', (e) => {
      photoOffsetY = Number(e.target.value);
      updatePreview();
    });
    document.getElementById('studioPosX').addEventListener('input', (e) => {
      photoOffsetX = Number(e.target.value);
      updatePreview();
    });

    // Squad mode inputs
    document.getElementById('studioPlayerSelect').addEventListener('change', (e) => {
      selectedPlayerName = e.target.value;
      updatePreview();
    });
    document.getElementById('studioSquadSub').addEventListener('input', (e) => {
      squadSubOverride = e.target.value;
      updatePreview();
    });

    // Family mode presets & inputs
    document.querySelectorAll('[data-fam-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pr = FAMILY_PRESETS[btn.dataset.famPreset];
        if (!pr) return;
        famName = pr.name;
        famPos = pr.pos;
        famOvr = pr.ovr;
        famSub = pr.subtitle;
        famStats = JSON.parse(JSON.stringify(pr.stats));
        rarity = pr.rarity;
        document.querySelectorAll('[data-studio-frame]').forEach((b) => b.classList.toggle('active', b.dataset.studioFrame === rarity));
        syncFamilyInputs();
        updatePreview();
      });
    });

    document.getElementById('studioFamName').addEventListener('input', (e) => { famName = e.target.value; updatePreview(); });
    document.getElementById('studioFamPos').addEventListener('input', (e) => { famPos = e.target.value; updatePreview(); });
    document.getElementById('studioFamOvr').addEventListener('input', (e) => { famOvr = e.target.value; updatePreview(); });
    document.getElementById('studioFamSub').addEventListener('input', (e) => { famSub = e.target.value; updatePreview(); });

    document.querySelectorAll('[data-st-idx]').forEach((inp) => {
      inp.addEventListener('input', () => {
        famStats[Number(inp.dataset.stIdx)][inp.dataset.stField] = inp.value;
        updatePreview();
      });
    });

    // Export PNG 1080x1440
    document.getElementById('studioExportBtn').addEventListener('click', async () => {
      if (!window.CVExporter || !window.CVExporter.exportPlayerCardPng) {
        toast('Exportador ainda carregando...');
        return;
      }
      const btn = document.getElementById('studioExportBtn');
      btn.disabled = true;
      btn.textContent = 'Gerando PNG 1080×1440...';
      try {
        const sc = getStudioCtx();
        const model = getActiveCardModel();
        const fMeta = FRAMES[rarity] || FRAMES.base;
        const playerForExport = Object.assign({}, model.player, {
          name: model.name,
          pos: model.pos,
          photoDataUrl: model.photoSrc
        });
        const res = await window.CVExporter.exportPlayerCardPng(playerForExport, {
          season: sc.seasonLabel,
          totalGoals: sc.totalGoals,
          rarity,
          ovr: model.ovr,
          rarityLabel: model.rarityLabel,
          subtitle: model.subtitle,
          framePath: fMeta.frame,
          initials: getInitials(model.name),
          photoTransform: { zoomDelta: photoZoomDelta, offsetX: photoOffsetX, offsetY: photoOffsetY },
          customStats: model.customStats,
          footerText: model.footerText
        });
        if (res === 'shared') toast('Carta compartilhada!');
        else if (res === 'downloaded') toast('Carta salva em PNG (1080×1440)!');
      } catch (err) {
        toast('Erro ao gerar PNG da carta.');
      } finally {
        btn.disabled = false;
        btn.textContent = '📲 Compartilhar / Baixar Carta (PNG 1080×1440)';
      }
    });
  }

  function populateSquadSelect() {
    const sc = getStudioCtx();
    const sel = document.getElementById('studioPlayerSelect');
    const names = sc.squad.map((p) => p.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    sel.innerHTML = names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    if (selectedPlayerName && names.includes(selectedPlayerName)) {
      sel.value = selectedPlayerName;
    } else if (names.length) {
      selectedPlayerName = names[0];
      sel.value = selectedPlayerName;
    }
  }

  function openStudio() {
    ensureMounted();
    isOpen = true;
    populateSquadSelect();
    syncFamilyInputs();
    updatePreview();
    document.getElementById('cardStudioOverlay').classList.remove('hidden');
    document.body.classList.add('overlay-lock');
  }

  function closeStudio() {
    if (!isOpen) return;
    isOpen = false;
    document.getElementById('cardStudioOverlay').classList.add('hidden');
    document.body.classList.remove('overlay-lock');
  }

  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('openCardStudioBtn');
    if (btn) btn.addEventListener('click', openStudio);
  });

  window.CVCardStudio = { open: openStudio, close: closeStudio };
})();
