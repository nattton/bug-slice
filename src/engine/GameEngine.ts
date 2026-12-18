import { ITEM_CONFIG, type ItemVisualConfig } from "../config/items";
import type { TrackedFinger } from "../hooks/useHandTracking";
import { DEFAULT_GAME_SETTINGS, type GameSettings } from "../types/booth";
import { BladeTrail, lineCircleIntersects } from "./BladeTrail";
import { SoundManager } from "./SoundManager";
import {
  getRewardTier,
  type BladeSegment,
  type FloatingText,
  type FlyingItem,
  type GameHudSnapshot,
  type GameState,
  type ItemType,
  type Particle,
  type PlayerHudStats,
  type PlayerIndex,
  type PlayerMode,
  type RoundEndResult,
  type RoundSummary,
  type SlicedHalf,
} from "./types";

const COUNTDOWN_DURATION_MS = 3_000;
const BOOST_DURATION_MS = 5_000;
const RESULT_DURATION_MS = 8_000;
const COMBO_WINDOW_MS = 300;
const MIN_COMBO_COUNT = 3;

interface PlayerRuntimeState {
  score: number;
  bugsSliced: number;
  maxCombo: number;
  boostEndTime: number;
  recentBugSlices: Array<{ time: number; x: number; y: number }>;
  lastComboAwardedTime: number;
  damageFlashAlpha: number;
  isReady: boolean;
}

function createInitialPlayerState(): PlayerRuntimeState {
  return {
    score: 0,
    bugsSliced: 0,
    maxCombo: 0,
    boostEndTime: 0,
    recentBugSlices: [],
    lastComboAwardedTime: 0,
    damageFlashAlpha: 0,
    isReady: false,
  };
}

export interface GameEngineCallbacks {
  onHudUpdate?: (snapshot: GameHudSnapshot) => void;
  onRoundEnd?: (result: RoundEndResult) => void;
}

export class GameEngine {
  private readonly bladeTrail: BladeTrail;
  private readonly sound: SoundManager;
  private readonly callbacks: GameEngineCallbacks;
  private readonly itemImages = new Map<ItemType, HTMLImageElement>();

  private phase: GameState = "IDLE";
  private playerMode: PlayerMode = "1p";
  private width = 1280;
  private height = 720;

  // Live-tunable calibration settings
  private roundDurationMs = DEFAULT_GAME_SETTINGS.gameDurationSec * 1000;
  private spawnRateMultiplier = DEFAULT_GAME_SETTINGS.spawnRateMultiplier;

  private players: [PlayerRuntimeState, PlayerRuntimeState] = [
    createInitialPlayerState(),
    createInitialPlayerState(),
  ];

  private countdownEndTime = 0;
  private lastCountdownBeat = 4;
  private roundEndTime = 0;
  private resultEndTime = 0;

  private nextSpawnTime = 0;
  private nextEntityId = 1;

  private items: FlyingItem[] = [];
  private halves: SlicedHalf[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];

  // Screen shake feedback
  private shakeIntensity = 0;

  // Throttle HUD emissions to React
  private lastHudEmitTime = 0;
  private lastHudKey = "";

  constructor(sound: SoundManager, callbacks: GameEngineCallbacks = {}) {
    this.sound = sound;
    this.callbacks = callbacks;
    this.bladeTrail = new BladeTrail({
      maxPoints: 10,
      sliceVelocityThreshold: 480,
      maxPointAgeMs: 170,
    });
    this.preloadItemImages();
  }

  private preloadItemImages(): void {
    if (typeof Image === "undefined") return;
    for (const [type, config] of Object.entries(ITEM_CONFIG) as Array<
      [ItemType, ItemVisualConfig]
    >) {
      if (!config.imageSrc) continue;
      const img = new Image();
      img.src = config.imageSrc;
      this.itemImages.set(type, img);
    }
  }

  public setViewport(width: number, height: number): void {
    this.width = Math.max(320, width);
    this.height = Math.max(320, height);
  }

  public getPhase(): GameState {
    return this.phase;
  }

  public setPlayerMode(mode: PlayerMode): void {
    if (this.playerMode === mode) return;
    this.playerMode = mode;
    this.resetToIdle(performance.now());
  }

  public applySettings(settings: GameSettings): void {
    this.bladeTrail.setVelocityThreshold(settings.sliceVelocityThreshold);
    this.roundDurationMs =
      Math.max(30, Math.min(45, settings.gameDurationSec)) * 1000;
    this.spawnRateMultiplier = Math.max(
      0.5,
      Math.min(2.0, settings.spawnRateMultiplier),
    );
    if (this.phase === "IDLE") {
      this.emitHud(performance.now(), true);
    }
  }

