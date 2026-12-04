import { DurableObject } from "cloudflare:workers";
import type {
  ClientToServerMessage,
  ServerToClientMessage,
} from "../../src/types/booth";
import {
  addQueuePlayer,
  clearBoothData,
  clearLeaderboard,
  deleteLeaderboardEntry,
  popNextQueuePlayer,
  readBoothState,
  removeQueuePlayer,
  submitScore,
  updateSettings,
} from "../db/boothRepository";
import type { Env } from "../env";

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
        if (!msg.payload?.nickname) return;
        const added = await addQueuePlayer(db, msg.payload.nickname, now);
        if (added) await this.syncAndBroadcast();
        return;
      }

      case "QUEUE_REMOVE": {
        if (!msg.payload?.id) return;
        await removeQueuePlayer(db, msg.payload.id);
        await this.syncAndBroadcast();
        return;
      }

      case "QUEUE_NEXT": {
        const popped = await popNextQueuePlayer(db);
        if (popped) await this.syncAndBroadcast();
        return;
      }

      case "SCORE_SUBMIT": {
        if (!msg.payload || typeof msg.payload.score !== "number") return;
        await submitScore(db, msg.payload, now);
        await this.syncAndBroadcast();
        return;
      }

      case "LEADERBOARD_DELETE": {
        if (!msg.payload?.id) return;
        await deleteLeaderboardEntry(db, msg.payload.id);
        await this.syncAndBroadcast();
        return;
      }

      case "LEADERBOARD_CLEAR": {
        await clearLeaderboard(db);
        await this.syncAndBroadcast();
        return;
      }

      case "SETTINGS_UPDATE": {
        await updateSettings(db, msg.payload ?? {}, now);
        await this.syncAndBroadcast();
        return;
      }

      case "FORCE_RESET": {
        await clearBoothData(db, msg.payload);
        this.broadcast({ type: "FORCE_RESET", payload: { timestamp: now } });
        await this.syncAndBroadcast();
        return;
      }
    }
  }
}
