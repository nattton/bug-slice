import {
  Activity,
  AlertTriangle,
  Camera,
  Coffee,
  Crown,
  Hand,
  Loader2,
  MousePointer2,
  RotateCcw,
  Timer,
  Trophy,
  User,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ItemIcon } from "../components/ItemIcon";
import { ITEM_CONFIG, ITEM_ORDER } from "../config/items";
import { GameEngine } from "../engine/GameEngine";
import { SoundManager } from "../engine/SoundManager";
import type { GameHudSnapshot } from "../engine/types";
import { useBoothSync } from "../hooks/useBoothSync";
import { useHandTracking } from "../hooks/useHandTracking";
import { useGameStore } from "../store/useGameStore";
import type { QueuePlayer } from "../types/booth";

const INITIAL_HUD: GameHudSnapshot = {
  phase: "IDLE",
  score: 0,
  timeLeftMs: 35_000,
  countdownValue: 0,
  boostTimeLeftMs: 0,
  boostDurationMs: 5_000,
  resultTimeLeftMs: 0,
  resultDurationMs: 8_000,
  bugsSliced: 0,
  maxCombo: 0,
  rewardTier: null,
};

interface DebugTelemetry {
  fps: number;
  inferenceMs: number;
  sliceVelocityThreshold: number;
  activeItems: number;
  handVelocities: Array<{
    handId: number;
    velocity: number;
    isSlicing: boolean;
  }>;
}

const INITIAL_DEBUG: DebugTelemetry = {
  fps: 60,
  inferenceMs: 0,
  sliceVelocityThreshold: 480,
  activeItems: 0,
  handVelocities: [],
};

