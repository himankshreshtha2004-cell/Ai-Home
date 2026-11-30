// Plan geometry helpers. All units are metres; plan x to the right, plan y down.

export const uid = () => Math.random().toString(36).slice(2, 10);

export function wallLen(w) { return Math.hypot(w.x2 - w.x1, w.y2 - w.y1); }

export function projectOnWall(w, x, y) {
  const dx = w.x2 - w.x1, dy = w.y2 - w.y1, L2 = dx * dx + dy * dy || 1e-9;
  const k = ((x - w.x1) * dx + (y - w.y1) * dy) / L2;
  const kc = Math.max(0, Math.min(1, k));
  const px = w.x1 + dx * kc, py = w.y1 + dy * kc;
  return { k, pos: kc * Math.sqrt(L2), dist: Math.hypot(x - px, y - py), px, py };
}

// Convert detector output (pixels) into a plan (metres).
export function planFromDetection(det, ppm) {
  const walls = det.walls.map(w => ({
    id: uid(), x1: w.x1 / ppm, y1: w.y1 / ppm, x2: w.x2 / ppm, y2: w.y2 / ppm,
    t: snapThickness(w.t / ppm),
  }));
  const openings = [];
  for (const o of det.openings) {
    const x = o.x / ppm, y = o.y / ppm;
    let best = null, bd = 1e9;
    for (const w of walls) {
      const p = projectOnWall(w, x, y);
      if (p.k < -0.01 || p.k > 1.01) continue;
      if (p.dist < bd) { bd = p.dist; best = { w, p }; }
    }
    if (!best || bd > 0.4) continue;
    openings.push({ id: uid(), wall: best.w.id, pos: best.p.pos, w: +(o.w / ppm).toFixed(2), type: o.type, n: o.n });
  }
  return { walls, openings };
}

export function snapThickness(t) {
  const opts = [0.115, 0.15, 0.23, 0.3];
  let best = opts[0];
  for (const o of opts) if (Math.abs(o - t) < Math.abs(best - t)) best = o;
  return best;
}

export function bounds(plan) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const w of plan.walls) {
    x0 = Math.min(x0, w.x1, w.x2); x1 = Math.max(x1, w.x1, w.x2);
    y0 = Math.min(y0, w.y1, w.y2); y1 = Math.max(y1, w.y1, w.y2);
  }
  if (x0 > x1) return { x0: 0, y0: 0, x1: 10, y1: 8, cx: 5, cy: 4, w: 10, h: 8 };
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

