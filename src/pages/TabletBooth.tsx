import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Crown,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useBoothSync } from '../hooks/useBoothSync';

const QUICK_DEPARTMENTS = [
  'Engineering',
  'Product',
  'Design',
  'QA',
  'Data / AI',
  'Marketing',
  'Operations',
  'Guest',
];

const MEDAL_STYLES: Record<
  number,
  { badge: string; row: string; emoji: string }
> = {
  0: {
    badge: 'bg-amber-400/20 text-amber-300 border-amber-400/60',
    row: 'border-amber-400/40 bg-amber-500/10',
    emoji: '🥇',
  },
  1: {
    badge: 'bg-slate-300/20 text-slate-200 border-slate-300/50',
    row: 'border-slate-400/35 bg-slate-400/10',
    emoji: '🥈',
  },
  2: {
    badge: 'bg-orange-400/20 text-orange-300 border-orange-400/50',
    row: 'border-orange-400/35 bg-orange-500/10',
    emoji: '🥉',
  },
};

export function TabletBooth() {
  const {
    connectionStatus,
    isConnected,
    queue,
    leaderboard,
    addToQueue,
    removeFromQueue,
    nextInQueue,
    forceReset,
  } = useBoothSync();

  const [nickname, setNickname] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 2600);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = nickname.trim();
    const trimmedDept = department.trim() || 'General';
    if (!trimmedName) return;

    const sent = addToQueue(trimmedName, trimmedDept);
    if (sent) {
      setNickname('');
      showToast(`${trimmedName} joined the queue!`);
    } else {
      showToast('Server offline — reconnecting...');
    }
  };

  return (
    <div className="h-screen w-screen overflow-y-auto bg-slate-950 text-slate-100">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 p-4 sm:p-6 lg:p-8">
        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-800 bg-slate-900/90 px-6 py-4 shadow-xl">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/15 text-2xl ring-1 ring-cyan-400/40">
              🐛
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                Bug Slicer Booth
              </h1>
              <p className="text-xs font-medium text-slate-400 sm:text-sm">
                Player Check-In Queue &amp; Live Top 10 Leaderboard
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
                  ? 'Live Sync'
                  : connectionStatus === 'connecting'
                    ? 'Connecting...'
                    : 'Offline (Retrying)'}
              </span>
            </div>

            <button
              type="button"
              disabled={!isConnected || queue.length === 0}
              onClick={() => {
                nextInQueue();
                showToast('Advanced to next player');
              }}
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-400/60 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SkipForward className="h-4 w-4 text-cyan-400" />
              Next Player
            </button>

            <button
              type="button"
              disabled={!isConnected}
              onClick={() => {
                forceReset();
                showToast('Sent Force Reset to Game Screen');
              }}
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/25 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" />
              Reset Game
            </button>
          </div>
        </header>

        {/* Feedback Toast */}
        {toast && (
          <div className="flex items-center gap-2 rounded-2xl border border-cyan-400/40 bg-cyan-500/15 px-5 py-3 text-sm font-bold text-cyan-200">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-cyan-400" />
            <span>{toast}</span>
          </div>
        )}

        {/* Main 2-Column Tablet Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Registration Form + Live Queue */}
          <div className="flex flex-col gap-6 lg:col-span-6">
            {/* Registration Card */}
            <section className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl">
              <div className="mb-5 flex items-center gap-2.5">
                <UserPlus className="h-5 w-5 text-cyan-400" />
                <h2 className="text-lg font-extrabold text-white">
                  Join the Queue
                </h2>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div>
                  <label
                    htmlFor="player-nickname"
                    className="mb-1.5 block text-xs font-bold tracking-wider text-slate-400 uppercase"
                  >
                    Nickname
                  </label>
                  <input
                    id="player-nickname"
                    type="text"
                    required
                    maxLength={28}
                    autoComplete="off"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="e.g. Alex, NinjaDev..."
                    className="min-h-14 w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 text-lg font-semibold text-white placeholder-slate-500 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="player-department"
                    className="mb-1.5 block text-xs font-bold tracking-wider text-slate-400 uppercase"
                  >
                    Department / Team
                  </label>
                  <input
                    id="player-department"
                    type="text"
                    required
                    maxLength={32}
                    autoComplete="off"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. Engineering"
                    className="min-h-14 w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 text-base font-semibold text-white placeholder-slate-500 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25"
                  />
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {QUICK_DEPARTMENTS.map((dept) => {
                      const active = department === dept;
                      return (
                        <button
                          key={dept}
                          type="button"
                          onClick={() => setDepartment(dept)}
                          className={`min-h-10 cursor-pointer rounded-xl border px-3.5 py-1.5 text-xs font-bold transition active:scale-95 ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                              : 'border-slate-700/80 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {dept}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!isConnected || !nickname.trim()}
                  className="mt-2 flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 text-base font-black text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Sparkles className="h-5 w-5" />
                  Join Game Queue
                </button>
              </form>
            </section>

            {/* Live Queue Card */}
            <section className="flex flex-1 flex-col rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Users className="h-5 w-5 text-emerald-400" />
                  <h2 className="text-lg font-extrabold text-white">
                    Live Queue
                  </h2>
                </div>
                <span className="rounded-full bg-slate-800 px-3 py-1 font-mono text-xs font-bold text-slate-300">
                  {queue.length} waiting
                </span>
              </div>

              {queue.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 py-10 text-center">
                  <p className="text-sm font-semibold text-slate-400">
                    Queue is currently empty
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Register above to be up next on the big screen!
                  </p>
                </div>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {queue.map((player, index) => {
                    const isCurrent = index === 0;
                    const isUpNext = index === 1;
                    return (
                      <li
                        key={player.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 transition ${
                          isCurrent
                            ? 'border-cyan-400/60 bg-cyan-500/15 shadow-lg shadow-cyan-500/10'
                            : isUpNext
                              ? 'border-amber-400/40 bg-amber-500/10'
                              : 'border-slate-800 bg-slate-950/60'
                        }`}
                      >
                        <div className="flex items-center gap-3.5">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-black ${
                              isCurrent
                                ? 'bg-cyan-400 text-slate-950'
                                : isUpNext
                                  ? 'bg-amber-400/20 text-amber-300'
                                  : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            #{index + 1}
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-extrabold text-white">
                                {player.nickname}
                              </span>
                              {isCurrent && (
                                <span className="rounded-full bg-cyan-400 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-slate-950 uppercase">
                                  On Screen Now
                                </span>
                              )}
                              {isUpNext && (
                                <span className="rounded-full bg-amber-400/25 px-2.5 py-0.5 text-[10px] font-black tracking-wider text-amber-300 uppercase">
                                  Up Next
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-medium text-slate-400">
                              {player.department}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeFromQueue(player.id)}
                          aria-label={`Remove ${player.nickname} from queue`}
                          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900 text-slate-400 transition hover:border-rose-500/60 hover:text-rose-400 active:scale-95"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Right Column: Live Top 10 Leaderboard */}
          <section className="flex flex-col rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-xl lg:col-span-6">
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Trophy className="h-6 w-6 text-amber-400" />
                <h2 className="text-lg font-extrabold text-white">
                  Top 10 Leaderboard
                </h2>
              </div>
              <span className="flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-300">
                <Crown className="h-3.5 w-3.5" /> Hall of Fame
              </span>
            </div>

            {leaderboard.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 py-16 text-center">
                <Trophy className="mb-3 h-10 w-10 text-slate-700" />
                <p className="text-sm font-semibold text-slate-400">
                  No scores recorded yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Be the first to claim #1 on the leaderboard!
                </p>
              </div>
            ) : (
              <ol className="flex flex-col gap-2.5">
                {leaderboard.map((entry, idx) => {
                  const medal = MEDAL_STYLES[idx];
                  return (
                    <li
                      key={entry.id}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 ${
                        medal
                          ? medal.row
                          : 'border-slate-800 bg-slate-950/60'
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        {medal ? (
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xl ${medal.badge}`}
                          >
                            {medal.emoji}
                          </span>
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 font-mono text-sm font-bold text-slate-400">
                            {idx + 1}
                          </span>
                        )}

                        <div>
                          <p className="text-base font-extrabold text-white">
                            {entry.nickname}
                          </p>
                          <p className="text-xs font-medium text-slate-400">
                            {entry.department}
                            {entry.bugsSliced > 0
                              ? ` • ${entry.bugsSliced} bugs`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="text-right">
                        <p className="font-mono text-2xl font-black text-white">
                          {entry.score}
                        </p>
                        <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                          {entry.tier}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
