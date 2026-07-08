/**
 * 工艺分析任务卡片 Three.js 3D 交互
 * - 卡片整体 3D 倾斜跟随鼠标
 * - 右侧插图区域独立 Three.js 动态场景
 * - 鼠标进入/移动/离开产生冲击/视差交互
 */
(function () {
  'use strict';

  // 等待 three.js 加载完成
  if (typeof THREE === 'undefined') {
    console.warn('Three.js not loaded, skip 3D card effects');
    return;
  }

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function clamp(value, min, max) {
    if (THREE.MathUtils && THREE.MathUtils.clamp) return THREE.MathUtils.clamp(value, min, max);
    return Math.max(min, Math.min(max, value));
  }

  const cardThemes = [
    {
      selector: '[data-task="b2b-single"], .task-card.blue',
      type: 'b2bSingle',
      baseColor: 0x3b82f6,
      glowColor: 0x60a5fa,
      accentColor: 0x2563eb
    },
    {
      selector: '[data-task="b2b-multi"], .task-card.green',
      type: 'b2bMulti',
      baseColor: 0x10b981,
      glowColor: 0x34d399,
      accentColor: 0x059669,
      b2bColor: 0x3b82f6
    },
    {
      selector: '[data-task="placeholder"][data-process-code="DISPENSE"]',
      type: 'dispense',
      baseColor: 0x8b5cf6,
      glowColor: 0xa78bfa,
      accentColor: 0x7c3aed
    },
    {
      selector: '[data-task="placeholder"][data-process-code="VISION"]',
      type: 'gauge',
      baseColor: 0xf97316,
      glowColor: 0xfdba74,
      accentColor: 0xea580c
    },
    {
      selector: '[data-task="placeholder"][data-process-code="FUTURE-1"]',
      type: 'cubes',
      baseColor: 0x6366f1,
      glowColor: 0xa5b4fc,
      accentColor: 0x4f46e5
    }
  ];

  const scenes = [];
  const clock = new THREE.Clock();

  // 工具：创建发光材质
  function createGlowMaterial(color, opacity) {
    return new THREE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
  }

  // 工具：创建带发光边缘的几何体
  function createGlowLine(geometry, color) {
    return new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.6 })
    );
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    roundRectPath(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = lineWidth || 2;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function createLinearFill(ctx, x0, y0, x1, y1, stops) {
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((stop) => grad.addColorStop(stop[0], stop[1]));
    return grad;
  }

  function drawB2BAssembly(ctx, options) {
    const opt = options || {};
    const alpha = opt.alpha == null ? 1 : opt.alpha;
    const magentaA = opt.magentaA || '#f472d0';
    const magentaB = opt.magentaB || '#c026d3';
    const blueA = opt.blueA || '#93c5fd';
    const blueB = opt.blueB || '#2563eb';
    const cyan = opt.cyan || '#22d3ee';
    const scale = opt.scale || 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.scale(scale, scale);

    ctx.save();
    ctx.globalAlpha *= 0.16;
    ctx.filter = 'blur(7px)';
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(182, 282, 132, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(532, 292, 210, 40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(165, 182);
    ctx.rotate(-23 * Math.PI / 180);
    ctx.translate(-165, -182);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 10;
    const partFill = createLinearFill(ctx, 70, 104, 265, 256, [[0, magentaA], [1, magentaB]]);
    ctx.fillStyle = partFill;
    ctx.strokeStyle = '#86198f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(94, 104);
    ctx.lineTo(230, 104);
    ctx.quadraticCurveTo(247, 104, 247, 121);
    ctx.lineTo(247, 145);
    ctx.quadraticCurveTo(265, 151, 265, 168);
    ctx.lineTo(265, 237);
    ctx.quadraticCurveTo(265, 256, 246, 256);
    ctx.lineTo(89, 256);
    ctx.quadraticCurveTo(70, 256, 70, 237);
    ctx.lineTo(70, 177);
    ctx.quadraticCurveTo(70, 160, 84, 154);
    ctx.lineTo(76, 122);
    ctx.quadraticCurveTo(76, 104, 94, 104);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = 'transparent';

    fillRoundRect(ctx, 100, 142, 132, 76, 12, 'rgba(15, 23, 42, 0.28)', '#334155', 2);
    fillRoundRect(ctx, 113, 153, 106, 10, 5, '#64748b', '#1e293b', 1.5);
    fillRoundRect(ctx, 113, 197, 106, 10, 5, '#64748b', '#1e293b', 1.5);
    for (let i = 0; i < 18; i++) {
      const x = 104 + i * 8;
      fillRoundRect(ctx, x, 166, 4, 22, 2, '#1e293b');
      fillRoundRect(ctx, x, 132, 4, 14, 2, '#1e293b');
      fillRoundRect(ctx, x, 214, 4, 14, 2, '#1e293b');
    }
    fillRoundRect(ctx, 91, 154, 20, 54, 7, '#64748b', '#1e293b', 1.5);
    fillRoundRect(ctx, 222, 154, 20, 54, 7, '#64748b', '#1e293b', 1.5);
    ctx.fillStyle = 'rgba(103, 232, 249, 0.12)';
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(98, 138);
    ctx.lineTo(236, 138);
    ctx.lineTo(244, 178);
    ctx.lineTo(236, 218);
    ctx.lineTo(98, 218);
    ctx.lineTo(90, 178);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(526, 173);
    ctx.rotate(-14 * Math.PI / 180);
    ctx.translate(-526, -173);
    ctx.shadowColor = 'rgba(15, 23, 42, 0.13)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 10;
    fillRoundRect(ctx, 356, 83, 340, 179, 24, createLinearFill(ctx, 356, 83, 696, 262, [[0, blueA], [0.48, '#5b78c7'], [1, blueB]]), '#1e3a8a', 3);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = createLinearFill(ctx, 386, 119, 667, 230, [[0, '#e8eefb'], [1, '#9fb2de']]);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(386, 119);
    ctx.lineTo(667, 119);
    ctx.lineTo(667, 230);
    ctx.lineTo(386, 230);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    fillRoundRect(ctx, 414, 140, 226, 74, 16, 'rgba(15, 23, 42, 0.2)', 'rgba(30, 41, 59, 0.8)', 2);
    fillRoundRect(ctx, 440, 154, 174, 46, 10, 'rgba(226, 232, 240, 0.78)', 'rgba(51, 65, 85, 0.72)', 1.5);
    fillRoundRect(ctx, 430, 130, 194, 8, 4, 'rgba(15, 23, 42, 0.64)');
    fillRoundRect(ctx, 430, 216, 194, 8, 4, 'rgba(15, 23, 42, 0.64)');
    fillRoundRect(ctx, 418, 138, 218, 20, 9, 'rgba(37, 99, 235, 0.28)', 'rgba(30, 64, 175, 0.58)', 1.5);
    fillRoundRect(ctx, 418, 190, 218, 20, 9, 'rgba(37, 99, 235, 0.28)', 'rgba(30, 64, 175, 0.58)', 1.5);

    ctx.fillStyle = '#0f172a';
    for (let i = 0; i < 16; i++) {
      const x = 400 + i * 15;
      ctx.beginPath();
      ctx.arc(x, 124, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, 236, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 20; i++) {
      const x = 434 + i * 10;
      ctx.beginPath();
      ctx.moveTo(x, 137);
      for (let j = 0; j < 8; j++) {
        ctx.lineTo(x + (j % 2 === 0 ? 5 : 0), 145 + j * 8);
      }
      ctx.stroke();
    }

    const gold = createLinearFill(ctx, 384, 134, 669, 212, [[0, '#fde68a'], [1, '#b7791f']]);
    fillRoundRect(ctx, 384, 134, 43, 78, 8, gold, '#92400e', 2);
    fillRoundRect(ctx, 626, 134, 43, 78, 8, gold, '#92400e', 2);
    fillRoundRect(ctx, 378, 100, 304, 18, 8, 'rgba(37, 99, 235, 0.72)', '#1d4ed8', 1.5);
    fillRoundRect(ctx, 378, 230, 304, 18, 8, 'rgba(37, 99, 235, 0.72)', '#1d4ed8', 1.5);
    fillRoundRect(ctx, 444, 76, 164, 28, 8, 'rgba(219, 234, 254, 0.9)', 'rgba(96, 165, 250, 0.8)', 2);
    fillRoundRect(ctx, 470, 103, 112, 18, 6, 'rgba(147, 197, 253, 0.68)', 'rgba(37, 99, 235, 0.5)', 1.5);

    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.36)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(436, 177);
    ctx.lineTo(616, 177);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(219, 234, 254, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(456, 166);
    ctx.lineTo(596, 166);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function createB2BAssemblyTexture(options) {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 390;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawB2BAssembly(ctx, options || {});
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    texture.anisotropy = 4;
    return texture;
  }

  function createAssemblyMesh(options) {
    const texture = createB2BAssemblyTexture(options);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: options && options.opacity != null ? options.opacity : 1,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(3.9, 2.0), material);
  }

  function drawMiniB2BProcess(ctx, x, y, w, h, accent) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w / 260, h / 110);

    fillRoundRect(ctx, 8, 24, 90, 58, 12, createLinearFill(ctx, 8, 24, 98, 82, [[0, '#f472d0'], [1, '#c026d3']]), '#a21caf', 2);
    fillRoundRect(ctx, 27, 40, 50, 26, 6, 'rgba(15, 23, 42, 0.2)', '#334155', 1.4);
    for (let i = 0; i < 10; i++) {
      fillRoundRect(ctx, 22 + i * 6, 32, 3, 10, 2, '#334155');
      fillRoundRect(ctx, 22 + i * 6, 68, 3, 10, 2, '#334155');
    }

    fillRoundRect(ctx, 116, 14, 132, 80, 12, createLinearFill(ctx, 116, 14, 248, 94, [[0, '#93c5fd'], [1, '#2563eb']]), '#1e40af', 2);
    fillRoundRect(ctx, 130, 31, 104, 42, 7, '#e2e8f0', '#334155', 1.4);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const sx = 148 + i * 8;
      ctx.beginPath();
      ctx.moveTo(sx, 34);
      ctx.lineTo(sx + 4, 42);
      ctx.lineTo(sx, 50);
      ctx.lineTo(sx + 4, 58);
      ctx.lineTo(sx, 66);
      ctx.stroke();
    }
    fillRoundRect(ctx, 124, 29, 18, 48, 5, '#fde68a', '#b45309', 1.5);
    fillRoundRect(ctx, 222, 29, 18, 48, 5, '#fde68a', '#b45309', 1.5);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(95, 54);
    ctx.bezierCurveTo(112, 44, 120, 44, 132, 54);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawProductionDevice(ctx, x, y, w, h, palette, title, valueText) {
    const body = createLinearFill(ctx, x, y, x + w, y + h, [[0, palette.bodyA], [1, palette.bodyB]]);
    fillRoundRect(ctx, x, y, w, h, 24, body, palette.stroke, 3);

    fillRoundRect(ctx, x + 18, y + 18, w - 36, 32, 9, 'rgba(255, 255, 255, 0.46)', 'rgba(255, 255, 255, 0.34)', 1);
    ctx.fillStyle = palette.text;
    ctx.font = '700 18px Microsoft YaHei, Arial';
    ctx.fillText(title, x + 30, y + 40);

    fillRoundRect(ctx, x + 22, y + 64, w - 44, h - 116, 18, 'rgba(239, 246, 255, 0.54)', palette.windowStroke, 2);
    ctx.save();
    roundRectPath(ctx, x + 30, y + 72, w - 60, h - 132, 14);
    ctx.clip();
    drawMiniB2BProcess(ctx, x + 40, y + 92, w - 80, h - 160, palette.accent);
    ctx.restore();

    fillRoundRect(ctx, x + 24, y + h - 44, w - 48, 18, 9, 'rgba(15, 23, 42, 0.12)', null, 0);
    fillRoundRect(ctx, x + 28, y + h - 40, (w - 56) * 0.72, 10, 5, palette.accent, null, 0);

    ctx.fillStyle = palette.text;
    ctx.globalAlpha = 0.82;
    ctx.font = '700 13px Microsoft YaHei, Arial';
    ctx.fillText(valueText, x + 30, y + h - 58);
    ctx.globalAlpha = 1;

    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === 1 ? palette.accent : 'rgba(255, 255, 255, 0.68)';
      ctx.beginPath();
      ctx.arc(x + w - 38 - i * 16, y + h - 35, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawB2BMachineComparison(ctx) {
    ctx.clearRect(0, 0, 760, 390);

    ctx.save();
    ctx.globalAlpha = 0.11;
    ctx.filter = 'blur(6px)';
    ctx.fillStyle = '#047857';
    ctx.beginPath();
    ctx.ellipse(213, 310, 126, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(548, 310, 126, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawProductionDevice(
      ctx,
      42,
      58,
      292,
      248,
      {
        bodyA: '#bfdbfe',
        bodyB: '#2563eb',
        stroke: '#1d4ed8',
        windowStroke: 'rgba(37, 99, 235, 0.42)',
        accent: '#38bdf8',
        text: '#0f172a'
      },
      '基准设备',
      'B2B 工艺基线'
    );

    drawProductionDevice(
      ctx,
      424,
      58,
      292,
      248,
      {
        bodyA: '#a7f3d0',
        bodyB: '#059669',
        stroke: '#047857',
        windowStroke: 'rgba(16, 185, 129, 0.42)',
        accent: '#34d399',
        text: '#064e3b'
      },
      '对比设备',
      'B2B 工艺对比'
    );

    ctx.save();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.shadowColor = '#34d399';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(344, 166);
    ctx.bezierCurveTo(374, 130, 394, 130, 416, 166);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(416, 210);
    ctx.bezierCurveTo(392, 246, 370, 246, 344, 210);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.moveTo(416, 166);
    ctx.lineTo(396, 153);
    ctx.lineTo(401, 179);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(344, 210);
    ctx.lineTo(364, 197);
    ctx.lineTo(359, 223);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    fillRoundRect(ctx, 334, 270, 92, 34, 10, 'rgba(255, 255, 255, 0.62)', 'rgba(16, 185, 129, 0.36)', 1.5);
    ctx.fillStyle = '#047857';
    ctx.font = '800 13px Microsoft YaHei, Arial';
    ctx.fillText('差异对比', 355, 292);
  }

  function createMachineComparisonMesh() {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 390;
    drawB2BMachineComparison(canvas.getContext('2d'));
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    texture.anisotropy = 4;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(4.15, 2.13),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
  }

  function createSoftGrid(theme) {
    const group = new THREE.Group();
    const mat = new THREE.LineBasicMaterial({
      color: theme.glowColor,
      transparent: true,
      opacity: 0.08
    });
    for (let i = 0; i < 9; i++) {
      const x = -1.9 + i * 0.48;
      group.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, -1.0, -0.18), new THREE.Vector3(x, 1.0, -0.18)]),
        mat
      ));
    }
    for (let i = 0; i < 5; i++) {
      const y = -0.8 + i * 0.4;
      group.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2.0, y, -0.18), new THREE.Vector3(2.0, y, -0.18)]),
        mat
      ));
    }
    return group;
  }

  function createParticles(theme, count, spreadX, spreadY) {
    const particleGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * spreadX;
      positions[i * 3 + 1] = (Math.random() - 0.5) * spreadY;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return new THREE.Points(
      particleGeo,
      new THREE.PointsMaterial({
        color: theme.glowColor,
        size: 0.045,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending
      })
    );
  }

  function createCanvasVisualTexture(drawFn) {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 390;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawFn(ctx, canvas.width, canvas.height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    texture.anisotropy = 4;
    return texture;
  }

  function drawGlowDot(ctx, x, y, color) {
    const grad = ctx.createRadialGradient(x, y, 0, x, y, 44);
    grad.addColorStop(0, color);
    grad.addColorStop(0.25, color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, 44, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawDispenseVisual(ctx) {
    ctx.save();
    ctx.translate(380, 196);
    ctx.rotate(0.04);
    ctx.shadowColor = 'rgba(124, 58, 237, 0.2)';
    ctx.shadowBlur = 20;
    fillRoundRect(ctx, 96, -138, 62, 96, 14, createLinearFill(ctx, 96, -138, 158, -42, [[0, '#7c3aed'], [1, '#312e81']]), '#4c1d95', 3);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#8b5cf6';
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(126, -42);
    ctx.bezierCurveTo(138, 20, 76, 42, 104, 92);
    ctx.bezierCurveTo(124, 126, 78, 130, 92, 168);
    ctx.stroke();
    ctx.fillStyle = '#8b5cf6';
    [28, 78, 125, 174, 220].forEach((y, idx) => {
      ctx.globalAlpha = idx === 2 ? 0.95 : 0.72;
      ctx.beginPath();
      ctx.arc(100 + Math.sin(idx) * 16, y - 20, idx === 2 ? 18 : 11, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    drawGlowDot(ctx, 90, 102, 'rgba(167, 139, 250, 0.55)');
    ctx.restore();
  }

  function drawVisionVisual(ctx) {
    ctx.save();
    ctx.translate(386, 190);
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-150, 8);
    ctx.lineTo(20, 8);
    ctx.stroke();
    ctx.shadowColor = 'rgba(249, 115, 22, 0.2)';
    ctx.shadowBlur = 18;
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(18, 18, 92, -1.9, 2.12);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(154, 52, 18, 0.45)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(18, 18, 92, -1.9, 2.12);
    ctx.stroke();
    fillRoundRect(ctx, -8, -16, 56, 56, 6, 'rgba(120, 113, 108, 0.38)', 'rgba(120, 113, 108, 0.35)', 2);
    drawGlowDot(ctx, 82, -54, 'rgba(251, 146, 60, 0.45)');
    ctx.restore();
  }

  function drawFutureVisual(ctx) {
    ctx.save();
    ctx.translate(386, 194);
    const cubes = [
      [-132, 12, 50, -0.12],
      [-58, 78, 40, 0.18],
      [32, -38, 48, -0.16],
      [112, 10, 38, 0.22],
      [-8, 74, 44, -0.1],
      [98, 86, 46, 0.14]
    ];
    cubes.forEach((cube, idx) => {
      const [x, y, size, rot] = cube;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.shadowColor = 'rgba(79, 70, 229, 0.2)';
      ctx.shadowBlur = 15;
      fillRoundRect(ctx, -size / 2, -size / 2, size, size, 6, createLinearFill(ctx, -size / 2, -size / 2, size / 2, size / 2, [[0, idx % 2 ? '#818cf8' : '#6366f1'], [1, '#4338ca']]), '#4f46e5', 2);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.48;
      ctx.fillStyle = '#c7d2fe';
      ctx.beginPath();
      ctx.moveTo(-size / 2, -size / 2);
      ctx.lineTo(0, -size * 0.78);
      ctx.lineTo(size / 2, -size / 2);
      ctx.lineTo(0, -size * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    });
    drawGlowDot(ctx, 80, -20, 'rgba(165, 180, 252, 0.42)');
    ctx.restore();
  }

  function buildCanvasVisualScene(theme, drawFn, options) {
    const opt = options || {};
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(opt.width || 3.8, opt.height || 1.95),
      new THREE.MeshBasicMaterial({
        map: createCanvasVisualTexture(drawFn),
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    mesh.position.set(opt.x || 0, opt.y || 0, opt.z || 0.1);
    mesh.userData = { basePos: mesh.position.clone(), baseScale: opt.scale || 1, phase: opt.phase || 0, primary: true };
    mesh.scale.setScalar(mesh.userData.baseScale);
    group.add(mesh);

    const particles = createParticles(theme, opt.particleCount || 10, opt.particleX || 3.0, opt.particleY || 1.25);
    particles.material.opacity = 0.3;
    group.add(particles);
    return { group, cardVisual: mesh, particles };
  }

  function createSolidMaterial(color, emissive, opacity) {
    return new THREE.MeshPhysicalMaterial({
      color: color,
      roughness: 0.24,
      metalness: 0.16,
      clearcoat: 0.55,
      emissive: emissive || color,
      emissiveIntensity: 0.12,
      transparent: opacity != null && opacity < 1,
      opacity: opacity == null ? 1 : opacity
    });
  }

  function addBox(group, options) {
    const geo = new THREE.BoxGeometry(options.w, options.h, options.d);
    const mesh = new THREE.Mesh(geo, createSolidMaterial(options.color, options.emissive, options.opacity));
    mesh.position.set(options.x || 0, options.y || 0, options.z || 0);
    mesh.rotation.set(options.rx || 0, options.ry || 0, options.rz || 0);
    mesh.userData = {
      basePos: mesh.position.clone(),
      baseRot: mesh.rotation.clone(),
      baseScale: options.scale || 1,
      phase: options.phase || 0,
      driftX: options.driftX || 0,
      driftY: options.driftY || 0,
      driftZ: options.driftZ || 0
    };
    mesh.scale.setScalar(mesh.userData.baseScale);
    group.add(mesh);
    if (options.edge !== false) {
      const edge = createGlowLine(geo, options.edgeColor || options.emissive || options.color);
      edge.position.copy(mesh.position);
      edge.rotation.copy(mesh.rotation);
      edge.scale.copy(mesh.scale);
      edge.material.opacity = options.edgeOpacity == null ? 0.32 : options.edgeOpacity;
      mesh.userData.edge = edge;
      group.add(edge);
    }
    return mesh;
  }

  function addPinRow(group, owner, startX, y, z, count, step, color) {
    const pins = [];
    for (let i = 0; i < count; i++) {
      pins.push(addBox(group, {
        w: 0.025,
        h: 0.14,
        d: 0.035,
        x: owner.position.x + startX + i * step,
        y: owner.position.y + y,
        z: owner.position.z + z,
        rz: owner.rotation.z,
        color: color,
        emissive: color,
        edge: false,
        phase: i * 0.08,
        driftY: 0.02
      }));
    }
    return pins;
  }

  function addB2BAssemblyGeometry(group, theme, options) {
    const opt = options || {};
    const scale = opt.scale || 1;
    const offsetX = opt.x || 0;
    const offsetY = opt.y || 0;
    const offsetZ = opt.z || 0;
    const tint = opt.tint || 'blue';
    const parts = [];

    const magenta = tint === 'green' ? 0x10b981 : 0xd946ef;
    const magentaGlow = tint === 'green' ? 0x6ee7b7 : 0xf0abfc;
    const blue = tint === 'green' ? 0x14b8a6 : 0x3b82f6;
    const blueGlow = tint === 'green' ? 0x99f6e4 : 0x93c5fd;

    const cap = addBox(group, {
      w: 0.72 * scale,
      h: 0.5 * scale,
      d: 0.16 * scale,
      x: offsetX - 0.66 * scale,
      y: offsetY + 0.05 * scale,
      z: offsetZ + 0.05,
      rz: -0.34,
      ry: -0.16,
      color: magenta,
      emissive: magentaGlow,
      phase: 0.2,
      driftX: -0.12 * scale,
      driftY: 0.05 * scale,
      driftZ: 0.04
    });
    parts.push(cap);

    parts.push(addBox(group, {
      w: 0.46 * scale, h: 0.22 * scale, d: 0.04 * scale,
      x: cap.position.x, y: cap.position.y, z: cap.position.z + 0.09 * scale,
      rz: cap.rotation.z, ry: cap.rotation.y,
      color: 0x64748b, emissive: 0x94a3b8, phase: 0.35, driftX: -0.08 * scale, edgeOpacity: 0.18
    }));
    parts.push(addBox(group, {
      w: 0.46 * scale, h: 0.045 * scale, d: 0.055 * scale,
      x: cap.position.x, y: cap.position.y + 0.15 * scale, z: cap.position.z + 0.13 * scale,
      rz: cap.rotation.z, ry: cap.rotation.y,
      color: 0x475569, emissive: 0x94a3b8, phase: 0.42, driftX: -0.06 * scale, edgeOpacity: 0.16
    }));
    parts.push(addBox(group, {
      w: 0.46 * scale, h: 0.045 * scale, d: 0.055 * scale,
      x: cap.position.x, y: cap.position.y - 0.15 * scale, z: cap.position.z + 0.13 * scale,
      rz: cap.rotation.z, ry: cap.rotation.y,
      color: 0x475569, emissive: 0x94a3b8, phase: 0.52, driftX: -0.06 * scale, edgeOpacity: 0.16
    }));
    parts.push(...addPinRow(group, cap, -0.24 * scale, 0.0, 0.15 * scale, 12, 0.04 * scale, 0x1e293b));
    parts.push(...addPinRow(group, cap, -0.24 * scale, 0.22 * scale, 0.12 * scale, 12, 0.04 * scale, 0x1e293b));
    parts.push(...addPinRow(group, cap, -0.24 * scale, -0.22 * scale, 0.12 * scale, 12, 0.04 * scale, 0x1e293b));

    const fixture = addBox(group, {
      w: 1.38 * scale,
      h: 0.64 * scale,
      d: 0.18 * scale,
      x: offsetX + 0.58 * scale,
      y: offsetY - 0.02 * scale,
      z: offsetZ,
      rz: -0.18,
      ry: 0.16,
      color: blue,
      emissive: blueGlow,
      phase: 1.0,
      driftX: 0.08 * scale,
      driftY: -0.03 * scale,
      driftZ: 0.03
    });
    parts.push(fixture);

    parts.push(addBox(group, {
      w: 1.06 * scale, h: 0.34 * scale, d: 0.055 * scale,
      x: fixture.position.x, y: fixture.position.y, z: fixture.position.z + 0.12 * scale,
      rz: fixture.rotation.z, ry: fixture.rotation.y,
      color: 0xdbeafe, emissive: blueGlow, opacity: 0.92, phase: 1.08, driftX: 0.04 * scale, edgeOpacity: 0.2
    }));
    parts.push(addBox(group, {
      w: 0.72 * scale, h: 0.18 * scale, d: 0.08 * scale,
      x: fixture.position.x, y: fixture.position.y, z: fixture.position.z + 0.17 * scale,
      rz: fixture.rotation.z, ry: fixture.rotation.y,
      color: 0xe2e8f0, emissive: 0xffffff, opacity: 0.88, phase: 1.2, driftX: 0.03 * scale, edgeOpacity: 0.14
    }));

    for (let i = 0; i < 10; i++) {
      const x = fixture.position.x - 0.32 * scale + i * 0.07 * scale;
      parts.push(addBox(group, {
        w: 0.028 * scale, h: 0.24 * scale, d: 0.035 * scale,
        x: x,
        y: fixture.position.y,
        z: fixture.position.z + 0.23 * scale,
        rz: fixture.rotation.z + (i % 2 === 0 ? 0.2 : -0.2),
        ry: fixture.rotation.y,
        color: 0x0f172a,
        emissive: 0x334155,
        edge: false,
        phase: 1.25 + i * 0.08,
        driftY: 0.02 * scale
      }));
    }

    [-0.55, 0.55].forEach((x, idx) => {
      parts.push(addBox(group, {
        w: 0.16 * scale, h: 0.36 * scale, d: 0.14 * scale,
        x: fixture.position.x + x * scale,
        y: fixture.position.y,
        z: fixture.position.z + 0.2 * scale,
        rz: fixture.rotation.z,
        ry: fixture.rotation.y,
        color: 0xf59e0b,
        emissive: 0xfde68a,
        phase: 1.4 + idx * 0.2,
        driftY: idx === 0 ? 0.03 * scale : -0.03 * scale
      }));
    });

    const railTop = addBox(group, {
      w: 1.16 * scale, h: 0.075 * scale, d: 0.11 * scale,
      x: fixture.position.x,
      y: fixture.position.y + 0.32 * scale,
      z: fixture.position.z + 0.23 * scale,
      rz: fixture.rotation.z,
      ry: fixture.rotation.y,
      color: 0x60a5fa,
      emissive: blueGlow,
      phase: 1.5,
      driftY: 0.025 * scale
    });
    parts.push(railTop);

    return parts;
  }

  function addMachineGeometry(group, theme, options) {
    const opt = options || {};
    const scale = opt.scale || 1;
    const parts = [];
    const bodyColor = opt.color || 0x10b981;
    const glow = opt.glow || 0x6ee7b7;
    const x = opt.x || 0;
    const y = opt.y || 0;
    const z = opt.z || 0;

    const body = addBox(group, {
      w: 1.08 * scale,
      h: 0.72 * scale,
      d: 0.2 * scale,
      x, y, z,
      ry: opt.ry || 0,
      color: bodyColor,
      emissive: glow,
      opacity: opt.opacity || 0.88,
      phase: opt.phase || 0,
      driftY: 0.03 * scale
    });
    parts.push(body);
    parts.push(addBox(group, {
      w: 0.82 * scale,
      h: 0.38 * scale,
      d: 0.055 * scale,
      x,
      y: y + 0.02 * scale,
      z: z + 0.13 * scale,
      ry: opt.ry || 0,
      color: 0xecfeff,
      emissive: glow,
      opacity: 0.78,
      phase: (opt.phase || 0) + 0.1,
      driftY: 0.02 * scale
    }));
    parts.push(...addB2BAssemblyGeometry(group, theme, {
      x: x + 0.02 * scale,
      y: y + 0.01 * scale,
      z: z + 0.18 * scale,
      scale: 0.34 * scale,
      tint: opt.tint || 'green'
    }));
    return parts;
  }

  function buildB2BSingleScene(theme) {
    return buildCanvasVisualScene(theme, function (ctx) {
      drawB2BAssembly(ctx, {
        magentaA: '#f472d0',
        magentaB: '#c026d3',
        blueA: '#93c5fd',
        blueB: '#2563eb',
        cyan: '#22d3ee'
      });
    }, {
      x: 0.18,
      y: 0.02,
      z: 0.12,
      scale: 1.14,
      width: 3.9,
      height: 2.0,
      sparkleX: 0.86,
      sparkleY: -0.04,
      sparkleColor: 0x22d3ee,
      sparkleSize: 0.045,
      ringRadius: 0.16
    });
  }

  function buildB2BMultiScene(theme) {
    return buildCanvasVisualScene(theme, function (ctx) {
      drawB2BMachineComparison(ctx);
    }, {
      x: 0.2,
      y: 0.02,
      z: 0.12,
      scale: 1.1,
      width: 4.15,
      height: 2.13,
      sparkleX: 0.12,
      sparkleY: 0.04,
      sparkleColor: 0x34d399,
      sparkleSize: 0.045,
      ringRadius: 0.16
    });
  }

  // ========== 主题场景构建 ==========

  function buildBarLineScene(theme) {
    const group = new THREE.Group();
    const barCount = 5;
    const bars = [];

    for (let i = 0; i < barCount; i++) {
      const h = 0.9 + Math.random() * 1.3;
      const geo = new THREE.BoxGeometry(0.32, h, 0.32);
      const mat = new THREE.MeshPhysicalMaterial({
        color: theme.baseColor,
        roughness: 0.2,
        metalness: 0.1,
        emissive: theme.glowColor,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.8
      });
      const bar = new THREE.Mesh(geo, mat);
      bar.position.set((i - (barCount - 1) / 2) * 0.65, h / 2 - 0.9, 0);
      bar.userData = { baseY: bar.position.y, baseH: h, phase: i * 0.7 };
      group.add(bar);
      bars.push(bar);

      const edges = createGlowLine(geo, theme.glowColor);
      edges.position.copy(bar.position);
      bar.userData.edge = edges;
      group.add(edges);
    }

    // 波动曲线
    const curvePoints = [];
    for (let i = 0; i <= 32; i++) {
      const x = (i / 32 - 0.5) * 3.6;
      const y = Math.sin(i * 0.5) * 0.28 + 0.5;
      curvePoints.push(new THREE.Vector3(x, y, 0.3));
    }
    const curve = new THREE.CatmullRomCurve3(curvePoints);
    const tubeGeo = new THREE.TubeGeometry(curve, 64, 0.045, 8, false);
    const tubeMat = createGlowMaterial(theme.accentColor, 0.9);
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    group.add(tube);

    // 粒子
    const particleCount = 20;
    const particleGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 4;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 2.2;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 1.5;
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMat = new THREE.PointsMaterial({
      color: theme.glowColor,
      size: 0.08,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    group.add(particles);

    return { group, bars, tube, particles };
  }

  function buildDevicesScene(theme) {
    const group = new THREE.Group();
    const bars = [];
    const devices = [];
    const deviceEdges = [];
    const innerPanels = [];
    const configs = [
      { w: 0.42, h: 0.85, x: -1.05, y: -0.25, z: 0.16, phase: 0 },
      { w: 0.58, h: 1.35, x: 0, y: 0.02, z: 0.34, phase: 1.1 },
      { w: 0.42, h: 0.95, x: 1.05, y: -0.2, z: 0.12, phase: 2.2 }
    ];

    const b2bHeights = [0.7, 1.15, 0.9, 1.3, 0.8];
    b2bHeights.forEach((h, idx) => {
      const geo = new THREE.BoxGeometry(0.16, h, 0.12);
      const mat = new THREE.MeshPhysicalMaterial({
        color: theme.b2bColor || theme.baseColor,
        roughness: 0.25,
        metalness: 0.05,
        emissive: theme.b2bColor || theme.glowColor,
        emissiveIntensity: 0.12,
        transparent: true,
        opacity: 0.22
      });
      const bar = new THREE.Mesh(geo, mat);
      bar.position.set(-1.45 + idx * 0.38, h / 2 - 0.95, -0.22);
      bar.userData = { baseY: bar.position.y, baseH: h, phase: idx * 0.55, subtle: true };
      group.add(bar);
      bars.push(bar);
    });

    const trendPoints = [];
    for (let i = 0; i <= 28; i++) {
      trendPoints.push(new THREE.Vector3((i / 28 - 0.5) * 2.9, Math.sin(i * 0.52) * 0.16 + 0.38, -0.12));
    }
    const trend = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trendPoints), 48, 0.018, 8, false),
      createGlowMaterial(theme.b2bColor || theme.glowColor, 0.42)
    );
    group.add(trend);

    configs.forEach((cfg, idx) => {
      const geo = new THREE.BoxGeometry(cfg.w, cfg.h, 0.18);
      const mat = new THREE.MeshPhysicalMaterial({
        color: theme.baseColor,
        roughness: idx === 1 ? 0.12 : 0.18,
        metalness: 0.18,
        transmission: 0.08,
        thickness: 0.1,
        clearcoat: 0.6,
        emissive: theme.glowColor,
        emissiveIntensity: idx === 1 ? 0.28 : 0.16,
        transparent: true,
        opacity: idx === 1 ? 0.92 : 0.76
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cfg.x, cfg.y, cfg.z);
      mesh.userData = { basePos: mesh.position.clone(), phase: cfg.phase, isPrimary: idx === 1 };
      group.add(mesh);
      devices.push(mesh);

      const inner = new THREE.Mesh(
        new THREE.BoxGeometry(cfg.w - 0.08, cfg.h - 0.08, 0.02),
        new THREE.MeshBasicMaterial({ color: theme.glowColor, transparent: true, opacity: idx === 1 ? 0.2 : 0.12 })
      );
      inner.position.copy(mesh.position);
      inner.position.z += 0.1;
      group.add(inner);
      innerPanels.push(inner);
      mesh.userData.inner = inner;

      const edges = createGlowLine(geo, theme.glowColor);
      edges.position.copy(mesh.position);
      group.add(edges);
      deviceEdges.push(edges);
      mesh.userData.edge = edges;
    });

    const connector = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-1.05, 0.22, 0.22),
          new THREE.Vector3(-0.45, 0.72, 0.32),
          new THREE.Vector3(0, 0.82, 0.42),
          new THREE.Vector3(0.45, 0.68, 0.32),
          new THREE.Vector3(1.05, 0.28, 0.22)
        ]),
        64,
        0.018,
        8,
        false
      ),
      createGlowMaterial(theme.glowColor, 0.55)
    );
    group.add(connector);

    const signalNode = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 20, 20),
      createGlowMaterial(theme.glowColor, 0.95)
    );
    signalNode.position.set(0, 0.05, 0.58);
    group.add(signalNode);

    const rings = [];
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.26 + i * 0.17, 0.012, 12, 48),
        createGlowMaterial(theme.glowColor, 0.36 - i * 0.1)
      );
      ring.position.copy(signalNode.position);
      ring.rotation.x = Math.PI / 2;
      ring.userData = { phase: i * 1.5 };
      group.add(ring);
      rings.push(ring);
    }

    const particleCount = 16;
    const particleGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 3.1;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 1.7 + 0.15;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(
      particleGeo,
      new THREE.PointsMaterial({
        color: theme.glowColor,
        size: 0.055,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending
      })
    );
    group.add(particles);

    return { group, bars, trend, devices, deviceEdges, innerPanels, connector, signalNode, rings, particles };
  }

  function buildDispenseScene(theme) {
    const group = new THREE.Group();

    // 喷嘴
    const nozzleGeo = new THREE.CylinderGeometry(0.15, 0.08, 0.7, 16);
    const nozzleMat = new THREE.MeshStandardMaterial({ color: theme.baseColor, roughness: 0.3, metalness: 0.4 });
    const nozzle = new THREE.Mesh(nozzleGeo, nozzleMat);
    nozzle.position.set(0, 0.8, 0);
    group.add(nozzle);

    // 胶滴
    const droplets = [];
    for (let i = 0; i < 6; i++) {
      const geo = new THREE.SphereGeometry(0.06 + Math.random() * 0.04, 12, 12);
      const mat = new THREE.MeshPhysicalMaterial({
        color: theme.glowColor,
        roughness: 0.1,
        metalness: 0,
        transmission: 0.6,
        thickness: 0.2
      });
      const drop = new THREE.Mesh(geo, mat);
      drop.position.set((Math.random() - 0.5) * 0.15, 0.35 - i * 0.22, (Math.random() - 0.5) * 0.1);
      drop.userData = { baseY: drop.position.y, speed: 0.3 + Math.random() * 0.3 };
      group.add(drop);
      droplets.push(drop);
    }

    // 胶线
    const pathGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.45, 0),
        new THREE.Vector3(0.2, -0.1, 0),
        new THREE.Vector3(-0.15, -0.5, 0),
        new THREE.Vector3(0.1, -0.9, 0)
      ]),
      32, 0.03, 8, false
    );
    const pathMat = new THREE.MeshBasicMaterial({ color: theme.accentColor, transparent: true, opacity: 0.7 });
    group.add(new THREE.Mesh(pathGeo, pathMat));

    return { group, droplets, nozzle };
  }

  function buildGaugeScene(theme) {
    const group = new THREE.Group();

    // 外环
    const ringGeo = new THREE.TorusGeometry(0.8, 0.08, 16, 64, Math.PI * 1.6);
    const ringMat = new THREE.MeshStandardMaterial({
      color: theme.baseColor,
      roughness: 0.2,
      metalness: 0.3,
      emissive: theme.glowColor,
      emissiveIntensity: 0.2
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.z = Math.PI * 1.2;
    group.add(ring);

    // 进度弧
    const arcGeo = new THREE.TorusGeometry(0.8, 0.1, 16, 48, Math.PI * 1.0);
    const arcMat = new THREE.MeshBasicMaterial({ color: theme.accentColor, transparent: true, opacity: 0.9 });
    const arc = new THREE.Mesh(arcGeo, arcMat);
    arc.rotation.z = Math.PI * 1.2;
    group.add(arc);

    // 中心块
    const centerGeo = new THREE.BoxGeometry(0.5, 0.5, 0.12);
    const centerMat = new THREE.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.4 });
    const center = new THREE.Mesh(centerGeo, centerMat);
    group.add(center);

    // 扫描线
    const scanGeo = new THREE.PlaneGeometry(1.8, 0.02);
    const scanMat = new THREE.MeshBasicMaterial({ color: theme.glowColor, transparent: true, opacity: 0.6, side: THREE.DoubleSide });
    const scan = new THREE.Mesh(scanGeo, scanMat);
    scan.position.set(0, 0.2, 0.1);
    group.add(scan);

    return { group, ring, arc, scan };
  }

  function buildCubesScene(theme) {
    const group = new THREE.Group();
    const cubes = [];
    const positions = [
      { x: -0.8, y: 0.3, z: 0.2 },
      { x: 0.1, y: 0.7, z: 0 },
      { x: 0.9, y: 0.4, z: 0.3 },
      { x: -0.9, y: -0.5, z: 0 },
      { x: 0.0, y: -0.6, z: 0.2 },
      { x: 0.85, y: -0.45, z: 0.1 }
    ];

    positions.forEach((pos, idx) => {
      const s = 0.25 + Math.random() * 0.15;
      const geo = new THREE.BoxGeometry(s, s, s);
      const mat = new THREE.MeshStandardMaterial({
        color: idx % 2 === 0 ? theme.baseColor : theme.glowColor,
        roughness: 0.2,
        metalness: 0.2,
        emissive: theme.glowColor,
        emissiveIntensity: 0.15
      });
      const cube = new THREE.Mesh(geo, mat);
      cube.position.set(pos.x, pos.y, pos.z);
      cube.rotation.set(Math.random(), Math.random(), Math.random());
      cube.userData = { basePos: cube.position.clone(), rotSpeed: 0.3 + Math.random() * 0.5, phase: idx };
      group.add(cube);
      cubes.push(cube);

      const edges = createGlowLine(geo, theme.accentColor);
      edges.position.copy(cube.position);
      edges.rotation.copy(cube.rotation);
      group.add(edges);
      cube.userData.edge = edges;
    });

    return { group, cubes };
  }

  function buildScene(theme) {
    switch (theme.type) {
      case 'b2bSingle': return buildB2BSingleScene(theme);
      case 'b2bMulti': return buildB2BMultiScene(theme);
      case 'barLine': return buildBarLineScene(theme);
      case 'devices': return buildDevicesScene(theme);
      case 'dispense':
        return buildCanvasVisualScene(theme, drawDispenseVisual, {
          x: 0.18,
          y: 0,
          scale: 1,
          width: 3.15,
          height: 2.0,
          sparkleX: 0.42,
          sparkleY: 0.18,
          sparkleColor: 0xa78bfa
        });
      case 'gauge':
        return buildCanvasVisualScene(theme, drawVisionVisual, {
          x: 0.12,
          y: -0.02,
          scale: 1.02,
          width: 3.3,
          height: 2.05,
          sparkleX: 0.52,
          sparkleY: -0.22,
          sparkleColor: 0xfb923c
        });
      case 'cubes':
        return buildCanvasVisualScene(theme, drawFutureVisual, {
          x: 0.08,
          y: 0,
          scale: 1.02,
          width: 3.25,
          height: 2.0,
          sparkleX: 0.42,
          sparkleY: -0.08,
          sparkleColor: 0xa5b4fc
        });
      default: return { group: new THREE.Group() };
    }
  }

  // ========== 单个卡片初始化 ==========

  function initCard(card, theme) {
    const illustration = card.querySelector('.card-illustration');
    if (!illustration) return;

    // 创建 canvas 替换或覆盖在 SVG 之上
    const canvas = document.createElement('canvas');
    canvas.className = 'three-canvas';
    illustration.classList.add('has-three-canvas');
    illustration.appendChild(canvas);

    const rect = illustration.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);

    const scene = new THREE.Scene();
    scene.background = null; // 透明

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.z = 4.2;

    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (renderer.outputColorSpace !== undefined && THREE.SRGBColorSpace !== undefined) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }

    // 灯光
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(2, 3, 4);
    scene.add(dirLight);

    const pointLight = new THREE.PointLight(theme.glowColor, 1.2, 10);
    pointLight.position.set(0, 0, 2);
    scene.add(pointLight);

    const built = buildScene(theme);
    scene.add(built.group);

    const state = {
      card,
      canvas,
      scene,
      camera,
      renderer,
      pointLight,
      built,
      mouse: { x: 0, y: 0 },
      targetTilt: { x: 0, y: 0 },
      currentTilt: { x: 0, y: 0 },
      hover: 0,
      targetHover: 0,
      burst: 0,
      timeOffset: Math.random() * 100
    };

    scenes.push(state);

    // 鼠标事件
    function onMouseMove(e) {
      const rect = card.getBoundingClientRect();
      const x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      const y = clamp((e.clientY - rect.top) / rect.height, 0, 1);
      state.mouse.x = x;
      state.mouse.y = y;
      state.targetTilt.x = (y - 0.5) * -1; // rotateX
      state.targetTilt.y = (x - 0.5) * 1;  // rotateY
      state.targetHover = 1;

      // 场景光随鼠标移动
      const ndcX = (x - 0.5) * 3;
      const ndcY = -(y - 0.5) * 2;
      pointLight.position.x = ndcX;
      pointLight.position.y = ndcY;
    }

    function onMouseEnter() {
      state.targetHover = 1;
      state.burst = 1;
    }

    function onMouseLeave() {
      state.targetHover = 0;
      state.targetTilt.x = 0;
      state.targetTilt.y = 0;
      pointLight.position.set(0, 0, 2);
    }

    card.addEventListener('mousemove', onMouseMove);
    card.addEventListener('mouseenter', onMouseEnter);
    card.addEventListener('mouseleave', onMouseLeave);

    // 点击时触发冲击波（与 WPF 消息共存）
    card.addEventListener('mousedown', () => {
      state.burst = 1;
    });
  }

  // ========== 动画循环 ==========

  function animateScene(state, elapsed, delta) {
    const t = elapsed + state.timeOffset;
    const built = state.built;

    // 平滑过渡 hover 与 tilt
    state.hover += (state.targetHover - state.hover) * 0.16;
    state.currentTilt.x += (state.targetTilt.x - state.currentTilt.x) * 0.14;
    state.currentTilt.y += (state.targetTilt.y - state.currentTilt.y) * 0.14;

    // 同单机看板保持低幅倾斜，避免 WebView2 文本因缩放或亚像素位移发虚。
    const lift = Math.round(state.hover * -2);
    state.card.style.transform = `perspective(1000px) rotateX(${state.currentTilt.x.toFixed(2)}deg) rotateY(${state.currentTilt.y.toFixed(2)}deg) translateY(${lift}px)`;

    // 冲击波衰减
    state.burst = Math.max(0, state.burst - delta * 2.15);

    // 场景整体轻微旋转
    built.group.rotation.y = Math.sin(t * 0.3) * 0.08 + state.currentTilt.y * 0.015;
    built.group.rotation.x = Math.cos(t * 0.25) * 0.04 + state.currentTilt.x * 0.015;

    // 根据类型更新动画
    if (built.cardVisual) {
      const visual = built.cardVisual;
      const basePos = visual.userData.basePos;
      const baseScale = visual.userData.baseScale || 1;
      const wobble = Math.sin(t * 3.4) * 0.018 * state.hover;
      const burstScale = state.burst * 0.1;
      visual.position.x = basePos.x + Math.cos(t * 0.5) * 0.012 + state.hover * 0.024;
      visual.position.y = basePos.y + Math.sin(t * 0.72) * 0.024 - state.hover * 0.018;
      visual.rotation.x = Math.cos(t * 0.45) * 0.025 + state.currentTilt.x * 0.012;
      visual.rotation.y = Math.sin(t * 0.55) * 0.04 + state.currentTilt.y * 0.014;
      visual.rotation.z = Math.sin(t * 0.36) * 0.012;
      visual.scale.set(baseScale * (1 + state.hover * 0.045 + burstScale), baseScale * (1 + state.hover * 0.028 + burstScale * 0.82 + wobble), baseScale);

      if (built.particles) {
        built.particles.rotation.y = t * 0.1 + state.hover * 0.15;
        built.particles.material.opacity = 0.25 + state.hover * 0.32 + state.burst * 0.16;
      }
    }

    if (built.modelParts) {
      built.modelParts.forEach((part, idx) => {
        const phase = part.userData.phase || idx * 0.1;
        const basePos = part.userData.basePos;
        const baseRot = part.userData.baseRot;
        const baseScale = part.userData.baseScale || 1;
        const dockPulse = Math.sin(t * 1.2 + phase) * 0.018;
        part.position.x = basePos.x + Math.cos(t * 0.55 + phase) * 0.008 + state.hover * part.userData.driftX + state.burst * part.userData.driftX * 0.5;
        part.position.y = basePos.y + dockPulse + state.hover * part.userData.driftY + state.burst * part.userData.driftY * 0.5;
        part.position.z = basePos.z + Math.sin(t * 0.45 + phase) * 0.01 + state.hover * part.userData.driftZ + state.burst * part.userData.driftZ * 0.5;
        part.rotation.x = baseRot.x + Math.sin(t * 0.7 + phase) * 0.018 + state.currentTilt.x * 0.012;
        part.rotation.y = baseRot.y + Math.cos(t * 0.6 + phase) * 0.022 + state.currentTilt.y * 0.014;
        part.rotation.z = baseRot.z + Math.sin(t * 0.5 + phase) * 0.012;
        part.scale.setScalar(baseScale * (1 + state.hover * 0.018 + state.burst * 0.055));
        if (part.userData.edge) {
          part.userData.edge.position.copy(part.position);
          part.userData.edge.rotation.copy(part.rotation);
          part.userData.edge.scale.copy(part.scale);
          part.userData.edge.material.opacity = 0.24 + state.hover * 0.18 + state.burst * 0.12;
        }
      });
      if (built.scanLine) {
        built.scanLine.position.x = -1.35 + ((t * 0.55) % 2.7);
        built.scanLine.material.opacity = 0.12 + state.hover * 0.18 + state.burst * 0.16;
      }
      if (built.connector) {
        built.connector.rotation.z = Math.sin(t * 0.32) * 0.02;
        built.connector.material.opacity = 0.34 + state.hover * 0.28 + state.burst * 0.2;
      }
      if (built.pulseRings) {
        built.pulseRings.forEach((ring, idx) => {
          const pulse = 1 + ((t * 0.42 + ring.userData.phase) % 1) * 0.45;
          ring.scale.setScalar(pulse + state.hover * 0.1 + state.burst * 0.18);
          ring.material.opacity = Math.max(0.1, 0.38 - idx * 0.08 - (pulse - 1) * 0.3 + state.hover * 0.12);
          ring.rotation.z = t * (0.42 + idx * 0.08);
        });
      }
      if (built.comparisonNodes) {
        built.comparisonNodes.forEach((node) => {
          node.position.y = node.userData.basePos.y + Math.sin(t * 1.7 + node.userData.phase) * 0.035;
          node.scale.setScalar(1 + Math.sin(t * 2.1 + node.userData.phase) * 0.08 + state.hover * 0.12 + state.burst * 0.16);
        });
      }
      if (built.particles) {
        built.particles.rotation.y = t * 0.06;
        built.particles.material.opacity = 0.24 + state.hover * 0.22 + state.burst * 0.1;
      }
    }

    if (built.b2bAssemblies) {
      built.b2bAssemblies.forEach((assembly, idx) => {
        const phase = assembly.userData.phase || idx;
        const basePos = assembly.userData.basePos;
        const baseScale = assembly.userData.baseScale || 1;
        assembly.position.y = basePos.y + Math.sin(t * 0.9 + phase) * 0.025 + state.hover * 0.025;
        assembly.position.x = basePos.x + Math.cos(t * 0.45 + phase) * 0.01;
        assembly.rotation.y = Math.sin(t * 0.55 + phase) * (assembly.userData.primary ? 0.045 : 0.03) + state.currentTilt.y * 0.015;
        assembly.rotation.x = Math.cos(t * 0.5 + phase) * 0.025 + state.currentTilt.x * 0.012;
        assembly.scale.setScalar(baseScale * (1 + state.hover * (assembly.userData.primary ? 0.025 : 0.015) + state.burst * (assembly.userData.primary ? 0.06 : 0.035)));
        if (assembly.material) {
          assembly.material.opacity = assembly.userData.primary ? 1 : 0.72 + state.hover * 0.08;
        }
      });
      if (built.scanLine) {
        built.scanLine.position.x = -1.55 + ((t * 0.42) % 3.1);
        built.scanLine.material.opacity = 0.08 + state.hover * 0.08 + state.burst * 0.08;
      }
      if (built.connector) {
        built.connector.rotation.z = Math.sin(t * 0.32) * 0.02;
        built.connector.material.opacity = 0.34 + state.hover * 0.2 + state.burst * 0.18;
      }
      if (built.pulseRings) {
        built.pulseRings.forEach((ring, idx) => {
          const pulse = 1 + ((t * 0.38 + ring.userData.phase) % 1) * 0.42;
          ring.scale.setScalar(pulse + state.hover * 0.08 + state.burst * 0.16);
          ring.material.opacity = Math.max(0.08, 0.36 - idx * 0.08 - (pulse - 1) * 0.32 + state.hover * 0.08);
          ring.rotation.z = t * (0.35 + idx * 0.07);
        });
      }
      if (built.comparisonNodes) {
        built.comparisonNodes.forEach((node) => {
          node.position.y = node.userData.basePos.y + Math.sin(t * 1.6 + node.userData.phase) * 0.035;
          node.scale.setScalar(1 + Math.sin(t * 2.1 + node.userData.phase) * 0.08 + state.burst * 0.16);
        });
      }
      if (built.grid) {
        built.grid.rotation.z = Math.sin(t * 0.2) * 0.01;
      }
      if (built.particles) {
        built.particles.rotation.y = t * 0.05;
        built.particles.material.opacity = 0.18 + state.hover * 0.14 + state.burst * 0.08;
      }
    }

    if (built.bars) {
      built.bars.forEach((bar) => {
        const hScale = 1 + Math.sin(t * 1.5 + bar.userData.phase) * 0.08 + state.hover * 0.1 + state.burst * 0.25;
        bar.scale.y = hScale;
        bar.position.y = bar.userData.baseY + (hScale - 1) * bar.userData.baseH * 0.5;
        if (bar.userData.edge) {
          bar.userData.edge.position.copy(bar.position);
          bar.userData.edge.scale.y = hScale;
        }
      });
      if (built.particles) {
        built.particles.rotation.y = t * 0.08;
        built.particles.material.opacity = 0.5 + state.hover * 0.3 + state.burst * 0.15;
      }
    }

    if (built.devices) {
      built.devices.forEach((dev) => {
        dev.position.y = dev.userData.basePos.y + Math.sin(t * 1.2 + dev.userData.phase) * 0.06 + state.hover * 0.05;
        dev.rotation.y = Math.sin(t * 0.5 + dev.userData.phase) * 0.08;
        dev.scale.setScalar(dev.userData.isPrimary ? 1 + state.burst * 0.08 : 1 + state.burst * 0.04);
        if (dev.userData.inner) {
          dev.userData.inner.position.copy(dev.position);
          dev.userData.inner.position.z += 0.1;
          dev.userData.inner.rotation.copy(dev.rotation);
          dev.userData.inner.scale.copy(dev.scale);
        }
        if (dev.userData.edge) {
          dev.userData.edge.position.copy(dev.position);
          dev.userData.edge.rotation.copy(dev.rotation);
          dev.userData.edge.scale.copy(dev.scale);
        }
      });
      if (built.trend) built.trend.rotation.z = Math.sin(t * 0.25) * 0.02;
      if (built.connector) built.connector.rotation.z = Math.sin(t * 0.3) * 0.025;
      if (built.signalNode) {
        built.signalNode.scale.setScalar(1 + Math.sin(t * 2.2) * 0.08 + state.hover * 0.12 + state.burst * 0.22);
      }
      if (built.rings) {
        built.rings.forEach((ring, idx) => {
          ring.scale.setScalar(1 + Math.sin(t * 1.6 + ring.userData.phase) * 0.12 + idx * 0.04 + state.hover * 0.08);
          ring.rotation.z = t * (0.35 + idx * 0.08);
        });
      }
    }

    if (built.droplets) {
      built.droplets.forEach((drop) => {
        const cycle = (t * drop.userData.speed + drop.position.x * 3) % 2;
        drop.position.y = drop.userData.baseY - cycle * 0.6;
        drop.scale.setScalar(1 + state.hover * 0.2 + state.burst * 0.3);
      });
    }

    if (built.gauge) {
      built.ring.rotation.z = Math.PI * 1.2 + t * 0.05;
      built.arc.scale.setScalar(1 + state.hover * 0.05 + state.burst * 0.2);
      built.scan.position.y = 0.2 + Math.sin(t * 2) * 0.35;
    }

    if (built.cubes) {
      built.cubes.forEach((cube) => {
        cube.rotation.x += cube.userData.rotSpeed * delta * 0.5;
        cube.rotation.y += cube.userData.rotSpeed * delta * 0.3;
        cube.position.y = cube.userData.basePos.y + Math.sin(t + cube.userData.phase) * 0.08 + state.hover * 0.05;
        if (cube.userData.edge) {
          cube.userData.edge.position.copy(cube.position);
          cube.userData.edge.rotation.copy(cube.rotation);
        }
      });
    }

    state.renderer.render(state.scene, state.camera);
  }

  function animate() {
    requestAnimationFrame(animate);
    const delta = clock.getDelta();
    const elapsed = clock.getElapsedTime();
    scenes.forEach((s) => animateScene(s, elapsed, delta));
  }

  // ========== 初始化入口 ==========

  function init() {
    cardThemes.forEach((theme) => {
      const card = document.querySelector(theme.selector);
      if (card) initCard(card, theme);
    });

    // 窗口大小变化时重新适配
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        scenes.forEach((state) => {
          const rect = state.canvas.parentElement.getBoundingClientRect();
          const w = Math.max(1, rect.width);
          const h = Math.max(1, rect.height);
          state.camera.aspect = w / h;
          state.camera.updateProjectionMatrix();
          state.renderer.setSize(w, h);
        });
      }, 100);
    });

    if (!reducedMotion) {
      animate();
    } else {
      scenes.forEach((s) => s.renderer.render(s.scene, s.camera));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
