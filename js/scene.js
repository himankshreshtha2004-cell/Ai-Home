import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { wallPieces, wallLen, bounds, roomFinish, zoneOf } from './geom.js';

// ---------- colour palettes ----------
export const WOOD = [['#8a5a3c', 'Teak'], ['#5b3a29', 'Walnut'], ['#c49a6c', 'Oak'], ['#ece8e1', 'White'], ['#7d7f82', 'Grey'], ['#2b2a28', 'Black']];
export const FABRIC = [['#a65a3f', 'Terracotta'], ['#2f4a6b', 'Indigo'], ['#c99a2e', 'Mustard'], ['#2f6b55', 'Emerald'], ['#8a8d90', 'Grey'], ['#d8c7ad', 'Beige'], ['#d9a6a0', 'Blush'], ['#3a3a3a', 'Charcoal']];
export const SHEET = [['#f1eee8', 'White'], ['#c7d6e6', 'Sky'], ['#e9c9a3', 'Peach'], ['#9fb79a', 'Sage'], ['#7c4f63', 'Plum'], ['#d6b44a', 'Gold']];
export const APPL = [['#c9ccce', 'Steel'], ['#2b2b2b', 'Black'], ['#f2f2f2', 'White'], ['#9b2c2c', 'Red'], ['#5a6f7d', 'Blue grey']];
export const CAB = [['#5d6b73', 'Slate'], ['#ece8e1', 'White'], ['#2f4a3f', 'Bottle green'], ['#8a5a3c', 'Teak'], ['#2b2a28', 'Black'], ['#c4572e', 'Terracotta']];
export const FRAME = [['#2b2a28', 'Black'], ['#f2f0ec', 'White'], ['#8a5a3c', 'Teak'], ['#7d7f82', 'Grey']];
export const CURTAIN = [['none', 'No curtains'], ['#e9dcc6', 'Cream'], ['#a65a3f', 'Rust'], ['#2f4a6b', 'Indigo'], ['#9fb79a', 'Sage'], ['#7c4f63', 'Plum']];

const ch = (k, label, choices, def, x = {}) => ({ k, label, type: 'choice', choices, def, ...x });
const col = (k, label, swatches, def) => ({ k, label, type: 'color', swatches, def: def ?? swatches[0][0] });

// ---------- furniture catalogue (rough Indian retail prices) ----------
// option kinds: choice (buttons; thumb:true shows little 3D pictures), color (swatches),
// range (slider in metres; get(o) gives the current size when the user has not set one).
// A choice with resets:[keys] clears those custom sizes when it changes (e.g. picking "King" resets width).
const rng = (k, label, min, max, step, get, when) => ({ k, label, type: 'range', min, max, step, get, when });
const num = (v, d) => { const n = +v; return Number.isFinite(n) && n > 0 ? n : d; };
const LEATHER = [['#5b3a29', 'Tan brown'], ['#2b2a28', 'Black'], ['#7c2f2f', 'Oxblood'], ['#2f4a3f', 'Bottle green'], ['#c4a27a', 'Camel']];
const SOFA_SEATS = { 2: 1.6, 3: 2.15, 4: 2.75, l: 2.75, u: 3.2 };
const SOFA_DEPTH = { modern: 0.92, chesterfield: 0.92, recliner: 1.02, wooden: 0.82, diwan: 0.85, cumbed: 0.95, curved: 1.02 };
const SOFA_F = { modern: 1, chesterfield: 1.5, recliner: 1.7, wooden: 0.85, diwan: 0.6, cumbed: 0.8, curved: 1.4 };
const BED_W = { single: 1.0, double: 1.47, queen: 1.62, king: 1.93 };
const BED_F = { panel: 1, upholstered: 1.3, storage: 1.25, poster: 1.6, platform: 1.1, carved: 1.7, metal: 0.7, bunk: 1.4 };
const sofaSize = o => { const w = num(o.w, SOFA_SEATS[o.variant] || 2.15), d0 = SOFA_DEPTH[o.style] || 0.92; return [w, o.variant === 'l' || o.variant === 'u' ? num(o.d, 1.75) : d0]; };
const bedSize = o => { const w = num(o.w, BED_W[o.size] || 1.62) + (o.style === 'platform' ? 0.9 : 0), l = num(o.d, 2.1) + (o.style === 'platform' ? 0.2 : 0); return [o.style === 'bunk' ? Math.min(w, 1.1) : w, l]; };
const kitchenSize = o => { const L = num(o.len, 2.4), L2 = num(o.len2, 1.8); return o.shape === 'l' ? [L, L2] : o.shape === 'u' ? [L, L2] : o.shape === 'parallel' ? [L, num(o.gap, 1.2) + 1.2] : o.shape === 'island' ? [L, 2.6] : [L, 0.62]; };
const diningSize = o => { const n = +o.seats || 6; if (o.shape === 'round') { const r = ({ 2: 0.8, 4: 1.0, 6: 1.3, 8: 1.5, 10: 1.7 })[n] || 1.3; return [r + 1.1, r + 1.1]; } if (o.shape === 'square') { const s = n <= 4 ? 1.0 : 1.4; return [s + 1.1, s + 1.1]; } const tw = ({ 2: 0.8, 4: 1.2, 6: 1.8, 8: 2.4, 10: 3.0 })[n] || 1.8; return [tw + 0.3, 2.3]; };

export const CATALOG = {
  sofa: {
    name: 'Sofa', group: 'Living',
    opts: [ch('style', 'Design', [['modern', 'Modern'], ['chesterfield', 'Chesterfield (tufted)'], ['recliner', 'Recliner'], ['wooden', 'Wooden frame'], ['diwan', 'Diwan with bolsters'], ['cumbed', 'Sofa-cum-bed'], ['curved', 'Cloud / deep lounge']], 'modern', { thumb: true }),
      ch('variant', 'Seats', [['2', '2-seater'], ['3', '3-seater'], ['4', '4-seater'], ['l', 'L-shape'], ['u', 'U-shape']], '3', { resets: ['w', 'd'] }),
      rng('w', 'Width', 1.2, 4.5, 0.05, o => sofaSize(o)[0]), rng('d', 'Length of the L / U side', 1.3, 3.2, 0.05, o => sofaSize(o)[1], o => o.variant === 'l' || o.variant === 'u'),
      col('color', 'Fabric / leather', [...FABRIC, ...LEATHER]), col('wood', 'Wood / legs', WOOD, '#5b3a29'), ch('decor', 'Styling', [['on', 'With décor'], ['off', 'Plain']], 'on')],
    price: o => Math.round(sofaSize(o)[0] * 21000 * (o.variant === 'l' ? 1.45 : o.variant === 'u' ? 1.8 : 1) * (SOFA_F[o.style] || 1) / 500) * 500,
    label: o => `${({ 2: '2-seater', 3: '3-seater', 4: '4-seater', l: 'L-shape', u: 'U-shape' })[o.variant] || ''} ${({ modern: 'sofa', chesterfield: 'Chesterfield sofa', recliner: 'recliner sofa', wooden: 'wooden sofa', diwan: 'diwan', cumbed: 'sofa-cum-bed', curved: 'lounge sofa' })[o.style] || 'sofa'}`.trim(),
    size: sofaSize,
  },
  armchair: {
    name: 'Armchair', group: 'Living',
    opts: [ch('style', 'Design', [['lounge', 'Lounge chair'], ['wingback', 'Wingback'], ['accent', 'Wooden accent chair'], ['recliner', 'Recliner'], ['rocking', 'Rocking chair'], ['beanbag', 'Bean bag'], ['pouf', 'Pouf / ottoman']], 'lounge', { thumb: true }),
      col('color', 'Fabric', [...FABRIC, ...LEATHER], '#c99a2e'), col('wood', 'Wood', WOOD, '#5b3a29')],
    price: o => ({ lounge: 15000, wingback: 22000, accent: 14000, recliner: 28000, rocking: 16000, beanbag: 4000, pouf: 3500 })[o.style] || 15000,
    label: o => ({ lounge: 'Lounge chair', wingback: 'Wingback chair', accent: 'Accent chair', recliner: 'Recliner chair', rocking: 'Rocking chair', beanbag: 'Bean bag', pouf: 'Pouf' })[o.style] || 'Armchair',
    size: o => o.style === 'pouf' ? [0.5, 0.5] : o.style === 'beanbag' ? [0.85, 0.85] : o.style === 'recliner' ? [0.9, 1.0] : o.style === 'rocking' ? [0.7, 1.0] : [0.85, 0.85],
  },
  coffee_table: {
    name: 'Coffee table', group: 'Living',
    opts: [ch('shape', 'Design', [['rect', 'Rectangle'], ['square', 'Square'], ['round', 'Round'], ['oval', 'Oval'], ['nesting', 'Nesting pair'], ['trunk', 'Storage trunk']], 'rect', { thumb: true, resets: ['w'] }),
      ch('top', 'Top', [['wood', 'Wood'], ['glass', 'Glass'], ['marble', 'Marble']], 'wood'),
      rng('w', 'Width', 0.5, 1.8, 0.05, o => CATALOG.coffee_table.size(o)[0]), col('wood', 'Finish', WOOD), ch('decor', 'Styling', [['on', 'With décor'], ['off', 'Plain']], 'on')],
    price: o => Math.round((({ rect: 8000, square: 8000, round: 9000, oval: 10000, nesting: 11000, trunk: 12000 })[o.shape] || 8000) * (o.top === 'marble' ? 1.8 : o.top === 'glass' ? 1.3 : 1) * num(o.w, 1) / (o.w ? 1.1 : 1) / 100) * 100,
    size: o => { const w = num(o.w, ({ square: 0.8, round: 0.9, nesting: 0.9, oval: 1.2, trunk: 1.0 })[o.shape] || 1.1); return o.shape === 'square' || o.shape === 'round' ? [w, w] : o.shape === 'nesting' ? [w, w * 0.7] : [w, Math.min(0.7, w * 0.55)]; },
  },
  side_table: {
    name: 'Side table', group: 'Living',
    opts: [ch('style', 'Design', [['round', 'Round pedestal'], ['square', 'Square'], ['ctable', 'C-table (slides under sofa)'], ['stool', 'Wooden stool']], 'round', { thumb: true }), col('wood', 'Finish', WOOD)],
    price: o => ({ round: 4000, square: 3500, ctable: 4500, stool: 3000 })[o.style] || 4000, size: () => [0.45, 0.45],
  },
  console: {
    name: 'Console table', group: 'Living',
    opts: [ch('style', 'Design', [['slim', 'Slim legs'], ['drawers', 'With drawers'], ['floating', 'Wall-mounted']], 'slim', { thumb: true }), rng('w', 'Width', 0.8, 2.0, 0.05, o => num(o.w, 1.2)), col('wood', 'Finish', WOOD), ch('decor', 'Styling', [['on', 'With décor'], ['off', 'Plain']], 'on')],
    price: o => Math.round(num(o.w, 1.2) * 10000 / 100) * 100, size: o => [num(o.w, 1.2), 0.38],
  },
  tv_unit: {
    name: 'TV', group: 'Living',
    opts: [ch('size', 'Screen', [['32', '32 inch'], ['43', '43 inch'], ['55', '55 inch'], ['65', '65 inch'], ['75', '75 inch'], ['85', '85 inch']], '55'),
      ch('mount', 'Unit design', [['unit', 'Low TV console'], ['floating', 'Floating unit'], ['wallunit', 'Full wall unit with shelves'], ['panel', 'Fluted wall panel'], ['wall', 'TV on bare wall']], 'unit', { thumb: true }),
      rng('w', 'Unit width', 1.2, 4.0, 0.05, o => CATALOG.tv_unit.size(o)[0]), col('wood', 'Unit finish', WOOD), ch('decor', 'Styling', [['on', 'With décor'], ['off', 'Plain']], 'on')],
    price: o => ({ 32: 15000, 43: 28000, 55: 45000, 65: 70000, 75: 110000, 85: 180000 })[o.size] + ({ unit: 15000, floating: 18000, wallunit: 45000, panel: 30000, wall: 0 })[o.mount || 'unit'] * (o.w ? num(o.w, 1.8) / 1.8 : 1),
    label: o => `${o.size || 55}" TV` + ({ unit: ' on console', floating: ' + floating unit', wallunit: ' + wall unit', panel: ' + fluted panel', wall: ' on wall' })[o.mount || 'unit'],
    size: o => { const tw = (+o.size || 55) * 0.0254 * 0.872; return [num(o.w, o.mount === 'wallunit' ? Math.max(2.4, tw + 1.2) : o.mount === 'panel' ? Math.max(2.0, tw + 0.8) : Math.max(1.6, tw + 0.3)), o.mount === 'wall' || o.mount === 'panel' ? 0.15 : 0.42]; },
  },
  bookshelf: {
    name: 'Bookshelf', group: 'Living',
    opts: [ch('style', 'Design', [['open', 'Open shelves'], ['doors', 'With lower doors'], ['ladder', 'Ladder shelf'], ['cube', 'Cube grid']], 'open', { thumb: true }),
      ch('height', 'Height', [['1.2', '1.2 m (low)'], ['1.9', '1.9 m'], ['2.4', '2.4 m (tall)']], '1.9'), rng('width', 'Width', 0.6, 3.0, 0.05, o => num(o.width, 0.9)), col('wood', 'Finish', WOOD)],
    price: o => Math.round(num(o.width, 0.9) * num(o.height, 1.9) * 8500 / 100) * 100, size: o => [num(o.width, 0.9), 0.35],
  },
  crockery: {
    name: 'Crockery unit', group: 'Kitchen & dining',
    opts: [ch('style', 'Design', [['glass', 'Glass top, closed base'], ['bar', 'Bar cabinet'], ['sideboard', 'Low sideboard']], 'glass', { thumb: true }), rng('w', 'Width', 0.8, 2.4, 0.05, o => num(o.w, 1.2)), col('wood', 'Finish', WOOD)],
    price: o => Math.round(num(o.w, 1.2) * 22000 / 100) * 100, size: o => [num(o.w, 1.2), 0.45],
  },
  rug: {
    name: 'Rug', group: 'Living',
    opts: [ch('shape', 'Shape', [['rect', 'Rectangle'], ['round', 'Round'], ['runner', 'Runner']], 'rect'), ch('size', 'Size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']], 'm'),
      ch('pattern', 'Design', [['abstract', 'Abstract strokes'], ['stripes', 'Stripes'], ['border', 'Traditional border'], ['plain', 'Plain']], 'abstract'),
      col('color', 'Colour', [['#a65a3f', 'Rust'], ['#2f4a6b', 'Indigo'], ['#d8c7ad', 'Beige'], ['#8a8d90', 'Grey'], ['#7c4f63', 'Plum'], ['#2f6b55', 'Emerald']])],
    price: o => ({ s: 4000, m: 8000, l: 14000 })[o.size] || 8000,
    size: o => { const k = ({ s: 0, m: 1, l: 2 })[o.size] ?? 1; return o.shape === 'round' ? [[1.2, 1.6, 2.2][k], [1.2, 1.6, 2.2][k]] : o.shape === 'runner' ? [[1.8, 2.4, 3.0][k], 0.75] : [[1.6, 2.0, 2.8][k], [1.0, 1.4, 1.9][k]]; },
  },
  plant: {
    name: 'Indoor plant', group: 'Living',
    opts: [ch('kind', 'Plant', [['areca', 'Areca palm'], ['snake', 'Snake plant'], ['fiddle', 'Fiddle leaf fig'], ['money', 'Money plant on stand'], ['bonsai', 'Bonsai']], 'areca', { thumb: true }), ch('size', 'Size', [['s', 'Small'], ['l', 'Large']], 'l')],
    price: o => (o.size === 's' ? 1200 : 2500) * (o.kind === 'bonsai' ? 2 : 1), size: () => [0.5, 0.5],
  },
  floor_lamp: {
    name: 'Floor lamp', group: 'Living',
    opts: [ch('style', 'Design', [['drum', 'Drum shade'], ['arc', 'Arc lamp'], ['tripod', 'Tripod']], 'drum', { thumb: true }), col('color', 'Finish', [['#2b2a28', 'Black'], ['#b08d57', 'Brass'], ['#8a5a3c', 'Wood']])],
    price: o => ({ drum: 5000, arc: 9000, tripod: 6500 })[o.style] || 5000, size: o => o.style === 'arc' ? [1.2, 0.5] : [0.45, 0.45],
  },
  wall_art: {
    name: 'Wall art / mirror', group: 'Living',
    opts: [ch('style', 'Design', [['canvas', 'Abstract canvas'], ['triptych', 'Set of 3 frames'], ['mirror', 'Round mirror'], ['gallery', 'Photo gallery wall']], 'canvas', { thumb: true }), rng('w', 'Width', 0.4, 2.4, 0.05, o => num(o.w, 1.0)),
      col('color', 'Colours', [['#a65a3f', 'Warm'], ['#2f4a6b', 'Blue'], ['#2f6b55', 'Green'], ['#c99a2e', 'Gold'], ['#2b2a28', 'Mono']])],
    price: o => Math.round(num(o.w, 1) * ({ canvas: 6000, triptych: 7000, mirror: 9000, gallery: 5000 })[o.style || 'canvas'] / 100) * 100, size: o => [num(o.w, 1.0), 0.06],
  },
  jhula: {
    name: 'Jhula (swing)', group: 'Living',
    opts: [ch('style', 'Design', [['plank', 'Wooden plank jhula'], ['egg', 'Hanging cane chair'], ['bench', 'Carved swing bench']], 'plank', { thumb: true }), col('wood', 'Wood / cane', WOOD), col('color', 'Cushion', FABRIC, '#c99a2e')],
    price: o => ({ plank: 25000, egg: 18000, bench: 45000 })[o.style] || 25000, size: o => o.style === 'egg' ? [1.0, 1.0] : [1.6, 1.0],
  },
  fan: {
    name: 'Ceiling fan', group: 'Living',
    opts: [ch('style', 'Design', [['classic', '3 blades, classic'], ['four', '4 blades'], ['wood', 'Wooden blades'], ['light', 'With light']], 'classic', { thumb: true }), ch('sweep', 'Size', [['0.9', '900 mm'], ['1.2', '1200 mm'], ['1.4', '1400 mm']], '1.2'),
      col('color', 'Colour', [['#f2f0ec', 'White'], ['#5b3a29', 'Brown'], ['#2b2a28', 'Black'], ['#b08d57', 'Brass']])],
    price: o => ({ classic: 3500, four: 5500, wood: 9000, light: 7500 })[o.style] || 3500, size: o => [num(o.sweep, 1.2), num(o.sweep, 1.2)],
  },
  ac: {
    name: 'AC', group: 'Living',
    opts: [ch('kind', 'Type', [['split', 'Split, on the wall'], ['window', 'Window AC'], ['tower', 'Tower / floor standing'], ['cassette', 'Ceiling cassette']], 'split', { thumb: true }), ch('ton', 'Capacity', [['1', '1 ton'], ['1.5', '1.5 ton'], ['2', '2 ton']], '1.5')],
    price: o => (({ 1: 32000, 1.5: 40000, 2: 50000 })[o.ton] || 40000) * ({ split: 1, window: 0.8, tower: 1.6, cassette: 1.5 })[o.kind || 'split'],
    label: o => `${o.ton || 1.5} ton ${({ split: 'split', window: 'window', tower: 'tower', cassette: 'cassette' })[o.kind || 'split']} AC`, size: o => o.kind === 'tower' ? [0.45, 0.4] : o.kind === 'cassette' ? [0.9, 0.9] : [1.0, 0.25],
  },
  bed: {
    name: 'Bed', group: 'Bedroom',
    opts: [ch('style', 'Design', [['panel', 'Wooden panel'], ['upholstered', 'Cushioned headboard'], ['storage', 'Hydraulic storage'], ['poster', 'Four-poster'], ['platform', 'Low platform'], ['carved', 'Carved Indian'], ['metal', 'Metal frame'], ['bunk', 'Bunk bed']], 'panel', { thumb: true }),
      ch('size', 'Size', [['single', 'Single'], ['double', 'Double'], ['queen', 'Queen'], ['king', 'King']], 'queen', { resets: ['w'] }),
      rng('w', 'Mattress width', 0.9, 2.2, 0.05, o => num(o.w, BED_W[o.size] || 1.62)), rng('d', 'Length', 1.9, 2.3, 0.05, o => num(o.d, 2.1)),
      col('wood', 'Frame', [...WOOD, ['#b08d57', 'Brass']]), { ...col('head', 'Headboard fabric', [...FABRIC, ...LEATHER], '#8a8d90'), when: o => o.style === 'upholstered' }, col('sheet', 'Bedsheet', SHEET), ch('decor', 'Styling', [['on', 'With décor'], ['off', 'Plain']], 'on')],
    price: o => Math.round(num(o.w, BED_W[o.size] || 1.62) * 22000 * (BED_F[o.style] || 1) / 500) * 500,
    label: o => `${({ single: 'Single', double: 'Double', queen: 'Queen', king: 'King' })[o.size] || ''} ${({ panel: 'bed', upholstered: 'bed, cushioned', storage: 'storage bed', poster: 'four-poster bed', platform: 'platform bed', carved: 'carved bed', metal: 'metal bed', bunk: 'bunk bed' })[o.style] || 'bed'}`.trim(),
    size: bedSize,
  },
  nightstand: {
    name: 'Bedside table', group: 'Bedroom',
    opts: [ch('style', 'Design', [['drawers', '2 drawers'], ['open', 'Drawer + open shelf'], ['floating', 'Floating shelf']], 'drawers', { thumb: true }), col('wood', 'Finish', WOOD)],
    price: o => ({ drawers: 6000, open: 5000, floating: 3000 })[o.style] || 5000, size: () => [0.48, 0.4],
  },
  wardrobe: {
    name: 'Wardrobe', group: 'Bedroom',
    opts: [ch('kind', 'Doors', [['hinged', 'Hinged'], ['sliding', 'Sliding'], ['mirror', 'Sliding with mirror'], ['glass', 'Glass, lit inside'], ['open', 'Open walk-in rack']], 'hinged', { thumb: true }),
      ch('height', 'Height', [['2.1', '2.1 m'], ['2.4', '2.4 m'], ['loft', 'Up to ceiling (with loft)']], '2.1'),
      rng('width', 'Width', 0.9, 4.0, 0.05, o => num(o.width, 1.8)), col('wood', 'Finish', [...WOOD, ['#c4572e', 'Terracotta'], ['#2f4a3f', 'Green'], ['#c7d6e6', 'Sky']])],
    price: o => Math.round(num(o.width, 1.8) * ({ hinged: 16000, sliding: 19000, mirror: 23000, glass: 28000, open: 9000 })[o.kind || 'hinged'] * (o.height === 'loft' ? 1.3 : o.height === '2.4' ? 1.12 : 1) / 500) * 500,
    label: o => `Wardrobe, ${num(o.width, 1.8).toFixed(1)} m, ${({ hinged: 'hinged', sliding: 'sliding', mirror: 'mirror sliding', glass: 'glass', open: 'open' })[o.kind || 'hinged']}`, size: o => [num(o.width, 1.8), 0.6],
  },
  study_desk: {
    name: 'Study desk', group: 'Bedroom',
    opts: [ch('style', 'Design', [['simple', 'Simple desk'], ['drawers', 'With drawer unit'], ['lshape', 'L-shaped'], ['wall', 'Wall-mounted']], 'drawers', { thumb: true }), rng('w', 'Width', 0.8, 2.0, 0.05, o => num(o.w, 1.2)), col('wood', 'Finish', WOOD, '#c49a6c')],
    price: o => Math.round(num(o.w, 1.2) * ({ simple: 8000, drawers: 10000, lshape: 15000, wall: 7000 })[o.style || 'drawers'] / 100) * 100, size: o => [num(o.w, 1.2), o.style === 'lshape' ? 1.3 : 0.9],
  },
  dresser: {
    name: 'Dresser / mirror', group: 'Bedroom',
    opts: [ch('style', 'Design', [['classic', 'Dresser with mirror'], ['wall', 'Wall mirror + shelf'], ['round', 'Round mirror on console']], 'classic', { thumb: true }), rng('w', 'Width', 0.6, 1.6, 0.05, o => num(o.w, 1.0)), col('wood', 'Finish', WOOD)],
    price: o => Math.round(num(o.w, 1) * ({ classic: 18000, wall: 9000, round: 14000 })[o.style || 'classic'] / 100) * 100, size: o => [num(o.w, 1.0), 0.45],
  },
  kitchen: {
    name: 'Modular kitchen', group: 'Kitchen & dining',
    opts: [ch('shape', 'Layout', [['straight', 'Straight'], ['l', 'L-shape'], ['u', 'U-shape'], ['parallel', 'Parallel'], ['island', 'With island']], 'straight', { thumb: true }),
      rng('len', 'Main counter length', 1.5, 5.0, 0.05, o => num(o.len, 2.4)), rng('len2', 'Side counter length', 1.0, 3.5, 0.05, o => num(o.len2, 1.8), o => o.shape === 'l' || o.shape === 'u'),
      ch('upper', 'Upper cabinets', [['full', 'Full'], ['open', 'Open shelves'], ['none', 'None']], 'full'), ch('chimney', 'Chimney', [['box', 'Box'], ['slant', 'Slanted glass'], ['none', 'None']], 'box'),
      col('cab', 'Cabinets', CAB), ch('top', 'Counter', [['granite', 'Black granite'], ['quartz', 'White quartz'], ['marble', 'Marble']], 'granite')],
    price: o => { const [a, b] = kitchenSize(o); const run = num(o.len, 2.4) + (o.shape === 'l' ? num(o.len2, 1.8) : o.shape === 'u' ? 2 * num(o.len2, 1.8) : o.shape === 'parallel' ? num(o.len, 2.4) : o.shape === 'island' ? 1.6 : 0); return Math.round(run * 45000 * (o.top === 'quartz' ? 1.12 : o.top === 'marble' ? 1.08 : 1) * (o.upper === 'none' ? 0.75 : o.upper === 'open' ? 0.85 : 1) / 1000) * 1000; },
    label: o => `${({ straight: 'Straight', l: 'L-shape', u: 'U-shape', parallel: 'Parallel', island: 'Island' })[o.shape] || ''} kitchen, ${num(o.len, 2.4).toFixed(1)} m`, size: kitchenSize,
  },
  fridge: {
    name: 'Refrigerator', group: 'Kitchen & dining',
    opts: [ch('kind', 'Size', [['mini', 'Mini (bar)'], ['single', 'Small, single door'], ['double', 'Medium, double door'], ['triple', 'Triple door'], ['french', 'French door'], ['sbs', 'Large, side-by-side']], 'double', { thumb: true }), col('color', 'Colour', APPL)],
    price: o => ({ mini: 12000, single: 18000, double: 30000, triple: 42000, french: 95000, sbs: 80000 })[o.kind] || 30000,
    label: o => ({ mini: 'Mini fridge', single: 'Single-door fridge', double: 'Double-door fridge', triple: 'Triple-door fridge', french: 'French-door fridge', sbs: 'Side-by-side fridge' })[o.kind] || 'Fridge',
    size: o => ({ mini: [0.48, 0.5], single: [0.6, 0.65], double: [0.65, 0.7], triple: [0.7, 0.7], french: [0.9, 0.75], sbs: [0.92, 0.75] })[o.kind] || [0.65, 0.7],
  },
  dining: {
    name: 'Dining set', group: 'Kitchen & dining',
    opts: [ch('shape', 'Table', [['rect', 'Rectangle'], ['round', 'Round'], ['square', 'Square'], ['oval', 'Oval']], 'rect', { thumb: true }), ch('seats', 'Seats', [['2', '2'], ['4', '4'], ['6', '6'], ['8', '8'], ['10', '10']], '6'),
      ch('chairs', 'Chairs', [['wood', 'Wooden'], ['cushion', 'Cushioned'], ['bench', 'Bench on one side']], 'wood'), ch('top', 'Top', [['wood', 'Wood'], ['glass', 'Glass'], ['marble', 'Marble']], 'wood'), col('wood', 'Finish', WOOD), { ...col('color', 'Cushions', FABRIC, '#d8c7ad'), when: o => o.chairs === 'cushion' }, ch('decor', 'Styling', [['on', 'With décor'], ['off', 'Plain']], 'on')],
    price: o => Math.round((+o.seats || 6) * 6500 * (o.top === 'marble' ? 1.5 : o.top === 'glass' ? 1.15 : 1) * (o.chairs === 'cushion' ? 1.2 : 1) / 500) * 500, label: o => `Dining set, ${o.seats || 6} seats`, size: diningSize,
  },
  washer: {
    name: 'Washing machine', group: 'Kitchen & dining',
    opts: [ch('kind', 'Type', [['front', 'Front load'], ['top', 'Top load'], ['stack', 'Washer + dryer stack']], 'front', { thumb: true }), col('color', 'Colour', APPL.slice(0, 3), '#f2f2f2')],
    price: o => ({ front: 32000, top: 18000, stack: 75000 })[o.kind] || 32000, size: () => [0.6, 0.6],
  },
  wc: {
    name: 'WC', group: 'Bath & pooja',
    opts: [ch('kind', 'Type', [['floor', 'Floor-mounted'], ['wall', 'Wall-hung'], ['indian', 'Indian style']], 'floor', { thumb: true })],
    price: o => ({ floor: 9000, wall: 18000, indian: 3500 })[o.kind] || 9000, label: o => ({ floor: 'WC', wall: 'Wall-hung WC', indian: 'Indian WC' })[o.kind] || 'WC', size: o => o.kind === 'indian' ? [0.45, 0.6] : [0.4, 0.7],
  },
  basin: {
    name: 'Wash basin', group: 'Bath & pooja',
    opts: [ch('kind', 'Type', [['pedestal', 'Pedestal'], ['vanity', 'Counter-top on vanity'], ['wall', 'Wall-hung']], 'pedestal', { thumb: true }), rng('w', 'Width', 0.45, 1.5, 0.05, o => num(o.w, o.kind === 'vanity' ? 0.9 : 0.5)), { ...col('wood', 'Vanity finish', WOOD, '#ece8e1'), when: o => o.kind === 'vanity' }],
    price: o => o.kind === 'vanity' ? Math.round(num(o.w, 0.9) * 25000 / 100) * 100 : o.kind === 'wall' ? 5000 : 6000, size: o => [num(o.w, o.kind === 'vanity' ? 0.9 : 0.5), 0.48],
  },
  shower: {
    name: 'Shower / bath', group: 'Bath & pooja',
    opts: [ch('kind', 'Type', [['glass', 'Glass shower enclosure'], ['curtain', 'Shower with curtain'], ['rain', 'Walk-in rain shower'], ['tub', 'Bathtub']], 'glass', { thumb: true }), rng('w', 'Width', 0.8, 2.0, 0.05, o => num(o.w, o.kind === 'tub' ? 1.7 : 0.9))],
    price: o => ({ glass: 25000, curtain: 8000, rain: 35000, tub: 55000 })[o.kind] || 25000, size: o => [num(o.w, o.kind === 'tub' ? 1.7 : 0.9), o.kind === 'tub' ? 0.8 : 0.9],
  },
  pooja: {
    name: 'Pooja unit', group: 'Bath & pooja',
    opts: [ch('style', 'Design', [['mandir', 'Mandir with dome'], ['cabinet', 'Cabinet with doors'], ['shelf', 'Wall shelf'], ['jaali', 'Jaali doors']], 'mandir', { thumb: true }), ch('size', 'Size', [['s', 'Compact'], ['l', 'Large']], 's', { resets: ['w'] }),
      rng('w', 'Width', 0.6, 2.0, 0.05, o => num(o.w, o.size === 'l' ? 1.2 : 0.9)), col('wood', 'Wood', [...WOOD, ['#9a5b2b', 'Sheesham']], '#9a5b2b')],
    price: o => Math.round(num(o.w, o.size === 'l' ? 1.2 : 0.9) * ({ mandir: 17000, cabinet: 15000, shelf: 6000, jaali: 20000 })[o.style || 'mandir'] / 100) * 100, size: o => [num(o.w, o.size === 'l' ? 1.2 : 0.9), o.style === 'shelf' ? 0.3 : 0.45],
  },
  shoe_rack: {
    name: 'Shoe rack', group: 'Bath & pooja',
    opts: [ch('style', 'Design', [['closed', 'Closed cabinet'], ['open', 'Open rack'], ['bench', 'Bench with seat']], 'closed', { thumb: true }), rng('w', 'Width', 0.6, 2.0, 0.05, o => num(o.w, 0.9)), col('wood', 'Finish', WOOD)],
    price: o => Math.round(num(o.w, 0.9) * 8000 / 100) * 100, size: o => [num(o.w, 0.9), 0.35],
  },
};
export function itemOpts(type, o = {}) {
  const c = CATALOG[type]; const out = {};
  for (const d of c?.opts || []) {
    if (d.type === 'range') { if (o[d.k] != null && o[d.k] !== '') out[d.k] = +o[d.k]; }
    else out[d.k] = o[d.k] ?? d.def;
  }
  return out;
}