  public getDebugMetrics(): {
    handVelocities: Array<{
      handId: number;
      velocity: number;
      isSlicing: boolean;
    }>;
    sliceVelocityThreshold: number;
    activeItems: number;
  } {
    return {
      handVelocities: this.bladeTrail.getHandVelocities(),
      sliceVelocityThreshold: this.bladeTrail.getVelocityThreshold(),
      activeItems: this.items.length,
    };
  }

  public resetToIdle(now = performance.now()): void {
    this.phase = "IDLE";
    this.players = [createInitialPlayerState(), createInitialPlayerState()];
    this.items = [];
    this.halves = [];
    this.particles = [];
    this.floatingTexts = [];
    this.shakeIntensity = 0;
    this.emitHud(now, true);
  }

  public startCountdown(now = performance.now()): void {
    this.phase = "COUNTDOWN";
    this.players = [createInitialPlayerState(), createInitialPlayerState()];
    this.items = [];
    this.countdownEndTime = now + COUNTDOWN_DURATION_MS;
    this.lastCountdownBeat = 4;
    this.emitHud(now, true);
  }

  private startPlaying(now: number): void {
    this.phase = "PLAYING";
    this.roundEndTime = now + this.roundDurationMs;
    this.nextSpawnTime = now + 250;
    this.sound.playCountdownBeep(true);
    this.spawnFloatingText(
      this.width / 2,
      this.height * 0.42,
      "SLICE!",
      `${Math.round(this.roundDurationMs / 1000)}s GO!`,
      "#22d3ee",
      1.35,
    );
    this.emitHud(now, true);
  }

  private finishRound(now: number): void {
    this.phase = "RESULT";
    this.resultEndTime = now + RESULT_DURATION_MS;
    this.players[0].boostEndTime = 0;
    this.players[1].boostEndTime = 0;
    this.sound.playRoundEnd();

    const timestamp = Date.now();
    const p1Summary: RoundSummary = {
      score: this.players[0].score,
      bugsSliced: this.players[0].bugsSliced,
      maxCombo: this.players[0].maxCombo,
      rewardTier: getRewardTier(this.players[0].score),
      timestamp,
    };

    const playersResult: RoundSummary[] =
      this.playerMode === "2p"
        ? [
            p1Summary,
            {
              score: this.players[1].score,
              bugsSliced: this.players[1].bugsSliced,
              maxCombo: this.players[1].maxCombo,
              rewardTier: getRewardTier(this.players[1].score),
              timestamp: timestamp + 1,
            },
          ]
        : [p1Summary];

    this.callbacks.onRoundEnd?.({
      playerMode: this.playerMode,
      players: playersResult,
    });
    this.emitHud(now, true);
  }

  private getStartTargets(): Array<{
    playerIndex: PlayerIndex;
    x: number;
    y: number;
    radius: number;
  }> {
    const baseRadius = Math.min(
      82,
      Math.max(56, Math.min(this.width, this.height) * 0.1),
    );
    if (this.playerMode === "1p") {
      return [
        {
          playerIndex: 0,
          x: this.width / 2,
          y: this.height / 2,
          radius: baseRadius,
        },
      ];
    }

    const dualRadius = Math.min(72, baseRadius);
    return [
      {
        playerIndex: 0,
        x: this.width * 0.25,
        y: this.height * 0.54,
        radius: dualRadius,
      },
      {
        playerIndex: 1,
        x: this.width * 0.75,
        y: this.height * 0.54,
        radius: dualRadius,
      },
    ];
  }

  private getGravity(): number {
    return Math.max(980, this.height * 1.85);
  }

  public update(
    dtSec: number,
    now: number,
    hands: readonly TrackedFinger[],
  ): void {
    const dt = Math.min(dtSec, 0.05);
    const activeSegments = this.bladeTrail.update(
      hands,
      now,
      this.playerMode,
      this.width,
    );

    if (activeSegments.length > 0) {
      const maxVel = Math.max(...activeSegments.map((s) => s.velocity));
      this.sound.playWhoosh(Math.min(2, maxVel / 1200));
    }

    // Decay screen shake and per-player red damage flash
    if (this.shakeIntensity > 0.2) {
      this.shakeIntensity *= Math.pow(0.0015, dt);
    } else {
      this.shakeIntensity = 0;
    }

    for (const player of this.players) {
      if (player.damageFlashAlpha > 0.005) {
        player.damageFlashAlpha = Math.max(
          0,
          player.damageFlashAlpha - dt * 2.2,
        );
      } else {
        player.damageFlashAlpha = 0;
      }
    }

    if (this.phase === "IDLE") {
      this.updateIdle(activeSegments, now);
    } else if (this.phase === "COUNTDOWN") {
      this.updateCountdown(now);
    } else if (this.phase === "PLAYING") {
      this.updatePlaying(dt, now, activeSegments);
    } else if (this.phase === "RESULT") {
      if (now >= this.resultEndTime) {
        this.resetToIdle(now);
      }
    }

    this.updateEffects(dt);
    this.emitHud(now, false);
  }

