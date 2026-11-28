import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DEFAULT_GAME_SETTINGS,
  type BoothState,
  type ClientToServerMessage,
  type GameSettings,
  type LeaderboardEntry,
  type QueuePlayer,
  type ServerToClientMessage,
} from '../src/types/booth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.WS_PORT || 8080);
const HOST = '0.0.0.0';
const LEADERBOARD_PATH = path.join(__dirname, 'leaderboard.json');
const SETTINGS_PATH = path.join(__dirname, 'settings.json');
const MAX_LEADERBOARD_SIZE = 10;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeSettings(
  input?: Partial<GameSettings>,
  fallback: GameSettings = DEFAULT_GAME_SETTINGS,
): GameSettings {
  return {
    sliceVelocityThreshold:
      typeof input?.sliceVelocityThreshold === 'number' &&
      Number.isFinite(input.sliceVelocityThreshold)
        ? Math.round(clamp(input.sliceVelocityThreshold, 150, 1400))
        : fallback.sliceVelocityThreshold,
    gameDurationSec:
      typeof input?.gameDurationSec === 'number' &&
      Number.isFinite(input.gameDurationSec)
        ? Math.round(clamp(input.gameDurationSec, 30, 45))
        : fallback.gameDurationSec,
    spawnRateMultiplier:
      typeof input?.spawnRateMultiplier === 'number' &&
      Number.isFinite(input.spawnRateMultiplier)
        ? Math.round(clamp(input.spawnRateMultiplier, 0.5, 2.0) * 10) / 10
        : fallback.spawnRateMultiplier,
  };
}

