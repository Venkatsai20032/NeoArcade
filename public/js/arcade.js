/**
 * ARCADE HUB & MULTI-THEME ENGINE
 * Orchestrates seamless switching between all 4 games:
 * 1. Neo-Tic Tac Toe (Tactical 3-round tournament arena)
 * 2. CyberGrid: Snakes & Ladders (Quantum teleporters & glitch traps)
 * 3. Cyber Carrom Board (2D physics simulation & laser aiming)
 * 4. Cyber Ludo Royale (Autonomous 4-player token conquest)
 * 
 * Manages 5 visual themes:
 * - Cyber Neon (default)
 * - Matrix Terminal
 * - Sunset Synthwave
 * - Arcade Classic Wood
 * - Crimson Stealth
 */

(function (global) {
  const THEMES = [
    { id: 'cyber-neon', name: '⚡ Cyber Neon', color: '#00f0ff' },
    { id: 'matrix-terminal', name: '📟 Matrix Terminal', color: '#00ff66' },
    { id: 'sunset-synthwave', name: '🌅 Synthwave Sunset', color: '#ff7700' },
    { id: 'arcade-wood', name: '🪵 Classic Arcade', color: '#ffb700' },
    { id: 'crimson-stealth', name: '🩸 Crimson Stealth', color: '#ff0044' }
  ];

  class ArcadeHub {
    constructor() {
      this.currentTheme = 'cyber-neon';
      this.currentGame = 'tictactoe';
      this.activeScreen = 'screen-register';
    }

    init() {
      this.loadTheme();
      this.setupDOM();
    }

    setupDOM() {
      // Setup Theme Switcher
      const themeSelect = document.getElementById('theme-selector');
      if (themeSelect) {
        themeSelect.innerHTML = THEMES.map(t => 
          `<option value="${t.id}" ${t.id === this.currentTheme ? 'selected' : ''}>${t.name}</option>`
        ).join('');
        themeSelect.addEventListener('change', (e) => this.setTheme(e.target.value));
      }

      // Setup Game Switcher in Header
      const gameSelect = document.getElementById('header-game-select');
      if (gameSelect) {
        gameSelect.addEventListener('change', (e) => this.switchGame(e.target.value));
      }

      // Hook into Lobby Arcade Cards
      document.querySelectorAll('[data-launch-game]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const targetGame = e.currentTarget.getAttribute('data-launch-game');
          this.switchGame(targetGame);
        });
      });

      // Hook into Fullscreen / Adjustable View Buttons
      document.querySelectorAll('.btn-arcade-fullscreen').forEach(btn => {
        btn.addEventListener('click', () => {
          this.toggleAdjustableWindow();
        });
      });
    }

    toggleAdjustableWindow() {
      const activeScreen = document.querySelector('.view-screen.active');
      if (!activeScreen) return;
      activeScreen.classList.toggle('maximized-board');
      document.body.classList.toggle('theater-mode');

      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
        if (this.currentGame === 'carrom' && global.carromGame) {
          global.carromGame.drawBoard();
        } else if (this.currentGame === 'snakes' && global.snakesGame) {
          global.snakesGame.renderOverlays();
          global.snakesGame.updateTokensPosition(false);
        } else if (this.currentGame === 'ludo' && global.ludoGame) {
          global.ludoGame.renderTokens();
        }
      }, 80);
    }

    setTheme(themeName) {
      if (!THEMES.some(t => t.id === themeName)) themeName = 'cyber-neon';
      this.currentTheme = themeName;
      document.documentElement.setAttribute('data-theme', themeName);
      try {
        localStorage.setItem('neo_theme', themeName);
      } catch (err) {
        // Safe localStorage fallback
      }

      const themeSelect = document.getElementById('theme-selector');
      if (themeSelect && themeSelect.value !== themeName) {
        themeSelect.value = themeName;
      }

      // Re-render particle or carrom themes if needed
      if (global.carromGame && typeof global.carromGame.drawBoard === 'function') {
        global.carromGame.drawBoard();
      }
    }

    loadTheme() {
      let saved = 'cyber-neon';
      try {
        saved = localStorage.getItem('neo_theme') || 'cyber-neon';
      } catch (err) {
        saved = 'cyber-neon';
      }
      this.setTheme(saved);
    }

    switchGame(gameId) {
      this.currentGame = gameId;

      const gameSelect = document.getElementById('header-game-select');
      if (gameSelect && gameSelect.value !== gameId) {
        gameSelect.value = gameId;
      }

      if (gameId === 'tictactoe') {
        if (global.currentMatch && global.currentMatch.isActive) {
          this.showScreen('arena');
        } else {
          this.leaveToLobby(true);
          if (typeof global.showToast === 'function') {
            global.showToast('⚔️ Choose Cyber AI, Pass & Play, or Wi-Fi Party to start Neo-Tic Tac Toe!');
          }
          const combatBar = document.querySelector('.combat-modes-bar');
          if (combatBar) {
            combatBar.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      } else if (gameId === 'snakes') {
        this.showScreen('snakes');
        setTimeout(() => {
          if (!global.snakesGame && global.SnakesAndLaddersGame) {
            global.snakesGame = new global.SnakesAndLaddersGame();
          }
          if (global.snakesGame) {
            if (!global.snakesGame.container || !document.getElementById('snakes-cell-1')) {
              global.snakesGame.init();
            } else {
              global.snakesGame.renderOverlays();
              global.snakesGame.updateTokensPosition(false);
            }
          }
        }, 40);
      } else if (gameId === 'carrom') {
        this.showScreen('carrom');
        setTimeout(() => {
          if (!global.carromGame && global.CarromGame) {
            global.carromGame = new global.CarromGame();
          }
          if (global.carromGame) {
            if (!global.carromGame.canvas) {
              global.carromGame.init();
            } else {
              global.carromGame.drawBoard();
            }
          }
        }, 40);
      } else if (gameId === 'ludo') {
        this.showScreen('ludo');
        setTimeout(() => {
          if (!global.ludoGame && global.LudoGame) {
            global.ludoGame = new global.LudoGame();
          }
          if (global.ludoGame) {
            if (!global.ludoGame.boardContainer || !global.ludoGame.boardContainer.children.length) {
              global.ludoGame.init();
            } else {
              global.ludoGame.renderTokens();
              global.ludoGame.updateTurnUI();
            }
          }
        }, 40);
      }
    }

    showScreen(screenName) {
      const targetId = screenName.startsWith('screen-') ? screenName : `screen-${screenName}`;
      const screens = document.querySelectorAll('.view-screen');
      screens.forEach(s => s.classList.remove('active'));

      const target = document.getElementById(targetId);
      if (target) {
        target.classList.add('active');
        this.activeScreen = targetId;
      }

      // Handle custom resize trigger for games with canvases / SVGs
      setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
      }, 50);
    }

    leaveToLobby(keepHeaderSelection = false) {
      if (global.snakesGame && typeof global.snakesGame.cleanup === 'function') {
        global.snakesGame.cleanup();
      }
      if (global.carromGame && typeof global.carromGame.cleanup === 'function') {
        global.carromGame.cleanup();
      }
      if (global.ludoGame && typeof global.ludoGame.cleanup === 'function') {
        global.ludoGame.cleanup();
      }
      if (typeof global.exitArcadeWifiMatch === 'function') {
        global.exitArcadeWifiMatch();
      }
      if (!keepHeaderSelection) {
        this.currentGame = 'tictactoe';
        const gameSelect = document.getElementById('header-game-select');
        if (gameSelect) gameSelect.value = 'tictactoe';
      }
      this.showScreen('lobby');
    }
  }

  // Export to global window namespace
  global.ArcadeHub = ArcadeHub;
  global.arcadeHub = new ArcadeHub();

  // Auto initialize on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => global.arcadeHub.init());
  } else {
    global.arcadeHub.init();
  }
})(window);

