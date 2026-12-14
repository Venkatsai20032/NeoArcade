/**
 * CYBERGRID: SNAKES & LADDERS
 * Quantum Teleporters & Glitch Traps
 * Features Autonomous AI Bot Opponents, Step-by-Step Animations, and Procedural Web Audio
 */

(function (global) {
  const LADDERS = {
    4: 14,
    9: 31,
    20: 38,
    28: 84,
    40: 59,
    51: 67,
    63: 81,
    71: 91
  };

  const SNAKES = {
    17: 7,
    54: 34,
    62: 19,
    64: 60,
    87: 24,
    93: 73,
    95: 75,
    99: 78
  };

  const PLAYER_CONFIGS = [
    { id: 'p1', name: 'Operator', avatar: '🥷', color: '#00f0ff', isAi: false },
    { id: 'p2', name: 'CYBER_BOT', avatar: '🤖', color: '#ff0055', isAi: true },
    { id: 'p3', name: 'QUANTUM_AI', avatar: '👾', color: '#ffb700', isAi: true },
    { id: 'p4', name: 'MECHA_VIPER', avatar: '⚡', color: '#00ff88', isAi: true }
  ];

  class SnakesAndLaddersGame {
    constructor() {
      this.players = [];
      this.currentTurnIndex = 0;
      this.isRolling = false;
      this.isGameOver = false;
      this.boardSize = 10; // 10x10 = 100 cells
      this.activeBotCount = 1;
      this.passAndPlayMode = false;
      this.aiTimeout = null;
      this.isWifiMatch = false;
      this.mySeatIndex = 0;
      this.wifiMatchId = null;
      this.pendingRemoteRolls = [];
    }

    cleanup() {
      clearTimeout(this.aiTimeout);
      this.aiTimeout = null;
      this.pendingRemoteRolls = [];
      this.isWifiMatch = false;
      this.wifiMatchId = null;
      this.isRolling = false;
    }

    startWifiMatch(config, matchId, mySeatIndex = 0) {
      clearTimeout(this.aiTimeout);
      this.pendingRemoteRolls = [];
      this.isWifiMatch = true;
      this.wifiMatchId = matchId;
      this.mySeatIndex = mySeatIndex;
      this.isGameOver = false;
      this.isRolling = false;
      this.currentTurnIndex = 0;

      if (!this.container) this.init();

      const colors = ['#00f0ff', '#ff0055', '#ffb700', '#00ff88'];
      this.players = config.seats.map((s, idx) => ({
        id: s.id || `p${idx + 1}`,
        userId: s.userId,
        name: s.name,
        avatar: (global.AVATARS && global.AVATARS[s.avatar]) ? global.AVATARS[s.avatar] : (s.avatar || PLAYER_CONFIGS[idx]?.avatar || '🥷'),
        color: s.color || colors[idx] || '#00f0ff',
        isAi: !!s.isAi,
        isLocal: (idx === mySeatIndex),
        position: 1
      }));

      this.renderPlayersHUD();
      this.renderDiceFace(this.diceEl, 1);
      this.renderTokens();
      this.updateStatusTurn();

      if (this.players[0].isAi && this.mySeatIndex === 0) {
        this.triggerAutonomousAiTurn();
      }
    }

    handleRemoteAction(action, payload) {
      if (!this.isWifiMatch || this.isGameOver) return;
      if (action === 'roll') {
        if (this.isRolling) {
          this.pendingRemoteRolls.push(payload);
          return;
        }
        if (payload.seatIndex !== undefined) {
          this.currentTurnIndex = payload.seatIndex;
        }
        this.executeRoll(payload.roll);
      }
    }

    init() {
      this.setupDOM();
      this.renderBoard();
      this.renderOverlays();
      this.resetGame();
    }

    setupDOM() {
      this.container = document.getElementById('snakes-board-container');
      this.gridEl = document.getElementById('snakes-grid');
      this.svgEl = document.getElementById('snakes-svg-overlay');
      this.diceEl = document.getElementById('snakes-dice-cube');
      this.diceBtn = document.getElementById('btn-snakes-roll');
      this.statusMsgEl = document.getElementById('snakes-status-headline');
      this.statusSubEl = document.getElementById('snakes-status-sub');
      this.playersHudEl = document.getElementById('snakes-players-hud');
      this.modeSelectEl = document.getElementById('snakes-mode-select');
      this.resetBtn = document.getElementById('btn-snakes-reset');
      this.leaveBtn = document.getElementById('btn-snakes-leave');

      if (this.diceBtn) {
        this.diceBtn.addEventListener('click', (e) => {
          e.preventDefault();
          this.handlePlayerRoll();
        });
        this.diceBtn.addEventListener('touchstart', (e) => {
          if (e.cancelable) e.preventDefault();
          this.handlePlayerRoll();
        }, { passive: false });
      }
      if (this.diceEl) {
        this.diceEl.addEventListener('click', (e) => {
          e.preventDefault();
          this.handlePlayerRoll();
        });
        this.diceEl.addEventListener('touchstart', (e) => {
          if (e.cancelable) e.preventDefault();
          this.handlePlayerRoll();
        }, { passive: false });
      }
      if (this.resetBtn) {
        this.resetBtn.addEventListener('click', () => {
          this.isWifiMatch = false;
          this.wifiMatchId = null;
          this.pendingRemoteRolls = [];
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
      if (this.modeSelectEl) {
        this.modeSelectEl.addEventListener('change', (e) => {
          this.isWifiMatch = false;
          this.wifiMatchId = null;
          this.pendingRemoteRolls = [];
          const val = e.target.value;
          if (val === 'vs1') {
            this.activeBotCount = 1;
            this.passAndPlayMode = false;
          } else if (val === 'vs3') {
            this.activeBotCount = 3;
            this.passAndPlayMode = false;
          } else if (val === 'pass2') {
            this.activeBotCount = 1;
            this.passAndPlayMode = true;
          } else if (val === 'pass4') {
            this.activeBotCount = 3;
            this.passAndPlayMode = true;
          }
          this.resetGame();
        });
      }

      if (window.ResizeObserver && this.container) {
        this.resizeObserver = new ResizeObserver(() => {
          this.renderOverlays();
          this.updateTokensPosition(false);
        });
        this.resizeObserver.observe(this.container);
      }

      window.addEventListener('resize', () => {
        this.renderOverlays();
        this.updateTokensPosition(false);
      });
    }

    resetGame() {
      clearTimeout(this.aiTimeout);
      this.isRolling = false;
      this.isGameOver = false;
      this.currentTurnIndex = 0;

      const userName = (global.currentUser && global.currentUser.username) || 'Operator';
      const userAvatar = (global.currentUser && global.currentUser.avatar) ? (global.AVATARS?.[global.currentUser.avatar] || '🥷') : '🥷';

      const totalPlayers = 1 + this.activeBotCount;
      this.players = [];

      for (let i = 0; i < totalPlayers; i++) {
        const cfg = PLAYER_CONFIGS[i];
        const isUser = i === 0;
        const isAi = this.passAndPlayMode ? false : !isUser;
        const name = isUser ? userName : (this.passAndPlayMode ? `Player ${i + 1}` : cfg.name);
        const avatar = isUser ? userAvatar : cfg.avatar;

        this.players.push({
          id: cfg.id,
          name,
          avatar,
          color: cfg.color,
          isAi,
          position: 1
        });
      }

      this.renderPlayersHUD();
      this.renderDiceFace(this.diceEl, 1);
      this.renderTokens();
      this.updateStatusTurn();

      if (this.players[0].isAi) {
        this.triggerAutonomousAiTurn();
      }
    }

    renderBoard() {
      if (!this.gridEl) return;
      this.gridEl.innerHTML = '';

      // 100 down to 1 in boustrophedon order (row 10: 100-91, row 9: 81-90, etc.)
      for (let r = 9; r >= 0; r--) {
        const isReverse = (r % 2 === 1);
        for (let c = 0; c < 10; c++) {
          const colIndex = isReverse ? (9 - c) : c;
          const cellNum = r * 10 + colIndex + 1;

          const cell = document.createElement('div');
          cell.className = 'snakes-cell';
          cell.id = `snakes-cell-${cellNum}`;
          cell.dataset.cell = cellNum;

          const isLadderStart = LADDERS[cellNum];
          const isLadderEnd = Object.values(LADDERS).includes(cellNum);
          const isSnakeHead = SNAKES[cellNum];
          const isSnakeTail = Object.values(SNAKES).includes(cellNum);

          let cellClass = '';
          let badgeIcon = '';
          if (isLadderStart) {
            cellClass = 'is-ladder-start';
            badgeIcon = `🪜➔${isLadderStart}`;
          } else if (isSnakeHead) {
            cellClass = 'is-snake-head';
            badgeIcon = `🐍➔${isSnakeHead}`;
          } else if (cellNum === 100) {
            cellClass = 'is-victory-cell';
            badgeIcon = '👑';
          } else if (cellNum === 1) {
            badgeIcon = 'START';
          }

          if (cellClass) cell.classList.add(cellClass);

          cell.innerHTML = `
            <span class="cell-num">${cellNum}</span>
            ${badgeIcon ? `<span class="cell-badge">${badgeIcon}</span>` : ''}
          `;

          this.gridEl.appendChild(cell);
        }
      }
    }

    getCellCenter(cellNum) {
      const cell = document.getElementById(`snakes-cell-${cellNum}`);
      if (!cell || !this.container) return { x: 0, y: 0 };
      const cRect = cell.getBoundingClientRect();
      const bRect = this.container.getBoundingClientRect();

      return {
        x: (cRect.left - bRect.left) + cRect.width / 2,
        y: (cRect.top - bRect.top) + cRect.height / 2
      };
    }

    renderOverlays() {
      if (!this.svgEl || !this.container) return;
      const bRect = this.container.getBoundingClientRect();
      if (bRect.width === 0 || bRect.height === 0) {
        requestAnimationFrame(() => this.renderOverlays());
        return;
      }
      this.svgEl.setAttribute('viewBox', `0 0 ${bRect.width} ${bRect.height}`);
      this.svgEl.innerHTML = '';

      // Render Ladders
      Object.entries(LADDERS).forEach(([from, to]) => {
        const p1 = this.getCellCenter(parseInt(from, 10));
        const p2 = this.getCellCenter(parseInt(to, 10));

        // Draw ladder rails
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const angle = Math.atan2(dy, dx);
        const perpX = Math.cos(angle + Math.PI / 2) * 7;
        const perpY = Math.sin(angle + Math.PI / 2) * 7;

        // Rail 1
        const rail1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        rail1.setAttribute('x1', p1.x + perpX);
        rail1.setAttribute('y1', p1.y + perpY);
        rail1.setAttribute('x2', p2.x + perpX);
        rail1.setAttribute('y2', p2.y + perpY);
        rail1.setAttribute('class', 'ladder-rail');
        this.svgEl.appendChild(rail1);

        // Rail 2
        const rail2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        rail2.setAttribute('x1', p1.x - perpX);
        rail2.setAttribute('y1', p1.y - perpY);
        rail2.setAttribute('x2', p2.x - perpX);
        rail2.setAttribute('y2', p2.y - perpY);
        rail2.setAttribute('class', 'ladder-rail');
        this.svgEl.appendChild(rail2);

        // Rungs
        const steps = 6;
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          const cx = p1.x + dx * t;
          const cy = p1.y + dy * t;
          const rung = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          rung.setAttribute('x1', cx + perpX);
          rung.setAttribute('y1', cy + perpY);
          rung.setAttribute('x2', cx - perpX);
          rung.setAttribute('y2', cy - perpY);
          rung.setAttribute('class', 'ladder-rung');
          this.svgEl.appendChild(rung);
        }
      });

      // Render Snakes
      Object.entries(SNAKES).forEach(([head, tail]) => {
        const pHead = this.getCellCenter(parseInt(head, 10));
        const pTail = this.getCellCenter(parseInt(tail, 10));

        const midX = (pHead.x + pTail.x) / 2 + (Math.sin(pHead.y) * 25);
        const midY = (pHead.y + pTail.y) / 2;

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        const d = `M ${pHead.x} ${pHead.y} Q ${midX} ${midY} ${pTail.x} ${pTail.y}`;
        path.setAttribute('d', d);
        path.setAttribute('class', 'snake-body');
        this.svgEl.appendChild(path);

        // Head marker
        const headCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        headCircle.setAttribute('cx', pHead.x);
        headCircle.setAttribute('cy', pHead.y);
        headCircle.setAttribute('r', 8);
        headCircle.setAttribute('class', 'snake-head-circle');
        this.svgEl.appendChild(headCircle);
      });
    }

    renderTokens() {
      if (!this.container) return;
      // Remove old tokens
      const oldTokens = this.container.querySelectorAll('.snakes-token');
      oldTokens.forEach(t => t.remove());

      this.players.forEach((p, idx) => {
        const token = document.createElement('div');
        token.className = 'snakes-token';
        token.id = `snakes-token-${p.id}`;
        token.style.background = p.color;
        token.innerHTML = `<span class="token-avatar">${p.avatar}</span>`;
        this.container.appendChild(token);
      });

      this.updateTokensPosition(false);
    }

    updateTokensPosition(animate = true) {
      this.players.forEach((p, idx) => {
        const token = document.getElementById(`snakes-token-${p.id}`);
        if (!token) return;
        const pos = this.getCellCenter(p.position);

        // Small offset for multiple tokens on same cell
        const offsetAngle = (idx * (Math.PI * 2)) / this.players.length;
        const offX = Math.cos(offsetAngle) * 6;
        const offY = Math.sin(offsetAngle) * 6;

        token.style.transition = animate ? 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)' : 'none';
        token.style.left = `${pos.x + offX}px`;
        token.style.top = `${pos.y + offY}px`;
      });
    }

    renderPlayersHUD() {
      if (!this.playersHudEl) return;
      this.playersHudEl.innerHTML = this.players.map((p, idx) => {
        const isCurrent = idx === this.currentTurnIndex;
        return `
          <div class="snakes-player-chip ${isCurrent ? 'active-turn' : ''}" id="snakes-chip-${p.id}" style="border-color:${p.color}">
            <span class="chip-avatar">${p.avatar}</span>
            <div class="chip-info">
              <span class="chip-name" style="color:${p.color}">${escapeHtml(p.name)}</span>
              <span class="chip-pos">Tile ${p.position} / 100</span>
            </div>
            ${p.isAi ? '<span class="ai-badge">AI</span>' : ''}
          </div>
        `;
      }).join('');
    }

    updateStatusTurn() {
      const activePlayer = this.players[this.currentTurnIndex];
      if (!activePlayer) return;

      const isMyTurn = this.isWifiMatch ? (this.currentTurnIndex === this.mySeatIndex) : (!activePlayer.isAi);

      if (this.statusMsgEl) {
        if (this.isWifiMatch && isMyTurn) {
          this.statusMsgEl.innerHTML = `YOUR TURN: <strong style="color:${activePlayer.color}">ROLL QUANTUM DICE!</strong>`;
        } else {
          this.statusMsgEl.innerHTML = `TURN: <strong style="color:${activePlayer.color}">${escapeHtml(activePlayer.name)}</strong>`;
        }
      }
      if (this.statusSubEl) {
        if (this.isWifiMatch && !isMyTurn) {
          this.statusSubEl.textContent = activePlayer.isAi
            ? 'Cyber AI calculating trajectory...'
            : `Waiting for ${activePlayer.name} over Wi-Fi...`;
        } else {
          this.statusSubEl.textContent = activePlayer.isAi
            ? 'Autonomous AI calculating trajectory...'
            : 'Roll the quantum dice to advance.';
        }
      }

      if (this.diceBtn) {
        this.diceBtn.disabled = !isMyTurn || this.isRolling || this.isGameOver;
        this.diceBtn.classList.toggle('neon-green', isMyTurn && !this.isRolling);
      }

      this.renderPlayersHUD();
    }

    handlePlayerRoll() {
      const activePlayer = this.players[this.currentTurnIndex];
      if (!activePlayer || this.isRolling || this.isGameOver) return;
      if (this.isWifiMatch && this.currentTurnIndex !== this.mySeatIndex) return;
      if (!this.isWifiMatch && activePlayer.isAi) return;
      this.executeRoll();
    }

    triggerAutonomousAiTurn() {
      if (this.isGameOver) return;
      const activePlayer = this.players[this.currentTurnIndex];
      if (!activePlayer || !activePlayer.isAi) return;
      // In Wi-Fi match, only host device executes and broadcasts AI turns
      if (this.isWifiMatch && this.mySeatIndex !== 0) return;

      this.aiTimeout = setTimeout(() => {
        if (!this.isGameOver && activePlayer.id === this.players[this.currentTurnIndex].id) {
          this.executeRoll();
        }
      }, 750);
    }

    executeRoll(remoteRoll = null) {
      if (this.isRolling || this.isGameOver) return;
      this.isRolling = true;

      const activePlayer = this.players[this.currentTurnIndex];
      if (this.diceBtn) this.diceBtn.disabled = true;

      if (global.soundEngine && typeof global.soundEngine.playDiceRoll === 'function') {
        global.soundEngine.playDiceRoll();
      }

      const roll = (remoteRoll !== null && remoteRoll !== undefined) ? remoteRoll : (Math.floor(Math.random() * 6) + 1);

      // Broadcast over Wi-Fi if this device initiated the roll
      if (this.isWifiMatch && remoteRoll === null) {
        if (typeof global.broadcastArcadeAction === 'function') {
          global.broadcastArcadeAction('snakes', 'roll', {
            seatIndex: this.currentTurnIndex,
            roll
          });
        }
      }

      if (this.diceEl) {
        this.diceEl.classList.add('rolling');
      }

      setTimeout(() => {
        if (this.diceEl) {
          this.diceEl.classList.remove('rolling');
          this.diceEl.dataset.value = roll;
          this.renderDiceFace(this.diceEl, roll);
        }

        if (this.statusSubEl) {
          this.statusSubEl.textContent = `${activePlayer.name} rolled a ${roll}!`;
        }

        this.movePlayerStepByStep(activePlayer, roll, () => {
          this.checkTileTrigger(activePlayer, () => {
            this.isRolling = false;

            if (activePlayer.position === 100) {
              this.handleVictory(activePlayer);
              return;
            }

            // Next turn: rolling a 6 gives another turn!
            if (roll === 6) {
              if (this.statusSubEl) {
                this.statusSubEl.textContent = `⚡ Rolled 6! ${activePlayer.name} rolls again!`;
              }
              if (activePlayer.isAi) {
                this.triggerAutonomousAiTurn();
              } else {
                this.updateStatusTurn();
              }
            } else {
              this.currentTurnIndex = (this.currentTurnIndex + 1) % this.players.length;
              this.updateStatusTurn();
              const nextPlayer = this.players[this.currentTurnIndex];
              if (nextPlayer.isAi) {
                this.triggerAutonomousAiTurn();
              }
            }

            // Flush any remote Wi-Fi roll that arrived right as animation ended
            if (this.isWifiMatch && this.pendingRemoteRolls.length > 0 && !this.isGameOver) {
              const nextRemote = this.pendingRemoteRolls.shift();
              if (nextRemote.seatIndex !== undefined) {
                this.currentTurnIndex = nextRemote.seatIndex;
              }
              this.executeRoll(nextRemote.roll);
            }
          });
        });
      }, 650);
    }

    renderDiceFace(diceEl, num) {
      if (!diceEl) return;
      const dotConfigs = {
        1: [4],
        2: [0, 8],
        3: [0, 4, 8],
        4: [0, 2, 6, 8],
        5: [0, 2, 4, 6, 8],
        6: [0, 2, 3, 5, 6, 8]
      };
      let dots = diceEl.querySelectorAll('.dice-dot');
      if (dots.length < 9) {
        diceEl.innerHTML = '';
        for (let i = 0; i < 9; i++) {
          const dot = document.createElement('span');
          dot.className = 'dice-dot';
          diceEl.appendChild(dot);
        }
        dots = diceEl.querySelectorAll('.dice-dot');
      }
      const active = dotConfigs[num] || dotConfigs[1];
      dots.forEach((dot, idx) => {
        dot.style.opacity = active.includes(idx) ? '1' : '0';
      });
    }

    movePlayerStepByStep(player, steps, onComplete) {
      let remaining = steps;
      let direction = 1;

      const step = () => {
        if (remaining <= 0) {
          onComplete();
          return;
        }

        // Exact 100 rule: reverse direction cleanly if hitting/exceeding 100
        if (direction === 1 && player.position >= 100) {
          direction = -1;
        }
        player.position = Math.max(1, player.position + direction);

        if (global.soundEngine && typeof global.soundEngine.playPawnMove === 'function') {
          global.soundEngine.playPawnMove();
        }

        this.updateTokensPosition(true);
        this.renderPlayersHUD();
        remaining--;
        setTimeout(step, 180);
      };

      step();
    }

    checkTileTrigger(player, onComplete) {
      const pos = player.position;

      // 1. Quantum Ladder Climb
      if (LADDERS[pos]) {
        const destination = LADDERS[pos];
        if (this.statusSubEl) {
          this.statusSubEl.textContent = `🚀 QUANTUM TELEPORTER! ${player.name} climbs to ${destination}!`;
        }
        if (global.soundEngine && typeof global.soundEngine.playLadderClimb === 'function') {
          global.soundEngine.playLadderClimb();
        }

        setTimeout(() => {
          player.position = destination;
          this.updateTokensPosition(true);
          this.renderPlayersHUD();

          // Particle burst
          const center = this.getCellCenter(destination);
          if (global.fxCanvas) {
            global.fxCanvas.emitBurst(center.x, center.y, '#00ff88', 25);
          }
          setTimeout(onComplete, 500);
        }, 500);
        return;
      }

      // 2. Glitch Snake Slide
      if (SNAKES[pos]) {
        const destination = SNAKES[pos];
        if (this.statusSubEl) {
          this.statusSubEl.textContent = `⚠️ GLITCH TRAP DETECTED! ${player.name} drops to ${destination}!`;
        }
        if (global.soundEngine && typeof global.soundEngine.playSnakeSlide === 'function') {
          global.soundEngine.playSnakeSlide();
        }

        setTimeout(() => {
          player.position = destination;
          this.updateTokensPosition(true);
          this.renderPlayersHUD();

          const center = this.getCellCenter(destination);
          if (global.fxCanvas) {
            global.fxCanvas.emitBurst(center.x, center.y, '#ff0055', 25);
          }
          setTimeout(onComplete, 500);
        }, 500);
        return;
      }

      onComplete();
    }

    handleVictory(winner) {
      this.isGameOver = true;
      if (global.soundEngine && typeof global.soundEngine.playMatchVictory === 'function') {
        global.soundEngine.playMatchVictory();
      }
      if (global.fxCanvas) {
        global.fxCanvas.emitVictoryConfetti();
      }

      if (this.statusMsgEl) {
        this.statusMsgEl.innerHTML = `👑 <strong style="color:var(--neon-gold)">${escapeHtml(winner.name)} WINS THE CYBERGRID!</strong>`;
      }
      if (this.statusSubEl) {
        this.statusSubEl.textContent = `Mastery of quantum teleporters and tactical navigation demonstrated!`;
      }

      if (global.showToast) {
        global.showToast(`🏆 ${winner.name} reached Tile 100 and claimed victory!`);
      }
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  global.SnakesAndLaddersGame = SnakesAndLaddersGame;
  global.snakesGame = new SnakesAndLaddersGame();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (document.getElementById('snakes-board-container')) {
        global.snakesGame.init();
      }
    });
  } else {
    if (document.getElementById('snakes-board-container')) {
      global.snakesGame.init();
    }
  }
})(window);

