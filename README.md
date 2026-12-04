# 🐛 Bug Slicer Booth Game

A **100% offline** webcam hand-tracking arcade game built for live event booths. Players slice flying bugs in mid-air using their index fingertips (tracked locally with MediaPipe), while a connected tablet handles player check-in, live queue management, and a real-time Top 10 leaderboard over the local network (LAN).

## Features

- **100% Offline Execution**: Zero external CDN requests at runtime — MediaPipe WASM & model files are served locally from `public/mediapipe/`, icons are bundled SVGs (`lucide-react`), fonts use native system stacks, and all sound effects are synthesized via the Web Audio API.
- **2-Hand Webcam Tracking**: Tracks Landmark #8 (Index Finger Tip) for up to 2 hands with mirrored `object-cover` coordinate projection, GPU→CPU delegate fallback, camera constraint fallback, and velocity-gated tapered blade trails.
- **60fps HTML5 Canvas Game Engine**:
  - **🐛 Normal Bug**: `+10` pts (frequent spawn)
  - **🔥 Urgent Bug**: `+30` pts (smaller & faster, supports custom SVG icon)
  - **☕ Coffee Boost**: `2x` score multiplier for 5 seconds with live HUD timer
  - **🏖️ Annual Leave**: `-30` pts + screen-shake decoy (do not slice!)
  - **Combo System**: Slicing 3+ bugs within a `300ms` window awards bonus points (`COMBO x3!`).
  - **Reward Tiers**: `150+` Snack Reward 🍪, `300+` Grand Prize 🏆, auto-resets to `IDLE` after 8 seconds.
- **Single-Source Item & Theme Customization**:
  - Edit `src/config/items.ts` to change item emojis, custom SVG paths (`public/assets/items/`), badge background colors (`bgColor`), glow/ring colors, points, or legend labels across every screen at once.
  - Customize the booth **Background Color** (color picker + presets including Chroma Green/Blue) live from `/admin`.
- **Real-Time LAN Sync**: Node.js WebSocket server (`ws` on port `8080`) syncs queue, Top 10 leaderboard, and live calibration settings between the MacBook game screen (`/game`), check-in tablet (`/booth`), and staff admin panel (`/admin`), persisted separately to `server/settings.json` and `server/leaderboard.json`.
- **Standalone Fallback**: If the WebSocket server is unreachable (or the queue is empty), players can type their nickname directly on `/game` (or play as **Guest**) with local `localStorage` Top 10 persistence.

## Tech Stack

- **Frontend**: Vite 6, React 19, TypeScript, Tailwind CSS v4, React Router v7, Zustand (`persist`), Lucide Icons
- **Vision**: `@mediapipe/tasks-vision` (`HandLandmarker`, offline WASM + `hand_landmarker.task`)
- **Audio**: Web Audio API procedural synthesizer (`src/engine/SoundManager.ts`)
- **LAN Sync Server**: Node.js, `ws`, `tsx`, `concurrently`
- **Formatting**: Prettier + `prettier-plugin-tailwindcss`

## Getting Started

### Prerequisites

- Node.js `>= 20` (tested on Node `22`)
- Webcam (or press `M` for Mouse Fallback Mode)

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

| Route    | Station                  | Purpose                                                                                             |
| -------- | ------------------------ | --------------------------------------------------------------------------------------------------- |
| `/`      | **Launcher**             | Quick links to all stations + detected LAN URLs for tablet setup                                    |
| `/game`  | **Big Screen (MacBook)** | Fullscreen mirrored webcam, 60fps canvas game, inline player name input, Top 10 leaderboard overlay |
| `/booth` | **Tablet Check-In**      | Touch-friendly nickname registration form, live "Up Next" queue, Top 10 leaderboard                 |
| `/admin` | **Staff Admin Panel**    | Live calibration sliders, background color picker, queue controls, `FORCE_RESET`, CSV export        |

## Keyboard Shortcuts (`/game`)

| Key   | Action                                                                                        |
| ----- | --------------------------------------------------------------------------------------------- |
| `M`   | Toggle **Dev Mouse Fallback Mode** (test without a webcam)                                    |
| `D`   | Toggle **Calibration Debug HUD** (FPS, MediaPipe inference ms, WS status, hand velocity bars) |
| `L`   | Toggle **Top 10 Leaderboard** modal overlay (or click the top-right Trophy pill)              |
| `Esc` | Close the Leaderboard overlay                                                                 |

## Customizing Item SVGs & Colors

