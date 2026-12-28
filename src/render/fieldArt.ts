// 전장 그림: 칸 경계 없이 이어지는 땅을 한 장으로 그린다.
// 1) 칸을 부드러운 높이·물 지도로 바꾸고 2) 비스듬히 내려다본 모습으로 굽고 3) 나무·집·다리를 얹는다.
// 규칙은 바꾸지 않는다. 길·다리·논밭·마을은 모두 평지 위의 그림이다.
import type { RegionId } from '../data/terrain';
import type { BattleState, Terrain } from '../battle/types';
import { FIELD_PACK, type PropName } from './fieldPack';
import { isNavalLayout } from '../battle/maps';
import { THEMES, type SkyId, type Theme, type ThemeId } from './fieldTheme';

export type Season = '봄' | '여름' | '가을' | '겨울';
export interface FieldLook { region: RegionId; season: Season; theme?: ThemeId; sky?: SkyId }
export interface PackImages { ground?: HTMLImageElement; water?: HTMLImageElement; props?: HTMLImageElement; scene?: HTMLImageElement }

/** 칸 크기에 곱하는 해상도. 휴대폰은 화면이 작으니 낮춰서 빨리 그린다 */
const S = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600 ? 1.25 : 2;
type RGB = [number, number, number];
type Pt = [number, number];
const rgb = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const step = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── 잡음: 256칸 표를 부드럽게 읽는다 ──
const N = 256;
const table = (() => { const r = rng(20261222), t = new Float32Array(N * N); for (let i = 0; i < t.length; i++) t[i] = r(); return t; })();
function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) * N, y1 = ((yi + 1) & 255) * N;
  const a = table[y0 + x0], b = table[y0 + x1], c = table[y1 + x0], d = table[y1 + x1];
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
}
const fbm = (x: number, y: number) => noise(x, y) * 0.5 + noise(x * 2.1 + 17, y * 2.1 + 5) * 0.3 + noise(x * 4.3 + 41, y * 4.3 + 29) * 0.2;

// ── 지역·계절의 빛깔 ──
type Tree = 'forest' | 'pine' | 'bamboo' | 'deadtree';
interface Palette { low: RGB; mid: RGB; high: RGB; dirt: RGB; rock: RGB; rockDark: RGB; leaf: RGB[]; water: RGB; deep: RGB; snow: number; crop: RGB; trees: Tree[] }
const REGION_LOOK: Record<RegionId, { low: number; mid: number; high: number; dirt: number; rock: number; rockDark: number; leaf: number[]; water: number; deep: number; trees: Tree[] }> = {
  plains: { low: 0x6f9447, mid: 0x8fae58, high: 0xb0bd6c, dirt: 0xb99b68, rock: 0xa39680, rockDark: 0x5f574d, leaf: [0x4f7a38, 0x63903f, 0x3f6a34], water: 0x7ba3a4, deep: 0x47757f, trees: ['forest', 'forest', 'pine'] },
  arid: { low: 0xb29a5c, mid: 0xc9ae70, high: 0xdcc48a, dirt: 0xc79a5e, rock: 0xc49a66, rockDark: 0x7c5836, leaf: [0x7d8a45, 0x8f944c, 0x6b7a3e], water: 0xa79b70, deep: 0x7d7a58, trees: ['deadtree', 'forest', 'pine'] },
  plateau: { low: 0x86904f, mid: 0xa3a463, high: 0xbdb47a, dirt: 0xb08f62, rock: 0x9c9184, rockDark: 0x524b47, leaf: [0x47693c, 0x567a42, 0x3a5a36], water: 0x79a6ad, deep: 0x3f7280, trees: ['pine', 'pine', 'forest'] },
  basin: { low: 0x4f8440, mid: 0x6b9d49, high: 0x93b45c, dirt: 0xa9875a, rock: 0x8b8f7d, rockDark: 0x454d43, leaf: [0x36692f, 0x478038, 0x2d5a2e], water: 0x6fa196, deep: 0x3a6f6b, trees: ['forest', 'bamboo', 'pine'] },
  south: { low: 0x559048, mid: 0x74aa52, high: 0xa0c066, dirt: 0xb48a5c, rock: 0x8d948a, rockDark: 0x465049, leaf: [0x3a7337, 0x4d8d40, 0x5da04a], water: 0x76adae, deep: 0x3d7885, trees: ['forest', 'bamboo', 'forest'] },
  none: { low: 0x6c9147, mid: 0x8bab57, high: 0xacba6a, dirt: 0xb59663, rock: 0x9c9180, rockDark: 0x5a534b, leaf: [0x4a7537, 0x5e8b3f, 0x3d6733], water: 0x76a1a6, deep: 0x457482, trees: ['forest', 'forest', 'pine'] },
};
function paletteOf(look: FieldLook): Palette {
  const p = look.theme ? THEMES[look.theme] : REGION_LOOK[look.region];
  const warm = look.region === 'south' || look.region === 'basin';
  let c = { low: rgb(p.low), mid: rgb(p.mid), high: rgb(p.high) };
  // 꽃나무는 봄에만 분홍이고 다른 철에는 푸르다
  let leaf = (look.theme === 'blossom' && look.season !== '봄' ? THEMES.meadow : p).leaf.map(rgb), snow = 0, crop: RGB = rgb(0x8fbf4f);
  const all = (to: number, t: number) => { c = { low: mix(c.low, rgb(to), t), mid: mix(c.mid, rgb(to), t), high: mix(c.high, rgb(to), t) }; };
  if (look.season === '봄') { all(0xb6cc6a, 0.12); if (look.theme !== 'blossom') leaf = leaf.map((l) => mix(l, rgb(0x9cc058), 0.22)); }
  if (look.season === '여름') { all(0x4f8a3a, 0.16); crop = rgb(0x5fa342); }
  if (look.season === '가을') {
    all(0xc9a650, look.theme ? 0.22 : warm ? 0.25 : 0.42);
    leaf = [mix(leaf[0], rgb(0xc4602c), 0.75), mix(leaf[1], rgb(0xdda53a), 0.8), mix(leaf[2], rgb(0x9c4a2a), 0.55)];
    crop = rgb(0xe0b84a);
  }
  if (look.season === '겨울') {
    all(0xa89c78, warm ? 0.3 : 0.6);
    leaf = leaf.map((l) => mix(l, rgb(0x7d7058), warm ? 0.25 : 0.45));
    snow = warm ? 0 : 1; crop = rgb(0xa8946a);
  }
  return { ...c, dirt: rgb(p.dirt), rock: rgb(p.rock), rockDark: rgb(p.rockDark), leaf, water: rgb(p.water), deep: rgb(p.deep), snow, crop, trees: p.trees };
}

