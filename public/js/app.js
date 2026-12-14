// NEO-TIC: TACTICAL ARENA - MAIN CLIENT APPLICATION
// Supports Online Wi-Fi Mode, Static/Offline AI Combat, Local Duel, and P2P WebRTC

(function() {
  const isStaticHost = window.location.hostname.includes('github.io') || window.location.protocol === 'file:';
  let socket = null;
  try {
    if (typeof io !== 'undefined') {
      socket = io({
        autoConnect: !isStaticHost,
        reconnectionAttempts: 3,
        timeout: 4000
      });
    }
  } catch (e) {
    console.warn('Socket connection skipped in static mode:', e);
  }

  // Safe fallback dummy socket if io is not loaded or null
  if (!socket) {
    socket = {
      connected: false,
      on: () => {},
      off: () => {},
      emit: () => {}
    };
  }

  // Avatar Emojis Map
  const AVATARS = {
    cyber_ninja: '🥷',
    mecha_core: '🤖',
    neon_valkyrie: '⚡',
    glitch_wraith: '👾',
    apex_hunter: '🐯',
    quantum_phoenix: '🦅'
  };
  window.AVATARS = AVATARS;

  // State
  let currentUser = null;
  let currentMatch = null;
  window.currentUser = null;
  window.currentMatch = null;
  let selectedAvatar = 'cyber_ninja';
  let myChosenSymbol = 'X';
  let incomingChallengeTimer = null;
  let outgoingChallengeTimer = null;
  let countdownInterval = null;
  let hostAutoEngageTimer = null;

  // Tab-specific session ID to ensure distinct identities across multiple tabs/windows on the same device
  let currentTabId = sessionStorage.getItem('neo_tic_tab_id');
  if (!currentTabId) {
    currentTabId = 'tab_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 6);
    sessionStorage.setItem('neo_tic_tab_id', currentTabId);
  }

  // Arena Room & P2P Networking State
  let currentArenaRoom = '';
  let isArenaHost = false;
  let lastLobbyPlayers = [];
  let p2pRemoteOpponent = null;
  let p2pPendingChallenge = null;
  let peerInstance = null;
  let p2pActiveConn = null;
  let isP2pConnecting = false;

  // DOM Elements
  const screens = {
    register: document.getElementById('screen-register'),
    lobby: document.getElementById('screen-lobby'),
    arena: document.getElementById('screen-arena')
  };

  const modals = {
    incomingChallenge: document.getElementById('modal-incoming-challenge'),
    waitingChallenge: document.getElementById('modal-waiting-challenge'),
    connectionSuccess: document.getElementById('modal-connection-success'),
    countdown: document.getElementById('overlay-countdown'),
    clash: document.getElementById('overlay-clash'),
    victory: document.getElementById('modal-victory'),
    wifi: document.getElementById('modal-wifi-info'),
    p2pRoom: document.getElementById('modal-p2p-room'),
    joinRoom: document.getElementById('modal-join-room'),
    arcadeLauncher: document.getElementById('modal-arcade-launcher')
  };

  function showScreen(screenKey) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    if (screens[screenKey]) {
      screens[screenKey].classList.add('active');
    }
  }

  function showModal(modalKey) {
    if (modals[modalKey]) modals[modalKey].classList.remove('hidden');
  }

  function hideModal(modalKey) {
    if (modals[modalKey]) modals[modalKey].classList.add('hidden');
  }

  let currentLanUrl = '';
  let detectedNetworkIps = [];

  function renderQrToElement(containerId, text, size = 200) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = '';

    if (typeof window.QRCode !== 'undefined') {
      try {
        new window.QRCode(container, {
          text: text,
          width: size,
          height: size,
          colorDark: '#050811',
          colorLight: '#ffffff',
          correctLevel: window.QRCode.CorrectLevel.M
        });

        const imgOrCanvas = container.querySelector('img, canvas');
        if (imgOrCanvas) {
          imgOrCanvas.style.display = 'block';
          imgOrCanvas.style.margin = '0 auto';
          imgOrCanvas.style.maxWidth = '100%';
          imgOrCanvas.style.height = 'auto';
          imgOrCanvas.style.borderRadius = '4px';
        }
        return;
      } catch (err) {
        console.warn('Local QRCode render error, falling back:', err);
      }
    }

    // High-reliability online/image fallback
    const img = document.createElement('img');
    img.alt = 'Wi-Fi QR Code';
    img.style.display = 'block';
    img.style.margin = '0 auto';
    img.style.maxWidth = '100%';
    img.style.borderRadius = '4px';
    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=6&data=${encodeURIComponent(text)}`;
    img.onerror = () => {
      container.innerHTML = `
        <div class="qr-offline-placeholder">
          <span style="font-size:28px;">📶</span>
          <div style="font-family:var(--font-hud);font-size:12px;color:#050811;margin-top:6px;font-weight:700;">
            LAN URL:<br>
            <span style="color:#0284c7;word-break:break-all;">${escapeHtml(text)}</span>
          </div>
        </div>
      `;
    };
    container.appendChild(img);
  }

  let detectedPrimaryLanUrl = localStorage.getItem('neo_tic_last_detected_lan_ip')
    ? `http://${localStorage.getItem('neo_tic_last_detected_lan_ip')}:${window.location.port || '3000'}`
    : '';
  let manualLanIpOverride = localStorage.getItem('neo_tic_lan_ip_override') || '';

  function updateNetworkDisplay(url, qrDataUrl = null, allIps = []) {
    if (!url) return;

    // Ensure room param is in URL if available
    let fullUrl = url;
    if (currentArenaRoom && !fullUrl.includes('room=')) {
      fullUrl = fullUrl.includes('?') ? `${fullUrl}&room=${currentArenaRoom}` : `${fullUrl}?room=${currentArenaRoom}`;
    }

    // Bulletproof: Prevent localhost / 127.0.0.1 from ever rendering in Wi-Fi QR code or inputs
    const cachedIp = manualLanIpOverride || (detectedPrimaryLanUrl ? (new URL(detectedPrimaryLanUrl)).hostname : '') || localStorage.getItem('neo_tic_last_detected_lan_ip');
    if (cachedIp && cachedIp !== 'localhost' && cachedIp !== '127.0.0.1' && (fullUrl.includes('//localhost') || fullUrl.includes('//127.0.0.1'))) {
      fullUrl = fullUrl.replace('//localhost', `//${cachedIp}`).replace('//127.0.0.1', `//${cachedIp}`);
    }

    currentLanUrl = fullUrl;

    const modalUrlInput = document.getElementById('modal-wifi-url');
    if (modalUrlInput) modalUrlInput.value = fullUrl;

    const sideUrlInput = document.getElementById('wifi-lan-url');
    if (sideUrlInput) sideUrlInput.value = fullUrl;

    const emptyUrlEl = document.getElementById('lobby-empty-url');
    if (emptyUrlEl) emptyUrlEl.textContent = fullUrl;

    const cardUrl = document.getElementById('lobby-card-invite-url');
    if (cardUrl) cardUrl.textContent = fullUrl;

    // Render client-side vector/canvas QR codes with clean padding
    renderQrToElement('modal-wifi-qr-target', fullUrl, 210);
    renderQrToElement('wifi-qr-target', fullUrl, 160);

    // Legacy image elements if needed
    if (qrDataUrl) {
      const modalImg = document.getElementById('modal-wifi-qr-img');
      if (modalImg) modalImg.src = qrDataUrl;
      const sideImg = document.getElementById('wifi-qr-img');
      if (sideImg) sideImg.src = qrDataUrl;
    }

    // Populate manual IP input with detected IP if empty
    const manualIpInput = document.getElementById('input-manual-ip');
    if (manualIpInput && !manualIpInput.value) {
      if (manualLanIpOverride) {
        manualIpInput.value = manualLanIpOverride;
      } else {
        try {
          const parsed = new URL(fullUrl);
          if (parsed.hostname && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
            manualIpInput.placeholder = parsed.hostname;
          }
        } catch (e) {}
      }
    }

    // Multiple adapter switcher
    if (allIps && allIps.length > 0) {
      detectedNetworkIps = allIps;
      const adapterRow = document.getElementById('wifi-adapter-selector-row');
      const adapterSelect = document.getElementById('wifi-adapter-select');
      if (adapterRow && adapterSelect) {
        adapterRow.classList.remove('hidden');
        adapterSelect.innerHTML = allIps.map(item => {
          const isSelected = item.ip && fullUrl.includes(item.ip);
          const badge = item.typeLabel || (item.isWifi ? 'Wi-Fi' : 'LAN');
          return `
            <option value="${item.url}" ${isSelected ? 'selected' : ''}>
              ${escapeHtml(item.name)} [${badge}] — ${item.ip}
            </option>
          `;
        }).join('');

        adapterSelect.onchange = (e) => {
          const chosenUrl = e.target.value;
          if (chosenUrl) {
            detectedPrimaryLanUrl = chosenUrl;
            try {
              const u = new URL(chosenUrl);
              manualLanIpOverride = u.hostname;
              localStorage.setItem('neo_tic_lan_ip_override', manualLanIpOverride);
              localStorage.setItem('neo_tic_last_detected_lan_ip', manualLanIpOverride);
            } catch (err) {}
            const lanRoomUrl = `${chosenUrl}?room=${currentArenaRoom}`;
            updateNetworkDisplay(lanRoomUrl, null, detectedNetworkIps);
            updateAllRoomUI();
            showToast(`📶 Switched to adapter: ${e.target.value}`);
          }
        };
      }
    }
  }

  // Universal Safe Clipboard Copy Helper with Cross-Device Fallback
  async function copyTextToClipboard(text, successMessage = '📋 Copied to clipboard!', btnEl = null) {
    if (!text) return false;
    let copied = false;

    // 1. Try modern navigator.clipboard in secure contexts
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (err) {
        console.warn('[CLIPBOARD] navigator.clipboard failed, attempting execCommand fallback:', err);
      }
    }

    // 2. Fallback: temporary textarea + execCommand('copy')
    if (!copied) {
      try {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.top = '-9999px';
        textArea.style.left = '-9999px';
        textArea.style.opacity = '0';
        textArea.setAttribute('readonly', '');
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        textArea.setSelectionRange(0, 99999);
        copied = document.execCommand('copy');
        document.body.removeChild(textArea);
      } catch (e) {
        console.warn('[CLIPBOARD] execCommand copy failed:', e);
      }
    }

    // Visual button feedback
    if (btnEl) {
      const originalText = btnEl.dataset.originalText || btnEl.innerHTML;
      btnEl.dataset.originalText = originalText;
      btnEl.innerHTML = '✓ COPIED!';
      btnEl.classList.add('neon-green');
      setTimeout(() => {
        btnEl.innerHTML = originalText;
      }, 2200);
    }

    if (copied) {
      showToast(successMessage);
      return true;
    } else {
      // 3. Fallback: Prompt user to copy manually if all clipboard APIs are restricted
      window.prompt('Copy invite link:', text);
      showToast(successMessage);
      return true;
    }
  }

  function getInviteLink() {
    const room = currentArenaRoom;
    let base = window.location.origin;
    const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const cachedIp = localStorage.getItem('neo_tic_last_detected_lan_ip');
    const port = window.location.port || '3000';

    if (manualLanIpOverride) {
      base = `http://${manualLanIpOverride}:${port}`;
    } else if (isLocalHost && detectedPrimaryLanUrl && !detectedPrimaryLanUrl.includes('localhost') && !detectedPrimaryLanUrl.includes('127.0.0.1')) {
      base = detectedPrimaryLanUrl;
    } else if (isLocalHost && cachedIp && cachedIp !== 'localhost' && cachedIp !== '127.0.0.1') {
      base = `http://${cachedIp}:${port}`;
    }

    const cleanBase = base.replace(/\/+$/, '');
    const cleanPath = window.location.pathname.replace(/\/+$/, '');
    return `${cleanBase}${cleanPath}/?room=${room}`;
  }

  function getOrCreateArenaRoom() {
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const fromUrl = params.get('arena') || params.get('room') || hashParams.get('room') || hashParams.get('arena');

    const savedRoom = sessionStorage.getItem('neo_tic_arena_room');
    const savedIsHost = sessionStorage.getItem('neo_tic_is_host');

    if (savedRoom && savedIsHost !== null) {
      currentArenaRoom = savedRoom;
      isArenaHost = savedIsHost === 'true';
      return { room: currentArenaRoom, isCreator: isArenaHost };
    }

    if (fromUrl) {
      currentArenaRoom = fromUrl.trim().toUpperCase();
      sessionStorage.setItem('neo_tic_arena_room', currentArenaRoom);
      sessionStorage.setItem('neo_tic_is_host', 'false');
      isArenaHost = false;
      return { room: currentArenaRoom, isCreator: false };
    }

    currentArenaRoom = Math.random().toString(36).substring(2, 6).toUpperCase();
    sessionStorage.setItem('neo_tic_arena_room', currentArenaRoom);
    sessionStorage.setItem('neo_tic_is_host', 'true');
    isArenaHost = true;

    try {
      const newUrl = window.location.pathname + '?room=' + currentArenaRoom;
      window.history.replaceState({}, '', newUrl);
    } catch (e) {}

    return { room: currentArenaRoom, isCreator: true };
  }

  function updateAllRoomUI() {
    const room = currentArenaRoom;
    if (!room) return;
    const inviteLink = getInviteLink();

    // 1. Header Room Badge
    const headerDisplay = document.getElementById('lobby-room-code-display');
    if (headerDisplay) headerDisplay.textContent = room;

    // 2. Lobby Active Room Card
    const cardCode = document.getElementById('lobby-card-room-code');
    if (cardCode) cardCode.textContent = room;

    const cardRole = document.getElementById('lobby-card-role-tag');
    if (cardRole) {
      cardRole.textContent = isArenaHost ? 'HOST' : 'GUEST';
      cardRole.className = `room-card-role-tag ${isArenaHost ? 'host' : 'guest'}`;
    }

    const cardUrl = document.getElementById('lobby-card-invite-url');
    if (cardUrl) cardUrl.textContent = inviteLink;

    const cardStatusText = document.getElementById('lobby-card-status-text');
    const roomCardEl = document.getElementById('lobby-room-card');
    const instantDuelBtn = document.getElementById('btn-card-instant-duel');

    if (p2pRemoteOpponent) {
      if (roomCardEl) roomCardEl.classList.add('status-opponent-ready');
      if (cardStatusText) {
        cardStatusText.innerHTML = `⚔️ <strong>${escapeHtml(p2pRemoteOpponent.username)}</strong> connected & ready to duel!`;
      }
      if (instantDuelBtn) instantDuelBtn.classList.remove('hidden');
    } else {
      if (roomCardEl) roomCardEl.classList.remove('status-opponent-ready');
      if (cardStatusText) {
        cardStatusText.textContent = isArenaHost 
          ? 'Room active • Waiting for challengers' 
          : `Connected to Room [ ${room} ] as Guest`;
      }
      if (instantDuelBtn) instantDuelBtn.classList.add('hidden');
    }

    // 3. P2P Modal Display
    const p2pDisplay = document.getElementById('p2p-my-code-display');
    if (p2pDisplay) p2pDisplay.textContent = room;

    const p2pLinkUrl = document.getElementById('p2p-link-url-display');
    if (p2pLinkUrl) p2pLinkUrl.textContent = inviteLink;

    const p2pStatusText = document.getElementById('p2p-status-text');
    const p2pConnectedBox = document.getElementById('p2p-connected-card');
    const p2pOppAvatar = document.getElementById('p2p-opp-avatar');
    const p2pOppName = document.getElementById('p2p-opp-name');

    if (p2pRemoteOpponent) {
      if (p2pStatusText) p2pStatusText.textContent = `🟢 OPPONENT CONNECTED`;
      if (p2pConnectedBox) p2pConnectedBox.classList.remove('hidden');
      if (p2pOppAvatar) p2pOppAvatar.textContent = AVATARS[p2pRemoteOpponent.avatar] || '🥷';
      if (p2pOppName) p2pOppName.textContent = p2pRemoteOpponent.username;
    } else {
      if (p2pStatusText) {
        p2pStatusText.textContent = isArenaHost ? 'HOST READY • WAITING FOR GUEST' : 'CONNECTING TO HOST...';
      }
      if (p2pConnectedBox) p2pConnectedBox.classList.add('hidden');
    }

    // 4. Registration Screen Invite Detection Banner
    const inviteBanner = document.getElementById('register-invite-banner');
    const inviteCodeDisplay = document.getElementById('register-invite-room-code');
    if (inviteBanner && inviteCodeDisplay) {
      if (!isArenaHost && room) {
        inviteCodeDisplay.textContent = room;
        inviteBanner.classList.remove('hidden');
      } else {
        inviteBanner.classList.add('hidden');
      }
    }

    const emptyUrlEl = document.getElementById('lobby-empty-url');
    if (emptyUrlEl) emptyUrlEl.textContent = inviteLink;
  }

  // 1. Fetch Network Info on Startup & Refresh
  async function loadNetworkInfo() {
    const isGitHubPages = window.location.hostname.includes('github.io');
    const { room } = getOrCreateArenaRoom();

    if (isGitHubPages) {
      const shareUrl = getInviteLink();
      updateNetworkDisplay(shareUrl);
      updateAllRoomUI();
      const ghBanner = document.getElementById('wifi-github-pages-banner');
      if (ghBanner) ghBanner.classList.remove('hidden');
      const statusPill = document.getElementById('wifi-status-pill');
      if (statusPill) {
        statusPill.innerHTML = `<span class="pulse-dot-green"></span> ARENA ROOM: ${room}`;
        statusPill.className = 'wifi-status-indicator online';
      }
      return;
    }

    try {
      const q = manualLanIpOverride ? `&ip=${encodeURIComponent(manualLanIpOverride)}` : '';
      const res = await fetch(`/api/network-info?room=${encodeURIComponent(room)}${q}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.lanUrl) {
        if (data.localIp && data.localIp !== 'localhost' && data.localIp !== '127.0.0.1') {
          detectedPrimaryLanUrl = data.lanUrl;
          localStorage.setItem('neo_tic_last_detected_lan_ip', data.localIp);
        }
        const effectiveLanUrl = manualLanIpOverride 
          ? `http://${manualLanIpOverride}:${data.port || 3000}`
          : data.lanUrl;

        const lanRoomUrl = `${effectiveLanUrl}?room=${room}`;
        updateNetworkDisplay(lanRoomUrl, data.qrCodeDataUrl, data.allIps || []);
        updateAllRoomUI();

        const statusPill = document.getElementById('wifi-status-pill');
        if (statusPill) {
          if (data.localIp && data.localIp !== 'localhost') {
            statusPill.innerHTML = `<span class="pulse-dot-green"></span> LAN READY: ${data.localIp} [ROOM: ${room}]`;
            statusPill.className = 'wifi-status-indicator online';
          } else {
            statusPill.innerHTML = `<span class="pulse-dot-yellow"></span> LOCAL ONLY: Wi-Fi Unlinked`;
            statusPill.className = 'wifi-status-indicator warning';
          }
        }
      }
    } catch (e) {
      console.warn('Network info backend fetch not available, running in standalone mode:', e);
      const fallbackUrl = getInviteLink();
      updateNetworkDisplay(fallbackUrl);
      updateAllRoomUI();
    }
  }

  // Native Haptic Vibration Feedback Engine for Mobile Touch
  function triggerHaptic(type = 'tap') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        if (type === 'tap') navigator.vibrate(15);
        else if (type === 'turn') navigator.vibrate(35);
        else if (type === 'clash') navigator.vibrate([40, 30, 60]);
        else if (type === 'win') navigator.vibrate([80, 40, 80, 40, 150]);
        else if (type === 'lose') navigator.vibrate([100, 50, 50]);
      } catch (err) {}
    }
  }

  // Tactical Hologram Taunt Display
  function showHologramTaunt(senderName, tauntText, isSelf) {
    const bubbleP1 = document.getElementById('hud-p1-bubble');
    const bubbleP2 = document.getElementById('hud-p2-bubble');

    let targetBubble = bubbleP1;
    if (currentMatch && currentMatch.p1 && currentMatch.p2) {
      const isP1 = isSelf 
        ? (currentMatch.p1.id === currentUser?.id)
        : (currentMatch.p1.username === senderName);
      targetBubble = isP1 ? bubbleP1 : bubbleP2;
    } else {
      targetBubble = isSelf ? bubbleP1 : bubbleP2;
    }

    if (targetBubble) {
      targetBubble.textContent = tauntText;
      targetBubble.classList.remove('hidden');
      triggerHaptic('tap');
      if (window.soundEngine) window.soundEngine.playClick();
      clearTimeout(targetBubble._timer);
      targetBubble._timer = setTimeout(() => {
        targetBubble.classList.add('hidden');
      }, 3200);
    }
    showToast(`💬 ${escapeHtml(senderName)}: ${escapeHtml(tauntText)}`);
  }

  // Combat Move Tracker & Timeline
  const moveLog = [];
  function addMoveToTracker(symbol, index, nextTurnPlayerId) {
    const colLabels = ['A', 'B', 'C'];
    const row = Math.floor(index / 3) + 1;
    const col = colLabels[index % 3];
    const pos = `${col}${row}`;
    moveLog.push({ symbol, pos });

    const trackerText = document.getElementById('move-tracker-text');
    if (trackerText) {
      const recent = moveLog.slice(-3).map((m, i) => `#${moveLog.length - (moveLog.slice(-3).length - 1 - i)}: [${m.symbol}@${m.pos}]`).join(' • ');
      trackerText.textContent = recent || 'Round active';
    }
  }

  function resetMoveTracker() {
    moveLog.length = 0;
    const trackerText = document.getElementById('move-tracker-text');
    if (trackerText) {
      trackerText.textContent = 'Round active • Awaiting strike';
    }
  }

  // Real-Time Ping Latency HUD Probe
  let pingProbeInterval = null;
  function startPingMonitor() {
    clearInterval(pingProbeInterval);
    const pingValEl = document.getElementById('hud-ping-val');
    const pingDotEl = document.getElementById('hud-ping-dot');
    const pingProtoEl = document.getElementById('hud-ping-proto');

    const updatePingUI = (ms, proto) => {
      if (pingValEl) pingValEl.textContent = `${ms} ms`;
      if (pingProtoEl) pingProtoEl.textContent = proto;
      if (pingDotEl) {
        pingDotEl.className = 'ping-dot ' + (ms < 60 ? 'green' : (ms < 150 ? 'yellow' : 'red'));
      }
    };

    const runProbe = () => {
      if (currentMatch && currentMatch.isLocal) {
        updatePingUI(0, 'SOLO');
        return;
      }
      if (currentMatch && currentMatch.isP2p) {
        updatePingUI(18, 'P2P');
        return;
      }
      if (socket && socket.connected) {
        const t0 = performance.now();
        socket.emit('game:ping', t0, () => {
          const rtt = Math.round(performance.now() - t0);
          updatePingUI(rtt, 'LAN');
        });
      } else {
        updatePingUI('--', isStaticHost ? 'P2P' : 'STANDALONE');
      }
    };

    runProbe();
    pingProbeInterval = setInterval(runProbe, 4000);
  }

  // 2. Fetch Leaderboard & History
  async function loadLeaderboardAndHistory() {
    try {
      const [leadRes, histRes] = await Promise.all([
        fetch('/api/leaderboard'),
        fetch('/api/recent-matches')
      ]);
      const leaders = await leadRes.json();
      const history = await histRes.json();

      renderLeaderboard(leaders);
      renderHistory(history);
    } catch (e) {
      console.warn('Failed to load leaderboard/history:', e);
    }
  }

  function renderLeaderboard(leaders) {
    const container = document.getElementById('leaderboard-container');
    if (!leaders || leaders.length === 0) {
      container.innerHTML = '<div class="empty-state">No warriors registered yet.</div>';
      return;
    }
    container.innerHTML = leaders.map((u, i) => `
      <div class="leader-item">
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="leader-rank">#${i + 1}</span>
          <span style="font-size:20px;">${AVATARS[u.avatar] || '🥷'}</span>
          <strong style="color:#fff;font-family:var(--font-display);font-size:13px;">${escapeHtml(u.username)}</strong>
        </div>
        <div style="font-family:var(--font-hud);font-size:13px;display:flex;gap:12px;">
          <span style="color:var(--neon-gold);">${u.rating} PTS</span>
          <span style="color:var(--neon-green);">${u.wins}W</span>
          <span style="color:var(--neon-magenta);">${u.losses}L</span>
        </div>
      </div>
    `).join('');
  }

  function renderHistory(matches) {
    const container = document.getElementById('history-container');
    if (!matches || matches.length === 0) {
      container.innerHTML = '<div class="empty-state">No recent tournament matches.</div>';
      return;
    }
    container.innerHTML = matches.map(m => `
      <div class="history-item">
        <div>
          <div style="font-family:var(--font-display);font-size:13px;color:#fff;">
            ${escapeHtml(m.player1_name)} vs ${escapeHtml(m.player2_name)}
          </div>
          <div style="font-family:var(--font-hud);font-size:11px;color:#94a3b8;">
            Winner: <strong style="color:var(--neon-gold);">${escapeHtml(m.winner_name || 'Draw')}</strong>
            ${m.clashes_count > 0 ? `• ${m.clashes_count} Clashes` : ''}
          </div>
        </div>
        <div style="font-family:var(--font-display);font-size:16px;font-weight:800;color:var(--neon-cyan);">
          ${m.p1_score} - ${m.p2_score}
        </div>
      </div>
    `).join('');
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // 3. Avatar Selection
  const avatarOptions = document.querySelectorAll('.avatar-option');
  avatarOptions.forEach(btn => {
    btn.addEventListener('click', () => {
      window.soundEngine.playClick();
      avatarOptions.forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedAvatar = btn.dataset.avatar;
    });
  });

  // 4. Registration Submit
  const regForm = document.getElementById('register-form');
  regForm.addEventListener('submit', (e) => {
    e.preventDefault();
    window.soundEngine.playClick();
    const username = document.getElementById('reg-username').value.trim();
    if (!username) return;

    if (socket && socket.connected) {
      socket.emit('user:register', {
        username,
        avatar: selectedAvatar,
        userId: localStorage.getItem('neo_tic_user_id') || undefined,
        room: currentArenaRoom
      });
    } else {
      // Offline / Static Hosting Registration
      const user = {
        id: localStorage.getItem('neo_tic_user_id') || 'local_' + Math.random().toString(36).substring(2, 8),
        username,
        avatar: selectedAvatar,
        wins: parseInt(localStorage.getItem('neo_tic_wins') || '0', 10),
        losses: parseInt(localStorage.getItem('neo_tic_losses') || '0', 10),
        draws: parseInt(localStorage.getItem('neo_tic_draws') || '0', 10),
        rating: parseInt(localStorage.getItem('neo_tic_rating') || '1000', 10)
      };
      currentUser = user;
      window.currentUser = user;
      localStorage.setItem('neo_tic_user_id', user.id);
      localStorage.setItem('neo_tic_username', user.username);
      localStorage.setItem('neo_tic_avatar', user.avatar);

      updateUserProfileUI();
      showScreen('lobby');
      initP2pArenaNetwork();
      renderP2pLobby();
    }
    initP2pArenaNetwork();
    updateAllRoomUI();
  });

  if (socket) {
    socket.on('user:registered', ({ user, network }) => {
      currentUser = user;
      window.currentUser = user;
      sessionStorage.setItem('neo_tic_tab_user_id', user.id);
      sessionStorage.setItem('neo_tic_tab_user', JSON.stringify(user));
      localStorage.setItem('neo_tic_user_id', user.id);
      localStorage.setItem('neo_tic_username', user.username);
      localStorage.setItem('neo_tic_avatar', user.avatar);

      if (network && network.lanUrl) {
        if (network.localIp && network.localIp !== 'localhost' && network.localIp !== '127.0.0.1') {
          detectedPrimaryLanUrl = network.lanUrl;
          localStorage.setItem('neo_tic_last_detected_lan_ip', network.localIp);
        }
        updateNetworkDisplay(`${network.lanUrl}?room=${currentArenaRoom}`, null, network.allIps || []);
      }

      updateUserProfileUI();
      showScreen('lobby');
      initP2pArenaNetwork();
      updateAllRoomUI();
      loadLeaderboardAndHistory();
    });
  }

  function updateUserProfileUI() {
    if (!currentUser) return;
    document.getElementById('user-header-pill').classList.remove('hidden');
    document.getElementById('header-avatar').textContent = AVATARS[currentUser.avatar] || '🥷';
    document.getElementById('header-username').textContent = currentUser.username;

    document.getElementById('lobby-profile-avatar').textContent = AVATARS[currentUser.avatar] || '🥷';
    document.getElementById('lobby-profile-name').textContent = currentUser.username;
    document.getElementById('lobby-profile-rating').textContent = currentUser.rating;
    document.getElementById('lobby-stat-wins').textContent = currentUser.wins;
    document.getElementById('lobby-stat-losses').textContent = currentUser.losses;
    document.getElementById('lobby-stat-draws').textContent = currentUser.draws;

    const total = currentUser.wins + currentUser.losses;
    const rate = total > 0 ? Math.round((currentUser.wins / total) * 100) : 0;
    document.getElementById('lobby-stat-rate').textContent = rate + '%';

    const miniChip = document.getElementById('mini-stats-chip');
    if (miniChip) {
      miniChip.textContent = `⭐ ${currentUser.rating} • ${currentUser.wins}W - ${currentUser.losses}L (${rate}%)`;
    }
  }

  // Toast Notification System
  function showToast(message, actionText = null, onAction = null) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'cyber-toast';
    toast.innerHTML = `
      <div class="toast-content">
        <span class="pulse-dot"></span>
        <span class="toast-msg">${escapeHtml(message)}</span>
      </div>
      ${actionText ? `<button class="cyber-btn sm neon-green toast-action-btn">${escapeHtml(actionText)}</button>` : ''}
      <button class="toast-close-btn">✕</button>
    `;

    if (actionText && onAction) {
      toast.querySelector('.toast-action-btn').addEventListener('click', () => {
        window.soundEngine.playClick();
        onAction();
        toast.remove();
      });
    }

    toast.querySelector('.toast-close-btn').addEventListener('click', () => {
      toast.remove();
    });

    container.appendChild(toast);
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 9000);
  }

  // Socket Connection & Automatic Registration
  function sendRegistration() {
    const cachedId = sessionStorage.getItem('neo_tic_tab_user_id') || localStorage.getItem('neo_tic_user_id');
    const cachedName = localStorage.getItem('neo_tic_username');
    const cachedAvatar = localStorage.getItem('neo_tic_avatar') || 'cyber_ninja';

    if (cachedName) {
      document.getElementById('reg-username').value = cachedName;
      selectedAvatar = cachedAvatar;
      avatarOptions.forEach(b => {
        b.classList.toggle('selected', b.dataset.avatar === cachedAvatar);
      });

      if (socket && socket.connected) {
        socket.emit('user:register', {
          userId: cachedId,
          username: cachedName,
          avatar: cachedAvatar,
          room: currentArenaRoom
        });
      } else {
        currentUser = {
          id: cachedId || 'usr_local',
          username: cachedName,
          avatar: cachedAvatar,
          wins: parseInt(localStorage.getItem('neo_tic_wins') || '0', 10),
          losses: parseInt(localStorage.getItem('neo_tic_losses') || '0', 10),
          draws: parseInt(localStorage.getItem('neo_tic_draws') || '0', 10),
          rating: parseInt(localStorage.getItem('neo_tic_rating') || '1000', 10)
        };
        window.currentUser = currentUser;
        updateUserProfileUI();
        showScreen('lobby');
        initP2pArenaNetwork();
        renderP2pLobby();
      }
      updateAllRoomUI();
    }
  }

  // Auto-register on socket connect / reconnect
  if (socket) {
    socket.on('connect', () => {
      console.log('[SOCKET] Connected to arena server:', socket.id);
      sendRegistration();
    });
  }

  window.addEventListener('DOMContentLoaded', () => {
    loadNetworkInfo();
    sendRegistration();

    // Combat Mode Buttons
    const btnPlayAi = document.getElementById('btn-play-ai');
    if (btnPlayAi) {
      btnPlayAi.addEventListener('click', () => {
        window.soundEngine.playClick();
        startAiCombat();
      });
    }

    const btnPassPlay = document.getElementById('btn-pass-play');
    if (btnPassPlay) {
      btnPassPlay.addEventListener('click', () => {
        window.soundEngine.playClick();
        startPassAndPlay();
      });
    }

    const btnQuickAiReg = document.getElementById('btn-quick-ai-reg');
    if (btnQuickAiReg) {
      btnQuickAiReg.addEventListener('click', () => {
        window.soundEngine.playClick();
        const inputName = document.getElementById('reg-username')?.value.trim();
        if (inputName) {
          localStorage.setItem('neo_tic_username', inputName);
        }
        startAiCombat();
      });
    }

    const btnQuickPassReg = document.getElementById('btn-quick-pass-reg');
    if (btnQuickPassReg) {
      btnQuickPassReg.addEventListener('click', () => {
        window.soundEngine.playClick();
        const inputName = document.getElementById('reg-username')?.value.trim();
        if (inputName) {
          localStorage.setItem('neo_tic_username', inputName);
        }
        startPassAndPlay();
      });
    }

    const btnP2pRoom = document.getElementById('btn-p2p-room');
    if (btnP2pRoom) {
      btnP2pRoom.addEventListener('click', () => {
        window.soundEngine.playClick();
        openP2pModal();
      });
    }

    const btnCloseP2p = document.getElementById('btn-close-p2p');
    if (btnCloseP2p) {
      btnCloseP2p.addEventListener('click', () => {
        hideModal('p2pRoom');
      });
    }

    const btnConnectP2p = document.getElementById('btn-connect-p2p');
    if (btnConnectP2p) {
      btnConnectP2p.addEventListener('click', () => {
        const codeInput = document.getElementById('p2p-input-code').value.trim();
        if (codeInput) connectToP2pPeer(codeInput);
      });
    }

    const inputP2pCode = document.getElementById('p2p-input-code');
    if (inputP2pCode) {
      inputP2pCode.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const codeInput = inputP2pCode.value.trim();
          if (codeInput) connectToP2pPeer(codeInput);
        }
      });
    }

    const btnCopyP2p = document.getElementById('btn-copy-p2p-link');
    if (btnCopyP2p) {
      btnCopyP2p.addEventListener('click', () => {
        window.soundEngine.playClick();
        copyTextToClipboard(getInviteLink(), '📋 P2P room invite link copied to clipboard!', btnCopyP2p);
      });
    }

    const btnShareP2p = document.getElementById('btn-share-p2p-link');
    if (btnShareP2p) {
      btnShareP2p.addEventListener('click', () => {
        window.soundEngine.playClick();
        const link = getInviteLink();
        if (navigator.share) {
          navigator.share({
            title: 'NEO-TIC Arena Duel',
            text: `Join my arena room [${currentArenaRoom}] to battle in real-time!`,
            url: link
          }).catch(() => {});
        } else {
          copyTextToClipboard(link, '📋 P2P room invite link copied to clipboard!', btnShareP2p);
        }
      });
    }

    const btnModalPlay = document.getElementById('btn-p2p-modal-play');
    if (btnModalPlay) {
      btnModalPlay.addEventListener('click', () => {
        window.soundEngine.playClick();
        hideModal('p2pRoom');
        triggerP2pChallenge();
      });
    }

    // Lobby Room Card Buttons
    const btnCardCopy = document.getElementById('btn-card-copy-invite');
    if (btnCardCopy) {
      btnCardCopy.addEventListener('click', () => {
        window.soundEngine.playClick();
        copyTextToClipboard(getInviteLink(), '📋 Arena room invite link copied to clipboard!', btnCardCopy);
      });
    }

    const btnCardP2p = document.getElementById('btn-card-p2p-modal');
    if (btnCardP2p) {
      btnCardP2p.addEventListener('click', () => {
        window.soundEngine.playClick();
        openP2pModal();
      });
    }

    const btnCardChange = document.getElementById('btn-card-change-room');
    if (btnCardChange) {
      btnCardChange.addEventListener('click', openJoinModal);
    }

    const btnCardInstantDuel = document.getElementById('btn-card-instant-duel');
    if (btnCardInstantDuel) {
      btnCardInstantDuel.addEventListener('click', () => {
        window.soundEngine.playClick();
        if (p2pActiveConn && p2pRemoteOpponent) {
          triggerP2pChallenge();
        } else if (socket && socket.connected) {
          const other = lastLobbyPlayers?.find(p => p.id !== currentUser?.id && p.status === 'available');
          if (other) {
            socket.emit('challenge:send', { targetUserId: other.id });
          } else {
            showToast('⚠️ Waiting for opponent to connect to room.');
          }
        }
      });
    }

    // Minimizable Stats Banner
    const statsBanner = document.getElementById('lobby-stats-banner');
    const minStatsBtn = document.getElementById('btn-minimize-stats');
    const minStatsIcon = document.getElementById('minimize-stats-icon');
    const miniStatsChip = document.getElementById('mini-stats-chip');

    const isStatsMinimized = localStorage.getItem('neo_tic_stats_minimized') === 'true';
    if (isStatsMinimized && statsBanner) {
      statsBanner.classList.add('minimized');
      if (minStatsIcon) minStatsIcon.textContent = '▼';
      if (miniStatsChip) miniStatsChip.classList.remove('hidden');
    }

    if (minStatsBtn && statsBanner) {
      minStatsBtn.addEventListener('click', () => {
        window.soundEngine.playClick();
        const minimized = statsBanner.classList.toggle('minimized');
        if (minStatsIcon) minStatsIcon.textContent = minimized ? '▼' : '▲';
        if (miniStatsChip) miniStatsChip.classList.toggle('hidden', !minimized);
        localStorage.setItem('neo_tic_stats_minimized', minimized);
      });
    }

    // Minimizable Side Panel
    const lobbyGrid = document.querySelector('.lobby-grid');
    const sidePanel = document.getElementById('lobby-side-panel');
    const minSideBtn = document.getElementById('btn-minimize-side');
    const minSideIcon = document.getElementById('minimize-side-icon');

    const isSideCollapsed = localStorage.getItem('neo_tic_side_collapsed') === 'true';
    if (isSideCollapsed && lobbyGrid && sidePanel) {
      lobbyGrid.classList.add('side-collapsed');
      sidePanel.classList.add('collapsed');
      if (minSideIcon) minSideIcon.textContent = '◀';
    }

    if (minSideBtn && lobbyGrid && sidePanel) {
      minSideBtn.addEventListener('click', () => {
        window.soundEngine.playClick();
        const collapsed = sidePanel.classList.toggle('collapsed');
        lobbyGrid.classList.toggle('side-collapsed', collapsed);
        if (minSideIcon) minSideIcon.textContent = collapsed ? '◀' : '⛶';
        localStorage.setItem('neo_tic_side_collapsed', collapsed);
      });
    }

    // Fullscreen / Scalable Arena Mode Toggle
    const fullscreenBtn = document.getElementById('btn-arena-fullscreen');
    const appContainer = document.querySelector('.app-container');
    if (fullscreenBtn) {
      fullscreenBtn.addEventListener('click', () => {
        window.soundEngine.playClick();
        if (!document.fullscreenElement) {
          if (document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen().catch(() => {});
          }
          if (appContainer) appContainer.classList.add('arena-fullscreen-active');
          fullscreenBtn.textContent = '✕';
        } else {
          if (document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          }
          if (appContainer) appContainer.classList.remove('arena-fullscreen-active');
          fullscreenBtn.textContent = '⛶';
        }
      });
    }

    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && appContainer) {
        appContainer.classList.remove('arena-fullscreen-active');
        if (fullscreenBtn) fullscreenBtn.textContent = '⛶';
      }
    });

    // Re-scan Wi-Fi button
    // Re-scan Wi-Fi button
    const refreshBtn = document.getElementById('btn-refresh-lobby');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => {
        window.soundEngine.playClick();
        refreshBtn.textContent = '🔄 Scanning...';
        if (socket && socket.connected) {
          socket.emit('lobby:refresh');
        } else {
          if (!p2pRemoteOpponent && peerInstance) {
            const { room } = getOrCreateArenaRoom();
            connectToPeerHost(`neoarc-${room}-h`);
          }
        }
        setTimeout(() => {
          refreshBtn.textContent = '🔄 Re-scan';
        }, 800);
      });
    }

    // Quick Match button
    const quickMatchBtn = document.getElementById('btn-quick-match');
    if (quickMatchBtn) {
      quickMatchBtn.addEventListener('click', () => {
        window.soundEngine.playClick();
        if (socket && socket.connected) {
          socket.emit('match:quick_match');
        } else if (p2pActiveConn && p2pRemoteOpponent) {
          triggerP2pChallenge();
        } else {
          startAiCombat();
        }
      });
    }

    // Wire up Join Room Code Modal buttons
    const btnChangeRoom = document.getElementById('btn-change-room');
    if (btnChangeRoom) btnChangeRoom.addEventListener('click', openJoinModal);

    const btnJoinPrompt = document.getElementById('btn-join-code-prompt');
    if (btnJoinPrompt) btnJoinPrompt.addEventListener('click', openJoinModal);

    const btnCloseJoin = document.getElementById('btn-close-join-room');
    if (btnCloseJoin) btnCloseJoin.addEventListener('click', closeJoinModal);

    const btnSubmitJoin = document.getElementById('btn-submit-join-room');
    if (btnSubmitJoin) {
      btnSubmitJoin.addEventListener('click', () => {
        const inp = document.getElementById('input-join-room-code');
        if (inp) handleJoinRoomCode(inp.value);
      });
    }

    const inputJoin = document.getElementById('input-join-room-code');
    if (inputJoin) {
      inputJoin.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleJoinRoomCode(inputJoin.value);
      });
    }
  });

  function openJoinModal() {
    window.soundEngine.playClick();
    const modal = document.getElementById('modal-join-room');
    if (modal) modal.classList.remove('hidden');
    const input = document.getElementById('input-join-room-code');
    if (input) {
      input.value = '';
      setTimeout(() => input.focus(), 100);
    }
  }

  function closeJoinModal() {
    const modal = document.getElementById('modal-join-room');
    if (modal) modal.classList.add('hidden');
  }

  function handleJoinRoomCode(code) {
    const cleanCode = (code || '').trim().toUpperCase();
    if (!cleanCode) return;
    closeJoinModal();
    sessionStorage.setItem('neo_tic_arena_room', cleanCode);
    try {
      const newUrl = window.location.pathname + '?room=' + cleanCode;
      window.history.replaceState({}, '', newUrl);
    } catch (e) {}
    currentArenaRoom = cleanCode;
    isArenaHost = false;

    showToast(`🔄 Switching to Arena Room [${cleanCode}]...`);
    if (peerInstance) {
      try { peerInstance.destroy(); } catch (e) {}
      peerInstance = null;
    }
    p2pActiveConn = null;
    p2pRemoteOpponent = null;

    if (socket && socket.connected) {
      socket.emit('room:join', { room: cleanCode });
    }

    loadNetworkInfo();
    initP2pArenaNetwork();
    updateAllRoomUI();
    renderP2pLobby();
  }

  // 5. Lobby List Updates
  let lastKnownOpponentsCount = 0;

  function renderLobby(players) {
    if (!players || !Array.isArray(players)) return;
    lastLobbyPlayers = players;

    // Merge P2P opponent if connected and not already present
    if (p2pRemoteOpponent && !players.some(p => p.id === p2pRemoteOpponent.id)) {
      players = [...players, p2pRemoteOpponent];
    }

    const listEl = document.getElementById('players-list');
    const countEl = document.getElementById('online-count');
    const quickBanner = document.getElementById('quick-match-banner');
    const quickText = document.getElementById('quick-match-text');

    if (countEl) countEl.textContent = `${players.length} ONLINE`;

    if (!currentUser) return;

    // Guaranteed single self index: exactly ONE row in the lobby represents 'This Device'
    let selfIndex = players.findIndex(p => p.id === currentUser.id);
    if (selfIndex === -1 && currentUser.username) {
      selfIndex = players.findIndex(p => p.username && p.username.toLowerCase() === currentUser.username.toLowerCase());
    }

    const otherPlayers = players.filter((p, idx) => idx !== selfIndex);
    const availableOpponents = otherPlayers.filter(p => p.status === 'available' || !p.status);

    // Detect new opponent joining lobby -> Play alert chime & show toast
    if (availableOpponents.length > lastKnownOpponentsCount && otherPlayers.length > 0) {
      const newestOpponent = availableOpponents[availableOpponents.length - 1];
      window.soundEngine.playChallengeAlert();
      showToast(
        `⚡ ${newestOpponent.username} is ONLINE and ready to play!`,
        '⚔️ PLAY NOW',
        () => {
          if (p2pActiveConn && p2pRemoteOpponent && newestOpponent.id === p2pRemoteOpponent.id) {
            triggerP2pChallenge();
          } else if (socket && socket.connected) {
            socket.emit('challenge:send', { targetUserId: newestOpponent.id });
          } else {
            triggerP2pChallenge();
          }
        }
      );
    }
    lastKnownOpponentsCount = availableOpponents.length;

    // Quick Match Hero Banner
    if (availableOpponents.length > 0 && quickBanner) {
      quickBanner.classList.remove('hidden');
      const opp = availableOpponents[0];
      if (quickText) {
        quickText.innerHTML = `<strong>${availableOpponents.length}</strong> Opponent(s) Available on Wi-Fi: <strong style="color:var(--neon-green);">${escapeHtml(opp.username)}</strong>`;
      }
    } else if (quickBanner) {
      quickBanner.classList.add('hidden');
    }

    if (!listEl) return;

    // Render Players List
    if (players.length <= 1) {
      const playableUrl = currentLanUrl || document.getElementById('wifi-lan-url')?.value || getInviteLink();
      listEl.innerHTML = `
        <div class="empty-state">
          <div style="font-size:28px;margin-bottom:8px;">📡</div>
          <strong style="color:#fff;font-size:15px;">Waiting for Warriors in Arena Room [ ${escapeHtml(currentArenaRoom)} ]...</strong><br><br>
          <span style="font-size:13px;color:var(--neon-cyan);">
            Share this room invite link or scan QR on another device:
            <br><strong id="lobby-empty-url" style="color:#fff;word-break:break-all;">${escapeHtml(playableUrl)}</strong>
          </span>
          <div style="margin-top:14px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button class="cyber-btn sm neon-green" id="btn-empty-copy-invite">
              📋 Copy Room Invite Link
            </button>
            <button class="cyber-btn sm neon-blue" onclick="document.getElementById('wifi-info-btn').click()">
              📶 View QR Code & LAN
            </button>
            <button id="btn-empty-join-code" class="cyber-btn sm neon-cyan">
              🔑 Join by Room Code
            </button>
          </div>
        </div>
      `;
      const btnEmptyJoin = document.getElementById('btn-empty-join-code');
      if (btnEmptyJoin) {
        btnEmptyJoin.addEventListener('click', openJoinModal);
      }
      const btnEmptyCopy = document.getElementById('btn-empty-copy-invite');
      if (btnEmptyCopy) {
        btnEmptyCopy.addEventListener('click', () => {
          copyTextToClipboard(getInviteLink(), '📋 Room invite link copied to clipboard!', btnEmptyCopy);
        });
      }
      return;
    }

    listEl.innerHTML = players.map((p, index) => {
      const isSelf = index === selfIndex;
      const isAvailable = p.status === 'available' || !p.status;
      const statusClass = `status-${p.status || 'available'}`;
      const statusLabel = isAvailable ? 'READY TO PLAY' : (p.status === 'in_battle' ? 'IN BATTLE' : 'IN CHALLENGE');
      
      const effectiveUserId = isSelf ? p.id : (p.id === currentUser.id ? `${p.id}_opp_${index}` : p.id);
      const isSameRoom = !isSelf && (p.room === currentArenaRoom || p.id === p2pRemoteOpponent?.id);

      let actionBtn = '';
      if (!isSelf) {
        if (isAvailable) {
          actionBtn = `<button class="cyber-btn sm neon-green btn-challenge btn-connect-play" data-user-id="${effectiveUserId}" data-username="${escapeHtml(p.username)}">⚔️ CONNECT & PLAY</button>`;
        } else {
          actionBtn = `<button class="cyber-btn sm" disabled style="opacity:0.4;cursor:not-allowed;">IN BATTLE</button>`;
        }
      } else {
        actionBtn = `<span class="badge-you">(YOU - ONLINE)</span>`;
      }

      const cardClasses = [
        'player-row-card',
        !isSelf && isAvailable ? 'ready-opponent-card ready-opponent-highlight' : '',
        isSameRoom ? 'same-room-highlight' : ''
      ].filter(Boolean).join(' ');

      return `
        <div class="${cardClasses}" data-is-opponent="${!isSelf && isAvailable ? 'true' : 'false'}" data-user-id="${effectiveUserId}" data-username="${escapeHtml(p.username)}" title="${!isSelf && isAvailable ? 'Click anywhere to challenge & play!' : ''}">
          <div class="player-row-meta">
            <span class="player-row-avatar">${AVATARS[p.avatar] || '🥷'}</span>
            <div>
              <div class="player-row-name">
                ${escapeHtml(p.username)} 
                ${isSelf ? '<span class="this-device-tag">(This Device)</span>' : ''}
                ${isSameRoom ? '<span class="room-match-tag" style="background:rgba(0,255,136,0.15);color:var(--neon-green);border:1px solid rgba(0,255,136,0.4);font-size:10px;padding:2px 7px;border-radius:4px;margin-left:6px;font-family:var(--font-hud);letter-spacing:0.5px;">ROOM MATCH</span>' : ''}
              </div>
              <div class="player-row-sub">
                <span>⭐ ${p.rating || 1000} PTS</span>
                <span>🏆 ${p.wins || 0}W</span>
                <span class="status-pill ${statusClass}">${statusLabel}</span>
              </div>
            </div>
          </div>
          <div>${actionBtn}</div>
        </div>
      `;
    }).join('');

    function executeChallenge(targetUserId, targetUsername, btn) {
      if (!targetUserId) return;
      window.soundEngine.playClick();

      if (btn) {
        btn.textContent = 'TRANSMITTING...';
        btn.disabled = true;
      }

      showToast(`📡 Transmitting battle challenge to ${targetUsername || 'opponent'}...`);

      if (socket && socket.connected) {
        socket.emit('challenge:send', { targetUserId });
        setTimeout(() => {
          if (btn && btn.textContent === 'TRANSMITTING...') {
            btn.textContent = '⚔️ CONNECT & PLAY';
            btn.disabled = false;
          }
        }, 6000);
      } else if (p2pActiveConn && p2pRemoteOpponent) {
        triggerP2pChallenge();
        setTimeout(() => {
          if (btn && btn.textContent === 'TRANSMITTING...') {
            btn.textContent = '⚔️ CONNECT & PLAY';
            btn.disabled = false;
          }
        }, 6000);
      } else {
        showToast('⚠️ Waiting for warrior on Wi-Fi. Scan the QR code with another phone!');
        if (btn) {
          btn.textContent = '⚔️ CONNECT & PLAY';
          btn.disabled = false;
        }
      }
    }

    // Attach challenge click handlers to entire opponent card
    listEl.querySelectorAll('.ready-opponent-card').forEach(card => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-challenge')) return;
        const targetUserId = card.dataset.userId;
        const targetUsername = card.dataset.username;
        const btn = card.querySelector('.btn-challenge');
        executeChallenge(targetUserId, targetUsername, btn);
      });
    });

    // Attach click handlers to challenge buttons
    listEl.querySelectorAll('.btn-challenge').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetUserId = btn.dataset.userId;
        const targetUsername = btn.dataset.username;
        executeChallenge(targetUserId, targetUsername, btn);
      });
    });
  }

  if (socket) {
    socket.on('lobby:update', (players) => {
      renderLobby(players);
    });

    socket.on('challenge:failed', ({ message }) => {
      showToast(`⚠️ ${message || 'Challenge failed.'}`);
      document.querySelectorAll('.btn-challenge').forEach(btn => {
        if (btn.textContent === 'TRANSMITTING...') {
          btn.textContent = '⚔️ CONNECT & PLAY';
          btn.disabled = false;
        }
      });
    });
  }

  // 6. Challenge Sent & Waiting Dialog (30s timeout)
  socket.on('challenge:sent', ({ challengeId, target, timeoutSeconds }) => {
    document.getElementById('waiting-target-name').textContent = target.username;
    showModal('waitingChallenge');

    let remaining = timeoutSeconds || 30;
    const timerText = document.getElementById('waiting-timer-text');
    timerText.textContent = `Expires in ${remaining}s`;

    clearInterval(outgoingChallengeTimer);
    outgoingChallengeTimer = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        clearInterval(outgoingChallengeTimer);
        hideModal('waitingChallenge');
      } else {
        timerText.textContent = `Expires in ${remaining}s`;
      }
    }, 1000);
  });

  document.getElementById('btn-cancel-challenge').addEventListener('click', () => {
    window.soundEngine.playClick();
    clearInterval(outgoingChallengeTimer);
    hideModal('waitingChallenge');
  });

  // 7. Incoming Challenge (30s dial)
  let currentIncomingChallengeId = null;

  socket.on('challenge:incoming', ({ challengeId, challenger, timeoutSeconds }) => {
    currentIncomingChallengeId = challengeId;
    window.soundEngine.playChallengeAlert();

    document.getElementById('invite-challenger-avatar').textContent = AVATARS[challenger.avatar] || '🥷';
    document.getElementById('invite-challenger-name').textContent = challenger.username;

    showModal('incomingChallenge');

    let timeLeft = timeoutSeconds || 30;
    const totalTime = timeLeft;
    const timerText = document.getElementById('invite-timer-text');
    const ring = document.getElementById('invite-timer-ring');
    const circumference = 2 * Math.PI * 42; // r=42 -> 263.89

    ring.style.strokeDasharray = circumference;
    ring.style.strokeDashoffset = 0;
    timerText.textContent = `${timeLeft}s`;

    clearInterval(incomingChallengeTimer);
    incomingChallengeTimer = setInterval(() => {
      timeLeft--;
      if (timeLeft <= 0) {
        clearInterval(incomingChallengeTimer);
        hideModal('incomingChallenge');
      } else {
        timerText.textContent = `${timeLeft}s`;
        const offset = circumference - (timeLeft / totalTime) * circumference;
        ring.style.strokeDashoffset = offset;
      }
    }, 1000);
  });

  document.getElementById('btn-accept-challenge').addEventListener('click', () => {
    window.soundEngine.playAccept();
    clearInterval(incomingChallengeTimer);
    hideModal('incomingChallenge');

    if (p2pPendingChallenge && p2pActiveConn) {
      p2pActiveConn.send({
        type: 'challenge:response',
        accepted: true
      });
      p2pActiveConn.send({
        type: 'match:start_duel'
      });
      showModal('connectionSuccess');
      setTimeout(() => {
        hideModal('connectionSuccess');
        startP2pDuel(false);
      }, 1600);
      p2pPendingChallenge = null;
      return;
    }

    if (currentIncomingChallengeId && socket && socket.connected) {
      socket.emit('challenge:respond', {
        challengeId: currentIncomingChallengeId,
        accepted: true
      });
    }
  });

  document.getElementById('btn-decline-challenge').addEventListener('click', () => {
    window.soundEngine.playClick();
    clearInterval(incomingChallengeTimer);
    hideModal('incomingChallenge');

    if (p2pPendingChallenge && p2pActiveConn) {
      p2pActiveConn.send({
        type: 'challenge:response',
        accepted: false
      });
      p2pPendingChallenge = null;
      return;
    }

    if (currentIncomingChallengeId && socket && socket.connected) {
      socket.emit('challenge:respond', {
        challengeId: currentIncomingChallengeId,
        accepted: false
      });
    }
  });

  socket.on('challenge:declined', ({ message }) => {
    clearInterval(outgoingChallengeTimer);
    hideModal('waitingChallenge');
    alert(message || 'Challenge declined.');
  });

  socket.on('challenge:timeout', ({ message }) => {
    clearInterval(incomingChallengeTimer);
    clearInterval(outgoingChallengeTimer);
    hideModal('incomingChallenge');
    hideModal('waitingChallenge');
  });

  // 8. Match Connected & Setup
  socket.on('match:connected', ({ matchId, message, p1, p2, hostId }) => {
    clearInterval(incomingChallengeTimer);
    clearInterval(outgoingChallengeTimer);
    hideModal('incomingChallenge');
    hideModal('waitingChallenge');

    window.soundEngine.playAccept();
    showModal('connectionSuccess');

    setTimeout(() => {
      hideModal('connectionSuccess');
      setupMatchArena(matchId, p1, p2, hostId);
    }, 1600);
  });

  function setupMatchArena(matchId, p1, p2, hostId, extraOptions = {}) {
    currentMatch = {
      ...(currentMatch || {}),
      isActive: true,
      matchId,
      p1,
      p2,
      hostId,
      currentRound: 1,
      scores: { [p1.id]: 0, [p2.id]: 0 },
      board: Array(9).fill(null),
      currentTurn: p1.id,
      ...extraOptions
    };
    window.currentMatch = currentMatch;

    // Render Left Player 1 HUD
    document.getElementById('hud-p1-avatar').textContent = AVATARS[p1.avatar] || '🥷';
    document.getElementById('hud-p1-name').textContent = p1.username;
    document.getElementById('hud-p1-role').textContent = p1.id === hostId ? 'HOST' : 'CHALLENGER';
    document.getElementById('hud-p1-score').textContent = '0';
    document.getElementById('hud-p1-symbol').textContent = p1.symbol || 'X';

    // Render Right Player 2 HUD
    document.getElementById('hud-p2-avatar').textContent = AVATARS[p2.avatar] || '🤖';
    document.getElementById('hud-p2-name').textContent = p2.username;
    document.getElementById('hud-p2-role').textContent = p2.id === hostId ? 'HOST' : 'CHALLENGER';
    document.getElementById('hud-p2-score').textContent = '0';
    document.getElementById('hud-p2-symbol').textContent = p2.symbol || 'O';

    // Scores in header
    document.getElementById('header-p1-score').textContent = '0';
    document.getElementById('header-p2-score').textContent = '0';

    // Reset Round Tracker
    document.getElementById('arena-round-badge').textContent = 'ROUND 1';
    resetRoundDots();

    // Clear board cells
    clearBoardCells();
    hideStrikeLine();

    // Show Arena Screen
    showScreen('arena');

    // Configure Bottom Dock
    const isHost = currentUser.id === hostId;
    const pickerDock = document.getElementById('dock-symbol-picker');
    const gameplayDock = document.getElementById('dock-gameplay');

    pickerDock.classList.remove('hidden');
    gameplayDock.classList.add('hidden');

    clearTimeout(hostAutoEngageTimer);

    if (isHost) {
      document.getElementById('picker-instruction-text').textContent = 'HOST: CHOOSE COMBAT SYMBOL & ENGAGE:';
      document.getElementById('host-symbol-buttons').style.display = 'flex';
      document.getElementById('btn-lock-symbol').style.display = 'inline-flex';

      // Auto-engage fallback (12s) so neither warrior is stuck if host delays clicking
      hostAutoEngageTimer = setTimeout(() => {
        const btnLock = document.getElementById('btn-lock-symbol');
        if (btnLock && btnLock.style.display !== 'none' && !pickerDock.classList.contains('hidden')) {
          console.log('[ARENA] Auto-engaging battlefield after symbol selection timeout...');
          btnLock.click();
        }
      }, 12000);
    } else {
      document.getElementById('picker-instruction-text').textContent = 'AWAITING HOST SYMBOL SELECTION & ENGAGEMENT...';
      document.getElementById('host-symbol-buttons').style.display = 'none';
      document.getElementById('btn-lock-symbol').style.display = 'none';
    }
  }

  // 9. Host Symbol Selection
  const symbolButtons = document.querySelectorAll('.symbol-btn');
  symbolButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      window.soundEngine.playClick();
      symbolButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      myChosenSymbol = btn.dataset.symbol;

      if (currentMatch) {
        if (currentMatch.isLocal) {
          currentMatch.p1.symbol = myChosenSymbol;
          currentMatch.p2.symbol = myChosenSymbol === 'X' ? 'O' : 'X';
          document.getElementById('hud-p1-symbol').textContent = currentMatch.p1.symbol;
          document.getElementById('hud-p2-symbol').textContent = currentMatch.p2.symbol;
          return;
        }
        if (currentMatch.isP2p) {
          currentMatch.p1.symbol = myChosenSymbol;
          currentMatch.p2.symbol = myChosenSymbol === 'X' ? 'O' : 'X';
          document.getElementById('hud-p1-symbol').textContent = currentMatch.p1.symbol;
          document.getElementById('hud-p2-symbol').textContent = currentMatch.p2.symbol;
          if (p2pActiveConn && p2pActiveConn.open) {
            p2pActiveConn.send({ type: 'symbol_chosen', p1Symbol: currentMatch.p1.symbol, p2Symbol: currentMatch.p2.symbol });
          }
          return;
        }
        if (socket && socket.connected) {
          socket.emit('match:choose_symbol', {
            matchId: currentMatch.matchId,
            chosenSymbol: myChosenSymbol
          });
        }
      }
    });
  });

  if (socket) {
    socket.on('match:symbols_assigned', ({ p1, p2, startingUserId }) => {
      clearTimeout(hostAutoEngageTimer);
      if (!currentMatch) return;
      currentMatch.p1 = p1;
      currentMatch.p2 = p2;
      currentMatch.currentTurn = startingUserId;

      document.getElementById('hud-p1-symbol').textContent = p1.symbol;
      document.getElementById('hud-p2-symbol').textContent = p2.symbol;
    });
  }

  document.getElementById('btn-lock-symbol').addEventListener('click', () => {
    window.soundEngine.playClick();
    clearTimeout(hostAutoEngageTimer);
    if (!currentMatch) return;
    if (currentMatch.isLocal) {
      startLocalCountdown(currentMatch.roundName || 'ROUND 1', () => {
        startLocalRound(1);
      });
      return;
    }
    if (currentMatch.isP2p) {
      if (p2pActiveConn && p2pActiveConn.open) {
        p2pActiveConn.send({
          type: 'start_countdown',
          p1Symbol: currentMatch.p1.symbol,
          p2Symbol: currentMatch.p2.symbol
        });
      }
      startLocalCountdown(currentMatch.roundName || 'ROUND 1', () => {
        startLocalRound(1);
      });
      return;
    }
    if (socket && socket.connected) {
      socket.emit('match:start_countdown', {
        matchId: currentMatch.matchId
      });
    }
  });

  // --- OFFLINE / STATIC MODES & TACTICAL AI ENGINE ---
  const WIN_COMBOS = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
  ];

  function checkWinnerLocal(board) {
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

  function getBestAiMove(board, aiSymbol, playerSymbol) {
    // 1. Check if AI can win immediately
    for (const combo of WIN_COMBOS) {
      const [a, b, c] = combo;
      if (board[a] === aiSymbol && board[b] === aiSymbol && board[c] === null) return c;
      if (board[a] === aiSymbol && board[c] === aiSymbol && board[b] === null) return b;
      if (board[b] === aiSymbol && board[c] === aiSymbol && board[a] === null) return a;
    }
    // 2. Check if player has immediate win and block it
    for (const combo of WIN_COMBOS) {
      const [a, b, c] = combo;
      if (board[a] === playerSymbol && board[b] === playerSymbol && board[c] === null) return c;
      if (board[a] === playerSymbol && board[c] === playerSymbol && board[b] === null) return b;
      if (board[b] === playerSymbol && board[c] === playerSymbol && board[a] === null) return a;
    }
    // 3. Take center cell if available
    if (board[4] === null) return 4;
    // 4. Take corners if available
    const corners = [0, 2, 6, 8].filter(idx => board[idx] === null);
    if (corners.length > 0) return corners[Math.floor(Math.random() * corners.length)];
    // 5. Take any remaining empty cell
    const empty = board.map((v, i) => v === null ? i : null).filter(v => v !== null);
    return empty[Math.floor(Math.random() * empty.length)];
  }

  function ensureUser() {
    if (!currentUser) {
      currentUser = {
        id: localStorage.getItem('neo_tic_user_id') || 'usr_' + Math.random().toString(36).substring(2, 8),
        username: localStorage.getItem('neo_tic_username') || 'Warrior',
        avatar: localStorage.getItem('neo_tic_avatar') || selectedAvatar,
        wins: parseInt(localStorage.getItem('neo_tic_wins') || '0', 10),
        losses: parseInt(localStorage.getItem('neo_tic_losses') || '0', 10),
        draws: parseInt(localStorage.getItem('neo_tic_draws') || '0', 10),
        rating: parseInt(localStorage.getItem('neo_tic_rating') || '1000', 10)
      };
      updateUserProfileUI();
    } else {
      window.currentUser = currentUser;
    }
  }

  function startAiCombat() {
    ensureUser();
    currentMatch = {
      isLocal: true,
      isAiMatch: true,
      matchId: 'ai_' + Date.now(),
      p1: { id: currentUser.id, username: currentUser.username, avatar: currentUser.avatar, symbol: 'X' },
      p2: { id: 'ai_bot', username: 'CYBER_CORE 🤖', avatar: 'mecha_core', symbol: 'O' },
      scores: { [currentUser.id]: 0, 'ai_bot': 0 },
      currentRound: 1,
      roundName: 'ROUND 1',
      clashesCount: 0,
      board: Array(9).fill(null),
      currentTurn: currentUser.id
    };

    setupMatchArena(currentMatch.matchId, currentMatch.p1, currentMatch.p2, currentUser.id);
    showToast('🤖 Battle vs Tactical Cyber AI initiated. Lock in your symbol to strike!');
  }

  function startPassAndPlay() {
    ensureUser();
    currentMatch = {
      isLocal: true,
      isPassAndPlay: true,
      matchId: 'passplay_' + Date.now(),
      p1: { id: currentUser.id, username: currentUser.username, avatar: currentUser.avatar, symbol: 'X' },
      p2: { id: 'guest_p2', username: 'Player 2 (Guest)', avatar: 'apex_hunter', symbol: 'O' },
      scores: { [currentUser.id]: 0, 'guest_p2': 0 },
      currentRound: 1,
      roundName: 'ROUND 1',
      clashesCount: 0,
      board: Array(9).fill(null),
      currentTurn: currentUser.id
    };

    setupMatchArena(currentMatch.matchId, currentMatch.p1, currentMatch.p2, currentUser.id);
    showToast('👥 Local Duel (Pass & Play) initiated. 2 players take turns on this device!');
  }

  function startLocalCountdown(roundName = 'ROUND 1', onComplete) {
    document.getElementById('countdown-round-name').textContent = `${roundName} COMMENCING`;
    showModal('countdown');

    let count = 5;
    const numEl = document.getElementById('countdown-num');
    numEl.textContent = count;
    window.soundEngine.playCountdownTick(count);

    clearInterval(countdownInterval);
    countdownInterval = setInterval(() => {
      count--;
      if (count <= 0) {
        clearInterval(countdownInterval);
        numEl.textContent = 'ENGAGE!';
        window.soundEngine.playGong();
        setTimeout(() => {
          hideModal('countdown');
          if (onComplete) onComplete();
        }, 700);
      } else {
        numEl.textContent = count;
        window.soundEngine.playCountdownTick(count);
      }
    }, 1000);
  }

  function startLocalRound(roundNum = 1, isClash = false) {
    hideModal('clash');
    hideStrikeLine();
    clearBoardCells();
    if (currentMatch) currentMatch.isRoundConcluding = false;

    currentMatch.currentRound = roundNum;
    currentMatch.roundName = roundNum === 1 ? 'ROUND 1' : (roundNum === 2 ? 'ROUND 2' : 'FINAL ROUND');
    currentMatch.board = Array(9).fill(null);

    // Switch Bottom Dock to Gameplay
    document.getElementById('dock-symbol-picker').classList.add('hidden');
    document.getElementById('dock-gameplay').classList.remove('hidden');

    // Update Round Headers
    document.getElementById('arena-round-badge').textContent = currentMatch.roundName + (isClash ? ' (REPLAY)' : '');
    updateRoundTrackerDots(roundNum);

    // Update HUD Scores
    document.getElementById('hud-p1-score').textContent = currentMatch.scores[currentMatch.p1.id] || 0;
    document.getElementById('hud-p2-score').textContent = currentMatch.scores[currentMatch.p2.id] || 0;
    document.getElementById('header-p1-score').textContent = currentMatch.scores[currentMatch.p1.id] || 0;
    document.getElementById('header-p2-score').textContent = currentMatch.scores[currentMatch.p2.id] || 0;

    // Starting turn: X strikes first
    const startingTurn = currentMatch.p1.symbol === 'X' ? currentMatch.p1.id : currentMatch.p2.id;
    currentMatch.currentTurn = startingTurn;
    updateTurnHUD(startingTurn);

    if (currentMatch.isAiMatch && startingTurn === 'ai_bot') {
      setTimeout(makeAiMove, 600);
    }
  }

  function applyLocalMoveVisual(index, symbol) {
    currentMatch.board[index] = symbol;
    const cell = document.getElementById(`cell-${index}`);
    if (cell) {
      cell.textContent = symbol;
      cell.classList.add('claimed', symbol === 'X' ? 'cell-x' : 'cell-o');

      const rect = cell.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const color = symbol === 'X' ? '#00f0ff' : '#ff0055';
      if (window.fxCanvas) {
        window.fxCanvas.emitBurst(cx, cy, color, 24);
      }

      if (symbol === 'X') {
        window.soundEngine.playMoveX();
      } else {
        window.soundEngine.playMoveO();
      }
    }
  }

  function handleLocalCellClick(index) {
    if (!currentMatch || currentMatch.isRoundConcluding || currentMatch.board[index] !== null) return;

    if (currentMatch.isAiMatch) {
      if (currentMatch.currentTurn !== currentUser.id) return;
      applyLocalMoveVisual(index, currentMatch.p1.symbol);

      const res = checkWinnerLocal(currentMatch.board);
      if (res) {
        handleLocalRoundEnd(res);
        return;
      }

      currentMatch.currentTurn = 'ai_bot';
      updateTurnHUD('ai_bot');
      setTimeout(makeAiMove, 550);
    } else if (currentMatch.isPassAndPlay) {
      const activeId = currentMatch.currentTurn;
      const isP1 = activeId === currentMatch.p1.id;
      const symbol = isP1 ? currentMatch.p1.symbol : currentMatch.p2.symbol;
      applyLocalMoveVisual(index, symbol);

      const res = checkWinnerLocal(currentMatch.board);
      if (res) {
        handleLocalRoundEnd(res);
        return;
      }

      const nextTurn = isP1 ? currentMatch.p2.id : currentMatch.p1.id;
      currentMatch.currentTurn = nextTurn;
      updateTurnHUD(nextTurn);
    }
  }

  function makeAiMove() {
    if (!currentMatch || !currentMatch.isAiMatch) return;
    const aiSymbol = currentMatch.p2.symbol;
    const playerSymbol = currentMatch.p1.symbol;
    const bestMove = getBestAiMove(currentMatch.board, aiSymbol, playerSymbol);

    if (bestMove !== null && bestMove !== undefined) {
      applyLocalMoveVisual(bestMove, aiSymbol);

      const res = checkWinnerLocal(currentMatch.board);
      if (res) {
        handleLocalRoundEnd(res);
        return;
      }

      currentMatch.currentTurn = currentUser.id;
      updateTurnHUD(currentUser.id);
    }
  }

  function handleLocalRoundEnd(res) {
    if (!currentMatch) return;
    currentMatch.isRoundConcluding = true;

    if (res.winnerSymbol) {
      const isP1 = currentMatch.p1.symbol === res.winnerSymbol;
      const winner = isP1 ? currentMatch.p1 : currentMatch.p2;
      currentMatch.scores[winner.id] = (currentMatch.scores[winner.id] || 0) + 1;

      if (res.combo) {
        res.combo.forEach(idx => {
          const c = document.getElementById(`cell-${idx}`);
          if (c) c.classList.add('winning-cell');
        });
        drawStrikeLine(res.combo);
      }
      if (window.soundEngine && typeof window.soundEngine.playRoundWin === 'function') {
        window.soundEngine.playRoundWin();
      }

      const dot = document.getElementById(`dot-round-${currentMatch.currentRound}`);
      if (dot) dot.classList.add(isP1 ? 'won-p1' : 'won-p2');

      document.getElementById('hud-p1-score').textContent = currentMatch.scores[currentMatch.p1.id] || 0;
      document.getElementById('hud-p2-score').textContent = currentMatch.scores[currentMatch.p2.id] || 0;
      document.getElementById('header-p1-score').textContent = currentMatch.scores[currentMatch.p1.id] || 0;
      document.getElementById('header-p2-score').textContent = currentMatch.scores[currentMatch.p2.id] || 0;

      document.getElementById('dock-turn-message').textContent = `ROUND WON BY ${winner.username.toUpperCase()}!`;
      document.getElementById('dock-turn-message').style.color = 'var(--neon-gold)';

      const p1Score = currentMatch.scores[currentMatch.p1.id] || 0;
      const p2Score = currentMatch.scores[currentMatch.p2.id] || 0;
      const tournamentOver = p1Score >= 2 || p2Score >= 2 || (currentMatch.currentRound >= 3 && p1Score !== p2Score);

      const subMsg = document.getElementById('dock-turn-sub');
      if (subMsg) {
        subMsg.textContent = tournamentOver ? '🏆 Tournament victory claimed! Finalizing arena stats...' : 'Round concluded! Preparing next battle round...';
        subMsg.style.color = 'var(--neon-cyan)';
      }

      if (tournamentOver) {
        const finalWinner = p1Score > p2Score ? currentMatch.p1 : currentMatch.p2;
        if (finalWinner.id === currentUser.id) {
          currentUser.wins = (currentUser.wins || 0) + 1;
          localStorage.setItem('neo_tic_wins', currentUser.wins);
        } else {
          currentUser.losses = (currentUser.losses || 0) + 1;
          localStorage.setItem('neo_tic_losses', currentUser.losses);
        }
        updateUserProfileUI();

        setTimeout(() => {
          document.getElementById('victory-winner-name').textContent = `${finalWinner.username.toUpperCase()} WINS!`;
          document.getElementById('victory-p1-name').textContent = currentMatch.p1.username;
          document.getElementById('victory-p2-name').textContent = currentMatch.p2.username;
          document.getElementById('victory-p1-score').textContent = p1Score;
          document.getElementById('victory-p2-score').textContent = p2Score;
          document.getElementById('victory-rounds-count').textContent = currentMatch.currentRound;
          document.getElementById('victory-clashes-count').textContent = currentMatch.clashesCount || 0;

          if (finalWinner.id === currentUser.id) {
            if (window.soundEngine && typeof window.soundEngine.playMatchVictory === 'function') {
              window.soundEngine.playMatchVictory();
            }
            if (window.fxCanvas) {
              if (typeof window.fxCanvas.emitVictoryConfetti === 'function') {
                window.fxCanvas.emitVictoryConfetti();
              } else if (typeof window.fxCanvas.celebrateVictory === 'function') {
                window.fxCanvas.celebrateVictory();
              }
            }
          }
          showModal('victory');
        }, 1100);
      } else {
        setTimeout(() => {
          startLocalRound(currentMatch.currentRound + 1);
        }, 2200);
      }
    } else if (res.isDraw) {
      currentMatch.clashesCount = (currentMatch.clashesCount || 0) + 1;
      if (window.soundEngine && typeof window.soundEngine.playClash === 'function') {
        window.soundEngine.playClash();
      }
      showModal('clash');
      document.getElementById('dock-turn-message').textContent = `⚡ CLASH DETECTED • REPLAYING ROUND ${currentMatch.currentRound} ⚡`;
      const subMsg = document.getElementById('dock-turn-sub');
      if (subMsg) {
        subMsg.textContent = 'High-voltage energy draw! Replaying round with zero penalty...';
      }
      setTimeout(() => {
        startLocalRound(currentMatch.currentRound, true);
      }, 2500);
    }
  }

  // --- SERVERLESS AUTO-DISCOVERY P2P WEBRTC (PEERJS) ---
  const PEER_CONFIG = {
    debug: 1,
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:global.stun.twilio.com:3478' }
      ]
    }
  };

  let p2pConnectRetryTimer = null;
  let p2pConnectAttempts = 0;
  let p2pPingInterval = null;

  function initP2pArenaNetwork() {
    if (peerInstance || typeof Peer === 'undefined' || isP2pConnecting) return;
    isP2pConnecting = true;

    const { room } = getOrCreateArenaRoom();
    const hostPeerId = `neoarc-${room}-h`;

    updateAllRoomUI();

    try {
      if (isArenaHost) {
        console.log('[P2P] Attempting registration as HOST:', hostPeerId);
        peerInstance = new Peer(hostPeerId, PEER_CONFIG);

        peerInstance.on('open', (id) => {
          isP2pConnecting = false;
          console.log('[P2P] Registered as room HOST with ID:', id);
          updateAllRoomUI();
        });

        peerInstance.on('connection', (conn) => {
          console.log('[P2P] Host received guest connection!');
          setupP2pConnection(conn, false);
        });

        peerInstance.on('error', (err) => {
          console.warn('[P2P] Peer error on host:', err.type, err);
          if (err.type === 'unavailable-id') {
            // Host ID already exists -> We become a GUEST!
            isArenaHost = false;
            try { peerInstance.destroy(); } catch (e) {}
            peerInstance = null;
            const guestPeerId = `neoarc-${room}-g-${Math.random().toString(36).substring(2, 6)}`;
            console.log('[P2P] Host ID occupied. Registering as GUEST:', guestPeerId);
            peerInstance = new Peer(guestPeerId, PEER_CONFIG);

            peerInstance.on('open', (gid) => {
              isP2pConnecting = false;
              console.log('[P2P] Registered as guest with ID:', gid);
              updateAllRoomUI();
              p2pConnectAttempts = 0;
              connectToPeerHost(hostPeerId);
            });

            peerInstance.on('connection', (conn) => {
              setupP2pConnection(conn, false);
            });

            peerInstance.on('error', (gerr) => {
              isP2pConnecting = false;
              console.warn('[P2P] Guest peer error:', gerr);
            });
          } else {
            isP2pConnecting = false;
          }
        });
      } else {
        // Invitee / Guest: Register directly as GUEST! No collision, immediate connect!
        const guestPeerId = `neoarc-${room}-g-${Math.random().toString(36).substring(2, 6)}`;
        console.log('[P2P] Registering directly as GUEST:', guestPeerId);
        peerInstance = new Peer(guestPeerId, PEER_CONFIG);

        peerInstance.on('open', (gid) => {
          isP2pConnecting = false;
          console.log('[P2P] Registered as GUEST with ID:', gid);
          updateAllRoomUI();
          p2pConnectAttempts = 0;
          connectToPeerHost(hostPeerId);
        });

        peerInstance.on('connection', (conn) => {
          setupP2pConnection(conn, false);
        });

        peerInstance.on('error', (err) => {
          isP2pConnecting = false;
          console.warn('[P2P] Guest peer error:', err.type, err);
        });
      }
    } catch (e) {
      isP2pConnecting = false;
      console.warn('[P2P] Peer initialization exception:', e);
    }
  }

  function connectToPeerHost(hostId) {
    if (!peerInstance || peerInstance.destroyed) return;
    if (p2pActiveConn && p2pActiveConn.open) return;

    p2pConnectAttempts++;
    console.log(`[P2P] Connecting to host (${p2pConnectAttempts}/10):`, hostId);
    try {
      const conn = peerInstance.connect(hostId, { reliable: true });
      setupP2pConnection(conn, true);
    } catch (e) {
      console.warn('[P2P] Connect exception:', e);
    }

    clearTimeout(p2pConnectRetryTimer);
    p2pConnectRetryTimer = setTimeout(() => {
      if ((!p2pActiveConn || !p2pActiveConn.open) && p2pConnectAttempts < 10) {
        connectToPeerHost(hostId);
      }
    }, 2500);
  }

  function setupP2pConnection(conn, isInitiator) {
    p2pActiveConn = conn;

    conn.on('open', () => {
      clearTimeout(p2pConnectRetryTimer);
      p2pConnectAttempts = 0;
      console.log('[P2P] WebRTC DataChannel OPEN! Handshaking...');
      ensureUser();
      conn.send({
        type: 'lobby:handshake',
        user: currentUser,
        isHost: !isInitiator
      });

      // Keepalive ping every 10s to prevent mobile Wi-Fi sleep
      clearInterval(p2pPingInterval);
      p2pPingInterval = setInterval(() => {
        if (conn && conn.open) {
          try { conn.send({ type: 'ping' }); } catch (e) {}
        }
      }, 10000);
    });

    conn.on('data', (data) => {
      handleP2pMessage(data, conn, isInitiator);
    });

    conn.on('close', () => {
      console.log('[P2P] Connection closed by remote peer.');
      clearInterval(p2pPingInterval);
      p2pActiveConn = null;
      p2pRemoteOpponent = null;
      updateAllRoomUI();
      renderP2pLobby();
      showToast('Opponent disconnected from arena.');
      if (screens.arena && screens.arena.classList.contains('active')) {
        showScreen('lobby');
      }
    });

    conn.on('error', (err) => {
      console.warn('[P2P] Connection error:', err);
    });
  }

  function handleP2pMessage(data, conn, isInitiator) {
    if (!data || !data.type) return;

    if (data.type === 'ping') {
      if (conn && conn.open) conn.send({ type: 'pong' });
      return;
    }
    if (data.type === 'pong') return;

    if (data.type === 'taunt') {
      showHologramTaunt(data.senderName, data.tauntText, false);
      return;
    }

    if (data.type === 'arcade:game_started_p2p') {
      const { matchId, gameType, room, config } = data;
      activeArcadeMatch = { matchId, gameType, room, config };
      hideModal('arcadeLauncher');
      let mySeatIndex = 0;
      if (config && Array.isArray(config.seats) && currentUser) {
        const found = config.seats.findIndex(s => s.userId === currentUser.id);
        if (found !== -1) mySeatIndex = found;
      }
      if (window.arcadeHub) window.arcadeHub.switchGame(gameType);
      setTimeout(() => {
        if (gameType === 'snakes' && window.snakesGame) {
          window.snakesGame.startWifiMatch(config, matchId, mySeatIndex);
        } else if (gameType === 'carrom' && window.carromGame) {
          window.carromGame.startWifiMatch(config, matchId, mySeatIndex);
        } else if (gameType === 'ludo' && window.ludoGame) {
          window.ludoGame.startWifiMatch(config, matchId, mySeatIndex);
        } else if (gameType === 'tictactoe') {
          showScreen('arena');
        }
      }, 150);
      showToast(`🎮 Wi-Fi Party Started! Playing as Seat ${mySeatIndex + 1}`);
      return;
    }

    if (data.type === 'arcade:game_action_p2p') {
      const { gameType, action, payload } = data;
      if (gameType === 'snakes' && window.snakesGame) {
        window.snakesGame.handleRemoteAction(action, payload);
      } else if (gameType === 'carrom' && window.carromGame) {
        window.carromGame.handleRemoteAction(action, payload);
      } else if (gameType === 'ludo' && window.ludoGame) {
        window.ludoGame.handleRemoteAction(action, payload);
      }
      return;
    }

    if (data.type === 'lobby:handshake') {
      p2pRemoteOpponent = data.user;
      p2pRemoteOpponent.status = 'available';
      if (p2pRemoteOpponent.id === currentUser.id) {
        p2pRemoteOpponent.id = p2pRemoteOpponent.id + '_peer';
        if (!p2pRemoteOpponent.username.includes('(Peer)')) {
          p2pRemoteOpponent.username += ' (Peer)';
        }
      }

      if (!isInitiator) {
        conn.send({
          type: 'lobby:handshake_reply',
          user: currentUser
        });
      }

      const feedbackEl = document.getElementById('p2p-connect-feedback');
      const connectBtn = document.getElementById('btn-connect-p2p');
      if (connectBtn) {
        connectBtn.textContent = 'CONNECTED! ✓';
        connectBtn.classList.add('neon-green');
        connectBtn.disabled = false;
      }
      if (feedbackEl) {
        feedbackEl.textContent = `✓ Connected to ${p2pRemoteOpponent.username}!`;
        feedbackEl.style.color = 'var(--neon-green)';
      }

      updateAllRoomUI();
      renderP2pLobby();
      window.soundEngine.playChallengeAlert();
      showToast(`⚡ ${p2pRemoteOpponent.username} entered Arena Room [${currentArenaRoom}]!`, '⚔️ PLAY NOW', () => {
        triggerP2pChallenge();
      });
    } else if (data.type === 'lobby:handshake_reply') {
      p2pRemoteOpponent = data.user;
      p2pRemoteOpponent.status = 'available';
      if (p2pRemoteOpponent.id === currentUser.id) {
        p2pRemoteOpponent.id = p2pRemoteOpponent.id + '_peer';
        if (!p2pRemoteOpponent.username.includes('(Peer)')) {
          p2pRemoteOpponent.username += ' (Peer)';
        }
      }

      const feedbackEl = document.getElementById('p2p-connect-feedback');
      const connectBtn = document.getElementById('btn-connect-p2p');
      if (connectBtn) {
        connectBtn.textContent = 'CONNECTED! ✓';
        connectBtn.classList.add('neon-green');
        connectBtn.disabled = false;
      }
      if (feedbackEl) {
        feedbackEl.textContent = `✓ Connected to ${p2pRemoteOpponent.username}!`;
        feedbackEl.style.color = 'var(--neon-green)';
      }

      updateAllRoomUI();
      renderP2pLobby();
      window.soundEngine.playChallengeAlert();
      showToast(`⚡ Connected to ${p2pRemoteOpponent.username}! Ready to duel.`);
    } else if (data.type === 'challenge:incoming') {
      p2pPendingChallenge = data;
      currentIncomingChallengeId = data.challengeId;
      window.soundEngine.playChallengeAlert();

      document.getElementById('invite-challenger-avatar').textContent = AVATARS[data.challenger.avatar] || '🥷';
      document.getElementById('invite-challenger-name').textContent = data.challenger.username;

      showModal('incomingChallenge');

      let timeLeft = data.timeoutSeconds || 30;
      const totalTime = timeLeft;
      const timerText = document.getElementById('invite-timer-text');
      const ring = document.getElementById('invite-timer-ring');
      const circumference = 2 * Math.PI * 42;

      ring.style.strokeDasharray = circumference;
      ring.style.strokeDashoffset = 0;
      timerText.textContent = `${timeLeft}s`;

      clearInterval(incomingChallengeTimer);
      incomingChallengeTimer = setInterval(() => {
        timeLeft--;
        if (timeLeft <= 0) {
          clearInterval(incomingChallengeTimer);
          hideModal('incomingChallenge');
        } else {
          timerText.textContent = `${timeLeft}s`;
          const offset = circumference - (timeLeft / totalTime) * circumference;
          ring.style.strokeDashoffset = offset;
        }
      }, 1000);
    } else if (data.type === 'challenge:response') {
      clearInterval(outgoingChallengeTimer);
      hideModal('waitingChallenge');

      if (data.accepted) {
        window.soundEngine.playAccept();
        showModal('connectionSuccess');
        setTimeout(() => {
          hideModal('connectionSuccess');
          startP2pDuel(true); // challenger is P1
        }, 1600);
      } else {
        showToast(`${p2pRemoteOpponent ? p2pRemoteOpponent.username : 'Opponent'} declined the duel.`);
      }
    } else if (data.type === 'match:start_duel') {
      hideModal('incomingChallenge');
      hideModal('waitingChallenge');
      window.soundEngine.playAccept();
      showModal('connectionSuccess');
      setTimeout(() => {
        hideModal('connectionSuccess');
        startP2pDuel(false); // receiver is P2
      }, 1600);
    } else if (data.type === 'symbol_chosen') {
      if (currentMatch) {
        currentMatch.p1.symbol = data.p1Symbol;
        currentMatch.p2.symbol = data.p2Symbol;
        document.getElementById('hud-p1-symbol').textContent = data.p1Symbol;
        document.getElementById('hud-p2-symbol').textContent = data.p2Symbol;
      }
    } else if (data.type === 'start_countdown') {
      if (data.p1Symbol && currentMatch) {
        currentMatch.p1.symbol = data.p1Symbol;
        currentMatch.p2.symbol = data.p2Symbol;
        document.getElementById('hud-p1-symbol').textContent = data.p1Symbol;
        document.getElementById('hud-p2-symbol').textContent = data.p2Symbol;
      }
      startLocalCountdown(data.roundName || 'ROUND 1', () => {
        startLocalRound(1);
      });
    } else if (data.type === 'move') {
      applyLocalMoveVisual(data.index, data.symbol);
      const res = checkWinnerLocal(currentMatch.board);
      if (res) {
        handleLocalRoundEnd(res);
      } else {
        currentMatch.currentTurn = currentUser.id;
        updateTurnHUD(currentUser.id);
      }
    } else if (data.type === 'rematch_request') {
      const btn = document.getElementById('btn-request-rematch');
      if (btn) {
        btn.textContent = '⚔️ OPPONENT WANTS REMATCH! (CLICK TO ACCEPT)';
        btn.classList.add('neon-green');
      }
    } else if (data.type === 'rematch_accepted') {
      hideModal('victory');
      startLocalRound(1, false);
      showToast('⚔️ Rematch Accepted! Round 1 starting...');
    }
  }

  function triggerP2pChallenge() {
    if (!p2pActiveConn || !p2pRemoteOpponent) {
      showToast('⚠️ No warrior connected yet. Share the QR code or link with a friend on Wi-Fi!');
      return;
    }

    document.getElementById('waiting-target-name').textContent = p2pRemoteOpponent.username;
    showModal('waitingChallenge');

    let remaining = 30;
    const timerText = document.getElementById('waiting-timer-text');
    timerText.textContent = `Expires in ${remaining}s`;

    clearInterval(outgoingChallengeTimer);
    outgoingChallengeTimer = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        clearInterval(outgoingChallengeTimer);
        hideModal('waitingChallenge');
      } else {
        timerText.textContent = `Expires in ${remaining}s`;
      }
    }, 1000);

    p2pActiveConn.send({
      type: 'challenge:incoming',
      challengeId: 'chal_' + Date.now(),
      challenger: currentUser,
      timeoutSeconds: 30
    });
  }

  function startP2pDuel(isP1) {
    const p1User = isP1 ? currentUser : p2pRemoteOpponent;
    const p2User = isP1 ? p2pRemoteOpponent : currentUser;

    const p1 = { id: p1User.id, username: p1User.username, avatar: p1User.avatar, symbol: 'X' };
    const p2 = { id: p2User.id, username: p2User.username, avatar: p2User.avatar, symbol: 'O' };

    currentMatch = {
      isP2p: true,
      isLocal: false,
      isAiMatch: false,
      matchId: 'p2p_' + Date.now(),
      p1,
      p2,
      scores: { [p1.id]: 0, [p2.id]: 0 },
      currentRound: 1,
      roundName: 'ROUND 1',
      board: Array(9).fill(null),
      currentTurn: p1.id,
      roundsPlayed: 0,
      clashesCount: 0
    };

    setupMatchArena(currentMatch.matchId, p1, p2, p1.id);
  }

  function renderP2pLobby() {
    if (!currentUser) return;
    if (socket && socket.connected) {
      if (p2pRemoteOpponent && lastLobbyPlayers) {
        const exists = lastLobbyPlayers.some(p => p.id === p2pRemoteOpponent.id);
        if (!exists) {
          renderLobby([...lastLobbyPlayers, p2pRemoteOpponent]);
        }
      }
      return;
    }
    if (p2pRemoteOpponent) {
      if (p2pRemoteOpponent.id === currentUser.id) {
        p2pRemoteOpponent.id = p2pRemoteOpponent.id + '_peer';
        if (!p2pRemoteOpponent.username.includes('(Peer)')) {
          p2pRemoteOpponent.username += ' (Peer)';
        }
      }
      renderLobby([currentUser, p2pRemoteOpponent]);
    } else {
      renderLobby([currentUser]);
    }
  }

  function openP2pModal() {
    ensureUser();
    initP2pArenaNetwork();
    updateAllRoomUI();
    showModal('p2pRoom');
  }

  function connectToP2pPeer(rawInput) {
    if (!rawInput) return;
    const cleanInput = rawInput.trim().toUpperCase();

    let targetRoom = cleanInput;
    if (targetRoom.startsWith('NEOARC-')) {
      const parts = targetRoom.split('-');
      if (parts.length >= 2) targetRoom = parts[1];
    }

    const hostPeerId = `neoarc-${targetRoom}-h`;
    const feedbackEl = document.getElementById('p2p-connect-feedback');
    const connectBtn = document.getElementById('btn-connect-p2p');

    if (connectBtn) {
      connectBtn.textContent = 'CONNECTING...';
      connectBtn.disabled = true;
    }
    if (feedbackEl) {
      feedbackEl.textContent = `Connecting to Room [${targetRoom}]...`;
      feedbackEl.style.color = 'var(--neon-cyan)';
    }

    currentArenaRoom = targetRoom;
    sessionStorage.setItem('neo_tic_arena_room', targetRoom);
    isArenaHost = false;
    try {
      const newUrl = window.location.pathname + '?room=' + targetRoom;
      window.history.replaceState({}, '', newUrl);
    } catch (e) {}

    updateAllRoomUI();

    if (peerInstance) {
      try { peerInstance.destroy(); } catch (e) {}
      peerInstance = null;
    }
    p2pActiveConn = null;
    p2pRemoteOpponent = null;

    if (socket && socket.connected) {
      socket.emit('room:join', { room: targetRoom });
    }

    const guestPeerId = `neoarc-${targetRoom}-g-${Math.random().toString(36).substring(2, 6)}`;
    peerInstance = new Peer(guestPeerId, PEER_CONFIG);

    peerInstance.on('open', (gid) => {
      console.log('[P2P] Registered as manual GUEST with ID:', gid);
      p2pConnectAttempts = 0;
      connectToPeerHost(hostPeerId);
    });

    peerInstance.on('connection', (conn) => {
      setupP2pConnection(conn, false);
    });

    peerInstance.on('error', (err) => {
      if (connectBtn) {
        connectBtn.textContent = '⚡ Connect';
        connectBtn.disabled = false;
      }
      if (feedbackEl) {
        feedbackEl.textContent = err.type === 'peer-unavailable'
          ? `Host not found in Room [${targetRoom}]. Make sure host is active!`
          : `Connection issue: ${err.type}`;
        feedbackEl.style.color = 'var(--neon-magenta)';
      }
      showToast(`⚠️ Could not connect to Room [${targetRoom}]`);
    });
  }

  function handleP2pCellClick(index) {
    if (currentMatch.currentTurn !== currentUser.id || currentMatch.board[index] !== null) return;
    const mySymbol = currentUser.id === currentMatch.p1.id ? currentMatch.p1.symbol : currentMatch.p2.symbol;
    applyLocalMoveVisual(index, mySymbol);

    if (p2pActiveConn && p2pActiveConn.open) {
      p2pActiveConn.send({ type: 'move', index, symbol: mySymbol });
    }

    const res = checkWinnerLocal(currentMatch.board);
    if (res) {
      handleLocalRoundEnd(res);
    } else {
      const oppId = currentUser.id === currentMatch.p1.id ? currentMatch.p2.id : currentMatch.p1.id;
      currentMatch.currentTurn = oppId;
      updateTurnHUD(oppId);
    }
  }

  // 10. 5-Second Countdown
  if (socket) {
    socket.on('match:countdown_start', ({ durationSeconds, roundName }) => {
      document.getElementById('countdown-round-name').textContent = `${roundName} COMMENCING`;
      showModal('countdown');

      let count = durationSeconds || 5;
      const numEl = document.getElementById('countdown-num');
      numEl.textContent = count;
      window.soundEngine.playCountdownTick(count);

      clearInterval(countdownInterval);
      countdownInterval = setInterval(() => {
        count--;
        if (count <= 0) {
          clearInterval(countdownInterval);
          numEl.textContent = 'ENGAGE!';
          window.soundEngine.playGong();
          setTimeout(() => {
            hideModal('countdown');
          }, 700);
        } else {
          numEl.textContent = count;
          window.soundEngine.playCountdownTick(count);
        }
      }, 1000);
    });

    // 11. Round Start
    socket.on('game:round_start', ({ matchId, currentRound, roundName, board, scores, currentTurn, p1, p2, isClashReplay }) => {
      hideModal('clash');
      hideStrikeLine();
      clearBoardCells();
      resetMoveTracker();

      currentMatch.currentRound = currentRound;
      currentMatch.roundName = roundName;
      currentMatch.board = board;
      currentMatch.scores = scores;
      currentMatch.currentTurn = currentTurn;
      currentMatch.p1 = p1;
      currentMatch.p2 = p2;

      // Switch Bottom Dock to Gameplay
      document.getElementById('dock-symbol-picker').classList.add('hidden');
      document.getElementById('dock-gameplay').classList.remove('hidden');

      // Update Round Headers
      document.getElementById('arena-round-badge').textContent = roundName;
      updateRoundTrackerDots(currentRound);

      // Update HUD Scores
      document.getElementById('hud-p1-score').textContent = scores[p1.id] || 0;
      document.getElementById('hud-p2-score').textContent = scores[p2.id] || 0;
      document.getElementById('header-p1-score').textContent = scores[p1.id] || 0;
      document.getElementById('header-p2-score').textContent = scores[p2.id] || 0;

      // Update Turn Indicators
      updateTurnHUD(currentTurn);
    });

    // In-Game Tactical Taunt Receiver
    socket.on('game:taunt_received', ({ senderId, senderName, taunt }) => {
      const isMe = senderId === currentUser?.id;
      showHologramTaunt(senderName, taunt, isMe);
    });
  }

  function updateTurnHUD(currentTurn) {
    if (!currentMatch || !currentUser) return;
    const p1Card = document.getElementById('hud-p1');
    const p2Card = document.getElementById('hud-p2');
    const p1TurnBadge = document.getElementById('hud-p1-turn-indicator');
    const p2TurnBadge = document.getElementById('hud-p2-turn-indicator');

    const isP1Turn = currentTurn === currentMatch.p1.id;
    const isP2Turn = currentTurn === currentMatch.p2.id;
    const isMyTurn = currentTurn === currentUser.id;

    p1Card.classList.toggle('active-turn', isP1Turn);
    p2Card.classList.toggle('active-turn', isP2Turn);

    p1TurnBadge.textContent = isP1Turn ? 'STRIKING' : 'WAITING';
    p2TurnBadge.textContent = isP2Turn ? 'STRIKING' : 'WAITING';

    const mySymbol = currentUser.id === currentMatch.p1.id ? currentMatch.p1.symbol : currentMatch.p2.symbol;
    document.getElementById('dock-my-symbol').textContent = mySymbol;
    document.getElementById('dock-my-symbol').className = `turn-symbol-preview ${mySymbol === 'X' ? 'symbol-x' : 'symbol-o'}`;

    const headline = document.getElementById('dock-turn-message');
    const sub = document.getElementById('dock-turn-sub');

    if (isMyTurn) {
      headline.textContent = '⚡ YOUR TURN - ENGAGE TARGET';
      headline.style.color = 'var(--neon-green)';
      sub.textContent = 'Click an available grid slot to strike.';
    } else {
      headline.textContent = currentMatch.isAiMatch ? '🤖 CYBER AI CALCULATING...' : '⏳ OPPONENT ENGAGING...';
      headline.style.color = '#94a3b8';
      sub.textContent = 'Analyzing incoming tactical maneuvers.';
    }
  }

  // 12. Grid Cell Click
  const gridCells = document.querySelectorAll('.grid-cell');
  gridCells.forEach(cell => {
    cell.addEventListener('click', (e) => {
      if (!currentMatch || !currentUser) return;

      const index = parseInt(cell.dataset.index, 10);
      if (cell.classList.contains('claimed')) return;

      triggerHaptic('tap');

      if (currentMatch.isLocal) {
        handleLocalCellClick(index);
        return;
      }

      if (currentMatch.isP2p) {
        handleP2pCellClick(index);
        return;
      }

      if (currentMatch.currentTurn !== currentUser.id) return;

      if (socket && socket.connected) {
        socket.emit('game:make_move', {
          matchId: currentMatch.matchId,
          index
        });
      }
    });
  });

  // 13. Move Executed
  socket.on('game:move_success', ({ index, symbol, board, nextTurn }) => {
    if (!currentMatch) return;
    currentMatch.board = board;
    const cell = document.getElementById(`cell-${index}`);
    if (cell) {
      cell.textContent = symbol;
      cell.classList.add('claimed', symbol === 'X' ? 'cell-x' : 'cell-o');

      // Add to esports live tracker
      addMoveToTracker(symbol, index, nextTurn);

      // Particle FX burst
      const rect = cell.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const color = symbol === 'X' ? '#00f0ff' : '#ff0055';
      if (window.fxCanvas) {
        window.fxCanvas.emitBurst(cx, cy, color, 24);
      }

      // Audio
      if (symbol === 'X') {
        window.soundEngine.playMoveX();
      } else {
        window.soundEngine.playMoveO();
      }
    }

    if (nextTurn) {
      currentMatch.currentTurn = nextTurn;
      updateTurnHUD(nextTurn);
      triggerHaptic(nextTurn === currentUser.id ? 'turn' : 'tap');
    }
  });

  // 14. Round Won
  socket.on('game:round_won', ({ roundNumber, roundName, winnerId, winnerName, winningCombo, scores }) => {
    if (!currentMatch) return;
    currentMatch.scores = scores;

    triggerHaptic(winnerId === currentUser.id ? 'win' : 'lose');

    // Highlight winning cells
    if (winningCombo) {
      winningCombo.forEach(idx => {
        const c = document.getElementById(`cell-${idx}`);
        if (c) c.classList.add('winning-cell');
      });
      drawStrikeLine(winningCombo);
    }

    // Play Victory Chord
    window.soundEngine.playRoundWin();

    // Mark round dot
    const dot = document.getElementById(`dot-round-${roundNumber}`);
    if (dot) {
      dot.classList.add(winnerId === currentMatch.p1.id ? 'won-p1' : 'won-p2');
    }

    // Update Scores
    document.getElementById('hud-p1-score').textContent = scores[currentMatch.p1.id] || 0;
    document.getElementById('hud-p2-score').textContent = scores[currentMatch.p2.id] || 0;
    document.getElementById('header-p1-score').textContent = scores[currentMatch.p1.id] || 0;
    document.getElementById('header-p2-score').textContent = scores[currentMatch.p2.id] || 0;

    // Flash status
    document.getElementById('dock-turn-message').textContent = `ROUND WON BY ${winnerName.toUpperCase()}!`;
    document.getElementById('dock-turn-message').style.color = 'var(--neon-gold)';
  });

  // 15. Clash / Draw Replay Banner
  socket.on('game:clash_replay', ({ roundNumber, roundName, message }) => {
    triggerHaptic('clash');
    window.soundEngine.playClash();
    showModal('clash');
  });

  // 16. Tournament Concluded
  socket.on('game:tournament_concluded', ({ winnerId, winnerName, scores, p1, p2, roundsPlayed, clashesCount, newAchievements }) => {
    triggerHaptic(winnerId === currentUser.id ? 'win' : 'lose');
    if (window.fxCanvas) {
      window.fxCanvas.emitVictoryConfetti();
    }
    window.soundEngine.playMatchVictory();

    document.getElementById('victory-winner-name').textContent = winnerId ? `${winnerName.toUpperCase()} VICTORIOUS!` : 'TACTICAL STALEMATE';
    document.getElementById('victory-congrats-sub').textContent = winnerId ? 'Superior combat tactics and strategic dominance demonstrated in the Arena.' : 'Both warriors fought to an honorable draw.';

    document.getElementById('victory-p1-name').textContent = p1.username;
    document.getElementById('victory-p2-name').textContent = p2.username;
    document.getElementById('victory-p1-score').textContent = scores[p1.id] || 0;
    document.getElementById('victory-p2-score').textContent = scores[p2.id] || 0;

    document.getElementById('victory-rounds-count').textContent = roundsPlayed;
    document.getElementById('victory-clashes-count').textContent = clashesCount || 0;

    // Render Unlocked Badges
    const badgeBox = document.getElementById('victory-achievements-box');
    const badgeList = document.getElementById('victory-badges-list');
    const myBadges = (currentUser.id === p1.id ? newAchievements.p1 : newAchievements.p2) || [];

    if (myBadges.length > 0) {
      badgeBox.classList.remove('hidden');
      badgeList.innerHTML = myBadges.map(b => `
        <span class="badge-chip">
          <span>${b.icon}</span>
          <span>${escapeHtml(b.title)}</span>
        </span>
      `).join('');
    } else {
      badgeBox.classList.add('hidden');
    }

    // Refresh user profile with updated stats
    if (currentUser.id === p1.id) currentUser = p1;
    if (currentUser.id === p2.id) currentUser = p2;
    updateUserProfileUI();
    loadLeaderboardAndHistory();

    // Reset rematch button state
    const rematchBtn = document.getElementById('btn-request-rematch');
    if (rematchBtn) {
      rematchBtn.textContent = '⚔️ REQUEST REMATCH';
      rematchBtn.classList.remove('neon-green');
    }

    showModal('victory');
  });

  // 17. Rematch & Exit Handlers
  document.getElementById('btn-request-rematch').addEventListener('click', () => {
    window.soundEngine.playClick();
    if (!currentMatch) return;

    if (currentMatch.isP2p) {
      const btn = document.getElementById('btn-request-rematch');
      if (btn.classList.contains('neon-green')) {
        btn.classList.remove('neon-green');
        btn.textContent = '⚔️ REQUEST REMATCH';
        if (p2pActiveConn && p2pActiveConn.open) {
          p2pActiveConn.send({ type: 'rematch_accepted' });
        }
        hideModal('victory');
        startLocalRound(1, false);
        showToast('⚔️ Rematch Accepted! Round 1 starting...');
      } else {
        btn.textContent = '⏳ WAITING FOR OPPONENT...';
        if (p2pActiveConn && p2pActiveConn.open) {
          p2pActiveConn.send({ type: 'rematch_request' });
        }
      }
      return;
    }

    if (socket && socket.connected) {
      socket.emit('game:rematch_request', { matchId: currentMatch.matchId });
      document.getElementById('btn-request-rematch').textContent = '⏳ WAITING FOR OPPONENT...';
    } else {
      hideModal('victory');
      startLocalRound(1, false);
    }
  });

  if (socket) {
    socket.on('game:rematch_requested_by_opponent', () => {
      const btn = document.getElementById('btn-request-rematch');
      if (btn) {
        btn.textContent = '⚔️ OPPONENT WANTS REMATCH! (CLICK TO ACCEPT)';
        btn.classList.add('neon-green');
      }
    });

    socket.on('game:rematch_agreed', ({ matchId, p1, p2, hostId }) => {
      hideModal('victory');
      setupMatchArena(matchId, p1, p2, hostId);
    });

    socket.on('game:player_disconnected', ({ message }) => {
      alert(message || 'Opponent disconnected from arena.');
      hideModal('victory');
      currentMatch = null;
      window.currentMatch = null;
      showScreen('lobby');
    });

    socket.on('game:player_exited', ({ userId }) => {
      if (currentUser && userId !== currentUser.id) {
        showToast('Opponent returned to lobby.');
        hideModal('victory');
        currentMatch = null;
        window.currentMatch = null;
        showScreen('lobby');
      }
    });
  }

  document.getElementById('btn-return-lobby').addEventListener('click', () => {
    window.soundEngine.playClick();
    const wasP2p = currentMatch && currentMatch.isP2p;
    if (currentMatch && !currentMatch.isLocal && !currentMatch.isP2p && socket && socket.connected) {
      socket.emit('game:exit_to_lobby', { matchId: currentMatch.matchId });
    }
    currentMatch = null;
    window.currentMatch = null;
    hideModal('victory');
    showScreen('lobby');
    if (wasP2p) {
      renderP2pLobby();
    }
  });

  document.getElementById('btn-leave-arena').addEventListener('click', () => {
    if (confirm('Leave current combat arena and return to lobby?')) {
      const wasP2p = currentMatch && currentMatch.isP2p;
      if (currentMatch && !currentMatch.isLocal && !currentMatch.isP2p && socket && socket.connected) {
        socket.emit('game:exit_to_lobby', { matchId: currentMatch.matchId });
      }
      currentMatch = null;
      window.currentMatch = null;
      showScreen('lobby');
      if (wasP2p) {
        renderP2pLobby();
      }
    }
  });

  document.getElementById('btn-surrender').addEventListener('click', () => {
    if (!currentMatch) return;
    if (confirm('Surrender this arena match to your opponent?')) {
      if (currentMatch.isLocal || currentMatch.isP2p) {
        if (currentMatch.isP2p && p2pActiveConn && p2pActiveConn.open) {
          p2pActiveConn.send({ type: 'resign' });
        }
        const oppSymbol = currentUser.id === currentMatch.p1.id ? currentMatch.p2.symbol : currentMatch.p1.symbol;
        handleLocalRoundEnd({ winnerSymbol: oppSymbol });
      } else if (socket && socket.connected) {
        socket.emit('game:resign', { matchId: currentMatch.matchId });
      }
    }
  });

  // Strike line drawing helper
  function drawStrikeLine(combo) {
    const svgLine = document.getElementById('strike-line');
    const coords = {
      0: { x: 16.6, y: 16.6 }, 1: { x: 50, y: 16.6 }, 2: { x: 83.3, y: 16.6 },
      3: { x: 16.6, y: 50 },   4: { x: 50, y: 50 },   5: { x: 83.3, y: 50 },
      6: { x: 16.6, y: 83.3 }, 7: { x: 50, y: 83.3 }, 8: { x: 83.3, y: 83.3 }
    };
    const start = coords[combo[0]];
    const end = coords[combo[2]];

    svgLine.setAttribute('x1', start.x);
    svgLine.setAttribute('y1', start.y);
    svgLine.setAttribute('x2', end.x);
    svgLine.setAttribute('y2', end.y);
    svgLine.classList.add('visible');
  }

  function hideStrikeLine() {
    const svgLine = document.getElementById('strike-line');
    if (svgLine) svgLine.classList.remove('visible');
  }

  function clearBoardCells() {
    gridCells.forEach(c => {
      c.textContent = '';
      c.className = 'grid-cell';
    });
  }

  function resetRoundDots() {
    ['1', '2', '3'].forEach(num => {
      const dot = document.getElementById(`dot-round-${num}`);
      if (dot) {
        dot.className = 'round-dot';
      }
    });
    const d1 = document.getElementById('dot-round-1');
    if (d1) d1.classList.add('active');
  }

  function updateRoundTrackerDots(roundNum) {
    ['1', '2', '3'].forEach((num, idx) => {
      const dot = document.getElementById(`dot-round-${num}`);
      if (dot) {
        if (idx + 1 === roundNum) {
          dot.classList.add('active');
        }
      }
    });
  }

  // Header Wi-Fi Info Modal
  document.getElementById('wifi-info-btn').addEventListener('click', () => {
    window.soundEngine.playClick();
    showModal('wifi');
    loadNetworkInfo();
  });

  document.getElementById('btn-close-wifi').addEventListener('click', () => {
    hideModal('wifi');
  });

  // Modal open in new tab
  const btnOpenModalWifi = document.getElementById('btn-modal-open-wifi');
  if (btnOpenModalWifi) {
    btnOpenModalWifi.addEventListener('click', () => {
      window.soundEngine.playClick();
      const url = document.getElementById('modal-wifi-url')?.value;
      if (url) window.open(url, '_blank');
    });
  }

  // Modal manual URL edit
  const modalWifiInput = document.getElementById('modal-wifi-url');
  if (modalWifiInput) {
    modalWifiInput.addEventListener('input', (e) => {
      const customUrl = e.target.value.trim();
      if (customUrl) {
        document.getElementById('wifi-lan-url').value = customUrl;
        renderQrToElement('modal-wifi-qr-target', customUrl, 210);
        renderQrToElement('wifi-qr-target', customUrl, 160);
      }
    });
  }

  // GitHub Pages banner to P2P button
  const btnWifiToP2p = document.getElementById('btn-wifi-to-p2p');
  if (btnWifiToP2p) {
    btnWifiToP2p.addEventListener('click', () => {
      window.soundEngine.playClick();
      hideModal('wifi');
      showModal('p2pRoom');
    });
  }

  // Copy Buttons
  function copyText(inputId, btnId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const btn = document.getElementById(btnId);
    copyTextToClipboard(input.value, '📋 Wi-Fi address copied to clipboard!', btn);
  }

  const btnCopyWifi = document.getElementById('btn-copy-wifi');
  if (btnCopyWifi) btnCopyWifi.addEventListener('click', () => copyText('wifi-lan-url', 'btn-copy-wifi'));
  const btnModalCopyWifi = document.getElementById('btn-modal-copy-wifi');
  if (btnModalCopyWifi) btnModalCopyWifi.addEventListener('click', () => copyText('modal-wifi-url', 'btn-modal-copy-wifi'));

  // Sound Toggle
  const soundBtn = document.getElementById('sound-toggle-btn');
  soundBtn.addEventListener('click', () => {
    const isMuted = window.soundEngine.toggleMute();
    soundBtn.textContent = isMuted ? '🔇' : '🔊';
  });

  // Tab switching in lobby side panel
  const tabBtns = document.querySelectorAll('.tab-btn');
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      window.soundEngine.playClick();
      tabBtns.forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(tc => tc.classList.remove('active'));
      btn.classList.add('active');
      const targetId = btn.dataset.tab;
      const targetContent = document.getElementById(targetId);
      if (targetContent) targetContent.classList.add('active');
    });
  });

  // Real-Time LAN Connectivity Diagnostic Ping Button
  const btnTestLan = document.getElementById('btn-test-lan-ping');
  const lanResultEl = document.getElementById('wifi-diag-result');
  if (btnTestLan) {
    btnTestLan.addEventListener('click', async () => {
      window.soundEngine.playClick();
      btnTestLan.textContent = '⏳ Testing...';
      if (lanResultEl) lanResultEl.textContent = 'Probing LAN server...';
      const t0 = performance.now();
      try {
        const res = await fetch(`/api/ping?_t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rtt = Math.round(performance.now() - t0);
        btnTestLan.textContent = '✓ Re-test';
        if (lanResultEl) {
          lanResultEl.innerHTML = `<span style="color:var(--neon-green);font-weight:800;">🟢 Reachable! (${rtt}ms LAN Ping)</span>`;
        }
        showToast(`⚡ LAN Ping: ${rtt}ms — Low latency connection confirmed!`);
      } catch (err) {
        btnTestLan.textContent = '⚠️ Re-test';
        if (lanResultEl) {
          lanResultEl.innerHTML = `<span style="color:var(--neon-magenta);font-weight:800;">🔴 Server unreachable. Check Firewall!</span>`;
        }
        showToast('⚠️ Could not reach LAN server. Check Wi-Fi or Windows Firewall.');
      }
    });
  }

  // Manual LAN IP / Hotspot Override Handler
  const btnApplyManualIp = document.getElementById('btn-apply-manual-ip');
  const btnResetManualIp = document.getElementById('btn-reset-manual-ip');
  const inputManualIp = document.getElementById('input-manual-ip');
  if (btnApplyManualIp && inputManualIp) {
    btnApplyManualIp.addEventListener('click', () => {
      window.soundEngine.playClick();
      const customIp = inputManualIp.value.trim();
      if (customIp) {
        manualLanIpOverride = customIp;
        localStorage.setItem('neo_tic_lan_ip_override', manualLanIpOverride);
        loadNetworkInfo();
        showToast(`✓ Custom IP Set: ${manualLanIpOverride}`);
      }
    });
  }
  if (btnResetManualIp && inputManualIp) {
    btnResetManualIp.addEventListener('click', () => {
      window.soundEngine.playClick();
      manualLanIpOverride = '';
      localStorage.removeItem('neo_tic_lan_ip_override');
      inputManualIp.value = '';
      loadNetworkInfo();
      showToast('✓ Auto-detect LAN IP restored');
    });
  }

  // Windows Firewall Command Copy Helper
  const btnCopyFw = document.getElementById('btn-copy-firewall-cmd');
  const fwCodeEl = document.getElementById('firewall-code-text');
  if (btnCopyFw && fwCodeEl) {
    btnCopyFw.addEventListener('click', () => {
      copyTextToClipboard(fwCodeEl.textContent, '📋 Firewall rule command copied to clipboard!', btnCopyFw);
    });
  }

  // Switch to P2P Online Room Button
  const btnWifiSwitchP2p = document.getElementById('btn-wifi-switch-p2p');
  if (btnWifiSwitchP2p) {
    btnWifiSwitchP2p.addEventListener('click', () => {
      window.soundEngine.playClick();
      hideModal('wifi');
      openP2pModal();
    });
  }

  // Tactical Cyber Taunts Click Handlers
  const tauntButtons = document.querySelectorAll('.taunt-btn');
  tauntButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const taunt = btn.dataset.taunt || btn.textContent;
      if (!currentMatch || !currentUser) return;
      window.soundEngine.playClick();
      showHologramTaunt(currentUser.username, taunt, true);

      if (currentMatch.isP2p && p2pActiveConn && p2pActiveConn.open) {
        try {
          p2pActiveConn.send({
            type: 'taunt',
            senderName: currentUser.username,
            tauntText: taunt
          });
        } catch (e) {}
      } else if (socket && socket.connected) {
        socket.emit('game:send_taunt', {
          matchId: currentMatch.matchId,
          tauntText: taunt
        });
      }
    });
  });

  // =========================================================================
  // WI-FI PARTY MULTIPLAYER & ARCADE LAUNCHER ENGINE
  // =========================================================================
  let currentPartyGame = 'snakes'; // 'snakes', 'carrom', 'ludo', 'tictactoe'
  let currentPartyMode = '2p';
  let activeArcadeMatch = null;

  const PARTY_GAME_CONFIGS = {
    snakes: {
      name: 'CyberGrid: Snakes & Ladders',
      modes: [
        { id: '2p', label: '2 Players (1v1)', count: 2 },
        { id: '3p', label: '3 Players', count: 3 },
        { id: '4p', label: '4 Players', count: 4 }
      ],
      seatRoles: [
        { name: 'Operator (Cyan)', color: '#00f0ff', badgeClass: 'color-cyan' },
        { name: 'Quantum (Pink)', color: '#ff0055', badgeClass: 'color-pink' },
        { name: 'Viper (Green)', color: '#00ff88', badgeClass: 'color-green' },
        { name: 'Apex (Gold)', color: '#ffb700', badgeClass: 'color-yellow' }
      ]
    },
    carrom: {
      name: 'Cyber Carrom Board',
      modes: [
        { id: '1v1', label: '2 Players (1v1 Duel)', count: 2, isTeams: false },
        { id: 'teams4', label: '4 Players (2v2 Teams: White vs Black)', count: 4, isTeams: true }
      ],
      seatRoles: [
        { name: 'Team White (Host)', color: '#ffffff', badgeClass: 'color-white' },
        { name: 'Team Black (Challenger)', color: '#94a3b8', badgeClass: 'color-black' },
        { name: 'Team White (Partner)', color: '#ffffff', badgeClass: 'color-white' },
        { name: 'Team Black (Partner)', color: '#94a3b8', badgeClass: 'color-black' }
      ]
    },
    ludo: {
      name: 'Cyber Ludo Royale',
      modes: [
        { id: '2p', label: '2 Players (Red vs Yellow)', count: 2 },
        { id: '3p', label: '3 Players (Red vs Green vs Yellow)', count: 3 },
        { id: '4p', label: '4 Players (All Quadrants)', count: 4 }
      ],
      seatRoles: [
        { name: 'Cyber Red (Host)', color: '#ff0055', badgeClass: 'color-pink' },
        { name: 'Quantum Green', color: '#00ff88', badgeClass: 'color-green' },
        { name: 'Solar Yellow', color: '#ffb700', badgeClass: 'color-yellow' },
        { name: 'Neon Blue', color: '#00f0ff', badgeClass: 'color-cyan' }
      ]
    },
    tictactoe: {
      name: 'Neo-Tic Tac Toe',
      modes: [
        { id: '2p', label: '2 Players (1v1 Best of 3)', count: 2 }
      ],
      seatRoles: [
        { name: 'Warrior X (Host)', color: '#00f0ff', badgeClass: 'color-cyan' },
        { name: 'Warrior O (Challenger)', color: '#ff0055', badgeClass: 'color-pink' }
      ]
    }
  };

  function openArcadeLauncherModal(defaultGame = 'snakes') {
    currentPartyGame = defaultGame;
    const gameCfg = PARTY_GAME_CONFIGS[currentPartyGame] || PARTY_GAME_CONFIGS.snakes;
    currentPartyMode = gameCfg.modes[0].id;

    // Update Room Code in modal
    const roomCodeEl = document.getElementById('party-modal-room-code');
    if (roomCodeEl) roomCodeEl.textContent = currentArenaRoom || '----';

    // Update Game Selection Tabs
    document.querySelectorAll('.party-game-card').forEach(card => {
      const g = card.getAttribute('data-game');
      card.classList.toggle('active', g === currentPartyGame);
    });

    renderPartyModes();
    renderPartySeats();
    showModal('arcadeLauncher');
    triggerHaptic('tap');
  }

  function selectPartyGame(gameKey) {
    if (!PARTY_GAME_CONFIGS[gameKey]) return;
    currentPartyGame = gameKey;
    const gameCfg = PARTY_GAME_CONFIGS[gameKey];
    currentPartyMode = gameCfg.modes[0].id;

    document.querySelectorAll('.party-game-card').forEach(card => {
      card.classList.toggle('active', card.getAttribute('data-game') === gameKey);
    });

    renderPartyModes();
    renderPartySeats();
    triggerHaptic('tap');
  }

  function renderPartyModes() {
    const wrap = document.getElementById('party-mode-buttons');
    if (!wrap) return;
    const gameCfg = PARTY_GAME_CONFIGS[currentPartyGame] || PARTY_GAME_CONFIGS.snakes;

    wrap.innerHTML = gameCfg.modes.map(m => `
      <button type="button" class="party-mode-pill ${m.id === currentPartyMode ? 'active' : ''}" data-mode="${m.id}">
        ${escapeHtml(m.label)}
      </button>
    `).join('');

    wrap.querySelectorAll('.party-mode-pill').forEach(btn => {
      btn.addEventListener('click', (e) => {
        currentPartyMode = e.currentTarget.getAttribute('data-mode');
        wrap.querySelectorAll('.party-mode-pill').forEach(b => b.classList.toggle('active', b === e.currentTarget));
        renderPartySeats();
        triggerHaptic('tap');
      });
    });
  }

  function renderPartySeats() {
    const grid = document.getElementById('party-seats-grid');
    if (!grid) return;
    const gameCfg = PARTY_GAME_CONFIGS[currentPartyGame] || PARTY_GAME_CONFIGS.snakes;
    const activeMode = gameCfg.modes.find(m => m.id === currentPartyMode) || gameCfg.modes[0];
    const seatCount = activeMode.count;

    // Available other players connected in this room
    const otherPlayers = (lastLobbyPlayers || []).filter(p => p.id !== currentUser?.id);
    if (p2pRemoteOpponent && !otherPlayers.some(p => p.id === p2pRemoteOpponent.id)) {
      otherPlayers.push(p2pRemoteOpponent);
    }

    let html = '';
    for (let i = 0; i < seatCount; i++) {
      let role = gameCfg.seatRoles[i] || { name: `Seat ${i + 1}`, color: '#00f0ff', badgeClass: 'color-cyan' };
      if (currentPartyGame === 'ludo' && seatCount === 2 && i === 1) {
        role = gameCfg.seatRoles[2]; // Red vs Yellow opposite corners
      }
      const isHost = (i === 0);

      if (isHost) {
        html += `
          <div class="party-seat-card host-seat">
            <div class="party-seat-header">
              <span class="party-seat-title">👑 SEAT 1 • HOST (YOU)</span>
              <span class="party-seat-badge ${role.badgeClass}">${role.name}</span>
            </div>
            <div class="party-seat-user">
              <span class="party-seat-avatar">${AVATARS[currentUser?.avatar] || '🥷'}</span>
              <span class="party-seat-name">${escapeHtml(currentUser?.username || 'Operator')}</span>
            </div>
          </div>
        `;
      } else {
        // Dropdown options: Other connected room players + Cyber Bot AI
        const suggestedUser = otherPlayers[i - 1]; // Auto-fill if connected player exists
        let optionsHtml = '';

        otherPlayers.forEach((p) => {
          const isSelected = (suggestedUser && suggestedUser.id === p.id);
          optionsHtml += `<option value="${p.id}" ${isSelected ? 'selected' : ''}>👤 ${escapeHtml(p.username)} (Wi-Fi Online)</option>`;
        });

        // Add Bot Options
        const botName = `🤖 Cyber Bot ${i}`;
        optionsHtml += `<option value="bot_${i}" ${!suggestedUser ? 'selected' : ''}>${botName} (Cyber AI)</option>`;

        html += `
          <div class="party-seat-card">
            <div class="party-seat-header">
              <span class="party-seat-title">SEAT ${i + 1} • WARRIOR</span>
              <span class="party-seat-badge ${role.badgeClass}">${role.name}</span>
            </div>
            <select id="party-seat-select-${i}" class="party-seat-select">
              ${optionsHtml}
            </select>
          </div>
        `;
      }
    }

    grid.innerHTML = html;
  }

  function launchPartyWifiMatch() {
    const gameCfg = PARTY_GAME_CONFIGS[currentPartyGame] || PARTY_GAME_CONFIGS.snakes;
    const activeMode = gameCfg.modes.find(m => m.id === currentPartyMode) || gameCfg.modes[0];
    const seatCount = activeMode.count;

    const otherPlayers = (lastLobbyPlayers || []).filter(p => p.id !== currentUser?.id);
    if (p2pRemoteOpponent && !otherPlayers.some(p => p.id === p2pRemoteOpponent.id)) {
      otherPlayers.push(p2pRemoteOpponent);
    }

    const seats = [];
    for (let i = 0; i < seatCount; i++) {
      if (i === 0) {
        seats.push({
          seatIndex: 0,
          userId: currentUser?.id || 'host',
          name: currentUser?.username || 'Operator',
          avatar: currentUser?.avatar || '🥷',
          isAi: false
        });
      } else {
        const select = document.getElementById(`party-seat-select-${i}`);
        const val = select ? select.value : `bot_${i}`;
        if (val && !val.startsWith('bot_')) {
          const player = otherPlayers.find(p => p.id === val);
          seats.push({
            seatIndex: i,
            userId: player ? player.id : null,
            name: player ? player.username : `Player ${i + 1}`,
            avatar: player ? player.avatar : '🥷',
            isAi: !player
          });
        } else {
          seats.push({
            seatIndex: i,
            userId: null,
            name: `Cyber Bot ${i}`,
            avatar: '🤖',
            isAi: true
          });
        }
      }
    }

    const config = {
      gameType: currentPartyGame,
      mode: currentPartyMode,
      isTeams: !!activeMode.isTeams,
      seats
    };

    console.log('[PARTY] Launching Wi-Fi match:', config);

    // Special handling for Neo-Tic Tac Toe
    if (currentPartyGame === 'tictactoe') {
      hideModal('arcadeLauncher');
      if (seats[1] && seats[1].isAi) {
        startAiCombat();
        return;
      }
      if (socket && socket.connected && seats[1] && seats[1].userId) {
        socket.emit('arcade:start_game', {
          gameType: 'tictactoe',
          room: currentArenaRoom,
          config
        });
        showToast(`⚔️ Starting Neo-Tic Tac Toe vs ${seats[1].name}...`);
        triggerHaptic('win');
        return;
      }
      if (p2pActiveConn && p2pActiveConn.open) {
        triggerP2pChallenge();
        return;
      }
      startPassAndPlay();
      return;
    }

    if (socket && socket.connected) {
      socket.emit('arcade:start_game', {
        gameType: currentPartyGame,
        room: currentArenaRoom,
        config
      });
    } else if (p2pActiveConn && p2pActiveConn.open) {
      const localMatchId = 'p2p_' + Date.now();
      activeArcadeMatch = { matchId: localMatchId, gameType: currentPartyGame, room: currentArenaRoom, config };
      try {
        p2pActiveConn.send({
          type: 'arcade:game_started_p2p',
          matchId: localMatchId,
          gameType: currentPartyGame,
          room: currentArenaRoom,
          config,
          hostUserId: currentUser?.id
        });
      } catch (err) {}
      if (window.arcadeHub) window.arcadeHub.switchGame(currentPartyGame);
      setTimeout(() => {
        if (currentPartyGame === 'snakes' && window.snakesGame) window.snakesGame.startWifiMatch(config, localMatchId, 0);
        else if (currentPartyGame === 'carrom' && window.carromGame) window.carromGame.startWifiMatch(config, localMatchId, 0);
        else if (currentPartyGame === 'ludo' && window.ludoGame) window.ludoGame.startWifiMatch(config, localMatchId, 0);
      }, 150);
    } else {
      // Offline standalone fallback -> start directly on this device with Seat 0
      const localMatchId = 'local_' + Date.now();
      activeArcadeMatch = { matchId: localMatchId, gameType: currentPartyGame, room: currentArenaRoom, config };
      if (window.arcadeHub) window.arcadeHub.switchGame(currentPartyGame);
      setTimeout(() => {
        if (currentPartyGame === 'snakes' && window.snakesGame) window.snakesGame.startWifiMatch(config, localMatchId, 0);
        else if (currentPartyGame === 'carrom' && window.carromGame) window.carromGame.startWifiMatch(config, localMatchId, 0);
        else if (currentPartyGame === 'ludo' && window.ludoGame) window.ludoGame.startWifiMatch(config, localMatchId, 0);
      }, 150);
    }

    hideModal('arcadeLauncher');
    showToast(`🚀 Launching ${gameCfg.name} on all devices...`);
    triggerHaptic('win');
  }

  window.showToast = showToast;

  window.exitArcadeWifiMatch = function () {
    if (activeArcadeMatch) {
      if (socket && socket.connected) {
        socket.emit('arcade:exit_game', { matchId: activeArcadeMatch.matchId });
      }
      activeArcadeMatch = null;
    }
  };

  // Global action broadcaster for all arcade games over Wi-Fi & P2P
  window.broadcastArcadeAction = function (gameType, action, payload) {
    const matchId = activeArcadeMatch ? activeArcadeMatch.matchId : 'local';
    if (socket && socket.connected) {
      socket.emit('arcade:game_action', {
        matchId,
        gameType,
        action,
        payload
      });
    }
    if (p2pActiveConn && p2pActiveConn.open) {
      try {
        p2pActiveConn.send({
          type: 'arcade:game_action_p2p',
          matchId,
          gameType,
          action,
          payload
        });
      } catch (err) {}
    }
  };

  // Wire Party Launcher Buttons
  const btnOpenParty = document.getElementById('btn-open-party-launcher');
  if (btnOpenParty) {
    btnOpenParty.addEventListener('click', () => {
      window.soundEngine.playClick();
      openArcadeLauncherModal('snakes');
    });
  }

  const btnBannerParty = document.getElementById('btn-banner-party-launcher');
  if (btnBannerParty) {
    btnBannerParty.addEventListener('click', () => {
      window.soundEngine.playClick();
      openArcadeLauncherModal('snakes');
    });
  }

  const btnCloseParty = document.getElementById('btn-close-party-launcher');
  if (btnCloseParty) {
    btnCloseParty.addEventListener('click', () => {
      hideModal('arcadeLauncher');
    });
  }

  const btnLaunchWifi = document.getElementById('btn-launch-wifi-match');
  if (btnLaunchWifi) {
    btnLaunchWifi.addEventListener('click', () => {
      launchPartyWifiMatch();
    });
  }

  // Game Selector Tabs in Party Modal
  document.querySelectorAll('.party-game-card').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const g = e.currentTarget.getAttribute('data-game');
      selectPartyGame(g);
    });
  });

  // Individual Game Screen Wi-Fi Party Triggers
  document.querySelectorAll('.btn-trigger-party-launcher').forEach(btn => {
    btn.addEventListener('click', (e) => {
      window.soundEngine.playClick();
      const g = e.currentTarget.getAttribute('data-game') || 'snakes';
      openArcadeLauncherModal(g);
    });
  });

  // Socket Arcade Synchronization Listeners
  if (socket) {
    socket.on('arcade:game_started', ({ matchId, gameType, room, config, hostUserId }) => {
      if (room && currentArenaRoom && room !== currentArenaRoom) return;

      console.log(`[ARCADE] Game started via Wi-Fi: ${gameType}, matchId: ${matchId}`);
      activeArcadeMatch = { matchId, gameType, room, config };

      hideModal('arcadeLauncher');

      let mySeatIndex = 0;
      if (config && Array.isArray(config.seats) && currentUser) {
        const found = config.seats.findIndex(s => s.userId === currentUser.id);
        if (found !== -1) mySeatIndex = found;
      }

      if (window.arcadeHub) {
        window.arcadeHub.switchGame(gameType);
      }

      setTimeout(() => {
        if (gameType === 'snakes' && window.snakesGame) {
          window.snakesGame.startWifiMatch(config, matchId, mySeatIndex);
        } else if (gameType === 'carrom' && window.carromGame) {
          window.carromGame.startWifiMatch(config, matchId, mySeatIndex);
        } else if (gameType === 'ludo' && window.ludoGame) {
          window.ludoGame.startWifiMatch(config, matchId, mySeatIndex);
        } else if (gameType === 'tictactoe') {
          showScreen('arena');
        }
      }, 150);

      const seatName = config.seats?.[mySeatIndex]?.name || 'Player';
      showToast(`🎮 Wi-Fi Party Started! Playing as Seat ${mySeatIndex + 1} (${seatName})`);
      if (window.soundEngine && typeof window.soundEngine.playGong === 'function') {
        window.soundEngine.playGong();
      }
    });

    socket.on('arcade:game_action_received', ({ matchId, gameType, action, payload, senderSocketId }) => {
      if (senderSocketId === socket.id) return;

      if (gameType === 'snakes' && window.snakesGame) {
        window.snakesGame.handleRemoteAction(action, payload);
      } else if (gameType === 'carrom' && window.carromGame) {
        window.carromGame.handleRemoteAction(action, payload);
      } else if (gameType === 'ludo' && window.ludoGame) {
        window.ludoGame.handleRemoteAction(action, payload);
      }
    });
  }

  // Native Mobile Audio Unlock on First Touch
  document.addEventListener('touchstart', () => {
    if (window.soundEngine && typeof window.soundEngine.init === 'function') {
      window.soundEngine.init();
    }
  }, { once: true });

  // Start Real-Time Esports Ping Monitor
  startPingMonitor();

})();
