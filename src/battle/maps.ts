// 공성전 전장 만들기. 왼쪽에서 공격군이 들어오고 오른쪽에 성이 있다.
// 도시마다 틀(LAYOUTS) 하나를 쓰고, 틀 안의 자잘한 자리는 도시 이름으로 정한다. 그래서 같은 도시는 늘 같은 전장이다.
import type { FieldProfile } from '../data/terrain';
import { nextRandom, randInt } from '../game/random';
import { BATTLE, CASTLE, moveCost } from './rules';
import type { Terrain } from './types';

type Rng = { seed: number };
export type LayoutId = 'river' | 'bend' | 'diagonal' | 'delta' | 'valley' | 'lake' | 'coast' | 'gorge' | 'pass' | 'fort' | 'woods' | 'ponds' | 'terrace' | 'open' | 'island' | 'fork' | 'riverside' | 'maze' | 'basin' | 'twin' | NavalId;
export type NavalId = 'strait' | 'isles' | 'harbor' | 'narrows' | 'sea';
export interface Field { tiles: Terrain[]; keep: { x: number; y: number }; layout: LayoutId; fleet: { x: number; y: number }[] }

export const LAYOUT_NAME: Record<LayoutId, string> = {
  river: '강 건너 성', bend: '강이 감싼 성', diagonal: '비껴 흐르는 강', delta: '두 갈래 강', valley: '물길 골짜기', lake: '호숫가 성', coast: '바닷가 성',
  gorge: '좁은 협곡', pass: '갈라진 고갯길', fort: '산에 기댄 성', woods: '숲속 오솔길', ponds: '늪과 못', terrace: '층층 언덕', open: '너른 들판',
  island: '물로 둘러싼 성', fork: '갈라지는 강', riverside: '굽은 강변', maze: '바위 미로', basin: '산에 갇힌 분지', twin: '쌍봉우리',
  strait: '큰 강 수상전', isles: '호수 섬 수상전', harbor: '포구 수상전', narrows: '협곡 물길 수상전', sea: '바다 수상전',
};

/** 배를 타고 물 위에서 싸우는 틀. 물은 '강'(못 건넘)이 아니라 '강물'(배로 다님)로 채운다 */
const NAVAL = new Set<LayoutId>(['strait', 'isles', 'harbor', 'narrows', 'sea']);
export const isNavalLayout = (id: LayoutId | undefined) => !!id && NAVAL.has(id);
/** 이 도시를 치면 물 위에서 싸우는가 */
export const isWaterCity = (cityId: string) => isNavalLayout(CITY_LAYOUT[cityId]);

/** 도시마다 어울리는 틀. 이웃한 도시끼리 되도록 다르게 했다 */
const CITY_LAYOUT: Record<string, LayoutId> = {
  beiping: 'pass', xiangping: 'woods', nanpi: 'ponds', ye: 'open', pingyuan: 'twin', beihai: 'coast', jinyang: 'valley',
  luoyang: 'bend', changan: 'diagonal', tianshui: 'gorge', wuwei: 'maze', chenliu: 'river', puyang: 'fork', xuchang: 'open',
  runan: 'ponds', xiaopei: 'terrace', xiapi: 'ponds', shouchun: 'diagonal', lujiang: 'lake', wan: 'terrace', xiangyang: 'island',
  jiangling: 'delta', jiangxia: 'strait', changsha: 'fork', lingling: 'valley', guiyang: 'pass', jianye: 'harbor', wu: 'isles',
  kuaiji: 'sea', yuzhang: 'isles', hanzhong: 'basin', chengdu: 'riverside', jiangzhou: 'island', yongan: 'narrows', jianning: 'fort', nanhai: 'twin',
};