  private updateIdle(
    activeSegments: readonly BladeSegment[],
    now: number,
  ): void {
    if (activeSegments.length === 0) return;

    const targets = this.getStartTargets();
    for (const target of targets) {
      const playerState = this.players[target.playerIndex];
      if (playerState.isReady) continue;

      for (const seg of activeSegments) {
        if (
          lineCircleIntersects(
            seg.x1,
            seg.y1,
            seg.x2,
            seg.y2,
            target.x,
            target.y,
            target.radius,
          )
        ) {
          this.sound.playBugPop(true);
          this.spawnBurst(
            target.x,
            target.y,
            target.playerIndex === 0
              ? ["#22d3ee", "#34d399", "#fde047", "#ffffff"]
              : ["#f472b6", "#fb7185", "#fde047", "#ffffff"],
            24,
          );
          this.spawnSlicedHalves(
            {
              id: 0,
              type: "NORMAL_BUG",
              owner: target.playerIndex,
              x: target.x,
              y: target.y,
              vx: 0,
              vy: -120,
              radius: 48,
              rotation: 0,
              vr: 0,
              sliced: true,
              spawnTime: now,
            },
            seg,
          );

          if (this.playerMode === "1p") {
            this.startCountdown(now);
            return;
          }

          playerState.isReady = true;
          this.spawnFloatingText(
            target.x,
            target.y - 20,
            `P${target.playerIndex + 1} READY!`,
            undefined,
            target.playerIndex === 0 ? "#22d3ee" : "#f472b6",
            1.2,
          );
          this.emitHud(now, true);

          if (this.players[0].isReady && this.players[1].isReady) {
            this.startCountdown(now);
            return;
          }
          break;
        }
      }
    }
  }

  private updateCountdown(now: number): void {
    const remainingMs = this.countdownEndTime - now;
    if (remainingMs <= 0) {
      this.startPlaying(now);
      return;
    }

    const beat = Math.ceil(remainingMs / 1000);
    if (beat < this.lastCountdownBeat && beat >= 1) {
      this.lastCountdownBeat = beat;
      this.sound.playCountdownBeep(false);
    }
  }

  private updatePlaying(
    dt: number,
    now: number,
    activeSegments: readonly BladeSegment[],
  ): void {
    if (now >= this.roundEndTime) {
      this.finishRound(now);
      return;
    }

    if (now >= this.nextSpawnTime) {
      this.spawnWave(now);
    }

    const gravity = this.getGravity();
    const halfWidth = this.width / 2;

    for (const item of this.items) {
      if (item.sliced) continue;

      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.vy += gravity * dt;
      item.rotation += item.vr * dt;

      // In 2P mode, keep items cleanly inside their player's half-screen arena
      if (this.playerMode === "2p") {
        const minX =
          item.owner === 0 ? item.radius + 8 : halfWidth + item.radius + 8;
        const maxX =
          item.owner === 0
            ? halfWidth - item.radius - 8
            : this.width - item.radius - 8;
        if (item.x < minX) {
          item.x = minX;
          item.vx = Math.abs(item.vx) * 0.65;
        } else if (item.x > maxX) {
          item.x = maxX;
          item.vx = -Math.abs(item.vx) * 0.65;
        }
      }

      for (const seg of activeSegments) {
        if (this.playerMode === "2p" && seg.playerIndex !== item.owner) {
          continue;
        }

        if (
          lineCircleIntersects(
            seg.x1,
            seg.y1,
            seg.x2,
            seg.y2,
            item.x,
            item.y,
            item.radius + 6,
          )
        ) {
          this.handleItemSliced(item, seg, now);
          break;
        }
      }
    }

    this.items = this.items.filter(
      (item) => !item.sliced && item.y < this.height + item.radius + 140,
    );
  }

  private rollItemType(): ItemType {
    const roll = Math.random();
    if (roll < 0.58) return "NORMAL_BUG";
    if (roll < 0.78) return "URGENT_BUG";
    if (roll < 0.88) return "COFFEE_BOOST";
    return "ANNUAL_LEAVE";
  }

  private spawnWave(now: number): void {
    const elapsedRatio =
      1 - Math.max(0, this.roundEndTime - now) / this.roundDurationMs;

    if (this.playerMode === "1p") {
      const waveSize =
        Math.random() < 0.25 + elapsedRatio * 0.35
          ? 3
          : Math.random() < 0.65
            ? 2
            : 1;

      for (let i = 0; i < waveSize; i++) {
        this.spawnSingleItem1P(now);
      }
    } else {
      // Fair mirrored 2P wave: both players receive identical items simultaneously
      const perSideCount = Math.random() < 0.35 + elapsedRatio * 0.3 ? 2 : 1;
      for (let i = 0; i < perSideCount; i++) {
        this.spawnMirroredPair2P(now);
      }
    }

    const baseDelay = (1120 - elapsedRatio * 420) / this.spawnRateMultiplier;
    const jitter = ((Math.random() - 0.5) * 260) / this.spawnRateMultiplier;
    this.nextSpawnTime = now + Math.max(280, baseDelay + jitter);
  }