function getLanAddresses(): string[] {
  const nets = networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function loadSettings(fallback?: Partial<GameSettings>): GameSettings {
  if (!existsSync(SETTINGS_PATH)) {
    return sanitizeSettings(fallback);
  }

  try {
    const raw = readFileSync(SETTINGS_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return sanitizeSettings(parsed);
  } catch (err) {
    console.warn(
      '[ws-server] Could not parse settings.json, using defaults:',
      err,
    );
    return sanitizeSettings(fallback);
  }
}

function loadState(): BoothState {
  const lanIps = getLanAddresses();
  let queue: QueuePlayer[] = [];
  let leaderboard: LeaderboardEntry[] = [];
  let legacySettings: Partial<GameSettings> | undefined;
  let updatedAt = Date.now();

  if (existsSync(LEADERBOARD_PATH)) {
    try {
      const raw = readFileSync(LEADERBOARD_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<BoothState>;
      queue = Array.isArray(parsed.queue) ? parsed.queue : [];
      leaderboard = Array.isArray(parsed.leaderboard)
        ? parsed.leaderboard.slice(0, MAX_LEADERBOARD_SIZE)
        : [];
      legacySettings = parsed.settings;
      if (typeof parsed.updatedAt === 'number') {
        updatedAt = parsed.updatedAt;
      }
    } catch (err) {
      console.warn(
        '[ws-server] Could not parse leaderboard.json, starting fresh:',
        err,
      );
    }
  }

  return {
    queue,
    leaderboard,
    settings: loadSettings(legacySettings),
    lanIps,
    updatedAt,
  };
}

function saveLeaderboard(state: BoothState): void {
  try {
    mkdirSync(path.dirname(LEADERBOARD_PATH), { recursive: true });
    const persisted = {
      queue: state.queue,
      leaderboard: state.leaderboard,
      updatedAt: state.updatedAt,
    };
    writeFileSync(LEADERBOARD_PATH, JSON.stringify(persisted, null, 2), 'utf-8');
  } catch (err) {
    console.error('[ws-server] Failed to write leaderboard.json:', err);
  }
}

function saveSettings(settings: GameSettings): void {
  try {
    mkdirSync(path.dirname(SETTINGS_PATH), { recursive: true });
    writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2), 'utf-8');
  } catch (err) {
    console.error('[ws-server] Failed to write settings.json:', err);
  }
}

const state: BoothState = loadState();
saveLeaderboard(state);
saveSettings(state.settings);

const wss = new WebSocketServer({ host: HOST, port: PORT });

function send(ws: WebSocket, message: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function broadcast(message: ServerToClientMessage): void {
  const serialized = JSON.stringify(message);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

function commitAndBroadcast(target: 'leaderboard' | 'settings' | 'both' = 'leaderboard'): void {
  state.lanIps = getLanAddresses();
  state.updatedAt = Date.now();
  if (target === 'leaderboard' || target === 'both') {
    saveLeaderboard(state);
  }
  if (target === 'settings' || target === 'both') {
    saveSettings(state.settings);
  }
  broadcast({ type: 'STATE_SYNC', payload: state });
}

function handleMessage(ws: WebSocket, msg: ClientToServerMessage): void {
  switch (msg.type) {
    case 'STATE_SYNC': {
      state.lanIps = getLanAddresses();
      send(ws, { type: 'STATE_SYNC', payload: state });
      return;
    }

    case 'QUEUE_ADD': {
      const nickname = msg.payload?.nickname?.trim().slice(0, 28);
      const department =
        msg.payload?.department?.trim().slice(0, 32) || 'General';
      if (!nickname) return;

      const player: QueuePlayer = {
        id: randomUUID(),
        nickname,
        department,
        joinedAt: Date.now(),
      };
      state.queue.push(player);
      console.log(
        `[ws-server] QUEUE_ADD: ${player.nickname} (${player.department})`,
      );
      commitAndBroadcast();
      return;
    }

    case 'QUEUE_REMOVE': {
      const targetId = msg.payload?.id;
      if (!targetId) return;
      const before = state.queue.length;
      state.queue = state.queue.filter((p) => p.id !== targetId);
      if (state.queue.length !== before) {
        console.log(`[ws-server] QUEUE_REMOVE: ${targetId}`);
        commitAndBroadcast();
      }
      return;
    }

    case 'QUEUE_NEXT': {
      if (state.queue.length > 0) {
        const removed = state.queue.shift();
        console.log(`[ws-server] QUEUE_NEXT: advanced past ${removed?.nickname}`);
        commitAndBroadcast();
      }
      return;
    }

    case 'SCORE_SUBMIT': {
      const p = msg.payload;
      if (!p || typeof p.score !== 'number') return;

      const nickname = p.nickname?.trim().slice(0, 28) || 'Guest';
      const department = p.department?.trim().slice(0, 32) || 'Walk-in';

      const entry: LeaderboardEntry = {
        id: randomUUID(),
        nickname,
        department,
        score: Math.max(0, Math.round(p.score)),
        bugsSliced: Math.max(0, Math.round(p.bugsSliced ?? 0)),
        maxCombo: Math.max(0, Math.round(p.maxCombo ?? 0)),
        tier: p.tier || 'Nice Try!',
        timestamp: Date.now(),
      };

      state.leaderboard = [...state.leaderboard, entry]
        .sort((a, b) => b.score - a.score || a.timestamp - b.timestamp)
        .slice(0, MAX_LEADERBOARD_SIZE);

      if (p.advanceQueue !== false && state.queue.length > 0) {
        if (p.playerId) {
          const idx = state.queue.findIndex((q) => q.id === p.playerId);
          if (idx !== -1) {
            state.queue.splice(idx, 1);
          }
        } else {
          state.queue.shift();
        }
      }

      console.log(
        `[ws-server] SCORE_SUBMIT: ${entry.nickname} (${entry.department}) -> ${entry.score} pts`,
      );
      commitAndBroadcast();
      return;
    }

    case 'LEADERBOARD_DELETE': {
      const targetId = msg.payload?.id;
      if (!targetId) return;
      const before = state.leaderboard.length;
      state.leaderboard = state.leaderboard.filter((e) => e.id !== targetId);
      if (state.leaderboard.length !== before) {
        console.log(`[ws-server] LEADERBOARD_DELETE: ${targetId}`);
        commitAndBroadcast();
      }
      return;
    }

    case 'LEADERBOARD_CLEAR': {
      state.leaderboard = [];
      console.log('[ws-server] LEADERBOARD_CLEAR');
      commitAndBroadcast();
      return;
    }

    case 'SETTINGS_UPDATE': {
      state.settings = sanitizeSettings(msg.payload, state.settings);
      console.log('[ws-server] SETTINGS_UPDATE:', state.settings);
      commitAndBroadcast('settings');
      return;
    }

    case 'FORCE_RESET': {
      if (msg.payload?.clearQueue) {
        state.queue = [];
      }
      if (msg.payload?.clearLeaderboard) {
        state.leaderboard = [];
      }
      console.log('[ws-server] FORCE_RESET triggered');
      broadcast({ type: 'FORCE_RESET', payload: { timestamp: Date.now() } });
      commitAndBroadcast();
      return;
    }
  }
}

wss.on('connection', (ws) => {
  state.lanIps = getLanAddresses();
  send(ws, { type: 'STATE_SYNC', payload: state });

  ws.on('message', (raw) => {
    try {
      const parsed = JSON.parse(raw.toString()) as ClientToServerMessage;
      if (parsed && typeof parsed.type === 'string') {
        handleMessage(ws, parsed);
      }
    } catch {
      // Ignore malformed JSON frames
    }
  });
});

wss.on('listening', () => {
  console.log(`[ws-server] Listening on ws://localhost:${PORT}`);
  const lanIps = getLanAddresses();
  for (const ip of lanIps) {
    console.log(`[ws-server] LAN WebSocket: ws://${ip}:${PORT}`);
    console.log(`[ws-server] Launcher:      http://${ip}:5173/`);
    console.log(`[ws-server] Tablet Booth:  http://${ip}:5173/booth`);
    console.log(`[ws-server] Staff Admin:   http://${ip}:5173/admin`);
  }
  console.log(`[ws-server] Leaderboard:   ${LEADERBOARD_PATH}`);
  console.log(`[ws-server] Settings:      ${SETTINGS_PATH}`);
});
