import { detectPlan } from './detect.js';
import { uid, wallLen, projectOnWall, planFromDetection, planFromRooms, computeRooms, bounds, wallPieces, estimate, vastu, vastuItems, vastuScore, zoneOf, roomFinish, FLOORS, WALL_FINISHES, OPENING_PRICES, SQFT } from './geom.js';
import { createViewer, CATALOG, itemOpts, WOOD, FRAME, CURTAIN, DOOR_STYLES, WINDOW_STYLES, GRILLS } from './scene.js';

const ARTIFACT_URL = 'https://claude.ai/artifact/5ZFugbD9otGQqZcrrfSmp9';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
const sqft = m2 => Math.round(m2 * SQFT).toLocaleString('en-IN');
let toastT = 0;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }

// ---------------- project model ----------------
function newProject() {
  return {
    v: 1, id: uid(), name: 'My dream home', createdAt: Date.now(), updatedAt: 0,
    wallH: 3, north: 0, walls: [], openings: [], labels: [], furniture: [],
    finishes: { wall: '#efe8dc', exterior: '#e9e2d6', floor: 'vitrified', floors: {}, rooms: {} },
    rates: { floor: Object.fromEntries(Object.entries(FLOORS).map(([k, v]) => [k, v.rate])), wall: {}, exterior: 30 },
    img: null, thumb: '', sharedFrom: null, sharedAs: null,
  };
}
function normalise(p) {
  const n = newProject();
  const out = { ...n, ...p, finishes: { ...n.finishes, ...(p.finishes || {}) }, rates: { ...n.rates, ...(p.rates || {}) } };
  out.rates.floor = { ...n.rates.floor, ...(p.rates?.floor || {}) };
  for (const k of ['walls', 'openings', 'labels', 'furniture']) out[k] = Array.isArray(p[k]) ? p[k] : [];
  out.walls = out.walls.filter(w => [w.x1, w.y1, w.x2, w.y2, w.t].every(Number.isFinite));
  out.finishes.rooms ||= {}; out.rates.wall ||= {};
  const MIG = { bed_double: ['bed', { size: 'king' }], bed_single: ['bed', { size: 'single' }], sofa3: ['sofa', { variant: '3' }], dining6: ['dining', { seats: '6' }], dining4: ['dining', { seats: '4' }] };
  out.furniture = out.furniture.map(f => MIG[f.type] ? { ...f, type: MIG[f.type][0], o: { ...MIG[f.type][1], ...(f.o || {}) } } : f).filter(f => CATALOG[f.type] && Number.isFinite(f.x) && Number.isFinite(f.z));
  return out;
}
let P = newProject(), roomsInfo = { rooms: [] }, dirty = false;
function changed(what) {
  dirty = true; $('#saveState').textContent = 'Unsaved';
  if (what !== 'furniture' && what !== 'finish') roomsInfo = computeRooms(P);
  updateFixStats();
  if (current === 'design') refreshDesign(what);
}

// ---------------- screens ----------------
let current = 'home';
function show(name) {
  current = name;
  for (const s of ['home', 'fix', 'design']) $('#' + s).hidden = s !== name;
  $$('.steps button').forEach(b => b.setAttribute('aria-current', String(b.dataset.go === name)));
  $('#projBar').hidden = name === 'home';
  const has = P.walls.length > 0;
  $('.steps [data-go=fix]').disabled = !has && name === 'home';
  $('.steps [data-go=design]').disabled = !has;
  if (name === 'fix') { requestAnimationFrame(() => { sizeCanvas(); fit(); draw(); }); }
  if (name === 'design') enterDesign();
  if (name === 'home') renderHomeLists();
}
$$('.steps button').forEach(b => b.onclick = () => !b.disabled && show(b.dataset.go));
$('#goHome').onclick = () => show('home');
$('#projName').oninput = e => { P.name = e.target.value.slice(0, 80); changed('finish'); };

// ---------------- upload + detection ----------------
const fileIn = $('#fileIn'), drop = $('#drop');
fileIn.onchange = () => fileIn.files[0] && startFromFile(fileIn.files[0]);
['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) startFromFile(f); });
$('#sampleBtn').onclick = async () => {
  try { const b = await (await fetch('sample-plan.jpg')).blob(); startFromFile(b, true); }
  catch { toast('Could not load the sample plan.'); }
};

let detCanvas = null, lastDet = null;
async function loadImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.decoding = 'async'; img.src = url; await img.decode(); return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}
function busy(text, skip) {
  $('#busy').hidden = !text; $('#busyText').textContent = text || '';
  const b = $('#busySkip'); b.hidden = !skip; b.onclick = skip || null;
}
async function startFromFile(blob, isSample = false) {
  if (!/^image\/(png|jpe?g|webp|gif|bmp)/.test(blob.type || 'image/jpeg')) { toast('Please choose an image file (JPG, PNG or WebP).'); return; }
  if (dirty && P.walls.length && !(await confirmBox('Start a new home? Unsaved changes to “' + P.name + '” will be lost.'))) return;
  let img;
  try { img = await loadImage(blob); } catch { toast('That image could not be opened.'); return; }
  P = newProject(); hist = []; fut = []; sel = null; dirty = true;
  $('#projName').value = P.name;
  show('fix'); busy('Finding walls, doors and windows…');
  await new Promise(r => setTimeout(r, 30));
  // detection canvas (max 1600 px), underlay (max 1100 px)
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const W = Math.round(img.naturalWidth * k), H = Math.round(img.naturalHeight * k);
  detCanvas = document.createElement('canvas'); detCanvas.width = W; detCanvas.height = H;
  const dx = detCanvas.getContext('2d', { willReadFrequently: true });
  dx.fillStyle = '#fff'; dx.fillRect(0, 0, W, H); dx.drawImage(img, 0, 0, W, H);
  const det = detectPlan(dx.getImageData(0, 0, W, H));
  lastDet = det;
  let ppm = det.ppm;
  if (isSample) ppm = 70 * k;
  const ku = Math.min(1, 1100 / Math.max(W, H));
  const uc = document.createElement('canvas'); uc.width = Math.round(W * ku); uc.height = Math.round(H * ku);
  uc.getContext('2d').drawImage(detCanvas, 0, 0, uc.width, uc.height);
  P.img = { url: uc.toDataURL('image/jpeg', 0.6), w: uc.width, h: uc.height, ppm: ppm * ku };
  underlay = null;
  det.openings.forEach((o, i) => (o.n = i + 1));
  const g = planFromDetection(det, ppm);
  P.walls = g.walls; P.openings = g.openings;
  if (isSample) {
    P.name = 'Sample 2BHK'; $('#projName').value = P.name;
    const L = [['Bedroom 1', 265, 272], ['Living / Dining', 580, 454], ['Kitchen', 860, 230], ['Bedroom 2', 860, 671], ['Toilet', 195, 706], ['Pooja', 370, 545]];
    P.labels = L.map(([name, x, y]) => ({ id: uid(), name, x: x * k / ppm, y: y * k / ppm }));
  }
  roomsInfo = computeRooms(P);
  busy('');
  sizeCanvas(); fit(); draw(); updateFixStats();
  if (!P.walls.length) setHint('No walls were found automatically. Try “Read the plan with Claude”, or draw walls with the Wall tool.');
  else setHint(`Found ${P.walls.length} walls and ${P.openings.length} doors and windows. Check them against your drawing, then press “Build my 3D home”.`);
  if (isSample) return;
  if (uploadKind === 'sketch' || P.walls.length < 5) {
    if (caps.sample) { if (uploadKind !== 'sketch') toast('This looks like a sketch, so Claude will read the sizes written on it.', 3500); runSketch({ canvas: detCanvas }); }
    else if (uploadKind === 'sketch') setHint('Claude is needed to read hand sketches and it is not available here. Draw the walls with the Wall tool instead.');
    else runAI(true);
  } else runAI(true);
}

