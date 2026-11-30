// Wall detection for floor-plan images.
// Finds thick, straight, horizontal/vertical strokes (walls), joins them at
// corners, and turns gaps in a wall line into door/window openings.
// Works in image pixels; the caller converts to metres.

export function detectPlan(imageData) {
  const { width: W, height: H, data } = imageData;
  const N = W * H;
  const gray = new Uint8Array(N);
  const hist = new Uint32Array(256);
  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const a = data[p + 3] / 255;
    const v = Math.round((0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) * a + 255 * (1 - a));
    gray[i] = v; hist[v]++;
  }
  const T = Math.min(otsu(hist, N), 190);
  const ink = new Uint8Array(N);
  for (let i = 0; i < N; i++) ink[i] = gray[i] < T ? 1 : 0;

  // Stroke thickness: run lengths across strokes, both directions.
  const rh = new Float64Array(121);
  runHistogram(ink, W, H, rh);
  let max = 0;
  for (let l = 3; l <= 120; l++) max = Math.max(max, rh[l]);
  if (max === 0) return empty(W, H);
  let tMin = 0, tMax = 0;
  for (let l = 3; l <= 120; l++) if (rh[l] >= 0.3 * max) { if (!tMin) tMin = l; tMax = l; }
  // Smooth: real walls show as a cluster, so take the strongest bin near tMin.
  tMin = Math.max(3, tMin);
  const r = Math.max(1, Math.floor(tMin * 0.4));
  const wallMask = openMask(ink, W, H, r);

  const Lmin = Math.max(2.5 * tMin, 1.4 * tMax, 14);
  const Hm = runMask(wallMask, W, H, Lmin, true);
  const Vm = runMask(wallMask, W, H, Lmin, false);
  let hs = components(Hm, W, H, true, Lmin, tMin);
  let vs = components(Vm, W, H, false, Lmin, tMin);

  // Real wall thickness from the found pieces (length-weighted lower quartile),
  // since thin text strokes can fool the first estimate.
  const all = hs.concat(vs).sort((p, q) => p.t - q.t);
  const totalLen = all.reduce((n, s) => n + (s.b - s.a), 0);
  let acc = 0, tW = tMin;
  for (const s of all) { acc += s.b - s.a; if (acc >= totalLen * 0.25) { tW = Math.max(tMin, s.t); break; } }
  hs = hs.filter(s => s.t >= 0.55 * tW);
  vs = vs.filter(s => s.t >= 0.55 * tW);
  tMin = tW;

  const openings = [];
  const gapMax = 22 * tMin, gapMin = 1.6 * tMin;
  hs = mergeLine(hs, tMin, gapMin, gapMax, openings, true, ink, W);
  vs = mergeLine(vs, tMin, gapMin, gapMax, openings, false, ink, W);

  // Join ends to the perpendicular wall's centre line.
  snapEnds(hs, vs, true);
  snapEnds(vs, hs, false);
  // A free end with a wall a little further on: that gap is an opening.
  endGaps(hs, vs, true, gapMin, gapMax, openings, ink, W);
  endGaps(vs, hs, false, gapMin, gapMax, openings, ink, W);

  const walls = [];
  for (const s of hs) if (s.b - s.a >= 2.2 * tMin) walls.push({ x1: s.a, y1: s.c, x2: s.b, y2: s.c, t: s.t });
  for (const s of vs) if (s.b - s.a >= 2.2 * tMin) walls.push({ x1: s.c, y1: s.a, x2: s.c, y2: s.b, t: s.t });

  // Scale guess: the most common thick wall is 230 mm; empty gaps are doors of ~0.9 m.
  const thick = walls.map(w => w.t).sort((a, b) => a - b);
  const tOuter = thick.length ? thick[Math.floor(thick.length * 0.85)] : tMax;
  let ppm = tOuter / 0.23;
  const doors = openings.filter(o => !o.marked).map(o => o.w).sort((a, b) => a - b);
  if (doors.length >= 2) {
    const med = doors[Math.floor(doors.length / 2)];
    const p2 = med / 0.9;
    if (p2 > ppm * 0.45 && p2 < ppm * 2.2) ppm = p2;
  }
  for (const o of openings) {
    const m = o.w / ppm;
    o.type = o.marked ? 'window' : (m > 1.35 ? 'opening' : 'door');
  }
  return { w: W, h: H, walls, openings, ppm, tMin, tMax };
}

