/**
 * Exportador nativo em Canvas 2D de alta resolução
 * - Card Oficial EA FC (1080 x 1440 px)
 * - Slide CV Wrapped 2026 para Instagram Stories / WhatsApp Status (1080 x 1920 px)
 */
(function () {
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = src;
    });
  }

  function roundRectPath(ctx, x, y, w, h, radii) {
    const r = typeof radii === 'number'
      ? { tl: radii, tr: radii, br: radii, bl: radii }
      : radii;
    ctx.beginPath();
    ctx.moveTo(x + r.tl, y);
    ctx.lineTo(x + w - r.tr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r.tr);
    ctx.lineTo(x + w, y + h - r.br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r.br, y + h);
    ctx.lineTo(x + r.bl, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r.bl);
    ctx.lineTo(x, y + r.tl);
    ctx.quadraticCurveTo(x, y, x + r.tl, y);
    ctx.closePath();
  }

  function drawCoverImage(ctx, img, x, y, w, h) {
    const imgRatio = img.width / img.height;
    const boxRatio = w / h;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (imgRatio > boxRatio) {
      sw = img.height * boxRatio;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / boxRatio;
      sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function drawRailTrack(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(178, 217, 51, 0.32)';
    ctx.fillRect(x, y, w, 3);
    ctx.fillStyle = 'rgba(178, 217, 51, 0.65)';
    const dashW = 28;
    const gap = 18;
    for (let cx = x; cx < x + w; cx += dashW + gap) {
      ctx.fillRect(cx, y + 6, Math.min(dashW, x + w - cx), h - 6);
    }
    ctx.restore();
  }

  function triggerDownload(canvas, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  // ---------- Compartilhamento nativo (celular) ----------
  function isTouchDevice() {
    return window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  }

  function canShareFiles() {
    try {
      if (!navigator.share || !navigator.canShare || typeof File === 'undefined') return false;
      const probe = new File([new Blob(['x'], { type: 'image/png' })], 'probe.png', { type: 'image/png' });
      return navigator.canShare({ files: [probe] });
    } catch (e) {
      return false;
    }
  }

  function shouldUseNativeShare() {
    return isTouchDevice() && canShareFiles();
  }

  function canvasToFile(canvas, filename) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('toBlob falhou'));
        resolve(new File([blob], filename, { type: 'image/png' }));
      }, 'image/png');
    });
  }

  async function shareFile(file, title, text) {
    await navigator.share({ files: [file], title: title || 'Código Verde', text: text || '' });
  }

  /**
   * Entrega o PNG: compartilha nativamente no celular (WhatsApp, Instagram, etc.)
   * ou baixa o arquivo no computador.
   * Retorna 'shared' | 'downloaded' | 'cancelled' | 'pending'.
   */
  async function deliverPng(canvas, filename, meta) {
    meta = meta || {};
    if (!shouldUseNativeShare()) {
      triggerDownload(canvas, filename);
      return 'downloaded';
    }
    const file = await canvasToFile(canvas, filename);
    try {
      await shareFile(file, meta.title, meta.text);
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
      if (err && err.name === 'NotAllowedError') {
        // O navegador exigiu um novo toque (gesto expirou enquanto a imagem era gerada).
        window.dispatchEvent(new CustomEvent('cv:share-ready', { detail: { file, title: meta.title, text: meta.text } }));
        return 'pending';
      }
      triggerDownload(canvas, filename);
      return 'downloaded';
    }
  }

  function slugify(text) {
    return text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }

  function drawWrappedLines(ctx, text, cx, startY, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';
    let y = startY;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, cx, y);
        line = words[i];
        y += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, cx, y);
    return y;
  }

  /**
   * Exporta o Card Oficial do Jogador em PNG 1080 x 1440
   */
  async function exportPlayerCardPng(player, options) {
    const W = 1080;
    const H = 1440;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    // Background outer backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#070908');
    bgGrad.addColorStop(1, '#0e1410');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle lime corner ambient light
    const glow = ctx.createRadialGradient(840, 220, 30, 840, 220, 560);
    glow.addColorStop(0, 'rgba(178, 217, 51, 0.24)');
    glow.addColorStop(1, 'rgba(178, 217, 51, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Card frame
    const pad = 74;
    const cw = W - pad * 2;
    const ch = H - pad * 2;
    ctx.save();
    roundRectPath(ctx, pad, pad, cw, ch, { tl: 64, tr: 64, br: 108, bl: 108 });
    const cardGrad = ctx.createLinearGradient(pad, pad, pad + cw, pad + ch);
    cardGrad.addColorStop(0, '#202c22');
    cardGrad.addColorStop(0.45, '#111713');
    cardGrad.addColorStop(1, '#090c0a');
    ctx.fillStyle = cardGrad;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(178, 217, 51, 0.65)';
    ctx.stroke();

    // Inner top sheen
    ctx.clip();
    const innerGlow = ctx.createRadialGradient(pad + cw * 0.82, pad + 110, 10, pad + cw * 0.82, pad + 110, 420);
    innerGlow.addColorStop(0, 'rgba(178, 217, 51, 0.26)');
    innerGlow.addColorStop(1, 'rgba(178, 217, 51, 0)');
    ctx.fillStyle = innerGlow;
    ctx.fillRect(pad, pad, cw, ch);
    ctx.restore();

    // Top-left big stat + position badge
    const leftX = pad + 82;
    const topY = pad + 92;
    const hasGoals = player.goals > 0;
    const primaryValue = hasGoals ? String(player.goals) : (player.games ? String(player.games) : '0');
    const primaryLabel = hasGoals ? (player.goals === 1 ? 'GOL' : 'GOLS') : (player.games ? 'JOGOS' : 'GOLS');

    ctx.fillStyle = '#B2D933';
    ctx.font = '700 132px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(primaryValue, leftX + 54, topY + 104);

    ctx.fillStyle = '#9AABA0';
    ctx.font = '800 30px "Inter", sans-serif';
    ctx.fillText(primaryLabel, leftX + 54, topY + 148);

    // Pos badge
    const posText = (player.pos || 'CV 26').toUpperCase();
    roundRectPath(ctx, leftX - 18, topY + 174, 144, 52, 14);
    ctx.fillStyle = 'rgba(178, 217, 51, 0.16)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(178, 217, 51, 0.52)';
    ctx.stroke();
    ctx.fillStyle = '#B2D933';
    ctx.font = '700 28px "Chakra Petch", sans-serif';
    ctx.fillText(posText, leftX + 54, topY + 210);

    // Top-right official crest
    try {
      const crest = await loadImage(options.crestPath || 'assets/escudo-cv.png');
      ctx.drawImage(crest, pad + cw - 230, pad + 72, 168, 168);
    } catch (e) {
      // ignore if crest fails
    }

    // Center player photo box
    const photoSize = 440;
    const px = (W - photoSize) / 2;
    const py = pad + 305;

    ctx.save();
    roundRectPath(ctx, px, py, photoSize, photoSize, 44);
    const pGrad = ctx.createLinearGradient(px, py, px, py + photoSize);
    pGrad.addColorStop(0, '#18221a');
    pGrad.addColorStop(1, '#0b0e0c');
    ctx.fillStyle = pGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();
    ctx.clip();

    if (player.photoDataUrl) {
      try {
        const photoImg = await loadImage(player.photoDataUrl);
        drawCoverImage(ctx, photoImg, px, py, photoSize, photoSize);
      } catch (e) {
        // fallback to initials below
      }
    } else {
      ctx.beginPath();
      ctx.arc(W / 2, py + photoSize / 2 - 22, 102, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(178, 217, 51, 0.14)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(178, 217, 51, 0.45)';
      ctx.stroke();

      ctx.fillStyle = '#B2D933';
      ctx.font = '700 84px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(options.initials || 'CV', W / 2, py + photoSize / 2 + 6);

      ctx.fillStyle = '#6C7D72';
      ctx.font = '700 22px "Inter", sans-serif';
      ctx.fillText('ELENCO OFICIAL 2026', W / 2, py + photoSize - 56);
    }
    ctx.restore();

    // Divider line
    const nameY = py + photoSize + 72;
    drawRailTrack(ctx, pad + 90, nameY - 40, cw - 180, 14);

    // Player Name
    ctx.fillStyle = '#F2F5F3';
    ctx.font = '700 72px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(player.name.toUpperCase(), W / 2, nameY + 42);

    ctx.fillStyle = '#B2D933';
    ctx.font = '700 28px "Inter", sans-serif';
    ctx.fillText(options.subtitle.toUpperCase(), W / 2, nameY + 90);

    // 3 Real Stats Grid
    const statsY = nameY + 154;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad + 90, statsY - 22);
    ctx.lineTo(pad + cw - 90, statsY - 22);
    ctx.stroke();

    const pct = ((player.goals / options.totalGoals) * 100).toFixed(1).replace('.', ',') + '%';
    const statItems = [
      { val: pct, label: '% GOLS CV' },
      { val: player.games ? String(player.games) : '—', label: 'JOGOS' },
      { val: player.assists ? String(player.assists) : '—', label: 'ASSIST.' }
    ];

    const colW = (cw - 160) / 3;
    statItems.forEach((item, idx) => {
      const cx = pad + 80 + colW * idx + colW / 2;
      ctx.fillStyle = '#F2F5F3';
      ctx.font = '700 50px "Chakra Petch", sans-serif';
      ctx.fillText(item.val, cx, statsY + 46);
      ctx.fillStyle = '#6C7D72';
      ctx.font = '700 22px "Inter", sans-serif';
      ctx.fillText(item.label, cx, statsY + 84);
    });

    // Footer
    ctx.fillStyle = '#6C7D72';
    ctx.font = '700 24px "Chakra Petch", sans-serif';
    ctx.fillText('TEMPORADA 2026  •  CÓDIGO VERDE  •  ALÉM DOS NÚMEROS', W / 2, pad + ch - 46);

    return deliverPng(canvas, `card-cv-2026-${slugify(player.name)}.png`, {
      title: `Card Oficial — ${player.name}`,
      text: `Meu card oficial do Código Verde 2026 ⚽🟢`
    });
  }

  /**
   * Exporta o slide atual do CV Wrapped 2026 em PNG vertical 1080 x 1920 (Stories)
   */
  async function exportWrappedSlidePng(slideIndex, slideData, crestPath) {
    const W = 1080;
    const H = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    // Background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a0e0b');
    bg.addColorStop(0.5, '#0e1511');
    bg.addColorStop(1, '#070908');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const spot = ctx.createRadialGradient(W * 0.5, H * 0.25, 40, W * 0.5, H * 0.25, 760);
    spot.addColorStop(0, 'rgba(178, 217, 51, 0.22)');
    spot.addColorStop(1, 'rgba(178, 217, 51, 0)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, W, H);

    // Top Header
    let crestImg = null;
    try {
      crestImg = await loadImage(crestPath || 'assets/escudo-cv.png');
    } catch (e) {}

    if (crestImg) {
      ctx.drawImage(crestImg, 84, 96, 68, 68);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#9AABA0';
    ctx.font = '700 28px "Chakra Petch", sans-serif';
    ctx.fillText(`CV WRAPPED 2026  •  ${String(slideIndex + 1).padStart(2, '0')}/09`, 172, 140);

    // Tag pill
    ctx.textAlign = 'right';
    ctx.fillStyle = '#B2D933';
    ctx.font = '700 26px "Chakra Petch", sans-serif';
    ctx.fillText(slideData.tag, W - 84, 140);

    drawRailTrack(ctx, 84, 192, W - 168, 14);

    // Slide Content centered
    ctx.textAlign = 'center';
    const cx = W / 2;

    if (slideData.exportMeta.showCrest && crestImg) {
      ctx.drawImage(crestImg, cx - 150, 380, 300, 300);
    }

    const baseY = slideData.exportMeta.showCrest ? 790 : 540;

    ctx.fillStyle = '#B2D933';
    ctx.font = '700 34px "Chakra Petch", sans-serif';
    ctx.fillText(slideData.exportMeta.kicker.toUpperCase(), cx, baseY);

    ctx.fillStyle = '#F2F5F3';
    ctx.font = '700 132px "Chakra Petch", sans-serif';
    ctx.fillText(slideData.exportMeta.bigValue, cx, baseY + 150);

    ctx.fillStyle = '#B2D933';
    ctx.font = '700 50px "Chakra Petch", sans-serif';
    ctx.fillText(slideData.exportMeta.headline, cx, baseY + 235);

    // Highlights list boxes
    if (slideData.exportMeta.rows && slideData.exportMeta.rows.length) {
      let ry = baseY + 310;
      slideData.exportMeta.rows.forEach((row) => {
        roundRectPath(ctx, 110, ry, W - 220, 116, 28);
        ctx.fillStyle = 'rgba(21, 28, 24, 0.92)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = row.accent ? 'rgba(178, 217, 51, 0.55)' : 'rgba(255, 255, 255, 0.12)';
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#F2F5F3';
        ctx.font = '700 34px "Inter", sans-serif';
        ctx.fillText(row.left, 154, ry + 70);

        ctx.textAlign = 'right';
        ctx.fillStyle = row.accent ? '#B2D933' : '#9AABA0';
        ctx.font = '700 38px "Chakra Petch", sans-serif';
        ctx.fillText(row.right, W - 154, ry + 72);

        ry += 140;
      });
    }

    // Bottom caption
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9AABA0';
    ctx.font = '500 34px "Inter", sans-serif';
    drawWrappedLines(ctx, slideData.exportMeta.caption, cx, 1520, W - 220, 48);

    // Footer branding
    drawRailTrack(ctx, 84, 1730, W - 168, 14);
    ctx.fillStyle = '#F2F5F3';
    ctx.font = '700 32px "Chakra Petch", sans-serif';
    ctx.fillText('CÓDIGO VERDE  •  CV 2026 — ALÉM DOS NÚMEROS', cx, 1815);
    ctx.fillStyle = '#6C7D72';
    ctx.font = '600 24px "Inter", sans-serif';
    ctx.fillText('35 jogos  •  18V 11E 6D  •  73 GP  •  38 GC  •  SG +35', cx, 1858);

    return deliverPng(canvas, `cv-wrapped-2026-slide-${String(slideIndex + 1).padStart(2, '0')}.png`, {
      title: 'CV Wrapped 2026',
      text: 'CV Wrapped 2026 — Código Verde 🟢⚫'
    });
  }

  /**
   * Exporta o Card Oficial de Vencedor do CV Awards em PNG 1080 x 1350 (Instagram Feed / WhatsApp)
   */
  async function exportAwardWinnerPng(awardInfo, options) {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    // Background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#070908');
    bg.addColorStop(0.55, '#101812');
    bg.addColorStop(1, '#080b09');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const accentColor = awardInfo.humorous ? '#E5B84B' : '#B2D933';
    const glow = ctx.createRadialGradient(W / 2, 340, 20, W / 2, 340, 560);
    glow.addColorStop(0, awardInfo.humorous ? 'rgba(229, 184, 75, 0.24)' : 'rgba(178, 217, 51, 0.26)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Outer frame
    const pad = 64;
    roundRectPath(ctx, pad, pad, W - pad * 2, H - pad * 2, 52);
    ctx.strokeStyle = awardInfo.humorous ? 'rgba(229, 184, 75, 0.55)' : 'rgba(178, 217, 51, 0.55)';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Official Crest centered top
    try {
      const crest = await loadImage(options.crestPath || 'assets/escudo-cv.png');
      ctx.drawImage(crest, W / 2 - 92, 118, 184, 184);
    } catch (e) {}

    ctx.textAlign = 'center';
    ctx.fillStyle = accentColor;
    ctx.font = '700 32px "Chakra Petch", sans-serif';
    ctx.fillText(`CÓDIGO VERDE AWARDS ${options.season || 2026}`, W / 2, 360);

    drawRailTrack(ctx, 160, 392, W - 320, 14);

    // Category Title
    ctx.fillStyle = '#9AABA0';
    ctx.font = '700 28px "Inter", sans-serif';
    ctx.fillText('VENCEDOR OFICIAL • CATEGORIA', W / 2, 472);

    ctx.fillStyle = '#F2F5F3';
    ctx.font = '700 66px "Chakra Petch", sans-serif';
    ctx.fillText(awardInfo.categoryTitle.toUpperCase(), W / 2, 554);

    // Winner showcase box
    roundRectPath(ctx, 120, 610, W - 240, 286, 36);
    const winGrad = ctx.createLinearGradient(120, 610, W - 120, 896);
    winGrad.addColorStop(0, '#1b261d');
    winGrad.addColorStop(1, '#0d120f');
    ctx.fillStyle = winGrad;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accentColor;
    ctx.stroke();

    // Fit winner name font size cleanly if long (e.g. Gol do Ano description)
    const winnerText = awardInfo.winner.toUpperCase();
    const fontSize = winnerText.length > 22 ? 44 : winnerText.length > 14 ? 64 : 88;
    ctx.fillStyle = accentColor;
    ctx.font = `700 ${fontSize}px "Chakra Petch", sans-serif`;
    if (winnerText.length > 24) {
      drawWrappedLines(ctx, winnerText, W / 2, 725, W - 320, 56);
    } else {
      ctx.fillText(winnerText, W / 2, 756);
    }

    ctx.fillStyle = '#F2F5F3';
    ctx.font = '600 30px "Inter", sans-serif';
    ctx.fillText(awardInfo.subtitle || 'Eleito pelo elenco do Código Verde', W / 2, 848);

    // Mini podium (2nd & 3rd) if available
    if (awardInfo.runnersUp && awardInfo.runnersUp.length) {
      let ry = 955;
      awardInfo.runnersUp.slice(0, 2).forEach((r, idx) => {
        roundRectPath(ctx, 160, ry, W - 320, 82, 20);
        ctx.fillStyle = 'rgba(21, 28, 24, 0.85)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#9AABA0';
        ctx.font = '700 28px "Inter", sans-serif';
        ctx.fillText(`${idx + 2}º lugar  •  ${r.name}`, 196, ry + 51);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#F2F5F3';
        ctx.font = '700 28px "Chakra Petch", sans-serif';
        ctx.fillText(`${r.votes} ${r.votes === 1 ? 'voto' : 'votos'} (${r.pct.toFixed(1).replace('.', ',')}%)`, W - 196, ry + 51);
        ry += 98;
      });
    }

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6C7D72';
    ctx.font = '700 24px "Chakra Petch", sans-serif';
    ctx.fillText(`CV ${options.season || 2026} — ALÉM DOS NÚMEROS  •  CÓDIGO VERDE`, W / 2, H - 106);

    return deliverPng(canvas, `cv-awards-${options.season || 2026}-${slugify(awardInfo.categoryTitle)}.png`, {
      title: `CV Awards — ${awardInfo.categoryTitle}`,
      text: `🏆 ${awardInfo.categoryTitle}: ${awardInfo.winner}`
    });
  }

  window.CVExporter = {
    exportPlayerCardPng,
    exportWrappedSlidePng,
    exportAwardWinnerPng,
    shouldUseNativeShare,
    canShareFiles,
    shareFile
  };
})();
