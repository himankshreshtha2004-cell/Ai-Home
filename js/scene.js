import * as THREE from 'three';
import { wallPieces, wallLen, bounds, roomFinish, zoneOf } from './geom.js';

// ---------- colour palettes ----------
export const WOOD = [['#8a5a3c', 'Teak'], ['#5b3a29', 'Walnut'], ['#c49a6c', 'Oak'], ['#ece8e1', 'White'], ['#7d7f82', 'Grey'], ['#2b2a28', 'Black']];
export const FABRIC = [['#a65a3f', 'Terracotta'], ['#2f4a6b', 'Indigo'], ['#c99a2e', 'Mustard'], ['#2f6b55', 'Emerald'], ['#8a8d90', 'Grey'], ['#d8c7ad', 'Beige'], ['#d9a6a0', 'Blush'], ['#3a3a3a', 'Charcoal']];
export const SHEET = [['#f1eee8', 'White'], ['#c7d6e6', 'Sky'], ['#e9c9a3', 'Peach'], ['#9fb79a', 'Sage'], ['#7c4f63', 'Plum'], ['#d6b44a', 'Gold']];
export const APPL = [['#c9ccce', 'Steel'], ['#2b2b2b', 'Black'], ['#f2f2f2', 'White'], ['#9b2c2c', 'Red'], ['#5a6f7d', 'Blue grey']];
export const CAB = [['#5d6b73', 'Slate'], ['#ece8e1', 'White'], ['#2f4a3f', 'Bottle green'], ['#8a5a3c', 'Teak'], ['#2b2a28', 'Black'], ['#c4572e', 'Terracotta']];
export const FRAME = [['#2b2a28', 'Black'], ['#f2f0ec', 'White'], ['#8a5a3c', 'Teak'], ['#7d7f82', 'Grey']];
export const CURTAIN = [['none', 'No curtains'], ['#e9dcc6', 'Cream'], ['#a65a3f', 'Rust'], ['#2f4a6b', 'Indigo'], ['#9fb79a', 'Sage'], ['#7c4f63', 'Plum']];

const ch = (k, label, choices, def) => ({ k, label, type: 'choice', choices, def });
const col = (k, label, swatches, def) => ({ k, label, type: 'color', swatches, def: def ?? swatches[0][0] });

// ---------- furniture catalogue (rough Indian retail prices) ----------
export const CATALOG = {
  sofa: { name: 'Sofa', group: 'Living', opts: [ch('variant', 'Type', [['2', '2-seater'], ['3', '3-seater'], ['l', 'L-shape']], '3'), col('color', 'Fabric', FABRIC), col('wood', 'Legs', WOOD, '#5b3a29')], price: o => ({ 2: 32000, 3: 45000, l: 75000 })[o.variant] || 45000, label: o => ({ 2: '2-seater sofa', 3: '3-seater sofa', l: 'L-shape sofa' })[o.variant] || 'Sofa', size: o => o.variant === 'l' ? [2.6, 1.8] : o.variant === '2' ? [1.5, 0.9] : [2.1, 0.9] },
  armchair: { name: 'Armchair', group: 'Living', opts: [col('color', 'Fabric', FABRIC, '#c99a2e')], price: () => 15000, size: () => [0.85, 0.85] },
  coffee_table: { name: 'Coffee table', group: 'Living', opts: [ch('shape', 'Shape', [['rect', 'Rectangle'], ['round', 'Round']], 'rect'), col('wood', 'Finish', WOOD)], price: () => 8000, size: () => [1.1, 0.6] },
  side_table: { name: 'Side table', group: 'Living', opts: [col('wood', 'Finish', WOOD)], price: () => 4000, size: () => [0.45, 0.45] },
  tv_unit: { name: 'TV', group: 'Living', opts: [ch('size', 'Screen', [['32', '32 inch'], ['43', '43 inch'], ['55', '55 inch'], ['65', '65 inch'], ['75', '75 inch']], '55'), ch('mount', 'Mounting', [['unit', 'On a TV unit'], ['wall', 'On the wall']], 'unit'), col('wood', 'Unit finish', WOOD)], price: o => ({ 32: 15000, 43: 28000, 55: 45000, 65: 70000, 75: 110000 })[o.size] + (o.mount === 'wall' ? 2500 : 15000), label: o => `${o.size || 55}" TV` + (o.mount === 'wall' ? ' (wall)' : ' with unit'), size: () => [1.8, 0.45] },
  bookshelf: { name: 'Bookshelf', group: 'Living', opts: [ch('width', 'Width', [['0.9', '0.9 m'], ['1.2', '1.2 m']], '0.9'), col('wood', 'Finish', WOOD)], price: o => o.width === '1.2' ? 18000 : 14000, size: o => [+o.width || 0.9, 0.35] },
  rug: { name: 'Rug', group: 'Living', opts: [ch('size', 'Size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']], 'm'), col('color', 'Colour', [['#7c4f63', 'Plum'], ...FABRIC])], price: o => ({ s: 4000, m: 6000, l: 12000 })[o.size] || 6000, size: o => ({ s: [1.6, 1.0], m: [2.0, 1.4], l: [2.8, 2.0] })[o.size] || [2, 1.4] },
  plant: { name: 'Indoor plant', group: 'Living', opts: [ch('size', 'Size', [['s', 'Small'], ['l', 'Large']], 'l')], price: o => o.size === 's' ? 1200 : 2500, size: () => [0.5, 0.5] },
  floor_lamp: { name: 'Floor lamp', group: 'Living', opts: [col('color', 'Finish', [['#2b2a28', 'Black'], ['#b08d57', 'Brass']])], price: () => 5000, size: () => [0.4, 0.4] },
  jhula: { name: 'Jhula (swing)', group: 'Living', opts: [col('wood', 'Wood', WOOD), col('color', 'Cushion', FABRIC, '#c99a2e')], price: () => 25000, size: () => [1.6, 1.0] },
  fan: { name: 'Ceiling fan', group: 'Living', opts: [col('color', 'Colour', [['#f2f0ec', 'White'], ['#5b3a29', 'Brown'], ['#2b2a28', 'Black']])], price: () => 3500, size: () => [1.2, 1.2] },
  ac: { name: 'Split AC', group: 'Living', opts: [ch('ton', 'Capacity', [['1', '1 ton'], ['1.5', '1.5 ton'], ['2', '2 ton']], '1.5')], price: o => ({ 1: 32000, 1.5: 40000, 2: 50000 })[o.ton] || 40000, label: o => `${o.ton || 1.5} ton split AC`, size: () => [1.0, 0.25] },
  bed: { name: 'Bed', group: 'Bedroom', opts: [ch('size', 'Size', [['single', 'Single'], ['double', 'Double'], ['queen', 'Queen'], ['king', 'King']], 'queen'), col('wood', 'Frame', WOOD), col('sheet', 'Bedsheet', SHEET)], price: o => ({ single: 18000, double: 28000, queen: 35000, king: 45000 })[o.size] || 35000, label: o => ({ single: 'Single bed', double: 'Double bed', queen: 'Queen bed', king: 'King bed' })[o.size] || 'Bed', size: o => [({ single: 1.0, double: 1.45, queen: 1.6, king: 1.9 })[o.size] || 1.6, 2.1] },
  wardrobe: { name: 'Wardrobe', group: 'Bedroom', opts: [ch('width', 'Width', [['1.2', '1.2 m'], ['1.8', '1.8 m'], ['2.4', '2.4 m']], '1.8'), ch('kind', 'Doors', [['hinged', 'Hinged'], ['sliding', 'Sliding']], 'hinged'), col('wood', 'Finish', [...WOOD, ['#c4572e', 'Terracotta'], ['#2f4a3f', 'Green']], '#c49a6c')], price: o => (({ 1.2: 30000, 1.8: 40000, 2.4: 55000 })[o.width] || 40000) * (o.kind === 'sliding' ? 1.15 : 1), size: o => [+o.width || 1.8, 0.6] },
  study_desk: { name: 'Study desk', group: 'Bedroom', opts: [col('wood', 'Finish', WOOD, '#c49a6c')], price: () => 12000, size: () => [1.2, 0.9] },
  dresser: { name: 'Dresser with mirror', group: 'Bedroom', opts: [col('wood', 'Finish', WOOD)], price: () => 18000, size: () => [1.0, 0.45] },
  kitchen: { name: 'Modular kitchen', group: 'Kitchen & dining', opts: [ch('len', 'Length', [['1.8', '1.8 m'], ['2.4', '2.4 m'], ['3', '3.0 m'], ['3.6', '3.6 m']], '2.4'), ch('shape', 'Layout', [['straight', 'Straight'], ['l', 'L-shape']], 'straight'), col('cab', 'Cabinets', CAB), ch('top', 'Counter', [['granite', 'Black granite'], ['quartz', 'White quartz'], ['marble', 'Marble']], 'granite')], price: o => Math.round(((+o.len || 2.4) + (o.shape === 'l' ? 1.8 : 0)) * 48000), label: o => `Modular kitchen ${o.len || 2.4} m${o.shape === 'l' ? ' L-shape' : ''}`, size: o => [+o.len || 2.4, o.shape === 'l' ? 1.8 : 0.6] },
  fridge: { name: 'Refrigerator', group: 'Kitchen & dining', opts: [ch('kind', 'Size', [['single', 'Small, single door'], ['double', 'Medium, double door'], ['sbs', 'Large, side-by-side']], 'double'), col('color', 'Colour', APPL)], price: o => ({ single: 18000, double: 30000, sbs: 80000 })[o.kind] || 30000, label: o => ({ single: 'Single-door fridge', double: 'Double-door fridge', sbs: 'Side-by-side fridge' })[o.kind] || 'Fridge', size: o => o.kind === 'sbs' ? [0.92, 0.75] : o.kind === 'single' ? [0.6, 0.65] : [0.7, 0.7] },
  dining: { name: 'Dining set', group: 'Kitchen & dining', opts: [ch('seats', 'Seats', [['4', '4 seats'], ['6', '6 seats'], ['8', '8 seats']], '6'), col('wood', 'Finish', WOOD)], price: o => ({ 4: 25000, 6: 40000, 8: 60000 })[o.seats] || 40000, label: o => `Dining set, ${o.seats || 6} seats`, size: o => [({ 4: 1.2, 6: 1.8, 8: 2.4 })[o.seats] || 1.8, 1.9] },
  washer: { name: 'Washing machine', group: 'Kitchen & dining', opts: [ch('kind', 'Type', [['front', 'Front load'], ['top', 'Top load']], 'front'), col('color', 'Colour', APPL.slice(0, 3), '#f2f2f2')], price: o => o.kind === 'top' ? 18000 : 32000, size: () => [0.6, 0.6] },
  wc: { name: 'WC', group: 'Bath & pooja', opts: [], price: () => 9000, size: () => [0.4, 0.7] },
  basin: { name: 'Wash basin', group: 'Bath & pooja', opts: [], price: () => 6000, size: () => [0.5, 0.45] },
  shower: { name: 'Shower area', group: 'Bath & pooja', opts: [], price: () => 12000, size: () => [0.9, 0.9] },
  pooja: { name: 'Pooja unit', group: 'Bath & pooja', opts: [ch('size', 'Size', [['s', 'Compact'], ['l', 'Large']], 's'), col('wood', 'Wood', WOOD, '#9a5b2b')], price: o => o.size === 'l' ? 30000 : 15000, size: o => [o.size === 'l' ? 1.2 : 0.9, 0.45] },
  shoe_rack: { name: 'Shoe rack', group: 'Bath & pooja', opts: [col('wood', 'Finish', WOOD)], price: () => 7000, size: () => [0.9, 0.35] },
};
export function itemOpts(type, o = {}) {
  const c = CATALOG[type]; const out = {};
  for (const d of c?.opts || []) out[d.k] = o[d.k] ?? d.def;
  return out;
}

