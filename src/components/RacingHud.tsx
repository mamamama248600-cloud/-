import { useMemo } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Flame,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { HudSnapshot, SpeedUnit, TouchControlLayout, TouchInputState } from '../game/types';

function formatTime(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${mins}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function formatSecs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

// Deterministic droplet positions for lightweight zero-GC cockpit windshield rain overlay
const WINDSHIELD_DROPS = Array.from({ length: 34 }, (_, i) => {
  const seed = (i * 9301 + 49297) % 233280;
  const r1 = seed / 233280;
  const r2 = ((i * 7919 + 1301) % 1000) / 1000;
  const r3 = ((i * 3571 + 417) % 1000) / 1000;
  return {
    x: 6 + r1 * 88,
    y: 5 + r2 * 76,
    r: 1.8 + r3 * 3.8,
    streak: 10 + r3 * 24,
    phase: r2 * 6.28,
  };
});

interface RacingHudProps {
  hud: HudSnapshot;
  trackOutline: Array<{ x: number; z: number }>;
  speedUnit: SpeedUnit;
  touchLayout: TouchControlLayout;
  muted: boolean;
  onPause: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onResetCar: () => void;
  onTouchChange: (patch: Partial<TouchInputState>) => void;
  // Replay controls
  onToggleReplayPause?: () => void;
  onScrubReplay?: (timeSec: number) => void;
  onCycleReplayCamera?: () => void;
  onExitReplay?: () => void;
}

export function RacingHud({
  hud,
  trackOutline,
  speedUnit,
  touchLayout,
  muted,
  onPause,
  onCycleCamera,
  onToggleMute,
  onResetCar,
  onTouchChange,
  onToggleReplayPause,
  onScrubReplay,
  onCycleReplayCamera,
  onExitReplay,
}: RacingHudProps) {
  const isTouchDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }, []);

  const showTouchControls =
    !hud.isReplay &&
    (touchLayout === 'buttons' || (touchLayout === 'auto' && isTouchDevice));

  const speedDisplay =
    speedUnit === 'mph' ? Math.round(hud.speedKmh * 0.621371) : hud.speedKmh;

  const minimapBounds = useMemo(() => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of trackOutline) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const pad = 35;
    const w = Math.max(1, maxX - minX + pad * 2);
    const h = Math.max(1, maxZ - minZ + pad * 2);
    const scale = 96 / Math.max(w, h);
    const offX = (112 - w * scale) * 0.5;
    const offY = (112 - h * scale) * 0.5;
    const mapPt = (x: number, z: number) => ({
      x: offX + (x - minX + pad) * scale,
      y: offY + (z - minZ + pad) * scale,
    });
    const pathD =
      trackOutline
        .map((p, i) => {
          const pt = mapPt(p.x, p.z);
          return `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
        })
        .join(' ') + ' Z';
    return { pathD, mapPt };
  }, [trackOutline]);

  const bindTouchKey = (key: keyof TouchInputState) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      onTouchChange({ [key]: true });
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onTouchChange({ [key]: false });
    },
    onPointerCancel: () => onTouchChange({ [key]: false }),
    onLostPointerCapture: () => onTouchChange({ [key]: false }),
  });

  const rpmBars = 14;
  const activeRpmBars = Math.round(hud.rpmNorm * rpmBars);
  const showCockpitRain =
    !hud.isReplay &&
    hud.cameraMode === 'interior' &&
    hud.rainIntensity > 0.12 &&
    !hud.inTunnel;

  const zoneLabel = hud.inTunnel
    ? 'Tunnel'
    : hud.onBridge
    ? 'Harbor Bridge'
    : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between safe-area-hud">
      {/* Cockpit windshield rain droplets & A-pillar framing (interior camera only) */}
      {!hud.isReplay && hud.cameraMode === 'interior' && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
          {/* Subtle dark A-pillar & roof brow */}
          <div className="fixed inset-x-0 top-0 h-5 bg-gradient-to-b from-[#070a0f]/80 to-transparent" />
          <div className="fixed top-0 bottom-0 left-0 w-7 bg-gradient-to-r from-[#070a0f]/75 to-transparent" />
          <div className="fixed top-0 bottom-0 right-0 w-7 bg-gradient-to-l from-[#070a0f]/75 to-transparent" />

          {/* Animated rain droplets streaked upward by airflow */}
          {showCockpitRain && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="fixed inset-0 w-full h-full"
              style={{ opacity: Math.min(0.85, hud.rainIntensity * 0.92) }}
            >
              {WINDSHIELD_DROPS.map((d, i) => {
                const shift = ((hud.raceTimeMs * 0.0012 * (0.4 + hud.speedKmh / 140) + d.phase) % 1) * 14;
                const y = (d.y - shift + 100) % 88;
                const streakLen = Math.min(20, (hud.speedKmh / 160) * d.streak * 0.45);
                return (
                  <g key={i}>
                    {streakLen > 1.2 && (
                      <line
                        x1={d.x}
                        y1={y}
                        x2={d.x + (d.x - 50) * 0.015 * streakLen * 0.15}
                        y2={y + streakLen * 0.35}
                        stroke="rgba(210,235,255,0.42)"
                        strokeWidth={0.28}
                        strokeLinecap="round"
                      />
                    )}
                    <circle
                      cx={d.x}
                      cy={y}
                      r={d.r * 0.22}
                      fill="rgba(225,242,255,0.58)"
                      stroke="rgba(255,255,255,0.35)"
                      strokeWidth={0.08}
                    />
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      )}

      {/* Subtle top-edge amber flash on checkpoint pass */}
      {hud.checkpointFlash > 0.05 && (
        <div
          className="fixed inset-x-0 top-0 h-1 bg-amber-400"
          style={{ opacity: Math.min(1, hud.checkpointFlash) }}
        />
      )}

      {/* REPLAY OVERLAY BAR */}
      {hud.isReplay ? (
        <>
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="bg-[#0a0f18]/88 border border-amber-400/50 px-3.5 py-2 flex items-center gap-3">
              <span className="font-display font-bold text-sm tracking-wider text-amber-400 uppercase">
                Replay
              </span>
              <span className="text-xs text-slate-300 capitalize">
                {hud.replayCamera} Cam
              </span>
            </div>
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={onCycleReplayCamera}
                className="h-10 px-3.5 flex items-center gap-1.5 bg-[#0a0f18]/88 hover:bg-[#172133] border border-white/15 text-xs font-medium text-slate-100 whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                Camera
              </button>
              <button
                type="button"
                onClick={onExitReplay}
                className="h-10 px-3.5 flex items-center gap-1.5 bg-[#0a0f18]/88 hover:bg-[#172133] border border-amber-400/50 text-xs font-semibold text-amber-400 whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                Exit
              </button>
            </div>
          </div>

          <div className="relative z-10 pointer-events-auto max-w-2xl w-full mx-auto bg-[#0a0f18]/90 border border-white/15 px-4 py-3 flex items-center gap-3">
            <button
              type="button"
              onClick={onToggleReplayPause}
              aria-label={hud.replayPaused ? 'Play replay' : 'Pause replay'}
              className="w-9 h-9 shrink-0 flex items-center justify-center bg-amber-500 hover:bg-amber-400 text-[#090c12]"
            >
              {hud.replayPaused ? (
                <Play className="w-4 h-4 fill-current" />
              ) : (
                <Pause className="w-4 h-4" />
              )}
            </button>
            <span className="font-mono text-xs text-slate-200 tabular-nums w-12">
              {formatSecs(hud.replayTimeSec)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, hud.replayDurationSec)}
              step={0.1}
              value={hud.replayTimeSec}
              onChange={(e) => onScrubReplay?.(parseFloat(e.target.value))}
              className="pv-range flex-1"
            />
            <span className="font-mono text-xs text-slate-400 tabular-nums w-12 text-right">
              {formatSecs(hud.replayDurationSec)}
            </span>
          </div>
        </>
      ) : (
        <>
          {/* TOP BAR */}
          <div className="relative z-10 flex items-start justify-between gap-4">
            {/* Top-Left: Mode-specific telemetry */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-stretch gap-2 bg-[#0a0f18]/84 border border-white/12 px-3 py-2">
                {hud.mode === 'freeDrive' ? (
                  <div className="flex items-center gap-4">
                    <div className="flex flex-col">
                      <span className="text-[11px] text-slate-400 leading-none">Mode</span>
                      <span className="font-display font-semibold text-lg text-amber-400 leading-tight">
                        Free Drive
                      </span>
                    </div>
                    <div className="flex flex-col pl-3 border-l border-white/12">
                      <span className="text-[11px] text-slate-400 leading-none">Drift Bank</span>
                      <span className="font-mono font-semibold text-base text-slate-100 tabular-nums">
                        {hud.totalDriftScoreRun.toLocaleString()}
                      </span>
                    </div>
                  </div>
                ) : hud.mode === 'driftChallenge' ? (
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col pr-3 border-r border-white/12">
                      <span className="text-[11px] text-slate-400 leading-none">Time Left</span>
                      <span
                        className={`font-mono font-bold text-xl leading-tight tabular-nums ${
                          hud.driftTimeLeftSec < 15 ? 'text-red-400' : 'text-amber-400'
                        }`}
                      >
                        {formatSecs(hud.driftTimeLeftSec)}
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[11px] text-slate-400 leading-none">Drift Total</span>
                      <span className="font-mono font-semibold text-lg leading-tight text-slate-100 tabular-nums">
                        {hud.totalDriftScoreRun.toLocaleString()}
                      </span>
                    </div>
                  </div>
                ) : hud.mode === 'pursuit' ? (
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5 pr-3 border-r border-white/12">
                      <ShieldAlert className="w-5 h-5 text-red-400" />
                      <div className="flex flex-col">
                        <span className="text-[11px] text-slate-400 leading-none">Heat</span>
                        <span className="font-display font-bold text-xl leading-tight text-red-400 tabular-nums">
                          {hud.pursuitHeat}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 min-w-[116px]">
                      <div className="flex items-center justify-between text-[10px] text-slate-300">
                        <span>{hud.pursuitBustedNorm > 0.05 ? 'Busted Risk' : 'Escape'}</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(
                            (hud.pursuitBustedNorm > 0.05
                              ? hud.pursuitBustedNorm
                              : hud.pursuitEscapeNorm) * 100
                          )}
                          %
                        </span>
                      </div>
                      <div className="h-2 bg-white/12 overflow-hidden">
                        <div
                          className={`h-full transition-[width] duration-100 ${
                            hud.pursuitBustedNorm > 0.05 ? 'bg-red-500' : 'bg-emerald-400'
                          }`}
                          style={{
                            width: `${Math.round(
                              (hud.pursuitBustedNorm > 0.05
                                ? hud.pursuitBustedNorm
                                : hud.pursuitEscapeNorm) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ) : hud.mode === 'timeTrial' ? (
                  <>
                    <div className="flex flex-col justify-center pr-3 border-r border-white/12">
                      <span className="text-[11px] text-slate-400 leading-none">Lap</span>
                      <span className="font-display font-semibold text-xl leading-tight text-slate-100 tabular-nums">
                        {hud.lap}
                        <span className="text-sm text-slate-400">/{hud.totalLaps}</span>
                      </span>
                    </div>
                    <div className="flex flex-col justify-center pr-3 border-r border-white/12 min-w-[82px]">
                      <span className="text-[11px] text-slate-400 leading-none">Time</span>
                      <span className="font-mono font-semibold text-base leading-tight text-slate-100 tabular-nums">
                        {formatTime(hud.raceTimeMs)}
                      </span>
                    </div>
                    <div className="flex flex-col justify-center min-w-[66px]">
                      <span className="text-[11px] text-slate-400 leading-none">Ghost</span>
                      <span
                        className={`font-mono font-semibold text-sm leading-tight tabular-nums ${
                          hud.ghostDeltaSec === null
                            ? 'text-slate-400'
                            : hud.ghostDeltaSec <= 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                        }`}
                      >
                        {hud.ghostDeltaSec === null
                          ? hud.ghostActive
                            ? '0.00s'
                            : '--'
                          : `${hud.ghostDeltaSec <= 0 ? '' : '+'}${hud.ghostDeltaSec.toFixed(2)}s`}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline pr-3 border-r border-white/12">
                      <span className="font-display italic font-bold text-3xl sm:text-4xl leading-none text-amber-400 tabular-nums">
                        {hud.position}
                      </span>
                      <span className="font-display text-sm text-slate-400 ml-0.5 tabular-nums">
                        /{hud.totalRacers}
                      </span>
                    </div>
                    <div className="flex flex-col justify-center pr-3 border-r border-white/12 min-w-[66px]">
                      <span className="text-[11px] text-slate-400 leading-none">Lap</span>
                      <span className="font-display font-semibold text-xl leading-tight text-slate-100 tabular-nums">
                        {hud.lap}
                        <span className="text-sm text-slate-400">/{hud.totalLaps}</span>
                      </span>
                    </div>
                    <div className="flex flex-col justify-center min-w-[82px]">
                      <span className="text-[11px] text-slate-400 leading-none">Time</span>
                      <span className="font-mono font-semibold text-base leading-tight text-slate-100 tabular-nums">
                        {formatTime(hud.raceTimeMs)}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {(zoneLabel || hud.weather !== 'clear') && (
                <div className="text-[11px] text-slate-300/90 px-2.5 py-0.5 bg-[#0a0f18]/72 border border-white/10 self-start capitalize">
                  {zoneLabel ? zoneLabel : hud.weather}
                  {zoneLabel && hud.weather !== 'clear' ? ` · ${hud.weather}` : ''}
                </div>
              )}
            </div>

            {/* Center Status Callouts */}
            <div className="flex flex-col items-center gap-1.5 mt-1">
              {hud.statusBanner && (
                <div className="bg-amber-500/95 text-[#090c12] font-display font-bold tracking-wider text-sm px-4 py-1 border border-amber-200/70">
                  {hud.statusBanner}
                </div>
              )}
              {hud.wrongWay && (
                <div className="bg-red-600/90 text-white font-display font-bold tracking-wider text-sm px-3.5 py-1 border border-red-300/60">
                  WRONG WAY · PRESS R
                </div>
              )}
              {hud.drifting && hud.driftPoints > 0 && (
                <div className="bg-[#0a0f18]/85 border border-amber-400/60 px-3 py-1 flex items-baseline gap-2">
                  <span className="text-xs text-amber-400 font-semibold">Drift</span>
                  <span className="font-mono font-bold text-lg text-slate-50 tabular-nums">
                    +{hud.driftPoints.toLocaleString()}
                  </span>
                  <span className="font-display font-bold text-sm text-amber-400 tabular-nums">
                    x{hud.driftMultiplier}
                  </span>
                </div>
              )}
              {!hud.drifting && hud.driftBankToast > 0 && (
                <div className="bg-amber-500/90 text-[#090c12] font-display font-bold text-sm px-3 py-0.5 tabular-nums">
                  +{hud.driftBankToast.toLocaleString()} Drift
                </div>
              )}
              {hud.nearMissToast && (
                <div className="bg-sky-500/90 text-[#090c12] font-display font-bold text-xs px-3 py-0.5">
                  {hud.nearMissToast}
                </div>
              )}
            </div>

            {/* Top-Right: Actions & Minimap */}
            <div className="flex flex-col items-end gap-2">
              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onResetCar}
                  aria-label="Reset car to track"
                  title="Reset to track (R)"
                  className="w-10 h-10 flex items-center justify-center bg-[#0a0f18]/82 hover:bg-[#172133] border border-white/15 text-slate-200 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onCycleCamera}
                  aria-label="Change camera view"
                  title="Camera (C)"
                  className="w-10 h-10 flex items-center justify-center bg-[#0a0f18]/82 hover:bg-[#172133] border border-white/15 text-slate-200 transition-colors"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  title={muted ? 'Unmute' : 'Mute'}
                  className="w-10 h-10 flex items-center justify-center bg-[#0a0f18]/82 hover:bg-[#172133] border border-white/15 text-slate-200 transition-colors"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={onPause}
                  aria-label="Pause game"
                  title="Pause (Esc)"
                  className="w-10 h-10 flex items-center justify-center bg-[#0a0f18]/82 hover:bg-[#172133] border border-amber-400/50 text-amber-400 transition-colors"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>

              <div className="hidden sm:block w-[112px] h-[112px] bg-[#0a0f18]/78 border border-white/12">
                <svg viewBox="0 0 112 112" className="w-full h-full">
                  <path
                    d={minimapBounds.pathD}
                    fill="none"
                    stroke="#334155"
                    strokeWidth="5"
                    strokeLinejoin="round"
                  />
                  <path
                    d={minimapBounds.pathD}
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  {hud.minimapPoints.map((pt, idx) => {
                    const pos = minimapBounds.mapPt(pt.x, pt.z);
                    if (pt.isTraffic) {
                      return (
                        <circle
                          key={`t-${idx}`}
                          cx={pos.x}
                          cy={pos.y}
                          r={1.6}
                          fill="#64748b"
                        />
                      );
                    }
                    return (
                      <circle
                        key={`r-${idx}`}
                        cx={pos.x}
                        cy={pos.y}
                        r={pt.isPlayer ? 4.2 : pt.isPolice ? 3.5 : pt.isGhost ? 3.0 : 2.9}
                        fill={pt.color}
                        fillOpacity={pt.isGhost ? 0.72 : 1}
                        stroke={pt.isPlayer ? '#090c12' : pt.isPolice ? '#fecaca' : 'none'}
                        strokeWidth={1.1}
                      />
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>

          {/* CENTER COUNTDOWN */}
          {hud.countdownValue >= 0 && (
            <div className="fixed inset-0 flex items-center justify-center pointer-events-none z-10">
              <div
                className={`font-display italic font-bold tracking-wider drop-shadow-[0_6px_28px_rgba(0,0,0,0.8)] ${
                  hud.countdownValue === 0
                    ? 'text-7xl sm:text-8xl text-emerald-400'
                    : 'text-8xl sm:text-9xl text-amber-400'
                }`}
              >
                {hud.countdownValue === 0 ? 'GO!' : hud.countdownValue}
              </div>
            </div>
          )}

          {/* BOTTOM CLUSTER */}
          <div className="relative z-10 flex items-end justify-between gap-2">
            {/* Left thumb steering pad */}
            {showTouchControls ? (
              <div className="pointer-events-auto flex items-center gap-2 touch-control-pad">
                <button
                  type="button"
                  {...bindTouchKey('left')}
                  aria-label="Steer left"
                  className="w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center bg-[#0a0f18]/72 active:bg-amber-500/85 active:text-[#090c12] border border-white/22 text-slate-100 rounded-md touch-control-pad"
                >
                  <ChevronLeft className="w-9 h-9" />
                </button>
                <button
                  type="button"
                  {...bindTouchKey('right')}
                  aria-label="Steer right"
                  className="w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center bg-[#0a0f18]/72 active:bg-amber-500/85 active:text-[#090c12] border border-white/22 text-slate-100 rounded-md touch-control-pad"
                >
                  <ChevronRight className="w-9 h-9" />
                </button>
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-2 text-xs text-slate-300/80 bg-[#0a0f18]/65 px-2.5 py-1.5 border border-white/10">
                <span>WASD / Arrows Drive</span>
                <span aria-hidden="true">·</span>
                <span>Space Drift</span>
                <span aria-hidden="true">·</span>
                <span>E Nitro</span>
                <span aria-hidden="true">·</span>
                <span>C Camera</span>
              </div>
            )}

            {/* Center/Corner Speedometer, Tachometer, Gear & Nitro */}
            <div
              className={`flex flex-col gap-1.5 bg-[#0a0f18]/84 border border-white/12 px-3.5 py-2 min-w-[176px] sm:min-w-[208px] ${
                showTouchControls ? 'mx-auto mb-0.5' : ''
              }`}
            >
              <div className="flex items-center gap-1">
                {Array.from({ length: rpmBars }).map((_, i) => {
                  const lit = i < activeRpmBars;
                  const col =
                    i >= 11 ? 'bg-red-500' : i >= 8 ? 'bg-amber-400' : 'bg-sky-400';
                  return <div key={i} className={`h-2 flex-1 ${lit ? col : 'bg-white/12'}`} />;
                })}
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display italic font-bold text-4xl sm:text-5xl leading-none text-slate-50 tabular-nums">
                    {speedDisplay}
                  </span>
                  <span className="text-[11px] font-medium text-slate-400 uppercase">
                    {speedUnit === 'mph' ? 'mph' : 'km/h'}
                  </span>
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-[10px] text-slate-400 leading-none">Gear</span>
                  <span
                    className={`font-display font-bold text-2xl leading-none tabular-nums ${
                      hud.gear === -1 ? 'text-red-400' : 'text-amber-400'
                    }`}
                  >
                    {hud.gear === -1 ? 'R' : hud.gear}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Flame
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hud.nitroActive ? 'text-sky-300' : 'text-amber-400'
                  }`}
                />
                <div className="h-2 flex-1 bg-white/12 overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      hud.nitroActive ? 'bg-sky-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${Math.round(hud.nitroNorm * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-[10px] text-slate-300 tabular-nums w-7 text-right">
                  {Math.round(hud.nitroNorm * 100)}
                </span>
              </div>
            </div>

            {/* Right thumb pedals */}
            {showTouchControls && (
              <div className="pointer-events-auto flex items-end gap-2 touch-control-pad">
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    {...bindTouchKey('nitro')}
                    aria-label="Nitro boost"
                    className="w-14 h-12 flex items-center justify-center gap-1 bg-sky-500/25 active:bg-sky-400 active:text-[#090c12] border border-sky-400/70 text-sky-200 font-display font-bold text-xs rounded-md touch-control-pad"
                  >
                    <Flame className="w-4 h-4" />
                    N2O
                  </button>
                  <button
                    type="button"
                    {...bindTouchKey('drift')}
                    aria-label="Handbrake drift"
                    className="w-14 h-12 flex items-center justify-center bg-[#0a0f18]/78 active:bg-amber-400 active:text-[#090c12] border border-amber-400/60 text-amber-300 font-display font-bold text-xs rounded-md touch-control-pad"
                  >
                    DRIFT
                  </button>
                </div>
                <button
                  type="button"
                  {...bindTouchKey('brake')}
                  aria-label="Brake or reverse"
                  className="w-14 h-20 flex items-center justify-center bg-red-950/75 active:bg-red-500 active:text-white border border-red-400/60 text-red-200 font-display font-bold text-xs rounded-md touch-control-pad"
                >
                  BRK
                </button>
                <button
                  type="button"
                  {...bindTouchKey('throttle')}
                  aria-label="Accelerate"
                  className="w-16 h-24 flex items-center justify-center bg-emerald-950/75 active:bg-emerald-400 active:text-[#090c12] border border-emerald-400/70 text-emerald-200 font-display font-bold text-sm rounded-md touch-control-pad"
                >
                  GAS
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