function empty(W, H) { return { w: W, h: H, walls: [], openings: [], ppm: 50, tMin: 0, tMax: 0 }; }

function otsu(hist, total) {
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, th = 128;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; th = i; }
  }
  return th + 1;
}

function runHistogram(m, W, H, out) {
  for (let y = 0; y < H; y++) {
    let run = 0;
    for (let x = 0; x <= W; x++) {
      const v = x < W ? m[y * W + x] : 0;
      if (v) run++; else if (run) { if (run <= 120) out[run]++; run = 0; }
    }
  }
  for (let x = 0; x < W; x++) {
    let run = 0;
    for (let y = 0; y <= H; y++) {
      const v = y < H ? m[y * W + x] : 0;
      if (v) run++; else if (run) { if (run <= 120) out[run]++; run = 0; }
    }
  }
}

// Morphological opening with a (2r+1) square: removes strokes thinner than the walls.
function openMask(m, W, H, r) {
  const k = 2 * r + 1, full = k * k;
  const er = new Uint8Array(W * H);
  const S = integral(m, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!m[y * W + x]) continue;
    if (x < r || y < r || x + r >= W || y + r >= H) continue;
    er[y * W + x] = boxSum(S, W, H, x - r, y - r, x + r, y + r) === full ? 1 : 0;
  }
  const S2 = integral(er, W, H), out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    out[y * W + x] = boxSum(S2, W, H, x - r, y - r, x + r, y + r) > 0 ? 1 : 0;
  return out;
}
function integral(m, W, H) {
  const S = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) { row += m[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; }
  }
  return S;
}
function boxSum(S, W, H, x0, y0, x1, y1) {
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
  if (x0 > x1 || y0 > y1) return 0;
  const w = W + 1;
  return S[(y1 + 1) * w + x1 + 1] - S[y0 * w + x1 + 1] - S[(y1 + 1) * w + x0] + S[y0 * w + x0];
}

function runMask(m, W, H, L, horiz) {
  const out = new Uint8Array(W * H);
  const A = horiz ? H : W, B = horiz ? W : H;
  for (let a = 0; a < A; a++) {
    let start = -1;
    for (let b = 0; b <= B; b++) {
      const i = horiz ? a * W + b : b * W + a;
      const v = b < B ? m[i] : 0;
      if (v && start < 0) start = b;
      if (!v && start >= 0) {
        if (b - start >= L) for (let k = start; k < b; k++) out[horiz ? a * W + k : k * W + a] = 1;
        start = -1;
      }
    }
  }
  return out;
}

// Connected pieces of a run mask -> segments {a,b: extent along, c: centre across, t: thickness}
function components(m, W, H, horiz, Lmin, tMin) {
  const seen = new Uint8Array(W * H), segs = [], stack = [];
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || seen[i]) continue;
    let minA = 1e9, maxA = -1, sumC = 0, n = 0;
    stack.push(i); seen[i] = 1;
    while (stack.length) {
      const j = stack.pop(), x = j % W, y = (j / W) | 0;
      const along = horiz ? x : y, across = horiz ? y : x;
      if (along < minA) minA = along; if (along > maxA) maxA = along;
      sumC += across; n++;
      if (x > 0 && m[j - 1] && !seen[j - 1]) { seen[j - 1] = 1; stack.push(j - 1); }
      if (x < W - 1 && m[j + 1] && !seen[j + 1]) { seen[j + 1] = 1; stack.push(j + 1); }
      if (y > 0 && m[j - W] && !seen[j - W]) { seen[j - W] = 1; stack.push(j - W); }
      if (y < H - 1 && m[j + W] && !seen[j + W]) { seen[j + W] = 1; stack.push(j + W); }
    }
    const len = maxA - minA + 1, t = n / len;
    if (len >= Lmin && t >= 0.6 * tMin && t <= len) segs.push({ a: minA, b: maxA + 1, c: sumC / n, t });
  }
  return segs;
}