1. Place custom SVG files inside `public/assets/items/` (e.g. `public/assets/items/fire.svg`).
2. Update `ITEM_CONFIG` in `src/config/items.ts`:
   - `imageSrc`: Path to SVG under `public/` (falls back to `emoji` automatically if omitted or missing)
   - `bgColor`: Circular badge background behind the icon (hex, `rgba(...)`, or `"transparent"`)
   - `ringColor` / `glowColor` / `particleColors`: Visual accent colors

Every screen (`/`, `/game`, `/booth`) reads from `src/config/items.ts` automatically.

## Event Booth LAN Setup

1. Connect your **MacBook** and **Tablet** to the same local Wi-Fi network or personal hotspot (internet access is not required once `setup:mediapipe` has been run).
2. Run `npm run dev:all` on the MacBook.
3. Open **`http://localhost:5173/game`** fullscreen on the MacBook / external display.
   > **Note:** Always use `localhost` on the host MacBook — browsers block webcam access (`getUserMedia`) on non-HTTPS LAN IP addresses.
4. On the Tablet, open the LAN URL printed in the terminal (e.g. `http://<MACBOOK_LAN_IP>:5173/booth`).
5. On a staff device (or second tab), open `http://<MACBOOK_LAN_IP>:5173/admin` to tune `Slice Velocity Threshold`, `Game Duration` (30–45s), `Spawn Rate`, and `Background Color` live, or export the leaderboard to CSV.

## Scripts

| Command                        | Description                                                     |
| ------------------------------ | --------------------------------------------------------------- |
| `npm run dev`                  | Start Vite frontend only (standalone mode)                      |
| `npm run server`               | Start the LAN WebSocket server on port `8080`                   |
| `npm run dev:all`              | Start Vite (`--host`) and the WebSocket server together         |
| `npm run cf:dev`               | Run Cloudflare Worker + local D1 + Durable Object (`wrangler`)  |
| `npm run cf:db:create`         | Create the remote Cloudflare D1 database (`bug-slice-db`)       |
| `npm run cf:db:migrate:local`  | Apply D1 SQL migrations locally                                 |
| `npm run cf:db:migrate:remote` | Apply D1 SQL migrations to remote Cloudflare D1                 |
| `npm run cf:types`             | Regenerate `worker-configuration.d.ts` from `wrangler.jsonc`    |
| `npm run deploy`               | Build frontend + Worker and deploy to Cloudflare Workers        |
| `npm run setup:mediapipe`      | Copy WASM files and download `hand_landmarker.task` for offline |
| `npm run format`               | Format all files with Prettier + Tailwind CSS class sorting     |
| `npm run format:check`         | Check Prettier formatting across the codebase                   |
| `npm run build`                | Type-check (`tsc -b`) and build production bundle to `dist/`    |
| `npm run preview`              | Preview the production build locally                            |

## Deploy to Cloudflare Workers + D1

The app deploys to **Cloudflare Workers** using **Workers Static Assets** (for the React SPA + offline MediaPipe WASM/model), **Cloudflare D1** (for queue, Top 10 leaderboard, and calibration settings), and a **Durable Object** (`BoothRoom`) for real-time WebSocket sync across `/game`, `/booth`, and `/admin`.

### 1. Login to Cloudflare

```bash
npx wrangler login
```

### 2. Create the D1 Database

```bash
npm run cf:db:create
```

Copy the printed `database_id` into `wrangler.jsonc` (`d1_databases[0].database_id`).

### 3. Apply D1 Migrations

```bash
# Remote production D1
npm run cf:db:migrate:remote

# (Optional) Local D1 for testing with `npm run cf:dev`
npm run cf:db:migrate:local
```

### 4. Build & Deploy

```bash
npm run deploy
```

> **Note:** On Cloudflare (`https://*.workers.dev`), browsers treat the site as a secure context, so webcam hand-tracking works directly over HTTPS, and `useBoothSync` automatically connects to same-origin `wss://<your-domain>/ws`. When running locally with `npm run dev:all`, it automatically connects to `ws://<lan-ip>:8080`.

## Project Structure

```text
├── public/
│   ├── assets/items/          # Custom SVG icons for flying items
│   └── mediapipe/             # Offline MediaPipe WASM & hand_landmarker.task
├── scripts/
│   └── download-mediapipe.mjs # One-time offline asset setup script
├── server/
│   ├── ws-server.ts           # Port 8080 LAN WebSocket server
│   ├── settings.json          # Calibration & background settings backup
│   └── leaderboard.json       # Queue & leaderboard backup (gitignored)
└── src/
    ├── components/
    │   └── ItemIcon.tsx       # Shared SVG/emoji item icon component
    ├── config/
    │   └── items.ts           # Single source of truth for ITEM_CONFIG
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
