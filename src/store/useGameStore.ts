import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { PlayerMode, RoundSummary } from "../engine/types";
import { DEFAULT_GAME_SETTINGS, type GameSettings } from "../types/booth";

export type InputMode = "webcam" | "mouse";

interface GameStoreState {
  inputMode: InputMode;
  playerMode: PlayerMode;
  isMuted: boolean;
  highScore: number;
  highScores: RoundSummary[];
  settings: GameSettings;
  setInputMode: (mode: InputMode) => void;
  toggleInputMode: () => void;
  setPlayerMode: (mode: PlayerMode) => void;
  togglePlayerMode: () => void;
  toggleMute: () => void;
  updateSettings: (partial: Partial<GameSettings>) => void;
  resetSettings: () => void;
  recordRound: (summary: RoundSummary) => boolean;
  deleteLocalHighScore: (timestamp: number) => void;
  clearHighScores: () => void;
}

const MAX_LEADERBOARD_ENTRIES = 10;

export const useGameStore = create<GameStoreState>()(
  persist(
    (set, get) => ({
      inputMode: "webcam",
      playerMode: "1p",
      isMuted: false,
      highScore: 0,
      highScores: [],
      settings: { ...DEFAULT_GAME_SETTINGS },
      setInputMode: (mode) => set({ inputMode: mode }),
      toggleInputMode: () =>
        set((state) => ({
          inputMode: state.inputMode === "webcam" ? "mouse" : "webcam",
        })),
      setPlayerMode: (mode) => set({ playerMode: mode }),
      togglePlayerMode: () =>
        set((state) => ({
          playerMode: state.playerMode === "1p" ? "2p" : "1p",
        })),
      toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),
      updateSettings: (partial) =>
        set((state) => ({
          settings: {
            ...state.settings,
            ...partial,
          },
        })),
      resetSettings: () => set({ settings: { ...DEFAULT_GAME_SETTINGS } }),
      recordRound: (summary) => {
        const prevHigh = get().highScore;
        const isNewHigh = summary.score > prevHigh;
        const nextHigh = Math.max(prevHigh, summary.score);
        const nextList = [...get().highScores, summary]
          .sort((a, b) => b.score - a.score || b.timestamp - a.timestamp)
          .slice(0, MAX_LEADERBOARD_ENTRIES);

        set({
          highScore: nextHigh,
          highScores: nextList,
        });
        return isNewHigh;
      },
      deleteLocalHighScore: (timestamp) =>
        set((state) => {
          const nextList = state.highScores.filter(
            (item) => item.timestamp !== timestamp,
          );
          const nextHigh = nextList[0]?.score ?? 0;
          return {
            highScores: nextList,
            highScore: nextHigh,
          };
        }),
      clearHighScores: () => set({ highScore: 0, highScores: [] }),
    }),
    {
      name: "bug-slicer-booth-v1",
      partialize: (state) => ({
        playerMode: state.playerMode,
        isMuted: state.isMuted,
        highScore: state.highScore,
        highScores: state.highScores,
        settings: state.settings,
      }),
    },
  ),
);
