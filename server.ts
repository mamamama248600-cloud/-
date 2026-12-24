import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS_PER_ROOM = 4;

interface RoomConfig {
  laps: number;
  timeOfDay: 'sunrise' | 'midday' | 'sunset' | 'night' | 'dynamic';
  weather: 'clear' | 'overcast' | 'rain' | 'storm' | 'fog';
  traffic: boolean;
}

interface PlayerTelemetry {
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

interface RoomPlayer {
  id: string;
  name: string;
  carId: string;
  paintHex: string;
  rimHex: string;
  ready: boolean;
  slotIndex: number;
  telemetry: PlayerTelemetry;
  ws: WebSocket;
  lastSeenMs: number;
}

interface Room {
  code: string;
  hostId: string;
  status: 'lobby' | 'racing' | 'finished';
  config: RoomConfig;
  players: Map<string, RoomPlayer>;
  createdAtMs: number;
  raceStartAtMs: number;
}

const rooms = new Map<string, Room>();

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let attempt = 0; attempt < 20; attempt++) {
    code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `V${Math.floor(100 + Math.random() * 899)}`;
}

function makePlayerId(): string {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function sanitizeText(v: unknown, maxLen: number, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const trimmed = v.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function sanitizeHex(v: unknown, fallback: string): string {
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) return v;
  return fallback;
}

function serializeRoom(room: Room) {
  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    config: room.config,
    raceStartAtMs: room.raceStartAtMs,
    players: Array.from(room.players.values())
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((p) => ({
        id: p.id,
        name: p.name,
        carId: p.carId,
        paintHex: p.paintHex,
        rimHex: p.rimHex,
        ready: p.ready,
        slotIndex: p.slotIndex,
        finished: p.telemetry.finished,
        finishTimeMs: p.telemetry.finishTimeMs,
        lap: p.telemetry.lap,
        totalProgress: p.telemetry.totalProgress,
      })),
  };
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: Room, payload: unknown, exceptPlayerId?: string): void {
  const msg = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (exceptPlayerId && player.id === exceptPlayerId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(msg);
    }
  }
}

function assignSlots(room: Room): void {
  let idx = 0;
  for (const p of room.players.values()) {
    p.slotIndex = idx++;
  }
}

function removePlayerFromRoom(code: string | null, playerId: string | null): void {
  if (!code || !playerId) return;
  const room = rooms.get(code);
  if (!room) return;
  if (!room.players.has(playerId)) return;

  room.players.delete(playerId);
  if (room.players.size === 0) {
    rooms.delete(code);
    return;
  }

  assignSlots(room);
  if (room.hostId === playerId) {
    const nextHost = room.players.values().next().value;
    if (nextHost) room.hostId = nextHost.id;
  }

  broadcastRoom(room, { type: 'room:player_left', playerId });
  broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
}

function getLanAddresses(): string[] {
  const out: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal) {
        out.push(addr.address);
      }
    }
  }
  return out;
}

