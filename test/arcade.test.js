const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { io: Client } = require('socket.io-client');

const testDbPath = path.join(__dirname, 'test_arcade_suite.db');
process.env.DATABASE_PATH = testDbPath;

const { server } = require('../server');

let testPort;
let serverUrl;

function createMockElement(id = '') {
  const el = {
    id,
    innerHTML: '',
    textContent: '',
    value: 'vs1',
    disabled: false,
    dataset: {},
    style: {},
    children: [],
    classList: {
      _set: new Set(),
      add(...cls) { cls.forEach(c => this._set.add(c)); },
      remove(...cls) { cls.forEach(c => this._set.delete(c)); },
      toggle(c, force) {
        if (force === true) this._set.add(c);
        else if (force === false) this._set.delete(c);
        else if (this._set.has(c)) this._set.delete(c);
        else this._set.add(c);
      },
      contains(c) { return this._set.has(c); }
    },
    addEventListener() {},
    appendChild(child) { this.children.push(child); return child; },
    setAttribute() {},
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { left: 0, top: 0, width: 540, height: 540 }; },
    getContext() {
      return {
        clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {},
        moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
        save() {}, restore() {}, setLineDash() {}
      };
    },
    clientWidth: 540,
    remove() {}
  };
  return el;
}

function createGameVmContext() {
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, createMockElement(id));
    return elements.get(id);
  };

  const sandbox = {
    console,
    Math,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    performance: { now: () => Date.now() },
    ResizeObserver: undefined,
    resize() {},
    document: {
      readyState: 'complete',
      getElementById: getEl,
      createElement: () => createMockElement(),
      createElementNS: () => createMockElement(),
      querySelectorAll: () => [],
      addEventListener() {}
    },
    addEventListener() {},
    location: { search: '' },
    URLSearchParams,
    sessionStorage: {
      _map: new Map(),
      getItem(k) { return this._map.get(k) || null; },
      setItem(k, v) { this._map.set(k, String(v)); }
    },
    innerWidth: 1280,
    innerHeight: 720,
    AVATARS: { cyber_ninja: '🥷', mecha_core: '🤖', neon_valkyrie: '⚡', glitch_wraith: '👾' },
    currentUser: { id: 'usr_host', username: 'HostWarrior', avatar: 'cyber_ninja' },
    toasts: [],
    broadcastedActions: []
  };
  sandbox.window = sandbox;
  sandbox.showToast = (msg) => sandbox.toasts.push(msg);
  sandbox.broadcastArcadeAction = (gameType, action, payload) => {
    sandbox.broadcastedActions.push({ gameType, action, payload });
  };
  sandbox.soundEngine = {
    playDiceRoll() {}, playPawnMove() {}, playLadderClimb() {}, playSnakeSlide() {},
    playMatchVictory() {}, playCarromStrike() {}, playCarromPocket() {},
    playCarromBounce() {}, playAccept() {}, playGong() {}
  };
  sandbox.soundFX = sandbox.soundEngine;
  sandbox.fxCanvas = { emitBurst() {}, emitVictoryConfetti() {} };

  vm.createContext(sandbox);
  return sandbox;
}

function waitForEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event: "${eventName}" after ${timeoutMs}ms`));
    }, timeoutMs);
    socket.once(eventName, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

describe('QA Suite: All 4 Games & Wi-Fi Arcade Sync', () => {
  let c1;
  let c2;
  let u1;
  let u2;

  before(async () => {
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        testPort = server.address().port;
        serverUrl = `http://127.0.0.1:${testPort}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (c1 && c1.connected) c1.disconnect();
    if (c2 && c2.connected) c2.disconnect();
    await new Promise((resolve) => {
      server.close(() => {
        try {
          if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
        } catch (e) {}
        resolve();
      });
    });
  });

  test('Public & root files have 100% SHA-256 parity and required DOM elements exist', () => {
    const syncList = [
      'index.html', 'css/style.css', 'js/app.js', 'js/arcade.js',
      'js/audio.js', 'js/particles.js', 'js/welcome3d.js',
      'js/games/snakes.js', 'js/games/carrom.js', 'js/games/ludo.js'
    ];
    for (const rel of syncList) {
      const rootHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', rel))).digest('hex');
      const pubHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'public', rel))).digest('hex');
      assert.strictEqual(rootHash, pubHash, `Hash mismatch for ${rel}`);
    }

    const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
    for (const id of [
      'welcome-3d-overlay', 'welcome-3d-canvas', 'btn-enter-main-page',
      'screen-register', 'screen-lobby', 'screen-arena', 'screen-snakes',
      'screen-carrom', 'screen-ludo', 'modal-arcade-launcher', 'btn-launch-wifi-match',
      'snakes-board-container', 'carrom-canvas', 'ludo-board-container'
    ]) {
      assert.ok(html.includes(`id="${id}"`), `Missing DOM element #${id} in index.html`);
    }
  });

  test('Snakes & Ladders: exact-100 bounce-back does not oscillate and remote rolls queue safely', async () => {
    const sandbox = createGameVmContext();
    const code = fs.readFileSync(path.join(__dirname, '..', 'public/js/games/snakes.js'), 'utf8');
    vm.runInContext(code, sandbox);

    const game = sandbox.snakesGame;
    assert.ok(game);

    game.startWifiMatch({
      seats: [
        { userId: 'usr_host', name: 'Host', isAi: false },
        { userId: 'usr_p2', name: 'Guest', isAi: false },
        { userId: null, name: 'Bot', isAi: true }
      ]
    }, 'arc_test_1', 0);

    assert.strictEqual(game.players.length, 3);
    assert.strictEqual(game.isWifiMatch, true);

    // Exact 100 bounce-back test: at 98, rolling 5 -> 99 -> 100 -> 99 -> 98 -> 97
    const p1 = game.players[0];
    p1.position = 98;
    await new Promise((resolve) => {
      game.movePlayerStepByStep(p1, 5, resolve);
    });
    assert.strictEqual(p1.position, 97, 'Rolling 5 from 98 must bounce cleanly to 97');

    // Remote roll queuing when already rolling
    game.isRolling = true;
    game.handleRemoteAction('roll', { seatIndex: 1, roll: 4 });
    assert.strictEqual(game.pendingRemoteRolls.length, 1);
  });

  test('Cyber Carrom: 2v2 Teams, single-penalty striker foul, and same-shot Queen cover', () => {
    const sandbox = createGameVmContext();
    const code = fs.readFileSync(path.join(__dirname, '..', 'public/js/games/carrom.js'), 'utf8');
    vm.runInContext(code, sandbox);

    const game = sandbox.carromGame;
    game.startWifiMatch({
      isTeams: true,
      seats: [
        { userId: 'u1', name: 'P1', isAi: false },
        { userId: 'u2', name: 'P2', isAi: false },
        { userId: 'u3', name: 'P3', isAi: false },
        { userId: 'u4', name: 'P4', isAi: false }
      ]
    }, 'arc_carrom_1', 0);

    assert.strictEqual(game.isTeams, true);
    assert.strictEqual(game.players[0].team, 'white');
    assert.strictEqual(game.players[1].team, 'black');
    assert.strictEqual(game.players[2].team, 'white');
    assert.strictEqual(game.players[3].team, 'black');

    // Give P1 some points and simulate striker falling into corner pocket while another coin is still moving
    game.scores.p1 = 20;
    game.isSimulating = true;
    game.coins[0].vx = 4;
    const pkt = game.pockets[0];
    game.striker.x = pkt.x;
    game.striker.y = pkt.y;
    game.updatePhysics();
    game.updatePhysics();
    game.updatePhysics();
    assert.strictEqual(game.scores.p1, 15, 'Striker foul must deduct -5 pts ONCE, not every frame');
    assert.strictEqual(game.strikerPocketedThisTurn, true);

    // Same-shot Queen cover (non-queen pocketed, then queen pocketed in same frame)
    game.resetGame();
    game.isSimulating = true;
    const whiteCoinIdx = game.coins.findIndex(c => c.type === 'white');
    game.handleCoinPocketed(game.coins[whiteCoinIdx], whiteCoinIdx);
    const queenIdx = game.coins.findIndex(c => c.type === 'queen');
    game.handleCoinPocketed(game.coins[queenIdx], queenIdx);
    assert.strictEqual(game.queenCoverPending, false, 'Queen pocketed alongside another coin on same shot must be covered');
    assert.strictEqual(game.scores.p1, 40);
  });

  test('Cyber Ludo Royale: 2P Red vs Yellow, capture opponent, and remote move queuing', () => {
    const sandbox = createGameVmContext();
    const code = fs.readFileSync(path.join(__dirname, '..', 'public/js/games/ludo.js'), 'utf8');
    vm.runInContext(code, sandbox);

    const game = sandbox.ludoGame;
    game.startWifiMatch({
      seats: [
        { userId: 'u1', name: 'RedHost', isAi: false },
        { userId: 'u2', name: 'YellowGuest', isAi: false }
      ]
    }, 'arc_ludo_1', 0);

    assert.strictEqual(game.players.length, 2);
    assert.strictEqual(game.players[0].id, 'red');
    assert.strictEqual(game.players[1].id, 'yellow');

    // Only 6 unlocks yard token
    assert.strictEqual(game.getMovableTokens(game.players[0], 4).length, 0);
    assert.strictEqual(game.getMovableTokens(game.players[0], 6).length, 4);

    // Remote move arrives while rolling -> queued rather than dropped, then flushed cleanly
    game.isRolling = true;
    game.handleRemoteAction('move', { seatIndex: 1, tokenId: 0, steps: 6 });
    assert.strictEqual(game.pendingRemoteActions.length, 1);
    game.isRolling = false;
    game.flushRemoteQueue();
    assert.strictEqual(game.pendingRemoteActions.length, 0);
    assert.strictEqual(game.players[1].tokens[0].step, 0, 'Flushed remote move should deploy token to step 0');

    // Capture check: Red lands on Yellow's non-safe tile (trackIdx 1: Red step 1 = track 1, Yellow step 27 = (26+27)%52 = 1)
    game.isMoving = false;
    game.players[0].tokens[0].step = 1;
    game.players[1].tokens[0].step = 27;
    game.evaluatePostMove(game.players[0], game.players[0].tokens[0], 1);
    assert.strictEqual(game.players[1].tokens[0].step, -1, 'Captured token must return to base yard (-1)');
  });

  test('Welcome3DPortal initializes, spawns interactive bursts, and exits to main page', () => {
    const sandbox = createGameVmContext();
    const overlayEl = sandbox.document.getElementById('welcome-3d-overlay');
    overlayEl.querySelectorAll = () => [];
    const canvasEl = sandbox.document.getElementById('welcome-3d-canvas');
    canvasEl.getContext = () => ({
      fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {},
      fill() {}, stroke() {}, save() {}, restore() {},
      createRadialGradient: () => ({ addColorStop() {} })
    });

    const code = fs.readFileSync(path.join(__dirname, '..', 'public/js/welcome3d.js'), 'utf8');
    vm.runInContext(code, sandbox);

    const portal = sandbox.welcome3dPortal;
    assert.ok(portal);
    assert.strictEqual(portal.isOpen, true);
    assert.ok(portal.stars.length > 0);
    assert.ok(portal.tunnelRings.length > 0);

    portal.spawnBurst(300, 200, '#00ff88');
    assert.strictEqual(portal.shockwaves.length, 1);
    assert.strictEqual(portal.sparks.length, 18);

    portal.enterMainPage(true);
    assert.strictEqual(portal.isOpen, false);
    assert.ok(overlayEl.classList.contains('hidden'));
    assert.strictEqual(sandbox.sessionStorage.getItem('neo_arcade_welcome_seen'), '1');
  });

  test('Server Wi-Fi Party Launcher synchronizes all 4 games and cleans up on exit', async () => {
    c1 = Client(serverUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
    c2 = Client(serverUrl, { transports: ['websocket'], forceNew: true, reconnection: false });
    await Promise.all([waitForEvent(c1, 'connect'), waitForEvent(c2, 'connect')]);

    const r1 = waitForEvent(c1, 'user:registered');
    c1.emit('user:register', { username: 'PartyHost', avatar: 'cyber_ninja', room: 'ABCD' });
    u1 = (await r1).user;

    const r2 = waitForEvent(c2, 'user:registered');
    c2.emit('user:register', { username: 'PartyPhone', avatar: 'neon_valkyrie', room: 'ABCD' });
    u2 = (await r2).user;

    // 1. Launch Carrom 2v2 Teams
    const s1 = waitForEvent(c1, 'arcade:game_started');
    const s2 = waitForEvent(c2, 'arcade:game_started');
    c1.emit('arcade:start_game', {
      gameType: 'carrom',
      room: 'ABCD',
      config: {
        isTeams: true,
        seats: [
          { seatIndex: 0, userId: u1.id, name: u1.username, isAi: false },
          { seatIndex: 1, userId: u2.id, name: u2.username, isAi: false },
          { seatIndex: 2, userId: null, name: 'Cyber Bot 2', isAi: true },
          { seatIndex: 3, userId: null, name: 'Cyber Bot 3', isAi: true }
        ]
      }
    });
    const [g1, g2] = await Promise.all([s1, s2]);
    assert.strictEqual(g1.gameType, 'carrom');
    assert.strictEqual(g2.matchId, g1.matchId);
    assert.strictEqual(g2.config.isTeams, true);

    // 2. Relay action from c2 -> c1
    const actP = waitForEvent(c1, 'arcade:game_action_received');
    c2.emit('arcade:game_action', {
      matchId: g1.matchId,
      gameType: 'carrom',
      action: 'strike',
      payload: { seatIndex: 1, strikerX: 270, vx: 0, vy: 14 }
    });
    const act = await actP;
    assert.strictEqual(act.action, 'strike');
    assert.strictEqual(act.payload.vy, 14);

    // 3. Exit resets statuses back to available in lobby
    const lobbyP = waitForEvent(c1, 'lobby:update');
    c1.emit('arcade:exit_game', { matchId: g1.matchId });
    const lobby = await lobbyP;
    const p1Lobby = lobby.find(p => p.id === u1.id);
    const p2Lobby = lobby.find(p => p.id === u2.id);
    assert.strictEqual(p1Lobby.status, 'available');
    assert.strictEqual(p2Lobby.status, 'available');

    // 4. Launch Neo-Tic Tac Toe directly from Wi-Fi Party Launcher -> creates real match
    const ttt1 = waitForEvent(c1, 'match:connected');
    const ttt2 = waitForEvent(c2, 'match:connected');
    c1.emit('arcade:start_game', {
      gameType: 'tictactoe',
      room: 'ABCD',
      config: {
        seats: [
          { seatIndex: 0, userId: u1.id, name: u1.username, isAi: false },
          { seatIndex: 1, userId: u2.id, name: u2.username, isAi: false }
        ]
      }
    });
    const [m1, m2] = await Promise.all([ttt1, ttt2]);
    assert.strictEqual(m1.matchId, m2.matchId);
    assert.strictEqual(m1.p1.id, u1.id);
    assert.strictEqual(m1.p2.id, u2.id);
  });
});
