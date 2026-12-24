export type GameScreen =
  | 'title'
  | 'modes'
  | 'career'
  | 'quickRace'
  | 'garage'
  | 'progress'
  | 'multiplayer'
  | 'settings'
  | 'playing'
  | 'replay'
  | 'paused'
  | 'finished';

export type GameMode =
  | 'career'
  | 'quickRace'
  | 'freeDrive'
  | 'timeTrial'
  | 'driftChallenge'
  | 'elimination'
  | 'pursuit'
  | 'multiplayer';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export type TimeOfDay = 'sunrise' | 'midday' | 'sunset' | 'night' | 'dynamic';

export type WeatherType = 'clear' | 'overcast' | 'rain' | 'storm' | 'fog';

export type Difficulty = 'easy' | 'pro' | 'elite';

export type CameraMode = 'chase' | 'far' | 'hood' | 'interior';

export type ReplayCameraMode = 'follow' | 'orbit' | 'trackside';

export type TouchControlLayout = 'auto' | 'buttons' | 'hidden';

export type SpeedUnit = 'kmh' | 'mph';

export type UpgradeKey = 'engine' | 'turbo' | 'handling' | 'nitro';

export type CarBodyStyle = 'coupe' | 'midengine' | 'muscle' | 'widebody' | 'hyper';

export type LiveryStyle = 'none' | 'centerStripe' | 'twinStripe' | 'sideAccent';

export type WingOption = 'stock' | 'lip' | 'gt' | 'swan';

export type UnderglowOption = 'none' | 'amber' | 'cyan' | 'red' | 'white';

export interface CarUpgrades {
  engine: number;   // 1..5
  turbo: number;    // 1..5
  handling: number; // 1..5
  nitro: number;    // 1..5
}

export interface CarCustomization {
  livery: LiveryStyle;
  caliperColor: string;
  wing: WingOption;
  underglow: UnderglowOption;
  stanceMm: number; // -20..10 (negative = lowered)
}

export interface CarSpec {
  id: string;
  name: string;
  brand: string;
  classLabel: string;
  style: CarBodyStyle;
  price: number;
  baseStats: {
    topSpeedKmh: number;
    acceleration: number;
    handling: number;
    nitroPower: number;
  };
  defaultPaint: string;
  defaultRim: string;
  wingStyle: 'lip' | 'gt' | 'ducktail' | 'swan' | 'active';
  length: number;
  width: number;
  height: number;
  description: string;
}

export interface PaintOption {
  id: string;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
}

export interface RimOption {
  id: string;
  name: string;
  hex: string;
}

export interface CaliperOption {
  id: string;
  name: string;
  hex: string;
}

export interface CareerEvent {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  mode: GameMode;
  laps: number;
  aiCount: number;
  difficulty: Difficulty;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  traffic: boolean;
  rewardFirst: number;
  rewardSecond: number;
  rewardThird: number;
  unlockRequirement?: string;
}

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  target: number;
  reward: number;
  metric: 'driftScore' | 'nearMisses' | 'distanceKm' | 'racesWon' | 'pursuitEscapes' | 'topSpeedKmh' | 'rainRaces';
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  reward: number;
  metric: 'racesCompleted' | 'racesWon' | 'carsOwned' | 'totalDrift' | 'bestSpeedKmh' | 'pursuitEscapes' | 'timeTrialFinished' | 'rainWin';
  target: number;
}

export interface LeaderboardEntry {
  id: string;
  category: 'bestLap' | 'driftScore' | 'pursuitEscape' | 'timeTrial';
  carName: string;
  value: number;       // ms for time, points for drift, seconds for pursuit
  weather: WeatherType;
  dateIso: string;
}

export interface GhostFrame {
  t: number;     // seconds since lap/run start
  x: number;
  z: number;
  yaw: number;
  steer: number;
  braking: number;
  nitro: number;
}

export interface GameSettings {
  graphics: GraphicsPreset;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  cameraMode: CameraMode;
  touchLayout: TouchControlLayout;
  speedUnit: SpeedUnit;
  masterVolume: number;
  muted: boolean;
  adaptiveResolution: boolean;
  bloomEnabled: boolean;
}