// shared grey detail textures (wood grain, fabric weave, leather), tinted by each material's colour
const detailTex = {};
function detailTexture(kind) {
  if (detailTex[kind]) return detailTex[kind];
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = mulberry(kind.length * 991 + 7);
  if (kind === 'wood') {
    x.fillStyle = '#e6e6e6'; x.fillRect(0, 0, S, S);
    for (let b = 0; b < 6; b++) { const y0 = b * S / 6, v = 205 + r() * 45; x.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},.5)`; x.fillRect(0, y0, S, S / 6); }
    for (let i = 0; i < 170; i++) { const y = r() * S, a = 2 + r() * 7, f = 0.004 + r() * 0.012, ph = r() * 6, v = 120 + r() * 90 | 0; x.strokeStyle = `rgba(${v},${v},${v},${0.12 + r() * 0.3})`; x.lineWidth = 0.5 + r() * 2.4; x.beginPath(); for (let t = -10; t <= S + 10; t += 6) x.lineTo(t, y + Math.sin(t * f + ph) * a); x.stroke(); }
    for (let i = 0; i < 3; i++) { x.fillStyle = 'rgba(80,80,80,.22)'; x.beginPath(); x.ellipse(r() * S, r() * S, 8 + r() * 14, 3 + r() * 4, 0, 0, 7); x.fill(); }
  } else if (kind === 'fabric') {
    x.fillStyle = '#eeeeee'; x.fillRect(0, 0, S, S);
    for (let yy = 0; yy < S; yy += 4) for (let xx = 0; xx < S; xx += 4) { const v = ((xx + yy) / 4) % 2 ? 228 : 246; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(xx, yy, 4, 4); }
    for (let i = 0; i < 9000; i++) { const v = 200 + r() * 55 | 0; x.fillStyle = `rgba(${v},${v},${v},.5)`; x.fillRect(r() * S, r() * S, 1 + r() * 2, 1); }
    for (let i = 0; i < 40; i++) { const cx = r() * S, cy = r() * S, rr = 30 + r() * 90; const gg = x.createRadialGradient(cx, cy, 0, cx, cy, rr); gg.addColorStop(0, `rgba(255,255,255,${0.05 + r() * 0.08})`); gg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gg; x.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); }
  } else {
    x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 26000; i++) { const v = 190 + r() * 65 | 0; x.fillStyle = `rgba(${v},${v},${v},.35)`; x.beginPath(); x.arc(r() * S, r() * S, 0.8 + r() * 2.2, 0, 7); x.fill(); }
    for (let i = 0; i < 60; i++) { const cx = r() * S, cy = r() * S, rr = 20 + r() * 70; const gg = x.createRadialGradient(cx, cy, 0, cx, cy, rr); gg.addColorStop(0, `rgba(255,255,255,${0.08 + r() * 0.1})`); gg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gg; x.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return detailTex[kind] = t;
}
function isWoody(color, rest) {
  if (rest.metalness > 0.3 || (rest.roughness ?? 0.6) < 0.25 || rest.emissive || rest.transparent) return false;
  const c = new THREE.Color(color), h = {}; c.getHSL(h);
  return h.h > 0.02 && h.h < 0.14 && h.s > 0.18 && h.l > 0.1 && h.l < 0.72;
}
const matCache = new Map();
function mat(color, opts = {}) {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) {
    const { fabric, leather, ...rest } = opts;
    let m;
    if (fabric) {
      const tx = detailTexture(leather ? 'leather' : 'fabric'), col = new THREE.Color(color).multiplyScalar(1.08);
      m = new THREE.MeshPhysicalMaterial({ color: col, roughness: leather ? 0.45 : 0.92, sheen: leather ? 0.25 : 1, sheenRoughness: 0.55, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35), map: tx, bumpMap: tx, bumpScale: leather ? 0.6 : 0.35, ...rest });
    } else if (isWoody(color, rest)) {
      const tx = detailTexture('wood');
      m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(1.15), roughness: 0.55, envMapIntensity: 0.8, map: tx, bumpMap: tx, bumpScale: 0.25, ...rest });
    } else m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, envMapIntensity: 0.8, ...rest });
    matCache.set(k, m);
  }
  return matCache.get(k);
}
const geoCache = new Map();
function rbox(w, h, d, rr) {
  const r = Math.min(rr ?? 0.018, Math.min(w, h, d) / 2 - 0.0008);
  const k = [w, h, d, r].map(v => v.toFixed(3)).join('|');
  if (!geoCache.has(k)) {
    const geo = r > 0.002 ? new RoundedBoxGeometry(w, h, d, r > 0.03 ? 4 : 2, r) : new THREE.BoxGeometry(w, h, d);
    // scale each face's UVs to metres so wood grain and weave keep a real-world size (one tile = 0.6 m)
    const uv = geo.attributes.uv, per = uv.count / 6, T = 0.6, sc = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = f * per; i < (f + 1) * per; i++) uv.setXY(i, uv.getX(i) * sc[f][0] / T, uv.getY(i) * sc[f][1] / T);
    geoCache.set(k, geo);
  }
  return geoCache.get(k);
}
function box(g, w, h, d, color, x, y, z, opts) {
  let r; if (opts && 'r' in opts) { ({ r, ...opts } = opts); } else if (opts?.fabric) r = 0.035;
  const m = new THREE.Mesh(rbox(w, h, d, r), typeof color === 'object' ? color : mat(color, opts));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function cyl(g, r1, r2, h, color, x, y, z, seg = 20, opts) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), typeof color === 'object' ? color : mat(color, opts));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function ball(g, r, color, x, y, z, opts) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(color, opts)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; }
// horizontal cylinder along x (axis 'x') or z
function bar(g, r, len, color, x, y, z, axis = 'x', seg = 16, opts) { const m = cyl(g, r, r, len, color, x, y, z, seg, opts); if (axis === 'x') m.rotation.z = Math.PI / 2; else m.rotation.x = Math.PI / 2; return m; }
function legs(g, w, d, h, color, r = 0.025, z = 0, inset = 0.06) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, r, r * 0.8, h, color, sx * (w / 2 - inset), h / 2, z + sz * (d / 2 - inset));
}
function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString(); }
const grp = (g, x = 0, z = 0, rot = 0, y = 0) => { const s = new THREE.Group(); s.position.set(x, y, z); s.rotation.y = rot; g.add(s); return s; };
function chair(g, x, z, rot, wood, kind = 'wood', fab = '#d8c7ad') {
  const c = grp(g, x, z, rot);
  if (kind === 'cushion') { box(c, 0.46, 0.08, 0.46, fab, 0, 0.47, 0, { fabric: true }); legs(c, 0.44, 0.44, 0.43, shade(wood, 0.75), 0.018); box(c, 0.46, 0.5, 0.06, fab, 0, 0.75, -0.21, { fabric: true }); }
  else { box(c, 0.45, 0.05, 0.45, wood, 0, 0.46, 0); legs(c, 0.45, 0.45, 0.44, shade(wood, 0.75), 0.02); for (const s of [-1, 1]) box(c, 0.035, 0.5, 0.035, wood, s * 0.2, 0.73, -0.21); for (let i = 0; i < 3; i++) box(c, 0.38, 0.05, 0.025, wood, 0, 0.66 + i * 0.13, -0.21); }
}
const FAB = { fabric: true };
const glassM = () => new THREE.MeshStandardMaterial({ color: 0xbfd9e6, transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.1 });
const MIRROR = { roughness: 0.04, metalness: 0.9 };
const topColor = t => ({ granite: '#2a2827', quartz: '#efede8', marble: '#ece7df', glass: null, wood: null })[t];

// ---- styling props: cushions, throws, vases, books ----
const ACCENTS = ['#efe6d6', '#c9932e', '#a65a3f', '#9fb79a', '#3a3a3a', '#d9a6a0', '#2f4a6b'];
function accentsFor(base, n = 2) {
  const b = new THREE.Color(base), out = [];
  const scored = ACCENTS.map(c => { const d = new THREE.Color(c); return [c, Math.abs(d.r - b.r) + Math.abs(d.g - b.g) + Math.abs(d.b - b.b)]; }).sort((p, q) => q[1] - p[1]);
  for (const [c] of scored) { if (out.length >= n) break; out.push(c); }
  return out;
}
function pillow(g, size, color, x, y, z, tilt = -0.28, turn = 0) {
  const m = box(g, size, size * 0.95, 0.13, color, x, y, z, { ...FAB, r: 0.06 }); m.rotation.set(tilt, turn, (Math.sin(x * 7 + z * 3) * 0.08)); return m;
}
function throwBlanket(g, w, len, color, x, y, z, rot = 0, drop = 0.35) {
  const t = grp(g, x, z, rot, y);
  box(t, w, 0.025, len, color, 0, 0, 0, { ...FAB, r: 0.012 });
  box(t, w, drop, 0.025, color, 0, -drop / 2, len / 2, { ...FAB, r: 0.012 });
  for (let i = 0; i < 4; i++) box(t, 0.01, 0.012, len, shade(color, 0.85), -w / 2 + (i + 0.5) * w / 4, 0.014, 0, FAB);
  return t;
}
function vase(g, x, y, z, color = '#e9e1d3', h = 0.22, stems = true) {
  const pts = [[0, 0], [0.055, 0.005], [0.075, h * 0.35], [0.06, h * 0.75], [0.03, h * 0.9], [0.035, h]].map(([a, b]) => new THREE.Vector2(a, b));
  const v = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), mat(color, { roughness: 0.35 })); v.position.set(x, y, z); v.castShadow = true; g.add(v);
  if (stems) for (let i = 0; i < 9; i++) { const a = i * 0.7, lean = 0.15 + (i % 3) * 0.12, L = 0.35 + (i % 4) * 0.06; const st = cyl(g, 0.003, 0.004, L, '#b49a6a', x + Math.sin(a) * lean * L / 2, y + h + L / 2 - 0.02, z + Math.cos(a) * lean * L / 2, 5); st.rotation.set(Math.cos(a) * lean, 0, -Math.sin(a) * lean); const tip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), mat('#d9c28f', FAB)); tip.scale.set(0.6, 1.8, 0.6); tip.position.set(x + Math.sin(a) * lean * L, y + h + L - 0.02, z + Math.cos(a) * lean * L); tip.rotation.copy(st.rotation); g.add(tip); }
  return v;
}
function bookStack(g, x, y, z, n = 3, rot = 0.2) {
  const cs = ['#2f4a6b', '#efe6d6', '#a65a3f', '#2b2a28', '#9fb79a']; let yy = y;
  for (let i = 0; i < n; i++) { const w = 0.24 - i * 0.02, d = 0.17 - i * 0.01, t = 0.025 + (i % 2) * 0.01; const b = box(g, w, t, d, cs[(i + Math.round(x * 10)) % 5], x, yy + t / 2, z); b.rotation.y = rot + i * 0.12; yy += t; }
  return yy;
}
function bowl(g, x, y, z, color = '#2b2a28') { const pts = [[0, 0], [0.06, 0.005], [0.1, 0.04], [0.11, 0.05]].map(([a, b]) => new THREE.Vector2(a, b)); const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mat(color, { roughness: 0.5, side: THREE.DoubleSide })); m.position.set(x, y, z); m.castShadow = true; g.add(m); }

// ---- sofas ----
// one straight run, back towards -z, seat facing +z; arms optional on each end
function sofaRun(g, w, D, st, fab, wood, armL, armR, x = 0, z = 0, rot = 0) {
  const s = grp(g, x, z, rot);
  const P = ({
    modern: { leg: 0.12, base: 0.26, ct: 0.14, aw: 0.16, ah: 0.64, top: 0.86, bt: 0.22 },
    chesterfield: { leg: 0.1, base: 0.3, ct: 0.13, aw: 0.2, ah: 0.74, top: 0.76, bt: 0.24 },
    recliner: { leg: 0.04, base: 0.36, ct: 0.15, aw: 0.24, ah: 0.68, top: 1.0, bt: 0.24 },
    wooden: { leg: 0.3, base: 0.05, ct: 0.13, aw: 0.08, ah: 0.66, top: 0.92, bt: 0.06 },
    diwan: { leg: 0.12, base: 0.24, ct: 0.14, aw: 0, ah: 0, top: 0.82, bt: 0.12 },
    cumbed: { leg: 0.08, base: 0.2, ct: 0.2, aw: 0.1, ah: 0.52, top: 0.82, bt: 0.26 },
    curved: { leg: 0.03, base: 0.24, ct: 0.18, aw: 0.3, ah: 0.6, top: 0.8, bt: 0.32 },
  })[st] || null;
  const p = P || { leg: 0.12, base: 0.26, ct: 0.14, aw: 0.16, ah: 0.64, top: 0.86, bt: 0.22 };
  const aw = p.aw, aL = armL ? aw : 0, aR = armR ? aw : 0, iw = w - aL - aR, cx = (aL - aR) / 2;
  const seatY = p.leg + p.base, R = st === 'curved' ? { r: 0.09 } : {}, F = { ...FAB, ...R };
  const leather = st === 'chesterfield' ? { leather: true } : {};
  const FL = { ...F, ...leather };
  if (st === 'wooden') {
    box(s, w, 0.06, D, wood, 0, p.leg, 0); legs(s, w, D, p.leg, wood, 0.028, 0, 0.04);
    const n = Math.max(1, Math.round(iw / 0.62)), sw = iw / n;
    for (let i = 0; i < n; i++) box(s, sw - 0.02, p.ct, D - 0.18, shade(fab, 1.05), cx - iw / 2 + sw * (i + 0.5), seatY + p.ct / 2 + 0.01, 0.06, F);
    for (const sx of [-1, 1]) { box(s, 0.05, p.top - p.leg, 0.05, wood, sx * (w / 2 - 0.025), p.leg + (p.top - p.leg) / 2, -D / 2 + 0.03); box(s, 0.05, p.ah - p.leg, 0.05, wood, sx * (w / 2 - 0.025), p.leg + (p.ah - p.leg) / 2, D / 2 - 0.03); }
    for (const [on, sx] of [[armL, -1], [armR, 1]]) if (on) { box(s, 0.1, 0.035, D + 0.04, wood, sx * (w / 2 - 0.05), p.ah, 0); for (let k = 1; k < 4; k++) box(s, 0.02, p.ah - seatY - 0.05, 0.02, wood, sx * (w / 2 - 0.03), (p.ah + seatY) / 2, -D / 2 + k * D / 4); }
    box(s, w, 0.06, 0.05, wood, 0, p.top - 0.03, -D / 2 + 0.03);
    box(s, iw - 0.04, p.top - seatY - 0.12, 0.015, '#d6bf8e', cx, (p.top + seatY) / 2 - 0.02, -D / 2 + 0.03, { roughness: 0.9 });
    for (let i = 0; i < n; i++) box(s, sw - 0.06, 0.4, 0.12, fab, cx - iw / 2 + sw * (i + 0.5), seatY + p.ct + 0.22, -D / 2 + 0.12, F).rotation.x = -0.12;
    return s;
  }
  if (st === 'diwan') {
    box(s, w, p.base, D, wood, 0, p.leg + p.base / 2, 0); legs(s, w, D, p.leg, shade(wood, 0.8), 0.04, 0, 0.08);
    box(s, w - 0.04, p.ct, D - 0.04, fab, 0, seatY + p.ct / 2, 0, F);
    for (const sx of [-1, 1]) bar(s, 0.11, D * 0.7, shade(fab, 0.85), sx * (w / 2 - 0.16), seatY + p.ct + 0.11, 0.04, 'z', 20, FAB);
    const n = Math.max(2, Math.round((w - 0.5) / 0.5)); for (let i = 0; i < n; i++) box(s, (w - 0.5) / n - 0.04, 0.42, 0.14, shade(fab, i % 2 ? 1.12 : 0.95), -w / 2 + 0.25 + (w - 0.5) / n * (i + 0.5), seatY + p.ct + 0.22, -D / 2 + 0.1, F).rotation.x = -0.15;
    return s;
  }
  // upholstered styles
  if (st === 'recliner' || st === 'curved') box(s, w - 0.08, p.leg + 0.02, D - 0.1, '#1c1b19', 0, (p.leg + 0.02) / 2, 0);
  else legs(s, w, D, p.leg, st === 'chesterfield' ? shade(wood, 0.9) : wood, st === 'chesterfield' ? 0.035 : 0.022, 0, 0.07);
  box(s, w, p.base, D, fab, 0, p.leg + p.base / 2, 0, FL);
  box(s, iw, p.top - seatY, p.bt, fab, cx, seatY + (p.top - seatY) / 2, -D / 2 + p.bt / 2, FL);
  for (const [on, sx] of [[armL, -1], [armR, 1]]) if (on) {
    const ax = sx * (w / 2 - aw / 2);
    box(s, aw, p.ah - p.leg, D, fab, ax, p.leg + (p.ah - p.leg) / 2, 0, { ...FL, r: st === 'curved' ? 0.13 : st === 'recliner' ? 0.05 : undefined });
    if (st === 'chesterfield') bar(s, 0.12, D, fab, ax + sx * 0.01, p.ah, 0, 'z', 20, FL);
  }
  const n = Math.max(1, Math.round(iw / (st === 'recliner' ? 0.7 : 0.62))), sw = iw / n, seatD = D - p.bt - 0.03;
  if (st === 'cumbed') {
    box(s, iw - 0.02, p.ct, seatD, shade(fab, 1.08), cx, seatY + p.ct / 2, D / 2 - seatD / 2, F);
    box(s, iw - 0.02, 0.012, 0.03, shade(fab, 0.75), cx, seatY + p.ct * 0.55, D / 2 - seatD / 2, F);
  } else if (st === 'chesterfield') {
    box(s, iw - 0.02, p.ct, seatD, shade(fab, 1.06), cx, seatY + p.ct / 2, D / 2 - seatD / 2, FL);
    bar(s, 0.1, iw, fab, cx, p.top, -D / 2 + p.bt / 2, 'x', 20, FL);
    const cols = Math.max(3, Math.round(iw / 0.16)), rows = 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols - (r % 2); c++) ball(s, 0.014, shade(fab, 0.6), cx - iw / 2 + iw * (c + 0.5 + (r % 2) * 0.5) / cols, seatY + p.ct + 0.12 + r * 0.17, -D / 2 + p.bt + 0.003, leather);
  } else {
    for (let i = 0; i < n; i++) box(s, sw - 0.02, p.ct, seatD, shade(fab, 1.08), cx - iw / 2 + sw * (i + 0.5), seatY + p.ct / 2, D / 2 - seatD / 2, { ...F, r: st === 'curved' ? 0.08 : 0.04 });
    for (let i = 0; i < n; i++) {
      const bx = cx - iw / 2 + sw * (i + 0.5);
      if (st === 'recliner') { box(s, sw - 0.06, 0.48, 0.16, shade(fab, 1.05), bx, seatY + p.ct + 0.28, -D / 2 + p.bt + 0.07, { ...F, r: 0.06 }); box(s, sw - 0.14, 0.16, 0.1, shade(fab, 1.1), bx, p.top - 0.06, -D / 2 + p.bt + 0.07, { ...F, r: 0.05 }); box(s, sw - 0.1, 0.03, 0.02, '#1c1b19', bx, p.leg + p.base - 0.08, D / 2 + 0.005); }
      else if (st === 'curved') box(s, sw - 0.04, 0.4, 0.2, shade(fab, 1.04), bx, seatY + p.ct + 0.2, -D / 2 + p.bt + 0.08, { ...F, r: 0.09 });
      else box(s, sw - 0.05, 0.4, 0.15, shade(fab, 1.04), bx, seatY + p.ct + 0.21, -D / 2 + p.bt + 0.06, { ...F, r: 0.04 }).rotation.x = -0.1;
    }
    if (st === 'modern' && iw > 1.2) box(s, Math.min(0.42, sw * 0.6), 0.36, 0.1, shade(fab, 0.78), cx - iw / 2 + sw * 0.5, seatY + p.ct + 0.2, -D / 2 + p.bt + 0.16, { ...F, r: 0.04 }).rotation.z = 0.15;
  }
  return s;
}
// chaise extension (the long seat of an L / U sofa): seat only, arm on the outside
function chaise(g, cw, len, st, fab, wood, side, x, z) {
  const s = grp(g, x, z);
  const leg = st === 'wooden' ? 0.3 : st === 'recliner' || st === 'curved' ? 0.04 : st === 'chesterfield' ? 0.1 : 0.12;
  const base = st === 'wooden' ? 0.05 : st === 'recliner' ? 0.36 : st === 'chesterfield' ? 0.3 : 0.26;
  const ct = st === 'cumbed' ? 0.2 : 0.14, aw = st === 'curved' ? 0.3 : st === 'recliner' ? 0.24 : st === 'wooden' ? 0.08 : st === 'diwan' ? 0 : 0.16;
  const F = { ...FAB, ...(st === 'curved' ? { r: 0.09 } : {}) };
  if (st === 'wooden') { box(s, cw, 0.06, len, wood, 0, leg, 0); legs(s, cw, len, leg, wood, 0.028, 0, 0.04); }
  else { if (st === 'recliner' || st === 'curved') box(s, cw - 0.08, leg + 0.02, len - 0.1, '#1c1b19', 0, leg / 2, 0); else legs(s, cw, len, leg, wood, 0.022, 0, 0.07); box(s, cw, base, len, st === 'diwan' ? wood : fab, 0, leg + base / 2, 0, st === 'diwan' ? undefined : F); }
  const seatY = leg + base;
  box(s, cw - aw - 0.02, ct, len - 0.03, shade(fab, 1.08), -side * aw / 2, seatY + ct / 2, 0, F);
  if (aw) box(s, aw, (st === 'wooden' ? 0.66 : st === 'chesterfield' ? 0.74 : st === 'cumbed' ? 0.52 : 0.62) - leg, len, st === 'wooden' ? wood : fab, side * (cw / 2 - aw / 2), leg + ((st === 'wooden' ? 0.66 : 0.62) - leg) / 2, 0, st === 'wooden' ? undefined : F);
  return s;
}
function buildSofa(g, o) {
  const st = o.style || 'modern', [W, Dt] = sofaSize(o), D = SOFA_DEPTH[st] || 0.92;
  if (o.variant === 'l' || o.variant === 'u') {
    const zMain = -Dt / 2 + D / 2, clen = Dt - D;
    if (o.variant === 'l') { sofaRun(g, W, D, st, o.color, o.wood, true, false, 0, zMain); if (clen > 0.2) chaise(g, D, clen, st, o.color, o.wood, 1, W / 2 - D / 2, -Dt / 2 + D + clen / 2); }
    else { sofaRun(g, W, D, st, o.color, o.wood, false, false, 0, zMain); if (clen > 0.2) for (const sd of [-1, 1]) chaise(g, D, clen, st, o.color, o.wood, sd, sd * (W / 2 - D / 2), -Dt / 2 + D + clen / 2); }
  } else sofaRun(g, W, D, st, o.color, o.wood, true, true);
  if (o.decor !== 'off') {
    const top = ({ modern: 0.6, chesterfield: 0.58, recliner: 0.6, wooden: 0.52, diwan: 0.52, cumbed: 0.53, curved: 0.5 })[st] || 0.58;
    const back = ({ modern: 0.43, chesterfield: 0.36, recliner: 0.48, wooden: 0.28, diwan: 0.3, cumbed: 0.36, curved: 0.5 })[st] || 0.4;
    const zb = (o.variant === 'l' || o.variant === 'u' ? -Dt / 2 : -D / 2) + back, [a1, a2] = accentsFor(o.color), arm = ({ chesterfield: 0.2, recliner: 0.24, curved: 0.3, wooden: 0.1, diwan: 0.22, cumbed: 0.1 })[st] ?? 0.16;
    const xl = -W / 2 + arm + 0.28, xr = W / 2 - arm - 0.28 - (o.variant === 'l' || o.variant === 'u' ? 0.1 : 0);
    pillow(g, 0.45, a1, xl, top + 0.2, zb, -0.3, 0.12); pillow(g, 0.38, a2, xl + 0.36, top + 0.17, zb + 0.03, -0.3, -0.1);
    pillow(g, 0.45, a1, xr, top + 0.2, zb, -0.3, -0.12);
  }
}

// ---- beds ----
function bedding(g, mw, ml, y, sheet, zc, n) {
  box(g, mw, 0.2, ml, '#f1eee8', 0, y + 0.1, zc, { r: 0.04 });
  for (let i = 0; i < n; i++) box(g, Math.min(0.62, mw / n - 0.1), 0.13, 0.36, '#f7f3ea', n === 1 ? 0 : (i ? 1 : -1) * mw / 4, y + 0.27, zc - ml / 2 + 0.28, { ...FAB, r: 0.05 });
  box(g, mw + 0.03, 0.05, ml * 0.58, sheet, 0, y + 0.215, zc + ml * 0.21, { ...FAB, r: 0.02 });
  for (const s of [-1, 1]) box(g, 0.02, 0.24, ml * 0.58, sheet, s * (mw / 2 + 0.01), y + 0.1, zc + ml * 0.21, FAB);
  box(g, mw + 0.03, 0.04, 0.4, shade(sheet, 0.85), 0, y + 0.25, zc + ml / 2 - 0.25, { ...FAB, r: 0.02 });
  if (g.userData.decor !== false) {
    const [a1, a2] = accentsFor(sheet); const k = n === 1 ? [0] : [-1, 1];
    for (const s of k) pillow(g, 0.4, a1, s * Math.min(0.3, mw / 4), y + 0.42, zc - ml / 2 + 0.5, -0.45, -s * 0.1);
    if (n > 1) pillow(g, 0.32, a2, 0, y + 0.38, zc - ml / 2 + 0.55, -0.45, 0.05);
    box(g, mw * 0.55, 0.03, 0.42, a2 === '#3a3a3a' ? '#d8c7ad' : a2, mw * 0.12, y + 0.255, zc + ml / 2 - 0.42, { ...FAB, r: 0.012 }).rotation.y = 0.12;
  }
}
function arched(w, h, t, rise) {
  const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - rise); sh.quadraticCurveTo(w / 4, h, 0, h); sh.quadraticCurveTo(-w / 4, h, -w / 2, h - rise); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }); geo.translate(0, 0, -t / 2); return geo;
}
function buildBed(g, o) {
  g.userData.decor = o.decor !== 'off';
  const st = o.style || 'panel', mw = num(o.w, BED_W[o.size] || 1.62) - 0.06, L = num(o.d, 2.1), wood = o.wood, head = o.head || '#8a8d90';
  const n = mw < 1.2 ? 1 : 2, fw = mw + 0.08, zc = 0.03, ml = L - 0.12;
  switch (st) {
    case 'upholstered': {
      box(g, fw, 0.34, L - 0.06, head, 0, 0.2, 0.03, FAB); legs(g, fw, L - 0.06, 0.05, '#2b2a28', 0.02, 0.03);
      box(g, fw + 0.1, 1.25, 0.12, head, 0, 0.62, -L / 2, { ...FAB, r: 0.04 });
      const k = Math.round((fw + 0.1) / 0.16); for (let i = 0; i < k; i++) box(g, (fw + 0.1) / k - 0.012, 0.85, 0.05, shade(head, 1.06), -(fw + 0.1) / 2 + (fw + 0.1) * (i + 0.5) / k, 0.82, -L / 2 + 0.075, { ...FAB, r: 0.02 });
      bedding(g, mw, ml, 0.37, o.sheet, zc, n); break;
    }
    case 'storage': {
      box(g, fw, 0.42, L - 0.04, wood, 0, 0.21, 0.02);
      for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) { box(g, 0.01, 0.3, (L - 0.3) / 2 - 0.04, shade(wood, 0.75), sx * (fw / 2 + 0.003), 0.22, -L / 2 + 0.25 + (L - 0.3) / 2 * (i + 0.5)); box(g, 0.02, 0.03, 0.18, '#c9ccce', sx * (fw / 2 + 0.012), 0.3, -L / 2 + 0.25 + (L - 0.3) / 2 * (i + 0.5), { metalness: 0.7, roughness: 0.3 }); }
      box(g, fw + 0.06, 1.0, 0.24, wood, 0, 0.5, -L / 2 - 0.08); box(g, fw - 0.1, 0.03, 0.2, shade(wood, 1.2), 0, 1.0, -L / 2 - 0.08);
      box(g, fw - 0.2, 0.42, 0.02, shade(wood, 1.15), 0, 0.72, -L / 2 + 0.045);
      bedding(g, mw, ml, 0.42, o.sheet, zc, n); break;
    }
    case 'poster': {
      box(g, fw, 0.3, L - 0.06, wood, 0, 0.25, 0.03); for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.045, 0.05, 2.15, wood, sx * (fw / 2 + 0.02), 1.075, 0.03 + sz * (L / 2 - 0.02), 16);
      for (const sz of [-1, 1]) box(g, fw + 0.12, 0.06, 0.06, wood, 0, 2.12, 0.03 + sz * (L / 2 - 0.02)); for (const sx of [-1, 1]) box(g, 0.06, 0.06, L, wood, sx * (fw / 2 + 0.02), 2.12, 0.03);
      box(g, fw, 0.9, 0.06, wood, 0, 0.75, -L / 2 + 0.03); box(g, fw - 0.2, 0.55, 0.02, shade(wood, 1.2), 0, 0.82, -L / 2 + 0.07);
      for (const sx of [-1, 1]) box(g, 0.03, 1.9, 0.5, new THREE.MeshStandardMaterial({ color: '#f5efe3', transparent: true, opacity: 0.55, roughness: 1, side: THREE.DoubleSide }), sx * (fw / 2 + 0.03), 1.13, -L / 2 + 0.3);
      bedding(g, mw, ml, 0.4, o.sheet, zc, n); break;
    }
    case 'platform': {
      const pw = fw + 0.42; box(g, pw, 0.16, L + 0.16, wood, 0, 0.1, 0.06); box(g, pw - 0.1, 0.02, L + 0.06, '#1c1b19', 0, 0.01, 0.06);
      box(g, pw + 0.5, 0.62, 0.06, wood, 0, 0.47, -L / 2 - 0.02); for (const sx of [-1, 1]) box(g, 0.42, 0.04, 0.36, wood, sx * (pw / 2 + 0.03), 0.5, -L / 2 + 0.2);
      bedding(g, mw, ml, 0.18, o.sheet, zc, n); break;
    }
    case 'carved': {
      box(g, fw, 0.3, L - 0.06, wood, 0, 0.3, 0.03); for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.05, 0.04, 0.3, shade(wood, 0.85), sx * (fw / 2 - 0.05), 0.15, 0.03 + sz * (L / 2 - 0.08), 12);
      const hb = new THREE.Mesh(arched(fw + 0.14, 1.35, 0.08, 0.3), mat(wood)); hb.position.set(0, 0.15, -L / 2); hb.castShadow = true; g.add(hb);
      const gold = { metalness: 0.65, roughness: 0.35 };
      const rose = cyl(g, 0.14, 0.14, 0.02, '#c9a24a', 0, 1.05, -L / 2 + 0.05, 24, gold); rose.rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) { const r2 = cyl(g, 0.08, 0.08, 0.02, shade(wood, 1.3), sx * fw * 0.3, 0.95, -L / 2 + 0.05, 20); r2.rotation.x = Math.PI / 2; }
      box(g, fw - 0.15, 0.05, 0.02, '#c9a24a', 0, 0.62, -L / 2 + 0.05, gold);
      for (const sx of [-1, 1]) { cyl(g, 0.04, 0.05, 0.75, wood, sx * (fw / 2 + 0.01), 0.37, L / 2 - 0.02, 12); ball(g, 0.06, wood, sx * (fw / 2 + 0.01), 0.8, L / 2 - 0.02); }
      box(g, fw, 0.32, 0.05, wood, 0, 0.45, L / 2 - 0.02);
      bedding(g, mw, ml, 0.45, o.sheet, zc, n); break;
    }
    case 'metal': {
      const m = '#2b2a28', mo = { metalness: 0.5, roughness: 0.45 };
      for (const sx of [-1, 1]) { cyl(g, 0.018, 0.018, 1.05, m, sx * fw / 2, 0.525, -L / 2, 10, mo); cyl(g, 0.018, 0.018, 0.6, m, sx * fw / 2, 0.3, L / 2, 10, mo); bar(g, 0.015, L, m, sx * fw / 2, 0.3, 0, 'z', 8, mo); }
      for (const [zz, hh] of [[-L / 2, 1.05], [L / 2, 0.6]]) { bar(g, 0.016, fw, m, 0, hh, zz, 'x', 8, mo); bar(g, 0.012, fw, m, 0, 0.42, zz, 'x', 8, mo); const k = Math.round(fw / 0.12); for (let i = 1; i < k; i++) cyl(g, 0.007, 0.007, hh - 0.42, m, -fw / 2 + i * fw / k, (hh + 0.42) / 2, zz, 6, mo); }
      bar(g, 0.015, fw, m, 0, 0.3, -L / 2 + 0.01, 'x', 8, mo);
      bedding(g, mw, ml, 0.32, o.sheet, zc, n); break;
    }
    case 'bunk': {
      const bw = Math.min(mw, 1.0), fwb = bw + 0.08;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.06, 1.75, 0.06, wood, sx * fwb / 2, 0.875, sz * (L / 2 - 0.03));
      for (const y of [0.28, 1.2]) { box(g, fwb, 0.12, L, wood, 0, y, 0); }
      for (const sz of [-1, 1]) for (const y of [0.65, 1.65]) box(g, fwb, 0.05, 0.03, wood, 0, y, sz * (L / 2 - 0.03));
      box(g, 0.03, 0.05, L * 0.6, wood, fwb / 2, 1.55, -L * 0.15); box(g, 0.03, 0.05, L * 0.6, wood, -fwb / 2, 1.55, 0);
      for (let i = 0; i < 4; i++) box(g, 0.035, 0.035, 0.36, wood, fwb / 2 + 0.03, 0.4 + i * 0.3, L / 2 - 0.3).rotation.y = Math.PI / 2;
      for (const sz of [-1, 1]) box(g, 0.04, 1.75, 0.04, wood, fwb / 2 + 0.03, 0.875, L / 2 - 0.3 + sz * 0.18);
      const m2 = grp(g, 0, 0, 0, 0.94); m2.userData.decor = g.userData.decor; bedding(g, bw, ml, 0.34, o.sheet, zc, 1); bedding(m2, bw, ml, 0.32, shade(o.sheet, 0.9), zc, 1); break;
    }
    default: {
      box(g, fw, 0.32, L - 0.05, wood, 0, 0.16, 0.025);
      box(g, fw + 0.06, 1.05, 0.08, wood, 0, 0.52, -L / 2);
      box(g, fw - 0.2, 0.5, 0.03, shade(wood, 1.25), 0, 0.75, -L / 2 + 0.05);
      bedding(g, mw, ml, 0.32, o.sheet, zc, n);
    }
  }
}

function plantShape(g, kind, s) {
  const pot = kind === 'bonsai' ? '#5d6b73' : '#b4683f';
  if (kind === 'bonsai') { box(g, 0.4 * s, 0.1 * s, 0.26 * s, pot, 0, 0.05 * s, 0); cyl(g, 0.03 * s, 0.05 * s, 0.28 * s, '#5b3a29', 0, 0.24 * s, 0, 8).rotation.z = 0.3; for (const [x, y] of [[-0.1, 0.42], [0.08, 0.38], [0, 0.5]]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1 * s, 1), mat('#4f7a3c', { flatShading: true })); m.scale.y = 0.55; m.position.set(x * s, y * s, 0); g.add(m); } return; }
  if (kind === 'money') { for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.012, 0.012, 0.9, '#2b2a28', sx * 0.15, 0.45, sz * 0.15, 6); box(g, 0.36, 0.02, 0.36, '#2b2a28', 0, 0.9, 0); cyl(g, 0.12, 0.1, 0.18, '#f2f0ec', 0, 1.0, 0); for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat('#6f9a4b')); l.scale.set(1, 0.35, 0.8); l.position.set(Math.cos(i * 0.7) * 0.18, 1.08 - i * 0.09, Math.sin(i * 0.7) * 0.18); g.add(l); } return; }
  cyl(g, 0.17 * s, 0.13 * s, 0.35 * s, pot, 0, 0.175 * s, 0);
  if (kind === 'snake') { for (let i = 0; i < 9; i++) { const lf = box(g, 0.05 * s, (0.6 + (i % 3) * 0.15) * s, 0.012, i % 2 ? '#3f6b3a' : '#5d8a43', Math.cos(i * 2.4) * 0.07 * s, (0.65 + (i % 3) * 0.07) * s, Math.sin(i * 2.4) * 0.07 * s); lf.rotation.set(Math.sin(i) * 0.15, i * 0.7, Math.cos(i) * 0.15); } return; }
  if (kind === 'fiddle') { cyl(g, 0.02 * s, 0.025 * s, 1.0 * s, '#6b4a33', 0, 0.85 * s, 0, 8); for (let i = 0; i < 14; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 10, 8), mat('#3e6b35')); l.scale.set(1, 0.18, 0.75); const a = i * 2.2, y = 0.75 + (i / 14) * 0.75; l.position.set(Math.cos(a) * 0.16 * s, y * s, Math.sin(a) * 0.16 * s); l.rotation.set(0.4, a, 0.3); g.add(l); } return; }
  // areca palm: arching fronds with paired leaflets
  for (let i = 0; i < 9; i++) {
    const fr = grp(g, 0, 0, i * 0.7, 0.32 * s), arm = new THREE.Group(); arm.rotation.x = 0.35 + (i % 3) * 0.17; fr.add(arm);
    box(arm, 0.012, 0.85 * s, 0.012, '#7a8a3c', 0, 0.42 * s, 0);
    for (let k = 0; k < 8; k++) for (const sd of [-1, 1]) { const l = box(arm, 0.24 * s * (1 - k / 11), 0.004, 0.035 * s, k % 2 ? '#5f8a4b' : '#6f9a52', sd * 0.11 * s * (1 - k / 11), (0.25 + k * 0.08) * s, 0); l.rotation.z = -sd * 0.45; }
  }
}

export function buildFurniture(type, o = {}, ctx = { H: 3 }) {
  o = itemOpts(type, o);
  const g = new THREE.Group(), H = ctx.H || 3;
  switch (type) {
    case 'sofa': buildSofa(g, o); break;
    case 'armchair': {
      const st = o.style || 'lounge', f = o.color, wd = o.wood;
      if (st === 'beanbag') { const m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), mat(f, FAB)); m.scale.set(1, 0.62, 1); m.position.y = 0.26; m.castShadow = true; g.add(m); const m2 = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 12), mat(shade(f, 1.08), FAB)); m2.scale.set(1.1, 0.8, 0.5); m2.position.set(0, 0.45, -0.22); g.add(m2); }
      else if (st === 'pouf') { cyl(g, 0.24, 0.24, 0.4, f, 0, 0.2, 0, 24, FAB); cyl(g, 0.25, 0.25, 0.02, shade(f, 0.8), 0, 0.4, 0, 24, FAB); }
      else if (st === 'accent') { box(g, 0.62, 0.05, 0.6, wd, 0, 0.38, 0); legs(g, 0.62, 0.6, 0.38, wd, 0.022, 0, 0.04); box(g, 0.56, 0.1, 0.56, f, 0, 0.45, 0.02, { ...FAB, r: 0.03 }); for (const s of [-1, 1]) { box(g, 0.05, 0.03, 0.62, wd, s * 0.32, 0.62, 0); cyl(g, 0.018, 0.018, 0.24, wd, s * 0.32, 0.5, 0.26, 8); } box(g, 0.6, 0.06, 0.04, wd, 0, 0.88, -0.29); box(g, 0.54, 0.4, 0.08, f, 0, 0.68, -0.25, { ...FAB, r: 0.03 }).rotation.x = -0.15; for (const s of [-1, 1]) box(g, 0.04, 0.55, 0.04, wd, s * 0.3, 0.62, -0.29); }
      else if (st === 'rocking') { for (const s of [-1, 1]) { const rk = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.018, 6, 24, 0.95), mat(wd)); rk.rotation.set(0, Math.PI / 2, -Math.PI / 2 - 0.475); rk.position.set(s * 0.28, 1.02, 0); g.add(rk); for (const z of [-0.2, 0.22]) cyl(g, 0.02, 0.02, 0.38, wd, s * 0.28, 0.22, z, 8); } box(g, 0.6, 0.05, 0.5, wd, 0, 0.42, 0); box(g, 0.55, 0.08, 0.45, f, 0, 0.48, 0.02, FAB); box(g, 0.56, 0.6, 0.04, wd, 0, 0.78, -0.27).rotation.x = -0.25; box(g, 0.5, 0.5, 0.06, f, 0, 0.78, -0.22, FAB).rotation.x = -0.25; for (const s of [-1, 1]) box(g, 0.05, 0.03, 0.5, wd, s * 0.3, 0.66, 0); }
      else {
        const rec = st === 'recliner', wing = st === 'wingback', w = rec ? 0.9 : 0.85, D = rec ? 0.95 : 0.85;
        if (rec) box(g, w - 0.1, 0.06, D - 0.1, '#1c1b19', 0, 0.03, 0); else legs(g, w, D, 0.14, wd, 0.022, 0, 0.08);
        box(g, w, 0.28, D, f, 0, (rec ? 0.06 : 0.14) + 0.14, 0, FAB);
        const sy = (rec ? 0.06 : 0.14) + 0.28; box(g, w - (rec ? 0.44 : 0.3), 0.13, D - 0.25, shade(f, 1.08), 0, sy + 0.065, 0.1, { ...FAB, r: 0.04 });
        box(g, w - (rec ? 0.44 : 0.3), wing ? 0.72 : rec ? 0.66 : 0.48, 0.18, f, 0, sy + (wing ? 0.36 : rec ? 0.33 : 0.24), -D / 2 + 0.09, { ...FAB, r: 0.04 });
        for (const s of [-1, 1]) { box(g, rec ? 0.22 : 0.15, rec ? 0.36 : 0.32, D, f, s * (w / 2 - (rec ? 0.11 : 0.075)), sy + (rec ? 0.1 : 0.08), 0, { ...FAB, r: rec ? 0.06 : 0.03 }); if (wing) box(g, 0.12, 0.42, 0.3, f, s * (w / 2 - 0.1), sy + 0.5, -D / 2 + 0.2, { ...FAB, r: 0.04 }); }
      }
      break;
    }
    case 'coffee_table': {
      const [w, d] = CATALOG.coffee_table.size(o), tc = topColor(o.top), wd = o.wood, sh = o.shape, tm = o.top === 'glass' ? glassM() : tc || wd, gloss = o.top === 'marble' ? { roughness: 0.15 } : undefined;
      if (sh === 'round' || sh === 'oval') { const t = cyl(g, w / 2, w / 2, 0.04, tm, 0, 0.42, 0, 40, gloss); if (sh === 'oval') t.scale.z = d / w; cyl(g, 0.05, 0.16, 0.4, shade(wd, 0.8), 0, 0.2, 0, 20); if (o.top === 'glass') cyl(g, w / 2 - 0.08, w / 2 - 0.08, 0.02, wd, 0, 0.12, 0, 32).scale.z = sh === 'oval' ? d / w : 1; }
      else if (sh === 'nesting') { cyl(g, w * 0.32, w * 0.32, 0.035, tm, -w * 0.15, 0.42, -d * 0.1, 32, gloss); for (let i = 0; i < 3; i++) cyl(g, 0.012, 0.012, 0.4, '#2b2a28', -w * 0.15 + Math.cos(i * 2.1) * w * 0.26, 0.2, -d * 0.1 + Math.sin(i * 2.1) * w * 0.26, 6); cyl(g, w * 0.24, w * 0.24, 0.035, wd, w * 0.22, 0.32, d * 0.15, 32); for (let i = 0; i < 3; i++) cyl(g, 0.012, 0.012, 0.3, '#2b2a28', w * 0.22 + Math.cos(i * 2.1 + 1) * w * 0.19, 0.15, d * 0.15 + Math.sin(i * 2.1 + 1) * w * 0.19, 6); }
      else if (sh === 'trunk') { box(g, w, 0.4, d, wd, 0, 0.2, 0); box(g, w + 0.02, 0.04, d + 0.02, tc || shade(wd, 0.85), 0, 0.42, 0, gloss); for (const s of [-1, 1]) box(g, 0.03, 0.4, d + 0.01, '#3a3a3a', s * w * 0.3, 0.2, 0, { metalness: 0.6, roughness: 0.4 }); }
      else { box(g, w, 0.045, d, tm, 0, 0.42, 0, gloss); legs(g, w, d, 0.4, shade(wd, 0.8), 0.025); if (o.top === 'glass') box(g, w - 0.1, 0.02, d - 0.1, wd, 0, 0.14, 0); }
      if (o.decor !== 'off') { const y = sh === 'trunk' ? 0.44 : 0.442, cx = sh === 'nesting' ? -w * 0.15 : 0, cz = sh === 'nesting' ? -d * 0.1 : 0, sp = sh === 'nesting' ? w * 0.18 : w * 0.24; vase(g, cx + sp, y, cz - 0.02, '#e9e1d3', 0.2); bookStack(g, cx - sp * 0.8, y, cz + 0.03, 3); if (sh !== 'nesting') bowl(g, cx - sp * 0.1, y, cz + d * 0.15, '#2b2a28'); }
      break;
    }
    case 'side_table': {
      const wd = o.wood, st = o.style;
      if (st === 'square') { box(g, 0.45, 0.04, 0.45, wd, 0, 0.55, 0); legs(g, 0.45, 0.45, 0.53, shade(wd, 0.8), 0.018, 0, 0.04); box(g, 0.39, 0.02, 0.39, wd, 0, 0.2, 0); }
      else if (st === 'ctable') { box(g, 0.45, 0.03, 0.35, wd, 0, 0.6, 0); box(g, 0.45, 0.03, 0.4, '#2b2a28', 0, 0.015, 0.02); box(g, 0.03, 0.6, 0.03, '#2b2a28', 0, 0.3, -0.16, { metalness: 0.5 }); }
      else if (st === 'stool') { cyl(g, 0.2, 0.2, 0.05, wd, 0, 0.45, 0, 24); for (let i = 0; i < 3; i++) { const l = cyl(g, 0.02, 0.025, 0.46, shade(wd, 0.8), Math.cos(i * 2.1) * 0.14, 0.22, Math.sin(i * 2.1) * 0.14, 8); l.rotation.set(Math.sin(i * 2.1) * 0.15, 0, -Math.cos(i * 2.1) * 0.15); } }
      else { cyl(g, 0.22, 0.22, 0.04, wd, 0, 0.55, 0, 24); cyl(g, 0.03, 0.03, 0.53, shade(wd, 0.7), 0, 0.27, 0); cyl(g, 0.16, 0.16, 0.02, shade(wd, 0.7), 0, 0.01, 0); }
      break;
    }
    case 'console': {
      const w = num(o.w, 1.2), wd = o.wood;
      if (o.style === 'floating') { box(g, w, 0.18, 0.32, wd, 0, 0.8, 0); box(g, w - 0.04, 0.01, 0.01, shade(wd, 0.7), 0, 0.8, 0.16); }
      else if (o.style === 'drawers') { box(g, w, 0.75, 0.38, wd, 0, 0.42, 0); legs(g, w, 0.38, 0.05, '#2b2a28', 0.015); const n = Math.max(2, Math.round(w / 0.45)); for (let i = 1; i < n; i++) box(g, 0.01, 0.7, 0.01, shade(wd, 0.7), -w / 2 + i * w / n, 0.42, 0.19); for (let i = 0; i < n; i++) box(g, 0.1, 0.015, 0.02, '#b08d57', -w / 2 + (i + 0.5) * w / n, 0.62, 0.2, { metalness: 0.7 }); }
      else { box(g, w, 0.04, 0.38, wd, 0, 0.78, 0); legs(g, w, 0.38, 0.76, '#2b2a28', 0.012, 0, 0.04); box(g, w - 0.08, 0.025, 0.32, wd, 0, 0.25, 0); }
      if (o.decor !== 'off') { const y = o.style === 'floating' ? 0.89 : o.style === 'drawers' ? 0.795 : 0.8; vase(g, -w * 0.3, y, -0.03, '#2b2a28', 0.26); bookStack(g, w * 0.25, y, 0, 2); bowl(g, w * 0.05, y, 0.02, '#c9a24a'); }
      break;
    }
    case 'tv_unit': {
      const inch = +o.size || 55, tw = inch * 0.0254 * 0.872, th = inch * 0.0254 * 0.49, [W] = CATALOG.tv_unit.size(o), wd = o.wood, mt = o.mount || 'unit';
      let y = 1.3;
      if (mt === 'unit') { box(g, W, 0.45, 0.42, wd, 0, 0.225 + 0.08, 0); legs(g, W, 0.42, 0.08, '#2b2a28', 0.015); const n = Math.max(2, Math.round(W / 0.6)); for (let i = 1; i < n; i++) box(g, 0.01, 0.4, 0.01, shade(wd, 0.7), -W / 2 + i * W / n, 0.31, 0.21); y = 0.53 + th / 2 + 0.12; box(g, 0.3, 0.06, 0.2, '#24221f', 0, 0.56, -0.08); }
      else if (mt === 'floating') { box(g, W, 0.3, 0.38, wd, 0, 0.45, 0); box(g, W - 0.04, 0.01, 0.01, shade(wd, 0.6), 0, 0.45, 0.19); box(g, W * 0.6, 0.04, 0.03, '#ffe3b0', 0, 0.3, 0.1, { emissive: '#ffcf8a', emissiveIntensity: 0.6 }); y = 0.6 + th / 2 + 0.25; }
      else if (mt === 'wallunit') {
        box(g, W, 0.42, 0.42, wd, 0, 0.29, 0); box(g, W, 0.08, 0.42, '#1c1b19', 0, 0.04, 0);
        const side = (W - tw - 0.3) / 2;
        for (const s of [-1, 1]) { const cx = s * (W / 2 - side / 2); box(g, side, 1.8, 0.35, wd, cx, 1.4, -0.03); for (let k = 0; k < 4; k++) box(g, side - 0.04, 0.025, 0.3, shade(wd, 0.85), cx, 0.62 + k * 0.42, 0.02); for (let k = 0; k < 3; k++) box(g, 0.12 + (k % 2) * 0.08, 0.18, 0.15, ['#d8c7ad', '#2f4a6b', '#c99a2e'][k], cx + (k - 1) * side * 0.25, 0.73 + k * 0.42, 0.03); }
        box(g, W, 0.06, 0.38, wd, 0, 2.32, -0.02); box(g, tw + 0.3, 1.8, 0.04, shade(wd, 0.75), 0, 1.4, -0.19); y = 1.25;
      } else if (mt === 'panel') {
        const k = Math.round(W / 0.05); for (let i = 0; i < k; i++) box(g, W / k - 0.006, 2.4, 0.03, shade(wd, i % 2 ? 0.92 : 1.05), -W / 2 + (i + 0.5) * W / k, 1.2, -0.05);
        box(g, W * 0.7, 0.05, 0.3, wd, 0, 0.45, 0.08); y = 1.3;
      }
      if (o.decor !== 'off' && mt !== 'wall' && mt !== 'wallunit') { const yt = mt === 'unit' ? 0.53 : mt === 'floating' ? 0.6 : 0.475, ex = Math.max(tw / 2 + 0.15, W / 2 - 0.3); if (ex < W / 2 - 0.05) { vase(g, ex, yt, 0, '#e9e1d3', 0.2, mt !== 'panel'); bookStack(g, -ex, yt, 0, 2); } }
      box(g, tw, th, 0.05, '#1a1a1a', 0, y, mt === 'unit' ? -0.15 : -0.02, { roughness: 0.25 });
      box(g, tw - 0.03, th - 0.03, 0.005, '#0d1a24', 0, y, mt === 'unit' ? -0.122 : 0.008, { roughness: 0.1, metalness: 0.3 });
      break;
    }
    case 'bookshelf': {
      const w = num(o.width, 0.9), h = num(o.height, 1.9), wd = o.wood, st = o.style || 'open';
      const bc = ['#7c4f63', '#2f4a6b', '#c99a2e', '#a65a3f', '#2f6b55', '#d8c7ad'];
      const books = (x0, x1, y, k0) => { let x = x0, k = k0; while (x < x1 - 0.04) { const bw = 0.03 + ((k * 7) % 5) * 0.008, bh = 0.2 + ((k * 3) % 4) * 0.025; box(g, bw, bh, 0.2, bc[k % 6], x + bw / 2, y + bh / 2, 0.02); x += bw + 0.005; k++; if (k % 9 === 0) x += 0.08; } };
      if (st === 'ladder') { for (const s of [-1, 1]) { const r = box(g, 0.04, h, 0.04, wd, s * (w / 2 - 0.02), h / 2, 0); r.rotation.x = -0.12; } const n = Math.max(3, Math.round(h / 0.38)); for (let i = 0; i < n; i++) { const dd = 0.4 - i * (0.24 / n); box(g, w - 0.04, 0.025, dd, wd, 0, 0.05 + i * h / n, 0.06 - i * 0.04); books(-w / 2 + 0.06, w / 2 - 0.06, 0.065 + i * h / n, i * 3); } break; }
      box(g, w, h, 0.03, wd, 0, h / 2, -0.16); for (const s of [-1, 1]) box(g, 0.03, h, 0.35, wd, s * (w / 2 - 0.015), h / 2, 0);
      const n = Math.max(2, Math.round(h / 0.38)), step = h / n;
      for (let i = 0; i <= n; i++) box(g, w - 0.04, 0.025, 0.33, wd, 0, Math.min(h - 0.013, 0.013 + i * step), 0);
      if (st === 'cube') { const c = Math.max(2, Math.round(w / 0.38)); for (let i = 1; i < c; i++) box(g, 0.025, h, 0.33, wd, -w / 2 + i * w / c, h / 2, 0); for (let r = 0; r < n; r++) for (let i = 0; i < c; i++) if ((r + i) % 3 === 0) box(g, w / c - 0.08, step - 0.08, 0.28, ['#d8c7ad', '#c4572e', '#2f4a6b'][(r + i) % 3], -w / 2 + (i + 0.5) * w / c, r * step + step / 2, 0.02, FAB); else if ((r + i) % 3 === 1) books(-w / 2 + i * w / c + 0.04, -w / 2 + (i + 1) * w / c - 0.02, r * step + 0.026, r + i); }
      else { const start = st === 'doors' ? Math.min(2, n - 1) : 0; for (let r = start; r < n; r++) books(-w / 2 + 0.05, w / 2 - 0.05, r * step + 0.026, r * 4); if (st === 'doors') { const dh = start * step; for (const s of [-1, 1]) box(g, w / 2 - 0.02, dh - 0.02, 0.02, shade(wd, 1.08), s * w / 4, dh / 2, 0.17); for (const s of [-1, 1]) box(g, 0.02, 0.12, 0.02, '#b08d57', s * 0.04, dh - 0.12, 0.185, { metalness: 0.7 }); } }
      break;
    }
    case 'crockery': {
      const w = num(o.w, 1.2), wd = o.wood, st = o.style || 'glass';
      if (st === 'sideboard') { box(g, w, 0.7, 0.45, wd, 0, 0.42, 0); legs(g, w, 0.45, 0.08, '#2b2a28', 0.015); const n = Math.max(2, Math.round(w / 0.5)); for (let i = 1; i < n; i++) box(g, 0.01, 0.66, 0.01, shade(wd, 0.7), -w / 2 + i * w / n, 0.42, 0.225); for (let i = 0; i < 3; i++) cyl(g, 0.06, 0.05, 0.22, ['#2f4a6b', '#d8c7ad', '#c4572e'][i], -w * 0.3 + i * 0.18, 0.88, 0, 16); break; }
      box(g, w, 0.85, 0.45, wd, 0, 0.425, 0); box(g, w - 0.02, 0.01, 0.01, shade(wd, 0.7), 0, 0.6, 0.225);
      const n = Math.max(2, Math.round(w / 0.5)); for (let i = 1; i < n; i++) box(g, 0.01, 0.55, 0.01, shade(wd, 0.7), -w / 2 + i * w / n, 0.3, 0.225);
      box(g, w, 1.2, 0.03, wd, 0, 1.47, -0.205); for (const sx of [-1, 1]) box(g, 0.03, 1.2, 0.38, wd, sx * (w / 2 - 0.015), 1.47, -0.035); box(g, w - 0.06, 1.12, 0.01, '#f4efe6', 0, 1.47, -0.185, { emissive: '#fff1d6', emissiveIntensity: 0.25 });
      for (let k = 0; k < 3; k++) { box(g, w - 0.08, 0.02, 0.3, shade(wd, 0.9), 0, 1.1 + k * 0.36, -0.03); for (let i = 0; i < Math.floor(w / 0.12); i++) { if (st === 'bar') cyl(g, 0.035, 0.035, 0.26, ['#3a5a3a', '#7a2f2f', '#c9a24a'][(i + k) % 3], -w / 2 + 0.1 + i * 0.12, 1.24 + k * 0.36, -0.03, 10); else { const p = cyl(g, 0.07, 0.07, 0.01, '#f7f5f0', -w / 2 + 0.1 + i * 0.12, 1.2 + k * 0.36, -0.12, 20); p.rotation.x = Math.PI / 2 - 0.2; } } }
      box(g, w + 0.02, 0.03, 0.4, wd, 0, 2.08, -0.03); const gl = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 1.14, 0.008), glassM()); gl.position.set(0, 1.47, 0.155); g.add(gl);
      break;
    }
    case 'rug': {
      const [w, d] = CATALOG.rug.size(o);
      const geo = o.shape === 'round' ? new THREE.CylinderGeometry(w / 2, w / 2, 0.014, 48) : new THREE.BoxGeometry(w, 0.014, d);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: rugTexture(o.pattern || 'abstract', o.color), roughness: 1 }));
      m.position.y = 0.007; m.receiveShadow = true; g.add(m); break;
    }
    case 'plant': plantShape(g, o.kind || 'areca', o.size === 's' ? 0.6 : 1); break;
    case 'floor_lamp': {
      const c = o.color, st = o.style || 'drum', shadeM = { emissive: '#ffd9a0', emissiveIntensity: 0.25 };
      if (st === 'arc') { box(g, 0.32, 0.06, 0.32, '#e8e4dc', -0.45, 0.03, 0, { roughness: 0.2 }); const arc = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.012, 8, 32, Math.PI * 0.62), mat(c, { metalness: 0.6, roughness: 0.3 })); arc.position.set(0.15, 1.15, 0); arc.rotation.z = 0.12; g.add(arc); cyl(g, 0.012, 0.012, 1.2, c, -0.45, 0.6, 0, 8); const sh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(c, { metalness: 0.5, roughness: 0.35, side: THREE.DoubleSide })); sh.position.set(0.55, 1.55, 0); g.add(sh); }
      else if (st === 'tripod') { for (let i = 0; i < 3; i++) { const l = cyl(g, 0.014, 0.014, 1.4, c, Math.cos(i * 2.1) * 0.14, 0.7, Math.sin(i * 2.1) * 0.14, 8); l.rotation.set(Math.sin(i * 2.1) * 0.2, 0, -Math.cos(i * 2.1) * 0.2); } cyl(g, 0.2, 0.24, 0.32, '#f1e4c8', 0, 1.48, 0, 24, shadeM); }
      else { cyl(g, 0.15, 0.15, 0.03, c, 0, 0.015, 0); cyl(g, 0.015, 0.015, 1.5, c, 0, 0.77, 0); cyl(g, 0.2, 0.2, 0.3, '#f1e4c8', 0, 1.6, 0, 28, shadeM); }
      break;
    }
    case 'wall_art': {
      const w = num(o.w, 1.0), st = o.style || 'canvas', c = o.color, y = 1.5;
      if (st === 'mirror') { const fr = cyl(g, w / 2, w / 2, 0.03, '#b08d57', 0, y, -0.02, 48, { metalness: 0.7, roughness: 0.3 }); fr.rotation.x = Math.PI / 2; const mm = cyl(g, w / 2 - 0.04, w / 2 - 0.04, 0.01, '#cfdde6', 0, y, 0.0, 48, MIRROR); mm.rotation.x = Math.PI / 2; }
      else if (st === 'triptych') { const pw = w / 3 - 0.05; for (let i = 0; i < 3; i++) { box(g, pw, pw * 1.3, 0.03, '#2b2a28', -w / 3 + i * w / 3, y, -0.02); const m = new THREE.Mesh(new THREE.PlaneGeometry(pw - 0.05, pw * 1.3 - 0.05), new THREE.MeshStandardMaterial({ map: artTexture(c, i), roughness: 0.9 })); m.position.set(-w / 3 + i * w / 3, y, -0.004); g.add(m); } }
      else if (st === 'gallery') { const fr = [[0, 0, 0.35, 0.45], [-0.32, 0.12, 0.24, 0.3], [0.32, 0.1, 0.24, 0.24], [-0.3, -0.22, 0.26, 0.2], [0.3, -0.2, 0.22, 0.28]]; const sc = w / 1.0; fr.forEach(([x, yy, fw, fh], i) => { box(g, fw * sc, fh * sc, 0.025, i % 2 ? '#2b2a28' : '#b08d57', x * sc, y + yy * sc, -0.02); const m = new THREE.Mesh(new THREE.PlaneGeometry(fw * sc - 0.04, fh * sc - 0.04), new THREE.MeshStandardMaterial({ map: artTexture(c, i + 3), roughness: 0.9 })); m.position.set(x * sc, y + yy * sc, -0.006); g.add(m); }); }
      else { box(g, w, w * 0.66, 0.04, '#f4f1ea', 0, y, -0.02); const m = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, w * 0.66 - 0.02), new THREE.MeshStandardMaterial({ map: artTexture(c, 0), roughness: 0.9 })); m.position.set(0, y, 0.001); g.add(m); }
      break;
    }
    case 'jhula': {
      const wd = o.wood, st = o.style || 'plank';
      if (st === 'egg') { for (let i = 0; i < 3; i++) { const l = cyl(g, 0.02, 0.02, 2.0, '#2b2a28', Math.cos(i * 2.1) * 0.42, 1.0, Math.sin(i * 2.1) * 0.42, 8); l.rotation.set(Math.sin(i * 2.1) * 0.21, 0, -Math.cos(i * 2.1) * 0.21); } cyl(g, 0.01, 0.01, 0.5, '#2b2a28', 0, 1.75, 0, 6); const egg = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 16, Math.PI * 0.25, Math.PI * 1.5), mat(wd, { side: THREE.DoubleSide, roughness: 0.9 })); egg.scale.set(1, 1.25, 1); egg.position.y = 1.0; egg.rotation.y = Math.PI * 0.75 + Math.PI; g.add(egg); cyl(g, 0.35, 0.35, 0.12, o.color, 0, 0.72, 0.03, 24, FAB); break; }
      for (const s of [-1, 1]) { box(g, 0.08, 2.1, 0.08, wd, s * 0.8, 1.05, -0.4); box(g, 0.08, 2.1, 0.08, wd, s * 0.8, 1.05, 0.4); box(g, 0.08, 0.08, 0.9, wd, s * 0.8, 2.1, 0); }
      box(g, 1.68, 0.08, 0.08, wd, 0, 2.14, 0);
      if (st === 'bench') { box(g, 1.2, 0.06, 0.55, wd, 0, 0.5, 0); box(g, 1.1, 0.08, 0.5, o.color, 0, 0.57, 0.01, FAB); const hb = new THREE.Mesh(arched(1.2, 0.55, 0.05, 0.12), mat(wd)); hb.position.set(0, 0.52, -0.26); g.add(hb); for (const s of [-1, 1]) box(g, 0.05, 0.25, 0.55, wd, s * 0.6, 0.65, 0); }
      else { box(g, 1.2, 0.06, 0.55, wd, 0, 0.5, 0); box(g, 1.1, 0.08, 0.5, o.color, 0, 0.57, 0.01, FAB); box(g, 1.2, 0.4, 0.05, wd, 0, 0.75, -0.25); }
      for (const s of [-1, 1]) cyl(g, 0.01, 0.01, 1.6, '#b08d57', s * 0.55, 1.33, 0);
      break;
    }
    case 'fan': {
      const y = H - 0.4, c = o.color, st = o.style || 'classic', R = num(o.sweep, 1.2) / 2;
      cyl(g, 0.015, 0.015, 0.35, c, 0, y + 0.18, 0); cyl(g, 0.1, 0.1, 0.1, c, 0, y, 0);
      if (st === 'light') cyl(g, 0.12, 0.09, 0.08, '#fff7e6', 0, y - 0.08, 0, 24, { emissive: '#fff0d0', emissiveIntensity: 0.5 });
      const rot = new THREE.Group(); rot.position.y = y; rot.userData.spin = true; g.add(rot);
      const nb = st === 'four' || st === 'light' ? 4 : st === 'wood' ? 5 : 3, bc = st === 'wood' ? '#8a5a3c' : c;
      for (let i = 0; i < nb; i++) { const b = new THREE.Group(); b.rotation.y = i * Math.PI * 2 / nb; rot.add(b); box(b, R - 0.1, 0.01, st === 'wood' ? 0.14 : 0.12, bc, R / 2 + 0.05, 0, 0); }
      break;
    }
    case 'ac': {
      const k = o.kind || 'split';
      if (k === 'window') { box(g, 0.66, 0.42, 0.25, '#f1f1ef', 0, 1.6, 0.02, { roughness: 0.4 }); for (let i = 0; i < 8; i++) box(g, 0.5, 0.01, 0.01, '#c9ccce', 0, 1.47 + i * 0.03, 0.15); }
      else if (k === 'tower') { box(g, 0.4, 1.75, 0.36, '#f4f4f2', 0, 0.875, 0, { roughness: 0.35, r: 0.05 }); box(g, 0.24, 0.9, 0.01, '#c9ccce', 0, 1.15, 0.18); }
      else if (k === 'cassette') { box(g, 0.84, 0.05, 0.84, '#f4f4f2', 0, H - 0.03, 0); for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const s = grp(g, 0, 0, r, H - 0.06); box(s, 0.5, 0.005, 0.05, '#9aa0a5', 0, 0, 0.32); } }
      else { box(g, 0.95, 0.3, 0.22, '#f4f4f2', 0, 2.4, -0.02, { roughness: 0.4, r: 0.04 }); box(g, 0.85, 0.03, 0.02, '#c9ccce', 0, 2.29, 0.09); }
      break;
    }
    case 'bed': buildBed(g, o); break;
    case 'nightstand': {
      const wd = o.wood, st = o.style || 'drawers';
      if (st === 'floating') { box(g, 0.45, 0.16, 0.35, wd, 0, 0.55, -0.02); box(g, 0.4, 0.01, 0.01, shade(wd, 0.7), 0, 0.55, 0.155); }
      else { box(g, 0.48, 0.5, 0.4, wd, 0, 0.32, 0); legs(g, 0.48, 0.4, 0.07, '#2b2a28', 0.012); if (st === 'open') { box(g, 0.42, 0.18, 0.02, '#1c1b19', 0, 0.22, 0.19); box(g, 0.44, 0.01, 0.01, shade(wd, 0.7), 0, 0.33, 0.2); box(g, 0.1, 0.015, 0.02, '#b08d57', 0, 0.45, 0.205, { metalness: 0.7 }); } else { box(g, 0.44, 0.01, 0.01, shade(wd, 0.7), 0, 0.32, 0.2); for (const y of [0.2, 0.44]) box(g, 0.1, 0.015, 0.02, '#b08d57', 0, y, 0.205, { metalness: 0.7 }); } }
      cyl(g, 0.06, 0.08, 0.14, '#efe3cf', 0.1, st === 'floating' ? 0.7 : 0.64, -0.05, 16); cyl(g, 0.1, 0.13, 0.16, '#f6eedb', 0.1, st === 'floating' ? 0.85 : 0.79, -0.05, 20, { emissive: '#ffe2b0', emissiveIntensity: 0.3 });
      break;
    }
    case 'wardrobe': {
      const w = num(o.width, 1.8), k = o.kind || 'hinged', h = o.height === 'loft' ? Math.max(2.4, H - 0.02) : num(o.height, 2.1), wd = o.wood, mh = o.height === 'loft' ? 2.1 : h;
      if (k === 'open') { for (const s of [-1, 1]) box(g, 0.04, h, 0.6, wd, s * (w / 2 - 0.02), h / 2, 0); box(g, w, h, 0.02, shade(wd, 0.85), 0, h / 2, -0.29); box(g, w, 0.03, 0.6, wd, 0, h - 0.015, 0); box(g, w - 0.08, 0.03, 0.55, wd, 0, 0.45, 0); bar(g, 0.012, w - 0.1, '#c9ccce', 0, 1.75, 0, 'x', 8, { metalness: 0.8 }); const cc = ['#2f4a6b', '#f1eee8', '#a65a3f', '#8a8d90', '#c99a2e', '#2b2a28']; for (let i = 0; i < Math.floor((w - 0.2) / 0.09); i++) box(g, 0.04, 0.75 + (i % 3) * 0.12, 0.42, cc[i % 6], -w / 2 + 0.15 + i * 0.09, 1.75 - (0.75 + (i % 3) * 0.12) / 2 - 0.03, 0, FAB); break; }
      if (k === 'glass') { box(g, w, h, 0.02, wd, 0, h / 2, -0.29); for (const sx of [-1, 1]) box(g, 0.03, h, 0.6, wd, sx * (w / 2 - 0.015), h / 2, 0); box(g, w, 0.03, 0.6, wd, 0, h - 0.015, 0); box(g, w, 0.1, 0.6, wd, 0, 0.05, 0); if (o.height === 'loft') box(g, w, h - mh, 0.6, wd, 0, (h + mh) / 2, 0); box(g, w - 0.06, 0.03, 0.55, '#fff3dc', 0, mh - 0.06, 0, { emissive: '#ffe6bb', emissiveIntensity: 0.8 }); }
      else box(g, w, h, 0.6, wd, 0, h / 2, 0);
      if (o.height === 'loft') box(g, w - 0.02, 0.012, 0.01, shade(wd, 0.6), 0, mh, 0.305);
      if (k === 'sliding' || k === 'mirror') { box(g, w / 2 + 0.03, mh - 0.1, 0.02, shade(wd, 0.92), -w / 4 + 0.02, mh / 2, 0.31); const d2 = box(g, w / 2 + 0.03, mh - 0.1, 0.02, k === 'mirror' ? '#cfdde6' : shade(wd, 1.06), w / 4 - 0.02, mh / 2, 0.33, k === 'mirror' ? MIRROR : undefined); if (k === 'mirror') box(g, w / 2 + 0.05, mh - 0.06, 0.015, wd, w / 4 - 0.02, mh / 2, 0.322); }
      else if (k === 'glass') { const n = Math.max(2, Math.round(w / 0.5)); for (let i = 0; i <= n; i++) box(g, 0.025, mh - 0.04, 0.03, '#2b2a28', -w / 2 + i * w / n, mh / 2, 0.31, { metalness: 0.5 }); for (let i = 0; i < n * 3; i++) box(g, 0.05, 0.8, 0.3, ['#2f4a6b', '#f1eee8', '#a65a3f'][i % 3], -w / 2 + 0.1 + i * (w - 0.2) / (n * 3), 1.4, 0.05, FAB); const gl = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, mh - 0.06, 0.006), glassM()); gl.position.set(0, mh / 2, 0.31); g.add(gl); }
      else { const n = Math.max(2, Math.round(w / 0.5)); for (let i = 1; i < n; i++) box(g, 0.012, mh - 0.1, 0.01, shade(wd, 0.7), -w / 2 + i * w / n, mh / 2, 0.3); for (let i = 0; i < n; i++) box(g, 0.02, 0.28, 0.03, '#c9ccce', -w / 2 + (i + (i % 2 ? 0.15 : 0.85)) * w / n, 1.1, 0.315, { metalness: 0.7, roughness: 0.3 }); }
      break;
    }
    case 'study_desk': {
      const w = num(o.w, 1.2), wd = o.wood, st = o.style || 'drawers';
      if (st === 'wall') { box(g, w, 0.04, 0.5, wd, 0, 0.75, -0.2); for (const s of [-1, 1]) box(g, 0.03, 0.2, 0.4, wd, s * (w / 2 - 0.05), 0.65, -0.24); box(g, w, 0.025, 0.25, wd, 0, 1.35, -0.33); }
      else { box(g, w, 0.04, 0.6, wd, 0, 0.74, -0.15); for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.02, 0.02, 0.72, '#24221f', sx * (w / 2 - 0.06), 0.36, -0.15 + sz * 0.24); if (st !== 'simple') { box(g, 0.4, 0.62, 0.55, shade(wd, 0.9), w / 2 - 0.25, 0.32, -0.15); for (let i = 0; i < 3; i++) box(g, 0.1, 0.015, 0.02, '#b08d57', w / 2 - 0.25, 0.15 + i * 0.2, 0.13, { metalness: 0.7 }); } if (st === 'lshape') { box(g, 0.6, 0.04, 0.8, wd, -w / 2 + 0.3, 0.74, 0.55); for (const sz of [0.25, 0.9]) cyl(g, 0.02, 0.02, 0.72, '#24221f', -w / 2 + 0.06, 0.36, sz); } }
      box(g, 0.35, 0.22, 0.02, '#1a1a1a', -0.1, 0.92, -0.32); box(g, 0.06, 0.1, 0.06, '#2b2a28', -0.1, 0.8, -0.32);
      chair(g, -0.1, 0.3, Math.PI, '#3a3a3a', 'cushion', '#3a3a3a');
      break;
    }
    case 'dresser': {
      const w = num(o.w, 1.0), wd = o.wood, st = o.style || 'classic';
      if (st === 'wall') { box(g, w, 0.12, 0.3, wd, 0, 0.85, -0.07); box(g, w * 0.7, 1.0, 0.03, wd, 0, 1.5, -0.2); box(g, w * 0.7 - 0.06, 0.94, 0.01, '#cfdde6', 0, 1.5, -0.183, MIRROR); }
      else if (st === 'round') { box(g, w, 0.04, 0.4, wd, 0, 0.78, 0); legs(g, w, 0.4, 0.76, '#2b2a28', 0.012, 0, 0.04); const fr = cyl(g, 0.38, 0.38, 0.03, '#b08d57', 0, 1.45, -0.18, 40, { metalness: 0.7, roughness: 0.3 }); fr.rotation.x = Math.PI / 2; const mm = cyl(g, 0.35, 0.35, 0.01, '#cfdde6', 0, 1.45, -0.16, 40, MIRROR); mm.rotation.x = Math.PI / 2; }
      else { box(g, w, 0.75, 0.45, wd, 0, 0.375, 0); box(g, w * 0.6, 0.9, 0.03, wd, 0, 1.2, -0.2); box(g, w * 0.6 - 0.08, 0.82, 0.01, '#cfdde6', 0, 1.2, -0.18, MIRROR); for (let i = 0; i < 3; i++) box(g, w - 0.04, 0.01, 0.01, shade(wd, 0.7), 0, 0.2 + i * 0.2, 0.226); }
      break;
    }
    case 'kitchen': {
      const L = num(o.len, 2.4), L2 = num(o.len2, 1.8), cab = o.cab, top = topColor(o.top) || '#2a2827', up = o.upper || 'full', chim = o.chimney || 'box', sh = o.shape || 'straight';
      const [, KD] = kitchenSize(o);
      const run = (len, x, z, rot, hob, sink, upper) => {
        const k = grp(g, x, z, rot);
        box(k, len, 0.84, 0.6, cab, 0, 0.44, 0); box(k, len, 0.1, 0.55, '#24221f', 0, 0.05, -0.02);
        box(k, len + 0.02, 0.04, 0.62, top, 0, 0.88, 0, { roughness: 0.3 });
        const n = Math.max(1, Math.round(len / 0.6)); for (let i = 1; i < n; i++) box(k, 0.01, 0.74, 0.01, shade(cab, 0.7), -len / 2 + i * len / n, 0.47, 0.3);
        for (let i = 0; i < n; i++) box(k, Math.min(0.25, len / n - 0.15), 0.015, 0.02, '#c9ccce', -len / 2 + (i + 0.5) * len / n, 0.82, 0.31, { metalness: 0.7 });
        if (upper) { box(k, len, 0.5, 0.01, '#efe9de', 0, 1.15, -0.295, { roughness: 0.3 }); if (up === 'full') { box(k, len, 0.7, 0.35, cab, 0, 1.9, -0.125); for (let i = 1; i < n; i++) box(k, 0.01, 0.66, 0.01, shade(cab, 0.7), -len / 2 + i * len / n, 1.9, 0.05); } else if (up === 'open') for (const yy of [1.6, 1.95]) { box(k, len, 0.03, 0.28, shade(cab, 1.1), 0, yy, -0.16); for (let i = 0; i < Math.floor(len / 0.2); i++) cyl(k, 0.04, 0.035, 0.12, ['#f2f0ec', '#c4572e', '#2f4a6b'][i % 3], -len / 2 + 0.12 + i * 0.2, yy + 0.075, -0.16, 12); } }
        if (hob != null) { box(k, 0.6, 0.02, 0.45, '#111', hob, 0.91, 0); for (const [hx, hz] of [[-0.15, -0.1], [0.15, -0.1], [-0.15, 0.1], [0.15, 0.1]]) { const r = cyl(k, 0.06, 0.06, 0.01, '#333', hob + hx, 0.925, hz, 16); } if (chim === 'box') { box(k, 0.7, 0.3, 0.45, '#c9ccce', hob, 1.75, -0.07, { metalness: 0.5, roughness: 0.35 }); box(k, 0.25, 0.6, 0.25, '#c9ccce', hob, 2.2, -0.17, { metalness: 0.5, roughness: 0.35 }); } else if (chim === 'slant') { box(k, 0.7, 0.45, 0.06, '#1a1a1a', hob, 1.65, -0.12, { roughness: 0.1 }).rotation.x = 0.5; box(k, 0.7, 0.35, 0.2, '#1a1a1a', hob, 1.95, -0.2); } }
        if (sink != null) { box(k, 0.55, 0.02, 0.42, '#c9ccce', sink, 0.9, 0, { metalness: 0.7, roughness: 0.25 }); cyl(k, 0.012, 0.012, 0.3, '#c9ccce', sink, 1.05, -0.2, 8, { metalness: 0.8 }); }
      };
      const zb = -KD / 2 + 0.3;
      if (sh === 'l') { run(L, 0, zb, 0, -L / 2 + 0.6, null, true); run(L2 - 0.6, L / 2 - 0.3, zb + 0.3 + (L2 - 0.6) / 2, -Math.PI / 2, null, 0, false); }
      else if (sh === 'u') { run(L, 0, zb, 0, 0, null, true); for (const s of [-1, 1]) run(L2 - 0.6, s * (L / 2 - 0.3), zb + 0.3 + (L2 - 0.6) / 2, -s * Math.PI / 2, null, s > 0 ? 0 : null, s < 0); }
      else if (sh === 'parallel') { run(L, 0, zb, 0, -L / 2 + 0.6, null, true); run(L, 0, KD / 2 - 0.3, Math.PI, null, 0, false); }
      else if (sh === 'island') { run(L, 0, zb, 0, -L / 2 + 0.6, L / 2 - 0.6, true); const il = Math.min(1.8, L * 0.7); box(g, il, 0.88, 0.8, cab, 0, 0.44, KD / 2 - 0.4); box(g, il + 0.2, 0.04, 0.95, top, 0, 0.9, KD / 2 - 0.4, { roughness: 0.3 }); }
      else run(L, 0, 0, 0, -L / 2 + 0.6, L / 2 - 0.6, true);
      break;
    }
    case 'fridge': {
      const [w, d] = CATALOG.fridge.size(o), k = o.kind || 'double', h = ({ mini: 0.85, single: 1.45, double: 1.72, triple: 1.85, french: 1.85, sbs: 1.8 })[k] || 1.72, c = o.color, mo = { metalness: c === '#c9ccce' ? 0.45 : 0.1, roughness: 0.35 };
      box(g, w, h, d, c, 0, h / 2, 0, { ...mo, r: 0.025 }); const z = d / 2 + 0.005, hd = '#888';
      if (k === 'sbs') { box(g, 0.01, h - 0.05, 0.01, '#555', 0, h / 2, z); for (const s of [-1, 1]) box(g, 0.025, 0.6, 0.04, hd, s * 0.05, h * 0.6, z + 0.015); box(g, 0.2, 0.32, 0.005, '#222', -w / 4, h * 0.65, z); }
      else if (k === 'french') { box(g, w - 0.02, 0.01, 0.01, '#555', 0, h * 0.35, z); box(g, 0.01, h * 0.63, 0.01, '#555', 0, h * 0.67, z); for (const s of [-1, 1]) box(g, 0.025, 0.5, 0.04, hd, s * 0.05, h * 0.68, z + 0.015); box(g, 0.5, 0.025, 0.04, hd, 0, h * 0.3, z + 0.015); }
      else if (k === 'triple') { for (const f of [0.3, 0.55]) box(g, w - 0.02, 0.01, 0.01, '#555', 0, h * f, z); box(g, 0.025, 0.35, 0.04, hd, w / 2 - 0.08, h * 0.75, z + 0.015); box(g, 0.25, 0.025, 0.04, hd, 0, h * 0.5, z + 0.015); box(g, 0.25, 0.025, 0.04, hd, 0, h * 0.25, z + 0.015); }
      else { if (k !== 'mini' && k !== 'single') box(g, w - 0.02, 0.01, 0.01, '#555', 0, h * 0.7, z); box(g, 0.025, k === 'mini' ? 0.2 : 0.35, 0.04, hd, w / 2 - 0.08, h * 0.55, z + 0.015); }
      break;
    }
    case 'dining': {
      const n = +o.seats || 6, wd = o.wood, sh = o.shape || 'rect', tc = topColor(o.top), tm = o.top === 'glass' ? glassM() : tc || wd, gloss = o.top === 'marble' ? { roughness: 0.15 } : undefined, ck = o.chairs || 'wood', fab = o.color;
      if (sh === 'round') { const R = (diningSize(o)[0] - 1.1) / 2; cyl(g, R, R, 0.04, tm, 0, 0.75, 0, 48, gloss); cyl(g, 0.07, 0.07, 0.72, shade(wd, 0.8), 0, 0.36, 0, 16); cyl(g, 0.3, 0.3, 0.03, shade(wd, 0.8), 0, 0.015, 0, 24); for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n; chair(g, Math.sin(a) * (R + 0.25), Math.cos(a) * (R + 0.25), a + Math.PI, wd, ck === 'bench' ? 'wood' : ck, fab); } }
      else if (sh === 'square') { const s = diningSize(o)[0] - 1.1; box(g, s, 0.05, s, tm, 0, 0.75, 0, gloss); legs(g, s, s, 0.73, shade(wd, 0.8), 0.03); const per = Math.max(1, Math.round(n / 4)); for (let side = 0; side < 4; side++) for (let i = 0; i < per && side * per + i < n; i++) { const a = side * Math.PI / 2, off = -s / 2 + s * (i + 0.5) / per, r = s / 2 + 0.25; chair(g, Math.sin(a) * r + Math.cos(a) * off, Math.cos(a) * r - Math.sin(a) * off, a + Math.PI, wd, ck === 'bench' ? 'wood' : ck, fab); } }
      else {
        const tw = diningSize(o)[0] - 0.3, td = 0.95;
        if (sh === 'oval') { const t = cyl(g, tw / 2, tw / 2, 0.04, tm, 0, 0.75, 0, 48, gloss); t.scale.z = td / tw; for (const s of [-1, 1]) cyl(g, 0.06, 0.06, 0.72, shade(wd, 0.8), s * tw * 0.25, 0.36, 0, 12); }
        else { box(g, tw, 0.05, td, tm, 0, 0.75, 0, gloss); legs(g, tw, td, 0.73, shade(wd, 0.8), 0.03); if (o.top === 'glass') box(g, tw - 0.1, 0.04, 0.06, wd, 0, 0.7, 0); }
        const per = Math.ceil(n / 2), ends = n > 6 && sh !== 'oval' ? 0 : 0;
        for (let i = 0; i < per; i++) { const x = -tw / 2 + tw * (i + 0.5) / per; chair(g, x, -0.7, 0, wd, ck === 'bench' ? 'wood' : ck, fab); }
        if (ck === 'bench') { box(g, tw - 0.1, 0.05, 0.38, wd, 0, 0.45, 0.7); legs(g, tw - 0.1, 0.38, 0.43, shade(wd, 0.8), 0.025, 0.7); }
        else for (let i = 0; i < n - per; i++) { const x = -tw / 2 + tw * (i + 0.5) / (n - per); chair(g, x, 0.7, Math.PI, wd, ck, fab); }
        if (o.decor !== 'off') box(g, tw * 0.7, 0.004, 0.32, '#e3d7c3', 0, 0.777, 0, FAB);
      }
      if (o.decor !== 'off') { vase(g, 0, 0.775, 0, '#d9cfbf', 0.24); bowl(g, 0.3, 0.775, 0.05, '#7a5a3c'); }
      break;
    }
    case 'washer': {
      const k = o.kind || 'front', c = o.color;
      const unit = (y, dryer) => { box(g, 0.6, 0.85, 0.6, c, 0, y + 0.425, 0, { roughness: 0.4, r: 0.02 }); const r = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 32), mat(dryer ? '#5a6f7d' : '#3a4a55', { roughness: 0.1, metalness: 0.4 })); r.rotation.x = Math.PI / 2; r.position.set(0, y + 0.42, 0.305); g.add(r); box(g, 0.5, 0.06, 0.01, '#d9dcde', 0, y + 0.77, 0.302); };
      if (k === 'top') { box(g, 0.6, 0.9, 0.6, c, 0, 0.45, 0, { roughness: 0.4, r: 0.02 }); box(g, 0.5, 0.01, 0.4, '#3a4a55', 0, 0.905, 0.05); box(g, 0.56, 0.12, 0.08, '#d9dcde', 0, 0.96, -0.26); }
      else if (k === 'stack') { unit(0, false); unit(0.87, true); }
      else unit(0, false);
      break;
    }
    case 'wc': {
      const w = '#f6f5f2', gl = { roughness: 0.12 };
      if (o.kind === 'indian') { box(g, 0.45, 0.04, 0.6, w, 0, 0.02, 0, gl); const p = cyl(g, 0.14, 0.14, 0.02, '#e9e7e2', 0, 0.045, -0.05, 24, gl); p.scale.z = 1.6; for (const s of [-1, 1]) box(g, 0.1, 0.02, 0.22, '#e4e1da', s * 0.15, 0.05, 0.17, gl); }
      else if (o.kind === 'wall') { const b = cyl(g, 0.18, 0.15, 0.3, w, 0, 0.42, 0.02, 24, gl); b.scale.z = 1.35; box(g, 0.36, 0.5, 0.06, '#e4e1da', 0, 0.95, -0.32); box(g, 0.18, 0.12, 0.012, '#c9ccce', 0, 1.0, -0.285, { metalness: 0.7 }); }
      else { cyl(g, 0.17, 0.14, 0.4, w, 0, 0.2, 0.08, 24, gl); box(g, 0.4, 0.35, 0.18, w, 0, 0.6, -0.26, { ...gl, r: 0.03 }); }
      break;
    }
    case 'basin': {
      const w = num(o.w, o.kind === 'vanity' ? 0.9 : 0.5), ws = '#f6f5f2', gl = { roughness: 0.12 };
      if (o.kind === 'vanity') { box(g, w, 0.55, 0.48, o.wood, 0, 0.55, 0); box(g, w + 0.02, 0.03, 0.5, '#ece7df', 0, 0.84, 0, { roughness: 0.15 }); const b = cyl(g, 0.2, 0.16, 0.13, ws, 0, 0.92, 0.02, 32, gl); b.scale.z = 0.8; box(g, Math.min(w, 0.9), 0.7, 0.02, '#cfdde6', 0, 1.55, -0.23, MIRROR); }
      else if (o.kind === 'wall') { box(g, w, 0.16, 0.42, ws, 0, 0.82, 0, { ...gl, r: 0.04 }); box(g, 0.45, 0.6, 0.02, '#cfdde6', 0, 1.5, -0.2, MIRROR); }
      else { cyl(g, 0.08, 0.1, 0.75, ws, 0, 0.375, -0.05); box(g, w, 0.15, 0.42, ws, 0, 0.82, 0, { ...gl, r: 0.04 }); box(g, 0.45, 0.6, 0.02, '#cfdde6', 0, 1.5, -0.2, MIRROR); }
      cyl(g, 0.012, 0.012, 0.18, '#c9ccce', 0, 0.98, -0.16, 8, { metalness: 0.8 });
      break;
    }
    case 'shower': {
      const w = num(o.w, o.kind === 'tub' ? 1.7 : 0.9), k = o.kind || 'glass', ws = '#f6f5f2';
      if (k === 'tub') { box(g, w, 0.55, 0.8, ws, 0, 0.275, 0, { roughness: 0.12, r: 0.06 }); box(g, w - 0.16, 0.05, 0.62, '#d7e6ea', 0, 0.53, 0, { roughness: 0.05, r: 0.05 }); cyl(g, 0.015, 0.015, 0.2, '#c9ccce', -w / 2 + 0.15, 0.68, -0.33, 8, { metalness: 0.8 }); break; }
      box(g, w, 0.04, 0.9, '#e8e6e1', 0, 0.02, 0);
      if (k === 'glass') { box(g, w, 2.0, 0.01, glassM(), 0, 1.0, 0.45); box(g, 0.01, 2.0, 0.9, glassM(), w / 2, 1.0, 0); box(g, w, 0.02, 0.02, '#c9ccce', 0, 2.0, 0.45, { metalness: 0.8 }); }
      else if (k === 'curtain') { bar(g, 0.012, w, '#c9ccce', 0, 2.05, 0.43, 'x', 8, { metalness: 0.8 }); for (let i = 0; i < 6; i++) box(g, w / 6 * 0.55, 1.8, 0.03, i % 2 ? '#c7d6e6' : '#dce6ef', -w / 2 + w * 0.08 + i * w * 0.06, 1.12, 0.43 + (i % 2) * 0.02, FAB); }
      else { box(g, 0.01, 2.0, 0.6, glassM(), w / 2, 1.0, -0.15); }
      const head = cyl(g, k === 'rain' ? 0.15 : 0.08, k === 'rain' ? 0.15 : 0.08, 0.02, '#c9ccce', 0, 2.1, -0.25, 24, { metalness: 0.8 }); cyl(g, 0.012, 0.012, 0.3, '#c9ccce', 0, 2.2, -0.4, 8, { metalness: 0.8 });
      break;
    }
    case 'pooja': {
      const w = num(o.w, o.size === 'l' ? 1.2 : 0.9), wd = o.wood, st = o.style || 'mandir', gold = { metalness: 0.6, roughness: 0.3 };
      const idol = (y, z) => { box(g, w * 0.45, 0.4, 0.02, '#d9a441', 0, y + 0.25, z - 0.1, gold); cyl(g, 0.03, 0.04, 0.03, '#d9a441', w * 0.3, y + 0.02, z + 0.12, 12, gold); for (const s of [-1, 1]) cyl(g, 0.012, 0.012, 0.45, '#e2a33a', s * (w / 2 - 0.08), y + 0.22, z + 0.15, 6); };
      if (st === 'shelf') { box(g, w, 0.04, 0.3, wd, 0, 1.1, 0); box(g, w, 0.6, 0.02, shade(wd, 1.1), 0, 1.4, -0.14); box(g, w + 0.06, 0.08, 0.3, wd, 0, 1.72, 0); idol(1.12, 0.02); for (let i = 0; i < 6; i++) ball(g, 0.025, '#e8833a', -w / 2 + 0.08 + i * (w - 0.16) / 5, 1.75 - 0.05 * Math.sin(i / 5 * Math.PI), 0.16); break; }
      box(g, w, 0.75, 0.45, wd, 0, 0.375, 0);
      if (st === 'cabinet' || st === 'jaali') { box(g, w, 1.0, 0.45, wd, 0, 1.25, 0); const dm = st === 'jaali' ? new THREE.MeshStandardMaterial({ map: jaaliTexture('star', wd).map, alphaMap: jaaliTexture('star', wd).alpha, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }) : null; for (const s of [-1, 1]) { const door = grp(g, s * (w / 2 - 0.01), 0.235, s * 0.9, 0.77); if (dm) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w / 2 - 0.04, 0.88), dm); p.position.set(-s * (w / 4 - 0.01), 0.47, 0.01); door.add(p); for (const e of [0, 1]) box(door, w / 2 - 0.02, 0.04, 0.03, wd, -s * w / 4, e ? 0.93 : 0.02, 0); for (const e of [0, 1]) box(door, 0.04, 0.95, 0.03, wd, -s * (e ? w / 2 - 0.03 : 0.01), 0.47, 0); } else box(door, w / 2 - 0.02, 0.95, 0.03, wd, -s * w / 4, 0.47, 0); } idol(0.78, 0.0); box(g, w + 0.06, 0.08, 0.5, wd, 0, 1.79, 0); if (st === 'cabinet') { const dome = new THREE.Mesh(new THREE.SphereGeometry(w * 0.22, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(wd)); dome.position.y = 1.83; g.add(dome); } break; }
      box(g, w, 0.75, 0.06, wd, 0, 1.12, -0.195);
      for (const s of [-1, 1]) box(g, 0.06, 0.75, 0.45, wd, s * (w / 2 - 0.03), 1.12, 0);
      box(g, w + 0.06, 0.12, 0.5, wd, 0, 1.56, 0);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(w * 0.32, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(wd)); dome.position.y = 1.62; dome.castShadow = true; g.add(dome);
      cyl(g, 0.015, 0.03, 0.12, '#d9a441', 0, 1.62 + w * 0.32 + 0.05, 0, 8, gold);
      idol(0.77, 0.0);
      break;
    }
    case 'shoe_rack': {
      const w = num(o.w, 0.9), wd = o.wood, st = o.style || 'closed';
      if (st === 'open') { for (const s of [-1, 1]) box(g, 0.03, 0.8, 0.35, wd, s * (w / 2 - 0.015), 0.4, 0); for (let i = 0; i < 4; i++) { const sh = box(g, w - 0.04, 0.02, 0.33, wd, 0, 0.05 + i * 0.25, 0); sh.rotation.x = i ? -0.15 : 0; for (let k = 0; k < Math.floor(w / 0.2) && i; k++) box(g, 0.1, 0.08, 0.26, ['#2b2a28', '#a65a3f', '#f2f0ec', '#2f4a6b'][(k + i) % 4], -w / 2 + 0.12 + k * 0.2, 0.1 + i * 0.25, 0); } }
      else if (st === 'bench') { box(g, w, 0.42, 0.35, wd, 0, 0.21, 0); box(g, w - 0.02, 0.07, 0.35, '#d8c7ad', 0, 0.455, 0, FAB); box(g, w - 0.04, 0.2, 0.02, '#1c1b19', 0, 0.2, 0.17); }
      else { box(g, w, 0.9, 0.35, wd, 0, 0.45, 0); box(g, w - 0.02, 0.01, 0.01, shade(wd, 0.7), 0, 0.45, 0.176); for (let i = 1; i < Math.round(w / 0.45); i++) box(g, 0.01, 0.88, 0.01, shade(wd, 0.7), -w / 2 + i * w / Math.round(w / 0.45), 0.45, 0.176); }
      break;
    }
    default: box(g, 0.5, 0.5, 0.5, '#8f9499', 0, 0.25, 0);
  }
  return g;
}
// abstract art for wall frames
const artCache = new Map();
function artTexture(color, seed) {
  const k = color + seed; if (artCache.has(k)) return artCache.get(k);
  const c = document.createElement('canvas'); c.width = 256; c.height = 340; const x = c.getContext('2d'), r = mulberry(seed * 977 + 13), t = tinter(color);
  x.fillStyle = t(0.32); x.fillRect(0, 0, 256, 340);
  for (let i = 0; i < 6; i++) { x.fillStyle = i % 3 === 0 ? t(-0.1, 0.85) : i % 3 === 1 ? t(0.15, 0.8) : `rgba(240,230,210,.8)`; x.beginPath(); x.arc(r() * 256, r() * 340, 30 + r() * 80, 0, 7); x.fill(); }
  x.strokeStyle = t(-0.25, 0.9); x.lineWidth = 5; x.beginPath(); x.moveTo(20, 300 - r() * 80); for (let i = 0; i < 6; i++) x.lineTo(40 + i * 40, 120 + r() * 160); x.stroke();
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; artCache.set(k, tx); return tx;
}
// lattice (jaali) patterns with transparent holes, for windows, doors and screens
const jaaliCache = new Map();
export function jaaliTexture(kind, color) {
  const k = kind + color; if (jaaliCache.has(k)) return jaaliCache.get(k);
  const S = 256, c = document.createElement('canvas'), a = document.createElement('canvas'); c.width = c.height = a.width = a.height = S;
  const x = c.getContext('2d'), y = a.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, S, S); const t = tinter(color);
  y.fillStyle = '#fff'; y.fillRect(0, 0, S, S); y.fillStyle = '#000';
  const hole = (fn) => { y.beginPath(); fn(y); y.fill(); x.strokeStyle = t(-0.2, 0.8); x.lineWidth = 3; x.beginPath(); fn(x); x.stroke(); };
  if (kind === 'square') { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) hole(z => z.rect(i * 64 + 8, j * 64 + 8, 48, 48)); }
  else if (kind === 'diamond') { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) hole(z => { const cx = i * 64 + 32, cy = j * 64 + 32; z.moveTo(cx, cy - 26); z.lineTo(cx + 26, cy); z.lineTo(cx, cy + 26); z.lineTo(cx - 26, cy); z.closePath(); }); }
  else if (kind === 'mesh') { for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) { y.fillRect(i * 8 + 1, j * 8 + 1, 6, 6); } x.fillStyle = t(0, 1); }
  else { // star / hex lattice, Mughal-style
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const cx = i * 64 + 32, cy = j * 64 + 32;
      hole(z => { for (let p = 0; p < 16; p++) { const ang = p * Math.PI / 8, rr = p % 2 ? 12 : 26; z[p ? 'lineTo' : 'moveTo'](cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr); } z.closePath(); });
      hole(z => { z.moveTo(i * 64, j * 64 + 10); z.arc(i * 64, j * 64, 10, 0, 7); });
    }
  }
  const map = new THREE.CanvasTexture(c), alpha = new THREE.CanvasTexture(a);
  for (const tx of [map, alpha]) { tx.wrapS = tx.wrapT = THREE.RepeatWrapping; }
  map.colorSpace = THREE.SRGBColorSpace;
  const out = { map, alpha }; jaaliCache.set(k, out); return out;
}

// small pictures of each design option, for the style pickers
let thumbR = null, thumbScene = null, thumbCam = null;
const thumbCache = new Map();
function renderThumb(key, make, front) {
  if (thumbCache.has(key)) return thumbCache.get(key);
  try {
    if (!thumbR) {
      thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); thumbR.setSize(160, 120); thumbR.setPixelRatio(1.5);
      thumbR.toneMapping = THREE.NeutralToneMapping; thumbR.outputColorSpace = THREE.SRGBColorSpace;
      thumbScene = new THREE.Scene(); thumbScene.add(new THREE.HemisphereLight(0xffffff, 0x8d806f, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 1.8); d.position.set(2, 4, 3); thumbScene.add(d);
      const pm = new THREE.PMREMGenerator(thumbR); thumbScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; thumbScene.environmentIntensity = 0.5;
      thumbCam = new THREE.PerspectiveCamera(30, 4 / 3, 0.05, 50);
    }
    const g = make(); thumbScene.add(g);
    const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    if (front) { const r = Math.max(s.x * 1.05, s.y * 1.35); thumbCam.position.set(c.x + r * 0.45, c.y + r * 0.05, c.z + r * 1.75); }
    else { const r = Math.max(s.x, s.y * 1.25, s.z) * 0.95 + 0.2; thumbCam.position.set(c.x + r * 0.95, c.y + r * 0.75, c.z + r * 1.6); }
    thumbCam.lookAt(c); thumbR.render(thumbScene, thumbCam); const url = thumbR.domElement.toDataURL('image/png');
    thumbScene.remove(g); thumbCache.set(key, url); return url;
  } catch { return null; }
}
export function itemThumb(type, o) { return renderThumb(type + JSON.stringify(o), () => buildFurniture(type, o, { H: 2.7 })); }

// ---------- procedural textures (1024 px, with bump maps) ----------
const texCache = new Map();
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function canvasTex(key, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const S = 1024, c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = c.height = b.width = b.height = S;
  const x = c.getContext('2d'), bx = b.getContext('2d');
  bx.fillStyle = '#808080'; bx.fillRect(0, 0, S, S);
  draw(x, S, mulberry([...key].reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 7)), bx);
  const mk = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const out = { map: mk(c, true), bump: mk(b, false), canvas: c };
  texCache.set(key, out); return out;
}
function tinter(color) {
  const base = new THREE.Color(color), hsl = {}; base.getHSL(hsl);
  return (l, a = 1, s = 0) => `hsla(${hsl.h * 360},${Math.max(0, Math.min(100, (hsl.s + s) * 100))}%,${Math.max(0, Math.min(100, (hsl.l + l) * 100))}%,${a})`;
}
function clouds(x, S, rnd, tint, n, amp, alpha = 0.18) {
  for (let i = 0; i < n; i++) {
    const cx = rnd() * S, cy = rnd() * S, r = S * (0.05 + rnd() * 0.25), g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, tint((rnd() - 0.5) * amp, alpha)); g.addColorStop(1, tint(0, 0));
    x.fillStyle = g; x.fillRect(cx - r, cy - r, 2 * r, 2 * r);
  }
}
function speckle(x, S, rnd, tint, n, amp, size = 2, alpha = 0.5) { for (let i = 0; i < n; i++) { x.fillStyle = tint((rnd() - 0.5) * amp, alpha); const s = size * (0.5 + rnd()); x.fillRect(rnd() * S, rnd() * S, s, s); } }
function grid(x, bx, S, n, tint, w = 4, dark = 0.18) {
  const q = S / n;
  x.fillStyle = tint(-dark); bx.fillStyle = '#202020';
  for (let i = 0; i <= n; i++) { x.fillRect(i * q - w / 2, 0, w, S); x.fillRect(0, i * q - w / 2, S, w); bx.fillRect(i * q - w / 2, 0, w, S); bx.fillRect(0, i * q - w / 2, S, w); }
}
function veins(x, S, rnd, style, n, wMax) {
  x.save(); x.strokeStyle = style; x.lineCap = 'round';
  try { x.filter = 'blur(1.5px)'; } catch { }
  for (let i = 0; i < n; i++) {
    let px = rnd() * S, py = rnd() * S, ang = rnd() * Math.PI * 2;
    x.lineWidth = 0.6 + rnd() * wMax; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 60; k++) { ang += (rnd() - 0.5) * 0.6; px += Math.cos(ang) * 14; py += Math.sin(ang) * 14; x.lineTo(px, py); }
    x.stroke();
  }
  x.restore();
}
// physical size (m) one texture image covers
const FLOOR_TILE = { herringbone: 2.0, vitrified: 1.2, marble: 1.8, wood: 1.6, granite: 1.2, kota: 1.2, terrazzo: 1.2, athangudi: 0.6, cement: 2.4 };
const FLOOR_ROUGH = { herringbone: 0.4, vitrified: 0.1, marble: 0.07, wood: 0.45, granite: 0.12, kota: 0.45, terrazzo: 0.22, athangudi: 0.28, cement: 0.55 };
function floorTexture(type, color) {
  return canvasTex('f|' + type + '|' + color, (x, S, rnd, bx) => {
    const tint = tinter(color);
    x.fillStyle = color; x.fillRect(0, 0, S, S);
    if (type === 'vitrified') {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { x.fillStyle = tint((rnd() - 0.5) * 0.025, 1); x.fillRect(a * S / 2, b * S / 2, S / 2, S / 2); }
      clouds(x, S, rnd, tint, 40, 0.05, 0.25); speckle(x, S, rnd, tint, 6000, 0.08, 2, 0.35); grid(x, bx, S, 2, tint, 5, 0.16);
    } else if (type === 'marble') {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { x.save(); x.beginPath(); x.rect(a * S / 2, b * S / 2, S / 2, S / 2); x.clip(); clouds(x, S, rnd, tint, 30, 0.08, 0.3); const dark = new THREE.Color(color).getHSL({}).l > 0.5; veins(x, S, rnd, dark ? 'rgba(110,105,100,.45)' : 'rgba(235,230,220,.55)', 7, 3); veins(x, S, rnd, dark ? 'rgba(150,140,130,.35)' : 'rgba(200,190,175,.4)', 18, 1); x.restore(); }
      grid(x, bx, S, 2, tint, 2, 0.08);
    } else if (type === 'wood') {
      const rows = 8, h = S / rows;
      for (let r = 0; r < rows; r++) {
        let xx = -rnd() * S * 0.6;
        while (xx < S) {
          const len = S * (0.45 + rnd() * 0.5), shade = (rnd() - 0.5) * 0.12;
          x.fillStyle = tint(shade); x.fillRect(xx, r * h, len, h);
          x.save(); x.beginPath(); x.rect(xx, r * h, len, h); x.clip();
          for (let k = 0; k < 26; k++) { x.strokeStyle = tint(shade - 0.08 - rnd() * 0.08, 0.35); x.lineWidth = 0.6 + rnd() * 1.4; x.beginPath(); const yy = r * h + rnd() * h, amp = 2 + rnd() * 5, fr = 0.004 + rnd() * 0.01, ph = rnd() * 6; for (let t = 0; t <= len; t += 8) x.lineTo(xx + t, yy + Math.sin(t * fr + ph) * amp); x.stroke(); }
          if (rnd() < 0.35) { x.fillStyle = tint(shade - 0.2, 0.6); x.beginPath(); x.ellipse(xx + rnd() * len, r * h + h / 2, 6 + rnd() * 10, 3 + rnd() * 4, 0, 0, 7); x.fill(); }
          x.restore();
          x.fillStyle = tint(-0.3, 0.8); x.fillRect(xx, r * h, 2, h); bx.fillStyle = '#303030'; bx.fillRect(xx, r * h, 2, h);
          xx += len;
        }
        x.fillStyle = tint(-0.3, 0.8); x.fillRect(0, r * h, S, 2); bx.fillStyle = '#303030'; bx.fillRect(0, r * h, S, 2);
      }
    } else if (type === 'herringbone') {
      // chevron-style parquet: slanted planks in alternating strips (tiles seamlessly)
      const strips = 4, sw = S / strips, ph = S / 14, sl = sw * 0.7;
      x.fillStyle = tint(-0.3); x.fillRect(0, 0, S, S); bx.fillStyle = '#303030'; bx.fillRect(0, 0, S, S);
      for (let k = 0; k < strips; k++) {
        const x0 = k * sw, dir = k % 2 ? 1 : -1;
        for (let r = -3; r < 17; r++) {
          const y0 = r * ph, a = dir > 0 ? 0 : sl, b = dir > 0 ? sl : 0, sh = (rnd() - 0.5) * 0.14;
          const poly = [[x0 + 1, y0 + a + 1], [x0 + sw - 1, y0 + b + 1], [x0 + sw - 1, y0 + b + ph - 1], [x0 + 1, y0 + a + ph - 1]];
          x.fillStyle = tint(sh); x.beginPath(); poly.forEach(([px, py], i) => i ? x.lineTo(px, py) : x.moveTo(px, py)); x.fill();
          x.save(); x.clip(); for (let g = 0; g < 7; g++) { x.strokeStyle = tint(sh - 0.1, 0.3); x.lineWidth = 0.8; const off = rnd() * ph; x.beginPath(); x.moveTo(x0, y0 + a + off); x.lineTo(x0 + sw, y0 + b + off + (rnd() - 0.5) * 4); x.stroke(); } x.restore();
          bx.fillStyle = '#909090'; bx.beginPath(); poly.forEach(([px, py], i) => i ? bx.lineTo(px, py) : bx.moveTo(px, py)); bx.fill();
        }
      }
    } else if (type === 'granite') {
      speckle(x, S, rnd, tint, 26000, 0.5, 3, 0.8); speckle(x, S, rnd, (l, a) => `rgba(240,235,230,${a})`, 3000, 0, 2, 0.5); grid(x, bx, S, 2, tint, 3, 0.15);
    } else if (type === 'kota') {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { x.save(); x.beginPath(); x.rect(a * S / 2, b * S / 2, S / 2, S / 2); x.clip(); x.fillStyle = tint((rnd() - 0.5) * 0.06); x.fillRect(0, 0, S, S); clouds(x, S, rnd, tint, 50, 0.14, 0.35); x.restore(); }
      speckle(x, S, rnd, tint, 4000, 0.1, 2, 0.3); grid(x, bx, S, 2, tint, 4, 0.12);
    } else if (type === 'terrazzo') {
      const chips = ['#ffffff', '#3a3a3a', '#b5473a', '#9a948c', '#c99a2e', '#6b7f73'];
      for (let i = 0; i < 4500; i++) { x.fillStyle = chips[Math.floor(rnd() * chips.length)]; const r = 2 + rnd() * 9; x.beginPath(); const cx = rnd() * S, cy = rnd() * S; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, rr = r * (0.6 + rnd() * 0.5); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.fill(); }
      grid(x, bx, S, 2, tint, 3, 0.1);
    } else if (type === 'athangudi') {
      const n = 2, q = S / n, tc = tinter('#efe6d2');
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        x.save(); x.translate(a * q + q / 2, b * q + q / 2);
        x.fillStyle = '#efe6d2'; x.fillRect(-q / 2, -q / 2, q, q);
        x.fillStyle = color; x.fillRect(-q / 2, -q / 2, q, q * 0.09); x.fillRect(-q / 2, q / 2 - q * 0.09, q, q * 0.09); x.fillRect(-q / 2, -q / 2, q * 0.09, q); x.fillRect(q / 2 - q * 0.09, -q / 2, q * 0.09, q);
        x.fillStyle = color; x.beginPath(); for (let k = 0; k < 16; k++) { const ang = k * Math.PI / 8, r = k % 2 ? q * 0.16 : q * 0.34; x.lineTo(Math.cos(ang) * r, Math.sin(ang) * r); } x.closePath(); x.fill();
        x.fillStyle = '#efe6d2'; x.beginPath(); x.arc(0, 0, q * 0.12, 0, 7); x.fill();
        x.fillStyle = tint(-0.2); x.beginPath(); x.arc(0, 0, q * 0.05, 0, 7); x.fill();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { x.fillStyle = tint(0.05); x.beginPath(); x.arc(sx * q * 0.41, sy * q * 0.41, q * 0.07, 0, 7); x.fill(); }
        x.restore();
      }
      speckle(x, S, rnd, tc, 3000, 0.08, 2, 0.25); grid(x, bx, S, n, tint, 3, 0.25);
    } else {
      clouds(x, S, rnd, tint, 80, 0.12, 0.3); speckle(x, S, rnd, tint, 8000, 0.1, 2, 0.25);
      for (let i = 0; i < 40; i++) { x.strokeStyle = tint(0.06, 0.12); x.lineWidth = 20 + rnd() * 40; x.beginPath(); const cx = rnd() * S, cy = rnd() * S; x.arc(cx, cy, 60 + rnd() * 120, rnd() * 6, rnd() * 6 + 1.2); x.stroke(); }
    }
  });
}
function wallTexture(finish, color) {
  if (finish === 'paint') return null;
  return canvasTex('w|' + finish + '|' + color, (x, S, rnd, bx) => {
    const tint = tinter(color);
    x.fillStyle = color; x.fillRect(0, 0, S, S);
    if (finish === 'texture') {
      speckle(x, S, rnd, tint, 20000, 0.04, 2, 0.25);
      for (let i = 0; i < 14000; i++) { const px = rnd() * S, py = rnd() * S, r = 1 + rnd() * 2.5, v = Math.floor(115 + rnd() * 30); bx.fillStyle = `rgb(${v},${v},${v})`; bx.beginPath(); bx.arc(px, py, r, 0, 7); bx.fill(); }
    } else if (finish === 'brick') {
      const mortar = '#cfc8bb'; x.fillStyle = mortar; x.fillRect(0, 0, S, S); bx.fillStyle = '#303030'; bx.fillRect(0, 0, S, S);
      const rows = 14, h = S / rows, bw = S / 5, m = 7;
      for (let r = 0; r < rows; r++) for (let c = -1; c < 6; c++) {
        const bx0 = c * bw + (r % 2 ? bw / 2 : 0) + m / 2, by0 = r * h + m / 2, w = bw - m, hh = h - m;
        x.fillStyle = tint((rnd() - 0.5) * 0.16, 1, (rnd() - 0.5) * 0.1); x.fillRect(bx0, by0, w, hh);
        x.save(); x.beginPath(); x.rect(bx0, by0, w, hh); x.clip(); speckle(x, S, rnd, tint, 120, 0.25, 3, 0.35); x.restore();
        bx.fillStyle = `rgb(${150 + rnd() * 40 | 0},${150 + rnd() * 40 | 0},${150 + rnd() * 40 | 0})`; bx.fillRect(bx0, by0, w, hh);
      }
    } else if (finish === 'stone') {
      x.fillStyle = tint(-0.35); x.fillRect(0, 0, S, S); bx.fillStyle = '#202020'; bx.fillRect(0, 0, S, S);
      let y = 0;
      while (y < S) { const h = 26 + rnd() * 40; let xx = -rnd() * 100; while (xx < S) { const w = 60 + rnd() * 200; x.fillStyle = tint((rnd() - 0.5) * 0.25); x.fillRect(xx + 3, y + 3, w - 6, h - 6); x.save(); x.beginPath(); x.rect(xx + 3, y + 3, w - 6, h - 6); x.clip(); speckle(x, S, rnd, tint, 80, 0.3, 4, 0.4); x.restore(); const v = 140 + rnd() * 80 | 0; bx.fillStyle = `rgb(${v},${v},${v})`; bx.fillRect(xx + 3, y + 3, w - 6, h - 6); xx += w; } y += h; }
    } else if (finish === 'woodpanel') {
      const n = 10, w = S / n;
      for (let i = 0; i < n; i++) { const sh = (rnd() - 0.5) * 0.1; x.fillStyle = tint(sh); x.fillRect(i * w, 0, w, S); for (let k = 0; k < 18; k++) { x.strokeStyle = tint(sh - 0.1, 0.3); x.lineWidth = 0.6 + rnd(); x.beginPath(); const xx = i * w + rnd() * w; for (let t = 0; t <= S; t += 10) x.lineTo(xx + Math.sin(t * 0.01 + k) * 3, t); x.stroke(); } x.fillStyle = tint(-0.35, 0.9); x.fillRect(i * w, 0, 5, S); bx.fillStyle = '#202020'; bx.fillRect(i * w, 0, 5, S); }
    } else if (finish === 'wallpaper') {
      x.fillStyle = tint(0.08); x.fillRect(0, 0, S, S);
      const q = S / 4;
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        x.save(); x.translate(a * q + q / 2 + (b % 2) * q / 2, b * q + q / 2);
        x.fillStyle = tint(-0.1, 0.55);
        for (let k = 0; k < 8; k++) { x.rotate(Math.PI / 4); x.beginPath(); x.ellipse(0, q * 0.17, q * 0.05, q * 0.15, 0, 0, 7); x.fill(); }
        x.fillStyle = tint(-0.18, 0.6); x.beginPath(); x.arc(0, 0, q * 0.06, 0, 7); x.fill();
        x.restore();
      }
      speckle(x, S, rnd, tint, 3000, 0.05, 2, 0.2);
    }
  });
}
function rugTexture(pattern, color) {
  return canvasTex('r|' + pattern + '|' + color, (x, S, rnd) => {
    const tint = tinter(color), light = '#efe8dc';
    x.fillStyle = pattern === 'plain' ? color : light; x.fillRect(0, 0, S, S);
    if (pattern === 'abstract') {
      x.strokeStyle = color; x.lineCap = 'round';
      for (let i = 0; i < 70; i++) { x.lineWidth = 6 + rnd() * 26; x.beginPath(); const px = rnd() * S, py = rnd() * S, len = 40 + rnd() * 220, a = (rnd() - 0.5) * 0.5 + (rnd() < 0.5 ? 0 : Math.PI / 2); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * len / 2 + (rnd() - 0.5) * 40, py + Math.sin(a) * len / 2 + (rnd() - 0.5) * 40, px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke(); }
    } else if (pattern === 'stripes') {
      for (let i = 0; i < 14; i++) { x.fillStyle = i % 3 === 0 ? color : i % 3 === 1 ? tint(0.25) : light; x.fillRect(0, i * S / 14, S, S / 14); }
    } else if (pattern === 'border') {
      x.fillStyle = color; x.fillRect(0, 0, S, S); x.fillStyle = light; x.fillRect(60, 60, S - 120, S - 120); x.fillStyle = tint(0.1); x.fillRect(110, 110, S - 220, S - 220);
      x.fillStyle = color; x.save(); x.translate(S / 2, S / 2); for (let k = 0; k < 12; k++) { x.rotate(Math.PI / 6); x.beginPath(); x.ellipse(0, 140, 40, 120, 0, 0, 7); x.fill(); } x.fillStyle = light; x.beginPath(); x.arc(0, 0, 70, 0, 7); x.fill(); x.restore();
      for (let i = 0; i < 24; i++) { x.fillStyle = light; x.beginPath(); x.arc(30 + i * (S - 60) / 23, 30, 10, 0, 7); x.arc(30 + i * (S - 60) / 23, S - 30, 10, 0, 7); x.fill(); }
    }
    for (let i = 0; i < 20000; i++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.06})`; x.fillRect(rnd() * S, rnd() * S, 2, 2); }
  }).map;
}
const WALL_TILE = { texture: 1.2, brick: 1.2, stone: 1.6, woodpanel: 1.4, wallpaper: 1.2 };
export function texturePreview(kind, type, color, px = 96) {
  const t = kind === 'floor' ? floorTexture(type, color) : wallTexture(type, color);
  const c = document.createElement('canvas'); c.width = c.height = px;
  if (!t) { const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, px, px); return c.toDataURL(); }
  c.getContext('2d').drawImage(t.canvas, 0, 0, 1024, 1024, 0, 0, px, px);
  return c.toDataURL('image/jpeg', 0.8);
}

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
export const DOOR_STYLES = [['flush', 'Flush'], ['panel', 'Panelled'], ['glass', 'Glass panel'], ['louver', 'Louvered (bathroom)'], ['french', 'French, double glass'], ['sliding', 'Sliding glass'], ['bifold', 'Folding (bi-fold)'], ['barn', 'Barn door on rail'], ['pocket', 'Pocket (slides into wall)'], ['main', 'Main door, carved double'], ['jaali', 'Main door + safety jaali door']];
export const WINDOW_STYLES = [['sliding', 'Sliding, 2 track'], ['sliding3', 'Sliding, 3 track'], ['casement', 'Casement (opens out)'], ['french', 'French, floor to ceiling'], ['full', 'Full glass wall'], ['fixed', 'Fixed glass'], ['bay', 'Bay window with seat'], ['louver', 'Louvered (bathroom)'], ['ventilator', 'Small ventilator'], ['jaali', 'Jaali screen, no glass']];
export const GRILLS = [['none', 'No grill'], ['bars', 'Straight bars'], ['decor', 'Bars with rails'], ['square', 'Square grid'], ['diamond', 'Diamond lattice'], ['star', 'Jaali pattern']];
export const COVERS = [['curtain', 'Curtains'], ['sheer', 'Curtains + sheer'], ['roller', 'Roller blind'], ['roman', 'Roman blind'], ['venetian', 'Venetian blind']];
export const GLASS = [['clear', 'Clear'], ['frosted', 'Frosted'], ['tinted', 'Tinted']];
export const JAALI = [['star', 'Star'], ['diamond', 'Diamond'], ['square', 'Square']];
const glassMat = (kind = 'clear') => kind === 'frosted' ? new THREE.MeshStandardMaterial({ color: 0xeef3f4, transparent: true, opacity: 0.82, roughness: 0.85 })
  : kind === 'tinted' ? new THREE.MeshStandardMaterial({ color: 0x5f7f86, transparent: true, opacity: 0.5, roughness: 0.05, metalness: 0.2 })
  : new THREE.MeshStandardMaterial({ color: 0xbfd9e6, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1 });