  private spawnSingleItem1P(now: number): void {
    const type = this.rollItemType();
    const config = ITEM_CONFIG[type];
    const margin = Math.max(80, this.width * 0.12);
    const x = margin + Math.random() * (this.width - margin * 2);
    const y = this.height + config.radius + 12;

    const gravity = this.getGravity();
    const isUrgent = type === "URGENT_BUG";

    const minApex = this.height * (isUrgent ? 0.72 : 0.6);
    const maxApex = this.height * (isUrgent ? 0.9 : 0.84);
    const apexHeight = minApex + Math.random() * (maxApex - minApex);
    const speedMultiplier = isUrgent ? 1.12 : 1.0;

    const vy = -Math.sqrt(2 * gravity * apexHeight) * speedMultiplier;
    const centerBias = (this.width / 2 - x) * (0.45 + Math.random() * 0.45);
    const randomDrift = (Math.random() - 0.5) * (isUrgent ? 260 : 180);
    const vx = centerBias + randomDrift;

    this.items.push({
      id: this.nextEntityId++,
      type,
      owner: 0,
      x,
      y,
      vx,
      vy,
      radius: config.radius,
      rotation: (Math.random() - 0.5) * 0.4,
      vr: (Math.random() - 0.5) * (isUrgent ? 5.2 : 3.2),
      sliced: false,
      spawnTime: now,
    });
  }

  private spawnMirroredPair2P(now: number): void {
    const type = this.rollItemType();
    const config = ITEM_CONFIG[type];
    const halfWidth = this.width / 2;
    const margin = Math.max(config.radius + 20, halfWidth * 0.14);
    const usableHalf = Math.max(40, halfWidth - margin * 2);

    const xP1 = margin + Math.random() * usableHalf;
    const xP2 = this.width - xP1;
    const y = this.height + config.radius + 12;

    const gravity = this.getGravity();
    const isUrgent = type === "URGENT_BUG";

    const minApex = this.height * (isUrgent ? 0.7 : 0.58);
    const maxApex = this.height * (isUrgent ? 0.86 : 0.8);
    const apexHeight = minApex + Math.random() * (maxApex - minApex);
    const speedMultiplier = isUrgent ? 1.1 : 1.0;

    const vy = -Math.sqrt(2 * gravity * apexHeight) * speedMultiplier;
    const p1Center = halfWidth / 2;
    const vxP1 =
      (p1Center - xP1) * (0.45 + Math.random() * 0.35) +
      (Math.random() - 0.5) * (isUrgent ? 140 : 100);
    const rotation = (Math.random() - 0.5) * 0.4;
    const vr = (Math.random() - 0.5) * (isUrgent ? 5.0 : 3.0);

    // P1 (Left half)
    this.items.push({
      id: this.nextEntityId++,
      type,
      owner: 0,
      x: xP1,
      y,
      vx: vxP1,
      vy,
      radius: config.radius,
      rotation,
      vr,
      sliced: false,
      spawnTime: now,
    });

    // P2 (Right half, mirrored for 100% fair competition)
    this.items.push({
      id: this.nextEntityId++,
      type,
      owner: 1,
      x: xP2,
      y,
      vx: -vxP1,
      vy,
      radius: config.radius,
      rotation: -rotation,
      vr: -vr,
      sliced: false,
      spawnTime: now,
    });
  }

