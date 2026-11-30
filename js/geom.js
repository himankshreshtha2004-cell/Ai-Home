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
// sill and head height of a door or window (metres from the floor), with defaults for each style
export function openingSpan(o, H = 3) {
  if (o.type === 'door') return { sill: 0, top: Math.min(o.top ?? (o.style === 'main' || o.style === 'jaali' ? 2.25 : 2.1), H - 0.05) };
  if (o.type !== 'window') return { sill: 0, top: Math.min(o.top ?? 2.1, H - 0.05) };
  const st = o.style, sill = o.sill ?? (st === 'french' || st === 'full' ? 0 : st === 'bay' ? 0.45 : st === 'ventilator' ? 1.6 : st === 'louver' ? 1.4 : 0.9);
  const top = Math.min(o.top ?? (st === 'full' ? H - 0.15 : 2.1), H - 0.05);
  return { sill: Math.min(sill, top - 0.2), top };
}
export function wallPieces(w, openings, H) {
  const L = wallLen(w), ext = w.t / 2;
  const ops = openings.filter(o => o.wall === w.id).map(o => {
    const { sill, top } = openingSpan(o, H);
    // doors found in a scanned plan are capped to a sensible width; a width the user typed is kept
    const cap = o.type === 'door' ? (o.userW ? ({ main: 2.4, jaali: 2.4, french: 2.4, sliding: 4.0, bifold: 4.5, barn: 1.8, pocket: 1.4 })[o.style] || 1.4 : ({ main: 1.25, jaali: 1.25, french: 1.5, sliding: 2.0, bifold: 2.4, barn: 1.2 })[o.style] || 1.0) : 99;
    const ow = Math.min(o.w, cap);
    const a = Math.max(0, o.pos - ow / 2), b = Math.min(L, o.pos + ow / 2);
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
  herringbone: { name: 'Herringbone / chevron wood', rate: 280, colors: [['#c8a47e', 'Natural oak'], ['#8a5a3c', 'Teak'], ['#5e3d2a', 'Walnut'], ['#c9b8a0', 'Whitewash']] },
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
export const CEILINGS = {
  plain: { name: 'Plain', rate: 0 },
  cove: { name: 'False ceiling with cove light', rate: 130 },
  wood: { name: 'Wooden battens', rate: 380 },
  coffered: { name: 'Coffered grid', rate: 220 },
};
export const OPENING_PRICES = {
  door: { flush: 12000, panel: 18000, glass: 22000, louver: 15000, french: 35000, sliding: 30000, bifold: 40000, barn: 25000, pocket: 28000, main: 60000, jaali: 85000 },
  window: { sliding: 12000, sliding3: 18000, casement: 15000, french: 30000, full: 45000, fixed: 8000, bay: 60000, louver: 7000, ventilator: 4000, jaali: 20000 },
  grill: 3500, curtain: 4000, net: 1500,
};
// rough price of one door or window, scaled by its size
export function openingPrice(o, H = 3) {
  if (o.type === 'opening') return 0;
  const st = o.style || (o.type === 'door' ? 'flush' : 'sliding'), base = OPENING_PRICES[o.type]?.[st] ?? 12000, { sill, top } = openingSpan(o, H);
  const area = Math.max(0.3, (o.w || 1) * (top - sill)), std = o.type === 'door' ? (['main', 'jaali', 'french', 'sliding', 'bifold'].includes(st) ? 2.6 : 1.9) : (st === 'french' || st === 'full' ? 3.0 : st === 'bay' ? 2.0 : 1.44);
  let p = base * Math.max(0.5, area / std);
  if (o.type === 'window') { if (o.grill && o.grill !== 'none') p += OPENING_PRICES.grill * Math.max(0.6, area / 1.44); if (o.curtain && o.curtain !== 'none') p += OPENING_PRICES.curtain * (o.cover === 'sheer' ? 1.5 : 1); if (o.net) p += OPENING_PRICES.net; }
  return Math.round(p / 100) * 100;
}
export function roomFinish(plan, key) {
  const f = plan.finishes, r = f.rooms?.[key] || {};
  const floor = FLOORS[r.floor] ? r.floor : (FLOORS[f.floors?.[key]] ? f.floors[key] : (FLOORS[f.floor] ? f.floor : 'vitrified'));
  return {
    floor, floorColor: r.floorColor || (!r.floor ? f.floorColor : null) || FLOORS[floor].colors[0][0],
    tile: r.tile || 0.6, wall: r.wall || f.wall, wallFinish: WALL_FINISHES[r.wallFinish] ? r.wallFinish : 'paint',
    ceiling: CEILINGS[r.ceiling] ? r.ceiling : 'plain', ceilColor: r.ceilColor || '#f7f5f1',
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
  for (const room of rooms) {
    const f = roomFinish(plan, room.key); if (f.ceiling === 'plain') continue;
    const sqft = room.area * SQFT;
    lines.push({ group: 'Ceilings', label: (room.name || 'Unnamed space') + ' — ' + CEILINGS[f.ceiling].name, qty: Math.round(sqft) + ' sq ft', amt: sqft * (r.ceil?.[f.ceiling] ?? CEILINGS[f.ceiling].rate) });
  }
  const b = bounds(plan), outer = 2 * (b.w + b.h) * plan.wallH * SQFT;
  lines.push({ group: 'Walls', label: 'Outside walls — exterior paint', qty: Math.round(outer) + ' sq ft', amt: outer * (r.exterior ?? 30) });
  const op = {};
  for (const o of plan.openings) {
    if (o.type === 'opening') continue;
    const style = o.style || (o.type === 'door' ? 'flush' : 'sliding');
    const k = o.type + ':' + style; op[k] = op[k] || { n: 0, amt: 0, label: (o.type === 'door' ? 'Door — ' : 'Window — ') + style.replace(/^./, c => c.toUpperCase()) };
    op[k].n++; op[k].amt += openingPrice(o, plan.wallH || 3);
  }
  for (const v of Object.values(op)) lines.push({ group: 'Doors & windows', label: v.label, qty: v.n + ' nos', amt: v.amt });
  const items = {};
  for (const f of plan.furniture) {
    const c = catalog[f.type]; if (!c) continue;
    const o = {}; for (const d of c.opts || []) { const v = f.o?.[d.k] ?? d.def; if (v != null && v !== '') o[d.k] = d.type === 'range' ? +v : v; }
    const label = c.label ? c.label(o) : c.name;
    items[label] = items[label] || { n: 0, amt: 0 }; items[label].n++; items[label].amt += c.price(o) || 0;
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

// ---------- clean-up of detected plans ----------
function segDist(a, b) {
  const pd = (px, py, w) => { const p = projectOnWall(w, px, py); return p.dist; };
  const ah = Math.abs(a.y1 - a.y2) < 0.02, bh = Math.abs(b.y1 - b.y2) < 0.02;
  if (ah !== bh) { const H = ah ? a : b, V = ah ? b : a; const x = V.x1, y = H.y1; if (x >= Math.min(H.x1, H.x2) - 0.01 && x <= Math.max(H.x1, H.x2) + 0.01 && y >= Math.min(V.y1, V.y2) - 0.01 && y <= Math.max(V.y1, V.y2) + 0.01) return 0; }
  return Math.min(pd(a.x1, a.y1, b), pd(a.x2, a.y2, b), pd(b.x1, b.y1, a), pd(b.x2, b.y2, a));
}
// Drop stray bits (text, furniture symbols) that are not connected to the main walls.
export function removeStrays(plan) {
  const W = plan.walls, n = W.length; if (n < 3) return 0;
  const par = W.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i]));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (segDist(W[i], W[j]) < Math.max(W[i].t, W[j].t) + 0.25) par[find(i)] = find(j);
  const len = {}, bb = {};
  W.forEach((w, i) => { const r = find(i); len[r] = (len[r] || 0) + wallLen(w); const q = bb[r] || (bb[r] = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }); q.x0 = Math.min(q.x0, w.x1, w.x2); q.x1 = Math.max(q.x1, w.x1, w.x2); q.y0 = Math.min(q.y0, w.y1, w.y2); q.y1 = Math.max(q.y1, w.y1, w.y2); });
  const max = Math.max(...Object.values(len));
  const stray = r => len[r] < max * 0.15 && Math.hypot(bb[r].x1 - bb[r].x0, bb[r].y1 - bb[r].y0) < 2.5;
  const keep = W.filter((w, i) => !stray(find(i)));
  const removed = n - keep.length;
  if (removed) { const ids = new Set(keep.map(w => w.id)); plan.walls = keep; plan.openings = plan.openings.filter(o => ids.has(o.wall)); }
  return removed;
}
// Join wall pieces on the same line across gaps (gaps become doors/windows), and run dangling ends into the next wall.
export function closeGaps(plan, maxGap = 2.6) {
  let fixes = 0;
  const b = bounds(plan);
  const isH = w => Math.abs(w.y1 - w.y2) < 0.03, isV = w => Math.abs(w.x1 - w.x2) < 0.03;
  const flip = w => { [w.x1, w.x2] = [w.x2, w.x1]; [w.y1, w.y2] = [w.y2, w.y1]; const L = wallLen(w); for (const o of plan.openings) if (o.wall === w.id) o.pos = L - o.pos; };
  for (const w of plan.walls) { if (isH(w)) { w.y2 = w.y1 = (w.y1 + w.y2) / 2; if (w.x1 > w.x2) flip(w); } else if (isV(w)) { w.x2 = w.x1 = (w.x1 + w.x2) / 2; if (w.y1 > w.y2) flip(w); } }
  const outer = (horiz, c) => horiz ? Math.min(Math.abs(c - b.y0), Math.abs(c - b.y1)) < 0.35 : Math.min(Math.abs(c - b.x0), Math.abs(c - b.x1)) < 0.35;
  for (const horiz of [true, false]) {
    const list = plan.walls.filter(horiz ? isH : isV);
    const lines = [];
    for (const w of list) { const c = horiz ? w.y1 : w.x1; let L = lines.find(l => Math.abs(l.c - c) < 0.12); if (!L) lines.push(L = { c, ws: [] }); L.ws.push(w); }
    for (const L of lines) {
      L.ws.sort((p, q) => (horiz ? p.x1 - q.x1 : p.y1 - q.y1));
      let A = L.ws[0];
      for (let k = 1; k < L.ws.length; k++) {
        const B = L.ws[k], aEnd = horiz ? A.x2 : A.y2, bStart = horiz ? B.x1 : B.y1, bEnd = horiz ? B.x2 : B.y2, g = bStart - aEnd;
        if (g > maxGap) { A = B; continue; }
        const aStart = horiz ? A.x1 : A.y1;
        for (const o of plan.openings) if (o.wall === B.id) { o.wall = A.id; o.pos += bStart - aStart; }
        if (g > 0.25) {
          const ext = outer(horiz, L.c), type = ext ? (g >= 0.5 ? 'window' : null) : (g <= 1.25 ? 'door' : 'opening');
          if (type) plan.openings.push({ id: uid(), wall: A.id, pos: aEnd - aStart + g / 2, w: +g.toFixed(2), type, style: type === 'door' ? 'panel' : type === 'window' ? 'sliding' : undefined });
        }
        if (horiz) A.x2 = Math.max(aEnd, bEnd); else A.y2 = Math.max(aEnd, bEnd);
        A.t = Math.max(A.t, B.t); plan.walls = plan.walls.filter(w => w !== B); fixes++;
      }
    }
  }
  // dangling ends
  const near = (x, y, self) => plan.walls.some(w => w !== self && projectOnWall(w, x, y).dist < Math.max(w.t, self.t) / 2 + 0.12);
  for (const w of plan.walls) {
    const horiz = isH(w), vert = isV(w); if (!horiz && !vert) continue;
    for (const end of [1, 2]) {
      const x = w['x' + end], y = w['y' + end]; if (near(x, y, w)) continue;
      const dir = end === 1 ? -1 : 1; let best = null, bd = 1e9;
      for (const p of plan.walls) {
        if (p === w) continue;
        if (horiz && isV(p) && y >= Math.min(p.y1, p.y2) - 0.1 && y <= Math.max(p.y1, p.y2) + 0.1) { const d = (p.x1 - x) * dir; if (d > 0 && d < 1.6 && d < bd) { bd = d; best = p; } }
        if (vert && isH(p) && x >= Math.min(p.x1, p.x2) - 0.1 && x <= Math.max(p.x1, p.x2) + 0.1) { const d = (p.y1 - y) * dir; if (d > 0 && d < 1.6 && d < bd) { bd = d; best = p; } }
      }
      if (!best) continue;
      const L0 = wallLen(w), gap = bd - best.t / 2;
      if (end === 1) { for (const o of plan.openings) if (o.wall === w.id) o.pos += bd; }
      if (horiz) w['x' + end] = best.x1; else w['y' + end] = best.y1;
      if (gap > 0.6 && !outer(horiz, horiz ? w.y1 : w.x1)) { const L = wallLen(w), ow = Math.min(0.9, gap - 0.1); plan.openings.push({ id: uid(), wall: w.id, pos: end === 1 ? best.t / 2 + gap / 2 : L - best.t / 2 - gap / 2, w: +ow.toFixed(2), type: 'door', style: 'panel' }); }
      fixes++;
    }
  }
  return fixes;
}
