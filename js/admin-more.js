/**
 * CÓDIGO VERDE — Módulos do Painel ADM (v4.2)
 * Monta cada módulo diretamente em seu slot nas 4 abas + ⚙️ Config:
 *  - Jogos: Histórico & Súmulas (`matches`), Torneios (`tournaments`), Wrappeds (`wrappeds`)
 *  - Jogadores: Apuração CV Awards (`awards`)
 *  - Recados: Agenda (`agenda`), Artes & Avisos (`artes`)
 *  - Topo ⚙️: Configurações & PIN (`config`)
 */
(function () {
  let slots = {};
  let ctx = null;

  // Matches state
  let matchSearch = '';
  let matchComp = 'ALL';
  let matchRes = 'ALL';
  let expandedMatchId = null;
  let editingMatchId = null;
  let editDraft = null;

  // Toggleable form states (lista primeiro, formulário sob demanda)
  let agendaFormOpen = false;
  let arteFormOpen = false;
  let tournFormOpen = false;
  let wrappedFormOpen = false;
  let pendingArteBase64 = '';

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function normName(str) {
    return String(str || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function getMatchResult(m) {
    if (m.gf > m.ga) return 'V';
    if (m.gf === m.ga) return 'E';
    return 'D';
  }

  function render() {
    const state = ctx && ctx.getState ? ctx.getState() : null;
    if (!state) return;

    if (slots.matches) renderMatchesSlot(state);
    if (slots.tournaments) renderTournamentsSlot(state);
    if (slots.wrappeds) renderWrappedsSlot(state);
    if (slots.awards) renderAwardsSlot(state);
    if (slots.agenda) renderAgendaSlot(state);
    if (slots.artes) renderArtesSlot(state);
    if (slots.config) renderConfigSlot(state);
  }

  // ==================== 1. HISTÓRICO DE SÚMULAS & EDIÇÃO ====================
  function renderMatchesSlot(state) {
    const el = slots.matches;
    const allMatches = state.matches || [];
    const comps = Array.from(new Set(allMatches.map((m) => m.comp).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'));

    const filtered = allMatches.filter((m) => {
      if (matchComp !== 'ALL' && m.comp !== matchComp) return false;
      if (matchRes !== 'ALL' && getMatchResult(m) !== matchRes) return false;
      if (matchSearch && !m.opp.toLowerCase().includes(matchSearch.toLowerCase()) && !String(m.id).includes(matchSearch)) return false;
      return true;
    });

    el.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">📋 Histórico de Jogos &amp; Súmulas</h3>
            <p class="section-subtitle">${filtered.length} de ${allMatches.length} partidas em ${state.season}</p>
          </div>
        </div>

        <div class="more-filter-row">
          <input id="moreMatchSearch" type="search" class="field-input" placeholder="Buscar adversário ou #..." value="${esc(matchSearch)}" />
          <select id="moreMatchComp" class="field-select">
            <option value="ALL">Todos os torneios</option>
            ${comps.map((c) => `<option value="${esc(c)}" ${matchComp === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
        </div>

        <div class="more-res-pills">
          ${[['ALL', 'Todos'], ['V', 'Vitórias'], ['E', 'Empates'], ['D', 'Derrotas']].map(([k, lbl]) => `
            <button type="button" class="more-res-pill ${matchRes === k ? 'active' : ''}" data-more-res="${k}">${lbl}</button>
          `).join('')}
        </div>

        <div class="more-matches-list">
          ${!filtered.length ? `<div class="adm-empty">Nenhuma partida encontrada com estes filtros.</div>` : filtered.map((m) => {
            const res = getMatchResult(m);
            const hasSum = Boolean(m.summary && ((m.summary.attendance && m.summary.attendance.length) || (m.summary.scorers && m.summary.scorers.length) || (m.summary.events && m.summary.events.length)));
            const isExp = expandedMatchId === m.id;
            const isEdit = editingMatchId === m.id;
            const penStr = m.pen ? ` (pên. ${m.pen.cv}×${m.pen.opp})` : '';

            return `
              <div class="more-match-card res-${res.toLowerCase()}">
                <div class="more-match-top">
                  <div style="min-width:0;flex:1;">
                    <div class="more-match-meta">
                      <span class="more-res-dot ${res.toLowerCase()}">${res}</span>
                      <span class="tabular-nums">#${String(m.id).padStart(2, '0')}</span>
                      <span>• ${esc(m.comp)}</span>
                      ${hasSum ? `<span class="more-sum-tag">📋 Súmula</span>` : ''}
                    </div>
                    <div class="more-match-score tabular-nums">
                      CV <strong style="color:var(--cv-lime)">${m.gf} × ${m.ga}</strong> ${esc(m.opp)}<span class="more-pen-txt">${penStr}</span>
                    </div>
                  </div>
                  <div class="more-match-actions">
                    ${hasSum ? `<button type="button" class="adm-qbtn" data-toggle-sum="${m.id}" title="Ver súmula">${isExp ? 'Fechar' : 'Súmula'}</button>` : ''}
                    <button type="button" class="adm-qbtn" data-edit-match="${m.id}" title="Editar jogo" aria-label="Editar jogo #${m.id} contra ${esc(m.opp)}">✏️</button>
                    <button type="button" class="adm-qbtn more-del-btn" data-del-match="${m.id}" data-has-sum="${hasSum ? '1' : '0'}" title="Excluir jogo" aria-label="Excluir jogo #${m.id} contra ${esc(m.opp)}">🗑️</button>
                  </div>
                </div>

                ${isExp && hasSum ? renderSummaryDetailHtml(m.summary) : ''}
                ${isEdit ? renderEditMatchFormHtml(m, state) : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    bindMatchesEvents(el, state);
  }

  function renderSummaryDetailHtml(sum) {
    const att = sum.attendance || [];
    const sc = sum.scorers || [];
    const as = sum.assists || [];
    const evs = sum.events || [];
    return `
      <div class="more-sum-box">
        ${sc.length ? `<div><strong>⚽ Gols:</strong> ${sc.map((s) => `${esc(s.name)}${s.goals > 1 ? ` (${s.goals}x)` : ''}`).join(', ')}</div>` : ''}
        ${as.length ? `<div><strong>👟 Assistências:</strong> ${as.map((a) => `${esc(a.name)}${(a.assists || a.qty) > 1 ? ` (${a.assists || a.qty}x)` : ''}`).join(', ')}</div>` : ''}
        ${sum.mvp ? `<div><strong>⚡ MVP:</strong> ${esc(sum.mvp)}</div>` : ''}
        ${att.length ? `<div><strong>👥 Presença (${att.length}):</strong> ${esc(att.join(', '))}</div>` : ''}
        ${evs.length ? `<div class="more-sum-evs">${evs.map((e) => `${e.minute}' ${e.type === 'goal_cv' ? '⚽ ' + esc(e.player) : e.type === 'goal_adv' ? (e.ownGoal ? '🔄 Contra' : '🥅 Adv') : esc(e.player || e.type)}`).join(' · ')}</div>` : ''}
      </div>
    `;
  }

  function initEditDraft(m) {
    const s = (m && m.summary) ? m.summary : {};
    editDraft = {
      matchId: m.id,
      scorers: Array.isArray(s.scorers) ? s.scorers.map((x) => ({ name: String(x.name || '').trim(), goals: Number(x.goals || 0) })).filter((x) => x.name && x.goals > 0) : [],
      assists: Array.isArray(s.assists) ? s.assists.map((x) => ({ name: String(x.name || '').trim(), assists: Number(x.assists || x.qty || 0) })).filter((x) => x.name && x.assists > 0) : [],
      attendance: Array.isArray(s.attendance) ? s.attendance.map((n) => String(n || '').trim()).filter(Boolean) : [],
      events: Array.isArray(s.events) ? s.events.slice() : [],
      mvp: String(s.mvp || '').trim(),
      recalcSquad: true
    };
  }

  function renderEditMatchFormHtml(m, state) {
    if (!editDraft || editDraft.matchId !== m.id) initEditDraft(m);
    const squad = (state && state.squad) ? state.squad : [];
    const squadNames = squad.map((p) => p.name);
    const attSet = new Set(editDraft.attendance);
    const hasSumData = editDraft.scorers.length || editDraft.assists.length || editDraft.attendance.length || editDraft.mvp;
    const allComps = Array.from(new Set([
      ...(state.tournaments || []).map((t) => t.name),
      ...(state.matches || []).map((x) => x.comp),
      'Amistoso'
    ].filter(Boolean)));

    return `
      <form class="more-edit-form" data-edit-match-form="${m.id}">
        <div class="adm-grid-2">
          <div class="adm-field">
            <label>Adversário</label>
            <input name="opp" type="text" class="field-input" value="${esc(m.opp)}" required />
          </div>
          <div class="adm-field">
            <label>Competição</label>
            <input name="comp" type="text" list="editMatchCompList" class="field-input" value="${esc(m.comp)}" required />
            <datalist id="editMatchCompList">
              ${allComps.map((c) => `<option value="${esc(c)}"></option>`).join('')}
            </datalist>
          </div>
        </div>
        <div class="adm-grid-4">
          <div class="adm-field"><label>Gols CV</label><input name="gf" type="number" min="0" max="99" class="field-input" value="${m.gf}" required /></div>
          <div class="adm-field"><label>Gols Adv</label><input name="ga" type="number" min="0" max="99" class="field-input" value="${m.ga}" required /></div>
          <div class="adm-field"><label>Pên. CV</label><input name="penCv" type="number" min="0" max="30" class="field-input" value="${m.pen ? m.pen.cv : ''}" placeholder="—" /></div>
          <div class="adm-field"><label>Pên. Adv</label><input name="penOpp" type="number" min="0" max="30" class="field-input" value="${m.pen ? m.pen.opp : ''}" placeholder="—" /></div>
        </div>

        <details class="more-advanced-details" ${hasSumData ? 'open' : ''}>
          <summary>📋 Súmula da Partida (Gols, Gol Contra, Assistências e Presença)</summary>
          <div class="adm-form" style="margin-top:10px;">
            <div class="adm-field">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                <label style="margin:0;">⚽ Gols do CV</label>
                <button type="button" class="adm-qbtn" data-edit-add-owngoal title="Anotar +1 Gol Contra a favor do CV">🔄 +1 Gol Contra</button>
              </div>
              <div style="display:flex;gap:6px;">
                <select id="editSumScorerSel" class="field-select" style="flex:1;">
                  <option value="">Selecionar jogador...</option>
                  <option value="Gol contra">🔄 Gol contra (a favor do CV)</option>
                  ${squadNames.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}
                </select>
                <input id="editSumScorerQty" type="number" min="1" max="20" value="1" class="field-input" style="width:58px;text-align:center;" />
                <button type="button" class="btn btn-secondary btn-sm" data-edit-add-scorer>+ Gol</button>
              </div>
              <div class="adm-chips">
                ${editDraft.scorers.map((s, idx) => `
                  <span class="adm-chip">${/^gol\s*contra$/i.test(s.name) ? '🔄' : '⚽'} ${esc(s.name)} (${s.goals}x) <button type="button" data-edit-rm-scorer="${idx}" aria-label="Remover ${esc(s.name)}">✕</button></span>
                `).join('')}
              </div>
            </div>

            <div class="adm-field">
              <label>👟 Assistências</label>
              <div style="display:flex;gap:6px;">
                <select id="editSumAssistSel" class="field-select" style="flex:1;">
                  <option value="">Selecionar jogador...</option>
                  ${squadNames.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}
                </select>
                <input id="editSumAssistQty" type="number" min="1" max="20" value="1" class="field-input" style="width:58px;text-align:center;" />
                <button type="button" class="btn btn-secondary btn-sm" data-edit-add-assist>+ Assist.</button>
              </div>
              <div class="adm-chips">
                ${editDraft.assists.map((a, idx) => `
                  <span class="adm-chip">👟 ${esc(a.name)} (${a.assists}x) <button type="button" data-edit-rm-assist="${idx}" aria-label="Remover ${esc(a.name)}">✕</button></span>
                `).join('')}
              </div>
            </div>

            <div class="adm-field">
              <label for="editSumMvp">⚡ MVP (opcional)</label>
              <select id="editSumMvp" class="field-select">
                <option value="">Nenhum</option>
                ${squadNames.map((n) => `<option value="${esc(n)}" ${editDraft.mvp === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
              </select>
            </div>

            <div class="adm-field">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
                <label style="margin:0;">👥 Presença em campo (${editDraft.attendance.length})</label>
                <div style="display:flex;gap:4px;">
                  <button type="button" class="adm-qbtn" data-edit-att-all>✓ Todos</button>
                  <button type="button" class="adm-qbtn" data-edit-att-clear>Limpar</button>
                </div>
              </div>
              <div class="adm-chips">
                ${squadNames.map((n) => `
                  <button type="button" class="adm-qbtn ${attSet.has(n) ? 'is-active' : ''}" data-edit-toggle-att="${esc(n)}">${attSet.has(n) ? '✓ ' : ''}${esc(n)}</button>
                `).join('')}
              </div>
            </div>

            <label class="checkbox-chip">
              <input id="editSumRecalc" type="checkbox" ${editDraft.recalcSquad ? 'checked' : ''} />
              <span>Recalcular gols, assistências e jogos no Elenco automaticamente</span>
            </label>
          </div>
        </details>

        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-ghost btn-sm" data-cancel-edit-match>Cancelar</button>
          <button type="submit" class="btn btn-primary btn-sm">Salvar Alteração</button>
        </div>
      </form>
    `;
  }

  function bindMatchesEvents(el, state) {
    const searchIn = el.querySelector('#moreMatchSearch');
    const compSel = el.querySelector('#moreMatchComp');
    if (searchIn) {
      searchIn.addEventListener('input', () => {
        matchSearch = searchIn.value;
        renderMatchesSlot(state);
        const again = el.querySelector('#moreMatchSearch');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }
    if (compSel) {
      compSel.addEventListener('change', () => { matchComp = compSel.value; renderMatchesSlot(state); });
    }

    el.querySelectorAll('[data-more-res]').forEach((btn) => {
      btn.addEventListener('click', () => { matchRes = btn.dataset.moreRes; renderMatchesSlot(state); });
    });

    el.querySelectorAll('[data-toggle-sum]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.toggleSum);
        expandedMatchId = expandedMatchId === id ? null : id;
        renderMatchesSlot(state);
      });
    });

    el.querySelectorAll('[data-edit-match]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.editMatch);
        if (editingMatchId === id) {
          editingMatchId = null;
          editDraft = null;
        } else {
          editingMatchId = id;
          const matchObj = (state.matches || []).find((x) => x.id === id);
          if (matchObj) initEditDraft(matchObj);
        }
        renderMatchesSlot(state);
      });
    });

    el.querySelectorAll('[data-cancel-edit-match]').forEach((btn) => {
      btn.addEventListener('click', () => { editingMatchId = null; editDraft = null; renderMatchesSlot(state); });
    });

    const addOwnGoalBtn = el.querySelector('[data-edit-add-owngoal]');
    if (addOwnGoalBtn && editDraft) {
      addOwnGoalBtn.addEventListener('click', () => {
        const existing = editDraft.scorers.find((x) => /^gol\s*contra$/i.test(x.name));
        if (existing) existing.goals += 1;
        else editDraft.scorers.push({ name: 'Gol contra', goals: 1 });
        renderMatchesSlot(state);
      });
    }

    const addScorerBtn = el.querySelector('[data-edit-add-scorer]');
    if (addScorerBtn && editDraft) {
      addScorerBtn.addEventListener('click', () => {
        const sel = el.querySelector('#editSumScorerSel');
        const qtyIn = el.querySelector('#editSumScorerQty');
        const name = sel ? sel.value.trim() : '';
        const qty = Math.max(1, Number(qtyIn ? qtyIn.value : 1) || 1);
        if (!name) return;
        const existing = editDraft.scorers.find((x) => x.name === name);
        if (existing) existing.goals += qty;
        else editDraft.scorers.push({ name, goals: qty });
        renderMatchesSlot(state);
      });
    }

    el.querySelectorAll('[data-edit-rm-scorer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!editDraft) return;
        editDraft.scorers.splice(Number(btn.dataset.editRmScorer), 1);
        renderMatchesSlot(state);
      });
    });

    const addAssistBtn = el.querySelector('[data-edit-add-assist]');
    if (addAssistBtn && editDraft) {
      addAssistBtn.addEventListener('click', () => {
        const sel = el.querySelector('#editSumAssistSel');
        const qtyIn = el.querySelector('#editSumAssistQty');
        const name = sel ? sel.value.trim() : '';
        const qty = Math.max(1, Number(qtyIn ? qtyIn.value : 1) || 1);
        if (!name) return;
        const existing = editDraft.assists.find((x) => x.name === name);
        if (existing) existing.assists += qty;
        else editDraft.assists.push({ name, assists: qty });
        renderMatchesSlot(state);
      });
    }

    el.querySelectorAll('[data-edit-rm-assist]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!editDraft) return;
        editDraft.assists.splice(Number(btn.dataset.editRmAssist), 1);
        renderMatchesSlot(state);
      });
    });

    const mvpSel = el.querySelector('#editSumMvp');
    if (mvpSel && editDraft) {
      mvpSel.addEventListener('change', () => { editDraft.mvp = mvpSel.value; });
    }

    const recalcCheck = el.querySelector('#editSumRecalc');
    if (recalcCheck && editDraft) {
      recalcCheck.addEventListener('change', () => { editDraft.recalcSquad = recalcCheck.checked; });
    }

    const attAllBtn = el.querySelector('[data-edit-att-all]');
    if (attAllBtn && editDraft) {
      attAllBtn.addEventListener('click', () => {
        const allNames = (state.squad || []).map((p) => p.name);
        editDraft.attendance = Array.from(new Set([...editDraft.attendance, ...allNames]));
        renderMatchesSlot(state);
      });
    }

    const attClearBtn = el.querySelector('[data-edit-att-clear]');
    if (attClearBtn && editDraft) {
      attClearBtn.addEventListener('click', () => {
        editDraft.attendance = [];
        renderMatchesSlot(state);
      });
    }

    el.querySelectorAll('[data-edit-toggle-att]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!editDraft) return;
        const name = btn.dataset.editToggleAtt;
        const idx = editDraft.attendance.indexOf(name);
        if (idx >= 0) editDraft.attendance.splice(idx, 1);
        else editDraft.attendance.push(name);
        renderMatchesSlot(state);
      });
    });

    el.querySelectorAll('[data-edit-match-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const matchId = Number(form.dataset.editMatchForm);
        const fd = new FormData(form);
        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Salvando...';
        try {
          const payload = {
            season: state.season,
            matchId,
            opp: fd.get('opp'),
            comp: fd.get('comp'),
            gf: fd.get('gf'),
            ga: fd.get('ga'),
            penCv: fd.get('penCv'),
            penOpp: fd.get('penOpp')
          };
          if (editDraft && editDraft.matchId === matchId) {
            payload.summary = {
              attendance: editDraft.attendance.slice(),
              scorers: editDraft.scorers.slice(),
              assists: editDraft.assists.slice(),
              events: editDraft.events.slice(),
              mvp: editDraft.mvp || ''
            };
            payload.recalcSquad = editDraft.recalcSquad !== false;
          }
          const next = await ctx.apiCall('updateMatch', payload);
          editingMatchId = null;
          editDraft = null;
          ctx.onSaved(next);
          ctx.toast(next.message || `Jogo #${matchId} atualizado!`);
        } catch (err) {
          ctx.toast(err.message, true);
          submitBtn.disabled = false;
          submitBtn.textContent = 'Salvar Alteração';
        }
      });
    });

    el.querySelectorAll('[data-del-match]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const matchId = Number(btn.dataset.delMatch);
        const hasSum = btn.dataset.hasSum === '1';
        const msg = hasSum
          ? `Excluir o Jogo #${matchId}?\n\nComo este jogo possui súmula gravada, os jogos (+1J), gols e assistências serão ESTORNADOS automaticamente do Elenco.`
          : `Excluir permanentemente o Jogo #${matchId}?`;
        if (!confirm(msg)) return;
        btn.disabled = true;
        try {
          const next = await ctx.apiCall('deleteMatch', {
            season: state.season,
            matchId,
            reverseStats: hasSum
          });
          ctx.onSaved(next);
          ctx.toast(next.message || `Jogo #${matchId} excluído.`);
        } catch (err) {
          ctx.toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  // ==================== 2. TORNEIOS ====================
  function renderTournamentsSlot(state) {
    const el = slots.tournaments;
    const list = state.tournaments || [];
    el.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">🏆 Torneios (${state.season})</h3>
            <p class="section-subtitle">Cadastre torneios em disputa ou novos torneios que ainda serão disputados.</p>
          </div>
          <button id="moreToggleTournBtn" type="button" class="btn btn-primary btn-sm">${tournFormOpen ? 'Fechar' : '+ Novo Torneio'}</button>
        </div>

        <form id="moreTournForm" class="adm-form adm-collapsible-form ${tournFormOpen ? '' : 'hidden'}">
          <div class="adm-field">
            <label for="tournName">Nome do Torneio (pode ser inédito)</label>
            <input id="tournName" type="text" class="field-input" placeholder="Ex: Copa Verão 2026, Liga da Várzea..." required />
          </div>
          <div class="adm-grid-2">
            <div class="adm-field">
              <label for="tournType">Formato</label>
              <select id="tournType" class="field-select">
                <option value="Copa">Copa / Mata-mata</option>
                <option value="Liga">Liga / Pontos Corridos</option>
                <option value="Festival">Festival</option>
                <option value="Amistoso">Amistoso</option>
              </select>
            </div>
            <div class="adm-field">
              <label for="tournStatus">Status</label>
              <select id="tournStatus" class="field-select">
                <option value="Previsto / A disputar">📅 Previsto / A disputar</option>
                <option value="Em andamento" selected>🟢 Em andamento</option>
                <option value="Finalizado">⚪ Finalizado</option>
                <option value="Campeão 🏆">🏆 Campeão</option>
                <option value="Vice-Campeão 🥈">🥈 Vice-Campeão</option>
              </select>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button id="moreCancelTournBtn" type="button" class="btn btn-ghost btn-sm" style="flex:1;">Cancelar</button>
            <button id="moreSaveTournBtn" type="submit" class="btn btn-primary btn-lg" style="flex:2;">🏆 Salvar Torneio</button>
          </div>
        </form>

        <div style="margin-top:12px;">
          ${!list.length ? `<div class="adm-empty">Nenhum torneio cadastrado ainda em ${state.season}. Toque em <strong>+ Novo Torneio</strong> para incluir.</div>` : `
            <div class="adm-list">
              ${list.map((t) => `
                <div class="adm-row-item">
                  <div style="min-width:0;flex:1;">
                    <div class="adm-player-name">${esc(t.name)}</div>
                    <div class="adm-player-meta">${esc(t.type)} • ${esc(t.status)}</div>
                  </div>
                  <button type="button" class="btn btn-ghost btn-sm adm-danger-text" data-del-tourn="${esc(t.id)}">Excluir</button>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    `;

    el.querySelector('#moreToggleTournBtn').addEventListener('click', () => {
      tournFormOpen = !tournFormOpen;
      renderTournamentsSlot(state);
    });
    el.querySelector('#moreCancelTournBtn').addEventListener('click', () => {
      tournFormOpen = false;
      renderTournamentsSlot(state);
    });

    el.querySelector('#moreTournForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = el.querySelector('#moreSaveTournBtn');
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      try {
        const next = await ctx.apiCall('saveTournament', {
          season: state.season,
          name: el.querySelector('#tournName').value.trim(),
          type: el.querySelector('#tournType').value,
          status: el.querySelector('#tournStatus').value
        });
        tournFormOpen = false;
        ctx.onSaved(next);
        ctx.toast(next.message || 'Torneio salvo!');
      } catch (err) {
        ctx.toast(err.message, true);
        btn.disabled = false;
        btn.textContent = '🏆 Salvar Torneio';
      }
    });

    el.querySelectorAll('[data-del-tourn]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remover este torneio da lista?')) return;
        btn.disabled = true;
        try {
          const next = await ctx.apiCall('deleteTournament', { season: state.season, tournamentId: btn.dataset.delTourn });
          ctx.onSaved(next);
          ctx.toast(next.message || 'Torneio removido.');
        } catch (err) {
          ctx.toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  // ==================== 3. WRAPPEDS ====================
  function renderWrappedsSlot(state) {
    const el = slots.wrappeds;
    const list = state.wrappeds || [];
    const comps = Array.from(new Set([
      ...(state.tournaments || []).map((t) => t.name),
      ...(state.matches || []).map((m) => m.comp)
    ].filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'));

    const maxMatchId = (state.matches || []).reduce((m, x) => Math.max(m, Number(x.id || 0)), 0) || 35;

    el.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">🎬 Edições do Wrapped</h3>
            <p class="section-subtitle">Crie recortes por torneio, semestre ou intervalo de jogos.</p>
          </div>
          <button id="moreToggleWrBtn" type="button" class="btn btn-primary btn-sm">${wrappedFormOpen ? 'Fechar' : '+ Nova Edição'}</button>
        </div>

        <form id="moreWrappedForm" class="adm-form adm-collapsible-form ${wrappedFormOpen ? '' : 'hidden'}">
          <div class="adm-grid-2">
            <div class="adm-field">
              <label for="wrTitle">Título da Edição</label>
              <input id="wrTitle" type="text" class="field-input" placeholder="Ex: 1º Semestre 2026" required />
            </div>
            <div class="adm-field">
              <label for="wrBadge">Etiqueta Curta</label>
              <input id="wrBadge" type="text" class="field-input" placeholder="Ex: 1º SEMESTRE" maxlength="20" />
            </div>
          </div>

          <div class="adm-field">
            <label for="wrScopeType">Recorte dos Números</label>
            <select id="wrScopeType" class="field-select">
              <option value="all">Temporada inteira (${state.season})</option>
              <option value="comp">Torneio específico</option>
              <option value="range">Intervalo de jogos (# início ao # fim)</option>
            </select>
          </div>

          <div id="wrScopeCompWrap" class="adm-field hidden">
            <label for="wrScopeComp">Qual Torneio?</label>
            <select id="wrScopeComp" class="field-select">
              ${comps.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
            </select>
          </div>

          <div id="wrScopeRangeWrap" class="adm-grid-2 hidden">
            <div class="adm-field">
              <label for="wrRangeStart">Do Jogo #</label>
              <input id="wrRangeStart" type="number" min="1" max="${maxMatchId}" value="1" class="field-input" />
            </div>
            <div class="adm-field">
              <label for="wrRangeEnd">Até o Jogo #</label>
              <input id="wrRangeEnd" type="number" min="1" max="${maxMatchId}" value="${maxMatchId}" class="field-input" />
            </div>
          </div>

          <div class="adm-field">
            <label for="wrHighlight">Frase de Destaque / Resenha (opcional)</label>
            <input id="wrHighlight" type="text" class="field-input" placeholder="Ex: Invictos na fase de grupos!" maxlength="120" />
          </div>

          <div style="display:flex;gap:8px;">
            <button id="moreCancelWrBtn" type="button" class="btn btn-ghost btn-sm" style="flex:1;">Cancelar</button>
            <button id="moreSaveWrappedBtn" type="submit" class="btn btn-primary btn-lg" style="flex:2;">🎬 Publicar Wrapped</button>
          </div>
        </form>

        <div style="margin-top:12px;">
          ${!list.length ? `<div class="adm-empty">Nenhuma edição extra publicada em ${state.season}. O site exibe o Wrapped padrão da temporada.</div>` : `
            <div class="adm-list">
              ${list.map((w) => `
                <div class="adm-row-item">
                  <div style="min-width:0;flex:1;">
                    <div class="adm-player-name">${esc(w.title)} <span class="adm-ovr-tag">${esc(w.badge || state.season)}</span></div>
                    <div class="adm-player-meta">Recorte: ${w.scopeType === 'comp' ? 'Torneio ' + esc(w.scopeValue) : w.scopeType === 'range' ? 'Jogos #' + esc(w.scopeValue) : 'Temporada inteira'}</div>
                  </div>
                  <button type="button" class="btn btn-ghost btn-sm adm-danger-text" data-del-wr="${esc(w.id)}">Excluir</button>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    `;

    el.querySelector('#moreToggleWrBtn').addEventListener('click', () => {
      wrappedFormOpen = !wrappedFormOpen;
      renderWrappedsSlot(state);
    });
    el.querySelector('#moreCancelWrBtn').addEventListener('click', () => {
      wrappedFormOpen = false;
      renderWrappedsSlot(state);
    });

    const scopeSel = el.querySelector('#wrScopeType');
    const scopeCompWrap = el.querySelector('#wrScopeCompWrap');
    const scopeRangeWrap = el.querySelector('#wrScopeRangeWrap');
    scopeSel.addEventListener('change', () => {
      const v = scopeSel.value;
      scopeCompWrap.classList.toggle('hidden', v !== 'comp');
      scopeRangeWrap.classList.toggle('hidden', v !== 'range');
    });

    el.querySelector('#moreWrappedForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = el.querySelector('#moreSaveWrappedBtn');
      btn.disabled = true;
      btn.textContent = 'Publicando Wrapped...';
      try {
        const scopeType = scopeSel.value;
        let scopeValue = '';
        if (scopeType === 'comp') scopeValue = el.querySelector('#wrScopeComp').value.trim();
        else if (scopeType === 'range') {
          const a = el.querySelector('#wrRangeStart').value || '1';
          const b = el.querySelector('#wrRangeEnd').value || '99';
          scopeValue = `${a}-${b}`;
        }
        const next = await ctx.apiCall('saveWrapped', {
          season: state.season,
          title: el.querySelector('#wrTitle').value.trim(),
          badge: el.querySelector('#wrBadge').value.trim(),
          scopeType,
          scopeValue,
          highlight: el.querySelector('#wrHighlight').value.trim()
        });
        wrappedFormOpen = false;
        ctx.onSaved(next);
        ctx.toast(next.message || 'Wrapped publicado!');
      } catch (err) {
        ctx.toast(err.message, true);
        btn.disabled = false;
        btn.textContent = '🎬 Publicar Wrapped';
      }
    });

    el.querySelectorAll('[data-del-wr]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remover esta edição do Wrapped?')) return;
        btn.disabled = true;
        try {
          const next = await ctx.apiCall('deleteWrapped', { season: state.season, wrappedId: btn.dataset.delWr });
          ctx.onSaved(next);
          ctx.toast(next.message || 'Wrapped removido.');
        } catch (err) {
          ctx.toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  // ==================== 4. APURAÇÃO CV AWARDS ====================
  function renderAwardsSlot(state) {
    const el = slots.awards;
    const votes = state.votes || [];
    const categories = state.awardsCategories || [];

    const voterCounts = new Map();
    votes.forEach((v) => {
      const k = normName(v.voterName || 'Anônimo');
      voterCounts.set(k, (voterCounts.get(k) || 0) + 1);
    });
    const dupVoters = Array.from(voterCounts.entries()).filter(([, c]) => c > 1);

    const catMap = new Map();
    categories.forEach((c) => catMap.set(c.id, c));
    votes.forEach((v) => {
      Object.keys(v.picks || {}).forEach((cid) => {
        if (!catMap.has(cid)) {
          catMap.set(cid, { id: cid, title: cid, desc: '', lockedWinner: null });
        }
      });
    });

    const tallies = new Map();
    catMap.forEach((_, cid) => tallies.set(cid, new Map()));
    votes.forEach((v) => {
      const picks = v.picks || {};
      Object.keys(picks).forEach((cid) => {
        const pick = String(picks[cid] || '').trim();
        if (!pick) return;
        if (!tallies.has(cid)) tallies.set(cid, new Map());
        const m = tallies.get(cid);
        m.set(pick, (m.get(pick) || 0) + 1);
      });
    });

    el.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">🏅 Apuração CV Awards ${state.season}</h3>
            <p class="section-subtitle">${votes.length} cédulas recebidas • ${voterCounts.size} votantes únicos</p>
          </div>
          ${dupVoters.length ? `<span class="more-dup-badge">⚠️ ${dupVoters.length} duplicado(s)</span>` : `<span class="live-offline-badge">✓ Sem duplicados</span>`}
        </div>

        ${!catMap.size ? `<div class="adm-empty">Nenhuma categoria cadastrada em Awards_Categorias para ${state.season}.</div>` : `
          <div class="more-awards-grid">
            ${Array.from(catMap.values()).map((cat) => {
              const counts = tallies.get(cat.id) || new Map();
              const rows = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
              const totalCatVotes = rows.reduce((acc, [, n]) => acc + n, 0);

              const isTopScorerCat = cat.id === 'chuteira' || /chuteira|artilheir/i.test(cat.title || '');
              const sortedSquad = (state.squad || []).filter((p) => Number(p.goals || 0) > 0).sort((a, b) => Number(b.goals) - Number(a.goals));
              const autoLeader = (() => {
                if (!sortedSquad.length) return '';
                const tg = Number(sortedSquad[0].goals);
                const names = sortedSquad.filter((p) => Number(p.goals) === tg).map((p) => p.name);
                return `${names.join(' & ')} (${tg} ${tg === 1 ? 'gol' : 'gols'})`;
              })();
              const isAutoMode = isTopScorerCat && (String(cat.lockedWinner || '').trim().toUpperCase() === 'AUTO' || /\(\d+\s*gols?\)/i.test(String(cat.lockedWinner || '')));
              const displayWinner = isAutoMode && autoLeader ? `Auto → ${autoLeader}` : cat.lockedWinner;

              return `
                <div class="more-award-card">
                  <div class="more-award-head">
                    <div>
                      <div class="more-award-title">${esc(cat.title)}</div>
                      <div class="adm-player-meta">${totalCatVotes} voto(s) apurado(s)</div>
                    </div>
                    ${displayWinner ? `<span class="more-winner-pill">🏆 ${esc(displayWinner)}</span>` : ''}
                  </div>

                  ${isTopScorerCat && autoLeader ? `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;padding:6px 8px;border-radius:8px;background:rgba(178,217,51,0.08);border:1px solid rgba(178,217,51,0.22);font-size:11.5px;">
                      <span>Artilharia atual: <strong>${esc(autoLeader)}</strong></span>
                      <button type="button" class="adm-qbtn ${String(cat.lockedWinner || '').trim().toUpperCase() === 'AUTO' ? 'is-active' : ''}" data-set-winner="${esc(cat.id)}" data-winner-name="AUTO">
                        ${String(cat.lockedWinner || '').trim().toUpperCase() === 'AUTO' ? '✓ Automático' : '🔄 Usar Automático'}
                      </button>
                    </div>
                  ` : ''}

                  ${!rows.length ? `<div class="adm-player-meta" style="padding:6px 0;">Aguardando votos nesta categoria.</div>` : `
                    <div class="more-bars">
                      ${rows.slice(0, 5).map(([cand, qty], idx) => {
                        const pct = totalCatVotes ? Math.round((qty / totalCatVotes) * 100) : 0;
                        const isWin = cat.lockedWinner && normName(cat.lockedWinner) === normName(cand);
                        return `
                          <div class="more-bar-item">
                            <div class="more-bar-row">
                              <span class="more-bar-name">${idx === 0 ? '🥇 ' : ''}${esc(cand)}</span>
                              <span class="tabular-nums more-bar-val">${qty} (${pct}%)</span>
                              <button type="button" class="adm-qbtn ${isWin ? 'is-active' : ''}" data-set-winner="${esc(cat.id)}" data-winner-name="${esc(cand)}" title="Definir como vencedor oficial">
                                ${isWin ? '✓ Oficial' : 'Definir'}
                              </button>
                            </div>
                            <div class="more-bar-track"><div class="more-bar-fill ${idx === 0 ? 'lead' : ''}" style="width:${pct}%"></div></div>
                          </div>
                        `;
                      }).join('')}
                    </div>
                  `}

                  ${cat.lockedWinner ? `
                    <div style="margin-top:8px;display:flex;justify-content:flex-end;">
                      <button type="button" class="btn btn-ghost btn-sm adm-danger-text" data-set-winner="${esc(cat.id)}" data-winner-name="">Limpar vencedor oficial</button>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>

      <details class="adm-card adm-collapsible-card" ${dupVoters.length ? 'open' : ''}>
        <summary class="adm-collapsible-summary">
          <div>
            <h3 class="section-title" style="font-size:15px;">📄 Cédulas Recebidas (${votes.length})</h3>
            <p class="section-subtitle">${dupVoters.length ? `⚠️ ${dupVoters.length} votante(s) duplicado(s) para revisar` : 'Expandir para auditar ou excluir votos'}</p>
          </div>
          <span class="adm-summary-chevron">▾</span>
        </summary>
        <div style="margin-top:10px;">
          ${!votes.length ? `<div class="adm-empty">Nenhum voto online recebido nesta temporada.</div>` : `
            <div class="adm-list" style="max-height:360px;">
              ${votes.map((v) => {
                const isDup = (voterCounts.get(normName(v.voterName || 'Anônimo')) || 0) > 1;
                return `
                  <div class="adm-row-item ${isDup ? 'more-vote-dup' : ''}">
                    <div style="min-width:0;flex:1;">
                      <div class="adm-player-name">
                        ${esc(v.voterName)}
                        ${isDup ? `<span class="more-dup-badge" style="margin-left:6px;">DUPLICADO</span>` : ''}
                      </div>
                      <div class="adm-player-meta">${esc(v.timestamp)}</div>
                      ${v.resumo ? `<div class="more-vote-resumo">${esc(v.resumo)}</div>` : ''}
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm adm-danger-text" data-del-vote-ts="${esc(v.timestamp)}" data-del-vote-name="${esc(v.voterName)}">Excluir</button>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </details>
    `;

    el.querySelectorAll('[data-set-winner]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const categoryId = btn.dataset.setWinner;
        const winner = btn.dataset.winnerName;
        btn.disabled = true;
        try {
          const next = await ctx.apiCall('setAwardWinner', {
            season: state.season,
            categoryId,
            winner
          });
          ctx.onSaved(next);
          ctx.toast(next.message || (winner ? `Vencedor definido: ${winner}` : 'Vencedor removido.'));
        } catch (err) {
          ctx.toast(err.message, true);
          btn.disabled = false;
        }
      });
    });

    el.querySelectorAll('[data-del-vote-ts]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const timestamp = btn.dataset.delVoteTs;
        const voterName = btn.dataset.delVoteName;
        if (!confirm(`Excluir o voto de "${voterName}"?`)) return;
        btn.disabled = true;
        try {
          const next = await ctx.apiCall('deleteVote', {
            season: state.season,
            timestamp,
            voterName
          });
          ctx.onSaved(next);
          ctx.toast(next.message || 'Voto removido.');
        } catch (err) {
          ctx.toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  // ==================== 5. AGENDA (dentro de 📢 Recados) ====================
  function renderAgendaSlot(state) {
    const el = slots.agenda;
    const items = state.agenda || [];
    const tournNames = Array.from(new Set([
      ...(state.tournaments || []).map((t) => t.name),
      ...(state.matches || []).map((m) => m.comp),
      'Amistoso', 'Copa 1º de Maio', 'Copa Coruja', 'Copa Lima Barreto', 'TTA', 'TPM', 'Pepe Mujica'
    ].filter(Boolean)));

    el.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">📅 Agenda de Jogos &amp; Eventos</h3>
            <p class="section-subtitle">Aparece automaticamente na tela inicial (3 próximos) e na aba Agenda.</p>
          </div>
          <button id="moreToggleAgendaBtn" type="button" class="btn btn-primary btn-sm">${agendaFormOpen ? 'Fechar' : '+ Novo'}</button>
        </div>

        <form id="moreAgendaForm" class="adm-form adm-collapsible-form ${agendaFormOpen ? '' : 'hidden'}">
          <div class="adm-grid-2">
            <div class="adm-field">
              <label for="agDate">Data</label>
              <input id="agDate" type="date" class="field-input" required />
            </div>
            <div class="adm-field">
              <label for="agTime">Horário</label>
              <input id="agTime" type="time" class="field-input" value="09:00" />
            </div>
          </div>

          <div class="adm-grid-2">
            <div class="adm-field">
              <label for="agType">Tipo</label>
              <select id="agType" class="field-select">
                <option value="jogo">⚽ Jogo Oficial</option>
                <option value="rachao">🔥 Rachão Interno</option>
                <option value="evento">🎉 Evento / Confraternização</option>
              </select>
            </div>
            <div class="adm-field">
              <label for="agLoc">Local / Campo</label>
              <input id="agLoc" type="text" class="field-input" placeholder="Ex: CDC Vila Madalena" />
            </div>
          </div>

          <div class="adm-field">
            <label for="agTitle">Adversário ou Título do Evento</label>
            <input id="agTitle" type="text" class="field-input" placeholder="Ex: CV × Ursal ou Confraternização" required />
          </div>

          <details class="more-advanced-details">
            <summary>Mais detalhes (torneio, Google Maps, observações)</summary>
            <div class="adm-form" style="margin-top:10px;">
              <div class="adm-field">
                <label for="agComp">Torneio (opcional)</label>
                <input id="agComp" type="text" list="agCompList" class="field-input" placeholder="Ex: Copa 1º de Maio" />
                <datalist id="agCompList">
                  ${tournNames.map((n) => `<option value="${esc(n)}"></option>`).join('')}
                </datalist>
              </div>
              <div class="adm-field">
                <label for="agMaps">Link Google Maps (opcional)</label>
                <input id="agMaps" type="url" class="field-input" placeholder="https://maps.google.com/..." />
              </div>
              <div class="adm-field">
                <label for="agNotes">Observações (opcional)</label>
                <input id="agNotes" type="text" class="field-input" placeholder="Ex: Uniforme verde • chegar 20 min antes" />
              </div>
            </div>
          </details>

          <div style="display:flex;gap:8px;">
            <button id="moreCancelAgendaBtn" type="button" class="btn btn-ghost btn-sm" style="flex:1;">Cancelar</button>
            <button id="moreSaveAgendaBtn" type="submit" class="btn btn-primary btn-lg" style="flex:2;">📅 Salvar na Agenda</button>
          </div>
        </form>

        <div style="margin-top:12px;">
          ${!items.length ? `<div class="adm-empty">Nenhum compromisso cadastrado em ${state.season}. Toque em <strong>+ Novo</strong> para agendar.</div>` : `
            <div class="adm-list" style="max-height:380px;">
              ${items.map((it) => `
                <div class="adm-row-item">
                  <div style="min-width:0;flex:1;">
                    <div class="adm-player-meta tabular-nums">${esc(it.date)}${it.time ? ' • ' + esc(it.time) : ''}${it.comp ? ' • ' + esc(it.comp) : ''}</div>
                    <div class="adm-player-name">${esc(it.title)}</div>
                    ${it.location ? `<div class="adm-player-meta">📍 ${esc(it.location)}</div>` : ''}
                  </div>
                  <button type="button" class="btn btn-ghost btn-sm adm-danger-text" data-del-ag="${esc(it.id)}">Excluir</button>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    `;

    el.querySelector('#moreToggleAgendaBtn').addEventListener('click', () => {
      agendaFormOpen = !agendaFormOpen;
      renderAgendaSlot(state);
    });
    el.querySelector('#moreCancelAgendaBtn').addEventListener('click', () => {
      agendaFormOpen = false;
      renderAgendaSlot(state);
    });

    el.querySelector('#moreAgendaForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = el.querySelector('#moreSaveAgendaBtn');
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      try {
        const next = await ctx.apiCall('saveAgendaItem', {
          season: state.season,
          date: el.querySelector('#agDate').value,
          time: el.querySelector('#agTime').value.trim(),
          type: el.querySelector('#agType').value,
          title: el.querySelector('#agTitle').value.trim(),
          comp: el.querySelector('#agComp').value.trim(),
          location: el.querySelector('#agLoc').value.trim(),
          mapsUrl: el.querySelector('#agMaps').value.trim(),
          notes: el.querySelector('#agNotes').value.trim()
        });
        agendaFormOpen = false;
        ctx.onSaved(next);
        ctx.toast(next.message || 'Compromisso salvo na Agenda!');
      } catch (err) {
        ctx.toast(err.message, true);
        btn.disabled = false;
        btn.textContent = '📅 Salvar na Agenda';
      }
    });

    el.querySelectorAll('[data-del-ag]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remover este compromisso da Agenda?')) return;
        btn.disabled = true;
        try {
          const next = await ctx.apiCall('deleteAgendaItem', { season: state.season, agendaId: btn.dataset.delAg });
          ctx.onSaved(next);
          ctx.toast(next.message || 'Compromisso removido.');
        } catch (err) {
          ctx.toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  // ==================== 6. ARTES & AVISOS (dentro de 📢 Recados) ====================
  async function resizeArtePreservingAspect(file, maxEdge) {
    const readyBlob = (window.CVImageUtils && window.CVImageUtils.normalizeHeicIfNeeded)
      ? await window.CVImageUtils.normalizeHeicIfNeeded(file)
      : file;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const limit = maxEdge || 1200;
          let w = img.width;
          let h = img.height;
          if (w > limit || h > limit) {
            if (w >= h) { h = Math.round((h * limit) / w); w = limit; }
            else { w = Math.round((w * limit) / h); h = limit; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx2d = canvas.getContext('2d');
          ctx2d.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.9));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(readyBlob);
    });
  }

  function renderArtesSlot(state) {
    const el = slots.artes;
    const list = state.artes || [];
    const catLabels = { confronto: '⚔️ Confronto', tabela: '📊 Tabela', aviso: '📢 Aviso' };

    el.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">🎨 Artes &amp; Avisos (${state.season})</h3>
            <p class="section-subtitle">Confrontos, tabelas ou comunicados com destaque na tela inicial.</p>
          </div>
          <button id="moreToggleArteBtn" type="button" class="btn btn-primary btn-sm">${arteFormOpen ? 'Fechar' : '+ Novo Recado'}</button>
        </div>

        <form id="moreArteForm" class="adm-form adm-collapsible-form ${arteFormOpen ? '' : 'hidden'}">
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              🖼️ Escolher Imagem
              <input id="arteImageFile" type="file" accept="image/*,.heic,.heif" class="hidden" />
            </label>
            <span id="arteUploadNote" style="font-size:11.5px;color:var(--text-muted);">
              ${pendingArteBase64 ? 'Imagem carregada e pronta!' : 'Preserva formato vertical (Stories 9:16, 4:5 ou 1:1).'}
            </span>
          </div>
          <img id="arteUploadPreview" src="${pendingArteBase64 || ''}" alt="Prévia da arte" class="adm-arte-preview ${pendingArteBase64 ? '' : 'hidden'}" />

          <div class="adm-grid-2">
            <div class="adm-field">
              <label for="arteCategory">Categoria</label>
              <select id="arteCategory" class="field-select">
                <option value="confronto">⚔️ Confronto / Próximo Jogo</option>
                <option value="tabela">📊 Tabela / Classificação</option>
                <option value="aviso">📢 Aviso / Comunicado</option>
              </select>
            </div>
            <div class="adm-field">
              <label for="arteTitle">Título Curto</label>
              <input id="arteTitle" type="text" class="field-input" placeholder="Ex: Final Ouro II — CV × Paulista" required />
            </div>
          </div>

          <div class="adm-field">
            <label for="arteCaption">Legenda / Informações (opcional)</label>
            <input id="arteCaption" type="text" class="field-input" placeholder="Ex: Dia 06/12 às 15h • Campo Ipiranguinha" />
          </div>

          <div class="adm-grid-2">
            <label class="checkbox-chip" style="align-self:end;">
              <input id="arteFeatured" type="checkbox" checked />
              <span>★ Destacar na Home</span>
            </label>
            <div class="adm-field">
              <label for="arteExpiresAt">Exibir na Home até (opcional)</label>
              <input id="arteExpiresAt" type="date" class="field-input" />
            </div>
          </div>

          <details class="more-advanced-details">
            <summary>Ou informar link direto da imagem (opcional)</summary>
            <div class="adm-form" style="margin-top:8px;">
              <div class="adm-field">
                <label for="arteImageUrl">URL da imagem</label>
                <input id="arteImageUrl" type="url" class="field-input" placeholder="https://... (deixe vazio ao subir arquivo)" />
              </div>
            </div>
          </details>

          <div style="display:flex;gap:8px;">
            <button id="moreCancelArteBtn" type="button" class="btn btn-ghost btn-sm" style="flex:1;">Cancelar</button>
            <button id="moreSaveArteBtn" type="submit" class="btn btn-primary btn-lg" style="flex:2;">🎨 Publicar Recado</button>
          </div>
        </form>

        <div style="margin-top:12px;">
          ${!list.length ? `<div class="adm-empty">Nenhuma arte ou aviso publicado ainda. Toque em <strong>+ Novo Recado</strong> para publicar.</div>` : `
            <div class="adm-list">
              ${list.map((a) => {
                const expIso = String(a.expiresAt || '').trim().slice(0, 10);
                const today = new Date().toISOString().slice(0, 10);
                const expBr = /^\d{4}-\d{2}-\d{2}$/.test(expIso) ? expIso.split('-').reverse().join('/') : '';
                const expTag = expBr ? (today > expIso ? ` · ⏱️ Expirada (${expBr})` : ` · 📅 Home até ${expBr}`) : '';
                return `
                  <div class="adm-row-item">
                    <img src="${esc(a.image)}" alt="" style="width:42px;height:56px;object-fit:cover;border-radius:8px;flex-shrink:0;border:1px solid var(--border-subtle);" />
                    <div style="min-width:0;flex:1;">
                      <div class="adm-player-name">${esc(a.title)} ${a.featured ? `<span class="adm-ovr-tag">★ Destaque</span>` : ''}</div>
                      <div class="adm-player-meta">${catLabels[a.category] || '⚔️ Confronto'}${expTag}${a.caption ? ' · ' + esc(a.caption) : ''}</div>
                    </div>
                    <button type="button" class="btn btn-ghost btn-sm adm-danger-text" data-del-arte="${esc(a.id)}">Excluir</button>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      </div>
    `;

    el.querySelector('#moreToggleArteBtn').addEventListener('click', () => {
      arteFormOpen = !arteFormOpen;
      renderArtesSlot(state);
    });
    el.querySelector('#moreCancelArteBtn').addEventListener('click', () => {
      arteFormOpen = false;
      renderArtesSlot(state);
    });

    const fileIn = el.querySelector('#arteImageFile');
    const prevImg = el.querySelector('#arteUploadPreview');
    const noteEl = el.querySelector('#arteUploadNote');
    if (fileIn) {
      fileIn.addEventListener('change', async () => {
        const f = fileIn.files && fileIn.files[0];
        if (!f) return;
        try {
          pendingArteBase64 = await resizeArtePreservingAspect(f, 1200);
          if (prevImg) { prevImg.src = pendingArteBase64; prevImg.classList.remove('hidden'); }
          if (noteEl) noteEl.textContent = `Imagem pronta (${f.name})!`;
        } catch (err) {
          ctx.toast('Erro ao carregar imagem.', true);
        }
      });
    }

    el.querySelector('#moreArteForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const urlFallback = el.querySelector('#arteImageUrl') ? el.querySelector('#arteImageUrl').value.trim() : '';
      if (!pendingArteBase64 && !urlFallback) {
        ctx.toast('Selecione uma imagem (ou informe o link) antes de publicar.', true);
        return;
      }
      const btn = el.querySelector('#moreSaveArteBtn');
      btn.disabled = true;
      btn.textContent = 'Publicando...';
      try {
        const next = await ctx.apiCall('saveArte', {
          season: state.season,
          category: el.querySelector('#arteCategory').value,
          title: el.querySelector('#arteTitle').value.trim(),
          caption: el.querySelector('#arteCaption').value.trim(),
          expiresAt: el.querySelector('#arteExpiresAt') ? el.querySelector('#arteExpiresAt').value.trim() : '',
          featured: el.querySelector('#arteFeatured').checked,
          imageBase64: pendingArteBase64,
          image: urlFallback
        });
        pendingArteBase64 = '';
        arteFormOpen = false;
        ctx.onSaved(next);
        ctx.toast(next.message || 'Recado publicado!');
      } catch (err) {
        ctx.toast(err.message, true);
        btn.disabled = false;
        btn.textContent = '🎨 Publicar Recado';
      }
    });

    el.querySelectorAll('[data-del-arte]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remover esta arte da galeria?')) return;
        btn.disabled = true;
        try {
          const next = await ctx.apiCall('deleteArte', { season: state.season, arteId: btn.dataset.delArte });
          ctx.onSaved(next);
          ctx.toast(next.message || 'Arte removida.');
        } catch (err) {
          ctx.toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  }

  // ==================== 7. CONFIGURAÇÕES & TROCA DE PIN ====================
  function renderConfigSlot(state) {
    const el = slots.config;
    const cfg = state.config || {};
    el.innerHTML = `
      <div class="adm-card">
        <h3 class="section-title" style="font-size:16px;margin-bottom:4px;">⚙️ Configurações da Temporada ${state.season}</h3>
        <p class="section-subtitle" style="margin-bottom:14px;">Ajuste gols contra a favor e a segurança do Painel ADM sem precisar abrir a planilha.</p>

        <form id="moreConfigForm" class="adm-form">
          <div class="adm-field">
            <label for="cfgOwnGoals">Gols Contra a Favor (${state.season})</label>
            <input id="cfgOwnGoals" type="number" min="0" max="99" class="field-input" value="${cfg.ownGoals ?? state.ownGoals ?? 0}" />
          </div>

          <div class="more-pin-box">
            <div class="adm-kicker" style="margin-bottom:6px;">🔒 Segurança — Trocar PIN (opcional)</div>
            <div class="adm-grid-2">
              <div class="adm-field">
                <label for="cfgNewPin">Novo PIN (mín. 4 dígitos)</label>
                <input id="cfgNewPin" type="password" inputmode="numeric" class="field-input" placeholder="Deixe vazio p/ manter" />
              </div>
              <div class="adm-field">
                <label for="cfgConfirmPin">Confirmar Novo PIN</label>
                <input id="cfgConfirmPin" type="password" inputmode="numeric" class="field-input" placeholder="Repita o novo PIN" />
              </div>
            </div>
          </div>

          <details class="more-advanced-details">
            <summary>Metadados da temporada (título da aba / compartilhamento)</summary>
            <div class="adm-form" style="margin-top:10px;">
              <div class="adm-field">
                <label for="cfgTitle">Título da Temporada</label>
                <input id="cfgTitle" type="text" class="field-input" value="${esc(cfg.title || '')}" placeholder="Ex: CV 2026 — Além dos Números" />
              </div>
              <div class="adm-field">
                <label for="cfgKicker">Etiqueta (Kicker — legado)</label>
                <input id="cfgKicker" type="text" class="field-input" value="${esc(cfg.kicker || '')}" placeholder="Ex: Retrospectiva Oficial • Temporada 2026" />
              </div>
              <div class="adm-field">
                <label for="cfgHeroLead">Resumo da Temporada (compartilhamento)</label>
                <textarea id="cfgHeroLead" class="modal-textarea" style="min-height:76px;font-family:inherit;font-size:13px;" placeholder="Resumo opcional da temporada...">${esc(cfg.heroLead || '')}</textarea>
              </div>
            </div>
          </details>

          <button id="moreSaveConfigBtn" type="submit" class="btn btn-primary btn-lg" style="width:100%;">💾 Salvar Configurações</button>
        </form>
      </div>
    `;

    el.querySelector('#moreConfigForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPin = el.querySelector('#cfgNewPin').value.trim();
      const confirmPin = el.querySelector('#cfgConfirmPin').value.trim();
      if (newPin) {
        if (newPin.length < 4) {
          ctx.toast('O novo PIN deve ter pelo menos 4 caracteres.', true);
          return;
        }
        if (newPin !== confirmPin) {
          ctx.toast('Os dois campos do novo PIN não coincidem.', true);
          return;
        }
      }

      const btn = el.querySelector('#moreSaveConfigBtn');
      btn.disabled = true;
      btn.textContent = 'Salvando...';
      try {
        const next = await ctx.apiCall('saveConfig', {
          season: state.season,
          title: el.querySelector('#cfgTitle').value.trim(),
          kicker: el.querySelector('#cfgKicker').value.trim(),
          heroLead: el.querySelector('#cfgHeroLead').value.trim(),
          ownGoals: el.querySelector('#cfgOwnGoals').value,
          newPin: newPin || ''
        });
        if (newPin && ctx.onPinChanged) ctx.onPinChanged(newPin);
        ctx.onSaved(next);
        ctx.toast(next.message || 'Configurações salvas!');
      } catch (err) {
        ctx.toast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = '💾 Salvar Configurações';
      }
    });
  }

  function mount(slotMap, callbacks) {
    slots = slotMap || {};
    ctx = callbacks;
    render();
  }

  window.CVAdminMore = {
    mount,
    render
  };
})();
