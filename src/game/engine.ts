import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RacingAudioEngine } from './audio';
import {
  applyCarCustomizationToRig,
  buildGhostCar,
  buildSportsCar,
  buildTrafficCar,
  CarRig,
} from './carBuilder';
import { createProceduralTextures, ProceduralTextureSet } from './textures';
import { applyEnvironmentState, createCityTrack, TrackWorld } from './trackBuilder';
import {
  ActiveRaceConfig,
  CARS,
  CameraMode,
  CarCustomization,
  CarSpec,
  CarUpgrades,
  DEFAULT_CUSTOMIZATION,
  GameSettings,
  getEffectiveCarStats,
  GhostFrame,
  GRAPHICS_PRESET_INFO,
  HudSnapshot,
  RacerStanding,
  ReplayCameraMode,
  RunSummaryPayload,
  TimeOfDay,
  TouchInputState,
  WeatherType,
} from './types';
import { RemoteTelemetryFrame } from './multiplayer';

interface RacerEntity {
  id: string;
  name: string;
  spec: CarSpec;
  paintHex: string;
  rig: CarRig;
  isPlayer: boolean;
  isPolice: boolean;
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speedMs: number;
  steerAngle: number;
  steerInputNorm: number;
  rollVisual: number;
  pitchVisual: number;
  wheelSpin: number;
  gear: number;
  rpmNorm: number;
  nitro: number;
  nitroActive: boolean;
  drifting: boolean;
  driftPoints: number;
  driftMultiplier: number;
  driftTimer: number;
  sampleIdx: number;
  trackT: number;
  prevTrackT: number;
  lap: number;
  nextCheckpoint: number;
  totalProgress: number;
  finished: boolean;
  eliminated: boolean;
  finishTimeMs: number;
  wrongWay: boolean;
  aiTargetLane: number;
  aiLaneTimer: number;
  aiSkill: number;
}

interface TrafficEntity {
  mesh: THREE.Group;
  t: number;
  laneOffset: number;
  speedMs: number;
  direction: 1 | -1;
  x: number;
  z: number;
  yaw: number;
  nearMissCooldown: number;
}

interface SmokeParticle {
  sprite: THREE.Sprite;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
}

interface SkidMark {
  mesh: THREE.Mesh;
  active: boolean;
  age: number;
}

const AI_NAMES = ['K. Takahashi', 'M. Vance', 'S. Lindqvist', 'R. Moreau', 'T. Sato'];
const AI_PAINTS = ['#1f4e8c', '#e59a1a', '#1b6f78', '#e9ecef', '#1a523c'];
const TRAFFIC_COLORS = [0x3b4452, 0x707987, 0x8f2e24, 0x24405c, 0x9fa6ad, 0x2c4236, 0x5c4f3d];

const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _lookAtPt = new THREE.Vector3();

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRaceFinished: (summary: RunSummaryPayload) => void;
  onLocalTelemetry?: (frame: {
    x: number;
    z: number;
    yaw: number;
    speedMs: number;
    steerAngle: number;
    braking: boolean;
    nitro: boolean;
    lap: number;
    totalProgress: number;
    finished: boolean;
    finishTimeMs: number;
  }) => void;
}

