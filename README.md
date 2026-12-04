# 🐛 Bug Slicer Booth Game

A **100% offline-asset** webcam hand-tracking arcade game built for live event booths and deployable directly to **Cloudflare Workers + D1 + Durable Objects**. Players slice flying bugs in mid-air using their index fingertips (tracked locally with MediaPipe), while a connected tablet handles player check-in, live queue management, and a real-time Top 10 leaderboard.

## Features

- **100% Offline Frontend Assets**: Zero external CDN requests at runtime — MediaPipe WASM & model files are served locally from `public/mediapipe/`, icons are bundled SVGs (`lucide-react`), fonts use native system stacks, and all sound effects are synthesized via the Web Audio API.
- **2-Hand Webcam Tracking**: Tracks Landmark #8 (Index Finger Tip) for up to 2 hands with mirrored `object-cover` coordinate projection, GPU→CPU delegate fallback, camera constraint fallback, and velocity-gated tapered blade trails.
- **60fps HTML5 Canvas Game Engine**:
  - **🐛 Normal Bug**: `+10` pts (frequent spawn)
  - **🔥 Urgent Bug**: `+30` pts (smaller & faster, supports custom SVG icon)
  - **☕ Coffee Boost**: `2x` score multiplier for 5 seconds with live HUD timer
  - **🏖️ Annual Leave**: `-30` pts + screen-shake decoy (do not slice!)
  - **Combo System**: Slicing 3+ bugs within a `300ms` window awards bonus points (`COMBO x3!`).
  - **Reward Tiers**: `150+` Snack Reward 🍪, `300+` Grand Prize 🏆, auto-resets to `IDLE` after 8 seconds.
- **Single-Source Item Customization**:
  - Edit `src/config/items.ts` to change item emojis, custom SVG paths (`public/assets/items/`), badge background colors (`bgColor`), glow/ring colors, points, or legend labels across every screen at once.
- **Unified Cloudflare Workers + D1 + Durable Object Backend**:
  - Runs on the **same port** in both development (`npm run dev` via `@cloudflare/vite-plugin` with full Vite HMR + local D1 + Durable Object) and production (`https://<domain>` + `wss://<domain>/ws`).
  - Persists queue, Top 10 leaderboard, and calibration settings in **Cloudflare D1**.
  - Broadcasts real-time updates across `/game`, `/booth`, and `/admin` via the `BoothRoom` Durable Object (WebSocket Hibernation API — supported on Cloudflare Workers Free Plan).
- **Standalone Fallback**: If the WebSocket is unreachable (or the queue is empty), players can type their nickname directly on `/game` (or play as **Guest**) with local `localStorage` Top 10 persistence.

## Tech Stack

- **Frontend**: Vite 6, React 19, TypeScript, Tailwind CSS v4, **TanStack Router**, **TanStack Query**, Zustand (`persist`), Lucide Icons
- **Vision**: `@mediapipe/tasks-vision` (`HandLandmarker`, local WASM + `hand_landmarker.task`)
- **Audio**: Web Audio API procedural synthesizer (`src/engine/SoundManager.ts`)
- **Backend & Database**: **Hono** on Cloudflare Workers (`@cloudflare/vite-plugin`), Cloudflare D1, Durable Objects (`BoothRoom`), Wrangler
- **Formatting**: Prettier + `prettier-plugin-tailwindcss`

## Getting Started

### Prerequisites

- Node.js `>= 22`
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

### 3. Apply Local D1 Schema & Run Dev Server

```bash
npm run db:migrate:local
npm run dev
```

`npm run dev` starts **Vite HMR + Cloudflare Worker + Durable Object + local D1** together on port `5173` (`http://localhost:5173` and `ws://localhost:5173/ws`), exposed on your LAN with `--host`.

## Routes & Stations

| Route    | Station                  | Purpose                                                                                             |
| -------- | ------------------------ | --------------------------------------------------------------------------------------------------- |
| `/`      | **Launcher**             | Quick links to all stations + LAN setup instructions                                                |
| `/game`  | **Big Screen (MacBook)** | Fullscreen mirrored webcam, 60fps canvas game, inline player name input, Top 10 leaderboard overlay |
| `/booth` | **Tablet Check-In**      | Touch-friendly nickname registration form, live "Up Next" queue, Top 10 leaderboard                 |
| `/admin` | **Staff Admin Panel**    | Live calibration sliders, queue controls, `FORCE_RESET`, leaderboard cleanup & CSV export           |

