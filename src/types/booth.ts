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

export interface BoothState {
  queue: QueuePlayer[];
  leaderboard: LeaderboardEntry[];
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
  | { type: 'STATE_SYNC' }
  | {
      type: 'FORCE_RESET';
      payload?: { clearQueue?: boolean; clearLeaderboard?: boolean };
    };

export type ServerToClientMessage =
  | { type: 'STATE_SYNC'; payload: BoothState }
  | { type: 'FORCE_RESET'; payload: { timestamp: number } };