export interface PlayerProgress {
  schemaVersion: number;
  credits: number;
  selectedCarId: string;
  unlockedCarIds: string[];
  carPaints: Record<string, string>;
  carRims: Record<string, string>;
  carUpgrades: Record<string, CarUpgrades>;
  carCustomizations: Record<string, CarCustomization>;
  careerResults: Record<string, { bestPosition: number; bestTimeMs: number }>;
  bestLapMs: number | null;
  bestTimeTrialMs: number | null;
  bestDriftRun: number;
  bestTopSpeedKmh: number;
  totalDriftScore: number;
  totalNearMisses: number;
  totalDistanceKm: number;
  racesCompleted: number;
  racesWon: number;
  rainRacesCompleted: number;
  rainWins: number;
  pursuitEscapes: number;
  timeTrialsFinished: number;
  claimedMissionIds: string[];
  unlockedAchievementIds: string[];
  leaderboards: LeaderboardEntry[];
  ghostLapFrames: GhostFrame[];
  settings: GameSettings;
}

export interface QuickRaceConfig {
  mode: GameMode;
  laps: number;
  aiCount: number;
  difficulty: Difficulty;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  traffic: boolean;
  heatLevel: number; // 1..5 for Pursuit
}

export interface ActiveRaceConfig {
  mode: GameMode;
  eventId?: string;
  eventTitle: string;
  laps: number;
  aiCount: number;
  difficulty: Difficulty;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  traffic: boolean;
  heatLevel?: number;
  multiplayerSlotIndex?: number;
  multiplayerRoomCode?: string;
}

export interface RacerStanding {
  id: string;
  name: string;
  carName: string;
  color: string;
  isPlayer: boolean;
  isRemote?: boolean;
  position: number;
  finished: boolean;
  eliminated?: boolean;
  finishTimeMs: number;
  lap: number;
  gapSeconds: number;
}

export interface HudSnapshot {
  speedKmh: number;
  rpmNorm: number;
  gear: number;
  nitroNorm: number;
  nitroActive: boolean;
  drifting: boolean;
  driftPoints: number;
  driftMultiplier: number;
  driftBankToast: number;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTimeMs: number;
  lapTimeMs: number;
  bestLapMs: number | null;
  countdownValue: number;
  checkpointFlash: number;
  wrongWay: boolean;
  nearMissCount: number;
  nearMissToast: string | null;
  statusBanner: string | null;
  progressNorm: number;
  steerNorm: number;       // -1..1 for cockpit wheel overlay
  weather: WeatherType;
  rainIntensity: number;   // 0..1
  inTunnel: boolean;
  onBridge: boolean;
  cameraMode: CameraMode;
  // Special mode telemetry
  driftTimeLeftSec: number;
  eliminationTimerSec: number;
  pursuitHeat: number;       // 0..5
  pursuitBustedNorm: number; // 0..1
  pursuitEscapeNorm: number; // 0..1
  pursuitActive: boolean;
  pursuitResult: 'none' | 'escaped' | 'busted';
  ghostActive: boolean;
  ghostDeltaSec: number | null;
  // Replay telemetry
  isReplay: boolean;
  replayPaused: boolean;
  replayTimeSec: number;
  replayDurationSec: number;
  replayCamera: ReplayCameraMode;
  // Adaptive performance info
  fps: number;
  adaptiveScale: number;
  minimapPoints: Array<{
    x: number;
    z: number;
    isPlayer: boolean;
    isTraffic: boolean;
    isPolice?: boolean;
    isGhost?: boolean;
    isRemote?: boolean;
    color: string;
  }>;
  mode: GameMode;
  standings: RacerStanding[];
  rewardEarned: number;
  totalDriftScoreRun: number;
  topSpeedRunKmh: number;
  isNewBestLap: boolean;
}

export interface TouchInputState {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
  drift: boolean;
  nitro: boolean;
}