const matCache = new Map();
function mat(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...opts }));
  return matCache.get(k);
}
function box(g, w, h, d, color, x, y, z, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'object' ? color : mat(color, opts));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function cyl(g, r1, r2, h, color, x, y, z, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function legs(g, w, d, h, color, r = 0.025, z = 0) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, r, r, h, color, sx * (w / 2 - 0.06), h / 2, z + sz * (d / 2 - 0.06));
}
function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString(); }
function chair(g, x, z, rot, wood) {
  const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = rot; g.add(c);
  box(c, 0.45, 0.05, 0.45, wood, 0, 0.46, 0); legs(c, 0.45, 0.45, 0.44, shade(wood, 0.75), 0.02);
  box(c, 0.45, 0.5, 0.04, wood, 0, 0.73, -0.21);
}
function sofaBlock(g, w, fabric, wood, x = 0, z = 0, rot = 0) {
  const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = rot; g.add(s);
  box(s, w, 0.3, 0.9, fabric, 0, 0.27, 0);
  box(s, w, 0.45, 0.2, fabric, 0, 0.62, -0.35);
  legs(s, w, 0.9, 0.12, wood, 0.03);
  const seats = Math.max(1, Math.round((w - 0.3) / 0.62)), sw = (w - 0.3) / seats;
  for (let i = 0; i < seats; i++) box(s, sw - 0.03, 0.12, 0.62, shade(fabric, 1.18), -w / 2 + 0.15 + sw * (i + 0.5), 0.48, 0.08);
  return s;
}

