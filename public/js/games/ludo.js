/**
 * CYBER LUDO ROYALE
 * Complete 4-Player Autonomous Esports Ludo Engine
 * Features:
 * - 15x15 Cyberpunk Neon Grid with 52 Track Tiles, Safe Stars, and 4 Home Corridors
 * - Full Autonomous AI Bot Opponents with Intelligent Heuristic Decision Matrix
 * - 3D Dice Rolling Animation with Realistic Sound Synthesis
 * - Multi-Token Conflict Detection, Captures, Extra Turn Rules, and Win Conditions
 */

(function (global) {
  // 15x15 Grid Track Coordinates Mapping (row, col) from 0 to 14
  // 52 common track spaces in clockwise order starting from Red's entry point
  const TRACK_COORDS = [
    // Red quadrant exit -> moving right (row 6, cols 1 to 5)
    { r: 6, c: 1 }, { r: 6, c: 2 }, { r: 6, c: 3 }, { r: 6, c: 4 }, { r: 6, c: 5 },
    // Turning up into Green's left corridor (row 5 to 0, col 6)
    { r: 5, c: 6 }, { r: 4, c: 6 }, { r: 3, c: 6 }, { r: 2, c: 6 }, { r: 1, c: 6 }, { r: 0, c: 6 },
    // Top-most crossing (col 7, 8)
    { r: 0, c: 7 }, { r: 0, c: 8 },
    // Green quadrant exit -> moving down (row 1 to 5, col 8)
    { r: 1, c: 8 }, { r: 2, c: 8 }, { r: 3, c: 8 }, { r: 4, c: 8 }, { r: 5, c: 8 },
    // Turning right into Yellow's top corridor (row 6, cols 9 to 14)
    { r: 6, c: 9 }, { r: 6, c: 10 }, { r: 6, c: 11 }, { r: 6, c: 12 }, { r: 6, c: 13 }, { r: 6, c: 14 },
    // Right-most crossing (row 7, 8)
    { r: 7, c: 14 }, { r: 8, c: 14 },
    // Yellow quadrant exit -> moving left (row 8, cols 13 down to 9)
    { r: 8, c: 13 }, { r: 8, c: 12 }, { r: 8, c: 11 }, { r: 8, c: 10 }, { r: 8, c: 9 },
    // Turning down into Blue's right corridor (row 9 to 14, col 8)
    { r: 9, c: 8 }, { r: 10, c: 8 }, { r: 11, c: 8 }, { r: 12, c: 8 }, { r: 13, c: 8 }, { r: 14, c: 8 },
    // Bottom-most crossing (col 7, 6)
    { r: 14, c: 7 }, { r: 14, c: 6 },
    // Blue quadrant exit -> moving up (row 13 down to 9, col 6)
    { r: 13, c: 6 }, { r: 12, c: 6 }, { r: 11, c: 6 }, { r: 10, c: 6 }, { r: 9, c: 6 },
    // Turning left into Red's bottom corridor (row 8, cols 5 down to 0)
    { r: 8, c: 5 }, { r: 8, c: 4 }, { r: 8, c: 3 }, { r: 8, c: 2 }, { r: 8, c: 1 }, { r: 8, c: 0 },
    // Left-most crossing (row 7)
    { r: 7, c: 0 }, { r: 6, c: 0 }
  ];

  // 4 Home Runways (5 steps leading directly to central Home)
  const HOME_RUNWAYS = {
    red: [
      { r: 7, c: 1 }, { r: 7, c: 2 }, { r: 7, c: 3 }, { r: 7, c: 4 }, { r: 7, c: 5 }
    ],
    green: [
      { r: 1, c: 7 }, { r: 2, c: 7 }, { r: 3, c: 7 }, { r: 4, c: 7 }, { r: 5, c: 7 }
    ],
    yellow: [
      { r: 7, c: 13 }, { r: 7, c: 12 }, { r: 7, c: 11 }, { r: 7, c: 10 }, { r: 7, c: 9 }
    ],
    blue: [
      { r: 13, c: 7 }, { r: 12, c: 7 }, { r: 11, c: 7 }, { r: 10, c: 7 }, { r: 9, c: 7 }
    ]
  };

  // Safe star tile track indexes
  const SAFE_TILES = [0, 8, 13, 21, 26, 34, 39, 47];

  // Starting track indexes for each color
  const START_TILES = {
    red: 0,
    green: 13,
    yellow: 26,
    blue: 39
  };

  // Base Yard slot coordinates for each color
  const YARD_COORDS = {
    red: [
      { r: 2, c: 2 }, { r: 2, c: 3 }, { r: 3, c: 2 }, { r: 3, c: 3 }
    ],
    green: [
      { r: 2, c: 11 }, { r: 2, c: 12 }, { r: 3, c: 11 }, { r: 3, c: 12 }
    ],
    yellow: [
      { r: 11, c: 11 }, { r: 11, c: 12 }, { r: 12, c: 11 }, { r: 12, c: 12 }
    ],
    blue: [
      { r: 11, c: 2 }, { r: 11, c: 3 }, { r: 12, c: 2 }, { r: 12, c: 3 }
    ]
  };

  const PLAYER_DEFS = [
    { id: 'red', name: 'CYBER_RED', color: '#ff0055', avatar: '🥷', isAi: false },
    { id: 'green', name: 'QUANTUM_GREEN', color: '#00ff88', avatar: '🤖', isAi: true },
    { id: 'yellow', name: 'SOLAR_YELLOW', color: '#ffb700', avatar: '⚡', isAi: true },
    { id: 'blue', name: 'NEON_BLUE', color: '#00f0ff', avatar: '👾', isAi: true }
  ];

  class LudoGame {
    constructor() {
      this.players = [];
      this.currentTurnIndex = 0;
      this.currentDice = null;
      this.consecutiveSixes = 0;
      this.isRolling = false;
      this.isMoving = false;
      this.isGameOver = false;
      this.aiTimeout = null;
      this.mode = 'vs3'; // 'vs3', 'vs1', 'pass4', 'pass2'
      this.winningRank = [];

      this.isWifiMatch = false;
      this.mySeatIndex = 0;
      this.wifiMatchId = null;
      this.pendingRemoteActions = [];
      this.autoMoveTimeout = null;
      this.moveAnimTimeout = null;
    }

    cleanup() {
      clearTimeout(this.aiTimeout);
      clearTimeout(this.autoMoveTimeout);
      clearTimeout(this.moveAnimTimeout);
      this.aiTimeout = null;
      this.autoMoveTimeout = null;
      this.moveAnimTimeout = null;
      this.pendingRemoteActions = [];
      this.isWifiMatch = false;
      this.wifiMatchId = null;
      this.isRolling = false;
      this.isMoving = false;
    }

    startWifiMatch(config, matchId, mySeatIndex = 0) {
      clearTimeout(this.aiTimeout);
      clearTimeout(this.autoMoveTimeout);
      clearTimeout(this.moveAnimTimeout);
      this.pendingRemoteActions = [];
      this.isWifiMatch = true;
      this.wifiMatchId = matchId;
      this.mySeatIndex = mySeatIndex;
      this.isGameOver = false;
      this.isRolling = false;
      this.isMoving = false;
      this.currentDice = null;
      this.consecutiveSixes = 0;
      this.winningRank = [];

      const seats = (config && config.seats && config.seats.length >= 2) ? config.seats : [
        { id: 'p1', name: (global.currentUser?.username || 'Operator'), avatar: (global.currentUser?.avatar || '🥷'), isAi: false },
        { id: 'p2', name: 'Cyber Bot 1', avatar: '⚡', isAi: true }
      ];

      this.players = [];
      const baseDefs = seats.length === 2
        ? [PLAYER_DEFS[0], PLAYER_DEFS[2]] // Red vs Yellow opposite corners for 2P
        : PLAYER_DEFS;

      seats.forEach((seat, idx) => {
        const def = baseDefs[idx] || PLAYER_DEFS[idx % 4];
        this.players.push({
          id: def.id,
          name: seat.name || def.name,
          avatar: (global.AVATARS && global.AVATARS[seat.avatar]) ? global.AVATARS[seat.avatar] : (seat.avatar || def.avatar),
          color: def.color,
          isAi: !!seat.isAi,
          seatIndex: idx,
          userId: seat.userId || null,
          tokens: [
            { id: 0, step: -1 },
            { id: 1, step: -1 },
            { id: 2, step: -1 },
            { id: 3, step: -1 }
          ],
          hasWon: false
        });
      });

      this.currentTurnIndex = 0;
      this.renderHUD();
      this.updateDiceFace(1);
      this.renderTokens();
      this.updateTurnUI();

      if (global.showToast) {
        global.showToast(`🎮 Wi-Fi Ludo Match Started! Seat ${this.mySeatIndex + 1}: ${this.players[this.mySeatIndex]?.name || 'Player'}`);
      }

      if (this.getCurrentPlayer()?.isAi && this.mySeatIndex === 0) {
        this.triggerAiTurn();
      }
    }

    startWifiGame(config, matchId, mySeatIndex = 0) {
      return this.startWifiMatch(config, matchId, mySeatIndex);
    }

    handleRemoteAction(action, payload) {
      if (!this.isWifiMatch || this.isGameOver) return;
      if (this.isRolling || this.isMoving) {
        this.pendingRemoteActions.push({ action, payload });
        return;
      }
      this._applyRemoteAction(action, payload);
    }

    _applyRemoteAction(action, payload) {
      if (action === 'roll') {
        if (payload.seatIndex !== undefined) {
          this.currentTurnIndex = payload.seatIndex;
        }
        this.executeRoll(payload.roll);
      } else if (action === 'move') {
        const player = this.players[payload.seatIndex];
        if (player) {
          const token = player.tokens.find(t => t.id === payload.tokenId);
          if (token) {
            this.moveToken(player, token, payload.steps, true);
          }
        }
      }
    }

    flushRemoteQueue() {
      if (!this.isWifiMatch || this.isRolling || this.isMoving || this.isGameOver) return;
      if (this.pendingRemoteActions.length > 0) {
        const next = this.pendingRemoteActions.shift();
        this._applyRemoteAction(next.action, next.payload);
      }
    }

    init() {
      this.setupDOM();
      this.renderBoard();
      this.resetGame();
    }

    setupDOM() {
      this.boardContainer = document.getElementById('ludo-board-container');
      this.diceEl = document.getElementById('ludo-dice-cube');
      this.diceBtn = document.getElementById('btn-ludo-roll');
      this.statusMsgEl = document.getElementById('ludo-status-headline');
      this.statusSubEl = document.getElementById('ludo-status-sub');
      this.hudEl = document.getElementById('ludo-players-hud');
      this.modeSelectEl = document.getElementById('ludo-mode-select');
      this.resetBtn = document.getElementById('btn-ludo-reset');
      this.leaveBtn = document.getElementById('btn-ludo-leave');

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
          this.pendingRemoteActions = [];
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
          this.pendingRemoteActions = [];
          this.mode = e.target.value;
          this.resetGame();
        });
      }

      if (window.ResizeObserver && this.boardContainer) {
        this.resizeObserver = new ResizeObserver(() => {
          this.renderTokens();
        });
        this.resizeObserver.observe(this.boardContainer);
      }
      window.addEventListener('resize', () => this.renderTokens());
    }

    resetGame() {
      clearTimeout(this.aiTimeout);
      this.isRolling = false;
      this.isMoving = false;
      this.isGameOver = false;
      this.currentDice = null;
      this.consecutiveSixes = 0;
      this.winningRank = [];

      const userName = (global.currentUser && global.currentUser.username) || 'Operator';
      const userAvatar = (global.currentUser && global.currentUser.avatar) || '🥷';

      // Setup players based on mode
      let activeCount = 4;
      let passAndPlay = false;

      if (this.mode === 'vs1') {
        activeCount = 2; // Red vs Yellow (opposite sides)
        passAndPlay = false;
      } else if (this.mode === 'pass2') {
        activeCount = 2;
        passAndPlay = true;
      } else if (this.mode === 'pass4') {
        activeCount = 4;
        passAndPlay = true;
      }

      this.players = [];
      const baseDefs = (activeCount === 2)
        ? [PLAYER_DEFS[0], PLAYER_DEFS[2]] // Red and Yellow
        : PLAYER_DEFS;

      baseDefs.forEach((def, idx) => {
        const isHuman = passAndPlay ? true : (idx === 0);
        this.players.push({
          id: def.id,
          name: idx === 0 ? userName : (passAndPlay ? `Player ${idx + 1}` : def.name),
          avatar: idx === 0 ? userAvatar : def.avatar,
          color: def.color,
          isAi: !isHuman,
          tokens: [
            { id: 0, step: -1 }, // -1 means in yard
            { id: 1, step: -1 },
            { id: 2, step: -1 },
            { id: 3, step: -1 }
          ],
          hasWon: false
        });
      });

      this.currentTurnIndex = 0;
      this.renderHUD();
      this.updateDiceFace(1);
      this.renderTokens();
      this.updateTurnUI();

      if (this.getCurrentPlayer().isAi) {
        this.triggerAiTurn();
      }
    }

    getCurrentPlayer() {
      return this.players[this.currentTurnIndex];
    }

    renderBoard() {
      if (!this.boardContainer) return;
      this.boardContainer.innerHTML = '';

      const boardGrid = document.createElement('div');
      boardGrid.className = 'ludo-board-grid';
      boardGrid.id = 'ludo-grid';

      // Generate 15x15 = 225 cells
      for (let r = 0; r < 15; r++) {
        for (let c = 0; c < 15; c++) {
          const cell = document.createElement('div');
          cell.className = 'ludo-cell';
          cell.dataset.row = r;
          cell.dataset.col = c;

          // Check if this cell is in a Home Base Yard
          if (r < 6 && c < 6) {
            cell.classList.add('yard-cell', 'yard-red');
          } else if (r < 6 && c > 8) {
            cell.classList.add('yard-cell', 'yard-green');
          } else if (r > 8 && c > 8) {
            cell.classList.add('yard-cell', 'yard-yellow');
          } else if (r > 8 && c < 6) {
            cell.classList.add('yard-cell', 'yard-blue');
          } else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) {
            // Center Home Zone
            cell.classList.add('center-home-cell');
          } else {
            // Track or Home Runway
            cell.classList.add('track-cell');

            // Home Runways
            if (r === 7 && c >= 1 && c <= 5) cell.classList.add('runway-red');
            if (c === 7 && r >= 1 && r <= 5) cell.classList.add('runway-green');
            if (r === 7 && c >= 9 && c <= 13) cell.classList.add('runway-yellow');
            if (c === 7 && r >= 9 && r <= 13) cell.classList.add('runway-blue');

            // Starting spots
            if (r === 6 && c === 1) cell.classList.add('start-red');
            if (r === 1 && c === 8) cell.classList.add('start-green');
            if (r === 8 && c === 13) cell.classList.add('start-yellow');
            if (r === 13 && c === 6) cell.classList.add('start-blue');

            // Star Safe markings
            const trackIdx = this.getTrackIndexFromCoords(r, c);
            if (trackIdx !== -1 && SAFE_TILES.includes(trackIdx)) {
              cell.classList.add('safe-star-cell');
              cell.innerHTML = '<span class="safe-star">★</span>';
            }
          }

          boardGrid.appendChild(cell);
        }
      }

      // Add central victory crystal icon
      const centerOverlay = document.createElement('div');
      centerOverlay.className = 'ludo-center-crown';
      centerOverlay.innerHTML = '👑<span class="center-label">HOME</span>';
      boardGrid.appendChild(centerOverlay);

      // Add Tokens Layer Container
      const tokenLayer = document.createElement('div');
      tokenLayer.className = 'ludo-token-layer';
      tokenLayer.id = 'ludo-tokens-layer';
      boardGrid.appendChild(tokenLayer);

      this.boardContainer.appendChild(boardGrid);
    }

    getTrackIndexFromCoords(r, c) {
      return TRACK_COORDS.findIndex(t => t.r === r && t.c === c);
    }

    renderHUD() {
      if (!this.hudEl) return;
      this.hudEl.innerHTML = '';

      this.players.forEach((p, idx) => {
        const chip = document.createElement('div');
        chip.className = `ludo-player-card ${idx === this.currentTurnIndex ? 'active' : ''}`;
        chip.id = `ludo-hud-player-${p.id}`;
        chip.style.borderColor = p.color;

        const homeCount = p.tokens.filter(t => t.step === 56).length;

        chip.innerHTML = `
          <div class="lpc-avatar-box" style="background:${p.color}22; border:1px solid ${p.color};">
            <span class="lpc-avatar">${p.avatar}</span>
          </div>
          <div class="lpc-info">
            <div class="lpc-name" style="color:${p.color}">${p.name}</div>
            <div class="lpc-status">${p.isAi ? '🤖 BOT' : '🎮 OPERATOR'} • HOME: ${homeCount}/4</div>
          </div>
          <div class="lpc-progress-dots">
            ${[0, 1, 2, 3].map(i => `
              <span class="lpc-dot ${i < homeCount ? 'scored' : ''}" style="background:${i < homeCount ? p.color : '#334155'}"></span>
            `).join('')}
          </div>
        `;
        this.hudEl.appendChild(chip);
      });
    }

    renderTokens() {
      const layer = document.getElementById('ludo-tokens-layer');
      if (!layer) return;
      layer.innerHTML = '';

      const gridRect = document.getElementById('ludo-grid');
      if (!gridRect) return;
      const cellSize = gridRect.clientWidth / 15;

      // Group tokens sharing the same board coordinate to prevent total overlap
      const cellGroups = {};
      this.players.forEach((player) => {
        player.tokens.forEach((token) => {
          const coords = this.getTokenCoords(player, token);
          if (!coords) return;
          const key = `${coords.r},${coords.c}`;
          if (!cellGroups[key]) cellGroups[key] = [];
          cellGroups[key].push({ player, token, coords });
        });
      });

      Object.values(cellGroups).forEach((group) => {
        const count = group.length;
        group.forEach(({ player, token, coords }, stackIdx) => {
          const tokenEl = document.createElement('div');
          tokenEl.className = `ludo-token token-${player.id}`;
          tokenEl.id = `ludo-token-${player.id}-${token.id}`;
          tokenEl.dataset.playerId = player.id;
          tokenEl.dataset.tokenId = token.id;

          let offX = 0;
          let offY = 0;
          if (count > 1) {
            const angle = (stackIdx * Math.PI * 2) / count;
            offX = Math.cos(angle) * (cellSize * 0.16);
            offY = Math.sin(angle) * (cellSize * 0.16);
          }

          const sizeFactor = count > 1 ? 0.62 : 0.72;
          const pxSize = Math.max(16, cellSize * sizeFactor);

          tokenEl.style.width = `${pxSize}px`;
          tokenEl.style.height = `${pxSize}px`;
          tokenEl.style.left = `${coords.c * cellSize + (cellSize - pxSize) / 2 + offX}px`;
          tokenEl.style.top = `${coords.r * cellSize + (cellSize - pxSize) / 2 + offY}px`;
          tokenEl.style.backgroundColor = player.color;
          tokenEl.style.boxShadow = `0 0 10px ${player.color}, inset 0 0 4px #fff`;

          if (token.step === 56) {
            tokenEl.classList.add('token-home');
          }

          // Click and Touch handler for human moves
          const onTokenTap = (e) => {
            if (e && e.cancelable) e.preventDefault();
            this.handleTokenClick(player.id, token.id);
          };
          tokenEl.addEventListener('click', onTokenTap);
          tokenEl.addEventListener('touchstart', onTokenTap, { passive: false });

          layer.appendChild(tokenEl);
        });
      });
    }

    getTokenCoords(player, token) {
      if (token.step === -1) {
        // Base Yard slot
        return YARD_COORDS[player.id][token.id];
      } else if (token.step >= 0 && token.step <= 50) {
        // Common 52 track loop
        const start = START_TILES[player.id];
        const trackIdx = (start + token.step) % 52;
        return TRACK_COORDS[trackIdx];
      } else if (token.step >= 51 && token.step <= 55) {
        // Home runway corridor
        const runwayIdx = token.step - 51;
        return HOME_RUNWAYS[player.id][runwayIdx];
      } else if (token.step === 56) {
        // Central victory cell
        return { r: 7, c: 7 };
      }
      return null;
    }

    updateTurnUI() {
      const p = this.getCurrentPlayer();
      if (!p) return;

      const isMyTurn = this.isWifiMatch
        ? (this.currentTurnIndex === this.mySeatIndex)
        : !p.isAi;

      if (this.statusMsgEl) {
        this.statusMsgEl.textContent = `${p.name}'s TURN`;
        this.statusMsgEl.style.color = p.color;
      }

      if (this.statusSubEl) {
        if (this.isWifiMatch) {
          if (p.isAi) {
            this.statusSubEl.textContent = this.mySeatIndex === 0
              ? '🤖 Cyber AI computing tactical probability...'
              : 'Waiting for Cyber AI over Wi-Fi...';
          } else if (isMyTurn) {
            this.statusSubEl.textContent = this.currentDice
              ? `🎯 YOUR TURN! Rolled a ${this.currentDice}! Select a flashing token to advance`
              : '⚡ YOUR TURN! Roll the quantum dice to strike';
          } else {
            this.statusSubEl.textContent = `📶 Waiting for ${p.name} over Wi-Fi...`;
          }
        } else {
          if (p.isAi) {
            this.statusSubEl.textContent = 'Cyber AI computing tactical probability...';
          } else {
            this.statusSubEl.textContent = this.currentDice
              ? `Rolled a ${this.currentDice}! Select a highlighted token to advance`
              : 'Roll the quantum dice to strike';
          }
        }
      }

      // Update HUD active indicators
      this.players.forEach((pl, idx) => {
        const card = document.getElementById(`ludo-hud-player-${pl.id}`);
        if (card) {
          if (idx === this.currentTurnIndex) {
            card.classList.add('active');
          } else {
            card.classList.remove('active');
          }
        }
      });

      if (this.diceBtn) {
        if (this.isWifiMatch) {
          this.diceBtn.disabled = this.isRolling || this.isMoving || !isMyTurn || (this.currentDice !== null);
        } else {
          this.diceBtn.disabled = this.isRolling || this.isMoving || p.isAi || (this.currentDice !== null);
        }
      }
    }

    handlePlayerRoll() {
      const p = this.getCurrentPlayer();
      if (this.isRolling || this.isMoving || this.isGameOver || this.currentDice !== null) {
        return;
      }
      if (this.isWifiMatch) {
        if (this.currentTurnIndex !== this.mySeatIndex) return;
      } else {
        if (p.isAi) return;
      }
      this.executeRoll();
    }

    executeRoll(remoteRoll = null) {
      this.isRolling = true;
      clearTimeout(this.autoMoveTimeout);
      if (this.diceBtn) this.diceBtn.disabled = true;

      if (global.soundEngine && typeof global.soundEngine.playDiceRoll === 'function') {
        global.soundEngine.playDiceRoll();
      }

      if (this.diceEl) {
        this.diceEl.classList.add('rolling');
      }

      const rollAnimMs = remoteRoll !== null ? 320 : 650;

      setTimeout(() => {
        if (this.diceEl) {
          this.diceEl.classList.remove('rolling');
        }

        const roll = (remoteRoll !== null) ? remoteRoll : (Math.floor(Math.random() * 6) + 1);
        this.currentDice = roll;
        this.updateDiceFace(roll);
        this.isRolling = false;

        // Broadcast roll over Wi-Fi if initiated on this device
        if (this.isWifiMatch && remoteRoll === null) {
          if (typeof global.broadcastArcadeAction === 'function') {
            global.broadcastArcadeAction('ludo', 'roll', {
              seatIndex: this.currentTurnIndex,
              roll
            });
          }
        }

        const p = this.getCurrentPlayer();

        // 3 consecutive 6s penalty
        if (roll === 6) {
          this.consecutiveSixes++;
          if (this.consecutiveSixes >= 3) {
            this.statusSubEl.textContent = '3 consecutive 6s! Turn forfeited.';
            this.consecutiveSixes = 0;
            this.currentDice = null;
            setTimeout(() => this.nextTurn(), 900);
            return;
          }
        } else {
          this.consecutiveSixes = 0;
        }

        // Check movable tokens
        const movableTokens = this.getMovableTokens(p, roll);

        if (movableTokens.length === 0) {
          if (this.statusSubEl) {
            this.statusSubEl.textContent = `Rolled a ${roll}. No valid tactical moves available.`;
          }
          this.currentDice = null;
          setTimeout(() => this.nextTurn(), 800);
        } else if (p.isAi) {
          // In Wi-Fi mode, only Host (Seat 0) computes and broadcasts bot move
          if (!this.isWifiMatch || this.mySeatIndex === 0) {
            this.autoMoveTimeout = setTimeout(() => {
              const chosenToken = this.chooseBestAiToken(p, movableTokens, roll);
              this.moveToken(p, chosenToken, roll);
            }, 500);
          } else {
            this.flushRemoteQueue();
          }
        } else {
          // Human Player
          const isMyTurn = this.isWifiMatch ? (this.currentTurnIndex === this.mySeatIndex) : true;
          if (isMyTurn) {
            if (movableTokens.length === 1) {
              this.highlightTokens(movableTokens);
              this.autoMoveTimeout = setTimeout(() => {
                if (!this.isMoving && this.currentDice !== null) {
                  this.moveToken(p, movableTokens[0], roll);
                }
              }, 350);
            } else {
              this.highlightTokens(movableTokens);
              if (this.statusSubEl) {
                this.statusSubEl.textContent = `Rolled a ${roll}! Click a flashing token to move.`;
              }
            }
          } else {
            if (this.statusSubEl) {
              this.statusSubEl.textContent = `${p.name} rolled a ${roll}! Selecting tactical token...`;
            }
            this.flushRemoteQueue();
          }
        }
      }, rollAnimMs);
    }

    updateDiceFace(val) {
      if (!this.diceEl) return;
      const dotConfigs = {
        1: [4],
        2: [0, 8],
        3: [0, 4, 8],
        4: [0, 2, 6, 8],
        5: [0, 2, 4, 6, 8],
        6: [0, 2, 3, 5, 6, 8]
      };

      const dots = this.diceEl.querySelectorAll('.dice-dot');
      dots.forEach((dot, idx) => {
        if (dotConfigs[val].includes(idx)) {
          dot.style.opacity = '1';
        } else {
          dot.style.opacity = '0';
        }
      });
    }

    getMovableTokens(player, roll) {
      const movable = [];
      player.tokens.forEach((t) => {
        if (t.step === -1) {
          // Can only deploy from yard on 6
          if (roll === 6) movable.push(t);
        } else if (t.step === 56) {
          // Already in Home
          return;
        } else if (t.step + roll <= 56) {
          movable.push(t);
        }
      });
      return movable;
    }

    highlightTokens(tokens) {
      this.clearHighlights();
      tokens.forEach((t) => {
        const el = document.getElementById(`ludo-token-${this.getCurrentPlayer().id}-${t.id}`);
        if (el) el.classList.add('movable-pulse');
      });
    }

    clearHighlights() {
      const pulsed = document.querySelectorAll('.ludo-token.movable-pulse');
      pulsed.forEach(el => el.classList.remove('movable-pulse'));
    }

    handleTokenClick(playerId, tokenId) {
      const p = this.getCurrentPlayer();
      if (p.id !== playerId || p.isAi || !this.currentDice || this.isMoving) return;
      if (this.isWifiMatch && this.currentTurnIndex !== this.mySeatIndex) return;

      const token = p.tokens.find(t => t.id === tokenId);
      if (!token) return;

      const movable = this.getMovableTokens(p, this.currentDice);
      if (!movable.some(t => t.id === tokenId)) return;

      this.clearHighlights();
      this.moveToken(p, token, this.currentDice);
    }

    moveToken(player, token, steps, isRemote = false) {
      clearTimeout(this.autoMoveTimeout);
      clearTimeout(this.moveAnimTimeout);
      this.isMoving = true;
      this.clearHighlights();
      const originalDice = this.currentDice !== null ? this.currentDice : steps;
      this.currentDice = null;

      // Broadcast move action over Wi-Fi if this client initiated it
      if (this.isWifiMatch && !isRemote) {
        if (typeof global.broadcastArcadeAction === 'function') {
          global.broadcastArcadeAction('ludo', 'move', {
            seatIndex: this.currentTurnIndex,
            tokenId: token.id,
            steps
          });
        }
      }

      let targetStep = 0;
      if (token.step === -1) {
        // Deploy to board start
        targetStep = 0;
        if (global.soundEngine && typeof global.soundEngine.playAccept === 'function') {
          global.soundEngine.playAccept();
        }
      } else {
        targetStep = token.step + steps;
      }

      // Step-by-step advance animation
      const startStep = token.step;
      let currentStepAnim = startStep === -1 ? 0 : startStep;

      const advanceAnim = () => {
        if (startStep === -1 || currentStepAnim >= targetStep) {
          token.step = targetStep;
          this.renderTokens();

          if (global.soundEngine && typeof global.soundEngine.playPawnMove === 'function') {
            global.soundEngine.playPawnMove();
          }

          // Post-move evaluation (captures, scoring, bonus rolls)
          this.evaluatePostMove(player, token, originalDice);
          return;
        }

        currentStepAnim++;
        token.step = currentStepAnim;
        this.renderTokens();
        if (global.soundEngine && typeof global.soundEngine.playPawnMove === 'function') {
          global.soundEngine.playPawnMove();
        }

        this.moveAnimTimeout = setTimeout(advanceAnim, 110);
      };

      if (startStep === -1) {
        token.step = 0;
        this.renderTokens();
        this.moveAnimTimeout = setTimeout(() => this.evaluatePostMove(player, token, originalDice), 200);
      } else {
        this.moveAnimTimeout = setTimeout(advanceAnim, 100);
      }
    }

    evaluatePostMove(player, token, roll) {
      let extraTurn = false;

      // 1. Scored to Home
      if (token.step === 56) {
        extraTurn = true;
        if (global.soundEngine && typeof global.soundEngine.playCarromPocket === 'function') {
          global.soundEngine.playCarromPocket();
        }
        if (window.fxCanvas && typeof window.fxCanvas.emitVictoryConfetti === 'function') {
          window.fxCanvas.emitVictoryConfetti();
        }
        if (this.statusSubEl) {
          this.statusSubEl.textContent = `🎯 ${player.name} scored a token into HOME! Bonus roll awarded!`;
        }

        // Check if player won
        const allHome = player.tokens.every(t => t.step === 56);
        if (allHome && !player.hasWon) {
          player.hasWon = true;
          this.winningRank.push(player);
          this.renderHUD();
          this.renderTokens();
          this.isMoving = false;
          this.handlePlayerVictory(player);
          return;
        }
      }

      // 2. Capture Check (only on common track 0..50)
      if (token.step >= 0 && token.step <= 50) {
        const myStart = START_TILES[player.id];
        const myTrackIdx = (myStart + token.step) % 52;

        // Is this a safe star tile?
        if (!SAFE_TILES.includes(myTrackIdx)) {
          // Check enemy tokens on this exact tile
          this.players.forEach((other) => {
            if (other.id === player.id) return;
            other.tokens.forEach((enemyToken) => {
              if (enemyToken.step >= 0 && enemyToken.step <= 50) {
                const enemyStart = START_TILES[other.id];
                const enemyTrackIdx = (enemyStart + enemyToken.step) % 52;

                if (enemyTrackIdx === myTrackIdx) {
                  // Captured! Send enemy back to base yard
                  enemyToken.step = -1;
                  extraTurn = true;
                  if (global.soundEngine && typeof global.soundEngine.playCarromStrike === 'function') {
                    global.soundEngine.playCarromStrike();
                  }
                  if (this.statusSubEl) {
                    this.statusSubEl.textContent = `💥 ${player.name} captured ${other.name}'s token! Bonus roll awarded!`;
                  }
                }
              }
            });
          });
        }
      }

      // 3. Rolled a 6 awards extra turn
      if (roll === 6) {
        extraTurn = true;
      }

      this.renderHUD();
      this.renderTokens();
      this.isMoving = false;

      if (extraTurn) {
        if (player.isAi) {
          if (!this.isWifiMatch || this.mySeatIndex === 0) {
            this.triggerAiTurn();
          } else {
            this.flushRemoteQueue();
          }
        } else {
          this.updateTurnUI();
          this.flushRemoteQueue();
        }
      } else {
        setTimeout(() => this.nextTurn(), 350);
      }
    }

    nextTurn() {
      if (this.isGameOver) return;
      this.currentDice = null;

      // Advance to next player who hasn't completed all tokens
      let attempts = 0;
      do {
        this.currentTurnIndex = (this.currentTurnIndex + 1) % this.players.length;
        attempts++;
      } while (this.getCurrentPlayer().hasWon && attempts < this.players.length);

      this.renderHUD();
      this.updateTurnUI();

      if (this.getCurrentPlayer().isAi) {
        if (!this.isWifiMatch || this.mySeatIndex === 0) {
          this.triggerAiTurn();
        } else {
          this.flushRemoteQueue();
        }
      } else {
        this.flushRemoteQueue();
      }
    }

    triggerAiTurn() {
      clearTimeout(this.aiTimeout);
      if (this.isWifiMatch && this.mySeatIndex !== 0) return;
      this.aiTimeout = setTimeout(() => {
        if (this.isGameOver) return;
        this.executeRoll();
      }, 750);
    }

    chooseBestAiToken(player, movableTokens, roll) {
      let bestToken = movableTokens[0];
      let bestScore = -Infinity;

      movableTokens.forEach((t) => {
        let score = 0;
        const targetStep = t.step === -1 ? 0 : t.step + roll;

        // 1. Reaching Home: Maximum Priority (+1000)
        if (targetStep === 56) {
          score += 1000;
        }

        // 2. Capturing an opponent (+800)
        if (targetStep >= 0 && targetStep <= 50) {
          const start = START_TILES[player.id];
          const trackIdx = (start + targetStep) % 52;
          if (!SAFE_TILES.includes(trackIdx)) {
            const hasEnemy = this.players.some(p =>
              p.id !== player.id &&
              p.tokens.some(et => {
                if (et.step < 0 || et.step > 50) return false;
                const eIdx = (START_TILES[p.id] + et.step) % 52;
                return eIdx === trackIdx;
              })
            );
            if (hasEnemy) score += 800;
          }
        }

        // 3. Deploying from base on 6 (+500)
        if (t.step === -1 && roll === 6) {
          score += 500;
        }

        // 4. Moving onto a safe star tile (+350)
        if (targetStep >= 0 && targetStep <= 50) {
          const trackIdx = (START_TILES[player.id] + targetStep) % 52;
          if (SAFE_TILES.includes(trackIdx)) {
            score += 350;
          }
        }

        // 5. Escaping danger: If currently within striking distance of an opponent (+250)
        if (t.step >= 0 && t.step <= 50) {
          const currentTrack = (START_TILES[player.id] + t.step) % 52;
          if (!SAFE_TILES.includes(currentTrack)) {
            const threatened = this.players.some(p =>
              p.id !== player.id &&
              p.tokens.some(et => {
                if (et.step < 0 || et.step > 50) return false;
                const eIdx = (START_TILES[p.id] + et.step) % 52;
                const dist = (currentTrack - eIdx + 52) % 52;
                return dist >= 1 && dist <= 6;
              })
            );
            if (threatened) score += 250;
          }
        }

        // 6. Prefer advancing tokens closer to home (+step)
        score += targetStep * 2;

        if (score > bestScore) {
          bestScore = score;
          bestToken = t;
        }
      });

      return bestToken;
    }

    handlePlayerVictory(winner) {
      this.isGameOver = true;
      clearTimeout(this.aiTimeout);

      if (this.statusMsgEl) {
        this.statusMsgEl.textContent = `🏆 ${winner.name} CONQUERED LUDO ROYALE!`;
        this.statusMsgEl.style.color = winner.color;
      }
      if (this.statusSubEl) {
        this.statusSubEl.textContent = 'All 4 tokens successfully mobilized to central Home Command.';
      }

      if (global.soundFX && typeof global.soundFX.playVictory === 'function') {
        global.soundFX.playVictory();
      }
      if (window.fxCanvas && typeof window.fxCanvas.emitVictoryConfetti === 'function') {
        window.fxCanvas.emitVictoryConfetti();
      }
    }
  }

  // Export to global window namespace
  global.LudoGame = LudoGame;
  global.ludoGame = new LudoGame();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (document.getElementById('ludo-board-container')) {
        global.ludoGame.init();
      }
    });
  } else {
    if (document.getElementById('ludo-board-container')) {
      global.ludoGame.init();
    }
  }
})(window);