/** 빛깔 C 위에 (r, g, b)를 a만큼 덧칠한다 (점마다 불리니 배열을 새로 만들지 않는다) */
function lay(C: Float64Array, r: number, g: number, b: number, a: number) {
  C[0] += (r - C[0]) * a; C[1] += (g - C[1]) * a; C[2] += (b - C[2]) * a;
}

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// ── 나무·바위·집 (코드 그림). 발밑 가운데가 (0,0), k = 칸 크기 ──
type Paint = (g: CanvasRenderingContext2D, k: number, r: () => number, p: Palette) => void;
const blob = (g: CanvasRenderingContext2D, x: number, y: number, rad: number, c: RGB, r: () => number) => {
  g.beginPath();
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI * 2, q = rad * (0.86 + r() * 0.24); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.88); }
  g.closePath(); g.fillStyle = css(c); g.fill();
};
const snowOn = (c: RGB, p: Palette, t: number) => (p.snow ? mix(c, [238, 241, 243], t * p.snow) : c);
const PAINT: Record<'forest' | 'pine' | 'bamboo' | 'deadtree' | 'rock' | 'house' | 'bush' | 'tent', Paint> = {
  forest(g, k, r, p) {
    const c = p.leaf[Math.floor(r() * p.leaf.length)], h = k * (0.5 + r() * 0.16);
    g.strokeStyle = '#4a3522'; g.lineWidth = k * 0.06; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -h * 0.5); g.stroke();
    const dark = mix(c, [22, 34, 26], 0.42), lite = snowOn(mix(c, [250, 240, 150], 0.3), p, 0.8);
    for (const [x, y, q] of [[-0.14, -0.55, 0.17], [0.14, -0.52, 0.17], [0, -0.72, 0.2]]) blob(g, x * k, y * h * 1.35, q * k, dark, r);
    for (const [x, y, q] of [[-0.13, -0.62, 0.14], [0.1, -0.6, 0.13], [-0.02, -0.8, 0.16]]) blob(g, x * k, y * h * 1.35, q * k, c, r);
    for (let i = 0; i < 7; i++) blob(g, (-0.13 + r() * 0.2) * k, (-0.62 - r() * 0.32) * h * 1.35, (0.025 + r() * 0.035) * k, lite, r);
  },
  pine(g, k, r, p) {
    const c = mix(p.leaf[2], [30, 64, 48], 0.55), h = k * (0.75 + r() * 0.2);
    g.fillStyle = '#46331f'; g.fillRect(-k * 0.025, -h * 0.25, k * 0.05, h * 0.25);
    for (let i = 0; i < 4; i++) {
      const y = -h * (0.16 + i * 0.19), w = k * (0.23 - i * 0.045), th = h * 0.3;
      g.beginPath(); g.moveTo(-w, y); g.quadraticCurveTo(0, y + k * 0.06, w, y); g.lineTo(0, y - th); g.closePath(); g.fillStyle = css(mix(c, [16, 28, 26], 0.3)); g.fill();
      g.beginPath(); g.moveTo(-w, y); g.quadraticCurveTo(-w * 0.4, y + k * 0.05, w * 0.1, y); g.lineTo(0, y - th); g.closePath(); g.fillStyle = css(snowOn(mix(c, [150, 180, 110], 0.25), p, 0.75)); g.fill();
    }
  },
  bamboo(g, k, r, p) {
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * k * 0.075 + r() * 3, h = k * (0.62 + r() * 0.3), lean = (r() - 0.5) * k * 0.2;
      g.strokeStyle = css(mix(p.leaf[1], [190, 200, 100], 0.3)); g.lineWidth = k * 0.028;
      g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x, -h * 0.6, x + lean, -h); g.stroke();
      for (let n = 0; n < 9; n++) {
        const t = 0.45 + r() * 0.6, a = r() * Math.PI, l = k * 0.13, lx = x + lean * t * t, ly = -h * t;
        g.strokeStyle = css(mix(p.leaf[n % 3], [200, 220, 110], r() * 0.35)); g.lineWidth = k * 0.032;
        g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + Math.cos(a) * l, ly + Math.sin(a) * l * 0.5); g.stroke();
      }
    }
  },
  deadtree(g, k, r, p) {
    const branch = (x: number, y: number, a: number, l: number, w: number) => {
      const nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
      g.strokeStyle = css(snowOn([92, 70, 50], p, 0.2)); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      if (w > k * 0.012) for (const d of [-0.5, 0.45]) branch(nx, ny, a + d + (r() - 0.5) * 0.4, l * 0.7, w * 0.6);
    };
    branch(0, 0, -Math.PI / 2 + (r() - 0.5) * 0.3, k * 0.24, k * 0.055);
  },
  rock(g, k, r, p) {
    const w = k * (0.1 + r() * 0.12), h = w * (0.8 + r() * 0.4);
    g.fillStyle = css(p.rockDark); g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w * 0.8, -h * 0.6); g.lineTo(-w * 0.1, -h); g.lineTo(w * 0.7, -h * 0.7); g.lineTo(w, 0); g.quadraticCurveTo(0, k * 0.04, -w, 0); g.fill();
    g.fillStyle = css(snowOn(mix(p.rock, [235, 225, 205], 0.25), p, 0.8)); g.beginPath(); g.moveTo(-w * 0.95, -h * 0.1); g.lineTo(-w * 0.8, -h * 0.6); g.lineTo(-w * 0.1, -h); g.lineTo(w * 0.7, -h * 0.7); g.lineTo(w * 0.1, -h * 0.5); g.lineTo(-w * 0.15, -h * 0.05); g.closePath(); g.fill();
  },
  house(g, k, r, p) {
    const w = k * (0.27 + r() * 0.05), h = k * 0.2, thatch = r() < 0.5;
    const roof: RGB = snowOn(thatch ? [176, 140, 82] : [86, 82, 84], p, 0.85), side: RGB = thatch ? [120, 92, 52] : [52, 50, 54];
    g.fillStyle = '#d9c7a0'; g.fillRect(-w * 0.85, -h, w * 1.7, h);
    g.fillStyle = 'rgba(70,45,25,.35)'; g.fillRect(w * 0.25, -h, w * 0.6, h);
    g.fillStyle = '#5b3a22'; g.fillRect(-w * 0.16, -h * 0.75, w * 0.32, h * 0.75);
    for (const x of [-0.85, -0.4, 0.36, 0.8]) g.fillRect(w * x, -h, w * 0.06, h);
    g.fillStyle = css(roof); g.beginPath(); g.moveTo(-w * 1.18, -h * 0.85); g.quadraticCurveTo(-w * 0.85, -h * 1.2, -w * 0.7, -h * 2.05); g.lineTo(w * 0.7, -h * 2.05); g.quadraticCurveTo(w * 0.85, -h * 1.2, w * 1.18, -h * 0.85); g.closePath(); g.fill();
    g.strokeStyle = css(side, 0.55); g.lineWidth = k * 0.012;
    for (let i = -5; i <= 5; i++) { g.beginPath(); g.moveTo(i * w * 0.125, -h * 2.05); g.lineTo(i * w * 0.2, -h * 0.87); g.stroke(); }
    g.strokeStyle = css(side); g.lineWidth = k * 0.035; g.beginPath(); g.moveTo(-w * 0.76, -h * 2.05); g.lineTo(w * 0.76, -h * 2.05); g.stroke();
  },
  bush(g, k, r, p) {
    const c = p.leaf[Math.floor(r() * 3)], q = k * (0.05 + r() * 0.05);
    blob(g, 0, -q * 0.6, q, mix(c, [20, 34, 24], 0.35), r); blob(g, -q * 0.25, -q * 0.95, q * 0.7, snowOn(mix(c, [230, 220, 130], 0.15), p, 0.6), r);
  },
  tent(g, k, r) {
    const w = k * 0.25, h = k * (0.32 + r() * 0.05);
    g.fillStyle = '#cdb68a'; g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(-w * 0.35, -h * 0.55, 0, -h); g.quadraticCurveTo(w * 0.35, -h * 0.55, w, 0); g.closePath(); g.fill();
    g.fillStyle = 'rgba(90,60,30,.35)'; g.beginPath(); g.moveTo(w * 0.1, 0); g.lineTo(0, -h); g.quadraticCurveTo(w * 0.35, -h * 0.55, w, 0); g.closePath(); g.fill();
    g.fillStyle = '#4a3421'; g.beginPath(); g.moveTo(-w * 0.28, 0); g.lineTo(-w * 0.05, -h * 0.55); g.lineTo(w * 0.12, 0); g.closePath(); g.fill();
  },
};