export function buildFurniture(type, o = {}, ctx = { H: 3 }) {
  o = itemOpts(type, o);
  const g = new THREE.Group();
  switch (type) {
    case 'sofa': {
      if (o.variant === 'l') {
        sofaBlock(g, 2.6, o.color, o.wood, 0, -0.45);
        box(g, 0.9, 0.3, 0.9, o.color, 0.85, 0.27, 0.45); box(g, 0.86, 0.12, 0.86, shade(o.color, 1.18), 0.85, 0.48, 0.45);
        legs(g, 0.9, 0.9, 0.12, o.wood, 0.03, 0.45); g.children.slice(-4).forEach(l => (l.position.x += 0.85));
        box(g, 0.16, 0.62, 0.9, o.color, -1.22, 0.31, -0.45);
      } else {
        const w = o.variant === '2' ? 1.5 : 2.1; sofaBlock(g, w, o.color, o.wood);
        for (const s of [-1, 1]) box(g, 0.16, 0.62, 0.9, o.color, s * (w / 2 - 0.08), 0.31, 0);
      }
      break;
    }
    case 'armchair':
      sofaBlock(g, 0.85, o.color, '#5b3a29'); for (const s of [-1, 1]) box(g, 0.14, 0.6, 0.85, o.color, s * 0.36, 0.3, 0); break;
    case 'coffee_table':
      if (o.shape === 'round') { cyl(g, 0.45, 0.45, 0.05, o.wood, 0, 0.42, 0, 32); cyl(g, 0.05, 0.12, 0.4, shade(o.wood, 0.8), 0, 0.2, 0); }
      else { box(g, 1.1, 0.05, 0.6, o.wood, 0, 0.42, 0); legs(g, 1.1, 0.6, 0.4, shade(o.wood, 0.8), 0.025); }
      break;
    case 'side_table': cyl(g, 0.22, 0.22, 0.04, o.wood, 0, 0.55, 0, 24); cyl(g, 0.03, 0.03, 0.53, shade(o.wood, 0.7), 0, 0.27, 0); cyl(g, 0.16, 0.16, 0.02, shade(o.wood, 0.7), 0, 0.01, 0); break;
    case 'tv_unit': {
      const inch = +o.size || 55, tw = inch * 0.0254 * 0.872, th = inch * 0.0254 * 0.49;
      if (o.mount !== 'wall') { box(g, Math.max(1.6, tw + 0.3), 0.45, 0.42, o.wood, 0, 0.225, 0); box(g, 0.3, 0.06, 0.2, '#24221f', 0, 0.48, -0.08); }
      const y = o.mount === 'wall' ? 1.35 : 0.51 + th / 2 + 0.05;
      box(g, tw, th, 0.05, '#1a1a1a', 0, y, -0.15, { roughness: 0.25 });
      box(g, tw - 0.03, th - 0.03, 0.005, '#0d1a24', 0, y, -0.122, { roughness: 0.1, metalness: 0.3 });
      break;
    }
    case 'bookshelf': {
      const w = +o.width || 0.9; box(g, w, 1.9, 0.04, o.wood, 0, 0.95, -0.155);
      for (const s of [-1, 1]) box(g, 0.03, 1.9, 0.35, o.wood, s * (w / 2 - 0.015), 0.95, 0);
      for (let i = 0; i < 6; i++) box(g, w - 0.04, 0.025, 0.33, o.wood, 0, 0.02 + i * 0.37, 0);
      const bc = ['#7c4f63', '#2f4a6b', '#c99a2e', '#a65a3f', '#2f6b55', '#d8c7ad'];
      for (let r = 0; r < 5; r++) { let x = -w / 2 + 0.06; let k = r; while (x < w / 2 - 0.1) { const bw = 0.03 + ((k * 7) % 5) * 0.008, bh = 0.22 + ((k * 3) % 4) * 0.025; box(g, bw, bh, 0.22, bc[k % 6], x, 0.035 + r * 0.37 + bh / 2, 0.02); x += bw + 0.005; k++; } }
      break;
    }
    case 'rug': { const [w, d] = CATALOG.rug.size(o); box(g, w, 0.012, d, o.color, 0, 0.006, 0, { roughness: 1 }); box(g, w - 0.2, 0.013, d - 0.2, shade(o.color, 1.25), 0, 0.007, 0, { roughness: 1 }); break; }
    case 'plant': {
      const s = o.size === 's' ? 0.6 : 1; cyl(g, 0.17 * s, 0.13 * s, 0.35 * s, '#b4683f', 0, 0.175 * s, 0);
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3 * s, 1), mat('#5f8a4b', { flatShading: true })); m.position.y = 0.72 * s; m.castShadow = true; g.add(m);
      if (s === 1) { const m2 = m.clone(); m2.scale.setScalar(0.7); m2.position.set(0.12, 1.05, 0.05); g.add(m2); }
      break;
    }
    case 'floor_lamp': cyl(g, 0.15, 0.15, 0.03, o.color, 0, 0.015, 0); cyl(g, 0.015, 0.015, 1.5, o.color, 0, 0.77, 0); cyl(g, 0.12, 0.2, 0.28, '#f1e4c8', 0, 1.6, 0); break;
    case 'jhula': {
      for (const s of [-1, 1]) { box(g, 0.08, 2.1, 0.08, o.wood, s * 0.8, 1.05, -0.4); box(g, 0.08, 2.1, 0.08, o.wood, s * 0.8, 1.05, 0.4); box(g, 0.08, 0.08, 0.9, o.wood, s * 0.8, 2.1, 0); }
      box(g, 1.68, 0.08, 0.08, o.wood, 0, 2.14, 0);
      box(g, 1.2, 0.06, 0.55, o.wood, 0, 0.5, 0); box(g, 1.1, 0.08, 0.5, o.color, 0, 0.57, 0.01); box(g, 1.2, 0.4, 0.05, o.wood, 0, 0.75, -0.25);
      for (const s of [-1, 1]) cyl(g, 0.01, 0.01, 1.6, '#b08d57', s * 0.55, 1.33, 0);
      break;
    }
    case 'fan': {
      const y = (ctx.H || 3) - 0.4; cyl(g, 0.015, 0.015, 0.35, o.color, 0, y + 0.18, 0); cyl(g, 0.1, 0.1, 0.1, o.color, 0, y, 0);
      const rot = new THREE.Group(); rot.position.y = y; rot.userData.spin = true; g.add(rot);
      for (let i = 0; i < 3; i++) { const b = new THREE.Group(); b.rotation.y = i * Math.PI * 2 / 3; rot.add(b); box(b, 0.55, 0.01, 0.12, o.color, 0.35, 0, 0); }
      break;
    }
    case 'ac': box(g, 0.95, 0.3, 0.22, '#f4f4f2', 0, 2.4, -0.02, { roughness: 0.4 }); box(g, 0.85, 0.03, 0.02, '#c9ccce', 0, 2.29, 0.09); break;
    case 'bed': {
      const [w] = CATALOG.bed.size(o), d = 2.05, wood = o.wood;
      box(g, w, 0.32, d, wood, 0, 0.16, 0);
      box(g, w - 0.08, 0.2, d - 0.08, '#f1eee8', 0, 0.42, 0.02);
      box(g, w + 0.06, 1.05, 0.08, wood, 0, 0.52, -d / 2);
      box(g, w - 0.2, 0.5, 0.03, shade(wood, 1.25), 0, 0.75, -d / 2 + 0.05);
      const n = o.size === 'single' ? 1 : 2;
      for (let i = 0; i < n; i++) box(g, Math.min(0.6, w / n - 0.12), 0.12, 0.35, '#f7f3ea', n === 1 ? 0 : (i ? 1 : -1) * w / 4, 0.58, -d / 2 + 0.3);
      box(g, w - 0.04, 0.05, 1.15, o.sheet, 0, 0.545, d / 2 - 0.6);
      for (const s of [-1, 1]) box(g, 0.02, 0.25, 1.15, o.sheet, s * (w / 2 - 0.02), 0.43, d / 2 - 0.6);
      break;
    }
    case 'wardrobe': {
      const w = +o.width || 1.8; box(g, w, 2.1, 0.6, o.wood, 0, 1.05, 0);
      if (o.kind === 'sliding') { box(g, w / 2 + 0.03, 2.0, 0.02, shade(o.wood, 0.92), -w / 4 + 0.02, 1.05, 0.31); box(g, w / 2 + 0.03, 2.0, 0.02, shade(o.wood, 1.06), w / 4 - 0.02, 1.05, 0.33); }
      else { const n = Math.round(w / 0.6); for (let i = 1; i < n; i++) box(g, 0.012, 2.0, 0.01, shade(o.wood, 0.7), -w / 2 + i * w / n, 1.05, 0.3); for (let i = 0; i < n; i++) box(g, 0.02, 0.28, 0.03, '#c9ccce', -w / 2 + (i + (i % 2 ? 0.15 : 0.85)) * w / n, 1.1, 0.315); }
      break;
    }
    case 'study_desk':
      box(g, 1.2, 0.04, 0.6, o.wood, 0, 0.74, -0.15); for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.02, 0.02, 0.72, '#24221f', sx * 0.54, 0.36, -0.15 + sz * 0.24);
      box(g, 0.4, 0.5, 0.55, shade(o.wood, 0.9), 0.35, 0.25, -0.15); chair(g, -0.1, 0.3, Math.PI, '#3a3a3a');
      break;
    case 'dresser': box(g, 1.0, 0.75, 0.45, o.wood, 0, 0.375, 0); box(g, 0.6, 0.9, 0.03, o.wood, 0, 1.2, -0.2); box(g, 0.52, 0.82, 0.01, '#cfdde6', 0, 1.2, -0.18, { roughness: 0.05, metalness: 0.8 }); break;
    case 'kitchen': {
      const L = +o.len || 2.4, cab = o.cab, top = { granite: '#2a2827', quartz: '#efede8', marble: '#e9e4dc' }[o.top] || '#2a2827';
      const run = (len, x, z, rot, hob, sink, upper) => {
        const k = new THREE.Group(); k.position.set(x, 0, z); k.rotation.y = rot; g.add(k);
        box(k, len, 0.84, 0.6, cab, 0, 0.44, 0); box(k, len, 0.1, 0.55, '#24221f', 0, 0.05, -0.02);
        box(k, len + 0.02, 0.04, 0.62, top, 0, 0.88, 0, { roughness: 0.3 });
        const n = Math.max(1, Math.round(len / 0.6)); for (let i = 1; i < n; i++) box(k, 0.01, 0.74, 0.01, shade(cab, 0.7), -len / 2 + i * len / n, 0.47, 0.3);
        if (upper) { box(k, len, 0.7, 0.35, cab, 0, 1.9, -0.125); box(k, len, 0.5, 0.01, '#efe9de', 0, 1.25, -0.295, { roughness: 0.3 }); }
        if (hob) { box(k, 0.6, 0.02, 0.45, '#111', hob, 0.91, 0); box(k, 0.7, 0.35, 0.45, '#c9ccce', hob, 1.85, -0.07, { metalness: 0.5, roughness: 0.35 }); }
        if (sink) box(k, 0.55, 0.02, 0.4, '#c9ccce', sink, 0.9, 0, { metalness: 0.7, roughness: 0.25 });
      };
      if (o.shape === 'l') { run(L, 0, -0.6, 0, -L / 2 + 0.5, null, true); run(1.8 - 0.6, L / 2 - 0.3, 0.3, -Math.PI / 2, null, 0, false); }
      else run(L, 0, 0, 0, -L / 2 + 0.5, L / 2 - 0.5, true);
      break;
    }
    case 'fridge': {
      const [w, d] = CATALOG.fridge.size(o), h = o.kind === 'single' ? 1.45 : o.kind === 'sbs' ? 1.8 : 1.75, c = o.color;
      box(g, w, h, d, c, 0, h / 2, 0, { metalness: c === '#c9ccce' ? 0.45 : 0.1, roughness: 0.35 });
      if (o.kind === 'sbs') { box(g, 0.01, h - 0.05, 0.01, '#555', 0, h / 2, d / 2); for (const s of [-1, 1]) box(g, 0.025, 0.6, 0.04, '#888', s * 0.05, h * 0.6, d / 2 + 0.02); }
      else { if (o.kind === 'double') box(g, w - 0.02, 0.01, 0.01, '#555', 0, h * 0.7, d / 2); box(g, 0.025, 0.35, 0.04, '#888', w / 2 - 0.08, h * 0.55, d / 2 + 0.02); }
      break;
    }
    case 'dining': {
      const n = +o.seats || 6, tw = ({ 4: 1.2, 6: 1.8, 8: 2.4 })[n] || 1.8;
      box(g, tw, 0.05, 0.9, o.wood, 0, 0.75, 0); legs(g, tw, 0.9, 0.73, shade(o.wood, 0.8), 0.03);
      const per = n / 2; for (let i = 0; i < per; i++) { const x = -tw / 2 + tw * (i + 0.5) / per; chair(g, x, -0.68, 0, o.wood); chair(g, x, 0.68, Math.PI, o.wood); }
      break;
    }
    case 'washer':
      box(g, 0.6, 0.85, 0.6, o.color, 0, 0.425, 0, { roughness: 0.4 });
      if (o.kind === 'front') { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 32), mat('#3a4a55', { roughness: 0.1, metalness: 0.4 })); r.rotation.x = Math.PI / 2; r.position.set(0, 0.42, 0.305); g.add(r); }
      else box(g, 0.5, 0.01, 0.4, '#3a4a55', 0, 0.855, 0.05);
      break;
    case 'wc': cyl(g, 0.17, 0.14, 0.4, '#f6f5f2', 0, 0.2, 0.08); box(g, 0.4, 0.35, 0.18, '#f6f5f2', 0, 0.6, -0.26); break;
    case 'basin': cyl(g, 0.08, 0.1, 0.75, '#f6f5f2', 0, 0.375, -0.05); box(g, 0.5, 0.15, 0.42, '#f6f5f2', 0, 0.82, 0); box(g, 0.45, 0.6, 0.02, '#cfdde6', 0, 1.5, -0.2, { roughness: 0.05, metalness: 0.8 }); break;
    case 'shower': box(g, 0.9, 0.04, 0.9, '#e8e6e1', 0, 0.02, 0); box(g, 0.9, 2.0, 0.01, new THREE.MeshStandardMaterial({ color: '#cfe3ea', transparent: true, opacity: 0.3 }), 0, 1.0, 0.45); cyl(g, 0.12, 0.12, 0.02, '#c9ccce', 0, 2.1, -0.3); break;
    case 'pooja': {
      const w = o.size === 'l' ? 1.2 : 0.9, wd = o.wood;
      box(g, w, 0.75, 0.45, wd, 0, 0.375, 0); box(g, w, 0.75, 0.06, wd, 0, 1.12, -0.195);
      for (const s of [-1, 1]) box(g, 0.06, 0.75, 0.45, wd, s * (w / 2 - 0.03), 1.12, 0);
      box(g, w + 0.06, 0.12, 0.5, wd, 0, 1.56, 0);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(w * 0.32, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(wd)); dome.position.y = 1.62; dome.castShadow = true; g.add(dome);
      box(g, w * 0.45, 0.4, 0.02, '#d9a441', 0, 1.0, -0.15, { metalness: 0.6, roughness: 0.3 }); cyl(g, 0.03, 0.04, 0.03, '#d9a441', w * 0.3, 0.77, 0.1);
      for (const s of [-1, 1]) cyl(g, 0.012, 0.012, 0.75, '#e2a33a', s * (w / 2 - 0.08), 1.12, 0.2);
      break;
    }
    case 'shoe_rack': box(g, 0.9, 0.9, 0.35, o.wood, 0, 0.45, 0); box(g, 0.88, 0.01, 0.01, shade(o.wood, 0.7), 0, 0.45, 0.176); break;
    default: box(g, 0.5, 0.5, 0.5, '#8f9499', 0, 0.25, 0);
  }
  return g;
}

