import { create } from 'zustand';

export type InputMode = 'webcam' | 'mouse';

interface GameState {
  inputMode: InputMode;
  setInputMode: (mode: InputMode) => void;
  toggleInputMode: () => void;
}

export const useGameStore = create<GameState>((set) => ({
  inputMode: 'webcam',
  setInputMode: (mode) => set({ inputMode: mode }),
  toggleInputMode: () =>
    set((state) => ({
      inputMode: state.inputMode === 'webcam' ? 'mouse' : 'webcam',
    })),
}));
