/**
 * B2B 多设备对比 Dashboard 3D 效果
 * - 有 .card-illustration 的卡片内渲染独立 Three.js 场景
 * - 所有 dashboard-card 都有轻微的 perspective 倾斜
 * - 鼠标在卡片内移动时，场景光影和卡片角度会跟随变化
 */
(function () {
  'use strict';

  if (typeof THREE === 'undefined') {
    console.warn('Three.js not loaded, skip process comparison dashboard 3D effects');
    return;
  }

  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var scenes = [];
  var clock = new THREE.Clock();

  function clamp(value, min, max) {
    if (THREE.MathUtils && THREE.MathUtils.clamp) return THREE.MathUtils.clamp(value, min, max);
    return Math.max(min, Math.min(max, value));
  }

  function createGlowMaterial(color, opacity) {
    return new THREE.MeshBasicMaterial({
      color: color,
      transparent: true,
      opacity: opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
  }

  function createGlowLine(geometry, color) {
    return new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.5 })
    );
  }

  // ========== 各卡片主题场景 ==========

  function buildOverviewScene(theme) {
    var group = new THREE.Group();
    var bars = [];
    var barCount = 5;

    for (var i = 0; i < barCount; i++) {
      var h = 0.8 + Math.random() * 1.2;
      var geo = new THREE.BoxGeometry(0.3, h, 0.3);
      var mat = new THREE.MeshPhysicalMaterial({
        color: theme.baseColor,
        roughness: 0.2,
        metalness: 0.1,
        emissive: theme.glowColor,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.8
      });
      var bar = new THREE.Mesh(geo, mat);
      bar.position.set((i - (barCount - 1) / 2) * 0.7, h / 2 - 0.9, 0);
      bar.userData = { baseY: bar.position.y, baseH: h, phase: i * 0.7 };
      group.add(bar);
      bars.push(bar);

      var edges = createGlowLine(geo, theme.glowColor);
      edges.position.copy(bar.position);
      bar.userData.edge = edges;
      group.add(edges);
    }

    var particleCount = 20;
    var particleGeo = new THREE.BufferGeometry();
    var positions = new Float32Array(particleCount * 3);
    for (var k = 0; k < particleCount; k++) {
      positions[k * 3] = (Math.random() - 0.5) * 4;
      positions[k * 3 + 1] = (Math.random() - 0.5) * 2.2;
      positions[k * 3 + 2] = (Math.random() - 0.5) * 1.5;
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    var particles = new THREE.Points(particleGeo, createGlowMaterial(theme.glowColor, 0.65));
    group.add(particles);

    return { group: group, bars: bars, particles: particles };
  }

  function buildMachinesScene(theme) {
    var group = new THREE.Group();

    var blocks = [];
    var blockPositions = [-1.0, -0.2, 0.6];
    for (var i = 0; i < blockPositions.length; i++) {
      var geo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
      var mat = new THREE.MeshPhysicalMaterial({
        color: theme.baseColor,
        roughness: 0.2,
        metalness: 0.15,
        emissive: theme.glowColor,
        emissiveIntensity: 0.2,
        transparent: true,
        opacity: 0.75
      });
      var block = new THREE.Mesh(geo, mat);
      block.position.set(blockPositions[i], (Math.random() - 0.5) * 0.4, 0);
      block.userData = { baseY: block.position.y, phase: i * 1.2 };
      group.add(block);
      blocks.push(block);

      var edges = createGlowLine(geo, theme.glowColor);
      edges.position.copy(block.position);
      block.userData.edge = edges;
      group.add(edges);
    }

    var linePoints = [];
    for (var lp = 0; lp <= 20; lp++) {
      linePoints.push(new THREE.Vector3((lp / 20 - 0.5) * 3.0, Math.sin(lp * 0.5) * 0.15, 0.25));
    }
    var lineGeo = new THREE.BufferGeometry().setFromPoints(linePoints);
    var line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: theme.accentColor, transparent: true, opacity: 0.5 }));
    group.add(line);

    var particleCount = 16;
    var particleGeo = new THREE.BufferGeometry();
    var positions = new Float32Array(particleCount * 3);
    for (var p = 0; p < particleCount; p++) {
      positions[p * 3] = (Math.random() - 0.5) * 3.8;
      positions[p * 3 + 1] = (Math.random() - 0.5) * 2.2;
      positions[p * 3 + 2] = (Math.random() - 0.5) * 1.5;
    }
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    var particles = new THREE.Points(particleGeo, createGlowMaterial(theme.glowColor, 0.55));
    group.add(particles);

    return { group: group, blocks: blocks, line: line, particles: particles };
  }

  function buildInsightScene(theme) {
    var group = new THREE.Group();

    var rings = [];
    for (var i = 0; i < 4; i++) {
      var ringGeo = new THREE.TorusGeometry(0.55 + i * 0.3, 0.05, 16, 64);
      var ring = new THREE.Mesh(ringGeo, createGlowMaterial(i % 2 === 0 ? theme.accentColor : theme.glowColor, 0.55 - i * 0.08));
      ring.position.set(0, 0, -0.4);
      ring.userData = { phase: i * 0.9 };
      group.add(ring);
      rings.push(ring);
    }

    var centerGeo = new THREE.SphereGeometry(0.25, 32, 32);
    var centerMat = new THREE.MeshPhysicalMaterial({
      color: theme.baseColor,
      roughness: 0.1,
      metalness: 0.1,
      emissive: theme.glowColor,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.8
    });
    var center = new THREE.Mesh(centerGeo, centerMat);
    center.position.set(0, 0, 0.1);
    group.add(center);

    var nodes = [];
    for (var n = 0; n < 5; n++) {
      var nodeGeo = new THREE.SphereGeometry(0.09, 16, 16);
      var node = new THREE.Mesh(nodeGeo, createGlowMaterial(theme.accentColor, 0.9));
      node.userData = { angle: n * 1.25, radius: 1.15 + Math.random() * 0.25, speed: 0.5 + Math.random() * 0.4, phase: n };
      group.add(node);
      nodes.push(node);
    }

    return { group: group, rings: rings, center: center, nodes: nodes };
  }

  function buildScene(theme) {
    switch (theme.type) {
      case 'overview': return buildOverviewScene(theme);
      case 'machines': return buildMachinesScene(theme);
      case 'insight': return buildInsightScene(theme);
      default: return { group: new THREE.Group() };
    }
  }

  // ========== 卡片倾斜绑定（所有 dashboard-card 共享） ==========

  function bindCardTilt(card, sceneState) {
    if (!card) return;
    var surface = card.querySelector('.card-surface');
    if (!surface) {
      surface = card;
    }
    surface.style.transformStyle = 'preserve-3d';
    surface.style.willChange = 'transform';

    var current = { tiltX: 0, tiltY: 0, hover: 0, burst: 0 };

    function onMove(e) {
      var rect = card.getBoundingClientRect();
      var x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      var y = clamp((e.clientY - rect.top) / rect.height, 0, 1);
      card.dataset.tiltX = ((y - 0.5) * -1).toFixed(3);
      card.dataset.tiltY = ((x - 0.5) * 1).toFixed(3);

      if (sceneState) {
        sceneState.mouse.x = x;
        sceneState.mouse.y = y;
        sceneState.targetTilt.x = (y - 0.5) * -1;
        sceneState.targetTilt.y = (x - 0.5) * 1;
        sceneState.targetHover = 1;
        if (sceneState.pointLight) {
          sceneState.pointLight.position.x = (x - 0.5) * 3;
          sceneState.pointLight.position.y = -(y - 0.5) * 2;
        }
      }
    }

    function onEnter() {
      card.classList.add('card-hover');
      current.burst = 1;
      if (sceneState) {
        sceneState.targetHover = 1;
        sceneState.burst = 1;
      }
    }

    function onLeave() {
      card.classList.remove('card-hover');
      card.dataset.tiltX = '0';
      card.dataset.tiltY = '0';
      if (sceneState) {
        sceneState.targetHover = 0;
        sceneState.targetTilt.x = 0;
        sceneState.targetTilt.y = 0;
        if (sceneState.pointLight) sceneState.pointLight.position.set(0, 0, 2);
      }
    }

    function onDown() {
      current.burst = 1;
      if (sceneState) sceneState.burst = 1;
    }

    card.addEventListener('mousemove', onMove);
    card.addEventListener('mouseenter', onEnter);
    card.addEventListener('mouseleave', onLeave);
    card.addEventListener('mousedown', onDown);

    function updateTransform() {
      var targetX = parseFloat(card.dataset.tiltX) || 0;
      var targetY = parseFloat(card.dataset.tiltY) || 0;
      var targetHover = card.classList.contains('card-hover') ? 1 : 0;

      current.tiltX += (targetX - current.tiltX) * 0.12;
      current.tiltY += (targetY - current.tiltY) * 0.12;
      current.hover += (targetHover - current.hover) * 0.12;
      current.burst = Math.max(0, current.burst - 0.08);

      var lift = Math.round(current.hover * -1);
      surface.style.transform = 'perspective(1000px) rotateX(' + current.tiltX.toFixed(2) + 'deg) rotateY(' + current.tiltY.toFixed(2) + 'deg) translateY(' + lift + 'px)';

      requestAnimationFrame(updateTransform);
    }

    if (!reducedMotion) {
      requestAnimationFrame(updateTransform);
    }
  }

  // ========== 单张卡片 3D 场景初始化 ==========

  function initCardScene(card, theme) {
    var illustration = card.querySelector('.card-illustration');
    if (!illustration) return null;

    var rect = illustration.getBoundingClientRect();
    var width = Math.max(1, rect.width);
    var height = Math.max(1, rect.height);

    var scene = new THREE.Scene();
    scene.background = null;

    var camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.z = 4.5;

    var renderer = new THREE.WebGLRenderer({
      canvas: illustration.querySelector('canvas') || undefined,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (renderer.outputColorSpace !== undefined && THREE.SRGBColorSpace !== undefined) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    illustration.appendChild(renderer.domElement);

    var ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);

    var dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(2, 3, 4);
    scene.add(dirLight);

    var pointLight = new THREE.PointLight(theme.glowColor, 1.2, 10);
    pointLight.position.set(0, 0, 2);
    scene.add(pointLight);

    var built = buildScene(theme);
    scene.add(built.group);

    var state = {
      card: card,
      illustration: illustration,
      scene: scene,
      camera: camera,
      renderer: renderer,
      pointLight: pointLight,
      built: built,
      mouse: { x: 0.5, y: 0.5 },
      targetTilt: { x: 0, y: 0 },
      currentTilt: { x: 0, y: 0 },
      hover: 0,
      targetHover: 0,
      burst: 0,
      timeOffset: Math.random() * 100
    };
    scenes.push(state);
    return state;
  }

  // ========== 动画循环 ==========

  function animateScene(state, elapsed, delta) {
    var t = elapsed + state.timeOffset;
    var built = state.built;

    state.hover += (state.targetHover - state.hover) * 0.12;
    state.currentTilt.x += (state.targetTilt.x - state.currentTilt.x) * 0.12;
    state.currentTilt.y += (state.targetTilt.y - state.currentTilt.y) * 0.12;
    state.burst = Math.max(0, state.burst - delta * 2.5);

    built.group.rotation.y = Math.sin(t * 0.25) * 0.06 + state.currentTilt.y * 0.008;
    built.group.rotation.x = Math.cos(t * 0.2) * 0.04 + state.currentTilt.x * 0.008;

    // Overview
    if (built.bars) {
      built.bars.forEach(function (bar) {
        var hScale = 1 + Math.sin(t * 1.5 + bar.userData.phase) * 0.08 + state.hover * 0.1 + state.burst * 0.25;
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

    // Machines
    if (built.blocks) {
      built.blocks.forEach(function (block) {
        block.rotation.x = t * 0.3 + block.userData.phase;
        block.rotation.y = t * 0.2 + block.userData.phase;
        block.position.y = block.userData.baseY + Math.sin(t + block.userData.phase) * 0.08 + state.hover * 0.04;
        block.scale.setScalar(1 + state.burst * 0.15);
        if (block.userData.edge) {
          block.userData.edge.position.copy(block.position);
          block.userData.edge.rotation.copy(block.rotation);
          block.userData.edge.scale.copy(block.scale);
        }
      });
      if (built.line) built.line.rotation.z = Math.sin(t * 0.25) * 0.02;
      if (built.particles) built.particles.rotation.y = t * 0.05;
    }

    // Insight
    if (built.rings && built.center) {
      built.rings.forEach(function (ring, idx) {
        ring.rotation.z = t * (0.15 + idx * 0.05);
      });
      built.center.scale.setScalar(1 + Math.sin(t * 2) * 0.05 + state.hover * 0.08 + state.burst * 0.12);
    }
    if (built.nodes) {
      built.nodes.forEach(function (node) {
        var angle = node.userData.angle + t * node.userData.speed;
        node.position.x = Math.cos(angle) * node.userData.radius;
        node.position.y = Math.sin(angle) * node.userData.radius * 0.5;
        node.position.z = Math.sin(angle * 0.5) * 0.3;
      });
    }

    state.renderer.render(state.scene, state.camera);
  }

  function animate() {
    requestAnimationFrame(animate);
    var delta = clock.getDelta();
    var elapsed = clock.getElapsedTime();
    scenes.forEach(function (s) { animateScene(s, elapsed, delta); });
  }

  // ========== 初始化入口 ==========

  var cardThemes = [
    { id: 'overviewCard', type: 'overview', baseColor: 0x2563eb, glowColor: 0x93c5fd, accentColor: 0x3b82f6 },
    { id: 'machinesCard', type: 'machines', baseColor: 0x0f766e, glowColor: 0x5eead4, accentColor: 0x14b8a6 },
    { id: 'insightCard', type: 'insight', baseColor: 0xf59e0b, glowColor: 0xfcd34d, accentColor: 0xf97316 }
  ];

  function init() {
    var cards = document.querySelectorAll('.dashboard-card');
    Array.prototype.forEach.call(cards, function (card) {
      bindCardTilt(card, null);
    });

    cardThemes.forEach(function (theme) {
      var card = document.getElementById(theme.id);
      if (!card) return;
      var sceneState = initCardScene(card, theme);
      if (sceneState) {
        bindCardTilt(card, sceneState);
      }
    });

    if (!reducedMotion) {
      animate();
    } else {
      scenes.forEach(function (s) { s.renderer.render(s.scene, s.camera); });
    }

    var resizeTimer;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        scenes.forEach(function (state) {
          var rect = state.illustration.getBoundingClientRect();
          var w = Math.max(1, rect.width);
          var h = Math.max(1, rect.height);
          state.camera.aspect = w / h;
          state.camera.updateProjectionMatrix();
          state.renderer.setSize(w, h);
        });
      }, 100);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
