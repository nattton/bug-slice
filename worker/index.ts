import { DurableObject } from "cloudflare:workers";
import {
  DEFAULT_GAME_SETTINGS,
  type BoothState,
  type ClientToServerMessage,
  type GameSettings,
  type LeaderboardEntry,
  type QueuePlayer,
  type ServerToClientMessage,
} from "../src/types/booth";

export interface Env {
  DB: D1Database;
  BOOTH_ROOM: DurableObjectNamespace<BoothRoom>;
  ASSETS: Fetcher;
}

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
      typeof input?.sliceVelocityThreshold === "number" &&
      Number.isFinite(input.sliceVelocityThreshold)
        ? Math.round(clamp(input.sliceVelocityThreshold, 150, 1400))
        : fallback.sliceVelocityThreshold,
    gameDurationSec:
      typeof input?.gameDurationSec === "number" &&
      Number.isFinite(input.gameDurationSec)
        ? Math.round(clamp(input.gameDurationSec, 30, 45))
        : fallback.gameDurationSec,
    spawnRateMultiplier:
      typeof input?.spawnRateMultiplier === "number" &&
      Number.isFinite(input.spawnRateMultiplier)
        ? Math.round(clamp(input.spawnRateMultiplier, 0.5, 2.0) * 10) / 10
        : fallback.spawnRateMultiplier,
  };
}

interface QueueRow {
  id: string;
  nickname: string;
  joined_at: number;
}

interface LeaderboardRow {
  id: string;
  nickname: string;
  score: number;
  bugs_sliced: number;
  max_combo: number;
  tier: string;
  timestamp: number;
}

interface SettingsRow {
  slice_velocity_threshold: number;
  game_duration_sec: number;
  spawn_rate_multiplier: number;
  updated_at: number;
}

async function readBoothState(db: D1Database): Promise<BoothState> {
  const [queueRes, leaderboardRes, settingsRow] = await Promise.all([
    db
      .prepare(
        "SELECT id, nickname, joined_at FROM queue ORDER BY joined_at ASC",
      )
      .all<QueueRow>(),
    db
      .prepare(
        "SELECT id, nickname, score, bugs_sliced, max_combo, tier, timestamp FROM leaderboard ORDER BY score DESC, timestamp ASC LIMIT ?",
      )
      .bind(MAX_LEADERBOARD_SIZE)
      .all<LeaderboardRow>(),
    db
      .prepare(
        "SELECT slice_velocity_threshold, game_duration_sec, spawn_rate_multiplier, updated_at FROM settings WHERE id = 1",
      )
      .first<SettingsRow>(),
  ]);

  const queue: QueuePlayer[] = (queueRes.results ?? []).map((r) => ({
    id: r.id,
    nickname: r.nickname,
    joinedAt: r.joined_at,
  }));

  const leaderboard: LeaderboardEntry[] = (leaderboardRes.results ?? []).map(
    (r) => ({
      id: r.id,
      nickname: r.nickname,
      score: r.score,
      bugsSliced: r.bugs_sliced,
      maxCombo: r.max_combo,
      tier: r.tier,
      timestamp: r.timestamp,
    }),
  );

  const settings: GameSettings = settingsRow
    ? sanitizeSettings({
        sliceVelocityThreshold: settingsRow.slice_velocity_threshold,
        gameDurationSec: settingsRow.game_duration_sec,
        spawnRateMultiplier: settingsRow.spawn_rate_multiplier,
      })
    : { ...DEFAULT_GAME_SETTINGS };

  return {
    queue,
    leaderboard,
    settings,
    lanIps: [],
    updatedAt: settingsRow?.updated_at || Date.now(),
  };
}

/**
 * Durable Object coordinating real-time WebSocket connections for the booth
 * while persisting queue, Top 10 leaderboard, and calibration settings in Cloudflare D1.
 */
