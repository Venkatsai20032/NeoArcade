# 🎮 NEO-ARCADE 4-IN-1: Real-Time Wi-Fi Multiplayer Suite

[![Play Live](https://img.shields.io/badge/▶%20PLAY%20LIVE-GitHub%20Pages-00ff88?style=for-the-badge&logo=github)](https://venkatsai20032.github.io/NeoArcade/)
[![Node.js](https://img.shields.io/badge/Node.js-22.x%20LTS-00f0ff?style=for-the-badge&logo=node.js)](https://nodejs.org/)
[![Socket.io](https://img.shields.io/badge/Socket.io-v4.8-ff0055?style=for-the-badge&logo=socket.io)](https://socket.io/)
[![SQLite](https://img.shields.io/badge/SQLite-Built--in%20Sync-ffb700?style=for-the-badge&logo=sqlite)](https://nodejs.org/api/sqlite.html)
[![License: MIT](https://img.shields.io/badge/License-MIT-9d00ff?style=for-the-badge)](LICENSE)

An interactive **4-in-1 esports multiplayer cyber gaming arcade** featuring an **interactive 3D welcome portal**, **Same Wi-Fi LAN multiplayer** with 1-tap QR mobile join, **Serverless P2P WebRTC** for live browser play, **5 visual themes**, procedural Web Audio sound design, and automated AI bots.

---

## 🌐 Play Live Now

Access the live app directly in your browser (PC, Android, iOS — no install needed):

👉 **[https://venkatsai20032.github.io/NeoArcade/](https://venkatsai20032.github.io/NeoArcade/)**

> **On the live site:** Play **Solo vs Cyber AI**, **Pass & Play (Local)**, or connect with friends anywhere over **Serverless P2P Online Room** (share the 4-letter room link or QR code).  
> **On your local Wi-Fi:** Run `npm start` on your PC to enable full multi-device **Wi-Fi Party Mode** across phones and laptops with persistent SQLite leaderboards.

---

## ✨ Key Highlights

- **🌌 Interactive 3D Welcome Portal (`js/welcome3d.js`)**: Real-time 3D perspective starfield, hexagonal cyber warp tunnel, rotating wireframe polyhedra, pointer/touch parallax, interactive shockwaves, 3D tilting game preview cards, and warp-speed transition into the main arena.
- **🎮 Wi-Fi Party Match Launcher**: Select any of the 4 games, choose player counts (`2P`, `3P`, `4P`, or `2v2 Teams`), assign seats between connected Wi-Fi phones/PCs and Cyber AI bots, and launch all screens synchronously.
- **🎨 5 Switchable Cyber Themes**: `Cyber Neon`, `Matrix Terminal`, `Synthwave Sunset`, `Classic Arcade`, and `Crimson Stealth`.
- **📱 Full Mobile & Desktop Responsiveness**: Touch-optimized controls (`touch-action`), adjustable theater/fullscreen windows, and responsive layouts from compact `360px` phones to wide desktops.
- **🔇 Silent by Default**: Procedural Web Audio API synthesizer starts muted (`🔇`) with a 1-tap sound toggle in the top header.

---

## 🕹️ All 4 Production-Ready Games

| Game | Modes Supported | Highlights |
|---|---|---|
| **⚔️ Neo-Tic Tac Toe** | 2P Wi-Fi LAN • P2P WebRTC • VS Cyber AI • Pass & Play | Best-of-3 tournament rounds, clash draw-replay FX, holographic taunts, minimax Cyber AI, SQLite rankings |
| **🐍 CyberGrid: Snakes & Ladders** | 2P / 3P / 4P Wi-Fi Party • VS 1–3 Bots • Pass & Play | 10x10 glowing boustrophedon board, animated SVG quantum ladders & glitch snakes, exact-100 bounce-back, bonus roll on 6 |
| **🎱 Cyber Carrom Board** | 2P (1v1) • 4P (2v2 Teams) Wi-Fi • VS Bot • Pass & Play | Fixed 60 FPS 2D elastic physics across 60Hz/120Hz screens, laser aiming reticle, baseline slider, Queen cover & foul penalties |
| **🎲 Cyber Ludo Royale** | 2P / 3P / 4P Wi-Fi Party • VS 1–3 Bots • Pass & Play | 15x15 neon tactical board, safe star tiles, opponent capture bonuses, triple-6 rule, smart tactical AI bots |

---

## 🚀 Quick Start (Local & Same Wi-Fi Multi-Device Play)

### Prerequisites
- **Node.js 22 LTS** or newer installed.

### 1. Clone & Install
```bash
git clone https://github.com/Venkatsai20032/NeoArcade.git
cd NeoArcade
npm install
```

### 2. Start the Server
```bash
npm start
```
The terminal displays your local and same-Wi-Fi addresses:
```text
====================================================
🎮 NEO-ARCADE 4-IN-1 RUNNING AT:
   Local Machine:  http://localhost:3000
   Same Wi-Fi LAN: http://192.168.x.x:3000
====================================================
```

### 3. Join from Mobile Phones on the Same Wi-Fi
1. Open `http://localhost:3000` on your PC.
2. Scan the **Wi-Fi QR Code** displayed in the lobby with your smartphone camera (or open `http://<your-lan-ip>:3000/?room=<CODE>`).
3. Click **`🎮 WI-FI PARTY PLAY`**, pick a game & player mode, assign seats, and hit **`🚀 START THE GAME ON ALL WI-FI DEVICES ➔`**.

> **Windows Firewall Note:** If mobile devices cannot reach port `3000` over Wi-Fi, run PowerShell as **Administrator** once:
> ```powershell
> netsh advfirewall firewall add rule name="NeoArcade" dir=in action=allow protocol=TCP localport=3000
> ```

---

## 🐳 Docker Deployment

```bash
npm run docker:up
```
Access at `http://localhost:3000`. Stop with `npm run docker:down`.

---

## 🧪 Automated Testing

Run the full native Node.js test suite (`node:test`):

```bash
npm test
```

### Test Suites (`31 tests` across `4 suites`):
- **`test/api.test.js`**: `/api/network-info` LAN resolver & QR generation, `/api/leaderboard`, `/api/recent-matches`, and static asset delivery.
- **`test/arcade.test.js`**: Root ↔ `public/` SHA-256 parity, Snakes & Ladders exact-100 bounce & roll queueing, Carrom 2v2 teams / foul guard / Queen cover, Ludo capture & move queuing, `Welcome3DPortal` lifecycle, and multi-client Wi-Fi Party Socket.io sync.
- **`test/db.test.js`**: SQLite registration, rating updates, idempotent match recording, achievements, and leaderboards.
- **`test/sockets.test.js`**: Real-time Tic-Tac-Toe challenge negotiation, symbol selection, turn validation, surrender, rematch, and room cleanup.

---

## 🛠️ Tech Stack

- **Frontend**: HTML5, Modern CSS3 (`perspective`, CSS Grid, Glassmorphism, 5 Theme Tokens), ES2022+ JavaScript.
- **3D & FX Engines**: Custom Canvas 3D projection (`welcome3d.js`) + 2D particle/confetti system (`particles.js`).
- **Audio Engine**: Zero-asset procedural Web Audio synthesizer (`audio.js`).
- **Backend & Real-Time**: Node.js, Express, Socket.io 4.8, PeerJS WebRTC fallback, native `node:sqlite`.

---

## 📜 License

MIT License — Copyright (c) 2026 Venkatsai20032