export interface RunSummaryPayload {
  standings: RacerStanding[];
  rewardEarned: number;
  bestLapMs: number | null;
  isNewBestLap: boolean;
  driftScore: number;
  distanceKm: number;
  topSpeedKmh: number;
  nearMisses: number;
  weather: WeatherType;
  pursuitResult: 'none' | 'escaped' | 'busted';
  pursuitDurationSec: number;
  ghostFrames: GhostFrame[];
  replayFrames: GhostFrame[];
}

/** Contract prepared for optional future online multiplayer integration. */
export interface MultiplayerBridgeContract {
  enabled: false;
  providerNote: 'Requires a dedicated WebSocket or Firebase Realtime backend to sync remote racers.';
  onLocalState?: (frame: { x: number; z: number; yaw: number; speedKmh: number }) => void;
}

export const CARS: CarSpec[] = [
  {
    id: 'apex-gtr',
    name: 'Apex GT-R',
    brand: 'KAZE',
    classLabel: 'Class B',
    style: 'coupe',
    price: 0,
    baseStats: {
      topSpeedKmh: 268,
      acceleration: 70,
      handling: 74,
      nitroPower: 68,
    },
    defaultPaint: '#d93829',
    defaultRim: '#c9cfd6',
    wingStyle: 'lip',
    length: 4.5,
    width: 1.98,
    height: 1.24,
    description: 'Balanced front-engine street coupe with predictable drift recovery.',
  },
  {
    id: 'tempest-v8',
    name: 'Tempest V8',
    brand: 'CALDER',
    classLabel: 'Class B+',
    style: 'muscle',
    price: 4500,
    baseStats: {
      topSpeedKmh: 282,
      acceleration: 78,
      handling: 65,
      nitroPower: 76,
    },
    defaultPaint: '#1f4e8c',
    defaultRim: '#262b33',
    wingStyle: 'ducktail',
    length: 4.72,
    width: 2.04,
    height: 1.3,
    description: 'Broad-shouldered V8 grand tourer tuned for straight-line surge and wide slides.',
  },
  {
    id: 'kuro-aero',
    name: 'Kuro Aero',
    brand: 'KAZE',
    classLabel: 'Class A',
    style: 'widebody',
    price: 9500,
    baseStats: {
      topSpeedKmh: 296,
      acceleration: 82,
      handling: 88,
      nitroPower: 80,
    },
    defaultPaint: '#e59a1a',
    defaultRim: '#8d7548',
    wingStyle: 'gt',
    length: 4.56,
    width: 2.1,
    height: 1.2,
    description: 'Widebody circuit build with razor turn-in and high-angle drift stability.',
  },
  {
    id: 'valkyrie-rs',
    name: 'Valkyrie RS',
    brand: 'BELLINI',
    classLabel: 'Class S',
    style: 'midengine',
    price: 16500,
    baseStats: {
      topSpeedKmh: 318,
      acceleration: 89,
      handling: 90,
      nitroPower: 84,
    },
    defaultPaint: '#e9ecef',
    defaultRim: '#3a414c',
    wingStyle: 'swan',
    length: 4.54,
    width: 2.08,
    height: 1.14,
    description: 'Mid-engine exotic sculpted for high-speed sweepers and late braking.',
  },
  {
    id: 'solstice-hyper',
    name: 'Solstice Hyper',
    brand: 'NORDIK',
    classLabel: 'Class X',
    style: 'hyper',
    price: 28000,
    baseStats: {
      topSpeedKmh: 348,
      acceleration: 96,
      handling: 94,
      nitroPower: 94,
    },
    defaultPaint: '#1b6f78',
    defaultRim: '#d9dde3',
    wingStyle: 'active',
    length: 4.68,
    width: 2.14,
    height: 1.09,
    description: 'Carbon-monocoque flagship hypercar engineered to dominate the skyline straight.',
  },
];

