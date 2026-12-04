import { Hono } from "hono";
import type { Env } from "./env";
import { apiRoutes } from "./routes/api";

export { BoothRoom } from "./durable-objects/BoothRoom";

const app = new Hono<{ Bindings: Env }>();

// Real-time WebSocket sync via Durable Object
app.get("/ws", (c) => {
  const roomName = c.req.query("room") || "default";
  const stub = c.env.BOOTH_ROOM.getByName(roomName);
  return stub.fetch(c.req.raw);
});

// REST API routes backed by Cloudflare D1
app.route("/api", apiRoutes);

// Static SPA fallback
app.all("*", (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
