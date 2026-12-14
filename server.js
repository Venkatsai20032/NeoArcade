const express = require('express');
const http = require('node:http');
const { Server } = require('socket.io');
const os = require('node:os');
const path = require('node:path');
const QRCode = require('qrcode');
const db = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;

// Serve static assets from public/
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// Helper: Get local Wi-Fi / LAN IP addresses with intelligent physical adapter prioritization
function getNetworkInterfacesList(preferredIp = null) {
  const interfaces = os.networkInterfaces();
  const candidates = [];
  const virtualKeywords = ['vethernet', 'virtual', 'vbox', 'vmware', 'wsl', 'tailscale', 'docker', 'loopback', 'pseudo', 'zerotier', 'bluetooth', 'tunnel'];

  // Sanitize preferredIp
  if (preferredIp === 'localhost' || preferredIp === '127.0.0.1' || preferredIp === '::1') {
    preferredIp = null;
  }

  for (const [name, ifaceList] of Object.entries(interfaces)) {
    const lowerName = name.toLowerCase();
    const isVirtual = virtualKeywords.some(k => lowerName.includes(k));

    for (const iface of ifaceList) {
      const isIpv4 = iface.family === 'IPv4' || iface.family === 4;
      if (isIpv4 && !iface.internal) {
        if (iface.address.startsWith('169.254.')) continue;

        let priority = 10;
        const isWifi = lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan') || lowerName.includes('wireless');
        const isEthernet = lowerName.includes('ethernet') || lowerName.includes('eth') || lowerName.includes('lan') || lowerName.includes('en');
        const isHotspot = lowerName.includes('hotspot') || lowerName.includes('cellular') || lowerName.includes('mobile');

        if (preferredIp && iface.address === preferredIp) {
          priority = 0;
        } else if (isWifi) {
          priority = 1;
        } else if (isEthernet) {
          priority = 2;
        } else if (isHotspot) {
          priority = 3;
        }

        // Private network bonus (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
        const isPrivate = iface.address.startsWith('192.168.') ||
                          iface.address.startsWith('10.') ||
                          /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(iface.address);
        if (!isPrivate) {
          priority += 8;
        }

        if (isVirtual) priority += 50;

        let typeLabel = 'LAN';
        if (isWifi) typeLabel = 'Wi-Fi';
        else if (isEthernet) typeLabel = 'Ethernet';
        else if (isHotspot) typeLabel = 'Hotspot';

        candidates.push({
          name,
          address: iface.address,
          priority,
          typeLabel,
          isWifi
        });
      }
    }
  }

  // Fallback: If strict filter found nothing, accept any non-internal IPv4 adapter
  if (candidates.length === 0) {
    for (const [name, ifaceList] of Object.entries(interfaces)) {
      for (const iface of ifaceList) {
        const isIpv4 = iface.family === 'IPv4' || iface.family === 4;
        if (isIpv4 && !iface.internal && iface.address !== '127.0.0.1') {
          candidates.push({
            name,
            address: iface.address,
            priority: 25,
            typeLabel: 'LAN',
            isWifi: name.toLowerCase().includes('wi-fi') || name.toLowerCase().includes('wifi')
          });
        }
      }
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

function getBestLocalIp(reqHost = null) {
  let preferredIp = null;
  if (reqHost) {
    const rawHost = String(reqHost).split(':')[0].trim();
    if (rawHost && rawHost !== 'localhost' && rawHost !== '127.0.0.1' && rawHost !== '::1') {
      preferredIp = rawHost;
    }
  }
  const list = getNetworkInterfacesList(preferredIp);
  if (list.length > 0) {
    return list[0].address;
  }
  return 'localhost';
}

// REST API for ping & latency testing
app.get('/api/ping', (req, res) => {
  res.json({
    status: 'ok',
    serverTime: Date.now(),
    clientIp: req.socket.remoteAddress
  });
});

// REST API for network info & QR code
app.get('/api/network-info', async (req, res) => {
  try {
    const requestedIp = req.query.ip ? String(req.query.ip).trim() : null;
    const roomParam = req.query.room ? String(req.query.room).trim().toUpperCase() : null;
    const reqHost = req.headers.host || null;

    let preferredIp = requestedIp;
    if (!preferredIp && reqHost) {
      const rawHost = String(reqHost).split(':')[0].trim();
      if (rawHost && rawHost !== 'localhost' && rawHost !== '127.0.0.1' && rawHost !== '::1') {
        preferredIp = rawHost;
      }
    }

    const list = getNetworkInterfacesList(preferredIp);
    const primaryIp = list.length > 0 ? list[0].address : 'localhost';
    const baseUrl = `http://${primaryIp}:${PORT}`;
    const lanUrl = baseUrl;
    const fullRoomUrl = roomParam ? `${baseUrl}/?room=${roomParam}` : baseUrl;

    const allIps = list.map(item => ({
      name: item.name,
      ip: item.address,
      typeLabel: item.typeLabel,
      isWifi: item.isWifi,
      url: `http://${item.address}:${PORT}`
    }));

    // Generate high-resolution QR code
    const qrTargetUrl = fullRoomUrl;
    const qrCodeDataUrl = await QRCode.toDataURL(qrTargetUrl, {
      color: {
        dark: '#050811',
        light: '#ffffff'
      },
      margin: 2,
      width: 256
    });

    const isPhysicalLan = primaryIp !== 'localhost' && primaryIp !== '127.0.0.1';

    res.json({
      status: isPhysicalLan ? 'online' : 'fallback',
      localIp: primaryIp,
      port: PORT,
      lanUrl,
      fullRoomUrl,
      room: roomParam,
      allIps,
      qrCodeDataUrl,
      firewallCmd: `netsh advfirewall firewall add rule name="NeoArcade" dir=in action=allow protocol=TCP localport=${PORT}`
    });
  } catch (err) {
    console.error('Failed to generate network QR code:', err);
    res.json({
      status: 'fallback',
      localIp: 'localhost',
      port: PORT,
      lanUrl: `http://localhost:${PORT}`,
      fullRoomUrl: `http://localhost:${PORT}`,
      room: null,
      allIps: [],
      qrCodeDataUrl: '',
      firewallCmd: `netsh advfirewall firewall add rule name="NeoArcade" dir=in action=allow protocol=TCP localport=${PORT}`
    });
  }
});

// REST API for leaderboard & history
app.get('/api/leaderboard', (req, res) => {
  const leaders = db.getLeaderboard(15);
  res.json(leaders);
});

app.get('/api/recent-matches', (req, res) => {
  const matches = db.getRecentMatches(10);
  res.json(matches);
});

// State Management
// connectedUsers: userId -> { user, socketId, status: 'available'|'in_challenge'|'in_battle' }
const connectedUsers = new Map();
// socketToUser: socketId -> userId
const socketToUser = new Map();
// activeChallenges: challengeId -> { challengerId, targetId, timerId, matchId }
const activeChallenges = new Map();
// activeMatches: matchId -> matchState
const activeMatches = new Map();
// activeArcadeMatches: matchId -> arcadeMatchState
const activeArcadeMatches = new Map();

function broadcastLobby() {
  const playersList = Array.from(connectedUsers.values()).map(item => ({
    id: item.user.id,
    username: item.user.username,
    avatar: item.user.avatar,
    wins: item.user.wins,
    losses: item.user.losses,
    draws: item.user.draws,
    matches_played: item.user.matches_played,
    rating: item.user.rating,
    status: item.status,
    room: item.room || 'DEFAULT'
  }));

  io.emit('lobby:update', playersList);
}

function generateMatchId() {
  return 'arena_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
}

const COUNTDOWN_MS = process.env.COUNTDOWN_MS ? parseInt(process.env.COUNTDOWN_MS, 10) : 5000;
const CONCLUDE_DELAY_MS = process.env.CONCLUDE_DELAY_MS ? parseInt(process.env.CONCLUDE_DELAY_MS, 10) : 3200;
const ROUND_DELAY_MS = process.env.ROUND_DELAY_MS ? parseInt(process.env.ROUND_DELAY_MS, 10) : 3500;
const CLASH_DELAY_MS = process.env.CLASH_DELAY_MS ? parseInt(process.env.CLASH_DELAY_MS, 10) : 3000;

const WIN_COMBOS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // Horizontal
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // Vertical
  [0, 4, 8], [2, 4, 6]             // Diagonal
];

function checkWinner(board) {
  for (const combo of WIN_COMBOS) {
    const [a, b, c] = combo;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winnerSymbol: board[a], combo };
    }
  }
  if (board.every(cell => cell !== null)) {
    return { isDraw: true };
  }
  return null;
}