// Rooms = enclosed areas. Rasterise walls (openings count as closed), flood the
// outside, and every remaining pocket is a room.
export function computeRooms(plan) {
  const cs = 0.1, b = bounds(plan);
  const ox = b.x0 - 1, oy = b.y0 - 1;
  const nx = Math.ceil((b.w + 2) / cs), ny = Math.ceil((b.h + 2) / cs);
  if (nx * ny > 4e6 || !plan.walls.length) return { rooms: [], cs, ox, oy, nx, ny, grid: null };
  const g = new Uint8Array(nx * ny);
  for (const w of plan.walls) {
    const half = w.t / 2 + cs * 0.55;
    const ix0 = Math.max(0, Math.floor((Math.min(w.x1, w.x2) - half - ox) / cs));
    const ix1 = Math.min(nx - 1, Math.ceil((Math.max(w.x1, w.x2) + half - ox) / cs));
    const iy0 = Math.max(0, Math.floor((Math.min(w.y1, w.y2) - half - oy) / cs));
    const iy1 = Math.min(ny - 1, Math.ceil((Math.max(w.y1, w.y2) + half - oy) / cs));
    const L = wallLen(w) || 1e-9, ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L;
    for (let iy = iy0; iy <= iy1; iy++) for (let ix = ix0; ix <= ix1; ix++) {
      const x = ox + (ix + 0.5) * cs, y = oy + (iy + 0.5) * cs;
      const s = (x - w.x1) * ux + (y - w.y1) * uy;
      if (s < -w.t / 2 - cs * 0.5 || s > L + w.t / 2 + cs * 0.5) continue;
      const d = Math.abs(-(x - w.x1) * uy + (y - w.y1) * ux);
      if (d <= half) g[iy * nx + ix] = 1;
    }
  }
  const lab = new Int32Array(nx * ny).fill(-1);
  const fill = (start, id) => {
    const st = [start]; lab[start] = id; const cells = [];
    while (st.length) {
      const j = st.pop(); cells.push(j);
      const x = j % nx, y = (j / nx) | 0;
      const nb = [x > 0 ? j - 1 : -1, x < nx - 1 ? j + 1 : -1, y > 0 ? j - nx : -1, y < ny - 1 ? j + nx : -1];
      for (const k of nb) if (k >= 0 && !g[k] && lab[k] < 0) { lab[k] = id; st.push(k); }
    }
    return cells;
  };
  fill(0, 0); // outside
  const rooms = [];
  for (let j = 0; j < nx * ny; j++) {
    if (g[j] || lab[j] >= 0) continue;
    const id = rooms.length + 1;
    const cells = fill(j, id);
    const area = cells.length * cs * cs;
    let sx = 0, sy = 0;
    for (const c of cells) { sx += c % nx; sy += (c / nx) | 0; }
    rooms.push({ idx: id, cells, area, cx: ox + (sx / cells.length + 0.5) * cs, cy: oy + (sy / cells.length + 0.5) * cs, name: '', key: '' });
  }
  const kept = rooms.filter(r => r.area >= 1.0);
  for (const l of plan.labels || []) {
    const ix = Math.floor((l.x - ox) / cs), iy = Math.floor((l.y - oy) / cs);
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) continue;
    const r = kept.find(r => r.idx === lab[iy * nx + ix]);
    if (r && !r.name) { r.name = l.name; r.key = l.id; }
  }
  for (const r of kept) {
    // A point that is inside the room (centroid may fall outside an L-shape).
    let best = r.cells[0], bd = 1e9;
    for (const c of r.cells) {
      const x = ox + (c % nx + 0.5) * cs, y = oy + (((c / nx) | 0) + 0.5) * cs;
      const d = (x - r.cx) ** 2 + (y - r.cy) ** 2; if (d < bd) { bd = d; best = c; }
    }
    r.px = ox + (best % nx + 0.5) * cs; r.py = oy + (((best / nx) | 0) + 0.5) * cs;
    r.rects = rectsOf(r.cells, nx, cs, ox, oy, lab, r.idx);
    let edges = 0;
    for (const c of r.cells) { const x = c % nx; if (g[c - 1] && x > 0) edges++; if (g[c + 1] && x < nx - 1) edges++; if (g[c - nx]) edges++; if (g[c + nx]) edges++; }
    r.perim = edges * cs;
    if (!r.key) r.key = 'r' + Math.round(r.px * 10) + '_' + Math.round(r.py * 10);
  }
  return { rooms: kept, cs, ox, oy, nx, ny, grid: g, lab };
}

// Merge cells into a few rectangles for floor / ceiling meshes.
function rectsOf(cells, nx, cs, ox, oy, lab, id) {
  const rows = new Map();
  for (const c of cells) { const y = (c / nx) | 0; if (!rows.has(y)) rows.set(y, []); rows.get(y).push(c % nx); }
  const ys = [...rows.keys()].sort((a, b) => a - b);
  const open = new Map(), out = [];
  let prevY = null;
  for (const y of ys) {
    const xs = rows.get(y).sort((a, b) => a - b);
    const runs = [];
    let s = xs[0], p = xs[0];
    for (let i = 1; i <= xs.length; i++) {
      if (i < xs.length && xs[i] === p + 1) { p = xs[i]; continue; }
      runs.push([s, p]); if (i < xs.length) { s = p = xs[i]; }
    }
    const next = new Map();
    for (const [a, b] of runs) {
      const k = a + ':' + b, o = open.get(k);
      if (o && prevY === y - 1) { o.y1 = y; next.set(k, o); open.delete(k); }
      else next.set(k, { a, b, y0: y, y1: y });
    }
    for (const o of open.values()) out.push(o);
    open.clear(); for (const [k, v] of next) open.set(k, v);
    prevY = y;
  }
  for (const o of open.values()) out.push(o);
  return out.map(o => ({ x: ox + o.a * cs, y: oy + o.y0 * cs, w: (o.b - o.a + 1) * cs, h: (o.y1 - o.y0 + 1) * cs }));
}