// Merge pieces on the same line; gaps of door/window size become openings.
function mergeLine(segs, tMin, gapMin, gapMax, openings, horiz, ink, W) {
  segs.sort((p, q) => p.c - q.c || p.a - q.a);
  const lines = [];
  for (const s of segs) {
    const L = lines.find(l => Math.abs(l.c - s.c) < Math.max(l.t, s.t) * 0.5);
    if (L) { L.items.push(s); L.c = (L.c * L.n + s.c) / (L.n + 1); L.n++; L.t = Math.max(L.t, s.t); }
    else lines.push({ c: s.c, t: s.t, n: 1, items: [s] });
  }
  const out = [];
  for (const L of lines) {
    L.items.sort((p, q) => p.a - q.a);
    let cur = { ...L.items[0], c: L.c };
    for (let k = 1; k < L.items.length; k++) {
      const s = L.items[k], gap = s.a - cur.b;
      if (gap <= 0.5 * tMin) { cur.b = Math.max(cur.b, s.b); cur.t = (cur.t + s.t) / 2; continue; }
      if (gap >= gapMin && gap <= gapMax) {
        const mid = (cur.b + s.a) / 2, t = Math.max(cur.t, s.t);
        openings.push(makeOpening(horiz, mid, L.c, gap, t, cur.b, s.a, ink, W));
        cur.b = Math.max(cur.b, s.b); cur.t = (cur.t + s.t) / 2; continue;
      }
      out.push(cur); cur = { ...s, c: L.c };
    }
    out.push(cur);
  }
  return out;
}

function makeOpening(horiz, mid, c, gap, t, from, to, ink, W) {
  // Window symbols are thin lines drawn inside the gap; doors leave it empty.
  let dark = 0, tot = 0;
  const half = Math.max(1, Math.floor(t / 2) - 1);
  for (let a = Math.ceil(from) + 1; a < to - 1; a++) for (let d = -half; d <= half; d++) {
    const x = horiz ? a : Math.round(c + d), y = horiz ? Math.round(c + d) : a;
    if (x < 0 || y < 0 || x >= W) continue;
    tot++; if (ink[y * W + x]) dark++;
  }
  const marked = tot > 0 && dark / tot > 0.1;
  return horiz ? { x: mid, y: c, w: gap, horiz: true, marked } : { x: c, y: mid, w: gap, horiz: false, marked };
}

function snapEnds(segs, perp, horiz) {
  for (const s of segs) {
    for (const end of ['a', 'b']) {
      const v = s[end];
      let best = null, bd = 1e9;
      for (const p of perp) {
        const tol = 1.5 * Math.max(s.t, p.t);
        if (s.c < p.a - tol || s.c > p.b + tol) continue;
        const d = Math.abs(p.c - v);
        if (d < tol && d < bd) { bd = d; best = p; }
      }
      if (best) s[end] = best.c;
    }
  }
}

function endGaps(segs, perp, horiz, gapMin, gapMax, openings, ink, W) {
  for (const s of segs) {
    for (const end of ['a', 'b']) {
      const v = s[end], dir = end === 'a' ? -1 : 1;
      if (perp.some(p => Math.abs(p.c - v) < 0.5 && s.c >= p.a - p.t && s.c <= p.b + p.t)) continue;
      let best = null, bd = 1e9;
      for (const p of perp) {
        if (s.c < p.a - p.t || s.c > p.b + p.t) continue;
        const gap = (p.c - v) * dir - p.t / 2;
        if (gap >= gapMin && gap <= gapMax && gap < bd) { bd = gap; best = p; }
      }
      if (!best) continue;
      const edge = best.c - dir * best.t / 2;
      const from = Math.min(v, edge), to = Math.max(v, edge);
      openings.push(makeOpening(horiz, (from + to) / 2, s.c, to - from, s.t, from, to, ink, W));
      s[end] = best.c;
    }
  }
}
