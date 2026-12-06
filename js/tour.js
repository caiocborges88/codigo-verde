/**
 * Código Verde — Tour Guiado Interativo (Modo Leve: Spotlight + Balão)
 * Exibe um passo a passo rápido na 1ª visita e pode ser reaberto a qualquer momento
 * pelo botão discreto "?" no cabeçalho.
 */
(function () {
  const TOUR_SEEN_KEY = 'cv_tour_seen_v1';

  function isVisibleEl(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function isStandalonePwa() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      || window.navigator.standalone === true;
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  }

  function getTabButton(tabName) {
    const bottomBtn = document.querySelector(`.bottom-nav [data-tab="${tabName}"]`);
    if (isVisibleEl(bottomBtn)) return bottomBtn;
    const desktopBtn = document.querySelector(`.desktop-nav [data-tab="${tabName}"]`);
    if (isVisibleEl(desktopBtn)) return desktopBtn;
    return null;
  }

  const STEPS = [
    {
      iconHtml: '<img src="assets/escudo-cv.png" alt="" />',
      title: 'Bem-vindo ao App do Código Verde!',
      desc: 'Faça um tour rápido de 25 segundos para conhecer os recursos do app oficial do time — você pode pular ou rever quando quiser pelo botão "?" no topo.',
      getTarget: () => null
    },
    {
      icon: '🗓️',
      title: 'Alternar Temporadas',
      desc: 'Troque entre a temporada atual, anos anteriores ou selecione "Geral" para ver a contabilidade histórica completa do clube.',
      getTarget: () => document.getElementById('seasonSelector')
    },
    {
      icon: '📊',
      title: 'Resumo da Temporada',
      desc: 'Aqui na tela inicial você acompanha os números do time, o gráfico de evolução, os top artilheiros e os avisos de próximos jogos.',
      getTarget: () => {
        const seg = document.querySelector('.overview-seg-bar');
        if (isVisibleEl(seg)) return seg;
        return document.querySelector('#tab-overview .kpi-grid');
      }
    },
    {
      icon: '📅',
      title: 'Agenda & Artes Oficiais',
      desc: 'Veja os próximos jogos e rachões com mapa do campo e acesse a galeria de artes oficiais prontas para compartilhar no WhatsApp e Stories.',
      getTarget: () => getTabButton('agenda')
    },
    {
      icon: '🎬',
      title: 'CV Wrapped (Stories)',
      desc: 'Assista à retrospectiva animada da temporada no formato Stories e baixe os slides para postar.',
      getTarget: () => getTabButton('wrapped')
    },
    {
      icon: '⚽',
      title: 'Jogos & Torneios',
      desc: 'Consulte o histórico completo de partidas, o desempenho em cada campeonato e os números dos rachões.',
      getTarget: () => getTabButton('stats')
    },
    {
      icon: '🃏',
      title: 'Artilharia & Cards EA FC',
      desc: 'Confira o ranking de artilheiros e gere o card oficial estilo EA FC de cada jogador do elenco para baixar e compartilhar.',
      getTarget: () => getTabButton('squad')
    },
    {
      icon: '🏆',
      title: 'CV Awards & Compartilhamento',
      desc: 'Vote nas categorias oficiais do CV Awards, acompanhe a cerimônia e use o botão no topo para compartilhar o resumo do time no WhatsApp.',
      getTarget: () => getTabButton('awards'),
      showInstallTip: true
    }
  ];

  let rootEl, spotlightEl, popoverEl, counterEl, iconEl, titleEl, descEl, installTipEl, installTipTextEl, dotsEl, prevBtn, nextBtn, skipBtn;
  let active = false;
  let stepIdx = 0;

  function markSeen() {
    try {
      localStorage.setItem(TOUR_SEEN_KEY, '1');
    } catch (e) {}
  }

  function hasSeen() {
    try {
      return localStorage.getItem(TOUR_SEEN_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function positionPopover(targetEl) {
    if (!popoverEl || !rootEl || !spotlightEl) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;

    if (!targetEl || !isVisibleEl(targetEl)) {
      rootEl.classList.remove('has-target');
      spotlightEl.classList.add('hidden');
      popoverEl.setAttribute('data-arrow', 'none');
      const popRect = popoverEl.getBoundingClientRect();
      const left = Math.max(margin, (vw - popRect.width) / 2);
      const top = Math.max(margin, (vh - popRect.height) / 2);
      popoverEl.style.left = `${Math.round(left)}px`;
      popoverEl.style.top = `${Math.round(top)}px`;
      return;
    }

    const r = targetEl.getBoundingClientRect();
    const pad = 6;
    const spotLeft = Math.max(4, r.left - pad);
    const spotTop = Math.max(4, r.top - pad);
    const spotWidth = Math.min(vw - 8, r.width + pad * 2);
    const spotHeight = Math.min(vh - 8, r.height + pad * 2);

    rootEl.classList.add('has-target');
    spotlightEl.classList.remove('hidden');
    spotlightEl.style.left = `${Math.round(spotLeft)}px`;
    spotlightEl.style.top = `${Math.round(spotTop)}px`;
    spotlightEl.style.width = `${Math.round(spotWidth)}px`;
    spotlightEl.style.height = `${Math.round(spotHeight)}px`;

    const popRect = popoverEl.getBoundingClientRect();
    const gap = 14;
    const targetCenterX = spotLeft + spotWidth / 2;
    const targetCenterY = spotTop + spotHeight / 2;

    // Decide acima ou abaixo conforme a posição do elemento na tela
    const placeAbove = targetCenterY > vh * 0.54;
    let popTop;
    let arrowDir;

    if (placeAbove) {
      popTop = spotTop - popRect.height - gap;
      arrowDir = 'bottom';
      if (popTop < margin) {
        popTop = Math.min(vh - popRect.height - margin, spotTop + spotHeight + gap);
        arrowDir = 'top';
      }
    } else {
      popTop = spotTop + spotHeight + gap;
      arrowDir = 'top';
      if (popTop + popRect.height > vh - margin) {
        popTop = Math.max(margin, spotTop - popRect.height - gap);
        arrowDir = 'bottom';
      }
    }

    let popLeft = targetCenterX - popRect.width / 2;
    popLeft = Math.max(margin, Math.min(vw - popRect.width - margin, popLeft));

    const arrowX = Math.max(22, Math.min(popRect.width - 22, targetCenterX - popLeft));
    popoverEl.setAttribute('data-arrow', arrowDir);
    popoverEl.style.setProperty('--arrow-x', `${Math.round(arrowX)}px`);
    popoverEl.style.left = `${Math.round(popLeft)}px`;
    popoverEl.style.top = `${Math.round(popTop)}px`;
  }

  function renderStep() {
    if (!active) return;
    const step = STEPS[stepIdx];
    const total = STEPS.length;

    counterEl.textContent = `${stepIdx + 1} de ${total}`;
    if (step.iconHtml) {
      iconEl.innerHTML = step.iconHtml;
    } else {
      iconEl.textContent = step.icon || '⚽';
    }
    titleEl.textContent = step.title;
    descEl.textContent = step.desc;

    if (installTipEl) {
      const showTip = Boolean(step.showInstallTip) && !isStandalonePwa();
      installTipEl.classList.toggle('hidden', !showTip);
      if (showTip && installTipTextEl) {
        installTipTextEl.textContent = isIosDevice()
          ? 'Dica: no Safari, toque em Compartilhar → "Adicionar à Tela de Início" para abrir em tela cheia!'
          : 'Dica: instale o app na tela inicial pelo banner ou menu do navegador para abrir em tela cheia!';
      }
    }

    dotsEl.innerHTML = STEPS.map((_, i) => {
      const cls = i === stepIdx ? 'active' : (i < stepIdx ? 'done' : '');
      return `<span class="cv-tour-dot ${cls}"></span>`;
    }).join('');

    prevBtn.style.visibility = stepIdx === 0 ? 'hidden' : 'visible';
    nextBtn.textContent = stepIdx === total - 1 ? 'Começar! 🚀' : (stepIdx === 0 ? 'Iniciar Tour →' : 'Próximo →');

    const targetEl = step.getTarget ? step.getTarget() : null;
    if (targetEl && isVisibleEl(targetEl)) {
      const rect = targetEl.getBoundingClientRect();
      const isFixed = window.getComputedStyle(targetEl).position === 'fixed'
        || Boolean(targetEl.closest('.site-header, .bottom-nav'));
      if (!isFixed && (rect.top < 72 || rect.bottom > window.innerHeight - 90)) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => { if (active) positionPopover(targetEl); }, 280);
      }
    }
    requestAnimationFrame(() => positionPopover(targetEl));
  }

  function ensureOnOverview() {
    const ovSection = document.getElementById('tab-overview');
    if (ovSection && ovSection.classList.contains('hidden')) {
      const homeBtn = document.getElementById('brandHomeBtn');
      if (homeBtn) homeBtn.click();
    }
  }

  function start(fromStart = true) {
    if (!rootEl) return;
    ensureOnOverview();
    active = true;
    stepIdx = fromStart ? 0 : stepIdx;
    rootEl.classList.remove('hidden');
    renderStep();
  }

  function close() {
    if (!rootEl) return;
    active = false;
    rootEl.classList.add('hidden');
    rootEl.classList.remove('has-target');
    if (spotlightEl) spotlightEl.classList.add('hidden');
    markSeen();
  }

  function canAutoStart() {
    if (hasSeen()) return false;
    if (window.location.hash === '#admin') return false;
    const adminShell = document.getElementById('adminShell');
    if (adminShell && !adminShell.classList.contains('hidden')) return false;
    const openModal = document.querySelector('.modal-backdrop:not(.hidden)');
    if (openModal) return false;
    return true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    rootEl = document.getElementById('cvTourRoot');
    spotlightEl = document.getElementById('cvTourSpotlight');
    popoverEl = document.getElementById('cvTourPopover');
    counterEl = document.getElementById('cvTourStepCounter');
    iconEl = document.getElementById('cvTourIcon');
    titleEl = document.getElementById('cvTourTitle');
    descEl = document.getElementById('cvTourDesc');
    installTipEl = document.getElementById('cvTourInstallTip');
    installTipTextEl = document.getElementById('cvTourInstallTipText');
    dotsEl = document.getElementById('cvTourDots');
    prevBtn = document.getElementById('cvTourPrevBtn');
    nextBtn = document.getElementById('cvTourNextBtn');
    skipBtn = document.getElementById('cvTourSkipBtn');

    if (!rootEl) return;

    const triggerBtn = document.getElementById('startTourBtn');
    if (triggerBtn) {
      triggerBtn.addEventListener('click', () => start(true));
    }

    skipBtn.addEventListener('click', close);
    prevBtn.addEventListener('click', () => {
      if (stepIdx > 0) {
        stepIdx--;
        renderStep();
      }
    });
    nextBtn.addEventListener('click', () => {
      if (stepIdx < STEPS.length - 1) {
        stepIdx++;
        renderStep();
      } else {
        close();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (!active) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (stepIdx < STEPS.length - 1) { stepIdx++; renderStep(); }
        else close();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (stepIdx > 0) { stepIdx--; renderStep(); }
      }
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      if (!active) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const step = STEPS[stepIdx];
        positionPopover(step && step.getTarget ? step.getTarget() : null);
      }, 60);
    });

    setTimeout(() => {
      if (canAutoStart()) start(true);
    }, 900);
  });

  window.CVTour = {
    start: () => start(true),
    close,
    reset: () => {
      try { localStorage.removeItem(TOUR_SEEN_KEY); } catch (e) {}
    }
  };
})();