// ---------- procedural textures ----------
const texCache = new Map();
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function canvasTex(key, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  draw(x, S, mulberry([...key].reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 7)));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(key, t); return t;
}
function floorTexture(type, color) {
  return canvasTex('f|' + type + '|' + color, (x, S, rnd) => {
    const base = new THREE.Color(color), hsl = {}; base.getHSL(hsl);
    const tint = (l, a = 1) => `hsla(${hsl.h * 360},${hsl.s * 100}%,${Math.max(0, Math.min(100, (hsl.l + l) * 100))}%,${a})`;
    x.fillStyle = color; x.fillRect(0, 0, S, S);
    if (type === 'vitrified') { for (let i = 0; i < 1200; i++) { x.fillStyle = tint((rnd() - 0.5) * 0.06, 0.4); x.fillRect(rnd() * S, rnd() * S, 3, 3); } x.strokeStyle = tint(-0.12); x.lineWidth = 3; x.strokeRect(0, 0, S, S); }
    else if (type === 'marble') { for (let i = 0; i < 10; i++) { x.strokeStyle = tint(hsl.l > 0.5 ? -0.25 : 0.3, 0.35); x.lineWidth = 0.5 + rnd() * 1.6; x.beginPath(); let px = rnd() * S, py = 0; x.moveTo(px, py); for (let k = 0; k < 12; k++) { px += (rnd() - 0.5) * 50; py += S / 12; x.lineTo(px, py); } x.stroke(); } x.strokeStyle = tint(-0.08); x.lineWidth = 2; x.strokeRect(0, 0, S, S); }
    else if (type === 'wood') { for (let i = 0; i < 4; i++) { x.fillStyle = tint((rnd() - 0.5) * 0.08); x.fillRect(0, i * S / 4, S, S / 4); x.strokeStyle = tint(-0.15, 0.3); for (let k = 0; k < 10; k++) { x.lineWidth = 1; x.beginPath(); const yy = i * S / 4 + rnd() * S / 4; x.moveTo(0, yy); x.bezierCurveTo(S / 3, yy + (rnd() - 0.5) * 8, 2 * S / 3, yy + (rnd() - 0.5) * 8, S, yy); x.stroke(); } x.fillStyle = tint(-0.25, 0.7); x.fillRect(0, i * S / 4, S, 2); x.fillRect(rnd() * S, i * S / 4, 2, S / 4); } }
    else if (type === 'granite') { for (let i = 0; i < 5000; i++) { const v = rnd(); x.fillStyle = v > 0.7 ? tint(0.25) : v > 0.4 ? tint(-0.12) : tint(0.08); x.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 2, 2 + rnd() * 2); } x.strokeStyle = tint(-0.15); x.lineWidth = 2; x.strokeRect(0, 0, S, S); }
    else if (type === 'kota' || type === 'cement') { for (let i = 0; i < 1800; i++) { x.fillStyle = tint((rnd() - 0.5) * 0.1, 0.3); x.fillRect(rnd() * S, rnd() * S, 6, 6); } if (type === 'kota') { x.strokeStyle = tint(-0.12); x.lineWidth = 3; x.strokeRect(0, 0, S, S); } }
    else if (type === 'terrazzo') { const chips = ['#ffffff', '#3a3a3a', '#b5473a', '#9a948c', '#c99a2e']; for (let i = 0; i < 900; i++) { x.fillStyle = chips[Math.floor(rnd() * chips.length)]; const r = 1 + rnd() * 4; x.beginPath(); x.ellipse(rnd() * S, rnd() * S, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, 7); x.fill(); } }
    else if (type === 'athangudi') { const q = S / 2; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { x.save(); x.translate(a * q + q / 2, b * q + q / 2); x.fillStyle = '#efe6d2'; x.beginPath(); for (let k = 0; k < 8; k++) { const ang = k * Math.PI / 4, r = k % 2 ? q * 0.22 : q * 0.42; x.lineTo(Math.cos(ang) * r, Math.sin(ang) * r); } x.closePath(); x.fill(); x.fillStyle = color; x.beginPath(); x.arc(0, 0, q * 0.12, 0, 7); x.fill(); x.restore(); } x.strokeStyle = tint(-0.2); x.lineWidth = 2; for (let k = 0; k <= 2; k++) { x.beginPath(); x.moveTo(k * q, 0); x.lineTo(k * q, S); x.moveTo(0, k * q); x.lineTo(S, k * q); x.stroke(); } }
  });
}
const FLOOR_TILE = { vitrified: 0.6, marble: 0.9, wood: 1.2, granite: 0.6, kota: 0.6, terrazzo: 1.0, athangudi: 0.6, cement: 2 };
function wallTexture(finish, color) {
  if (finish === 'paint') return null;
  return canvasTex('w|' + finish + '|' + color, (x, S, rnd) => {
    const base = new THREE.Color(color), hsl = {}; base.getHSL(hsl);
    const tint = (l, a = 1) => `hsla(${hsl.h * 360},${hsl.s * 100}%,${Math.max(0, Math.min(100, (hsl.l + l) * 100))}%,${a})`;
    x.fillStyle = color; x.fillRect(0, 0, S, S);
    if (finish === 'texture') for (let i = 0; i < 2500; i++) { x.fillStyle = tint((rnd() - 0.5) * 0.06, 0.25); x.beginPath(); x.arc(rnd() * S, rnd() * S, 2 + rnd() * 5, 0, 7); x.fill(); }
    else if (finish === 'brick') { x.fillStyle = '#d8d2c6'; x.fillRect(0, 0, S, S); const rows = 8, h = S / rows; for (let r = 0; r < rows; r++) for (let c = -1; c < 4; c++) { x.fillStyle = tint((rnd() - 0.5) * 0.12); x.fillRect(c * S / 4 + (r % 2 ? S / 8 : 0) + 2, r * h + 2, S / 4 - 4, h - 4); } }
    else if (finish === 'stone') { x.fillStyle = tint(-0.2); x.fillRect(0, 0, S, S); let y = 0; while (y < S) { const h = 24 + rnd() * 30; let xx = 0; while (xx < S) { const w = 30 + rnd() * 60; x.fillStyle = tint((rnd() - 0.5) * 0.18); x.fillRect(xx + 2, y + 2, w - 4, h - 4); xx += w; } y += h; } }
    else if (finish === 'woodpanel') { for (let i = 0; i < 8; i++) { x.fillStyle = tint((rnd() - 0.5) * 0.1); x.fillRect(i * S / 8, 0, S / 8, S); x.fillStyle = tint(-0.25, 0.8); x.fillRect(i * S / 8, 0, 2, S); } }
    else if (finish === 'wallpaper') { x.fillStyle = tint(0.1); x.fillRect(0, 0, S, S); x.fillStyle = tint(-0.12, 0.6); for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { x.save(); x.translate(a * 64 + 32 + (b % 2) * 32, b * 64 + 32); for (let k = 0; k < 6; k++) { x.rotate(Math.PI / 3); x.beginPath(); x.ellipse(0, 10, 4, 10, 0, 0, 7); x.fill(); } x.restore(); } }
  });
}
const WALL_TILE = { texture: 1, brick: 1.2, stone: 1.5, woodpanel: 1.6, wallpaper: 1.0 };