export const PAINT_OPTIONS: PaintOption[] = [
  { id: 'corsa-red', name: 'Corsa Red', hex: '#d93829', metalness: 0.72, roughness: 0.24 },
  { id: 'solar-amber', name: 'Solar Amber', hex: '#e59a1a', metalness: 0.76, roughness: 0.24 },
  { id: 'cobalt-bay', name: 'Cobalt Bay', hex: '#1f4e8c', metalness: 0.82, roughness: 0.22 },
  { id: 'pacific-teal', name: 'Pacific Teal', hex: '#1b6f78', metalness: 0.84, roughness: 0.2 },
  { id: 'chalk-white', name: 'Chalk White', hex: '#e9ecef', metalness: 0.35, roughness: 0.2 },
  { id: 'obsidian', name: 'Obsidian', hex: '#1e242c', metalness: 0.85, roughness: 0.18 },
  { id: 'emerald', name: 'British Green', hex: '#1a523c', metalness: 0.78, roughness: 0.22 },
  { id: 'liquid-silver', name: 'Liquid Silver', hex: '#aeb6c2', metalness: 0.92, roughness: 0.16 },
];

export const RIM_OPTIONS: RimOption[] = [
  { id: 'silver', name: 'Machined Alloy', hex: '#c9cfd6' },
  { id: 'gunmetal', name: 'Gunmetal', hex: '#3a414c' },
  { id: 'obsidian', name: 'Matte Black', hex: '#1a1e24' },
  { id: 'bronze', name: 'Satin Bronze', hex: '#8d7548' },
  { id: 'gold', name: 'Rally Gold', hex: '#b5923f' },
];

export const CALIPER_OPTIONS: CaliperOption[] = [
  { id: 'amber', name: 'Amber Gold', hex: '#f59e0b' },
  { id: 'red', name: 'Track Red', hex: '#dc2626' },
  { id: 'cyan', name: 'Electric Blue', hex: '#0284c7' },
  { id: 'lime', name: 'Acid Green', hex: '#65a30d' },
  { id: 'silver', name: 'Raw Steel', hex: '#94a3b8' },
];

export const DEFAULT_CUSTOMIZATION: CarCustomization = {
  livery: 'none',
  caliperColor: '#f59e0b',
  wing: 'stock',
  underglow: 'none',
  stanceMm: 0,
};

export const UPGRADE_COSTS: number[] = [0, 800, 1800, 3400, 5600];

export const CAREER_EVENTS: CareerEvent[] = [
  {
    id: 'evt-01',
    index: 1,
    title: 'Harbor Warmup',
    subtitle: 'Clear sunset run through the harbor bridge against local challengers.',
    mode: 'career',
    laps: 2,
    aiCount: 3,
    difficulty: 'easy',
    timeOfDay: 'sunset',
    weather: 'clear',
    traffic: false,
    rewardFirst: 1800,
    rewardSecond: 1100,
    rewardThird: 700,
  },
  {
    id: 'evt-02',
    index: 2,
    title: 'Midday Rush',
    subtitle: 'Heavy commuter flow opens narrow overtaking lines across the tunnel.',
    mode: 'career',
    laps: 2,
    aiCount: 4,
    difficulty: 'easy',
    timeOfDay: 'midday',
    weather: 'overcast',
    traffic: true,
    rewardFirst: 2600,
    rewardSecond: 1600,
    rewardThird: 1000,
  },
  {
    id: 'evt-03',
    index: 3,
    title: 'Rainy Dusk',
    subtitle: 'Wet asphalt and standing puddles demand smooth throttle and early braking.',
    mode: 'career',
    laps: 3,
    aiCount: 4,
    difficulty: 'pro',
    timeOfDay: 'sunset',
    weather: 'rain',
    traffic: true,
    rewardFirst: 4200,
    rewardSecond: 2600,
    rewardThird: 1600,
    unlockRequirement: 'Finish top 3 in Harbor Warmup',
  },
  {
    id: 'evt-04',
    index: 4,
    title: 'Dawn Knockout',
    subtitle: 'Elimination rules at sunrise. Last car each lap is out.',
    mode: 'elimination',
    laps: 4,
    aiCount: 4,
    difficulty: 'pro',
    timeOfDay: 'sunrise',
    weather: 'fog',
    traffic: false,
    rewardFirst: 5800,
    rewardSecond: 3600,
    rewardThird: 2200,
    unlockRequirement: 'Finish top 3 in Midday Rush',
  },
  {
    id: 'evt-05',
    index: 5,
    title: 'Midnight Drift',
    subtitle: 'Hold sweeping drifts through wet neon corners before time expires.',
    mode: 'driftChallenge',
    laps: 2,
    aiCount: 0,
    difficulty: 'pro',
    timeOfDay: 'night',
    weather: 'rain',
    traffic: false,
    rewardFirst: 7200,
    rewardSecond: 4400,
    rewardThird: 2600,
    unlockRequirement: 'Finish top 3 in Rainy Dusk',
  },
  {
    id: 'evt-06',
    index: 6,
    title: 'Storm Finals',
    subtitle: 'Full storm night showdown with dense traffic and relentless rivals.',
    mode: 'career',
    laps: 4,
    aiCount: 5,
    difficulty: 'elite',
    timeOfDay: 'night',
    weather: 'storm',
    traffic: true,
    rewardFirst: 14500,
    rewardSecond: 9000,
    rewardThird: 5200,
    unlockRequirement: 'Finish top 3 in Dawn Knockout',
  },
];