async function bootstrap() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, protocol: 'websocket-lan' });
  });

  app.get('/api/network-info', (_req, res) => {
    const lanIps = getLanAddresses();
    res.json({
      port: PORT,
      lanUrls: lanIps.map((ip) => `http://${ip}:${PORT}`),
      bluetoothSupported: false,
      bluetoothNote:
        'Browser/WebView runtimes cannot expose raw Bluetooth RFCOMM sockets without a native Android plugin.',
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.status === 'lobby' && r.players.size < MAX_PLAYERS_PER_ROOM)
      .map((r) => {
        const host = r.players.get(r.hostId);
        return {
          code: r.code,
          hostName: host?.name ?? 'Driver',
          playerCount: r.players.size,
          maxPlayers: MAX_PLAYERS_PER_ROOM,
          laps: r.config.laps,
          weather: r.config.weather,
          timeOfDay: r.config.timeOfDay,
        };
      });
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let joinedRoomCode: string | null = null;
    let playerId: string | null = null;

    const defaultTelemetry = (): PlayerTelemetry => ({
      x: 0,
      z: 0,
      yaw: 0,
      speedMs: 0,
      steerAngle: 0,
      braking: false,
      nitro: false,
      lap: 1,
      totalProgress: 0,
      finished: false,
      finishTimeMs: 0,
    });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: msg.ts, serverNow: Date.now() });
        return;
      }

      if (type === 'room:create') {
        if (joinedRoomCode && playerId) removePlayerFromRoom(joinedRoomCode, playerId);

        const code = makeRoomCode();
        const id = makePlayerId();
        const rawCfg = (msg.config ?? {}) as Record<string, unknown>;
        const room: Room = {
          code,
          hostId: id,
          status: 'lobby',
          config: {
            laps: Math.round(clampNum(rawCfg.laps, 1, 5, 2)),
            timeOfDay: (['sunrise', 'midday', 'sunset', 'night', 'dynamic'].includes(
              String(rawCfg.timeOfDay)
            )
              ? String(rawCfg.timeOfDay)
              : 'sunset') as RoomConfig['timeOfDay'],
            weather: (['clear', 'overcast', 'rain', 'storm', 'fog'].includes(
              String(rawCfg.weather)
            )
              ? String(rawCfg.weather)
              : 'clear') as RoomConfig['weather'],
            traffic: Boolean(rawCfg.traffic),
          },
          players: new Map(),
          createdAtMs: Date.now(),
          raceStartAtMs: 0,
        };

        const player: RoomPlayer = {
          id,
          name: sanitizeText(msg.name, 16, 'Host Driver'),
          carId: sanitizeText(msg.carId, 32, 'apex-gtr'),
          paintHex: sanitizeHex(msg.paintHex, '#d93829'),
          rimHex: sanitizeHex(msg.rimHex, '#c9cfd6'),
          ready: true,
          slotIndex: 0,
          telemetry: defaultTelemetry(),
          ws,
          lastSeenMs: Date.now(),
        };

        room.players.set(id, player);
        rooms.set(code, room);
        joinedRoomCode = code;
        playerId = id;

        sendJson(ws, { type: 'room:joined', playerId: id, room: serializeRoom(room) });
        return;
      }

      if (type === 'room:join') {
        const code = sanitizeText(msg.code, 8, '').toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: `Room ${code || '?'} not found.` });
          return;
        }
        if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
          sendJson(ws, { type: 'room:error', message: 'Room is full (4/4 players).' });
          return;
        }
        if (room.status === 'racing') {
          sendJson(ws, { type: 'room:error', message: 'Race already in progress.' });
          return;
        }

        if (joinedRoomCode && playerId) removePlayerFromRoom(joinedRoomCode, playerId);

        const id = makePlayerId();
        const player: RoomPlayer = {
          id,
          name: sanitizeText(msg.name, 16, `Driver ${room.players.size + 1}`),
          carId: sanitizeText(msg.carId, 32, 'apex-gtr'),
          paintHex: sanitizeHex(msg.paintHex, '#1f4e8c'),
          rimHex: sanitizeHex(msg.rimHex, '#c9cfd6'),
          ready: false,
          slotIndex: room.players.size,
          telemetry: defaultTelemetry(),
          ws,
          lastSeenMs: Date.now(),
        };

        room.players.set(id, player);
        assignSlots(room);
        joinedRoomCode = code;
        playerId = id;

        sendJson(ws, { type: 'room:joined', playerId: id, room: serializeRoom(room) });
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) }, id);
        return;
      }

      if (type === 'room:leave') {
        removePlayerFromRoom(joinedRoomCode, playerId);
        joinedRoomCode = null;
        playerId = null;
        sendJson(ws, { type: 'room:left' });
        return;
      }

      if (!joinedRoomCode || !playerId) return;
      const room = rooms.get(joinedRoomCode);
      if (!room) return;
      const sender = room.players.get(playerId);
      if (!sender) return;
      sender.lastSeenMs = Date.now();

      if (type === 'player:update') {
        if (msg.name !== undefined) sender.name = sanitizeText(msg.name, 16, sender.name);
        if (msg.carId !== undefined) sender.carId = sanitizeText(msg.carId, 32, sender.carId);
        if (msg.paintHex !== undefined) sender.paintHex = sanitizeHex(msg.paintHex, sender.paintHex);
        if (msg.rimHex !== undefined) sender.rimHex = sanitizeHex(msg.rimHex, sender.rimHex);
        if (typeof msg.ready === 'boolean') sender.ready = msg.ready;
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:update_config' && room.hostId === sender.id && room.status !== 'racing') {
        const rawCfg = (msg.config ?? {}) as Record<string, unknown>;
        room.config = {
          laps: Math.round(clampNum(rawCfg.laps, 1, 5, room.config.laps)),
          timeOfDay: (['sunrise', 'midday', 'sunset', 'night', 'dynamic'].includes(
            String(rawCfg.timeOfDay)
          )
            ? String(rawCfg.timeOfDay)
            : room.config.timeOfDay) as RoomConfig['timeOfDay'],
          weather: (['clear', 'overcast', 'rain', 'storm', 'fog'].includes(
            String(rawCfg.weather)
          )
            ? String(rawCfg.weather)
            : room.config.weather) as RoomConfig['weather'],
          traffic:
            typeof rawCfg.traffic === 'boolean' ? rawCfg.traffic : room.config.traffic,
        };
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'race:start' && room.hostId === sender.id) {
        if (room.players.size < 2) {
          sendJson(ws, {
            type: 'room:error',
            message: 'Wait for at least 1 other human player to join (no bots substituted).',
          });
          return;
        }
        room.status = 'racing';
        room.raceStartAtMs = Date.now() + 800;
        for (const p of room.players.values()) {
          p.telemetry = defaultTelemetry();
        }
        broadcastRoom(room, { type: 'race:start', room: serializeRoom(room) });
        return;
      }

      if (type === 'race:telemetry' && room.status === 'racing') {
        sender.telemetry = {
          x: clampNum(msg.x, -5000, 5000, sender.telemetry.x),
          z: clampNum(msg.z, -5000, 5000, sender.telemetry.z),
          yaw: clampNum(msg.yaw, -Math.PI * 4, Math.PI * 4, sender.telemetry.yaw),
          speedMs: clampNum(msg.speedMs, -40, 140, 0),
          steerAngle: clampNum(msg.steerAngle, -1, 1, 0),
          braking: Boolean(msg.braking),
          nitro: Boolean(msg.nitro),
          lap: Math.round(clampNum(msg.lap, 1, 20, 1)),
          totalProgress: clampNum(msg.totalProgress, -1, 25, 0),
          finished: Boolean(msg.finished),
          finishTimeMs: clampNum(msg.finishTimeMs, 0, 3600000, 0),
        };

        broadcastRoom(
          room,
          {
            type: 'race:peer_telemetry',
            playerId: sender.id,
            name: sender.name,
            carId: sender.carId,
            paintHex: sender.paintHex,
            rimHex: sender.rimHex,
            ...sender.telemetry,
          },
          sender.id
        );
        return;
      }

      if (type === 'race:finish' && room.status === 'racing') {
        sender.telemetry.finished = true;
        sender.telemetry.finishTimeMs = clampNum(msg.finishTimeMs, 0, 3600000, 0);
        const allDone = Array.from(room.players.values()).every((p) => p.telemetry.finished);
        if (allDone) {
          room.status = 'lobby';
          for (const p of room.players.values()) {
            p.ready = p.id === room.hostId;
          }
        }
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:return_lobby' && room.hostId === sender.id) {
        room.status = 'lobby';
        for (const p of room.players.values()) {
          p.ready = p.id === room.hostId;
          p.telemetry = defaultTelemetry();
        }
        broadcastRoom(room, { type: 'room:state', room: serializeRoom(room) });
      }
    });

    ws.on('close', () => {
      removePlayerFromRoom(joinedRoomCode, playerId);
      joinedRoomCode = null;
      playerId = null;
    });

    ws.on('error', () => {
      removePlayerFromRoom(joinedRoomCode, playerId);
      joinedRoomCode = null;
      playerId = null;
    });
  });

  // Periodic stale-room cleanup
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      for (const [pid, p] of room.players.entries()) {
        if (p.ws.readyState !== WebSocket.OPEN || now - p.lastSeenMs > 45000) {
          removePlayerFromRoom(code, pid);
        }
      }
    }
  }, 15000);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VELOCITY server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start VELOCITY server:', err);
  process.exit(1);
});