export class BoothRoom extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);

    const state = await readBoothState(this.env.DB);
    this.sendMessage(server, { type: "STATE_SYNC", payload: state });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(
    ws: WebSocket,
    rawMessage: string | ArrayBuffer,
  ): Promise<void> {
    if (typeof rawMessage !== "string") return;

    let msg: ClientToServerMessage;
    try {
      msg = JSON.parse(rawMessage) as ClientToServerMessage;
    } catch {
      return;
    }

    if (!msg || typeof msg.type !== "string") return;

    try {
      await this.handleClientMessage(ws, msg);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "ws_message_error",
          type: msg.type,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // Already closed
    }
  }

  private sendMessage(ws: WebSocket, message: ServerToClientMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // Ignore broken socket; Hibernation API cleans it up
    }
  }

  private broadcast(message: ServerToClientMessage): void {
    const serialized = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(serialized);
      } catch {
        // Ignore stale socket
      }
    }
  }

  private async syncAndBroadcast(): Promise<void> {
    const state = await readBoothState(this.env.DB);
    this.broadcast({ type: "STATE_SYNC", payload: state });
  }

  private async handleClientMessage(
    ws: WebSocket,
    msg: ClientToServerMessage,
  ): Promise<void> {
    const db = this.env.DB;
    const now = Date.now();

    switch (msg.type) {
      case "STATE_SYNC": {
        const state = await readBoothState(db);
        this.sendMessage(ws, { type: "STATE_SYNC", payload: state });
        return;
      }

      case "QUEUE_ADD": {
        const nickname = msg.payload?.nickname?.trim().slice(0, 28);
        if (!nickname) return;

        await db
          .prepare(
            "INSERT INTO queue (id, nickname, joined_at) VALUES (?, ?, ?)",
          )
          .bind(crypto.randomUUID(), nickname, now)
          .run();

        await this.syncAndBroadcast();
        return;
      }

      case "QUEUE_REMOVE": {
        const targetId = msg.payload?.id;
        if (!targetId) return;

        await db.prepare("DELETE FROM queue WHERE id = ?").bind(targetId).run();
        await this.syncAndBroadcast();
        return;
      }

      case "QUEUE_NEXT": {
        const first = await db
          .prepare("SELECT id FROM queue ORDER BY joined_at ASC LIMIT 1")
          .first<{ id: string }>();
        if (first) {
          await db
            .prepare("DELETE FROM queue WHERE id = ?")
            .bind(first.id)
            .run();
          await this.syncAndBroadcast();
        }
        return;
      }

      case "SCORE_SUBMIT": {
        const p = msg.payload;
        if (!p || typeof p.score !== "number") return;

        const nickname = p.nickname?.trim().slice(0, 28) || "Guest";
        const score = Math.max(0, Math.round(p.score));
        const bugsSliced = Math.max(0, Math.round(p.bugsSliced ?? 0));
        const maxCombo = Math.max(0, Math.round(p.maxCombo ?? 0));
        const tier = p.tier || "Nice Try!";

        const statements: D1PreparedStatement[] = [
          db
            .prepare(
              "INSERT INTO leaderboard (id, nickname, score, bugs_sliced, max_combo, tier, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(
              crypto.randomUUID(),
              nickname,
              score,
              bugsSliced,
              maxCombo,
              tier,
              now,
            ),
        ];

        if (p.advanceQueue !== false) {
          if (p.playerId) {
            statements.push(
              db.prepare("DELETE FROM queue WHERE id = ?").bind(p.playerId),
            );
          } else {
            statements.push(
              db.prepare(
                "DELETE FROM queue WHERE id IN (SELECT id FROM queue ORDER BY joined_at ASC LIMIT 1)",
              ),
            );
          }
        }

        await db.batch(statements);
        await this.syncAndBroadcast();
        return;
      }

      case "LEADERBOARD_DELETE": {
        const targetId = msg.payload?.id;
        if (!targetId) return;

        await db
          .prepare("DELETE FROM leaderboard WHERE id = ?")
          .bind(targetId)
          .run();
        await this.syncAndBroadcast();
        return;
      }

      case "LEADERBOARD_CLEAR": {
        await db.prepare("DELETE FROM leaderboard").run();
        await this.syncAndBroadcast();
        return;
      }

      case "SETTINGS_UPDATE": {
        const current = await readBoothState(db);
        const next = sanitizeSettings(msg.payload, current.settings);

        await db
          .prepare(
            `INSERT INTO settings (id, slice_velocity_threshold, game_duration_sec, spawn_rate_multiplier, updated_at)
             VALUES (1, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               slice_velocity_threshold = excluded.slice_velocity_threshold,
               game_duration_sec = excluded.game_duration_sec,
               spawn_rate_multiplier = excluded.spawn_rate_multiplier,
               updated_at = excluded.updated_at`,
          )
          .bind(
            next.sliceVelocityThreshold,
            next.gameDurationSec,
            next.spawnRateMultiplier,
            now,
          )
          .run();

        await this.syncAndBroadcast();
        return;
      }

      case "FORCE_RESET": {
        const statements: D1PreparedStatement[] = [];
        if (msg.payload?.clearQueue) {
          statements.push(db.prepare("DELETE FROM queue"));
        }
        if (msg.payload?.clearLeaderboard) {
          statements.push(db.prepare("DELETE FROM leaderboard"));
        }
        if (statements.length > 0) {
          await db.batch(statements);
        }

        this.broadcast({ type: "FORCE_RESET", payload: { timestamp: now } });
        await this.syncAndBroadcast();
        return;
      }
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket endpoint routed to the BoothRoom Durable Object
    if (url.pathname === "/ws") {
      const roomName = url.searchParams.get("room") || "default";
      const stub = env.BOOTH_ROOM.getByName(roomName);
      return stub.fetch(request);
    }

    // Lightweight REST endpoints for health checks and state inspection
    if (url.pathname === "/api/health") {
      return Response.json({
        ok: true,
        runtime: "cloudflare-workers",
        db: "d1",
      });
    }

    if (url.pathname === "/api/state") {
      const state = await readBoothState(env.DB);
      return Response.json(state);
    }

    // Fallback to static assets (SPA)
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