// Solid parts of a wall along its (extended) length, for 3D and collisions.
export function wallPieces(w, openings, H) {
  const L = wallLen(w), ext = w.t / 2;
  const ops = openings.filter(o => o.wall === w.id).map(o => {
    const top = o.top ?? (o.type === 'door' && o.style === 'main' ? 2.25 : 2.1);
    const sill = o.type === 'window' ? (o.sill ?? (o.style === 'french' ? 0 : 0.9)) : 0;
    const a = Math.max(0, o.pos - o.w / 2), b = Math.min(L, o.pos + o.w / 2);
    return { a: a + ext, b: b + ext, sill, top: Math.min(top, H - 0.05), o };
  }).filter(o => o.b > o.a).sort((p, q) => p.a - q.a);
  const pieces = [];
  let s = 0;
  for (const o of ops) {
    if (o.a > s) pieces.push({ a: s, b: o.a, y0: 0, y1: H });
    if (o.sill > 0) pieces.push({ a: Math.max(s, o.a), b: o.b, y0: 0, y1: o.sill });
    pieces.push({ a: Math.max(s, o.a), b: o.b, y0: o.top, y1: H });
    s = Math.max(s, o.b);
  }
  if (s < L + 2 * ext) pieces.push({ a: s, b: L + 2 * ext, y0: 0, y1: H });
  return { pieces: pieces.filter(p => p.b - p.a > 0.005 && p.y1 - p.y0 > 0.005), ops, L, ext };
}

// ---------- Budget ----------
export const FLOORS = {
  vitrified: { name: 'Vitrified tiles', rate: 95, colors: [['#e9e4dc', 'Ivory'], ['#f4f4f2', 'White'], ['#b9b5ae', 'Grey'], ['#c9ae8c', 'Beige'], ['#4a4744', 'Charcoal']] },
  marble: { name: 'Marble', rate: 260, colors: [['#f3f1ed', 'Italian white'], ['#e8d9c0', 'Botticino beige'], ['#2c2a2a', 'Nero black'], ['#d9cfc7', 'Pink Makrana']] },
  wood: { name: 'Wooden flooring', rate: 160, colors: [['#a8754a', 'Teak'], ['#c9a072', 'Oak'], ['#5e3d2a', 'Walnut'], ['#9a8c7d', 'Ash grey']] },
  granite: { name: 'Granite', rate: 190, colors: [['#4a4643', 'Black galaxy'], ['#7c4a43', 'Red'], ['#9a948c', 'Grey']] },
  kota: { name: 'Kota stone', rate: 75, colors: [['#8c9a8c', 'Green'], ['#a59a85', 'Brown']] },
  terrazzo: { name: 'Terrazzo', rate: 140, colors: [['#e6e0d6', 'Classic'], ['#d9c3b3', 'Rose'], ['#c4cbc6', 'Sage']] },
  athangudi: { name: 'Athangudi tiles', rate: 220, colors: [['#b5473a', 'Red'], ['#2f5d6b', 'Teal'], ['#c99a2e', 'Yellow']] },
  cement: { name: 'Polished cement', rate: 55, colors: [['#b9b6b0', 'Grey'], ['#8d8a85', 'Dark']] },
};
export const WALL_FINISHES = {
  paint: { name: 'Paint', rate: 22 },
  texture: { name: 'Texture paint', rate: 45 },
  wallpaper: { name: 'Wallpaper', rate: 90 },
  brick: { name: 'Brick cladding', rate: 180 },
  stone: { name: 'Stone cladding', rate: 300 },
  woodpanel: { name: 'Wood panelling', rate: 350 },
};
export const OPENING_PRICES = {
  door: { flush: 12000, panel: 18000, glass: 22000, french: 35000, sliding: 30000, main: 60000 },
  window: { sliding: 12000, casement: 15000, french: 30000, fixed: 8000 },
  grill: 3500, curtain: 4000,
};
export function roomFinish(plan, key) {
  const f = plan.finishes, r = f.rooms?.[key] || {};
  const floor = FLOORS[r.floor] ? r.floor : (FLOORS[f.floors?.[key]] ? f.floors[key] : (FLOORS[f.floor] ? f.floor : 'vitrified'));
  return {
    floor, floorColor: r.floorColor || (!r.floor ? f.floorColor : null) || FLOORS[floor].colors[0][0],
    tile: r.tile || 0.6, wall: r.wall || f.wall, wallFinish: WALL_FINISHES[r.wallFinish] ? r.wallFinish : 'paint',
  };
}
export const SQFT = 10.7639;

