import {
  DEFAULT_GAME_SETTINGS,
  type BoothState,
  type GameSettings,
  type LeaderboardEntry,
  type QueuePlayer,
  type ScoreSubmitPayload,
} from "../../src/types/booth";

const MAX_LEADERBOARD_SIZE = 10;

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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function sanitizeSettings(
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

export async function readBoothState(db: D1Database): Promise<BoothState> {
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

export async function addQueuePlayer(
  db: D1Database,
  nickname: string,
  now: number,
): Promise<boolean> {
  const cleanName = nickname.trim().slice(0, 28);
  if (!cleanName) return false;

  await db
    .prepare("INSERT INTO queue (id, nickname, joined_at) VALUES (?, ?, ?)")
    .bind(crypto.randomUUID(), cleanName, now)
    .run();
  return true;
}

export async function removeQueuePlayer(
  db: D1Database,
  id: string,
): Promise<void> {
  await db.prepare("DELETE FROM queue WHERE id = ?").bind(id).run();
}

export async function popNextQueuePlayer(db: D1Database): Promise<boolean> {
  const first = await db
    .prepare("SELECT id FROM queue ORDER BY joined_at ASC LIMIT 1")
    .first<{ id: string }>();
  if (!first) return false;

  await db.prepare("DELETE FROM queue WHERE id = ?").bind(first.id).run();
  return true;
}

export async function submitScore(
  db: D1Database,
  payload: ScoreSubmitPayload,
  now: number,
): Promise<void> {
  const nickname = payload.nickname?.trim().slice(0, 28) || "Guest";
  const score = Math.max(0, Math.round(payload.score));
  const bugsSliced = Math.max(0, Math.round(payload.bugsSliced ?? 0));
  const maxCombo = Math.max(0, Math.round(payload.maxCombo ?? 0));
  const tier = payload.tier || "Nice Try!";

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

  if (payload.advanceQueue !== false) {
    if (payload.playerId) {
      statements.push(
        db.prepare("DELETE FROM queue WHERE id = ?").bind(payload.playerId),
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
}

export async function deleteLeaderboardEntry(
  db: D1Database,
  id: string,
): Promise<void> {
  await db.prepare("DELETE FROM leaderboard WHERE id = ?").bind(id).run();
}

export async function clearLeaderboard(db: D1Database): Promise<void> {
  await db.prepare("DELETE FROM leaderboard").run();
}

export async function updateSettings(
  db: D1Database,
  partial: Partial<GameSettings>,
  now: number,
): Promise<GameSettings> {
  const current = await readBoothState(db);
  const next = sanitizeSettings(partial, current.settings);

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

  return next;
}

export async function clearBoothData(
  db: D1Database,
  options?: { clearQueue?: boolean; clearLeaderboard?: boolean },
): Promise<void> {
  const statements: D1PreparedStatement[] = [];
  if (options?.clearQueue) {
    statements.push(db.prepare("DELETE FROM queue"));
  }
  if (options?.clearLeaderboard) {
    statements.push(db.prepare("DELETE FROM leaderboard"));
  }
  if (statements.length > 0) {
    await db.batch(statements);
  }
}