function getRoundTitle(roundNum) {
  if (roundNum === 1) return 'ROUND 1';
  if (roundNum === 2) return 'ROUND 2';
  return 'FINAL ROUND';
}

io.on('connection', (socket) => {
  console.log(`[ARENA] Socket connected: ${socket.id}`);

  // 1. User Registration / Reconnection
  socket.on('user:register', ({ username, avatar, userId, room }) => {
    let user = null;
    if (userId) {
      user = db.getUser(userId);
    }
    if (!user && username) {
      user = db.findOrCreateUser(username, avatar);
    }
    if (!user) {
      socket.emit('error', { message: 'Invalid user registration credentials' });
      return;
    }

    // Check if another active device is already using this user account
    if (connectedUsers.has(user.id) && connectedUsers.get(user.id).socketId !== socket.id) {
      console.log(`[ARENA] Account ${user.username} already in use by socket ${connectedUsers.get(user.id).socketId}. Creating distinct player for socket ${socket.id}`);
      const baseName = username || user.username || 'Warrior';
      const altName = `${baseName} (P2)`;
      user = db.findOrCreateUser(altName, avatar || user.avatar || 'mecha_core');
      if (connectedUsers.has(user.id) && connectedUsers.get(user.id).socketId !== socket.id) {
        user = {
          ...user,
          id: 'usr_' + Date.now().toString(36) + '_' + socket.id.substring(0, 4),
          username: `${baseName} (${connectedUsers.size + 1})`
        };
      }
    }

    const oldUserId = socketToUser.get(socket.id);
    if (oldUserId && oldUserId !== user.id) {
      connectedUsers.delete(oldUserId);
    }

    const assignedRoom = room ? String(room).trim().toUpperCase() : 'DEFAULT';
    socketToUser.set(socket.id, user.id);
    connectedUsers.set(user.id, {
      user,
      socketId: socket.id,
      room: assignedRoom,
      status: 'available'
    });

    console.log(`[ARENA] User registered/active: ${user.username} (${user.id}) in room [${assignedRoom}] on socket ${socket.id}. Total online: ${connectedUsers.size}`);

    const activeIp = getBestLocalIp();
    const networkInterfaces = getNetworkInterfacesList();
    socket.emit('user:registered', {
      user,
      network: {
        localIp: activeIp,
        port: PORT,
        lanUrl: `http://${activeIp}:${PORT}`,
        allIps: networkInterfaces.map(item => ({
          name: item.name,
          ip: item.address,
          typeLabel: item.typeLabel,
          isWifi: item.isWifi,
          url: `http://${item.address}:${PORT}`
        }))
      }
    });

    broadcastLobby();
  });

  // Switch or Join Room on Socket
  socket.on('room:join', ({ room }) => {
    const userId = socketToUser.get(socket.id);
    if (!userId) return;
    const session = connectedUsers.get(userId);
    if (session) {
      session.room = room ? String(room).trim().toUpperCase() : 'DEFAULT';
      console.log(`[ARENA] User ${session.user.username} joined room [${session.room}]`);
      broadcastLobby();
    }
  });

  // Re-broadcast lobby on request
  socket.on('lobby:refresh', () => {
    broadcastLobby();
  });

  // Quick Match: Automatically challenge the first available opponent (prioritizing same room)
  socket.on('match:quick_match', () => {
    const senderId = socketToUser.get(socket.id);
    if (!senderId) return;
    const senderSession = connectedUsers.get(senderId);
    if (!senderSession || senderSession.status !== 'available') return;

    let target = null;
    // Prefer opponent in the same room
    for (const [uid, session] of connectedUsers.entries()) {
      if (uid !== senderId && session.status === 'available' && session.room === senderSession.room) {
        target = session;
        break;
      }
    }

    // Fallback to any available opponent
    if (!target) {
      for (const [uid, session] of connectedUsers.entries()) {
        if (uid !== senderId && session.status === 'available') {
          target = session;
          break;
        }
      }
    }

    if (!target) {
      socket.emit('challenge:failed', { message: 'No other opponents are currently available on Wi-Fi. Ask a friend to scan the QR code!' });
      return;
    }

    // Trigger challenge to target
    initiateChallenge(socket, senderId, target.user.id);
  });

  function initiateChallenge(socket, senderId, targetUserId) {
    const senderSession = connectedUsers.get(senderId);
    const targetSession = connectedUsers.get(targetUserId);

    if (!senderSession || !targetSession) {
      socket.emit('challenge:failed', { message: 'Target player is no longer online.' });
      return;
    }

    if (senderId === targetUserId) {
      socket.emit('challenge:failed', { message: 'Cannot challenge your own device.' });
      return;
    }

    if (targetSession.status !== 'available') {
      socket.emit('challenge:failed', { message: `Target player is currently ${targetSession.status === 'in_battle' ? 'in battle' : 'busy'}.` });
      return;
    }

    const challengeId = 'chal_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    senderSession.status = 'in_challenge';
    targetSession.status = 'in_challenge';
    broadcastLobby();

    console.log(`[ARENA] Challenge sent: ${senderSession.user.username} -> ${targetSession.user.username} (ID: ${challengeId})`);

    // 30 seconds timer for challenge acceptance
    const timerId = setTimeout(() => {
      if (activeChallenges.has(challengeId)) {
        activeChallenges.delete(challengeId);

        if (senderSession && senderSession.status === 'in_challenge') senderSession.status = 'available';
        if (targetSession && targetSession.status === 'in_challenge') targetSession.status = 'available';

        io.to(senderSession.socketId).emit('challenge:timeout', { message: 'Invitation timed out after 30 seconds.' });
        io.to(targetSession.socketId).emit('challenge:timeout', { message: 'Invitation expired.' });
        broadcastLobby();
      }
    }, 30000);

    activeChallenges.set(challengeId, {
      challengeId,
      challengerId: senderId,
      targetId: targetUserId,
      timerId
    });

    // Notify challenger that invitation was transmitted
    socket.emit('challenge:sent', {
      challengeId,
      target: targetSession.user,
      timeoutSeconds: 30
    });

    // Send invitation pop-up to target
    io.to(targetSession.socketId).emit('challenge:incoming', {
      challengeId,
      challenger: senderSession.user,
      timeoutSeconds: 30
    });
  }

  // 2. Send Challenge Invitation (30s timeout)
  socket.on('challenge:send', ({ targetUserId }) => {
    const senderId = socketToUser.get(socket.id);
    if (!senderId) return;
    initiateChallenge(socket, senderId, targetUserId);
  });

  // 3. Challenge Response (Accept / Decline)
  socket.on('challenge:respond', ({ challengeId, accepted }) => {
    const challenge = activeChallenges.get(challengeId);
    if (!challenge) return;

    clearTimeout(challenge.timerId);
    activeChallenges.delete(challengeId);

    const senderSession = connectedUsers.get(challenge.challengerId);
    const targetSession = connectedUsers.get(challenge.targetId);

    if (!accepted) {
      if (senderSession) {
        senderSession.status = 'available';
        io.to(senderSession.socketId).emit('challenge:declined', { message: `${targetSession ? targetSession.user.username : 'Player'} declined the battle challenge.` });
      }
      if (targetSession) {
        targetSession.status = 'available';
      }
      broadcastLobby();
      return;
    }

    // Challenge accepted! Establish connection
    if (!senderSession || !targetSession) {
      if (senderSession) senderSession.status = 'available';
      if (targetSession) targetSession.status = 'available';
      broadcastLobby();
      return;
    }

    const matchId = generateMatchId();
    const roomName = `room_${matchId}`;

    senderSession.status = 'in_battle';
    targetSession.status = 'in_battle';
    broadcastLobby();

    const senderSocket = io.sockets.sockets.get(senderSession.socketId);
    const targetSocket = io.sockets.sockets.get(targetSession.socketId);

    if (senderSocket) senderSocket.join(roomName);
    if (targetSocket) targetSocket.join(roomName);

    // Initial Match State
    const matchState = {
      id: matchId,
      roomName,
      p1: {
        id: senderSession.user.id,
        username: senderSession.user.username,
        avatar: senderSession.user.avatar,
        symbol: 'X' // default, can be chosen
      },
      p2: {
        id: targetSession.user.id,
        username: targetSession.user.username,
        avatar: targetSession.user.avatar,
        symbol: 'O'
      },
      hostId: senderSession.user.id,
      currentRound: 1,
      roundName: 'ROUND 1',
      scores: {
        [senderSession.user.id]: 0,
        [targetSession.user.id]: 0
      },
      clashesCount: 0,
      roundsPlayed: 0,
      board: Array(9).fill(null),
      currentTurn: senderSession.user.id, // Host starts Round 1
      firstTurnOfRound: senderSession.user.id,
      status: 'connected',
      rematchVotes: {}
    };

    activeMatches.set(matchId, matchState);

    // Emit Connection Established success message
    io.to(roomName).emit('match:connected', {
      matchId,
      message: 'Connection Established! Synchronizing Arenas...',
      p1: matchState.p1,
      p2: matchState.p2,
      hostId: matchState.hostId
    });
  });

  // 4. Symbol Selection (Choose "X" or "O")
  socket.on('match:choose_symbol', ({ matchId, chosenSymbol }) => {
    const match = activeMatches.get(matchId);
    if (!match || match.status !== 'connected') return;

    const userId = socketToUser.get(socket.id);
    if (userId !== match.hostId) {
      socket.emit('error', { message: 'Host selects starting combat symbols.' });
      return;
    }

    const p1Symbol = chosenSymbol === 'O' ? 'O' : 'X';
    const p2Symbol = p1Symbol === 'X' ? 'O' : 'X';

    match.p1.symbol = p1Symbol;
    match.p2.symbol = p2Symbol;

    // Symbol X always takes first turn in Tic-Tac-Toe
    const startingUserId = p1Symbol === 'X' ? match.p1.id : match.p2.id;
    match.currentTurn = startingUserId;
    match.firstTurnOfRound = startingUserId;

    io.to(match.roomName).emit('match:symbols_assigned', {
      p1: match.p1,
      p2: match.p2,
      startingUserId
    });
  });

  // 5. Trigger 5-Second Game Countdown
  socket.on('match:start_countdown', ({ matchId }) => {
    const match = activeMatches.get(matchId);
    if (!match) return;

    const userId = socketToUser.get(socket.id);
    if (userId !== match.hostId && userId !== match.p1.id && userId !== match.p2.id) return;

    match.status = 'countdown';

    // Broadcast 5-second countdown to both players
    io.to(match.roomName).emit('match:countdown_start', {
      durationSeconds: 5,
      roundName: match.roundName,
      currentRound: match.currentRound
    });

    setTimeout(() => {
      const active = activeMatches.get(matchId);
      if (!active) return;
      active.status = 'playing';
      active.board = Array(9).fill(null);

      io.to(active.roomName).emit('game:round_start', {
        matchId: active.id,
        currentRound: active.currentRound,
        roundName: active.roundName,
        board: active.board,
        scores: active.scores,
        currentTurn: active.currentTurn,
        p1: active.p1,
        p2: active.p2
      });
    }, COUNTDOWN_MS);
  });

  // 6. Game Move
  socket.on('game:make_move', ({ matchId, index }) => {
    const match = activeMatches.get(matchId);
    if (!match || match.status !== 'playing') return;

    const userId = socketToUser.get(socket.id);
    if (userId !== match.currentTurn) {
      socket.emit('game:move_rejected', { reason: 'Not your turn!' });
      return;
    }

    if (index < 0 || index > 8 || match.board[index] !== null) {
      socket.emit('game:move_rejected', { reason: 'Slot already claimed.' });
      return;
    }

    const currentSymbol = userId === match.p1.id ? match.p1.symbol : match.p2.symbol;
    match.board[index] = currentSymbol;

    const result = checkWinner(match.board);

    if (result && result.winnerSymbol) {
      // Winner of this round!
      match.status = 'round_over';
      const roundWinnerId = result.winnerSymbol === match.p1.symbol ? match.p1.id : match.p2.id;
      const roundWinnerName = result.winnerSymbol === match.p1.symbol ? match.p1.username : match.p2.username;
      match.scores[roundWinnerId]++;
      match.roundsPlayed++;

      // Broadcast move + win
      io.to(match.roomName).emit('game:move_success', {
        index,
        symbol: currentSymbol,
        board: match.board,
        nextTurn: null
      });

      io.to(match.roomName).emit('game:round_won', {
        roundNumber: match.currentRound,
        roundName: match.roundName,
        winnerId: roundWinnerId,
        winnerName: roundWinnerName,
        winningCombo: result.combo,
        scores: match.scores
      });

      // Check Tournament Condition
      // Tournament is Best of 3:
      // If someone has 2 wins, tournament is won!
      // Or if this was the Final Round (round 3), highest score wins.
      const p1Score = match.scores[match.p1.id];
      const p2Score = match.scores[match.p2.id];

      const hasChampionshipWinner = (p1Score >= 2 || p2Score >= 2 || match.currentRound >= 3);

      if (hasChampionshipWinner) {
        if (match.conclusionTimer) {
          clearTimeout(match.conclusionTimer);
        }
        match.conclusionTimer = setTimeout(() => {
          concludeTournament(match);
        }, CONCLUDE_DELAY_MS);
      } else {
        // Prepare next round (Round 2 or Final Round)
        match.currentRound++;
        match.roundName = getRoundTitle(match.currentRound);
        // Alternate starting player for the new round
        match.firstTurnOfRound = (match.firstTurnOfRound === match.p1.id) ? match.p2.id : match.p1.id;
        match.currentTurn = match.firstTurnOfRound;

        setTimeout(() => {
          if (!activeMatches.has(matchId)) return;
          match.status = 'playing';
          match.board = Array(9).fill(null);

          io.to(match.roomName).emit('game:round_start', {
            matchId: match.id,
            currentRound: match.currentRound,
            roundName: match.roundName,
            board: match.board,
            scores: match.scores,
            currentTurn: match.currentTurn,
            p1: match.p1,
            p2: match.p2
          });
        }, ROUND_DELAY_MS);
      }
      return;
    }

    if (result && result.isDraw) {
      // User requirement 12: "Incase of draw /clash retry the same round again"
      match.status = 'clash';
      match.clashesCount++;

      io.to(match.roomName).emit('game:move_success', {
        index,
        symbol: currentSymbol,
        board: match.board,
        nextTurn: null
      });

      io.to(match.roomName).emit('game:clash_replay', {
        roundNumber: match.currentRound,
        roundName: match.roundName,
        clashesCount: match.clashesCount,
        message: `CLASH DETECTED! NO GROUND YIELDED. REPLAYING ${match.roundName}!`
      });

      // Reset same round after clash delay
      setTimeout(() => {
        if (!activeMatches.has(matchId)) return;
        match.status = 'playing';
        match.board = Array(9).fill(null);
        // Alternate starting player on clash replay so it stays balanced
        match.currentTurn = (match.currentTurn === match.p1.id) ? match.p2.id : match.p1.id;

        io.to(match.roomName).emit('game:round_start', {
          matchId: match.id,
          currentRound: match.currentRound,
          roundName: match.roundName,
          board: match.board,
          scores: match.scores,
          currentTurn: match.currentTurn,
          p1: match.p1,
          p2: match.p2,
          isClashReplay: true
        });
      }, CLASH_DELAY_MS);
      return;
    }

    // Regular next turn
    match.currentTurn = (userId === match.p1.id) ? match.p2.id : match.p1.id;
    io.to(match.roomName).emit('game:move_success', {
      index,
      symbol: currentSymbol,
      board: match.board,
      nextTurn: match.currentTurn
    });
  });

  // Client Ping Latency Probe
  socket.on('game:ping', (timestamp, callback) => {
    if (typeof callback === 'function') {
      callback({ clientTime: timestamp, serverTime: Date.now() });
    }
  });

  // Tactical Cyber Taunt / Quick Chat
  socket.on('game:send_taunt', ({ matchId, tauntText }) => {
    const senderId = socketToUser.get(socket.id);
    if (!senderId) return;
    const session = connectedUsers.get(senderId);
    if (!session) return;
    const match = activeMatches.get(matchId);
    if (match) {
      const sanitizedTaunt = String(tauntText || '').slice(0, 48);
      io.to(match.roomName).emit('game:taunt_received', {
        senderId,
        senderName: session.user.username,
        taunt: sanitizedTaunt,
        timestamp: Date.now()
      });
    }
  });

  // Conclude tournament helper
  function concludeTournament(match) {
    if (!match || match.concluded || match.status === 'match_over') return;
    match.concluded = true;
    match.status = 'match_over';
    if (match.conclusionTimer) {
      clearTimeout(match.conclusionTimer);
      match.conclusionTimer = null;
    }

    const p1Score = match.scores[match.p1.id];
    const p2Score = match.scores[match.p2.id];

    let tournamentWinnerId = null;
    let tournamentWinnerName = 'Draw';

    if (p1Score > p2Score) {
      tournamentWinnerId = match.p1.id;
      tournamentWinnerName = match.p1.username;
    } else if (p2Score > p1Score) {
      tournamentWinnerId = match.p2.id;
      tournamentWinnerName = match.p2.username;
    }

    // Save match & achievements in SQLite database safely
    let dbResult = null;
    try {
      dbResult = db.recordMatch({
        matchId: match.id,
        p1: match.p1,
        p2: match.p2,
        p1Score,
        p2Score,
        winnerId: tournamentWinnerId,
        clashesCount: match.clashesCount,
        roundsPlayed: match.roundsPlayed
      });
    } catch (err) {
      console.error('[ARENA] Error recording match to DB:', err);
    }

    const effectiveP1 = (dbResult && dbResult.p1) || connectedUsers.get(match.p1.id)?.user || { id: match.p1.id, username: match.p1.username };
    const effectiveP2 = (dbResult && dbResult.p2) || connectedUsers.get(match.p2.id)?.user || { id: match.p2.id, username: match.p2.username };
    const effectiveAchievements = (dbResult && dbResult.newAchievements) || { p1: [], p2: [] };

    // Update sessions in memory
    const s1 = connectedUsers.get(match.p1.id);
    const s2 = connectedUsers.get(match.p2.id);
    if (s1 && effectiveP1) s1.user = effectiveP1;
    if (s2 && effectiveP2) s2.user = effectiveP2;

    io.to(match.roomName).emit('game:tournament_concluded', {
      matchId: match.id,
      winnerId: tournamentWinnerId,
      winnerName: tournamentWinnerName,
      scores: match.scores,
      p1: effectiveP1,
      p2: effectiveP2,
      roundsPlayed: match.roundsPlayed,
      clashesCount: match.clashesCount,
      newAchievements: effectiveAchievements
    });

    broadcastLobby();
  }

  // 7. Surrender / Resign
  socket.on('game:resign', ({ matchId }) => {
    const match = activeMatches.get(matchId);
    if (!match || match.status === 'match_over' || match.concluded) return;

    if (match.conclusionTimer) {
      clearTimeout(match.conclusionTimer);
      match.conclusionTimer = null;
    }

    const resigningUserId = socketToUser.get(socket.id);
    const winningUserId = resigningUserId === match.p1.id ? match.p2.id : match.p1.id;
    match.scores[winningUserId] += 2;

    io.to(match.roomName).emit('game:player_resigned', {
      resigningUserId,
      message: 'Opponent surrendered the battle arena.'
    });

    concludeTournament(match);
  });

  // 8. Rematch Request & Acceptance
  socket.on('game:rematch_request', ({ matchId }) => {
    const match = activeMatches.get(matchId);
    if (!match) return;

    const userId = socketToUser.get(socket.id);
    match.rematchVotes[userId] = true;

    const p1Voted = match.rematchVotes[match.p1.id];
    const p2Voted = match.rematchVotes[match.p2.id];

    if (p1Voted && p2Voted) {
      // Both want rematch! Reset match state with a NEW unique matchId
      const oldMatchId = match.id;
      const newMatchId = generateMatchId();

      activeMatches.delete(oldMatchId);

      match.id = newMatchId;
      match.currentRound = 1;
      match.roundName = 'ROUND 1';
      match.scores = { [match.p1.id]: 0, [match.p2.id]: 0 };
      match.clashesCount = 0;
      match.roundsPlayed = 0;
      match.rematchVotes = {};
      match.board = Array(9).fill(null);
      match.status = 'connected';
      match.concluded = false;
      if (match.conclusionTimer) {
        clearTimeout(match.conclusionTimer);
        match.conclusionTimer = null;
      }

      activeMatches.set(newMatchId, match);

      io.to(match.roomName).emit('game:rematch_agreed', {
        matchId: match.id,
        p1: match.p1,
        p2: match.p2,
        hostId: match.hostId
      });
    } else {
      // Inform opponent about rematch request
      const opponentId = userId === match.p1.id ? match.p2.id : match.p1.id;
      const opponentSession = connectedUsers.get(opponentId);
      if (opponentSession) {
        io.to(opponentSession.socketId).emit('game:rematch_requested_by_opponent', {
          requestingUserId: userId
        });
      }
    }
  });

  // 9. End Game / Exit to Lobby
  socket.on('game:exit_to_lobby', ({ matchId }) => {
    const userId = socketToUser.get(socket.id);
    const userSession = connectedUsers.get(userId);

    if (userSession) {
      userSession.status = 'available';
    }

    const match = activeMatches.get(matchId);
    if (match) {
      if (match.conclusionTimer) {
        clearTimeout(match.conclusionTimer);
        match.conclusionTimer = null;
      }
      const otherUserId = match.p1.id === userId ? match.p2.id : match.p1.id;
      const otherSession = connectedUsers.get(otherUserId);
      if (otherSession && otherSession.status === 'in_battle') {
        otherSession.status = 'available';
      }
      io.to(match.roomName).emit('game:player_exited', { userId });
      activeMatches.delete(matchId);
    }

    broadcastLobby();
  });

  // MULTI-GAME ARCADE WI-FI SYNCHRONIZATION
  socket.on('arcade:start_game', ({ gameType, room, config }) => {
    const senderUserId = socketToUser.get(socket.id);
    const session = senderUserId ? connectedUsers.get(senderUserId) : null;
    const assignedRoom = room || (session ? session.room : 'DEFAULT');

    // Direct 2P Wi-Fi launch for Neo-Tic Tac Toe
    if (gameType === 'tictactoe' && config && Array.isArray(config.seats) && config.seats.length >= 2) {
      const targetUserId = config.seats[1].userId;
      const p1Session = senderUserId ? connectedUsers.get(senderUserId) : null;
      const p2Session = targetUserId ? connectedUsers.get(targetUserId) : null;

      if (p1Session && p2Session) {
        const tttMatchId = generateMatchId();
        const roomName = `room_${tttMatchId}`;
        p1Session.status = 'in_battle';
        p2Session.status = 'in_battle';
        broadcastLobby();

        const p1Socket = io.sockets.sockets.get(p1Session.socketId);
        const p2Socket = io.sockets.sockets.get(p2Session.socketId);
        if (p1Socket) p1Socket.join(roomName);
        if (p2Socket) p2Socket.join(roomName);

        const matchState = {
          id: tttMatchId,
          roomName,
          p1: { id: p1Session.user.id, username: p1Session.user.username, avatar: p1Session.user.avatar, symbol: 'X' },
          p2: { id: p2Session.user.id, username: p2Session.user.username, avatar: p2Session.user.avatar, symbol: 'O' },
          hostId: p1Session.user.id,
          currentRound: 1,
          roundName: 'ROUND 1',
          scores: { [p1Session.user.id]: 0, [p2Session.user.id]: 0 },
          clashesCount: 0,
          roundsPlayed: 0,
          board: Array(9).fill(null),
          currentTurn: p1Session.user.id,
          firstTurnOfRound: p1Session.user.id,
          status: 'connected',
          rematchVotes: {}
        };
        activeMatches.set(tttMatchId, matchState);

        io.to(roomName).emit('match:connected', {
          matchId: tttMatchId,
          message: 'CONNECTION SUCCESSFUL — CHOOSE YOUR SYMBOL AND LOCK IN!',
          p1: matchState.p1,
          p2: matchState.p2,
          hostId: matchState.hostId
        });
        return;
      }
    }

    const matchId = 'arc_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const arcadeMatch = {
      matchId,
      room: assignedRoom,
      gameType,
      config,
      hostUserId: senderUserId,
      createdAt: Date.now()
    };
    activeArcadeMatches.set(matchId, arcadeMatch);

    if (config && Array.isArray(config.seats)) {
      config.seats.forEach(s => {
        if (s.userId && connectedUsers.has(s.userId)) {
          connectedUsers.get(s.userId).status = 'in_battle';
        }
      });
    }

    console.log(`[ARCADE] Wi-Fi Match Started: ${gameType} in room [${assignedRoom}] by user ${senderUserId}`);

    io.emit('arcade:game_started', {
      matchId,
      gameType,
      room: assignedRoom,
      config,
      hostUserId: senderUserId
    });
    broadcastLobby();
  });

  socket.on('arcade:game_action', ({ matchId, gameType, action, payload }) => {
    const senderUserId = socketToUser.get(socket.id);
    io.emit('arcade:game_action_received', {
      matchId,
      gameType,
      action,
      payload,
      senderSocketId: socket.id,
      senderUserId
    });
  });

  socket.on('arcade:exit_game', ({ matchId }) => {
    if (matchId && activeArcadeMatches.has(matchId)) {
      const match = activeArcadeMatches.get(matchId);
      if (match.config && Array.isArray(match.config.seats)) {
        match.config.seats.forEach(s => {
          if (s.userId && connectedUsers.has(s.userId)) {
            connectedUsers.get(s.userId).status = 'available';
          }
        });
      }
      activeArcadeMatches.delete(matchId);
    }
    const senderUserId = socketToUser.get(socket.id);
    if (senderUserId && connectedUsers.has(senderUserId)) {
      connectedUsers.get(senderUserId).status = 'available';
    }
    broadcastLobby();
  });

  // Disconnect Handler
  socket.on('disconnect', () => {
    const userId = socketToUser.get(socket.id);
    if (userId) {
      socketToUser.delete(socket.id);
      const userSession = connectedUsers.get(userId);

      // Handle ongoing challenges
      for (const [chalId, chal] of activeChallenges.entries()) {
        if (chal.challengerId === userId || chal.targetId === userId) {
          clearTimeout(chal.timerId);
          activeChallenges.delete(chalId);
          const otherId = chal.challengerId === userId ? chal.targetId : chal.challengerId;
          const otherSession = connectedUsers.get(otherId);
          if (otherSession) {
            otherSession.status = 'available';
            io.to(otherSession.socketId).emit('challenge:declined', { message: 'Player disconnected.' });
          }
        }
      }

      // Handle ongoing matches
      for (const [mId, match] of activeMatches.entries()) {
        if (match.p1.id === userId || match.p2.id === userId) {
          if (match.conclusionTimer) {
            clearTimeout(match.conclusionTimer);
            match.conclusionTimer = null;
          }
          io.to(match.roomName).emit('game:player_disconnected', {
            disconnectedUserId: userId,
            message: 'Opponent disconnected from the arena.'
          });
          const remainingId = match.p1.id === userId ? match.p2.id : match.p1.id;
          const remainingSession = connectedUsers.get(remainingId);
          if (remainingSession) remainingSession.status = 'available';
          activeMatches.delete(mId);
        }
      }

      // Handle ongoing arcade party matches
      for (const [aId, aMatch] of activeArcadeMatches.entries()) {
        const inSeats = aMatch.config && Array.isArray(aMatch.config.seats) && aMatch.config.seats.some(s => s.userId === userId);
        if (aMatch.hostUserId === userId || inSeats) {
          const remainingHumans = (aMatch.config?.seats || []).filter(s => s.userId && s.userId !== userId && connectedUsers.has(s.userId));
          if (remainingHumans.length === 0) {
            activeArcadeMatches.delete(aId);
          }
        }
      }

      connectedUsers.delete(userId);
      broadcastLobby();
    }
  });
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    const activeIp = getBestLocalIp();
    console.log(`====================================================`);
    console.log(`🎮 NEO-ARCADE 4-IN-1 RUNNING AT:`);
    console.log(`   Local Machine:  http://localhost:${PORT}`);
    console.log(`   Same Wi-Fi LAN: http://${activeIp}:${PORT}`);
    console.log(`====================================================`);
  });
}

module.exports = { app, server, io };
