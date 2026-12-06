import { demoMap, emptyMap, MAX_SPAWNS, resolveSpawns, SCALE_STEPS, toSegments, type MapData, type NPoint } from '../shared/map';
import { PLAYER_COLORS, type EditorSelection, type MapListEntry } from '../shared/protocol';
import { icon, type IconName } from '../common/icons';
import { esc } from '../common/net';
import type { App, Screen } from './types';

type Tool = 'draw' | 'select' | 'spawn' | 'type' | 'del';

const DAMP = 0.3; // Relative Bewegung: Linie folgt dem Finger gedämpft
const SNAP_DEG = 6; // fast waagerecht → exakt waagerecht
const PX_W = 1920,
  PX_H = 1080; // Koordinatenanzeige / Schrittweite in Beamer-Pixeln
const HIT_LINE = 18,
  HIT_POINT = 24;

/**
 * Map-Editor auf dem Host-Handy. Jede Änderung geht live an den Beamer.
 * Koordinaten sind normalisiert (0..1), damit Handy und Beamer übereinstimmen.
 */
export function editorScreen(app: App): Screen {
  let map: MapData = structuredClone(app.state!.map);
  let sel: EditorSelection = { line: null, point: null, spawn: null, all: false };
  let tool: Tool = 'select';
  let snap = true;
  let stepIdx = 0;
  const STEPS = [1, 5, 10];
  let zoom = 1,
    panX = 0,
    panY = 0;
  const undo: string[] = [];
  const redo: string[] = [];

  const el = document.createElement('div');
  el.className = 'landscape tx';
  el.innerHTML = `
    <div data-head style="position:absolute;left:calc(8px + env(safe-area-inset-left));right:calc(8px + env(safe-area-inset-right));top:6px;height:44px;display:flex;align-items:center;gap:8px">
      <button class="icon-btn" data-act="back" aria-label="Zurück zum Warteraum">${icon('back', 20, '#F4F1E8')}</button>
      <span class="px" data-name style="font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:40px;max-width:160px"></span>
      <span class="px" style="display:flex;align-items:center;gap:6px;font-size:11px;background:#FF3B3B;color:#000;padding:3px 6px;white-space:nowrap"><span class="blink" style="width:6px;height:6px;background:#000"></span>LIVE</span>
      <span class="grow"></span>
      ${hb('zout', 'minus', 'Verkleinern')}
      <span class="px" data-zoom style="width:48px;text-align:center;font-size:15px">100%</span>
      ${hb('zin', 'plus', 'Vergrößern')}
      <span style="width:4px"></span>
      ${hb('undo', 'undo', 'Rückgängig')}${hb('redo', 'redo', 'Wiederholen')}
      <span style="width:4px"></span>
      ${hb('save', 'save', 'Map speichern')}${hb('load', 'load', 'Map laden')}${hb('opts', 'gear', 'Optionen')}
      <button class="px" data-act="test" style="display:flex;align-items:center;gap:6px;height:38px;padding:0 10px;margin-left:4px;background:#FF3B3B;color:#000;font-size:15px;box-shadow:0 5px 0 0 #8A1020">${icon('play', 14, '#000')}TEST</button>
    </div>
    <div data-tools style="position:absolute;left:calc(12px + env(safe-area-inset-left));top:60px;display:flex;flex-direction:column;gap:8px"></div>
    <div data-wrap style="position:absolute;left:calc(84px + env(safe-area-inset-left));top:58px;bottom:24px;touch-action:none">
      <canvas data-cv style="width:100%;height:100%;display:block;touch-action:none"></canvas>
    </div>
    <div class="px" data-info style="position:absolute;left:calc(84px + env(safe-area-inset-left));bottom:4px;display:flex;justify-content:space-between;font-size:12px;color:#A0A0C0">
      <span data-selinfo style="color:#FF3DA5"></span><span>16:9 · 1920 × 1080</span>
    </div>
    <div data-panel style="position:absolute;right:calc(8px + env(safe-area-inset-right));top:58px;bottom:8px;width:200px;background:#171725;padding:10px;display:flex;flex-direction:column;align-items:center;gap:8px">
      <div class="label" style="align-self:stretch;font-size:12px;letter-spacing:1px">FEINJUSTIERUNG</div>
      <div class="px" style="align-self:stretch;display:flex;justify-content:space-between;font-size:13px;gap:6px"><span data-seltitle style="color:#FF3DA5">NICHTS GEWÄHLT</span><span data-coords></span></div>
      <div style="display:grid;grid-template-columns:repeat(3,52px);gap:6px;margin-top:2px">
        <span></span>${dp('0,-1', 'up', 'Nach oben')}<span></span>
        ${dp('-1,0', 'left', 'Nach links')}<button class="dpad pink" data-step aria-label="Schrittweite wechseln">1 PX</button>${dp('1,0', 'right', 'Nach rechts')}
        <span></span>${dp('0,1', 'down', 'Nach unten')}<span></span>
      </div>
      <div style="font-size:11px;color:#A0A0C0;text-align:center;line-height:1.3">Mitte tippen: Schritt 1 / 5 / 10 px.<br>Gedrückt halten wiederholt.</div>
      <span class="grow"></span>
      <div data-hint style="font-size:11px;color:#A0A0C0;text-align:center;line-height:1.3"></div>
    </div>
    <div data-dialog></div>`;

  function hb(act: string, ic: IconName, label: string) {
    return `<button class="dpad" data-act="${act}" aria-label="${label}" style="width:40px;height:38px">${icon(ic, 16, '#F4F1E8')}</button>`;
  }
  function dp(dir: string, ic: IconName, label: string) {
    return `<button class="dpad" data-dir="${dir}" aria-label="${label}">${icon(ic, 18, '#F4F1E8')}</button>`;
  }

  const $ = <T extends HTMLElement>(s: string) => el.querySelector(s) as T;
  const cv = $<HTMLCanvasElement>('[data-cv]');
  const wrap = $('[data-wrap]');
  const ctx = cv.getContext('2d')!;
  const toolsEl = $('[data-tools]');
  const dialog = $('[data-dialog]');

  const TOOLS: [Tool, IconName, string][] = [
    ['draw', 'pencil', 'Zeichnen'],
    ['select', 'cursor', 'Auswahl'],
    ['spawn', 'flag', 'Spawn'],
    ['type', 'platformType', 'Typ'],
    ['del', 'trash', 'Löschen'],
  ];
  function renderTools() {
    toolsEl.innerHTML = TOOLS.map(
      ([t, ic, label]) =>
        `<button class="tool ${t === tool ? 'on' : ''}" data-tool="${t}" aria-label="${label}">${icon(ic, 16, t === tool ? '#0B0B12' : '#F4F1E8')}<span>${label}</span></button>`,
    ).join('');
    const hints: Record<Tool, string> = {
      draw: 'Finger ziehen = gerade Linie.' + (snap ? ' Fast waagerecht rastet ein.' : ''),
      select: 'Linie antippen, dann irgendwo ziehen: bewegt sich gedämpft (0,3×). Endpunkt antippen = nur dieser Punkt.',
      spawn: `Tippen setzt Spawnpunkt (max. ${MAX_SPAWNS}). Ohne Punkte: automatisch.`,
      type: 'Linie antippen: durchlässig ↔ fest.',
      del: 'Linie oder Spawn antippen = löschen.',
    };
    $('[data-hint]').textContent = hints[tool];
  }

  function layout() {
    const panelW = window.innerWidth < 700 ? 180 : 200;
    $('[data-panel]').style.width = panelW + 'px';
    wrap.style.right = `calc(${panelW + 16}px + env(safe-area-inset-right))`;
    $('[data-info]').style.right = wrap.style.right;
    const dpr = window.devicePixelRatio || 1;
    const r = wrap.getBoundingClientRect();
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    draw();
  }

  // ---------- Ansicht ----------
  function view() {
    const r = wrap.getBoundingClientRect();
    const W = Math.min(r.width, (r.height * 16) / 9);
    const H = (W * 9) / 16;
    return { cw: r.width, ch: r.height, W, H, ox: (r.width - W) / 2 + panX, oy: (r.height - H) / 2 + panY, left: r.left, top: r.top };
  }
  function toScreen(p: NPoint) {
    const v = view();
    return { x: v.ox + p.x * v.W * zoom, y: v.oy + p.y * v.H * zoom };
  }
  function toNorm(sx: number, sy: number): NPoint {
    const v = view();
    return { x: (sx - v.ox) / (v.W * zoom), y: (sy - v.oy) / (v.H * zoom) };
  }
  function setZoom(z: number, px?: number, py?: number) {
    const v = view();
    const cx = px ?? v.cw / 2,
      cy = py ?? v.ch / 2;
    const n = toNorm(cx, cy);
    zoom = Math.max(0.5, Math.min(6, z));
    const v2 = view();
    panX += cx - (v2.ox + n.x * v2.W * zoom);
    panY += cy - (v2.oy + n.y * v2.H * zoom);
    if (zoom <= 1.001) {
      panX = 0;
      panY = 0;
    }
    $('[data-zoom]').textContent = Math.round(zoom * 100) + '%';
    draw();
  }

  // ---------- Zeichnen ----------
  let preview: { a: NPoint; b: NPoint } | null = null;
  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const v = view();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#15151F';
    ctx.fillRect(0, 0, v.cw, v.ch);
    const W = v.W * zoom,
      H = v.H * zoom;
    ctx.fillStyle = '#000';
    ctx.fillRect(v.ox, v.oy, W, H);
    // Gitter (1/16)
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let i = 1; i < 16; i++) ctx.fillRect(v.ox + (W * i) / 16, v.oy, 1, H);
    for (let i = 1; i < 9; i++) ctx.fillRect(v.ox, v.oy + (H * i) / 9, W, 1);
    ctx.strokeStyle = '#3A3A55';
    ctx.lineWidth = 2;
    ctx.strokeRect(v.ox - 1, v.oy - 1, W + 2, H + 2);

    // Kästen (nur Anzeige – bearbeitet wird am Laptop in der Regie)
    for (const b of map.boxes ?? []) {
      const a = toScreen({ x: b.x, y: b.y }),
        e = toScreen({ x: b.x + b.w, y: b.y + b.h });
      ctx.fillStyle = b.virtual ? 'rgba(111,242,255,0.14)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(a.x, a.y, e.x - a.x, e.y - a.y);
      ctx.strokeStyle = b.virtual ? '#6FF2FF' : '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.setLineDash(b.top === 'solid' ? [] : [8, 5]);
      ctx.strokeRect(a.x, a.y, e.x - a.x, e.y - a.y);
      ctx.setLineDash([]);
    }
    const segs = toSegments(map);
    map.lines.forEach((l) => {
      const a = toScreen(l.a),
        b = toScreen(l.b);
      const isSel = sel.all || sel.line === l.id;
      const wall = segs.find((s) => s.id === l.id)?.kind === 'wall';
      ctx.strokeStyle = isSel ? '#FF3DA5' : '#FFFFFF';
      ctx.lineWidth = isSel ? 5 : 4;
      ctx.setLineDash(l.type === 'solid' || wall ? [] : [9, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const [k, p] of [
        ['a', a],
        ['b', b],
      ] as const) {
        const big = isSel && sel.point === k;
        const s = big ? 14 : 10;
        ctx.fillStyle = '#000';
        ctx.fillRect(p.x - s / 2 - 2, p.y - s / 2 - 2, s + 4, s + 4);
        ctx.fillStyle = isSel && !big ? '#FF3DA5' : '#FFFFFF';
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    });
    if (preview) {
      const a = toScreen(preview.a),
        b = toScreen(preview.b);
      ctx.strokeStyle = '#FFE14D';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Spawns
    const auto = !map.spawns.length;
    const pts = auto ? resolveSpawns(map).map((p) => ({ x: p.x / 480, y: p.y / 270 })) : map.spawns;
    pts.forEach((p, i) => {
      const s = toScreen(p);
      ctx.globalAlpha = auto ? 0.4 : 1;
      if (sel.spawn === i && !auto) {
        ctx.fillStyle = '#FF3DA5';
        ctx.fillRect(s.x - 13, s.y - 31, 26, 28);
      }
      ctx.fillStyle = PLAYER_COLORS[i % 4].main;
      ctx.fillRect(s.x - 10, s.y - 28, 20, 20);
      ctx.beginPath();
      ctx.moveTo(s.x - 5, s.y - 8);
      ctx.lineTo(s.x + 5, s.y - 8);
      ctx.lineTo(s.x, s.y - 2);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.font = "700 11px 'Pixelify Sans', monospace";
      ctx.textAlign = 'center';
      ctx.fillText('P' + (i + 1), s.x, s.y - 14);
      ctx.globalAlpha = 1;
    });
    updateInfo();
  }

  function lineIndex(id: string | null) {
    return map.lines.findIndex((l) => l.id === id);
  }

  function updateInfo() {
    $('[data-name]').textContent = 'MAP: ' + map.name.toUpperCase();
    const title = $('[data-seltitle]');
    const coords = $('[data-coords]');
    const info = $('[data-selinfo]');
    const segs = toSegments(map);
    if (sel.all) {
      title.textContent = 'GANZE MAP';
      coords.textContent = '';
      info.textContent = `ALLE ${map.lines.length} LINIEN + SPAWNS`;
    } else if (sel.line) {
      const i = lineIndex(sel.line);
      const l = map.lines[i];
      if (!l) {
        sel.line = null;
        return updateInfo();
      }
      const wall = segs.find((s) => s.id === l.id)?.kind === 'wall';
      const p = sel.point ? l[sel.point] : { x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 };
      title.textContent = sel.point ? `ENDPUNKT ${sel.point.toUpperCase()}` : `LINIE ${i + 1}`;
      coords.textContent = `X ${Math.round(p.x * PX_W)} · Y ${Math.round(p.y * PX_H)}`;
      const len = Math.round(Math.hypot((l.b.x - l.a.x) * PX_W, (l.b.y - l.a.y) * PX_H));
      info.textContent = `LINIE ${i + 1} · ${wall ? 'WAND' : l.type === 'solid' ? 'FEST' : 'DURCHLÄSSIG'} · ${len} PX`;
    } else if (sel.spawn !== null && map.spawns[sel.spawn]) {
      const p = map.spawns[sel.spawn];
      title.textContent = `SPAWN P${sel.spawn + 1}`;
      coords.textContent = `X ${Math.round(p.x * PX_W)} · Y ${Math.round(p.y * PX_H)}`;
      info.textContent = `SPAWN P${sel.spawn + 1}`;
    } else {
      title.textContent = 'NICHTS GEWÄHLT';
      coords.textContent = '';
      info.textContent = `${map.lines.length} LINIEN · ${map.spawns.length ? map.spawns.length + ' SPAWNS' : 'SPAWNS AUTOMATISCH'}`;
    }
    ($('[data-act="undo"]') as HTMLButtonElement).style.opacity = undo.length ? '1' : '.4';
    ($('[data-act="redo"]') as HTMLButtonElement).style.opacity = redo.length ? '1' : '.4';
  }

  // ---------- Live an den Beamer ----------
  let liveQueued = false;
  function live() {
    draw();
    if (liveQueued) return;
    liveQueued = true;
    requestAnimationFrame(() => {
      liveQueued = false;
      app.socket.emit('editor:map', { map, sel });
    });
  }
  let commitTimer = 0;
  function commit() {
    clearTimeout(commitTimer);
    commitTimer = window.setTimeout(() => app.socket.emit('editor:commit'), 300);
  }
  function snapshot() {
    undo.push(JSON.stringify(map));
    if (undo.length > 100) undo.shift();
    redo.length = 0;
  }

  // ---------- Treffer-Tests ----------
  function hitPoint(sx: number, sy: number): { line: string; point: 'a' | 'b' } | null {
    let best: { line: string; point: 'a' | 'b'; d: number } | null = null;
    // Zuerst Endpunkte der gewählten Linie, dann alle
    const order = [...map.lines].sort((x, y) => (x.id === sel.line ? -1 : y.id === sel.line ? 1 : 0));
    for (const l of order) {
      for (const k of ['a', 'b'] as const) {
        const p = toScreen(l[k]);
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d < HIT_POINT && (!best || d < best.d - (l.id === sel.line ? 6 : 0))) best = { line: l.id, point: k, d };
      }
      if (best && l.id === sel.line) break;
    }
    return best;
  }
  function hitLine(sx: number, sy: number): string | null {
    let best: { id: string; d: number } | null = null;
    for (const l of map.lines) {
      const a = toScreen(l.a),
        b = toScreen(l.b);
      const d = distToSeg(sx, sy, a.x, a.y, b.x, b.y);
      if (d < HIT_LINE && (!best || d < best.d)) best = { id: l.id, d };
    }
    return best?.id ?? null;
  }
  function hitSpawn(sx: number, sy: number): number | null {
    for (let i = map.spawns.length - 1; i >= 0; i--) {
      const s = toScreen(map.spawns[i]);
      if (sx > s.x - 14 && sx < s.x + 14 && sy > s.y - 32 && sy < s.y + 4) return i;
    }
    return null;
  }

  // ---------- Bewegen ----------
  function moveSelection(dx: number, dy: number) {
    const mv = (p: NPoint) => {
      p.x = clamp01(p.x + dx);
      p.y = clamp01(p.y + dy);
    };
    if (sel.all) {
      map.lines.forEach((l) => (mv(l.a), mv(l.b)));
      map.spawns.forEach(mv);
    } else if (sel.line) {
      const l = map.lines.find((q) => q.id === sel.line);
      if (!l) return;
      if (sel.point) mv(l[sel.point]);
      else {
        // ganze Linie bleibt in einem Stück am Rand
        const ddx = Math.max(-Math.min(l.a.x, l.b.x), Math.min(1 - Math.max(l.a.x, l.b.x), dx));
        const ddy = Math.max(-Math.min(l.a.y, l.b.y), Math.min(1 - Math.max(l.a.y, l.b.y), dy));
        l.a.x += ddx;
        l.b.x += ddx;
        l.a.y += ddy;
        l.b.y += ddy;
      }
    } else if (sel.spawn !== null && map.spawns[sel.spawn]) mv(map.spawns[sel.spawn]);
  }
  const hasSel = () => sel.all || !!sel.line || (sel.spawn !== null && !!map.spawns[sel.spawn]);

  // ---------- Touch auf der Arbeitsfläche ----------
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture: { kind: 'draw' | 'move' | 'pinch' | 'pan' | 'tap'; sx: number; sy: number; lx: number; ly: number; moved: boolean; snap?: boolean; dist?: number; z0?: number; mid?: { x: number; y: number } } | null = null;

  function local(e: PointerEvent) {
    const r = wrap.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      // Pinch-Zoom / Verschieben
      const [a, b] = [...pointers.values()];
      if (gesture?.kind === 'draw') preview = null;
      gesture = { kind: 'pinch', sx: 0, sy: 0, lx: 0, ly: 0, moved: true, dist: Math.hypot(a.x - b.x, a.y - b.y), z0: zoom, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      draw();
      return;
    }
    if (pointers.size > 2) return;
    const g = { sx: p.x, sy: p.y, lx: p.x, ly: p.y, moved: false };
    if (tool === 'draw') {
      const n = clampN(toNorm(p.x, p.y));
      preview = { a: n, b: { ...n } };
      gesture = { kind: 'draw', ...g };
    } else if (tool === 'select') {
      const hp = hitPoint(p.x, p.y);
      const hl = hp ? null : hitLine(p.x, p.y);
      const hs = hp || hl ? null : hitSpawn(p.x, p.y);
      if (hp) sel ={ line: hp.line, point: hp.point, spawn: null, all: false };
      else if (hl) sel = { line: hl, point: null, spawn: null, all: false };
      else if (hs !== null) sel = { line: null, point: null, spawn: hs, all: false };
      gesture = { kind: hasSel() ? 'move' : zoom > 1 ? 'pan' : 'tap', ...g, snap: !hp && !hl && hs === null };
      live();
    } else if (tool === 'spawn') {
      const hs = hitSpawn(p.x, p.y);
      if (hs !== null) {
        sel = { line: null, point: null, spawn: hs, all: false };
        gesture = { kind: 'move', ...g };
      } else {
        snapshot();
        const n = clampN(toNorm(p.x, p.y));
        if (map.spawns.length >= MAX_SPAWNS) {
          // nächsten ersetzen
          let bi = 0,
            bd = Infinity;
          map.spawns.forEach((s, i) => {
            const d = Math.hypot(s.x - n.x, s.y - n.y);
            if (d < bd) {
              bd = d;
              bi = i;
            }
          });
          map.spawns[bi] = n;
          sel = { line: null, point: null, spawn: bi, all: false };
        } else {
          map.spawns.push(n);
          sel = { line: null, point: null, spawn: map.spawns.length - 1, all: false };
        }
        gesture = { kind: 'move', ...g, moved: true };
        live();
        commit();
      }
    } else {
      gesture = { kind: 'tap', ...g };
    }
  });

  cv.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !gesture) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (gesture.kind === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      setZoom((gesture.z0! * d) / gesture.dist!, mid.x, mid.y);
      panX += mid.x - gesture.mid!.x;
      panY += mid.y - gesture.mid!.y;
      gesture.mid = mid;
      draw();
      return;
    }
    const dx = p.x - gesture.lx,
      dy = p.y - gesture.ly;
    if (Math.hypot(p.x - gesture.sx, p.y - gesture.sy) > 6) gesture.moved = true;
    gesture.lx = p.x;
    gesture.ly = p.y;
    if (gesture.kind === 'draw' && preview) {
      let b = clampN(toNorm(p.x, p.y));
      if (snap) {
        const ang = Math.abs((Math.atan2((b.y - preview.a.y) * 9, (b.x - preview.a.x) * 16) * 180) / Math.PI);
        if (ang < SNAP_DEG || ang > 180 - SNAP_DEG) b = { x: b.x, y: preview.a.y };
      }
      preview.b = b;
      draw();
    } else if (gesture.kind === 'move' && gesture.moved) {
      if (!(gesture as { snapped?: boolean }).snapped) {
        snapshot();
        (gesture as { snapped?: boolean }).snapped = true;
      }
      const v = view();
      moveSelection((dx * DAMP) / (v.W * zoom), (dy * DAMP) / (v.H * zoom));
      live();
    } else if (gesture.kind === 'pan' && gesture.moved) {
      panX += dx;
      panY += dy;
      draw();
    }
  });

  const endPointer = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!gesture) return;
    if (gesture.kind === 'pinch') {
      if (pointers.size === 0) gesture = null;
      return;
    }
    const p = local(e);
    if (gesture.kind === 'draw' && preview) {
      const len = Math.hypot((preview.b.x - preview.a.x) * PX_W, (preview.b.y - preview.a.y) * PX_H);
      if (len >= 16) {
        snapshot();
        const id = 'l' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
        map.lines.push({ id, a: preview.a, b: preview.b, type: 'pass' });
        sel = { line: id, point: null, spawn: null, all: false };
        commit();
      }
      preview = null;
      live();
    } else if (gesture.kind === 'tap' || (gesture.kind === 'move' && !gesture.moved)) {
      if (tool === 'select' && gesture.snap && !gesture.moved) {
        // Tipp ins Leere = Auswahl aufheben
        sel = { line: null, point: null, spawn: null, all: false };
        live();
      } else if (tool === 'type') {
        const hl = hitLine(p.x, p.y);
        if (hl) {
          snapshot();
          const l = map.lines.find((q) => q.id === hl)!;
          l.type = l.type === 'pass' ? 'solid' : 'pass';
          sel = { line: hl, point: null, spawn: null, all: false };
          live();
          commit();
        }
      } else if (tool === 'del') {
        const hs = hitSpawn(p.x, p.y);
        const hl = hs === null ? hitLine(p.x, p.y) : null;
        if (hs !== null || hl) {
          snapshot();
          if (hs !== null) map.spawns.splice(hs, 1);
          else map.lines = map.lines.filter((l) => l.id !== hl);
          sel = { line: null, point: null, spawn: null, all: false };
          live();
          commit();
        }
      }
    } else if (gesture.kind === 'move') commit();
    gesture = null;
  };
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', endPointer);

  // ---------- Feinjustierung (Pfeiltasten mit Wiederholung) ----------
  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-dir]')) {
    const [dx, dy] = b.dataset.dir!.split(',').map(Number);
    let t1 = 0,
      t2 = 0;
    const step = () => {
      const s = STEPS[stepIdx];
      moveSelection((dx * s) / PX_W, (dy * s) / PX_H);
      live();
    };
    const stop = () => {
      clearTimeout(t1);
      clearInterval(t2);
      b.classList.remove('down');
      commit();
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!hasSel()) return app.toast('Erst eine Linie oder einen Punkt auswählen');
      b.setPointerCapture(e.pointerId);
      b.classList.add('down');
      snapshot();
      step();
      t1 = window.setTimeout(() => (t2 = window.setInterval(step, 55)), 350);
    });
    b.addEventListener('pointerup', stop);
    b.addEventListener('pointercancel', stop);
    b.addEventListener('lostpointercapture', stop);
  }
  $('[data-step]').addEventListener('click', () => {
    stepIdx = (stepIdx + 1) % STEPS.length;
    $('[data-step]').textContent = STEPS[stepIdx] + ' PX';
  });

  // ---------- Werkzeuge & Kopfzeile ----------
  toolsEl.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest('[data-tool]') as HTMLElement | null;
    if (!t) return;
    tool = t.dataset.tool as Tool;
    if (tool !== 'select' && tool !== 'spawn') sel.all = false;
    renderTools();
    live();
  });

  el.querySelector('[data-head]')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!b) return;
    switch (b.dataset.act) {
      case 'back':
        app.socket.emit('editor:commit');
        app.socket.emit('cmd', { type: 'editor', open: false });
        break;
      case 'zin':
        setZoom(zoom * 1.25);
        break;
      case 'zout':
        setZoom(zoom / 1.25);
        break;
      case 'undo':
        if (undo.length) {
          redo.push(JSON.stringify(map));
          map = JSON.parse(undo.pop()!);
          live();
          commit();
        }
        break;
      case 'redo':
        if (redo.length) {
          undo.push(JSON.stringify(map));
          map = JSON.parse(redo.pop()!);
          live();
          commit();
        }
        break;
      case 'save':
        saveDialog();
        break;
      case 'load':
        loadDialog();
        break;
      case 'opts':
        optionsDialog();
        break;
      case 'test':
        app.socket.emit('editor:map', { map, sel });
        app.socket.emit('cmd', { type: 'test' });
        break;
    }
  });

  // ---------- Dialoge ----------
  function closeDialog() {
    dialog.innerHTML = '';
  }
  function openDialog(html: string) {
    dialog.innerHTML = `<div class="dialog-back"><div class="dialog">${html}</div></div>`;
    dialog.querySelector('.dialog-back')!.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeDialog();
    });
    dialog.querySelector('[data-close]')?.addEventListener('click', closeDialog);
  }

  function saveDialog() {
    openDialog(`<div class="px" style="font-size:22px">MAP SPEICHERN</div>
      <input class="text-in" data-n maxlength="40" value="${esc(map.name)}" aria-label="Map-Name">
      <p class="hint">Gespeichert wird auf dem Laptop (Ordner maps/) und im Beamer-Browser. Gleicher Name = überschreiben.</p>
      <div style="display:flex;gap:10px"><button class="btn-sec grow" data-close>ABBRECHEN</button><button class="btn-sec grow" data-ok style="background:#FF3B3B;color:#000">SPEICHERN</button></div>`);
    const inp = dialog.querySelector<HTMLInputElement>('[data-n]')!;
    dialog.querySelector('[data-ok]')!.addEventListener('click', () => {
      const name = inp.value.trim() || map.name;
      map.name = name;
      app.socket.emit('editor:map', { map, sel });
      app.socket.emit('map:save', { name }, (r: { ok: boolean }) => {
        app.toast(r.ok ? `„${name}“ gespeichert` : 'Speichern fehlgeschlagen');
        closeDialog();
        draw();
      });
    });
  }

  function loadDialog() {
    openDialog(`<div class="px" style="font-size:22px">MAP LADEN</div><div data-list class="tx" style="color:#A0A0C0">Lade …</div>
      <button class="btn-sec" data-demo>BEISPIEL-MAP</button><button class="btn-sec" data-close>SCHLIESSEN</button>`);
    dialog.querySelector('[data-demo]')!.addEventListener('click', () => {
      snapshot();
      map = demoMap();
      sel = { line: null, point: null, spawn: null, all: false };
      live();
      commit();
      closeDialog();
    });
    app.socket.emit('map:list', (list: MapListEntry[]) => {
      const box = dialog.querySelector('[data-list]');
      if (!box) return;
      if (!list.length) {
        box.innerHTML = 'Noch keine gespeicherten Maps.';
        return;
      }
      box.innerHTML = list
        .map(
          (m) => `<div class="map-item" style="margin-bottom:8px"><button class="n" data-file="${esc(m.file)}">${esc(m.name)}<br><span class="tx" style="font-size:12px;color:#A0A0C0">${m.lines} Linien · ${new Date(m.updated).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</span></button>
            <button class="icon-btn" data-delf="${esc(m.file)}" aria-label="Löschen">${icon('trash', 18, '#FF5A3D')}</button></div>`,
        )
        .join('');
      box.querySelectorAll<HTMLElement>('[data-file]').forEach((b) =>
        b.addEventListener('click', () =>
          app.socket.emit('map:load', { file: b.dataset.file }, (r: { ok: boolean; map?: MapData }) => {
            if (!r.ok || !r.map) return app.toast('Laden fehlgeschlagen');
            snapshot();
            map = r.map;
            sel = { line: null, point: null, spawn: null, all: false };
            live();
            closeDialog();
            app.toast(`„${map.name}“ geladen`);
          }),
        ),
      );
      box.querySelectorAll<HTMLElement>('[data-delf]').forEach((b) =>
        b.addEventListener('click', () => {
          if (b.dataset.confirm !== '1') {
            b.dataset.confirm = '1';
            b.innerHTML = '<span class="px" style="font-size:11px;color:#FF5A3D">SICHER?</span>';
            return;
          }
          app.socket.emit('map:delete', { file: b.dataset.delf }, () => loadDialog());
        }),
      );
    });
  }

  function optionsDialog() {
    const s = app.state!.settings;
    const scaleIdx = Math.max(0, SCALE_STEPS.indexOf(map.scale));
    openDialog(`<div class="px" style="font-size:22px">OPTIONEN</div>
      <div class="opt-row"><span class="name">MAP-NAME</span><input class="text-in" data-n maxlength="40" value="${esc(map.name)}" style="width:170px;height:44px;font-size:16px" aria-label="Map-Name"></div>
      <div class="opt-row"><span class="name">WAAGERECHT EINRASTEN</span><button class="toggle ${snap ? 'on' : ''}" data-o="snap">${snap ? 'AN' : 'AUS'}</button></div>
      <div class="opt-row"><span class="name">RAHMEN + GITTER AM BEAMER</span><button class="toggle ${s.calibration ? 'on' : ''}" data-o="calib">${s.calibration ? 'AN' : 'AUS'}</button></div>
      <div class="opt-row"><span class="name">PLATTFORMEN IM SPIEL</span><button class="toggle ${s.showPlatforms ? 'on' : ''}" data-o="plat">${s.showPlatforms ? 'LINIE' : 'AUS'}</button></div>
      <div class="opt-row"><span class="name">WELTMASSSTAB<br><span class="tx" style="font-size:11px;color:#A0A0C0;font-weight:600">Figurengröße, Sprunghöhe, Tempo</span></span>
        <button class="dpad" data-o="sc-" style="width:40px;height:40px">${icon('minus', 14, '#F4F1E8')}</button><span class="px" style="width:52px;text-align:center">${SCALE_STEPS[scaleIdx].toLocaleString('de-DE')}×</span><button class="dpad" data-o="sc+" style="width:40px;height:40px">${icon('plus', 14, '#F4F1E8')}</button></div>
      <div class="opt-row"><span class="name">GANZE MAP VERSCHIEBEN<br><span class="tx" style="font-size:11px;color:#A0A0C0;font-weight:600">falls der Beamer verrutscht ist</span></span><button class="toggle" data-o="all">WÄHLEN</button></div>
      <div class="opt-row"><span class="name">GANZE MAP SKALIEREN</span>
        <button class="dpad" data-o="mz-" style="width:40px;height:40px">${icon('minus', 14, '#F4F1E8')}</button><button class="dpad" data-o="mz+" style="width:40px;height:40px">${icon('plus', 14, '#F4F1E8')}</button></div>
      <div class="opt-row"><span class="name">NEUE LEERE MAP</span><button class="toggle" data-o="new">LEEREN</button></div>
      <button class="btn-sec" data-close>FERTIG</button>`);
    const inp = dialog.querySelector<HTMLInputElement>('[data-n]')!;
    inp.addEventListener('change', () => {
      map.name = inp.value.trim() || map.name;
      live();
      commit();
    });
    dialog.querySelectorAll<HTMLElement>('[data-o]').forEach((b) =>
      b.addEventListener('click', () => {
        const o = b.dataset.o!;
        if (o === 'snap') snap = !snap;
        if (o === 'calib') app.socket.emit('settings', { calibration: !s.calibration });
        if (o === 'plat') app.socket.emit('settings', { showPlatforms: !s.showPlatforms });
        if (o === 'sc-' || o === 'sc+') {
          snapshot();
          const i = Math.max(0, Math.min(SCALE_STEPS.length - 1, scaleIdx + (o === 'sc+' ? 1 : -1)));
          map.scale = SCALE_STEPS[i];
          live();
          commit();
        }
        if (o === 'all') {
          sel = { line: null, point: null, spawn: null, all: true };
          tool = 'select';
          renderTools();
          live();
          closeDialog();
          app.toast('Ganze Map gewählt – Pfeile oder Ziehen verschiebt alles');
          return;
        }
        if (o === 'mz-' || o === 'mz+') {
          snapshot();
          const f = o === 'mz+' ? 1.01 : 1 / 1.01;
          const sc = (p: NPoint) => {
            p.x = clamp01(0.5 + (p.x - 0.5) * f);
            p.y = clamp01(0.5 + (p.y - 0.5) * f);
          };
          map.lines.forEach((l) => (sc(l.a), sc(l.b)));
          map.spawns.forEach(sc);
          live();
          commit();
          return;
        }
        if (o === 'new') {
          if (b.dataset.confirm !== '1') {
            b.dataset.confirm = '1';
            b.textContent = 'SICHER?';
            return;
          }
          snapshot();
          map = emptyMap();
          sel = { line: null, point: null, spawn: null, all: false };
          live();
          commit();
        }
        setTimeout(optionsDialog, 60);
        renderTools();
      }),
    );
  }

  renderTools();
  window.addEventListener('resize', layout);
  requestAnimationFrame(layout);
  app.socket.emit('editor:map', { map, sel });

  return {
    el,
    key: 'editor',
    landscape: true,
    update() {
      // Raumzustand (z. B. Einstellungen) ändert die Zeichenfläche nicht.
    },
    destroy() {
      window.removeEventListener('resize', layout);
      clearTimeout(commitTimer);
      app.socket.emit('editor:commit');
    },
  };
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}
function clampN(p: NPoint): NPoint {
  return { x: clamp01(p.x), y: clamp01(p.y) };
}
function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax,
    dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