export function estimate(plan, rooms, catalog) {
  const r = plan.rates;
  const lines = [];
  for (const room of rooms) {
    const f = roomFinish(plan, room.key);
    const sqft = room.area * SQFT, rate = r.floor[f.floor] ?? FLOORS[f.floor].rate;
    lines.push({ group: 'Flooring', label: (room.name || 'Unnamed space') + ' — ' + FLOORS[f.floor].name, qty: Math.round(sqft) + ' sq ft', amt: sqft * rate });
  }
  for (const room of rooms) {
    const f = roomFinish(plan, room.key);
    const sqft = room.perim * plan.wallH * 0.85 * SQFT, rate = r.wall?.[f.wallFinish] ?? WALL_FINISHES[f.wallFinish].rate;
    lines.push({ group: 'Walls', label: (room.name || 'Unnamed space') + ' — ' + WALL_FINISHES[f.wallFinish].name, qty: Math.round(sqft) + ' sq ft', amt: sqft * rate });
  }
  const b = bounds(plan), outer = 2 * (b.w + b.h) * plan.wallH * SQFT;
  lines.push({ group: 'Walls', label: 'Outside walls — exterior paint', qty: Math.round(outer) + ' sq ft', amt: outer * (r.exterior ?? 30) });
  const op = {};
  for (const o of plan.openings) {
    if (o.type === 'opening') continue;
    const style = o.style || (o.type === 'door' ? 'flush' : 'sliding');
    const k = o.type + ':' + style; op[k] = op[k] || { n: 0, amt: 0, label: (o.type === 'door' ? 'Door — ' : 'Window — ') + style.replace(/^./, c => c.toUpperCase()) };
    op[k].n++; op[k].amt += OPENING_PRICES[o.type][style] ?? 12000;
    if (o.type === 'window' && o.grill && o.grill !== 'none') op[k].amt += OPENING_PRICES.grill;
    if (o.type === 'window' && o.curtain && o.curtain !== 'none') op[k].amt += OPENING_PRICES.curtain;
  }
  for (const v of Object.values(op)) lines.push({ group: 'Doors & windows', label: v.label, qty: v.n + ' nos', amt: v.amt });
  const items = {};
  for (const f of plan.furniture) {
    const c = catalog[f.type]; if (!c) continue;
    const label = c.label ? c.label(f.o || {}) : c.name;
    items[label] = items[label] || { n: 0, amt: 0 }; items[label].n++; items[label].amt += c.price(f.o || {});
  }
  for (const [label, v] of Object.entries(items)) lines.push({ group: 'Furniture & appliances', label, qty: v.n + ' nos', amt: v.amt });
  const total = lines.reduce((s, l) => s + l.amt, 0);
  const carpet = rooms.reduce((s, x) => s + x.area, 0);
  return { lines, total, carpetSqft: carpet * SQFT };
}