// flat lattice panel; the pattern repeats every `tile` metres
function lattice(g, w, h, kind, color, x, y, z, tile = 0.5) {
  const tx = jaaliTexture(kind, color), geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * h / tile);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tx.map, alphaMap: tx.alpha, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.6, metalness: kind === 'mesh' ? 0.3 : 0 }));
  m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
}
function buildDoor(g, o, len, t, dh) {
  const style = o.style || 'flush', fin = o.finish || (style === 'main' || style === 'jaali' ? '#5b3a29' : '#8a5a3c');
  const fr = shade(fin, 0.8), flip = o.flip ? -1 : 1, sw = o.swing === 'b' ? -1 : 1;
  for (const s of [-1, 1]) box(g, 0.06, dh, t + 0.03, fr, s * (len / 2 - 0.03), dh / 2, 0);
  box(g, len, 0.06, t + 0.03, fr, 0, dh - 0.03, 0);
  const lw = len - 0.12, lh = dh - 0.06;
  const leafBody = (L, w, kind) => {
    if (kind === 'glass') { for (const s of [-1, 1]) box(L, 0.08, lh, 0.045, fin, s * (w / 2 - 0.04), lh / 2, 0); box(L, w, 0.1, 0.045, fin, 0, 0.05, 0); box(L, w, 0.1, 0.045, fin, 0, lh - 0.05, 0); const gl = new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, lh - 0.2, 0.01), glassMat(o.glass)); gl.position.y = lh / 2; L.add(gl); }
    else if (kind === 'louver') { box(L, w, lh, 0.04, fin, 0, lh / 2, 0); const n = Math.round(lh * 0.45 / 0.05); for (let i = 0; i < n; i++) box(L, w - 0.14, 0.012, 0.05, shade(fin, 0.85), 0, lh * 0.5 + 0.03 + i * 0.05, 0).rotation.x = 0.6; box(L, w - 0.14, lh * 0.45, 0.01, '#1c1b19', 0, lh * 0.5 + lh * 0.225, 0); }
    else {
      box(L, w, lh, 0.04, fin, 0, lh / 2, 0);
      if (kind === 'panel' || kind === 'main') { const rows = kind === 'main' ? 3 : 2; for (let r = 0; r < rows; r++) for (const z of [-0.025, 0.025]) { box(L, w * 0.62, lh / rows * 0.7, 0.012, shade(fin, 1.18), 0, lh * (r + 0.5) / rows, z); if (kind === 'main') box(L, w * 0.35, lh / rows * 0.35, 0.016, shade(fin, 0.8), 0, lh * (r + 0.5) / rows, z * 1.3); } }
      if (kind === 'barn') { const k = Math.round(w / 0.15); for (let i = 1; i < k; i++) box(L, 0.008, lh - 0.02, 0.046, shade(fin, 0.75), -w / 2 + i * w / k, lh / 2, 0); for (const yy of [0.25, lh - 0.25]) box(L, w - 0.04, 0.12, 0.05, shade(fin, 0.92), 0, yy, 0.012); const br = box(L, 0.1, Math.hypot(w - 0.2, lh - 0.6), 0.05, shade(fin, 0.92), 0, lh / 2, 0.012); br.rotation.z = Math.atan2(w - 0.2, lh - 0.6); }
    }
  };
  const handle = (L, x, kind) => box(L, 0.03, 0.14, 0.06, kind === 'main' || kind === 'jaali' ? '#c9a24a' : '#c9ccce', x, 1.05, 0, { metalness: 0.7, roughness: 0.3 });
  const leaf = (w, side, open, kind) => {
    const hinge = new THREE.Group(); hinge.position.set(side * (len / 2 - 0.06), 0, 0); hinge.rotation.y = side * -open * sw; g.add(hinge);
    const L = new THREE.Group(); L.position.x = -side * w / 2; hinge.add(L);
    leafBody(L, w, kind); handle(L, -side * (w / 2 - 0.08), kind);
  };
  if (style === 'french' || style === 'main' || style === 'jaali') {
    const k = style === 'french' ? 'glass' : 'main', op = style === 'french' ? 1.2 : 0.6;
    leaf(lw / 2, -1, op, k); leaf(lw / 2, 1, op, k);
    if (style === 'jaali') { // metal safety door on the other face, ajar
      const hinge = grp(g, -flip * (len / 2 - 0.06), 0, flip * 0.35 * sw); hinge.position.z = -sw * (t / 2 + 0.03);
      const L = grp(hinge, flip * lw / 2); for (const s of [-1, 1]) box(L, 0.04, lh, 0.03, '#2b2a28', s * (lw / 2 - 0.02), lh / 2, 0, { metalness: 0.5 }); for (const yy of [0.02, lh / 2, lh - 0.02]) box(L, lw, 0.04, 0.03, '#2b2a28', 0, yy, 0, { metalness: 0.5 });
      lattice(L, lw - 0.06, lh / 2 - 0.06, 'star', '#2b2a28', 0, lh * 0.75, 0, 0.35); lattice(L, lw - 0.06, lh / 2 - 0.06, 'star', '#2b2a28', 0, lh * 0.25, 0, 0.35); box(L, 0.03, 0.14, 0.05, '#c9a24a', -flip * (lw / 2 - 0.08), 1.05, 0, { metalness: 0.7 });
    }
  }
  else if (style === 'sliding') {
    for (const [x, z] of [[-lw / 4 - 0.02, -0.03], [lw / 4 - lw * 0.35, 0.03]]) { const S = grp(g, x * flip, z); for (const s of [-1, 1]) box(S, 0.05, lh, 0.03, '#2b2a28', s * (lw / 4), lh / 2, 0); box(S, lw / 2, 0.05, 0.03, '#2b2a28', 0, lh - 0.03, 0); box(S, lw / 2, 0.05, 0.03, '#2b2a28', 0, 0.03, 0); const gl = new THREE.Mesh(new THREE.BoxGeometry(lw / 2 - 0.08, lh - 0.1, 0.008), glassMat(o.glass)); gl.position.y = lh / 2; S.add(gl); }
  }
  else if (style === 'bifold') {
    const n = lw > 1.4 ? 4 : 2, pw = lw / n, a = 1.05; let px = flip * -lw / 2, pz = 0;
    for (let i = 0; i < n; i++) { const th = (i % 2 ? -a : a) * sw, dx = flip * pw * Math.cos(th), dz = pw * Math.sin(th); const P = grp(g, px + dx / 2, pz + dz / 2, -Math.atan2(dz, dx)); leafBody(P, pw - 0.01, 'glass'); px += dx; pz += dz; }
  }
  else if (style === 'barn') {
    const z = sw * (t / 2 + 0.035), L = grp(g, flip * lw * 0.62, z); leafBody(L, lw + 0.1, 'barn');
    bar(g, 0.015, 2 * lw + 0.3, '#2b2a28', flip * lw * 0.35, dh + 0.06, z, 'x', 8, { metalness: 0.6 }); for (const s of [-1, 1]) { const wh = cyl(g, 0.04, 0.04, 0.02, '#2b2a28', flip * lw * 0.62 + s * lw * 0.3, dh + 0.06, z, 16, { metalness: 0.6 }); wh.rotation.x = Math.PI / 2; }
    box(L, 0.03, 0.3, 0.03, '#2b2a28', -flip * lw * 0.4, 1.05, sw * 0.03, { metalness: 0.6 });
  }
  else if (style === 'pocket') { const L = grp(g, flip * lw * 0.45, 0); leafBody(L, lw, 'flush'); handle(L, -flip * (lw / 2 - 0.05), 'flush'); }
  else leaf(lw, -flip, 0.95, style);
}
function buildWindow(g, o, len, t, vis, h, inside) {
  const fr = o.frame || '#2b2a28', style = o.style || 'sliding', out = -inside, full = vis >= h - 0.01;
  const glass = o.glass || (style === 'louver' || style === 'ventilator' ? 'frosted' : 'clear');
  if (style !== 'french' && style !== 'full') box(g, len + 0.04, 0.05, t + 0.06, shade(fr, 1), 0, 0.025, 0);
  if (full) box(g, len, 0.05, t + 0.02, fr, 0, h - 0.025, 0);
  for (const s of [-1, 1]) box(g, 0.05, vis, t * 0.6, fr, s * (len / 2 - 0.025), vis / 2, 0);
  const sash = (w, x, z, P = g, gk = glass) => { const S = grp(P, x, z); for (const s of [-1, 1]) box(S, 0.04, vis - 0.06, 0.03, fr, s * (w / 2 - 0.02), vis / 2, 0); box(S, w, 0.04, 0.03, fr, 0, 0.05, 0); if (full) box(S, w, 0.04, 0.03, fr, 0, vis - 0.05, 0); const gl = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, vis - 0.12, 0.008), glassMat(gk)); gl.position.y = vis / 2; S.add(gl); return S; };
  if (style === 'sliding') { sash(len / 2 + 0.03, -len / 4, -0.025); sash(len / 2 + 0.03, len / 4, 0.025); }
  else if (style === 'sliding3') { for (let i = 0; i < 3; i++) sash(len / 3 + 0.03, -len / 3 + i * len / 3, (i - 1) * 0.025); }
  else if (style === 'fixed') sash(len - 0.06, 0, 0);
  else if (style === 'full') { const n = Math.max(1, Math.round(len / 1.0)); for (let i = 0; i < n; i++) { const w = len / n, S = grp(g, -len / 2 + w * (i + 0.5), 0); box(S, 0.03, vis, 0.04, fr, -w / 2 + 0.015, vis / 2, 0); const gl = new THREE.Mesh(new THREE.BoxGeometry(w - 0.03, vis - 0.04, 0.01), glassMat(glass)); gl.position.y = vis / 2; S.add(gl); } box(g, len, 0.03, 0.05, fr, 0, 0.015, 0); }
  else if (style === 'casement') {
    const n = Math.max(2, Math.round(len / 0.6)), w = len / n;
    for (let i = 0; i < n; i++) { const edge = i < n / 2 ? -1 : 1, open = (i === 0 || i === n - 1) ? 0.5 : 0; const hx = -len / 2 + w * (edge < 0 ? i : i + 1); const H = grp(g, hx, out * (t / 2 - 0.03), edge * out * open); const S = sash(w, -edge * w / 2, 0, H); box(S, 0.02, 0.12, 0.04, '#c9ccce', -edge * (w / 2 - 0.05), vis / 2, -out * 0.03, { metalness: 0.7 }); }
  }
  else if (style === 'french') { const n = len > 1.6 ? 3 : 2; for (let i = 0; i < n; i++) sash(len / n, -len / 2 + len * (i + 0.5) / n, 0); if (vis > 1.6) box(g, len, 0.04, 0.04, fr, 0, vis * 0.82, 0); }
  else if (style === 'bay') {
    const b = 0.5, zf = out * (t / 2 + b);
    box(g, len + 0.1, 0.08, b + 0.02, fr === '#2b2a28' ? '#d9d2c6' : shade(fr, 1.2), 0, -0.04, out * (t / 2 + b / 2));
    if (full) box(g, len + 0.2, 0.1, b + 0.08, '#d9d2c6', 0, vis + 0.05, out * (t / 2 + b / 2));
    sash(len - 0.1, 0, zf);
    for (const s of [-1, 1]) { const gl = new THREE.Mesh(new THREE.BoxGeometry(0.01, vis - 0.1, b), glassMat(glass)); gl.position.set(s * (len / 2 - 0.03), vis / 2, out * (t / 2 + b / 2)); g.add(gl); box(g, 0.04, vis, 0.04, fr, s * (len / 2 - 0.03), vis / 2, zf); }
    box(g, len - 0.12, 0.1, b + t - 0.04, o.seat || '#d8c7ad', 0, 0.06, out * b / 2, { ...FAB, r: 0.03 });
    for (const s of [-1, 1]) box(g, 0.4, 0.3, 0.12, shade(o.seat || '#d8c7ad', 0.85), s * (len / 2 - 0.35), 0.25, out * (b / 2), { ...FAB, r: 0.05 }).rotation.y = s * 0.5;
  }
  else if (style === 'louver') { const n = Math.max(2, Math.round((vis - 0.1) / 0.09)); for (let i = 0; i < n; i++) { const sl = new THREE.Mesh(new THREE.BoxGeometry(len - 0.1, 0.005, 0.1), glassMat(glass)); sl.position.set(0, 0.08 + i * (vis - 0.12) / n, 0); sl.rotation.x = 0.55; g.add(sl); } }
  else if (style === 'ventilator') { const H = grp(g, 0, out * 0.01, 0, vis - 0.04); const S = grp(H, 0, 0); S.rotation.x = -out * 0.35; const P = grp(S, 0, 0, 0, -(vis - 0.04)); sash(len - 0.06, 0, 0, P, glass); }
  else if (style === 'jaali') { lattice(g, len - 0.08, vis - 0.08, o.pattern || 'star', o.jaaliColor || fr, 0, vis / 2, 0, 0.45); }
  // grill on the outside
  const gr = o.grill || 'none';
  if (gr !== 'none' && vis > 0.3 && style !== 'jaali') {
    const z = out * (t / 2 - 0.015) + (style === 'bay' ? out * 0.52 : 0), gc = '#3a3a3a';
    if (gr === 'bars' || gr === 'decor') {
      const n = Math.max(2, Math.round(len / 0.12));
      for (let i = 1; i < n; i++) cyl(g, 0.008, 0.008, vis - 0.08, gc, -len / 2 + i * len / n, vis / 2, z, 6);
      const hs = gr === 'decor' ? 4 : 2; for (let i = 1; i <= hs; i++) box(g, len - 0.08, 0.02, 0.012, gc, 0, vis * i / (hs + 1), z);
    } else { lattice(g, len - 0.06, vis - 0.06, gr, gc, 0, vis / 2, z, gr === 'star' ? 0.35 : 0.3); box(g, len - 0.04, 0.03, 0.02, gc, 0, 0.03, z); box(g, len - 0.04, 0.03, 0.02, gc, 0, vis - 0.03, z); }
  }
  // mosquito net on the inside
  if (o.net && style !== 'jaali') { const m = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.08, vis - 0.08), new THREE.MeshStandardMaterial({ color: '#3a3a3a', transparent: true, opacity: 0.28, side: THREE.DoubleSide, roughness: 1 })); m.position.set(0, vis / 2, inside * (t / 2 - 0.02)); g.add(m); }
  // curtains or blinds on the inside
  if (o.curtain && o.curtain !== 'none' && full) {
    const cover = o.cover || 'curtain', z = inside * (t / 2 + 0.09), c = o.curtain;
    if (cover === 'curtain' || cover === 'sheer') {
      const ch = Math.min(h + 0.2, (o._wallH || 3) - (o._sill || 0) - 0.05) + (o._sill > 0.05 ? 0.25 : 0), y0 = (o._sill > 0.05 ? -0.25 : 0.02);
      bar(g, 0.012, len + 0.4, '#8a7a66', 0, y0 + ch, z, 'x', 8);
      if (cover === 'sheer') { const sh = new THREE.Mesh(new THREE.PlaneGeometry(len + 0.2, ch - 0.04), new THREE.MeshStandardMaterial({ color: '#fbf8f2', transparent: true, opacity: 0.55, side: THREE.DoubleSide, roughness: 1 })); sh.position.set(0, y0 + (ch - 0.04) / 2, z - inside * 0.04); g.add(sh); }
      for (const s of [-1, 1]) { const C = grp(g, s * (len / 2 - len * 0.12 + 0.1), z, 0, y0); for (let k = 0; k < 5; k++) box(C, len * 0.06, ch - 0.02, 0.04, shade(c, k % 2 ? 0.9 : 1.05), (k - 2) * len * 0.055, (ch - 0.02) / 2, (k % 2) * 0.03, FAB); }
    } else {
      const zb = inside * (t / 2 + 0.03), dn = vis * 0.4;
      bar(g, 0.025, len, shade(c, 0.9), 0, vis - 0.03, zb, 'x', 12, FAB);
      if (cover === 'roller') box(g, len - 0.02, dn, 0.006, c, 0, vis - 0.03 - dn / 2, zb, FAB);
      else if (cover === 'roman') { for (let i = 0; i < 4; i++) box(g, len - 0.02, dn / 4, 0.05, shade(c, i % 2 ? 0.95 : 1.05), 0, vis - 0.05 - dn / 8 - i * dn / 4, zb + inside * (i % 2) * 0.015, { ...FAB, r: 0.02 }); }
      else { const n = Math.round(vis * 0.6 / 0.05); for (let i = 0; i < n; i++) box(g, len - 0.02, 0.004, 0.045, c, 0, vis - 0.06 - i * 0.05, zb).rotation.x = 0.4; }
    }
  }
}
// small pictures of door / window designs, shown in a bit of wall
export function openingThumb(type, o) {
  return renderThumb('op' + type + JSON.stringify(o), () => {
    const g = new THREE.Group(), W = type === 'door' ? Math.min(o.style === 'bifold' || o.style === 'sliding' ? 1.8 : o.style === 'main' || o.style === 'french' || o.style === 'jaali' ? 1.3 : 0.9, 1.8) : 1.4, t = 0.23;
    const sill = type === 'door' ? 0 : ({ french: 0, full: 0, bay: 0.45, ventilator: 1.5, louver: 1.3 })[o.style] ?? 0.9, top = type === 'door' ? 2.1 : o.style === 'full' ? 2.6 : 2.1, H = 2.75;
    const wall = mat('#ebe5da'), wb = (w, h, x, y) => box(g, w, h, t, wall, x, y, 0);
    wb(0.3, H, -W / 2 - 0.15, H / 2); wb(0.3, H, W / 2 + 0.15, H / 2); wb(W, H - top, 0, (H + top) / 2); if (sill > 0) wb(W, sill, 0, sill / 2);
    box(g, W + 0.6, 0.02, 0.5, '#cdbfae', 0, -0.01, 0.2);
    const og = grp(g, 0, 0, 0, sill);
    if (type === 'door') buildDoor(og, o, W, t, top); else buildWindow(og, { ...o, _wallH: H, _sill: sill }, W, t, top - sill, top - sill, 1);
    return g;
  }, true);
}