function rectGeo(r, y, tile) {
  const g = new THREE.PlaneGeometry(r.w, r.h); g.rotateX(-Math.PI / 2); g.translate(r.x + r.w / 2, y, r.y + r.h / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
  return g;
}
// World-scaled UVs on a box: faces +x,-x,+y,-y,+z,-z
function boxUV(geo, w, h, d, tile, uOff = 0, vOff = 0) {
  const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, (uv.getX(k) * dims[f][0] + (f >= 4 ? uOff : 0)) / tile, (uv.getY(k) * dims[f][1] + vOff) / tile); }
}

function labelSprite(text) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = 44;
  x.font = `600 ${f}px Inter, system-ui, sans-serif`;
  const w = Math.ceil(x.measureText(text).width) + 40; c.width = w; c.height = f + 28;
  x.font = `600 ${f}px Inter, system-ui, sans-serif`;
  x.fillStyle = 'rgba(28,27,25,.78)'; roundRect(x, 0, 0, w, c.height, 18); x.fill();
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(text, 20, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.renderOrder = 10; const h = 0.42; s.scale.set(h * w / c.height, h, 1); return s;
}
function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }

// ---------- doors & windows ----------
export const DOOR_STYLES = [['flush', 'Flush'], ['panel', 'Panelled'], ['glass', 'Glass panel'], ['french', 'French, double glass'], ['sliding', 'Sliding glass'], ['main', 'Main door, carved double']];
export const WINDOW_STYLES = [['sliding', 'Sliding, 2 track'], ['casement', 'Casement'], ['french', 'French, floor to ceiling'], ['fixed', 'Fixed glass']];
export const GRILLS = [['none', 'No grill'], ['bars', 'Straight bars'], ['decor', 'Decorative']];
const glassMat = () => new THREE.MeshStandardMaterial({ color: 0xbfd9e6, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1 });
function buildDoor(g, o, len, t, dh) {
  const fin = o.finish || (o.style === 'main' ? '#5b3a29' : '#8a5a3c'), style = o.style || 'flush';
  const fr = shade(fin, 0.8);
  for (const s of [-1, 1]) box(g, 0.06, dh, t + 0.03, fr, s * (len / 2 - 0.03), dh / 2, 0);
  box(g, len, 0.06, t + 0.03, fr, 0, dh - 0.03, 0);
  const lw = len - 0.12, lh = dh - 0.06;
  const leaf = (w, side, open, kind) => {
    const hinge = new THREE.Group(); hinge.position.set(side * (len / 2 - 0.06), 0, 0); hinge.rotation.y = side * -open; g.add(hinge);
    const L = new THREE.Group(); L.position.x = -side * w / 2; hinge.add(L);
    if (kind === 'glass') { for (const s of [-1, 1]) box(L, 0.08, lh, 0.045, fin, s * (w / 2 - 0.04), lh / 2, 0); box(L, w, 0.1, 0.045, fin, 0, 0.05, 0); box(L, w, 0.1, 0.045, fin, 0, lh - 0.05, 0); const gl = new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, lh - 0.2, 0.01), glassMat()); gl.position.y = lh / 2; L.add(gl); }
    else {
      box(L, w, lh, 0.04, fin, 0, lh / 2, 0);
      if (kind === 'panel' || kind === 'main') { const rows = kind === 'main' ? 3 : 2; for (let r = 0; r < rows; r++) for (const z of [-0.025, 0.025]) { box(L, w * 0.62, lh / rows * 0.7, 0.012, shade(fin, 1.18), 0, lh * (r + 0.5) / rows, z); if (kind === 'main') box(L, w * 0.35, lh / rows * 0.35, 0.016, shade(fin, 0.8), 0, lh * (r + 0.5) / rows, z * 1.3); } }
    }
    box(L, 0.03, 0.14, 0.06, kind === 'main' ? '#c9a24a' : '#c9ccce', -side * (w / 2 - 0.08), 1.05, 0, { metalness: 0.7, roughness: 0.3 });
  };
  if (style === 'french' || style === 'main') { leaf(lw / 2, -1, style === 'main' ? 0.6 : 1.2, style === 'main' ? 'main' : 'glass'); leaf(lw / 2, 1, style === 'main' ? 0.6 : 1.2, style === 'main' ? 'main' : 'glass'); }
  else if (style === 'sliding') {
    for (const [x, z] of [[-lw / 4 - 0.02, -0.03], [lw / 4 - lw * 0.35, 0.03]]) { const S = new THREE.Group(); S.position.set(x, 0, z); g.add(S); for (const s of [-1, 1]) box(S, 0.05, lh, 0.03, '#2b2a28', s * (lw / 4), lh / 2, 0); box(S, lw / 2, 0.05, 0.03, '#2b2a28', 0, lh - 0.03, 0); box(S, lw / 2, 0.05, 0.03, '#2b2a28', 0, 0.03, 0); const gl = new THREE.Mesh(new THREE.BoxGeometry(lw / 2 - 0.08, lh - 0.1, 0.008), glassMat()); gl.position.y = lh / 2; S.add(gl); }
  }
  else leaf(lw, -1, 1.3, style);
}
function buildWindow(g, o, len, t, vis, h, inside) {
  const fr = o.frame || '#2b2a28', style = o.style || 'sliding';
  box(g, len, 0.05, t + 0.04, shade(fr, 1), 0, 0.025, 0);
  if (vis >= h - 0.01) box(g, len, 0.05, t + 0.02, fr, 0, h - 0.025, 0);
  for (const s of [-1, 1]) box(g, 0.05, vis, t * 0.6, fr, s * (len / 2 - 0.025), vis / 2, 0);
  const sash = (w, x, z) => { const S = new THREE.Group(); S.position.set(x, 0, z); g.add(S); for (const s of [-1, 1]) box(S, 0.04, vis - 0.06, 0.03, fr, s * (w / 2 - 0.02), vis / 2, 0); box(S, w, 0.04, 0.03, fr, 0, 0.05, 0); if (vis >= h - 0.01) box(S, w, 0.04, 0.03, fr, 0, vis - 0.05, 0); const gl = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, vis - 0.12, 0.008), glassMat()); gl.position.y = vis / 2; S.add(gl); };
  if (style === 'sliding') { sash(len / 2 + 0.03, -len / 4, -0.025); sash(len / 2 + 0.03, len / 4, 0.025); }
  else if (style === 'fixed') sash(len - 0.06, 0, 0);
  else { const n = style === 'french' && len > 1.6 ? 3 : 2; for (let i = 0; i < n; i++) sash(len / n, -len / 2 + len * (i + 0.5) / n, 0); if (vis > 1.6) box(g, len, 0.04, 0.04, fr, 0, vis * 0.72, 0); }
  // grill on the outside
  if (o.grill && o.grill !== 'none' && vis > 0.3) {
    const z = -inside * (t / 2 - 0.015), gc = '#3a3a3a';
    const n = Math.max(2, Math.round(len / 0.12));
    for (let i = 1; i < n; i++) cyl(g, 0.008, 0.008, vis - 0.08, gc, -len / 2 + i * len / n, vis / 2, z, 6);
    const hs = o.grill === 'decor' ? 4 : 2; for (let i = 1; i <= hs; i++) box(g, len - 0.08, 0.02, 0.012, gc, 0, vis * i / (hs + 1), z);
  }
  // curtains on the inside
  if (o.curtain && o.curtain !== 'none' && vis >= h - 0.01) {
    const z = inside * (t / 2 + 0.09), ch = Math.min(h + 0.2, (o._wallH || 3) - (o._sill || 0) - 0.05) + (o._sill > 0.05 ? 0.25 : 0);
    const y0 = (o._sill > 0.05 ? -0.25 : 0.02);
    cyl(g, 0.012, 0.012, len + 0.4, '#8a7a66', 0, y0 + ch, z, 8).rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) {
      const c = new THREE.Group(); c.position.set(s * (len / 2 - len * 0.12 + 0.1), y0, z); g.add(c);
      for (let k = 0; k < 5; k++) box(c, len * 0.06, ch - 0.02, 0.04, shade(o.curtain, k % 2 ? 0.9 : 1.05), (k - 2) * len * 0.055, (ch - 0.02) / 2, (k % 2) * 0.03, { roughness: 1 });
    }
  }
}

