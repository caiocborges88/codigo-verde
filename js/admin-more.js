/**
 * CÓDIGO VERDE — Gestão Completa (Etapa 3)
 * 3 submódulos dentro da aba ⚙️ Gestão:
 *  1) 📋 Súmulas & Jogos: filtro completo, visualização de súmula, edição e exclusão com estorno automático
 *  2) 🏆 Apuração CV Awards: placar por categoria com barras %, detecção/exclusão de votos duplicados e definição de vencedor oficial
 *  3) ⚙️ Configurações & PIN: textos do site (title, kicker, heroLead), gols contra e troca de PIN
 */
(function () {
  let containerEl = null;
  let ctx = null;
  let subTab = 'matches'; // 'matches' | 'awards' | 'config'
  let matchSearch = '';
  let matchComp = 'ALL';
  let matchRes = 'ALL';
  let expandedMatchId = null;
  let editingMatchId = null;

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
    if (!containerEl) return;
    const state = ctx && ctx.getState ? ctx.getState() : null;
    if (!state) return;

    const votesCount = (state.votes || []).length;
    const matchesCount = (state.matches || []).length;

    const navHtml = `
      <div class="more-subnav" role="tablist" aria-label="Submódulos de Gestão">
        <button type="button" class="more-subbtn ${subTab === 'matches' ? 'active' : ''}" data-more-sub="matches">📋 Jogos (${matchesCount})</button>
        <button type="button" class="more-subbtn ${subTab === 'awards' ? 'active' : ''}" data-more-sub="awards">🏆 Awards (${votesCount})</button>
        <button type="button" class="more-subbtn ${subTab === 'config' ? 'active' : ''}" data-more-sub="config">⚙️ Config &amp; PIN</button>
      </div>
    `;

    let bodyHtml = '';
    if (subTab === 'matches') bodyHtml = renderMatchesHtml(state);
    else if (subTab === 'awards') bodyHtml = renderAwardsHtml(state);
    else bodyHtml = renderConfigHtml(state);

    containerEl.innerHTML = navHtml + bodyHtml;
    bindEvents(state);
  }

  // ==================== 1. HISTÓRICO DE SÚMULAS & EDIÇÃO ====================
  function renderMatchesHtml(state) {
    const allMatches = state.matches || [];
    const comps = Array.from(new Set(allMatches.map((m) => m.comp).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt-BR'));

    const filtered = allMatches.filter((m) => {
      if (matchComp !== 'ALL' && m.comp !== matchComp) return false;
      if (matchRes !== 'ALL' && getMatchResult(m) !== matchRes) return false;
      if (matchSearch && !m.opp.toLowerCase().includes(matchSearch.toLowerCase()) && !String(m.id).includes(matchSearch)) return false;
      return true;
    });

    return `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">Histórico de Jogos &amp; Súmulas</h3>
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
                    <button type="button" class="adm-qbtn" data-edit-match="${m.id}" title="Editar jogo">✏️</button>
                    <button type="button" class="adm-qbtn more-del-btn" data-del-match="${m.id}" data-has-sum="${hasSum ? '1' : '0'}" title="Excluir jogo">🗑️</button>
                  </div>
                </div>

                ${isExp && hasSum ? renderSummaryDetailHtml(m.summary) : ''}
                ${isEdit ? renderEditMatchFormHtml(m) : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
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
        ${evs.length ? `<div class="more-sum-evs">${evs.map((e) => `${e.minute}' ${e.type === 'goal_cv' ? '⚽ ' + esc(e.player) : e.type === 'goal_adv' ? '🥅 Adv' : esc(e.player || e.type)}`).join(' · ')}</div>` : ''}
      </div>
    `;
  }

  function renderEditMatchFormHtml(m) {
    return `
      <form class="more-edit-form" data-edit-match-form="${m.id}">
        <div class="adm-grid-2">
          <div class="adm-field">
            <label>Adversário</label>
            <input name="opp" type="text" class="field-input" value="${esc(m.opp)}" required />
          </div>
          <div class="adm-field">
            <label>Competição</label>
            <input name="comp" type="text" class="field-input" value="${esc(m.comp)}" required />
          </div>
        </div>
        <div class="adm-grid-4">
          <div class="adm-field"><label>Gols CV</label><input name="gf" type="number" min="0" max="99" class="field-input" value="${m.gf}" required /></div>
          <div class="adm-field"><label>Gols Adv</label><input name="ga" type="number" min="0" max="99" class="field-input" value="${m.ga}" required /></div>
          <div class="adm-field"><label>Pên. CV</label><input name="penCv" type="number" min="0" max="30" class="field-input" value="${m.pen ? m.pen.cv : ''}" placeholder="—" /></div>
          <div class="adm-field"><label>Pên. Adv</label><input name="penOpp" type="number" min="0" max="30" class="field-input" value="${m.pen ? m.pen.opp : ''}" placeholder="—" /></div>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="btn btn-ghost btn-sm" data-cancel-edit-match>Cancelar</button>
          <button type="submit" class="btn btn-primary btn-sm">Salvar Alteração</button>
        </div>
      </form>
    `;
  }

  // ==================== 2. APURAÇÃO VISUAL DO CV AWARDS ====================
  function renderAwardsHtml(state) {
    const votes = state.votes || [];
    const categories = state.awardsCategories || [];

    // Detect duplicates by normalized voterName
    const voterCounts = new Map();
    votes.forEach((v) => {
      const k = normName(v.voterName || 'Anônimo');
      voterCounts.set(k, (voterCounts.get(k) || 0) + 1);
    });
    const dupVoters = Array.from(voterCounts.entries()).filter(([, c]) => c > 1);

    // Build category list (from sheet + any extra keys found in votes)
    const catMap = new Map();
    categories.forEach((c) => catMap.set(c.id, c));
    votes.forEach((v) => {
      Object.keys(v.picks || {}).forEach((cid) => {
        if (!catMap.has(cid)) {
          catMap.set(cid, { id: cid, title: cid, desc: '', lockedWinner: null });
        }
      });
    });

    // Tally votes per category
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

    return `
      <div class="adm-card">
        <div class="adm-card-head">
          <div>
            <h3 class="section-title" style="font-size:16px;">🏆 Apuração CV Awards ${state.season}</h3>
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
              const leader = rows.length ? rows[0][0] : '';

              return `
                <div class="more-award-card">
                  <div class="more-award-head">
                    <div>
                      <div class="more-award-title">${esc(cat.title)}</div>
                      <div class="adm-player-meta">${totalCatVotes} voto(s) apurado(s)</div>
                    </div>
                    ${cat.lockedWinner ? `<span class="more-winner-pill">🏆 ${esc(cat.lockedWinner)}</span>` : ''}
                  </div>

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
                  ` : (leader ? '' : '')}
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>

      <!-- Lista de Cédulas (com detecção e exclusão de duplicados) -->
      <div class="adm-card">
        <h3 class="section-title" style="font-size:15px;margin-bottom:10px;">Cédulas Recebidas (${votes.length})</h3>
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
    `;
  }

  // ==================== 3. CONFIGURAÇÕES & TROCA DE PIN ====================
  function renderConfigHtml(state) {
    const cfg = state.config || {};
    return `
      <div class="adm-card">
        <h3 class="section-title" style="font-size:16px;margin-bottom:4px;">⚙️ Textos do Site &amp; Temporada ${state.season}</h3>
        <p class="section-subtitle" style="margin-bottom:14px;">Altere textos da capa, gols contra e o PIN do Painel ADM sem precisar abrir a planilha.</p>

        <form id="moreConfigForm" class="adm-form">
          <div class="adm-field">
            <label for="cfgTitle">Título Principal (Hero)</label>
            <input id="cfgTitle" type="text" class="field-input" value="${esc(cfg.title || '')}" placeholder="Ex: CV 2026 — Além dos Números" />
          </div>

          <div class="adm-field">
            <label for="cfgKicker">Etiqueta Superior (Kicker)</label>
            <input id="cfgKicker" type="text" class="field-input" value="${esc(cfg.kicker || '')}" placeholder="Ex: Retrospectiva Oficial • Temporada 2026" />
          </div>

          <div class="adm-field">
            <label for="cfgHeroLead">Texto de Apresentação (Hero Lead)</label>
            <textarea id="cfgHeroLead" class="modal-textarea" style="min-height:86px;font-family:inherit;font-size:13px;" placeholder="Resumo da temporada exibido na capa...">${esc(cfg.heroLead || '')}</textarea>
          </div>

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

          <button id="moreSaveConfigBtn" type="submit" class="btn btn-primary btn-lg" style="width:100%;">💾 Salvar Configurações</button>
        </form>
      </div>
    `;
  }

  // ==================== EVENTS ====================
  function bindEvents(state) {
    containerEl.querySelectorAll('[data-more-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        subTab = btn.dataset.moreSub;
        render();
      });
    });

    if (subTab === 'matches') {
      const searchIn = document.getElementById('moreMatchSearch');
      const compSel = document.getElementById('moreMatchComp');
      searchIn.addEventListener('input', () => {
        matchSearch = searchIn.value;
        render();
        const again = document.getElementById('moreMatchSearch');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
      compSel.addEventListener('change', () => { matchComp = compSel.value; render(); });

      containerEl.querySelectorAll('[data-more-res]').forEach((btn) => {
        btn.addEventListener('click', () => { matchRes = btn.dataset.moreRes; render(); });
      });

      containerEl.querySelectorAll('[data-toggle-sum]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.toggleSum);
          expandedMatchId = expandedMatchId === id ? null : id;
          render();
        });
      });

      containerEl.querySelectorAll('[data-edit-match]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.editMatch);
          editingMatchId = editingMatchId === id ? null : id;
          render();
        });
      });

      containerEl.querySelectorAll('[data-cancel-edit-match]').forEach((btn) => {
        btn.addEventListener('click', () => { editingMatchId = null; render(); });
      });

      containerEl.querySelectorAll('[data-edit-match-form]').forEach((form) => {
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const matchId = Number(form.dataset.editMatchForm);
          const fd = new FormData(form);
          const submitBtn = form.querySelector('button[type="submit"]');
          submitBtn.disabled = true;
          submitBtn.textContent = 'Salvando...';
          try {
            const next = await ctx.apiCall('updateMatch', {
              season: state.season,
              matchId,
              opp: fd.get('opp'),
              comp: fd.get('comp'),
              gf: fd.get('gf'),
              ga: fd.get('ga'),
              penCv: fd.get('penCv'),
              penOpp: fd.get('penOpp')
            });
            editingMatchId = null;
            ctx.onSaved(next);
            ctx.toast(next.message || `Jogo #${matchId} atualizado!`);
          } catch (err) {
            ctx.toast(err.message, true);
            submitBtn.disabled = false;
            submitBtn.textContent = 'Salvar Alteração';
          }
        });
      });

      containerEl.querySelectorAll('[data-del-match]').forEach((btn) => {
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
    } else if (subTab === 'awards') {
      containerEl.querySelectorAll('[data-set-winner]').forEach((btn) => {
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

      containerEl.querySelectorAll('[data-del-vote-ts]').forEach((btn) => {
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
    } else if (subTab === 'config') {
      const form = document.getElementById('moreConfigForm');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const newPin = document.getElementById('cfgNewPin').value.trim();
        const confirmPin = document.getElementById('cfgConfirmPin').value.trim();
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

        const btn = document.getElementById('moreSaveConfigBtn');
        btn.disabled = true;
        btn.textContent = 'Salvando...';
        try {
          const next = await ctx.apiCall('saveConfig', {
            season: state.season,
            title: document.getElementById('cfgTitle').value.trim(),
            kicker: document.getElementById('cfgKicker').value.trim(),
            heroLead: document.getElementById('cfgHeroLead').value.trim(),
            ownGoals: document.getElementById('cfgOwnGoals').value,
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
  }

  function mount(container, callbacks) {
    containerEl = container;
    ctx = callbacks;
    render();
  }

  window.CVAdminMore = {
    mount,
    render
  };
})();
