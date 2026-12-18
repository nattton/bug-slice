import type { TrackedFinger } from "../hooks/useHandTracking";
import type {
  BladeSegment,
  PlayerIndex,
  PlayerMode,
  TrailPoint,
} from "./types";

export interface BladeTrailOptions {
  /** Number of fingertip positions kept per hand (8–10) */
  maxPoints?: number;
  /** Minimum movement velocity in px/sec required to trigger a slice */
  sliceVelocityThreshold?: number;
  /** Max lifetime of a trail point in ms before fading away */
  maxPointAgeMs?: number;
  /** Max jump distance (px) before resetting a hand's trail to avoid teleport slices */
  maxJumpDistancePx?: number;
}

const HAND_PALETTES = [
  {
    core: "#ecfeff",
    glow: "#22d3ee",
    outer: "rgba(34, 211, 238, 0.35)",
  },
  {
    core: "#fdf2f8",
    glow: "#f472b6",
    outer: "rgba(244, 114, 182, 0.35)",
  },
];

/**
 * Exact Line-Segment to Circle Intersection test.
 * Returns true if the segment from (x1, y1) to (x2, y2) intersects
 * a circle centered at (cx, cy) with the given radius.
 */
export function lineCircleIntersects(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    const distSq = (cx - x1) * (cx - x1) + (cy - y1) * (cy - y1);
    return distSq <= radius * radius;
  }

  let t = ((cx - x1) * dx + (cy - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;

  const closestX = x1 + t * dx;
  const closestY = y1 + t * dy;
  const distX = cx - closestX;
  const distY = cy - closestY;

  return distX * distX + distY * distY <= radius * radius;
}

export class BladeTrail {
  private readonly maxPoints: number;
  private sliceVelocityThreshold: number;
  private readonly maxPointAgeMs: number;
  private readonly maxJumpDistancePx: number;

  private readonly trails = new Map<number, TrailPoint[]>();

  constructor(options: BladeTrailOptions = {}) {
    this.maxPoints = options.maxPoints ?? 10;
    this.sliceVelocityThreshold = options.sliceVelocityThreshold ?? 480;
    this.maxPointAgeMs = options.maxPointAgeMs ?? 170;
    this.maxJumpDistancePx = options.maxJumpDistancePx ?? 420;
  }

  public getVelocityThreshold(): number {
    return this.sliceVelocityThreshold;
  }

  public setVelocityThreshold(threshold: number): void {
    this.sliceVelocityThreshold = Math.max(100, Math.min(2000, threshold));
  }

  /**
   * Returns latest velocity (px/s) per active hand for calibration Debug HUD.
   */
  public getHandVelocities(): Array<{
    handId: number;
    velocity: number;
    isSlicing: boolean;
  }> {
    const result: Array<{
      handId: number;
      velocity: number;
      isSlicing: boolean;
    }> = [];
    for (const [handId, points] of this.trails.entries()) {
      const latest = points[points.length - 1];
      if (!latest) continue;
      result.push({
        handId,
        velocity: latest.velocity,
        isSlicing: latest.velocity >= this.sliceVelocityThreshold,
      });
    }
    return result.sort((a, b) => a.handId - b.handId);
  }

  public clear(): void {
    this.trails.clear();
  }

  private getPlayerIndexForX(
    x: number,
    playerMode: PlayerMode,
    viewportWidth: number,
  ): PlayerIndex {
    if (playerMode === "1p") return 0;
    return x < viewportWidth / 2 ? 0 : 1;
  }

  /**
   * Updates stored trails for all tracked hands and returns active slicing segments
   * whose velocity exceeds `sliceVelocityThreshold`.
   */
  public update(
    hands: readonly TrackedFinger[],
    now: number,
    playerMode: PlayerMode = "1p",
    viewportWidth = 1280,
  ): BladeSegment[] {
    const activeSegments: BladeSegment[] = [];
    const seenHandIds = new Set<number>();

    for (const hand of hands) {
      seenHandIds.add(hand.id);
      let points = this.trails.get(hand.id);
      if (!points) {
        points = [];
        this.trails.set(hand.id, points);
      }

      // Prune stale points
      while (points.length > 0 && now - points[0].time > this.maxPointAgeMs) {
        points.shift();
      }

      const prev = points[points.length - 1];
      let velocity = 0;

      if (prev) {
        const dtSec = Math.max((now - prev.time) / 1000, 1 / 240);
        const dx = hand.x - prev.x;
        const dy = hand.y - prev.y;
        const dist = Math.hypot(dx, dy);

        // Guard against sudden hand-ID swaps or teleporting across the viewport
        if (dist > this.maxJumpDistancePx && now - prev.time > 40) {
          points.length = 0;
        } else {
          velocity = dist / dtSec;

          if (velocity >= this.sliceVelocityThreshold && dist > 2) {
            activeSegments.push({
              x1: prev.x,
              y1: prev.y,
              x2: hand.x,
              y2: hand.y,
              velocity,
              handId: hand.id,
              playerIndex: this.getPlayerIndexForX(
                hand.x,
                playerMode,
                viewportWidth,
              ),
            });
          }
        }
      }

      points.push({
        x: hand.x,
        y: hand.y,
        time: now,
        velocity,
      });

      while (points.length > this.maxPoints) {
        points.shift();
      }
    }

    // Fade out trails for hands not currently visible
    for (const [handId, points] of this.trails.entries()) {
      if (!seenHandIds.has(handId)) {
        while (points.length > 0 && now - points[0].time > this.maxPointAgeMs) {
          points.shift();
        }
        if (points.length === 0) {
          this.trails.delete(handId);
        }
      }
    }

    return activeSegments;
  }

  /**
   * Renders tapered glowing blade trails and fingertip cursors on the canvas.
   * In 2P mode, colors each blade by its arena side (Left = P1 Cyan, Right = P2 Pink).
   */
  public render(
    ctx: CanvasRenderingContext2D,
    now: number,
    playerMode: PlayerMode = "1p",
    viewportWidth = 1280,
  ): void {
    const pulse = 1 + Math.sin(now * 0.008) * 0.12;

    for (const [handId, points] of this.trails.entries()) {
      if (points.length === 0) continue;

      const latest = points[points.length - 1];
      const paletteIndex =
        playerMode === "2p"
          ? this.getPlayerIndexForX(latest.x, playerMode, viewportWidth)
          : handId % HAND_PALETTES.length;
      const palette = HAND_PALETTES[paletteIndex];
      const isSlicing = latest.velocity >= this.sliceVelocityThreshold;

      // Render tapered blade trail segments
      if (points.length >= 2) {
        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        for (let i = 1; i < points.length; i++) {
          const p0 = points[i - 1];
          const p1 = points[i];
          const ageFactor = Math.max(
            0,
            1 - (now - p1.time) / this.maxPointAgeMs,
          );
          const progress = i / (points.length - 1);
          const speedBoost =
            p1.velocity >= this.sliceVelocityThreshold ? 1.35 : 0.65;

          const outerWidth = Math.max(
            1.5,
            progress * 16 * speedBoost * ageFactor,
          );
          const coreWidth = Math.max(
            0.8,
            progress * 6 * speedBoost * ageFactor,
          );

          // Outer glow stroke
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = palette.glow;
          ctx.globalAlpha = Math.min(
            0.9,
            progress * ageFactor * (isSlicing ? 0.95 : 0.45),
          );
          ctx.lineWidth = outerWidth;
          ctx.shadowColor = palette.glow;
          ctx.shadowBlur = isSlicing ? 22 : 10;
          ctx.stroke();

          // Hot white inner blade core
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = palette.core;
          ctx.globalAlpha = Math.min(
            1,
            progress * ageFactor * (isSlicing ? 1 : 0.5),
          );
          ctx.lineWidth = coreWidth;
          ctx.shadowBlur = 6;
          ctx.stroke();
        }

        ctx.restore();
      }

      // Render fingertip indicator dot (brighter & sharper when slicing)
      ctx.save();
      const outerRadius = (isSlicing ? 28 : 22) * pulse;
      const gradient = ctx.createRadialGradient(
        latest.x,
        latest.y,
        2,
        latest.x,
        latest.y,
        outerRadius,
      );
      gradient.addColorStop(0, palette.glow);
      gradient.addColorStop(0.5, palette.outer);
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");

      ctx.beginPath();
      ctx.arc(latest.x, latest.y, outerRadius, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(latest.x, latest.y, isSlicing ? 8 : 6, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = palette.glow;
      ctx.shadowBlur = isSlicing ? 24 : 14;
      ctx.fill();
      ctx.restore();
    }
  }
}
