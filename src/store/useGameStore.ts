import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { RoundSummary } from '../engine/types';

export type InputMode = 'webcam' | 'mouse';

interface GameStoreState {
  inputMode: InputMode;
  isMuted: boolean;
  highScore: number;
  highScores: RoundSummary[];
  setInputMode: (mode: InputMode) => void;
  toggleInputMode: () => void;
  toggleMute: () => void;
  recordRound: (summary: RoundSummary) => boolean;
  clearHighScores: () => void;
}

const MAX_LEADERBOARD_ENTRIES = 5;

export const useGameStore = create<GameStoreState>()(
  persist(
    (set, get) => ({
      inputMode: 'webcam',
      isMuted: false,
      highScore: 0,
      highScores: [],
      setInputMode: (mode) => set({ inputMode: mode }),
      toggleInputMode: () =>
        set((state) => ({
          inputMode: state.inputMode === 'webcam' ? 'mouse' : 'webcam',
        })),
      toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),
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
      clearHighScores: () => set({ highScore: 0, highScores: [] }),
    }),
    {
      name: 'bug-slicer-booth-v1',
      partialize: (state) => ({
        isMuted: state.isMuted,
        highScore: state.highScore,
        highScores: state.highScores,
      }),
    },
  ),
);
