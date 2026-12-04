import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { boothQueryKeys, fetchBoothState } from "../lib/api";
import { useGameStore } from "../store/useGameStore";
import {
  DEFAULT_GAME_SETTINGS,
  type BoothState,
  type ClientToServerMessage,
  type GameSettings,
  type LeaderboardEntry,
  type QueuePlayer,
  type ScoreSubmitPayload,
  type ServerToClientMessage,
} from "../types/booth";

export type ConnectionStatus = "connecting" | "connected" | "offline";

export interface UseBoothSyncOptions {
  /** Called whenever the server broadcasts a FORCE_RESET event */
  onForceReset?: () => void;
}

export interface UseBoothSyncResult {
  connectionStatus: ConnectionStatus;
  isConnected: boolean;
  wsUrl: string;
  queue: QueuePlayer[];
  currentPlayer: QueuePlayer | null;
  leaderboard: LeaderboardEntry[];
  settings: GameSettings;
  lanIps: string[];
  addToQueue: (nickname: string) => boolean;
  removeFromQueue: (id: string) => boolean;
  nextInQueue: () => boolean;
  submitScore: (payload: ScoreSubmitPayload) => boolean;
  deleteLeaderboardEntry: (id: string) => boolean;
  clearLeaderboard: () => boolean;
  updateSettings: (partial: Partial<GameSettings>) => boolean;
  forceReset: (options?: {
    clearQueue?: boolean;
    clearLeaderboard?: boolean;
  }) => boolean;
  requestSync: () => boolean;
}

const INITIAL_STATE: BoothState = {
  queue: [],
  leaderboard: [],
  settings: { ...DEFAULT_GAME_SETTINGS },
  lanIps: [],
  updatedAt: 0,
};

function buildWsUrl(): string {
  const explicitUrl = import.meta.env.VITE_WS_URL as string | undefined;
  if (explicitUrl) {
    return explicitUrl;
  }

  if (typeof window === "undefined") {
    return "ws://localhost:5173/ws";
  }

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

export function useBoothSync(
  options: UseBoothSyncOptions = {},
): UseBoothSyncResult {
  const { onForceReset } = options;

  const wsUrl = buildWsUrl();
  const queryClient = useQueryClient();
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("connecting");

  const wsRef = useRef<WebSocket | null>(null);
  const onForceResetRef = useRef(onForceReset);
  onForceResetRef.current = onForceReset;

  const updateLocalSettings = useGameStore((s) => s.updateSettings);
  const localSettings = useGameStore((s) => s.settings);

  // Hydrate initial state via Hono GET /api/state and share cache across components
  const { data: boothState = INITIAL_STATE } = useQuery<BoothState>({
    queryKey: boothQueryKeys.state,
    queryFn: fetchBoothState,
    placeholderData: INITIAL_STATE,
  });

  // Sync fetched settings into local Zustand store as fallback
  useEffect(() => {
    if (boothState.updatedAt > 0 && boothState.settings) {
      updateLocalSettings(boothState.settings);
    }
  }, [boothState.updatedAt, boothState.settings, updateLocalSettings]);

  // Real-time WebSocket stream pushing STATE_SYNC directly into TanStack Query cache
  useEffect(() => {
    let isUnmounted = false;
    let reconnectTimer: number | null = null;
    let retryAttempt = 0;

    const connect = () => {
      if (isUnmounted) return;

      setConnectionStatus((prev) =>
        prev === "connected" ? "connected" : "connecting",
      );

      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        setConnectionStatus("offline");
        scheduleReconnect();
        return;
      }

      wsRef.current = socket;

      socket.onopen = () => {
        if (isUnmounted) {
          socket.close();
          return;
        }
        retryAttempt = 0;
        setConnectionStatus("connected");
        const syncMsg: ClientToServerMessage = { type: "STATE_SYNC" };
        socket.send(JSON.stringify(syncMsg));
      };

      socket.onmessage = (event) => {
        if (isUnmounted) return;
        try {
          const msg = JSON.parse(String(event.data)) as ServerToClientMessage;
          if (msg.type === "STATE_SYNC" && msg.payload) {
            queryClient.setQueryData<BoothState>(
              boothQueryKeys.state,
              msg.payload,
            );
            if (msg.payload.settings) {
              updateLocalSettings(msg.payload.settings);
            }
          } else if (msg.type === "FORCE_RESET") {
            onForceResetRef.current?.();
          }
        } catch {
          // Ignore malformed messages
        }
      };

      socket.onerror = () => {
        // onclose handles state transition & reconnect
      };

      socket.onclose = () => {
        if (wsRef.current === socket) {
          wsRef.current = null;
        }
        if (isUnmounted) return;
        setConnectionStatus("offline");
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (isUnmounted || reconnectTimer !== null) return;
      const delayMs = Math.min(5000, 1000 * Math.pow(1.5, retryAttempt));
      retryAttempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delayMs);
    };

    connect();

    return () => {
      isUnmounted = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [wsUrl, queryClient, updateLocalSettings]);

  const sendMessage = useCallback((message: ClientToServerMessage): boolean => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    socket.send(JSON.stringify(message));
    return true;
  }, []);

  const addToQueue = useCallback(
    (nickname: string) =>
      sendMessage({
        type: "QUEUE_ADD",
        payload: { nickname: nickname.trim() },
      }),
    [sendMessage],
  );

  const removeFromQueue = useCallback(
    (id: string) => sendMessage({ type: "QUEUE_REMOVE", payload: { id } }),
    [sendMessage],
  );

  const nextInQueue = useCallback(
    () => sendMessage({ type: "QUEUE_NEXT" }),
    [sendMessage],
  );

  const submitScore = useCallback(
    (payload: ScoreSubmitPayload) =>
      sendMessage({ type: "SCORE_SUBMIT", payload }),
    [sendMessage],
  );

  const deleteLeaderboardEntry = useCallback(
    (id: string) =>
      sendMessage({ type: "LEADERBOARD_DELETE", payload: { id } }),
    [sendMessage],
  );

  const clearLeaderboard = useCallback(
    () => sendMessage({ type: "LEADERBOARD_CLEAR" }),
    [sendMessage],
  );

  const updateSettings = useCallback(
    (partial: Partial<GameSettings>) => {
      updateLocalSettings(partial);
      return sendMessage({ type: "SETTINGS_UPDATE", payload: partial });
    },
    [sendMessage, updateLocalSettings],
  );

  const forceReset = useCallback(
    (opts?: { clearQueue?: boolean; clearLeaderboard?: boolean }) =>
      sendMessage({ type: "FORCE_RESET", payload: opts }),
    [sendMessage],
  );

  const requestSync = useCallback(
    () => sendMessage({ type: "STATE_SYNC" }),
    [sendMessage],
  );

  return {
    connectionStatus,
    isConnected: connectionStatus === "connected",
    wsUrl,
    queue: boothState.queue,
    currentPlayer: boothState.queue[0] ?? null,
    leaderboard: boothState.leaderboard,
    settings:
      connectionStatus === "connected" ? boothState.settings : localSettings,
    lanIps: boothState.lanIps ?? [],
    addToQueue,
    removeFromQueue,
    nextInQueue,
    submitScore,
    deleteLeaderboardEntry,
    clearLeaderboard,
    updateSettings,
    forceReset,
    requestSync,
  };
}
