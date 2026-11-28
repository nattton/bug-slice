import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Coffee,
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
  Zap,
} from 'lucide-react';
import { GameEngine } from '../engine/GameEngine';
import { SoundManager } from '../engine/SoundManager';
import type { GameHudSnapshot } from '../engine/types';
import { useBoothSync } from '../hooks/useBoothSync';
import { useHandTracking } from '../hooks/useHandTracking';
import { useGameStore } from '../store/useGameStore';
import type { QueuePlayer } from '../types/booth';

const INITIAL_HUD: GameHudSnapshot = {
  phase: 'IDLE',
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

export function GameScreen() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const soundRef = useRef<SoundManager | null>(null);

  const localHighScore = useGameStore((s) => s.highScore);
  const isMuted = useGameStore((s) => s.isMuted);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const recordRound = useGameStore((s) => s.recordRound);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [isNewRecord, setIsNewRecord] = useState(false);

  const handleForceReset = useCallback(() => {
    engineRef.current?.resetToIdle();
  }, []);

  const { isConnected, currentPlayer, leaderboard, submitScore } = useBoothSync(
    {
      onForceReset: handleForceReset,
    },
  );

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
    department: string;
    fromQueue: boolean;
  } | null>(null);

  const [lastRoundPlayer, setLastRoundPlayer] = useState<{
    nickname: string;
    department: string;
  } | null>(null);

  const {
    hands,
    handsRef,
    inputMode,
    toggleInputMode,
    isLoading,
    isReady,
    error,
  } = useHandTracking(videoRef);

  // Sync mute state to SoundManager
  useEffect(() => {
    soundRef.current?.setMuted(isMuted);
  }, [isMuted]);

  // Unlock Web Audio API on first user gesture
  useEffect(() => {
    const unlockAudio = () => {
      soundRef.current?.unlock();
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    window.addEventListener('touchstart', unlockAudio, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
    };
  }, []);

  // Main 60fps HTML5 Canvas Game Engine loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sound = new SoundManager();
    sound.setMuted(useGameStore.getState().isMuted);
    soundRef.current = sound;

    let prevPhase: GameHudSnapshot['phase'] = 'IDLE';

    const engine = new GameEngine(sound, {
      onHudUpdate: (snapshot) => {
        // Lock in the active player when transitioning from IDLE into COUNTDOWN
        if (prevPhase === 'IDLE' && snapshot.phase === 'COUNTDOWN') {
          const queued = isConnectedRef.current
            ? currentPlayerRef.current
            : null;
          activeRoundPlayerRef.current = queued
            ? {
                id: queued.id,
                nickname: queued.nickname,
                department: queued.department,
                fromQueue: true,
              }
            : {
                nickname: 'Guest',
                department: isConnectedRef.current
                  ? 'Walk-in'
                  : 'Standalone Mode',
                fromQueue: false,
              };
          setIsNewRecord(false);
        } else if (snapshot.phase === 'IDLE') {
          activeRoundPlayerRef.current = null;
          setIsNewRecord(false);
        }

        prevPhase = snapshot.phase;
        setHud(snapshot);
      },
      onRoundEnd: (summary) => {
        const beatLocalHigh = recordRound(summary);
        setIsNewRecord(beatLocalHigh && summary.score > 0);

        const roundPlayer = activeRoundPlayerRef.current ?? {
          nickname: 'Guest',
          department: isConnectedRef.current ? 'Walk-in' : 'Standalone Mode',
          fromQueue: false,
        };

        setLastRoundPlayer({
          nickname: roundPlayer.nickname,
          department: roundPlayer.department,
        });

        // Submit to LAN WebSocket server and auto-advance queue if connected
        if (isConnectedRef.current) {
          submitScoreRef.current({
            playerId: roundPlayer.id,
            nickname: roundPlayer.nickname,
            department: roundPlayer.department,
            score: summary.score,
            bugsSliced: summary.bugsSliced,
            maxCombo: summary.maxCombo,
            tier: summary.rewardTier.label,
            advanceQueue: roundPlayer.fromQueue,
          });
        }
      },
    });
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
    window.addEventListener('resize', resizeCanvas);

    let frameId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dtSec = Math.max(0.001, (now - lastTime) / 1000);
      lastTime = now;

      engine.update(dtSec, now, handsRef.current ?? []);
      engine.render(ctx, now);

      frameId = window.requestAnimationFrame(loop);
    };

    frameId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resizeCanvas);
      sound.dispose();
      soundRef.current = null;
      engineRef.current = null;
    };
  }, [handsRef, recordRound]);

  const syncedBest = leaderboard[0]?.score ?? 0;
  const displayBest = Math.max(localHighScore, syncedBest);

  const displayedPlayer =
    (hud.phase === 'PLAYING' || hud.phase === 'COUNTDOWN') &&
    activeRoundPlayerRef.current
      ? activeRoundPlayerRef.current
      : isConnected && currentPlayer
        ? {
            nickname: currentPlayer.nickname,
            department: currentPlayer.department,
          }
        : {
            nickname: 'Guest',
            department: isConnected ? 'Walk-in' : 'Standalone Mode',
          };

  const timeLeftSec = Math.ceil(hud.timeLeftMs / 1000);
  const isUrgentTime = hud.phase === 'PLAYING' && hud.timeLeftMs <= 5_000;
  const isBoostActive = hud.phase === 'PLAYING' && hud.boostTimeLeftMs > 0;
  const boostPercent = isBoostActive
    ? Math.min(100, (hud.boostTimeLeftMs / hud.boostDurationMs) * 100)
    : 0;
  const resultPercent =
    hud.phase === 'RESULT'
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
          inputMode === 'webcam' && isReady ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Subtle dark vignette over webcam for high-contrast game legibility */}
      {inputMode === 'webcam' && isReady && (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/45 via-transparent to-slate-950/55" />
      )}

      {/* Subtle grid background in Mouse Dev Fallback mode */}
      {inputMode === 'mouse' && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.18) 1px, transparent 0)',
            backgroundSize: '32px 32px',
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
          {inputMode === 'webcam' ? (
            <Camera className="h-3.5 w-3.5 text-cyan-400" />
          ) : (
            <MousePointer2 className="h-3.5 w-3.5 text-amber-400" />
          )}
          <span>{inputMode === 'webcam' ? 'Webcam' : 'Mouse Mode'}</span>
        </div>

        <button
          type="button"
          onClick={toggleInputMode}
          className="cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-cyan-400/60 hover:text-white backdrop-blur-md"
        >
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">
            M
          </kbd>{' '}
          Mode
        </button>

        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
          className="cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/80 p-2 text-slate-300 transition hover:border-cyan-400/60 hover:text-white backdrop-blur-md"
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
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700/80 bg-slate-900/80 text-slate-400'
          }`}
        >
          {isConnected ? (
            <Wifi className="h-3.5 w-3.5" />
          ) : (
            <WifiOff className="h-3.5 w-3.5" />
          )}
          <span>{isConnected ? 'Booth Sync' : 'Standalone'}</span>
        </div>
      </div>

      {/* Top-right Player + High Score pills */}
      <div className="pointer-events-none absolute top-4 right-4 z-10 flex items-center gap-2">
        <div className="flex items-center gap-2 rounded-full border border-cyan-400/35 bg-slate-900/85 px-4 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur-md">
          <User className="h-3.5 w-3.5 text-cyan-400" />
          <span className="font-extrabold">{displayedPlayer.nickname}</span>
          <span className="text-slate-400">•</span>
          <span className="text-cyan-300">{displayedPlayer.department}</span>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-amber-400/30 bg-slate-900/80 px-4 py-2 text-xs font-semibold text-amber-300 shadow-lg backdrop-blur-md">
          <Trophy className="h-4 w-4 text-amber-400" />
          <span>BEST: {displayBest}</span>
        </div>
      </div>

      {/* Top-center Current Player Banner during IDLE */}
      {hud.phase === 'IDLE' && (
        <div className="pointer-events-none absolute top-16 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 rounded-2xl border border-cyan-400/35 bg-slate-900/85 px-6 py-3 text-center shadow-2xl backdrop-blur-md">
          <span className="text-[10px] font-extrabold tracking-widest text-cyan-400 uppercase">
            {isConnected && currentPlayer ? 'Up Next at the Booth' : 'Ready to Play'}
          </span>
          <div className="flex items-baseline gap-2.5">
            <span className="text-2xl font-black text-white">
              {displayedPlayer.nickname}
            </span>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-slate-300">
              {displayedPlayer.department}
            </span>
          </div>
        </div>
      )}

      {/* Top-center Live Gameplay HUD (Score, 35s Timer, 2x Coffee Boost bar) */}
      {(hud.phase === 'PLAYING' || hud.phase === 'COUNTDOWN') && (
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
                  isUrgentTime ? 'animate-pulse text-rose-400' : 'text-cyan-300'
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

      {/* Bottom Item Legend during IDLE */}
      {hud.phase === 'IDLE' && (
        <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 flex-wrap items-center justify-center gap-3 rounded-2xl border border-slate-700/70 bg-slate-900/80 px-5 py-3 text-xs font-semibold text-slate-200 shadow-2xl backdrop-blur-md">
          <span className="flex items-center gap-1.5">
            <span className="text-lg">🐛</span>
            <span className="text-emerald-300">+10</span>
          </span>
          <span className="text-slate-600">•</span>
          <span className="flex items-center gap-1.5">
            <span className="text-lg">🔥</span>
            <span className="text-orange-300">+30 Fast</span>
          </span>
          <span className="text-slate-600">•</span>
          <span className="flex items-center gap-1.5">
            <span className="text-lg">☕</span>
            <span className="text-amber-300">2x Score (5s)</span>
          </span>
          <span className="text-slate-600">•</span>
          <span className="flex items-center gap-1.5">
            <span className="text-lg">🏖️</span>
            <span className="text-rose-400">-30 Avoid!</span>
          </span>
          <span className="text-slate-600">•</span>
          <span className="flex items-center gap-1 text-yellow-300">
            <Zap className="h-3.5 w-3.5" /> 3+ Quick Slice = Combo!
          </span>
        </div>
      )}

      {/* RESULT Overlay Card with Reward Tier & 8-second Auto-Reset */}
      {hud.phase === 'RESULT' && hud.rewardTier && (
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
                {lastRoundPlayer
                  ? `${lastRoundPlayer.nickname} • ${lastRoundPlayer.department}`
                  : "Time's Up!"}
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
                : ''}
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
                  {hud.maxCombo > 0 ? `x${hud.maxCombo}` : '-'}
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

      {/* Loading indicator for webcam + MediaPipe initialization */}
      {inputMode === 'webcam' && isLoading && !error && (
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
      {inputMode === 'webcam' && error && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-6 backdrop-blur-sm">
          <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-rose-500/40 bg-slate-900/95 p-6 text-center shadow-2xl">
            <AlertTriangle className="h-10 w-10 text-amber-400" />
            <h1 className="text-lg font-semibold text-white">
              Webcam Unavailable
            </h1>
            <p className="text-sm text-slate-300">{error}</p>
            <button
              type="button"
              onClick={toggleInputMode}
              className="cursor-pointer rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              Switch to Mouse Fallback Mode (M)
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
