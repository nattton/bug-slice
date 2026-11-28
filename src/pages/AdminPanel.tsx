import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  RotateCcw,
  SkipForward,
  Sliders,
  Trash2,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useBoothSync } from '../hooks/useBoothSync';
import { useGameStore } from '../store/useGameStore';
import { DEFAULT_GAME_SETTINGS } from '../types/booth';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function AdminPanel() {
  const {
    connectionStatus,
    isConnected,
    wsUrl,
    queue,
    leaderboard,
    settings,
    removeFromQueue,
    nextInQueue,
    deleteLeaderboardEntry,
    clearLeaderboard,
    updateSettings,
    forceReset,
  } = useBoothSync();

  const localHighScores = useGameStore((s) => s.highScores);
  const deleteLocalHighScore = useGameStore((s) => s.deleteLocalHighScore);
  const clearLocalHighScores = useGameStore((s) => s.clearHighScores);
  const resetLocalSettings = useGameStore((s) => s.resetSettings);

  const [confirmClear, setConfirmClear] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  // Show synced WS leaderboard when connected, otherwise local standalone high scores
  const activeEntries = isConnected
    ? leaderboard.map((entry) => ({
        key: entry.id,
        nickname: entry.nickname,
        department: entry.department,
        score: entry.score,
        bugsSliced: entry.bugsSliced,
        maxCombo: entry.maxCombo,
        tier: entry.tier,
        timestamp: entry.timestamp,
      }))
    : localHighScores.map((entry) => ({
        key: String(entry.timestamp),
        nickname: 'Guest',
        department: 'Standalone',
        score: entry.score,
        bugsSliced: entry.bugsSliced,
        maxCombo: entry.maxCombo,
        tier: entry.rewardTier.label,
        timestamp: entry.timestamp,
      }));

  const handleExportCsv = () => {
    const headers = [
      'Rank',
      'Nickname',
      'Department',
      'Score',
      'Bugs Sliced',
      'Max Combo',
      'Reward Tier',
      'Timestamp',
    ];
    const rows = activeEntries.map((entry, idx) => [
      idx + 1,
      entry.nickname,
      entry.department,
      entry.score,
      entry.bugsSliced,
      entry.maxCombo,
      entry.tier,
      new Date(entry.timestamp).toISOString(),
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `bug-slicer-leaderboard-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${activeEntries.length} leaderboard entries to CSV`);
  };

  const handleClearAllScores = () => {
    if (isConnected) {
      clearLeaderboard();
    }
    clearLocalHighScores();
    setConfirmClear(false);
    showToast('Cleared all leaderboard scores');
  };

  const handleResetDefaults = () => {
    resetLocalSettings();
    updateSettings(DEFAULT_GAME_SETTINGS);
    showToast('Restored default calibration settings');
  };

  return (
    <div className="h-screen w-screen overflow-y-auto bg-slate-950 text-slate-100">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 p-4 sm:p-6 lg:p-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-800 bg-slate-900/90 px-6 py-4 shadow-xl">
          <div className="flex items-center gap-3.5">
            <Link
              to="/"
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-700 bg-slate-800 text-slate-300 transition hover:border-cyan-400/60 hover:text-white"
              aria-label="Back to Launcher"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                Staff Admin Panel
              </h1>
              <p className="text-xs font-medium text-slate-400 sm:text-sm">
                Live Calibration, Queue Control &amp; Leaderboard Management
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold ${
                isConnected
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              }`}
            >
              {isConnected ? (
                <Wifi className="h-4 w-4" />
              ) : (
                <WifiOff className="h-4 w-4 animate-pulse" />
              )}
              <span>
                {connectionStatus === 'connected'
                  ? `Synced (${wsUrl})`
                  : connectionStatus === 'connecting'
                    ? 'Connecting...'
                    : 'Standalone Mode'}
              </span>
            </div>

            <button
              type="button"
              disabled={!isConnected}
              onClick={() => {
                forceReset();
                showToast('Triggered FORCE_RESET on /game');
              }}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/25 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" />
              Force Reset /game
            </button>
          </div>
        </header>

        {toast && (
          <div className="flex items-center gap-2 rounded-2xl border border-cyan-400/40 bg-cyan-500/15 px-5 py-3 text-sm font-bold text-cyan-200">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-cyan-400" />
            <span>{toast}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Calibration Sliders */}
          <section className="flex flex-col gap-5 rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl lg:col-span-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sliders className="h-5 w-5 text-cyan-400" />
                <h2 className="text-lg font-extrabold text-white">
                  Live Calibration
                </h2>
              </div>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-cyan-400/50 hover:text-white"
              >
                Reset Defaults
              </button>
            </div>

            {/* Slice Velocity Threshold */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="slider-velocity"
                  className="text-sm font-bold text-slate-200"
                >
                  Slice Velocity Threshold
                </label>
                <span className="rounded-lg bg-cyan-500/15 px-2.5 py-1 font-mono text-sm font-black text-cyan-300">
                  {settings.sliceVelocityThreshold} px/s
                </span>
              </div>
              <input
                id="slider-velocity"
                type="range"
                min={150}
                max={1400}
                step={10}
                value={settings.sliceVelocityThreshold}
                onChange={(e) =>
                  updateSettings({
                    sliceVelocityThreshold: Number(e.target.value),
                  })
                }
                className="h-2.5 w-full cursor-pointer accent-cyan-400"
              />
              <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                <span>150 (Sensitive)</span>
                <span>Default: 480</span>
                <span>1400 (Fast Swipe)</span>
              </div>
            </div>

            {/* Game Duration */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="slider-duration"
                  className="text-sm font-bold text-slate-200"
                >
                  Game Duration
                </label>
                <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 font-mono text-sm font-black text-emerald-300">
                  {settings.gameDurationSec}s
                </span>
              </div>
              <input
                id="slider-duration"
                type="range"
                min={30}
                max={45}
                step={1}
                value={settings.gameDurationSec}
                onChange={(e) =>
                  updateSettings({ gameDurationSec: Number(e.target.value) })
                }
                className="h-2.5 w-full cursor-pointer accent-emerald-400"
              />
              <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                <span>30s (Quick)</span>
                <span>Default: 35s</span>
                <span>45s (Extended)</span>
              </div>
            </div>

            {/* Spawn Rate */}
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="slider-spawn"
                  className="text-sm font-bold text-slate-200"
                >
                  Spawn Rate
                </label>
                <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 font-mono text-sm font-black text-amber-300">
                  {settings.spawnRateMultiplier.toFixed(1)}x
                </span>
              </div>
              <input
                id="slider-spawn"
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={settings.spawnRateMultiplier}
                onChange={(e) =>
                  updateSettings({
                    spawnRateMultiplier: Number(e.target.value),
                  })
                }
                className="h-2.5 w-full cursor-pointer accent-amber-400"
              />
              <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                <span>0.5x (Chill)</span>
                <span>Default: 1.0x</span>
                <span>2.0x (Frenzy)</span>
              </div>
            </div>

            <p className="text-xs text-slate-400">
              Tip: Press{' '}
              <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-cyan-300">
                D
              </kbd>{' '}
              on <code className="text-cyan-300">/game</code> to open the Debug
              HUD and inspect real-time hand velocities under venue lighting.
            </p>
          </section>

          {/* Right Column: Queue Management + Leaderboard Management */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            {/* Queue Management */}
            <section className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Users className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-extrabold text-white">
                    Queue Management
                  </h2>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-300">
                    {queue.length}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!isConnected || queue.length === 0}
                  onClick={() => {
                    nextInQueue();
                    showToast('Skipped current player');
                  }}
                  className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-slate-200 transition hover:border-cyan-400/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <SkipForward className="h-4 w-4 text-cyan-400" />
                  Skip Current Player
                </button>
              </div>

              {queue.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 py-8 text-center text-sm text-slate-500">
                  {isConnected
                    ? 'No players currently in the queue.'
                    : 'Connect to the WS server (npm run dev:all) to manage the live booth queue.'}
                </div>
              ) : (
                <ul className="flex flex-col gap-2">
                  {queue.map((player, index) => (
                    <li
                      key={player.id}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
                        index === 0
                          ? 'border-cyan-400/50 bg-cyan-500/10'
                          : 'border-slate-800 bg-slate-950/60'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 font-mono text-xs font-black text-cyan-300">
                          #{index + 1}
                        </span>
                        <div>
                          <p className="text-sm font-extrabold text-white">
                            {player.nickname}{' '}
                            {index === 0 && (
                              <span className="ml-1.5 rounded-full bg-cyan-400 px-2 py-0.5 text-[10px] font-black text-slate-950 uppercase">
                                Current
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-400">
                            {player.department}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          removeFromQueue(player.id);
                          showToast(`Removed ${player.nickname} from queue`);
                        }}
                        aria-label={`Remove ${player.nickname}`}
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-400 transition hover:border-rose-500/60 hover:text-rose-400"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Leaderboard Management */}
            <section className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Trophy className="h-5 w-5 text-amber-400" />
                  <h2 className="text-lg font-extrabold text-white">
                    Leaderboard Management
                  </h2>
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-400">
                    {isConnected ? 'Synced Top 10' : 'Local Storage'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={activeEntries.length === 0}
                    onClick={handleExportCsv}
                    className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Download className="h-4 w-4" />
                    Export CSV
                  </button>

                  {!confirmClear ? (
                    <button
                      type="button"
                      disabled={activeEntries.length === 0}
                      onClick={() => setConfirmClear(true)}
                      className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-1.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                      Clear All
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-rose-500/60 bg-rose-950/80 px-3 py-1.5">
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                      <span className="text-xs font-bold text-rose-200">
                        Erase all?
                      </span>
                      <button
                        type="button"
                        onClick={handleClearAllScores}
                        className="cursor-pointer rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-black text-white hover:bg-rose-400"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {activeEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 py-8 text-center text-sm text-slate-500">
                  No leaderboard entries recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-800 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Player</th>
                        <th className="py-2 pr-3">Score</th>
                        <th className="py-2 pr-3">Tier</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {activeEntries.map((entry, idx) => (
                        <tr key={entry.key} className="hover:bg-slate-800/30">
                          <td className="py-2.5 pr-3 font-mono text-xs font-bold text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 pr-3">
                            <p className="font-bold text-white">
                              {entry.nickname}
                            </p>
                            <p className="text-xs text-slate-400">
                              {entry.department}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-base font-black text-cyan-300">
                            {entry.score}
                          </td>
                          <td className="py-2.5 pr-3 text-xs font-semibold text-slate-300">
                            {entry.tier}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                if (isConnected) {
                                  deleteLeaderboardEntry(entry.key);
                                } else {
                                  deleteLocalHighScore(entry.timestamp);
                                }
                                showToast(`Deleted ${entry.nickname}'s entry`);
                              }}
                              aria-label={`Delete ${entry.nickname}`}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-400 transition hover:border-rose-500/60 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
