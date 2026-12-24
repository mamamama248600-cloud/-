import {
  CARS,
  CarCustomization,
  CarUpgrades,
  DEFAULT_CUSTOMIZATION,
  GraphicsPreset,
  LeaderboardEntry,
  PlayerProgress,
} from './types';

const STORAGE_KEY = 'project_velocity_save_v1';
const CURRENT_SCHEMA_VERSION = 2;

function detectDefaultGraphics(): GraphicsPreset {
  if (typeof navigator === 'undefined') return 'medium';
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (typeof mem === 'number' && mem <= 4) return 'low';
  if (isMobile) return 'medium';
  return 'high';
}

export function createDefaultProgress(): PlayerProgress {
  const carPaints: Record<string, string> = {};
  const carRims: Record<string, string> = {};
  const carUpgrades: Record<string, CarUpgrades> = {};
  const carCustomizations: Record<string, CarCustomization> = {};

  for (const car of CARS) {
    carPaints[car.id] = car.defaultPaint;
    carRims[car.id] = car.defaultRim;
    carUpgrades[car.id] = { engine: 1, turbo: 1, handling: 1, nitro: 1 };
    carCustomizations[car.id] = { ...DEFAULT_CUSTOMIZATION };
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    credits: 3000,
    selectedCarId: CARS[0].id,
    unlockedCarIds: [CARS[0].id],
    carPaints,
    carRims,
    carUpgrades,
    carCustomizations,
    careerResults: {},
    bestLapMs: null,
    bestTimeTrialMs: null,
    bestDriftRun: 0,
    bestTopSpeedKmh: 0,
    totalDriftScore: 0,
    totalNearMisses: 0,
    totalDistanceKm: 0,
    racesCompleted: 0,
    racesWon: 0,
    rainRacesCompleted: 0,
    rainWins: 0,
    pursuitEscapes: 0,
    timeTrialsFinished: 0,
    claimedMissionIds: [],
    unlockedAchievementIds: [],
    leaderboards: [],
    ghostLapFrames: [],
    settings: {
      graphics: detectDefaultGraphics(),
      timeOfDay: 'sunset',
      weather: 'clear',
      cameraMode: 'chase',
      touchLayout: 'auto',
      speedUnit: 'kmh',
      masterVolume: 0.65,
      muted: false,
      adaptiveResolution: true,
      bloomEnabled: true,
    },
  };
}

export function loadProgress(): PlayerProgress {
  const fallback = createDefaultProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;

    const mergedCustomizations: Record<string, CarCustomization> = { ...fallback.carCustomizations };
    if (parsed.carCustomizations) {
      for (const [id, c] of Object.entries(parsed.carCustomizations)) {
        mergedCustomizations[id] = { ...DEFAULT_CUSTOMIZATION, ...c };
      }
    }

    return {
      ...fallback,
      ...parsed,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      carPaints: { ...fallback.carPaints, ...(parsed.carPaints ?? {}) },
      carRims: { ...fallback.carRims, ...(parsed.carRims ?? {}) },
      carUpgrades: { ...fallback.carUpgrades, ...(parsed.carUpgrades ?? {}) },
      carCustomizations: mergedCustomizations,
      careerResults: { ...(parsed.careerResults ?? {}) },
      claimedMissionIds: Array.isArray(parsed.claimedMissionIds) ? parsed.claimedMissionIds : [],
      unlockedAchievementIds: Array.isArray(parsed.unlockedAchievementIds) ? parsed.unlockedAchievementIds : [],
      leaderboards: Array.isArray(parsed.leaderboards) ? parsed.leaderboards : [],
      ghostLapFrames: Array.isArray(parsed.ghostLapFrames) ? parsed.ghostLapFrames.slice(0, 900) : [],
      settings: {
        ...fallback.settings,
        ...(parsed.settings ?? {}),
      },
      unlockedCarIds:
        Array.isArray(parsed.unlockedCarIds) && parsed.unlockedCarIds.length > 0
          ? parsed.unlockedCarIds
          : fallback.unlockedCarIds,
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress: PlayerProgress): void {
  try {
    // Keep ghost storage compact for 4GB RAM / quota safety
    const safeProgress: PlayerProgress = {
      ...progress,
      ghostLapFrames: progress.ghostLapFrames.slice(0, 750),
      leaderboards: progress.leaderboards.slice(0, 40),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeProgress));
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

export function addLeaderboardEntry(
  entries: LeaderboardEntry[],
  entry: Omit<LeaderboardEntry, 'id' | 'dateIso'>
): LeaderboardEntry[] {
  const newEntry: LeaderboardEntry = {
    ...entry,
    id: `${entry.category}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    dateIso: new Date().toISOString().slice(0, 10),
  };

  const combined = [...entries, newEntry];
  const byCategory: Record<LeaderboardEntry['category'], LeaderboardEntry[]> = {
    bestLap: [],
    driftScore: [],
    pursuitEscape: [],
    timeTrial: [],
  };
  for (const e of combined) {
    if (byCategory[e.category]) byCategory[e.category].push(e);
  }

  byCategory.bestLap.sort((a, b) => a.value - b.value);
  byCategory.timeTrial.sort((a, b) => a.value - b.value);
  byCategory.driftScore.sort((a, b) => b.value - a.value);
  byCategory.pursuitEscape.sort((a, b) => b.value - a.value);

  return [
    ...byCategory.bestLap.slice(0, 8),
    ...byCategory.timeTrial.slice(0, 8),
    ...byCategory.driftScore.slice(0, 8),
    ...byCategory.pursuitEscape.slice(0, 8),
  ];
}

export function resetProgress(): PlayerProgress {
  const fresh = createDefaultProgress();
  saveProgress(fresh);
  return fresh;
}
