/**
 * Dados oficiais consolidados da Temporada 2026 — Código Verde
 * Fonte: Retrospecto CV 2026 revisado (35 jogos, 73 GP, 38 GC, SG +35)
 */
window.SEASON_2026 = {
  season: 2026,
  clubName: 'Código Verde',
  shortName: 'CV',
  title: 'CV 2026 — Além dos Números',
  crestPath: 'assets/escudo-cv.png',
  ownGoals: 2,
  totalGoals: 73,

  matches: [
    { id: 1,  comp: 'Coruja',        gf: 3, ga: 0, opp: 'Rayo Proletário',        pen: null },
    { id: 2,  comp: 'Coruja',        gf: 3, ga: 3, opp: 'Formigueiro',            pen: null },
    { id: 3,  comp: 'Amistoso',      gf: 1, ga: 4, opp: 'Autônomos (veterano)',   pen: null },
    { id: 4,  comp: 'Festival Cruz', gf: 1, ga: 1, opp: 'Família Rangel',         pen: { cv: 3, opp: 2 } },
    { id: 5,  comp: 'Amistoso',      gf: 1, ga: 3, opp: 'Formigueiro (mesclado)', pen: null },
    { id: 6,  comp: 'TTA',           gf: 3, ga: 1, opp: 'Ursal',                  pen: null },
    { id: 7,  comp: 'Coruja',        gf: 3, ga: 1, opp: 'Brasil',                 pen: null },
    { id: 8,  comp: 'TTA',           gf: 6, ga: 0, opp: 'Clandestinos',           pen: null },
    { id: 9,  comp: 'Coruja',        gf: 2, ga: 0, opp: 'Juventude Sincoverg',    pen: null },
    { id: 10, comp: 'Amistoso',      gf: 6, ga: 0, opp: 'Libertários',            pen: null },
    { id: 11, comp: 'Coruja',        gf: 0, ga: 2, opp: 'Inker',                  pen: null },
    { id: 12, comp: 'Festival Cruz', gf: 0, ga: 2, opp: 'Cruz da Esperança',      pen: null },
    { id: 13, comp: 'TTA',           gf: 1, ga: 1, opp: 'Autônomos',              pen: null },
    { id: 14, comp: 'SC',            gf: 0, ga: 0, opp: 'Proletariado Alviverde', pen: null },
    { id: 15, comp: 'TTA',           gf: 2, ga: 0, opp: 'União Lapa',             pen: null },
    { id: 16, comp: 'JC',            gf: 1, ga: 1, opp: 'Rio Branco',             pen: { cv: 3, opp: 4 } },
    { id: 17, comp: 'TTA',           gf: 0, ga: 0, opp: 'Subúrbio Geral',         pen: null },
    { id: 18, comp: 'SC',            gf: 3, ga: 1, opp: 'Rayo Proletário',        pen: null },
    { id: 19, comp: 'SC',            gf: 0, ga: 0, opp: 'Corote & Molotov',       pen: null },
    { id: 20, comp: 'TPM',           gf: 0, ga: 0, opp: 'Havana',                 pen: null },
    { id: 21, comp: 'TTA',           gf: 4, ga: 2, opp: 'Rayo Proletário',        pen: null },
    { id: 22, comp: 'SC',            gf: 5, ga: 1, opp: 'Só de Virada',           pen: null },
    { id: 23, comp: 'TPM',           gf: 4, ga: 2, opp: 'Clandestinos',           pen: null },
    { id: 24, comp: 'SC',            gf: 2, ga: 3, opp: 'TAP',                    pen: null },
    { id: 25, comp: 'TTA',           gf: 2, ga: 1, opp: 'TAP',                    pen: null },
    { id: 26, comp: 'TPM',           gf: 3, ga: 0, opp: 'Libertários',            pen: null },
    { id: 27, comp: 'TTA',           gf: 2, ga: 0, opp: 'Celeste',                pen: null },
    { id: 28, comp: 'SC',            gf: 2, ga: 2, opp: 'Corote & Molotov',       pen: { cv: 3, opp: 5 } },
    { id: 29, comp: 'Amistoso',      gf: 2, ga: 1, opp: 'Futnoia',                pen: null },
    { id: 30, comp: 'TPM',           gf: 3, ga: 0, opp: 'Catadão',                pen: null },
    { id: 31, comp: 'TTA',           gf: 2, ga: 3, opp: 'Barão',                  pen: null },
    { id: 32, comp: 'SC',            gf: 3, ga: 1, opp: 'SeVira',                 pen: null },
    { id: 33, comp: 'SC',            gf: 1, ga: 0, opp: 'Havana',                 pen: null },
    { id: 34, comp: 'SC',            gf: 1, ga: 1, opp: 'Subúrbio Geral',         pen: { cv: 2, opp: 3 } },
    { id: 35, comp: 'Amistoso',      gf: 1, ga: 1, opp: 'Subúrbio Geral',         pen: null }
  ],

  // Elenco base inicial (os 20 artilheiros oficiais + suporte a inclusão de goleiros/linha sem gols)
  squad: [
    { id: 'davi',          name: 'Davi',          goals: 18, pos: '', games: null, assists: null, photo: null },
    { id: 'peixinho',      name: 'Vini Peixinho',      goals: 15, pos: '', games: null, assists: null, photo: null },
    { id: 'costinha',      name: 'Costinha',      goals: 6,  pos: '', games: null, assists: null, photo: null },
    { id: 'caue',          name: 'Cauê',          goals: 4,  pos: '', games: null, assists: null, photo: null },
    { id: 'chico',         name: 'Chico',         goals: 4,  pos: '', games: null, assists: null, photo: null },
    { id: 'vini-mello',    name: 'Vini Mello',    goals: 4,  pos: '', games: null, assists: null, photo: null },
    { id: 'raul',          name: 'Raul',          goals: 3,  pos: '', games: null, assists: null, photo: null },
    { id: 'waltinho',      name: 'Waltinho',      goals: 3,  pos: '', games: null, assists: null, photo: null },
    { id: 'bolo',          name: 'Bolo',          goals: 2,  pos: '', games: null, assists: null, photo: null },
    { id: 'inacio',        name: 'Inácio',        goals: 2,  pos: '', games: null, assists: null, photo: null },
    { id: 'andre',         name: 'André',         goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'betao',         name: 'Betão',         goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'bocalini',      name: 'Bocalini',      goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'candido',       name: 'Cândido',       goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'carioca',       name: 'Carioca',       goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'clebert',       name: 'Clebert',       goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'diego-andrade', name: 'Diego Andrade', goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'diogenes',      name: 'Diógenes',      goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'dourado',       name: 'Dourado',       goals: 1,  pos: '', games: null, assists: null, photo: null },
    { id: 'felipe',        name: 'Felipe',        goals: 1,  pos: '', games: null, assists: null, photo: null }
  ],

  awardsCategories: [
    { id: 'chuteira',   title: 'Chuteira de Ouro',      desc: 'Artilheiro da temporada (definido em campo)', lockedWinner: 'Davi (18 gols)', humorous: false },
    { id: 'bola',       title: 'Bola de Ouro',          desc: 'Melhor jogador do Código Verde em 2026',      lockedWinner: null,             humorous: false },
    { id: 'muralha',    title: 'Muralha Verde',         desc: 'Melhor goleiro (13 jogos sem sofrer gol!)',   lockedWinner: null,             humorous: false },
    { id: 'xerife',     title: 'Xerife do Ano',         desc: 'Melhor defensor da temporada',                lockedWinner: null,             humorous: false },
    { id: 'motorzinho', title: 'Motorzinho',            desc: 'Melhor meio-campista / pulmão do time',       lockedWinner: null,             humorous: false },
    { id: 'revelacao',  title: 'Revelação do Ano',      desc: 'Jogador que mais cresceu ou surpreendeu',     lockedWinner: null,             humorous: false },
    { id: 'espirito',   title: 'Espírito Código Verde', desc: 'Companheirismo, raça e dedicação ao grupo',   lockedWinner: null,             humorous: false },
    { id: 'gol',        title: 'Gol do Ano',            desc: 'Qual pintura merece o Puskás do CV?',         lockedWinner: null,             humorous: false, freeTextPlaceholder: 'Descreva o autor e o jogo (ex: Davi vs Rayo)' },
    { id: 'resenha',    title: 'Craque da Resenha',     desc: 'A alma do pós-jogo e do grupo no WhatsApp',   lockedWinner: null,             humorous: false },
    { id: 'bagre',      title: 'Bagre de Ouro',         desc: 'Premiação humorística (com muito respeito)',  lockedWinner: null,             humorous: true  }
  ]
};
