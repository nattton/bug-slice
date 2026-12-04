import { Link } from "@tanstack/react-router";
import {
  Gamepad2,
  Monitor,
  Sliders,
  Tablet,
  Terminal,
  Wifi,
  WifiOff,
} from "lucide-react";
import { ItemIcon } from "../components/ItemIcon";
import { useBoothSync } from "../hooks/useBoothSync";

export function Launcher() {
  const { isConnected, lanIps, queue, leaderboard } = useBoothSync();

  const port = window.location.port || "5173";
  const protocol = window.location.protocol || "http:";
  const primaryLanIp = lanIps[0];

  return (
    <div className="h-screen w-screen overflow-y-auto bg-slate-950 text-slate-100">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-5 py-10 sm:px-8">
        {/* Hero Header */}
        <header className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-cyan-500/15 ring-1 ring-cyan-400/40">
            <ItemIcon
              type="NORMAL_BUG"
              imgClassName="h-10 w-10"
              emojiClassName="text-4xl"
            />
          </div>
          <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
            Bug Slicer Booth Game
          </h1>
          <p className="max-w-xl text-sm text-slate-400 sm:text-base">
            100% offline webcam hand-tracking arcade booth with real-time LAN
            sync between your MacBook big screen, registration tablet, and staff
            admin panel.
          </p>

          <div
            className={`mt-1 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold ${
              isConnected
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-amber-500/40 bg-amber-500/15 text-amber-300"
            }`}
          >
            {isConnected ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span>
              {isConnected
                ? `WS Server Connected • ${queue.length} in queue • ${leaderboard.length} scores`
                : "WS Server Offline (Game still works in Standalone Mode)"}
            </span>
          </div>
        </header>

        {/* Station Quick Links */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Link
            to="/game"
            className="group flex flex-col justify-between gap-4 rounded-3xl border border-cyan-500/40 bg-slate-900/90 p-6 shadow-xl transition hover:-translate-y-0.5 hover:border-cyan-400 hover:bg-slate-900"
          >
            <div className="space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-400/40">
                <Gamepad2 className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-extrabold text-white">Game Screen</h2>
              <p className="text-xs leading-relaxed text-slate-400">
                Fullscreen mirrored webcam + 60fps Canvas slicing engine for the
                MacBook / TV display. Press{" "}
                <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">
                  M
                </kbd>{" "}
                for mouse fallback or{" "}
                <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">
                  D
                </kbd>{" "}
                for Debug HUD.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-cyan-300 group-hover:underline">
              Open /game →
            </span>
          </Link>

          <Link
            to="/booth"
            className="group flex flex-col justify-between gap-4 rounded-3xl border border-emerald-500/35 bg-slate-900/90 p-6 shadow-xl transition hover:-translate-y-0.5 hover:border-emerald-400 hover:bg-slate-900"
          >
            <div className="space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-400/40">
                <Tablet className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-extrabold text-white">
                Tablet Booth
              </h2>
              <p className="text-xs leading-relaxed text-slate-400">
                Touch-friendly player registration form, live &ldquo;Up
                Next&rdquo; queue, and Top 10 Hall of Fame leaderboard for the
                check-in tablet.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-emerald-300 group-hover:underline">
              Open /booth →
            </span>
          </Link>

          <Link
            to="/admin"
            className="group flex flex-col justify-between gap-4 rounded-3xl border border-amber-500/35 bg-slate-900/90 p-6 shadow-xl transition hover:-translate-y-0.5 hover:border-amber-400 hover:bg-slate-900"
          >
            <div className="space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-400/40">
                <Sliders className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-extrabold text-white">
                Staff Admin Panel
              </h2>
              <p className="text-xs leading-relaxed text-slate-400">
                Live sliders for Slice Velocity, Game Duration (30–45s), and
                Spawn Rate, plus queue control, Force Reset, and CSV export.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-amber-300 group-hover:underline">
              Open /admin →
            </span>
          </Link>
        </section>

        {/* Local Network Setup Instructions */}
        <section className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl">
          <div className="mb-4 flex items-center gap-2.5">
            <Monitor className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-extrabold text-white">
              Local Network (LAN) Setup Instructions
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              <p className="mb-2 flex items-center gap-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
                <Terminal className="h-3.5 w-3.5 text-cyan-400" />
                1. Start Host on MacBook
              </p>
              <pre className="overflow-x-auto rounded-xl bg-slate-900 px-3.5 py-2.5 font-mono text-xs text-cyan-300">
                npm run dev
              </pre>
              <p className="mt-2 text-xs text-slate-400">
                Connect both the MacBook and Tablet to the same local Wi-Fi or
                personal hotspot (no internet required).
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              <p className="mb-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
                2. Open on Tablet / Staff Device
              </p>
              {primaryLanIp ? (
                <div className="space-y-1.5 font-mono text-xs">
                  <p className="text-emerald-300">
                    Booth: {protocol}//{primaryLanIp}:{port}/booth
                  </p>
                  <p className="text-amber-300">
                    Admin: {protocol}//{primaryLanIp}:{port}/admin
                  </p>
                  <p className="text-slate-400">
                    WS Sync: {protocol === "https:" ? "wss:" : "ws:"}//
                    {primaryLanIp}:{port}/ws
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 text-xs text-slate-400">
                  <p>
                    Find your MacBook LAN IP (System Settings → Wi-Fi → Details)
                    and open:
                  </p>
                  <p className="font-mono text-emerald-300">
                    http://&lt;MACBOOK_IP&gt;:{port}/booth
                  </p>
                  <p className="font-mono text-amber-300">
                    http://&lt;MACBOOK_IP&gt;:{port}/admin
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
