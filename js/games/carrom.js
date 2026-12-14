/**
 * CYBER CARROM BOARD: ESPORTS PHYSICS ARENA
 * Complete 2D Physics Simulation with Autonomous AI Bot Opponent,
 * Laser Aiming Reticle, Striker Positioning, and Procedural Web Audio
 */

(function (global) {
  const CANVAS_SIZE = 540;
  const POCKET_RADIUS = 28;
  const COIN_RADIUS = 13;
  const STRIKER_RADIUS = 18;
  const FRICTION = 0.984;
  const RESTITUTION = 0.86;
  const BORDER_MARGIN = 32;

  class CarromGame {
    constructor() {
      this.canvas = null;
      this.ctx = null;
      this.coins = [];
      this.striker = null;
      this.pockets = [];
      this.isAiming = false;
      this.aimStart = { x: 0, y: 0 };
      this.aimCurrent = { x: 0, y: 0 };
      this.isSimulating = false;
      this.isGameOver = false;

      this.currentTurn = 'p1'; // 'p1' (Player) or 'p2' (AI / Guest)
      this.isAiMode = true;
      this.scores = { p1: 0, p2: 0 };
      this.queenPocketedBy = null;
      this.queenCoverPending = false;
      this.strikerBaselineY = {
        p1: CANVAS_SIZE - 76,
        p2: 76
      };
      this.strikerX = CANVAS_SIZE / 2;
      this.lastPocketedInTurn = false;
      this.pocketedNonQueenThisTurn = false;
      this.queenPocketedThisTurn = false;
      this.strikerPocketedThisTurn = false;
      this.animFrameId = null;
      this.aiTimeout = null;

      this.isWifiMatch = false;
      this.mySeatIndex = 0;
      this.wifiMatchId = null;
      this.isTeams = false;
      this.currentTurnSeat = 0;
      this.players = [];
    }

    cleanup() {
      clearTimeout(this.aiTimeout);
      this.aiTimeout = null;
      this.isAiming = false;
      this.isSimulating = false;
      this.isWifiMatch = false;
      this.wifiMatchId = null;
      this.isTeams = false;
      this.currentTurnSeat = 0;
    }

    startWifiGame(config, matchId, mySeatIndex = 0) {
      this.isWifiMatch = true;
      this.wifiMatchId = matchId;
      this.mySeatIndex = mySeatIndex;
      this.isTeams = !!(config.isTeams || config.seats?.length === 4);
      this.currentTurnSeat = 0;
      this.currentTurn = 'p1';
      this.scores = { p1: 0, p2: 0 };
      this.isGameOver = false;
      this.isSimulating = false;

      if (!this.canvas) this.init();

      this.players = config.seats.map((s, idx) => ({
        seatIndex: idx,
        userId: s.userId,
        name: s.name,
        avatar: s.avatar || '🥷',
        isAi: !!s.isAi,
        team: (this.isTeams ? (idx % 2 === 0 ? 'white' : 'black') : (idx === 0 ? 'white' : 'black'))
      }));

      this.resetGame();
      this.drawBoard();
    }

    startWifiMatch(config, matchId, mySeatIndex = 0) {
      return this.startWifiGame(config, matchId, mySeatIndex);
    }

    handleRemoteAction(action, payload) {
      if (action === 'strike') {
        if (payload.seatIndex !== undefined) {
          this.currentTurnSeat = payload.seatIndex;
          this.currentTurn = (this.isTeams ? (this.currentTurnSeat % 2 === 0 ? 'p1' : 'p2') : (this.currentTurnSeat === 0 ? 'p1' : 'p2'));
        }
        if (this.striker) {
          this.striker.x = payload.strikerX;
          this.strikerX = payload.strikerX;
        }
        this.shootStriker(payload.vx, payload.vy, true);
      }
    }

    init() {
      this.canvas = document.getElementById('carrom-canvas');
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');

      this.pockets = [
        { x: BORDER_MARGIN + 6, y: BORDER_MARGIN + 6 },
        { x: CANVAS_SIZE - BORDER_MARGIN - 6, y: BORDER_MARGIN + 6 },
        { x: BORDER_MARGIN + 6, y: CANVAS_SIZE - BORDER_MARGIN - 6 },
        { x: CANVAS_SIZE - BORDER_MARGIN - 6, y: CANVAS_SIZE - BORDER_MARGIN - 6 }
      ];

      this.setupControls();
      this.resetGame();
      this.startLoop();
    }

    setupControls() {
      this.statusEl = document.getElementById('carrom-turn-status');
      this.subStatusEl = document.getElementById('carrom-turn-sub');
      this.p1ScoreEl = document.getElementById('carrom-p1-score');
      this.p2ScoreEl = document.getElementById('carrom-p2-score');
      this.modeSelectEl = document.getElementById('carrom-mode-select');
      this.sliderEl = document.getElementById('carrom-striker-slider');
      this.resetBtn = document.getElementById('btn-carrom-reset');
      this.leaveBtn = document.getElementById('btn-carrom-leave');

      if (this.sliderEl) {
        this.sliderEl.addEventListener('input', (e) => {
          if (this.isSimulating) return;
          if (this.isWifiMatch && this.currentTurnSeat !== this.mySeatIndex) return;
          const minX = BORDER_MARGIN + STRIKER_RADIUS + 30;
          const maxX = CANVAS_SIZE - BORDER_MARGIN - STRIKER_RADIUS - 30;
          this.strikerX = minX + (maxX - minX) * (parseFloat(e.target.value) / 100);
          if (this.striker && !this.isSimulating) {
            this.striker.x = this.strikerX;
          }
        });
      }

      if (this.modeSelectEl) {
        this.modeSelectEl.addEventListener('change', (e) => {
          this.isWifiMatch = false;
          this.wifiMatchId = null;
          this.isTeams = false;
          this.currentTurnSeat = 0;
          this.players = [];
          this.isAiMode = (e.target.value === 'vs_ai' || e.target.value === 'ai');
          this.resetGame();
        });
      }

      if (this.resetBtn) {
        this.resetBtn.addEventListener('click', () => {
          clearTimeout(this.aiTimeout);
          this.isWifiMatch = false;
          this.wifiMatchId = null;
          this.isTeams = false;
          this.currentTurnSeat = 0;
          this.players = [];
          this.resetGame();
        });
      }

      if (this.leaveBtn) {
        this.leaveBtn.addEventListener('click', () => {
          if (global.arcadeHub && typeof global.arcadeHub.leaveToLobby === 'function') {
            global.arcadeHub.leaveToLobby();
          } else if (global.arcadeHub) {
            this.cleanup();
            global.arcadeHub.showScreen('lobby');
          }
        });
      }

      // Pointer / Mouse / Touch events for aiming and shooting
      const getPos = (e) => {
        const rect = this.canvas.getBoundingClientRect();
        const clientX = (e.touches && e.touches.length > 0) ? e.touches[0].clientX : (e.changedTouches && e.changedTouches.length > 0 ? e.changedTouches[0].clientX : e.clientX);
        const clientY = (e.touches && e.touches.length > 0) ? e.touches[0].clientY : (e.changedTouches && e.changedTouches.length > 0 ? e.changedTouches[0].clientY : e.clientY);
        const scaleX = CANVAS_SIZE / rect.width;
        const scaleY = CANVAS_SIZE / rect.height;
        return {
          x: (clientX - rect.left) * scaleX,
          y: (clientY - rect.top) * scaleY
        };
      };

      const onStart = (e) => {
        if (this.isSimulating || this.isGameOver) return;
        if (this.isWifiMatch && this.currentTurnSeat !== this.mySeatIndex) return;
        if (!this.isWifiMatch && this.currentTurn === 'p2' && this.isAiMode) return;
        if (e.touches && e.cancelable) e.preventDefault();
        const pos = getPos(e);
        const distToStriker = Math.hypot(pos.x - this.striker.x, pos.y - this.striker.y);
        const baseY = this.strikerBaselineY[this.currentTurn];
        const isNearStriker = distToStriker < STRIKER_RADIUS + 45;
        const isNearBaseline = Math.abs(pos.y - baseY) < 55;

        if (isNearStriker || isNearBaseline || !e.touches) {
          this.isAiming = true;
          this.aimStart = { x: this.striker.x, y: this.striker.y };
          this.aimCurrent = pos;
        }
      };

      const onMove = (e) => {
        if (!this.isAiming) return;
        if (e.touches && e.cancelable) e.preventDefault();
        this.aimCurrent = getPos(e);
      };

      const onEnd = (e) => {
        if (!this.isAiming) return;
        this.isAiming = false;
        if (e.touches && e.cancelable) e.preventDefault();

        const pullX = this.aimStart.x - this.aimCurrent.x;
        const pullY = this.aimStart.y - this.aimCurrent.y;
        const power = Math.min(Math.hypot(pullX, pullY), 130);

        if (power > 10) {
          const angle = Math.atan2(pullY, pullX);
          const impulse = (power / 130) * 23;
          this.shootStriker(Math.cos(angle) * impulse, Math.sin(angle) * impulse);
        }
      };

      this.canvas.addEventListener('mousedown', onStart);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onEnd);

      this.canvas.addEventListener('touchstart', onStart, { passive: false });
      window.addEventListener('touchmove', onMove, { passive: false });
      window.addEventListener('touchend', onEnd, { passive: false });
    }

    resetGame() {
      this.isSimulating = false;
      this.isGameOver = false;
      this.currentTurn = 'p1';
      this.scores = { p1: 0, p2: 0 };
      this.queenPocketedBy = null;
      this.queenCoverPending = false;
      this.strikerX = CANVAS_SIZE / 2;

      this.setupCoins();
      this.resetStriker();
      this.updateHUD();
    }

    setupCoins() {
      this.coins = [];
      const cx = CANVAS_SIZE / 2;
      const cy = CANVAS_SIZE / 2;

      // Center Red Queen
      this.coins.push({
        id: 'queen',
        type: 'queen',
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        radius: COIN_RADIUS,
        mass: 1.0,
        color: '#ff0055',
        value: 30
      });

      // Ring 1 (6 coins: 3 white, 3 black alternating)
      const r1 = COIN_RADIUS * 2 + 1;
      for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI) / 3;
        const type = i % 2 === 0 ? 'white' : 'black';
        this.coins.push({
          id: `r1_${i}`,
          type,
          x: cx + Math.cos(angle) * r1,
          y: cy + Math.sin(angle) * r1,
          vx: 0,
          vy: 0,
          radius: COIN_RADIUS,
          mass: 1.0,
          color: type === 'white' ? '#f8fafc' : '#1e293b',
          borderColor: type === 'white' ? '#00f0ff' : '#64748b',
          value: type === 'white' ? 10 : 5
        });
      }

      // Ring 2 (12 coins: 6 white, 6 black)
      const r2 = r1 * 1.85;
      for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6 + Math.PI / 12;
        const type = i % 2 === 0 ? 'white' : 'black';
        this.coins.push({
          id: `r2_${i}`,
          type,
          x: cx + Math.cos(angle) * r2,
          y: cy + Math.sin(angle) * r2,
          vx: 0,
          vy: 0,
          radius: COIN_RADIUS,
          mass: 1.0,
          color: type === 'white' ? '#f8fafc' : '#1e293b',
          borderColor: type === 'white' ? '#00f0ff' : '#64748b',
          value: type === 'white' ? 10 : 5
        });
      }
    }

    resetStriker() {
      const baseY = this.strikerBaselineY[this.currentTurn];
      this.strikerPocketedThisTurn = false;
      this.striker = {
        x: this.strikerX,
        y: baseY,
        vx: 0,
        vy: 0,
        radius: STRIKER_RADIUS,
        mass: 3.2,
        color: this.currentTurn === 'p1' ? '#00f0ff' : '#ff0055'
      };

      if (this.sliderEl) {
        const minX = BORDER_MARGIN + STRIKER_RADIUS + 30;
        const maxX = CANVAS_SIZE - BORDER_MARGIN - STRIKER_RADIUS - 30;
        const percent = ((this.strikerX - minX) / (maxX - minX)) * 100;
        this.sliderEl.value = Math.max(0, Math.min(100, percent));
      }
    }

    shootStriker(vx, vy, isRemote = false) {
      if (!this.striker) return;
      this.isSimulating = true;
      this.lastPocketedInTurn = false;
      this.pocketedNonQueenThisTurn = false;
      this.queenPocketedThisTurn = false;
      this.strikerPocketedThisTurn = false;
      this.striker.vx = vx;
      this.striker.vy = vy;

      if (this.isWifiMatch && !isRemote) {
        if (typeof global.broadcastArcadeAction === 'function') {
          global.broadcastArcadeAction('carrom', 'strike', {
            seatIndex: this.currentTurnSeat,
            strikerX: this.striker.x,
            vx,
            vy
          });
        }
      }

      if (global.soundEngine && typeof global.soundEngine.playCarromStrike === 'function') {
        global.soundEngine.playCarromStrike();
      }
    }

    startLoop() {
      if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
      const FIXED_STEP = 1000 / 60;
      let lastTime = performance.now();
      let accumulator = 0;

      const loop = (now) => {
        const dt = Math.min(now - lastTime, FIXED_STEP * 4);
        lastTime = now;
        accumulator += dt;

        while (accumulator >= FIXED_STEP) {
          this.updatePhysics();
          accumulator -= FIXED_STEP;
        }

        this.render();
        this.animFrameId = requestAnimationFrame(loop);
      };
      this.animFrameId = requestAnimationFrame(loop);
    }

    drawBoard() {
      this.render();
    }

    updatePhysics() {
      if (!this.isSimulating) return;

      const allBodies = [this.striker, ...this.coins].filter(Boolean);
      let moving = false;

      // Move bodies and apply friction
      allBodies.forEach(b => {
        b.x += b.vx;
        b.y += b.vy;
        b.vx *= FRICTION;
        b.vy *= FRICTION;

        if (Math.hypot(b.vx, b.vy) > 0.08) {
          moving = true;
        } else {
          b.vx = 0;
          b.vy = 0;
        }

        // Cushion bounce
        const minX = BORDER_MARGIN + b.radius;
        const maxX = CANVAS_SIZE - BORDER_MARGIN - b.radius;
        const minY = BORDER_MARGIN + b.radius;
        const maxY = CANVAS_SIZE - BORDER_MARGIN - b.radius;

        if (b.x < minX) {
          b.x = minX;
          b.vx = -b.vx * RESTITUTION;
          if (Math.abs(b.vx) > 0.6) this.playBounceSound();
        } else if (b.x > maxX) {
          b.x = maxX;
          b.vx = -b.vx * RESTITUTION;
          if (Math.abs(b.vx) > 0.6) this.playBounceSound();
        }

        if (b.y < minY) {
          b.y = minY;
          b.vy = -b.vy * RESTITUTION;
          if (Math.abs(b.vy) > 0.6) this.playBounceSound();
        } else if (b.y > maxY) {
          b.y = maxY;
          b.vy = -b.vy * RESTITUTION;
          if (Math.abs(b.vy) > 0.6) this.playBounceSound();
        }
      });

      // Pocket checks
      this.pockets.forEach(pkt => {
        // Check coins
        for (let i = this.coins.length - 1; i >= 0; i--) {
          const coin = this.coins[i];
          if (Math.hypot(coin.x - pkt.x, coin.y - pkt.y) < POCKET_RADIUS) {
            this.handleCoinPocketed(coin, i);
          }
        }

        // Check striker foul (guard against infinite per-frame loop)
        if (this.striker && !this.strikerPocketedThisTurn && Math.hypot(this.striker.x - pkt.x, this.striker.y - pkt.y) < POCKET_RADIUS) {
          this.handleStrikerFoul();
        }
      });

      // Elastic circle-to-circle collisions
      for (let i = 0; i < allBodies.length; i++) {
        for (let j = i + 1; j < allBodies.length; j++) {
          const b1 = allBodies[i];
          const b2 = allBodies[j];
          const dx = b2.x - b1.x;
          const dy = b2.y - b1.y;
          const dist = Math.hypot(dx, dy);
          const minDist = b1.radius + b2.radius;

          if (dist < minDist && dist > 0) {
            // Normal and tangent unit vectors
            const nx = dx / dist;
            const ny = dy / dist;

            // Separate overlapping circles
            const overlap = (minDist - dist) * 0.5;
            b1.x -= nx * overlap;
            b1.y -= ny * overlap;
            b2.x += nx * overlap;
            b2.y += ny * overlap;

            // Velocities along normal
            const kx = b1.vx - b2.vx;
            const ky = b1.vy - b2.vy;
            const p = 2 * (nx * kx + ny * ky) / (b1.mass + b2.mass);

            b1.vx -= p * b2.mass * nx * RESTITUTION;
            b1.vy -= p * b2.mass * ny * RESTITUTION;
            b2.vx += p * b1.mass * nx * RESTITUTION;
            b2.vy += p * b1.mass * ny * RESTITUTION;

            if (Math.hypot(kx, ky) > 1.2) {
              if (global.soundEngine && typeof global.soundEngine.playCarromStrike === 'function') {
                global.soundEngine.playCarromStrike();
              }
            }
          }
        }
      }

      // If all movement stopped, end turn
      if (!moving) {
        this.isSimulating = false;
        this.onSimulationEnd();
      }
    }

    playBounceSound() {
      if (global.soundEngine && typeof global.soundEngine.playCarromBounce === 'function') {
        global.soundEngine.playCarromBounce();
      }
    }

    handleCoinPocketed(coin, index) {
      this.coins.splice(index, 1);
      this.lastPocketedInTurn = true;

      if (global.soundEngine && typeof global.soundEngine.playCarromPocket === 'function') {
        global.soundEngine.playCarromPocket();
      }
      if (global.fxCanvas) {
        global.fxCanvas.emitBurst(coin.x, coin.y, coin.color, 18);
      }

      const activePlayer = this.currentTurn;
      if (coin.type === 'queen') {
        this.queenPocketedBy = activePlayer;
        this.queenPocketedThisTurn = true;
        this.queenCoverPending = !this.pocketedNonQueenThisTurn;
        this.scores[activePlayer] += 30;
        if (this.queenCoverPending) {
          if (global.showToast) global.showToast(`👑 QUEEN POCKETED (+30 PTS)! Must cover with next shot.`);
        } else {
          if (global.showToast) global.showToast(`👑 QUEEN POCKETED & COVERED (+30 PTS)!`);
        }
      } else {
        this.pocketedNonQueenThisTurn = true;
        this.scores[activePlayer] += coin.value;
        if (this.queenCoverPending && this.queenPocketedBy === activePlayer) {
          this.queenCoverPending = false;
          if (global.showToast) global.showToast(`🛡️ QUEEN SUCCESSFULLY COVERED!`);
        }
      }

      this.updateHUD();
    }

    handleStrikerFoul() {
      if (this.strikerPocketedThisTurn) return;
      this.strikerPocketedThisTurn = true;
      this.striker.vx = 0;
      this.striker.vy = 0;
      this.striker.x = -200;
      this.striker.y = -200;
      this.scores[this.currentTurn] = Math.max(0, this.scores[this.currentTurn] - 5);
      this.updateHUD();
      if (global.showToast) global.showToast(`⚠️ FOUL! Striker pocketed (-5 pts penalty).`);
    }

    onSimulationEnd() {
      // Check Queen Cover failure (failed on follow-up shot, or fouled while pocketing Queen)
      const queenFailed = this.queenCoverPending && (!this.queenPocketedThisTurn || this.strikerPocketedThisTurn) && (!this.pocketedNonQueenThisTurn || this.strikerPocketedThisTurn);
      if (queenFailed) {
        this.queenCoverPending = false;
        this.scores[this.queenPocketedBy] = Math.max(0, this.scores[this.queenPocketedBy] - 30);
        this.coins.push({
          id: 'queen_rebound',
          type: 'queen',
          x: CANVAS_SIZE / 2,
          y: CANVAS_SIZE / 2,
          vx: 0,
          vy: 0,
          radius: COIN_RADIUS,
          mass: 1.0,
          color: '#ff0055',
          value: 30
        });
        if (global.showToast) global.showToast('⚠️ Queen not covered! Returned to board center.');
      }

      // Check win condition
      if (this.coins.length === 0 || this.scores.p1 >= 50 || this.scores.p2 >= 50) {
        this.handleGameEnd();
        return;
      }

      // Retain turn only if pocketed a coin and did NOT foul with striker
      const retainTurn = this.lastPocketedInTurn && !this.strikerPocketedThisTurn;
      if (!retainTurn) {
        if (this.isWifiMatch) {
          const totalSeats = this.isTeams ? 4 : 2;
          this.currentTurnSeat = (this.currentTurnSeat + 1) % totalSeats;
          this.currentTurn = (this.isTeams ? (this.currentTurnSeat % 2 === 0 ? 'p1' : 'p2') : (this.currentTurnSeat === 0 ? 'p1' : 'p2'));
        } else {
          this.currentTurn = this.currentTurn === 'p1' ? 'p2' : 'p1';
        }
      }

      this.resetStriker();
      this.updateHUD();

      if (this.isWifiMatch) {
        const curPlayer = this.players[this.currentTurnSeat];
        if (curPlayer && curPlayer.isAi && this.mySeatIndex === 0) {
          this.triggerAutonomousAiShot();
        }
      } else if (this.currentTurn === 'p2' && this.isAiMode) {
        this.triggerAutonomousAiShot();
      }
    }

    triggerAutonomousAiShot() {
      if (this.isGameOver) return;
      if (this.isWifiMatch && this.mySeatIndex !== 0) return;
      clearTimeout(this.aiTimeout);
      if (this.subStatusEl) {
        this.subStatusEl.textContent = '🤖 Cyber AI scanning board angles...';
      }

      this.aiTimeout = setTimeout(() => {
        if (this.isGameOver) return;
        this.executeAiPhysicsShot();
      }, 900);
    }

    executeAiPhysicsShot() {
      if (this.coins.length === 0 || !this.striker) return;

      // Pick target coin: Queen if available, or closest coin to bottom pockets
      const queen = this.coins.find(c => c.type === 'queen');
      const targetCoin = queen || this.coins[Math.floor(Math.random() * this.coins.length)];

      // Choose pocket to aim for (prefer bottom pockets from top baseline, top pockets from bottom baseline)
      const pocketChoices = this.currentTurn === 'p1' ? [this.pockets[0], this.pockets[1]] : [this.pockets[2], this.pockets[3]];
      const targetPocket = pocketChoices[Math.floor(Math.random() * 2)];

      // Desired coin trajectory towards pocket
      const toPktX = targetPocket.x - targetCoin.x;
      const toPktY = targetPocket.y - targetCoin.y;
      const pktDist = Math.hypot(toPktX, toPktY) || 1;
      const normPktX = toPktX / pktDist;
      const normPktY = toPktY / pktDist;

      // Contact point on coin: opposite to pocket direction
      const contactX = targetCoin.x - normPktX * (COIN_RADIUS + STRIKER_RADIUS);
      const contactY = targetCoin.y - normPktY * (COIN_RADIUS + STRIKER_RADIUS);

      // Position striker along baseline to line up contact point
      const minX = BORDER_MARGIN + STRIKER_RADIUS + 30;
      const maxX = CANVAS_SIZE - BORDER_MARGIN - STRIKER_RADIUS - 30;
      const desiredStrikerX = Math.max(minX, Math.min(maxX, contactX + (Math.random() - 0.5) * 10));

      this.strikerX = desiredStrikerX;
      this.striker.x = desiredStrikerX;
      this.striker.y = this.strikerBaselineY[this.currentTurn];

      // Aim vector from striker to contact point
      const aimDx = contactX - this.striker.x;
      const aimDy = contactY - this.striker.y;
      const aimDist = Math.hypot(aimDx, aimDy);

      if (aimDist < 1) {
        this.shootStriker(0, this.currentTurn === 'p1' ? -15 : 15);
        return;
      }

      const shotSpeed = Math.min(20, Math.max(12, aimDist * 0.05 + 10));
      const shotVx = (aimDx / aimDist) * shotSpeed;
      const shotVy = (aimDy / aimDist) * shotSpeed;

      this.shootStriker(shotVx, shotVy);
    }

    handleGameEnd() {
      this.isGameOver = true;
      clearTimeout(this.aiTimeout);
      const isDraw = this.scores.p1 === this.scores.p2;
      const p1Won = this.scores.p1 > this.scores.p2;

      let winnerName = '';
      if (isDraw) {
        winnerName = 'DRAW MATCH';
      } else if (this.isWifiMatch && this.players.length >= 2) {
        winnerName = p1Won
          ? (this.isTeams ? 'TEAM WHITE' : (this.players[0]?.name || 'Team White'))
          : (this.isTeams ? 'TEAM BLACK' : (this.players[1]?.name || 'Team Black'));
      } else {
        winnerName = p1Won
          ? (this.isTeams ? 'TEAM WHITE' : (global.currentUser?.username || 'Operator'))
          : (this.isTeams ? 'TEAM BLACK' : (this.isAiMode ? 'CYBER_CORE 🤖' : 'Player 2'));
      }

      if (global.soundEngine && typeof global.soundEngine.playMatchVictory === 'function') {
        global.soundEngine.playMatchVictory();
      }
      if (!isDraw && global.fxCanvas) {
        global.fxCanvas.emitVictoryConfetti();
      }

      if (this.statusEl) {
        this.statusEl.innerHTML = isDraw
          ? `⚔️ <strong style="color:var(--neon-cyan)">ARENA DRAW!</strong>`
          : `👑 <strong style="color:var(--neon-gold)">${escapeHtml(winnerName)} WINS THE ARENA!</strong>`;
      }
      if (this.subStatusEl) {
        this.subStatusEl.textContent = `Final Score: ${this.scores.p1} vs ${this.scores.p2}`;
      }

      if (global.showToast) {
        global.showToast(isDraw
          ? `🎱 Match Complete: Tied at ${this.scores.p1} pts!`
          : `🎱 Match Complete: ${winnerName} claimed victory!`);
      }
    }

    updateHUD() {
      if (this.p1ScoreEl) this.p1ScoreEl.textContent = this.scores.p1;
      if (this.p2ScoreEl) this.p2ScoreEl.textContent = this.scores.p2;

      if (!this.isGameOver) {
        if (this.isWifiMatch && this.players.length > 0) {
          const curPlayer = this.players[this.currentTurnSeat] || this.players[0];
          const isMyTurn = (this.currentTurnSeat === this.mySeatIndex);

          if (this.statusEl) {
            if (isMyTurn) {
              this.statusEl.innerHTML = `YOUR TURN: <strong style="color:${curPlayer.team === 'white' ? '#00f0ff' : '#ff0055'}">${curPlayer.team.toUpperCase()} TEAM</strong>`;
            } else {
              this.statusEl.innerHTML = `TURN: <strong style="color:${curPlayer.team === 'white' ? '#00f0ff' : '#ff0055'}">${escapeHtml(curPlayer.name)} (${curPlayer.team.toUpperCase()})</strong>`;
            }
          }
          if (this.subStatusEl) {
            if (isMyTurn) {
              this.subStatusEl.textContent = 'Slide striker position, drag backward to adjust power & angle, release to strike!';
            } else {
              this.subStatusEl.textContent = curPlayer.isAi
                ? 'Cyber AI calculating angle...'
                : `Waiting for ${curPlayer.name} on Wi-Fi...`;
            }
          }
        } else {
          const isP1 = this.currentTurn === 'p1';
          const p1Name = global.currentUser?.username || 'Operator';
          const p2Name = this.isAiMode ? 'CYBER AI 🤖' : 'Player 2';
          const activeName = isP1 ? p1Name : p2Name;

          if (this.statusEl) {
            this.statusEl.innerHTML = `TURN: <strong style="color:${isP1 ? '#00f0ff' : '#ff0055'}">${escapeHtml(activeName)}</strong>`;
          }
          if (this.subStatusEl) {
            this.subStatusEl.textContent = isP1
              ? 'Position striker slider below, drag backward from striker to aim & power, then release to shoot!'
              : (this.isAiMode ? 'Autonomous AI calculating angle...' : 'Player 2 aim & flick striker!');
          }
        }
      }
    }

    render() {
      if (!this.ctx) return;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      // 1. Board Frame
      ctx.fillStyle = '#0a0f1d';
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      // Wooden / Cyber Border Accent
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
      ctx.lineWidth = 4;
      ctx.strokeRect(BORDER_MARGIN, BORDER_MARGIN, CANVAS_SIZE - BORDER_MARGIN * 2, CANVAS_SIZE - BORDER_MARGIN * 2);

      // 2. Baselines
      const minX = BORDER_MARGIN + 30;
      const maxX = CANVAS_SIZE - BORDER_MARGIN - 30;

      // Bottom Baseline (P1)
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.3)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(minX, this.strikerBaselineY.p1);
      ctx.lineTo(maxX, this.strikerBaselineY.p1);
      ctx.stroke();

      // Top Baseline (P2)
      ctx.strokeStyle = 'rgba(255, 0, 85, 0.3)';
      ctx.beginPath();
      ctx.moveTo(minX, this.strikerBaselineY.p2);
      ctx.lineTo(maxX, this.strikerBaselineY.p2);
      ctx.stroke();

      // Center Circle
      ctx.strokeStyle = 'rgba(255, 183, 0, 0.4)';
      ctx.beginPath();
      ctx.arc(CANVAS_SIZE / 2, CANVAS_SIZE / 2, 60, 0, Math.PI * 2);
      ctx.stroke();

      // Diagonal Guideline Rays
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.moveTo(BORDER_MARGIN, BORDER_MARGIN);
      ctx.lineTo(CANVAS_SIZE / 2, CANVAS_SIZE / 2);
      ctx.moveTo(CANVAS_SIZE - BORDER_MARGIN, BORDER_MARGIN);
      ctx.lineTo(CANVAS_SIZE / 2, CANVAS_SIZE / 2);
      ctx.moveTo(BORDER_MARGIN, CANVAS_SIZE - BORDER_MARGIN);
      ctx.lineTo(CANVAS_SIZE / 2, CANVAS_SIZE / 2);
      ctx.moveTo(CANVAS_SIZE - BORDER_MARGIN, CANVAS_SIZE - BORDER_MARGIN);
      ctx.lineTo(CANVAS_SIZE / 2, CANVAS_SIZE / 2);
      ctx.stroke();

      // 3. Pockets
      this.pockets.forEach(pkt => {
        ctx.fillStyle = '#020408';
        ctx.beginPath();
        ctx.arc(pkt.x, pkt.y, POCKET_RADIUS, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(0, 240, 255, 0.7)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      });

      // 4. Coins
      this.coins.forEach(c => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
        ctx.fillStyle = c.color;
        ctx.fill();

        ctx.lineWidth = 2;
        ctx.strokeStyle = c.borderColor || (c.type === 'queen' ? '#ffffff' : 'rgba(255,255,255,0.4)');
        ctx.stroke();

        // Cyber core dot
        ctx.beginPath();
        ctx.arc(c.x, c.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = c.type === 'queen' ? '#ffffff' : (c.type === 'white' ? '#00f0ff' : '#64748b');
        ctx.fill();
        ctx.restore();
      });

      // 5. Aiming Laser Reticle (Player)
      if (this.isAiming && this.striker) {
        const pullX = this.aimStart.x - this.aimCurrent.x;
        const pullY = this.aimStart.y - this.aimCurrent.y;
        const power = Math.min(Math.hypot(pullX, pullY), 120);

        if (power > 6) {
          const angle = Math.atan2(pullY, pullX);
          const aimLen = (power / 120) * 160 + 40;

          // Forward laser line
          ctx.save();
          ctx.strokeStyle = '#00f0ff';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(this.striker.x, this.striker.y);
          ctx.lineTo(this.striker.x + Math.cos(angle) * aimLen, this.striker.y + Math.sin(angle) * aimLen);
          ctx.stroke();

          // Pullback line
          ctx.strokeStyle = 'rgba(255, 0, 85, 0.7)';
          ctx.lineWidth = 3;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(this.striker.x, this.striker.y);
          ctx.lineTo(this.aimCurrent.x, this.aimCurrent.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 6. Striker
      if (this.striker) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(this.striker.x, this.striker.y, this.striker.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.striker.color;
        ctx.fill();

        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Striker concentric ring
        ctx.beginPath();
        ctx.arc(this.striker.x, this.striker.y, this.striker.radius * 0.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  global.CarromGame = CarromGame;
  global.carromGame = new CarromGame();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (document.getElementById('carrom-canvas')) {
        global.carromGame.init();
      }
    });
  } else {
    if (document.getElementById('carrom-canvas')) {
      global.carromGame.init();
    }
  }
})(window);