/** 평지인데 강줄기가 지나는 칸 = 여울·다리 자리 */
export function fordCells(tiles: Terrain[], W: number, H: number): number[] {
  const wet = (x: number, y: number) => x >= 0 && x < W && y >= 0 && y < H && tiles[y * W + x] === 'river';
  const out: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (tiles[y * W + x] !== 'plain') continue;
    if ([-3, -2, -1, 1, 2, 3].some((d) => wet(x + d, y))) continue; // 그 줄에 강이 그대로 흐르면 여울이 아니다
    // 위아래 두 줄 안에서 강이 이어지거나 전장 끝에 닿아야 한다
    const meets = (dir: number) => [1, 2].some((k) => { const yy = y + dir * k; return [x, x - 1, x + 1].some((n) => wet(n, yy)); });
    const straight = wet(x, y - 1) || wet(x, y - 2) || (y === 0 && wet(x, 1));
    if (straight && (y === 0 || meets(-1)) && (y >= H - 2 || meets(1))) out.push(y * W + x);
  }
  return out;
}

/** 싼 길 찾기: 왼쪽 가장자리에서 성문(또는 본영)까지. 길 그림을 그릴 칸들 */
function roadPath(b: BattleState): Pt[] {
  const W = b.width, H = b.height, cost = (t: Terrain) => (t === 'plain' ? 1 : t === 'hill' ? 5 : t === 'forest' ? 4 : t === 'castle' || t === 'keep' || t === 'gate' ? 1 : Infinity);
  const dist = Array(W * H).fill(Infinity), from = Array(W * H).fill(-1), open = new Set<number>();
  const start = Math.floor(H / 2) * W;
  if (!Number.isFinite(cost(b.tiles[start]))) return [];
  dist[start] = 0; open.add(start);
  while (open.size) {
    let i = -1;
    for (const o of open) if (i < 0 || dist[o] < dist[i]) i = o;
    open.delete(i);
    const x = i % W, y = (i - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, n = ny * W + nx;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const d = dist[i] + cost(b.tiles[n]) + (dy ? 0.05 : 0);
      if (d < dist[n]) { dist[n] = d; from[n] = i; open.add(n); }
    }
  }
  const out: Pt[] = [];
  const goal = b.keep.y * W + b.keep.x;
  if (!Number.isFinite(dist[goal])) return [];
  for (let i = goal; i >= 0; i = from[i]) out.unshift([i % W, Math.floor(i / W)]);
  return out;
}

const cache = new Map<string, HTMLImageElement | null>();
const load = (src: string) => new Promise<HTMLImageElement | undefined>((ok) => {
  const hit = cache.get(src);
  if (hit !== undefined) { ok(hit ?? undefined); return; }
  const im = new Image();
  im.onload = () => { cache.set(src, im); ok(im); };
  im.onerror = () => { cache.set(src, null); ok(undefined); };
  im.src = src;
});
/** 준비된 그림 파일을 읽는다. 없으면 빈 묶음 (코드 그림을 쓴다) */
export async function loadPack(b: BattleState): Promise<PackImages> {
  const base = `${import.meta.env.BASE_URL}battle/`;
  const id = b.setpiece?.id;
  if (id && FIELD_PACK.scenes.includes(id)) { const scene = await load(`${base}${id}.webp`); if (scene) return { scene }; }
  const [ground, water, props] = await Promise.all([
    FIELD_PACK.ground ? load(`${base}ground.webp`) : undefined,
    FIELD_PACK.water ? load(`${base}water.webp`) : undefined,
    Object.keys(FIELD_PACK.props).length ? load(`${base}props.webp`) : undefined,
  ]);
  return { ground, water, props };
}

const SCENE_REGION: Record<string, RegionId> = { hulao: 'plateau', cliffs: 'south', guandu: 'plains' };