export function GameScreen() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const soundRef = useRef<SoundManager | null>(null);

  const localHighScore = useGameStore((s) => s.highScore);
  const localHighScores = useGameStore((s) => s.highScores);
  const isMuted = useGameStore((s) => s.isMuted);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const recordRound = useGameStore((s) => s.recordRound);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [showDebugHud, setShowDebugHud] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [debugTelemetry, setDebugTelemetry] =
    useState<DebugTelemetry>(INITIAL_DEBUG);

  // Local player name input for standalone or walk-in play directly on /game
  const [localPlayerName, setLocalPlayerName] = useState("");
  const localPlayerNameRef = useRef(localPlayerName);
  localPlayerNameRef.current = localPlayerName;

  const showDebugHudRef = useRef(showDebugHud);
  showDebugHudRef.current = showDebugHud;

  const handleForceReset = useCallback(() => {
    engineRef.current?.resetToIdle();
  }, []);

  const {
    connectionStatus,
    isConnected,
    wsUrl,
    currentPlayer,
    leaderboard,
    settings,
    submitScore,
  } = useBoothSync({
    onForceReset: handleForceReset,
  });

  // Keep refs to sync state so the long-lived GameEngine callbacks always see fresh values
  const isConnectedRef = useRef(isConnected);
  isConnectedRef.current = isConnected;

  const currentPlayerRef = useRef<QueuePlayer | null>(currentPlayer);
  currentPlayerRef.current = currentPlayer;

  const submitScoreRef = useRef(submitScore);
  submitScoreRef.current = submitScore;

  // Snapshot the player who started the current round so mid-round queue edits don't misattribute scores
  const activeRoundPlayerRef = useRef<{
    id?: string;
    nickname: string;
    fromQueue: boolean;
  } | null>(null);

  const [lastRoundPlayer, setLastRoundPlayer] = useState<{
    nickname: string;
  } | null>(null);

  const {
    hands,
    handsRef,
    inferenceTimeMsRef,
    inputMode,
    toggleInputMode,
    retryWebcam,
    isLoading,
    isReady,
    error,
  } = useHandTracking(videoRef);

  // Sync mute state to SoundManager
  useEffect(() => {
    soundRef.current?.setMuted(isMuted);
  }, [isMuted]);

  // Apply live calibration settings to GameEngine whenever they change
  useEffect(() => {
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Global 'D' (Debug HUD), 'L' (Leaderboard), and 'Escape' shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.key === "Escape") {
        setShowLeaderboard(false);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "d" || event.key === "D") {
        setShowDebugHud((prev) => !prev);
      } else if (event.key === "l" || event.key === "L") {
        setShowLeaderboard((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Unlock Web Audio API on first user gesture
  useEffect(() => {
    const unlockAudio = () => {
      soundRef.current?.unlock();
    };
    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio, { passive: true });
    window.addEventListener("touchstart", unlockAudio, { passive: true });

    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
      window.removeEventListener("touchstart", unlockAudio);
    };
  }, []);

  // Main 60fps HTML5 Canvas Game Engine loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const sound = new SoundManager();
    sound.setMuted(useGameStore.getState().isMuted);
    soundRef.current = sound;

    let prevPhase: GameHudSnapshot["phase"] = "IDLE";

    const engine = new GameEngine(sound, {
      onHudUpdate: (snapshot) => {
        if (prevPhase === "IDLE" && snapshot.phase === "COUNTDOWN") {
          const queued = isConnectedRef.current
            ? currentPlayerRef.current
            : null;
          const typedName = localPlayerNameRef.current.trim();
          activeRoundPlayerRef.current = queued
            ? {
                id: queued.id,
                nickname: queued.nickname,
                fromQueue: true,
              }
            : {
                nickname: typedName || "Guest",
                fromQueue: false,
              };
          setIsNewRecord(false);
          setShowLeaderboard(false);
        } else if (snapshot.phase === "IDLE") {
          activeRoundPlayerRef.current = null;
          setIsNewRecord(false);
        }

        prevPhase = snapshot.phase;
        setHud(snapshot);
      },
      onRoundEnd: (summary) => {
        const roundPlayer = activeRoundPlayerRef.current ?? {
          nickname: "Guest",
          fromQueue: false,
        };

        const beatLocalHigh = recordRound({
          ...summary,
          nickname: roundPlayer.nickname,
        });
        setIsNewRecord(beatLocalHigh && summary.score > 0);

        setLastRoundPlayer({
          nickname: roundPlayer.nickname,
        });

        if (isConnectedRef.current) {
          submitScoreRef.current({
            playerId: roundPlayer.id,
            nickname: roundPlayer.nickname,
            score: summary.score,
            bugsSliced: summary.bugsSliced,
            maxCombo: summary.maxCombo,
            tier: summary.rewardTier.label,
            advanceQueue: roundPlayer.fromQueue,
          });
        }
      },
    });

    engine.applySettings(useGameStore.getState().settings);
    engineRef.current = engine;

    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      engine.setViewport(width, height);
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    let frameId = 0;
    let lastTime = performance.now();
    let fpsFrames = 0;
    let fpsWindowStart = lastTime;
    let currentFps = 60;
    let lastDebugEmit = 0;

    const loop = (now: number) => {
      const dtSec = Math.max(0.001, (now - lastTime) / 1000);
      lastTime = now;

      fpsFrames += 1;
      if (now - fpsWindowStart >= 500) {
        currentFps = Math.round((fpsFrames * 1000) / (now - fpsWindowStart));
        fpsFrames = 0;
        fpsWindowStart = now;
      }

      engine.update(dtSec, now, handsRef.current ?? []);
      engine.render(ctx, now);

      if (showDebugHudRef.current && now - lastDebugEmit >= 100) {
        lastDebugEmit = now;
        const metrics = engine.getDebugMetrics();
        setDebugTelemetry({
          fps: currentFps,
          inferenceMs: inferenceTimeMsRef.current ?? 0,
          sliceVelocityThreshold: metrics.sliceVelocityThreshold,
          activeItems: metrics.activeItems,
          handVelocities: metrics.handVelocities,
        });
      }

      frameId = window.requestAnimationFrame(loop);
    };

    frameId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", resizeCanvas);
      sound.dispose();
      soundRef.current = null;
      engineRef.current = null;
    };
  }, [handsRef, inferenceTimeMsRef, recordRound]);

  const syncedBest = leaderboard[0]?.score ?? 0;
  const displayBest = Math.max(localHighScore, syncedBest);

  const displayLeaderboard = isConnected
    ? leaderboard.map((entry) => ({
        key: entry.id,
        nickname: entry.nickname,
        score: entry.score,
        bugsSliced: entry.bugsSliced,
        tier: entry.tier,
      }))
    : localHighScores.map((entry) => ({
        key: String(entry.timestamp),
        nickname: entry.nickname || "Guest",
        score: entry.score,
        bugsSliced: entry.bugsSliced,
        tier: entry.rewardTier.label,
      }));

  const displayedPlayer =
    (hud.phase === "PLAYING" || hud.phase === "COUNTDOWN") &&
    activeRoundPlayerRef.current
      ? activeRoundPlayerRef.current
      : isConnected && currentPlayer
        ? {
            nickname: currentPlayer.nickname,
          }
        : {
            nickname: localPlayerName.trim() || "Guest",
          };

  const timeLeftSec = Math.ceil(hud.timeLeftMs / 1000);
  const isUrgentTime = hud.phase === "PLAYING" && hud.timeLeftMs <= 5_000;
  const isBoostActive = hud.phase === "PLAYING" && hud.boostTimeLeftMs > 0;
  const boostPercent = isBoostActive
    ? Math.min(100, (hud.boostTimeLeftMs / hud.boostDurationMs) * 100)
    : 0;
  const resultPercent =
    hud.phase === "RESULT"
      ? Math.min(100, (hud.resultTimeLeftMs / hud.resultDurationMs) * 100)
      : 0;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {/* Fullscreen mirrored webcam feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 h-full w-full -scale-x-100 object-cover transition-opacity duration-300 ${
          inputMode === "webcam" && isReady ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Subtle dark vignette over webcam for high-contrast game legibility */}
      {inputMode === "webcam" && isReady && (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/45 via-transparent to-slate-950/55" />
      )}

      {/* Subtle grid background in Mouse Dev Fallback mode */}
      {inputMode === "mouse" && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.18) 1px, transparent 0)",
            backgroundSize: "32px 32px",
          }}
        />
      )}

      {/* Fullscreen 60fps HTML5 Canvas game engine */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Top-left controls & status */}
      <div className="pointer-events-auto absolute top-4 left-4 z-10 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/80 px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-lg backdrop-blur-md">
          {inputMode === "webcam" ? (
            <Camera className="h-3.5 w-3.5 text-cyan-400" />
          ) : (
            <MousePointer2 className="h-3.5 w-3.5 text-amber-400" />
          )}
          <span>{inputMode === "webcam" ? "Webcam" : "Mouse Mode"}</span>
        </div>

        <button
          type="button"
          onClick={toggleInputMode}
          className="cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-300 backdrop-blur-md transition hover:border-cyan-400/60 hover:text-white"
        >
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">
            M
          </kbd>{" "}
          Mode
        </button>

        <button
          type="button"
          onClick={() => setShowDebugHud((prev) => !prev)}
          className={`cursor-pointer rounded-full border px-3 py-2 text-xs font-medium backdrop-blur-md transition ${
            showDebugHud
              ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
              : "border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-cyan-400/60 hover:text-white"
          }`}
        >
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">
            D
          </kbd>{" "}
          Debug
        </button>

        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? "Unmute sound effects" : "Mute sound effects"}
          className="cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/80 p-2 text-slate-300 backdrop-blur-md transition hover:border-cyan-400/60 hover:text-white"
        >
          {isMuted ? (
            <VolumeX className="h-4 w-4 text-rose-400" />
          ) : (
            <Volume2 className="h-4 w-4 text-emerald-400" />
          )}
        </button>

        <div className="flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-300 backdrop-blur-md">
          <Hand className="h-3.5 w-3.5 text-cyan-400" />
          <span>{hands.length}/2</span>
        </div>

        <div
          className={`flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold backdrop-blur-md ${
            isConnected
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : "border-slate-700/80 bg-slate-900/80 text-slate-400"
          }`}
        >
          {isConnected ? (
            <Wifi className="h-3.5 w-3.5" />
          ) : (
            <WifiOff className="h-3.5 w-3.5" />
          )}
          <span>{isConnected ? "Booth Sync" : "Standalone"}</span>
        </div>
      </div>

      {/* Top-right Player + Clickable Leaderboard / High Score pill */}
      <div className="pointer-events-auto absolute top-4 right-4 z-10 flex items-center gap-2">
        <div className="flex items-center gap-2 rounded-full border border-cyan-400/35 bg-slate-900/85 px-4 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-md">
          <User className="h-3.5 w-3.5 text-cyan-400" />
          <span className="font-extrabold">{displayedPlayer.nickname}</span>
        </div>

        <button
          type="button"
          onClick={() => setShowLeaderboard((prev) => !prev)}
          className={`flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold shadow-lg backdrop-blur-md transition ${
            showLeaderboard
              ? "border-amber-400 bg-amber-500/25 text-amber-200"
              : "border-amber-400/40 bg-slate-900/85 text-amber-300 hover:border-amber-400 hover:bg-amber-500/15"
          }`}
        >
          <Trophy className="h-4 w-4 text-amber-400" />
          <span>BEST: {displayBest}</span>
          <kbd className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
            L
          </kbd>
        </button>
      </div>

      {/* Calibration Debug HUD (toggled with 'D' key) */}
      {showDebugHud && (
        <aside className="pointer-events-none absolute top-16 left-4 z-20 w-76 rounded-2xl border border-cyan-500/40 bg-slate-950/88 p-4 font-mono text-xs text-slate-200 shadow-2xl backdrop-blur-md">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="flex items-center gap-1.5 font-bold text-cyan-300">
              <Activity className="h-4 w-4" /> CALIBRATION DEBUG
            </span>
            <span className="text-[10px] text-slate-400">Key: D</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-slate-900/90 px-2.5 py-2">
              <p className="text-[10px] text-slate-400">FPS</p>
              <p
                className={`text-base font-black ${
                  debugTelemetry.fps >= 50
                    ? "text-emerald-300"
                    : debugTelemetry.fps >= 30
                      ? "text-amber-300"
                      : "text-rose-400"
                }`}
              >
                {debugTelemetry.fps}
              </p>
            </div>
            <div className="rounded-lg bg-slate-900/90 px-2.5 py-2">
              <p className="text-[10px] text-slate-400">MediaPipe Infer</p>
              <p className="text-base font-black text-cyan-300">
                {inputMode === "webcam"
                  ? `${debugTelemetry.inferenceMs.toFixed(1)} ms`
                  : "Mouse"}
              </p>
            </div>
          </div>

          <div className="mt-2.5 space-y-1 rounded-lg bg-slate-900/90 px-2.5 py-2 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-400">WebSocket</span>
              <span
                className={
                  connectionStatus === "connected"
                    ? "font-bold text-emerald-300"
                    : connectionStatus === "connecting"
                      ? "font-bold text-amber-300"
                      : "font-bold text-rose-400"
                }
              >
                {connectionStatus.toUpperCase()}
              </span>
            </div>
            <div className="truncate text-[10px] text-slate-500">{wsUrl}</div>
            <div className="flex justify-between pt-1">
              <span className="text-slate-400">Slice Threshold</span>
              <span className="text-cyan-300">
                {debugTelemetry.sliceVelocityThreshold} px/s
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Round / Spawn</span>
              <span className="text-slate-200">
                {settings.gameDurationSec}s •{" "}
                {settings.spawnRateMultiplier.toFixed(1)}x
              </span>
            </div>
          </div>

          {/* Live per-hand velocity bars */}
          <div className="mt-2.5 space-y-2 rounded-lg bg-slate-900/90 px-2.5 py-2">
            <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              Hand Velocity (px/s)
            </p>
            {debugTelemetry.handVelocities.length === 0 ? (
              <p className="text-[11px] text-slate-500">No hands tracked</p>
            ) : (
              debugTelemetry.handVelocities.map((h) => {
                const maxScale = Math.max(
                  1200,
                  debugTelemetry.sliceVelocityThreshold * 1.5,
                );
                const pct = Math.min(100, (h.velocity / maxScale) * 100);
                const threshPct = Math.min(
                  100,
                  (debugTelemetry.sliceVelocityThreshold / maxScale) * 100,
                );
                return (
                  <div key={h.handId} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span
                        className={
                          h.handId === 0 ? "text-cyan-300" : "text-pink-300"
                        }
                      >
                        Hand #{h.handId + 1}
                      </span>
                      <span
                        className={
                          h.isSlicing
                            ? "font-bold text-emerald-300"
                            : "text-slate-300"
                        }
                      >
                        {Math.round(h.velocity)} px/s{" "}
                        {h.isSlicing ? "⚡SLICE" : ""}
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-[width] duration-75 ${
                          h.isSlicing ? "bg-emerald-400" : "bg-cyan-500/70"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
                        style={{ left: `${threshPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Top-center Current Player Banner during IDLE (with inline name input when no queue player) */}
      {hud.phase === "IDLE" && (
        <div className="pointer-events-auto absolute top-16 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2 rounded-2xl border border-cyan-400/35 bg-slate-900/85 px-6 py-3 text-center shadow-2xl backdrop-blur-md">
          <span className="text-[10px] font-extrabold tracking-widest text-cyan-400 uppercase">
            {isConnected && currentPlayer
              ? "Up Next at the Booth"
              : "Player Name (Optional)"}
          </span>
          {isConnected && currentPlayer ? (
            <span className="text-2xl font-black text-white">
              {displayedPlayer.nickname}
            </span>
          ) : (
            <input
              type="text"
              maxLength={28}
              autoComplete="off"
              value={localPlayerName}
              onChange={(e) => setLocalPlayerName(e.target.value)}
              placeholder="Enter name (Guest)"
              className="w-56 rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-1.5 text-center text-sm font-bold text-white placeholder-slate-500 transition outline-none select-text focus:border-cyan-400"
            />
          )}
        </div>
      )}

      {/* Top-center Live Gameplay HUD (Score, Timer, 2x Coffee Boost bar) */}
      {(hud.phase === "PLAYING" || hud.phase === "COUNTDOWN") && (
        <div className="pointer-events-none absolute top-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2">
          <div className="flex items-center gap-6 rounded-2xl border border-slate-700/80 bg-slate-900/85 px-6 py-2.5 shadow-2xl backdrop-blur-md">
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                Score
              </span>
              <span className="font-mono text-3xl leading-none font-black text-white">
                {hud.score}
              </span>
            </div>

            <div className="h-8 w-px bg-slate-700/80" />

            <div className="flex flex-col items-center">
              <span className="flex items-center gap-1 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
                <Timer className="h-3 w-3" /> Time
              </span>
              <span
                className={`font-mono text-3xl leading-none font-black ${
                  isUrgentTime ? "animate-pulse text-rose-400" : "text-cyan-300"
                }`}
              >
                {timeLeftSec}s
              </span>
            </div>
          </div>

          {/* Active 2x Coffee Boost HUD timer */}
          {isBoostActive && (
            <div className="flex w-64 flex-col gap-1 rounded-xl border border-amber-400/60 bg-amber-950/85 px-3.5 py-2 shadow-lg backdrop-blur-md">
              <div className="flex items-center justify-between text-xs font-extrabold text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Coffee className="h-3.5 w-3.5" /> 2x COFFEE BOOST
                </span>
                <span className="font-mono">
                  {(hud.boostTimeLeftMs / 1000).toFixed(1)}s
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-950">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-200 transition-[width] duration-75"
                  style={{ width: `${boostPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Item Legend during IDLE (driven by src/config/items.ts) */}
      {hud.phase === "IDLE" && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 flex-wrap items-center justify-center gap-3 rounded-2xl border border-slate-700/70 bg-slate-900/80 px-5 py-3 text-xs font-semibold text-slate-200 shadow-2xl backdrop-blur-md">
          {ITEM_ORDER.map((type) => {
            const cfg = ITEM_CONFIG[type];
            return (
              <Fragment key={type}>
                <span className="flex items-center gap-1.5">
                  <ItemIcon
                    type={type}
                    imgClassName="h-5 w-5"
                    emojiClassName="text-lg"
                  />
                  <span className={cfg.legendColorClass}>{cfg.legendText}</span>
                </span>
                <span className="text-slate-600">•</span>
              </Fragment>
            );
          })}
          <span className="flex items-center gap-1 text-yellow-300">
            <Zap className="h-3.5 w-3.5" /> 3+ Quick Slice = Combo!
          </span>
        </div>
      )}

      {/* RESULT Overlay Card with Reward Tier & 8-second Auto-Reset */}
      {hud.phase === "RESULT" && hud.rewardTier && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-md flex-col items-center gap-5 rounded-3xl border border-slate-700/80 bg-slate-900/95 p-7 text-center shadow-2xl">
            {isNewRecord && (
              <div className="rounded-full bg-amber-400/20 px-3.5 py-1 text-xs font-extrabold tracking-wider text-amber-300 uppercase">
                ★ New High Score! ★
              </div>
            )}

            <div className="text-5xl">{hud.rewardTier.emoji}</div>

            <div>
              <p className="text-xs font-bold tracking-widest text-cyan-300 uppercase">
                {lastRoundPlayer ? lastRoundPlayer.nickname : "Time's Up!"}
              </p>
              <p className="mt-1 font-mono text-6xl font-black text-white">
                {hud.score}
              </p>
            </div>

            <div
              className={`rounded-full border px-5 py-1.5 text-sm font-extrabold tracking-wide ${hud.rewardTier.accentClass}`}
            >
              {hud.rewardTier.label}
              {hud.rewardTier.minScore > 0
                ? ` (${hud.rewardTier.minScore}+ pts)`
                : ""}
            </div>

            <div className="grid w-full grid-cols-3 gap-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-3 text-center">
              <div>
                <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  Bugs Sliced
                </p>
                <p className="font-mono text-xl font-bold text-emerald-300">
                  {hud.bugsSliced}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  Max Combo
                </p>
                <p className="font-mono text-xl font-bold text-yellow-300">
                  {hud.maxCombo > 0 ? `x${hud.maxCombo}` : "-"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  Best
                </p>
                <p className="font-mono text-xl font-bold text-amber-300">
                  {displayBest}
                </p>
              </div>
            </div>

            {/* 8-second auto-reset progress bar */}
            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Returning to Start...</span>
                <span className="font-mono font-semibold text-slate-200">
                  {Math.ceil(hud.resultTimeLeftMs / 1000)}s
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-cyan-400 transition-[width] duration-75"
                  style={{ width: `${resultPercent}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => engineRef.current?.resetToIdle()}
              className="flex cursor-pointer items-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-400"
            >
              <RotateCcw className="h-4 w-4" />
              Back to Start Now
            </button>
          </div>
        </div>
      )}

      {/* Leaderboard Modal Overlay (toggle with Trophy button or 'L' key) */}
      {showLeaderboard && (
        <div
          className="absolute inset-0 z-25 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => setShowLeaderboard(false)}
        >
          <div
            className="flex max-h-[82vh] w-full max-w-lg flex-col rounded-3xl border border-amber-400/40 bg-slate-900/95 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trophy className="h-6 w-6 text-amber-400" />
                <div>
                  <h2 className="text-lg font-black text-white">
                    Top 10 Leaderboard
                  </h2>
                  <p className="text-[11px] font-medium text-slate-400">
                    {isConnected
                      ? "Live Booth Sync"
                      : "Local Standalone High Scores"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-300 sm:inline-flex">
                  <Crown className="h-3 w-3" /> Hall of Fame
                </span>
                <button
                  type="button"
                  onClick={() => setShowLeaderboard(false)}
                  aria-label="Close leaderboard"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 transition hover:border-amber-400/60 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {displayLeaderboard.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 py-12 text-center">
                <Trophy className="mb-2 h-9 w-9 text-slate-700" />
                <p className="text-sm font-semibold text-slate-400">
                  No scores yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Slice the center bug to play and claim #1!
                </p>
              </div>
            ) : (
              <ol className="flex flex-col gap-2 overflow-y-auto pr-1">
                {displayLeaderboard.map((entry, idx) => {
                  const medal =
                    idx === 0
                      ? {
                          emoji: "🥇",
                          row: "border-amber-400/45 bg-amber-500/10",
                        }
                      : idx === 1
                        ? {
                            emoji: "🥈",
                            row: "border-slate-400/35 bg-slate-400/10",
                          }
                        : idx === 2
                          ? {
                              emoji: "🥉",
                              row: "border-orange-400/35 bg-orange-500/10",
                            }
                          : null;

                  return (
                    <li
                      key={entry.key}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 ${
                        medal ? medal.row : "border-slate-800 bg-slate-950/60"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800/90 font-mono text-sm font-black text-slate-300">
                          {medal ? medal.emoji : idx + 1}
                        </span>
                        <div>
                          <p className="text-sm font-extrabold text-white">
                            {entry.nickname}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {entry.tier}
                            {entry.bugsSliced > 0
                              ? ` • ${entry.bugsSliced} bugs`
                              : ""}
                          </p>
                        </div>
                      </div>

                      <span className="font-mono text-xl font-black text-amber-300">
                        {entry.score}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}

      {/* Loading indicator for webcam + MediaPipe initialization */}
      {inputMode === "webcam" && isLoading && !error && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 px-8 py-6 text-center shadow-2xl">
            <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
            <p className="text-base font-semibold text-white">
              Initializing Offline Hand Tracking...
            </p>
            <p className="text-xs text-slate-400">
              Loading local WASM &amp; HandLandmarker model (zero CDN)
            </p>
          </div>
        </div>
      )}

      {/* Error state if webcam is unavailable */}
      {inputMode === "webcam" && error && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-6 backdrop-blur-sm">
          <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-rose-500/40 bg-slate-900/95 p-6 text-center shadow-2xl">
            <AlertTriangle className="h-10 w-10 text-amber-400" />
            <h1 className="text-lg font-semibold text-white">
              Webcam Unavailable
            </h1>
            <p className="text-sm text-slate-300">{error}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={retryWebcam}
                className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:border-cyan-400/60"
              >
                <RotateCcw className="h-4 w-4 text-cyan-400" />
                Retry Webcam
              </button>
              <button
                type="button"
                onClick={toggleInputMode}
                className="cursor-pointer rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
              >
                Switch to Mouse Fallback Mode (M)
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
