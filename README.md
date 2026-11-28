# 🐛 Bug Slicer Booth Game

A **100% offline** webcam hand-tracking arcade game built for live event booths. Players slice flying bugs in mid-air using their index fingertips (tracked locally with MediaPipe), while a connected tablet handles player check-in, live queue management, and a real-time Top 10 leaderboard over the local network (LAN).

## Features

- **100% Offline Execution**: Zero external CDN requests at runtime — MediaPipe WASM & model files are served locally from `public/mediapipe/`, icons are bundled SVGs (`lucide-react`), fonts use native system stacks, and all sound effects are synthesized via the Web Audio API.
- **2-Hand Webcam Tracking**: Tracks Landmark #8 (Index Finger Tip) for up to 2 hands with mirrored `object-cover` coordinate projection, GPU→CPU delegate fallback, and velocity-gated tapered blade trails.
- **60fps HTML5 Canvas Game Engine**:
  - **🐛 Normal Bug**: `+10` pts (frequent spawn)
  - **🔥 Urgent Bug**: `+30` pts (smaller & faster)
  - **☕ Coffee Boost**: `2x` score multiplier for 5 seconds with live HUD timer
  - **🏖️ Annual Leave**: `-30` pts + screen-shake decoy (do not slice!)
  - **Combo System**: Slicing 3+ bugs within a `300ms` window awards bonus points (`COMBO x3!`).
  - **Reward Tiers**: `150+` Snack Reward 🍪, `300+` Grand Prize 🏆, auto-resets to `IDLE` after 8 seconds.
- **Real-Time LAN Sync**: Node.js WebSocket server (`ws` on port `8080`) syncs queue, Top 10 leaderboard, and live calibration settings between the MacBook game screen (`/game`), check-in tablet (`/booth`), and staff admin panel (`/admin`), backed up to `server/leaderboard.json`.
- **Standalone Fallback**: If the WebSocket server is unreachable, `/game` runs seamlessly as **Guest** using local `localStorage` persistence.

## Tech Stack

- **Frontend**: Vite 6, React 19, TypeScript, Tailwind CSS v4, React Router v7, Zustand (`persist`), Lucide Icons
- **Vision**: `@mediapipe/tasks-vision` (`HandLandmarker`, offline WASM + `hand_landmarker.task`)
- **Audio**: Web Audio API procedural synthesizer (`src/engine/SoundManager.ts`)
- **LAN Sync Server**: Node.js, `ws`, `tsx`, `concurrently`

## Getting Started

### Prerequisites

- Node.js `>= 20` (tested on Node `22`)
- Webcam (or use `M` key for Mouse Fallback Mode)

### 1. Install Dependencies

```bash
npm install
```

### 2. Prepare Offline MediaPipe Assets

Copies the WASM runtime from `node_modules/@mediapipe/tasks-vision/wasm` into `public/mediapipe/wasm` and downloads `hand_landmarker.task` into `public/mediapipe/hand_landmarker.task` (only needed once while online):

```bash
npm run setup:mediapipe
```

### 3. Run the Booth (Vite + WebSocket Server)

```bash
npm run dev:all
```

This starts:

- **Vite dev server** with `--host` on port `5173` (accessible over LAN)
- **WebSocket sync server** on port `8080` (prints your MacBook's LAN IP URLs on startup)

## Routes & Stations

| Route    | Station                  | Purpose                                                                                   |
| -------- | ------------------------ | ----------------------------------------------------------------------------------------- |
| `/`      | **Launcher**             | Quick links to all stations + detected LAN URLs for tablet setup                          |
| `/game`  | **Big Screen (MacBook)** | Fullscreen mirrored webcam, 60fps canvas game, live player banner & HUD                   |
| `/booth` | **Tablet Check-In**      | Touch-friendly player registration form, live "Up Next" queue, Top 10 leaderboard         |
| `/admin` | **Staff Admin Panel**    | Live calibration sliders, queue controls, `FORCE_RESET`, leaderboard cleanup & CSV export |

## Keyboard Shortcuts (`/game`)

| Key | Action                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------ |
| `M` | Toggle **Dev Mouse Fallback Mode** (test without a webcam)                                             |
| `D` | Toggle **Calibration Debug HUD** (FPS, MediaPipe inference ms, WS status, live per-hand velocity bars) |

## Event Booth LAN Setup

1. Connect your **MacBook** and **Tablet** to the same local Wi-Fi network or personal hotspot (internet access is not required once `setup:mediapipe` has been run).
2. Run `npm run dev:all` on the MacBook.
3. Open `http://localhost:5173/game` fullscreen on the MacBook / external display.
4. On the Tablet, open the LAN URL printed in the terminal (e.g. `http://<MACBOOK_LAN_IP>:5173/booth`).
5. On a staff device (or second tab), open `http://<MACBOOK_LAN_IP>:5173/admin` to tune `Slice Velocity Threshold`, `Game Duration` (30–45s), and `Spawn Rate` live under venue lighting, or export the leaderboard to CSV.

## Scripts

| Command                   | Description                                                         |
| ------------------------- | ------------------------------------------------------------------- |
| `npm run dev`             | Start Vite frontend only (standalone mode)                          |
| `npm run server`          | Start the LAN WebSocket server on port `8080`                       |
| `npm run dev:all`         | Start Vite (`--host`) and the WebSocket server together             |
| `npm run setup:mediapipe` | Copy WASM files and download `hand_landmarker.task` for offline use |
| `npm run build`           | Type-check (`tsc -b`) and build production bundle to `dist/`        |
| `npm run preview`         | Preview the production build locally tion bundle to `dist/`         |
| `npm run preview`         | Preview the production build locally                                |

## Project Structure

```text
├── public/mediapipe/          # Offline MediaPipe WASM & hand_landmarker.task
├── scripts/
│   └── download-mediapipe.mjs # One-time offline asset setup script
├── server/
│   ├── ws-server.ts           # Port 8080 LAN WebSocket server
│   ├── settings.json          # Calibration settings backup
│   └── leaderboard.json       # Queue & leaderboard backup (gitignored)
└── src/
    ├── engine/
    │   ├── types.ts           # Game states, entities, and reward tiers
    │   ├── BladeTrail.ts      # Tapered blade trails, velocity gating, line-circle intersection
    │   ├── GameEngine.ts      # 60fps physics, wave spawner, combos, and canvas renderer
    │   └── SoundManager.ts    # Offline Web Audio API sound synthesizer
    ├── hooks/
    │   ├── useHandTracking.ts # Offline MediaPipe HandLandmarker + M-key mouse fallback
    │   └── useBoothSync.ts    # Auto-reconnecting WebSocket client hook
    ├── pages/
    │   ├── Launcher.tsx       # Route /
    │   ├── GameScreen.tsx     # Route /game
    │   ├── TabletBooth.tsx    # Route /booth
    │   └── AdminPanel.tsx     # Route /admin
    ├── store/
    │   └── useGameStore.ts    # Persisted Zustand store (high scores, mute, settings)
    └── types/
        └── booth.ts           # Shared WebSocket protocol & booth state types
```
