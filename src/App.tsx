import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  CarFront,
  Compass,
  Flag,
  Play,
  Settings,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { GaragePanel } from './components/GaragePanel';
import {
  CareerPanel,
  FinishModal,
  ModesPanel,
  MultiplayerPanel,
  PauseModal,
  ProgressPanel,
  QuickRacePanel,
  SettingsPanel,
} from './components/MenuPanels';
import { RacingHud } from './components/RacingHud';
import { TitleLogo } from './components/TitleLogo';
import { ProjectVelocityEngine } from './game/engine';
import {
  DiscoveredRoom,
  LanMultiplayerClient,
  MultiplayerRoomConfig,
  MultiplayerRoomSnapshot,
  NetworkInfo,
} from './game/multiplayer';
import { addLeaderboardEntry, loadProgress, resetProgress, saveProgress } from './game/storage';
import {
  ACHIEVEMENTS,
  ActiveRaceConfig,
  CarCustomization,
  CARS,
  CareerEvent,
  DEFAULT_CUSTOMIZATION,
  GameMode,
  GameScreen,
  GameSettings,
  getMetricValue,
  HudSnapshot,
  MISSIONS,
  PlayerProgress,
  QuickRaceConfig,
  RunSummaryPayload,
  TimeOfDay,
  TouchInputState,
  UPGRADE_COSTS,
  UpgradeKey,
  WeatherType,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  rpmNorm: 0.14,
  gear: 1,
  nitroNorm: 1,
  nitroActive: false,
  drifting: false,
  driftPoints: 0,
  driftMultiplier: 1,
  driftBankToast: 0,
  position: 1,
  totalRacers: 4,
  lap: 1,
  totalLaps: 2,
  raceTimeMs: 0,
  lapTimeMs: 0,
  bestLapMs: null,
  countdownValue: -1,
  checkpointFlash: 0,
  wrongWay: false,
  nearMissCount: 0,
  nearMissToast: null,
  statusBanner: null,
  progressNorm: 0,
  steerNorm: 0,
  weather: 'clear',
  rainIntensity: 0,
  inTunnel: false,
  onBridge: false,
  cameraMode: 'chase',
  driftTimeLeftSec: 90,
  eliminationTimerSec: 0,
  pursuitHeat: 0,
  pursuitBustedNorm: 0,
  pursuitEscapeNorm: 0,
  pursuitActive: false,
  pursuitResult: 'none',
  ghostActive: false,
  ghostDeltaSec: null,
  isReplay: false,
  replayPaused: false,
  replayTimeSec: 0,
  replayDurationSec: 0,
  replayCamera: 'follow',
  fps: 60,
  adaptiveScale: 1,
  minimapPoints: [],
  mode: 'freeDrive',
  standings: [],
  rewardEarned: 0,
  totalDriftScoreRun: 0,
  topSpeedRunKmh: 0,
  isNewBestLap: false,
};