  private handleItemSliced(
    item: FlyingItem,
    seg: BladeSegment,
    now: number,
  ): void {
    item.sliced = true;
    const playerIndex: PlayerIndex = this.playerMode === "2p" ? item.owner : 0;
    const player = this.players[playerIndex];
    const config = ITEM_CONFIG[item.type];
    const isBoostActive = now < player.boostEndTime;
    const multiplier = isBoostActive ? 2 : 1;

    this.spawnBurst(item.x, item.y, config.particleColors, 18);
    this.spawnSlicedHalves(item, seg);

    if (item.type === "NORMAL_BUG" || item.type === "URGENT_BUG") {
      const gained = config.points * multiplier;
      player.score += gained;
      player.bugsSliced += 1;
      this.sound.playBugPop(item.type === "URGENT_BUG");

      this.spawnFloatingText(
        item.x,
        item.y - 12,
        `+${gained}`,
        isBoostActive ? "2x BOOST" : undefined,
        item.type === "URGENT_BUG" ? "#fb923c" : "#34d399",
        item.type === "URGENT_BUG" ? 1.2 : 1.0,
      );

      this.trackCombo(playerIndex, item.x, item.y, now, multiplier);
    } else if (item.type === "COFFEE_BOOST") {
      player.boostEndTime = now + BOOST_DURATION_MS;
      this.sound.playCoffeePowerUp();
      this.spawnFloatingText(
        item.x,
        item.y - 16,
        "2x COFFEE BOOST!",
        "5 SECONDS",
        "#fbbf24",
        1.25,
      );
    } else if (item.type === "ANNUAL_LEAVE") {
      player.score = Math.max(0, player.score + config.points);
      this.shakeIntensity = 18;
      player.damageFlashAlpha = 0.42;
      this.sound.playPenaltyBuzz();
      this.spawnFloatingText(
        item.x,
        item.y - 14,
        `${config.points} PTS`,
        "NO ANNUAL LEAVE!",
        "#fb7185",
        1.25,
      );
    }

    this.emitHud(now, true);
  }

  private trackCombo(
    playerIndex: PlayerIndex,
    x: number,
    y: number,
    now: number,
    multiplier: number,
  ): void {
    const player = this.players[playerIndex];
    player.recentBugSlices.push({ time: now, x, y });
    player.recentBugSlices = player.recentBugSlices.filter(
      (entry) => now - entry.time <= COMBO_WINDOW_MS,
    );

    const count = player.recentBugSlices.length;
    if (count >= MIN_COMBO_COUNT && now - player.lastComboAwardedTime >= 160) {
      player.lastComboAwardedTime = now;
      if (count > player.maxCombo) {
        player.maxCombo = count;
      }

      const bonus = count * 10 * multiplier;
      player.score += bonus;
      this.sound.playComboChime(count);

      const avgX =
        player.recentBugSlices.reduce((acc, s) => acc + s.x, 0) / count;
      const avgY =
        player.recentBugSlices.reduce((acc, s) => acc + s.y, 0) / count;

      const minX =
        this.playerMode === "2p" && playerIndex === 1
          ? this.width / 2 + 100
          : 120;
      const maxX =
        this.playerMode === "2p" && playerIndex === 0
          ? this.width / 2 - 100
          : this.width - 120;

      this.spawnFloatingText(
        Math.min(maxX, Math.max(minX, avgX)),
        Math.max(110, avgY - 48),
        `COMBO x${count}!`,
        `+${bonus} BONUS`,
        "#fde047",
        1.4,
      );
    }
  }

  private spawnSlicedHalves(item: FlyingItem, seg: BladeSegment): void {
    const angle = Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1);
    const perpX = -Math.sin(angle);
    const perpY = Math.cos(angle);
    const splitSpeed = 160;