export class ProjectVelocityEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private useComposer = false;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private track: TrackWorld;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private audio = new RacingAudioEngine();

  private isSoftwareGl: boolean;
  private frameId = 0;
  private lastTime = 0;
  private disposed = false;

  private modeView: 'title' | 'garage' | 'race' | 'replay' = 'title';
  private paused = false;
  private racePhase: 'countdown' | 'racing' | 'finished' = 'countdown';
  private activeConfig: ActiveRaceConfig = {
    mode: 'freeDrive',
    eventTitle: 'Free Drive',
    laps: 1,
    aiCount: 0,
    difficulty: 'easy',
    timeOfDay: 'sunset',
    weather: 'clear',
    traffic: true,
    heatLevel: 2,
  };

  private settings: GameSettings;
  private playerCarSpec: CarSpec = CARS[0];
  private playerPaintHex = CARS[0].defaultPaint;
  private playerRimHex = CARS[0].defaultRim;
  private playerCustom: CarCustomization = { ...DEFAULT_CUSTOMIZATION };
  private playerUpgrades: CarUpgrades = { engine: 1, turbo: 1, handling: 1, nitro: 1 };
  private existingBestLapMs: number | null = null;

  // Environment runtime state
  private effectiveTod: Exclude<TimeOfDay, 'dynamic'> = 'sunset';
  private dynamicPhase = 0.65; // Start at sunset
  private envUpdateAccum = 0;
  private wetness = 0;
  private rainIntensity = 0;
  private garageWeatherOverride: WeatherType | null = null;
  private garageTodOverride: TimeOfDay | null = null;
  private garageInteriorView = false;

  // Adaptive resolution state
  private fpsSamples = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private adaptiveScale = 1.0;

  // Actors & FX
  private racers: RacerEntity[] = [];
  private traffic: TrafficEntity[] = [];
  private trafficGroup = new THREE.Group();
  private smokePool: SmokeParticle[] = [];
  private sprayPool: SmokeParticle[] = [];
  private sparkPool: SparkParticle[] = [];
  private skidPool: SkidMark[] = [];
  private skidCursor = 0;
  private skidAccum = 0;

  // Rain streaks geometry
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;
  private maxRainCount = 1500;
  private activeRainCount = 0;

  // Remote LAN multiplayer peers
  private remotePeers = new Map<
    string,
    {
      rig: CarRig;
      frame: RemoteTelemetryFrame;
      x: number;
      z: number;
      yaw: number;
    }
  >();
  private telemetrySendAccum = 0;

  // Ghost & Replay buffers
  private ghostMesh: THREE.Group | null = null;
  private savedGhostFrames: GhostFrame[] = [];
  private activeGhostFrames: GhostFrame[] = [];
  private recordingFrames: GhostFrame[] = [];
  private replayFrames: GhostFrame[] = [];
  private recordAccum = 0;
  private replayTimeSec = 0;
  private replayPaused = false;
  private replayCamera: ReplayCameraMode = 'follow';
  private ghostDeltaSec: number | null = null;

  // Pursuit / Elimination / Drift mode state
  private pursuitHeat = 0;
  private pursuitBustedNorm = 0;
  private pursuitEscapeNorm = 0;
  private pursuitResult: 'none' | 'escaped' | 'busted' = 'none';
  private pursuitDurationSec = 0;
  private sirenTimer = 0;
  private driftTimeLeftSec = 90;
  private eliminationLapTriggered = 0;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;

  // Race metrics & juice
  private countdownTimer = 0;
  private lastCountdownInt = 4;
  private raceTimeMs = 0;
  private lapStartTimeMs = 0;
  private runBestLapMs: number | null = null;
  private isNewBestLap = false;
  private totalDriftScoreRun = 0;
  private driftBankToast = 0;
  private driftBankToastTimer = 0;
  private nearMissCount = 0;
  private nearMissToast: string | null = null;
  private nearMissToastTimer = 0;
  private topSpeedRunKmh = 0;
  private runDistanceMeters = 0;
  private checkpointFlash = 0;
  private rewardEarned = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private orbitAngle = 0.72;
  private garageDragYaw = 0;
  private hudThrottleAccum = 0;

  private keys = new Set<string>();
  private touch: TouchInputState = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    drift: false,
    nitro: false,
  };

  private resizeObserver: ResizeObserver;
  private envMapTex: THREE.Texture | null = null;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    initialCar: CarSpec,
    paintHex: string,
    rimHex: string,
    customization: CarCustomization,
    upgrades: CarUpgrades,
    bestLapMs: number | null,
    savedGhost: GhostFrame[],
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.settings = { ...initialSettings };
    this.playerCarSpec = initialCar;
    this.playerPaintHex = paintHex;
    this.playerRimHex = rimHex;
    this.playerCustom = { ...customization };
    this.playerUpgrades = { ...upgrades };
    this.existingBestLapMs = bestLapMs;
    this.savedGhostFrames = [...savedGhost];

    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio.setVolume(initialSettings.masterVolume, initialSettings.muted);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && initialSettings.graphics !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.envMapTex = envRT.texture;
    this.scene.environment = this.envMapTex;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.25, 1800);

    this.hemiLight = new THREE.HemisphereLight(0x889ec4, 0x352c26, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffd09e, 2.5);
    this.sunLight.position.set(-80, 95, 65);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 52;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x6b93c9, 0.8);
    this.rimLight.position.set(60, 40, -70);
    this.scene.add(this.rimLight);

    const preset = GRAPHICS_PRESET_INFO[initialSettings.graphics];
    const maxAniso = Math.min(this.renderer.capabilities.getMaxAnisotropy(), preset.anisotropyCap);
    this.textures = createProceduralTextures(maxAniso);
    this.track = createCityTrack(this.scene, this.textures, preset.buildingDensity);
    this.scene.add(this.trafficGroup);

    // Initialize pooled effects + rain streaks
    this.initPools();
    this.rainPositions = new Float32Array(this.maxRainCount * 2 * 3);
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe4ff,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
    this.seedRainAround(0, 0);

    // Post-processing selective bloom (only on hardware GPUs & High/Ultra presets)
    this.setupComposer(width, height);
    this.applyGraphicsSettings(initialSettings);
    this.syncEnvironment(initialSettings.timeOfDay, initialSettings.weather);

    this.spawnShowcaseCar();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private setupComposer(width: number, height: number): void {
    if (this.isSoftwareGl) return;
    try {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
        0.26, // careful restrained strength
        0.35, // clean tight radius
        0.88  // high threshold so only bright headlights/taillights/lamps/sirens bloom
      );
      this.composer.addPass(this.bloomPass);
    } catch {
      this.composer = null;
      this.bloomPass = null;
    }
  }

  private seedRainAround(cx: number, cz: number): void {
    for (let i = 0; i < this.maxRainCount; i++) {
      const idx = i * 6;
      const rx = cx + (Math.random() - 0.5) * 90;
      const ry = Math.random() * 28;
      const rz = cz + (Math.random() - 0.5) * 90;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx;
      this.rainPositions[idx + 4] = ry - 1.3;
      this.rainPositions[idx + 5] = rz - 0.3;
    }
    this.rainLines.geometry.attributes.position.needsUpdate = true;
  }

  private initPools(): void {
    const baseSmoke = new THREE.SpriteMaterial({
      map: this.textures.smokeSprite,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      color: 0xe6eaf0,
    });
    for (let i = 0; i < 80; i++) {
      const s = new THREE.Sprite(baseSmoke.clone());
      s.visible = false;
      this.scene.add(s);
      this.smokePool.push({
        sprite: s, active: false, age: 0, maxAge: 0.7, vx: 0, vy: 0, vz: 0, startScale: 0.7, endScale: 2.8,
      });
    }
    baseSmoke.dispose();

    const baseSpray = new THREE.SpriteMaterial({
      map: this.textures.spraySprite,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      color: 0xd9ecff,
    });
    for (let i = 0; i < 70; i++) {
      const s = new THREE.Sprite(baseSpray.clone());
      s.visible = false;
      this.scene.add(s);
      this.sprayPool.push({
        sprite: s, active: false, age: 0, maxAge: 0.45, vx: 0, vy: 0, vz: 0, startScale: 0.55, endScale: 2.2,
      });
    }
    baseSpray.dispose();

    const sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.42);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.95 });
    for (let i = 0; i < 54; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparkPool.push({ mesh, active: false, age: 0, maxAge: 0.35, vx: 0, vy: 0, vz: 0 });
    }

    const skidGeo = new THREE.PlaneGeometry(0.36, 1.35);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x0b0c0e,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (let i = 0; i < 160; i++) {
      const mesh = new THREE.Mesh(skidGeo, skidMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.skidPool.push({ mesh, active: false, age: 0 });
    }
  }

  private clearRacers(): void {
    for (const r of this.racers) {
      this.scene.remove(r.rig.root);
      r.rig.dispose();
    }
    this.racers = [];
    if (this.ghostMesh) {
      this.scene.remove(this.ghostMesh);
      this.ghostMesh = null;
    }
    this.clearRemotePeers();
  }

  public upsertRemotePeer(frame: RemoteTelemetryFrame): void {
    if (this.modeView !== 'race' || this.activeConfig.mode !== 'multiplayer') return;
    let peer = this.remotePeers.get(frame.playerId);
    if (!peer) {
      const spec = CARS.find((c) => c.id === frame.carId) ?? CARS[0];
      const rig = buildSportsCar(
        spec,
        frame.paintHex,
        frame.rimHex,
        this.textures.contactShadow,
        false,
        DEFAULT_CUSTOMIZATION,
        false
      );
      rig.root.position.set(frame.x, 0, frame.z);
      rig.root.rotation.y = frame.yaw;
      this.scene.add(rig.root);
      peer = { rig, frame, x: frame.x, z: frame.z, yaw: frame.yaw };
      this.remotePeers.set(frame.playerId, peer);
    } else {
      peer.frame = frame;
    }
  }

  public removeRemotePeer(playerId: string): void {
    const peer = this.remotePeers.get(playerId);
    if (!peer) return;
    this.scene.remove(peer.rig.root);
    peer.rig.dispose();
    this.remotePeers.delete(playerId);
  }

  public clearRemotePeers(): void {
    for (const peer of this.remotePeers.values()) {
      this.scene.remove(peer.rig.root);
      peer.rig.dispose();
    }
    this.remotePeers.clear();
  }

  private clearTraffic(): void {
    while (this.trafficGroup.children.length > 0) {
      this.trafficGroup.remove(this.trafficGroup.children[0]);
    }
    this.traffic = [];
  }

  private clearEffects(): void {
    for (const s of this.smokePool) { s.active = false; s.sprite.visible = false; }
    for (const s of this.sprayPool) { s.active = false; s.sprite.visible = false; }
    for (const sp of this.sparkPool) { sp.active = false; sp.mesh.visible = false; }
    for (const sk of this.skidPool) { sk.active = false; sk.mesh.visible = false; }
  }

  private syncEnvironment(tod: TimeOfDay, weather: WeatherType): void {
    const res = applyEnvironmentState(
      tod,
      weather,
      this.dynamicPhase,
      this.scene,
      this.track,
      this.sunLight,
      this.hemiLight,
      this.rimLight
    );
    this.effectiveTod = res.effectiveTod;
    this.wetness = res.wetness;
    this.rainIntensity = res.rainIntensity;
    this.activeRainCount = Math.round(
      GRAPHICS_PRESET_INFO[this.settings.graphics].rainCount * this.rainIntensity
    );
    this.rainLines.geometry.setDrawRange(0, this.activeRainCount * 2);
    this.rainLines.visible = this.activeRainCount > 0;
  }

  private isInTunnel(t: number): boolean {
    return t >= this.track.tunnelRange[0] && t <= this.track.tunnelRange[1];
  }

  private isOnBridge(t: number): boolean {
    return t >= this.track.bridgeRange[0] && t <= this.track.bridgeRange[1];
  }

  private spawnShowcaseCar(): void {
    this.clearRacers();
    this.clearTraffic();
    this.clearEffects();

    const rig = buildSportsCar(
      this.playerCarSpec,
      this.playerPaintHex,
      this.playerRimHex,
      this.textures.contactShadow,
      true,
      this.playerCustom,
      false
    );
    const sp = this.track.samples[0];
    const startX = sp.position.x;
    const startZ = sp.position.z - 8;
    const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);
    rig.root.position.set(startX, 0, startZ);
    rig.root.rotation.y = yaw;
    this.scene.add(rig.root);

    this.racers.push({
      id: 'player',
      name: 'YOU',
      spec: this.playerCarSpec,
      paintHex: this.playerPaintHex,
      rig,
      isPlayer: true,
      isPolice: false,
      x: startX,
      z: startZ,
      yaw,
      vx: 0,
      vz: 0,
      speedMs: 0,
      steerAngle: 0,
      steerInputNorm: 0,
      rollVisual: 0,
      pitchVisual: 0,
      wheelSpin: 0,
      gear: 1,
      rpmNorm: 0.15,
      nitro: 100,
      nitroActive: false,
      drifting: false,
      driftPoints: 0,
      driftMultiplier: 1,
      driftTimer: 0,
      sampleIdx: 0,
      trackT: 0,
      prevTrackT: 0,
      lap: 1,
      nextCheckpoint: 1,
      totalProgress: 0,
      finished: false,
      eliminated: false,
      finishTimeMs: 0,
      wrongWay: false,
      aiTargetLane: 0,
      aiLaneTimer: 2,
      aiSkill: 1,
    });

    this.updateSunTarget(startX, startZ);
    this.updateGantryLights('off');
  }

  private spawnTraffic(enabled: boolean): void {
    this.clearTraffic();
    if (!enabled) return;

    const count = this.settings.graphics === 'low' ? 8 : 14;
    const variants: Array<'sedan' | 'suv' | 'van'> = ['sedan', 'suv', 'sedan', 'van'];
    for (let i = 0; i < count; i++) {
      const t = (0.08 + (i / count) * 0.88) % 1;
      const laneOffsets = [-7.2, -2.7, 2.7, 7.2];
      const laneOffset = laneOffsets[i % 4];
      const direction: 1 | -1 = laneOffset <= 0 ? 1 : -1;
      const mesh = buildTrafficCar(
        variants[i % variants.length],
        TRAFFIC_COLORS[i % TRAFFIC_COLORS.length],
        this.textures.contactShadow
      );
      this.trafficGroup.add(mesh);

      const sp = this.sampleTrackAtT(t);
      const tx = sp.position.x + sp.normal.x * laneOffset;
      const tz = sp.position.z + sp.normal.z * laneOffset;
      const yaw = Math.atan2(sp.tangent.x * direction, sp.tangent.z * direction);
      mesh.position.set(tx, 0, tz);
      mesh.rotation.y = yaw;

      this.traffic.push({
        mesh,
        t,
        laneOffset,
        speedMs: 14 + (i % 4) * 3.2,
        direction,
        x: tx,
        z: tz,
        yaw,
        nearMissCooldown: 0,
      });
    }
  }

  public setModeView(view: 'title' | 'garage' | 'race'): void {
    this.modeView = view;
    this.garageInteriorView = false;
    this.garageWeatherOverride = null;
    this.garageTodOverride = null;
    if (view === 'title' || view === 'garage') {
      this.paused = false;
      this.audio.updateTelemetry(false, 0, 0, 1, 0, false, 0, 0, false, 0, 0.016);
      this.syncEnvironment(this.settings.timeOfDay, this.settings.weather);
      this.spawnShowcaseCar();
    }
  }

  public setGaragePreview(weather: WeatherType | null, tod: TimeOfDay | null, interior: boolean): void {
    this.garageWeatherOverride = weather;
    this.garageTodOverride = tod;
    this.garageInteriorView = interior;
    this.syncEnvironment(tod ?? this.settings.timeOfDay, weather ?? this.settings.weather);
  }

  public updateGarageCar(
    spec: CarSpec,
    paintHex: string,
    rimHex: string,
    customization: CarCustomization,
    upgrades: CarUpgrades
  ): void {
    const needsRebuild = this.playerCarSpec.id !== spec.id;
    this.playerCarSpec = spec;
    this.playerPaintHex = paintHex;
    this.playerRimHex = rimHex;
    this.playerCustom = { ...customization };
    this.playerUpgrades = { ...upgrades };

    if (this.racers[0]) {
      if (needsRebuild) this.spawnShowcaseCar();
      else applyCarCustomizationToRig(this.racers[0].rig, spec, customization, paintHex, rimHex);
    }
  }

  public orbitGarage(deltaX: number): void {
    this.garageDragYaw += deltaX * 0.008;
  }

  public applySettings(next: GameSettings): void {
    this.settings = { ...next };
    this.audio.setVolume(next.masterVolume, next.muted);
    this.applyGraphicsSettings(next);
    const tod =
      this.modeView === 'race'
        ? this.activeConfig.timeOfDay
        : this.garageTodOverride ?? next.timeOfDay;
    const weather =
      this.modeView === 'race'
        ? this.activeConfig.weather
        : this.garageWeatherOverride ?? next.weather;
    this.syncEnvironment(tod, weather);
  }

  private applyGraphicsSettings(settings: GameSettings): void {
    const preset = GRAPHICS_PRESET_INFO[settings.graphics];
    const baseDpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
    this.renderer.setPixelRatio(Math.max(0.65, baseDpr * this.adaptiveScale));

    const enableShadows = !this.isSoftwareGl && preset.shadows;
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    if (this.sunLight.shadow.mapSize.width !== preset.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }

    this.scene.environmentIntensity = preset.envIntensity;
    this.useComposer =
      !this.isSoftwareGl &&
      this.composer !== null &&
      preset.allowBloom &&
      settings.bloomEnabled;
    this.handleResize();
  }

  public startRace(
    config: ActiveRaceConfig,
    spec: CarSpec,
    paintHex: string,
    rimHex: string,
    customization: CarCustomization,
    upgrades: CarUpgrades,
    bestLapMs: number | null,
    savedGhost: GhostFrame[]
  ): void {
    this.audio.unlock();
    this.activeConfig = { ...config };
    this.playerCarSpec = spec;
    this.playerPaintHex = paintHex;
    this.playerRimHex = rimHex;
    this.playerCustom = { ...customization };
    this.playerUpgrades = { ...upgrades };
    this.existingBestLapMs = bestLapMs;
    this.savedGhostFrames = [...savedGhost];

    this.clearRacers();
    this.clearEffects();
    this.modeView = 'race';
    this.paused = false;

    this.syncEnvironment(config.timeOfDay, config.weather);

    const isPursuit = config.mode === 'pursuit';
    const isSolo =
      config.mode === 'freeDrive' ||
      config.mode === 'timeTrial' ||
      config.mode === 'driftChallenge' ||
      config.mode === 'multiplayer';
    const policeCount = isPursuit ? Math.max(1, Math.min(3, Math.ceil((config.heatLevel ?? 2) / 1.6))) : 0;
    const totalAi = isSolo ? 0 : isPursuit ? policeCount : Math.max(1, Math.min(5, config.aiCount));
    const totalRacers = 1 + totalAi;
    const startT = 0.992;

    for (let i = 0; i < totalRacers; i++) {
      const isPlayer = i === totalRacers - 1;
      const isPoliceUnit = isPursuit && !isPlayer;
      const row = Math.floor(i / 2);
      const col = i % 2 === 0 ? -1 : 1;
      const gridDistBehind = isPursuit && !isPlayer ? 22 + row * 12 : row * 7.8 + 8;
      const laneOff = totalRacers === 1 ? 0 : col * 3.1;

      const t = (startT - gridDistBehind / this.track.totalLength + 1) % 1;
      const sp = this.sampleTrackAtT(t);
      const x = sp.position.x + sp.normal.x * laneOff;
      const z = sp.position.z + sp.normal.z * laneOff;
      const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);

      const aiCarIdx = isPoliceUnit ? 1 : (i + 1) % CARS.length;
      const rSpec = isPlayer ? spec : CARS[aiCarIdx];
      const rPaint = isPlayer ? paintHex : AI_PAINTS[i % AI_PAINTS.length];
      const rRim = isPlayer ? rimHex : '#c9cfd6';
      const rig = buildSportsCar(
        rSpec,
        rPaint,
        rRim,
        this.textures.contactShadow,
        isPlayer,
        isPlayer ? customization : DEFAULT_CUSTOMIZATION,
        isPoliceUnit
      );
      rig.root.position.set(x, 0, z);
      rig.root.rotation.y = yaw;
      this.scene.add(rig.root);

      const skillBase =
        config.difficulty === 'easy' ? 0.78 : config.difficulty === 'pro' ? 0.9 : 1.0;

      this.racers.push({
        id: isPlayer ? 'player' : isPoliceUnit ? `cop-${i}` : `ai-${i}`,
        name: isPlayer ? 'YOU' : isPoliceUnit ? `Unit ${i + 1}` : AI_NAMES[i % AI_NAMES.length],
        spec: rSpec,
        paintHex: isPoliceUnit ? '#ef4444' : rPaint,
        rig,
        isPlayer,
        isPolice: isPoliceUnit,
        x,
        z,
        yaw,
        vx: 0,
        vz: 0,
        speedMs: 0,
        steerAngle: 0,
        steerInputNorm: 0,
        rollVisual: 0,
        pitchVisual: 0,
        wheelSpin: 0,
        gear: 1,
        rpmNorm: 0.12,
        nitro: 100,
        nitroActive: false,
        drifting: false,
        driftPoints: 0,
        driftMultiplier: 1,
        driftTimer: 0,
        sampleIdx: Math.floor(t * this.track.samples.length) % this.track.samples.length,
        trackT: t,
        prevTrackT: t,
        lap: 1,
        nextCheckpoint: 1,
        totalProgress: -gridDistBehind / this.track.totalLength,
        finished: false,
        eliminated: false,
        finishTimeMs: 0,
        wrongWay: false,
        aiTargetLane: laneOff,
        aiLaneTimer: 1.5 + i * 0.7,
        aiSkill: isPoliceUnit ? 0.92 + (config.heatLevel ?? 2) * 0.04 : skillBase + (i - 2) * 0.025,
      });
    }

    // Ghost replay car during Time Trial
    if (config.mode === 'timeTrial' && this.savedGhostFrames.length > 5) {
      this.activeGhostFrames = this.savedGhostFrames;
      this.ghostMesh = buildGhostCar(spec);
      this.scene.add(this.ghostMesh);
    } else {
      this.activeGhostFrames = [];
    }

    this.recordingFrames = [];
    this.recordAccum = 0;

    this.spawnTraffic(config.traffic);

    // Reset race counters
    this.raceTimeMs = 0;
    this.lapStartTimeMs = 0;
    this.runBestLapMs = null;
    this.isNewBestLap = false;
    this.totalDriftScoreRun = 0;
    this.driftBankToast = 0;
    this.driftBankToastTimer = 0;
    this.nearMissCount = 0;
    this.nearMissToast = null;
    this.nearMissToastTimer = 0;
    this.topSpeedRunKmh = 0;
    this.runDistanceMeters = 0;
    this.checkpointFlash = 0;
    this.rewardEarned = 0;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.ghostDeltaSec = null;
    this.driftTimeLeftSec = 90;
    this.eliminationLapTriggered = 0;
    this.statusBanner = null;
    this.statusBannerTimer = 0;

    // Pursuit init
    this.pursuitHeat = isPursuit ? (config.heatLevel ?? 2) : 0;
    this.pursuitBustedNorm = 0;
    this.pursuitEscapeNorm = 0;
    this.pursuitResult = 'none';
    this.pursuitDurationSec = 0;

    if (config.mode === 'freeDrive' || isPursuit) {
      this.racePhase = 'racing';
      this.countdownTimer = 0;
      this.lastCountdownInt = -1;
      this.updateGantryLights('go');
      if (isPursuit) {
        this.showBanner(`HEAT ${this.pursuitHeat} · EVADE POLICE`, 3.2);
      }
    } else {
      this.racePhase = 'countdown';
      this.countdownTimer = 3.2;
      this.lastCountdownInt = 4;
      this.updateGantryLights('red');
    }

    const p = this.getPlayer();
    if (p) {
      this.seedRainAround(p.x, p.z);
      this.camera.position.set(p.x - Math.sin(p.yaw) * 7.8, 3.2, p.z - Math.cos(p.yaw) * 7.8);
      this.camera.lookAt(p.x + Math.sin(p.yaw) * 6, 1.1, p.z + Math.cos(p.yaw) * 6);
    }

    this.pushHudSnapshot();
  }

  public startReplay(): boolean {
    if (this.replayFrames.length < 10) return false;
    this.modeView = 'replay';
    this.replayTimeSec = 0;
    this.replayPaused = false;
    this.paused = false;
    this.audio.updateTelemetry(false, 0, 0, 1, 0, false, 0, 0, false, 0, 0.016);
    return true;
  }

  public toggleReplayPause(): boolean {
    this.replayPaused = !this.replayPaused;
    return this.replayPaused;
  }

  public scrubReplay(timeSec: number): void {
    const dur = this.getReplayDuration();
    this.replayTimeSec = THREE.MathUtils.clamp(timeSec, 0, dur);
  }

  public cycleReplayCamera(): ReplayCameraMode {
    const order: ReplayCameraMode[] = ['follow', 'orbit', 'trackside'];
    this.replayCamera = order[(order.indexOf(this.replayCamera) + 1) % order.length];
    return this.replayCamera;
  }

  private getReplayDuration(): number {
    return this.replayFrames.length > 0 ? this.replayFrames[this.replayFrames.length - 1].t : 0;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.clearHeldInputs();
      this.audio.updateTelemetry(false, 0, 0, 1, 0, false, 0, 0, false, 0, 0.016);
    }
  }

  public cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['chase', 'far', 'hood', 'interior'];
    const next = order[(order.indexOf(this.settings.cameraMode) + 1) % order.length];
    this.settings.cameraMode = next;
    return next;
  }

  public setTouchInput(patch: Partial<TouchInputState>): void {
    Object.assign(this.touch, patch);
  }

  public resetPlayerToTrack(): void {
    const p = this.getPlayer();
    if (!p) return;
    const sp = this.track.samples[p.sampleIdx];
    p.x = sp.position.x;
    p.z = sp.position.z;
    p.yaw = Math.atan2(sp.tangent.x, sp.tangent.z);
    p.vx = 0;
    p.vz = 0;
    p.speedMs = 0;
    p.rollVisual = 0;
    p.pitchVisual = 0;
  }

  public playUiClick(): void {
    this.audio.unlock();
    this.audio.playUiClick();
  }

  public playUpgradeSound(): void {
    this.audio.unlock();
    this.audio.playUpgrade();
  }

  private showBanner(text: string, duration = 2.6): void {
    this.statusBanner = text;
    this.statusBannerTimer = duration;
  }

  private getPlayer(): RacerEntity | undefined {
    return this.racers.find((r) => r.isPlayer);
  }

  private sampleTrackAtT(t: number) {
    const n = this.track.samples.length;
    const idx = ((Math.floor(t * n) % n) + n) % n;
    return this.track.samples[idx];
  }

  private findClosestSample(x: number, z: number, hintIdx: number): number {
    const samples = this.track.samples;
    const n = samples.length;
    let bestIdx = hintIdx;
    let bestDistSq = Infinity;

    for (let offset = -18; offset <= 18; offset++) {
      const idx = ((hintIdx + offset) % n + n) % n;
      const p = samples[idx].position;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }

    if (bestDistSq > 1600) {
      for (let i = 0; i < n; i++) {
        const p = samples[i].position;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }
    return bestIdx;
  }

  private updateGantryLights(state: 'off' | 'red' | 'amber' | 'go'): void {
    this.track.gantryLights.forEach((mat, i) => {
      if (state === 'off') {
        mat.emissive.set(0x000000);
        mat.emissiveIntensity = 0;
      } else if (state === 'red') {
        mat.emissive.set(0xef4444);
        mat.emissiveIntensity = i === 0 ? 3.2 : 0.4;
      } else if (state === 'amber') {
        mat.emissive.set(0xf59e0b);
        mat.emissiveIntensity = i <= 1 ? 3.2 : 0.4;
      } else {
        mat.emissive.set(0x22c55e);
        mat.emissiveIntensity = 3.5;
      }
    });
  }

  private updateSunTarget(x: number, z: number): void {
    const sunOffX = this.effectiveTod === 'midday' ? 45 : this.effectiveTod === 'sunrise' ? 80 : -82;
    const sunOffY = this.effectiveTod === 'midday' ? 115 : 58;
    const sunOffZ = this.effectiveTod === 'night' ? -60 : 52;
    this.sunLight.position.set(x + sunOffX, sunOffY, z + sunOffZ);
    this.sunLight.target.position.set(x, 0, z);
    this.sunLight.target.updateMatrixWorld();
  }

  private spawnPooledSprite(
    pool: SmokeParticle[],
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    scale = 0.7
  ): void {
    const p = pool.find((s) => !s.active);
    if (!p) return;
    p.active = true;
    p.age = 0;
    p.maxAge = 0.42 + Math.random() * 0.3;
    p.sprite.position.set(x, y, z);
    p.vx = vx * 0.14 + (Math.random() - 0.5) * 1.6;
    p.vy = 1.0 + Math.random() * 1.2;
    p.vz = vz * 0.14 + (Math.random() - 0.5) * 1.6;
    p.startScale = scale;
    p.endScale = scale * 3.4;
    p.sprite.scale.set(scale, scale, 1);
    (p.sprite.material as THREE.SpriteMaterial).opacity = 0.52;
    p.sprite.visible = true;
  }

  private spawnSparks(x: number, y: number, z: number, count = 8): void {
    let spawned = 0;
    for (const sp of this.sparkPool) {
      if (sp.active) continue;
      sp.active = true;
      sp.age = 0;
      sp.maxAge = 0.22 + Math.random() * 0.22;
      sp.mesh.position.set(x, y, z);
      sp.vx = (Math.random() - 0.5) * 18;
      sp.vy = 3 + Math.random() * 9;
      sp.vz = (Math.random() - 0.5) * 18;
      sp.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnSkid(x: number, z: number, yaw: number): void {
    const sk = this.skidPool[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % this.skidPool.length;
    sk.active = true;
    sk.age = 0;
    sk.mesh.position.set(x, 0.046, z);
    sk.mesh.rotation.y = yaw;
    sk.mesh.visible = true;
  }

  private updateParticlesAndRain(dt: number, camX: number, camZ: number, speedMs: number, inTunnel: boolean): void {
    for (const pool of [this.smokePool, this.sprayPool]) {
      for (const s of pool) {
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.maxAge) {
          s.active = false;
          s.sprite.visible = false;
          continue;
        }
        const k = s.age / s.maxAge;
        s.sprite.position.x += s.vx * dt;
        s.sprite.position.y += s.vy * dt;
        s.sprite.position.z += s.vz * dt;
        const sc = THREE.MathUtils.lerp(s.startScale, s.endScale, k);
        s.sprite.scale.set(sc, sc, 1);
        (s.sprite.material as THREE.SpriteMaterial).opacity = (1 - k) * 0.44;
      }
    }

    for (const sp of this.sparkPool) {
      if (!sp.active) continue;
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        sp.mesh.visible = false;
        continue;
      }
      sp.vy -= 26 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(0.05, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      sp.mesh.rotation.y = Math.atan2(sp.vx, sp.vz);
    }

    for (const sk of this.skidPool) {
      if (!sk.active) continue;
      sk.age += dt;
      if (sk.age > 10) {
        sk.active = false;
        sk.mesh.visible = false;
      }
    }

    // Real-time rain streaks centered around camera
    if (this.activeRainCount > 0 && !inTunnel) {
      this.rainLines.visible = true;
      const fallSpeed = 32 + this.rainIntensity * 14;
      const slant = 0.25 + Math.min(1.6, speedMs * 0.03);
      for (let i = 0; i < this.activeRainCount; i++) {
        const idx = i * 6;
        let x = this.rainPositions[idx];
        let y = this.rainPositions[idx + 1] - fallSpeed * dt;
        let z = this.rainPositions[idx + 2];

        if (y < 0 || Math.abs(x - camX) > 48 || Math.abs(z - camZ) > 48) {
          x = camX + (Math.random() - 0.5) * 86;
          y = 18 + Math.random() * 14;
          z = camZ + (Math.random() - 0.5) * 86;
        }
        this.rainPositions[idx] = x;
        this.rainPositions[idx + 1] = y;
        this.rainPositions[idx + 2] = z;
        this.rainPositions[idx + 3] = x + slant * 0.15;
        this.rainPositions[idx + 4] = y - 1.4;
        this.rainPositions[idx + 5] = z - slant;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }
  }

  private sampleGhostFrame(frames: GhostFrame[], tSec: number): GhostFrame | null {
    if (frames.length === 0) return null;
    if (tSec <= frames[0].t) return frames[0];
    const last = frames[frames.length - 1];
    if (tSec >= last.t) return last;
    // Binary search
    let lo = 0;
    let hi = frames.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= tSec) lo = mid;
      else hi = mid;
    }
    const a = frames[lo];
    const b = frames[hi];
    const span = Math.max(0.0001, b.t - a.t);
    const k = (tSec - a.t) / span;
    const dyaw = wrapAngle(b.yaw - a.yaw);
    return {
      t: tSec,
      x: THREE.MathUtils.lerp(a.x, b.x, k),
      z: THREE.MathUtils.lerp(a.z, b.z, k),
      yaw: a.yaw + dyaw * k,
      steer: THREE.MathUtils.lerp(a.steer, b.steer, k),
      braking: k < 0.5 ? a.braking : b.braking,
      nitro: k < 0.5 ? a.nitro : b.nitro,
    };
  }

  private stepSimulation(dt: number): void {
    this.checkpointFlash = Math.max(0, this.checkpointFlash - dt * 2.5);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.8);
    if (this.driftBankToastTimer > 0) {
      this.driftBankToastTimer -= dt;
      if (this.driftBankToastTimer <= 0) this.driftBankToast = 0;
    }
    if (this.nearMissToastTimer > 0) {
      this.nearMissToastTimer -= dt;
      if (this.nearMissToastTimer <= 0) this.nearMissToast = null;
    }
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer -= dt;
      if (this.statusBannerTimer <= 0) this.statusBanner = null;
    }

    // Dynamic sunrise-to-night cycle advance
    const activeTod =
      this.modeView === 'race'
        ? this.activeConfig.timeOfDay
        : this.garageTodOverride ?? this.settings.timeOfDay;
    const activeWeather =
      this.modeView === 'race'
        ? this.activeConfig.weather
        : this.garageWeatherOverride ?? this.settings.weather;

    if (activeTod === 'dynamic') {
      this.dynamicPhase = (this.dynamicPhase + dt * 0.0085) % 1;
      this.envUpdateAccum += dt;
      if (this.envUpdateAccum >= 0.4) {
        this.envUpdateAccum = 0;
        this.syncEnvironment('dynamic', activeWeather);
      }
    }

    // Police lightbar flash toggle
    this.sirenTimer += dt * 7;
    const flashOn = Math.floor(this.sirenTimer) % 2 === 0;
    for (const r of this.racers) {
      if (r.isPolice && r.rig.policeRedMat && r.rig.policeBlueMat) {
        r.rig.policeRedMat.color.setHex(flashOn ? 0xff2222 : 0x330808);
        r.rig.policeBlueMat.color.setHex(!flashOn ? 0x2288ff : 0x081a33);
      }
    }

    if (this.modeView === 'title' || this.modeView === 'garage') {
      this.updateShowcaseCamera(dt);
      this.updateParticlesAndRain(dt, this.camera.position.x, this.camera.position.z, 0, false);
      return;
    }

    if (this.modeView === 'replay') {
      this.stepReplay(dt);
      return;
    }

    if (this.paused) return;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateParticlesAndRain(dt * 0.2, this.camera.position.x, this.camera.position.z, 0, false);
      return;
    }

    if (this.racePhase === 'countdown') {
      this.countdownTimer -= dt;
      const sec = Math.ceil(this.countdownTimer);
      if (sec < this.lastCountdownInt && sec >= 1 && sec <= 3) {
        this.lastCountdownInt = sec;
        this.audio.playCountdownBeep(false);
        this.updateGantryLights(sec === 1 ? 'amber' : 'red');
      }
      if (this.countdownTimer <= 0) {
        this.racePhase = 'racing';
        this.lastCountdownInt = 0;
        this.audio.playCountdownBeep(true);
        this.updateGantryLights('go');
      }
    } else if (this.racePhase === 'racing') {
      this.raceTimeMs += dt * 1000;

      // Drift Challenge timer
      if (this.activeConfig.mode === 'driftChallenge') {
        this.driftTimeLeftSec = Math.max(0, this.driftTimeLeftSec - dt);
        if (this.driftTimeLeftSec <= 0) {
          this.finishRace();
        }
      }

      // Pursuit timer
      if (this.activeConfig.mode === 'pursuit') {
        this.pursuitDurationSec += dt;
      }
    }

    this.updateTraffic(dt);

    for (const r of this.racers) {
      if (r.eliminated) {
        r.rig.root.visible = false;
        continue;
      }
      if (this.racePhase === 'countdown') {
        const rev = r.isPlayer && this.isThrottleHeld() ? 0.85 : 0.14;
        r.rpmNorm = THREE.MathUtils.damp(r.rpmNorm, rev, 8, dt);
        this.syncCarVisuals(r, dt, 0, false);
        continue;
      }

      if (r.isPlayer && this.racePhase === 'racing') {
        this.updateRacerPhysics(r, dt, this.readPlayerInput());
      } else if (r.isPolice) {
        this.updateRacerPhysics(r, dt, this.computePoliceInput(r));
      } else {
        this.updateRacerPhysics(r, dt, this.computeAiInput(r, dt));
      }
    }

    this.resolveCollisions();

    // Update Ghost Car in Time Trial & record 10Hz frames for Ghost/Replay
    const player = this.getPlayer();
    if (player && this.racePhase === 'racing') {
      this.recordAccum += dt;
      if (this.recordAccum >= 0.1) {
        this.recordAccum = 0;
        const frame: GhostFrame = {
          t: this.raceTimeMs / 1000,
          x: Number(player.x.toFixed(2)),
          z: Number(player.z.toFixed(2)),
          yaw: Number(player.yaw.toFixed(3)),
          steer: Number(player.steerAngle.toFixed(3)),
          braking: this.keys.has('KeyS') || this.touch.brake ? 1 : 0,
          nitro: player.nitroActive ? 1 : 0,
        };
        if (this.recordingFrames.length < 750) {
          this.recordingFrames.push(frame);
        }
      }

      if (this.ghostMesh && this.activeGhostFrames.length > 0) {
        const gFrame = this.sampleGhostFrame(this.activeGhostFrames, this.raceTimeMs / 1000);
        if (gFrame) {
          this.ghostMesh.position.set(gFrame.x, 0, gFrame.z);
          this.ghostMesh.rotation.y = gFrame.yaw;
          const dist = Math.hypot(player.x - gFrame.x, player.z - gFrame.z);
          const dirDot = (player.x - gFrame.x) * Math.sin(player.yaw) + (player.z - gFrame.z) * Math.cos(player.yaw);
          this.ghostDeltaSec = ((dirDot >= 0 ? -1 : 1) * dist) / Math.max(22, player.speedMs);
        }
      }

      // Police pursuit bust/escape evaluation
      if (this.activeConfig.mode === 'pursuit' && this.pursuitResult === 'none') {
        let nearestCopDist = Infinity;
        for (const r of this.racers) {
          if (!r.isPolice) continue;
          const d = Math.hypot(r.x - player.x, r.z - player.z);
          if (d < nearestCopDist) nearestCopDist = d;
        }
        if (nearestCopDist < 12 && player.speedMs < 14) {
          this.pursuitBustedNorm = Math.min(1, this.pursuitBustedNorm + dt * 0.36);
          this.pursuitEscapeNorm = Math.max(0, this.pursuitEscapeNorm - dt * 0.25);
        } else if (nearestCopDist > 75) {
          this.pursuitEscapeNorm = Math.min(1, this.pursuitEscapeNorm + dt * 0.16);
          this.pursuitBustedNorm = Math.max(0, this.pursuitBustedNorm - dt * 0.4);
        } else {
          this.pursuitBustedNorm = Math.max(0, this.pursuitBustedNorm - dt * 0.22);
          this.pursuitEscapeNorm = Math.max(0, this.pursuitEscapeNorm - dt * 0.08);
        }

        if (this.pursuitBustedNorm >= 1) {
          this.pursuitResult = 'busted';
          this.audio.playBusted();
          this.showBanner('BUSTED BY POLICE', 3);
          this.finishRace();
        } else if (this.pursuitEscapeNorm >= 1) {
          this.pursuitResult = 'escaped';
          this.audio.playLapComplete(true);
          this.showBanner('ESCAPED!', 3);
          this.finishRace();
        }
      }
    }

    if (player) {
      const inTun = this.isInTunnel(player.trackT);
      this.updateSunTarget(player.x, player.z);
      this.updateRaceCamera(player, dt);
      this.updateParticlesAndRain(dt, this.camera.position.x, this.camera.position.z, player.speedMs, inTun);

      const kmh = player.speedMs * 3.6;
      const throttleVal = this.isThrottleHeld() ? 1 : 0;
      const driftInt = player.drifting ? Math.min(1, Math.abs(Math.sin(this.getSlipAngle(player))) * 2.2) : 0;
      let policeProx = 0;
      if (this.activeConfig.mode === 'pursuit') {
        for (const r of this.racers) {
          if (!r.isPolice) continue;
          const d = Math.hypot(r.x - player.x, r.z - player.z);
          policeProx = Math.max(policeProx, THREE.MathUtils.clamp(1 - d / 110, 0, 1));
        }
      }
      this.audio.updateTelemetry(
        this.racePhase !== 'finished',
        player.rpmNorm,
        throttleVal,
        player.gear,
        driftInt,
        player.nitroActive,
        kmh,
        this.rainIntensity,
        inTun,
        policeProx,
        dt
      );

      // Smoothly interpolate LAN multiplayer remote peers and emit local telemetry
      if (this.activeConfig.mode === 'multiplayer') {
        const lerpK = 1 - Math.exp(-12 * dt);
        for (const peer of this.remotePeers.values()) {
          peer.x = THREE.MathUtils.lerp(peer.x, peer.frame.x, lerpK);
          peer.z = THREE.MathUtils.lerp(peer.z, peer.frame.z, lerpK);
          peer.yaw = peer.yaw + wrapAngle(peer.frame.yaw - peer.yaw) * lerpK;
          peer.rig.root.position.set(peer.x, 0, peer.z);
          peer.rig.root.rotation.y = peer.yaw;
          peer.rig.brakeLightMaterial.emissiveIntensity = peer.frame.braking ? 4.2 : 1.3;
          for (const fl of peer.rig.flames) {
            fl.visible = peer.frame.nitro;
          }
          for (const w of peer.rig.wheels) {
            if (w.isFront) w.pivot.rotation.y = peer.frame.steerAngle;
          }
        }
        this.telemetrySendAccum += dt;
        if (this.telemetrySendAccum >= 0.06 && this.callbacks.onLocalTelemetry) {
          this.telemetrySendAccum = 0;
          this.callbacks.onLocalTelemetry({
            x: player.x,
            z: player.z,
            yaw: player.yaw,
            speedMs: player.speedMs,
            steerAngle: player.steerAngle,
            braking: this.keys.has('KeyS') || this.touch.brake,
            nitro: player.nitroActive,
            lap: player.lap,
            totalProgress: player.totalProgress,
            finished: player.finished,
            finishTimeMs: player.finishTimeMs,
          });
        }
      }

      // Update checkpoint gates
      if (this.activeConfig.mode !== 'freeDrive' && this.activeConfig.mode !== 'pursuit') {
        this.track.checkpoints.forEach((cp, idx) => {
          if (idx === 0) return;
          const isNext = idx === player.nextCheckpoint;
          cp.ringMat.opacity = isNext ? 0.62 : 0.14;
          cp.ringMat.color.setHex(isNext ? 0xf59e0b : 0x38bdf8);
        });
      }
    }
  }

  private stepReplay(dt: number): void {
    const dur = this.getReplayDuration();
    if (!this.replayPaused) {
      this.replayTimeSec += dt;
      if (this.replayTimeSec > dur) this.replayTimeSec = 0;
    }

    const frame = this.sampleGhostFrame(this.replayFrames, this.replayTimeSec);
    const p = this.getPlayer();
    if (!frame || !p) return;

    p.x = frame.x;
    p.z = frame.z;
    p.yaw = frame.yaw;
    p.steerAngle = frame.steer;
    p.nitroActive = frame.nitro > 0.5;
    this.syncCarVisuals(p, dt, frame.braking ? -0.8 : 0.5, frame.braking > 0.5);

    if (this.replayCamera === 'follow') {
      const hx = Math.sin(frame.yaw);
      const hz = Math.cos(frame.yaw);
      _camDesired.set(frame.x - hx * 8.2, 3.0, frame.z - hz * 8.2);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-7 * dt));
      _lookAtPt.set(frame.x + hx * 5, 1.1, frame.z + hz * 5);
      this.camera.lookAt(_lookAtPt);
    } else if (this.replayCamera === 'orbit') {
      this.orbitAngle += dt * 0.45;
      this.camera.position.set(
        frame.x + Math.cos(this.orbitAngle) * 7.8,
        2.5,
        frame.z + Math.sin(this.orbitAngle) * 7.8
      );
      this.camera.lookAt(frame.x, 0.9, frame.z);
    } else {
      // Trackside dramatic angle ahead of car
      const sp = this.track.samples[this.findClosestSample(frame.x, frame.z, p.sampleIdx)];
      this.camera.position.set(
        sp.position.x + sp.normal.x * 11,
        3.6,
        sp.position.z + sp.normal.z * 11
      );
      this.camera.lookAt(frame.x, 1.0, frame.z);
    }

    this.updateParticlesAndRain(dt, this.camera.position.x, this.camera.position.z, 30, false);
  }

  private getSlipAngle(r: RacerEntity): number {
    if (r.speedMs < 2) return 0;
    const fx = Math.sin(r.yaw);
    const fz = Math.cos(r.yaw);
    const rx = Math.cos(r.yaw);
    const rz = -Math.sin(r.yaw);
    const vFwd = r.vx * fx + r.vz * fz;
    const vLat = r.vx * rx + r.vz * rz;
    return Math.atan2(vLat, Math.abs(vFwd) + 0.1);
  }

  private isThrottleHeld(): boolean {
    return this.touch.throttle || this.keys.has('KeyW') || this.keys.has('ArrowUp');
  }

  private readPlayerInput() {
    const steerLeft = this.touch.left || this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const steerRight = this.touch.right || this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const throttle = this.isThrottleHeld();
    const brake = this.touch.brake || this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const drift =
      this.touch.drift ||
      this.keys.has('Space') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight');
    const nitro =
      this.touch.nitro || this.keys.has('KeyE') || this.keys.has('KeyN') || this.keys.has('KeyX');

    return {
      steer: (steerLeft ? 1 : 0) - (steerRight ? 1 : 0),
      throttle: throttle ? 1 : 0,
      brake: brake ? 1 : 0,
      drift,
      nitro,
    };
  }

  private computePoliceInput(r: RacerEntity) {
    const player = this.getPlayer();
    if (!player) return this.computeAiInput(r, 0.016);

    const dx = player.x - r.x;
    const dz = player.z - r.z;
    const dist = Math.hypot(dx, dz);

    // Lead slightly ahead of player if closing in
    const targetX = dist < 45 ? player.x + player.vx * 0.45 : player.x;
    const targetZ = dist < 45 ? player.z + player.vz * 0.45 : player.z;
    const desiredYaw = Math.atan2(targetX - r.x, targetZ - r.z);
    const diff = wrapAngle(desiredYaw - r.yaw);
    const steer = THREE.MathUtils.clamp(diff * 2.5, -1, 1);

    const catchUpBoost = dist > 55 ? 1.12 : 0.96;
    return {
      steer,
      throttle: THREE.MathUtils.clamp(r.aiSkill * catchUpBoost, 0.4, 1),
      brake: Math.abs(diff) > 1.2 && r.speedMs > 28 ? 0.6 : 0,
      drift: Math.abs(diff) > 0.5 && r.speedMs > 20,
      nitro: dist > 48 && r.nitro > 30 && Math.abs(diff) < 0.25,
    };
  }

  private computeAiInput(r: RacerEntity, dt: number) {
    r.aiLaneTimer -= dt;
    if (r.aiLaneTimer <= 0) {
      r.aiLaneTimer = 2.5 + Math.random() * 3.5;
      r.aiTargetLane = (Math.random() - 0.5) * 11;
    }

    const n = this.track.samples.length;
    const targetSample = this.track.samples[(r.sampleIdx + 7) % n];
    const farSample = this.track.samples[(r.sampleIdx + 16) % n];

    const tx = targetSample.position.x + targetSample.normal.x * r.aiTargetLane;
    const tz = targetSample.position.z + targetSample.normal.z * r.aiTargetLane;
    const angleDiff = wrapAngle(Math.atan2(tx - r.x, tz - r.z) - r.yaw);
    const steer = THREE.MathUtils.clamp(angleDiff * 2.4, -1, 1);

    const curSp = this.track.samples[r.sampleIdx];
    const turnDot = curSp.tangent.x * farSample.tangent.x + curSp.tangent.z * farSample.tangent.z;
    const sharpCorner = turnDot < 0.72;

    const player = this.getPlayer();
    let rubberBand = 1.0;
    if (player && !r.isPlayer && this.racePhase === 'racing') {
      const gap = player.totalProgress - r.totalProgress;
      rubberBand = THREE.MathUtils.clamp(1 + gap * 0.55, 0.86, 1.12);
    }

    let throttle = r.aiSkill * rubberBand;
    let brake = 0;
    if (sharpCorner && r.speedMs > 44) {
      throttle = 0.25;
      brake = 0.55;
    }
    if (r.finished) throttle = 0.4;

    return {
      steer,
      throttle: THREE.MathUtils.clamp(throttle, 0, 1),
      brake,
      drift: sharpCorner && Math.abs(angleDiff) > 0.35,
      nitro: !sharpCorner && r.nitro > 45 && !r.finished && Math.abs(angleDiff) < 0.14,
    };
  }

  private updateRacerPhysics(
    r: RacerEntity,
    dt: number,
    input: { steer: number; throttle: number; brake: number; drift: boolean; nitro: boolean }
  ): void {
    const upgrades = r.isPlayer
      ? this.playerUpgrades
      : { engine: 2, turbo: 2, handling: 2, nitro: 2 };
    const stats = getEffectiveCarStats(r.spec, upgrades);
    const maxSpeedMs = stats.topSpeedKmh / 3.6;
    const accelPower = 13.5 + stats.acceleration * 0.18;
    const handlingFactor = 0.78 + stats.handling * 0.0055;
    const nitroBoostMult = 1.24 + stats.nitroPower * 0.003;

    // Wet road grip penalty in Rain/Storm
    const wetGripScale = THREE.MathUtils.lerp(1.0, 0.74, this.wetness);

    const fx = Math.sin(r.yaw);
    const fz = Math.cos(r.yaw);
    const rx = Math.cos(r.yaw);
    const rz = -Math.sin(r.yaw);

    let vFwd = r.vx * fx + r.vz * fz;
    let vLat = r.vx * rx + r.vz * rz;

    const canNitro = input.nitro && r.nitro > 1 && input.throttle > 0.2 && vFwd > 5;
    r.nitroActive = canNitro;
    if (canNitro) r.nitro = Math.max(0, r.nitro - dt * 26);
    else r.nitro = Math.min(100, r.nitro + dt * 3.8);

    const effectiveMaxSpeed = maxSpeedMs * (canNitro ? nitroBoostMult : 1.0);
    if (input.throttle > 0) {
      const speedRatio = Math.max(0, Math.min(1, vFwd / effectiveMaxSpeed));
      const torqueCurve = 1.0 - 0.62 * speedRatio * speedRatio;
      vFwd += accelPower * input.throttle * torqueCurve * (canNitro ? 1.52 : 1.0) * dt;
    }

    if (input.brake > 0) {
      if (vFwd > 1.2) vFwd -= (34 + stats.handling * 0.15) * wetGripScale * input.brake * dt;
      else {
        vFwd -= 16 * input.brake * dt;
        vFwd = Math.max(vFwd, -18);
      }
    }

    const drag = input.throttle > 0 ? 0.24 : 0.65;
    vFwd -= vFwd * drag * dt;
    if (vFwd > effectiveMaxSpeed) vFwd = THREE.MathUtils.damp(vFwd, effectiveMaxSpeed, 3.2, dt);

    const speedFactor = THREE.MathUtils.clamp(Math.abs(vFwd) / 14, 0, 1);
    const highSpeedTame = 1.0 / (1.0 + Math.abs(vFwd) * 0.012);
    const reverseSign = vFwd >= -0.2 ? 1 : -1;
    const isDriftingNow = input.drift && Math.abs(vFwd) > 15 && Math.abs(input.steer) > 0.1;

    r.steerInputNorm = THREE.MathUtils.damp(r.steerInputNorm, input.steer, 12, dt);
    r.steerAngle = THREE.MathUtils.damp(r.steerAngle, input.steer * 0.56, 12, dt);

    const turnRate =
      input.steer *
      (2.15 * handlingFactor) *
      speedFactor *
      highSpeedTame *
      (isDriftingNow ? 1.4 : 1.0) *
      reverseSign;
    r.yaw = wrapAngle(r.yaw + turnRate * dt);

    const lateralGrip = (isDriftingNow ? 2.05 : 8.4 * handlingFactor) * wetGripScale;
    vLat *= Math.exp(-lateralGrip * dt);
    if (isDriftingNow) vLat -= input.steer * 5.2 * dt;

    const nfx = Math.sin(r.yaw);
    const nfz = Math.cos(r.yaw);
    const nrx = Math.cos(r.yaw);
    const nrz = -Math.sin(r.yaw);

    r.vx = nfx * vFwd + nrx * vLat;
    r.vz = nfz * vFwd + nrz * vLat;

    const dx = r.vx * dt;
    const dz = r.vz * dt;
    r.x += dx;
    r.z += dz;
    r.speedMs = Math.hypot(r.vx, r.vz);

    if (r.isPlayer && this.racePhase === 'racing') {
      this.runDistanceMeters += Math.hypot(dx, dz);
      const kmh = r.speedMs * 3.6;
      if (kmh > this.topSpeedRunKmh) this.topSpeedRunKmh = kmh;
    }

    const normSpeed = THREE.MathUtils.clamp(Math.abs(vFwd) / maxSpeedMs, 0, 1.25);
    if (vFwd < -0.5) {
      r.gear = -1;
      r.rpmNorm = THREE.MathUtils.clamp(Math.abs(vFwd) / 18, 0.18, 0.9);
    } else {
      const scaled = normSpeed * 6;
      r.gear = Math.max(1, Math.min(6, Math.floor(scaled) + 1));
      const inGear = scaled - Math.floor(scaled);
      r.rpmNorm = THREE.MathUtils.clamp(0.2 + inGear * 0.72 + (canNitro ? 0.12 : 0), 0.12, 1.0);
    }

    const absLat = Math.abs(vLat);
    r.drifting = absLat > 4.0 && r.speedMs > 12;
    if (r.drifting && r.isPlayer) {
      r.driftTimer += dt;
      r.driftPoints += Math.round(absLat * r.speedMs * dt * (this.wetness > 0.3 ? 1.8 : 1.45));
      r.driftMultiplier = Math.min(6, 1 + Math.floor(r.driftTimer / 1.35));
      r.nitro = Math.min(100, r.nitro + dt * 11.5);
    } else if (r.isPlayer && r.driftPoints > 0) {
      const banked = r.driftPoints * r.driftMultiplier;
      this.totalDriftScoreRun += banked;
      this.driftBankToast = banked;
      this.driftBankToastTimer = 1.6;
      r.driftPoints = 0;
      r.driftMultiplier = 1;
      r.driftTimer = 0;
    }

    // Smoke / Wet Tire Water Spray / Skidmarks
    const rearZ = -r.spec.length * 0.34;
    const sideX = r.spec.width * 0.4;
    if (r.drifting || (this.wetness > 0.4 && r.speedMs > 22 && Math.random() < 0.45)) {
      for (const side of [-1, 1]) {
        const wx = r.x + nfx * rearZ + nrx * (side * sideX);
        const wz = r.z + nfz * rearZ + nrz * (side * sideX);
        if (this.wetness > 0.4 && r.speedMs > 20) {
          this.spawnPooledSprite(this.sprayPool, wx, 0.34, wz, -r.vx * 0.5, -r.vz * 0.5, 0.55);
        }
        if (r.drifting && Math.random() < 0.55) {
          this.spawnPooledSprite(this.smokePool, wx, 0.32, wz, -r.vx, -r.vz, 0.65);
        }
      }
      if (r.drifting) {
        this.skidAccum += dt;
        if (this.skidAccum >= 0.03) {
          this.skidAccum = 0;
          for (const side of [-1, 1]) {
            const wx = r.x + nfx * rearZ + nrx * (side * sideX);
            const wz = r.z + nfz * rearZ + nrz * (side * sideX);
            this.spawnSkid(wx, wz, r.yaw);
          }
        }
      }
    }

    this.constrainToTrackAndTrackProgress(r);

    const accelG = (input.throttle - input.brake) * (canNitro ? 1.45 : 1.0);
    this.syncCarVisuals(r, dt, accelG, input.brake > 0.1);
  }

  private constrainToTrackAndTrackProgress(r: RacerEntity): void {
    const idx = this.findClosestSample(r.x, r.z, r.sampleIdx);
    const sp = this.track.samples[idx];
    r.sampleIdx = idx;
    r.prevTrackT = r.trackT;
    r.trackT = sp.t;

    const dirDot = Math.sin(r.yaw) * sp.tangent.x + Math.cos(r.yaw) * sp.tangent.z;
    r.wrongWay = r.speedMs > 4 && dirDot < -0.25 && this.activeConfig.mode !== 'pursuit';

    const dx = r.x - sp.position.x;
    const dz = r.z - sp.position.z;
    const lateralDist = dx * sp.normal.x + dz * sp.normal.z;
    const maxLat = this.track.guardrailOffset - r.spec.width * 0.52;

    if (Math.abs(lateralDist) > maxLat) {
      const sign = Math.sign(lateralDist);
      const penetration = Math.abs(lateralDist) - maxLat;
      r.x -= sp.normal.x * sign * penetration;
      r.z -= sp.normal.z * sign * penetration;

      const vn = r.vx * sp.normal.x + r.vz * sp.normal.z;
      if (vn * sign > 0) {
        r.vx -= sp.normal.x * vn * 1.38;
        r.vz -= sp.normal.z * vn * 1.38;
        r.vx *= 0.9;
        r.vz *= 0.9;

        const impact = Math.abs(vn);
        if (impact > 4 && r.isPlayer) {
          this.shakeIntensity = Math.min(1, this.shakeIntensity + impact * 0.045);
          this.audio.playImpact(impact / 24);
          this.spawnSparks(r.x + sp.normal.x * sign * 0.9, 0.55, r.z + sp.normal.z * sign * 0.9, 8);
          if (impact > 18) this.hitstopTimer = 0.045;
        }
      }
    }

    const cpCount = this.track.checkpoints.length;
    if (
      this.activeConfig.mode !== 'freeDrive' &&
      this.activeConfig.mode !== 'pursuit' &&
      this.activeConfig.mode !== 'driftChallenge'
    ) {
      const cp = this.track.checkpoints[r.nextCheckpoint];
      const distToCp = Math.hypot(r.x - cp.position.x, r.z - cp.position.z);
      if (distToCp < this.track.roadHalfWidth + 6.5) {
        if (r.nextCheckpoint === 0) {
          if (r.isPlayer && this.racePhase === 'racing') {
            const lapTime = this.raceTimeMs - this.lapStartTimeMs;
            this.lapStartTimeMs = this.raceTimeMs;
            if (lapTime > 8000) {
              if (this.runBestLapMs === null || lapTime < this.runBestLapMs) {
                this.runBestLapMs = lapTime;
              }
              if (this.existingBestLapMs === null || lapTime < this.existingBestLapMs) {
                this.existingBestLapMs = lapTime;
                this.isNewBestLap = true;
              }
            }
          }

          // Elimination mode knocks out last remaining driver every lap
          if (this.activeConfig.mode === 'elimination' && r.lap > this.eliminationLapTriggered) {
            const activeRacers = this.racers.filter((x) => !x.eliminated);
            if (activeRacers.length > 1) {
              activeRacers.sort((a, b) => a.totalProgress - b.totalProgress);
              const lastRacer = activeRacers[0];
              if (r.isPlayer || r.lap >= this.eliminationLapTriggered + 1) {
                this.eliminationLapTriggered = r.lap;
                lastRacer.eliminated = true;
                this.audio.playElimination();
                this.showBanner(
                  lastRacer.isPlayer ? 'ELIMINATED!' : `${lastRacer.name} ELIMINATED`,
                  2.6
                );
                if (lastRacer.isPlayer) {
                  this.finishRace();
                  return;
                }
              }
            }
          }

          if (r.lap >= this.activeConfig.laps && !r.finished) {
            r.finished = true;
            r.finishTimeMs = this.raceTimeMs;
            if (r.isPlayer) {
              this.finishRace();
            }
          } else {
            r.lap++;
            if (r.isPlayer) {
              this.audio.playLapComplete(false);
              this.checkpointFlash = 0.85;
            }
          }
        } else if (r.isPlayer) {
          this.audio.playCheckpoint();
          this.checkpointFlash = 0.45;
        }
        r.nextCheckpoint = (r.nextCheckpoint + 1) % cpCount;
      }
    }

    const wrappedT = r.nextCheckpoint === 1 && r.trackT > 0.88 ? r.trackT - 1 : r.trackT;
    r.totalProgress = r.lap - 1 + wrappedT;
  }

  private resolveCollisions(): void {
    const minDist = 3.85;
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i];
        const b = this.racers[j];
        if (a.eliminated || b.eliminated) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < minDist) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.52;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          const rvx = b.vx - a.vx;
          const rvz = b.vz - a.vz;
          const sepVel = rvx * nx + rvz * nz;
          if (sepVel < 0) {
            const jImp = -sepVel * 0.72;
            a.vx -= nx * jImp;
            a.vz -= nz * jImp;
            b.vx += nx * jImp;
            b.vz += nz * jImp;
            if ((a.isPlayer || b.isPlayer) && Math.abs(sepVel) > 3.5) {
              this.shakeIntensity = Math.min(1, this.shakeIntensity + Math.abs(sepVel) * 0.04);
              this.audio.playImpact(Math.abs(sepVel) / 20);
              this.spawnSparks((a.x + b.x) * 0.5, 0.7, (a.z + b.z) * 0.5, 10);
              if (Math.abs(sepVel) > 16) this.hitstopTimer = 0.045;
            }
          }
        }
      }
    }

    const p = this.getPlayer();
    if (!p) return;
    for (const tr of this.traffic) {
      if (tr.nearMissCooldown > 0) tr.nearMissCooldown -= 0.016;
      const dx = p.x - tr.x;
      const dz = p.z - tr.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 3.4 && dist > 0.001) {
        const nx = dx / dist;
        const nz = dz / dist;
        const push = 3.4 - dist;
        p.x += nx * push;
        p.z += nz * push;

        const tvx = Math.sin(tr.yaw) * tr.speedMs;
        const tvz = Math.cos(tr.yaw) * tr.speedMs;
        const vn = (p.vx - tvx) * nx + (p.vz - tvz) * nz;
        if (vn < 0) {
          p.vx -= nx * vn * 1.45;
          p.vz -= nz * vn * 1.45;
          p.vx *= 0.8;
          p.vz *= 0.8;
          this.shakeIntensity = Math.min(1, this.shakeIntensity + 0.55);
          this.hitstopTimer = 0.055;
          this.audio.playImpact(0.85);
          this.spawnSparks((p.x + tr.x) * 0.5, 0.75, (p.z + tr.z) * 0.5, 14);
        }
      } else if (dist < 5.6 && p.speedMs > 28 && tr.nearMissCooldown <= 0) {
        tr.nearMissCooldown = 3.0;
        this.nearMissCount++;
        p.nitro = Math.min(100, p.nitro + 10);
        this.nearMissToast = 'Near Miss · +10% Nitro';
        this.nearMissToastTimer = 1.4;
        this.audio.playCheckpoint();
      }
    }
  }

  private updateTraffic(dt: number): void {
    const len = this.track.totalLength;
    for (const tr of this.traffic) {
      tr.t = (tr.t + (tr.direction * tr.speedMs * dt) / len + 1) % 1;
      const sp = this.sampleTrackAtT(tr.t);
      tr.x = sp.position.x + sp.normal.x * tr.laneOffset;
      tr.z = sp.position.z + sp.normal.z * tr.laneOffset;
      tr.yaw = Math.atan2(sp.tangent.x * tr.direction, sp.tangent.z * tr.direction);
      tr.mesh.position.set(tr.x, 0, tr.z);
      tr.mesh.rotation.y = tr.yaw;
    }
  }

  private syncCarVisuals(r: RacerEntity, dt: number, accelG: number, braking: boolean): void {
    r.rig.root.position.set(r.x, 0, r.z);
    r.rig.root.rotation.y = r.yaw;

    const targetPitch = THREE.MathUtils.clamp(-accelG * 0.032, -0.05, 0.05);
    const targetRoll = THREE.MathUtils.clamp(r.steerAngle * Math.min(1, r.speedMs / 25) * 0.075, -0.08, 0.08);
    r.pitchVisual = THREE.MathUtils.damp(r.pitchVisual, targetPitch, 9, dt);
    r.rollVisual = THREE.MathUtils.damp(r.rollVisual, targetRoll, 9, dt);
    r.rig.bodyPivot.rotation.x = r.pitchVisual;
    r.rig.bodyPivot.rotation.z = r.rollVisual;

    // Live animated steering wheel inside cockpit
    r.rig.steeringWheel.rotation.z = -r.steerAngle * 2.2;
    if (r.rig.dashRpmBar) {
      r.rig.dashRpmBar.scale.x = Math.max(0.1, r.rpmNorm);
      (r.rig.dashRpmBar.material as THREE.MeshBasicMaterial).color.setHex(
        r.rpmNorm > 0.85 ? 0xef4444 : 0xf59e0b
      );
    }

    r.wheelSpin += (r.speedMs / 0.35) * dt;
    for (const w of r.rig.wheels) {
      w.spin.rotation.x = r.wheelSpin;
      if (w.isFront) w.pivot.rotation.y = r.steerAngle;
    }

    r.rig.brakeLightMaterial.emissiveIntensity = braking ? 4.2 : 1.3;

    // Automatic dynamic headlight beam cones at dusk/night/fog/rain/tunnel
    const inTun = this.isInTunnel(r.trackT);
    const needBeams =
      this.effectiveTod === 'night' ||
      this.effectiveTod === 'sunset' ||
      this.rainIntensity > 0.25 ||
      inTun;
    for (const beam of r.rig.headlightBeams) {
      beam.visible = needBeams;
    }

    for (const fl of r.rig.flames) {
      fl.visible = r.nitroActive;
      if (r.nitroActive) fl.scale.set(1, 1, (0.85 + Math.random() * 0.45) * 1.48);
    }
  }

  private updateShowcaseCamera(dt: number): void {
    const car = this.racers[0];
    if (!car) return;

    if (this.modeView === 'garage') {
      if (this.garageInteriorView) {
        // Close cockpit inspection right behind driver steering wheel
        _camDesired.set(
          car.x + Math.sin(car.yaw) * 0.1 + Math.cos(car.yaw) * 0.22,
          1.12,
          car.z + Math.cos(car.yaw) * 0.1 - Math.sin(car.yaw) * 0.22
        );
        this.camera.position.lerp(_camDesired, 1 - Math.exp(-6 * dt));
        _lookAtPt.set(
          car.x + Math.sin(car.yaw) * 4.2,
          0.78,
          car.z + Math.cos(car.yaw) * 4.2
        );
        this.camera.lookAt(_lookAtPt);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 62, 5, dt);
        this.camera.updateProjectionMatrix();
        return;
      }
      this.orbitAngle = THREE.MathUtils.damp(this.orbitAngle, 0.65 + this.garageDragYaw, 5, dt);
      const dist = 5.9;
      _camDesired.set(
        car.x + Math.sin(car.yaw + this.orbitAngle) * dist,
        1.95,
        car.z + Math.cos(car.yaw + this.orbitAngle) * dist
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-5 * dt));
      _lookAtPt.set(car.x, 0.82, car.z);
      this.camera.lookAt(_lookAtPt);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 44, 5, dt);
      this.camera.updateProjectionMatrix();
    } else {
      this.orbitAngle += dt * 0.14;
      const angle = 0.72 + Math.sin(this.orbitAngle) * 0.38;
      const dist = 7.4;
      _camDesired.set(
        car.x + Math.sin(car.yaw + angle) * dist,
        2.35,
        car.z + Math.cos(car.yaw + angle) * dist
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-4 * dt));
      _lookAtPt.set(car.x - 1.2, 1.05, car.z + 1.4);
      this.camera.lookAt(_lookAtPt);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateRaceCamera(p: RacerEntity, dt: number): void {
    const mode = this.settings.cameraMode;
    const speedNorm = THREE.MathUtils.clamp(p.speedMs / 85, 0, 1);
    const targetFov =
      (mode === 'hood' ? 68 : mode === 'interior' ? 72 : 58) +
      speedNorm * 14 +
      (p.nitroActive ? 8 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
    this.camera.updateProjectionMatrix();

    const sx = (Math.random() - 0.5) * this.shakeIntensity * 0.45;
    const sy = (Math.random() - 0.5) * this.shakeIntensity * 0.32;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const rx = Math.cos(p.yaw);
    const rz = -Math.sin(p.yaw);

    if (mode === 'interior') {
      this.camera.position.set(p.x + fx * 0.08 + rx * 0.34 + sx * 0.4, 1.03 + sy * 0.3, p.z + fz * 0.08 + rz * 0.34);
      _lookAtPt.set(p.x + fx * 22 + rx * 0.34, 0.92, p.z + fz * 22 + rz * 0.34);
      this.camera.lookAt(_lookAtPt);
      return;
    }

    if (mode === 'hood') {
      this.camera.position.set(p.x + fx * 0.95 + sx, 1.22 + sy, p.z + fz * 0.95);
      _lookAtPt.set(p.x + fx * 26, 1.0, p.z + fz * 26);
      this.camera.lookAt(_lookAtPt);
      return;
    }

    const backDist = mode === 'far' ? 10.2 : 7.5;
    const height = mode === 'far' ? 3.8 : 2.85;
    const vLen = Math.hypot(p.vx, p.vz);
    const followX = vLen > 8 ? THREE.MathUtils.lerp(fx, p.vx / vLen, 0.38) : fx;
    const followZ = vLen > 8 ? THREE.MathUtils.lerp(fz, p.vz / vLen, 0.38) : fz;

    _camDesired.set(
      p.x - followX * backDist,
      height + (p.nitroActive ? -0.2 : 0),
      p.z - followZ * backDist
    );

    const dampK = 1 - Math.exp(-9.5 * dt);
    this.camera.position.lerp(_camDesired, dampK);
    this.camera.position.x += sx;
    this.camera.position.y += sy;

    _camTarget.set(p.x + fx * 9.5, 1.15, p.z + fz * 9.5);
    this.camera.lookAt(_camTarget);
  }

  private buildStandings(): RacerStanding[] {
    const entries: RacerStanding[] = [];
    const leaderProg = Math.max(
      ...this.racers.filter((r) => !r.isPolice).map((r) => r.totalProgress),
      ...Array.from(this.remotePeers.values()).map((p) => p.frame.totalProgress),
      0
    );

    for (const r of this.racers) {
      if (r.isPolice) continue;
      entries.push({
        id: r.id,
        name: r.name,
        carName: r.spec.name,
        color: r.paintHex,
        isPlayer: r.isPlayer,
        position: 1,
        finished: r.finished,
        eliminated: r.eliminated,
        finishTimeMs: r.finishTimeMs,
        lap: Math.min(r.lap, this.activeConfig.laps),
        gapSeconds: Math.max(0, (leaderProg - r.totalProgress) * 42),
      });
    }

    for (const peer of this.remotePeers.values()) {
      const f = peer.frame;
      const spec = CARS.find((c) => c.id === f.carId) ?? CARS[0];
      entries.push({
        id: f.playerId,
        name: f.name,
        carName: spec.name,
        color: f.paintHex,
        isPlayer: false,
        isRemote: true,
        position: 1,
        finished: f.finished,
        finishTimeMs: f.finishTimeMs,
        lap: Math.min(f.lap, this.activeConfig.laps),
        gapSeconds: Math.max(0, (leaderProg - f.totalProgress) * 42),
      });
    }

    entries.sort((a, b) => {
      if (a.eliminated && !b.eliminated) return 1;
      if (!a.eliminated && b.eliminated) return -1;
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return a.gapSeconds - b.gapSeconds;
    });

    return entries.map((e, idx) => ({ ...e, position: idx + 1 }));
  }

  private finishRace(): void {
    this.racePhase = 'finished';
    if (this.pursuitResult !== 'busted') this.audio.playLapComplete(true);
    const standings = this.buildStandings();
    const playerRow = standings.find((s) => s.isPlayer);
    const pos = playerRow?.position ?? standings.length;

    const player = this.getPlayer();
    if (player && player.driftPoints > 0) {
      this.totalDriftScoreRun += player.driftPoints * player.driftMultiplier;
      player.driftPoints = 0;
    }

    let reward = 500;
    if (this.activeConfig.mode === 'pursuit') {
      reward = this.pursuitResult === 'escaped' ? 1800 + this.pursuitHeat * 900 : 250;
    } else if (this.activeConfig.mode === 'driftChallenge') {
      reward = 600 + Math.round(this.totalDriftScoreRun * 0.25);
    } else if (this.activeConfig.mode === 'timeTrial') {
      reward = this.isNewBestLap ? 2200 : 900;
    } else if (this.activeConfig.mode === 'career' || this.activeConfig.mode === 'elimination') {
      reward = pos === 1 ? 1800 : pos === 2 ? 1100 : pos === 3 ? 700 : 350;
      const evtMult = 1 + (parseInt((this.activeConfig.eventId ?? 'evt-01').slice(-2), 10) - 1) * 0.55;
      reward = Math.round(reward * evtMult);
    } else if (this.activeConfig.mode === 'quickRace') {
      const diffMult =
        this.activeConfig.difficulty === 'elite' ? 1.6 : this.activeConfig.difficulty === 'pro' ? 1.25 : 1.0;
      reward = Math.round((pos === 1 ? 1400 : pos === 2 ? 900 : pos === 3 ? 600 : 300) * diffMult);
    }
    reward += Math.min(1500, Math.round(this.totalDriftScoreRun * 0.08));
    this.rewardEarned = reward;

    this.replayFrames = [...this.recordingFrames];

    this.callbacks.onRaceFinished({
      standings,
      rewardEarned: reward,
      bestLapMs: this.runBestLapMs,
      isNewBestLap: this.isNewBestLap,
      driftScore: this.totalDriftScoreRun,
      distanceKm: this.runDistanceMeters / 1000,
      topSpeedKmh: this.topSpeedRunKmh,
      nearMisses: this.nearMissCount,
      weather: this.activeConfig.weather,
      pursuitResult: this.pursuitResult,
      pursuitDurationSec: this.pursuitDurationSec,
      ghostFrames:
        this.isNewBestLap || this.savedGhostFrames.length === 0 ? [...this.recordingFrames] : [],
      replayFrames: [...this.recordingFrames],
    });
  }

  private pushHudSnapshot(): void {
    const p = this.getPlayer();
    if (!p) return;
    const standings = this.buildStandings();
    const myStanding = standings.find((s) => s.isPlayer);

    const minimapPoints: HudSnapshot['minimapPoints'] = [];
    for (const r of this.racers) {
      if (r.eliminated) continue;
      minimapPoints.push({
        x: r.x,
        z: r.z,
        isPlayer: r.isPlayer,
        isTraffic: false,
        isPolice: r.isPolice,
        color: r.isPlayer ? '#f59e0b' : r.isPolice ? '#ef4444' : '#cbd5e1',
      });
    }
    if (this.ghostMesh && this.activeGhostFrames.length > 0) {
      minimapPoints.push({
        x: this.ghostMesh.position.x,
        z: this.ghostMesh.position.z,
        isPlayer: false,
        isTraffic: false,
        isGhost: true,
        color: '#38bdf8',
      });
    }
    for (const peer of this.remotePeers.values()) {
      minimapPoints.push({
        x: peer.x,
        z: peer.z,
        isPlayer: false,
        isTraffic: false,
        isRemote: true,
        color: '#22c55e',
      });
    }
    for (const tr of this.traffic) {
      minimapPoints.push({
        x: tr.x,
        z: tr.z,
        isPlayer: false,
        isTraffic: true,
        color: '#475569',
      });
    }

    this.callbacks.onHudUpdate({
      speedKmh: Math.round(p.speedMs * 3.6),
      rpmNorm: p.rpmNorm,
      gear: p.gear,
      nitroNorm: p.nitro / 100,
      nitroActive: p.nitroActive,
      drifting: p.drifting,
      driftPoints: p.driftPoints,
      driftMultiplier: p.driftMultiplier,
      driftBankToast: this.driftBankToast,
      position: myStanding?.position ?? 1,
      totalRacers: standings.length,
      lap: Math.min(p.lap, this.activeConfig.laps),
      totalLaps: this.activeConfig.laps,
      raceTimeMs: this.raceTimeMs,
      lapTimeMs: Math.max(0, this.raceTimeMs - this.lapStartTimeMs),
      bestLapMs: this.runBestLapMs ?? this.existingBestLapMs,
      countdownValue:
        this.racePhase === 'countdown'
          ? Math.max(1, Math.ceil(this.countdownTimer))
          : this.raceTimeMs < 900 && this.activeConfig.mode !== 'freeDrive' && this.activeConfig.mode !== 'pursuit'
          ? 0
          : -1,
      checkpointFlash: this.checkpointFlash,
      wrongWay: p.wrongWay,
      nearMissCount: this.nearMissCount,
      nearMissToast: this.nearMissToast,
      statusBanner: this.statusBanner,
      progressNorm: p.trackT,
      steerNorm: p.steerInputNorm,
      weather: this.activeConfig.weather,
      rainIntensity: this.rainIntensity,
      inTunnel: this.isInTunnel(p.trackT),
      onBridge: this.isOnBridge(p.trackT),
      cameraMode: this.settings.cameraMode,
      driftTimeLeftSec: this.driftTimeLeftSec,
      eliminationTimerSec: 0,
      pursuitHeat: this.pursuitHeat,
      pursuitBustedNorm: this.pursuitBustedNorm,
      pursuitEscapeNorm: this.pursuitEscapeNorm,
      pursuitActive: this.activeConfig.mode === 'pursuit',
      pursuitResult: this.pursuitResult,
      ghostActive: this.activeGhostFrames.length > 0 && this.activeConfig.mode === 'timeTrial',
      ghostDeltaSec: this.ghostDeltaSec,
      isReplay: this.modeView === 'replay',
      replayPaused: this.replayPaused,
      replayTimeSec: this.replayTimeSec,
      replayDurationSec: this.getReplayDuration(),
      replayCamera: this.replayCamera,
      fps: this.currentFps,
      adaptiveScale: this.adaptiveScale,
      minimapPoints,
      mode: this.activeConfig.mode,
      standings,
      rewardEarned: this.rewardEarned,
      totalDriftScoreRun: this.totalDriftScoreRun,
      topSpeedRunKmh: Math.round(this.topSpeedRunKmh),
      isNewBestLap: this.isNewBestLap,
    });
  }

  public getTrackOutline(): Array<{ x: number; z: number }> {
    const pts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < this.track.samples.length; i += 6) {
      const p = this.track.samples[i].position;
      pts.push({ x: p.x, z: p.z });
    }
    return pts;
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    // FPS & adaptive resolution governor for 4GB RAM Android stability
    this.fpsAccum += rawDt;
    this.fpsSamples++;
    if (this.fpsAccum >= 1.2) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsSamples = 0;
      if (this.settings.adaptiveResolution && !this.isSoftwareGl && this.modeView === 'race') {
        if (this.currentFps < 28 && this.adaptiveScale > 0.72) {
          this.adaptiveScale = Math.max(0.72, this.adaptiveScale - 0.1);
          this.applyGraphicsSettings(this.settings);
        } else if (this.currentFps > 54 && this.adaptiveScale < 1.0) {
          this.adaptiveScale = Math.min(1.0, this.adaptiveScale + 0.05);
          this.applyGraphicsSettings(this.settings);
        }
      }
    }

    this.stepSimulation(dt);
    if (this.useComposer && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if ((this.modeView === 'race' || this.modeView === 'replay') && !this.paused) {
      this.hudThrottleAccum += dt;
      if (this.hudThrottleAccum >= 0.05) {
        this.hudThrottleAccum = 0;
        this.pushHudSnapshot();
      }
    }

    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(this.tick, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      } else {
        this.frameId = window.setTimeout(this.tick, 80);
      }
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.audio.unlock();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    if (this.modeView === 'race' && !this.paused) {
      if (e.code === 'KeyC') this.cycleCameraMode();
      if (e.code === 'KeyR') this.resetPlayerToTrack();
    } else if (this.modeView === 'replay') {
      if (e.code === 'Space') this.toggleReplayPause();
      if (e.code === 'KeyC') this.cycleReplayCamera();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.clearHeldInputs();
  };

  private clearHeldInputs(): void {
    this.keys.clear();
    this.touch.left = false;
    this.touch.right = false;
    this.touch.throttle = false;
    this.touch.brake = false;
    this.touch.drift = false;
    this.touch.nitro = false;
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleResize(): void {
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.resizeObserver.disconnect();

    this.clearRacers();
    this.clearTraffic();
    this.rainLines.geometry.dispose();
    (this.rainLines.material as THREE.Material).dispose();
    this.composer?.dispose();
    this.track.dispose();
    this.textures.dispose();
    this.envMapTex?.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
