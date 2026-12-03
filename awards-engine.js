/**
 * Motor do Código Verde Awards (Etapa 3)
 * - Formatação de cédula e link direto para WhatsApp
 * - Parser inteligente de múltiplas cédulas coladas do grupo do WhatsApp
 * - Detecção de votos duplicados, consolidação de ranking e suporte a webhook opcional
 */
(function () {
  function normalizeText(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buildBallotText(seasonData, votesState) {
    const includeBagre = votesState.includeBagre !== false;
    const activeCats = (seasonData.awardsCategories || []).filter((c) => includeBagre || !c.humorous);
    const voter = votesState.voterName ? ` (${votesState.voterName})` : '';
    const lines = [`🏆 *${seasonData.clubName.toUpperCase()} AWARDS ${seasonData.season}*${voter}`, ''];
    activeCats.forEach((c) => {
      const val = c.lockedWinner || votesState.picks[c.id] || '(em aberto)';
      lines.push(`• *${c.title}:* ${val}`);
    });
    return lines.join('\n');
  }

  function buildWhatsAppUrl(text) {
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  /**
   * Faz o parse em lote de cédulas coladas do WhatsApp (com ou sem carimbo de data/hora do chat)
   */
  function parseWhatsAppBallots(rawText, categories, squadNames) {
    const cleanRaw = String(rawText || '').trim();
    if (!cleanRaw) {
      return {
        totalBallotsRead: 0,
        uniqueVoters: [],
        duplicatesIgnored: [],
        resultsByCategory: {}
      };
    }

    // Mapa de nomes canônicos do elenco para normalizar grafia (ex: "davi" -> "Davi")
    const canonicalNameMap = new Map();
    (squadNames || []).forEach((n) => {
      canonicalNameMap.set(normalizeText(n), n);
    });

    // Mapa de categorias normalizadas -> categoria
    const catMatchers = categories.map((c) => ({
      cat: c,
      normTitle: normalizeText(c.title)
    }));

    const lines = cleanRaw.split(/\r?\n/);
    const rawBallots = [];
    let current = null;

    const headerRegex = /(?:codigo\s+verde|cv)\s+awards(?:\s+\d{4})?/i;
    const waPrefixRegex = /^\[?(\d{1,2}\/\d{1,2}\/\d{2,4}[,\s]+\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–]?\s*([^:]+):\s*(.*)$/;

    lines.forEach((rawLine) => {
      let line = rawLine.trim();
      if (!line) return;

      let waSender = '';
      const waMatch = line.match(waPrefixRegex);
      if (waMatch) {
        waSender = waMatch[2].trim();
        line = waMatch[3].trim();
      }

      const normLine = normalizeText(line);
      if (headerRegex.test(normLine)) {
        // Extrai nome entre parênteses no cabeçalho, ex: 🏆 *CÓDIGO VERDE AWARDS 2026* (Peixinho)
        const parenMatch = line.match(/\(([^)]+)\)/);
        const voterName = (parenMatch && parenMatch[1].trim()) || waSender || `Votante #${rawBallots.length + 1}`;
        current = { voterName, picks: {} };
        rawBallots.push(current);
        return;
      }

      // Se o usuário colou linhas de voto sem cabeçalho, cria um bloco padrão
      if (!current && /^[•\-\*]|:\s*/.test(line)) {
        current = { voterName: waSender || `Votante #${rawBallots.length + 1}`, picks: {} };
        rawBallots.push(current);
      }
      if (!current) return;

      // Extrai "Categoria: Valor" removendo bullets e asteriscos de negrito do WhatsApp
      const stripped = line.replace(/^[•\-\*\u2022\u25AA\s]+/, '').replace(/\*/g, '');
      const colonIdx = stripped.indexOf(':');
      if (colonIdx === -1) return;

      const labelPart = normalizeText(stripped.slice(0, colonIdx));
      const valPart = stripped.slice(colonIdx + 1).trim();
      if (!valPart || /^\(em aberto\)$/i.test(valPart) || /^-$/.test(valPart)) return;

      const matched = catMatchers.find((m) =>
        labelPart === m.normTitle ||
        labelPart.includes(m.normTitle) ||
        m.normTitle.includes(labelPart)
      );
      if (matched && !matched.cat.lockedWinner) {
        const normVal = normalizeText(valPart);
        const canonical = canonicalNameMap.get(normVal) || valPart;
        current.picks[matched.cat.id] = canonical;
      }
    });

    // Filtra blocos sem nenhum voto válido e trata duplicados por nome de votante (mantém o último voto)
    const validBallots = rawBallots.filter((b) => Object.keys(b.picks).length > 0);
    const byVoter = new Map();
    const duplicatesIgnored = [];

    validBallots.forEach((b) => {
      const key = normalizeText(b.voterName);
      if (byVoter.has(key)) {
        duplicatesIgnored.push(b.voterName);
      }
      byVoter.set(key, b);
    });

    const uniqueBallots = Array.from(byVoter.values());
    const resultsByCategory = {};

    categories.forEach((cat) => {
      if (cat.lockedWinner) {
        resultsByCategory[cat.id] = {
          locked: true,
          winner: cat.lockedWinner,
          isTie: false,
          totalVotes: uniqueBallots.length,
          ranking: [{ name: cat.lockedWinner, votes: uniqueBallots.length, pct: 100 }]
        };
        return;
      }

      const counts = new Map();
      const displayNames = new Map();
      let totalVotes = 0;

      uniqueBallots.forEach((b) => {
        const pick = b.picks[cat.id];
        if (!pick) return;
        totalVotes++;
        const k = normalizeText(pick);
        if (!displayNames.has(k)) displayNames.set(k, pick);
        counts.set(k, (counts.get(k) || 0) + 1);
      });

      const ranking = Array.from(counts.entries())
        .map(([k, votes]) => ({
          name: displayNames.get(k),
          votes,
          pct: totalVotes > 0 ? (votes / totalVotes) * 100 : 0
        }))
        .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, 'pt-BR'));

      const topVotes = ranking[0]?.votes || 0;
      const topLeaders = ranking.filter((r) => r.votes === topVotes && topVotes > 0);
      const isTie = topLeaders.length > 1;
      const winner = topLeaders.length
        ? topLeaders.map((l) => l.name).join(' & ')
        : null;

      resultsByCategory[cat.id] = {
        locked: false,
        winner,
        isTie,
        totalVotes,
        ranking
      };
    });

    return {
      totalBallotsRead: validBallots.length,
      uniqueVoters: uniqueBallots.map((b) => b.voterName),
      duplicatesIgnored,
      resultsByCategory
    };
  }

  function buildOfficialResultsText(seasonData, tally, includeBagre) {
    const activeCats = (seasonData.awardsCategories || []).filter((c) => includeBagre || !c.humorous);
    const lines = [
      `🏆 *RESULTADO OFICIAL — ${seasonData.clubName.toUpperCase()} AWARDS ${seasonData.season}*`,
      `📊 ${tally.uniqueVoters.length} votantes apurados`,
      ''
    ];
    activeCats.forEach((c) => {
      const res = tally.resultsByCategory[c.id];
      if (!res || !res.winner) {
        lines.push(`• *${c.title}:* (sem votos apurados)`);
      } else if (res.locked) {
        lines.push(`• *${c.title}:* ${res.winner} _(oficial em campo)_`);
      } else {
        const top = res.ranking[0];
        const pct = top ? `${top.pct.toFixed(1).replace('.', ',')}%` : '';
        const tieTag = res.isTie ? ' _(empate)_' : '';
        lines.push(`• *${c.title}:* ${res.winner}${tieTag} — ${top.votes} ${top.votes === 1 ? 'voto' : 'votos'} (${pct})`);
      }
    });
    return lines.join('\n');
  }

  function generateSampleBallots(season) {
    return [
      `🏆 *CÓDIGO VERDE AWARDS ${season}* (Davi)`,
      `• *Chuteira de Ouro:* Davi (18 gols)`,
      `• *Bola de Ouro:* Peixinho`,
      `• *Muralha Verde:* Murilo`,
      `• *Xerife do Ano:* Betão`,
      `• *Motorzinho:* Costinha`,
      `• *Revelação do Ano:* Cauê`,
      `• *Espírito Código Verde:* Chico`,
      `• *Gol do Ano:* Peixinho de cobertura vs Rayo Proletário`,
      `• *Craque da Resenha:* Waltinho`,
      `• *Bagre de Ouro:* Raul`,
      ``,
      `🏆 *CÓDIGO VERDE AWARDS ${season}* (Peixinho)`,
      `• *Chuteira de Ouro:* Davi (18 gols)`,
      `• *Bola de Ouro:* Davi`,
      `• *Muralha Verde:* Murilo`,
      `• *Xerife do Ano:* Betão`,
      `• *Motorzinho:* Costinha`,
      `• *Revelação do Ano:* Vini Mello`,
      `• *Espírito Código Verde:* Chico`,
      `• *Gol do Ano:* Davi no ângulo vs Clandestinos`,
      `• *Craque da Resenha:* Waltinho`,
      `• *Bagre de Ouro:* Bolo`,
      ``,
      `🏆 *CÓDIGO VERDE AWARDS ${season}* (Costinha)`,
      `• *Chuteira de Ouro:* Davi (18 gols)`,
      `• *Bola de Ouro:* Davi`,
      `• *Muralha Verde:* Murilo`,
      `• *Xerife do Ano:* Betão`,
      `• *Motorzinho:* Vini Mello`,
      `• *Revelação do Ano:* Cauê`,
      `• *Espírito Código Verde:* Chico`,
      `• *Gol do Ano:* Peixinho de cobertura vs Rayo Proletário`,
      `• *Craque da Resenha:* Waltinho`,
      `• *Bagre de Ouro:* Raul`,
      ``,
      `🏆 *CÓDIGO VERDE AWARDS ${season}* (Chico)`,
      `• *Chuteira de Ouro:* Davi (18 gols)`,
      `• *Bola de Ouro:* Davi`,
      `• *Muralha Verde:* Murilo`,
      `• *Xerife do Ano:* Cândido`,
      `• *Motorzinho:* Costinha`,
      `• *Revelação do Ano:* Cauê`,
      `• *Espírito Código Verde:* Betão`,
      `• *Gol do Ano:* Peixinho de cobertura vs Rayo Proletário`,
      `• *Craque da Resenha:* Bolo`,
      `• *Bagre de Ouro:* Raul`
    ].join('\n');
  }

  async function submitBallotToWebhook(endpointUrl, payload) {
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return true;
  }

  window.CVAwardsEngine = {
    buildBallotText,
    buildWhatsAppUrl,
    parseWhatsAppBallots,
    buildOfficialResultsText,
    generateSampleBallots,
    submitBallotToWebhook
  };
})();