// ---------- viewer ----------
export function createViewer(host, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  const cvs = renderer.domElement; cvs.style.touchAction = 'none'; cvs.tabIndex = 0;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 400); cam.rotation.order = 'YXZ';
  const hemi = new THREE.HemisphereLight(0xfdfbf6, 0x8d806f, 1.7); scene.add(hemi);
  const amb = new THREE.AmbientLight(0xfff8ee, 0); scene.add(amb);
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const world = new THREE.Group(), furnRoot = new THREE.Group(), ceilRoot = new THREE.Group(), labelRoot = new THREE.Group(), lampRoot = new THREE.Group(), hiRoot = new THREE.Group(), vastuRoot = new THREE.Group();
  scene.add(world, furnRoot, ceilRoot, labelRoot, lampRoot, hiRoot, vastuRoot);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat('#a7b296', { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.16; ground.receiveShadow = true; scene.add(ground);
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  let plan = null, info = { rooms: [] }, rooms = [], B = null, mode = 'orbit', cutaway = true, evening = false, diag = 15, showVastu = false;
  let solids = [];
  const orbit = { theta: -0.75, phi: 0.92, r: 20, target: new THREE.Vector3() };
  const walk = { x: 0, z: 0, yaw: 0, pitch: 0, move: { x: 0, y: 0 } };
  const keys = new Set();
  let placing = null, placingOpts = null, ghost = null, sel = null, dragFurn = null, recording = false;

  function resize() {
    if (recording) return;
    const w = host.clientWidth || 300, h = host.clientHeight || 200;
    renderer.setSize(w, h, false); cvs.style.width = w + 'px'; cvs.style.height = h + 'px';
    cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);
  function clear(g) { while (g.children.length) { const c = g.children.pop(); c.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isSprite) o.material.map?.dispose(); }); } }

  function roomAt(x, y) {
    if (!info.lab) return null;
    const ix = Math.floor((x - info.ox) / info.cs), iy = Math.floor((y - info.oy) / info.cs);
    if (ix < 0 || iy < 0 || ix >= info.nx || iy >= info.ny) return 'out';
    const l = info.lab[iy * info.nx + ix];
    if (l === 0) return 'out'; if (l < 0) return null;
    return rooms.find(r => r.idx === l)?.key || 'out';
  }
  const wallMats = new Map();
  function wallMat(key) {
    let color, finish;
    if (key === 'out' || key == null) { color = plan.finishes.exterior || '#e9e2d6'; finish = 'paint'; }
    else { const f = roomFinish(plan, key); color = f.wall; finish = f.wallFinish; }
    const k = finish + color;
    if (!wallMats.has(k)) {
      const tex = wallTexture(finish, color);
      wallMats.set(k, new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : color, map: tex, roughness: finish === 'paint' ? 0.92 : 0.85 }));
    }
    return { m: wallMats.get(k), tile: WALL_TILE[finish] || 1 };
  }

  function build(p, roomInfo) {
    plan = p; info = roomInfo; rooms = roomInfo.rooms; B = bounds(p);
    diag = Math.hypot(B.w, B.h) || 10;
    clear(world); clear(ceilRoot); clear(labelRoot); clear(lampRoot); wallMats.clear();
    const H = plan.wallH, wallH = mode === 'walk' || !cutaway ? H : Math.min(H, 1.15);
    const capMat = mat('#5b524a', { roughness: 0.9 }), endMat = mat(plan.finishes.exterior || '#e9e2d6', { roughness: 0.9 });
    solids = [];
    const pl = new THREE.Mesh(new THREE.BoxGeometry(B.w + 0.6, 0.16, B.h + 0.6), mat('#bdb5a8', { roughness: 0.95 }));
    pl.position.set(B.cx, -0.08, B.cy); pl.receiveShadow = true; world.add(pl);
    for (const w of plan.walls) {
      const L = wallLen(w); if (L < 0.05) continue;
      const ux = (w.x2 - w.x1) / L, uz = (w.y2 - w.y1) / L, ext = w.t / 2, nx = -uz, nz = ux;
      const sx = w.x1 - ux * ext, sz = w.y1 - uz * ext, ang = -Math.atan2(uz, ux);
      const { pieces, ops } = wallPieces(w, plan.openings, H);
      // which room each side faces, sampled along the wall; split pieces where it changes
      const d = w.t / 2 + 0.12, samples = [];
      for (let s = 0.05; s < L; s += 0.1) { const px = w.x1 + ux * s, pz = w.y1 + uz * s; samples.push([s + ext, roomAt(px + nx * d, pz + nz * d), roomAt(px - nx * d, pz - nz * d)]); }
      const cuts = []; for (let i = 1; i < samples.length; i++) if (samples[i][1] !== samples[i - 1][1] || samples[i][2] !== samples[i - 1][2]) cuts.push((samples[i][0] + samples[i - 1][0]) / 2);
      const sideAt = a => { let best = samples[0], bd = 1e9; for (const sm of samples) { const dd = Math.abs(sm[0] - a); if (dd < bd) { bd = dd; best = sm; } } return best || [0, 'out', 'out']; };
      for (const pc0 of pieces) {
        const parts = []; let a = pc0.a; for (const c of cuts) if (c > a + 0.02 && c < pc0.b - 0.02) { parts.push([a, c]); a = c; } parts.push([a, pc0.b]);
        for (const [pa, pb] of parts) {
          const y0 = pc0.y0, y1 = Math.min(pc0.y1, wallH); if (y1 - y0 < 0.01 || y0 >= wallH) continue;
          const len = pb - pa, mid = (pa + pb) / 2, sm = sideAt(mid);
          const plus = wallMat(sm[1]), minus = wallMat(sm[2]);
          const geo = new THREE.BoxGeometry(len, y1 - y0, w.t);
          boxUV(geo, len, y1 - y0, w.t, plus.tile, pa, y0);
          const m = new THREE.Mesh(geo, [endMat, endMat, y1 < H - 0.01 ? capMat : endMat, endMat, plus.m, minus.m]);
          m.position.set(sx + ux * mid, (y0 + y1) / 2, sz + uz * mid); m.rotation.y = ang;
          m.castShadow = true; m.receiveShadow = true; m.userData.sides = [sm[1], sm[2]]; world.add(m);
          if (pc0.y0 < 1.0) solids.push({ x1: sx + ux * pa, z1: sz + uz * pa, x2: sx + ux * pb, z2: sz + uz * pb, r: w.t / 2 });
        }
      }
      for (const o of ops) {
        const len = o.b - o.a, mid = (o.a + o.b) / 2, cx = sx + ux * mid, cz = sz + uz * mid;
        const g = new THREE.Group(); g.position.set(cx, o.sill, cz); g.rotation.y = ang; g.userData.oid = o.o.id; world.add(g);
        const mpx = w.x1 + ux * (mid - ext), mpz = w.y1 + uz * (mid - ext);
        const inPlus = roomAt(mpx + nx * d, mpz + nz * d), inside = inPlus && inPlus !== 'out' ? 1 : -1;
        if (o.o.type === 'window') {
          if (o.sill >= wallH) continue;
          const h = o.top - o.sill, vis = Math.min(h, wallH - o.sill);
          buildWindow(g, { ...o.o, _wallH: wallH, _sill: o.sill }, len, w.t, vis, h, inside);
        } else if (o.o.type === 'door') buildDoor(g, o.o, len, w.t, Math.min(o.top, wallH));
        else { const fr = mat('#d9d2c6'); if (o.top <= wallH) box(g, len, 0.02, w.t + 0.01, fr, 0, o.top - 0.01, 0); }
        // invisible pick box
        const pick = new THREE.Mesh(new THREE.BoxGeometry(len, Math.min(o.top, wallH) - o.sill, w.t + 0.1), new THREE.MeshBasicMaterial({ visible: false }));
        pick.position.y = (Math.min(o.top, wallH) - o.sill) / 2; pick.userData.pick = true; g.add(pick);
      }
    }
    for (const r of rooms) {
      const f = roomFinish(plan, r.key), tile = (FLOOR_TILE[f.floor] || 0.6) * (f.tile / 0.6);
      const fm = new THREE.MeshStandardMaterial({ map: floorTexture(f.floor, f.floorColor), roughness: f.floor === 'marble' || f.floor === 'granite' || f.floor === 'vitrified' ? 0.3 : 0.8 });
      for (const rc of r.rects) {
        const fl = new THREE.Mesh(rectGeo(rc, 0.002, tile), fm); fl.receiveShadow = true; fl.userData.room = r.key; world.add(fl);
        const c = new THREE.Mesh(rectGeo(rc, H, 1), mat('#f6f3ee', { side: THREE.BackSide, roughness: 1, emissive: '#9a958c', emissiveIntensity: 0.55 })); ceilRoot.add(c);
      }
      if (r.name) { const s = labelSprite(r.name); s.position.set(r.px, 1.6, r.py); labelRoot.add(s); }
    }
    rooms.slice().sort((a, b) => b.area - a.area).slice(0, 10).forEach(r => { const l = new THREE.PointLight(0xffd6a0, 5, 9, 1.4); l.position.set(r.px, H - 0.35, r.py); lampRoot.add(l); });
    const s = Math.max(B.w, B.h) * 0.75 + 3;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 120 }); sun.shadow.camera.updateProjectionMatrix();
    sun.position.set(B.cx + diag * 0.6, diag * 1.3 + 8, B.cy + diag * 0.9); sun.target.position.set(B.cx, 0, B.cy);
    buildFurn(); buildVastu(); highlight(); applyLook();
    if (!orbit.init) { orbit.target.set(B.cx, 0, B.cy); orbit.r = diag * 1.25 + 4; orbit.init = true; }
  }
  function buildFurn() {
    clear(furnRoot);
    for (const f of plan.furniture) {
      if (!CATALOG[f.type]) continue;
      const g = buildFurniture(f.type, f.o, { H: plan.wallH }); g.position.set(f.x, 0, f.z); g.rotation.y = f.rot || 0;
      if (f.type === 'fan' || f.type === 'ac') g.userData.hideInCut = true;
      g.userData.fid = f.id; furnRoot.add(g);
    }
    if (ghost) furnRoot.add(ghost);
    furnRoot.children.forEach(c => { if (c.userData.hideInCut) c.visible = mode === 'walk' || recording === 'inside' || !cutaway; });
  }
  function buildVastu() {
    clear(vastuRoot); vastuRoot.visible = showVastu;
    if (!showVastu || !B) return;
    const col = { 'North-east': '#3b82c4', East: '#5fa35f', 'South-east': '#e0722f', South: '#c94b4b', 'South-west': '#8a5a3c', West: '#7f8c9a', 'North-west': '#b0b7bf', North: '#4fa3a5', Centre: '#e2c044' };
    const cw = B.w / 3, chh = B.h / 3;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = B.x0 + cw * (i + 0.5), y = B.y0 + chh * (j + 0.5), z = i === 1 && j === 1 ? 'Centre' : zoneOf(plan, x, y);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(cw - 0.06, chh - 0.06), new THREE.MeshBasicMaterial({ color: col[z] || '#999', transparent: true, opacity: 0.28, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, y); vastuRoot.add(m);
      const s = labelSprite(z); s.position.set(x, 0.4, y); s.scale.multiplyScalar(0.8); vastuRoot.add(s);
    }
  }
  function highlight() {
    clear(hiRoot);
    if (!sel || !plan) return;
    if (sel.kind === 'item') { const g = furnRoot.children.find(c => c.userData.fid === sel.id); if (g) hiRoot.add(new THREE.BoxHelper(g, 0xe2603b)); }
    else if (sel.kind === 'opening') { let g = null; world.traverse(o => { if (o.userData.oid === sel.id) g = o; }); if (g) hiRoot.add(new THREE.BoxHelper(g, 0xe2603b)); }
    else if (sel.kind === 'room') { const r = rooms.find(r => r.key === sel.id); if (r) for (const rc of r.rects) { const m = new THREE.Mesh(rectGeo(rc, 0.02, 1), new THREE.MeshBasicMaterial({ color: 0xe2603b, transparent: true, opacity: 0.22, depthWrite: false })); hiRoot.add(m); } }
  }
  function applyLook() {
    const inside = mode === 'walk' || recording === 'inside';
    ceilRoot.visible = inside; labelRoot.visible = !inside; lampRoot.visible = evening;
    amb.intensity = inside ? (evening ? 0.25 : 1.1) : 0;
    hemi.intensity = evening ? 0.35 : 1.7; hemi.color.set(evening ? 0x8aa0c8 : 0xfdfbf6);
    sun.intensity = evening ? 0.15 : 2.6;
    scene.background = new THREE.Color(evening ? 0x1c2333 : 0xdfe7ea);
    renderer.toneMappingExposure = evening ? 1.25 : 1.05;
    furnRoot.children.forEach(c => { if (c.userData.hideInCut) c.visible = inside || !cutaway; });
  }
  function setMode(m) {
    const was = mode; mode = m;
    if (m === 'walk') {
      const hint = hooks.walkStart?.();
      const start = rooms.find(r => /living|hall|drawing/i.test(r.name)) || rooms.slice().sort((a, b) => b.area - a.area)[0];
      if (hint) { walk.x = hint.x; walk.z = hint.z; walk.yaw = hint.yaw; }
      else { if (start) { walk.x = start.px; walk.z = start.py; } else if (B) { walk.x = B.cx; walk.z = B.cy; } walk.yaw = orbit.theta; }
      walk.pitch = 0; cam.fov = 70;
    } else { cam.fov = 50; if (m === 'top') { orbit.phi = 0.02; orbit.theta = 0; } else if (was === 'top') { orbit.phi = 0.92; orbit.theta = -0.75; } }
    cam.updateProjectionMatrix();
    if (plan && (was === 'walk') !== (m === 'walk')) build(plan, info); else applyLook();
    hooks.onMode?.(m);
  }
  function updateCamera(dt) {
    if (mode === 'walk') {
      const sp = 2.2 * dt * (keys.has('shift') ? 1.8 : 1);
      let fx = 0, fz = 0;
      if (keys.has('w') || keys.has('arrowup')) fz += 1; if (keys.has('s') || keys.has('arrowdown')) fz -= 1;
      if (keys.has('a')) fx -= 1; if (keys.has('d')) fx += 1;
      if (keys.has('arrowleft')) walk.yaw += 1.8 * dt; if (keys.has('arrowright')) walk.yaw -= 1.8 * dt;
      fx += walk.move.x; fz += -walk.move.y;
      const sin = Math.sin(walk.yaw), cos = Math.cos(walk.yaw);
      walk.x += (-sin * fz + cos * fx) * sp; walk.z += (-cos * fz - sin * fx) * sp;
      collide(); cam.up.set(0, 1, 0);
      cam.position.set(walk.x, 1.6, walk.z); cam.rotation.set(walk.pitch, walk.yaw, 0);
    } else {
      const { theta, phi, r, target } = orbit;
      cam.position.set(target.x + r * Math.sin(phi) * Math.sin(theta), target.y + r * Math.cos(phi), target.z + r * Math.sin(phi) * Math.cos(theta));
      cam.up.set(0, 1, 0); if (phi < 0.05) cam.up.set(-Math.sin(theta), 0, -Math.cos(theta));
      cam.lookAt(target);
    }
  }
  function collide() {
    const R = 0.25;
    for (let it = 0; it < 3; it++) for (const s of solids) {
      const dx = s.x2 - s.x1, dz = s.z2 - s.z1, L2 = dx * dx + dz * dz || 1e-9;
      let k = ((walk.x - s.x1) * dx + (walk.z - s.z1) * dz) / L2; k = Math.max(0, Math.min(1, k));
      const px = s.x1 + dx * k, pz = s.z1 + dz * k, ex = walk.x - px, ez = walk.z - pz, d = Math.hypot(ex, ez), min = R + s.r;
      if (d < min) { if (d < 1e-6) { walk.x += min; continue; } walk.x = px + ex / d * min; walk.z = pz + ez / d * min; }
    }
  }

  // ---------- input ----------
  const pts = new Map(); let pinch = null, down = null;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function setRay(e) { const r = cvs.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam); }
  function floorHit(e) { setRay(e); const p = new THREE.Vector3(); return ray.ray.intersectPlane(floorPlane, p) ? p : null; }
  function pick(e) {
    setRay(e);
    const hits = ray.intersectObjects([...furnRoot.children.filter(c => c.userData.fid), world], true);
    for (const h of hits) {
      let o = h.object;
      while (o) { if (o.userData.fid) return { kind: 'item', id: o.userData.fid }; if (o.userData.oid) return { kind: 'opening', id: o.userData.oid }; o = o.parent; }
      if (h.object.userData.room) return { kind: 'room', id: h.object.userData.room };
      if (h.object.userData.sides) { const mi = h.face?.materialIndex; const k = mi === 4 ? h.object.userData.sides[0] : mi === 5 ? h.object.userData.sides[1] : null; if (k && k !== 'out') return { kind: 'room', id: k }; if (k === 'out') return { kind: 'exterior' }; }
      if (h.object.material?.visible === false) continue;
    }
    return null;
  }
  cvs.addEventListener('contextmenu', e => e.preventDefault());
  cvs.addEventListener('pointerdown', e => {
    cvs.focus({ preventScroll: true }); cvs.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; down = null; return; }
    down = { x: e.clientX, y: e.clientY, t: performance.now(), btn: e.button, shift: e.shiftKey, moved: false };
    if (mode !== 'walk' && !placing && sel?.kind === 'item' && e.button === 0) {
      const h = pick(e);
      if (h?.kind === 'item' && h.id === sel.id) { const p = floorHit(e), f = plan.furniture.find(x => x.id === h.id); if (p && f) dragFurn = { f, dx: f.x - p.x, dz: f.z - p.z }; }
    }
  });
  cvs.addEventListener('pointermove', e => {
    if (placing && ghost && mode !== 'walk') { const p = floorHit(e); if (p) { ghost.position.set(snap(p.x), 0, snap(p.z)); ghost.visible = true; } }
    const prev = pts.get(e.pointerId); if (!prev) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      if (mode === 'walk') walk.yaw += (cx - pinch.cx) * 0.004; else { orbit.r = clamp(orbit.r * pinch.d / Math.max(d, 1), 2, 120); pan(cx - pinch.cx, cy - pinch.cy); }
      pinch = { d, cx, cy }; return;
    }
    if (!down) return;
    if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 5) down.moved = true;
    if (dragFurn) { const p = floorHit(e); if (p) { dragFurn.f.x = snap(p.x + dragFurn.dx); dragFurn.f.z = snap(p.z + dragFurn.dz); const g = furnRoot.children.find(c => c.userData.fid === dragFurn.f.id); if (g) g.position.set(dragFurn.f.x, 0, dragFurn.f.z); highlight(); } return; }
    if (mode === 'walk') { walk.yaw -= dx * 0.005; walk.pitch = clamp(walk.pitch - dy * 0.004, -1.2, 1.2); return; }
    if (down.btn === 2 || down.shift || mode === 'top') pan(dx, dy);
    else { orbit.theta -= dx * 0.006; orbit.phi = clamp(orbit.phi - dy * 0.005, 0.12, 1.45); }
  });
  const up = e => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    if (dragFurn) { dragFurn = null; hooks.onChange?.('furniture'); down = null; return; }
    if (down && !down.moved && performance.now() - down.t < 500) click(e);
    down = null;
  };
  cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
  cvs.addEventListener('wheel', e => { e.preventDefault(); if (mode === 'walk') { walk.yaw -= e.deltaX * 0.002; return; } orbit.r = clamp(orbit.r * Math.exp(e.deltaY * 0.0012), 2, 120); }, { passive: false });
  function pan(dx, dy) { const s = orbit.r * 0.0016, th = orbit.theta; const rx = Math.cos(th), rz = -Math.sin(th), fx = -Math.sin(th), fz = -Math.cos(th); orbit.target.x -= (rx * dx - fx * dy) * s; orbit.target.z -= (rz * dx - fz * dy) * s; }
  function click(e) {
    if (placing && mode !== 'walk') {
      const p = floorHit(e); if (!p) return;
      const f = { id: Math.random().toString(36).slice(2, 10), type: placing, x: snap(p.x), z: snap(p.z), rot: ghost?.rotation.y || 0, o: { ...(placingOpts || {}) } };
      plan.furniture.push(f); setPlacing(null); buildFurn(); select({ kind: 'item', id: f.id }); hooks.onChange?.('furniture'); return;
    }
    select(pick(e));
  }
  function select(s) { sel = s; highlight(); hooks.onSelect?.(s); }
  function setPlacing(type, opts) {
    if (ghost) { furnRoot.remove(ghost); ghost = null; }
    placing = type; placingOpts = opts || null;
    if (type) {
      ghost = buildFurniture(type, opts, { H: plan?.wallH || 3 }); ghost.visible = false;
      ghost.traverse(o => { if (o.material && !Array.isArray(o.material)) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; } });
      furnRoot.add(ghost); if (mode === 'walk') setMode('orbit');
    }
    hooks.onPlacing?.(type);
  }
  window.addEventListener('keydown', e => {
    if (e.target.closest?.('input,textarea,select')) return;
    const k = e.key.toLowerCase();
    if (mode === 'walk' && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { keys.add(k); if (k.startsWith('arrow')) e.preventDefault(); }
    if (placing && k === 'r' && ghost) ghost.rotation.y += Math.PI / 2;
    if (k === 'escape' && placing) setPlacing(null);
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  const snap = v => Math.round(v * 20) / 20;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let last = performance.now(), tourFn = null;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (tourFn) tourFn(now); else updateCamera(dt);
    furnRoot.traverse(o => { if (o.userData.spin) o.rotation.y += dt * 4; });
    renderer.render(scene, cam);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  function snapshot(w = 480, h = 300) {
    updateCamera(0); renderer.render(scene, cam);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), src = renderer.domElement, sr = src.width / src.height, dr = w / h;
    let sw = src.width, sh = src.height, sx = 0, sy = 0;
    if (sr > dr) { sw = sh * dr; sx = (src.width - sw) / 2; } else { sh = sw / dr; sy = (src.height - sh) / 2; }
    x.drawImage(src, sx, sy, sw, sh, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.72);
  }
  function recordTour(onProgress) {
    return new Promise((resolve, reject) => {
      if (!window.MediaRecorder || !cvs.captureStream) return reject(new Error('This browser cannot record video.'));
      const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
      const mime = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
      const saved = { mode, orbit: { ...orbit, target: orbit.target.clone() }, cutaway, showVastu };
      recording = true; showVastu = false; clear(hiRoot);
      renderer.setPixelRatio(1); renderer.setSize(1280, 720, false); cam.aspect = 16 / 9; cam.fov = 50; cam.updateProjectionMatrix();
      if (mode === 'walk') mode = 'orbit';
      cutaway = false; build(plan, info);
      let rec; try { rec = new MediaRecorder(cvs.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 8e6 } : undefined); } catch (err) { recording = false; return reject(err); }
      const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      const inside = rooms.slice().sort((a, b) => b.area - a.area).slice(0, 3);
      const shots = [{ kind: 'orbit', d: 5.5 }, { kind: 'top', d: 3 }, ...inside.map(r => ({ kind: 'room', r, d: 3.2 }))];
      const total = shots.reduce((s, x) => s + x.d, 0), t0 = performance.now(), th0 = orbit.theta;
      let lastKind = '';
      const ease = t => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      tourFn = now => {
        let t = (now - t0) / 1000; onProgress?.(Math.min(1, t / total));
        if (t >= total) { tourFn = null; rec.stop(); return; }
        let i = 0; while (i < shots.length - 1 && t > shots[i].d) { t -= shots[i].d; i++; }
        const sh = shots[i], k = ease(Math.min(1, t / sh.d));
        if (sh.kind !== lastKind) { lastKind = sh.kind; recording = sh.kind === 'room' ? 'inside' : true; cam.fov = sh.kind === 'room' ? 72 : 50; cam.updateProjectionMatrix(); applyLook(); }
        if (sh.kind === 'orbit') { const r = diag * (1.5 - 0.35 * k) + 3, th = th0 + 1.5 * k, ph = 1.0 - 0.18 * k; cam.up.set(0, 1, 0); cam.position.set(B.cx + r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph), B.cy + r * Math.sin(ph) * Math.cos(th)); cam.lookAt(B.cx, 0.5, B.cy); }
        else if (sh.kind === 'top') { const r = diag * (1.15 - 0.2 * k) + 2, th = th0 + 1.5 + 0.4 * k; cam.position.set(B.cx + 0.01 * Math.sin(th), r, B.cy + 0.01 * Math.cos(th)); cam.up.set(-Math.sin(th), 0, -Math.cos(th)); cam.lookAt(B.cx, 0, B.cy); }
        else { cam.up.set(0, 1, 0); cam.position.set(sh.r.px, 1.55, sh.r.py); cam.rotation.set(-0.05, th0 + i * 2.1 + k * 1.6, 0); }
      };
      rec.onstop = () => {
        recording = false; cutaway = saved.cutaway; mode = saved.mode; showVastu = saved.showVastu; Object.assign(orbit, saved.orbit);
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); resize();
        cam.fov = mode === 'walk' ? 70 : 50; cam.updateProjectionMatrix(); build(plan, info);
        const type = (mime || 'video/webm').split(';')[0];
        resolve({ blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' });
      };
      rec.start(250);
    });
  }

  return {
    build, setMode, setPlacing, recordTour, snapshot, select, resize,
    get mode() { return mode; },
    refreshFurniture() { buildFurn(); highlight(); },
    setCutaway(v) { cutaway = v; if (plan) build(plan, info); },
    setEvening(v) { evening = v; applyLook(); },
    setVastu(v) { showVastu = v; buildVastu(); },
    setWalkMove(x, y) { walk.move.x = x; walk.move.y = y; },
    rotateGhost() { if (ghost) ghost.rotation.y += Math.PI / 2; },
    resetView() { if (!B) return; orbit.target.set(B.cx, 0, B.cy); orbit.r = diag * 1.25 + 4; orbit.theta = mode === 'top' ? 0 : -0.75; orbit.phi = mode === 'top' ? 0.02 : 0.92; },
    focus(x, z, r = 7) { orbit.target.set(x, 0, z); orbit.r = r; },
  };
}
