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
   * Exporta o Card Oficial do Jogador em PNG 1080 x 1440 (4 raridades com molduras IA + OVR + foto Dynamic Image)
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

    const rarity = (options.rarity || 'base').toLowerCase();
    const isIcon = rarity === 'icon';
    const season = options.season || 2026;
    const framePath = options.framePath || `assets/cards/${['base', 'motm', 'tots', 'icon'].includes(rarity) ? rarity : 'base'}.webp`;

    const palette = {
      base: { glow: 'rgba(178, 217, 51, 0.25)', ovr: '#B2D933', accent: '#B2D933', pillBg: 'rgba(8, 13, 10, 0.84)', pillBorder: 'rgba(178, 217, 51, 0.62)', name: '#FFFFFF', sub: 'rgba(242,245,243,0.84)', statVal: '#FFFFFF', statCap: 'rgba(242,245,243,0.70)', line: 'rgba(255,255,255,0.22)', footer: 'rgba(242,245,243,0.58)', badgeBg: 'rgba(6,10,8,0.52)', pos: '#F2F5F3' },
      motm: { glow: 'rgba(245, 200, 66, 0.28)', ovr: '#F7D66D', accent: '#F7D66D', pillBg: 'rgba(14, 10, 6, 0.86)', pillBorder: 'rgba(245, 200, 66, 0.72)', name: '#FFFFFF', sub: 'rgba(242,245,243,0.86)', statVal: '#FFFFFF', statCap: 'rgba(242,245,243,0.72)', line: 'rgba(245,200,66,0.30)', footer: 'rgba(242,245,243,0.58)', badgeBg: 'rgba(6,10,8,0.54)', pos: '#F2F5F3' },
      tots: { glow: 'rgba(72, 132, 240, 0.30)', ovr: '#F6D56F', accent: '#F6D56F', pillBg: 'rgba(8, 14, 26, 0.86)', pillBorder: 'rgba(242, 201, 76, 0.75)', name: '#FFFFFF', sub: 'rgba(242,245,243,0.86)', statVal: '#FFFFFF', statCap: 'rgba(242,245,243,0.74)', line: 'rgba(242,201,76,0.30)', footer: 'rgba(242,245,243,0.58)', badgeBg: 'rgba(8,16,34,0.54)', pos: '#F2F5F3' },
      icon: { glow: 'rgba(235, 210, 150, 0.28)', ovr: '#2B200C', accent: '#5C4418', pillBg: 'rgba(92, 68, 24, 0.14)', pillBorder: 'rgba(92, 68, 24, 0.45)', name: '#1F1709', sub: '#5A441C', statVal: '#1F1709', statCap: '#6B5324', line: 'rgba(92,68,24,0.32)', footer: 'rgba(92,68,24,0.72)', badgeBg: 'rgba(255,250,236,0.82)', pos: '#5C4418' }
    }[rarity] || {};

    // Studio outer backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#070908');
    bgGrad.addColorStop(1, '#0e1410');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const ambient = ctx.createRadialGradient(W / 2, H * 0.38, 60, W / 2, H * 0.38, 640);
    ambient.addColorStop(0, palette.glow);
    ambient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ambient;
    ctx.fillRect(0, 0, W, H);

    // Shield frame bounding box inside 1080x1440
    const cardW = 940;
    const cardH = 1254;
    const cardX = (W - cardW) / 2;
    const cardY = (H - cardH) / 2;

    // 1. Draw AI Shield Frame
    try {
      const frameImg = await loadImage(framePath);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 46;
      ctx.shadowOffsetY = 20;
      ctx.drawImage(frameImg, cardX, cardY, cardW, cardH);
      ctx.restore();
    } catch (e) {
      // Fallback card rectangle if frame fails to load
      ctx.save();
      roundRectPath(ctx, cardX + 40, cardY + 40, cardW - 80, cardH - 80, 64);
      ctx.fillStyle = '#121814';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = palette.ovr;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Dynamic Photo Stage (with smooth top & bottom alpha gradient fade via offscreen canvas)
    const stX = Math.round(cardX + cardW * 0.145);
    const stY = Math.round(cardY + cardH * 0.115);
    const stW = Math.round(cardW * 0.71);
    const stH = Math.round(cardH * 0.455);

    if (player.photoDataUrl) {
      try {
        const photoImg = await loadImage(player.photoDataUrl);
        const off = document.createElement('canvas');
        off.width = stW;
        off.height = stH;
        const octx = off.getContext('2d');
        roundRectPath(octx, 0, 0, stW, stH, { tl: 40, tr: 40, br: 0, bl: 0 });
        octx.clip();
        // Cover with optional zoom + focal point (matches live studio preview!)
        const tf = options.photoTransform || {};
        const imgRatio = photoImg.width / photoImg.height;
        const boxRatio = stW / stH;
        let baseW, baseH;
        if (imgRatio > boxRatio) {
          baseH = stH;
          baseW = baseH * imgRatio;
        } else {
          baseW = stW;
          baseH = baseW / imgRatio;
        }
        let dw, dh, dx, dy;
        if (tf.zoomDelta !== undefined || tf.offsetX !== undefined || tf.offsetY !== undefined) {
          const zoom = Math.max(0.4, Math.min(2.6, 1 + Number(tf.zoomDelta || 0) / 100));
          const offX = Math.max(-100, Math.min(100, Number(tf.offsetX || 0)));
          const offY = Math.max(-100, Math.min(100, Number(tf.offsetY || 0)));
          dw = baseW * zoom;
          dh = baseH * zoom;
          dx = (stW - dw) / 2 + (offX / 100) * (stW * 0.55);
          dy = (stH - dh) / 2 + (offY / 100) * (stH * 0.55);
        } else {
          const zoom = Math.max(0.4, Math.min(2.6, Number(tf.zoom || 1)));
          const posX = tf.posX !== undefined ? Math.max(0, Math.min(100, Number(tf.posX))) / 100 : 0.5;
          const posY = tf.posY !== undefined ? Math.max(0, Math.min(100, Number(tf.posY))) / 100 : 0.12;
          dw = baseW * zoom;
          dh = baseH * zoom;
          dx = (stW - dw) * posX;
          dy = (stH - dh) * posY;
        }
        octx.drawImage(photoImg, dx, dy, dw, dh);
        // Apply smooth top & bottom transparency fade so edges blend inside the shield
        octx.globalCompositeOperation = 'destination-in';
        const fade = octx.createLinearGradient(0, 0, 0, stH);
        fade.addColorStop(0, 'rgba(0,0,0,0)');
        fade.addColorStop(0.08, 'rgba(0,0,0,1)');
        fade.addColorStop(0.66, 'rgba(0,0,0,1)');
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        octx.fillStyle = fade;
        octx.fillRect(0, 0, stW, stH);
        ctx.drawImage(off, stX, stY);
      } catch (e) {
        // Fallback initials drawn below
      }
    } else {
      const cx = stX + stW / 2;
      const cy = stY + stH * 0.46;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 118, 0, Math.PI * 2);
      ctx.fillStyle = isIcon ? 'rgba(255,248,230,0.82)' : 'rgba(8,12,9,0.62)';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = palette.pillBorder;
      ctx.stroke();

      ctx.fillStyle = palette.ovr;
      ctx.font = '700 94px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(options.initials || 'CV', cx, cy + 32);

      ctx.fillStyle = palette.sub;
      ctx.font = '700 24px "Inter", sans-serif';
      ctx.fillText(`ELENCO OFICIAL ${season}`, cx, cy + 166);
      ctx.restore();
    }

    // 3. Top-left OVR + Position + Club Crest column
    const colX = Math.round(cardX + cardW * 0.12);
    const colY = Math.round(cardY + cardH * 0.125);
    const colW = 166;
    const colH = 304;
    ctx.save();
    roundRectPath(ctx, colX, colY, colW, colH, 32);
    ctx.fillStyle = palette.badgeBg;
    ctx.fill();

    const colCx = colX + colW / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.ovr;
    ctx.font = '700 108px "Chakra Petch", sans-serif';
    ctx.fillText(String(options.ovr || 80), colCx, colY + 104);

    ctx.fillStyle = palette.pos;
    ctx.font = '700 36px "Chakra Petch", sans-serif';
    ctx.fillText((player.pos || 'CV').toUpperCase(), colCx, colY + 150);

    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(colCx - 40, colY + 172);
    ctx.lineTo(colCx + 40, colY + 172);
    ctx.stroke();

    try {
      const crest = await loadImage(options.crestPath || 'assets/escudo-cv.png');
      ctx.drawImage(crest, colCx - 46, colY + 190, 92, 92);
    } catch (e) {}
    ctx.restore();

    // 4. Lower Info & 4 Real Stats Block
    const lowerCenterX = W / 2;
    const pillY = Math.round(cardY + cardH * 0.618);
    const rarityLabel = (options.rarityLabel || `BASE ${season}`).toUpperCase();

    ctx.save();
    ctx.font = '800 26px "Inter", sans-serif';
    const pillTextW = ctx.measureText(rarityLabel).width;
    const pillW = Math.min(cardW * 0.68, pillTextW + 56);
    const pillH = 48;
    roundRectPath(ctx, lowerCenterX - pillW / 2, pillY, pillW, pillH, 24);
    ctx.fillStyle = palette.pillBg;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = palette.pillBorder;
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'center';
    ctx.fillText(rarityLabel, lowerCenterX, pillY + 33);

    // Player Name
    ctx.fillStyle = palette.name;
    ctx.font = '700 74px "Chakra Petch", sans-serif';
    ctx.fillText(player.name.toUpperCase(), lowerCenterX, pillY + 124);

    // Subtitle
    ctx.fillStyle = palette.sub;
    ctx.font = '700 27px "Inter", sans-serif';
    ctx.fillText((options.subtitle || `Temporada ${season}`).toUpperCase(), lowerCenterX, pillY + 168);

    // Divider + 4 Real Stats
    const statsTopY = pillY + 206;
    const statsLeft = cardX + cardW * 0.14;
    const statsWidth = cardW * 0.72;
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(statsLeft, statsTopY);
    ctx.lineTo(statsLeft + statsWidth, statsTopY);
    ctx.stroke();

    const pct = options.totalGoals ? ((player.goals / options.totalGoals) * 100).toFixed(1).replace('.', ',') + '%' : '0,0%';
    const gamesNum = Number(player.games);
    const goalsNum = Number(player.goals) || 0;
    const gamesDisplay = (gamesNum > 0 && !(goalsNum > 0 && gamesNum < goalsNum)) ? String(gamesNum) : '—';
    const statItems = (Array.isArray(options.customStats) && options.customStats.length === 4)
      ? options.customStats.map((s) => ({ val: String(s.val || '—'), label: String(s.label || '').toUpperCase() }))
      : [
          { val: String(player.goals ?? 0), label: 'GOLS' },
          { val: gamesDisplay, label: 'JOGOS' },
          { val: player.assists ? String(player.assists) : '—', label: 'ASSIST' },
          { val: pct, label: 'DO TIME' }
        ];

    const colStep = statsWidth / 4;
    statItems.forEach((item, idx) => {
      const cx = statsLeft + colStep * idx + colStep / 2;
      ctx.fillStyle = palette.statVal;
      ctx.font = '700 46px "Chakra Petch", sans-serif';
      ctx.fillText(item.val, cx, statsTopY + 60);
      ctx.fillStyle = palette.statCap;
      ctx.font = '700 21px "Inter", sans-serif';
      ctx.fillText(item.label, cx, statsTopY + 94);
    });

    // Footer inside shield (safely above bottom taper)
    const footerTxt = (options.footerText || `TEMPORADA ${season}  •  CÓDIGO VERDE`).toUpperCase();
    ctx.fillStyle = palette.footer;
    ctx.font = '700 18px "Chakra Petch", sans-serif';
    ctx.fillText(footerTxt, lowerCenterX, cardY + cardH * 0.874);
    ctx.restore();

    const fileTag = rarity === 'base' ? `card-cv-${season}-${slugify(player.name)}.png` : `card-cv-${season}-${rarity}-${slugify(player.name)}.png`;
    return deliverPng(canvas, fileTag, {
      title: `Card ${rarityLabel} — ${player.name}`,
      text: `Card ${rarityLabel} do ${player.name} (OVR ${options.ovr || 80}) — Código Verde ${season} ⚽🟢`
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
