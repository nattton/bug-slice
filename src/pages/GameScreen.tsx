import { useEffect, useRef } from 'react';
import { Camera, MousePointer2, AlertTriangle, Hand, Loader2 } from 'lucide-react';
import { useHandTracking } from '../hooks/useHandTracking';

const HAND_COLORS = [
  { core: '#22d3ee', glow: 'rgba(34, 211, 238, 0.85)', ring: 'rgba(34, 211, 238, 0.35)' },
  { core: '#f472b6', glow: 'rgba(244, 114, 182, 0.85)', ring: 'rgba(244, 114, 182, 0.35)' },
];

export function GameScreen() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const {
    hands,
    handsRef,
    inputMode,
    toggleInputMode,
    isLoading,
    isReady,
    error,
  } = useHandTracking(videoRef);

  // Fullscreen high-DPI canvas render loop for glowing fingertip dots
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    let frameId = 0;

    const render = (time: number) => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      ctx.clearRect(0, 0, width, height);

      const trackedHands = handsRef.current ?? [];
      const pulse = 1 + Math.sin(time * 0.008) * 0.14;

      for (let i = 0; i < trackedHands.length; i++) {
        const point = trackedHands[i];
        const palette = HAND_COLORS[point.id % HAND_COLORS.length];

        // Outer soft halo
        const outerRadius = 34 * pulse;
        const gradient = ctx.createRadialGradient(
          point.x,
          point.y,
          4,
          point.x,
          point.y,
          outerRadius,
        );
        gradient.addColorStop(0, palette.glow);
        gradient.addColorStop(0.45, palette.ring);
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

        ctx.beginPath();
        ctx.arc(point.x, point.y, outerRadius, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();

        // Crisp glowing ring
        ctx.save();
        ctx.beginPath();
        ctx.arc(point.x, point.y, 16 * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = palette.core;
        ctx.lineWidth = 2.5;
        ctx.shadowColor = palette.core;
        ctx.shadowBlur = 18;
        ctx.stroke();

        // Bright white-tinted center dot
        ctx.beginPath();
        ctx.arc(point.x, point.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = palette.core;
        ctx.shadowBlur = 24;
        ctx.fill();
        ctx.restore();
      }

      frameId = window.requestAnimationFrame(render);
    };

    frameId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [handsRef]);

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

      {/* Fullscreen overlaid canvas for fingertip tracking visuals */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Top-left compact HUD */}
      <div className="pointer-events-auto absolute top-4 left-4 z-10 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/80 px-4 py-2 text-sm font-medium text-slate-100 shadow-lg backdrop-blur-md">
          {inputMode === 'webcam' ? (
            <Camera className="h-4 w-4 text-cyan-400" />
          ) : (
            <MousePointer2 className="h-4 w-4 text-amber-400" />
          )}
          <span>
            {inputMode === 'webcam' ? 'Webcam Tracking' : 'Dev Mouse Fallback'}
          </span>
        </div>

        <button
          type="button"
          onClick={toggleInputMode}
          className="cursor-pointer rounded-full border border-slate-700/80 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:border-cyan-400/60 hover:text-white backdrop-blur-md"
        >
          Press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">M</kbd> to toggle mode
        </button>

        <div className="flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/80 px-3.5 py-2 text-xs font-medium text-slate-300 backdrop-blur-md">
          <Hand className="h-3.5 w-3.5 text-cyan-400" />
          <span>Tracked: {hands.length} / 2</span>
        </div>
      </div>

      {/* Live coordinate readout (top-right) */}
      <div className="pointer-events-none absolute top-4 right-4 z-10 flex flex-col items-end gap-1.5">
        {hands.map((hand) => (
          <div
            key={hand.id}
            className="rounded-lg border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-slate-200 backdrop-blur-md"
          >
            <span className={hand.id === 0 ? 'text-cyan-400' : 'text-pink-400'}>
              #{hand.id + 1} ({hand.label})
            </span>{' '}
            x: {Math.round(hand.x)}, y: {Math.round(hand.y)}
          </div>
        ))}
      </div>

      {/* Loading indicator for webcam + MediaPipe initialization */}
      {inputMode === 'webcam' && isLoading && !error && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm">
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
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/85 p-6 backdrop-blur-sm">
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