function applyAutoAchievements(prev: PlayerProgress): PlayerProgress {
  let bonus = 0;
  const unlocked = new Set(prev.unlockedAchievementIds);
  for (const ach of ACHIEVEMENTS) {
    if (unlocked.has(ach.id)) continue;
    if (getMetricValue(prev, ach.metric) >= ach.target) {
      unlocked.add(ach.id);
      bonus += ach.reward;
    }
  }
  if (bonus === 0 && unlocked.size === prev.unlockedAchievementIds.length) return prev;
  return {
    ...prev,
    credits: prev.credits + bonus,
    unlockedAchievementIds: Array.from(unlocked),
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ProjectVelocityEngine | null>(null);
  const mpClientRef = useRef<LanMultiplayerClient | null>(null);
  const prevScreenBeforeSettingsRef = useRef<GameScreen>('title');

  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const [screen, setScreen] = useState<GameScreen>('title');
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [trackOutline, setTrackOutline] = useState<Array<{ x: number; z: number }>>([]);
  const [quickConfig, setQuickConfig] = useState<QuickRaceConfig>({
    mode: 'quickRace',
    laps: 2,
    aiCount: 3,
    difficulty: 'pro',
    timeOfDay: progress.settings.timeOfDay,
    weather: progress.settings.weather,
    traffic: true,
    heatLevel: 3,
  });
  const [activeRace, setActiveRace] = useState<ActiveRaceConfig>({
    mode: 'quickRace',
    eventTitle: 'Quick Race',
    laps: 2,
    aiCount: 3,
    difficulty: 'pro',
    timeOfDay: 'sunset',
    weather: 'clear',
    traffic: true,
  });
  const activeRaceRef = useRef(activeRace);
  activeRaceRef.current = activeRace;

  const [finishSummary, setFinishSummary] = useState<RunSummaryPayload | null>(null);
  const [portraitDismissed, setPortraitDismissed] = useState(false);

  // LAN Multiplayer state
  const [mpStatus, setMpStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [mpLatency, setMpLatency] = useState<number | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<MultiplayerRoomSnapshot | null>(null);
  const [mpMyId, setMpMyId] = useState<string | null>(null);
  const [mpRooms, setMpRooms] = useState<DiscoveredRoom[]>([]);
  const [mpNetInfo, setMpNetInfo] = useState<NetworkInfo | null>(null);
  const [mpDriverName, setMpDriverName] = useState(() => `Driver ${Math.floor(10 + Math.random() * 89)}`);

  const updateProgress = useCallback((updater: (prev: PlayerProgress) => PlayerProgress) => {
    setProgress((prev) => {
      const next = applyAutoAchievements(updater(prev));
      saveProgress(next);
      return next;
    });
  }, []);

  const launchRace = useCallback((config: ActiveRaceConfig) => {
    const engine = engineRef.current;
    if (!engine) return;
    const p = progressRef.current;
    const car = CARS.find((c) => c.id === p.selectedCarId) ?? CARS[0];
    setActiveRace(config);
    setFinishSummary(null);
    engine.startRace(
      config,
      car,
      p.carPaints[car.id] ?? car.defaultPaint,
      p.carRims[car.id] ?? car.defaultRim,
      p.carCustomizations[car.id] ?? DEFAULT_CUSTOMIZATION,
      p.carUpgrades[car.id] ?? { engine: 1, turbo: 1, handling: 1, nitro: 1 },
      p.bestLapMs,
      p.ghostLapFrames
    );
    setScreen('playing');
  }, []);

  // Mount isolated Three.js WebGL engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const p = progressRef.current;
    const car = CARS.find((c) => c.id === p.selectedCarId) ?? CARS[0];
    const engine = new ProjectVelocityEngine(
      container,
      p.settings,
      car,
      p.carPaints[car.id] ?? car.defaultPaint,
      p.carRims[car.id] ?? car.defaultRim,
      p.carCustomizations[car.id] ?? DEFAULT_CUSTOMIZATION,
      p.carUpgrades[car.id] ?? { engine: 1, turbo: 1, handling: 1, nitro: 1 },
      p.bestLapMs,
      p.ghostLapFrames,
      {
        onHudUpdate: (snap) => setHud(snap),
        onLocalTelemetry: (frame) => {
          mpClientRef.current?.sendTelemetry(frame);
        },
        onRaceFinished: (summary) => {
          const race = activeRaceRef.current;
          const playerRow = summary.standings.find((s) => s.isPlayer);
          const pos = playerRow?.position ?? summary.standings.length;
          const finishTime = playerRow?.finishTimeMs ?? 0;
          const activeCar = CARS.find((c) => c.id === progressRef.current.selectedCarId) ?? CARS[0];
          const isWet = summary.weather === 'rain' || summary.weather === 'storm';

          if (race.mode === 'multiplayer') {
            mpClientRef.current?.sendFinish(finishTime);
          }

          updateProgress((prev) => {
            const nextCareer = { ...prev.careerResults };
            if (race.mode === 'career' && race.eventId) {
              const old = nextCareer[race.eventId];
              nextCareer[race.eventId] = {
                bestPosition: old ? Math.min(old.bestPosition, pos) : pos,
                bestTimeMs: old ? Math.min(old.bestTimeMs, finishTime) : finishTime,
              };
            }

            let nextLb = prev.leaderboards;
            if (summary.bestLapMs !== null) {
              nextLb = addLeaderboardEntry(nextLb, {
                category: 'bestLap',
                carName: activeCar.name,
                value: summary.bestLapMs,
                weather: summary.weather,
              });
            }
            if (race.mode === 'timeTrial' && summary.bestLapMs !== null) {
              nextLb = addLeaderboardEntry(nextLb, {
                category: 'timeTrial',
                carName: activeCar.name,
                value: summary.bestLapMs,
                weather: summary.weather,
              });
            }
            if (summary.driftScore > 0) {
              nextLb = addLeaderboardEntry(nextLb, {
                category: 'driftScore',
                carName: activeCar.name,
                value: summary.driftScore,
                weather: summary.weather,
              });
            }
            if (summary.pursuitResult === 'escaped' && summary.pursuitDurationSec > 0) {
              nextLb = addLeaderboardEntry(nextLb, {
                category: 'pursuitEscape',
                carName: activeCar.name,
                value: summary.pursuitDurationSec,
                weather: summary.weather,
              });
            }

            return {
              ...prev,
              credits: prev.credits + summary.rewardEarned,
              careerResults: nextCareer,
              bestLapMs:
                summary.bestLapMs !== null &&
                (prev.bestLapMs === null || summary.bestLapMs < prev.bestLapMs)
                  ? summary.bestLapMs
                  : prev.bestLapMs,
              bestTimeTrialMs:
                race.mode === 'timeTrial' &&
                summary.bestLapMs !== null &&
                (prev.bestTimeTrialMs === null || summary.bestLapMs < prev.bestTimeTrialMs)
                  ? summary.bestLapMs
                  : prev.bestTimeTrialMs,
              bestDriftRun: Math.max(prev.bestDriftRun, summary.driftScore),
              bestTopSpeedKmh: Math.max(prev.bestTopSpeedKmh, summary.topSpeedKmh),
              totalDriftScore: prev.totalDriftScore + summary.driftScore,
              totalNearMisses: prev.totalNearMisses + summary.nearMisses,
              totalDistanceKm: prev.totalDistanceKm + summary.distanceKm,
              racesCompleted: prev.racesCompleted + 1,
              racesWon: prev.racesWon + (pos === 1 && race.mode !== 'pursuit' ? 1 : 0),
              rainRacesCompleted: prev.rainRacesCompleted + (isWet ? 1 : 0),
              rainWins: prev.rainWins + (isWet && pos === 1 ? 1 : 0),
              pursuitEscapes:
                prev.pursuitEscapes + (summary.pursuitResult === 'escaped' ? 1 : 0),
              timeTrialsFinished:
                prev.timeTrialsFinished + (race.mode === 'timeTrial' ? 1 : 0),
              leaderboards: nextLb,
              ghostLapFrames:
                summary.ghostFrames.length > 10 ? summary.ghostFrames : prev.ghostLapFrames,
            };
          });

          setFinishSummary(summary);
          setScreen('finished');
        },
      }
    );

    engineRef.current = engine;
    setTrackOutline(engine.getTrackOutline());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [updateProgress]);

  // Setup LAN Multiplayer client lazily
  useEffect(() => {
    const client = new LanMultiplayerClient({
      onStatusChange: (s) => setMpStatus(s),
      onLatency: (ms) => setMpLatency(ms),
      onRoomUpdate: (r, id) => {
        setMpRoom(r ? { ...r } : null);
        setMpMyId(id);
        setMpError(null);
      },
      onRaceStart: (r) => {
        launchRace({
          mode: 'multiplayer',
          eventTitle: `LAN Room ${r.code}`,
          laps: r.config.laps,
          aiCount: 0,
          difficulty: 'pro',
          timeOfDay: r.config.timeOfDay,
          weather: r.config.weather,
          traffic: r.config.traffic,
          multiplayerRoomCode: r.code,
        });
      },
      onPeerTelemetry: (frame) => {
        engineRef.current?.upsertRemotePeer(frame);
      },
      onPeerLeft: (playerId) => {
        engineRef.current?.removeRemotePeer(playerId);
      },
      onError: (msg) => setMpError(msg),
    });
    mpClientRef.current = client;
    return () => {
      client.disconnect();
      mpClientRef.current = null;
    };
  }, [launchRace]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = screenRef.current;
      if (s === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        launchRace({
          mode: 'quickRace',
          eventTitle: 'Skyline Sprint',
          laps: quickConfig.laps,
          aiCount: quickConfig.aiCount,
          difficulty: quickConfig.difficulty,
          timeOfDay: progressRef.current.settings.timeOfDay,
          weather: progressRef.current.settings.weather,
          traffic: quickConfig.traffic,
        });
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        if (s === 'playing') {
          engineRef.current?.setPaused(true);
          setScreen('paused');
        } else if (s === 'paused') {
          engineRef.current?.setPaused(false);
          setScreen('playing');
        } else if (s === 'replay') {
          setScreen('finished');
        } else if (
          s === 'career' ||
          s === 'quickRace' ||
          s === 'garage' ||
          s === 'modes' ||
          s === 'progress' ||
          s === 'multiplayer'
        ) {
          engineRef.current?.setModeView('title');
          setScreen('title');
        } else if (s === 'settings') {
          setScreen(prevScreenBeforeSettingsRef.current);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleRefreshMultiplayer = useCallback(() => {
    const c = mpClientRef.current;
    if (!c) return;
    c.connect();
    void c.fetchRooms().then(setMpRooms);
    void c.fetchNetworkInfo().then(setMpNetInfo);
  }, []);

  const syncGarageCar = (
    carId: string,
    override?: { paint?: string; rim?: string; custom?: CarCustomization }
  ) => {
    const car = CARS.find((c) => c.id === carId) ?? CARS[0];
    const p = progressRef.current;
    engineRef.current?.updateGarageCar(
      car,
      override?.paint ?? p.carPaints[carId] ?? car.defaultPaint,
      override?.rim ?? p.carRims[carId] ?? car.defaultRim,
      override?.custom ?? p.carCustomizations[carId] ?? DEFAULT_CUSTOMIZATION,
      p.carUpgrades[carId] ?? { engine: 1, turbo: 1, handling: 1, nitro: 1 }
    );
  };

  const handleStartCareerEvent = (evt: CareerEvent) => {
    engineRef.current?.playUiClick();
    launchRace({
      mode: evt.mode,
      eventId: evt.id,
      eventTitle: evt.title,
      laps: evt.laps,
      aiCount: evt.aiCount,
      difficulty: evt.difficulty,
      timeOfDay: evt.timeOfDay,
      weather: evt.weather,
      traffic: evt.traffic,
    });
  };

  const handleOpenGarage = () => {
    engineRef.current?.playUiClick();
    engineRef.current?.setModeView('garage');
    syncGarageCar(progressRef.current.selectedCarId);
    setScreen('garage');
  };

  const handleReturnTitle = () => {
    engineRef.current?.playUiClick();
    engineRef.current?.setModeView('title');
    setScreen('title');
  };

  const handleOpenSettings = (from: GameScreen) => {
    engineRef.current?.playUiClick();
    prevScreenBeforeSettingsRef.current = from;
    setScreen('settings');
  };

  const handleSettingsChange = (next: GameSettings) => {
    updateProgress((prev) => ({ ...prev, settings: next }));
    engineRef.current?.applySettings(next);
  };

  const handleSelectCar = (carId: string) => {
    engineRef.current?.playUiClick();
    updateProgress((prev) => ({ ...prev, selectedCarId: carId }));
    syncGarageCar(carId);
  };

  const handleBuyCar = (carId: string) => {
    const car = CARS.find((c) => c.id === carId);
    if (!car || progressRef.current.credits < car.price) return;
    engineRef.current?.playUpgradeSound();
    updateProgress((prev) => ({
      ...prev,
      credits: prev.credits - car.price,
      unlockedCarIds: prev.unlockedCarIds.includes(carId)
        ? prev.unlockedCarIds
        : [...prev.unlockedCarIds, carId],
      selectedCarId: carId,
    }));
  };

  const handleSetPaint = (carId: string, hex: string) => {
    engineRef.current?.playUiClick();
    updateProgress((prev) => ({ ...prev, carPaints: { ...prev.carPaints, [carId]: hex } }));
    syncGarageCar(carId, { paint: hex });
  };

  const handleSetRim = (carId: string, hex: string) => {
    engineRef.current?.playUiClick();
    updateProgress((prev) => ({ ...prev, carRims: { ...prev.carRims, [carId]: hex } }));
    syncGarageCar(carId, { rim: hex });
  };

  const handleSetCustomization = (carId: string, patch: Partial<CarCustomization>) => {
    engineRef.current?.playUiClick();
    const cur = progressRef.current.carCustomizations[carId] ?? DEFAULT_CUSTOMIZATION;
    const nextCustom = { ...cur, ...patch };
    updateProgress((prev) => ({
      ...prev,
      carCustomizations: { ...prev.carCustomizations, [carId]: nextCustom },
    }));
    syncGarageCar(carId, { custom: nextCustom });
  };

  const handleUpgrade = (carId: string, key: UpgradeKey) => {
    const p = progressRef.current;
    const current = p.carUpgrades[carId] ?? { engine: 1, turbo: 1, handling: 1, nitro: 1 };
    const lvl = current[key];
    if (lvl >= 5) return;
    const cost = UPGRADE_COSTS[lvl];
    if (p.credits < cost) return;
    engineRef.current?.playUpgradeSound();
    updateProgress((prev) => ({
      ...prev,
      credits: prev.credits - cost,
      carUpgrades: { ...prev.carUpgrades, [carId]: { ...current, [key]: lvl + 1 } },
    }));
  };

  const handleClaimMission = (missionId: string) => {
    const mission = MISSIONS.find((m) => m.id === missionId);
    if (!mission) return;
    const p = progressRef.current;
    if (p.claimedMissionIds.includes(missionId)) return;
    if (getMetricValue(p, mission.metric) < mission.target) return;
    engineRef.current?.playUpgradeSound();
    updateProgress((prev) => ({
      ...prev,
      credits: prev.credits + mission.reward,
      claimedMissionIds: [...prev.claimedMissionIds, missionId],
    }));
  };

  const handleToggleMute = () => {
    handleSettingsChange({
      ...progressRef.current.settings,
      muted: !progressRef.current.settings.muted,
    });
  };

  const handleCycleCamera = () => {
    const nextMode = engineRef.current?.cycleCameraMode();
    if (nextMode) {
      updateProgress((prev) => ({
        ...prev,
        settings: { ...prev.settings, cameraMode: nextMode },
      }));
    }
  };

  const handleTouchChange = useCallback((patch: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(patch);
  }, []);

  const currentCar = CARS.find((c) => c.id === progress.selectedCarId) ?? CARS[0];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090c12]">
      {/* Isolated full-viewport 3D WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* TITLE SCREEN */}
      {screen === 'title' && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between safe-area-hud bg-gradient-to-r from-[#070b12]/74 via-[#070b12]/30 to-transparent pointer-events-none">
          <div className="flex items-center justify-between pointer-events-auto">
            <div className="text-xs text-slate-300 font-medium tracking-wide">
              <span className="font-mono text-amber-400 tabular-nums">
                {progress.credits.toLocaleString()} CR
              </span>
              <span aria-hidden="true" className="mx-2 text-slate-500">·</span>
              <span>{currentCar.name}</span>
              <span aria-hidden="true" className="mx-2 text-slate-500">·</span>
              <span className="capitalize">{progress.settings.graphics}</span>
              <span aria-hidden="true" className="mx-2 text-slate-500">·</span>
              <span className="capitalize">{progress.settings.weather}</span>
            </div>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={progress.settings.muted ? 'Unmute audio' : 'Mute audio'}
              className="w-10 h-10 flex items-center justify-center bg-[#0a0f18]/78 hover:bg-[#162033] border border-white/15 text-slate-100"
            >
              {progress.settings.muted ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="flex flex-col items-start gap-4 max-w-xl pointer-events-auto my-auto pl-1 sm:pl-4">
            <TitleLogo />

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playUiClick();
                  launchRace({
                    mode: 'quickRace',
                    eventTitle: 'Skyline Sprint',
                    laps: quickConfig.laps,
                    aiCount: quickConfig.aiCount,
                    difficulty: quickConfig.difficulty,
                    timeOfDay: progress.settings.timeOfDay,
                    weather: progress.settings.weather,
                    traffic: quickConfig.traffic,
                  });
                }}
                className="h-12 px-7 flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-[#090c12] font-display font-bold tracking-wider text-base transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                Race Now
              </button>

              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playUiClick();
                  setScreen('career');
                }}
                className="h-12 px-5 flex items-center gap-2 bg-[#0a0f18]/86 hover:bg-[#172133] border border-white/18 text-slate-100 font-display font-semibold text-sm transition-colors"
              >
                <Trophy className="w-4 h-4 text-amber-400" />
                Career
              </button>

              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playUiClick();
                  setScreen('modes');
                }}
                className="h-12 px-5 flex items-center gap-2 bg-[#0a0f18]/86 hover:bg-[#172133] border border-white/18 text-slate-100 font-display font-semibold text-sm transition-colors"
              >
                <Flag className="w-4 h-4 text-sky-400" />
                Modes
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playUiClick();
                  launchRace({
                    mode: 'freeDrive',
                    eventTitle: 'City Free Drive',
                    laps: 1,
                    aiCount: 0,
                    difficulty: 'easy',
                    timeOfDay: progress.settings.timeOfDay,
                    weather: progress.settings.weather,
                    traffic: true,
                  });
                }}
                className="h-10 px-4 flex items-center gap-2 bg-[#0a0f18]/82 hover:bg-[#172133] border border-white/14 text-slate-200 text-xs font-medium"
              >
                <Compass className="w-3.5 h-3.5 text-sky-400" />
                Free Drive
              </button>
              <button
                type="button"
                onClick={handleOpenGarage}
                className="h-10 px-4 flex items-center gap-2 bg-[#0a0f18]/82 hover:bg-[#172133] border border-white/14 text-slate-200 text-xs font-medium"
              >
                <CarFront className="w-3.5 h-3.5 text-amber-400" />
                Garage
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playUiClick();
                  setScreen('progress');
                }}
                className="h-10 px-4 flex items-center gap-2 bg-[#0a0f18]/82 hover:bg-[#172133] border border-white/14 text-slate-200 text-xs font-medium"
              >
                <Award className="w-3.5 h-3.5 text-emerald-400" />
                Progress
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.playUiClick();
                  setScreen('multiplayer');
                }}
                className="h-10 px-4 flex items-center gap-2 bg-[#0a0f18]/82 hover:bg-[#172133] border border-white/14 text-slate-200 text-xs font-medium"
              >
                <Wifi className="w-3.5 h-3.5 text-violet-400" />
                LAN
              </button>
              <button
                type="button"
                onClick={() => handleOpenSettings('title')}
                className="h-10 px-4 flex items-center gap-2 bg-[#0a0f18]/82 hover:bg-[#172133] border border-white/14 text-slate-200 text-xs font-medium"
              >
                <Settings className="w-3.5 h-3.5 text-slate-300" />
                Settings
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-300/80 pl-1 sm:pl-4">
            <span>WASD / Arrows Drive · Space Drift · E Nitro · C Camera · Esc Pause</span>
            <span className="hidden sm:inline text-slate-400">Touch controls active on mobile</span>
          </div>
        </div>
      )}

      {/* MODES HUB */}
      {screen === 'modes' && (
        <ModesPanel
          onBack={handleReturnTitle}
          onSelectMode={(mode: GameMode, title: string, opts) => {
            engineRef.current?.playUiClick();
            launchRace({
              mode,
              eventTitle: title,
              laps: opts?.laps ?? 2,
              aiCount: opts?.aiCount ?? 0,
              difficulty: quickConfig.difficulty,
              timeOfDay: progress.settings.timeOfDay,
              weather: progress.settings.weather,
              traffic: mode === 'pursuit' || mode === 'driftChallenge',
              heatLevel: opts?.heatLevel ?? 3,
            });
          }}
          onOpenQuickRace={() => setScreen('quickRace')}
          onOpenFreeDrive={() =>
            launchRace({
              mode: 'freeDrive',
              eventTitle: 'City Free Drive',
              laps: 1,
              aiCount: 0,
              difficulty: 'easy',
              timeOfDay: progress.settings.timeOfDay,
              weather: progress.settings.weather,
              traffic: true,
            })
          }
          onOpenMultiplayer={() => setScreen('multiplayer')}
        />
      )}

      {/* CAREER */}
      {screen === 'career' && (
        <CareerPanel
          progress={progress}
          onBack={handleReturnTitle}
          onStartEvent={handleStartCareerEvent}
        />
      )}

      {/* PROGRESS (MISSIONS / ACHIEVEMENTS / LEADERBOARDS) */}
      {screen === 'progress' && (
        <ProgressPanel
          progress={progress}
          onClaimMission={handleClaimMission}
          onBack={handleReturnTitle}
        />
      )}

      {/* LAN MULTIPLAYER LOBBY */}
      {screen === 'multiplayer' && (
        <MultiplayerPanel
          status={mpStatus}
          latencyMs={mpLatency}
          errorMsg={mpError}
          room={mpRoom}
          myPlayerId={mpMyId}
          networkInfo={mpNetInfo}
          rooms={mpRooms}
          playerName={mpDriverName}
          onNameChange={setMpDriverName}
          onRefresh={handleRefreshMultiplayer}
          onCreateRoom={(cfg: MultiplayerRoomConfig) => {
            const car = currentCar;
            mpClientRef.current?.createRoom(
              mpDriverName.trim() || 'Driver',
              car.id,
              progress.carPaints[car.id] ?? car.defaultPaint,
              progress.carRims[car.id] ?? car.defaultRim,
              cfg
            );
          }}
          onJoinRoom={(code: string) => {
            const car = currentCar;
            mpClientRef.current?.joinRoom(
              code,
              mpDriverName.trim() || 'Driver',
              car.id,
              progress.carPaints[car.id] ?? car.defaultPaint,
              progress.carRims[car.id] ?? car.defaultRim
            );
          }}
          onLeaveRoom={() => mpClientRef.current?.leaveRoom()}
          onToggleReady={() => {
            const me = mpRoom?.players.find((p) => p.id === mpMyId);
            mpClientRef.current?.updatePlayer({ ready: !me?.ready });
          }}
          onUpdateConfig={(cfg) => mpClientRef.current?.updateRoomConfig(cfg)}
          onStartRace={() => mpClientRef.current?.startRace()}
          onBack={handleReturnTitle}
        />
      )}

      {/* QUICK RACE SETUP */}
      {screen === 'quickRace' && (
        <QuickRacePanel
          config={quickConfig}
          onChange={setQuickConfig}
          onBack={handleReturnTitle}
          onStart={() =>
            launchRace({
              mode: quickConfig.mode,
              eventTitle:
                quickConfig.mode === 'timeTrial'
                  ? 'Time Trial'
                  : quickConfig.mode === 'driftChallenge'
                  ? 'Drift Challenge'
                  : quickConfig.mode === 'elimination'
                  ? 'Elimination'
                  : quickConfig.mode === 'pursuit'
                  ? 'Pursuit Escape'
                  : 'Quick Race',
              laps: quickConfig.laps,
              aiCount: quickConfig.aiCount,
              difficulty: quickConfig.difficulty,
              timeOfDay: quickConfig.timeOfDay,
              weather: quickConfig.weather,
              traffic: quickConfig.traffic,
              heatLevel: quickConfig.heatLevel,
            })
          }
        />
      )}

      {/* GARAGE */}
      {screen === 'garage' && (
        <GaragePanel
          progress={progress}
          onBack={handleReturnTitle}
          onSelectCar={handleSelectCar}
          onBuyCar={handleBuyCar}
          onSetPaint={handleSetPaint}
          onSetRim={handleSetRim}
          onSetCustomization={handleSetCustomization}
          onUpgrade={handleUpgrade}
          onPreviewChange={(w: WeatherType | null, t: TimeOfDay | null, interior: boolean) => {
            engineRef.current?.setGaragePreview(w, t, interior);
          }}
          onOrbitDrag={(dx) => engineRef.current?.orbitGarage(dx)}
          onPlayNow={() =>
            launchRace({
              mode: 'freeDrive',
              eventTitle: 'Free Drive',
              laps: 1,
              aiCount: 0,
              difficulty: 'easy',
              timeOfDay: progress.settings.timeOfDay,
              weather: progress.settings.weather,
              traffic: true,
            })
          }
        />
      )}

      {/* SETTINGS */}
      {screen === 'settings' && (
        <SettingsPanel
          settings={progress.settings}
          onChange={handleSettingsChange}
          onResetProgress={() => {
            const fresh = resetProgress();
            setProgress(fresh);
            engineRef.current?.applySettings(fresh.settings);
            const car = CARS[0];
            engineRef.current?.updateGarageCar(
              car,
              car.defaultPaint,
              car.defaultRim,
              DEFAULT_CUSTOMIZATION,
              { engine: 1, turbo: 1, handling: 1, nitro: 1 }
            );
          }}
          onBack={() => {
            engineRef.current?.playUiClick();
            setScreen(prevScreenBeforeSettingsRef.current);
          }}
        />
      )}

      {/* ACTIVE RACING / REPLAY HUD */}
      {(screen === 'playing' || screen === 'replay') && (
        <RacingHud
          hud={hud}
          trackOutline={trackOutline}
          speedUnit={progress.settings.speedUnit}
          touchLayout={progress.settings.touchLayout}
          muted={progress.settings.muted}
          onPause={() => {
            engineRef.current?.setPaused(true);
            setScreen('paused');
          }}
          onCycleCamera={handleCycleCamera}
          onToggleMute={handleToggleMute}
          onResetCar={() => engineRef.current?.resetPlayerToTrack()}
          onTouchChange={handleTouchChange}
          onToggleReplayPause={() => engineRef.current?.toggleReplayPause()}
          onScrubReplay={(t) => engineRef.current?.scrubReplay(t)}
          onCycleReplayCamera={() => engineRef.current?.cycleReplayCamera()}
          onExitReplay={() => setScreen('finished')}
        />
      )}

      {/* PAUSE MODAL */}
      {screen === 'paused' && (
        <PauseModal
          onResume={() => {
            engineRef.current?.setPaused(false);
            setScreen('playing');
          }}
          onRestart={() => launchRace(activeRace)}
          onSettings={() => handleOpenSettings('paused')}
          onQuit={handleReturnTitle}
        />
      )}

      {/* FINISH STANDINGS */}
      {screen === 'finished' && finishSummary && (
        <FinishModal
          eventTitle={activeRace.eventTitle}
          standings={finishSummary.standings}
          rewardEarned={finishSummary.rewardEarned}
          driftScore={finishSummary.driftScore}
          topSpeedKmh={finishSummary.topSpeedKmh}
          bestLapMs={finishSummary.bestLapMs}
          isNewBestLap={finishSummary.isNewBestLap}
          pursuitResult={finishSummary.pursuitResult}
          canReplay={finishSummary.replayFrames.length >= 10}
          speedUnit={progress.settings.speedUnit}
          onRestart={() => launchRace(activeRace)}
          onReplay={() => {
            if (engineRef.current?.startReplay()) {
              setScreen('replay');
            }
          }}
          onGarage={handleOpenGarage}
          onMenu={handleReturnTitle}
        />
      )}

      {/* Soft portrait landscape hint on narrow phones */}
      {!portraitDismissed && (
        <div className="hidden max-[560px]:portrait:flex fixed bottom-3 inset-x-3 z-50 items-center justify-between gap-2 bg-[#0a0f18]/92 border border-amber-400/50 px-3 py-2 text-xs text-slate-100">
          <span>Rotate phone to landscape for the best racing view.</span>
          <button
            type="button"
            onClick={() => setPortraitDismissed(true)}
            className="text-amber-400 font-semibold whitespace-nowrap"
          >
            Got it
          </button>
        </div>
      )}
    </div>
  );
}