/** 지형물 그림의 나뭇잎을 계절에 맞춰 물들이고, 겨울에는 윗면에 눈을 얹는다 */
function seasonAtlas(im: HTMLImageElement, look: FieldLook, p: Palette): HTMLCanvasElement {
  const c = canvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(im, 0, 0);
  // 산 빛은 그 지역의 바위 빛 쪽으로 조금 당긴다
  for (const n of ['mountain', 'rock'] as const) {
    const box = FIELD_PACK.props[n];
    if (!box) continue;
    const id = g.getImageData(...box), q = id.data;
    for (let i = 0; i < q.length; i += 4) { const k = (q[i] * 0.3 + q[i + 1] * 0.59 + q[i + 2] * 0.11) / 105; for (let e = 0; e < 3; e++) q[i + e] += (p.rock[e] * k - q[i + e]) * 0.4; }
    g.putImageData(id, box[0], box[1]);
  }
  const winter = look.season === '겨울';
  // 물든 잎: 가을이거나, 잎 빛이 따로 있는 땅
  const fall = !winter && (look.season === '가을' || !!(look.theme && THEMES[look.theme].tint));
  if (!fall && !winter) return c;
  for (const n of ['forest', 'pine', 'bamboo', 'reeds', 'rock', 'village', 'camp'] as const) {
    const box = FIELD_PACK.props[n];
    if (!box || (fall && n !== 'forest' && n !== 'reeds')) continue;
    const id = g.getImageData(...box), q = id.data, w = box[2];
    for (let i = 0; i < q.length; i += 4) {
      if (!q[i + 3]) continue;
      const lum = (q[i] * 0.3 + q[i + 1] * 0.59 + q[i + 2] * 0.11) / 255, x = (i / 4) % w, y = Math.floor(i / 4 / w);
      if (fall && q[i + 1] >= q[i]) { const l = p.leaf[Math.floor(noise(x / 30, y / 30) * 2.99)], k = lum * 2.1; for (let e = 0; e < 3; e++) q[i + e] += (l[e] * k - q[i + e]) * 0.75; }
      if (!fall) {
        if (p.snow) { const s = step(0.34, 0.6, lum + (noise(x / 5, y / 5) - 0.5) * 0.25) * 0.8; q[i] += (236 - q[i]) * s; q[i + 1] += (240 - q[i + 1]) * s; q[i + 2] += (244 - q[i + 2]) * s; }
        else for (let e = 0; e < 3; e++) q[i + e] += (lum * [262, 245, 205][e] - q[i + e]) * 0.3;
      }
    }
    g.putImageData(id, box[0], box[1]);
  }
  return c;
}

