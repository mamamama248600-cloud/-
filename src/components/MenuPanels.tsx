import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Compass,
  Flag,
  Flame,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Skull,
  Trophy,
  Wifi,
} from 'lucide-react';
import {
  DiscoveredRoom,
  MultiplayerRoomConfig,
  MultiplayerRoomSnapshot,
  NetworkInfo,
} from '../game/multiplayer';
import {
  ACHIEVEMENTS,
  CameraMode,
  CAREER_EVENTS,
  CareerEvent,
  Difficulty,
  GameMode,
  GameSettings,
  getMetricValue,
  GRAPHICS_PRESET_INFO,
  GraphicsPreset,
  LeaderboardEntry,
  MISSIONS,
  PlayerProgress,
  QuickRaceConfig,
  RacerStanding,
  SpeedUnit,
  TimeOfDay,
  TouchControlLayout,
  WeatherType,
} from '../game/types';

function formatTime(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function isCareerUnlocked(evt: CareerEvent, progress: PlayerProgress): boolean {
  if (evt.index <= 2) return true;
  const reqIdx = evt.index - 2;
  const prevEvt = CAREER_EVENTS.find((e) => e.index === reqIdx);
  if (!prevEvt) return true;
  const res = progress.careerResults[prevEvt.id];
  return Boolean(res && res.bestPosition <= 3);
}

/* ==================== MODES HUB ==================== */
export function ModesPanel({
  onBack,
  onSelectMode,
  onOpenQuickRace,
  onOpenFreeDrive,
  onOpenMultiplayer,
}: {
  onBack: () => void;
  onSelectMode: (mode: GameMode, title: string, opts?: { laps?: number; aiCount?: number; heatLevel?: number }) => void;
  onOpenQuickRace: () => void;
  onOpenFreeDrive: () => void;
  onOpenMultiplayer: () => void;
}) {
  const cards: Array<{
    id: string;
    title: string;
    meta: string;
    description: string;
    icon: React.ReactNode;
    accent: string;
    action: () => void;
  }> = [
    {
      id: 'timeTrial',
      title: 'Time Trial & Ghost',
      meta: 'Solo · Ghost Replay',
      description: 'Beat your personal best lap racing against a live translucent ghost of your record run.',
      icon: <Clock className="w-5 h-5 text-sky-400" />,
      accent: 'hover:border-sky-400/70',
      action: () => onSelectMode('timeTrial', 'Time Trial', { laps: 2, aiCount: 0 }),
    },
    {
      id: 'drift',
      title: 'Drift Challenge',
      meta: '90s · Wet Bonus',
      description: 'Chain high-angle drifts and build multipliers before the clock hits zero.',
      icon: <Flame className="w-5 h-5 text-amber-400" />,
      accent: 'hover:border-amber-400/70',
      action: () => onSelectMode('driftChallenge', 'Drift Challenge', { laps: 2, aiCount: 0 }),
    },
    {
      id: 'elimination',
      title: 'Elimination',
      meta: 'Knockout · 5 Cars',
      description: 'Each time the lap turns over, the driver in last place is eliminated until one remains.',
      icon: <Skull className="w-5 h-5 text-rose-400" />,
      accent: 'hover:border-rose-400/70',
      action: () => onSelectMode('elimination', 'Elimination', { laps: 4, aiCount: 4 }),
    },
    {
      id: 'pursuit',
      title: 'Pursuit Escape',
      meta: 'Heat 3 · Police AI',
      description: 'Outrun flashing police interceptors through the harbor bridge and tunnel to break sightline.',
      icon: <ShieldAlert className="w-5 h-5 text-red-400" />,
      accent: 'hover:border-red-400/70',
      action: () => onSelectMode('pursuit', 'Pursuit Escape', { laps: 1, aiCount: 2, heatLevel: 3 }),
    },
    {
      id: 'quick',
      title: 'Custom Quick Race',
      meta: 'Configurable Grid',
      description: 'Set laps, AI count, difficulty, dynamic weather, sunrise-to-night cycle, and traffic.',
      icon: <Flag className="w-5 h-5 text-emerald-400" />,
      accent: 'hover:border-emerald-400/70',
      action: onOpenQuickRace,
    },
    {
      id: 'free',
      title: 'Free Drive',
      meta: 'Open Loop · Traffic',
      description: 'Cruise the skyline circuit, test upgrades, slide through corners, and practice near-misses.',
      icon: <Compass className="w-5 h-5 text-cyan-400" />,
      accent: 'hover:border-cyan-400/70',
      action: onOpenFreeDrive,
    },
    {
      id: 'multiplayer',
      title: 'LAN Multiplayer',
      meta: 'WebSocket · Up to 4',
      description: 'Host or join a local room over the same server network for live head-to-head racing.',
      icon: <Wifi className="w-5 h-5 text-violet-400" />,
      accent: 'hover:border-violet-400/70',
      action: onOpenMultiplayer,
    },
  ];

  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-[#080c14]/90 safe-area-hud">
      <div className="flex items-center gap-3 pb-4 border-b border-white/10">
        <button
          type="button"
          onClick={onBack}
          className="h-10 px-3 flex items-center gap-1.5 bg-[#101724] hover:bg-[#192438] border border-white/15 text-sm font-medium text-slate-100 whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <div>
          <h2 className="font-display font-bold text-2xl sm:text-3xl leading-none text-slate-50">
            Race Modes
          </h2>
          <p className="text-xs text-slate-400 mt-1">Choose solo trials, police pursuits, custom races, or LAN rooms.</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pv-scroll py-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-w-6xl mx-auto">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={c.action}
              className={`text-left flex flex-col justify-between p-4 bg-[#0e1522] border border-white/12 transition-colors ${c.accent}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  {c.icon}
                  <span className="text-[11px] text-slate-400 font-medium">{c.meta}</span>
                </div>
                <h3 className="font-display font-bold text-xl text-slate-50 mt-3">{c.title}</h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">{c.description}</p>
              </div>
              <div className="pt-3 mt-3 border-t border-white/8 text-xs font-display font-bold text-amber-400">
                Launch →
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ==================== CAREER ==================== */
export function CareerPanel({
  progress,
  onBack,
  onStartEvent,
}: {
  progress: PlayerProgress;
  onBack: () => void;
  onStartEvent: (evt: CareerEvent) => void;
}) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-[#080c14]/88 safe-area-hud">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-10 px-3 flex items-center gap-1.5 bg-[#101724] hover:bg-[#192438] border border-white/15 text-sm font-medium text-slate-100 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <h2 className="font-display font-bold text-2xl sm:text-3xl leading-none text-slate-50">
              Career Championship
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {progress.racesWon} Wins · {progress.totalDistanceKm.toFixed(1)} km Driven · {progress.credits.toLocaleString()} CR
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pv-scroll py-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-w-6xl mx-auto">
          {CAREER_EVENTS.map((evt) => {
            const unlocked = isCareerUnlocked(evt, progress);
            const res = progress.careerResults[evt.id];
            const bestPos = res?.bestPosition;
            return (
              <div
                key={evt.id}
                className={`flex flex-col justify-between p-4 border ${
                  unlocked
                    ? 'bg-[#0e1522] border-white/14'
                    : 'bg-[#0a0f18]/70 border-white/8 opacity-65'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="capitalize">
                      Event {evt.index} · {evt.timeOfDay} · {evt.weather}
                    </span>
                    {bestPos ? (
                      <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                        <Trophy className="w-3.5 h-3.5" />
                        P{bestPos}
                      </span>
                    ) : !unlocked ? (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    ) : null}
                  </div>
                  <h3 className="font-display font-bold text-xl text-slate-50 mt-1">
                    {evt.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{evt.subtitle}</p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-4 mt-4 border-t border-white/8">
                  <div className="text-xs text-slate-300">
                    <span className="capitalize">{evt.mode === 'driftChallenge' ? 'Drift' : evt.mode === 'elimination' ? 'Knockout' : `${evt.laps} Laps`}</span>
                    <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
                    <span className="capitalize">{evt.difficulty}</span>
                    <span aria-hidden="true" className="mx-1.5 text-slate-600">·</span>
                    <span className="font-mono text-amber-400 tabular-nums">
                      {evt.rewardFirst.toLocaleString()} CR
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!unlocked}
                    onClick={() => onStartEvent(evt)}
                    className={`h-9 px-4 font-display font-bold text-xs whitespace-nowrap transition-colors ${
                      unlocked
                        ? 'bg-amber-500 hover:bg-amber-400 text-[#090c12]'
                        : 'bg-white/10 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {unlocked ? 'Race' : 'Locked'}
                  </button>
                </div>
                {!unlocked && evt.unlockRequirement && (
                  <p className="text-[11px] text-slate-500 mt-2">{evt.unlockRequirement}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ==================== PROGRESS: MISSIONS / ACHIEVEMENTS / LEADERBOARDS ==================== */
export function ProgressPanel({
  progress,
  onClaimMission,
  onBack,
}: {
  progress: PlayerProgress;
  onClaimMission: (missionId: string) => void;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<'missions' | 'achievements' | 'leaderboards'>('missions');
  const [lbCat, setLbCat] = useState<LeaderboardEntry['category']>('bestLap');

  const rows = progress.leaderboards.filter((e) => e.category === lbCat);

  const formatLbValue = (entry: LeaderboardEntry) => {
    if (entry.category === 'driftScore') return `${Math.round(entry.value).toLocaleString()} pts`;
    if (entry.category === 'pursuitEscape') return `${entry.value.toFixed(1)}s`;
    return formatTime(entry.value);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-[#080c14]/90 safe-area-hud">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-10 px-3 flex items-center gap-1.5 bg-[#101724] hover:bg-[#192438] border border-white/15 text-sm font-medium text-slate-100 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <h2 className="font-display font-bold text-2xl sm:text-3xl leading-none text-slate-50">
              Progress & Records
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {progress.racesCompleted} Races · {progress.racesWon} Wins · {progress.credits.toLocaleString()} CR
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-[#101724] border border-white/12 p-1">
          {(['missions', 'achievements', 'leaderboards'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`h-8 px-3.5 text-xs font-display font-bold capitalize whitespace-nowrap ${
                tab === t ? 'bg-amber-500 text-[#090c12]' : 'text-slate-300 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pv-scroll py-4 max-w-5xl w-full mx-auto">
        {tab === 'missions' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {MISSIONS.map((m) => {
              const current = getMetricValue(progress, m.metric);
              const done = current >= m.target;
              const claimed = progress.claimedMissionIds.includes(m.id);
              const pct = Math.min(100, Math.round((current / m.target) * 100));
              return (
                <div key={m.id} className="bg-[#0e1522] border border-white/12 p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display font-bold text-lg text-slate-50">{m.title}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">{m.description}</p>
                    </div>
                    <span className="font-mono text-xs text-amber-400 tabular-nums whitespace-nowrap">
                      +{m.reward.toLocaleString()} CR
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2 bg-white/12 overflow-hidden">
                      <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                      {Math.min(m.target, Math.floor(current * 10) / 10)} / {m.target}
                    </span>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!done || claimed}
                      onClick={() => onClaimMission(m.id)}
                      className={`h-8 px-4 text-xs font-display font-bold whitespace-nowrap ${
                        claimed
                          ? 'bg-emerald-950/50 text-emerald-400 border border-emerald-500/40 cursor-default'
                          : done
                          ? 'bg-amber-500 hover:bg-amber-400 text-[#090c12]'
                          : 'bg-white/8 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {claimed ? 'Claimed' : done ? 'Claim Reward' : 'In Progress'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'achievements' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ACHIEVEMENTS.map((a) => {
              const unlocked = progress.unlockedAchievementIds.includes(a.id);
              const val = getMetricValue(progress, a.metric);
              const pct = Math.min(100, Math.round((val / a.target) * 100));
              return (
                <div
                  key={a.id}
                  className={`p-4 border flex items-center justify-between gap-3 ${
                    unlocked
                      ? 'bg-amber-500/10 border-amber-400/50'
                      : 'bg-[#0e1522] border-white/10'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {unlocked ? (
                        <Check className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                      <h3 className="font-display font-bold text-base text-slate-50 truncate">
                        {a.title}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{a.description}</p>
                    <div className="h-1.5 bg-white/12 mt-2 max-w-[200px]">
                      <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-xs text-amber-400 tabular-nums">
                      +{a.reward.toLocaleString()} CR
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {unlocked ? 'Unlocked' : `${pct}%`}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'leaderboards' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'bestLap', label: 'Best Lap' },
                  { id: 'timeTrial', label: 'Time Trial' },
                  { id: 'driftScore', label: 'Drift Score' },
                  { id: 'pursuitEscape', label: 'Pursuit Escape' },
                ] as Array<{ id: LeaderboardEntry['category']; label: string }>
              ).map((c) => (
                <SegBtn
                  key={c.id}
                  active={lbCat === c.id}
                  onClick={() => setLbCat(c.id)}
                  label={c.label}
                />
              ))}
            </div>

            {rows.length === 0 ? (
              <div className="bg-[#0e1522] border border-white/12 p-8 text-center text-sm text-slate-400">
                No local records saved yet in this category. Complete a run to set the benchmark.
              </div>
            ) : (
              <div className="bg-[#0e1522] border border-white/12 divide-y divide-white/8">
                {rows.map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-display font-bold text-amber-400 w-6 tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="text-slate-100 font-semibold truncate">{entry.carName}</span>
                      <span className="text-xs text-slate-400 capitalize hidden sm:inline">
                        {entry.weather}
                      </span>
                    </div>
                    <div className="font-mono text-sm text-slate-100 tabular-nums whitespace-nowrap">
                      {formatLbValue(entry)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== LAN MULTIPLAYER LOBBY ==================== */
export function MultiplayerPanel({
  status,
  latencyMs,
  errorMsg,
  room,
  myPlayerId,
  networkInfo,
  rooms,
  playerName,
  onNameChange,
  onRefresh,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onUpdateConfig,
  onStartRace,
  onBack,
}: {
  status: 'disconnected' | 'connecting' | 'connected';
  latencyMs: number | null;
  errorMsg: string | null;
  room: MultiplayerRoomSnapshot | null;
  myPlayerId: string | null;
  networkInfo: NetworkInfo | null;
  rooms: DiscoveredRoom[];
  playerName: string;
  onNameChange: (name: string) => void;
  onRefresh: () => void;
  onCreateRoom: (config: MultiplayerRoomConfig) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onUpdateConfig: (cfg: Partial<MultiplayerRoomConfig>) => void;
  onStartRace: () => void;
  onBack: () => void;
}) {
  const [joinCode, setJoinCode] = useState('');
  const [createCfg, setCreateCfg] = useState<MultiplayerRoomConfig>({
    laps: 2,
    timeOfDay: 'sunset',
    weather: 'clear',
    traffic: false,
  });

  useEffect(() => {
    onRefresh();
  }, [onRefresh]);

  const isHost = Boolean(room && myPlayerId && room.hostId === myPlayerId);
  const me = room?.players.find((p) => p.id === myPlayerId);

  return (
    <div className="fixed inset-0 z-20 flex flex-col bg-[#080c14]/90 safe-area-hud">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-10 px-3 flex items-center gap-1.5 bg-[#101724] hover:bg-[#192438] border border-white/15 text-sm font-medium text-slate-100 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div>
            <h2 className="font-display font-bold text-2xl sm:text-3xl leading-none text-slate-50">
              LAN Multiplayer
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              WebSocket · {status}
              {latencyMs !== null ? ` · ${latencyMs} ms` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="h-9 px-3 flex items-center gap-1.5 bg-[#121a28] hover:bg-[#1b273c] border border-white/14 text-xs text-slate-200 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Rooms
        </button>
      </div>

      <div className="flex-1 overflow-y-auto pv-scroll py-4 max-w-5xl w-full mx-auto flex flex-col gap-4">
        {errorMsg && (
          <div className="bg-red-950/60 border border-red-500/50 px-3.5 py-2 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {!room ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Create Room */}
            <div className="bg-[#0e1522] border border-white/14 p-4 flex flex-col gap-3">
              <h3 className="font-display font-bold text-lg text-slate-50">Host a Room</h3>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-slate-300">Driver Name</label>
                <input
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => onNameChange(e.target.value)}
                  className="h-9 px-3 bg-[#131c2e] border border-white/15 text-sm text-slate-100 outline-none focus:border-amber-400"
                />
              </div>

              <SettingGroup label="Laps">
                {[1, 2, 3].map((l) => (
                  <SegBtn
                    key={l}
                    active={createCfg.laps === l}
                    onClick={() => setCreateCfg({ ...createCfg, laps: l })}
                    label={`${l}`}
                  />
                ))}
              </SettingGroup>

              <SettingGroup label="Weather">
                {(['clear', 'rain', 'storm', 'fog'] as WeatherType[]).map((w) => (
                  <SegBtn
                    key={w}
                    active={createCfg.weather === w}
                    onClick={() => setCreateCfg({ ...createCfg, weather: w })}
                    label={w[0].toUpperCase() + w.slice(1)}
                  />
                ))}
              </SettingGroup>

              <SettingGroup label="Time">
                {(['sunrise', 'midday', 'sunset', 'night'] as TimeOfDay[]).map((t) => (
                  <SegBtn
                    key={t}
                    active={createCfg.timeOfDay === t}
                    onClick={() => setCreateCfg({ ...createCfg, timeOfDay: t })}
                    label={t[0].toUpperCase() + t.slice(1)}
                  />
                ))}
              </SettingGroup>

              <button
                type="button"
                onClick={() => onCreateRoom(createCfg)}
                className="h-11 bg-amber-500 hover:bg-amber-400 text-[#090c12] font-display font-bold text-sm mt-1"
              >
                Create Room
              </button>
            </div>

            {/* Join Room / Open Lobbies */}
            <div className="bg-[#0e1522] border border-white/14 p-4 flex flex-col gap-3">
              <h3 className="font-display font-bold text-lg text-slate-50">Join a Room</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Room Code (e.g. A4K9)"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="flex-1 h-9 px-3 bg-[#131c2e] border border-white/15 text-sm font-mono uppercase text-slate-100 outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={joinCode.trim().length < 3}
                  onClick={() => onJoinRoom(joinCode.trim())}
                  className="h-9 px-4 bg-sky-500 hover:bg-sky-400 disabled:bg-white/10 disabled:text-slate-500 text-[#090c12] font-display font-bold text-xs whitespace-nowrap"
                >
                  Join
                </button>
              </div>

              <div className="flex flex-col gap-1.5 mt-1">
                <span className="text-xs text-slate-400">Open LAN Rooms</span>
                {rooms.length === 0 ? (
                  <div className="bg-[#0a0f18] border border-white/8 p-3 text-xs text-slate-500">
                    No active rooms found. Create one to invite drivers on this network.
                  </div>
                ) : (
                  rooms.map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => onJoinRoom(r.code)}
                      className="flex items-center justify-between px-3 py-2 bg-[#131c2e] hover:bg-[#1d2a44] border border-white/12 text-left"
                    >
                      <div>
                        <span className="font-mono font-bold text-amber-400 mr-2">{r.code}</span>
                        <span className="text-xs text-slate-200">{r.hostName}</span>
                      </div>
                      <span className="text-xs text-slate-400 tabular-nums">
                        {r.playerCount}/{r.maxPlayers} · {r.laps}L · {r.weather}
                      </span>
                    </button>
                  ))
                )}
              </div>

              {networkInfo && (
                <div className="mt-auto pt-3 border-t border-white/10 text-[11px] text-slate-400 space-y-1">
                  {networkInfo.lanUrls.length > 0 && (
                    <div>
                      LAN URL:{' '}
                      <span className="font-mono text-slate-200">{networkInfo.lanUrls[0]}</span>
                    </div>
                  )}
                  <div>{networkInfo.bluetoothNote}</div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Active Room Lobby */
          <div className="bg-[#0e1522] border border-white/14 p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div className="text-xs text-slate-400">Room Code</div>
                <div className="font-mono font-bold text-3xl text-amber-400 tracking-widest">
                  {room.code}
                </div>
              </div>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="h-9 px-3 border border-white/15 text-xs text-slate-300 hover:text-white"
              >
                Leave Room
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {room.players.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between px-3.5 py-2.5 border ${
                    p.id === myPlayerId
                      ? 'bg-amber-500/12 border-amber-400/50'
                      : 'bg-[#121a28] border-white/12'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3 h-3 shrink-0"
                      style={{ backgroundColor: p.paintHex }}
                    />
                    <span className="text-sm font-semibold text-slate-100 truncate">
                      {p.name}
                      {p.id === room.hostId ? ' (Host)' : ''}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      p.ready ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {p.ready ? 'Ready' : 'Waiting'}
                  </span>
                </div>
              ))}
            </div>

            {isHost && (
              <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
                <SettingGroup label="Race Laps">
                  {[1, 2, 3].map((l) => (
                    <SegBtn
                      key={l}
                      active={room.config.laps === l}
                      onClick={() => onUpdateConfig({ laps: l })}
                      label={`${l}`}
                    />
                  ))}
                </SettingGroup>
                <SettingGroup label="Weather">
                  {(['clear', 'rain', 'storm', 'fog'] as WeatherType[]).map((w) => (
                    <SegBtn
                      key={w}
                      active={room.config.weather === w}
                      onClick={() => onUpdateConfig({ weather: w })}
                      label={w[0].toUpperCase() + w.slice(1)}
                    />
                  ))}
                </SettingGroup>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={onToggleReady}
                className="flex-1 h-11 bg-[#162033] hover:bg-[#1f2d47] border border-white/15 text-slate-100 font-display font-bold text-sm"
              >
                {me?.ready ? 'Cancel Ready' : 'Ready Up'}
              </button>
              {isHost && (
                <button
                  type="button"
                  onClick={onStartRace}
                  className="flex-1 h-11 bg-amber-500 hover:bg-amber-400 text-[#090c12] font-display font-bold text-sm"
                >
                  Start Race
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== QUICK RACE ==================== */
export function QuickRacePanel({
  config,
  onChange,
  onBack,
  onStart,
}: {
  config: QuickRaceConfig;
  onChange: (next: QuickRaceConfig) => void;
  onBack: () => void;
  onStart: () => void;
}) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-[#080c14]/86 safe-area-hud">
      <div className="w-full max-w-2xl bg-[#0e1522] border border-white/15 p-5 sm:p-6 flex flex-col gap-4 max-h-[92vh] overflow-y-auto pv-scroll">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h2 className="font-display font-bold text-2xl text-slate-50">Quick Race Setup</h2>
            <p className="text-xs text-slate-400">Configure rules, weather, and sunrise-to-night lighting.</p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 flex items-center gap-1.5 bg-[#162033] hover:bg-[#1f2d47] border border-white/12 text-xs text-slate-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        </div>

        <SettingGroup label="Mode">
          {(
            [
              { id: 'quickRace', label: 'Race' },
              { id: 'timeTrial', label: 'Time Trial' },
              { id: 'driftChallenge', label: 'Drift' },
              { id: 'elimination', label: 'Elimination' },
              { id: 'pursuit', label: 'Pursuit' },
            ] as Array<{ id: GameMode; label: string }>
          ).map((m) => (
            <SegBtn
              key={m.id}
              active={config.mode === m.id}
              onClick={() => onChange({ ...config, mode: m.id })}
              label={m.label}
            />
          ))}
        </SettingGroup>

        {config.mode !== 'driftChallenge' && config.mode !== 'pursuit' && (
          <SettingGroup label="Laps">
            {[1, 2, 3, 5].map((l) => (
              <SegBtn
                key={l}
                active={config.laps === l}
                onClick={() => onChange({ ...config, laps: l })}
                label={`${l}`}
              />
            ))}
          </SettingGroup>
        )}

        {config.mode === 'pursuit' ? (
          <SettingGroup label="Heat Level">
            {[1, 2, 3, 4, 5].map((h) => (
              <SegBtn
                key={h}
                active={config.heatLevel === h}
                onClick={() => onChange({ ...config, heatLevel: h })}
                label={`Heat ${h}`}
              />
            ))}
          </SettingGroup>
        ) : (
          config.mode !== 'timeTrial' &&
          config.mode !== 'driftChallenge' && (
            <>
              <SettingGroup label="AI Opponents">
                {[1, 2, 3, 4, 5].map((n) => (
                  <SegBtn
                    key={n}
                    active={config.aiCount === n}
                    onClick={() => onChange({ ...config, aiCount: n })}
                    label={`${n}`}
                  />
                ))}
              </SettingGroup>

              <SettingGroup label="Difficulty">
                {(['easy', 'pro', 'elite'] as Difficulty[]).map((d) => (
                  <SegBtn
                    key={d}
                    active={config.difficulty === d}
                    onClick={() => onChange({ ...config, difficulty: d })}
                    label={d[0].toUpperCase() + d.slice(1)}
                  />
                ))}
              </SettingGroup>
            </>
          )
        )}

        <SettingGroup label="Time of Day">
          {(['sunrise', 'midday', 'sunset', 'night', 'dynamic'] as TimeOfDay[]).map((t) => (
            <SegBtn
              key={t}
              active={config.timeOfDay === t}
              onClick={() => onChange({ ...config, timeOfDay: t })}
              label={t[0].toUpperCase() + t.slice(1)}
            />
          ))}
        </SettingGroup>

        <SettingGroup label="Weather">
          {(['clear', 'overcast', 'rain', 'storm', 'fog'] as WeatherType[]).map((w) => (
            <SegBtn
              key={w}
              active={config.weather === w}
              onClick={() => onChange({ ...config, weather: w })}
              label={w[0].toUpperCase() + w.slice(1)}
            />
          ))}
        </SettingGroup>

        <SettingGroup label="City Traffic">
          <SegBtn
            active={config.traffic}
            onClick={() => onChange({ ...config, traffic: true })}
            label="On"
          />
          <SegBtn
            active={!config.traffic}
            onClick={() => onChange({ ...config, traffic: false })}
            label="Off"
          />
        </SettingGroup>

        <button
          type="button"
          onClick={onStart}
          className="h-12 w-full bg-amber-500 hover:bg-amber-400 text-[#090c12] font-display font-bold text-base tracking-wide mt-1"
        >
          Start Event
        </button>
      </div>
    </div>
  );
}

/* ==================== SETTINGS ==================== */
export function SettingsPanel({
  settings,
  onChange,
  onResetProgress,
  onBack,
}: {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onResetProgress: () => void;
  onBack: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-[#080c14]/88 safe-area-hud">
      <div className="w-full max-w-2xl bg-[#0e1522] border border-white/15 p-5 sm:p-6 flex flex-col gap-3.5 max-h-[92vh] overflow-y-auto pv-scroll">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h2 className="font-display font-bold text-2xl text-slate-50">Settings</h2>
            <p className="text-xs text-slate-400">Tune graphics quality, weather, camera, and audio.</p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 flex items-center gap-1.5 bg-[#162033] hover:bg-[#1f2d47] border border-white/12 text-xs text-slate-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Done
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">Graphics Preset</span>
            <span className="text-xs text-slate-400">
              {GRAPHICS_PRESET_INFO[settings.graphics].detail}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {(['low', 'medium', 'high', 'ultra'] as GraphicsPreset[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChange({ ...settings, graphics: preset })}
                className={`h-10 font-display font-bold text-xs border transition-colors ${
                  settings.graphics === preset
                    ? 'bg-amber-500 text-[#090c12] border-amber-400'
                    : 'bg-[#131b2b] text-slate-200 border-white/14 hover:border-white/40'
                }`}
              >
                {GRAPHICS_PRESET_INFO[preset].label}
              </button>
            ))}
          </div>
        </div>

        <SettingGroup label="Time of Day">
          {(['sunrise', 'midday', 'sunset', 'night', 'dynamic'] as TimeOfDay[]).map((t) => (
            <SegBtn
              key={t}
              active={settings.timeOfDay === t}
              onClick={() => onChange({ ...settings, timeOfDay: t })}
              label={t[0].toUpperCase() + t.slice(1)}
            />
          ))}
        </SettingGroup>

        <SettingGroup label="Weather">
          {(['clear', 'overcast', 'rain', 'storm', 'fog'] as WeatherType[]).map((w) => (
            <SegBtn
              key={w}
              active={settings.weather === w}
              onClick={() => onChange({ ...settings, weather: w })}
              label={w[0].toUpperCase() + w.slice(1)}
            />
          ))}
        </SettingGroup>

        <SettingGroup label="Camera View">
          {(['chase', 'far', 'hood', 'interior'] as CameraMode[]).map((c) => (
            <SegBtn
              key={c}
              active={settings.cameraMode === c}
              onClick={() => onChange({ ...settings, cameraMode: c })}
              label={
                c === 'chase'
                  ? 'Chase'
                  : c === 'far'
                  ? 'Far'
                  : c === 'hood'
                  ? 'Hood'
                  : 'Cockpit'
              }
            />
          ))}
        </SettingGroup>

        <SettingGroup label="Selective Bloom">
          <SegBtn
            active={settings.bloomEnabled}
            onClick={() => onChange({ ...settings, bloomEnabled: true })}
            label="On (High/Ultra)"
          />
          <SegBtn
            active={!settings.bloomEnabled}
            onClick={() => onChange({ ...settings, bloomEnabled: false })}
            label="Off"
          />
        </SettingGroup>

        <SettingGroup label="Adaptive Res">
          <SegBtn
            active={settings.adaptiveResolution}
            onClick={() => onChange({ ...settings, adaptiveResolution: true })}
            label="Auto (4GB Safe)"
          />
          <SegBtn
            active={!settings.adaptiveResolution}
            onClick={() => onChange({ ...settings, adaptiveResolution: false })}
            label="Fixed"
          />
        </SettingGroup>

        <SettingGroup label="Touch Controls">
          {(['auto', 'buttons', 'hidden'] as TouchControlLayout[]).map((t) => (
            <SegBtn
              key={t}
              active={settings.touchLayout === t}
              onClick={() => onChange({ ...settings, touchLayout: t })}
              label={t === 'auto' ? 'Auto' : t === 'buttons' ? 'Always On' : 'Hidden'}
            />
          ))}
        </SettingGroup>

        <SettingGroup label="Speed Unit">
          {(['kmh', 'mph'] as SpeedUnit[]).map((u) => (
            <SegBtn
              key={u}
              active={settings.speedUnit === u}
              onClick={() => onChange({ ...settings, speedUnit: u })}
              label={u.toUpperCase()}
            />
          ))}
        </SettingGroup>

        <div className="flex flex-col gap-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">Master Volume</span>
            <div className="flex items-center gap-3">
              <span className="font-mono text-slate-300 tabular-nums">
                {settings.muted ? 'Muted' : `${Math.round(settings.masterVolume * 100)}%`}
              </span>
              <button
                type="button"
                onClick={() => onChange({ ...settings, muted: !settings.muted })}
                className="text-amber-400 hover:text-amber-300 text-xs font-medium"
              >
                {settings.muted ? 'Unmute' : 'Mute'}
              </button>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.masterVolume}
            onChange={(e) =>
              onChange({
                ...settings,
                masterVolume: parseFloat(e.target.value),
                muted: false,
              })
            }
            className="pv-range w-full"
          />
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 mt-1 border-t border-white/10">
          <span className="text-xs text-slate-400">Progress is saved automatically on this device.</span>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="h-9 px-3 text-xs font-medium text-red-400 hover:text-red-300 border border-red-500/30 hover:border-red-400 whitespace-nowrap"
            >
              Reset Progress
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetProgress();
                  setConfirmReset(false);
                }}
                className="h-9 px-3 text-xs font-semibold bg-red-600 hover:bg-red-500 text-white whitespace-nowrap"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-9 px-3 text-xs text-slate-300 border border-white/15 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==================== PAUSE MODAL ==================== */
export function PauseModal({
  onResume,
  onRestart,
  onSettings,
  onQuit,
}: {
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onQuit: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060911]/80 safe-area-hud">
      <div className="w-full max-w-sm bg-[#0e1522] border border-white/15 p-6 flex flex-col gap-3">
        <h2 className="font-display font-bold text-3xl text-slate-50 text-center mb-1">
          Paused
        </h2>
        <button
          type="button"
          onClick={onResume}
          className="h-11 bg-amber-500 hover:bg-amber-400 text-[#090c12] font-display font-bold text-sm"
        >
          Resume
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="h-11 bg-[#162033] hover:bg-[#1f2d47] border border-white/14 text-slate-100 font-medium text-sm flex items-center justify-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          Restart
        </button>
        <button
          type="button"
          onClick={onSettings}
          className="h-11 bg-[#162033] hover:bg-[#1f2d47] border border-white/14 text-slate-100 font-medium text-sm"
        >
          Settings
        </button>
        <button
          type="button"
          onClick={onQuit}
          className="h-10 text-sm text-slate-400 hover:text-slate-100 mt-1"
        >
          Return to Menu
        </button>
      </div>
    </div>
  );
}

/* ==================== FINISH RESULTS MODAL ==================== */
export function FinishModal({
  eventTitle,
  standings,
  rewardEarned,
  driftScore,
  topSpeedKmh,
  bestLapMs,
  isNewBestLap,
  pursuitResult,
  canReplay,
  speedUnit,
  onRestart,
  onReplay,
  onGarage,
  onMenu,
}: {
  eventTitle: string;
  standings: RacerStanding[];
  rewardEarned: number;
  driftScore: number;
  topSpeedKmh: number;
  bestLapMs: number | null;
  isNewBestLap: boolean;
  pursuitResult?: 'none' | 'escaped' | 'busted';
  canReplay?: boolean;
  speedUnit: SpeedUnit;
  onRestart: () => void;
  onReplay?: () => void;
  onGarage: () => void;
  onMenu: () => void;
}) {
  const playerRow = standings.find((s) => s.isPlayer);
  const pos = playerRow?.position ?? standings.length;
  const ordinal = pos === 1 ? '1st' : pos === 2 ? '2nd' : pos === 3 ? '3rd' : `${pos}th`;
  const speedText =
    speedUnit === 'mph'
      ? `${Math.round(topSpeedKmh * 0.621371)} mph`
      : `${topSpeedKmh} km/h`;

  const headline =
    pursuitResult === 'escaped'
      ? 'Escaped!'
      : pursuitResult === 'busted'
      ? 'Busted'
      : `Finished ${ordinal}`;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060911]/86 safe-area-hud">
      <div className="w-full max-w-2xl bg-[#0e1522] border border-white/15 p-5 sm:p-6 flex flex-col gap-4 max-h-[92vh] overflow-y-auto pv-scroll">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Flag className="w-3.5 h-3.5 text-amber-400" />
              <span>{eventTitle}</span>
            </div>
            <h2
              className={`font-display italic font-bold text-4xl leading-tight ${
                pursuitResult === 'busted'
                  ? 'text-red-400'
                  : pursuitResult === 'escaped'
                  ? 'text-emerald-400'
                  : 'text-slate-50'
              }`}
            >
              {headline}
            </h2>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-400">Reward Earned</div>
            <div className="font-mono font-bold text-2xl text-amber-400 tabular-nums">
              +{rewardEarned.toLocaleString()} CR
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-left">
          <div className="bg-[#131b2b] border border-white/10 px-3 py-2">
            <div className="text-[11px] text-slate-400">Best Lap</div>
            <div className="font-mono font-bold text-base text-slate-100 tabular-nums flex items-center gap-1.5">
              {bestLapMs ? formatTime(bestLapMs) : '--:--.--'}
              {isNewBestLap && <Check className="w-3.5 h-3.5 text-emerald-400" />}
            </div>
          </div>
          <div className="bg-[#131b2b] border border-white/10 px-3 py-2">
            <div className="text-[11px] text-slate-400">Top Speed</div>
            <div className="font-mono font-bold text-base text-slate-100 tabular-nums">
              {speedText}
            </div>
          </div>
          <div className="bg-[#131b2b] border border-white/10 px-3 py-2">
            <div className="text-[11px] text-slate-400">Drift Score</div>
            <div className="font-mono font-bold text-base text-slate-100 tabular-nums">
              {driftScore.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="flex flex-col divide-y divide-white/8 border border-white/10 bg-[#0b101b]">
          {standings.map((row) => (
            <div
              key={row.id}
              className={`flex items-center justify-between gap-3 px-3.5 py-2 text-sm ${
                row.isPlayer ? 'bg-amber-500/12 text-amber-200 font-semibold' : 'text-slate-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-display font-bold w-6 text-slate-400 tabular-nums">
                  {row.position}
                </span>
                <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: row.color }} />
                <span className="truncate">{row.name}</span>
                <span className="text-xs text-slate-500 hidden sm:inline truncate">
                  {row.carName}
                </span>
              </div>
              <div className="font-mono text-xs tabular-nums text-slate-300 whitespace-nowrap">
                {row.eliminated
                  ? 'OUT'
                  : row.finished
                  ? formatTime(row.finishTimeMs)
                  : `+${row.gapSeconds.toFixed(1)}s`}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onRestart}
            className="flex-1 min-w-[120px] h-11 bg-amber-500 hover:bg-amber-400 text-[#090c12] font-display font-bold text-sm"
          >
            Race Again
          </button>
          {canReplay && onReplay && (
            <button
              type="button"
              onClick={onReplay}
              className="flex-1 min-w-[120px] h-11 bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/60 text-sky-200 font-display font-bold text-sm flex items-center justify-center gap-1.5"
            >
              <Play className="w-4 h-4 fill-current" />
              Replay
            </button>
          )}
          <button
            type="button"
            onClick={onGarage}
            className="flex-1 min-w-[100px] h-11 bg-[#162033] hover:bg-[#1f2d47] border border-white/15 text-slate-100 font-medium text-sm"
          >
            Garage
          </button>
          <button
            type="button"
            onClick={onMenu}
            className="h-11 px-5 bg-[#101724] hover:bg-[#192438] border border-white/12 text-slate-200 font-medium text-sm"
          >
            Menu
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <span className="text-xs font-semibold text-slate-200">{label}</span>
      <div className="flex items-center gap-1.5 flex-wrap">{children}</div>
    </div>
  );
}

function SegBtn({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-8 px-3 text-xs font-semibold border whitespace-nowrap transition-colors ${
        active
          ? 'bg-amber-500 text-[#090c12] border-amber-400'
          : 'bg-[#131b2b] text-slate-200 border-white/14 hover:border-white/40'
      }`}
    >
      {label}
    </button>
  );
}
