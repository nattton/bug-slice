import type { BoothRoom } from "./durable-objects/BoothRoom";

export interface Env {
  DB: D1Database;
  BOOTH_ROOM: DurableObjectNamespace<BoothRoom>;
  ASSETS: Fetcher;
}
