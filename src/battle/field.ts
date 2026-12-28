// 땅 위의 결전: 관도(군량 창고 기습)와 호로관(관문과 여포)
import { alive, checkEnd, createBattle, distanceField, moveUnit, rout, type UnitPlan } from './battle';
import { SETPIECE } from './rules';
import type { BattleState, BattleUnit, Setpiece, Terrain } from './types';

type Rng = { seed: number };
export type FieldPlan = UnitPlan & Pick<BattleUnit, 'forceId' | 'homeCityId' | 'hold' | 'roam' | 'atkMul'> & { at?: number[] };
interface Field { tiles: Terrain[]; keep: { x: number; y: number }; attack: number[][]; defend: number[][] }

const W = SETPIECE.width, H = SETPIECE.height;
const blank = () => {
  const tiles: Terrain[] = Array(W * H).fill('plain');
  return { tiles, put: (t: Terrain, ...at: number[][]) => { for (const [x, y] of at) tiles[y * W + x] = t; } };
};

export const DEPOT = { x: 1, y: 20 };
/** 관도: 왼쪽 원소, 가운데 관도수와 여울, 오른쪽 조조 진영. 아래쪽 산길이 오소로 이어진다 */
export function guanduField(): Field {
  const { tiles, put } = blank();
  for (let y = 0; y < H; y++) if (![3, 7, 11, 15, 20, 21].includes(y)) put('river', [16, y]);
  for (let x = 6; x <= 23; x++) if (x !== 16) put('mountain', [x, 18]);
  put('forest', [5, 1], [6, 1], [7, 0], [12, 7], [13, 13], [13, 2], [19, 1], [20, 0], [21, 1], [7, 20], [12, 21], [20, 21], [25, 20], [4, 12], [5, 13], [10, 16], [19, 16], [20, 16], [27, 2], [28, 1], [3, 5], [27, 18], [29, 15], [29, 16], [8, 5], [2, 9]);
  put('hill', [21, 6], [21, 7], [21, 11], [21, 15], [12, 4], [14, 16], [28, 16], [18, 7], [19, 13], [4, 2], [24, 4], [8, 14], [29, 6]);
  // 조조의 진영: 목책을 두른 높은 터
  for (let y = 10; y <= 12; y++) for (let x = 23; x <= 25; x++) put('castle', [x, y]);
  put('keep', [24, 11]);
  return {
    tiles, keep: { x: 24, y: 11 },
    attack: [[12, 11], [12, 6], [12, 15], [10, 9], [10, 13], [11, 3], [10, 11], [10, 6], [10, 15], [8, 11]],
    defend: [[24, 11], [23, 11], [23, 10], [23, 12], [25, 12], [24, 7], [24, 15], [25, 10]],
  };
}

const GATE = [18, 11];
export const HULAO_GATE = GATE[1] * W + GATE[0];
/** 관문 칸: 성벽보다 약하게 지었다. 전장 크기가 다른 예전 저장에서도 찾는다 */
export const gateCell = (fort: NonNullable<BattleState['fort']>): number =>
  Object.keys(fort.max).map(Number).reduce((a, i) => (fort.max[i] < fort.max[a] ? i : a));
/** 호로관: 산 사이를 막은 관문. 왼쪽 연합군, 오른쪽 동탁군 */
export function hulaoField(): Field {
  const { tiles, put } = blank();
  for (let y = 0; y < H; y++) if (y < 7 || y > 15) put('cliff', [17, y], [18, y], [19, y]);
  for (let y = 7; y <= 15; y++) put(y === GATE[1] ? 'gate' : 'wall', [GATE[0], y]);
  for (const [x, d] of [[12, 1], [13, 2], [14, 3], [15, 4], [16, 5]]) for (let k = 0; k < d; k++) put('mountain', [x, k], [x, H - 1 - k]);
  put('forest', [3, 1], [4, 2], [5, 2], [10, 4], [11, 4], [3, 19], [4, 20], [10, 18], [9, 19], [22, 1], [23, 2], [26, 3], [23, 20], [21, 17], [28, 17], [29, 7], [1, 7], [6, 16], [29, 13]);
  put('hill', [14, 8], [14, 14], [7, 6], [7, 15], [22, 6], [22, 16], [27, 15], [28, 5], [3, 12]);
  put('keep', [25, 11]);
  return {
    tiles, keep: { x: 25, y: 11 },
    attack: [[12, 11], [12, 10], [12, 12], [11, 8], [11, 14], [9, 11], [10, 10], [10, 12], [9, 8], [9, 14]],
    defend: [[16, 11], [19, 11], [18, 10], [18, 12], [25, 11], [20, 10], [18, 9], [20, 12]],
  };
}