export const MISSIONS: MissionDef[] = [
  {
    id: 'm-drift-5k',
    title: 'Slide Artist',
    description: 'Bank 5,000 cumulative drift points.',
    target: 5000,
    reward: 1200,
    metric: 'driftScore',
  },
  {
    id: 'm-nearmiss-10',
    title: 'Thread the Needle',
    description: 'Score 10 close near-misses past city traffic.',
    target: 10,
    reward: 1500,
    metric: 'nearMisses',
  },
  {
    id: 'm-dist-10',
    title: 'City Regular',
    description: 'Drive 10 km across any racing mode.',
    target: 10,
    reward: 1400,
    metric: 'distanceKm',
  },
  {
    id: 'm-speed-300',
    title: 'Triple Ton',
    description: 'Reach 300 km/h on the skyline straight.',
    target: 300,
    reward: 2400,
    metric: 'topSpeedKmh',
  },
  {
    id: 'm-win-3',
    title: 'Street Contender',
    description: 'Win 3 races against AI rivals.',
    target: 3,
    reward: 3200,
    metric: 'racesWon',
  },
  {
    id: 'm-rain-2',
    title: 'Wet Weather Specialist',
    description: 'Complete 2 races in Rain or Storm conditions.',
    target: 2,
    reward: 2200,
    metric: 'rainRaces',
  },
  {
    id: 'm-escape-2',
    title: 'Most Wanted',
    description: 'Evade police interceptors 2 times in Pursuit Escape.',
    target: 2,
    reward: 3500,
    metric: 'pursuitEscapes',
  },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'a-first-finish',
    title: 'Green Flag',
    description: 'Finish your first event.',
    target: 1,
    reward: 800,
    metric: 'racesCompleted',
  },
  {
    id: 'a-first-win',
    title: 'Podium Top',
    description: 'Take 1st place in any race.',
    target: 1,
    reward: 1500,
    metric: 'racesWon',
  },
  {
    id: 'a-collector',
    title: 'Showroom Builder',
    description: 'Own 3 sports cars in your garage.',
    target: 3,
    reward: 3500,
    metric: 'carsOwned',
  },
  {
    id: 'a-drift-king',
    title: 'Smoke & Mirrors',
    description: 'Rack up 25,000 lifetime drift points.',
    target: 25000,
    reward: 4000,
    metric: 'totalDrift',
  },
  {
    id: 'a-speed-demon',
    title: 'Terminal Velocity',
    description: 'Break 340 km/h with upgrades or nitro.',
    target: 340,
    reward: 4200,
    metric: 'bestSpeedKmh',
  },
  {
    id: 'a-escape-artist',
    title: 'Ghost Protocol',
    description: 'Escape a city police pursuit.',
    target: 1,
    reward: 2000,
    metric: 'pursuitEscapes',
  },
  {
    id: 'a-time-trial',
    title: 'Against the Clock',
    description: 'Set a personal ghost lap in Time Trial.',
    target: 1,
    reward: 1600,
    metric: 'timeTrialFinished',
  },
  {
    id: 'a-storm-master',
    title: 'Storm Chaser',
    description: 'Win a race during Rain or Storm weather.',
    target: 1,
    reward: 3000,
    metric: 'rainWin',
  },
];

