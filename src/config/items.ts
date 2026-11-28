import type { ItemType } from "../engine/types";

export interface ItemVisualConfig {
  label: string;
  emoji: string;
  /** Optional SVG/image path under public/ (e.g. '/assets/items/fire.svg') */
  imageSrc?: string;
  radius: number;
  points: number;
  /** Circular badge background color behind the item icon (hex, rgba, or 'transparent') */
  bgColor: string;
  glowColor: string;
  ringColor: string;
  particleColors: readonly string[];
  legendText: string;
  legendColorClass: string;
}

/**
 * Single source of truth for all game items.
 * Edit emoji, imageSrc, points, colors, or legend text here to update every screen.
 */
export const ITEM_CONFIG: Record<ItemType, ItemVisualConfig> = {
  NORMAL_BUG: {
    label: "Normal Bug",
    emoji: "🐛",
    radius: 44,
    points: 10,
    bgColor: "rgba(15, 23, 42, 0.78)",
    glowColor: "rgba(52, 211, 153, 0.45)",
    ringColor: "#34d399",
    particleColors: ["#34d399", "#6ee7b7", "#a7f3d0", "#fef08a"],
    legendText: "+10",
    legendColorClass: "text-emerald-300",
  },
  URGENT_BUG: {
    label: "Urgent Bug",
    emoji: "🔥",
    imageSrc: "/assets/items/fire.svg",
    radius: 34,
    points: 30,
    bgColor: "rgba(15, 23, 42, 0.78)",
    glowColor: "rgba(251, 146, 60, 0.55)",
    ringColor: "#fb923c",
    particleColors: ["#fb923c", "#f97316", "#fde047", "#ef4444"],
    legendText: "+30 Fast",
    legendColorClass: "text-orange-300",
  },
  COFFEE_BOOST: {
    label: "Coffee Boost",
    emoji: "☕",
    radius: 42,
    points: 0,
    bgColor: "rgba(15, 23, 42, 0.78)",
    glowColor: "rgba(251, 191, 36, 0.55)",
    ringColor: "#fbbf24",
    particleColors: ["#fbbf24", "#fde68a", "#ffffff", "#f59e0b"],
    legendText: "2x Score (5s)",
    legendColorClass: "text-amber-300",
  },
  ANNUAL_LEAVE: {
    label: "Annual Leave",
    emoji: "🏖️",
    radius: 45,
    points: -30,
    bgColor: "rgba(69, 10, 26, 0.85)",
    glowColor: "rgba(244, 63, 94, 0.5)",
    ringColor: "#f43f5e",
    particleColors: ["#f43f5e", "#fb7185", "#fda4af", "#ffffff"],
    legendText: "-30 Avoid!",
    legendColorClass: "text-rose-400",
  },
};

export const ITEM_ORDER: readonly ItemType[] = [
  "NORMAL_BUG",
  "URGENT_BUG",
  "COFFEE_BOOST",
  "ANNUAL_LEAVE",
] as const;
