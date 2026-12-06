import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import { MapStore } from './maps';
import { lanAddresses } from './net';
import { Room, randomCode } from './rooms';
import type { FighterStatus, HostCommand, InputPacket, Phase, ResultRow } from '../shared/protocol';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROD = process.argv.includes('--prod') || process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 5190;
const STATIC_DIR = path.join(ROOT, PROD ? 'dist' : 'public');
const CHAR_DIR = path.join(STATIC_DIR, 'assets', 'characters');
const maps = new MapStore(path.join(ROOT, 'maps'));

// ---------------------------------------------------------------------
//  Figuren (Ordner unter assets/characters/<id>/)
// ---------------------------------------------------------------------
let figureIds: string[] = [];
async function scanCharacters() {
  const out: unknown[] = [];
  let order: string[] = [];
  try {
    order = JSON.parse(await fsp.readFile(path.join(CHAR_DIR, 'order.json'), 'utf8')).order ?? [];
  } catch {
    /* ohne Reihenfolge alphabetisch */
  }
  const dirs = (await fsp.readdir(CHAR_DIR, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  dirs.sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b);
  });
  for (const id of dirs) {
    try {
      const data = JSON.parse(await fsp.readFile(path.join(CHAR_DIR, id, 'character.json'), 'utf8'));
      const hasSprites = fs.existsSync(path.join(CHAR_DIR, id, 'sprites.png')) && fs.existsSync(path.join(CHAR_DIR, id, 'sprites.json'));
      out.push({ ...data, id, hasSprites });
    } catch (e) {
      console.warn(`[Figuren] ${id}/character.json fehlt oder ist kaputt:`, (e as Error).message);
    }
  }
  figureIds = out.map((c) => (c as { id: string }).id);
  return out;
}

// ---------------------------------------------------------------------
//  HTTP: Vite (dev) bzw. statische Dateien (prod)
// ---------------------------------------------------------------------
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

function rewrite(url: string): string {
  const [p, q] = url.split('?');
  const qs = q ? '?' + q : '';
  if (p === '/' || p === '') return '/display.html' + qs;
  if (p === '/display' || p === '/display/') return '/display.html' + qs;
  if (p === '/play' || p === '/play/' || p === '/p') return '/play.html' + qs;
  return url;
}

