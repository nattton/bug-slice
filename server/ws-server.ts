import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  BoothState,
  ClientToServerMessage,
  LeaderboardEntry,
  QueuePlayer,
  ServerToClientMessage,
} from '../src/types/booth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.WS_PORT || 8080);
const HOST = '0.0.0.0';
const BACKUP_PATH = path.join(__dirname, 'leaderboard.json');
const MAX_LEADERBOARD_SIZE = 10;

function loadState(): BoothState {
  if (!existsSync(BACKUP_PATH)) {
    return {
      queue: [],
      leaderboard: [],
      updatedAt: Date.now(),
    };
  }

  try {
    const raw = readFileSync(BACKUP_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<BoothState>;
    return {
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
      leaderboard: Array.isArray(parsed.leaderboard)
        ? parsed.leaderboard.slice(0, MAX_LEADERBOARD_SIZE)
        : [],
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch (err) {
    console.warn('[ws-server] Could not parse leaderboard.json, starting fresh:', err);
    return {
      queue: [],
      leaderboard: [],
      updatedAt: Date.now(),
    };
  }
}

function saveState(state: BoothState): void {
  try {
    mkdirSync(path.dirname(BACKUP_PATH), { recursive: true });
    writeFileSync(BACKUP_PATH, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('[ws-server] Failed to write leaderboard.json:', err);
  }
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

const state: BoothState = loadState();
// Ensure backup file exists on disk immediately
saveState(state);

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

function commitAndBroadcast(): void {
  state.updatedAt = Date.now();
  saveState(state);
  broadcast({ type: 'STATE_SYNC', payload: state });
}

function handleMessage(ws: WebSocket, msg: ClientToServerMessage): void {
  switch (msg.type) {
    case 'STATE_SYNC': {
      send(ws, { type: 'STATE_SYNC', payload: state });
      return;
    }

    case 'QUEUE_ADD': {
      const nickname = msg.payload?.nickname?.trim().slice(0, 28);
      const department = msg.payload?.department?.trim().slice(0, 32) || 'General';
      if (!nickname) return;

      const player: QueuePlayer = {
        id: randomUUID(),
        nickname,
        department,
        joinedAt: Date.now(),
      };
      state.queue.push(player);
      console.log(`[ws-server] QUEUE_ADD: ${player.nickname} (${player.department})`);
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

      // Advance the queue if requested (default true when a queued player finishes)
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
    console.log(`[ws-server] Tablet Booth:  http://${ip}:5173/booth`);
  }
  console.log(`[ws-server] JSON backup:   ${BACKUP_PATH}`);
});
