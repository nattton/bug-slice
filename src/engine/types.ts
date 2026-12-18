export type GameState = "IDLE" | "COUNTDOWN" | "PLAYING" | "RESULT";

export type PlayerMode = "1p" | "2p";

export type PlayerIndex = 0 | 1;

export type ItemType =
  "NORMAL_BUG" | "URGENT_BUG" | "COFFEE_BOOST" | "ANNUAL_LEAVE";

export interface RewardTier {
  id: "grand" | "snack" | "participant";
  label: string;
  emoji: string;
  minScore: number;
  accentClass: string;
}

export interface TrailPoint {
  x: number;
  y: number;
  time: number;
  velocity: number;
}

export interface BladeSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  velocity: number;
  handId: number;
  /** Assigned player side (0 = P1 / left, 1 = P2 / right) */
  playerIndex: PlayerIndex;
}

export interface FlyingItem {
  id: number;
  type: ItemType;
  /** In 2P mode, 0 = left arena (P1), 1 = right arena (P2) */
  owner: PlayerIndex;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  vr: number;
  sliced: boolean;
  spawnTime: number;
}

export interface SlicedHalf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  vr: number;
  alpha: number;
  type: ItemType;
  side: -1 | 1;
  radius: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface PlayerHudStats {
  playerIndex: PlayerIndex;
  score: number;
  bugsSliced: number;
  maxCombo: number;
  boostTimeLeftMs: number;
  isReady: boolean;
  rewardTier: RewardTier | null;
}

export interface RoundSummary {
  nickname?: string;
  score: number;
  bugsSliced: number;
  maxCombo: number;
  rewardTier: RewardTier;
  timestamp: number;
}

export interface RoundEndResult {
  playerMode: PlayerMode;
  players: RoundSummary[];
}

export interface GameHudSnapshot {
  phase: GameState;
  playerMode: PlayerMode;
  score: number;
  timeLeftMs: number;
  countdownValue: number;
  boostTimeLeftMs: number;
  boostDurationMs: number;
  resultTimeLeftMs: number;
  resultDurationMs: number;
  bugsSliced: number;
  maxCombo: number;
  rewardTier: RewardTier | null;
  players: [PlayerHudStats, PlayerHudStats];
}

export const REWARD_TIERS: readonly RewardTier[] = [
  {
    id: "grand",
    label: "Grand Prize",
    emoji: "🏆",
    minScore: 300,
    accentClass: "text-amber-300 border-amber-400/60 bg-amber-500/15",
  },
  {
    id: "snack",
    label: "Snack Reward",
    emoji: "🍪",
    minScore: 150,
    accentClass: "text-cyan-300 border-cyan-400/60 bg-cyan-500/15",
  },
  {
    id: "participant",
    label: "Nice Try!",
    emoji: "🎟️",
    minScore: 0,
    accentClass: "text-slate-200 border-slate-500/60 bg-slate-700/30",
  },
] as const;

export function getRewardTier(score: number): RewardTier {
  for (const tier of REWARD_TIERS) {
    if (score >= tier.minScore) {
      return tier;
    }
  }
  return REWARD_TIERS[REWARD_TIERS.length - 1];
}