// ---------------- hand sketch / description -> layout ----------------
let uploadKind = 'plan';
$$('.seg [data-kind]').forEach(b => b.onclick = () => {
  uploadKind = b.dataset.kind;
  $$('.seg [data-kind]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
  $('#dropTitle').textContent = uploadKind === 'sketch' ? 'Drop a photo of your sketch' : 'Drop your floor plan here';
  $('#dropSub').textContent = uploadKind === 'sketch' ? 'Take the photo from straight above in good light. Write each room’s size, like 12×10 ft or 3.6×3 m.' : 'JPG, PNG or WebP. For a PDF, take a screenshot of the page.';
});
const EXAMPLES = {
  1: '1BHK flat, about 550 sq ft. Living room 14×11 ft, bedroom 12×11 ft with attached toilet 7×5 ft, kitchen 9×7 ft, small balcony off the living room. Main door opens into the living room.',
  2: '30×40 ft plot, east facing. 2BHK: living 15×12 ft, dining 10×10, kitchen 10×8, master bedroom 14×12 with attached toilet, second bedroom 12×10, common toilet 7×5, pooja room 5×5, small balcony.',
  3: '3BHK villa, north facing, about 1600 sq ft. Large living and dining 24×14 ft, kitchen 12×10 with utility, master bedroom 15×13 with toilet and dressing, two bedrooms 12×11 each, common toilet, pooja room in the north-east, study 10×9.',
};
$$('[data-ex]').forEach(b => b.onclick = () => { $('#descIn').value = EXAMPLES[b.dataset.ex]; $('#descIn').focus(); });
$('#descForm').onsubmit = async e => {
  e.preventDefault(); const t = $('#descIn').value.trim(); if (t.length < 10) { toast('Describe your home in a sentence or two.'); return; }
  if (!caps.sample) { toast(capsReady ? 'Claude is not available in this view.' : 'Still connecting to Claude, try again in a moment.'); return; }
  if (dirty && P.walls.length && !(await confirmBox('Start a new home? Unsaved changes to “' + P.name + '” will be lost.'))) return;
  P = newProject(); hist = []; fut = []; sel = null; detCanvas = null; lastDet = null; underlay = null; dirty = true; roomsInfo = computeRooms(P);
  $('#projName').value = P.name; show('fix');
  runSketch({ text: t.slice(0, 1500) });
};
$('#sketchBtn').onclick = () => detCanvas ? runSketch({ canvas: detCanvas }) : toast('Upload a sketch first.');
function layoutJSON(withBox) {
  return '{"rooms":[{"name":"Living Room","x":0,"y":0,"w":4.5,"h":3.6}],"doors":[{"x":2.2,"y":3.6,"w":1.0,"main":true}],"windows":[{"x":0,"y":1.8,"w":1.5}],"northDegrees":null,"notes":"one short sentence"' + (withBox ? ',"box":{"x0":0.1,"y0":0.1,"x1":0.9,"y1":0.9}' : '') + '}';
}
const LAYOUT_RULES = `Rules:
- rooms are axis-aligned rectangles in metres. x to the right, y downwards, origin at the top-left outside corner of the house. Rooms that touch share an edge exactly (same coordinate), and together they fill the house without gaps or overlaps; include passages, stairs or open areas as rooms so there are no holes.
- An open living and dining area with no wall between them is one room.
- doors and windows: the centre point on a room edge, in the same metres, and width in metres. Mark the main entrance with "main": true. Every room needs at least one door; give rooms on an outside wall at least one window.
- Room names in Title Case, like "Master Bedroom", "Kitchen", "Toilet", "Pooja", "Living Room".
- northDegrees: the direction north points on your layout, in degrees clockwise from the top of the layout; null if unknown.`;
async function runSketch(src) {
  if (!caps.sample) { toast('Claude is not available in this view.'); return false; }
  const ctl = new AbortController();
  busy(src.text ? 'Claude is drawing a layout from your description. This can take a minute.' : 'Claude is reading your sketch and the sizes written on it. This can take a minute.', () => ctl.abort());
  try {
    const opts = { modelTier: 'complex', signal: ctl.signal, cache: false };
    let prompt;
    if (src.text) {
      prompt = 'Design a practical Indian home floor plan for this brief:\n<brief>\n' + src.text + '\n</brief>\n' +
        'Use the sizes given (1 ft = 0.3048 m). Where sizes are missing use sensible Indian sizes (bedroom about 3.0×3.6 m, toilet 1.5×2.4 m, kitchen 2.4×3.0 m). Keep the footprint compact. If a plot size is given, fit inside it leaving about 1.5 m in front. If the facing is given ("east facing" means the main door and road face east), put the main door on the bottom edge of the layout and set northDegrees to match.\n' +
        'Reply with only one JSON object like:\n' + layoutJSON(false) + '\n' + LAYOUT_RULES;
    } else {
      const c = src.canvas, k = Math.min(1, 1600 / Math.max(c.width, c.height)), cc = document.createElement('canvas');
      cc.width = Math.round(c.width * k); cc.height = Math.round(c.height * k); cc.getContext('2d').drawImage(c, 0, 0, cc.width, cc.height);
      const lim = await caps.sample.limits().catch(() => null); if (!lim?.images) throw { code: 'images_unavailable' };
      opts.images = [await new Promise(r => cc.toBlob(r, 'image/jpeg', 0.88))];
      prompt = 'This image is a floor plan, probably drawn by hand on paper, with room sizes written on it (like 12\'×10\', 12x10 ft, 3.6×3 m or 3600×3000 mm). Work out the real layout in metres from the written sizes; where a size is missing, estimate it from the drawing\'s proportions and the sizes of neighbouring rooms. Read the room names written in each room.\n' +
        'Reply with only one JSON object like:\n' + layoutJSON(true) + '\n' + LAYOUT_RULES + '\n- box: where the outer edge of the drawn house sits in the image, as fractions of the image width and height.';
    }
    const res = await caps.sample.json(prompt, opts);
    if (!res || !Array.isArray(res.rooms)) throw { code: 'invalid_json' };
    const g = planFromRooms(res.rooms.slice(0, 40), Array.isArray(res.doors) ? res.doors : [], Array.isArray(res.windows) ? res.windows : []);
    if (!g || !g.walls.length) throw { code: 'empty' };
    pushHist();
    P.walls = g.walls; P.openings = g.openings; P.labels = g.labels; P.furniture = [];
    const nd = Number(res.northDegrees); if (res.northDegrees != null && Number.isFinite(nd)) P.north = ((Math.round(nd) % 360) + 360) % 360;
    const b = bounds(P), bx = res.box;
    if (P.img && bx && [bx.x0, bx.y0, bx.x1, bx.y1].every(v => Number.isFinite(+v)) && +bx.x1 > +bx.x0 && +bx.y1 > +bx.y0) {
      const ppx = ((+bx.x1 - +bx.x0) * P.img.w) / Math.max(0.5, b.w), ppy = ((+bx.y1 - +bx.y0) * P.img.h) / Math.max(0.5, b.h);
      P.img.ppm = (ppx + ppy) / 2; P.img.ox = b.x0 - (+bx.x0) * P.img.w / P.img.ppm; P.img.oy = b.y0 - (+bx.y0) * P.img.h / P.img.ppm;
    }
    roomsInfo = computeRooms(P); busy(''); sizeCanvas(); fit(); draw(); changed('ai');
    const note = String(res.notes || '').slice(0, 200);
    setHint(`Claude made ${roomsInfo.rooms.length} rooms.${note ? ' ' + note : ''} Check the sizes, fix anything with the tools, then press “Build my 3D home”.`);
    $('#aiNote').textContent = 'Room names came from Claude. Click a name with the Room name tool to change it.';
    return true;
  } catch (e) {
    busy('');
    const c = e?.code;
    const msg = c === 'cancelled' ? 'Stopped.' : c === 'not_granted' || c === 'sampling_disabled' ? 'Claude was not allowed here.' : c === 'rate_limited' ? 'Claude is busy right now. Try again in a little while.' : c === 'images_unavailable' ? 'Claude cannot look at images in this view.' : 'Claude could not make a layout from that. Try a clearer photo or write the sizes more clearly.';
    toast(msg, 4500); if (!P.walls.length) setHint(msg + ' You can also draw walls yourself with the Wall tool.');
    return false;
  }
}

// ---------------- Claude: read labels, classify openings, scale ----------------
const caps = { db: null, user: null, sample: null, downloads: null };
let me = null, canWrite = null, capsReady = false;
async function runAI(auto = false) {
  if (!detCanvas && P.img?.url) {
    try {
      const im = await loadImage(await (await fetch(P.img.url)).blob());
      detCanvas = document.createElement('canvas'); detCanvas.width = P.img.w; detCanvas.height = P.img.h;
      detCanvas.getContext('2d').drawImage(im, 0, 0, P.img.w, P.img.h); lastDet = { openings: [] };
    } catch { detCanvas = null; }
  }
  if (!detCanvas) { toast('This home has no plan image to read.'); return; }
  if (!caps.sample) { if (!auto) toast(capsReady ? 'Claude is not available in this view.' : 'Still connecting to Claude, try again in a moment.'); $('#aiNote').textContent = 'Claude is not available here, so name your rooms with the Room name tool.'; return; }
  const ctl = new AbortController();
  busy('Claude is reading your plan: room names, doors, windows and size. This can take up to a minute.', () => ctl.abort());
  try {
    const lim = await caps.sample.limits().catch(() => null);
    if (!lim?.images) throw { code: 'images_unavailable' };
    const W = detCanvas.width, H = detCanvas.height;
    const k = Math.min(1, 1400 / Math.max(W, H));
    const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
    const x = c.getContext('2d'); x.drawImage(detCanvas, 0, 0, c.width, c.height);
    const det = lastDet, few = P.walls.length < 4;
    x.font = 'bold 15px Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const o of det.openings) {
      const cx = o.x * k, cy = o.y * k;
      x.fillStyle = '#e0201b'; x.beginPath(); x.arc(cx, cy, 11, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillText(String(o.n), cx, cy + 1);
    }
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    const prompt = `This image is an architectural floor plan. ${det.openings.length ? 'Small red numbered circles mark gaps found in its walls.' : ''}
Reply with only one JSON object, no other text:
{"rooms":[{"name":"Bedroom","x":0.31,"y":0.42}],"openings":{"1":"door"},"overallWidthMeters":null,"northDegrees":null${few ? ',"walls":[{"x1":0.1,"y1":0.1,"x2":0.9,"y2":0.1,"outer":true}]' : ''}}
Rules:
- rooms: every labelled room or clear space. "name" is the label as written, in Title Case (e.g. "Master Bedroom", "Kitchen", "Toilet", "Pooja", "Living Room"). x and y are the label's position as a fraction of the image width and height (0 to 1).
- openings: for each red number, "door", "window" or "opening" (a gap with no door leaf). Use {} if there are no numbers.
- overallWidthMeters: the building's total outside width, left to right, if dimensions are written on the plan (convert feet and inches to metres); otherwise null.
- northDegrees: if a north arrow is drawn, the direction it points, in degrees clockwise from straight up; otherwise null.${few ? `
- walls: the plan's walls as straight centre lines, as fractions of the image width and height. "outer" is true for outside walls.` : ''}`;
    const res = await caps.sample.json(prompt, { images: [blob], modelTier: 'default', signal: ctl.signal });
    applyAI(res, k);
    busy('');
  } catch (e) {
    busy('');
    const code = e?.code;
    if (code === 'cancelled') { toast('Skipped. You can name rooms with the Room name tool.'); return; }
    const msg = code === 'not_granted' || code === 'sampling_disabled' ? 'Claude was not allowed here, so name rooms with the Room name tool.'
      : code === 'rate_limited' ? 'Claude is busy right now. Try again in a little while.'
        : code === 'images_unavailable' ? 'Claude cannot look at images in this view. Name rooms with the Room name tool.'
          : 'Claude could not read this plan. Name rooms with the Room name tool, or try again.';
    $('#aiNote').textContent = msg; toast(msg, 4000);
  }
}
function applyAI(res, k) {
  if (!res || typeof res !== 'object') throw { code: 'invalid' };
  pushHist();
  const det = lastDet, W = detCanvas.width, H = detCanvas.height;
  const ppmDet = P.img.ppm * W / P.img.w; // detector px per metre
  // AI walls when the detector found too little
  if (Array.isArray(res.walls) && P.walls.length < 4) {
    const ws = [];
    for (const w of res.walls.slice(0, 200)) {
      let [x1, y1, x2, y2] = [w.x1, w.y1, w.x2, w.y2].map(Number); if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
      x1 *= W; x2 *= W; y1 *= H; y2 *= H;
      if (Math.abs(y2 - y1) < Math.abs(x2 - x1) * 0.12) y1 = y2 = (y1 + y2) / 2;
      else if (Math.abs(x2 - x1) < Math.abs(y2 - y1) * 0.12) x1 = x2 = (x1 + x2) / 2;
      const ox = P.img.ox || 0, oy = P.img.oy || 0;
      ws.push({ id: uid(), x1: ox + x1 / ppmDet, y1: oy + y1 / ppmDet, x2: ox + x2 / ppmDet, y2: oy + y2 / ppmDet, t: w.outer ? 0.23 : 0.115 });
    }
    if (ws.length) { P.walls = ws; P.openings = []; }
  }
  // opening types
  if (res.openings && typeof res.openings === 'object') {
    for (const o of P.openings) { const t = res.openings[String(o.n)]; if (['door', 'window', 'opening'].includes(t)) o.type = t; }
  }
  // scale from overall width
  const ow = Number(res.overallWidthMeters);
  if (Number.isFinite(ow) && ow > 2 && ow < 200 && P.walls.length) {
    const b = bounds(P), outerT = Math.max(...P.walls.map(w => w.t));
    const cur = b.w + outerT, f = ow / cur;
    if (f > 0.4 && f < 2.5 && Math.abs(f - 1) > 0.03) rescale(f);
  }
  // labels
  if (Array.isArray(res.rooms)) {
    const ppm = P.img.ppm;
    const add = [];
    for (const r of res.rooms.slice(0, 40)) {
      const name = String(r.name || '').trim().slice(0, 40); const fx = Number(r.x), fy = Number(r.y);
      if (!name || !Number.isFinite(fx) || !Number.isFinite(fy)) continue;
      add.push({ id: uid(), name, x: (P.img.ox || 0) + fx * P.img.w / ppm, y: (P.img.oy || 0) + fy * P.img.h / ppm });
    }
    if (add.length) P.labels = add;
  }
  const nd = Number(res.northDegrees); if (Number.isFinite(nd)) P.north = ((Math.round(nd) % 360) + 360) % 360;
  changed('ai'); draw();
  const named = P.labels.length;
  $('#aiNote').textContent = named ? `Claude named ${named} rooms. Fix any name by clicking it with the Room name tool.` : 'Claude found no room names. Add them with the Room name tool.';
  setHint(`Claude read the plan${named ? ' and named ' + named + ' rooms' : ''}. Check everything, then press “Build my 3D home”.`);
}
function rescale(f) {
  for (const w of P.walls) { w.x1 *= f; w.y1 *= f; w.x2 *= f; w.y2 *= f; }
  for (const o of P.openings) { o.pos *= f; o.w = +(o.w * f).toFixed(2); }
  for (const l of P.labels) { l.x *= f; l.y *= f; }
  for (const fu of P.furniture) { fu.x *= f; fu.z *= f; }
  if (P.img) { P.img.ppm /= f; P.img.ox = (P.img.ox || 0) * f; P.img.oy = (P.img.oy || 0) * f; }
}
$('#aiBtn').onclick = () => runAI(false);

// ---------------- plan editor ----------------
const cv = $('#planCanvas'), ctx = cv.getContext('2d');
let view = { s: 40, ox: 40, oy: 60 }, tool = 'select', sel = null, drag = null, preview = null, scalePts = [], underlay = null, hover = null;
let hist = [], fut = [];
const toScreen = (x, y) => [view.ox + x * view.s, view.oy + y * view.s];
const toWorld = (sx, sy) => [(sx - view.ox) / view.s, (sy - view.oy) / view.s];
function sizeCanvas() {
  const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
  cv.width = Math.max(1, Math.round(r.width * d)); cv.height = Math.max(1, Math.round(r.height * d));
  ctx.setTransform(d, 0, 0, d, 0, 0);
}
new ResizeObserver(() => { if (current === 'fix') { sizeCanvas(); draw(); } }).observe($('#fixStage'));
function fit() {
  const r = cv.getBoundingClientRect();
  let b;
  if (P.walls.length) b = bounds(P);
  else if (P.img) b = { x0: P.img.ox || 0, y0: P.img.oy || 0, w: P.img.w / P.img.ppm, h: P.img.h / P.img.ppm };
  else b = { x0: 0, y0: 0, w: 12, h: 9 };
  const padTop = 70, pad = 30, panelW = r.width, panelH = r.height - padTop - 60;
  view.s = Math.max(4, Math.min((panelW - pad * 2) / (b.w + 1), panelH / (b.h + 1)));
  view.ox = (panelW - b.w * view.s) / 2 - b.x0 * view.s;
  view.oy = padTop + (panelH - b.h * view.s) / 2 - b.y0 * view.s;
}
$('#fitBtn').onclick = () => { fit(); draw(); };
$('#imgOp').oninput = () => draw();

function solidIntervals(w) {
  const { pieces } = wallPieces(w, P.openings, 1);
  return pieces.filter(p => p.y0 === 0 && p.y1 === 1);
}
function draw() {
  if (current !== 'fix') return;
  const r = cv.getBoundingClientRect();
  ctx.clearRect(0, 0, r.width, r.height);
  ctx.fillStyle = '#f6f3ee'; ctx.fillRect(0, 0, r.width, r.height);
  // underlay
  if (P.img?.url) {
    if (!underlay || underlay.src !== P.img.url) { underlay = new Image(); underlay.onload = draw; underlay.src = P.img.url; }
    if (underlay.complete && underlay.naturalWidth) {
      ctx.globalAlpha = +$('#imgOp').value / 100;
      const [sx, sy] = toScreen(P.img.ox || 0, P.img.oy || 0), s = view.s / P.img.ppm;
      ctx.drawImage(underlay, sx, sy, P.img.w * s, P.img.h * s); ctx.globalAlpha = 1;
    }
  }
  // rooms
  const ri = roomsInfo;
  ri.rooms.forEach((rm, i) => {
    ctx.fillStyle = rm.name ? 'rgba(180,67,42,.08)' : 'rgba(90,90,90,.07)';
    for (const rc of rm.rects) { const [x, y] = toScreen(rc.x, rc.y); ctx.fillRect(x, y, rc.w * view.s + 0.5, rc.h * view.s + 0.5); }
  });
  // walls
  for (const w of P.walls) {
    const L = wallLen(w); if (L < 1e-6) continue;
    const ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, nx = -uy, ny = ux, e = w.t / 2;
    const isSel = sel?.kind === 'wall' && sel.id === w.id;
    ctx.fillStyle = isSel ? 'rgba(28,27,25,.95)' : 'rgba(180,67,42,.86)';
    for (const pc of solidIntervals(w)) {
      const ax = w.x1 + ux * (pc.a - e), ay = w.y1 + uy * (pc.a - e), bx = w.x1 + ux * (pc.b - e), by = w.y1 + uy * (pc.b - e);
      poly([[ax + nx * e, ay + ny * e], [bx + nx * e, by + ny * e], [bx - nx * e, by - ny * e], [ax - nx * e, ay - ny * e]]);
      ctx.fill();
    }
    for (const o of P.openings.filter(o => o.wall === w.id)) {
      const cx = w.x1 + ux * o.pos, cy = w.y1 + uy * o.pos, h = o.w / 2;
      const a = [cx - ux * h, cy - uy * h], b = [cx + ux * h, cy + uy * h];
      const isS = sel?.kind === 'opening' && sel.id === o.id;
      ctx.lineWidth = isS ? 4 : 2.5;
      if (o.type === 'window') {
        ctx.strokeStyle = isS ? '#1c1b19' : '#1f7fae';
        for (const off of [-e * 0.6, 0, e * 0.6]) line([a[0] + nx * off, a[1] + ny * off], [b[0] + nx * off, b[1] + ny * off]);
      } else if (o.type === 'door') {
        ctx.strokeStyle = isS ? '#1c1b19' : '#2f6b3f';
        const tip = [a[0] + nx * o.w, a[1] + ny * o.w]; line(a, tip);
        const [sx, sy] = toScreen(...a), a0 = Math.atan2(ny, nx);
        let df = Math.atan2(uy, ux) - a0; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI;
        ctx.beginPath(); ctx.arc(sx, sy, o.w * view.s, a0, a0 + df, df < 0); ctx.stroke();
      } else {
        ctx.strokeStyle = isS ? '#1c1b19' : '#8a6d3b'; ctx.setLineDash([5, 4]);
        line([a[0] + nx * e, a[1] + ny * e], [b[0] + nx * e, b[1] + ny * e]); line([a[0] - nx * e, a[1] - ny * e], [b[0] - nx * e, b[1] - ny * e]); ctx.setLineDash([]);
      }
    }
    if (isSel) for (const [px, py] of [[w.x1, w.y1], [w.x2, w.y2]]) handle(px, py);
  }
  // labels
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const l of P.labels) {
    const [x, y] = toScreen(l.x, l.y), isS = sel?.kind === 'label' && sel.id === l.id;
    const rm = ri.rooms.find(r => r.key === l.id);
    ctx.font = '600 14px Inter, sans-serif';
    const t1 = l.name, t2 = rm ? sqft(rm.area) + ' sq ft' : 'not inside a closed room';
    const w = Math.max(ctx.measureText(t1).width, 90) + 18;
    ctx.fillStyle = isS ? '#1c1b19' : 'rgba(255,255,255,.94)'; ctx.strokeStyle = '#1c1b19'; ctx.lineWidth = 1;
    rr(x - w / 2, y - 20, w, 40, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = isS ? '#fff' : '#1c1b19'; ctx.fillText(t1, x, y - 7);
    ctx.font = '12px Inter, sans-serif'; ctx.fillStyle = isS ? '#ddd' : (rm ? '#66625b' : '#b4432a'); ctx.fillText(t2, x, y + 9);
  }
  // previews
  if (preview?.kind === 'wall') {
    ctx.strokeStyle = 'rgba(28,27,25,.8)'; ctx.lineWidth = Math.max(2, preview.t * view.s); ctx.lineCap = 'butt';
    line([preview.x1, preview.y1], [preview.x2, preview.y2]);
    const L = Math.hypot(preview.x2 - preview.x1, preview.y2 - preview.y1);
    const [mx, my] = toScreen((preview.x1 + preview.x2) / 2, (preview.y1 + preview.y2) / 2);
    tag(`${L.toFixed(2)} m · ${(L * 3.2808).toFixed(1)} ft`, mx, my - 18);
  }
  if (tool === 'scale' && scalePts.length) {
    ctx.strokeStyle = '#e0201b'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    const b = scalePts[1] || hover; if (b) line(scalePts[0], b); ctx.setLineDash([]);
    for (const p of scalePts) handle(p[0], p[1], '#e0201b');
  }
  if (hover && ['wall', 'scale'].includes(tool)) handle(hover[0], hover[1], '#1c1b19', 4);
  drawCompass(r.width - 46, r.height - 46);
}
function poly(pts) { ctx.beginPath(); pts.forEach((p, i) => { const [x, y] = toScreen(...p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); }
function line(a, b) { ctx.beginPath(); ctx.moveTo(...toScreen(...a)); ctx.lineTo(...toScreen(...b)); ctx.stroke(); }
function handle(x, y, col = '#fff', r = 7) { const [sx, sy] = toScreen(x, y); ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#1c1b19'; ctx.lineWidth = 2; ctx.stroke(); }
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function tag(t, x, y) { ctx.font = '600 13px Inter, sans-serif'; const w = ctx.measureText(t).width + 14; ctx.fillStyle = '#1c1b19'; rr(x - w / 2, y - 12, w, 24, 6); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y); }
function drawCompass(x, y) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(0, 0, 30, 0, 7); ctx.fill(); ctx.strokeStyle = '#1c1b19'; ctx.lineWidth = 1; ctx.stroke();
  ctx.rotate(P.north * Math.PI / 180); ctx.fillStyle = '#b4432a'; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(7, 4); ctx.lineTo(-7, 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1c1b19'; ctx.font = '700 11px Inter'; ctx.textAlign = 'center'; ctx.fillText('N', 0, 15); ctx.restore();
}

function snapPoint(x, y, from) {
  const tol = 12 / view.s;
  let best = null, bd = tol;
  for (const w of P.walls) for (const [px, py] of [[w.x1, w.y1], [w.x2, w.y2]]) { const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = [px, py]; } }
  if (best) return best;
  // onto a wall's centre line
  for (const w of P.walls) { const p = projectOnWall(w, x, y); if (p.dist < tol && p.k > 0 && p.k < 1) return [p.px, p.py]; }
  let sx = Math.round(x * 20) / 20, sy = Math.round(y * 20) / 20;
  if (from) {
    const dx = sx - from[0], dy = sy - from[1];
    if (Math.abs(dy) < Math.abs(dx) * 0.18) sy = from[1]; else if (Math.abs(dx) < Math.abs(dy) * 0.18) sx = from[0];
  }
  return [sx, sy];
}
function hit(x, y) {
  const tol = 8 / view.s;
  for (const l of P.labels) { const [sx, sy] = toScreen(l.x, l.y), [mx, my] = toScreen(x, y); if (Math.abs(sx - mx) < 55 && Math.abs(sy - my) < 20) return { kind: 'label', id: l.id }; }
  if (sel?.kind === 'wall') { const w = P.walls.find(w => w.id === sel.id); if (w) for (const end of [1, 2]) if (Math.hypot(w['x' + end] - x, w['y' + end] - y) < 10 / view.s) return { kind: 'end', id: w.id, end }; }
  for (const o of P.openings) {
    const w = P.walls.find(w => w.id === o.wall); if (!w) continue;
    const p = projectOnWall(w, x, y);
    if (p.dist < w.t / 2 + tol && Math.abs(p.k * wallLen(w) - o.pos) < o.w / 2) return { kind: 'opening', id: o.id };
  }
  let best = null, bd = 1e9;
  for (const w of P.walls) { const p = projectOnWall(w, x, y); if (p.k >= -0.02 && p.k <= 1.02 && p.dist < w.t / 2 + tol && p.dist < bd) { bd = p.dist; best = { kind: 'wall', id: w.id }; } }
  return best;
}
function snapshotPlan() { return JSON.stringify({ walls: P.walls, openings: P.openings, labels: P.labels, ppm: P.img?.ppm, ox: P.img?.ox, oy: P.img?.oy, furniture: P.furniture, finishes: P.finishes, north: P.north }); }
function pushHist() { hist.push(snapshotPlan()); if (hist.length > 80) hist.shift(); fut = []; }
function restore(s) { const o = JSON.parse(s); P.walls = o.walls; P.openings = o.openings; P.labels = o.labels; P.furniture = o.furniture || P.furniture; if (o.finishes) P.finishes = o.finishes; if (o.north != null) P.north = o.north; if (P.img && o.ppm) { P.img.ppm = o.ppm; P.img.ox = o.ox || 0; P.img.oy = o.oy || 0; } sel = null; changed('undo'); renderSel(); draw(); }
function undo() { if (!hist.length) return; fut.push(snapshotPlan()); restore(hist.pop()); }
function redo() { if (!fut.length) return; hist.push(snapshotPlan()); restore(fut.pop()); }
$('#undoBtn').onclick = undo; $('#redoBtn').onclick = redo;

function setTool(t) {
  tool = t; scalePts = []; preview = null; closePop();
  $$('#tools [data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  const hints = {
    select: 'Click a wall, door, window or room name to edit it. Drag a wall’s end dots to move corners. Drag empty space to move around.',
    wall: 'Press and drag to draw a wall. It snaps to corners and straight lines.',
    door: 'Click on a wall to add a door there.',
    window: 'Click on a wall to add a window there.',
    label: 'Click inside a room to name it.',
    scale: 'Click both ends of a wall whose real length you know.',
  };
  setHint(hints[t]); draw();
}
$$('#tools [data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('#scaleBtn').onclick = () => setTool('scale');
function setHint(t) { $('#fixHint').textContent = t || ''; $('#fixHint').hidden = !t; }

const ptrs = new Map(); let pinch = null;
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); closePop();
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; drag = null; preview = null; return; }
  const [x, y] = toWorld(e.offsetX, e.offsetY);
  if (e.button === 1 || e.button === 2) { drag = { kind: 'pan', sx: e.offsetX, sy: e.offsetY, ox: view.ox, oy: view.oy }; return; }
  if (tool === 'wall') { const s = snapPoint(x, y); preview = { kind: 'wall', x1: s[0], y1: s[1], x2: s[0], y2: s[1], t: +$('#wallT').value }; return; }
  if (tool === 'door' || tool === 'window') { addOpeningAt(x, y, tool); return; }
  if (tool === 'label') { const h = hit(x, y); if (h?.kind === 'label') { sel = h; renderSel(); draw(); } else labelPop(x, y, e.offsetX, e.offsetY); return; }
  if (tool === 'scale') {
    scalePts.push(snapPoint(x, y)); if (scalePts.length === 2) scalePop(e.offsetX, e.offsetY); draw(); return;
  }
  const h = hit(x, y);
  if (!h) { sel = null; renderSel(); drag = { kind: 'pan', sx: e.offsetX, sy: e.offsetY, ox: view.ox, oy: view.oy }; draw(); return; }
  if (h.kind === 'end') {
    const w = P.walls.find(w => w.id === h.id), px = w['x' + h.end], py = w['y' + h.end];
    const linked = [];
    for (const o of P.walls) for (const end of [1, 2]) if (Math.hypot(o['x' + end] - px, o['y' + end] - py) < 0.03) linked.push([o, end]);
    pushHist(); drag = { kind: 'end', linked, moved: false }; return;
  }
  sel = { kind: h.kind, id: h.id }; renderSel(); draw();
  pushHist();
  drag = { kind: 'move', sel: h, start: [x, y], orig: JSON.parse(JSON.stringify(h.kind === 'wall' ? P.walls.find(w => w.id === h.id) : h.kind === 'label' ? P.labels.find(l => l.id === h.id) : P.openings.find(o => o.id === h.id))), moved: false };
});
cv.addEventListener('pointermove', e => {
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (pinch && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    zoomAt(c[0], c[1], d / pinch.d); view.ox += c[0] - pinch.c[0]; view.oy += c[1] - pinch.c[1]; pinch = { d, c }; draw(); return;
  }
  const [x, y] = toWorld(e.offsetX, e.offsetY);
  if (tool === 'wall' || tool === 'scale') { hover = snapPoint(x, y, preview ? [preview.x1, preview.y1] : scalePts[0]); }
  if (preview?.kind === 'wall') { preview.x2 = hover[0]; preview.y2 = hover[1]; draw(); return; }
  if (!drag) { if (tool === 'wall' || tool === 'scale') draw(); return; }
  if (drag.kind === 'pan') { view.ox = drag.ox + e.offsetX - drag.sx; view.oy = drag.oy + e.offsetY - drag.sy; draw(); return; }
  if (drag.kind === 'end') {
    const s = snapPoint(x, y); drag.moved = true;
    const anchor = drag.linked[0]; const other = anchor[0]['x' + (3 - anchor[1])], otherY = anchor[0]['y' + (3 - anchor[1])];
    let [nx, ny] = s; if (Math.abs(ny - otherY) < Math.abs(nx - other) * 0.18) ny = otherY; else if (Math.abs(nx - other) < Math.abs(ny - otherY) * 0.18) nx = other;
    for (const [w, end] of drag.linked) { w['x' + end] = nx; w['y' + end] = ny; }
    roomsInfo = computeRooms(P); draw(); return;
  }
  if (drag.kind === 'move') {
    const dx = x - drag.start[0], dy = y - drag.start[1]; if (Math.hypot(dx, dy) * view.s > 3) drag.moved = true; if (!drag.moved) return;
    const s = drag.sel;
    if (s.kind === 'wall') { const w = P.walls.find(w => w.id === s.id), o = drag.orig; const q = v => Math.round(v * 20) / 20; w.x1 = o.x1 + q(dx); w.x2 = o.x2 + q(dx); w.y1 = o.y1 + q(dy); w.y2 = o.y2 + q(dy); }
    else if (s.kind === 'label') { const l = P.labels.find(l => l.id === s.id); l.x = drag.orig.x + dx; l.y = drag.orig.y + dy; }
    else { const o = P.openings.find(o => o.id === s.id), w = P.walls.find(w => w.id === o.wall); const p = projectOnWall(w, x, y), L = wallLen(w); o.pos = Math.max(o.w / 2, Math.min(L - o.w / 2, p.pos)); }
    roomsInfo = computeRooms(P); draw();
  }
});
const ptrUp = e => {
  ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
  if (preview?.kind === 'wall') {
    const L = Math.hypot(preview.x2 - preview.x1, preview.y2 - preview.y1);
    if (L >= 0.2) { pushHist(); const w = { id: uid(), x1: preview.x1, y1: preview.y1, x2: preview.x2, y2: preview.y2, t: preview.t }; P.walls.push(w); sel = { kind: 'wall', id: w.id }; changed('wall'); renderSel(); }
    preview = null; draw(); return;
  }
  if (drag && (drag.kind === 'move' || drag.kind === 'end')) { if (drag.moved) changed('move'); else hist.pop(); renderSel(); }
  drag = null;
};
cv.addEventListener('pointerup', ptrUp); cv.addEventListener('pointercancel', ptrUp);
cv.addEventListener('pointerleave', () => { hover = null; if (current === 'fix' && !drag) draw(); });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); draw(); }, { passive: false });
function zoomAt(sx, sy, f) { const ns = Math.max(3, Math.min(400, view.s * f)); f = ns / view.s; view.ox = sx - (sx - view.ox) * f; view.oy = sy - (sy - view.oy) * f; view.s = ns; }

