import { TimeOfDay, WeatherType } from './types';

export interface MultiplayerRoomConfig {
  laps: number;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  traffic: boolean;
}

export interface MultiplayerPlayerInfo {
  id: string;
  name: string;
  carId: string;
  paintHex: string;
  rimHex: string;
  ready: boolean;
  slotIndex: number;
  finished: boolean;
  finishTimeMs: number;
  lap: number;
  totalProgress: number;
}

export interface MultiplayerRoomSnapshot {
  code: string;
  hostId: string;
  status: 'lobby' | 'racing' | 'finished';
  config: MultiplayerRoomConfig;
  raceStartAtMs: number;
  players: MultiplayerPlayerInfo[];
}

export interface DiscoveredRoom {
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  laps: number;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
}

export interface RemoteTelemetryFrame {
  playerId: string;
  name: string;
  carId: string;
  paintHex: string;
  rimHex: string;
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
}

export interface NetworkInfo {
  port: number;
  lanUrls: string[];
  bluetoothSupported: boolean;
  bluetoothNote: string;
}

export interface MultiplayerCallbacks {
  onStatusChange?: (status: 'disconnected' | 'connecting' | 'connected') => void;
  onLatency?: (ms: number) => void;
  onRoomUpdate?: (room: MultiplayerRoomSnapshot | null, myPlayerId: string | null) => void;
  onRaceStart?: (room: MultiplayerRoomSnapshot) => void;
  onPeerTelemetry?: (frame: RemoteTelemetryFrame) => void;
  onPeerLeft?: (playerId: string) => void;
  onError?: (message: string) => void;
}

export class LanMultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private pingTimer: number | null = null;
  private room: MultiplayerRoomSnapshot | null = null;
  private myPlayerId: string | null = null;
  private status: 'disconnected' | 'connecting' | 'connected' = 'disconnected';
  private pendingMessages: string[] = [];

  constructor(callbacks: MultiplayerCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: MultiplayerCallbacks): void {
    this.callbacks = callbacks;
  }

  public getRoom(): MultiplayerRoomSnapshot | null {
    return this.room;
  }

  public getPlayerId(): string | null {
    return this.myPlayerId;
  }

  public getStatus(): 'disconnected' | 'connecting' | 'connected' {
    return this.status;
  }

  public async fetchRooms(): Promise<DiscoveredRoom[]> {
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      if (!res.ok) return [];
      const data = (await res.json()) as { rooms?: DiscoveredRoom[] };
      return Array.isArray(data.rooms) ? data.rooms : [];
    } catch {
      return [];
    }
  }

  public async fetchNetworkInfo(): Promise<NetworkInfo | null> {
    try {
      const res = await fetch('/api/network-info', { cache: 'no-store' });
      if (!res.ok) return null;
      return (await res.json()) as NetworkInfo;
    } catch {
      return null;
    }
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.setStatus('connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.setStatus('connected');
      while (this.pendingMessages.length > 0 && ws.readyState === WebSocket.OPEN) {
        const msg = this.pendingMessages.shift();
        if (msg) ws.send(msg);
      }
      this.startHeartbeat();
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = String(msg.type || '');
      if (type === 'pong') {
        const sent = Number(msg.ts);
        if (Number.isFinite(sent)) {
          this.callbacks.onLatency?.(Math.max(1, Math.round(performance.now() - sent)));
        }
        return;
      }
      if (type === 'room:joined') {
        this.myPlayerId = String(msg.playerId || '');
        this.room = msg.room as MultiplayerRoomSnapshot;
        this.callbacks.onRoomUpdate?.(this.room, this.myPlayerId);
        return;
      }
      if (type === 'room:state') {
        this.room = msg.room as MultiplayerRoomSnapshot;
        this.callbacks.onRoomUpdate?.(this.room, this.myPlayerId);
        return;
      }
      if (type === 'room:left') {
        this.room = null;
        this.callbacks.onRoomUpdate?.(null, this.myPlayerId);
        return;
      }
      if (type === 'room:player_left') {
        const pid = String(msg.playerId || '');
        if (pid) this.callbacks.onPeerLeft?.(pid);
        return;
      }
      if (type === 'race:start') {
        this.room = msg.room as MultiplayerRoomSnapshot;
        this.callbacks.onRoomUpdate?.(this.room, this.myPlayerId);
        this.callbacks.onRaceStart?.(this.room);
        return;
      }
      if (type === 'race:peer_telemetry') {
        this.callbacks.onPeerTelemetry?.(msg as unknown as RemoteTelemetryFrame);
        return;
      }
      if (type === 'room:error') {
        this.callbacks.onError?.(String(msg.message || 'Multiplayer error'));
      }
    };

    ws.onclose = () => {
      this.stopHeartbeat();
      this.ws = null;
      this.setStatus('disconnected');
    };

    ws.onerror = () => {
      this.callbacks.onError?.('Unable to reach local WebSocket server.');
    };
  }

  private setStatus(s: 'disconnected' | 'connecting' | 'connected'): void {
    this.status = s;
    this.callbacks.onStatusChange?.(s);
  }

  private send(payload: Record<string, unknown>): void {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    } else {
      if (this.pendingMessages.length < 16) {
        this.pendingMessages.push(raw);
      }
      this.connect();
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping', ts: performance.now() }));
      }
    }, 3000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public createRoom(
    name: string,
    carId: string,
    paintHex: string,
    rimHex: string,
    config: MultiplayerRoomConfig
  ): void {
    this.send({ type: 'room:create', name, carId, paintHex, rimHex, config });
  }

  public joinRoom(
    code: string,
    name: string,
    carId: string,
    paintHex: string,
    rimHex: string
  ): void {
    this.send({ type: 'room:join', code: code.toUpperCase(), name, carId, paintHex, rimHex });
  }

  public leaveRoom(): void {
    this.room = null;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'room:leave' }));
    }
    this.callbacks.onRoomUpdate?.(null, this.myPlayerId);
  }

  public updatePlayer(patch: {
    name?: string;
    carId?: string;
    paintHex?: string;
    rimHex?: string;
    ready?: boolean;
  }): void {
    this.send({ type: 'player:update', ...patch });
  }

  public updateRoomConfig(config: Partial<MultiplayerRoomConfig>): void {
    this.send({ type: 'room:update_config', config });
  }

  public startRace(): void {
    this.send({ type: 'race:start' });
  }

  public sendTelemetry(frame: {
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
  }): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.room?.status === 'racing') {
      this.ws.send(JSON.stringify({ type: 'race:telemetry', ...frame }));
    }
  }

  public sendFinish(finishTimeMs: number): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'race:finish', finishTimeMs }));
    }
  }

  public returnToLobby(): void {
    this.send({ type: 'room:return_lobby' });
  }

  public disconnect(): void {
    this.stopHeartbeat();
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.room = null;
    this.myPlayerId = null;
    this.setStatus('disconnected');
  }
}