// Rooms given as rectangles in metres (from a sketch or a description) -> walls, openings, labels.
export function planFromRooms(rooms, doors = [], windows = []) {
  const R = rooms.map(r => ({ name: String(r.name || '').slice(0, 40), x0: +r.x, y0: +r.y, x1: +r.x + +r.w, y1: +r.y + +r.h }))
    .filter(r => [r.x0, r.y0, r.x1, r.y1].every(Number.isFinite) && r.x1 - r.x0 > 0.5 && r.y1 - r.y0 > 0.5);
  if (!R.length) return null;
  const cluster = keys => {
    const vals = []; for (const r of R) for (const k of keys) vals.push(r[k]);
    vals.sort((a, b) => a - b);
    const map = new Map(); let grp = [vals[0]];
    const flush = () => { const m = Math.round(grp.reduce((a, b) => a + b, 0) / grp.length * 20) / 20; for (const v of grp) map.set(v, m); };
    for (let i = 1; i < vals.length; i++) { if (vals[i] - grp[grp.length - 1] < 0.3) grp.push(vals[i]); else { flush(); grp = [vals[i]]; } }
    flush(); for (const r of R) for (const k of keys) r[k] = map.get(r[k]);
  };
  cluster(['x0', 'x1']); cluster(['y0', 'y1']);
  const H = new Map(), V = new Map();
  const add = (m, k, a, b) => { if (!m.has(k)) m.set(k, []); m.get(k).push([Math.min(a, b), Math.max(a, b)]); };
  for (const r of R) { add(H, r.y0, r.x0, r.x1); add(H, r.y1, r.x0, r.x1); add(V, r.x0, r.y0, r.y1); add(V, r.x1, r.y0, r.y1); }
  const bx0 = Math.min(...R.map(r => r.x0)), bx1 = Math.max(...R.map(r => r.x1)), by0 = Math.min(...R.map(r => r.y0)), by1 = Math.max(...R.map(r => r.y1));
  const walls = [];
  const merge = (m, horiz) => {
    for (const [k, ivs] of m) {
      ivs.sort((a, b) => a[0] - b[0]);
      let cur = ivs[0].slice();
      const push = iv => { const outer = horiz ? (k === by0 || k === by1) : (k === bx0 || k === bx1); const t = outer ? 0.23 : 0.115;
        walls.push(horiz ? { id: uid(), x1: iv[0], y1: k, x2: iv[1], y2: k, t } : { id: uid(), x1: k, y1: iv[0], x2: k, y2: iv[1], t }); };
      for (let i = 1; i < ivs.length; i++) { if (ivs[i][0] <= cur[1] + 0.01) cur[1] = Math.max(cur[1], ivs[i][1]); else { push(cur); cur = ivs[i].slice(); } }
      push(cur);
    }
  };
  merge(H, true); merge(V, false);
  const openings = [];
  const place = (d, type) => {
    const x = +d.x, y = +d.y; if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    let best = null, bd = 1e9;
    for (const w of walls) { const p = projectOnWall(w, x, y); if (p.k >= 0 && p.k <= 1 && p.dist < bd) { bd = p.dist; best = { w, p }; } }
    if (!best || bd > 0.8) return;
    const L = wallLen(best.w); let wd = +d.w || (type === 'door' ? 0.9 : 1.2); wd = Math.min(Math.max(0.6, wd), L - 0.15);
    if (wd < 0.5) return;
    const o = { id: uid(), wall: best.w.id, pos: Math.max(wd / 2, Math.min(L - wd / 2, best.p.pos)), w: +wd.toFixed(2), type };
    if (type === 'door') o.style = d.main ? 'main' : 'panel'; else o.style = 'sliding';
    openings.push(o);
  };
  for (const d of doors.slice(0, 60)) place(d, 'door');
  for (const d of windows.slice(0, 80)) place(d, 'window');
  const labels = R.filter(r => r.name).map(r => ({ id: uid(), name: r.name, x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }));
  return { walls, openings, labels };
}

