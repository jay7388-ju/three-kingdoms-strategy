// 땅 위의 결전: 관도(군량 창고 기습)와 호로관(관문과 여포)
import { alive, checkEnd, createBattle, distanceField, moveUnit, rout, type UnitPlan } from './battle';
import { BATTLE, SETPIECE } from './rules';
import type { BattleState, BattleUnit, Setpiece, Terrain } from './types';

type Rng = { seed: number };
export type FieldPlan = UnitPlan & Pick<BattleUnit, 'forceId' | 'homeCityId' | 'hold' | 'roam' | 'atkMul'> & { at?: number[] };
interface Field { tiles: Terrain[]; keep: { x: number; y: number }; attack: number[][]; defend: number[][] }

const W = BATTLE.width, H = BATTLE.height;
const blank = () => {
  const tiles: Terrain[] = Array(W * H).fill('plain');
  return { tiles, put: (t: Terrain, ...at: number[][]) => { for (const [x, y] of at) tiles[y * W + x] = t; } };
};

export const DEPOT = { x: 1, y: 10 };
/** 관도: 왼쪽 원소, 가운데 관도수와 여울 셋, 오른쪽 조조 진영. 아래쪽 산길이 오소로 이어진다 */
export function guanduField(): Field {
  const { tiles, put } = blank();
  for (let y = 0; y < H; y++) if (![2, 5, 7, 10, 11].includes(y)) put('river', [8, y]);
  for (let x = 3; x <= 11; x++) if (x !== 8) put('mountain', [x, 9]);
  put('river', [8, 9]);
  put('forest', [4, 1], [5, 1], [5, 4], [6, 7], [10, 1], [11, 0], [4, 11], [6, 11], [10, 11], [12, 11], [3, 6]);
  put('hill', [11, 3], [11, 5], [11, 7], [6, 3], [14, 8]);
  // 조조의 진영: 목책을 두른 높은 터
  for (let y = 4; y <= 6; y++) for (let x = 12; x <= 14; x++) put('castle', [x, y]);
  put('keep', [13, 5]);
  return {
    tiles, keep: { x: 13, y: 5 },
    attack: [[4, 5], [4, 3], [4, 7], [2, 4], [2, 6], [3, 2]],
    defend: [[13, 5], [12, 5], [12, 4], [12, 6], [14, 6], [13, 2]],
  };
}

const GATE = [9, 6];
export const HULAO_GATE = GATE[1] * W + GATE[0];
/** 호로관: 산 사이를 막은 관문. 왼쪽 연합군, 오른쪽 동탁군 */
export function hulaoField(): Field {
  const { tiles, put } = blank();
  for (let y = 0; y < H; y++) if (y < 4 || y > 8) put('cliff', [8, y], [9, y], [10, y]);
  for (let y = 4; y <= 8; y++) put(y === GATE[1] ? 'gate' : 'wall', [9, y]);
  put('mountain', [6, 0], [7, 0], [7, 1], [6, 11], [7, 11], [7, 10]);
  put('forest', [3, 1], [4, 2], [3, 10], [5, 9], [12, 1], [13, 10]);
  put('hill', [5, 4], [5, 8], [12, 3], [12, 9]);
  put('keep', [13, 6]);
  return {
    tiles, keep: { x: 13, y: 6 },
    attack: [[3, 6], [3, 5], [3, 7], [2, 3], [2, 9], [1, 6]],
    defend: [[7, 6], [10, 6], [9, 5], [9, 7], [13, 6], [11, 5]],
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
