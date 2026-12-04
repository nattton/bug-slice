import { Hono } from "hono";
import { readBoothState } from "../db/boothRepository";
import type { Env } from "../env";

export const apiRoutes = new Hono<{ Bindings: Env }>();

apiRoutes.get("/health", (c) => {
  return c.json({
    ok: true,
    runtime: "cloudflare-workers",
    framework: "hono",
    db: "d1",
  });
});

apiRoutes.get("/state", async (c) => {
  const state = await readBoothState(c.env.DB);
  return c.json(state);
});

apiRoutes.get("/leaderboard", async (c) => {
  const state = await readBoothState(c.env.DB);
  return c.json(state.leaderboard);
});

apiRoutes.get("/settings", async (c) => {
  const state = await readBoothState(c.env.DB);
  return c.json(state.settings);
});
