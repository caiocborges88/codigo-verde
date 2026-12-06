/**
 * Código Verde — Landing Page Interativa (/app/)
 * Mockup interativo, Card EA FC 3D, detector de dispositivo e QR Code.
 */
(function () {
  const APP_URL = 'https://caiocborges88.github.io/codigo-verde/';
  const LANDING_URL = 'https://caiocborges88.github.io/codigo-verde/app/';

  /* ==================== 1. MOCKUP DE CELULAR INTERATIVO ==================== */
  const switchPills = Array.from(document.querySelectorAll('.switch-pill'));
  const mockScreens = Array.from(document.querySelectorAll('.mock-screen'));
  const bottomDots = Array.from(document.querySelectorAll('.mb-dot'));
  let autoRotateTimer = null;
  let currentScreenIdx = 0;

  function showMockScreen(targetName, stopAuto) {
    mockScreens.forEach((sc) => {
      sc.classList.toggle('active', sc.dataset.screen === targetName);
    });
    switchPills.forEach((btn, idx) => {
      const isMatch = btn.dataset.target === targetName;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
      if (isMatch) currentScreenIdx = idx;
    });
    bottomDots.forEach((dot) => {
      dot.classList.toggle('active', dot.dataset.dot === targetName);
    });
    if (stopAuto && autoRotateTimer) {
      clearInterval(autoRotateTimer);
      autoRotateTimer = null;
    }
  }

  switchPills.forEach((btn) => {
    btn.addEventListener('click', () => {
      showMockScreen(btn.dataset.target, true);
    });
  });

  if (switchPills.length > 1) {
    autoRotateTimer = setInterval(() => {
      const nextIdx = (currentScreenIdx + 1) % switchPills.length;
      showMockScreen(switchPills[nextIdx].dataset.target, false);
    }, 5200);
  }

  /* ==================== 2. CARD EA FC 3D INTERATIVO ==================== */
  const POSITION_PROFILES = {
    ATA: {
      ovr: 89,
      labels: ['RIT', 'FIN', 'PAS', 'DRI', 'DEF', 'FIS'],
      values: [91, 90, 81, 88, 48, 82]
    },
    MEI: {
      ovr: 88,
      labels: ['RIT', 'FIN', 'PAS', 'DRI', 'DEF', 'FIS'],
      values: [84, 83, 91, 89, 74, 80]
    },
    ZAG: {
      ovr: 87,
      labels: ['RIT', 'FIN', 'PAS', 'DRI', 'DEF', 'FIS'],
      values: [78, 56, 76, 71, 90, 91]
    },
    GOL: {
      ovr: 89,
      labels: ['MER', 'MAN', 'CHU', 'REF', 'VEL', 'POS'],
      values: [89, 86, 82, 92, 64, 88]
    }
  };

  const eaCard = document.getElementById('eaCard');
  const cardOvr = document.getElementById('cardOvr');
  const cardPos = document.getElementById('cardPos');
  const cardName = document.getElementById('cardName');
  const aliasInput = document.getElementById('playerAliasInput');
  const posButtons = Array.from(document.querySelectorAll('#posSelector .choice-pill'));
  const themeButtons = Array.from(document.querySelectorAll('#themeSelector .choice-pill'));

  function pulseCard() {
    if (!eaCard) return;
    eaCard.style.transform = 'scale(1.035)';
    setTimeout(() => {
      eaCard.style.transform = '';
    }, 170);
  }

  function applyPosition(posKey) {
    const profile = POSITION_PROFILES[posKey] || POSITION_PROFILES.ATA;
    if (cardOvr) cardOvr.textContent = String(profile.ovr);
    if (cardPos) cardPos.textContent = posKey;

    profile.values.forEach((val, idx) => {
      const valEl = document.querySelector(`[data-stat="${idx}"]`);
      const labEl = document.querySelector(`[data-label="${idx}"]`);
      if (valEl) valEl.textContent = String(val);
      if (labEl) labEl.textContent = profile.labels[idx];
    });

    posButtons.forEach((b) => b.classList.toggle('active', b.dataset.pos === posKey));
    pulseCard();
  }

  posButtons.forEach((btn) => {
    btn.addEventListener('click', () => applyPosition(btn.dataset.pos));
  });

  themeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!eaCard) return;
      eaCard.classList.remove('theme-cv', 'theme-gold', 'theme-icon');
      eaCard.classList.add(btn.dataset.theme);
      themeButtons.forEach((b) => b.classList.toggle('active', b === btn));
      pulseCard();
    });
  });

  if (aliasInput && cardName) {
    aliasInput.addEventListener('input', () => {
      const cleaned = aliasInput.value.trim();
      cardName.textContent = cleaned ? cleaned.toUpperCase() : 'SEU APELIDO';
    });
  }

  // Efeito 3D tilt + brilho holográfico (mouse e toque)
  if (eaCard) {
    const maxTilt = 14;

    function updateTilt(clientX, clientY) {
      const rect = eaCard.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rotY = (x - 0.5) * (maxTilt * 2);
      const rotX = (0.5 - y) * (maxTilt * 2);

      eaCard.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(1.02)`;
      eaCard.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      eaCard.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    }

    function resetTilt() {
      eaCard.style.transform = 'rotateX(0deg) rotateY(0deg) scale(1)';
      eaCard.style.setProperty('--mx', '50%');
      eaCard.style.setProperty('--my', '28%');
    }

    eaCard.addEventListener('pointermove', (e) => {
      updateTilt(e.clientX, e.clientY);
    });

    eaCard.addEventListener('pointerleave', resetTilt);
    eaCard.addEventListener('pointerup', resetTilt);
    eaCard.addEventListener('pointercancel', resetTilt);
  }

  /* ==================== 3. INSTALADOR INTELIGENTE ==================== */
  const deviceTabs = Array.from(document.querySelectorAll('.device-tab'));
  const devicePanels = Array.from(document.querySelectorAll('.device-panel'));

  function detectDevice() {
    const ua = navigator.userAgent || '';
    const isIos = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIos) return 'ios';
    if (/android/i.test(ua)) return 'android';
    return 'desktop';
  }

  function selectDeviceTab(device) {
    deviceTabs.forEach((tab) => {
      const active = tab.dataset.device === device;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    devicePanels.forEach((panel) => {
      panel.classList.toggle('active', panel.dataset.panel === device);
    });
  }

  deviceTabs.forEach((tab) => {
    tab.addEventListener('click', () => selectDeviceTab(tab.dataset.device));
  });

  const detected = detectDevice();
  selectDeviceTab(detected);
  const badgeEl = document.querySelector(`[data-detected="${detected}"]`);
  if (badgeEl) badgeEl.classList.remove('hidden');

  /* ==================== 4. QR CODE (DESKTOP) ==================== */
  function renderQrCode() {
    const container = document.getElementById('qrCodeContainer');
    if (!container) return;

    if (typeof window.qrcode === 'function') {
      const qr = window.qrcode(0, 'H');
      qr.addData(APP_URL);
      qr.make();
      container.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    } else {
      container.innerHTML = `<a href="${APP_URL}" style="color:#080a09;font-size:12px;font-weight:700;text-align:center;">Abrir App</a>`;
    }
  }

  if (document.readyState === 'complete') {
    renderQrCode();
  } else {
    window.addEventListener('load', renderQrCode);
  }

  /* ==================== 5. TOAST, COPIAR & COMPARTILHAR ==================== */
  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(successMsg);
    }
  }

  const copyAppLinkBtn = document.getElementById('copyAppLinkBtn');
  if (copyAppLinkBtn) {
    copyAppLinkBtn.addEventListener('click', () => {
      copyText(APP_URL, 'Link do App copiado!');
    });
  }

  const shareLandingBtn = document.getElementById('shareLandingBtn');
  if (shareLandingBtn) {
    shareLandingBtn.addEventListener('click', async () => {
      const shareText = `Tá no ar o App Oficial do Código Verde! Estatísticas, CV Wrapped, Agenda e Cards estilo EA FC: ${LANDING_URL}`;
      if (navigator.share) {
        try {
          await navigator.share({
            title: 'App Oficial do Código Verde',
            text: 'Conheça e instale o App Oficial do Código Verde em 10 segundos:',
            url: LANDING_URL
          });
          return;
        } catch {
          // usuário cancelou
        }
      }
      const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    });
  }

  /* ==================== 6. SCROLL REVEAL & BARRA FIXA MOBILE ==================== */
  const reveals = Array.from(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window) {
    const revObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            revObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    reveals.forEach((el) => revObserver.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('in-view'));
  }

  const heroCtas = document.getElementById('heroCtas');
  const stickyBar = document.getElementById('mobileStickyBar');
  if (heroCtas && stickyBar && 'IntersectionObserver' in window) {
    const stickyObserver = new IntersectionObserver(
      (entries) => {
        const heroVisible = entries[0].isIntersecting;
        stickyBar.classList.toggle('visible', !heroVisible);
        stickyBar.setAttribute('aria-hidden', String(heroVisible));
      },
      { threshold: 0 }
    );
    stickyObserver.observe(heroCtas);
  }
})();
