/**
 * NEO-ARCADE 4-IN-1: INTERACTIVE 3D WELCOME PORTAL
 * Real-time 3D perspective starfield, hexagonal cyber warp tunnel,
 * rotating 3D polyhedra, cursor/touch camera parallax, shockwave bursts,
 * 3D CSS tilting game cards, and warp-speed exit into the main page.
 */
(function (global) {
  class Welcome3DPortal {
    constructor() {
      this.overlay = null;
      this.canvas = null;
      this.ctx = null;
      this.stage = null;
      this.isOpen = false;
      this.isExiting = false;
      this.animId = null;

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.camTargetX = 0;
      this.camTargetY = 0;
      this.camX = 0;
      this.camY = 0;

      this.warpSpeed = 2.6;
      this.targetWarpSpeed = 2.6;
      this.accentHex = '#00f0ff';
      this.selectedGame = null;
      this.time = 0;

      this.stars = [];
      this.tunnelRings = [];
      this.polyhedra = [];
      this.shockwaves = [];
      this.sparks = [];
    }

    init() {
      this.overlay = document.getElementById('welcome-3d-overlay');
      this.canvas = document.getElementById('welcome-3d-canvas');
      this.stage = document.getElementById('welcome-3d-stage');
      if (!this.overlay || !this.canvas) return;

      this.ctx = this.canvas.getContext('2d');
      this.setupRoomBadge();
      this.bindEvents();

      // Check if user already dismissed intro in this tab session
      let seen = false;
      try {
        seen = sessionStorage.getItem('neo_arcade_welcome_seen') === '1';
      } catch (e) {}

      if (seen) {
        this.overlay.classList.add('hidden');
        this.isOpen = false;
      } else {
        this.open(false);
      }
    }

    setupRoomBadge() {
      const searchStr = (global.location && global.location.search) ? global.location.search : '';
      const params = new URLSearchParams(searchStr);
      const room = params.get('room') || params.get('arena');
      const pill = document.getElementById('welcome-room-pill');
      const codeEl = document.getElementById('welcome-room-code');
      if (room && pill && codeEl) {
        codeEl.textContent = room.trim().toUpperCase();
        pill.classList.remove('hidden');
      }
    }

    resize() {
      if (!this.canvas) return;
      this.width = this.canvas.width = window.innerWidth;
      this.height = this.canvas.height = window.innerHeight;
    }

    seedScene() {
      this.stars = [];
      for (let i = 0; i < 160; i++) {
        this.stars.push({
          x: (Math.random() - 0.5) * 1800,
          y: (Math.random() - 0.5) * 1200,
          z: Math.random() * 1200 + 20,
          size: Math.random() * 2 + 0.8,
          hue: Math.random() > 0.75 ? '#ff0055' : (Math.random() > 0.5 ? '#00ff88' : '#00f0ff')
        });
      }

      this.tunnelRings = [];
      const ringCount = 12;
      for (let i = 0; i < ringCount; i++) {
        this.tunnelRings.push({
          z: (i + 1) * (1200 / ringCount),
          rot: i * 0.18
        });
      }

      // Floating 3D wireframe octahedra / cubes
      const colors = ['#00f0ff', '#ff0055', '#00ff88', '#ffb700'];
      this.polyhedra = [];
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const radius = 340 + (i % 2) * 180;
        this.polyhedra.push({
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius * 0.72,
          z: 220 + (i * 110) % 700,
          size: 26 + (i % 3) * 10,
          rx: Math.random() * Math.PI,
          ry: Math.random() * Math.PI,
          vrx: (Math.random() - 0.5) * 0.02 + 0.01,
          vry: (Math.random() - 0.5) * 0.025 + 0.012,
          color: colors[i % colors.length]
        });
      }
    }

    bindEvents() {
      window.addEventListener('resize', () => {
        if (this.isOpen) this.resize();
      });

      const handlePointerMove = (clientX, clientY) => {
        if (!this.isOpen || this.isExiting) return;
        const nx = (clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        const ny = (clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
        this.camTargetX = nx * 120;
        this.camTargetY = ny * 80;

        if (this.stage) {
          const rotY = nx * 6;
          const rotX = -ny * 5;
          this.stage.style.transform = `perspective(1200px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
        }
      };

      this.overlay.addEventListener('mousemove', (e) => {
        handlePointerMove(e.clientX, e.clientY);
      });

      this.overlay.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches[0]) {
          handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
        }
      }, { passive: true });

      // Click / tap anywhere on empty 3D background spawns neon shockwave + spark burst
      this.overlay.addEventListener('pointerdown', (e) => {
        if (!this.isOpen || this.isExiting) return;
        if (e.target.closest('button')) return;
        this.spawnBurst(e.clientX, e.clientY, this.accentHex);
        if (global.soundEngine && typeof global.soundEngine.playClick === 'function') {
          global.soundEngine.playClick();
        }
      });

      // Interactive 3D Game Showcase Cards
      const cards = this.overlay.querySelectorAll('.w3d-card');
      cards.forEach((card) => {
        card.addEventListener('mousemove', (e) => {
          const rect = card.getBoundingClientRect();
          const cx = (e.clientX - rect.left) / rect.width - 0.5;
          const cy = (e.clientY - rect.top) / rect.height - 0.5;
          card.style.transform = `perspective(700px) rotateX(${(-cy * 18).toFixed(1)}deg) rotateY(${(cx * 22).toFixed(1)}deg) translateZ(14px) scale(1.04)`;
        });
        card.addEventListener('mouseleave', () => {
          card.style.transform = '';
        });

        card.addEventListener('click', (e) => {
          e.stopPropagation();
          cards.forEach(c => c.classList.remove('active'));
          card.classList.add('active');

          const color = card.dataset.color || '#00f0ff';
          const icon = card.dataset.icon || '🎮';
          const gameId = card.dataset.wgame || null;
          this.selectedGame = gameId;
          this.accentHex = color;

          const coreIcon = document.getElementById('welcome-core-icon');
          const coreBox = document.getElementById('welcome-gyro-core');
          if (coreIcon) coreIcon.textContent = icon;
          if (coreBox) {
            coreBox.style.borderColor = color;
            coreBox.style.boxShadow = `0 0 36px ${color}, inset 0 0 18px ${color}55`;
          }
          this.overlay.style.setProperty('--w3d-accent', color);

          const rect = card.getBoundingClientRect();
          this.spawnBurst(rect.left + rect.width / 2, rect.top + rect.height / 2, color);

          if (global.soundEngine && typeof global.soundEngine.playClick === 'function') {
            global.soundEngine.playClick();
          }
        });
      });

      // Enter button & warp hover boost
      const enterBtn = document.getElementById('btn-enter-main-page');
      if (enterBtn) {
        enterBtn.addEventListener('mouseenter', () => {
          if (!this.isExiting) this.targetWarpSpeed = 9;
        });
        enterBtn.addEventListener('mouseleave', () => {
          if (!this.isExiting) this.targetWarpSpeed = 2.6;
        });
        enterBtn.addEventListener('click', () => this.enterMainPage());
      }

      const skipBtn = document.getElementById('btn-welcome-skip');
      if (skipBtn) {
        skipBtn.addEventListener('click', () => this.enterMainPage(true));
      }

      const replayBtn = document.getElementById('btn-replay-welcome');
      if (replayBtn) {
        replayBtn.addEventListener('click', () => {
          if (global.soundEngine && typeof global.soundEngine.playClick === 'function') {
            global.soundEngine.playClick();
          }
          this.open(true);
        });
      }

      window.addEventListener('keydown', (e) => {
        if (!this.isOpen || this.isExiting) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.enterMainPage();
        } else if (e.key === 'Escape') {
          this.enterMainPage(true);
        }
      });
    }

    spawnBurst(x, y, color = '#00f0ff') {
      this.shockwaves.push({
        x, y, radius: 12, maxRadius: 180, alpha: 1, color
      });
      for (let i = 0; i < 18; i++) {
        const ang = (Math.PI * 2 * i) / 18 + Math.random() * 0.2;
        const spd = Math.random() * 5 + 2.5;
        this.sparks.push({
          x, y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          alpha: 1,
          size: Math.random() * 3 + 1.5,
          color
        });
      }
      this.warpSpeed = Math.max(this.warpSpeed, 10);
    }

    open(resetAnim = true) {
      if (!this.overlay) return;
      this.isOpen = true;
      this.isExiting = false;
      this.warpSpeed = 2.6;
      this.targetWarpSpeed = 2.6;
      this.overlay.classList.remove('hidden', 'warp-exit');
      if (this.stage) this.stage.style.transform = '';
      this.resize();
      if (resetAnim || this.stars.length === 0) {
        this.seedScene();
      }
      this.startLoop();
    }

    enterMainPage(instant = false) {
      if (!this.isOpen || this.isExiting) return;
      this.isExiting = true;

      try {
        sessionStorage.setItem('neo_arcade_welcome_seen', '1');
      } catch (e) {}

      if (global.soundEngine && typeof global.soundEngine.playAccept === 'function') {
        global.soundEngine.playAccept();
      }

      this.targetWarpSpeed = 38;
      this.warpSpeed = 24;
      this.spawnBurst(this.width / 2, this.height / 2, this.accentHex);

      if (instant) {
        this.finishExit();
        return;
      }

      this.overlay.classList.add('warp-exit');
      setTimeout(() => this.finishExit(), 620);
    }

    finishExit() {
      this.isOpen = false;
      this.isExiting = false;
      this.stopLoop();
      if (this.overlay) {
        this.overlay.classList.add('hidden');
        this.overlay.classList.remove('warp-exit');
      }

      // If user clicked a specific 3D game tile and is already registered, launch it right away
      if (this.selectedGame && global.currentUser && global.arcadeHub) {
        if (this.selectedGame !== 'tictactoe') {
          global.arcadeHub.switchGame(this.selectedGame);
        } else {
          global.arcadeHub.showScreen('lobby');
        }
      } else {
        const regInput = document.getElementById('reg-username');
        const regScreen = document.getElementById('screen-register');
        if (regInput && regScreen && regScreen.classList.contains('active')) {
          setTimeout(() => regInput.focus(), 80);
        }
      }
    }

    startLoop() {
      this.stopLoop();
      const renderFrame = () => {
        if (!this.isOpen) return;
        this.render();
        this.animId = requestAnimationFrame(renderFrame);
      };
      this.animId = requestAnimationFrame(renderFrame);
    }

    stopLoop() {
      if (this.animId) {
        cancelAnimationFrame(this.animId);
        this.animId = null;
      }
    }

    project3D(x, y, z, fov = 420) {
      const safeZ = Math.max(10, z);
      const scale = fov / safeZ;
      return {
        x: this.width / 2 + (x - this.camX) * scale,
        y: this.height / 2 + (y - this.camY) * scale,
        scale
      };
    }

    drawOctahedron(p) {
      const ctx = this.ctx;
      const verts = [
        { x: 0, y: -1, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 0, z: 1 },
        { x: -1, y: 0, z: 0 },
        { x: 0, y: 0, z: -1 },
        { x: 0, y: 1, z: 0 }
      ];
      const cosX = Math.cos(p.rx), sinX = Math.sin(p.rx);
      const cosY = Math.cos(p.ry), sinY = Math.sin(p.ry);

      const projected = verts.map(v => {
        // Rotate Y then X
        const x1 = v.x * cosY - v.z * sinY;
        const z1 = v.x * sinY + v.z * cosY;
        const y2 = v.y * cosX - z1 * sinX;
        const z2 = v.y * sinX + z1 * cosX;
        return this.project3D(p.x + x1 * p.size, p.y + y2 * p.size, p.z + z2 * p.size);
      });

      const edges = [
        [0, 1], [0, 2], [0, 3], [0, 4],
        [5, 1], [5, 2], [5, 3], [5, 4],
        [1, 2], [2, 3], [3, 4], [4, 1]
      ];

      ctx.save();
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = Math.min(0.65, Math.max(0.08, 1 - p.z / 1200));
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      edges.forEach(([a, b]) => {
        ctx.moveTo(projected[a].x, projected[a].y);
        ctx.lineTo(projected[b].x, projected[b].y);
      });
      ctx.stroke();
      ctx.restore();
    }

    render() {
      const ctx = this.ctx;
      if (!ctx) return;

      this.time += 0.016;
      this.camX += (this.camTargetX - this.camX) * 0.08;
      this.camY += (this.camTargetY - this.camY) * 0.08;
      this.warpSpeed += (this.targetWarpSpeed - this.warpSpeed) * 0.06;

      // Dark space backdrop with slight motion trail during warp
      ctx.fillStyle = this.isExiting ? 'rgba(5, 8, 17, 0.35)' : 'rgba(5, 8, 17, 0.72)';
      ctx.fillRect(0, 0, this.width, this.height);

      // Subtle central radial aurora
      const grad = ctx.createRadialGradient(
        this.width / 2 - this.camX * 0.4,
        this.height / 2 - this.camY * 0.4,
        20,
        this.width / 2,
        this.height / 2,
        Math.max(this.width, this.height) * 0.65
      );
      grad.addColorStop(0, `${this.accentHex}22`);
      grad.addColorStop(0.5, 'rgba(13, 20, 38, 0.12)');
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);

      // 1. 3D Hexagonal Warp Tunnel Rings
      this.tunnelRings.forEach((ring) => {
        ring.z -= this.warpSpeed * 2.2;
        ring.rot += 0.004;
        if (ring.z <= 25) {
          ring.z = 1200;
        }
        const alpha = Math.max(0.03, Math.min(0.45, (1 - ring.z / 1200) * 0.55));
        ctx.save();
        ctx.strokeStyle = this.accentHex;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const radius = 380;
        for (let s = 0; s <= 6; s++) {
          const ang = ring.rot + (s * Math.PI * 2) / 6;
          const pt = this.project3D(Math.cos(ang) * radius, Math.sin(ang) * radius, ring.z);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
        ctx.restore();
      });

      // 2. 3D Stars & Warp Streaks
      this.stars.forEach((st) => {
        const prevZ = st.z;
        st.z -= this.warpSpeed * 3.5;
        if (st.z <= 12) {
          st.z = 1200;
          st.x = (Math.random() - 0.5) * 1800;
          st.y = (Math.random() - 0.5) * 1200;
        }
        const pNow = this.project3D(st.x, st.y, st.z);
        const pPrev = this.project3D(st.x, st.y, Math.min(1200, prevZ + this.warpSpeed * 2.5));
        const alpha = Math.max(0.15, Math.min(0.95, 1 - st.z / 1200));

        ctx.save();
        ctx.strokeStyle = st.hue;
        ctx.fillStyle = st.hue;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(1, pNow.scale * st.size * 0.7);
        ctx.beginPath();
        ctx.moveTo(pPrev.x, pPrev.y);
        ctx.lineTo(pNow.x, pNow.y);
        ctx.stroke();
        ctx.restore();
      });

      // 3. Rotating 3D Wireframe Polyhedra
      this.polyhedra.forEach((p) => {
        p.rx += p.vrx;
        p.ry += p.vry;
        p.z -= this.warpSpeed * 0.9;
        if (p.z <= 30) p.z = 1100;
        this.drawOctahedron(p);
      });

      // 4. Interactive Shockwave Rings
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.radius += 7;
        sw.alpha -= 0.032;
        if (sw.alpha <= 0) {
          this.shockwaves.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = sw.alpha;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Interactive Click Sparks
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const sp = this.sparks[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.95;
        sp.vy *= 0.95;
        sp.alpha -= 0.028;
        if (sp.alpha <= 0) {
          this.sparks.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.fillStyle = sp.color;
        ctx.globalAlpha = sp.alpha;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  global.Welcome3DPortal = Welcome3DPortal;
  global.welcome3dPortal = new Welcome3DPortal();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => global.welcome3dPortal.init());
  } else {
    global.welcome3dPortal.init();
  }
})(window);
