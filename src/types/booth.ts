export interface QueuePlayer {
  id: string;
  nickname: string;
  department: string;
  joinedAt: number;
}

export interface LeaderboardEntry {
  id: string;
  nickname: string;
  department: string;
  score: number;
  bugsSliced: number;
  maxCombo: number;
  tier: string;
  timestamp: number;
}

export interface GameSettings {
  /** Minimum blade velocity in px/sec to trigger a slice (default 480) */
  sliceVelocityThreshold: number;
  /** Round duration in seconds (30–45s, default 35) */
  gameDurationSec: number;
  /** Spawn rate multiplier (0.5x–2.0x, default 1.0) */
  spawnRateMultiplier: number;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  sliceVelocityThreshold: 480,
  gameDurationSec: 35,
  spawnRateMultiplier: 1.0,
};

export interface BoothState {
  queue: QueuePlayer[];
  leaderboard: LeaderboardEntry[];
  settings: GameSettings;
  lanIps: string[];
  updatedAt: number;
}

export interface ScoreSubmitPayload {
  playerId?: string;
  nickname: string;
  department: string;
  score: number;
  bugsSliced: number;
  maxCombo: number;
  tier: string;
  advanceQueue?: boolean;
}

export type ClientToServerMessage =
  | { type: 'QUEUE_ADD'; payload: { nickname: string; department: string } }
  | { type: 'QUEUE_REMOVE'; payload: { id: string } }
  | { type: 'QUEUE_NEXT' }
  | { type: 'SCORE_SUBMIT'; payload: ScoreSubmitPayload }
  | { type: 'LEADERBOARD_DELETE'; payload: { id: string } }
  | { type: 'LEADERBOARD_CLEAR' }
  | { type: 'SETTINGS_UPDATE'; payload: Partial<GameSettings> }
  | { type: 'STATE_SYNC' }
  | {
      type: 'FORCE_RESET';
      payload?: { clearQueue?: boolean; clearLeaderboard?: boolean };
    };

export type ServerToClientMessage =
  | { type: 'STATE_SYNC'; payload: BoothState }
  | { type: 'FORCE_RESET'; payload: { timestamp: number } };
