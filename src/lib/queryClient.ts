import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity, // Kept fresh in real time via WebSocket STATE_SYNC
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});