function addOpeningAt(x, y, type) {
  let best = null, bd = 1e9;
  for (const w of P.walls) { const p = projectOnWall(w, x, y); if (p.k > 0 && p.k < 1 && p.dist < bd) { bd = p.dist; best = { w, p }; } }
  if (!best || bd > Math.max(0.6, 20 / view.s)) { toast('Click on a wall.'); return; }
  const L = wallLen(best.w), wd = Math.min(type === 'door' ? 0.9 : 1.2, L - 0.1);
  if (wd < 0.4) { toast('That wall is too short.'); return; }
  pushHist();
  const o = { id: uid(), wall: best.w.id, pos: Math.max(wd / 2, Math.min(L - wd / 2, best.p.pos)), w: +wd.toFixed(2), type };
  P.openings.push(o); sel = { kind: 'opening', id: o.id }; changed('opening'); renderSel(); draw();
}

// popovers
const pop = $('#pop');
function closePop() { pop.hidden = true; pop.innerHTML = ''; }
function placePop(sx, sy) { const r = cv.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(r.width - 280, sx - 135)) + 'px'; pop.style.top = Math.max(60, Math.min(r.height - 230, sy + 14)) + 'px'; pop.hidden = false; }
const ROOM_NAMES = ['Living Room', 'Bedroom', 'Master Bedroom', 'Kitchen', 'Dining', 'Toilet', 'Bathroom', 'Pooja', 'Study', 'Balcony', 'Store', 'Utility'];
function labelPop(x, y, sx, sy, existing) {
  pop.innerHTML = `<form><label class="f" style="color:#66625b">Room name<input type="text" maxlength="40" required></label><div class="chips">${ROOM_NAMES.map(n => `<button type="button" class="chip">${esc(n)}</button>`).join('')}</div><div class="row"><button class="btn small primary">Save</button><button type="button" class="btn small" data-x>Cancel</button></div></form>`;
  const f = pop.querySelector('form'), inp = f.querySelector('input');
  if (existing) inp.value = existing.name;
  f.querySelectorAll('.chip').forEach(c => c.onclick = () => { inp.value = c.textContent; f.requestSubmit(); });
  f.querySelector('[data-x]').onclick = closePop;
  f.onsubmit = e => {
    e.preventDefault(); const name = inp.value.trim().slice(0, 40); if (!name) return;
    pushHist();
    if (existing) existing.name = name; else P.labels.push({ id: uid(), name, x, y });
    closePop(); changed('label'); renderSel(); draw();
  };
  placePop(sx, sy); inp.focus();
}
function scalePop(sx, sy) {
  const [a, b] = scalePts, cur = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (cur < 0.05) { scalePts = []; toast('Pick two different points.'); return; }
  pop.innerHTML = `<form><p style="font-size:14px">This line is <b>${cur.toFixed(2)} m</b> now. How long is it really?</p><div class="grid2"><input type="number" step="0.01" min="0.1" required aria-label="Real length"><select aria-label="Unit"><option value="m">metres</option><option value="ft">feet</option></select></div><div class="row"><button class="btn small primary">Apply</button><button type="button" class="btn small" data-x>Cancel</button></div></form>`;
  const f = pop.querySelector('form');
  f.querySelector('[data-x]').onclick = () => { scalePts = []; closePop(); draw(); };
  f.onsubmit = e => {
    e.preventDefault(); let v = +f.querySelector('input').value; if (!(v > 0)) return;
    if (f.querySelector('select').value === 'ft') v *= 0.3048;
    pushHist(); rescale(v / cur); scalePts = []; closePop(); changed('scale'); fit(); draw(); setTool('select'); toast('Scale set. Everything is resized.');
  };
  placePop(sx, sy); f.querySelector('input').focus();
}
function confirmBox(msg) {
  return new Promise(res => {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div role="dialog" aria-modal="true"><p></p><div class="row"><button class="btn primary" data-y>Continue</button><button class="btn" data-n>Cancel</button></div></div>`;
    m.querySelector('p').textContent = msg; document.body.append(m);
    const done = v => { m.remove(); res(v); };
    m.querySelector('[data-y]').onclick = () => done(true); m.querySelector('[data-n]').onclick = () => done(false);
    m.querySelector('[data-y]').focus();
  });
}

function renderSel() {
  const box = $('#selEdit');
  if (!sel) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  if (sel.kind === 'wall') {
    const w = P.walls.find(w => w.id === sel.id); if (!w) { sel = null; return renderSel(); }
    box.innerHTML = `<h3>Wall</h3><div class="grid2"><label class="f">Length (m)<input type="number" step="0.01" min="0.2" id="seLen" value="${wallLen(w).toFixed(2)}"></label><label class="f">Thickness<select id="seT">${[0.115, 0.15, 0.23, 0.3].map(t => `<option value="${t}" ${Math.abs(w.t - t) < 0.001 ? 'selected' : ''}>${Math.round(t * 1000)} mm</option>`).join('')}</select></label></div><button class="btn small" id="seDel">Delete wall</button>`;
    $('#seLen').onchange = e => { const v = +e.target.value; if (!(v >= 0.2)) return; pushHist(); const L = wallLen(w), ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L; w.x2 = w.x1 + ux * v; w.y2 = w.y1 + uy * v; changed('wall'); draw(); };
    $('#seT').onchange = e => { pushHist(); w.t = +e.target.value; changed('wall'); draw(); };
    $('#seDel').onclick = () => { pushHist(); P.walls = P.walls.filter(x => x !== w); P.openings = P.openings.filter(o => o.wall !== w.id); sel = null; changed('wall'); renderSel(); draw(); };
  } else if (sel.kind === 'opening') {
    const o = P.openings.find(o => o.id === sel.id); if (!o) { sel = null; return renderSel(); }
    box.innerHTML = `<h3>Opening</h3><div class="grid2"><label class="f">Type<select id="seType"><option value="door">Door</option><option value="window">Window</option><option value="opening">Open gap</option></select></label><label class="f">Width (m)<input type="number" step="0.05" min="0.3" id="seW" value="${o.w}"></label></div><button class="btn small" id="seDel">Delete</button>`;
    $('#seType').value = o.type;
    $('#seType').onchange = e => { pushHist(); o.type = e.target.value; changed('opening'); draw(); };
    $('#seW').onchange = e => { const v = +e.target.value; if (!(v >= 0.3)) return; pushHist(); o.w = v; changed('opening'); draw(); };
    $('#seDel').onclick = () => { pushHist(); P.openings = P.openings.filter(x => x !== o); sel = null; changed('opening'); renderSel(); draw(); };
  } else if (sel.kind === 'label') {
    const l = P.labels.find(l => l.id === sel.id); if (!l) { sel = null; return renderSel(); }
    box.innerHTML = `<h3>Room name</h3><label class="f">Name<input type="text" id="seName" maxlength="40"></label><button class="btn small" id="seDel">Delete name</button>`;
    $('#seName').value = l.name;
    $('#seName').onchange = e => { const v = e.target.value.trim().slice(0, 40); if (!v) return; pushHist(); l.name = v; changed('label'); draw(); };
    $('#seDel').onclick = () => { pushHist(); P.labels = P.labels.filter(x => x !== l); sel = null; changed('label'); renderSel(); draw(); };
  }
}
function updateFixStats() {
  $('#stWalls').textContent = P.walls.length;
  $('#stDoors').textContent = P.openings.length;
  $('#stArea').textContent = sqft(roomsInfo.rooms.reduce((s, r) => s + r.area, 0));
  const b = bounds(P);
  $('#scaleNote').textContent = P.walls.length ? `The house measures about ${b.w.toFixed(1)} × ${b.h.toFixed(1)} m (${(b.w * 3.2808).toFixed(0)} × ${(b.h * 3.2808).toFixed(0)} ft). If that's wrong, set the scale.` : 'Draw or detect walls first.';
}
window.addEventListener('keydown', e => {
  if (current !== 'fix' || e.target.closest('input,textarea,select')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
  const map = { v: 'select', w: 'wall', d: 'door', n: 'window', l: 'label', s: 'scale' };
  if (map[k] && !e.ctrlKey && !e.metaKey) { setTool(map[k]); return; }
  if ((k === 'delete' || k === 'backspace') && sel) { $('#seDel')?.click(); e.preventDefault(); }
  if (k === 'escape') { preview = null; scalePts = []; closePop(); sel = null; renderSel(); draw(); }
});
$('#buildBtn').onclick = () => {
  if (!P.walls.length) { toast('Add some walls first.'); return; }
  if (!roomsInfo.rooms.length) toast('No closed rooms yet, so floors will be missing. Close gaps with the Wall tool for best results.', 4500);
  show('design');
};

// ---------------- design ----------------
let viewer = null, selD = null;
const HEX = /^#[0-9a-f]{6}$/i;
function roomKeyAt(x, y) {
  const ri = roomsInfo; if (!ri.lab) return null;
  const ix = Math.floor((x - ri.ox) / ri.cs), iy = Math.floor((y - ri.oy) / ri.cs);
  if (ix < 0 || iy < 0 || ix >= ri.nx || iy >= ri.ny) return null;
  const l = ri.lab[iy * ri.nx + ix]; return ri.rooms.find(r => r.idx === l) || null;
}
function roomType(name = '') {
  const n = name.toLowerCase();
  if (/toilet|bath|wc|wash|powder/.test(n)) return 'bath';
  if (/kitchen|rasoi/.test(n)) return 'kitchen';
  if (/pooja|puja|mandir|prayer/.test(n)) return 'pooja';
  if (/bed/.test(n)) return /kid|child|guest/.test(n) ? 'kids' : 'bedroom';
  if (/dining/.test(n) && !/living|hall/.test(n)) return 'dining';
  if (/living|hall|drawing|lounge|family/.test(n)) return 'living';
  if (/study|office/.test(n)) return 'study';
  if (/balcony|verandah|sit.?out|terrace/.test(n)) return 'balcony';
  if (/utility|wash area|laundry/.test(n)) return 'utility';
  return 'other';
}
function ensureViewer() {
  if (viewer) return viewer;
  viewer = createViewer($('#viewHost'), {
    onSelect: s => { selD = s; renderInspector(); },
    onChange: what => { changed(what); if (selD?.kind === 'item') renderInspector(); },
    onPlacing: t => { $('#placeBar').hidden = !t; if (t) $('#placeTxt').textContent = `Click the floor to place: ${CATALOG[t].name}`; $$('.item').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.item === t))); },
    walkStart: () => {
      const e = entrances()[0]; if (!e) return null;
      const b = bounds(P), dx = b.cx - e.x, dy = b.cy - e.y, w = P.walls.find(w => w.id === e.wall);
      let nx = 0, ny = 0;
      if (w) { const L = wallLen(w); nx = -(w.y2 - w.y1) / L; ny = (w.x2 - w.x1) / L; if (nx * dx + ny * dy < 0) { nx = -nx; ny = -ny; } }
      return { x: e.x + nx * 1.2, z: e.y + ny * 1.2, yaw: Math.atan2(-nx, -ny) };
    },
    onMode: m => {
      $$('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === m)));
      const coarse = matchMedia('(pointer:coarse)').matches;
      $('#walkHelp').hidden = m !== 'walk'; $('#joy').hidden = m !== 'walk' || !coarse;
      if (coarse) $('#walkHelp').textContent = 'Drag to look around. Use the joystick to walk.';
    },
  });
  return viewer;
}
function rebuild() { if (viewer) viewer.build(P, roomsInfo); }
function enterDesign() {
  roomsInfo = computeRooms(P);
  requestAnimationFrame(() => { ensureViewer().resize(); viewer.build(P, roomsInfo); viewer.resetView(); });
  selD = null; renderInspector(); renderCatalog(); renderStyles(); renderBudget(); renderVastu(); renderShare(); renderAIChips();
}
function refreshDesign(what) {
  if (!viewer) return;
  if (what !== 'furniture') rebuild(); else viewer.refreshFurniture();
  renderBudget(); renderVastu(); if (what !== 'furniture') renderStyles();
}
$$('[data-view]').forEach(b => b.onclick = () => ensureViewer().setMode(b.dataset.view));
$('#cutBtn').onclick = e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); viewer?.setCutaway(on); };
$('#eveBtn').onclick = e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); viewer?.setEvening(on); };
$('#resetBtn').onclick = () => viewer?.resetView();
$('#selRot').onclick = () => rotateItem(); $('#selDel').onclick = () => removeItem();
$('#placeRot').onclick = () => viewer?.rotateGhost(); $('#placeCancel').onclick = () => viewer?.setPlacing(null);
window.addEventListener('keydown', e => {
  if (current !== 'design' || e.target.closest('input,textarea,select')) return;
  const k = e.key.toLowerCase();
  if (selD?.kind === 'item' && (k === 'delete' || k === 'backspace')) { removeItem(); e.preventDefault(); }
  if (selD?.kind === 'item' && k === 'r') rotateItem();
  if (k === 'escape' && selD) viewer.select(null);
});
{
  const joy = $('#joy'), knob = joy.querySelector('i'); let jid = null;
  const move = e => { const r = joy.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } knob.style.transform = `translate(${x * 35}px,${y * 35}px)`; viewer?.setWalkMove(x, y); };
  joy.addEventListener('pointerdown', e => { jid = e.pointerId; joy.setPointerCapture(jid); move(e); e.stopPropagation(); });
  joy.addEventListener('pointermove', e => e.pointerId === jid && move(e));
  const end = e => { if (e.pointerId !== jid) return; jid = null; knob.style.transform = ''; viewer?.setWalkMove(0, 0); };
  joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
}
function showTab(name) {
  $$('[data-tab]').forEach(x => x.setAttribute('aria-selected', String(x.dataset.tab === name)));
  $$('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== name);
}
$$('[data-tab]').forEach(b => b.onclick = () => { showTab(b.dataset.tab); b.closest('.panel').scrollTop = 0; });

// ----- generic option controls -----
function swatchRow(list, value, onPick, small = true) {
  const d = document.createElement('div'); d.className = 'sw' + (small ? ' sm' : '');
  for (const [c, n] of list) {
    if (c === 'none') { const b = document.createElement('button'); b.type = 'button'; b.className = ''; b.style.background = 'repeating-linear-gradient(45deg,#fff 0 4px,#ddd 4px 8px)'; b.setAttribute('aria-label', n); b.title = n; b.setAttribute('aria-pressed', String(value === 'none')); b.onclick = () => onPick('none'); d.append(b); continue; }
    const b = document.createElement('button'); b.type = 'button'; b.style.background = c; b.title = n; b.setAttribute('aria-label', n);
    b.setAttribute('aria-pressed', String(String(value).toLowerCase() === c.toLowerCase())); b.onclick = () => onPick(c); d.append(b);
  }
  const inp = document.createElement('input'); inp.type = 'color'; inp.title = 'Any colour'; inp.setAttribute('aria-label', 'Pick any colour');
  inp.value = HEX.test(value) ? value : '#888888'; inp.onchange = () => onPick(inp.value); d.append(inp);
  return d;
}
function choiceRow(list, value, onPick) {
  const d = document.createElement('div'); d.className = 'choice';
  for (const [v, n] of list) { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.setAttribute('aria-pressed', String(String(value) === String(v))); b.onclick = () => onPick(v); d.append(b); }
  return d;
}
function optBlock(label, el) { const w = document.createElement('div'); w.className = 'opt'; const s = document.createElement('span'); s.textContent = label; w.append(s, el); return w; }
function btn(text, fn, cls = 'btn small') { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.onclick = fn; return b; }

// ----- inspector -----
function renderInspector() {
  const box = $('#insp'); box.innerHTML = '';
  $('#selBar').hidden = selD?.kind !== 'item';
  if (!selD) { box.hidden = true; return; }
  box.hidden = false;
  const h = document.createElement('h3'); const title = document.createElement('span'); const price = document.createElement('span'); price.className = 'price'; h.append(title, price); box.append(h);
  if (selD.kind === 'item') {
    const f = P.furniture.find(f => f.id === selD.id); if (!f) { selD = null; return renderInspector(); }
    const c = CATALOG[f.type]; const o = itemOpts(f.type, f.o);
    title.textContent = c.label ? c.label(o) : c.name; price.textContent = inr(c.price(o));
    $('#selTxt').textContent = title.textContent;
    for (const d of c.opts) {
      const set = v => { f.o = { ...itemOpts(f.type, f.o), [d.k]: v }; viewer.refreshFurniture(); changed('furniture'); renderInspector(); };
      box.append(optBlock(d.label, d.type === 'color' ? swatchRow(d.swatches, o[d.k], set) : choiceRow(d.choices, o[d.k], set)));
    }
    const r = roomKeyAt(f.x, f.z);
    const row = document.createElement('div'); row.className = 'row';
    row.append(btn('Rotate 90°', () => rotateItem()), btn('Duplicate', () => { const n = { ...JSON.parse(JSON.stringify(f)), id: uid(), x: f.x + 0.5, z: f.z + 0.5 }; P.furniture.push(n); viewer.refreshFurniture(); viewer.select({ kind: 'item', id: n.id }); changed('furniture'); }), btn('Remove', () => removeItem()));
    box.append(row);
    if (r?.name) { const p = document.createElement('p'); p.className = 'muted small'; p.textContent = 'In ' + r.name + '. Drag it in the 3D view to move it.'; box.append(p); }
  } else if (selD.kind === 'room') {
    const r = roomsInfo.rooms.find(r => r.key === selD.id); if (!r) { selD = null; return renderInspector(); }
    const fin = roomFinish(P, r.key), set = patch => { P.finishes.rooms[r.key] = { ...(P.finishes.rooms[r.key] || {}), ...patch }; rebuild(); changed('finish'); renderInspector(); };
    title.textContent = r.name || 'Unnamed space'; price.textContent = sqft(r.area) + ' sq ft · ' + zoneOf(P, r.px, r.py);
    const nm = document.createElement('input'); nm.type = 'text'; nm.maxLength = 40; nm.value = r.name; nm.placeholder = 'Name this room'; nm.setAttribute('aria-label', 'Room name');
    nm.onchange = () => { const v = nm.value.trim().slice(0, 40); if (!v) return; const l = P.labels.find(l => l.id === r.key); if (l) l.name = v; else { const id = uid(); P.labels.push({ id, name: v, x: r.px, y: r.py }); if (P.finishes.rooms[r.key]) { P.finishes.rooms[id] = P.finishes.rooms[r.key]; delete P.finishes.rooms[r.key]; } selD = { kind: 'room', id }; } changed('label'); renderInspector(); };
    box.append(optBlock('Room name', nm));
    box.append(optBlock('Floor', choiceRow(Object.entries(FLOORS).map(([k, v]) => [k, v.name]), fin.floor, v => set({ floor: v, floorColor: FLOORS[v].colors[0][0] }))));
    box.append(optBlock('Floor colour', swatchRow(FLOORS[fin.floor].colors, fin.floorColor, v => set({ floorColor: v }))));
    if (['vitrified', 'marble', 'granite', 'kota'].includes(fin.floor)) box.append(optBlock('Tile size', choiceRow([['0.6', '2×2 ft'], ['1.2', '4×4 ft'], ['0.3', '1×1 ft']], String(fin.tile), v => set({ tile: +v }))));
    box.append(optBlock('Wall finish', choiceRow(Object.entries(WALL_FINISHES).map(([k, v]) => [k, v.name]), fin.wallFinish, v => set({ wallFinish: v }))));
    box.append(optBlock('Wall colour', swatchRow(PAINTS, fin.wall, v => set({ wall: v }))));
    const row = document.createElement('div'); row.className = 'row';
    row.append(btn('Use this floor everywhere', () => { for (const x of roomsInfo.rooms) P.finishes.rooms[x.key] = { ...(P.finishes.rooms[x.key] || {}), floor: fin.floor, floorColor: fin.floorColor, tile: fin.tile }; rebuild(); changed('finish'); toast('Floor applied to every room.'); }),
      btn('Use these walls everywhere', () => { for (const x of roomsInfo.rooms) P.finishes.rooms[x.key] = { ...(P.finishes.rooms[x.key] || {}), wall: fin.wall, wallFinish: fin.wallFinish }; rebuild(); changed('finish'); toast('Walls applied to every room.'); }));
    box.append(row);
  } else if (selD.kind === 'opening') {
    const o = P.openings.find(o => o.id === selD.id); if (!o) { selD = null; return renderInspector(); }
    const set = patch => { Object.assign(o, patch); rebuild(); changed('opening'); renderInspector(); };
    title.textContent = o.type === 'door' ? 'Door' : o.type === 'window' ? 'Window' : 'Open gap';
    box.append(optBlock('Type', choiceRow([['door', 'Door'], ['window', 'Window'], ['opening', 'Open gap']], o.type, v => set({ type: v, style: v === 'door' ? 'panel' : v === 'window' ? 'sliding' : undefined }))));
    if (o.type === 'door') {
      const style = o.style || 'flush'; price.textContent = inr(OPENING_PRICES.door[style] || 12000);
      box.append(optBlock('Style', choiceRow(DOOR_STYLES, style, v => set({ style: v, w: v === 'main' || v === 'french' ? Math.max(o.w, 1.2) : o.w }))));
      box.append(optBlock('Finish', swatchRow([...WOOD, ['#2f4a6b', 'Indigo'], ['#2f6b55', 'Green']], o.finish || (style === 'main' ? '#5b3a29' : '#8a5a3c'), v => set({ finish: v }))));
    } else if (o.type === 'window') {
      const style = o.style || 'sliding'; price.textContent = inr((OPENING_PRICES.window[style] || 12000) + (o.grill && o.grill !== 'none' ? OPENING_PRICES.grill : 0) + (o.curtain && o.curtain !== 'none' ? OPENING_PRICES.curtain : 0));
      box.append(optBlock('Style', choiceRow(WINDOW_STYLES, style, v => set({ style: v }))));
      box.append(optBlock('Frame', swatchRow(FRAME, o.frame || '#2b2a28', v => set({ frame: v }))));
      box.append(optBlock('Safety grill', choiceRow(GRILLS, o.grill || 'none', v => set({ grill: v }))));
      box.append(optBlock('Curtains', swatchRow(CURTAIN, o.curtain || 'none', v => set({ curtain: v }))));
      if (style !== 'french') box.append(optBlock('Sill height', choiceRow([['0.6', '0.6 m'], ['0.9', '0.9 m'], ['1.2', '1.2 m'], ['1.5', '1.5 m (high)']], String(o.sill ?? 0.9), v => set({ sill: +v }))));
    }
    const wi = document.createElement('input'); wi.type = 'number'; wi.step = '0.05'; wi.min = '0.5'; wi.value = o.w;
    wi.onchange = () => { const w = P.walls.find(w => w.id === o.wall); const v = Math.max(0.5, Math.min(+wi.value || o.w, w ? wallLen(w) - 0.1 : 3)); set({ w: +v.toFixed(2) }); };
    box.append(optBlock('Width (m)', wi));
    const row = document.createElement('div'); row.className = 'row';
    if (o.type !== 'opening') row.append(btn(`Same for all ${o.type}s`, () => { for (const x of P.openings) if (x.type === o.type && x !== o) { x.style = o.style === 'main' ? x.style : o.style; x.finish = o.finish; x.frame = o.frame; x.grill = o.grill; x.curtain = o.curtain; if (o.sill != null && o.style !== 'french') x.sill = o.sill; } rebuild(); changed('opening'); toast(`Applied to every ${o.type}.`); }));
    row.append(btn('Remove', () => { P.openings = P.openings.filter(x => x !== o); selD = null; rebuild(); changed('opening'); renderInspector(); }));
    box.append(row);
  } else if (selD.kind === 'exterior') {
    title.textContent = 'Outside walls';
    box.append(optBlock('Colour', swatchRow(EXT_PAINTS, P.finishes.exterior, v => { P.finishes.exterior = v; rebuild(); changed('finish'); renderInspector(); })));
  }
  const close = btn('Close', () => viewer.select(null)); box.append(close);
  if (matchMedia('(max-width:900px)').matches) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function rotateItem() { const f = P.furniture.find(f => f.id === selD?.id); if (!f) return; f.rot = ((f.rot || 0) + Math.PI / 2) % (Math.PI * 2); viewer.refreshFurniture(); changed('furniture'); }
function removeItem() { if (selD?.kind !== 'item') return; P.furniture = P.furniture.filter(f => f.id !== selD.id); viewer.select(null); viewer.refreshFurniture(); changed('furniture'); }

// ----- catalogue & smart placement -----
function renderCatalog() {
  const groups = {};
  for (const [k, c] of Object.entries(CATALOG)) (groups[c.group] ||= []).push([k, c]);
  $('#catalog').innerHTML = Object.entries(groups).map(([g, items]) => `<h3 style="margin-top:6px">${esc(g)}</h3><div class="items">${items.map(([k, c]) => `<button class="item" data-item="${k}" aria-pressed="false"><b>${esc(c.name)}</b><span>from ${inr(Math.min(...(c.opts.find(o => o.type === 'choice')?.choices.map(([v]) => c.price({ ...itemOpts(k), [c.opts.find(o => o.type === 'choice').k]: v })) || [c.price(itemOpts(k))])))}</span></button>`).join('')}</div>`).join('');
  $$('#catalog .item').forEach(b => b.onclick = () => { viewer.setPlacing(b.dataset.item, itemOpts(b.dataset.item)); toast('Now click the floor where it should go. R rotates it.'); });
}
function footprint(f) { const [w, d] = CATALOG[f.type]?.size(itemOpts(f.type, f.o)) || [0.5, 0.5]; const q = Math.round(((f.rot || 0) / (Math.PI / 2))) % 2; return q ? [d, w] : [w, d]; }
function freeSpot(rc, w, d, pref) {
  const placed = P.furniture.filter(f => !['rug', 'fan', 'ac'].includes(f.type));
  const ok = (x, z) => x - w / 2 >= rc.x + 0.05 && x + w / 2 <= rc.x + rc.w - 0.05 && z - d / 2 >= rc.y + 0.05 && z + d / 2 <= rc.y + rc.h - 0.05 && placed.every(f => { const [fw, fd] = footprint(f); return Math.abs(f.x - x) >= (fw + w) / 2 || Math.abs(f.z - z) >= (fd + d) / 2; });
  if (pref && ok(pref[0], pref[1])) return pref;
  const cx = rc.x + rc.w / 2, cz = rc.y + rc.h / 2;
  for (let r = 0; r < 6; r += 0.3) for (let a = 0; a < 16; a++) { const x = cx + Math.cos(a * Math.PI / 8) * r, z = cz + Math.sin(a * Math.PI / 8) * r; if (ok(x, z)) return [x, z]; if (r === 0) break; }
  return pref || [cx, cz];
}
function anchorPos(rc, anchor, w, d) {
  const cx = rc.x + rc.w / 2, cz = rc.y + rc.h / 2, top = rc.y, bot = rc.y + rc.h, left = rc.x, right = rc.x + rc.w, m = 0.06;
  switch (anchor) {
    case 'top': return [cx, top + d / 2 + m, 0];
    case 'bottom': return [cx, bot - d / 2 - m, Math.PI];
    case 'left': return [left + d / 2 + m, cz, Math.PI / 2];
    case 'right': return [right - d / 2 - m, cz, -Math.PI / 2];
    case 'tr': return [right - w / 2 - m, top + d / 2 + m, 0];
    case 'tl': return [left + w / 2 + m, top + d / 2 + m, 0];
    case 'br': return [right - w / 2 - m, bot - d / 2 - m, Math.PI];
    case 'bl': return [left + w / 2 + m, bot - d / 2 - m, Math.PI];
    default: return [cx, cz, 0];
  }
}
function placeIn(room, type, opts = {}, anchor = 'center', exact = false) {
  const rc = room.rects.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (!rc) return null;
  const o = itemOpts(type, opts);
  let [w, d] = CATALOG[type].size(o);
  const [x, z, rot] = anchorPos(rc, anchor, w, d);
  if (Math.round(rot / (Math.PI / 2)) % 2) [w, d] = [d, w];
  const [fx, fz] = exact || ['rug', 'fan', 'ac'].includes(type) ? [x, z] : freeSpot(rc, w, d, [x, z]);
  const f = { id: uid(), type, x: +fx.toFixed(2), z: +fz.toFixed(2), rot, o };
  P.furniture.push(f); return f;
}
function furnishRoom(r) {
  const t = roomType(r.name), rc = r.rects.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (!rc) return 0;
  const n0 = P.furniture.length, big = rc.w * rc.h;
  if (t === 'living') {
    const both = /dining/i.test(r.name) && rc.h > 5.5;
    const zone = both ? { ...rc, h: rc.h * 0.55 } : rc, room = { ...r, rects: [zone] };
    placeIn(room, 'tv_unit', { size: big > 18 ? '65' : '55' }, 'top', true); placeIn(room, 'rug', { size: 'l' }, 'center', true);
    placeIn(room, 'sofa', { variant: big > 20 ? 'l' : '3' }, 'bottom'); placeIn(room, 'coffee_table', {}, 'center', true);
    placeIn(room, 'plant', {}, 'tr'); placeIn(room, 'fan', {}, 'center', true); placeIn(room, 'ac', {}, 'tl', true);
    if (rc.w > 4) placeIn(room, 'armchair', {}, 'left');
    if (both) placeIn({ ...r, rects: [{ ...rc, y: rc.y + rc.h * 0.55, h: rc.h * 0.45 }] }, 'dining', { seats: rc.w > 3.2 ? '6' : '4' }, 'center');
  } else if (t === 'bedroom' || t === 'kids') {
    const size = t === 'kids' ? 'single' : rc.w >= 3.6 && /master/i.test(r.name) ? 'king' : rc.w >= 3.2 ? 'queen' : 'double';
    const bed = placeIn(r, 'bed', { size }, 'top', true);
    const bw = CATALOG.bed.size({ size })[0];
    if (bed && rc.w > bw + 1.1) { P.furniture.push({ id: uid(), type: 'side_table', x: bed.x - bw / 2 - 0.3, z: rc.y + 0.3, rot: 0, o: itemOpts('side_table') }); }
    placeIn(r, 'wardrobe', { width: rc.w > 3.4 ? '2.4' : rc.w > 2.6 ? '1.8' : '1.2' }, 'bottom');
    if (t === 'kids') placeIn(r, 'study_desk', {}, 'right'); else if (rc.h > 3.6) placeIn(r, 'dresser', {}, 'right');
    placeIn(r, 'fan', {}, 'center', true); placeIn(r, 'ac', { ton: '1.5' }, 'left', true);
  } else if (t === 'kitchen') {
    const len = [3.6, 3, 2.4, 1.8].find(l => l <= rc.w - 0.8) || 1.8;
    placeIn(r, 'kitchen', { len: String(len), shape: rc.h > 2.6 && rc.w > 2.6 ? 'l' : 'straight' }, 'tl', true);
    placeIn(r, 'fridge', {}, 'br');
  } else if (t === 'dining') { placeIn(r, 'dining', { seats: big > 10 ? '6' : '4' }, 'center'); placeIn(r, 'fan', {}, 'center', true); }
  else if (t === 'bath') { placeIn(r, 'wc', {}, 'bl'); placeIn(r, 'basin', {}, 'tl'); if (big > 3.5) placeIn(r, 'shower', {}, 'tr'); }
  else if (t === 'pooja') placeIn(r, 'pooja', { size: big > 4 ? 'l' : 's' }, 'top', true);
  else if (t === 'study') { placeIn(r, 'study_desk', {}, 'top'); placeIn(r, 'bookshelf', {}, 'bottom'); placeIn(r, 'fan', {}, 'center', true); }
  else if (t === 'balcony') { placeIn(r, 'plant', {}, 'tl'); if (big > 4) placeIn(r, 'jhula', {}, 'center'); }
  else if (t === 'utility') placeIn(r, 'washer', {}, 'tl');
  return P.furniture.length - n0;
}
$('#autoBtn').onclick = () => {
  let n = 0, skipped = 0;
  for (const r of roomsInfo.rooms) { if (!r.name) continue; if (P.furniture.some(f => roomKeyAt(f.x, f.z)?.key === r.key)) { skipped++; continue; } n += furnishRoom(r); }
  if (!n) { toast(skipped ? 'Every named room already has furniture.' : 'Name your rooms in step 1 first (Bedroom, Kitchen, Living…).', 3500); return; }
  viewer.refreshFurniture(); changed('furniture'); toast(`Added ${n} items${skipped ? `; skipped ${skipped} rooms that already had furniture` : ''}. Click any item to change it.`, 3500);
};
$('#clearFurn').onclick = async () => { if (!P.furniture.length) return; if (!(await confirmBox('Remove all furniture from this home?'))) return; P.furniture = []; viewer.select(null); viewer.refreshFurniture(); changed('furniture'); };

// ----- styles -----
const PAINTS = [['#efe8dc', 'Ivory'], ['#ffffff', 'Brilliant white'], ['#e6d3b8', 'Sand'], ['#cfd8c4', 'Sage'], ['#cfdde6', 'Sky'], ['#ecd2cc', 'Blush'], ['#d08a6c', 'Terracotta'], ['#8f9399', 'Slate grey'], ['#7c4f63', 'Plum'], ['#2f4a6b', 'Indigo'], ['#e6c27a', 'Haldi yellow'], ['#2f4a3f', 'Bottle green']];
const EXT_PAINTS = [['#e9e2d6', 'Cream'], ['#ffffff', 'White'], ['#d9c3a6', 'Sandstone'], ['#c98a6a', 'Terracotta'], ['#b9b5ae', 'Grey'], ['#e8d9c0', 'Beige'], ['#cfd8c4', 'Sage']];
const PRESETS = {
  modern: { name: 'Modern', desc: 'Greys, black frames, wood floors', dots: ['#eceae6', '#8f9399', '#2b2a28', '#9a8c7d'], walls: { _: ['#eceae6', 'paint'], living: ['#8f9399', 'texture'] }, floors: { _: ['vitrified', '#e9e4dc'], bedroom: ['wood', '#9a8c7d'], kids: ['wood', '#9a8c7d'], bath: ['vitrified', '#b9b5ae'], kitchen: ['vitrified', '#b9b5ae'] }, fabric: '#8a8d90', wood: '#2b2a28', sheet: '#f1eee8', cab: '#2b2a28', top: 'quartz', appl: '#2b2b2b', door: ['flush', '#7d7f82'], win: ['sliding', '#2b2a28', 'none'], curtain: '#e9dcc6', ext: '#e8e6e1' },
  indian: { name: 'Indian contemporary', desc: 'Warm teak, marble, terracotta accents', dots: ['#efe3cf', '#c4572e', '#8a5a3c', '#e8d9c0'], walls: { _: ['#efe3cf', 'paint'], living: ['#c4572e', 'texture'], pooja: ['#e6c27a', 'paint'] }, floors: { _: ['vitrified', '#c9ae8c'], living: ['marble', '#e8d9c0'], pooja: ['marble', '#f3f1ed'], bedroom: ['wood', '#a8754a'], kitchen: ['granite', '#4a4643'] }, fabric: '#c99a2e', wood: '#8a5a3c', sheet: '#e9c9a3', cab: '#8a5a3c', top: 'granite', appl: '#c9ccce', door: ['panel', '#8a5a3c'], win: ['casement', '#8a5a3c', 'decor'], curtain: '#a65a3f', ext: '#efe0c4' },
  royal: { name: 'Royal heritage', desc: 'Marble, plum wallpaper, walnut', dots: ['#e8d9c0', '#7c4f63', '#5b3a29', '#d6b44a'], walls: { _: ['#e8d9c0', 'paint'], living: ['#7c4f63', 'wallpaper'], bedroom: ['#d9c3b3', 'wallpaper'] }, floors: { _: ['marble', '#f3f1ed'], bedroom: ['marble', '#e8d9c0'], bath: ['marble', '#2c2a2a'] }, fabric: '#7c4f63', wood: '#5b3a29', sheet: '#d6b44a', cab: '#5b3a29', top: 'marble', appl: '#c9ccce', door: ['panel', '#5b3a29'], win: ['french', '#5b3a29', 'none'], curtain: '#7c4f63', ext: '#e8d9c0' },
  scandi: { name: 'Scandinavian', desc: 'Light oak, white, soft sage', dots: ['#f4f2ee', '#cfd8c4', '#c49a6c', '#c7d6e6'], walls: { _: ['#f4f2ee', 'paint'], living: ['#cfd8c4', 'paint'] }, floors: { _: ['wood', '#c9a072'], bath: ['vitrified', '#f4f4f2'], kitchen: ['vitrified', '#f4f4f2'] }, fabric: '#d8c7ad', wood: '#c49a6c', sheet: '#c7d6e6', cab: '#ece8e1', top: 'quartz', appl: '#f2f2f2', door: ['flush', '#ece8e1'], win: ['casement', '#f2f0ec', 'none'], curtain: '#e9dcc6', ext: '#f4f2ee' },
  minimal: { name: 'Minimal white', desc: 'All white, marble, no clutter', dots: ['#ffffff', '#f3f1ed', '#ece8e1', '#d8c7ad'], walls: { _: ['#ffffff', 'paint'] }, floors: { _: ['marble', '#f3f1ed'] }, fabric: '#d8c7ad', wood: '#ece8e1', sheet: '#f1eee8', cab: '#ece8e1', top: 'quartz', appl: '#f2f2f2', door: ['flush', '#ece8e1'], win: ['sliding', '#f2f0ec', 'none'], curtain: 'none', ext: '#ffffff' },
  earthy: { name: 'Earthy rustic', desc: 'Brick, Kota stone, deep green', dots: ['#e6d3b8', '#c4572e', '#2f4a3f', '#a59a85'], walls: { _: ['#e6d3b8', 'texture'], living: ['#c4572e', 'brick'] }, floors: { _: ['kota', '#a59a85'], bedroom: ['wood', '#5e3d2a'], kitchen: ['cement', '#b9b6b0'] }, fabric: '#a65a3f', wood: '#5b3a29', sheet: '#9fb79a', cab: '#2f4a3f', top: 'granite', appl: '#c9ccce', door: ['panel', '#5b3a29'], win: ['casement', '#5b3a29', 'bars'], curtain: '#9fb79a', ext: '#d9c3a6' },
};
function applyPreset(key) {
  const S = PRESETS[key]; if (!S) return false;
  P.finishes.wall = S.walls._[0]; P.finishes.exterior = S.ext;
  for (const r of roomsInfo.rooms) {
    const t = roomType(r.name), w = S.walls[t] || S.walls._, f = S.floors[t] || S.floors._;
    P.finishes.rooms[r.key] = { floor: f[0], floorColor: f[1], wall: w[0], wallFinish: w[1] };
  }
  for (const f of P.furniture) {
    const o = itemOpts(f.type, f.o), keys = new Set(CATALOG[f.type].opts.map(d => d.k));
    if (keys.has('color') && ['sofa', 'armchair', 'jhula'].includes(f.type)) o.color = S.fabric;
    if (keys.has('color') && ['fridge', 'washer'].includes(f.type)) o.color = S.appl;
    if (keys.has('wood') && f.type !== 'pooja') o.wood = S.wood;
    if (f.type === 'bed') o.sheet = S.sheet;
    if (f.type === 'kitchen') { o.cab = S.cab; o.top = S.top; }
    f.o = o;
  }
  for (const o of P.openings) {
    if (o.type === 'door' && o.style !== 'main') { o.style = S.door[0]; o.finish = S.door[1]; }
    if (o.type === 'window') { o.style = S.win[0]; o.frame = S.win[1]; o.grill = S.win[2]; o.curtain = S.curtain; }
  }
  return true;
}
function renderStyles() {
  $('#presets').innerHTML = Object.entries(PRESETS).map(([k, s]) => `<button class="preset" data-preset="${k}"><span class="dots">${s.dots.map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${esc(s.name)}</b><span>${esc(s.desc)}</span></button>`).join('');
  $$('#presets .preset').forEach(b => b.onclick = () => { pushHist(); applyPreset(b.dataset.preset); rebuild(); changed('finish'); renderStyles(); toast(PRESETS[b.dataset.preset].name + ' style applied. Undo with Ctrl+Z on the plan screen, or pick another style.'); });
  const list = $('#roomList'); list.innerHTML = '';
  for (const r of roomsInfo.rooms) {
    const f = roomFinish(P, r.key), b = document.createElement('button'); b.className = 'rbtn';
    const s = document.createElement('span'); s.textContent = `${r.name || 'Unnamed space'} · ${FLOORS[f.floor].name}`;
    const i = document.createElement('i'); i.style.background = `linear-gradient(90deg,${f.wall} 50%,${f.floorColor} 50%)`;
    b.append(s, i); b.onclick = () => { viewer.select({ kind: 'room', id: r.key }); viewer.focus(r.px, r.py, Math.max(6, Math.sqrt(r.area) * 2.2)); };
    list.append(b);
  }
  if (!roomsInfo.rooms.length) list.innerHTML = '<p class="muted small">No closed rooms found.</p>';
  const ext = $('#extPaint'); ext.innerHTML = ''; ext.append(swatchRow(EXT_PAINTS, P.finishes.exterior, v => { P.finishes.exterior = v; rebuild(); changed('finish'); renderStyles(); }, false));
  $('#wallH').value = String(P.wallH);
}
$('#wallH').onchange = e => { P.wallH = +e.target.value; rebuild(); changed('finish'); };

// ----- budget -----
function renderBudget() {
  const est = estimate(P, roomsInfo.rooms, CATALOG);
  $('#budTotal').textContent = inr(est.total);
  $('#budSub').textContent = `${Math.round(est.carpetSqft).toLocaleString('en-IN')} sq ft carpet area · about ${inr(est.total / Math.max(1, est.carpetSqft))} per sq ft for finishes and furniture`;
  let g = '';
  $('#budTable tbody').innerHTML = est.lines.map(l => { const head = l.group !== g ? `<tr><th colspan="3">${esc(l.group)}</th></tr>` : ''; g = l.group; return head + `<tr><td>${esc(l.label)}</td><td class="n">${esc(l.qty)}</td><td class="n">${inr(l.amt)}</td></tr>`; }).join('');
  const r = P.rates; r.wall ||= {};
  const fields = [...Object.entries(FLOORS).map(([k, f]) => [`floor.${k}`, `${f.name}, ₹ per sq ft`, r.floor[k] ?? f.rate]), ...Object.entries(WALL_FINISHES).map(([k, f]) => [`wall.${k}`, `${f.name}, ₹ per sq ft`, r.wall[k] ?? f.rate]), ['exterior', 'Exterior paint, ₹ per sq ft', r.exterior ?? 30]];
  $('#rates').innerHTML = fields.map(([k, lab, v]) => `<label class="f">${esc(lab)}<input type="number" min="0" step="1" data-rate="${k}" value="${v}"></label>`).join('');
  $$('#rates input').forEach(i => i.onchange = () => { const v = Math.max(0, +i.value || 0), k = i.dataset.rate; if (k.startsWith('floor.')) P.rates.floor[k.slice(6)] = v; else if (k.startsWith('wall.')) P.rates.wall[k.slice(5)] = v; else P.rates[k] = v; changed('finish'); renderBudget(); });
}

// ----- Vastu -----
function entrances() {
  const ri = roomsInfo; if (!ri.lab) return [];
  const out = [];
  const doors = P.openings.filter(o => o.type === 'door').sort((a, b) => (b.style === 'main') - (a.style === 'main'));
  for (const o of doors) {
    const w = P.walls.find(w => w.id === o.wall); if (!w) continue;
    const L = wallLen(w), ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, cx = w.x1 + ux * o.pos, cy = w.y1 + uy * o.pos;
    const side = s => { const x = cx - uy * s, y = cy + ux * s; const ix = Math.floor((x - ri.ox) / ri.cs), iy = Math.floor((y - ri.oy) / ri.cs); return ri.lab[iy * ri.nx + ix]; };
    const d = w.t / 2 + 0.3, a = side(d), b = side(-d);
    if ((a === 0) !== (b === 0)) out.push({ x: cx, y: cy, wall: w.id });
  }
  return out;
}
let vOverlay = false;
function renderVastu() {
  $('#northIn').value = P.north;
  $('#compassSvg').innerHTML = `<circle r="30" fill="none" stroke="currentColor" stroke-opacity=".3"/><g transform="rotate(${P.north})"><path d="M0-26 8 4H-8z" fill="#b4432a"/><text y="18" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">N</text></g>`;
  const list = [...vastu(P, roomsInfo.rooms, entrances().slice(0, 1)), ...vastuItems(P, CATALOG)];
  const sc = vastuScore(list);
  $('#vScore').textContent = sc == null ? '–' : sc + '%'; $('#vScoreTxt').textContent = sc == null ? 'Name your rooms to get a Vastu score' : sc >= 80 ? 'Vastu score: very good' : sc >= 60 ? 'Vastu score: fair, a few changes would help' : 'Vastu score: several rooms are in usually avoided zones';
  const icon = { good: '✓', ok: '–', avoid: '!', none: '·' };
  $('#vastuList').innerHTML = list.length ? list.map(v => `<div class="v ${v.verdict}"><span class="ic" aria-hidden="true">${icon[v.verdict]}</span><div><b>${esc(v.name)}</b> ${/^(head|facing)/.test(v.zone) ? '' : 'is in the '}<b>${esc(v.zone)}</b>.${v.verdict === 'good' ? ' This matches traditional guidance.' : v.verdict === 'avoid' ? ` Usually avoided; ${esc(v.best)} is preferred.` : v.verdict === 'ok' ? ` Acceptable; ${esc(v.best)} is preferred.` : ' No rule for this room.'}</div></div>`).join('') : '<p class="muted small">Name your rooms to see Vastu guidance.</p>';
}
$('#northIn').oninput = e => { P.north = +e.target.value; renderVastu(); if (vOverlay) viewer?.setVastu(true); changed('finish'); };
$$('[data-north]').forEach(b => b.onclick = () => { P.north = +b.dataset.north; renderVastu(); if (vOverlay) viewer?.setVastu(true); changed('finish'); });
$('#vOverlay').onclick = e => { vOverlay = !vOverlay; e.currentTarget.setAttribute('aria-pressed', String(vOverlay)); e.currentTarget.textContent = vOverlay ? 'Hide zones' : 'Show zones on the floor'; viewer?.setVastu(vOverlay); if (vOverlay) viewer?.setMode('top'); };
$('#vFix').onclick = () => { showTab('ai'); askDesigner('Improve the Vastu of this home without moving walls: rotate beds so the head points South or East, move items to better zones where possible, and tell me which rooms would need a layout change.'); };

// ----- AI designer -----
const AI_CHIPS = ['Make it modern and minimal', 'Royal look for the living room', 'Kitchen mein white quartz aur green cabinets', 'King bed and walnut wardrobe in the master bedroom', 'Add curtains and grills to all windows', 'Keep total under ₹8 lakh', 'Vastu ke hisaab se arrange karo'];
function renderAIChips() { $('#aiChips').innerHTML = AI_CHIPS.map(c => `<button type="button" class="chip">${esc(c)}</button>`).join(''); $$('#aiChips .chip').forEach(b => b.onclick = () => askDesigner(b.textContent)); }
let aiUndo = null, aiCtl = null;
function homeSummary() {
  const rn = k => roomsInfo.rooms.find(r => r.key === k)?.name || '';
  const est = estimate(P, roomsInfo.rooms, CATALOG);
  return {
    rooms: roomsInfo.rooms.map(r => { const f = roomFinish(P, r.key); return { name: r.name || 'Unnamed space', sqft: Math.round(r.area * SQFT), zone: zoneOf(P, r.px, r.py), floor: f.floor, floorColor: f.floorColor, wall: f.wall, wallFinish: f.wallFinish }; }),
    items: P.furniture.map(f => ({ id: f.id, type: f.type, room: roomKeyAt(f.x, f.z)?.name || '', rotationDeg: Math.round((f.rot || 0) * 180 / Math.PI), opts: itemOpts(f.type, f.o) })),
    openings: P.openings.map(o => { const w = P.walls.find(w => w.id === o.wall); let rooms = []; if (w) { const L = wallLen(w), ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, cx = w.x1 + ux * o.pos, cy = w.y1 + uy * o.pos, d = w.t / 2 + 0.3; rooms = [roomKeyAt(cx - uy * d, cy + ux * d)?.name || 'outside', roomKeyAt(cx + uy * d, cy - ux * d)?.name || 'outside']; } return { id: o.id, type: o.type, style: o.style || null, widthM: o.w, between: rooms, grill: o.grill || 'none', curtain: o.curtain || 'none' }; }),
    exterior: P.finishes.exterior, northDegrees: P.north, totalEstimateINR: Math.round(est.total),
    vastu: [...vastu(P, roomsInfo.rooms, entrances().slice(0, 1)), ...vastuItems(P, CATALOG)].filter(v => v.verdict !== 'good').map(v => `${v.name}: ${v.zone} (${v.verdict}; prefer ${v.best})`),
  };
}
function optionSpec() {
  return {
    items: Object.fromEntries(Object.entries(CATALOG).map(([k, c]) => [k, Object.fromEntries(c.opts.map(d => [d.k, d.type === 'color' ? 'any #rrggbb' : d.choices.map(x => x[0])]))])),
    floors: Object.fromEntries(Object.entries(FLOORS).map(([k, f]) => [k, f.colors.map(c => c[0])])), wallFinishes: Object.keys(WALL_FINISHES),
    doorStyles: DOOR_STYLES.map(x => x[0]), windowStyles: WINDOW_STYLES.map(x => x[0]), grills: GRILLS.map(x => x[0]), presets: Object.keys(PRESETS),
  };
}
function chatMsg(kind, text, list) {
  const d = document.createElement('div'); d.className = 'msg ' + kind; d.textContent = text;
  if (list?.length) { const ul = document.createElement('ul'); for (const t of list) { const li = document.createElement('li'); li.textContent = t; ul.append(li); } d.append(ul); }
  $('#chat').append(d); $('#chat').scrollTop = 1e6; return d;
}
async function askDesigner(text) {
  text = String(text || '').trim().slice(0, 800); if (!text) return;
  showTab('ai');
  if (!caps.sample) { toast(capsReady ? 'Claude is not available in this view.' : 'Still connecting to Claude, try again in a moment.'); return; }
  chatMsg('me', text); $('#aiIn').value = '';
  const wait = chatMsg('ai', 'Thinking…');
  $('#aiSend').disabled = true; $('#aiStop').hidden = false; aiCtl = new AbortController();
  const prompt = `You are the interior designer inside Ghar3D, an app where people design Indian homes in 3D. Change the home to do what the user asks, using only the actions below.

HOME (JSON): ${JSON.stringify(homeSummary())}
ALLOWED OPTION VALUES (JSON): ${JSON.stringify(optionSpec())}

USER: ${text}

Reply with only one JSON object:
{"reply":"what you did, in under 70 words, in the user's language (Hinglish if they wrote Hinglish)","actions":[ ... ]}
Action shapes (use exact room names and item/opening ids from HOME):
{"op":"room","room":"Kitchen","floor":"marble","floorColor":"#f3f1ed","wall":"#efe8dc","wallFinish":"paint"}  (any field optional)
{"op":"add","item":"sofa","room":"Living Room","place":"top|bottom|left|right|center|tl|tr|bl|br","opts":{"variant":"l","color":"#8a8d90"}}
{"op":"edit","id":"<item id>","opts":{...},"rotateDeg":90,"moveTo":"Room name"}
{"op":"remove","id":"<item id>"}
{"op":"opening","id":"<opening id>","style":"main","finish":"#5b3a29","frame":"#2b2a28","grill":"bars","curtain":"#e9dcc6 or none","widthM":1.2}
{"op":"openings","type":"window","style":"casement","frame":"#f2f0ec","grill":"none","curtain":"#e9dcc6"}  (all doors or all windows)
{"op":"preset","name":"modern"}  (whole-home style; then refine with other actions)
{"op":"exterior","color":"#e9e2d6"}
Rules: colours as #rrggbb; only option values listed; place items in rooms that exist; at most 40 actions. For Vastu, the bed head direction is rotateDeg (0 = head towards the top of the plan; north is northDegrees clockwise from the top). If the request needs moving walls or rooms, say so in reply (walls are edited in step 1). If the user only asks a question, answer in reply with no actions.`;
  try {
    const res = await caps.sample.json(prompt, { modelTier: 'default', cache: false, signal: aiCtl.signal });
    if (!res || typeof res !== 'object') throw { code: 'invalid_json' };
    const before = snapshotPlan(), done = applyActions(Array.isArray(res.actions) ? res.actions.slice(0, 40) : []);
    if (done.length) { aiUndo = before; $('#aiUndo').disabled = false; roomsInfo = computeRooms(P); rebuild(); changed('ai'); renderStyles(); }
    wait.remove(); chatMsg('ai', String(res.reply || (done.length ? 'Done.' : 'No changes made.')).slice(0, 600), done);
  } catch (e) {
    wait.remove();
    const c = e?.code;
    chatMsg('ai', c === 'cancelled' ? 'Stopped.' : c === 'not_granted' || c === 'sampling_disabled' ? 'Claude is not allowed in this view.' : c === 'rate_limited' ? 'Claude is busy. Try again in a little while.' : 'Sorry, that did not work. Try saying it another way.');
  } finally { $('#aiSend').disabled = false; $('#aiStop').hidden = true; }
}
function applyActions(actions) {
  const done = [];
  const findRoom = n => { const s = String(n || '').toLowerCase().trim(); return roomsInfo.rooms.find(r => r.name.toLowerCase() === s) || roomsInfo.rooms.find(r => r.name && (r.name.toLowerCase().includes(s) || s.includes(r.name.toLowerCase()))); };
  const cleanOpts = (type, o) => { const out = {}; for (const d of CATALOG[type].opts) { const v = o?.[d.k]; if (v == null) continue; if (d.type === 'color' && HEX.test(String(v))) out[d.k] = String(v).toLowerCase(); if (d.type === 'choice' && d.choices.some(c => String(c[0]) === String(v))) out[d.k] = String(v); } return out; };
  for (const a of actions) {
    try {
      if (a.op === 'preset' && PRESETS[a.name]) { applyPreset(a.name); done.push(`Applied the ${PRESETS[a.name].name} style`); }
      else if (a.op === 'room') {
        const r = findRoom(a.room); if (!r) continue; const p = {};
        if (FLOORS[a.floor]) { p.floor = a.floor; p.floorColor = FLOORS[a.floor].colors[0][0]; }
        if (HEX.test(a.floorColor || '')) p.floorColor = a.floorColor; if (HEX.test(a.wall || '')) p.wall = a.wall; if (WALL_FINISHES[a.wallFinish]) p.wallFinish = a.wallFinish;
        if (Object.keys(p).length) { P.finishes.rooms[r.key] = { ...(P.finishes.rooms[r.key] || {}), ...p }; done.push(`${r.name}: ${[p.floor && FLOORS[p.floor].name, p.wallFinish && WALL_FINISHES[p.wallFinish].name, p.wall && 'new wall colour'].filter(Boolean).join(', ') || 'updated'}`); }
      } else if (a.op === 'add' && CATALOG[a.item]) {
        const r = findRoom(a.room); if (!r) continue;
        const anchor = ['top', 'bottom', 'left', 'right', 'center', 'tl', 'tr', 'bl', 'br'].includes(a.place) ? a.place : 'center';
        const f = placeIn(r, a.item, cleanOpts(a.item, a.opts), anchor); if (f) done.push(`Added ${CATALOG[a.item].label ? CATALOG[a.item].label(f.o) : CATALOG[a.item].name} in ${r.name}`);
      } else if (a.op === 'edit') {
        const f = P.furniture.find(f => f.id === a.id); if (!f) continue;
        f.o = { ...itemOpts(f.type, f.o), ...cleanOpts(f.type, a.opts) };
        if (Number.isFinite(+a.rotateDeg)) f.rot = ((+a.rotateDeg % 360) + 360) % 360 * Math.PI / 180;
        if (a.moveTo) { const r = findRoom(a.moveTo); if (r) { P.furniture = P.furniture.filter(x => x !== f); const n = placeIn(r, f.type, f.o, 'center'); if (n) { n.id = f.id; n.rot = f.rot; } } }
        done.push(`Changed ${CATALOG[f.type].name.toLowerCase()}`);
      } else if (a.op === 'remove') { const f = P.furniture.find(f => f.id === a.id); if (f) { P.furniture = P.furniture.filter(x => x !== f); done.push(`Removed ${CATALOG[f.type]?.name.toLowerCase() || 'item'}`); } }
      else if (a.op === 'opening' || a.op === 'openings') {
        const list = a.op === 'opening' ? P.openings.filter(o => o.id === a.id) : P.openings.filter(o => o.type === a.type);
        for (const o of list) {
          const styles = (o.type === 'door' ? DOOR_STYLES : WINDOW_STYLES).map(x => x[0]);
          if (styles.includes(a.style) && !(a.op === 'openings' && o.style === 'main')) o.style = a.style;
          if (HEX.test(a.finish || '')) o.finish = a.finish; if (HEX.test(a.frame || '')) o.frame = a.frame;
          if (GRILLS.some(g => g[0] === a.grill)) o.grill = a.grill; if (a.curtain === 'none' || HEX.test(a.curtain || '')) o.curtain = a.curtain;
          if (a.op === 'opening' && +a.widthM >= 0.5 && +a.widthM <= 4) o.w = +(+a.widthM).toFixed(2);
        }
        if (list.length) done.push(a.op === 'opening' ? `Updated a ${list[0].type}` : `Updated all ${a.type}s`);
      } else if (a.op === 'exterior' && HEX.test(a.color || '')) { P.finishes.exterior = a.color; done.push('New outside colour'); }
    } catch { /* skip bad action */ }
  }
  return done;
}
$('#aiForm').onsubmit = e => { e.preventDefault(); askDesigner($('#aiIn').value); };
$('#aiIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); askDesigner($('#aiIn').value); } });
$('#aiStop').onclick = () => aiCtl?.abort();
$('#aiUndo').onclick = () => { if (!aiUndo) return; const o = JSON.parse(aiUndo); Object.assign(P, { walls: o.walls, openings: o.openings, labels: o.labels, furniture: o.furniture, finishes: o.finishes }); aiUndo = null; $('#aiUndo').disabled = true; roomsInfo = computeRooms(P); viewer.select(null); rebuild(); changed('ai'); renderStyles(); chatMsg('ai', 'Undone.'); };

// ----- tour -----
$('#tourBtn').onclick = async () => {
  if (!viewer) return;
  $('#tourBusy').hidden = false;
  try {
    const { blob, ext } = await viewer.recordTour(p => ($('#tourBar').style.width = Math.round(p * 100) + '%'));
    $('#tourBusy').hidden = true;
    const url = URL.createObjectURL(blob);
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Your tour"><h2>Your tour is ready</h2><video controls autoplay muted playsinline></video><p class="muted small">${ext === 'webm' ? 'Saved as WebM. It plays in Chrome, Firefox and VLC; WhatsApp may need it converted to MP4.' : 'Saved as MP4, ready for WhatsApp and Instagram.'}</p><div class="row"><button class="btn primary" data-s>Download video</button><button class="btn" data-c>Close</button></div></div>`;
    m.querySelector('video').src = url; document.body.append(m);
    m.querySelector('[data-c]').onclick = () => { URL.revokeObjectURL(url); m.remove(); };
    m.querySelector('[data-s]').onclick = async () => {
      if (!caps.downloads) { toast('Downloads are not available in this view.'); return; }
      try { await caps.downloads.save({ filename: `${safeName(P.name)}-tour.${ext}`, data: blob }); toast('Video saved.'); }
      catch (e) { if (e?.code !== 'declined') toast('The video could not be saved here.'); }
    };
  } catch (e) { $('#tourBusy').hidden = true; toast(e?.message || 'Could not film the tour in this browser.', 4000); }
};
const safeName = s => (s || 'home').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'home';

// ---------------- save / load ----------------
function makeThumb() {
  if (viewer && current === 'design') return viewer.snapshot(320, 200);
  // plan sketch thumbnail
  const c = document.createElement('canvas'); c.width = 320; c.height = 200; const x = c.getContext('2d');
  x.fillStyle = '#f6f3ee'; x.fillRect(0, 0, 320, 200);
  if (!P.walls.length) return c.toDataURL('image/jpeg', 0.7);
  const b = bounds(P), s = Math.min(280 / (b.w || 1), 170 / (b.h || 1)), ox = 160 - b.cx * s, oy = 100 - b.cy * s;
  x.strokeStyle = '#b4432a'; x.lineCap = 'square';
  for (const w of P.walls) { x.lineWidth = Math.max(2, w.t * s); x.beginPath(); x.moveTo(ox + w.x1 * s, oy + w.y1 * s); x.lineTo(ox + w.x2 * s, oy + w.y2 * s); x.stroke(); }
  return c.toDataURL('image/jpeg', 0.7);
}
function serialise(withImg = true) {
  const o = { ...P, thumb: P.thumb };
  if (!withImg) o.img = P.img ? { ...P.img, url: '' } : null;
  return o;
}
function sizeOf(o) { return new Blob([JSON.stringify(o)]).size; }
const LS = 'ghar3d.homes';
function localAll() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; } }
function localPut(p) { try { const a = localAll(); a[p.id] = p; localStorage.setItem(LS, JSON.stringify(a)); return true; } catch { return false; } }

async function save() {
  if (!P.walls.length) { toast('Nothing to save yet.'); return; }
  P.name = $('#projName').value.trim().slice(0, 80) || 'My home';
  P.updatedAt = Date.now(); P.thumb = makeThumb(); P.sqft = Math.round(roomsInfo.rooms.reduce((s, r) => s + r.area, 0) * SQFT);
  let body = serialise(true);
  if (sizeOf(body) > 240000) body = serialise(false);
  $('#saveState').textContent = 'Saving…';
  try {
    if (caps.db && me) await caps.db.collection('data/users/' + me).doc(P.id).set(body);
    else if (!localPut(body)) throw { code: 'local' };
    dirty = false; $('#saveState').textContent = caps.db && me ? 'Saved to your homes' : 'Saved in this browser';
    if (P.sharedAs) shareHome(true);
  } catch (e) {
    $('#saveState').textContent = 'Not saved';
    toast(e?.code === 'invalid_argument' ? 'You can view this page but not save here. Use “Download file” instead.' : e?.code === 'quota_exceeded' ? 'Storage is full. Delete an old home first.' : 'Could not save. Try “Download file” instead.', 4500);
  }
}
$('#saveBtn').onclick = save; $('#save2').onclick = save;

function openProject(p, asCopy = null) {
  P = normalise(JSON.parse(JSON.stringify(p)));
  if (asCopy) { P.id = uid(); P.name = 'Copy of ' + P.name; P.sharedFrom = asCopy; P.sharedAs = null; P.createdAt = Date.now(); }
  hist = []; fut = []; sel = null; detCanvas = null; lastDet = null; underlay = null; dirty = !!asCopy;
  $('#projName').value = P.name; $('#saveState').textContent = asCopy ? 'Unsaved copy' : 'Saved';
  roomsInfo = computeRooms(P);
  if (viewer) viewer.select(null);
  show('design');
}
$('#exportBtn').onclick = async () => {
  if (!caps.downloads) { toast('Downloads are not available in this view.'); return; }
  try { await caps.downloads.save({ filename: safeName(P.name) + '.ghar3d.json', data: JSON.stringify(serialise(true)) }); toast('File saved.'); }
  catch (e) { if (e?.code !== 'declined') toast('Could not save the file here.'); }
};
$('#importIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const o = JSON.parse(await f.text()); if (!Array.isArray(o.walls)) throw 0; openProject(o); P.id = o.id || uid(); toast('Home opened.'); }
  catch { toast('That file is not a Ghar3D home.'); }
};

// ---------------- sharing & community ----------------
const SHARE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const code = () => Array.from({ length: 7 }, () => SHARE_CHARS[Math.floor(Math.random() * SHARE_CHARS.length)]).join('');
async function shareHome(quiet = false) {
  if (!caps.db || !me) { toast('Sharing needs you to be signed in to Claude with edit access to this page.', 4000); return; }
  if (!P.walls.length) return;
  const pid = P.sharedAs || code();
  P.sharedAs = pid;
  const rooms = roomsInfo.rooms;
  const body = { ...serialise(false), owner: me, code: pid };
  try {
    if (!quiet) $('#shareBtn').disabled = true;
    await caps.db.doc(`shares/${me}/homes/${pid}`).set(body);
    const idxRef = caps.db.doc('shares/' + me);
    const cur = (await idxRef.get()).data()?.homes || [];
    const entry = { code: pid, name: P.name, thumb: P.thumb || makeThumb(), updatedAt: Date.now(), rooms: rooms.filter(r => r.name).length, sqft: Math.round(rooms.reduce((s, r) => s + r.area, 0) * SQFT) };
    const homes = [entry, ...cur.filter(h => h.code !== pid)].slice(0, 12);
    await idxRef.set({ homes });
    if (!quiet) { await caps.db.collection('data/users/' + me).doc(P.id).set(serialise(sizeOf(serialise(true)) < 240000)).catch(() => {}); dirty = false; $('#saveState').textContent = 'Saved'; }
    renderShare(); if (!quiet) toast('Shared. Anyone with the code can open a copy.');
  } catch (e) {
    toast(e?.code === 'invalid_argument' ? 'You have view-only access, so you cannot share from here.' : 'Could not share right now.', 4000);
  } finally { $('#shareBtn').disabled = false; }
}
$('#shareBtn').onclick = () => shareHome(false);
$$('[data-copy]').forEach(b => b.onclick = async () => { const v = $('#' + b.dataset.copy).value; try { await navigator.clipboard.writeText(v); toast('Copied.'); } catch { $('#' + b.dataset.copy).select(); toast('Select and copy the text.'); } });

let cmtUnsub = null, cmtKey = null;
function renderShare() {
  $('#cloudNote').textContent = caps.db && me ? 'Homes save to your Claude account and open on any device.' : capsReady ? 'Cloud saving is not available in this view, so homes are kept in this browser. Use “Download file” to keep a copy.' : 'Connecting…';
  $('#shareBtn').hidden = !(caps.db && me) || canWrite === false;
  $('#shareNote').textContent = caps.db && me ? (P.sharedAs ? 'This home is shared. Saving updates the shared copy too.' : 'Publish a copy to Community homes. Anyone who opens it gets their own copy to change.') : 'Sharing needs Claude sign-in and edit access to this page.';
  $('#shareOut').hidden = !P.sharedAs;
  if (P.sharedAs) { $('#shareCode').value = P.sharedAs; $('#shareLink').value = ARTIFACT_URL ? ARTIFACT_URL + '#h-' + P.sharedAs : 'Open Ghar3D and enter code ' + P.sharedAs; }
  const key = P.sharedAs || P.sharedFrom?.code || null;
  $('#cmtSec').hidden = !(key && caps.db);
  if (key && caps.db && key !== cmtKey) {
    cmtUnsub?.(); cmtKey = key;
    cmtUnsub = caps.db.collection(`talk/${key}/c`).orderBy('at', 'asc').limit(200).onSnapshot(async s => {
      const docs = s.docs.map(d => ({ id: d.id, ...d.data() }));
      const names = caps.user?.profiles ? await caps.user.profiles([...new Set(docs.map(d => d.by).filter(Boolean))]).catch(() => ({})) : {};
      const box = $('#cmts'); box.innerHTML = '';
      if (!docs.length) { box.innerHTML = '<p class="muted small">No comments yet.</p>'; return; }
      for (const d of docs) {
        const el = document.createElement('div'); el.className = 'cmt';
        const sm = document.createElement('small'); sm.textContent = (names?.[d.by]?.name || 'Someone') + ' · ' + new Date(d.at || 0).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
        const t = document.createElement('div'); t.textContent = String(d.text || '');
        el.append(sm, t);
        if (d.by === me) { const x = document.createElement('button'); x.className = 'btn small'; x.textContent = 'Delete'; x.style.marginTop = '6px'; x.onclick = () => caps.db.doc(`talk/${key}/c/${d.id}`).delete().catch(() => toast('Could not delete.')); el.append(x); }
        box.append(el);
      }
    }, () => { $('#cmts').innerHTML = '<p class="muted small">Comments could not load.</p>'; });
  }
}
$('#cmtForm').onsubmit = async e => {
  e.preventDefault(); const v = $('#cmtIn').value.trim().slice(0, 400); if (!v || !cmtKey || !caps.db) return;
  try { await caps.db.collection(`talk/${cmtKey}/c`).add({ text: v, by: me, at: Date.now() }); $('#cmtIn').value = ''; }
  catch { toast('Could not post. You may have view-only access.'); }
};

async function galleryEntries() {
  if (!caps.db) return [];
  const s = await caps.db.collection('shares').limit(300).get();
  const out = [];
  for (const d of s.docs) for (const h of (d.data()?.homes || [])) if (h && typeof h.code === 'string') out.push({ ...h, owner: d.id });
  return out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
async function openShared(codeStr) {
  const c = String(codeStr || '').trim().toLowerCase().replace(/^#?h-/, '');
  if (!/^[a-z0-9]{4,12}$/.test(c)) { toast('That code does not look right.'); return; }
  if (!caps.db) { toast('Shared homes need Claude sign-in.'); return; }
  try {
    const g = await galleryEntries(); const e = g.find(x => x.code === c);
    if (!e) { toast('No shared home with that code.'); return; }
    const d = await caps.db.doc(`shares/${e.owner}/homes/${c}`).get();
    if (!d.exists) { toast('That home is no longer shared.'); return; }
    const data = d.data();
    if (e.owner === me) { const mine = await caps.db.collection('data/users/' + me).doc(data.id).get().catch(() => null); openProject(mine?.exists ? mine.data() : data); }
    else openProject(data, { code: c, owner: e.owner });
  } catch { toast('Could not open that home.'); }
}
$('#codeForm').onsubmit = e => { e.preventDefault(); openShared($('#codeIn').value); };

function card(h, onOpen, by) {
  const b = document.createElement('button'); b.className = 'card';
  const img = h.thumb && /^data:image\/jpeg;base64,/.test(h.thumb) ? Object.assign(document.createElement('img'), { src: h.thumb, alt: '' }) : Object.assign(document.createElement('div'), { className: 'ph' });
  const meta = document.createElement('div'); meta.className = 'meta';
  const s = document.createElement('strong'); s.textContent = h.name || 'Untitled home';
  const sp = document.createElement('span'); sp.textContent = [by, h.sqft ? h.sqft.toLocaleString('en-IN') + ' sq ft' : '', h.updatedAt ? new Date(h.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''].filter(Boolean).join(' · ');
  meta.append(s, sp); b.append(img, meta); b.onclick = onOpen; return b;
}
async function renderHomeLists() {
  const my = $('#myHomes'), gal = $('#gallery');
  // mine
  let mine = [];
  try {
    if (caps.db && me) mine = (await caps.db.collection('data/users/' + me).orderBy('updatedAt', 'desc').limit(40).get()).docs.map(d => d.data());
    else mine = Object.values(localAll()).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch { mine = []; }
  $('#myNote').textContent = caps.db && me ? 'Saved to your Claude account.' : capsReady ? 'Saved in this browser only.' : '';
  my.innerHTML = '';
  if (!mine.length) my.innerHTML = '<div class="empty">No saved homes yet. Upload a plan or try the sample to start.</div>';
  for (const p of mine) my.append(card(p, () => openProject(p)));
  // community
  gal.innerHTML = '';
  if (!caps.db) { gal.innerHTML = `<div class="empty">${capsReady ? 'Community homes need Claude sign-in.' : 'Loading…'}</div>`; return; }
  try {
    const g = (await galleryEntries()).slice(0, 24);
    if (!g.length) { gal.innerHTML = '<div class="empty">Nobody has shared a home yet. Be the first: open a home and choose Save &amp; share.</div>'; return; }
    const names = caps.user?.profiles ? await caps.user.profiles([...new Set(g.map(h => h.owner))]).catch(() => ({})) : {};
    for (const h of g) gal.append(card(h, () => openShared(h.code), h.owner === me ? 'You' : (names?.[h.owner]?.name || '')));
  } catch { gal.innerHTML = '<div class="empty">Community homes could not load.</div>'; }
}

// ---------------- boot ----------------
async function boot() {
  for (let i = 0; i < 40 && !window.claude?.use; i++) await new Promise(r => setTimeout(r, 100));
  if (window.claude?.use) {
    const names = ['db', 'user', 'sample', 'downloads'];
    const got = await Promise.all(names.map(n => window.claude.use(n).catch(() => null)));
    names.forEach((n, i) => (caps[n] = got[i]));
    if (caps.user) { me = await Promise.resolve(caps.user.id()).catch(() => null); canWrite = await Promise.resolve(caps.user.can?.('data.write')).catch(() => null); }
  }
  capsReady = true;
  if (current === 'home') renderHomeLists();
  if (current === 'design') renderShare();
  const h = location.hash.slice(1);
  if (/^h-[a-z0-9]{4,12}$/.test(h)) openShared(h);
}
window.addEventListener('beforeunload', e => { if (dirty && P.walls.length) { e.preventDefault(); e.returnValue = ''; } });
show('home');
boot();