// ---------- viewer ----------
// Views: 'plan' (3D floor plan from above — the main view), 'orbit' (angled overview),
// 'room' (stand inside a room at eye level, drag to look around), 'front' (outside the main door).
export function createViewer(host, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  const cvs = renderer.domElement; cvs.style.touchAction = 'none'; cvs.tabIndex = 0;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 400); cam.rotation.order = 'YXZ';
  const hemi = new THREE.HemisphereLight(0xfdfbf6, 0x8d806f, 0.7); scene.add(hemi);
  const amb = new THREE.AmbientLight(0xfff8ee, 0); scene.add(amb);
  const sun = new THREE.DirectionalLight(0xffe9cc, 3.2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  // post-processing: ambient occlusion for soft contact shadows
  let hq = !matchMedia('(pointer:coarse)').matches;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, cam));
  const gtao = new GTAOPass(scene, cam, 4, 4);
  gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.2, thickness: 1.0, scale: 1.1, samples: 16 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 16 });
  const smaa = new SMAAPass(4, 4);
  // gentle film look: warm highlights, a touch of contrast and a soft vignette
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, warm: { value: 1 }, vig: { value: 0.22 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float warm; uniform float vig; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 x = c.rgb;
        float l = dot(x, vec3(0.299, 0.587, 0.114));
        x = mix(x, x * vec3(1.03, 1.0, 0.95), warm * smoothstep(0.25, 0.9, l));
        x = mix(x, x * vec3(0.96, 0.99, 1.03), warm * (1.0 - smoothstep(0.0, 0.35, l)) * 0.6);
        x = clamp((x - 0.5) * 1.06 + 0.5 + 0.01, 0.0, 1.0);
        float d = distance(vUv, vec2(0.5)); x *= 1.0 - vig * smoothstep(0.35, 0.85, d);
        gl_FragColor = vec4(x, c.a); }`,
  });
  composer.addPass(gtao); composer.addPass(new OutputPass()); composer.addPass(grade); composer.addPass(smaa);

  const world = new THREE.Group(), furnRoot = new THREE.Group(), ceilRoot = new THREE.Group(), labelRoot = new THREE.Group(), lampRoot = new THREE.Group(), hiRoot = new THREE.Group(), vastuRoot = new THREE.Group();
  scene.add(world, furnRoot, ceilRoot, labelRoot, lampRoot, hiRoot, vastuRoot);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat('#b7bfa6', { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.16; ground.receiveShadow = true; scene.add(ground);
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  let plan = null, info = { rooms: [] }, rooms = [], B = null, mode = 'plan', evening = false, diag = 15, showVastu = false;
  const orbit = { theta: 0, phi: 0.02, r: 20, target: new THREE.Vector3() };
  const eye = { x: 0, z: 0, y: 1.5, yaw: 0, pitch: -0.06, fov: 72 };
  let views = [], viewIdx = 0, focus = null, tween = null, eyeTween = null;
  let placing = null, placingOpts = null, ghost = null, sel = null, dragFurn = null, recording = false, moveMode = false, holdT = 0;
  const eyeMode = () => mode === 'room' || mode === 'front' || mode === 'walk' || recording === 'inside';
  let solids = [], nav = null, walkPath = null, curRoom = null, paused = false;
  const vel = { x: 0, z: 0 }, keys = new Set(), stick = { x: 0, y: 0 }; let bob = 0;

  function resize() {
    if (recording) return;
    const w = host.clientWidth || 300, h = host.clientHeight || 200;
    renderer.setSize(w, h, false); cvs.style.width = w + 'px'; cvs.style.height = h + 'px';
    composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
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
      wallMats.set(k, new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : color, map: tex?.map || null, bumpMap: tex?.bump || null, bumpScale: finish === 'texture' ? 0.6 : 1.5, roughness: finish === 'paint' ? 0.9 : 0.8, envMapIntensity: 0.4 }));
    }
    return { m: wallMats.get(k), tile: WALL_TILE[finish] || 1 };
  }

  function build(p, roomInfo) {
    plan = p; info = roomInfo; rooms = roomInfo.rooms; B = bounds(p);
    diag = Math.hypot(B.w, B.h) || 10;
    clear(world); clear(ceilRoot); clear(labelRoot); clear(lampRoot); wallMats.clear(); solids = [];
    const H = plan.wallH, wallH = mode === 'orbit' && !recording ? Math.min(H, 1.2) : H;
    const capMat = mat('#24221f', { roughness: 0.9 }), endMat = mat(plan.finishes.exterior || '#e9e2d6', { roughness: 0.9 });
    const skirtMat = mat('#d6cfc3', { roughness: 0.6 });
    const pl = new THREE.Mesh(new THREE.BoxGeometry(B.w + 0.6, 0.16, B.h + 0.6), mat('#c9c2b6', { roughness: 0.95 }));
    pl.position.set(B.cx, -0.08, B.cy); pl.receiveShadow = true; world.add(pl);
    for (const w of plan.walls) {
      const L = wallLen(w); if (L < 0.05) continue;
      const ux = (w.x2 - w.x1) / L, uz = (w.y2 - w.y1) / L, ext = w.t / 2, nx = -uz, nz = ux;
      const sx = w.x1 - ux * ext, sz = w.y1 - uz * ext, ang = -Math.atan2(uz, ux);
      const { pieces, ops } = wallPieces(w, plan.openings, H);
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
          const top = y1 >= H - 0.01 || y1 >= wallH - 0.01;
          const m = new THREE.Mesh(geo, [endMat, endMat, top ? capMat : endMat, endMat, plus.m, minus.m]);
          m.position.set(sx + ux * mid, (y0 + y1) / 2, sz + uz * mid); m.rotation.y = ang;
          m.castShadow = true; m.receiveShadow = true; m.userData.sides = [sm[1], sm[2]]; world.add(m);
          if (pc0.y0 < 1.0) solids.push({ x1: sx + ux * pa, z1: sz + uz * pa, x2: sx + ux * pb, z2: sz + uz * pb, r: w.t / 2 });
          if (y0 === 0) for (const [sgn, key] of [[1, sm[1]], [-1, sm[2]]]) {
            if (!key || key === 'out') continue;
            const sk = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, 0.012), skirtMat);
            sk.position.set(sx + ux * mid + nx * sgn * (w.t / 2 + 0.006), 0.045, sz + uz * mid + nz * sgn * (w.t / 2 + 0.006)); sk.rotation.y = ang; sk.receiveShadow = true; world.add(sk);
          }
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
        else { if (o.top <= wallH) box(g, len, 0.02, w.t + 0.01, '#d9d2c6', 0, o.top - 0.01, 0); }
        const pick = new THREE.Mesh(new THREE.BoxGeometry(len, Math.max(0.1, Math.min(o.top, wallH) - o.sill), w.t + 0.1), new THREE.MeshBasicMaterial({ visible: false }));
        pick.position.y = (Math.min(o.top, wallH) - o.sill) / 2; g.add(pick);
      }
    }
    const lightMat = mat('#fffaf0', { emissive: '#fff4dc', emissiveIntensity: 2 });
    for (const r of rooms) {
      const f = roomFinish(plan, r.key), tile = (FLOOR_TILE[f.floor] || 1.2) * (['vitrified', 'marble', 'granite', 'kota'].includes(f.floor) ? f.tile / 0.6 : 1);
      const tx = floorTexture(f.floor, f.floorColor);
      const fm = new THREE.MeshStandardMaterial({ map: tx.map, bumpMap: tx.bump, bumpScale: 1.2, roughness: FLOOR_ROUGH[f.floor] ?? 0.4, envMapIntensity: 1 });
      const cm = mat(f.ceilColor, { side: THREE.DoubleSide, roughness: 1 });
      for (const rc of r.rects) {
        const fl = new THREE.Mesh(rectGeo(rc, 0.002, tile), fm); fl.receiveShadow = true; fl.userData.room = r.key; world.add(fl);
        const c = new THREE.Mesh(rectGeo(rc, H, 1), cm); c.castShadow = true; c.receiveShadow = true; c.userData.ceil = r.key; ceilRoot.add(c);
      }
      const rc = r.rects.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0];
      if (rc) buildCeiling(rc, H, f, cm, lightMat, r.key);
      if (r.name) { const s = labelSprite(r.name); s.position.set(r.px, 1.6, r.py); labelRoot.add(s); }
    }
    rooms.slice().sort((a, b) => b.area - a.area).slice(0, 10).forEach(r => { const l = new THREE.PointLight(0xffd6a0, 6, 9, 1.4); l.position.set(r.px, H - 0.35, r.py); lampRoot.add(l); });
    const s = Math.max(B.w, B.h) * 0.75 + 3;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 140 }); sun.shadow.camera.updateProjectionMatrix();
    // a lower, warm sun so light falls through the windows onto the floors
    sun.position.set(B.cx - diag * 0.85, diag * 0.62 + 4, B.cy - diag * 0.6); sun.target.position.set(B.cx, 0, B.cy);
    buildFurn(); buildVastu(); highlight(); applyLook();
    if (!orbit.init) { cam.fov = 35; cam.updateProjectionMatrix(); orbit.target.set(B.cx, 0, B.cy); orbit.r = fitRadius(B.w + 1, B.h + 1, false); orbit.init = true; }
  }
  // Ceiling designs: plain, false ceiling with cove light, wooden battens, coffered grid.
  function buildCeiling(rc, H, f, cm, lightMat, key) {
    const g = new THREE.Group(); g.userData.ceil = key; ceilRoot.add(g);
    const add = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; b.userData.ceil = key; g.add(b); return b; };
    const cx = rc.x + rc.w / 2, cz = rc.y + rc.h / 2;
    const lights = []; let lightY = H - 0.006;
    if (f.ceiling === 'cove' && rc.w > 2 && rc.h > 2) {
      const bw = Math.min(0.6, Math.min(rc.w, rc.h) / 4), drop = 0.28, y = H - drop / 2;
      add(rc.w, drop, bw, cx, y, rc.y + bw / 2, cm); add(rc.w, drop, bw, cx, y, rc.y + rc.h - bw / 2, cm);
      add(bw, drop, rc.h - 2 * bw, rc.x + bw / 2, y, cz, cm); add(bw, drop, rc.h - 2 * bw, rc.x + rc.w - bw / 2, y, cz, cm);
      const glow = mat('#fff1d6', { emissive: '#ffcf8a', emissiveIntensity: 1.6 });
      add(rc.w - 2 * bw, 0.03, 0.03, cx, H - 0.06, rc.y + bw + 0.02, glow); add(rc.w - 2 * bw, 0.03, 0.03, cx, H - 0.06, rc.y + rc.h - bw - 0.02, glow);
      add(0.03, 0.03, rc.h - 2 * bw, rc.x + bw + 0.02, H - 0.06, cz, glow); add(0.03, 0.03, rc.h - 2 * bw, rc.x + rc.w - bw - 0.02, H - 0.06, cz, glow);
      lightY = H - drop - 0.006;
      const n = Math.max(2, Math.round((rc.w + rc.h) / 1.4));
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, per = 2 * (rc.w + rc.h - 4 * bw), d = t * per, wI = rc.w - 2 * bw, hI = rc.h - 2 * bw; let px, pz; if (d < wI) { px = rc.x + bw + d; pz = rc.y + bw / 2; } else if (d < wI + hI) { px = rc.x + rc.w - bw / 2; pz = rc.y + bw + d - wI; } else if (d < 2 * wI + hI) { px = rc.x + rc.w - bw - (d - wI - hI); pz = rc.y + rc.h - bw / 2; } else { px = rc.x + bw / 2; pz = rc.y + rc.h - bw - (d - 2 * wI - hI); } lights.push([px, pz]); }
    } else if (f.ceiling === 'wood') {
      const wood = mat('#8a5a3c', { roughness: 0.55 }), along = rc.w >= rc.h, n = Math.floor((along ? rc.w : rc.h) / 0.32);
      for (let i = 1; i < n; i++) { const t = i / n; if (along) add(0.06, 0.08, rc.h - 0.04, rc.x + rc.w * t, H - 0.04, cz, wood); else add(rc.w - 0.04, 0.08, 0.06, cx, H - 0.04, rc.y + rc.h * t, wood); }
      lightY = H - 0.085;
    } else if (f.ceiling === 'coffered') {
      const beam = mat(f.ceilColor, { roughness: 1 }), nx = Math.max(2, Math.round(rc.w / 1.2)), nz = Math.max(2, Math.round(rc.h / 1.2));
      for (let i = 1; i < nx; i++) add(0.14, 0.18, rc.h, rc.x + rc.w * i / nx, H - 0.09, cz, beam);
      for (let j = 1; j < nz; j++) add(rc.w, 0.18, 0.14, cx, H - 0.09, rc.y + rc.h * j / nz, beam);
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) lights.push([rc.x + rc.w * (i + 0.5) / nx, rc.y + rc.h * (j + 0.5) / nz]);
    }
    if (!lights.length) { const nx = Math.max(1, Math.round(rc.w / 1.8)), nz = Math.max(1, Math.round(rc.h / 1.8)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) lights.push([rc.x + rc.w * (i + 0.5) / nx, rc.y + rc.h * (j + 0.5) / nz]); }
    for (const [px, pz] of lights) { const dl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 18), lightMat); dl.position.set(px, lightY, pz); g.add(dl); }
  }
  // Walkable grid: walls and furniture are blocked; doorways are open.
  function buildNav() {
    if (!B) return;
    const cs = 0.1, ox = B.x0 - 8, oy = B.y0 - 8, nx = Math.ceil((B.w + 16) / cs), ny = Math.ceil((B.h + 16) / cs);
    const block = new Uint8Array(nx * ny), R = 0.24;
    const mark = (x0, z0, x1, z1, test) => { const i0 = Math.max(0, Math.floor((x0 - ox) / cs)), i1 = Math.min(nx - 1, Math.ceil((x1 - ox) / cs)), j0 = Math.max(0, Math.floor((z0 - oy) / cs)), j1 = Math.min(ny - 1, Math.ceil((z1 - oy) / cs)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (test(ox + (i + 0.5) * cs, oy + (j + 0.5) * cs)) block[j * nx + i] = 1; };
    for (const s of solids) {
      const dx = s.x2 - s.x1, dz = s.z2 - s.z1, L2 = dx * dx + dz * dz || 1e-9, rr = s.r + R;
      mark(Math.min(s.x1, s.x2) - rr, Math.min(s.z1, s.z2) - rr, Math.max(s.x1, s.x2) + rr, Math.max(s.z1, s.z2) + rr, (x, z) => { let k = ((x - s.x1) * dx + (z - s.z1) * dz) / L2; k = Math.max(0, Math.min(1, k)); return Math.hypot(x - s.x1 - dx * k, z - s.z1 - dz * k) < rr; });
    }
    for (const f of plan.furniture) {
      if (['rug', 'fan', 'ac', 'plant', 'floor_lamp'].includes(f.type)) continue;
      const sz = CATALOG[f.type]?.size(itemOpts(f.type, f.o)) || [0.5, 0.5], c = Math.cos(f.rot || 0), sn = Math.sin(f.rot || 0), hw = sz[0] / 2 + R * 0.6, hd = sz[1] / 2 + R * 0.6, ext = Math.hypot(hw, hd);
      mark(f.x - ext, f.z - ext, f.x + ext, f.z + ext, (x, z) => { const lx = (x - f.x) * c - (z - f.z) * sn, lz = (x - f.x) * sn + (z - f.z) * c; return Math.abs(lx) < hw && Math.abs(lz) < hd; });
    }
    nav = { cs, ox, oy, nx, ny, block };
  }
  const navCell = (x, z) => { if (!nav) return -1; const i = Math.floor((x - nav.ox) / nav.cs), j = Math.floor((z - nav.oy) / nav.cs); return i < 0 || j < 0 || i >= nav.nx || j >= nav.ny ? -1 : j * nav.nx + i; };
  const free = (x, z) => { const c = navCell(x, z); return c >= 0 && !nav.block[c]; };
  function lineFree(ax, az, bx, bz) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.05); for (let k = 0; k <= n; k++) if (!free(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false; return true; }
  function findPath(sx, sz, tx, tz) {
    if (!nav) return null;
    const { nx, ny, cs, ox, oy, block } = nav;
    let s = navCell(sx, sz), t = navCell(tx, tz); if (s < 0 || t < 0) return null;
    const nearestFree = c => { if (!block[c]) return c; const ci = c % nx, cj = (c / nx) | 0; for (let r = 1; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const i = ci + di, j = cj + dj; if (i >= 0 && j >= 0 && i < nx && j < ny && !block[j * nx + i]) return j * nx + i; } return -1; };
    s = nearestFree(s); t = nearestFree(t); if (s < 0 || t < 0) return null;
    const g = new Float32Array(nx * ny).fill(Infinity), from = new Int32Array(nx * ny).fill(-1), closed = new Uint8Array(nx * ny);
    const heap = [], push = (c, f) => { heap.push([f, c]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const ti = t % nx, tj = (t / nx) | 0, h = c => { const dx = Math.abs(c % nx - ti), dy = Math.abs(((c / nx) | 0) - tj); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    g[s] = 0; push(s, h(s)); let n = 0;
    while (heap.length && n++ < 120000) {
      const [, c] = pop(); if (c === t) break; if (closed[c]) continue; closed[c] = 1;
      const ci = c % nx, cj = (c / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
        const k = j * nx + i; if (block[k] || closed[k]) continue; if (di && dj && (block[cj * nx + i] || block[j * nx + ci])) continue;
        const ng = g[c] + (di && dj ? 1.414 : 1); if (ng < g[k]) { g[k] = ng; from[k] = c; push(k, ng + h(k)); }
      }
    }
    if (from[t] < 0 && s !== t) return null;
    const cells = []; for (let c = t; c >= 0; c = from[c]) { cells.push(c); if (c === s) break; } cells.reverse();
    const pts = cells.map(c => [ox + (c % nx + 0.5) * cs, oy + (((c / nx) | 0) + 0.5) * cs]);
    pts[0] = [sx, sz]; if (free(tx, tz)) pts[pts.length - 1] = [tx, tz];
    const out = [pts[0]]; let i = 0;
    while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !lineFree(pts[i][0], pts[i][1], pts[j][0], pts[j][1])) j--; out.push(pts[j]); i = j; }
    return out;
  }
  function buildFurn() {
    clear(furnRoot);
    for (const f of plan.furniture) {
      if (!CATALOG[f.type]) continue;
      const g = buildFurniture(f.type, f.o, { H: plan.wallH }); g.position.set(f.x, 0, f.z); g.rotation.y = f.rot || 0;
      if (f.type === 'fan' || f.type === 'ac') g.userData.high = true;
      g.userData.fid = f.id; furnRoot.add(g);
    }
    if (ghost) furnRoot.add(ghost);
    buildNav(); applyVis();
  }
  function applyVis() {
    for (const c of furnRoot.children) if (c.userData.high) c.visible = eyeMode() || !!recording;
    labelRoot.visible = mode === 'orbit' && !recording;
  }
  function buildVastu() {
    clear(vastuRoot); vastuRoot.visible = showVastu;
    if (!showVastu || !B) return;
    const col = { 'North-east': '#3b82c4', East: '#5fa35f', 'South-east': '#e0722f', South: '#c94b4b', 'South-west': '#8a5a3c', West: '#7f8c9a', 'North-west': '#b0b7bf', North: '#4fa3a5', Centre: '#e2c044' };
    const cw = B.w / 3, chh = B.h / 3;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = B.x0 + cw * (i + 0.5), y = B.y0 + chh * (j + 0.5), z = i === 1 && j === 1 ? 'Centre' : zoneOf(plan, x, y);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(cw - 0.06, chh - 0.06), new THREE.MeshBasicMaterial({ color: col[z] || '#999', transparent: true, opacity: 0.3, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, y); vastuRoot.add(m);
      const s = labelSprite(z); s.position.set(x, 0.4, y); s.scale.multiplyScalar(0.9); vastuRoot.add(s);
    }
  }
  function highlight() {
    clear(hiRoot);
    if (!sel || !plan) return;
    if (sel.kind === 'item') { const g = furnRoot.children.find(c => c.userData.fid === sel.id); if (g) hiRoot.add(new THREE.BoxHelper(g, 0xe2603b)); }
    else if (sel.kind === 'opening') { let g = null; world.traverse(o => { if (o.userData.oid === sel.id) g = o; }); if (g) hiRoot.add(new THREE.BoxHelper(g, 0xe2603b)); }
    else if (sel.kind === 'room' && !eyeMode()) { const r = rooms.find(r => r.key === sel.id); if (r) for (const rc of r.rects) { const m = new THREE.Mesh(rectGeo(rc, 0.02, 1), new THREE.MeshBasicMaterial({ color: 0xe2603b, transparent: true, opacity: 0.18, depthWrite: false })); hiRoot.add(m); } }
  }
  function applyLook() {
    const inside = eyeMode() && mode !== 'front';
    ceilRoot.visible = inside; lampRoot.visible = evening;
    amb.intensity = inside ? (evening ? 0.12 : 0.3) : 0; amb.color.set(0xffefdc);
    hemi.intensity = evening ? 0.25 : (inside ? 0.38 : 0.7); hemi.color.set(evening ? 0x8aa0c8 : 0xfff6ea); hemi.groundColor.set(evening ? 0x3a3028 : 0x9c7f62);
    sun.intensity = evening ? 0.12 : inside ? 4.2 : 3.4; sun.color.set(evening ? 0xb8c4ff : 0xffdcb0);
    scene.environmentIntensity = evening ? 0.12 : inside ? 0.62 : 0.55;
    scene.background = new THREE.Color(evening ? 0x1c2333 : 0xe4e9ea);
    renderer.toneMappingExposure = evening ? 1.2 : inside ? 1.08 : 1.0;
    applyVis();
  }
  function fitRadius(w, h, angled = true) {
    const vf = cam.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
    const need = Math.max(h / (2 * Math.tan(vf / 2)), w / (2 * Math.tan(hf / 2)));
    return need * (angled ? 1.05 : 1.04) + (angled ? 1.5 : plan?.wallH || 3);
  }
  function goOrbit(target, r, theta, phi, ms = 600) { tween = { from: { t: orbit.target.clone(), r: orbit.r, th: orbit.theta, ph: orbit.phi }, to: { t: target, r, th: theta ?? orbit.theta, ph: phi ?? orbit.phi }, t0: performance.now(), ms }; }
  function goEye(v, ms = 650) { eyeTween = { from: { ...eye }, to: { ...eye, ...v }, t0: performance.now(), ms }; }

  // Eye-level views of a room: standing just inside each doorway and in each corner,
  // aimed at the room's centre, best (most open) views first.
  function roomViews(key) {
    const r = rooms.find(r => r.key === key); if (!r) return [];
    const rc = r.rects.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0];
    const tx = rc ? rc.x + rc.w / 2 : r.px, tz = rc ? rc.y + rc.h / 2 : r.py;
    const blocked = (x, z, pad = 0.25) => plan.furniture.some(f => { if (['rug', 'fan', 'ac'].includes(f.type)) return false; const sz = CATALOG[f.type]?.size(itemOpts(f.type, f.o)) || [0.5, 0.5]; const q = Math.round((f.rot || 0) / (Math.PI / 2)) % 2; const [fw, fd] = q ? [sz[1], sz[0]] : sz; return Math.abs(f.x - x) < fw / 2 + pad && Math.abs(f.z - z) < fd / 2 + pad; });
    const depth = (x, z, yaw) => { const dx = -Math.sin(yaw), dz = -Math.cos(yaw); let d = 0; while (d < 15 && roomAt(x + dx * d, z + dz * d) === key) d += 0.1; return d; };
    const cands = [];
    const add = (x, z, label, bonus = 0) => { if (roomAt(x, z) !== key || blocked(x, z)) return; const yaw = Math.atan2(-(tx - x), -(tz - z)); const dd = depth(x, z, yaw); if (dd < 1.2) return; cands.push({ x, z, yaw, label, score: dd + bonus }); };
    for (const o of plan.openings) {
      if (o.type === 'window') continue;
      const w = plan.walls.find(w => w.id === o.wall); if (!w) continue;
      const L = wallLen(w), ux = (w.x2 - w.x1) / L, uz = (w.y2 - w.y1) / L, nx = -uz, nz = ux, cx = w.x1 + ux * o.pos, cz = w.y1 + uz * o.pos, d = w.t / 2 + 0.3;
      for (const s of [1, -1]) if (roomAt(cx + nx * s * d, cz + nz * s * d) === key) {
        // stand a little in and to the latch side so an open door leaf is beside you, not in front
        const off = o.type === 'door' ? Math.min(0.3, o.w / 3) : 0;
        add(cx + nx * s * (w.t / 2 + 0.9) + ux * off, cz + nz * s * (w.t / 2 + 0.9) + uz * off, 'From the door', 0.6);
      }
    }
    if (rc) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) for (const m of [0.45, 0.8, 1.2]) { if (m > Math.min(rc.w, rc.h) / 2) break; const n0 = cands.length; add(rc.x + (a ? rc.w - m : m), rc.y + (b ? rc.h - m : m), 'From a corner'); if (cands.length > n0) break; }
    cands.sort((p, q) => q.score - p.score);
    const out = [];
    for (const c of cands) if (out.every(o => Math.hypot(o.x - c.x, o.z - c.z) > 0.8)) out.push(c);
    if (!out.length) out.push({ x: r.px, z: r.py, yaw: 0, label: 'Centre' });
    return out.slice(0, 5);
  }
  function setMode(m, opt) {
    const was = mode; const wasWalls = plan ? (was === 'orbit') : null; mode = m;
    tween = null; eyeTween = null;
    if (m === 'room') {
      focus = opt?.key ?? opt; views = roomViews(focus); viewIdx = Math.min(opt?.view || 0, views.length - 1);
      const v = views[viewIdx]; cam.fov = 72; const small = rooms.find(r => r.key === focus)?.area < 6; if (small) cam.fov = 85;
      if (was === 'room') goEye({ x: v.x, z: v.z, yaw: v.yaw, pitch: -0.06 }); else Object.assign(eye, { x: v.x, z: v.z, yaw: v.yaw, pitch: -0.06 });
    } else if (m === 'walk') {
      focus = null; walkPath = null; vel.x = vel.z = 0; cam.fov = 70;
      if (!(was === 'room' || was === 'front')) { const h = hooks.walkStart?.(); if (h) Object.assign(eye, { x: h.x, z: h.z, yaw: h.yaw, pitch: -0.04 }); else Object.assign(eye, { x: B.cx, z: B.cy, yaw: 0, pitch: -0.04 }); }
      if (opt?.to) { const p = findPath(eye.x, eye.z, opt.to.x, opt.to.z); if (p) walkPath = p.slice(1); }
    } else if (m === 'front') {
      focus = null; const h = hooks.frontView?.();
      if (h) Object.assign(eye, { x: h.x, z: h.z, yaw: h.yaw, pitch: 0.04 }); else Object.assign(eye, { x: B.cx, z: B.y1 + 6, yaw: 0, pitch: 0.04 });
      cam.fov = 60;
    } else {
      focus = null; cam.fov = m === 'plan' ? 35 : 45; cam.updateProjectionMatrix();
      if (m === 'plan' && B) { orbit.target.set(B.cx, 0, B.cy); orbit.theta = 0; orbit.phi = 0.02; orbit.r = fitRadius(B.w + 1, B.h + 1, false); }
      if (m === 'orbit' && B) { orbit.target.set(B.cx, 0, B.cy); orbit.theta = -0.6; orbit.phi = 0.85; orbit.r = fitRadius(B.w, B.h); }
    }
    cam.updateProjectionMatrix();
    if (plan && (wasWalls !== (m === 'orbit'))) build(plan, info); else applyLook();
    if (sel) highlight();
    hooks.onMode?.(m, focus, viewIdx, views.length);
  }
  function stepWalk(dt) {
    if (mode !== 'walk') return;
    let fx = 0, fz = 0;
    if (keys.has('w') || keys.has('arrowup')) fz += 1; if (keys.has('s') || keys.has('arrowdown')) fz -= 1;
    if (keys.has('a')) fx -= 1; if (keys.has('d')) fx += 1;
    if (keys.has('arrowleft')) eye.yaw += 1.6 * dt; if (keys.has('arrowright')) eye.yaw -= 1.6 * dt;
    fx += stick.x; fz += -stick.y;
    let tvx = 0, tvz = 0;
    const sp = 1.7 * (keys.has('shift') ? 1.7 : 1);
    if (fx || fz) {
      walkPath = null;
      const sn = Math.sin(eye.yaw), cs = Math.cos(eye.yaw), m = Math.min(1, Math.hypot(fx, fz));
      const dx = -sn * fz + cs * fx, dz = -cs * fz - sn * fx, l = Math.hypot(dx, dz) || 1;
      tvx = dx / l * sp * m; tvz = dz / l * sp * m;
    } else if (walkPath?.length) {
      const [px, pz] = walkPath[0], dx = px - eye.x, dz = pz - eye.z, d = Math.hypot(dx, dz);
      if (d < 0.12) { walkPath.shift(); if (!walkPath.length) { walkPath = null; hooks.onArrive?.(); } }
      else {
        const slow = walkPath.length === 1 ? Math.min(1, d / 0.8) : 1;
        tvx = dx / d * 1.5 * slow; tvz = dz / d * 1.5 * slow;
        let want = Math.atan2(-dx, -dz) - eye.yaw; while (want > Math.PI) want -= 2 * Math.PI; while (want < -Math.PI) want += 2 * Math.PI;
        eye.yaw += want * Math.min(1, dt * 4); eye.pitch += (-0.04 - eye.pitch) * Math.min(1, dt * 3);
      }
    }
    const a = Math.min(1, dt * 7); vel.x += (tvx - vel.x) * a; vel.z += (tvz - vel.z) * a;
    const nx = eye.x + vel.x * dt, nz = eye.z + vel.z * dt;
    if (free(nx, eye.z) || !nav) eye.x = nx; else vel.x = 0;
    if (free(eye.x, nz) || !nav) eye.z = nz; else vel.z = 0;
    const spd = Math.hypot(vel.x, vel.z); bob += dt * spd * 6;
    const r = roomAt(eye.x, eye.z), key = r && r !== 'out' ? r : null;
    if (key !== curRoom) { curRoom = key; hooks.onRoom?.(key); }
  }
  function updateCamera() {
    if (eyeMode() && !recording) {
      if (eyeTween) {
        const k = Math.min(1, (performance.now() - eyeTween.t0) / eyeTween.ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        let dy = eyeTween.to.yaw - eyeTween.from.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
        eye.x = eyeTween.from.x + (eyeTween.to.x - eyeTween.from.x) * e; eye.z = eyeTween.from.z + (eyeTween.to.z - eyeTween.from.z) * e;
        eye.yaw = eyeTween.from.yaw + dy * e; eye.pitch = eyeTween.from.pitch + (eyeTween.to.pitch - eyeTween.from.pitch) * e;
        if (k >= 1) eyeTween = null;
      }
      let y = mode === 'front' ? 1.6 : eye.y;
      if (mode === 'walk') y += Math.sin(bob) * 0.012;
      cam.up.set(0, 1, 0); cam.position.set(eye.x, y, eye.z); cam.rotation.set(eye.pitch, eye.yaw, 0);
      return;
    }
    if (tween) {
      const k = Math.min(1, (performance.now() - tween.t0) / tween.ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      orbit.target.lerpVectors(tween.from.t, tween.to.t, e); orbit.r = tween.from.r + (tween.to.r - tween.from.r) * e;
      let dth = tween.to.th - tween.from.th; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
      orbit.theta = tween.from.th + dth * e; orbit.phi = tween.from.ph + (tween.to.ph - tween.from.ph) * e;
      if (k >= 1) tween = null;
    }
    const { theta, phi, r, target } = orbit;
    cam.position.set(target.x + r * Math.sin(phi) * Math.sin(theta), target.y + r * Math.cos(phi), target.z + r * Math.sin(phi) * Math.cos(theta));
    cam.up.set(0, 1, 0); if (phi < 0.05) cam.up.set(-Math.sin(theta), 0, -Math.cos(theta));
    cam.lookAt(target);
  }

  // ---------- input ----------
  const pts = new Map(); let pinch = null, down = null, lastTap = 0;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function setRay(e) { const r = cvs.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam); }
  function floorHit(e) { setRay(e); const p = new THREE.Vector3(); return ray.ray.intersectPlane(floorPlane, p) ? p : null; }
  function pick(e) {
    setRay(e);
    const hits = ray.intersectObjects([...furnRoot.children.filter(c => c.userData.fid && c.visible), world, ...(ceilRoot.visible ? [ceilRoot] : [])], true);
    for (const h of hits) {
      let vis = h.object, hidden = false; while (vis) { if (!vis.visible) { hidden = true; break; } vis = vis.parent; } if (hidden) continue;
      let o = h.object;
      while (o) { if (o.userData.fid) return { kind: 'item', id: o.userData.fid }; if (o.userData.oid) return { kind: 'opening', id: o.userData.oid }; o = o.parent; }
      if (h.object.userData.room) return { kind: 'room', id: h.object.userData.room, part: 'floor' };
      if (h.object.userData.sides) { const mi = h.face?.materialIndex; const k = mi === 4 ? h.object.userData.sides[0] : mi === 5 ? h.object.userData.sides[1] : null; if (k && k !== 'out') return { kind: 'room', id: k, part: 'wall' }; if (k === 'out') return { kind: 'exterior' }; }
      if (ceilRoot.visible && focus) return { kind: 'room', id: focus, part: 'ceiling' };
    }
    return null;
  }
  cvs.addEventListener('contextmenu', e => e.preventDefault());
  cvs.addEventListener('pointerdown', e => {
    cvs.focus({ preventScroll: true }); cvs.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; down = null; return; }
    down = { x: e.clientX, y: e.clientY, t: performance.now(), btn: e.button, shift: e.shiftKey, moved: false };
    eyeTween = null; tween = null;
    clearTimeout(holdT);
    if (!placing && sel?.kind === 'item' && e.button === 0) {
      const h = pick(e);
      if (h?.kind === 'item' && h.id === sel.id) {
        const p = floorHit(e), f = plan.furniture.find(x => x.id === h.id);
        if (p && f) {
          const grab = { f, dx: f.x - p.x, dz: f.z - p.z };
          // plain drag = look around; move the item only in Move mode or after holding still on it
          if (moveMode) dragFurn = grab;
          else { const d0 = down; holdT = setTimeout(() => { if (down === d0 && !d0.moved) { dragFurn = grab; hooks.onGrab?.(true); } }, 320); }
        }
      }
    }
  });
  cvs.addEventListener('pointermove', e => {
    if (placing && ghost) { const p = floorHit(e); if (p) { ghost.position.set(snap(p.x), 0, snap(p.z)); ghost.visible = true; } }
    const prev = pts.get(e.pointerId); if (!prev) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      if (eyeMode()) { cam.fov = clamp(cam.fov * pinch.d / Math.max(d, 1), 35, 95); cam.updateProjectionMatrix(); }
      else { orbit.r = clamp(orbit.r * (pinch.d / Math.max(d, 1)) ** 1.6, 1.5, 150); pan(cx - pinch.cx, cy - pinch.cy); }
      pinch = { d, cx, cy }; return;
    }
    if (!down) return;
    if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 5) { down.moved = true; if (!dragFurn) clearTimeout(holdT); }
    if (dragFurn) { const p = floorHit(e); if (p) { dragFurn.f.x = snap(p.x + dragFurn.dx); dragFurn.f.z = snap(p.z + dragFurn.dz); const g = furnRoot.children.find(c => c.userData.fid === dragFurn.f.id); if (g) g.position.set(dragFurn.f.x, 0, dragFurn.f.z); highlight(); } return; }
    if (eyeMode()) { eye.yaw += dx * 0.004; eye.pitch = clamp(eye.pitch + dy * 0.003, -1.0, 0.8); return; }
    if (down.btn === 2 || down.shift || mode === 'plan') pan(dx, dy);
    else { orbit.theta -= dx * 0.006; orbit.phi = clamp(orbit.phi - dy * 0.005, 0.15, 1.35); }
  });
  const up = e => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    clearTimeout(holdT);
    if (dragFurn) { const moved = down?.moved; dragFurn = null; hooks.onGrab?.(false); if (moved) { buildNav(); hooks.onChange?.('furniture'); } down = null; return; }
    if (down && !down.moved && performance.now() - down.t < 500) {
      const now = performance.now();
      if (now - lastTap < 350 && !placing && (mode === 'plan' || mode === 'orbit')) { const h = pick(e); if (h?.kind === 'room' || h?.kind === 'item') { const k = h.kind === 'room' ? h.id : roomAt(...(() => { const f = plan.furniture.find(f => f.id === h.id); return [f.x, f.z]; })()); if (k && k !== 'out') { hooks.onEnterRoom?.(k); lastTap = 0; down = null; return; } } }
      lastTap = now;
      if (mode === 'walk' && !placing) { const h = pick(e); if (!h || h.kind === 'room' || h.kind === 'exterior') { const p = floorHit(e); if (p) { const path = findPath(eye.x, eye.z, p.x, p.z); if (path) { walkPath = path.slice(1); hooks.onWalkTarget?.(p.x, p.z); } } down = null; return; } }
      click(e);
    }
    down = null;
  };
  cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up);
  cvs.addEventListener('wheel', e => { e.preventDefault(); if (eyeMode()) { cam.fov = clamp(cam.fov * Math.exp(e.deltaY * 0.0012), 35, 95); cam.updateProjectionMatrix(); return; } tween = null; orbit.r = clamp(orbit.r * Math.exp(e.deltaY * 0.0025), 1.5, 150); }, { passive: false });
  function pan(dx, dy) { const s = orbit.r * 0.0014, th = orbit.theta; const rx = Math.cos(th), rz = -Math.sin(th), fx = -Math.sin(th), fz = -Math.cos(th); orbit.target.x -= (rx * dx - fx * dy) * s; orbit.target.z -= (rz * dx - fz * dy) * s; }
  function click(e) {
    if (placing) {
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
      furnRoot.add(ghost);
    }
    hooks.onPlacing?.(type);
  }
  window.addEventListener('keydown', e => {
    if (e.target.closest?.('input,textarea,select')) return;
    const k = e.key.toLowerCase();
    if (placing && k === 'r' && ghost) ghost.rotation.y += Math.PI / 2;
    if (k === 'escape' && placing) setPlacing(null);
    if (mode === 'room' && (k === 'arrowright' || k === 'arrowleft')) { e.preventDefault(); api.nextView(k === 'arrowright' ? 1 : -1); }
    if (mode === 'walk' && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { keys.add(k); if (k.startsWith('arrow')) e.preventDefault(); }
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  const snap = v => Math.round(v * 20) / 20;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let last = performance.now(), tourFn = null;
  function draw() { if (hq) composer.render(); else renderer.render(scene, cam); }
  let fpsT = 0, fpsN = 0, slowStrikes = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (paused) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (tourFn) tourFn(now); else { stepWalk(dt); updateCamera(); }
    furnRoot.traverse(o => { if (o.userData.spin) o.rotation.y += dt * 4; });
    draw();
    // keep it smooth: drop the heavy lighting effect if the device can't keep up
    fpsT += dt; fpsN++;
    if (fpsT > 2) { const fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fps < 28 && !recording) { if (++slowStrikes >= 2) { slowStrikes = 0; if (hq) { hq = false; hooks.onQuality?.(false); } else if (renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); } } } else slowStrikes = 0; }
  }
  requestAnimationFrame(frame);

  function snapshot(w = 480, h = 300) {
    updateCamera(); draw();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), src = renderer.domElement, sr = src.width / src.height, dr = w / h;
    let sw = src.width, sh = src.height, sx = 0, sy = 0;
    if (sr > dr) { sw = sh * dr; sx = (src.width - sw) / 2; } else { sh = sw / dr; sy = (src.height - sh) / 2; }
    x.drawImage(src, sx, sy, sw, sh, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.72);
  }
  // A high-quality still of the current view.
  function photo(w = 1920, h = 1080) {
    const keepHq = hq, pr = renderer.getPixelRatio();
    recording = 'photo'; hq = true; clear(hiRoot);
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); composer.setPixelRatio(1); composer.setSize(w, h);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    gtao.updateGtaoMaterial({ samples: 24 });
    if (eyeMode()) { recording = false; updateCamera(); recording = 'photo'; } else updateCamera();
    composer.render();
    const url = renderer.domElement.toDataURL('image/jpeg', 0.92);
    recording = false; hq = keepHq; gtao.updateGtaoMaterial({ samples: 16 }); renderer.setPixelRatio(pr); resize(); highlight();
    return url;
  }
  // ---------- realistic photo: path tracing (real light bounces) on the current view ----------
  // Renders progressively into the canvas, then returns a JPEG. onProgress(fraction, samples).
  const PT_FILL = 0.5;
  async function pathTrace({ samples = 300, maxMs = 90000, onProgress, signal } = {}) {
    const PT = await import('three-gpu-pathtracer');
    tourFn = null; updateCamera(); recording = 'pt'; paused = true;
    const hidden = [];
    const hide = o => { if (o.visible) { o.visible = false; hidden.push(o); } };
    [labelRoot, hiRoot, vastuRoot].forEach(hide); if (ghost) hide(ghost);
    scene.traverse(o => { if (o.isMesh && o.material && !Array.isArray(o.material) && o.material.visible === false) hide(o); if (o.isSprite) hide(o); });
    const saved = { env: scene.environment, bg: scene.background, ei: scene.environmentIntensity, exp: renderer.toneMappingExposure, sun: sun.intensity, amb: amb.intensity, hemi: hemi.intensity };
    const sky = new PT.GradientEquirectTexture(256);
    sky.topColor.set(evening ? 0x0e1424 : 0x9fc0e6); sky.bottomColor.set(evening ? 0x1a1612 : 0xcdb999); sky.update();
    scene.environment = sky; scene.background = sky; scene.environmentIntensity = evening ? 0.15 : 2.0;
    sun.intensity = evening ? 0.05 : 4.0; renderer.toneMappingExposure = evening ? 1.4 : 1.3;
    // ceiling lights glow brighter in a photo
    const glowMats = new Set(); scene.traverseVisible(o => { const m = o.isMesh && o.material; if (m && !Array.isArray(m) && m.emissiveIntensity > 0.5 && m.emissive && m.emissive.getHex() !== 0) glowMats.add(m); });
    glowMats.forEach(m => { m.userData.ei = m.emissiveIntensity; m.emissiveIntensity *= 5; });
    // a real lens: focus on whatever is in the middle of the view, slight depth of field
    const pc = new PT.PhysicalCamera(cam.fov, cam.aspect, cam.near, cam.far);
    pc.position.copy(cam.position); pc.quaternion.copy(cam.quaternion); pc.up.copy(cam.up); pc.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(0, 0), cam); const hit = ray.intersectObjects([world, furnRoot], true).find(h => h.object.visible && h.object.material?.visible !== false);
    pc.focusDistance = hit ? hit.distance : 5; pc.fStop = eyeMode() ? 4.5 : 16; pc.apertureBlades = 6;
    // Give the tracer a flat copy of the scene: one mesh per material, geometry baked into world space.
    // (It keeps material ids on each geometry, so shared or multi-material geometry confuses it.)
    scene.updateMatrixWorld(true);
    const flat = new THREE.Scene(), made = []; let badN = 0;
    scene.traverseVisible(o => {
      if (o.isLight && !o.isAmbientLight && !o.isHemisphereLight && o.intensity > 0) {
        const L = o.clone(); L.position.setFromMatrixPosition(o.matrixWorld);
        if (o.target) { L.target = new THREE.Object3D(); L.target.position.setFromMatrixPosition(o.target.matrixWorld); flat.add(L.target); }
        flat.add(L); return;
      }
      if (!o.isMesh || o.isInstancedMesh) return;
      let g = o.geometry; if (!g?.attributes.position) return;
      if (!g.index) { const n = g.attributes.position.count, arr = n > 65535 ? new Uint32Array(n) : new Uint16Array(n); for (let i = 0; i < n; i++) arr[i] = i; g = g.clone(); g.setIndex(new THREE.BufferAttribute(arr, 1)); made.push(g); }
      const parts = Array.isArray(o.material) ? (g.groups.length ? g.groups : [{ start: 0, count: g.index.count, materialIndex: 0 }]).map(gr => [gr, o.material[gr.materialIndex]]) : [[{ start: 0, count: g.index.count }, o.material]];
      for (const [gr, m] of parts) {
        if (!m || m.visible === false) continue;
        const geo = new THREE.BufferGeometry();
        for (const k of ['position', 'normal', 'uv']) if (g.attributes[k]) geo.setAttribute(k, g.attributes[k].clone());
        const ia = g.index.array.slice(gr.start, gr.start + gr.count); geo.setIndex(new THREE.BufferAttribute(ia, 1));
        geo.applyMatrix4(o.matrixWorld); made.push(geo);
        // a single bad normal (NaN) poisons every path that touches it, so repair them
        const nA = geo.attributes.normal; if (nA) { const a = nA.array; for (let i = 0; i < a.length; i += 3) if (!(Number.isFinite(a[i]) && Number.isFinite(a[i + 1]) && Number.isFinite(a[i + 2])) || (a[i] === 0 && a[i + 1] === 0 && a[i + 2] === 0)) { a[i] = 0; a[i + 1] = 1; a[i + 2] = 0; badN++; } }
        const uA = geo.attributes.uv; if (uA) { const a = uA.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) a[i] = 0; }
        flat.add(new THREE.Mesh(geo, m));
      }
    });
    const pt = new PT.WebGLPathTracer(renderer);
    pt.tiles.set(2, 2); pt.filterGlossyFactor = 0.5; pt.minSamples = 1; pt.renderDelay = 0; pt.fadeDuration = 0; pt.bounces = 6; pt.transmissiveBounces = 4; pt.renderScale = 1;
    let url = null;
    try {
      await new Promise(r => setTimeout(r, 30));
      onProgress?.(0.03, 0); await new Promise(r => setTimeout(r, 30));
      if (badN) console.info('path tracer: repaired normals', badN);
      flat.environment = sky; flat.background = sky; flat.environmentIntensity = scene.environmentIntensity;
      // soft room light (like light bouncing off walls and the ceiling lights being on), one per room, invisible itself
      const H = plan?.wallH || 3;
      // only the room you stand in: every extra light in another room makes the picture grainier
      const here = eyeMode() ? roomAt(eye.x, eye.z) : null;
      if (here) for (const r of rooms) { if (r.key !== here || r.area < 1.5) continue; const rc = r.rects.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0]; const L = new THREE.PointLight(evening ? 0xffd9a8 : 0xfff1e2, PT_FILL * Math.min(r.area, 28) * (evening ? 1.6 : 1), 0, 2); L.position.set(rc.x + rc.w * 0.32, H - 0.9, rc.y + rc.h * 0.36); flat.add(L); }
      pt.setScene(flat, pc); onProgress?.(0.1, 0);
      const t0 = performance.now();
      await new Promise((resolve) => {
        const step = () => {
          if (signal?.aborted || pt.samples >= samples || performance.now() - t0 > maxMs) return resolve();
          pt.renderSample(); onProgress?.(0.1 + 0.9 * Math.min(1, Math.max(pt.samples / samples, (performance.now() - t0) / maxMs)), Math.floor(pt.samples));
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
      if (pt.samples >= 1) {
        // a light, edge-aware clean-up of the remaining grain
        try {
          const { FullScreenQuad } = await import('three/addons/postprocessing/Pass.js');
          const dq = new FullScreenQuad(new PT.DenoiseMaterial({ map: pt._pathTracer.target.texture, sigma: pt.samples < 64 ? 4 : 2.5, threshold: 0.06, kSigma: 1, premultipliedAlpha: renderer.getContextAttributes().premultipliedAlpha }));
          renderer.setRenderTarget(null); dq.render(renderer); dq.material.dispose(); dq.dispose();
        } catch (e) { console.warn('denoise skipped', e); }
        url = renderer.domElement.toDataURL('image/jpeg', 0.93);
      }
    } finally {
      // (this version's own dispose() has a bug, so free its parts directly)
      try { pt._quad?.dispose(); pt._quad?.material?.dispose(); pt._pathTracer?.dispose(); pt._lowResPathTracer?.dispose(); } catch { } sky.dispose();
      scene.environment = saved.env; scene.background = saved.bg; scene.environmentIntensity = saved.ei; renderer.toneMappingExposure = saved.exp; sun.intensity = saved.sun;
      hidden.forEach(o => o.visible = true);
      made.forEach(g => g.dispose()); glowMats.forEach(m => { m.emissiveIntensity = m.userData.ei; });
      recording = false; paused = false; applyLook(); highlight();
    }
    return url;
  }
  // ---------- tour: walk in from the front door and through every room ----------
  function tourPoses() {
    const fps = 30, poses = [];
    const front = hooks.frontView?.() || { x: B.cx, z: B.y1 + 6, yaw: 0 };
    const door = hooks.walkStart?.() || { x: B.cx, z: B.cy, yaw: front.yaw };
    // 1. aerial descent from the 3D plan to the front of the house
    const top = new THREE.Vector3(B.cx, fitRadius(B.w + 1, B.h + 1, false) * 0.9, B.cy + 0.01), fpos = new THREE.Vector3(front.x, 1.6, front.z);
    const look0 = new THREE.Vector3(B.cx, 0, B.cy), look1 = new THREE.Vector3(front.x - Math.sin(front.yaw) * 6, 1.4, front.z - Math.cos(front.yaw) * 6);
    const n0 = fps * 3.5;
    for (let i = 0; i <= n0; i++) { const k = i / n0, e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; const p = new THREE.Vector3().lerpVectors(top, fpos, e); p.y = top.y + (fpos.y - top.y) * e; const l = new THREE.Vector3().lerpVectors(look0, look1, e); poses.push({ p, look: l, fov: 40 + 30 * e }); }
    // 2. walk the route: front -> main door -> each room (ordered by distance), pausing to look around
    const named = rooms.filter(r => r.name).sort((a, b) => b.area - a.area).slice(0, 7);
    const targets = [];
    let cx = door.x, cz = door.z;
    const left = named.map(r => ({ r, v: roomViews(r.key)[0] })).filter(t => t.v);
    while (left.length) { left.sort((a, b) => Math.hypot(a.v.x - cx, a.v.z - cz) - Math.hypot(b.v.x - cx, b.v.z - cz)); const t = left.shift(); targets.push(t); cx = t.v.x; cz = t.v.z; }
    let pos = { x: front.x, z: front.z }, yaw = front.yaw;
    const walkTo = (tx, tz, speed = 1.3) => {
      const path = findPath(pos.x, pos.z, tx, tz) || [[pos.x, pos.z], [tx, tz]];
      const pts = []; for (let i = 0; i < path.length - 1; i++) { const [ax, az] = path[i], [bx, bz] = path[i + 1], d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.05)); for (let k = 0; k < n; k++) pts.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
      pts.push(path[path.length - 1]);
      let dist = 0; const step = speed / fps, cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = cum[cum.length - 1]; let idx = 0;
      for (dist = 0; dist <= total; dist += step) {
        while (idx < cum.length - 2 && cum[idx + 1] < dist) idx++;
        const k = (dist - cum[idx]) / ((cum[idx + 1] - cum[idx]) || 1), x = pts[idx][0] + (pts[idx + 1 < pts.length ? idx + 1 : idx][0] - pts[idx][0]) * k, z = pts[idx][1] + (pts[idx + 1 < pts.length ? idx + 1 : idx][1] - pts[idx][1]) * k;
        let ai = idx; while (ai < cum.length - 1 && cum[ai] < dist + 1.2) ai++;
        const ax = pts[ai][0] - x, az = pts[ai][1] - z;
        if (Math.hypot(ax, az) > 0.05) { let want = Math.atan2(-ax, -az) - yaw; while (want > Math.PI) want -= 2 * Math.PI; while (want < -Math.PI) want += 2 * Math.PI; yaw += want * 0.09; }
        poses.push({ x, z, yaw, pitch: -0.04, bob: dist, fov: 70 });
      }
      pos = { x: tx, z: tz };
    };
    const lookAround = (sec, baseYaw) => { const n = Math.round(sec * fps); let w = baseYaw - yaw; while (w > Math.PI) w -= 2 * Math.PI; while (w < -Math.PI) w += 2 * Math.PI; const y0 = yaw; for (let i = 0; i <= n; i++) { const k = i / n, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; poses.push({ x: pos.x, z: pos.z, yaw: y0 + w * Math.min(1, k * 3) + Math.sin(e * Math.PI) * 0.7, pitch: -0.05, fov: 72 }); } yaw = poses[poses.length - 1].yaw; };
    walkTo(door.x, door.z, 1.2);
    for (const t of targets) { walkTo(t.v.x, t.v.z); lookAround(2.2, t.v.yaw); if (poses.length > fps * 75) break; }
    return poses;
  }
  function applyPose(q) {
    cam.fov = q.fov || 70; cam.updateProjectionMatrix(); cam.up.set(0, 1, 0);
    if (q.look) { cam.position.copy(q.p); cam.lookAt(q.look); }
    else { cam.position.set(q.x, 1.55 + Math.sin((q.bob || 0) * 5.5) * 0.01, q.z); cam.rotation.set(q.pitch, q.yaw, 0); }
  }
  async function recordTour(onProgress, signal) {
    if (!plan) throw new Error('Nothing to film yet.');
    const W = 1280, Hh = 720, fps = 30;
    const saved = { mode, focus, views, viewIdx, eye: { ...eye }, orbit: { ...orbit, target: orbit.target.clone() }, fov: cam.fov };
    const restore = () => { paused = false; recording = false; Object.assign(eye, saved.eye); Object.assign(orbit, saved.orbit); views = saved.views; viewIdx = saved.viewIdx; focus = saved.focus; mode = saved.mode; renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); resize(); cam.fov = saved.fov; cam.updateProjectionMatrix(); build(plan, info); };
    paused = true; recording = 'inside'; clear(hiRoot); mode = 'walk';
    renderer.setPixelRatio(1); renderer.setSize(W, Hh, false); composer.setPixelRatio(1); composer.setSize(W, Hh); cam.aspect = W / Hh;
    build(plan, info); applyLook();
    let poses = tourPoses();
    if (window.__tourFrames) poses = poses.filter((_, i) => i % Math.ceil(poses.length / window.__tourFrames) === 0);
    try {
      // Preferred: render every frame offline and encode it, so the video is perfectly smooth on any device.
      let codec = null;
      if (window.VideoEncoder) for (const c of ['avc1.640028', 'avc1.4d0028', 'avc1.42001f', 'vp09.00.10.08']) { try { const r = await VideoEncoder.isConfigSupported({ codec: c, width: W, height: Hh, bitrate: 8e6, framerate: fps }); if (r.supported) { codec = c; break; } } catch { } }
      if (codec) {
        const { Muxer, ArrayBufferTarget } = await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.mjs');
        const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: codec.startsWith('avc') ? 'avc' : 'vp9', width: W, height: Hh }, fastStart: 'in-memory' });
        let encErr = null;
        const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { encErr = e; } });
        enc.configure({ codec, width: W, height: Hh, bitrate: 8e6, framerate: fps });
        for (let i = 0; i < poses.length; i++) {
          if (signal?.aborted) throw new Error('cancelled'); if (encErr) throw encErr;
          applyPose(poses[i]); furnRoot.traverse(o => { if (o.userData.spin) o.rotation.y += 4 / fps; }); draw();
          const vf = new VideoFrame(cvs, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
          enc.encode(vf, { keyFrame: i % 60 === 0 }); vf.close();
          if (i % 2 === 0 || enc.encodeQueueSize > 3) { onProgress?.(i / poses.length); await new Promise(r => setTimeout(r, 0)); }
          while (enc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 5));
        }
        await enc.flush(); enc.close(); muxer.finalize();
        restore();
        return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4' };
      }
      // Fallback: record the screen in real time.
      if (!window.MediaRecorder || !cvs.captureStream) throw new Error('This browser cannot make videos. Try Chrome or Edge.');
      const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
      const mime = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
      const rec = new MediaRecorder(cvs.captureStream(fps), mime ? { mimeType: mime, videoBitsPerSecond: 8e6 } : undefined);
      const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      const done = new Promise(r => rec.onstop = r);
      rec.start(250);
      const t0 = performance.now();
      await new Promise(res => { const tick = () => { if (signal?.aborted) return res(); const i = Math.floor((performance.now() - t0) / 1000 * fps); if (i >= poses.length) return res(); applyPose(poses[i]); draw(); onProgress?.(i / poses.length); requestAnimationFrame(tick); }; tick(); });
      rec.stop(); await done; restore();
      if (signal?.aborted) throw new Error('cancelled');
      const type = (mime || 'video/webm').split(';')[0];
      return { blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
    } catch (e) { restore(); throw e; }
  }

  const api = {
    build, setMode, setPlacing, recordTour, snapshot, photo, select, resize,
    get mode() { return mode; }, get focus() { return focus; }, get viewInfo() { return { idx: viewIdx, n: views.length, label: views[viewIdx]?.label || '' }; },
    get hq() { return hq; }, setHQ(v) { hq = v; },
    get pose() { return { x: eye.x, z: eye.z, yaw: eye.yaw, mode, path: walkPath }; },
    walkTo(x, z) { if (mode !== 'walk') setMode('walk'); const p = findPath(eye.x, eye.z, x, z); if (p) { walkPath = p.slice(1); return true; } return false; },
    setStick(x, y) { stick.x = x; stick.y = y; },
    refreshFurniture() { buildFurn(); highlight(); },
    setEvening(v) { evening = v; applyLook(); },
    setVastu(v) { showVastu = v; buildVastu(); },
    rotateGhost() { if (ghost) ghost.rotation.y += Math.PI / 2; },
    pathTrace, get _scene() { return scene; },
    setMoveMode(v) { moveMode = !!v; cvs.style.cursor = moveMode ? 'move' : ''; }, get moveMode() { return moveMode; },
    nextView(d = 1) { if (mode !== 'room' || !views.length) return; viewIdx = (viewIdx + d + views.length) % views.length; const v = views[viewIdx]; goEye({ x: v.x, z: v.z, yaw: v.yaw, pitch: -0.06 }); hooks.onMode?.(mode, focus, viewIdx, views.length); },
    resetView() { if (!B) return; if (mode === 'room') { setMode('room', { key: focus, view: viewIdx }); return; } setMode(mode); },
    zoom(f) { if (eyeMode()) { cam.fov = clamp(cam.fov / f, 35, 95); cam.updateProjectionMatrix(); return; } tween = null; orbit.r = clamp(orbit.r / f, 1.5, 150); },
  };
  return api;
}