## Keyboard Shortcuts (`/game`)

| Key   | Action                                                                                   |
| ----- | ---------------------------------------------------------------------------------------- |
| `M`   | Toggle **Dev Mouse Fallback Mode** (test without a webcam)                               |
| `D`   | Toggle **Calibration Debug HUD** (FPS, MediaPipe inference ms, WS status, hand velocity) |
| `L`   | Toggle **Top 10 Leaderboard** modal overlay (or click the top-right Trophy pill)         |
| `Esc` | Close the Leaderboard overlay                                                            |

## Customizing Item SVGs & Colors

1. Place custom SVG files inside `public/assets/items/` (e.g. `public/assets/items/fire.svg`).
2. Update `ITEM_CONFIG` in `src/config/items.ts`:
   - `imageSrc`: Path to SVG under `public/` (falls back to `emoji` automatically if omitted or missing)
   - `bgColor`: Circular badge background behind the icon (hex, `rgba(...)`, or `"transparent"`)
   - `ringColor` / `glowColor` / `particleColors`: Visual accent colors

Every screen (`/`, `/game`, `/booth`) reads from `src/config/items.ts` automatically.

## Deploy to Cloudflare Workers + D1

### 1. Login to Cloudflare

```bash
npx wrangler login
```

### 2. Create the D1 Database

```bash
npm run db:create
```

Copy the printed `database_id` into `wrangler.jsonc` (`d1_databases[0].database_id`).

### 3. Apply Remote D1 Migrations

```bash
npm run db:migrate:remote
```

### 4. Build & Deploy

```bash
npm run deploy
```

> **Note:** On Cloudflare (`https://*.workers.dev`), browsers treat the site as a secure context, so webcam hand-tracking works directly over HTTPS, and WebSocket sync runs on same-origin `wss://<your-domain>/ws`.

## Scripts

| Command                     | Description                                                         |
| --------------------------- | ------------------------------------------------------------------- |
| `npm run dev`               | Start Vite HMR + Cloudflare Worker + local D1 + Durable Object      |
| `npm run build`             | Type-check (`tsc -b`) and build client + Worker bundle to `dist/`   |
| `npm run preview`           | Preview the production build locally                                |
| `npm run db:create`         | Create the remote Cloudflare D1 database (`bug-slice-db`)           |
| `npm run db:migrate:local`  | Apply D1 SQL migrations locally                                     |
| `npm run db:migrate:remote` | Apply D1 SQL migrations to remote Cloudflare D1                     |
| `npm run cf:types`          | Regenerate `worker-configuration.d.ts` from `wrangler.jsonc`        |
| `npm run deploy`            | Build and deploy to Cloudflare Workers                              |
| `npm run setup:mediapipe`   | Copy WASM files and download `hand_landmarker.task` for offline use |
| `npm run format`            | Format all files with Prettier + Tailwind CSS class sorting         |
| `npm run format:check`      | Check Prettier formatting across the codebase                       |

## Project Structure

```text
├── migrations/
│   └── 0001_init.sql          # Cloudflare D1 SQL schema (queue, leaderboard, settings)
├── public/
│   ├── assets/items/          # Custom SVG icons for flying items
│   └── mediapipe/             # Offline MediaPipe WASM & hand_landmarker.task
├── scripts/
│   └── download-mediapipe.mjs # One-time offline asset setup script
├── worker/
│   ├── index.ts               # Hono entrypoint (/ws, /api/*, static SPA fallback)
│   ├── env.ts                 # Cloudflare Worker Env bindings
│   ├── db/
│   │   └── boothRepository.ts # Cloudflare D1 SQL queries & settings sanitizer
│   ├── durable-objects/
│   │   └── BoothRoom.ts       # WebSocket Hibernation Durable Object
│   └── routes/
│       └── api.ts             # Hono REST API routes (/api/health, /api/state, ...)
├── wrangler.jsonc             # Cloudflare Workers, D1, Durable Object & Static Assets config
└── src/
    ├── router.tsx             # Type-safe TanStack Router route tree
    ├── lib/
    │   ├── api.ts             # Typed fetch helpers & TanStack Query keys
    │   └── queryClient.ts     # Shared TanStack QueryClient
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
    │   └── useBoothSync.ts    # Auto-reconnecting same-origin WebSocket client hook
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
