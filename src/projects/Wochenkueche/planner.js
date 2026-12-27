// Wochenküche – Planung ohne React: Kochtermine, Mengen, Wochenvorschlag, Einkaufsliste, Vorrat.
// Ein Planner rechnet immer auf genau dem Zustand, den er bekommt (state), `cur` = laufende Woche.
import { weekNo, parse, R, BF, BFW, IDS, PACK, START, SEASON, packOf, REF, needOf, LONG, dateOf, guess, fmt, COLD } from './data.js';

export class Planner {
  constructor(state, cur = weekNo()) { this.state = state; this.cur = cur; this.seen = {}; }
  // Portionen einer Mahlzeit für den ganzen Haushalt
  per() { return Math.max(1, Math.round(this.state.cfg.people.reduce((a, q) => a + needOf(q).kcal, 0) / REF * 2) / 2); }
  // Vergangene Wochen: nur, was damals wirklich im Plan stand
  on(week, id) { if (week < this.cur && !this.dish(week, id)) return false; return id === 'brot' ? this.state.cfg.brot : this.state.cfg.slots[id].on && !this.state.free[week + '|' + id]; }
  dish(week, id) { const r = this.state.plans[week] && R[this.state.plans[week][id]]; return r || null; }
  // Vergangene Woche zählt nur, wenn eingekauft wurde: „Einkauf erledigt“ oder mindestens die halbe Liste abgehakt
  counts(week) {
    if (week >= this.cur || this.state.okd[week]) return true;
    if (this.seen[week] === undefined) {
      const ticks = Object.keys(this.state.checked).filter((k) => k.startsWith(week + '|') && this.state.checked[k]).length;
      this.seen[week] = ticks > 0 && ticks * 2 >= new Planner({ ...this.state, week }, this.cur).shopping().buy.length;
    }
    return this.seen[week];
  }
  slotDay(id) { return id === 'brot' ? 1 : Number(id[1]); }
  // Kochtermine mit den Mahlzeiten, für die sie reichen (0 = Sa mittags, 1 = Sa abends, 2 = So mittags ...), höchstens 2 Tage
  slotList(week = this.state.week) {
    const c = this.state.cfg, at = (id) => this.slotDay(id) * 2 + (c.slots[id].t === 'mittags' ? 0 : 1), ids = IDS.filter((id) => this.on(week, id)), first = IDS.find((id) => this.on(week + 1, id));
    const l = ids.map((id, i) => { const a = at(id), z = Math.min(a + 5, i + 1 < ids.length ? at(ids[i + 1]) : first ? 14 + at(first) : 99); return { id, ...c.slots[id], d: this.slotDay(id), a, z, t2: 'Was gibt es am ' + LONG[this.slotDay(id)] + '?' }; });
    return c.brot ? l.concat({ id: 'brot', k: 'brot', d: 1, a: -1, z: -1, t2: 'Welches Brot backst du?' }) : l;
  }
  porOf(week, x) { return this.state.portions[week + '|' + x.id] || this.per() * (x.z - x.a) + (this.state.guests[week + '|' + x.id] || 0); }
  bfOf(week, d) { return this.state.bf[week + '|' + d] || BFW[d]; }
  basics(week) {
    const n = this.state.cfg.people.length, l = this.slotList(week), out = [], add = (x, f, from) => { const i = parse(x); out.push({ ...i, q: i.q * f, from }); };
    IDS.forEach((_, d) => BF[this.bfOf(week, d)].i.forEach((x) => add(x, n, 'Frühstück')));
    for (let m = 0; m < 14; m++) if (!l.some((x) => m >= x.a && m < x.z)) COLD.forEach((x) => add(x, n, 'Brotzeit'));
    return out;
  }
  off(r, week, d) { const m = new Date(Date.UTC(2027, 0, 2 + week * 7 + d)).getUTCMonth() + 1; return r.p.filter((i) => SEASON[i.n] && !SEASON[i.n].includes(m)).map((i) => i.n); }
  // Bewertet die ganze Woche zusammen: Abwechslung, Balance, Saison, Haltbarkeit, Ähnlichkeit, Anzahl Produkte und Reste
  rate(week, combo, stock, base) {
    const { cfg } = this.state; let s = 0; const need = {}; base.forEach((e) => { (need[e.n] = need[e.n] || { a: e.a, q: 0 }).q += e.q; });
    const mins = (m) => (Number((m.match(/(\d+) Std/) || [0, 0])[1]) * 60) + Number((m.match(/(\d+) Min/) || [0, 0])[1]);
    combo.forEach(({ r, d, por }, x) => {
      if (d !== 1) s -= Math.max(0, mins(r.meta) - (d ? 50 : 60)) / 6; // werktags und nach dem Einkauf soll es schnell gehen, sonntags ist Zeit
      const ago = week * 7 + d - this.last(r.id, week * 7 + d, week).d, w = cfg.w[r.art];
      s -= Math.max(0, 21 - ago) * 1.3; // frühestens nach 3 Wochen wieder
      s += (ago > 900 ? 15 : Math.min(60, ago) / 3) * w + (w - 1) * 12 - this.off(r, week, d).length * 4 * cfg.season + Math.min(0, r.prot - 20) * 0.4;
      r.p.forEach((i) => { if (i.a === 'p') return; const e = need[i.n] = need[i.n] || { a: i.a, q: 0 }; e.q += i.q * por / 4; if (i.a !== 'v' && i.a !== 't' && packOf(i.n, i.a)[4] <= 5) s -= Math.max(0, d - 2) * 0.8; });
      combo.slice(x + 1).forEach((o) => { const near = Math.abs(d - o.d) < 2; s -= r.tags.filter((g) => o.r.tags.includes(g)).length * (near ? 12 : 4) + (r.art === o.r.art ? (near ? 10 : 3) : 0); });
    });
    Object.keys(need).forEach((n) => { const e = need[n], p = packOf(n, e.a), miss = e.q - (stock[n] ? stock[n].q : 0); if (miss <= 0) { s += 2; return; } s -= 1.6; if (e.a === 'g' || e.a === 'k') s -= (Math.ceil(miss / p[0]) * p[0] - miss) / p[0] * (p[4] <= 7 ? 5 : p[4] <= 24 ? 2 : 0.5); });
    return s;
  }
  // Sucht die beste Woche: startet mehrmals, tauscht Tag für Tag und paarweise, bis nichts mehr besser wird. Feste Gerichte bleiben.
  optimize(week, plan, ids, { avoid = {}, keep = 0 }) {
    const slots = this.slotList(week), stock = this.stockAt(week), out = { ...plan }, base = this.basics(week), cooks = slots.filter((s) => s.id !== 'brot');
    const item = (s, r) => ({ id: s.id, d: s.d, por: this.porOf(week, s), r }), free = cooks.filter((s) => ids.includes(s.id) || !R[plan[s.id]]), fixed = cooks.filter((s) => !free.includes(s)).map((s) => item(s, R[plan[s.id]]));
    if (free.length) {
      const fits = (s, r) => (s.k === 'alle' ? r.g !== 'brot' : r.g === s.k) && !fixed.some((f) => f.r === r), own = (id, r) => (keep && plan[id] === r.id ? keep : 0) - ((avoid[id] || []).includes(r.id) ? 40 : 0);
      const pools = {}; free.forEach((s) => { pools[s.id] = Object.values(R).filter((r) => fits(s, r)); });
      const val = (m) => { const l = free.filter((s) => m[s.id]); return this.rate(week, fixed.concat(l.map((s) => item(s, m[s.id]))), stock, base) + l.reduce((a, s) => a + own(s.id, m[s.id]), 0); };
      let best = null, top = -1e9;
      [free, free.slice().reverse()].forEach((order) => {
        const m = {}; let v = -1e9, go = true;
        const pick = (s) => { let hit = null, hv = -1e9; pools[s.id].forEach((r) => { if (free.some((o) => o !== s && m[o.id] === r)) return; const x = val({ ...m, [s.id]: r }); if (x > hv) { hv = x; hit = r; } }); if (hit) { m[s.id] = hit; v = hv; } };
        order.forEach(pick);
        for (let n = 0; go && n < 4; n++) { const was = v; order.forEach(pick); order.forEach((a, i) => order.slice(i + 1).forEach((b) => { if (!fits(a, m[b.id] || {}) || !fits(b, m[a.id] || {})) return; const x = { ...m, [a.id]: m[b.id], [b.id]: m[a.id] }, xv = val(x); if (xv > v) { Object.assign(m, x); v = xv; } })); go = v > was + 1e-6; }
        if (v > top) { top = v; best = m; }
      });
      free.forEach((s) => { if (best[s.id]) out[s.id] = best[s.id].id; });
    }
    if (ids.includes('brot') && slots.some((s) => s.id === 'brot')) { const v = (r) => Math.min(60, week * 7 + 1 - this.last(r.id, week * 7 + 1, week).d) + r.p.filter((i) => stock[i.n]).length * 5 - ((avoid.brot || []).includes(r.id) ? 80 : 0); out.brot = Object.values(R).filter((r) => r.g === 'brot').sort((a, b) => v(b) - v(a))[0].id; }
    return out;
  }
  need(week, real) {
    const { plans } = this.state, map = {};
    const add = (i, f, from) => { if (i.a === 'x') return; const u = i.u === 'Dosen' ? 'Dose' : i.u, e = map[i.n] = map[i.n] || { n: i.n, u, a: i.a, q: 0, from: [] }; e.q += i.q * f; if (!e.from.includes(from)) e.from.push(from); };
    this.slotList(week).forEach((x) => { const id = x.id; if (real && this.state.skip[week + '|' + id]) return; const r = R[(plans[week] || {})[id]]; if (r) r.i.forEach((i) => add(parse(i), r.g === 'brot' ? 1 : this.porOf(week, x) / 4, r.name)); });
    this.basics(week).forEach((i) => add(i, 1, i.from));
    return map;
  }
  // Vorrat zu Wochenbeginn: Reste der Vorwoche = Vorrat + gekaufte Packungen - gekochte Mengen
  stockAt(week) {
    const snap = this.state.snap;
    let stock = snap && snap.w <= week ? { ...snap.stock } : { ...START };
    for (let w = snap && snap.w <= week ? snap.w : 0; w < week; w++) {
      if (!this.counts(w)) { Object.keys(stock).forEach((n) => { if ((w + 1) * 7 + 3 - stock[n].d > packOf(n, 'g')[4]) delete stock[n]; }); continue; }
      const need = this.need(w), real = this.need(w, true), got = (this.state.okd[w] || {}).got || {}, next = {};
      new Set([...Object.keys(stock), ...Object.keys(need), ...Object.keys(got).filter((n) => n[0] !== '+')]).forEach((n) => {
        if (need[n] && need[n].a === 'p') return;
        const p = packOf(n, need[n] ? need[n].a : 'g'), s = stock[n], have = got[n] ?? (s && !this.state.empty[w + '|' + n] ? s.q : 0), buy = need[n] ? need[n].q : 0, packs = Math.max(0, Math.ceil((buy - have) / p[0] - 1e-6));
        const q = have + packs * p[0] - (real[n] ? real[n].q : 0), d = packs || got[n] !== undefined ? w * 7 : s ? s.d : 0;
        if (q > 0.5 && (w + 1) * 7 + 3 - d <= p[4]) next[n] = { q, d };
      });
      stock = next;
    }
    return stock;
  }
  shopping() {
    const { week, extras, empty, low } = this.state, need = this.need(week), stock = this.stockAt(week), got = (this.state.okd[week] || {}).got || {}, buy = [], home = [], staples = [];
    Object.values(need).forEach((e) => {
      if (e.a === 'p') { const on = !!low[e.n]; staples.push({ n: e.n, on }); if (on) buy.push({ low: true, n: e.n, a: 'w', qty: '1', size: '', from: 'Grundvorrat, fast leer' }); return; }
      const p = PACK[e.n], s = stock[e.n], gone = !!empty[week + '|' + e.n], have = got[e.n] ?? (s && !gone ? s.q : 0); // schon gekauft oder noch im Vorrat
      if (s) home.push({ n: e.n, gone, text: gone ? 'Kommt auf die Liste' : 'Noch ca. ' + fmt(s.q, e.u) + ', du brauchst ' + fmt(e.q, e.u) });
      const miss = e.q - have; if (miss <= 0) return;
      const n = p ? Math.ceil(miss / p[0]) : 0, amt = p ? n * p[0] : e.u === 'g' ? Math.ceil(miss / 100) * 100 : miss;
      buy.push({ n: e.n, a: e.a, total: have + amt, qty: p ? n + ' ' + (n > 1 ? p[2] : p[1]) : fmt(amt, e.u || 'Stück'), size: p ? (n > 1 && p[3] ? 'je ' : '') + p[3] : e.u === 'g' ? 'lose' : '', from: (p ? fmt(e.q, e.u) + ' für ' : 'Für ') + e.from.slice(0, 2).join(', ') + (e.from.length > 2 ? ' +' + (e.from.length - 2) : '') });
    });
    extras.filter((x) => x.w === week && !got['+' + x.n]).forEach((x) => buy.push({ n: x.n, own: true, a: guess(x.n), qty: '', size: '', from: 'Selbst hinzugefügt' }));
    return { buy, home, staples };
  }
  // „Einkauf erledigt“: Abgehaktes gilt als gekauft, der Rest bleibt auf der Liste. Ganz ohne Häkchen gilt alles als gekauft.
  // okd[Woche] = { got: Menge je Zutat (+Name = eigener Artikel), low: nachgekaufter Grundvorrat, pins: vorher feste Tage }
  close() {
    const { week, checked, pins, low } = this.state, { buy } = this.shopping(), hit = buy.filter((e) => checked[week + '|' + e.n]), all = hit.length ? hit : buy;
    const got = {}, bought = [], fix = { ...pins }, lows = { ...low };
    all.forEach((e) => { if (e.low) { bought.push(e.n); lows[e.n] = false; } else if (e.own) got['+' + e.n] = 1; else got[e.n] = e.total; });
    const ids = ['brot', ...IDS]; ids.forEach((id) => { fix[week + '|' + id] = true; });
    return { okd: { ...this.state.okd, [week]: { got, low: bought, pins: ids.filter((id) => pins[week + '|' + id]) } }, pins: fix, low: lows };
  }
  reopen() {
    const { week } = this.state, was = this.state.okd[week], okd = { ...this.state.okd }, pins = { ...this.state.pins }, low = { ...this.state.low }; delete okd[week];
    ['brot', ...IDS].forEach((id) => { pins[week + '|' + id] = was.pins.includes(id); }); was.low.forEach((n) => { low[n] = true; });
    return { okd, pins, low };
  }
  last(id, day, before = 99) {
    const all = []; if (this.state.cooked[id] !== undefined) all.push(this.state.cooked[id]);
    Object.keys(this.state.plans).map(Number).forEach((w) => { const p = this.state.plans[w]; if (w < before && this.counts(w)) Object.keys(p).forEach((s) => { if (p[s] === id && this.on(w, s) && !this.state.skip[w + '|' + s]) all.push(w * 7 + this.slotDay(s)); }); });
    const d = Math.max(...all.filter((x) => x < day), -999); if (d === -999) return { d, text: 'Noch nie gekocht' };
    const n = day - d; return { d, text: 'Zuletzt ' + dateOf(d) + ', vor ' + (n < 14 ? n + (n === 1 ? ' Tag' : ' Tagen') : Math.round(n / 7) + ' Wochen') };
  }
  // Fehlende Gerichte ergänzen: laufende und kommende Wochen bis `upto`
  fill(upto) {
    const plans = { ...this.state.plans }; let hit = false;
    for (let w = this.cur; w <= upto; w++) {
      const p = plans[w] || {}, k = new Planner({ ...this.state, plans }, this.cur), miss = ['brot', ...IDS].filter((id) => !R[p[id]] && k.on(w, id));
      if (miss.length) { plans[w] = k.optimize(w, p, miss, {}); hit = true; }
    }
    return hit ? plans : this.state.plans;
  }
  // Offene Wochen nach geänderten Einstellungen neu abstimmen
  redo(ids) {
    const plans = { ...this.state.plans };
    Object.keys(plans).map(Number).filter((w) => w >= this.cur && !this.state.okd[w]).forEach((w) => { plans[w] = new Planner({ ...this.state, plans }, this.cur).optimize(w, plans[w], ids.filter((id) => !this.state.pins[w + '|' + id]), { keep: 6 }); });
    return plans;
  }
}