export function paintField(b: BattleState, look0: FieldLook, T0: number, pack: PackImages = {}): HTMLCanvasElement {
  const W = b.width, H = b.height, T = T0 * S, PW = W * T, PH = H * T;
  const out = canvas(PW, PH);
  const o = out.getContext('2d')!;
  if (pack.scene) { o.drawImage(pack.scene, 0, 0, PW, PH); return out; }
  const look: FieldLook = { ...look0, region: (b.setpiece && SCENE_REGION[b.setpiece.id]) || look0.region, theme: b.setpiece ? undefined : look0.theme };
  const theme: Partial<Theme> = look.theme ? THEMES[look.theme] : {};
  const p = paletteOf(look);
  // 붉은 흙의 흙탕물은 전장을 통째로 덮으면 물로 안 보인다
  if (isNavalLayout(b.layout) && look.theme === 'redearth') { p.water = rgb(0x6fa3a6); p.deep = rgb(0x35697c); }
  let seed = 7;
  for (const ch of b.cityId + (b.setpiece?.id ?? '')) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const r = rng(seed), ox = r() * 200, oy = r() * 200;
  const at = (x: number, y: number): Terrain => b.tiles[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)];
  const img = pack.props && FIELD_PACK.props;
  const has = (n: PropName) => !!img?.[n];

  // ── 볼거리 자리 정하기 ──
  const fords = new Set(fordCells(b.tiles, W, H));
  const road = roadPath(b), onRoad = new Set(road.map(([x, y]) => y * W + x));
  const isFort = (t: Terrain) => t === 'castle' || t === 'keep' || t === 'wall' || t === 'gate';
  const free = (x: number, y: number) => x >= 2 && x < W && y >= 0 && y < H && at(x, y) === 'plain' && !fords.has(y * W + x) && !onRoad.has(y * W + x) && !used.has(y * W + x);
  const used = new Set<number>();
  const pick = (w: number, h: number, score: (x: number, y: number) => number): Pt | null => {
    let best: Pt | null = null, bs = -Infinity;
    for (let y = 0; y + h <= H; y++) for (let x = 2; x + w <= W; x++) {
      let ok = true;
      for (let j = 0; j < h && ok; j++) for (let i = 0; i < w; i++) if (!free(x + i, y + j)) { ok = false; break; }
      if (!ok) continue;
      const s = score(x, y) + r() * 3;
      if (s > bs) { bs = s; best = [x, y]; }
    }
    if (best) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used.add((best[1] + j) * W + best[0] + i);
    return best;
  };
  const roadDist = (x: number, y: number) => Math.min(9, ...road.map(([a, c]) => Math.abs(a - x) + Math.abs(c - y)));
  const farms: { x: number; y: number; w: number; h: number }[] = [];
  const pass = b.setpiece?.id === 'hulao';
  const beds = theme.farms !== undefined ? Array.from({ length: theme.farms }, (_, i) => (i % 3 === 2 ? [3, 1] : i % 2 ? [2, 1] : [2, 2])) : look.region === 'arid' || look.region === 'plateau' ? [[2, 1]] : [[2, 2], [2, 1]];
  if (!pass) for (const [w, h] of beds) {
    const f = pick(w, h, (x, y) => -Math.abs(x - W * 0.7) * 0.35 - roadDist(x, y) * 0.4);
    if (f) farms.push({ x: f[0], y: f[1], w, h });
  }
  const villages: Pt[] = [];
  for (let i = 0; i < (pass ? 0 : 2); i++) { const v = pick(1, 1, (x, y) => -roadDist(x, y) * 0.8 - (villages.length ? (Math.hypot(x - villages[0][0], y - villages[0][1]) < 4 ? 9 : 0) : 0)); if (v) villages.push(v); }

  // ── 땅에 깔리는 그림 (길·논밭·마당) ──
  const decal = canvas(PW, PH), d = decal.getContext('2d', { willReadFrequently: true })!;
  const rough = (pts: Pt[], amp: number) => { d.beginPath(); for (const [x, y] of pts) d.lineTo(x + (r() - 0.5) * amp, y + (r() - 0.5) * amp); };
  const paddy = (look.region === 'south' || look.region === 'basin') && (look.season === '봄' || look.season === '여름');
  for (const f of farms) if (paddy && has('farm')) {
    const [sx, sy, sw, sh] = img!.farm!;
    for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) d.drawImage(pack.props!, sx, sy, sw, sh, (f.x + i) * T, (f.y + j) * T, T, T);
  } else {
    const x0 = (f.x + 0.08) * T, y0 = (f.y + 0.1) * T, w = (f.w - 0.16) * T, h = (f.h - 0.2) * T, plots = f.w * 2;
    for (let i = 0; i < plots; i++) {
      const a = x0 + (w * i) / plots + 3, c = x0 + (w * (i + 1)) / plots - 3, skew = T * 0.12, mid = y0 + h * (0.45 + r() * 0.1);
      for (const [t0, t1] of [[y0, mid - 3], [mid + 3, y0 + h]]) {
        const col = mix(p.crop, r() < 0.4 ? p.dirt : p.mid, 0.15 + r() * 0.45);
        d.save();
        rough([[a + skew * (1 - (t0 - y0) / h), t0], [c + skew * (1 - (t0 - y0) / h), t0], [c + skew * (1 - (t1 - y0) / h), t1], [a + skew * (1 - (t1 - y0) / h), t1]], 5);
        d.closePath(); d.fillStyle = css(paddy ? mix(col, p.water, 0.45) : col); d.fill();
        d.strokeStyle = css(mix(p.dirt, [60, 44, 26], 0.35), 0.75); d.lineWidth = 3; d.stroke(); d.clip();
        for (let y = t0 + 4; y < t1; y += T * 0.085) { d.strokeStyle = css(mix(col, [50, 48, 24], 0.42), 0.6); d.lineWidth = T * 0.022; d.beginPath(); d.moveTo(a - 9, y); d.quadraticCurveTo((a + c) / 2, y + 3, c + skew + 9, y - 1); d.stroke(); }
        d.restore();
      }
    }
  }
  for (const [x, y] of villages) { const g = d.createRadialGradient((x + 0.5) * T, (y + 0.62) * T, 4, (x + 0.5) * T, (y + 0.62) * T, T * 0.62); g.addColorStop(0, css(p.dirt, 0.85)); g.addColorStop(1, css(p.dirt, 0)); d.fillStyle = g; d.fillRect((x - 0.3) * T, (y - 0.2) * T, T * 1.6, T * 1.5); }
  if (road.length > 1) {
    const pts = road.map(([x, y], i): Pt => [(x + 0.5) * T + (i ? (r() - 0.5) * T * 0.16 : -T), (y + 0.6) * T + (r() - 0.5) * T * 0.16]);
    const stroke = (w: number, c: string, dy = 0) => {
      d.beginPath(); d.moveTo(pts[0][0], pts[0][1] + dy);
      for (let i = 1; i < pts.length - 1; i++) d.quadraticCurveTo(pts[i][0], pts[i][1] + dy, (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2 + dy);
      d.lineTo(...pts[pts.length - 1]); d.strokeStyle = c; d.lineWidth = w; d.lineCap = d.lineJoin = 'round'; d.stroke();
    };
    stroke(T * 0.4, css(p.dirt, 0.35)); stroke(T * 0.3, css(p.dirt, 0.6)); stroke(T * 0.22, css(mix(p.dirt, [240, 222, 180], 0.25), 0.85));
    stroke(T * 0.02, css(mix(p.dirt, [70, 48, 28], 0.6), 0.5), -T * 0.05); stroke(T * 0.02, css(mix(p.dirt, [70, 48, 28], 0.6), 0.5), T * 0.05);
  }
  const deco = d.getImageData(0, 0, PW, PH).data;

  // 바탕 그림에서는 무늬(평균보다 밝고 어두운 정도)만 빌려 지역·계절 빛 위에 얹는다
  const texture = (im: HTMLImageElement | undefined) => {
    if (!im) return null;
    const c = canvas(PW, PH), g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(im, 0, 0, PW, PH);
    const px = g.getImageData(0, 0, PW, PH).data, sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < px.length; i += 404) { sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2]; n++; }
    return { px, mean: sum.map((v) => v / n) as RGB };
  };
  const tex = texture(pack.ground), sea = texture(pack.water);
  // 풀밭 그림을 곱하므로, 풀빛이 아닌 땅에서는 밝기만 살려야 엉뚱한 색(보랏빛)이 돌지 않는다
  const gray = theme.gray ? 0.85 : 0;
  const texLum = tex ? tex.mean[0] + tex.mean[1] + tex.mean[2] : 1;

  // ── 칸 → 부드러운 지도 ──
  const grid = (f: (t: Terrain, i: number) => number) => {
    const g = new Float32Array((W + 2) * (H + 2));
    for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) { const i = clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1); g[(y + 1) * (W + 2) + x + 1] = f(b.tiles[i], i); }
    return g;
  };
  const sample = (g: Float32Array, u: number, v: number) => {
    const x = clamp(u + 0.5, 0, W + 0.999), y = clamp(v + 0.5, 0, H + 0.999), xi = x | 0, yi = y | 0;
    let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const i = yi * (W + 2) + xi, a = g[i], c = g[i + 1], e = g[i + W + 2], h = g[i + W + 3];
    return a + (c - a) * fx + (e - a + (a - c - e + h) * fx) * fy;
  };
  const gWet = grid((t, i) => (t === 'river' || t === 'water' || t === 'ship' || fords.has(i) ? 1 : 0));
  const gFord = grid((_, i) => (fords.has(i) ? 1 : 0));
  const gMount = grid((t) => (t === 'mountain' ? 1 : 0));
  const gCliff = grid((t) => (t === 'cliff' ? 1 : 0));
  const gHill = grid((t) => (t === 'hill' ? 1 : 0));
  const gWood = grid((t) => (t === 'forest' ? 1 : 0));
  const gFort = grid((t) => (isFort(t) && !b.setpiece ? 1 : 0));

  // 잡음이 드는 것은 절반 해상도로 셈하고, 높이와 물가만 부드럽게 늘린다 (휴대폰에서도 빨리 그리게)
  const hw = PW >> 1, hh = PH >> 1, half = () => new Float32Array(hw * hh);
  const hHeight = half(), hWet = half(), lBig = half(), lSmall = half(), lBare = half(), lSnow = half(), lWood = half(), lFord = half(), lFort = half();
  const mPic = has('mountain') ? 0.16 : 1;
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
    const u = (x * 2) / T, v = (y * 2) / T, i = y * hw + x;
    const wx = u + (noise(u * 1.7 + ox, v * 1.7 + oy) - 0.5) * 0.5 + (noise(u * 6 + oy, v * 6) - 0.5) * 0.09;
    const wy = v + (noise(u * 1.7 + oy + 60, v * 1.7 + ox) - 0.5) * 0.5 + (noise(u * 6, v * 6 + ox) - 0.5) * 0.09;
    const w = sample(gWet, wx, wy);
    hWet[i] = w;
    let h = 0;
    const mx = u + (wx - u) * 0.5, my = v + (wy - v) * 0.5;
    const m = sample(gMount, mx, my - 0.06);
    if (m > 0.2) {
      const n1 = 1 - Math.abs(noise(u * 1.9 + ox, v * 1.9 + oy) * 2 - 1), n2 = 1 - Math.abs(noise(u * 4.3 + oy, v * 4.3 + ox) * 2 - 1);
      h += step(0.2, 1, m) * (0.3 + n1 * 0.62 + n2 * 0.26) * T * 0.92 * mPic;
    }
    const c = sample(gCliff, mx, my);
    if (c > 0.3) h += (step(0.36, 0.58, c) * 0.62 + step(0.6, 0.85, c) * (0.12 + noise(u * 1.6 + ox, v * 1.6) * 0.55)) * T * 0.95 * mPic;
    const hl = sample(gHill, mx, my);
    if (hl > 0.05) h += step(0.05, 1, hl) * (0.3 + noise(u * 1.3, v * 1.3 + ox) * 0.1) * T;
    const fort = (lFort[i] = sample(gFort, u, v));
    h += (fbm(u * 0.7 + ox, v * 0.7) - 0.5) * T * 0.16 * (1 - fort); // 들판도 살짝 굽이친다
    h *= step(0, 0.5, v) * step(0, 0.5, H - v); // 위아래 끝은 평평하게 맞춘다
    hHeight[i] = w > 0.3 ? h * (1 - step(0.3, 0.55, w)) : h;
    const big = (lBig[i] = fbm(u * 0.55 + ox, v * 0.55 + oy)), small = (lSmall[i] = fbm(u * 3.1 + oy, v * 3.1));
    if (w > 0.45) lFord[i] = sample(gFord, u, v);
    if (w < 0.55) {
      lBare[i] = step(0.6, 0.72, fbm(u * 0.9 + oy + 90, v * 0.9)) * 0.4;
      if (p.snow) lSnow[i] = step(0.3, 0.62, fbm(u * 0.8 + 33, v * 0.8 + ox) + (small - 0.5) * 0.35) * 0.82;
      lWood[i] = sample(gWood, u + (small - 0.5) * 0.7, v + (big - 0.5) * 0.7);
    }
  }
  const grow = (a: Float32Array) => {
    const g = new Float32Array(PW * PH);
    for (let y = 0; y < PH; y++) {
      const y0 = y >> 1, y1 = Math.min(hh - 1, y0 + (y & 1)), r0 = y0 * hw, r1 = y1 * hw;
      for (let x = 0; x < PW; x++) { const x0 = x >> 1, x1 = Math.min(hw - 1, x0 + (x & 1)); g[y * PW + x] = (a[r0 + x0] + a[r0 + x1] + a[r1 + x0] + a[r1 + x1]) / 4; }
    }
    return g;
  };
  const height = grow(hHeight), wet = grow(hWet);

  // ── 빛깔 칠하고 비스듬히 굽기 ──
  const pic = o.createImageData(PW, PH), q = pic.data;
  const last = new Int32Array(PW).fill(-1), prev = new Uint8ClampedArray(PW * 3);
  const SNOW: RGB = [232, 236, 240], woodFloor = mix(p.leaf[2], [36, 46, 30], 0.35), paving = mix(p.dirt, [186, 176, 156], 0.75);
  const C = new Float64Array(3); // 지금 칠하는 점의 빛깔
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const i = y * PW + x, z2 = (y >> 1) * hw + (x >> 1), u = x / T, v = y / T, w = wet[i], h = height[i];
    const big = lBig[z2], small = lSmall[z2], grain = table[((y >> 1) & 255) * N + ((x >> 1) & 255)];
    let R: number, G: number, B: number;
    if (w > 0.5) {
      const deep = step(0.5, 0.95, w) * (1 - lFord[z2] * 0.85);
      const rip = sea ? 0.5 : noise(u * 2.2 + noise(u * 3, v * 2) * 1.2, v * 9 + ox), k = (rip - 0.5) * 22 + (rip > 0.8 ? 16 : 0);
      R = p.water[0] + (p.deep[0] - p.water[0]) * deep + k; G = p.water[1] + (p.deep[1] - p.water[1]) * deep + k; B = p.water[2] + (p.deep[2] - p.water[2]) * deep + k;
      if (sea) { const a = i * 4; R = (R - k) * (0.2 + (0.8 * sea.px[a]) / sea.mean[0]); G = (G - k) * (0.2 + (0.8 * sea.px[a + 1]) / sea.mean[1]); B = (B - k) * (0.2 + (0.8 * sea.px[a + 2]) / sea.mean[2]); }
      const foam = 1 - step(0.5, 0.56 + small * 0.03, w); R += foam * 70; G += foam * 66; B += foam * 56;
      const f = lFord[z2]; if (f > 0.3 && grain > 0.55 && small > 0.52) { R += 26; G += 24; B += 12; }
    } else {
      const t = clamp((big - 0.28) * 2.1), g0 = t < 0.5 ? p.low : p.mid, g1 = t < 0.5 ? p.mid : p.high, tt = (t % 0.5) * 2;
      R = g0[0] + (g1[0] - g0[0]) * tt; G = g0[1] + (g1[1] - g0[1]) * tt; B = g0[2] + (g1[2] - g0[2]) * tt;
      if (tex) {
        const a = i * 4, k = (gray * (tex.px[a] + tex.px[a + 1] + tex.px[a + 2])) / texLum, own = 1 - gray;
        R *= 0.45 + 0.55 * (k + (own * tex.px[a]) / tex.mean[0]); G *= 0.45 + 0.55 * (k + (own * tex.px[a + 1]) / tex.mean[1]); B *= 0.45 + 0.55 * (k + (own * tex.px[a + 2]) / tex.mean[2]);
      }
      else { const k = 1 + (small - 0.5) * 0.26 + (grain - 0.5) * 0.1; R *= k; G *= k; B *= k; }
      C[0] = R; C[1] = G; C[2] = B;
      if (lBare[z2] > 0) lay(C, p.dirt[0], p.dirt[1], p.dirt[2], lBare[z2]);
      if (p.snow) lay(C, SNOW[0], SNOW[1], SNOW[2], lSnow[z2]);
      const wood = lWood[z2];
      if (wood > 0.2) lay(C, woodFloor[0], woodFloor[1], woodFloor[2], step(0.2, 0.8, wood) * (p.snow ? 0.4 : 0.62));
      const da = deco[i * 4 + 3] / 255;
      if (da > 0) lay(C, deco[i * 4], deco[i * 4 + 1], deco[i * 4 + 2], da * (0.82 + small * 0.2) * (p.snow ? 0.8 : 1));
      const fort = lFort[z2];
      if (fort > 0.05) {
        const bx = (u * 5 + (Math.floor(v * 7) % 2) * 0.5) % 1, by = (v * 7) % 1, joint = bx < 0.07 || by < 0.1 ? -20 : 0;
        lay(C, paving[0], paving[1], paving[2], step(0.1, 0.4, fort)); if (fort > 0.4) { C[0] += joint; C[1] += joint; C[2] += joint; }
      }
      // 기울기 → 빛과 바위
      const hx = (height[i + (x < PW - 1 ? 1 : 0)] - height[i - (x ? 1 : 0)]) / 2, hy = (height[i + (y < PH - 1 ? PW : 0)] - height[i - (y ? PW : 0)]) / 2;
      const slope = Math.sqrt(hx * hx + hy * hy), hf = h / T;
      if (hf > 0.12) {
        const rocky = clamp((step(0.35, 0.95, slope + (small - 0.5) * 0.5) * step(0.3, 0.5, hf) + step(0.55, 0.9, hf) * 0.5) * mPic);
        const band = look.region === 'arid' || look.region === 'plateau' ? (noise(u * 0.8, hf * 17 + big * 3) - 0.5) * 0.7 : (noise(u * 7 + hf * 4, hf * 5) - 0.5) * 0.45;
        const k = clamp(0.25 + band + (small - 0.5) * 0.7), a = p.rock, c = p.rockDark;
        lay(C, a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k, a[2] + (c[2] - a[2]) * k, rocky);
        if (p.snow) lay(C, SNOW[0], SNOW[1], SNOW[2], step(0.4, 0.7, hf) * (1 - step(0.5, 1, slope)) * 0.9);
      }
      const lit = 1 + clamp(hx * 0.42 + hy * 0.3, -0.42, 0.24);
      C[0] *= lit; C[1] *= lit; C[2] *= lit;
      if (w > 0.34) { const k = step(0.34, 0.5, w), t2 = 0.35 + k * 0.35; lay(C, p.dirt[0] + (74 - p.dirt[0]) * t2, p.dirt[1] + (56 - p.dirt[1]) * t2, p.dirt[2] + (38 - p.dirt[2]) * t2, k * 0.85); } // 강둑
      R = C[0]; G = C[1]; B = C[2];
    }
    // 앞쪽이 뒤쪽을 덮는다. 비탈이 늘어난 틈은 사이 빛깔로 메운다
    const py = Math.round(y - h), l = last[x], a0 = x * 3;
    if (py >= 0 && py < PH) {
      const from = py > l + 1 && py - l < T * 2 ? Math.max(0, l + 1) : py;
      for (let yy = from; yy <= py; yy++) {
        const f = from === py ? 1 : (yy - from + 1) / (py - from + 1), z = (yy * PW + x) * 4;
        q[z] = prev[a0] + (R - prev[a0]) * f; q[z + 1] = prev[a0 + 1] + (G - prev[a0 + 1]) * f; q[z + 2] = prev[a0 + 2] + (B - prev[a0 + 2]) * f; q[z + 3] = 255;
      }
    }
    last[x] = py; prev[a0] = R; prev[a0 + 1] = G; prev[a0 + 2] = B;
    if (y === PH - 1) for (let yy = Math.max(0, py); yy < PH; yy++) { const z = (yy * PW + x) * 4; q[z] = R; q[z + 1] = G; q[z + 2] = B; q[z + 3] = 255; }
  }
  o.putImageData(pic, 0, 0);

  // ── 세워 놓는 것들: 뒤에서 앞으로 ──
  const things: { y: number; draw: () => void }[] = [];
  const lift = (x: number, y: number) => height[clamp(Math.round(y), 0, PH - 1) * PW + clamp(Math.round(x), 0, PW - 1)];
  const dryAt = (x: number, y: number) => wet[clamp(Math.round(y), 0, PH - 1) * PW + clamp(Math.round(x), 0, PW - 1)] < 0.36;
  const shadow = (w: number, h: number) => { o.fillStyle = 'rgba(24,28,20,.3)'; o.beginPath(); o.ellipse(w * 0.25, 0, w, h, 0, 0, Math.PI * 2); o.fill(); };
  const stamps = new Map<string, HTMLCanvasElement[]>();
  const stamp = (n: keyof typeof PAINT) => {
    let list = stamps.get(n);
    if (!list) {
      list = Array.from({ length: 7 }, () => { const c = canvas(T * 1.2, T * 1.3), g = c.getContext('2d')!; g.translate(T * 0.6, T * 1.2); PAINT[n](g, T, r, p); return c; });
      stamps.set(n, list);
    }
    return list[Math.floor(r() * list.length)];
  };
  const put = (n: keyof typeof PAINT, u: number, v: number, k = 1) => {
    const x = u * T, y = v * T;
    if (!dryAt(x, y)) return;
    const c = stamp(n), flip = r() < 0.5 && n !== 'house' && n !== 'tent', yy = y - lift(x, y);
    things.push({ y, draw: () => { o.save(); o.translate(x, yy); shadow(T * (n === 'house' ? 0.34 : n === 'bush' || n === 'rock' ? 0.1 : 0.17) * k, T * 0.06 * k); o.scale(flip ? -k : k, k); o.drawImage(c, -T * 0.6, -T * 1.2); o.restore(); } });
  };
  /** 그림 묶음에서 하나를 너비 w칸으로 놓는다 */
  const putPic = (n: PropName, u: number, v: number, w: number) => {
    const [sx, sy, sw, sh] = img![n]!, x = u * T, y = v * T, dw = w * T, dh = (dw * sh) / sw, flip = r() < 0.5 && n !== 'village';
    const yy = y - lift(x, y);
    things.push({ y, draw: () => { o.save(); o.translate(x, yy); if (flip) o.scale(-1, 1); o.drawImage(atlas!, sx, sy, sw, sh, -dw / 2, -dh, dw, dh); o.restore(); } });
  };

  const atlas = pack.props ? seasonAtlas(pack.props, look, p) : null;
  // 다리·여울: 길이 지나는 곳은 나무다리, 나머지는 징검돌
  const rows = new Map<number, number[]>();
  for (const i of fords) { const y = Math.floor(i / W); rows.set(y, [...(rows.get(y) ?? []), i % W]); }
  for (const [y, xs] of rows) {
    const x0 = Math.min(...xs) - 0.28, x1 = Math.max(...xs) + 1.28, cy = (y + 0.6) * T;
    if (xs.some((x) => onRoad.has(y * W + x))) {
      things.push({ y: cy - T * 0.3, draw: () => {
        const a = x0 * T, c = x1 * T, hw = T * 0.17, arch = T * 0.12, n = Math.round((c - a) / (T * 0.085));
        o.fillStyle = 'rgba(16,30,34,.35)'; o.fillRect(a + T * 0.2, cy + hw, c - a - T * 0.4, T * 0.12);
        const rise = (t: number) => Math.sin(t * Math.PI) * arch;
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, bx = a + ((c - a) * k) / n; o.fillStyle = css(mix([150, 108, 66], [104, 72, 44], r())); o.fillRect(bx, cy - hw - rise(t), (c - a) / n - 1.5, hw * 2); }
        for (const s of [-1, 1]) {
          o.strokeStyle = '#5a3a20'; o.lineWidth = T * 0.035; o.beginPath();
          for (let k = 0; k <= 16; k++) o.lineTo(a + ((c - a) * k) / 16, cy + s * hw - rise(k / 16) - T * 0.1); o.stroke();
          for (let k = 0; k <= 5; k++) { const px = a + ((c - a) * k) / 5, yy = cy + s * hw - rise(k / 5); o.beginPath(); o.moveTo(px, yy + 2); o.lineTo(px, yy - T * 0.13); o.stroke(); }
        }
      } });
    } else for (let k = 0; k < xs.length * 7; k++) {
      const x = (x0 + 0.1 + ((x1 - x0 - 0.2) * k) / (xs.length * 7)) * T, yy = cy + (r() - 0.5) * T * 0.36, q0 = T * (0.045 + r() * 0.04);
      things.push({ y: yy - T * 0.3, draw: () => { o.fillStyle = 'rgba(230,240,236,.5)'; o.beginPath(); o.ellipse(x, yy + 2, q0 * 1.5, q0 * 0.9, 0, 0, 7); o.fill(); o.fillStyle = css(p.rockDark); o.beginPath(); o.ellipse(x, yy, q0 * 1.15, q0 * 0.8, 0, 0, 7); o.fill(); o.fillStyle = css(mix(p.rock, [235, 230, 215], 0.3)); o.beginPath(); o.ellipse(x - 1, yy - 2, q0 * 0.9, q0 * 0.55, 0, 0, 7); o.fill(); } });
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = at(x, y), i = y * W + x;
    if (t === 'forest') {
      const kinds = p.trees;
      const pic = kinds[Math.floor(noise(x * 0.7 + ox, y * 0.7) * 2.99)];
      if (pic !== 'deadtree' && has(pic)) putPic(pic, x + 0.5 + (r() - 0.5) * 0.12, y + 1.12, 1.5 + r() * 0.12);
      else for (let k = 0; k < 8; k++) {
        const main = kinds[Math.floor(noise(x * 0.7 + ox, y * 0.7) * 2.99)], kind = r() < 0.75 ? main : kinds[Math.floor(r() * 3)];
        put(kind as 'forest', x + ((k % 4) + 0.5) / 4 + (r() - 0.5) * 0.24, y + 0.42 + Math.floor(k / 4) * 0.42 + (r() - 0.5) * 0.22, 0.72 + r() * 0.28);
      }
    } else if (t === 'cliff' && has('mountain')) {
      // 절벽: 큰 봉우리를 겹쳐 빈틈없이 막힌 산줄기로
      if ((x + y) % 2 === 0 || at(x, y + 1) !== 'cliff') putPic(p.snow ? 'snowmountain' : 'mountain', x + 0.5, y + 1.12, 2.3 + r() * 0.3);
      else putPic('mountain', x + 0.5, y + 0.95, 1.7);
    } else if (t === 'mountain') {
      if (has('mountain')) putPic(p.snow ? 'snowmountain' : 'mountain', x + 0.5 + (r() - 0.5) * 0.14, y + 1.12, 1.8 + r() * 0.3);
      else for (let k = 0; k < 3; k++) put(look.region === 'arid' ? 'bush' : 'pine', x + r(), y + 0.8 + r() * 0.2, 0.4 + r() * 0.15);
    } else if (t === 'hill') {
      if (has('rock') && r() < 0.5) putPic('rock', x + 0.25 + r() * 0.5, y + 0.55 + r() * 0.3, 0.42);
      else for (let k = 0; k < 2; k++) put(r() < 0.5 ? 'bush' : 'rock', x + 0.1 + r() * 0.8, y + 0.3 + r() * 0.6, 0.8);
    } else if (t === 'plain' && !fords.has(i) && !onRoad.has(i) && !used.has(i)) {
      if (pack.props) { if (r() < (theme.rocks ?? 0.14)) putPic('rock', x + 0.2 + r() * 0.6, y + 0.4 + r() * 0.5, 0.26 + r() * 0.16);
        if (theme.tufts && has('reeds') && r() < theme.tufts) putPic('reeds', x + 0.2 + r() * 0.6, y + 0.5 + r() * 0.4, 0.45 + r() * 0.25);
        continue; }
      if (r() < 0.55) for (let k = 0; k < 1 + r() * 3; k++) put(r() < 0.75 ? 'bush' : 'rock', x + r(), y + r(), 0.7 + r() * 0.5);
      if (r() < 0.12) put(p.trees[Math.floor(r() * 3)] as 'forest', x + 0.15 + r() * 0.7, y + 0.35 + r() * 0.5, 0.85);
      if (!p.snow && look.region !== 'arid' && r() < 0.35) { // 들꽃
        const c = ([[244, 238, 214], [236, 190, 84], [214, 120, 120]] as RGB[])[Math.floor(r() * 3)], fx = x + r(), fy = y + r();
        for (let k = 0; k < 7; k++) { const a = (fx + (r() - 0.5) * 0.4) * T, e = (fy + (r() - 0.5) * 0.3) * T; if (dryAt(a, e)) things.push({ y: 0, draw: () => { o.fillStyle = css(c, 0.9); o.fillRect(a, e - lift(a, e), 3, 3); } }); }
      }
    }
  }
  for (const [x, y] of villages) {
    if (has('village')) putPic('village', x + 0.5, y + 0.92, 1.15);
    else for (const [a, c, k] of [[0.26, 0.42, 0.8], [0.76, 0.5, 0.8], [0.46, 0.9, 0.95]]) put('house', x + a, y + c, k);
  }
  // 물가의 갈대
  if (has('reeds')) for (let y = 0; y < H; y++) for (let x = 2; x < W; x++) if (free(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, c]) => at(x + a, y + c) === 'river' || (!b.river && at(x + a, y + c) === 'water')) && r() < (theme.reeds ?? 0.3)) putPic('reeds', x + 0.5, y + 0.85, 0.8);
  // 공격군 뒤쪽의 진영 장막
  if (at(0, 0) === 'plain' && !b.river) for (const v of [H * 0.157, H * 0.62]) if (has('camp')) putPic('camp', 0.55, v + 0.6, 1.25); else { put('tent', 0.3, v, 1); put('tent', 0.62, v + 0.38, 0.85); }
  things.sort((a, c) => a.y - c.y).forEach((t) => t.draw());

  // 가장자리를 살짝 어둡게, 전체에 따뜻한 빛
  const vg = o.createRadialGradient(PW / 2, PH / 2, PH * 0.45, PW / 2, PH / 2, PW * 0.68);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(26,18,10,.34)');
  o.fillStyle = vg; o.fillRect(0, 0, PW, PH);
  return out;
}