export function createFieldBattle(opts: {
  field: Field;
  attackerForceId: string;
  defenderForceId: string;
  fromCityId: string;
  cityId: string;
  setpiece: Setpiece;
  maxDays: number;
  attackers: FieldPlan[];
  defenders: FieldPlan[];
  depotTip?: number;
  fort?: { level: number; gate: number; wall: number };
  opening: string;
}): BattleState {
  const { field, fort, ...rest } = opts;
  const b = createBattle({ ...rest, fort: undefined, cityDefense: 0 });
  delete b.layout;
  b.width = W;
  b.height = H;
  b.tiles = field.tiles;
  b.keep = field.keep;
  b.maxDays = opts.maxDays;
  b.setpiece = opts.setpiece;
  b.log = [opts.opening];
  for (const side of ['attack', 'defend'] as const) {
    const plans = side === 'attack' ? opts.attackers : opts.defenders;
    b.units.filter((u) => u.side === side).forEach((u, i) => {
      const p = plans[i];
      [u.x, u.y] = p.at ?? field[side][i];
      u.forceId = p.forceId;
      u.homeCityId = p.homeCityId;
      if (p.hold) u.hold = true;
      if (p.roam) u.roam = p.roam;
      if (p.atkMul) u.atkMul = p.atkMul;
    });
  }
  if (opts.depotTip) b.depot = { ...DEPOT, tipDay: opts.depotTip, known: false, burnt: false };
  if (fort) {
    b.fort = { level: fort.level, hp: {}, max: {} };
    b.tiles.forEach((t, i) => {
      if (t !== 'gate' && t !== 'wall') return;
      b.fort!.max[i] = b.fort!.hp[i] = t === 'gate' ? fort.gate : fort.wall;
    });
  }
  return b;
}

const near = (a: { x: number; y: number }, c: { x: number; y: number }) => Math.abs(a.x - c.x) + Math.abs(a.y - c.y);

/** 으뜸 장수에게 일기토를 걸 때 함께 덤빌 의형제: 상대의 2칸 안에 있는 인연 있는 부대 */
export function duelHelpers(b: BattleState, a: BattleUnit, foe: BattleUnit): BattleUnit[] {
  if (!foe.officerId || b.setpiece?.champion !== foe.officerId || a.side === foe.side) return [];
  return alive(b, a.side).filter((u) => u.id !== a.id && u.officerId && a.bonds?.includes(u.officerId) && u.confused <= 0 && near(u, foe) <= 2);
}

/** 수비군이 알려진 군량 창고에 들어가면 불태운다 */
export function reachDepot(b: BattleState, u: BattleUnit) {
  const d = b.depot;
  if (!d || !d.known || d.burnt || u.side !== 'defend' || u.x !== d.x || u.y !== d.y) return;
  d.burnt = true;
  for (const e of alive(b, 'attack')) { e.morale = Math.max(1, e.morale - SETPIECE.depotShock); delete e.hold; }
  b.log.unshift(`${u.name} 부대가 오소의 군량을 불태웠다! 적의 사기가 무너진다 (−${SETPIECE.depotShock})`);
}

export function depotDay(b: BattleState, r: Rng) {
  const d = b.depot!;
  if (d.burnt) {
    for (const u of alive(b, 'attack')) {
      u.morale = Math.max(0, u.morale - SETPIECE.depotDaily);
      if (u.morale <= 0) rout(b, r, u);
    }
    checkEnd(b);
  } else if (!d.known && b.day >= d.tipDay) {
    d.known = true;
    b.log.unshift('적의 모사 허유가 투항해 왔다. “군량은 모두 오소에 있습니다!”');
    for (const u of alive(b, 'defend')) reachDepot(b, u);
  }
}

/** 수비 AI: 군량의 자리를 알면 가장 빠른 부대 하나가 태우러 간다 */
export function aiRaid(b: BattleState, _r: Rng, u: BattleUnit, spots: Map<string, number>): BattleState | null {
  const d = b.depot;
  if (!d?.known || d.burnt || (u.x === b.keep.x && u.y === b.keep.y)) return null;
  const speed = (v: BattleUnit) => (v.type === 'cavalry' ? 100 : 0) - near(v, d);
  const crew = alive(b, 'defend').filter((v) => v.officerId && !(v.x === b.keep.x && v.y === b.keep.y)).sort((a, c) => speed(c) - speed(a))[0];
  if (crew?.id !== u.id) return null;
  const f = distanceField(b, d, u.type, 'defend');
  const at = (k: string) => { const [x, y] = k.split(',').map(Number); return f[y * b.width + x]; };
  const [x, y] = [...spots.keys()].reduce((a, c) => (at(c) < at(a) ? c : a)).split(',').map(Number);
  if (x === u.x && y === u.y) return null; // 길이 막혔으면 앞의 적부터 친다
  const nb = structuredClone(moveUnit(b, u.id, x, y));
  if (alive(nb, 'attack').some((e) => near(e, { x, y }) === 1)) return attackAfterMove(nb, u.id);
  const v = nb.units.find((w) => w.id === u.id)!;
  v.done = true;
  return nb;
}
/** 창고 앞을 막은 적이 있으면 이동한 자리에서 싸울 수 있게, 행동은 남겨 둔다 */
const attackAfterMove = (b: BattleState, id: string) => { b.units.find((w) => w.id === id)!.moved = true; return b; };