export const GRAPHICS_PRESET_INFO: Record<
  GraphicsPreset,
  {
    label: string;
    detail: string;
    pixelRatioCap: number;
    shadows: boolean;
    shadowMapSize: number;
    particleLimit: number;
    rainCount: number;
    anisotropyCap: number;
    envIntensity: number;
    buildingDensity: number;
    allowBloom: boolean;
  }
> = {
  low: {
    label: 'Low',
    detail: '4GB RAM · No bloom/shadows · 30–60fps safe',
    pixelRatioCap: 0.85,
    shadows: false,
    shadowMapSize: 512,
    particleLimit: 80,
    rainCount: 220,
    anisotropyCap: 1,
    envIntensity: 0.8,
    buildingDensity: 0.65,
    allowBloom: false,
  },
  medium: {
    label: 'Medium',
    detail: 'Balanced shadows, wet roads & rain',
    pixelRatioCap: 1.0,
    shadows: true,
    shadowMapSize: 1024,
    particleLimit: 160,
    rainCount: 520,
    anisotropyCap: 4,
    envIntensity: 0.98,
    buildingDensity: 0.85,
    allowBloom: false,
  },
  high: {
    label: 'High',
    detail: 'Sharp shadows, reflections & careful bloom',
    pixelRatioCap: 1.5,
    shadows: true,
    shadowMapSize: 2048,
    particleLimit: 260,
    rainCount: 950,
    anisotropyCap: 8,
    envIntensity: 1.18,
    buildingDensity: 1.0,
    allowBloom: true,
  },
  ultra: {
    label: 'Ultra',
    detail: 'Maximum fidelity, bloom & wet storm detail',
    pixelRatioCap: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    particleLimit: 380,
    rainCount: 1500,
    anisotropyCap: 16,
    envIntensity: 1.35,
    buildingDensity: 1.0,
    allowBloom: true,
  },
};

export function getEffectiveCarStats(car: CarSpec, upgrades: CarUpgrades) {
  const engineBonus = (upgrades.engine - 1) * 14;
  const turboBonus = (upgrades.turbo - 1) * 5.2;
  const handlingBonus = (upgrades.handling - 1) * 5.0;
  const nitroBonus = (upgrades.nitro - 1) * 5.5;

  return {
    topSpeedKmh: Math.round(car.baseStats.topSpeedKmh + engineBonus),
    acceleration: Math.min(100, Math.round(car.baseStats.acceleration + turboBonus + (upgrades.engine - 1) * 2)),
    handling: Math.min(100, Math.round(car.baseStats.handling + handlingBonus)),
    nitroPower: Math.min(100, Math.round(car.baseStats.nitroPower + nitroBonus)),
  };
}

export function getMetricValue(progress: PlayerProgress, metric: MissionDef['metric'] | AchievementDef['metric']): number {
  switch (metric) {
    case 'driftScore':
    case 'totalDrift':
      return Math.round(progress.totalDriftScore);
    case 'nearMisses':
      return progress.totalNearMisses;
    case 'distanceKm':
      return progress.totalDistanceKm;
    case 'racesWon':
      return progress.racesWon;
    case 'racesCompleted':
      return progress.racesCompleted;
    case 'carsOwned':
      return progress.unlockedCarIds.length;
    case 'topSpeedKmh':
    case 'bestSpeedKmh':
      return Math.round(progress.bestTopSpeedKmh);
    case 'rainRaces':
      return progress.rainRacesCompleted;
    case 'rainWin':
      return progress.rainWins;
    case 'pursuitEscapes':
      return progress.pursuitEscapes;
    case 'timeTrialFinished':
      return progress.timeTrialsFinished;
    default:
      return 0;
  }
}
