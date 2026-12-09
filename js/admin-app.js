/**
 * CÓDIGO VERDE — Painel ADM Nativo Integrado ao PWA (v4.2 — Enxuto em 4 Abas)
 * 100% protegido por PIN validado exclusivamente no servidor (Google Apps Script).
 * Estrutura:
 *   - Topo: Temporada, Sincronizar, ⚙️ Config (toggle), 🔒 Sair, Voltar
 *   - 4 Abas: ⏱️ Ao Vivo | ⚽ Jogos | 👥 Jogadores | 📢 Recados
 */
(function () {
  const SESSION_PIN_KEY = 'cv_pwa_admin_pin_session_v1';
  const LOCAL_PIN_KEY = 'cv_pwa_admin_pin_persist_v1';

  const RARITY_META = {
    motm: { label: 'Craque do Jogo', pill: 'CRAQUE DO JOGO', icon: '⚡', frame: 'assets/cards/motm.webp' },
    tots: { label: 'Seleção / Awards', pill: 'SELEÇÃO CV', icon: '🏆', frame: 'assets/cards/tots.webp' },
    icon: { label: 'Lenda', pill: 'LENDA CV', icon: '👑', frame: 'assets/cards/icon.webp' }
  };

  let mounted = false;
  let isOpen = false;
  let currentPin = '';
  let adminState = null;

  // Navigation state
  let activeAdminTab = 'live'; // 'live' | 'games' | 'players' | 'notices' | 'config'
  let prevTabBeforeConfig = 'live';
  let gamesSubTab = 'matches'; // 'matches' | 'rachoes' | 'tournaments' | 'wrappeds'
  let playersSubTab = 'squad'; // 'squad' | 'cards' | 'awards'
  let noticesSubTab = 'agenda'; // 'agenda' | 'artes'

  // Form & toggle states
  let playerEditorOpen = false;
  let batchImportOpen = false;
  let batchParsedPlayers = [];
  let cardFormOpen = false;
  let rachaoFormOpen = false;

  let selectedPlayerName = '';
  let pendingPlayerPhoto = '';
  let clearPlayerPhoto = false;
  let pendingCardPhoto = '';
  let rachaoScoreA = 0;
  let rachaoScoreB = 0;
  let rachaoHasPen = false;
  let rachaoPenA = '';
  let rachaoPenB = '';
  let rachaoScorers = [];
  let quickUndoTimer = null;
  let quickUndoState = null;

  // ==================== SHARED UTILITIES ====================
  function normName(str) {
    return String(str || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function parseWhatsAppList(rawText) {
    const lines = String(rawText || '').split(/\r?\n/);
    const seen = new Set();
    const out = [];
    const posRegex = /\(\s*(GOL|ZAG|LAT|VOL|MEI|ATA|TEC)\s*\)/i;
    const headerWords = /^(lista|confirmados?|goleiros?|linha|suplentes?|reservas?|fora|d[uú]vidas?|jogo|domingo|s[aá]bado|quarta|quinta|local|hor[aá]rio|campo|data|endere[cç]o)\b/i;

    lines.forEach((rawLine) => {
      let line = String(rawLine || '').trim();
      if (!line) return;
      if (/https?:\/\//i.test(line)) return;
      if (/^[\-=_*~•·\s]+$/.test(line)) return;
      if (line.endsWith(':') && line.length < 48) return;

      // Strip leading numbering like "1.", "01)", "1 -", "1°"
      line = line.replace(/^[\s\u200B-\u200D\uFEFF]*(\d{1,2})\s*[\.\)\-–—:º°]+\s*/, '');
      // Strip leading bullets, dashes, checkboxes, emojis
      line = line.replace(/^[\s\-\–\—\•\*\+\u2022\u25AA\u25CF\u2705\u2714\u26BD\u2611\uFE0F\u200D]+/, '');
      line = line.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D\s]+/u, '');

      // Extract optional position tag e.g. "(GOL)"
      let pos = '';
      const posMatch = line.match(posRegex);
      if (posMatch) {
        pos = posMatch[1].toUpperCase();
        line = line.replace(posRegex, '').trim();
      }

      // Strip trailing emojis / checkmarks / status notes after " - "
      line = line.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D]+$/gu, '').trim();
      line = line.replace(/\s*[\-–—]\s*(ok|confirmado|pago|vai|presente|sim)\s*$/i, '').trim();
      line = line.replace(/^[\-\–\—\.\)\s]+|[\-\–\—\.\,\s]+$/g, '').trim();

      if (line.length < 2 || /^\d+$/.test(line)) return;
      if (headerWords.test(line) && line.split(/\s+/).length >= 2 && /[:\d\/]/.test(line)) return;

      const key = normName(line);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push({ name: line, pos });
    });

    return out;
  }

  window.CVAdminUtils = { parseWhatsAppList, normName };

  function getStoredPin() {
    try {
      return sessionStorage.getItem(SESSION_PIN_KEY) || localStorage.getItem(LOCAL_PIN_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  function storePin(pin, persist) {
    try {
      if (persist) {
        localStorage.setItem(LOCAL_PIN_KEY, pin);
        sessionStorage.removeItem(SESSION_PIN_KEY);
      } else {
        sessionStorage.setItem(SESSION_PIN_KEY, pin);
        localStorage.removeItem(LOCAL_PIN_KEY);
      }
    } catch (e) {}
  }

  function clearStoredPin() {
    try {
      sessionStorage.removeItem(SESSION_PIN_KEY);
      localStorage.removeItem(LOCAL_PIN_KEY);
    } catch (e) {}
  }

  function toast(msg, isErr) {
    if (window.CVApp && window.CVApp.showToast) {
      window.CVApp.showToast((isErr ? '⚠️ ' : '') + msg);
    }
  }

  function getInitials(name) {
    const p = String(name || 'CV').trim().split(/\s+/);
    return p.length >= 2 ? (p[0][0] + p[1][0]).toUpperCase() : p[0].slice(0, 2).toUpperCase();
  }

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  let cachedResolvedUrl = '';

  async function resolveSheetsApiUrl() {
    if (window.CVApp && window.CVApp.getSheetsApiUrl) {
      const fromApp = window.CVApp.getSheetsApiUrl();
      if (fromApp) return fromApp;
    }
    if (cachedResolvedUrl) return cachedResolvedUrl;
    try {
      const r = await fetch('data/seasons.json', { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        if (j && j.sheetsApiUrl) {
          cachedResolvedUrl = String(j.sheetsApiUrl).trim();
          return cachedResolvedUrl;
        }
      }
    } catch (e) {}
    return '';
  }

  async function apiCall(action, payload, pinOverride) {
    const url = await resolveSheetsApiUrl();
    if (!url) throw new Error('URL da Planilha Google não configurada em data/seasons.json.');
    const pinToSend = pinOverride !== undefined ? pinOverride : currentPin;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, pin: pinToSend, payload: payload || {} })
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error('Resposta inválida do servidor. Verifique se atualizou o Code.gs e implantou uma nova versão.');
    }
    if (!data || data.error || data.ok === false) {
      throw new Error((data && data.message) || 'Erro na operação administrativa.');
    }
    return data;
  }

  async function resizeImageToJpeg(file, maxSize) {
    const readyBlob = (window.CVImageUtils && window.CVImageUtils.normalizeHeicIfNeeded)
      ? await window.CVImageUtils.normalizeHeicIfNeeded(file)
      : file;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const side = Math.min(img.width, img.height);
          const sx = (img.width - side) / 2;
          const sy = Math.max(0, (img.height - side) * 0.2);
          const out = Math.min(maxSize || 640, side);
          canvas.width = out;
          canvas.height = out;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(readyBlob);
    });
  }

  async function syncPublicAfterMutation() {
    try {
      if (adminState && adminState.season) {
        localStorage.removeItem(`cv_sheets_cache_${adminState.season}_v1`);
      }
      if (window.CVApp && window.CVApp.reloadPublicApp) {
        await window.CVApp.reloadPublicApp();
      }
    } catch (e) {}
  }

  // ==================== MOUNT SHELL ====================
  function ensureMounted() {
    if (mounted) return;
    mounted = true;

    const overlay = document.createElement('div');
    overlay.id = 'adminOverlay';
    overlay.className = 'adm-overlay hidden';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Painel Administrativo Código Verde');

    overlay.innerHTML = `
      <div class="adm-shell">
        <!-- LOGIN VIEW -->
        <div id="admLoginView" class="adm-login-wrap">
          <div class="adm-login-card">
            <button id="admCloseLoginBtn" type="button" class="adm-icon-btn adm-login-close" aria-label="Voltar ao app">✕</button>
            <img src="assets/escudo-cv.png" alt="Código Verde" class="adm-login-crest" />
            <div class="adm-kicker">Acesso Restrito • Diretoria</div>
            <h2 class="adm-login-title">Painel ADM</h2>
            <p class="adm-login-sub">Validação 100% no servidor. Nenhuma edição é possível sem o PIN oficial.</p>

            <form id="admLoginForm" class="adm-form">
              <div class="adm-field">
                <label for="admPinInput">PIN de Administrador</label>
                <input id="admPinInput" type="password" inputmode="numeric" autocomplete="current-password" class="field-input adm-pin-input" placeholder="••••" required />
              </div>
              <label class="checkbox-chip" style="justify-content:center;">
                <input id="admPersistPin" type="checkbox" checked />
                <span>Manter conectado neste aparelho</span>
              </label>
              <div id="admLoginErr" class="adm-error hidden"></div>
              <button id="admLoginSubmitBtn" type="submit" class="btn btn-primary btn-lg" style="width:100%;">🔓 Desbloquear Painel</button>
            </form>
          </div>
        </div>

        <!-- DASHBOARD VIEW -->
        <div id="admDashView" class="adm-dash hidden">
          <header class="adm-topbar">
            <div class="adm-topbar-left">
              <img src="assets/escudo-cv.png" alt="" class="adm-topbar-crest" />
              <div>
                <div class="adm-topbar-title">PAINEL ADM</div>
                <div id="admTopbarSub" class="adm-topbar-sub">Temporada 2026</div>
              </div>
            </div>
            <div class="adm-topbar-actions">
              <select id="admSeasonSelect" class="season-select" aria-label="Temporada no Painel ADM"></select>
              <button id="admRefreshBtn" type="button" class="adm-icon-btn" title="Sincronizar" aria-label="Sincronizar">↻</button>
              <button id="admConfigBtn" type="button" class="adm-icon-btn" title="Configurações e PIN" aria-label="Configurações">⚙️</button>
              <button id="admLogoutBtn" type="button" class="adm-icon-btn" title="Sair do ADM" aria-label="Sair">🔒</button>
              <button id="admCloseBtn" type="button" class="btn btn-secondary btn-sm">Voltar</button>
            </div>
          </header>

          <div class="adm-body">
            <!-- KPIs -->
            <div class="adm-kpis tabular-nums">
              <div class="adm-kpi"><span class="adm-kpi-lbl">Jogos</span><strong id="admKpiJ">—</strong></div>
              <div class="adm-kpi"><span class="adm-kpi-lbl">Aprov.</span><strong id="admKpiAprov" style="color:var(--cv-lime);">—</strong></div>
              <div class="adm-kpi"><span class="adm-kpi-lbl">Gols</span><strong id="admKpiG">—</strong></div>
              <div class="adm-kpi"><span class="adm-kpi-lbl">Elenco</span><strong id="admKpiS">—</strong></div>
            </div>

            <!-- 4 Main Tabs -->
            <nav class="adm-tabs adm-tabs-4" role="tablist" aria-label="Módulos do Painel ADM">
              <button type="button" class="adm-tab-btn active" data-adm-tab="live">⏱️ Ao Vivo</button>
              <button type="button" class="adm-tab-btn" data-adm-tab="games">⚽ Jogos</button>
              <button type="button" class="adm-tab-btn" data-adm-tab="players">👥 Jogadores</button>
              <button type="button" class="adm-tab-btn" data-adm-tab="notices">📢 Recados</button>
            </nav>

            <!-- ========== 1. TAB: AO VIVO ========== -->
            <section id="adm-panel-live" class="adm-panel"></section>

            <!-- ========== 2. TAB: JOGOS ========== -->
            <section id="adm-panel-games" class="adm-panel hidden">
              <div class="more-subnav adm-subnav-4" role="tablist" aria-label="Submódulos de Jogos">
                <button type="button" class="more-subbtn active" data-games-sub="matches">📋 Histórico <span id="admCountMatches"></span></button>
                <button type="button" class="more-subbtn" data-games-sub="rachoes">🔥 Rachões <span id="admCountRachoes"></span></button>
                <button type="button" class="more-subbtn" data-games-sub="tournaments">🏆 Torneios <span id="admCountTourns"></span></button>
                <button type="button" class="more-subbtn" data-games-sub="wrappeds">🎬 Wrappeds <span id="admCountWrappeds"></span></button>
              </div>

              <div id="adm-games-matches"></div>

              <div id="adm-games-rachoes" class="hidden">
                <div class="adm-card">
                  <div class="adm-card-head">
                    <div>
                      <h3 class="section-title" style="font-size:16px;">🔥 Rachões Internos</h3>
                      <p class="section-subtitle">Contabilizados separadamente dos jogos oficiais (Preto × Branco).</p>
                    </div>
                    <button id="admToggleRachaoFormBtn" type="button" class="btn btn-primary btn-sm">+ Novo Rachão</button>
                  </div>

                  <form id="admRachaoForm" class="adm-form adm-collapsible-form hidden">
                    <div class="adm-field">
                      <label for="admRLabel">Nome do Rachão</label>
                      <input id="admRLabel" type="text" class="field-input" placeholder="Ex: I Rachão CV 2026" required />
                    </div>

                    <div class="adm-score-board">
                      <div class="adm-stepper">
                        <span class="adm-kpi-lbl" style="color:var(--cv-lime);">PRETO</span>
                        <div class="adm-stepper-row">
                          <button type="button" class="adm-step-btn" data-rstep="a" data-delta="-1">−</button>
                          <strong id="admRScoreA" class="adm-step-num tabular-nums">0</strong>
                          <button type="button" class="adm-step-btn" data-rstep="a" data-delta="1">+</button>
                        </div>
                      </div>
                      <span style="font-family:var(--font-display);font-size:20px;color:var(--text-muted);font-weight:700;">×</span>
                      <div class="adm-stepper">
                        <span class="adm-kpi-lbl">BRANCO</span>
                        <div class="adm-stepper-row">
                          <button type="button" class="adm-step-btn" data-rstep="b" data-delta="-1">−</button>
                          <strong id="admRScoreB" class="adm-step-num tabular-nums">0</strong>
                          <button type="button" class="adm-step-btn" data-rstep="b" data-delta="1">+</button>
                        </div>
                      </div>
                    </div>

                    <!-- Bloco de Pênaltis: aparece automaticamente quando o placar está empatado -->
                    <div id="admRPenWrap" class="adm-pen-box">
                      <label class="checkbox-chip">
                        <input id="admRHasPenCheck" type="checkbox" />
                        <span>🎯 Empate! Houve decisão nos pênaltis</span>
                      </label>
                      <div id="admRPenInputs" class="adm-grid-2 hidden" style="margin-top:8px;">
                        <div class="adm-field">
                          <label for="admRPenA">Pênaltis Preto</label>
                          <input id="admRPenA" type="number" min="0" max="30" class="field-input" placeholder="Ex: 5" />
                        </div>
                        <div class="adm-field">
                          <label for="admRPenB">Pênaltis Branco</label>
                          <input id="admRPenB" type="number" min="0" max="30" class="field-input" placeholder="Ex: 4" />
                        </div>
                      </div>
                    </div>

                    <div class="adm-field">
                      <label>Artilharia do Rachão (opcional)</label>
                      <div style="display:flex;gap:6px;">
                        <select id="admRScorerSel" class="field-select" style="flex:1;"></select>
                        <input id="admRScorerQty" type="number" min="1" max="20" value="1" class="field-input" style="width:64px;text-align:center;" />
                        <button id="admRAddScorerBtn" type="button" class="btn btn-secondary btn-sm">+ Gol</button>
                      </div>
                      <div id="admRScorerChips" class="adm-chips"></div>
                    </div>

                    <div style="display:flex;gap:8px;">
                      <button id="admCancelRachaoBtn" type="button" class="btn btn-ghost btn-sm" style="flex:1;">Cancelar</button>
                      <button id="admSaveRachaoBtn" type="submit" class="btn btn-primary btn-lg" style="flex:2;">Salvar Rachão</button>
                    </div>
                  </form>

                  <div id="admRachoesList" class="adm-list" style="margin-top:12px;"></div>
                </div>
              </div>

              <div id="adm-games-tournaments" class="hidden"></div>
              <div id="adm-games-wrappeds" class="hidden"></div>
            </section>

            <!-- ========== 3. TAB: JOGADORES ========== -->
            <section id="adm-panel-players" class="adm-panel hidden">
              <div class="more-subnav adm-subnav-3" role="tablist" aria-label="Submódulos de Jogadores">
                <button type="button" class="more-subbtn active" data-players-sub="squad">👥 Elenco <span id="admCountSquad"></span></button>
                <button type="button" class="more-subbtn" data-players-sub="cards">✨ Cartas <span id="admCountCards"></span></button>
                <button type="button" class="more-subbtn" data-players-sub="awards">🏅 Awards <span id="admCountVotes"></span></button>
              </div>

              <!-- SUB: ELENCO -->
              <div id="adm-players-squad">
                <!-- Importar Lista WhatsApp (sob demanda) -->
                <div class="adm-card hidden" id="admBatchImportCard">
                  <div class="adm-card-head">
                    <div>
                      <h3 class="section-title" style="font-size:16px;">📋 Colar Lista do WhatsApp</h3>
                      <p class="section-subtitle">Cole a lista numerada do grupo — removemos números, emojis e duplicados automaticamente.</p>
                    </div>
                    <button id="admCloseBatchBtn" type="button" class="adm-icon-btn" aria-label="Fechar">✕</button>
                  </div>
                  <div class="adm-form">
                    <textarea id="admBatchTextarea" class="modal-textarea" style="min-height:110px;font-family:inherit;font-size:13px;" placeholder="Ex:&#10;1 - Caio (GOL)&#10;2. Davi ✅&#10;3) Léo Silva&#10;4 - Matheus"></textarea>
                    <div id="admBatchPreview" class="adm-batch-preview hidden"></div>
                    <div style="display:flex;gap:8px;">
                      <button id="admBatchCancelBtn" type="button" class="btn btn-ghost btn-sm" style="flex:1;">Cancelar</button>
                      <button id="admBatchSaveBtn" type="button" class="btn btn-primary btn-lg" style="flex:2;" disabled>Cadastrar Novos Jogadores</button>
                    </div>
                  </div>
                </div>

                <!-- Editor Focado do Jogador (sob demanda) -->
                <div class="adm-card hidden" id="admPlayerEditorCard">
                  <div class="adm-card-head">
                    <h3 id="admPlayerFormTitle" class="section-title" style="font-size:16px;">Editar / Cadastrar Jogador</h3>
                    <div style="display:flex;gap:6px;align-items:center;">
                      <button id="admDeletePlayerBtn" type="button" class="btn btn-ghost btn-sm adm-danger-text hidden">Excluir</button>
                      <button id="admClosePlayerEditorBtn" type="button" class="adm-icon-btn" aria-label="Fechar editor">✕</button>
                    </div>
                  </div>

                  <form id="admPlayerForm" class="adm-form">
                    <div class="adm-photo-row">
                      <div id="admPlayerPhotoPrev" class="adm-avatar-lg">CV</div>
                      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;">
                        <div style="display:flex;flex-wrap:wrap;gap:6px;">
                          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                            📷 Foto
                            <input id="admPlayerPhotoFile" type="file" accept="image/*,.heic,.heif" class="hidden" />
                          </label>
                          <button id="admClearPhotoBtn" type="button" class="btn btn-ghost btn-sm hidden">Remover Foto</button>
                        </div>
                        <span id="admPlayerPhotoNote" style="font-size:11px;color:var(--text-muted);">Sobe direto pro Google Drive (Fotos_Elenco).</span>
                      </div>
                    </div>

                    <div class="adm-grid-2">
                      <div class="adm-field">
                        <label for="admPName">Nome</label>
                        <input id="admPName" type="text" class="field-input" placeholder="Ex: Davi" required />
                      </div>
                      <div class="adm-field">
                        <label for="admPPos">Posição</label>
                        <select id="admPPos" class="field-select">
                          <option value="">Selecionar...</option>
                          <option value="GOL">GOL — Goleiro</option>
                          <option value="ZAG">ZAG — Zagueiro</option>
                          <option value="LAT">LAT — Lateral</option>
                          <option value="VOL">VOL — Volante</option>
                          <option value="MEI">MEI — Meio-campo</option>
                          <option value="ATA">ATA — Atacante</option>
                          <option value="TEC">TEC — Comissão</option>
                        </select>
                      </div>
                    </div>

                    <div class="adm-grid-4">
                      <div class="adm-field"><label for="admPGames">Jogos</label><input id="admPGames" type="number" min="0" max="999" class="field-input" placeholder="—" /></div>
                      <div class="adm-field"><label for="admPGoals">Gols</label><input id="admPGoals" type="number" min="0" max="999" class="field-input" placeholder="0" /></div>
                      <div class="adm-field"><label for="admPAssists">Assist.</label><input id="admPAssists" type="number" min="0" max="999" class="field-input" placeholder="—" /></div>
                      <div class="adm-field"><label for="admPOvr">OVR</label><input id="admPOvr" type="number" min="50" max="99" class="field-input" placeholder="Auto" /></div>
                    </div>

                    <div style="display:flex;gap:8px;">
                      <button id="admCancelPlayerBtn" type="button" class="btn btn-ghost btn-sm" style="flex:1;">Voltar</button>
                      <button id="admSavePlayerBtn" type="submit" class="btn btn-primary btn-lg" style="flex:2;">Salvar Jogador</button>
                    </div>
                  </form>
                </div>

                <!-- Lista Principal do Elenco -->
                <div class="adm-card">
                  <div class="adm-card-head">
                    <h3 class="section-title" style="font-size:16px;">Elenco &amp; Atalhos Rápidos</h3>
                    <div style="display:flex;gap:6px;">
                      <button id="admOpenBatchBtn" type="button" class="btn btn-secondary btn-sm" title="Colar lista do WhatsApp">📋 Lista Zap</button>
                      <button id="admNewPlayerBtn" type="button" class="btn btn-primary btn-sm">+ Novo</button>
                    </div>
                  </div>
                  <input id="admSquadSearch" type="search" class="field-input" placeholder="Buscar jogador..." style="margin-bottom:10px;" />
                  <div id="admQuickUndoBar" class="adm-undo-bar hidden" role="status" aria-live="polite">
                    <span id="admQuickUndoMsg"></span>
                    <button id="admQuickUndoBtn" type="button" class="btn btn-secondary btn-sm">↩ Desfazer</button>
                  </div>
                  <div id="admSquadList" class="adm-list"></div>
                </div>
              </div>

              <!-- SUB: CARTAS ESPECIAIS -->
              <div id="adm-players-cards" class="hidden">
                <div class="adm-card">
                  <div class="adm-card-head">
                    <div>
                      <h3 class="section-title" style="font-size:16px;">✨ Cartas Especiais</h3>
                      <p class="section-subtitle">Preview ao vivo com molduras IA antes de publicar no app.</p>
                    </div>
                    <button id="admToggleCardFormBtn" type="button" class="btn btn-primary btn-sm">+ Nova Carta</button>
                  </div>

                  <div id="admCardCreatorWrap" class="adm-collapsible-form hidden">
                    <div class="adm-card-studio-grid">
                      <div class="adm-card-preview-stage">
                        <div id="admLiveFutCard" class="fut-card" data-rarity="motm" style="width:224px;max-width:224px;">
                          <img id="admPrevFrame" src="assets/cards/motm.webp" alt="" class="fut-frame-bg" />
                          <div class="fut-dynamic-stage">
                            <img id="admPrevPhoto" src="" alt="" class="fut-photo-img hidden" />
                            <div id="admPrevPlaceholder" class="fut-placeholder">
                              <div id="admPrevInitials" class="fut-initials" style="width:58px;height:58px;font-size:22px;">CV</div>
                            </div>
                          </div>
                          <div class="fut-rating-col" style="width:44px;padding:4px 3px;">
                            <div id="admPrevOvr" class="fut-ovr-big tabular-nums" style="font-size:24px;">88</div>
                            <div id="admPrevPos" class="fut-pos-code" style="font-size:9.5px;">CV</div>
                            <div class="fut-rating-sep" style="width:18px;margin-block:3px;"></div>
                            <img src="assets/escudo-cv.png" alt="" class="fut-crest-sm" style="width:22px;height:22px;" />
                          </div>
                          <div class="fut-lower-block">
                            <div id="admPrevPill" class="fut-rarity-pill" style="font-size:7px;">CRAQUE DO JOGO</div>
                            <div id="admPrevName" class="fut-name" style="font-size:16px;">JOGADOR</div>
                            <div id="admPrevSub" class="fut-sub" style="font-size:8px;">Destaque da Partida</div>
                            <div class="fut-stats-row tabular-nums" style="margin-top:6px;padding-top:5px;">
                              <div><div id="admPrevG" class="fut-stat-val" style="font-size:11px;">0</div><div class="fut-stat-cap" style="font-size:6.5px;">GOLS</div></div>
                              <div><div id="admPrevJ" class="fut-stat-val" style="font-size:11px;">—</div><div class="fut-stat-cap" style="font-size:6.5px;">JOGOS</div></div>
                              <div><div id="admPrevA" class="fut-stat-val" style="font-size:11px;">—</div><div class="fut-stat-cap" style="font-size:6.5px;">ASSIST</div></div>
                              <div><div id="admPrevPct" class="fut-stat-val" style="font-size:11px;">0%</div><div class="fut-stat-cap" style="font-size:6.5px;">DO TIME</div></div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <form id="admCardForm" class="adm-form" style="margin-top:14px;">
                        <div style="display:flex;align-items:center;gap:10px;">
                          <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
                            📷 Foto do Fotógrafo
                            <input id="admCPhotoFile" type="file" accept="image/*,.heic,.heif" class="hidden" />
                          </label>
                          <span id="admCPhotoNote" style="font-size:11px;color:var(--text-muted);">Opcional (usa a foto do elenco se vazia).</span>
                        </div>

                        <div class="adm-grid-2">
                          <div class="adm-field">
                            <label for="admCPlayer">Jogador</label>
                            <select id="admCPlayer" class="field-select" required></select>
                          </div>
                          <div class="adm-field">
                            <label for="admCRarity">Raridade / Moldura IA</label>
                            <select id="admCRarity" class="field-select">
                              <option value="motm">⚡ Craque do Jogo</option>
                              <option value="tots">🏆 Seleção / Awards</option>
                              <option value="icon">👑 Lenda CV</option>
                            </select>
                          </div>
                        </div>

                        <div class="adm-grid-2">
                          <div class="adm-field">
                            <label for="admCOvr">Overall (OVR)</label>
                            <input id="admCOvr" type="number" min="50" max="99" value="88" class="field-input" required />
                          </div>
                          <div class="adm-field">
                            <label for="admCMatch">Vincular ao Jogo (opcional)</label>
                            <select id="admCMatch" class="field-select"><option value="">Nenhum</option></select>
                          </div>
                        </div>

                        <div class="adm-grid-2">
                          <div class="adm-field">
                            <label for="admCTitle">Título Curto (aba)</label>
                            <input id="admCTitle" type="text" class="field-input" placeholder="Ex: vs Ursal, Bola de Ouro" />
                          </div>
                          <div class="adm-field">
                            <label for="admCSub">Subtítulo / Destaque</label>
                            <input id="admCSub" type="text" class="field-input" placeholder="Ex: 2 gols na vitória 3x1" />
                          </div>
                        </div>

                        <div style="display:flex;gap:8px;">
                          <button id="admCancelCardBtn" type="button" class="btn btn-ghost btn-sm" style="flex:1;">Cancelar</button>
                          <button id="admSaveCardBtn" type="submit" class="btn btn-primary btn-lg" style="flex:2;">✨ Publicar Carta</button>
                        </div>
                      </form>
                    </div>
                  </div>

                  <div id="admSpecialCardsList" class="adm-list" style="margin-top:12px;"></div>
                </div>
              </div>

              <!-- SUB: AWARDS -->
              <div id="adm-players-awards" class="hidden"></div>
            </section>

            <!-- ========== 4. TAB: RECADOS (AGENDA + ARTES/AVISOS) ========== -->
            <section id="adm-panel-notices" class="adm-panel hidden">
              <div class="more-subnav adm-subnav-2" role="tablist" aria-label="Submódulos de Recados e Agenda">
                <button type="button" class="more-subbtn active" data-notices-sub="agenda">📅 Agenda <span id="admCountAgenda"></span></button>
                <button type="button" class="more-subbtn" data-notices-sub="artes">🎨 Artes &amp; Avisos <span id="admCountArtes"></span></button>
              </div>
              <div id="adm-notices-agenda"></div>
              <div id="adm-notices-artes" class="hidden"></div>
            </section>

            <!-- ========== OVERLAY VIEW: CONFIGURAÇÕES (via ⚙️ no topo) ========== -->
            <section id="adm-panel-config" class="adm-panel hidden">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <button id="admBackFromConfigBtn" type="button" class="btn btn-secondary btn-sm">← Voltar ao Painel</button>
              </div>
              <div id="adm-config-slot"></div>
            </section>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    bindEvents();

    const sharedCallbacks = {
      apiCall,
      toast,
      getState: () => adminState,
      onSaved: (next) => {
        renderDashboard(next);
        syncPublicAfterMutation();
      },
      onPinChanged: (newPin) => {
        currentPin = newPin;
        storePin(newPin, Boolean(localStorage.getItem(LOCAL_PIN_KEY)));
      }
    };

    if (window.CVAdminLive) {
      window.CVAdminLive.mount(document.getElementById('adm-panel-live'), overlay, sharedCallbacks);
    }
    if (window.CVAdminMore) {
      window.CVAdminMore.mount({
        matches: document.getElementById('adm-games-matches'),
        tournaments: document.getElementById('adm-games-tournaments'),
        wrappeds: document.getElementById('adm-games-wrappeds'),
        awards: document.getElementById('adm-players-awards'),
        agenda: document.getElementById('adm-notices-agenda'),
        artes: document.getElementById('adm-notices-artes'),
        config: document.getElementById('adm-config-slot')
      }, sharedCallbacks);
    }
  }

  // ==================== NAVIGATION ====================
  function switchAdminTab(tab) {
    if (tab !== 'config') prevTabBeforeConfig = tab;
    activeAdminTab = tab;

    ['live', 'games', 'players', 'notices', 'config'].forEach((t) => {
      const el = document.getElementById('adm-panel-' + t);
      if (el) el.classList.toggle('hidden', t !== tab);
    });
    document.querySelectorAll('[data-adm-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.admTab === tab);
    });
    const cfgBtn = document.getElementById('admConfigBtn');
    if (cfgBtn) cfgBtn.classList.toggle('is-active', tab === 'config');

    if (tab === 'players' && playersSubTab === 'cards') updateCardLivePreview();
  }

  function switchGamesSub(sub) {
    gamesSubTab = sub;
    ['matches', 'rachoes', 'tournaments', 'wrappeds'].forEach((k) => {
      const el = document.getElementById('adm-games-' + k);
      if (el) el.classList.toggle('hidden', k !== sub);
    });
    document.querySelectorAll('[data-games-sub]').forEach((b) => {
      b.classList.toggle('active', b.dataset.gamesSub === sub);
    });
  }

  function switchPlayersSub(sub) {
    playersSubTab = sub;
    ['squad', 'cards', 'awards'].forEach((k) => {
      const el = document.getElementById('adm-players-' + k);
      if (el) el.classList.toggle('hidden', k !== sub);
    });
    document.querySelectorAll('[data-players-sub]').forEach((b) => {
      b.classList.toggle('active', b.dataset.playersSub === sub);
    });
    if (sub === 'cards') updateCardLivePreview();
  }

  function switchNoticesSub(sub) {
    noticesSubTab = sub;
    ['agenda', 'artes'].forEach((k) => {
      const el = document.getElementById('adm-notices-' + k);
      if (el) el.classList.toggle('hidden', k !== sub);
    });
    document.querySelectorAll('[data-notices-sub]').forEach((b) => {
      b.classList.toggle('active', b.dataset.noticesSub === sub);
    });
  }

  // ==================== RENDERING ====================
  function renderDashboard(data) {
    adminState = data;
    document.getElementById('admLoginView').classList.add('hidden');
    document.getElementById('admDashView').classList.remove('hidden');

    const k = data.kpis || { j: 0, aprov: 0, gp: 0 };
    document.getElementById('admTopbarSub').innerHTML = `<span class="adm-status-dot" title="Conectado" aria-hidden="true"></span><span>Temporada ${esc(data.season)}</span>`;
    document.getElementById('admKpiJ').textContent = k.j;
    document.getElementById('admKpiAprov').textContent = String(k.aprov).replace('.', ',') + '%';
    document.getElementById('admKpiG').textContent = k.gp;
    document.getElementById('admKpiS').textContent = (data.squad || []).length;

    // Sub-tab counters
    const setCnt = (id, n) => {
      const el = document.getElementById(id);
      if (el) el.textContent = n ? `(${n})` : '';
    };
    setCnt('admCountMatches', (data.matches || []).length);
    setCnt('admCountRachoes', (data.rachoes && data.rachoes.matches) ? data.rachoes.matches.length : 0);
    setCnt('admCountTourns', (data.tournaments || []).length);
    setCnt('admCountWrappeds', (data.wrappeds || []).length);
    setCnt('admCountSquad', (data.squad || []).length);
    setCnt('admCountCards', (data.specialCards || []).length);
    setCnt('admCountVotes', (data.votes || []).length);
    setCnt('admCountAgenda', (data.agenda || []).length);
    setCnt('admCountArtes', (data.artes || []).length);

    // Season selector
    const sel = document.getElementById('admSeasonSelect');
    const years = Array.from(new Set([...(data.availableSeasons || []), ...(window.CVApp ? window.CVApp.getAvailableSeasons() : [2026]), data.season])).sort((a, b) => b - a);
    sel.innerHTML = years.map((y) => `<option value="${y}" ${Number(y) === Number(data.season) ? 'selected' : ''}>${y}</option>`).join('');

    // Dropdowns
    const names = (data.squad || []).map((p) => p.name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const cPlayer = document.getElementById('admCPlayer');
    const prevCPlayer = cPlayer.value;
    cPlayer.innerHTML = `<option value="">Selecionar jogador...</option>` + names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    if (prevCPlayer && names.includes(prevCPlayer)) cPlayer.value = prevCPlayer;
    else if (names.length) cPlayer.value = names[0];

    const cMatch = document.getElementById('admCMatch');
    cMatch.innerHTML = `<option value="">Nenhum (carta geral)</option>` +
      (data.matches || []).map((m) => `<option value="${m.id}">#${String(m.id).padStart(2, '0')} • CV ${m.gf}×${m.ga} ${esc(m.opp)} (${esc(m.comp)})</option>`).join('');

    const rSel = document.getElementById('admRScorerSel');
    rSel.innerHTML = `<option value="">Selecionar artilheiro...</option>` +
      `<option value="Gol contra">🔄 Gol contra</option>` +
      names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');

    renderSquadList();
    renderSpecialCardsList();
    renderRachoesList();
    syncRachaoPenaltyUi();
    updateCardLivePreview();
    if (window.CVAdminLive) window.CVAdminLive.render();
    if (window.CVAdminMore) window.CVAdminMore.render();
  }

  function renderSquadList() {
    const q = document.getElementById('admSquadSearch').value.trim().toLowerCase();
    const list = document.getElementById('admSquadList');
    const filtered = (adminState.squad || []).filter((p) => p.name.toLowerCase().includes(q));
    if (!filtered.length) {
      list.innerHTML = `<div class="adm-empty">Nenhum jogador encontrado.</div>`;
      return;
    }

    list.innerHTML = filtered.map((p) => `
      <div class="adm-player-row ${playerEditorOpen && selectedPlayerName === p.name ? 'active' : ''}">
        <button type="button" class="adm-player-main" data-pick-p="${esc(p.name)}">
          <div class="adm-avatar-sm">${p.photo ? `<img src="${esc(p.photo)}" alt="" />` : getInitials(p.name)}</div>
          <div style="min-width:0;text-align:left;">
            <div class="adm-player-name">${esc(p.name)} ${p.ovr ? `<span class="adm-ovr-tag">OVR ${p.ovr}</span>` : ''}</div>
            <div class="adm-player-meta tabular-nums">${p.pos || '—'} · ${p.games ?? '—'}J · ${p.goals}G · ${p.assists ?? '—'}A</div>
          </div>
        </button>
        <div class="adm-quick-btns">
          <button type="button" class="adm-qbtn" data-qdelta-player="${esc(p.name)}" data-qfield="goals" data-qval="1" title="+1 Gol">+1G</button>
          <button type="button" class="adm-qbtn" data-qdelta-player="${esc(p.name)}" data-qfield="games" data-qval="1" title="+1 Jogo">+1J</button>
        </div>
      </div>
    `).join('');

    list.querySelectorAll('[data-pick-p]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = adminState.squad.find((x) => x.name === btn.dataset.pickP);
        if (p) loadPlayerForm(p, true);
      });
    });

    list.querySelectorAll('[data-qdelta-player]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const p = adminState.squad.find((x) => x.name === btn.dataset.qdeltaPlayer);
        if (!p) return;
        const field = btn.dataset.qfield;
        const delta = Number(btn.dataset.qval);
        const prevGames = p.games ?? '';
        const prevGoals = p.goals;
        btn.disabled = true;
        try {
          const nextVal = Math.max(0, Number(p[field] || 0) + delta);
          const payload = {
            season: adminState.season,
            name: p.name,
            pos: p.pos || '',
            games: field === 'games' ? nextVal : prevGames,
            goals: field === 'goals' ? nextVal : prevGoals,
            assists: p.assists ?? '',
            ovr: p.ovr ?? ''
          };
          const next = await apiCall('savePlayer', payload);
          renderDashboard(next);
          showQuickUndo({
            label: `${p.name}: ${field === 'goals' ? nextVal + ' gols (+1G)' : nextVal + ' jogos (+1J)'}`,
            revertPayload: {
              season: adminState.season,
              name: p.name,
              pos: p.pos || '',
              games: prevGames,
              goals: prevGoals,
              assists: p.assists ?? '',
              ovr: p.ovr ?? ''
            }
          });
          syncPublicAfterMutation();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  function hideQuickUndo() {
    if (quickUndoTimer) { clearTimeout(quickUndoTimer); quickUndoTimer = null; }
    quickUndoState = null;
    const bar = document.getElementById('admQuickUndoBar');
    if (bar) bar.classList.add('hidden');
  }

  function showQuickUndo(info) {
    if (quickUndoTimer) clearTimeout(quickUndoTimer);
    quickUndoState = info;
    const bar = document.getElementById('admQuickUndoBar');
    const msg = document.getElementById('admQuickUndoMsg');
    const btn = document.getElementById('admQuickUndoBtn');
    if (!bar || !msg || !btn) {
      toast(info.label);
      return;
    }
    msg.textContent = `✓ ${info.label}`;
    btn.disabled = false;
    btn.textContent = '↩ Desfazer';
    bar.classList.remove('hidden');
    btn.onclick = async () => {
      if (!quickUndoState) return;
      const rev = quickUndoState.revertPayload;
      btn.disabled = true;
      btn.textContent = 'Desfazendo...';
      try {
        const next = await apiCall('savePlayer', rev);
        hideQuickUndo();
        renderDashboard(next);
        toast(`Alteração em ${rev.name} desfeita.`);
        syncPublicAfterMutation();
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false;
        btn.textContent = '↩ Desfazer';
      }
    };
    quickUndoTimer = setTimeout(hideQuickUndo, 7000);
  }

  function openPlayerEditor(show) {
    playerEditorOpen = Boolean(show);
    const card = document.getElementById('admPlayerEditorCard');
    if (card) card.classList.toggle('hidden', !playerEditorOpen);
    if (playerEditorOpen) {
      openBatchImport(false);
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    renderSquadList();
  }

  function openBatchImport(show) {
    batchImportOpen = Boolean(show);
    const card = document.getElementById('admBatchImportCard');
    if (card) card.classList.toggle('hidden', !batchImportOpen);
    if (batchImportOpen) {
      playerEditorOpen = false;
      const ed = document.getElementById('admPlayerEditorCard');
      if (ed) ed.classList.add('hidden');
      document.getElementById('admBatchTextarea').focus();
      updateBatchPreview();
    }
  }

  function updateBatchPreview() {
    const ta = document.getElementById('admBatchTextarea');
    const prev = document.getElementById('admBatchPreview');
    const saveBtn = document.getElementById('admBatchSaveBtn');
    const parsed = parseWhatsAppList(ta.value);
    const existingSet = new Set((adminState && adminState.squad || []).map((p) => normName(p.name)));

    batchParsedPlayers = parsed.map((p) => ({
      name: p.name,
      pos: p.pos,
      exists: existingSet.has(normName(p.name))
    }));

    const newOnes = batchParsedPlayers.filter((p) => !p.exists);
    if (!batchParsedPlayers.length) {
      prev.classList.add('hidden');
      prev.innerHTML = '';
      saveBtn.disabled = true;
      saveBtn.textContent = 'Cadastrar Novos Jogadores';
      return;
    }

    prev.classList.remove('hidden');
    prev.innerHTML = `
      <div class="adm-batch-summary">
        <strong>${newOnes.length} novo(s)</strong> · ${batchParsedPlayers.length - newOnes.length} já no elenco
      </div>
      <div class="adm-chips">
        ${batchParsedPlayers.map((p) => `
          <span class="adm-chip ${p.exists ? 'is-muted' : 'is-new'}">
            ${p.exists ? '✓ ' : '+ '}${esc(p.name)}${p.pos ? ` (${p.pos})` : ''}
          </span>
        `).join('')}
      </div>
    `;
    saveBtn.disabled = newOnes.length === 0;
    saveBtn.textContent = newOnes.length
      ? `Cadastrar ${newOnes.length} Novo${newOnes.length === 1 ? '' : 's'} Jogador${newOnes.length === 1 ? '' : 'es'}`
      : 'Todos já estão no elenco';
  }

  function loadPlayerForm(p, shouldOpen) {
    selectedPlayerName = p ? p.name : '';
    pendingPlayerPhoto = '';
    clearPlayerPhoto = false;
    document.getElementById('admPlayerPhotoFile').value = '';
    document.getElementById('admPlayerFormTitle').textContent = p ? `Editando: ${p.name}` : 'Cadastrar Novo Jogador';
    document.getElementById('admPName').value = p ? p.name : '';
    document.getElementById('admPPos').value = p ? (p.pos || '') : '';
    document.getElementById('admPGames').value = (p && p.games !== null && p.games !== undefined) ? p.games : '';
    document.getElementById('admPGoals').value = p ? p.goals : '';
    document.getElementById('admPAssists').value = (p && p.assists !== null && p.assists !== undefined) ? p.assists : '';
    document.getElementById('admPOvr').value = (p && p.ovr !== null && p.ovr !== undefined) ? p.ovr : '';
    document.getElementById('admDeletePlayerBtn').classList.toggle('hidden', !p);
    document.getElementById('admClearPhotoBtn').classList.toggle('hidden', !(p && p.photo));
    const prev = document.getElementById('admPlayerPhotoPrev');
    prev.innerHTML = p && p.photo ? `<img src="${esc(p.photo)}" alt="" />` : getInitials(p ? p.name : 'CV');
    document.getElementById('admPlayerPhotoNote').textContent = p && p.photo ? 'Foto atual carregada.' : 'Sobe direto pro Google Drive (Fotos_Elenco).';
    if (shouldOpen) openPlayerEditor(true);
    else renderSquadList();
  }

  function setCardFormOpen(show) {
    cardFormOpen = Boolean(show);
    const wrap = document.getElementById('admCardCreatorWrap');
    const btn = document.getElementById('admToggleCardFormBtn');
    if (wrap) wrap.classList.toggle('hidden', !cardFormOpen);
    if (btn) btn.textContent = cardFormOpen ? 'Fechar' : '+ Nova Carta';
    if (cardFormOpen) updateCardLivePreview();
  }

  function setRachaoFormOpen(show) {
    rachaoFormOpen = Boolean(show);
    const form = document.getElementById('admRachaoForm');
    const btn = document.getElementById('admToggleRachaoFormBtn');
    if (form) form.classList.toggle('hidden', !rachaoFormOpen);
    if (btn) btn.textContent = rachaoFormOpen ? 'Fechar' : '+ Novo Rachão';
    if (rachaoFormOpen) syncRachaoPenaltyUi();
  }

  function syncRachaoPenaltyUi() {
    const wrap = document.getElementById('admRPenWrap');
    const check = document.getElementById('admRHasPenCheck');
    const inputs = document.getElementById('admRPenInputs');
    if (!wrap || !check || !inputs) return;
    const isTie = rachaoScoreA === rachaoScoreB;
    wrap.classList.toggle('hidden', !isTie);
    if (!isTie) {
      rachaoHasPen = false;
      rachaoPenA = '';
      rachaoPenB = '';
      check.checked = false;
      inputs.classList.add('hidden');
      const inA = document.getElementById('admRPenA');
      const inB = document.getElementById('admRPenB');
      if (inA) inA.value = '';
      if (inB) inB.value = '';
    } else {
      inputs.classList.toggle('hidden', !rachaoHasPen);
    }
  }

  function updateCardLivePreview() {
    if (!adminState) return;
    const pName = document.getElementById('admCPlayer').value;
    const rarity = document.getElementById('admCRarity').value || 'motm';
    const ovr = document.getElementById('admCOvr').value || '88';
    const title = document.getElementById('admCTitle').value.trim();
    const sub = document.getElementById('admCSub').value.trim();
    const meta = RARITY_META[rarity] || RARITY_META.motm;
    const player = (adminState.squad || []).find((p) => p.name === pName) || { name: pName || 'JOGADOR', pos: 'CV', goals: 0, games: null, assists: null, photo: '' };
    const totalG = (adminState.kpis && adminState.kpis.gp) || 0;
    const pct = totalG ? ((player.goals / totalG) * 100).toFixed(1).replace('.', ',') + '%' : '0%';

    const cardEl = document.getElementById('admLiveFutCard');
    cardEl.setAttribute('data-rarity', rarity);
    document.getElementById('admPrevFrame').src = meta.frame;
    document.getElementById('admPrevOvr').textContent = ovr;
    document.getElementById('admPrevPos').textContent = (player.pos || 'CV').toUpperCase();
    document.getElementById('admPrevPill').textContent = meta.pill;
    document.getElementById('admPrevName').textContent = (player.name || 'JOGADOR').toUpperCase();
    document.getElementById('admPrevSub').textContent = sub || title || `${meta.label} • ${adminState.season}`;
    document.getElementById('admPrevG').textContent = String(player.goals ?? 0);
    document.getElementById('admPrevJ').textContent = player.games ?? '—';
    document.getElementById('admPrevA').textContent = player.assists ?? '—';
    document.getElementById('admPrevPct').textContent = pct;

    const photoSrc = pendingCardPhoto || player.photo || '';
    const img = document.getElementById('admPrevPhoto');
    const ph = document.getElementById('admPrevPlaceholder');
    if (photoSrc) {
      img.src = photoSrc;
      img.classList.remove('hidden');
      ph.classList.add('hidden');
    } else {
      img.src = '';
      img.classList.add('hidden');
      ph.classList.remove('hidden');
      document.getElementById('admPrevInitials').textContent = getInitials(player.name);
    }
  }

  function renderSpecialCardsList() {
    const box = document.getElementById('admSpecialCardsList');
    const cards = adminState.specialCards || [];
    if (!cards.length) {
      box.innerHTML = `<div class="adm-empty">Nenhuma carta especial publicada nesta temporada. Toque em <strong>+ Nova Carta</strong> para criar.</div>`;
      return;
    }
    box.innerHTML = cards.slice().reverse().map((c) => {
      const m = RARITY_META[c.rarity] || RARITY_META.motm;
      return `
        <div class="adm-row-item">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <div class="adm-avatar-sm">${c.photo ? `<img src="${esc(c.photo)}" alt="" />` : m.icon}</div>
            <div style="min-width:0;">
              <div class="adm-player-name">${esc(c.player)} <span class="adm-ovr-tag">OVR ${c.ovr || '—'}</span></div>
              <div class="adm-player-meta">${m.icon} ${m.label}${c.title ? ' · ' + esc(c.title) : ''}${c.matchId ? ' · Jogo #' + c.matchId : ''}</div>
            </div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm adm-danger-text" data-del-scard="${esc(c.id)}">Excluir</button>
        </div>
      `;
    }).join('');

    box.querySelectorAll('[data-del-scard]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remover esta carta especial?')) return;
        btn.disabled = true;
        try {
          const next = await apiCall('deleteSpecialCard', { season: adminState.season, cardId: btn.dataset.delScard });
          renderDashboard(next);
          toast('Carta especial removida.');
          syncPublicAfterMutation();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  function renderRachaoChips() {
    const box = document.getElementById('admRScorerChips');
    box.innerHTML = rachaoScorers.map((s, idx) => `
      <span class="adm-chip">${esc(s.name)} (+${s.goals}) <button type="button" data-rm-rs="${idx}">×</button></span>
    `).join('');
    box.querySelectorAll('[data-rm-rs]').forEach((b) => {
      b.addEventListener('click', () => {
        rachaoScorers.splice(Number(b.dataset.rmRs), 1);
        renderRachaoChips();
      });
    });
  }

  function renderRachoesList() {
    const box = document.getElementById('admRachoesList');
    const r = adminState.rachoes;
    if (!r || !r.matches || !r.matches.length) {
      box.innerHTML = `<div class="adm-empty">Nenhum rachão registrado nesta temporada. Toque em <strong>+ Novo Rachão</strong> para lançar.</div>`;
      return;
    }
    box.innerHTML = r.matches.slice().reverse().map((m) => {
      const penTxt = m.pen ? ` <span class="more-pen-txt">(pên. ${m.pen.a}×${m.pen.b})</span>` : '';
      return `
        <div class="adm-row-item">
          <div style="min-width:0;">
            <div class="adm-player-meta">${esc(m.label)}</div>
            <div class="adm-player-name">${esc(m.teamA)} <span style="color:var(--cv-lime)">${m.scoreA} × ${m.scoreB}</span> ${esc(m.teamB)}${penTxt}</div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm adm-danger-text" data-del-rachao="${esc(m.id)}">Excluir</button>
        </div>
      `;
    }).join('');

    box.querySelectorAll('[data-del-rachao]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Excluir este rachão?')) return;
        btn.disabled = true;
        try {
          const next = await apiCall('deleteRachao', { season: adminState.season, rachaoId: btn.dataset.delRachao });
          renderDashboard(next);
          toast('Rachão removido.');
          syncPublicAfterMutation();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  async function attemptLogin(pin, persist, seasonOverride) {
    const btn = document.getElementById('admLoginSubmitBtn');
    const errEl = document.getElementById('admLoginErr');
    errEl.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Validando no servidor...';
    try {
      const activeYr = seasonOverride || (window.CVApp && window.CVApp.getActiveSeason() !== 'ALL' ? window.CVApp.getActiveSeason() : 2026);
      const data = await apiCall('adminLogin', { season: activeYr }, pin);
      currentPin = pin;
      storePin(pin, persist);
      renderDashboard(data);
    } catch (err) {
      errEl.textContent = err.message || 'PIN inválido ou falha de conexão.';
      errEl.classList.remove('hidden');
      clearStoredPin();
      currentPin = '';
    } finally {
      btn.disabled = false;
      btn.textContent = '🔓 Desbloquear Painel';
    }
  }

  // ==================== EVENTS ====================
  function bindEvents() {
    document.getElementById('admCloseLoginBtn').addEventListener('click', closeAdmin);
    document.getElementById('admCloseBtn').addEventListener('click', closeAdmin);

    document.getElementById('admLoginForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const pin = document.getElementById('admPinInput').value.trim();
      const persist = document.getElementById('admPersistPin').checked;
      if (pin) attemptLogin(pin, persist);
    });

    document.getElementById('admLogoutBtn').addEventListener('click', () => {
      clearStoredPin();
      currentPin = '';
      adminState = null;
      document.getElementById('admPinInput').value = '';
      document.getElementById('admDashView').classList.add('hidden');
      document.getElementById('admLoginView').classList.remove('hidden');
      toast('Sessão ADM encerrada.');
    });

    document.getElementById('admRefreshBtn').addEventListener('click', async () => {
      try {
        const data = await apiCall('adminLogin', { season: adminState ? adminState.season : 2026 });
        renderDashboard(data);
        toast('Painel sincronizado!');
      } catch (err) {
        toast(err.message, true);
      }
    });

    document.getElementById('admConfigBtn').addEventListener('click', () => {
      if (activeAdminTab === 'config') switchAdminTab(prevTabBeforeConfig || 'live');
      else switchAdminTab('config');
    });

    document.getElementById('admBackFromConfigBtn').addEventListener('click', () => {
      switchAdminTab(prevTabBeforeConfig || 'live');
    });

    document.getElementById('admSeasonSelect').addEventListener('change', async (e) => {
      try {
        const data = await apiCall('adminLogin', { season: Number(e.target.value) });
        renderDashboard(data);
        toast(`Temporada ${e.target.value} carregada no ADM.`);
      } catch (err) {
        toast(err.message, true);
      }
    });

    // Main 4 tabs + sub-tabs
    document.querySelectorAll('[data-adm-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchAdminTab(btn.dataset.admTab));
    });
    document.querySelectorAll('[data-games-sub]').forEach((btn) => {
      btn.addEventListener('click', () => switchGamesSub(btn.dataset.gamesSub));
    });
    document.querySelectorAll('[data-players-sub]').forEach((btn) => {
      btn.addEventListener('click', () => switchPlayersSub(btn.dataset.playersSub));
    });
    document.querySelectorAll('[data-notices-sub]').forEach((btn) => {
      btn.addEventListener('click', () => switchNoticesSub(btn.dataset.noticesSub));
    });

    // Elenco events
    document.getElementById('admSquadSearch').addEventListener('input', renderSquadList);
    document.getElementById('admNewPlayerBtn').addEventListener('click', () => loadPlayerForm(null, true));
    document.getElementById('admClosePlayerEditorBtn').addEventListener('click', () => openPlayerEditor(false));
    document.getElementById('admCancelPlayerBtn').addEventListener('click', () => openPlayerEditor(false));

    // Batch WhatsApp list importer
    document.getElementById('admOpenBatchBtn').addEventListener('click', () => openBatchImport(!batchImportOpen));
    document.getElementById('admCloseBatchBtn').addEventListener('click', () => openBatchImport(false));
    document.getElementById('admBatchCancelBtn').addEventListener('click', () => openBatchImport(false));
    document.getElementById('admBatchTextarea').addEventListener('input', updateBatchPreview);
    document.getElementById('admBatchSaveBtn').addEventListener('click', async () => {
      const toAdd = batchParsedPlayers.filter((p) => !p.exists);
      if (!toAdd.length) return;
      const btn = document.getElementById('admBatchSaveBtn');
      btn.disabled = true;
      btn.textContent = `Cadastrando ${toAdd.length} jogador(es)...`;
      try {
        let next;
        try {
          next = await apiCall('savePlayersBatch', {
            season: adminState.season,
            players: toAdd.map((p) => ({ name: p.name, pos: p.pos }))
          });
        } catch (batchErr) {
          // Fallback caso o Code.gs ainda não tenha sido atualizado para savePlayersBatch
          for (let i = 0; i < toAdd.length; i++) {
            next = await apiCall('savePlayer', {
              season: adminState.season,
              name: toAdd[i].name,
              pos: toAdd[i].pos || '',
              games: '',
              goals: 0,
              assists: '',
              ovr: ''
            });
          }
        }
        document.getElementById('admBatchTextarea').value = '';
        openBatchImport(false);
        if (next) renderDashboard(next);
        toast((next && next.message) || `${toAdd.length} jogadores cadastrados!`);
        syncPublicAfterMutation();
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false;
        updateBatchPreview();
      }
    });

    document.getElementById('admPlayerPhotoFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        pendingPlayerPhoto = await resizeImageToJpeg(f, 640);
        clearPlayerPhoto = false;
        document.getElementById('admPlayerPhotoPrev').innerHTML = `<img src="${pendingPlayerPhoto}" alt="" />`;
        document.getElementById('admPlayerPhotoNote').textContent = 'Foto pronta para envio ao Drive!';
        document.getElementById('admClearPhotoBtn').classList.remove('hidden');
      } catch (err) {
        toast('Erro ao processar foto.', true);
      }
    });

    document.getElementById('admClearPhotoBtn').addEventListener('click', () => {
      pendingPlayerPhoto = '';
      clearPlayerPhoto = true;
      document.getElementById('admPlayerPhotoFile').value = '';
      document.getElementById('admPlayerPhotoPrev').textContent = getInitials(document.getElementById('admPName').value || 'CV');
      document.getElementById('admPlayerPhotoNote').textContent = 'Foto será removida ao salvar.';
      document.getElementById('admClearPhotoBtn').classList.add('hidden');
    });

    document.getElementById('admPlayerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('admSavePlayerBtn');
      btn.disabled = true;
      btn.textContent = pendingPlayerPhoto ? 'Enviando foto e salvando...' : 'Salvando...';
      try {
        const name = document.getElementById('admPName').value.trim();
        const next = await apiCall('savePlayer', {
          season: adminState.season,
          name,
          pos: document.getElementById('admPPos').value,
          games: document.getElementById('admPGames').value,
          goals: document.getElementById('admPGoals').value,
          assists: document.getElementById('admPAssists').value,
          ovr: document.getElementById('admPOvr').value,
          photoBase64: pendingPlayerPhoto,
          clearPhoto: clearPlayerPhoto
        });
        pendingPlayerPhoto = '';
        clearPlayerPhoto = false;
        openPlayerEditor(false);
        renderDashboard(next);
        toast(next.message || 'Jogador salvo!');
        syncPublicAfterMutation();
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Salvar Jogador';
      }
    });

    document.getElementById('admDeletePlayerBtn').addEventListener('click', async () => {
      const name = document.getElementById('admPName').value.trim();
      if (!name || !confirm(`Excluir "${name}" do elenco de ${adminState.season}?`)) return;
      try {
        const next = await apiCall('deletePlayer', { season: adminState.season, name });
        openPlayerEditor(false);
        renderDashboard(next);
        toast(`Jogador "${name}" excluído.`);
        syncPublicAfterMutation();
      } catch (err) {
        toast(err.message, true);
      }
    });

    // Special Card toggle + Live Preview + Submit
    document.getElementById('admToggleCardFormBtn').addEventListener('click', () => setCardFormOpen(!cardFormOpen));
    document.getElementById('admCancelCardBtn').addEventListener('click', () => setCardFormOpen(false));

    ['admCPlayer', 'admCRarity', 'admCOvr', 'admCTitle', 'admCSub'].forEach((id) => {
      const el = document.getElementById(id);
      el.addEventListener('input', updateCardLivePreview);
      el.addEventListener('change', updateCardLivePreview);
    });

    document.getElementById('admCPhotoFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        pendingCardPhoto = await resizeImageToJpeg(f, 720);
        document.getElementById('admCPhotoNote').textContent = 'Foto do fotógrafo carregada no preview!';
        updateCardLivePreview();
      } catch (err) {
        toast('Erro ao processar foto.', true);
      }
    });

    document.getElementById('admCardForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('admSaveCardBtn');
      btn.disabled = true;
      btn.textContent = 'Publicando carta...';
      try {
        const next = await apiCall('saveSpecialCard', {
          season: adminState.season,
          player: document.getElementById('admCPlayer').value,
          rarity: document.getElementById('admCRarity').value,
          ovr: document.getElementById('admCOvr').value,
          matchId: document.getElementById('admCMatch').value,
          title: document.getElementById('admCTitle').value.trim(),
          subtitle: document.getElementById('admCSub').value.trim(),
          photoBase64: pendingCardPhoto
        });
        pendingCardPhoto = '';
        document.getElementById('admCPhotoFile').value = '';
        document.getElementById('admCPhotoNote').textContent = 'Opcional (usa a foto do elenco se vazia).';
        document.getElementById('admCTitle').value = '';
        document.getElementById('admCSub').value = '';
        document.getElementById('admCMatch').value = '';
        setCardFormOpen(false);
        renderDashboard(next);
        toast(next.message || 'Carta publicada!');
        syncPublicAfterMutation();
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = '✨ Publicar Carta';
      }
    });

    // Rachões toggle + score + automatic penalties on tie + submit
    document.getElementById('admToggleRachaoFormBtn').addEventListener('click', () => setRachaoFormOpen(!rachaoFormOpen));
    document.getElementById('admCancelRachaoBtn').addEventListener('click', () => setRachaoFormOpen(false));

    document.querySelectorAll('[data-rstep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = Number(btn.dataset.delta);
        if (btn.dataset.rstep === 'a') {
          rachaoScoreA = Math.max(0, rachaoScoreA + d);
          document.getElementById('admRScoreA').textContent = rachaoScoreA;
        } else {
          rachaoScoreB = Math.max(0, rachaoScoreB + d);
          document.getElementById('admRScoreB').textContent = rachaoScoreB;
        }
        syncRachaoPenaltyUi();
      });
    });

    document.getElementById('admRHasPenCheck').addEventListener('change', (e) => {
      rachaoHasPen = e.target.checked;
      if (!rachaoHasPen) {
        rachaoPenA = '';
        rachaoPenB = '';
        document.getElementById('admRPenA').value = '';
        document.getElementById('admRPenB').value = '';
      }
      syncRachaoPenaltyUi();
    });

    document.getElementById('admRPenA').addEventListener('input', (e) => { rachaoPenA = e.target.value; });
    document.getElementById('admRPenB').addEventListener('input', (e) => { rachaoPenB = e.target.value; });

    document.getElementById('admRAddScorerBtn').addEventListener('click', () => {
      const name = document.getElementById('admRScorerSel').value;
      const qty = Number(document.getElementById('admRScorerQty').value || 1);
      if (!name || qty <= 0) return;
      const ex = rachaoScorers.find((s) => s.name === name);
      if (ex) ex.goals += qty;
      else rachaoScorers.push({ name, goals: qty });
      document.getElementById('admRScorerSel').value = '';
      document.getElementById('admRScorerQty').value = '1';
      renderRachaoChips();
    });

    document.getElementById('admRachaoForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('admSaveRachaoBtn');
      btn.disabled = true;
      btn.textContent = 'Salvando Rachão...';
      try {
        const usePen = rachaoScoreA === rachaoScoreB && rachaoHasPen && rachaoPenA !== '' && rachaoPenB !== '';
        const next = await apiCall('saveRachao', {
          season: adminState.season,
          label: document.getElementById('admRLabel').value.trim(),
          teamA: 'Preto',
          teamB: 'Branco',
          scoreA: rachaoScoreA,
          scoreB: rachaoScoreB,
          penA: usePen ? Number(rachaoPenA) : '',
          penB: usePen ? Number(rachaoPenB) : '',
          scorers: rachaoScorers
        });
        rachaoScoreA = 0; rachaoScoreB = 0; rachaoScorers = [];
        rachaoHasPen = false; rachaoPenA = ''; rachaoPenB = '';
        document.getElementById('admRScoreA').textContent = '0';
        document.getElementById('admRScoreB').textContent = '0';
        document.getElementById('admRLabel').value = '';
        document.getElementById('admRHasPenCheck').checked = false;
        document.getElementById('admRPenA').value = '';
        document.getElementById('admRPenB').value = '';
        syncRachaoPenaltyUi();
        renderRachaoChips();
        setRachaoFormOpen(false);
        renderDashboard(next);
        toast(next.message || 'Rachão salvo!');
        syncPublicAfterMutation();
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Salvar Rachão';
      }
    });
  }

  function openAdmin() {
    ensureMounted();
    isOpen = true;
    document.getElementById('adminOverlay').classList.remove('hidden');
    document.body.classList.add('overlay-lock');
    const saved = getStoredPin();
    if (saved && !adminState) {
      attemptLogin(saved, Boolean(localStorage.getItem(LOCAL_PIN_KEY)));
    } else if (!adminState) {
      document.getElementById('admLoginView').classList.remove('hidden');
      document.getElementById('admDashView').classList.add('hidden');
      setTimeout(() => document.getElementById('admPinInput').focus(), 100);
    }
  }

  function closeAdmin() {
    if (!isOpen) return;
    isOpen = false;
    document.getElementById('adminOverlay').classList.add('hidden');
    document.body.classList.remove('overlay-lock');
  }

  document.addEventListener('DOMContentLoaded', () => {
    const lockBtn = document.getElementById('openAdminBtn');
    if (lockBtn) lockBtn.addEventListener('click', openAdmin);
  });

  window.CVAdmin = { open: openAdmin, close: closeAdmin };
})();