/** 표에 없는 도시: 땅에 맞는 틀 가운데 하나 */
function fitting(p: FieldProfile): LayoutId[] {
  if (p.lake) return ['lake'];
  if (p.river > 0) return p.mountains >= 2 ? ['valley', 'gorge', 'diagonal'] : ['river', 'bend', 'diagonal', 'delta', 'island', 'fork', 'riverside'];
  if (p.coast) return ['coast'];
  if (p.mountains >= 1) return ['gorge', 'pass', 'fort', 'maze', 'basin', 'twin'];
  return p.forest >= 2 ? ['woods', 'terrace'] : ['open', 'ponds', 'terrace', 'woods'];
}

const { width: W, height: H } = BATTLE;
/** 공격군이 늘어서는 줄 */
export const START_X = 2;
/** 기본 지형 (도시 정보가 없을 때) */
const DEFAULT_PROFILE: FieldProfile = { river: 1, mountains: 1, forest: 2, hills: 1, coast: false, lake: false, region: 'none' };

export function makeField(cityId: string, profile: FieldProfile = DEFAULT_PROFILE, want?: LayoutId): Field {
  let h = 2166136261;
  for (const ch of cityId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const r: Rng = { seed: h };
  const roll = randInt(r, 0, 999);
  const fits = fitting(profile);
  let fleet: { x: number; y: number }[] = []; // 수비 함대가 떠 있는 자리
  const layout = want ?? CITY_LAYOUT[cityId] ?? fits[roll % fits.length];
  const naval = isNavalLayout(layout);
  const wide = profile.river === 2;
  let tiles: Terrain[] = Array(W * H).fill('plain');
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const set = (x: number, y: number, t: Terrain) => { if (inside(x, y)) tiles[y * W + x] = t; };
  const get = (x: number, y: number): Terrain | null => (inside(x, y) ? tiles[y * W + x] : null);
  const rect = (x0: number, y0: number, x1: number, y1: number, t: Terrain) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, t); };
  const clump = (t: Terrain, size: number, cx = randInt(r, 4, W - 6), cy = randInt(r, 0, H - 1)) => {
    for (let k = 0; k < size; k++) set(cx + randInt(r, -1, 1), cy + randInt(r, -1, 1), t);
  };
  const scatter = (mul: number) => {
    for (let i = 0; i < profile.forest * mul; i++) clump('forest', 5);
    for (let i = 0; i < profile.hills * mul; i++) clump('hill', 4);
  };
  /** 가장자리에서 dep(x)칸 깊이까지 산 */
  const massif = (top: boolean, x0: number, x1: number, dep: (x: number) => number) => {
    for (let x = x0; x <= x1; x++) for (let k = 0; k < dep(x); k++) set(x, top ? k : H - 1 - k, 'mountain');
  };
  const edgeRidge = (top: boolean) => massif(top, randInt(r, 4, 6), randInt(r, 11, 14), () => 1 + Number(nextRandom(r) < 0.3));
  const blocked = (t: Terrain | null) => t === null || t === 'mountain' || t === 'river';
  /**
   * 위에서 아래로 흐르는 강. at(y)는 그 줄의 왼쪽 끝, n은 너비.
   * 여울은 bands마다 하나씩, 양옆이 막히지 않은 줄에 놓는다
   */
  const stream = (at: (y: number) => number, n: number, bands: [number, number][], y0 = 0, y1 = H - 1) => {
    const xs = Array.from({ length: H }, (_, y) => at(y));
    const fords = bands.flatMap(([a, b]) => {
      const ok = Array.from({ length: b - a + 1 }, (_, i) => a + i).filter((y) => !blocked(get(xs[y] - 1, y)) && !blocked(get(xs[y] + n, y)));
      return ok.length ? [ok[randInt(r, 0, ok.length - 1)]] : [];
    });
    for (let y = y0; y <= y1; y++) for (let x = xs[y]; x < xs[y] + n; x++) set(x, y, fords.includes(y) ? 'plain' : 'river');
  };
  /** 조금씩 흔들리는 물길 */
  const wander = (x0: number, lo: number, hi: number) => {
    const xs: number[] = [];
    let x = x0;
    for (let y = 0; y < H; y++) { xs.push(x); if (nextRandom(r) < 0.3) x = Math.max(lo, Math.min(hi, x + (nextRandom(r) < 0.5 ? -1 : 1))); }
    return (y: number) => xs[y];
  };
  const pool = (cx: number, cy: number, rx: number, ry: number) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) set(x, y, 'river');
  };
  const THREE: [number, number][] = [[0, 4], [5, 9], [10, 14]];

  let keepY = Math.floor(H / 2);
  switch (layout) {
    case 'river': // 가운데를 가로막은 강
      scatter(4);
      if (profile.mountains) edgeRidge(nextRandom(r) < 0.5);
      stream(wander(randInt(r, 8, 10), 7, 11), wide ? 2 : 1, wide ? [[1, 5], [9, 13]] : THREE);
      break;
    case 'bend': // 성의 앞과 아래를 강이 감싼다. 위쪽 모서리의 성으로 여울 셋
      keepY = 5;
      scatter(4);
      if (profile.mountains) massif(false, 4, 9, (x) => (x > 5 && x < 9 ? 2 : 1));
      stream(() => 11, wide ? 2 : 1, [[1, 3], [5, 7]], 0, 9);
      rect(11, 9, W - 1, wide ? 10 : 9, 'river');
      { const x = randInt(r, 15, 17); rect(x, 9, x, 10, 'plain'); }
      break;
    case 'diagonal': // 왼쪽 위에서 오른쪽 아래로 비껴 흐른다
      keepY = 5;
      scatter(4);
      if (profile.mountains) massif(false, 4, 8, (x) => (x < 7 ? 2 : 1));
      stream((y) => 5 + Math.floor(y * 0.65), 2, [[1, 3], [5, 8], [10, 12]]);
      break;
    case 'delta': // 물줄기 둘과 그 사이의 긴 섬
      keepY = 6;
      scatter(3);
      stream(wander(5, 4, 6), 1, THREE);
      stream(wander(11, 11, 12), wide ? 2 : 1, [[2, 5], [8, 12]]);
      clump('forest', 6, 8, 3); clump('hill', 5, 8, 11);
      break;
    case 'valley': // 가로로 흐르는 물이 길을 위아래로 나눈다
      keepY = 5;
      scatter(3);
      massif(true, 4, 12, (x) => 1 + Number(x > 5 && x < 11) + Number(profile.mountains >= 2 && x > 6 && x < 10));
      massif(false, 5, 14, (x) => 1 + Number(x > 6 && x < 13));
      rect(START_X + 1, 9, W - 1, wide ? 10 : 9, 'river');
      for (const [a, b] of [[4, 6], [10, 12], [15, 17]]) { const x = randInt(r, a, b); rect(x, 9, x, 10, 'plain'); }
      break;
    case 'lake': // 큰 호수를 위나 아래로 돌아간다
      scatter(3);
      if (profile.mountains) edgeRidge(true);
      if (profile.river) stream(() => 9, 1, [[1, 2], [12, 13]]); // 호수로 드나드는 물
      pool(9, 7, 3.6, 3.6);
      break;
    case 'coast': // 아래는 바다, 성은 물가에 있다
      keepY = 8;
      scatter(4);
      if (profile.mountains) edgeRidge(true);
      for (let x = 0; x < W - 2; x++) rect(x, H - 2 - Number(x > 5 && x < 12) * randInt(r, 1, 2), x, H - 1, 'river');
      break;
    case 'gorge': // 양쪽 산 사이로 좁아지는 길. 위쪽 산에 샛길 하나
      scatter(3);
      for (const top of [true, false]) massif(top, 5, 12, (x) => (x === 5 || x === 12 ? 3 : 5) - Number(nextRandom(r) < 0.3));
      { const y = randInt(r, 1, 2); rect(4, y, 13, y, 'forest'); }
      if (profile.river) stream(() => 9, 1, [[5, 6], [8, 9], [0, 3]]);
      break;
    case 'pass': // 가운데 산을 위아래 두 고갯길로 돌아간다
      scatter(3);
      for (let x = 6; x <= 12; x++) { const half = x === 6 || x === 12 ? 1 : x === 7 || x === 11 ? 2 : 3; rect(x, 7 - half, x, 7 + half, 'mountain'); }
      rect(8, 1, 10, 2, 'hill'); rect(8, 12, 10, 13, 'forest');
      break;
    case 'fort': // 위아래로 산에 기댄 성. 언덕을 올라 앞에서만 들어간다
      scatter(3);
      massif(true, 11, W - 2, (x) => (x < 13 ? 2 : 4));
      massif(false, 11, W - 2, (x) => (x < 13 ? 2 : 4));
      rect(12, 4, 13, 10, 'hill');
      rect(12, 7, 13, 7, 'plain');
      clump('mountain', 4, 7, 4); clump('mountain', 4, 7, 10);
      break;
    case 'woods': { // 숲을 뚫는 오솔길 둘
      keepY = randInt(r, 5, 9);
      rect(4, 0, 13, H - 1, 'forest');
      for (const y0 of [3, 11]) {
        let y = y0;
        for (let x = 3; x <= 14; x++) { set(x, y, 'plain'); if (nextRandom(r) < 0.4) { y = Math.max(1, Math.min(H - 2, y + (nextRandom(r) < 0.5 ? -1 : 1))); set(x, y, 'plain'); } }
      }
      for (const [x, y] of [[6, 7], [11, 7]]) rect(x - 1, y - 1, x + 1, y + 1, 'plain'); // 빈터
      for (let i = 0; i < 1 + profile.hills; i++) clump('hill', 4);
      break;
    }
    case 'ponds': // 못 사이로 길이 여러 갈래
      scatter(4);
      for (const [x, y] of [[6, 3], [11, 6], [7, 9], [12, 12]]) pool(x + randInt(r, -1, 0), y + randInt(r, 0, 1), 1.9, 1.4);
      break;
    case 'terrace': // 비스듬한 언덕 줄 셋, 저마다 트인 곳이 다르다
      keepY = 5;
      scatter(2);
      for (const [x0, gap] of [[4, 11], [8, 3], [12, 9]]) for (let y = 0; y < H; y++) if (y !== gap && y !== gap + 1) rect(x0 + Math.floor(y / 6), y, x0 + 1 + Math.floor(y / 6), y, 'hill');
      break;
    case 'open': // 막힌 곳 없는 들. 작은 숲과 낮은 언덕 몇 곳
      keepY = randInt(r, 5, 9);
      for (let i = 0; i < 4; i++) clump('forest', 6);
      for (let i = 0; i < 3; i++) clump('hill', 6);
      if (profile.mountains) edgeRidge(nextRandom(r) < 0.5);
      break;
  }
  const bridge = (x0: number, x1: number, y0: number, y1: number) => rect(x0, y0, x1, y1, 'plain');
  switch (layout) {
    case 'island': { // 해자가 성을 빙 두른다. 다리 넷
      scatter(4);
      if (profile.mountains) edgeRidge(true);
      const x0 = wide ? 11 : 12;
      rect(x0, 2, 12, 12, 'river'); rect(12, 2, W - 1, 2, 'river'); rect(12, 12, W - 1, 12, 'river');
      for (const [a, b] of [[4, 6], [8, 10]]) { const y = randInt(r, a, b); bridge(x0, 12, y, y); }
      for (const y of [2, 12]) { const x = randInt(r, 14, 17); bridge(x, x, y, y); }
      break;
    }
    case 'fork': // 위에서 온 강이 가운데서 두 갈래로 갈라진다
      keepY = 5;
      scatter(3);
      stream(() => 10, 2, [[1, 3], [5, 6]], 0, 7);
      stream((y) => 10 - Math.floor((y - 7) * 0.8), 2, [[9, 12]], 8);
      stream((y) => 10 + Math.floor((y - 7) * 0.7), 2, [[9, 12]], 8);
      break;
    case 'riverside': // 길 한쪽을 따라 흐르다 위로 꺾이는 강, 맞은쪽은 산
      keepY = 8;
      scatter(3);
      massif(false, 5, 13, (x) => 1 + Number(x > 6 && x < 12) + Number(profile.mountains > 0 && x > 7 && x < 11));
      rect(START_X + 1, 4, 11, wide ? 5 : 4, 'river'); rect(11, 0, wide ? 12 : 11, wide ? 5 : 4, 'river');
      for (const [a, b] of [[4, 5], [7, 9]]) { const x = randInt(r, a, b); bridge(x, x, 4, 5); }
      { const y = randInt(r, 1, 2); bridge(11, 12, y, y); }
      break;
    case 'maze': // 바위 기둥이 엇갈려 서 있다
      scatter(2);
      for (let k = 0; k < 3; k++) for (let y = k % 2 ? -1 : 1; y < H; y += 5) rect(4 + k * 4, y, 5 + k * 4, y + 2, 'mountain');
      for (let i = 0; i < 4; i++) clump('hill', 3);
      break;
    case 'basin': // 산이 둥글게 두른 분지를 지나간다. 문은 사방에 하나씩
      scatter(3);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const d = Math.hypot((x - 8.5) / 5, (y - 7) / 6);
        if (d > 0.78 && d < 1.08) set(x, y, 'mountain');
      }
      bridge(3, 5, 6, 8); bridge(12, 14, 6, 8); bridge(8, 9, 0, 3); bridge(8, 9, 11, 14);
      if (profile.river) stream(() => 9, 1, [[4, 6], [8, 10]]);
      break;
    case 'twin': // 두 봉우리 사이의 길과 바깥 길 둘
      scatter(3);
      for (const cy of [3, 11]) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const d = Math.hypot(x - 9, (y - cy) * 1.2);
        if (d <= 2.3) set(x, y, 'mountain'); else if (d <= 3.4) set(x, y, 'hill');
      }
      break;
  }
  const isle = (cx: number, cy: number, rx: number, ry: number, top: Terrain = 'forest') => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d <= 1) set(x, y, d <= 0.45 ? top : 'plain');
    }
  };
  /** 매어 둔 배. 수비 함대가 올라타 있다 */
  const moor = (x: number, ys: number[]) => { for (const y of ys) set(x, y, 'ship'); };
  switch (layout) {
    case 'strait': // 넓은 강 하나를 통째로 건넌다. 강 가운데 모래섬 둘
      rect(START_X, 0, 12 + Number(wide), H - 1, 'water');
      isle(7, 3, 1.8, 1.4); isle(8, 11, 1.8, 1.4, 'hill');
      clump('forest', 5, 17, 1); clump('forest', 5, 17, 13);
      moor(12, [4, 6, 8, 10]);
      fleet = [{ x: 12, y: 6 }, { x: 12, y: 8 }];
      break;
    case 'isles': // 크고 작은 섬이 흩어진 호수. 성도 섬 위에 있다
      keepY = randInt(r, 5, 9);
      rect(START_X, 0, W - 1, H - 1, 'water');
      for (const [x, y] of [[5, 3], [5, 11], [8, 7], [11, 2], [11, 12]]) isle(x + randInt(r, 0, 1), y + randInt(r, -1, 1), 1.2 + nextRandom(r) * 0.9, 1.2 + nextRandom(r) * 0.5, nextRandom(r) < 0.4 ? 'hill' : 'forest');
      moor(13, [keepY - 2, keepY - 1, keepY + 1, keepY + 2]);
      fleet = [{ x: 13, y: keepY - 1 }, { x: 13, y: keepY + 1 }];
      break;
    case 'harbor': // 위는 배를 늘어놓은 포구, 아래는 물가를 따라 걷는 길
      rect(START_X, 0, 13, 10, 'water');
      for (let x = START_X; x < 14; x++) if (nextRandom(r) < 0.45) set(x, 10, 'plain');
      clump('forest', 6, 7, 13); clump('hill', 5, 11, 12); clump('forest', 4, 17, 13);
      moor(9, [1, 3, 5, 7]); moor(12, [2, 4, 6, 8]);
      rect(13, 5, 13, 5, 'plain'); rect(13, 8, 13, 8, 'plain'); // 부두
      fleet = [{ x: 12, y: 6 }, { x: 12, y: 8 }];
      break;
    case 'narrows': // 벼랑 사이로 흐르는 물길을 거슬러 오른다. 물 가운데 바위
      rect(START_X, 3, 13, 11, 'water');
      for (const top of [true, false]) massif(top, 3, 13, (x) => (x > 5 && x < 11 ? 4 : 3) + Number(nextRandom(r) < 0.3));
      for (const [x, y] of [[5, 6], [8, 8], [10, 5]]) set(x + randInt(r, 0, 1), y, 'mountain');
      moor(12, [6, 8]);
      fleet = [{ x: 12, y: 6 }, { x: 12, y: 8 }];
      break;
    case 'sea': // 탁 트인 바다. 암초와 모래톱
      rect(START_X, 0, 13, H - 1, 'water');
      for (const [x, y] of [[5, 5], [7, 11], [9, 3], [10, 9]]) set(x + randInt(r, 0, 1), y + randInt(r, -1, 1), 'mountain');
      isle(7, 7, 1.7, 1.1, 'plain');
      clump('forest', 5, 18, 1); clump('hill', 4, 17, 13);
      moor(12, [4, 6, 8, 10]);
      fleet = [{ x: 12, y: 6 }, { x: 12, y: 8 }];
      break;
  }
  if (profile.coast && layout !== 'coast' && !naval) for (let x = 3; x < W - 5; x++) set(x, H - 1, 'river');

  // 절반은 위아래를 뒤집는다 (바다는 늘 아래)
  if ((!profile.coast || naval) && roll % 2) {
    tiles = tiles.map((_, i) => tiles[(H - 1 - Math.floor(i / W)) * W + (i % W)]);
    keepY = H - 1 - keepY;
    fleet = fleet.map((f) => ({ x: f.x, y: H - 1 - f.y }));
  }
  // 성: 오른쪽 6×6, 가운데가 본성. 둘레 한 칸은 물이나 산이 막지 않게 비운다
  const R = CASTLE.half, keep = { x: W - R - 1, y: keepY };
  for (let y = keep.y - R - 1; y <= keep.y + R; y++) for (let x = keep.x - R - 1; x <= keep.x + R; x++) if (blocked(get(x, y))) set(x, y, 'plain');
  rect(keep.x - R, keep.y - R, keep.x + R - 1, keep.y + R - 1, 'castle');
  set(keep.x, keep.y, 'keep');
  // 출발 지점은 평지로. 수상전에서는 물가에 배를 띄우고 시작한다
  rect(0, 0, naval ? START_X - 1 : START_X, H - 1, 'plain');

  // 창병이 출발점에서 본성까지 갈 수 있어야 한다. 막혔으면 가운데 줄을 평지로 튼다
  const reach = new Set<number>();
  const q: number[] = [];
  for (let y = 0; y < H; y++) { reach.add(y * W); q.push(y * W); }
  while (q.length) {
    const i = q.pop()!;
    const x = i % W, y = Math.floor(i / W);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = get(x + dx, y + dy), ni = (y + dy) * W + x + dx;
      if (t === null || reach.has(ni) || !Number.isFinite(moveCost(t, 'spear'))) continue;
      reach.add(ni);
      q.push(ni);
    }
  }
  if (!reach.has(keep.y * W + keep.x)) for (let x = 0; x < keep.x - R; x++) if (blocked(get(x, keep.y))) set(x, keep.y, 'plain');
  return { tiles, keep, layout, fleet };
}