async function main() {
  await scanCharacters();
  let viteHandler: ((req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void) | null = null;

  const server = http.createServer(async (req, res) => {
    req.url = rewrite(req.url ?? '/');
    if (req.url.startsWith('/api/characters')) {
      const list = await scanCharacters();
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(list));
      return;
    }
    if (viteHandler) {
      viteHandler(req, res, () => {
        res.statusCode = 404;
        res.end('Nicht gefunden');
      });
      return;
    }
    // Produktion: statische Dateien aus dist/
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(STATIC_DIR, path.normalize(rel).replace(/^([/\\])+/, ''));
    if (!file.startsWith(STATIC_DIR)) {
      res.statusCode = 403;
      res.end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.statusCode = 404;
        res.end('Nicht gefunden');
        return;
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
      res.end(data);
    });
  });

  if (!PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      root: ROOT,
      configFile: path.join(ROOT, 'vite.config.ts'),
      server: { middlewareMode: true, hmr: { server } },
      appType: 'mpa',
    });
    viteHandler = vite.middlewares;
  }

  // -------------------------------------------------------------------
  //  Socket.io
  // -------------------------------------------------------------------
  const io = new Server(server, {
    transports: ['websocket'],
    destroyUpgrade: false, // Vite-HMR teilt sich den Server
    pingInterval: 5000,
    pingTimeout: 8000,
  });

  const rooms = new Map<string, Room>();
  const displaySockets = new Map<string, string>(); // code → socket.id
  const playerSockets = new Map<string, string>(); // playerId → socket.id

  const lan = lanAddresses();
  const lanUrls = lan.map((a) => `http://${a.address}:${PORT}`);

  function broadcast(room: Room) {
    io.to(room.code).emit('room', room.state());
  }

  function getRoom(code: unknown): Room | undefined {
    return typeof code === 'string' ? rooms.get(code.toUpperCase().trim()) : undefined;
  }

  function createRoom(): Room {
    let code = randomCode();
    while (rooms.has(code)) code = randomCode();
    const room: Room = new Room(code, () => broadcast(room), () => figureIds);
    room.lanUrls = lanUrls;
    room.joinUrl = `${lanUrls[0] ?? `http://localhost:${PORT}`}/play?r=${code}`;
    rooms.set(code, room);
    return room;
  }

  function toDisplay(room: Room, event: string, ...args: unknown[]) {
    const sid = displaySockets.get(room.code);
    if (sid) io.to(sid).emit(event, ...args);
  }

  function toPlayer(id: string, event: string, ...args: unknown[]) {
    const sid = playerSockets.get(id);
    if (sid) io.to(sid).emit(event, ...args);
  }

  io.on('connection', (socket: Socket) => {
    let room: Room | undefined;
    let role: 'display' | 'player' | null = null;
    let playerId: string | null = null;

    // ----- Beamer -----
    socket.on('display:hello', (data: { code?: string; lastMap?: unknown; lanIndex?: number }, ack?: (s: unknown) => void) => {
      room = getRoom(data?.code) ?? createRoom();
      if (!getRoom(data?.code) && data?.lastMap) room.setMap(data.lastMap, false);
      const old = displaySockets.get(room.code);
      if (old && old !== socket.id) io.sockets.sockets.get(old)?.disconnect(true);
      role = 'display';
      displaySockets.set(room.code, socket.id);
      socket.join(room.code);
      room.displayConnected = true;
      if (typeof data?.lanIndex === 'number' && lanUrls[data.lanIndex]) {
        room.joinUrl = `${lanUrls[data.lanIndex]}/play?r=${room.code}`;
      }
      // Ein neu verbundener Beamer kann kein laufendes Spiel fortsetzen.
      if (room.phase === 'countdown' || room.phase === 'game') room.phase = 'lobby';
      if (room.phase === 'test') room.phase = 'editor';
      broadcast(room);
      ack?.(room.state());
    });

    socket.on('display:lan', (index: number) => {
      if (role !== 'display' || !room || !lanUrls[index]) return;
      room.joinUrl = `${lanUrls[index]}/play?r=${room.code}`;
      broadcast(room);
    });

    socket.on('display:phase', (data: { phase: Phase; results?: ResultRow[] }) => {
      if (role !== 'display' || !room) return;
      room.displayPhase(data.phase, data.results);
    });

    socket.on('display:status', (list: FighterStatus[]) => {
      if (role !== 'display' || !room) return;
      socket.to(room.code).volatile.emit('status', list);
    });

    socket.on('display:hit', (data: { id: string; dmg: number; strong: boolean }) => {
      if (role !== 'display' || !room) return;
      toPlayer(data.id, 'hit', data);
    });

    socket.on('display:ko', (data: { id: string }) => {
      if (role !== 'display' || !room) return;
      toPlayer(data.id, 'ko', data);
    });

    // ----- Handy -----
    socket.on('join', (data: { code: string; playerId?: string; name: string }, ack?: (r: unknown) => void) => {
      const r = getRoom(data?.code);
      if (!r) return ack?.({ ok: false, error: 'Raum nicht gefunden. Code prüfen!' });
      // Doppeltes Beitreten über dieselbe Verbindung → derselbe Spieler
      const knownId = role === 'player' && room === r && playerId ? playerId : data.playerId;
      const res = r.join(knownId, data.name);
      if (!res.ok) return ack?.(res);
      room = r;
      role = 'player';
      playerId = res.player.id;
      const old = playerSockets.get(playerId);
      if (old && old !== socket.id) io.sockets.sockets.get(old)?.disconnect(true);
      playerSockets.set(playerId, socket.id);
      socket.join(r.code);
      ack?.({ ok: true, playerId, state: r.state() });
    });

    const isHost = () => !!(room && playerId && room.isHost(playerId));

    socket.on('profile', (data) => {
      if (room && playerId) room.profile(playerId, data ?? {});
    });

    socket.on('settings', (data) => {
      if (room && isHost()) room.updateSettings(data ?? {});
    });

    socket.on('i', (p: InputPacket) => {
      if (!room || !playerId || !Array.isArray(p)) return;
      toDisplay(room, 'i', playerId, p);
    });

    socket.on('cmd', (cmd: HostCommand) => {
      if (!room || !isHost() || !cmd) return;
      if (room.command(cmd)) toDisplay(room, 'cmd', cmd);
    });

    socket.on('editor:map', (data: { map: unknown; sel: unknown }) => {
      if (!room || !isHost()) return;
      if (room.setMap(data?.map, false)) toDisplay(room, 'editor:map', { map: room.map, sel: data.sel });
    });

    socket.on('editor:commit', () => {
      // Nach dem Bearbeiten den vollständigen Raumzustand an alle verteilen.
      if (room && isHost()) broadcast(room);
    });

    socket.on('map:list', async (ack?: (r: unknown) => void) => {
      ack?.(await maps.list());
    });

    socket.on('map:save', async (data: { name: string }, ack?: (r: unknown) => void) => {
      if (!room || !isHost()) return ack?.({ ok: false });
      const name = String(data?.name ?? '').trim().slice(0, 40) || room.map.name;
      room.map.name = name;
      const entry = await maps.save(room.map);
      broadcast(room);
      toDisplay(room, 'map:saved', room.map);
      ack?.({ ok: true, entry });
    });

    socket.on('map:load', async (data: { file: string }, ack?: (r: unknown) => void) => {
      if (!room || !isHost()) return ack?.({ ok: false });
      const m = await maps.load(String(data?.file ?? ''));
      if (!m) return ack?.({ ok: false });
      room.setMap(m);
      toDisplay(room, 'editor:map', { map: room.map, sel: null });
      ack?.({ ok: true, map: m });
    });

    socket.on('map:delete', async (data: { file: string }, ack?: (r: unknown) => void) => {
      if (!room || !isHost()) return ack?.({ ok: false });
      ack?.({ ok: await maps.remove(String(data?.file ?? '')) });
    });

    socket.on('ping:rt', (t: number, ack?: (t: number) => void) => ack?.(t));

    socket.on('disconnect', () => {
      if (!room) return;
      if (role === 'display' && displaySockets.get(room.code) === socket.id) {
        displaySockets.delete(room.code);
        room.displayConnected = false;
        broadcast(room);
      }
      if (role === 'player' && playerId && playerSockets.get(playerId) === socket.id) {
        playerSockets.delete(playerId);
        room.disconnect(playerId);
      }
    });
  });

  // Leere Räume ohne Beamer nach einer Stunde aufräumen.
  setInterval(() => {
    for (const [code, r] of rooms) {
      if (!r.displayConnected && !r.players.some((p) => p.connected)) {
        const idle = (r as unknown as { idleSince?: number }).idleSince ?? Date.now();
        (r as unknown as { idleSince?: number }).idleSince = idle;
        if (Date.now() - idle > 3_600_000) {
          r.dispose();
          rooms.delete(code);
        }
      } else (r as unknown as { idleSince?: number }).idleSince = undefined;
    }
  }, 60_000);

  server.on('error', (e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`
  Port ${PORT} ist schon belegt. Anderen Port wählen, z. B.:  $env:PORT=5191; npm run dev
`);
      process.exit(1);
    }
    throw e;
  });

  server.listen(PORT, '0.0.0.0', () => {
    const line = '─'.repeat(52);
    console.log(`\n  ${line}\n  BEAMER BRAWLERS ${PROD ? '(Produktion)' : '(Entwicklung)'}\n  ${line}`);
    console.log(`  Beamer (dieser Laptop):  http://localhost:${PORT}/display`);
    if (lan.length) {
      console.log(`  Handys (gleiches WLAN):  ${lanUrls[0]}/play`);
      if (lan.length > 1) console.log(`  Weitere Adressen:        ${lan.slice(1).map((a) => `${a.address} (${a.iface})`).join(', ')}`);
    } else {
      console.log('  ⚠ Keine Netzwerk-Adresse gefunden – ist der Laptop im WLAN?');
    }
    console.log(`  ${line}\n`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