    for (const side of [-1, 1] as const) {
      this.halves.push({
        x: item.x + perpX * side * 8,
        y: item.y + perpY * side * 8,
        vx: item.vx * 0.55 + perpX * side * splitSpeed,
        vy: Math.min(item.vy * 0.4, -120) + perpY * side * splitSpeed * 0.5,
        rotation: item.rotation,
        vr: side * (4 + Math.random() * 3),
        alpha: 1,
        type: item.type,
        side,
        radius: item.radius,
      });
    }
  }

  private spawnBurst(
    x: number,
    y: number,
    colors: readonly string[],
    count: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = 120 + Math.random() * 380;
      const maxLife = 0.35 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        radius: 3 + Math.random() * 5,
        color: colors[i % colors.length],
        alpha: 1,
        life: maxLife,
        maxLife,
      });
    }
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    subtext: string | undefined,
    color: string,
    scale = 1,
  ): void {
    this.floatingTexts.push({
      id: this.nextEntityId++,
      x,
      y,
      vy: -95,
      text,
      subtext,
      color,
      scale,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  private updateEffects(dt: number): void {
    const gravity = this.getGravity();

    for (const half of this.halves) {
      half.x += half.vx * dt;
      half.y += half.vy * dt;
      half.vy += gravity * 0.9 * dt;
      half.rotation += half.vr * dt;
      half.alpha -= dt * 1.4;
    }
    this.halves = this.halves.filter((h) => h.alpha > 0.02);

    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += gravity * 0.45 * dt;
      p.life -= dt;
      p.alpha = Math.max(0, p.life / p.maxLife);
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const ft of this.floatingTexts) {
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.18, dt);
      ft.life -= dt;
    }
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.life > 0);
  }

  public render(ctx: CanvasRenderingContext2D, now: number): void {
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.save();

    // Apply screen shake offset if active
    if (this.shakeIntensity > 0.2) {
      const dx = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      const dy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      ctx.translate(dx, dy);
    }

    // 2P split-screen center divider
    if (this.playerMode === "2p") {
      this.renderSplitDivider(ctx, now);
    }

    // Coffee 2x Boost golden border glow (full screen in 1P, per half in 2P)
    if (this.phase === "PLAYING") {
      if (this.playerMode === "1p" && now < this.players[0].boostEndTime) {
        this.renderBoostAura(ctx, now, 0, this.width);
      } else if (this.playerMode === "2p") {
        if (now < this.players[0].boostEndTime) {
          this.renderBoostAura(ctx, now, 0, this.width / 2);
        }
        if (now < this.players[1].boostEndTime) {
          this.renderBoostAura(ctx, now, this.width / 2, this.width / 2);
        }
      }
    }

    // Idle "SLICE TO START" target(s)
    if (this.phase === "IDLE") {
      this.renderIdleTargets(ctx, now);
    }

    // Countdown 3-2-1 center display
    if (this.phase === "COUNTDOWN") {
      this.renderCountdown(ctx, now);
    }

    // Sliced halves (behind active items)
    for (const half of this.halves) {
      this.renderSlicedHalf(ctx, half);
    }

    // Active flying items
    for (const item of this.items) {
      this.renderItem(ctx, item, now);
    }

    // Particle bursts
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating score / combo popups
    for (const ft of this.floatingTexts) {
      this.renderFloatingText(ctx, ft);
    }

    // Blade trails & fingertip cursors on top
    this.bladeTrail.render(ctx, now, this.playerMode, this.width);

    // Annual Leave penalty red vignette flash (full screen in 1P, per half in 2P)
    if (this.playerMode === "1p") {
      if (this.players[0].damageFlashAlpha > 0.005) {
        ctx.save();
        ctx.fillStyle = `rgba(244, 63, 94, ${this.players[0].damageFlashAlpha})`;
        ctx.fillRect(-30, -30, this.width + 60, this.height + 60);
        ctx.restore();
      }
    } else {
      if (this.players[0].damageFlashAlpha > 0.005) {
        ctx.save();
        ctx.fillStyle = `rgba(244, 63, 94, ${this.players[0].damageFlashAlpha})`;
        ctx.fillRect(-30, -30, this.width / 2 + 30, this.height + 60);
        ctx.restore();
      }
      if (this.players[1].damageFlashAlpha > 0.005) {
        ctx.save();
        ctx.fillStyle = `rgba(244, 63, 94, ${this.players[1].damageFlashAlpha})`;
        ctx.fillRect(
          this.width / 2,
          -30,
          this.width / 2 + 30,
          this.height + 60,
        );
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private renderSplitDivider(ctx: CanvasRenderingContext2D, now: number): void {
    const midX = this.width / 2;
    const pulse = 0.55 + Math.sin(now * 0.004) * 0.15;

    ctx.save();
    const grad = ctx.createLinearGradient(midX, 0, midX, this.height);
    grad.addColorStop(0, "rgba(34, 211, 238, 0.1)");
    grad.addColorStop(0.5, `rgba(226, 232, 240, ${pulse})`);
    grad.addColorStop(1, "rgba(244, 114, 182, 0.1)");

    ctx.beginPath();
    ctx.setLineDash([14, 12]);
    ctx.moveTo(midX, 0);
    ctx.lineTo(midX, this.height);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.shadowColor = "rgba(148, 163, 184, 0.5)";
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private renderBoostAura(
    ctx: CanvasRenderingContext2D,
    now: number,
    x: number,
    regionWidth: number,
  ): void {
    const pulse = 0.22 + Math.sin(now * 0.012) * 0.08;
    const cx = x + regionWidth / 2;
    const cy = this.height / 2;
    const grad = ctx.createRadialGradient(
      cx,
      cy,
      Math.min(regionWidth, this.height) * 0.3,
      cx,
      cy,
      Math.max(regionWidth, this.height) * 0.72,
    );
    grad.addColorStop(0, "rgba(251, 191, 36, 0)");
    grad.addColorStop(1, `rgba(251, 191, 36, ${pulse})`);
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, regionWidth, this.height);
  }

  private renderIdleTargets(ctx: CanvasRenderingContext2D, now: number): void {
    const targets = this.getStartTargets();
    const startCfg = ITEM_CONFIG.NORMAL_BUG;

    for (const target of targets) {
      const playerState = this.players[target.playerIndex];
      const isP2 = target.playerIndex === 1;
      const accent = playerState.isReady
        ? "#34d399"
        : isP2
          ? "#f472b6"
          : "#22d3ee";

      const bob = Math.sin(now * 0.0035 + target.playerIndex * 1.4) * 10;
      const cy = target.y + bob;
      const pulse = 1 + Math.sin(now * 0.006) * 0.06;

      ctx.save();
      ctx.translate(target.x, cy);

      // Outer pulsing halo
      const halo = ctx.createRadialGradient(
        0,
        0,
        target.radius * 0.3,
        0,
        0,
        target.radius * 1.55 * pulse,
      );
      halo.addColorStop(
        0,
        playerState.isReady
          ? "rgba(52, 211, 153, 0.45)"
          : isP2
            ? "rgba(244, 114, 182, 0.38)"
            : "rgba(34, 211, 238, 0.38)",
      );
      halo.addColorStop(0.6, "rgba(52, 211, 153, 0.12)");
      halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, target.radius * 1.55 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Rotating dashed arcade ring
      ctx.save();
      ctx.rotate(now * (isP2 ? -0.0012 : 0.0012));
      ctx.beginPath();
      ctx.setLineDash([16, 10]);
      ctx.arc(0, 0, target.radius * 1.15, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18;
      ctx.stroke();
      ctx.restore();

      // Dark badge core
      ctx.beginPath();
      ctx.arc(0, 0, target.radius, 0, Math.PI * 2);
      ctx.fillStyle = startCfg.bgColor;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = playerState.isReady ? "#34d399" : accent;
      ctx.stroke();

      if (playerState.isReady) {
        ctx.font = `900 ${Math.round(target.radius * 0.85)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#34d399";
        ctx.shadowColor = "#34d399";
        ctx.shadowBlur = 16;
        ctx.fillText("✓", 0, 2);
      } else {
        this.drawItemIcon(ctx, "NORMAL_BUG", target.radius * 0.82);
      }

      // Banner below target
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${this.playerMode === "2p" ? 24 : 28}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = accent;
      ctx.shadowBlur = 16;

      const heading =
        this.playerMode === "1p"
          ? "SLICE TO START"
          : playerState.isReady
            ? `P${target.playerIndex + 1} READY!`
            : `P${target.playerIndex + 1} SLICE TO START`;
      ctx.fillText(heading, 0, target.radius + 44);

      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#cbd5e1";
      ctx.shadowBlur = 0;
      const subtitle =
        this.playerMode === "1p"
          ? "Swipe fast across the bug with your finger or mouse"
          : playerState.isReady
            ? "Waiting for other player..."
            : isP2
              ? "Right Side Arena (Pink Blade)"
              : "Left Side Arena (Cyan Blade)";
      ctx.fillText(subtitle, 0, target.radius + 70);

      ctx.restore();
    }
  }

  private renderCountdown(ctx: CanvasRenderingContext2D, now: number): void {
    const remainingMs = Math.max(0, this.countdownEndTime - now);
    const beat = Math.max(1, Math.ceil(remainingMs / 1000));
    const subProgress = (remainingMs % 1000) / 1000;
    const scale = 0.9 + subProgress * 0.45;

    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(scale, scale);

    ctx.font = "900 132px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#22d3ee";
    ctx.shadowColor = "#22d3ee";
    ctx.shadowBlur = 32;
    ctx.fillText(String(beat), 0, 0);

    ctx.font = "700 22px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = "#e2e8f0";
    ctx.shadowBlur = 8;
    ctx.fillText(
      this.playerMode === "2p" ? "2P VERSUS — GET READY!" : "GET READY!",
      0,
      92,
    );

    ctx.restore();
  }

  private renderItem(
    ctx: CanvasRenderingContext2D,
    item: FlyingItem,
    now: number,
  ): void {
    const config = ITEM_CONFIG[item.type];
    const pulse =
      item.type === "URGENT_BUG" ? 1 + Math.sin(now * 0.018) * 0.08 : 1;

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);
    ctx.scale(pulse, pulse);

    // Outer glow aura
    const grad = ctx.createRadialGradient(
      0,
      0,
      item.radius * 0.25,
      0,
      0,
      item.radius * 1.45,
    );
    grad.addColorStop(0, config.glowColor);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, item.radius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Circular badge backing for crisp readability over webcam video
    ctx.beginPath();
    ctx.arc(0, 0, item.radius, 0, Math.PI * 2);
    ctx.fillStyle = config.bgColor;
    ctx.fill();

    if (item.type === "ANNUAL_LEAVE") {
      ctx.setLineDash([8, 6]);
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = config.ringColor;
    ctx.shadowColor = config.ringColor;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;

    this.drawItemIcon(ctx, item.type, item.radius);

    ctx.restore();
  }

  private drawItemIcon(
    ctx: CanvasRenderingContext2D,
    type: ItemType,
    radius: number,
  ): void {
    const config = ITEM_CONFIG[type];
    const img = this.itemImages.get(type);

    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const maxSize = radius * 1.35;
      const scale = Math.min(
        maxSize / img.naturalWidth,
        maxSize / img.naturalHeight,
      );
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      return;
    }

    ctx.font = `${Math.round(radius * 1.15)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(config.emoji, 0, 3);
  }

  private renderSlicedHalf(
    ctx: CanvasRenderingContext2D,
    half: SlicedHalf,
  ): void {
    const config = ITEM_CONFIG[half.type];

    ctx.save();
    ctx.globalAlpha = Math.max(0, half.alpha);
    ctx.translate(half.x, half.y);
    ctx.rotate(half.rotation);

    ctx.beginPath();
    if (half.side === -1) {
      ctx.rect(
        -half.radius - 10,
        -half.radius - 10,
        half.radius + 10,
        half.radius * 2 + 20,
      );
    } else {
      ctx.rect(0, -half.radius - 10, half.radius + 10, half.radius * 2 + 20);
    }
    ctx.clip();

    ctx.beginPath();
    ctx.arc(0, 0, half.radius, 0, Math.PI * 2);
    ctx.fillStyle = config.bgColor;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = config.ringColor;
    ctx.stroke();

    this.drawItemIcon(ctx, half.type, half.radius);

    ctx.restore();
  }

  private renderFloatingText(
    ctx: CanvasRenderingContext2D,
    ft: FloatingText,
  ): void {
    const progress = 1 - ft.life / ft.maxLife;
    const alpha = progress < 0.7 ? 1 : Math.max(0, (1 - progress) / 0.3);
    const popScale =
      progress < 0.15 ? ft.scale * (0.7 + (progress / 0.15) * 0.4) : ft.scale;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(ft.x, ft.y);
    ctx.scale(popScale, popScale);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = "900 30px system-ui, -apple-system, sans-serif";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(2, 6, 23, 0.9)";
    ctx.strokeText(ft.text, 0, 0);
    ctx.fillStyle = ft.color;
    ctx.shadowColor = ft.color;
    ctx.shadowBlur = 14;
    ctx.fillText(ft.text, 0, 0);

    if (ft.subtext) {
      ctx.shadowBlur = 0;
      ctx.font = "800 14px system-ui, -apple-system, sans-serif";
      ctx.strokeText(ft.subtext, 0, 26);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(ft.subtext, 0, 26);
    }

    ctx.restore();
  }

  private buildPlayerHudStats(
    playerIndex: PlayerIndex,
    now: number,
  ): PlayerHudStats {
    const p = this.players[playerIndex];
    return {
      playerIndex,
      score: p.score,
      bugsSliced: p.bugsSliced,
      maxCombo: p.maxCombo,
      boostTimeLeftMs:
        this.phase === "PLAYING" ? Math.max(0, p.boostEndTime - now) : 0,
      isReady: p.isReady,
      rewardTier: this.phase === "RESULT" ? getRewardTier(p.score) : null,
    };
  }

  private emitHud(now: number, force: boolean): void {
    if (!this.callbacks.onHudUpdate) return;
    if (!force && now - this.lastHudEmitTime < 80) return;

    const timeLeftMs =
      this.phase === "PLAYING"
        ? Math.max(0, this.roundEndTime - now)
        : this.phase === "IDLE" || this.phase === "COUNTDOWN"
          ? this.roundDurationMs
          : 0;

    const resultTimeLeftMs =
      this.phase === "RESULT" ? Math.max(0, this.resultEndTime - now) : 0;

    const countdownValue =
      this.phase === "COUNTDOWN"
        ? Math.max(1, Math.ceil((this.countdownEndTime - now) / 1000))
        : 0;

    const p0 = this.buildPlayerHudStats(0, now);
    const p1 = this.buildPlayerHudStats(1, now);

    const snapshot: GameHudSnapshot = {
      phase: this.phase,
      playerMode: this.playerMode,
      score: p0.score,
      timeLeftMs,
      countdownValue,
      boostTimeLeftMs: p0.boostTimeLeftMs,
      boostDurationMs: BOOST_DURATION_MS,
      resultTimeLeftMs,
      resultDurationMs: RESULT_DURATION_MS,
      bugsSliced: p0.bugsSliced,
      maxCombo: p0.maxCombo,
      rewardTier: p0.rewardTier,
      players: [p0, p1],
    };

    const key = `${snapshot.phase}|${snapshot.playerMode}|${p0.score}|${p1.score}|${p0.isReady}|${p1.isReady}|${Math.ceil(snapshot.timeLeftMs / 100)}|${snapshot.countdownValue}|${Math.ceil(p0.boostTimeLeftMs / 100)}|${Math.ceil(p1.boostTimeLeftMs / 100)}|${Math.ceil(snapshot.resultTimeLeftMs / 100)}`;
    if (!force && key === this.lastHudKey) return;

    this.lastHudKey = key;
    this.lastHudEmitTime = now;
    this.callbacks.onHudUpdate(snapshot);
  }
}