// ---------- Vastu (traditional guidance, optional) ----------
const ZONES = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];
const RULES = [
  { k: /kitchen|rasoi/i, good: ['South-east'], ok: ['North-west', 'East'], avoid: ['North-east', 'South-west', 'Centre'] },
  { k: /pooja|puja|mandir|prayer|temple/i, good: ['North-east'], ok: ['North', 'East'], avoid: ['South', 'South-west', 'South-east'] },
  { k: /toilet|bath|wc|wash|powder/i, good: ['North-west', 'West'], ok: ['South'], avoid: ['North-east', 'South-west', 'Centre'] },
  { k: /master/i, good: ['South-west'], ok: ['South', 'West'], avoid: ['North-east', 'South-east'] },
  { k: /bed/i, good: ['South-west', 'South', 'West'], ok: ['North-west'], avoid: ['North-east', 'South-east'] },
  { k: /living|drawing|hall|lounge|family/i, good: ['North', 'North-east', 'East'], ok: ['North-west', 'Centre'], avoid: ['South-west'] },
  { k: /dining/i, good: ['West'], ok: ['East', 'South', 'North'], avoid: [] },
  { k: /study|office/i, good: ['North-east', 'East', 'North'], ok: ['West'], avoid: ['South-west'] },
  { k: /store|utility/i, good: ['South-west', 'North-west'], ok: ['West', 'South'], avoid: ['North-east'] },
  { k: /stair/i, good: ['South-west', 'South', 'West'], ok: ['South-east'], avoid: ['North-east', 'Centre'] },
  { k: /balcony|verandah|sit.?out/i, good: ['North', 'East', 'North-east'], ok: ['North-west'], avoid: ['South-west'] },
];
export function zoneOf(plan, x, y) {
  const b = bounds(plan);
  const dx = x - b.cx, dy = y - b.cy;
  if (Math.abs(dx) < b.w * 0.12 && Math.abs(dy) < b.h * 0.12) return 'Centre';
  let bearing = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
  bearing = (bearing - plan.north + 360) % 360;
  return ZONES[Math.round(bearing / 45) % 8];
}
export function vastu(plan, rooms, entrances) {
  const out = [];
  for (const r of rooms) {
    if (!r.name) continue;
    const z = zoneOf(plan, r.px, r.py), rule = RULES.find(x => x.k.test(r.name));
    if (!rule) { out.push({ name: r.name, zone: z, verdict: 'none' }); continue; }
    const verdict = rule.good.includes(z) ? 'good' : rule.avoid.includes(z) ? 'avoid' : rule.ok.includes(z) ? 'ok' : 'ok';
    out.push({ name: r.name, zone: z, verdict, best: rule.good.join(' or ') });
  }
  for (const e of entrances) {
    const z = zoneOf(plan, e.x, e.y);
    const verdict = ['North', 'North-east', 'East'].includes(z) ? 'good' : ['South-west', 'South'].includes(z) ? 'avoid' : 'ok';
    out.push({ name: 'Main entrance', zone: z, verdict, best: 'North, North-east or East' });
  }
  return out;
}

export function compassOf(plan, dx, dy) {
  let bearing = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
  bearing = (bearing - plan.north + 360) % 360;
  return ZONES[Math.round(bearing / 45) % 8];
}
export function vastuItems(plan, catalog) {
  const out = [];
  for (const f of plan.furniture) {
    if (f.type === 'bed') {
      // headboard is at local -z
      const r = f.rot || 0, dx = -Math.sin(r), dy = -Math.cos(r);
      const dir = compassOf(plan, dx, dy);
      const verdict = /^(South|East|South-east|South-west)$/.test(dir) ? 'good' : /^North/.test(dir) ? 'avoid' : 'ok';
      out.push({ name: (catalog.bed.label?.(f.o || {}) || 'Bed'), zone: 'head towards ' + dir, verdict, best: 'head towards South or East', item: f.id });
    }
    if (f.type === 'kitchen') {
      const r = f.rot || 0, dx = Math.sin(r), dy = Math.cos(r);
      const facing = compassOf(plan, -dx, -dy);
      const verdict = facing === 'East' ? 'good' : /North|West/.test(facing) && facing !== 'North-east' ? 'ok' : 'ok';
      out.push({ name: 'Cooking (standing at the hob)', zone: 'facing ' + facing, verdict: facing === 'East' ? 'good' : facing === 'South' ? 'avoid' : 'ok', best: 'facing East', item: f.id });
    }
  }
  return out;
}
export function vastuScore(list) {
  const scored = list.filter(v => v.verdict !== 'none');
  if (!scored.length) return null;
  const pts = scored.reduce((s, v) => s + (v.verdict === 'good' ? 1 : v.verdict === 'ok' ? 0.6 : 0.1), 0);
  return Math.round(pts / scored.length * 100);
}
