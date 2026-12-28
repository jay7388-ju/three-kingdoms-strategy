import { aiUltimate, canUltimate, ultTargets, castUltimate } from './ultimate';
import { APT_MUL, type Grade, type Ultimate } from '../game/officers';
import { BOND_RULES } from '../game/bonds';
import { nextRandom } from '../game/random';
import { aiRaid, depotDay, reachDepot } from './field';
import { BATTLE, CASTLE, COMMAND, RIVER, SETPIECE, STRUCT_HIT, TERRAIN_DEFENSE, TIER, TOWER, UNIT_INFO, moveCost } from './rules';
import type { ArcherTower, BattleState, BattleUnit, Side, StructureKind, Terrain, UnitType } from './types';
import { aiHeal, aiSpecial } from './tactics';
import { beginSiege, fallBack, fieldBroken, heightMul, marchTogether, pitchedOrder, shouldWithdraw, siteTaste, takeSite } from './pitched';
import { choosePlan, orderFor, raidBonus, updatePlan } from './stance';
import { aiFire, chaseBonus, campDamage, keepDeck, northOrder, onFire, riverDay, routedFleet, southOrder } from './river';
import { j } from '../game/josa';
import type { FieldProfile } from '../data/terrain';
import { isNavalLayout, makeField, START_X } from './maps';
export { makeField };

type Rng = { seed: number };

export interface UnitPlan {
  officerId: string | null;
  name: string;
  type: UnitType;
  troops: number;
  leadership: number;
  war: number;
  intelligence: number;
  training: number;
  skills?: string[];
  moveBonus?: number;
  tier?: number; // 병종 단계 1~3
  apt?: Grade; // 이 병종의 적성
  ult?: Ultimate | null; // 필살기
  bonds?: string[]; // 인연 있는 장수
  naval?: boolean; // 물에 익숙한 부대
}

/** 부대 하나를 만든다 */
export const makeUnit = (p: UnitPlan, side: Side, id: string, x: number, y: number): BattleUnit => ({
  id,
  officerId: p.officerId,
  name: p.name,
  side,
  type: p.type,
  troops: p.troops,
  maxTroops: p.troops,
  morale: Math.min(100, 60 + Math.floor(p.training / 4)),
  x,
  y,
  moved: false,
  done: false,
  routed: false,
  leadership: p.leadership,
  war: p.war,
  intelligence: p.intelligence,
  training: p.training,
  confused: 0,
  skills: p.skills ?? [],
  moveBonus: (p.moveBonus ?? 0) + (p.type === 'cavalry' && (p.tier ?? 1) >= 3 ? 1 : 0),
  tier: p.tier ?? 1,
  ...(p.apt ? { apt: p.apt } : {}),
  ...(p.ult ? { ult: p.ult, ultUsed: false } : {}),
  ...(p.bonds?.length ? { bonds: p.bonds } : {}),
  ...(p.naval ? { naval: true } : {}),
  exp: 0,
  growth: {},
});

export function createBattle(opts: {
  attackerForceId: string;
  defenderForceId: string | null;
  fromCityId: string;
  cityId: string;
  cityDefense: number;
  profile?: FieldProfile;
  attackers: UnitPlan[];
  defenders: UnitPlan[];
  /** 성벽·성문 (없으면 예전처럼 성곽을 걸어 들어갈 수 있다) */
  fort?: { level: number; gate: number; wall: number; damage: number; towers?: number; militia?: boolean };
}): BattleState {
  const { tiles, keep, layout, fleet } = makeField(opts.cityId, opts.profile);
  let fort: BattleState['fort'];
  if (opts.fort) {
    // 6×6 성곽의 바깥 둘레가 성벽, 왼쪽(공격군 쪽) 가운데가 성문. 지난 전투에서 부서진 만큼 깎인 채로 시작한다
    const W = BATTLE.width, R = CASTLE.half;
    fort = { level: opts.fort.level, hp: {}, max: {}, towers: [], ...(opts.fort.militia ? { militia: true } : {}) };
    // 궁병탑은 성벽 모서리 바로 바깥에 선다. 공격군 쪽 두 모서리부터, 그다음이 뒤쪽이다
    const corners = [[-R - 1, -R - 1], [-R - 1, R], [R, -R - 1], [R, R]];
    for (const [dx, dy] of corners.slice(0, opts.fort.towers ?? 0)) {
      const at = (keep.y + dy) * W + keep.x + dx;
      tiles[at] = 'tower';
      fort.towers!.push({ at, hp: TOWER.hp, day: 0, target: null });
    }
    for (let y = keep.y - R; y < keep.y + R; y++) {
      for (let x = keep.x - R; x < keep.x + R; x++) {
        const ring = y === keep.y - R || y === keep.y + R - 1 || x === keep.x - R || x === keep.x + R - 1;
        if (!ring) continue;
        const gate = x === keep.x - R && y === keep.y;
        const i = y * W + x;
        tiles[i] = gate ? 'gate' : 'wall';
        const max = gate ? opts.fort.gate : opts.fort.wall;
        fort.max[i] = max;
        fort.hp[i] = Math.max(1, Math.round(max * (1 - opts.fort.damage)));
      }
    }
  }
  const H = BATTLE.height;
  const startY = (i: number, n: number) => Math.round(((i + 1) * H) / (n + 1)) - 1;
  const mk = (p: UnitPlan, side: Side, i: number, n: number): BattleUnit => {
    const spots = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1]];
    const [dx, dy] = side === 'defend' ? spots[i % spots.length] : [0, 0];
    return makeUnit(p, side, `${side}-${i}`, side === 'attack' ? START_X : keep.x + dx, side === 'attack' ? startY(i, n) : keep.y + dy);
  };
  const defenders = opts.defenders.map((p, i) => mk(p, 'defend', i, opts.defenders.length));
  // 수상전: 수비가 셋 이상이면 하나나 둘이 성 앞 물 위에서 맞선다 (병기와 대장 부대는 성에 남는다)
  const crew = defenders.slice(1).filter((u) => u.type !== 'ram' && u.type !== 'catapult').slice(0, Math.floor((defenders.length - 1) / 2));
  crew.forEach((u, i) => { if (fleet[i]) Object.assign(u, fleet[i], { roam: RIVER.fleetRoam }); });
  return {
    width: BATTLE.width,
    height: H,
    tiles,
    units: [
      ...opts.attackers.map((p, i) => mk(p, 'attack', i, opts.attackers.length)),
      ...defenders,
    ],
    day: 1,
    maxDays: BATTLE.maxDays,
    attackerForceId: opts.attackerForceId,
    defenderForceId: opts.defenderForceId,
    fromCityId: opts.fromCityId,
    cityId: opts.cityId,
    cityDefense: opts.cityDefense,
    keep,
    layout,
    log: [isNavalLayout(layout) ? '배를 띄웠다. 물 위의 싸움이 시작된다' : '전투 시작'],
    captured: [],
    lastDuel: null,
    result: null,
    ...(fort ? { fort } : {}),
  };
}

export const tileAt = (b: BattleState, x: number, y: number): Terrain => b.tiles[y * b.width + x];
export const unitAt = (b: BattleState, x: number, y: number) => b.units.find((u) => !u.routed && u.x === x && u.y === y);
export const alive = (b: BattleState, side: Side) => b.units.filter((u) => !u.routed && u.side === side);
/** 한쪽의 총 병력: 무너진 부대는 병사가 남았어도 빼고, 아직 오지 않은 지원군은 세지 않는다 */
export const sideTotal = (b: BattleState, side: Side) => {
  const up = alive(b, side);
  return { troops: up.reduce((n, u) => n + u.troops, 0), units: up.length };
};
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 배를 타고 싸우는 전장인가 */
export const isNaval = (b: BattleState) => isNavalLayout(b.layout);
/** 물 위(배 위)에 떠 있는가 */
export const afloat = (b: BattleState, u: { x: number; y: number }) => ['water', 'ship'].includes(tileAt(b, u.x, u.y));
const tierOf = (u: BattleUnit) => Math.max(1, Math.min(3, u.tier ?? 1));
/** 이 부대의 최대 사거리 (장궁병·연노병은 한 칸 더 멀리 쏜다) */
export const rangeOf = (u: BattleUnit) => UNIT_INFO[u.type].range + (u.type === 'archer' && tierOf(u) >= 2 ? TIER.bowRange : 0);

/** 이 부대가 그 칸에 들어가는 비용. 물에 익숙하면 강을 빨리 건너고, 불타는 배에는 못 오른다 */
export function stepCost(b: BattleState, u: BattleUnit, x: number, y: number): number {
  const t = tileAt(b, x, y);
  if (onFire(b, x, y)) return Infinity;
  // 수상전에서는 배가 움직이므로 병종과 상관없이 같은 빠르기로 간다
  if (isNaval(b) && (t === 'water' || t === 'ship')) return (UNIT_INFO[u.type].move + (u.moveBonus ?? 0)) / (u.naval ? RIVER.boat.naval : RIVER.boat.other);
  // 적벽: 선단이 무너지거나 총공격이 시작되면 모두 돛을 올리고 내달린다
  if (t === 'water' && (routedFleet(b) || b.river?.phase === 'assault')) return RIVER.sail;
  return t === 'water' && u.naval ? 1 : moveCost(t, u.type, u.side);
}

/** 이동할 수 있는 칸들 (적 부대 칸은 지나갈 수 없고, 적과 붙으면 그 자리에서 멈춘다) */
export function reachable(b: BattleState, u: BattleUnit): Map<string, number> {
  const best = new Map<string, number>([[`${u.x},${u.y}`, 0]]);
  if (u.moved) return best;
  const full = UNIT_INFO[u.type].move + (u.moveBonus ?? 0);
  const budget = u.spent ? Math.min(TIER.againMove, full) : full;
  const queue: [number, number, number][] = [[u.x, u.y, 0]];
  const zoc = (x: number, y: number) =>
    b.units.some((o) => !o.routed && o.side !== u.side && dist(o, { x, y }) === 1);
  while (queue.length) {
    queue.sort((a, c) => a[2] - c[2]);
    const [x, y, c] = queue.shift()!;
    if (c > (best.get(`${x},${y}`) ?? Infinity)) continue;
    if ((x !== u.x || y !== u.y) && zoc(x, y)) continue; // 적에게 붙으면 더 못 간다
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= b.width || ny >= b.height) continue;
      const other = unitAt(b, nx, ny);
      if (other && other.side !== u.side) continue;
      const nc = c + stepCost(b, u, nx, ny);
      if (nc > budget + 1e-9) continue;
      const key = `${nx},${ny}`;
      if (nc < (best.get(key) ?? Infinity)) {
        best.set(key, nc);
        queue.push([nx, ny, nc]);
      }
    }
  }
  // 아군이 서 있는 칸에는 멈출 수 없다
  for (const key of [...best.keys()]) {
    const [x, y] = key.split(',').map(Number);
    const o = unitAt(b, x, y);
    if (o && o.id !== u.id) best.delete(key);
  }
  return best;
}

/** (x, y)에 선 이 부대의 공격이 (tx, ty)에 닿는가. 창은 서 있는 성벽·성문·궁병탑 너머를 찌르지 못한다 (화살과 돌은 넘어간다) */
function inReach(b: BattleState, u: BattleUnit, x: number, y: number, tx: number, ty: number): boolean {
  const n = dist({ x, y }, { x: tx, y: ty });
  if (n < UNIT_INFO[u.type].minRange || n > rangeOf(u)) return false;
  if (u.type !== 'spear' || n < 2) return true;
  const open = (cx: number, cy: number) => !['wall', 'gate', 'tower'].includes(tileAt(b, cx, cy));
  return x === tx || y === ty ? open((x + tx) / 2, (y + ty) / 2) : open(x, ty) || open(tx, y);
}

/** 그 자리에서 공격이 닿는 칸들 (사거리 고리, 맵 밖은 뺀다) */
export function rangeCells(b: BattleState, u: BattleUnit, x = u.x, y = u.y): string[] {
  const range = rangeOf(u);
  const out: string[] = [];
  for (let ty = Math.max(0, y - range); ty <= Math.min(b.height - 1, y + range); ty++)
    for (let tx = Math.max(0, x - range); tx <= Math.min(b.width - 1, x + range); tx++) {
      if (inReach(b, u, x, y, tx, ty)) out.push(`${tx},${ty}`);
    }
  return out;
}

/** 이동한 다음 공격까지 했을 때 닿는 칸들. 이미 움직였으면 지금 자리의 사거리와 같다 */
export function strikeCells(b: BattleState, u: BattleUnit): Set<string> {
  const out = new Set<string>();
  for (const key of reachable(b, u).keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const c of rangeCells(b, u, x, y)) out.add(c);
  }
  return out;
}

/** 지금 자리에서 공격할 수 있는 적 */
export function targetsFrom(b: BattleState, u: BattleUnit, x = u.x, y = u.y): BattleUnit[] {
  if (u.spent) return [];
  return b.units.filter((o) => !o.routed && o.side !== u.side && inReach(b, u, x, y, o.x, o.y));
}

/** 아직 서 있는 궁병탑들 */
export const towersUp = (b: BattleState): ArcherTower[] => (b.fort?.towers ?? []).filter((t) => t.hp > 0);
/** 칠 시설의 남은 내구도 */
export const structureHp = (b: BattleState, t: { i: number; kind: StructureKind }) =>
  (t.kind === 'tower' ? b.fort?.towers?.find((v) => v.at === t.i)?.hp : b.fort?.hp[t.i]) ?? 0;
export const STRUCT_NAME: Record<StructureKind, string> = { gate: '성문', wall: '성벽', tower: '궁병탑' };

/** 지금 자리에서 칠 수 있는 성문·성벽·궁병탑 칸 (공격군만) */
export function structuresFrom(b: BattleState, u: BattleUnit, x = u.x, y = u.y): { x: number; y: number; i: number; kind: StructureKind }[] {
  if (!b.fort || u.side !== 'attack' || u.spent) return [];
  const { minRange } = UNIT_INFO[u.type];
  const range = u.type === 'spear' ? 1 : rangeOf(u); // 창으로 성을 부수려면 붙어야 한다
  const out: { x: number; y: number; i: number; kind: StructureKind }[] = [];
  for (const i of [...Object.keys(b.fort.hp).map(Number), ...towersUp(b).map((t) => t.at)]) {
    const sx = i % b.width, sy = Math.floor(i / b.width);
    const d = Math.abs(sx - x) + Math.abs(sy - y);
    const kind = b.tiles[i] as StructureKind;
    // 성문은 비스듬히 붙어서도 친다. 문 앞 한 칸에만 매달리지 않고 세 부대가 함께 부술 수 있다 (결전은 관문의 좁은 자리에 맞춰 병력을 정해서 뺀다)
    const beside = !b.setpiece && kind === 'gate' && minRange <= 1 && Math.abs(sx - x) === 1 && Math.abs(sy - y) === 1;
    if ((d >= minRange && d <= range) || beside) out.push({ x: sx, y: sy, i, kind });
  }
  return out;
}

/** 성문 칸: 성벽보다 약하게 지었다. 전장이나 성의 크기가 다른 예전 저장에서도, 무너진 뒤에도 찾는다 */
export const gateCell = (fort: NonNullable<BattleState['fort']>): number =>
  Object.keys(fort.max).map(Number).reduce((a, i) => (fort.max[i] < fort.max[a] ? i : a));

/** 성문에 바로 붙어 칠 수 있는 성 밖의 칸들 (성문이 무너졌으면 빈 목록) */
export function gateFront(b: BattleState): { x: number; y: number }[] {
  if (!b.fort) return [];
  const out: { x: number; y: number }[] = [];
  for (const i of Object.keys(b.fort.hp).map(Number).filter((k) => b.tiles[k] === 'gate')) {
    const x = (i % b.width) - 1, gy = Math.floor(i / b.width);
    for (const y of b.setpiece ? [gy] : [gy - 1, gy, gy + 1]) if (Number.isFinite(moveCost(tileAt(b, x, y), 'spear'))) out.push({ x, y });
  }
  return out;
}

/** 성문·성벽·궁병탑에 주는 예상 피해 (난수 없음) */
export function estimateStructure(u: BattleUnit, kind: StructureKind): number {
  const h = STRUCT_HIT[u.type];
  const siege = (u.skills?.includes('siege') ? 1.3 : 1) * aptMul(u);
  if (h.fixed) return Math.round(h[kind] * (0.6 + 0.4 * Math.min(1, u.troops / Math.max(1, u.maxTroops))) * siege);
  return Math.round(power(u) * 0.022 * h[kind] * siege);
}

/** 성문·성벽을 친다. 내구도가 0이 되면 무너진 터(성곽 칸)가 되어 지나갈 수 있다 */
export function attackStructure(b0: BattleState, r: Rng, unitId: string, x: number, y: number): BattleState {
  const b = structuredClone(b0);
  const u = b.units.find((v) => v.id === unitId)!;
  const i = y * b.width + x;
  const target = structuresFrom(b, u).find((t) => t.i === i);
  if (u.done || b.result || !target || !b.fort) return b0;
  const dmg = Math.max(1, Math.round(estimateStructure(u, target.kind) * (0.9 + nextRandom(r) * 0.2)));
  const name = STRUCT_NAME[target.kind];
  if (target.kind === 'tower') {
    const tower = b.fort.towers!.find((t) => t.at === i)!;
    tower.hp = Math.max(0, tower.hp - dmg);
    if (tower.hp <= 0) b.tiles[i] = 'plain';
    b.log.unshift(tower.hp <= 0 ? `${u.name} 부대가 궁병탑을 무너뜨렸다!` : `${u.name} → ${name}: 내구도 ${dmg} 피해 (남은 ${tower.hp})`);
    earn(u, tower.hp <= 0 ? 8 : 3, { leadership: 1 });
    endStrike(u);
    return b;
  }
  b.fort.hp[i] = Math.max(0, b.fort.hp[i] - dmg);
  if (b.fort.hp[i] <= 0) {
    delete b.fort.hp[i];
    b.tiles[i] = 'castle';
    b.log.unshift(`${j(name, '이가')} 무너졌다!`);
    if (!b.fort.open && !keepBlocked(b)) {
      b.fort.open = true;
      if (!b.setpiece) b.log.unshift('성이 뚫렸다! 성 안의 수비군이 기댈 곳을 잃는다');
    }
    earn(u, 12, { leadership: 1 });
  } else {
    b.log.unshift(`${u.name} → ${name}: 내구도 ${dmg} 피해 (남은 ${b.fort.hp[i]})`);
    earn(u, 3, { leadership: 1 });
  }
  endStrike(u);
  return b;
}

/** 궁병탑의 화살이 닿는 칸인가 */
const towerReaches = (b: BattleState, t: ArcherTower, x: number, y: number) =>
  dist({ x: t.at % b.width, y: Math.floor(t.at / b.width) }, { x, y }) <= TOWER.range;
/** 서 있는 궁병탑 가운데 하나라도 닿는 칸인가 */
export const inTowerRange = (b: BattleState, x: number, y: number) => towersUp(b).some((t) => towerReaches(b, t, x, y));

/** 궁병탑 하나의 예상 피해 (난수 없음) */
export function estimateTower(b: BattleState, u: BattleUnit): number {
  const engine = u.type === 'ram' || u.type === 'catapult';
  return Math.max(1, Math.floor(Math.min(TOWER.troops, u.troops * (engine ? TOWER.engineShare : TOWER.maxShare)) * TERRAIN_DEFENSE[tileAt(b, u.x, u.y)]));
}

/** 수비군 차례에 탑마다 하루 한 번 저절로 쏜다. 가장 아플 부대를, 같으면 병사가 적은 부대를 노린다 */
export function fireTowers(b0: BattleState, r: Rng): BattleState {
  let b = b0;
  for (const { at } of towersUp(b0)) {
    if (b.result) break;
    const tower = b.fort!.towers!.find((t) => t.at === at)!;
    const list = tower.day >= b.day ? [] : alive(b, 'attack').filter((u) => towerReaches(b, tower, u.x, u.y));
    if (!list.length) continue;
    if (b === b0) b = structuredClone(b0);
    const worth = (u: BattleUnit) => estimateTower(b, u) - u.troops / 1e6;
    const id = list.reduce((a, c) => (worth(c) > worth(a) ? c : a)).id;
    const t = b.units.find((u) => u.id === id)!;
    const before = b.log.length, had = t.troops;
    damage(b, r, t, Math.max(1, Math.round(estimateTower(b, t) * (0.9 + nextRandom(r) * 0.2))), TOWER.morale);
    logBefore(b, before, `궁병탑 → ${t.name}: 병사 ${(had - t.troops).toLocaleString()} 피해`);
    Object.assign(b.fort!.towers!.find((v) => v.at === at)!, { day: b.day, target: id });
    checkEnd(b);
  }
  return b;
}

/** 부대 전투력: 병력 × 통솔·무력 × 훈련 × 사기 */
export function power(u: BattleUnit): number {
  return u.troops * (0.55 + u.leadership / 220 + u.war / 450) * (0.6 + u.training / 250) * (0.7 + u.morale / 333);
}

/** 공격을 마친다. 호표기(기병 3단계)는 짧게 한 번 더 움직일 수 있다 */
function endStrike(u: BattleUnit) {
  const again = u.type === 'cavalry' && tierOf(u) >= 3 && !u.routed;
  u.moved = !again;
  u.done = !again;
  if (again) u.spent = true;
}

/** 병종 적성 배수 (공격은 그대로, 방어는 절반만) */
export const aptMul = (u: BattleUnit) => APT_MUL[u.apt ?? 'B'];

function defenseMul(b: BattleState, u: BattleUnit): number {
  const on = tileAt(b, u.x, u.y);
  const inside = u.side === 'defend' && (on === 'castle' || on === 'keep' || on === 'wall' || on === 'gate');
  const hold = inside && b.fort?.open && !b.setpiece ? CASTLE.breached : 1; // 성이 뚫리면 기댈 곳이 줄어든다
  let m = (isNaval(b) && on === 'water' ? RIVER.boatDef : isNaval(b) && on === 'ship' ? RIVER.deckDef : 1 - (1 - TERRAIN_DEFENSE[on]) * hold) / UNIT_INFO[u.type].def / TIER.def[tierOf(u) - 1] / (1 + (aptMul(u) - 1) * 0.5);
  if (u.skills?.includes('ironwall')) m *= 0.9;
  if (u.side === 'defend' && b.fort?.militia) m *= CASTLE.militia; // 고을 의병
  if (inside) {
    m *= 1 - Math.min(CASTLE.defenseMax, b.cityDefense / CASTLE.defensePer) * hold;
    if (u.skills?.includes('defender')) m *= 0.85; // 수성 특기
  }
  return m;
}

function typeMul(a: BattleUnit, d: BattleUnit) {
  // 극병(창병 3단계)은 기병을 더 잘 막는다
  if (UNIT_INFO[a.type].beats === d.type) return a.type === 'spear' && tierOf(a) >= 3 ? BATTLE.counterBonus + 0.15 : BATTLE.counterBonus;
  if (UNIT_INFO[d.type].beats === a.type) return BATTLE.counterPenalty;
  return 1;
}

/** 같은 편으로 싸우고 있는 인연 있는 부대들 */
export const bondMates = (b: BattleState, u: BattleUnit) =>
  u.bonds?.length ? b.units.filter((o) => !o.routed && o.side === u.side && o.id !== u.id && o.officerId && u.bonds!.includes(o.officerId)) : [];

/** 지력으로 정해지는 책사의 지휘 (0이면 책사가 아니다) */
export const commandOf = (intelligence: number) => (intelligence < COMMAND.minInt ? 0 : Math.min(COMMAND.max, (intelligence - COMMAND.from) / COMMAND.per));
/** 책사 부대인가 (부채 표지) */
export const isAdvisor = (u: BattleUnit) => !!u.officerId && commandOf(u.intelligence) > 0;
/** 이 장수가 지금 곁의 아군에게 주는 지휘. 혼란에 빠지면 지휘하지 못한다. 결전은 승률을 따로 맞춰 두어 뺀다 */
export const commandRate = (b: BattleState, u: BattleUnit) => (b.setpiece || !isAdvisor(u) || u.routed || u.confused > 0 ? 0 : commandOf(u.intelligence));

/** 이 부대가 받는 책사의 지휘. 스스로에게는 듣지 않고, 여럿이면 가장 높은 하나만 */
export function commandFor(b: BattleState, u: BattleUnit): { by: BattleUnit; rate: number } | null {
  let best: { by: BattleUnit; rate: number } | null = null;
  for (const o of b.units) {
    if (o.side !== u.side || o.id === u.id || dist(o, u) > COMMAND.range) continue;
    const rate = commandRate(b, o);
    if (rate > (best?.rate ?? 0)) best = { by: o, rate };
  }
  return best;
}

/** 공격군의 화살이 서 있는 성벽·성문을 넘어가는가 */
function overWall(b: BattleState, a: BattleUnit, d: BattleUnit): boolean {
  if (!b.fort || a.side !== 'attack' || a.type !== 'archer') return false;
  const n = Math.max(Math.abs(a.x - d.x), Math.abs(a.y - d.y));
  for (let k = 1; k < n; k++) if (['wall', 'gate'].includes(tileAt(b, Math.round(a.x + ((d.x - a.x) * k) / n), Math.round(a.y + ((d.y - a.y) * k) / n)))) return true;
  return false;
}

/** 철기병(기병 2단계부터)의 돌격: 제 차례에 멀리 달려와 칠수록 세다 */
const chargeMul = (a: BattleUnit) => (a.type === 'cavalry' && tierOf(a) >= 2 && !a.done ? 1 + Math.min(TIER.chargeMax, (a.run ?? 0) * TIER.chargePerTile) : 1);

/** 한 부대에 너무 많이 뭉치면 넘는 병사는 다 싸우지 못한다. 결전은 병력을 따로 맞춰 두어 뺀다 */
const massMul = (b: BattleState, u: BattleUnit) => {
  const over = u.troops - BATTLE.massCap;
  return b.setpiece || over <= 0 ? 1 : (BATTLE.massCap + over * BATTLE.massOver) / u.troops;
};

/** 한 번 치는 예상 피해 (난수 없음) */
export function estimateDamage(b: BattleState, a: BattleUnit, d: BattleUnit): number {
  const ranged = dist(a, d) > 1;
  const skill = (a.type === 'cavalry' && a.skills?.includes('charge')) || (a.type === 'archer' && a.skills?.includes('archery')) ? 1.15 : 1;
  // 연노병(궁병 3단계)은 연사로 원거리 피해가 줄지 않는다
  const rangedRate = a.type === 'spear' ? BATTLE.spearReachRate : overWall(b, a, d) ? BATTLE.overWallRate : a.type === 'archer' && tierOf(a) >= 3 ? 1 : BATTLE.rangedRate;
  const water = !a.naval && tileAt(b, a.x, a.y) === 'water' ? RIVER.waterAtk : 1;
  const saddle = a.type === 'cavalry' && isNaval(b) && afloat(b, a) ? RIVER.cavalryAfloat : 1; // 배 위에서는 말을 달릴 수 없다
  const guard = d.officerId && b.setpiece?.champion === d.officerId ? SETPIECE.championGuard : campDamage(b, d);
  return Math.floor(power(a) * massMul(b, a) * water * saddle * guard * (a.atkMul ?? 1) * heightMul(b, a.side) * BATTLE.baseDamage * UNIT_INFO[a.type].atk * TIER.atk[a.type][tierOf(a) - 1] * (isNaval(b) && afloat(b, a) ? 1 : chargeMul(a)) * typeMul(a, d) * defenseMul(b, d) * (ranged && a.type !== 'catapult' ? rangedRate : 1) * skill * aptMul(a) * (bondMates(b, a).length ? BOND_RULES.attack : 1) * (1 + (commandFor(b, a)?.rate ?? 0)));
}

export function hit(b: BattleState, r: Rng, a: BattleUnit, d: BattleUnit, rate: number): number {
  const dmg = Math.min(d.troops, Math.max(1, Math.floor(estimateDamage(b, a, d) * rate * (0.9 + nextRandom(r) * 0.2))));
  damage(b, r, d, dmg, 0);
  return dmg;
}

/** 지금 이 부대가 되받아칠 때의 피해 배율. 하루에 여러 번 맞으면 지쳐서 갈수록 약하게 받아친다 (결전은 뺀다) */
export const counterRateOf = (b: BattleState, d: BattleUnit) => BATTLE.counterRate * (b.setpiece ? 1 : BATTLE.counterTire ** (d.countered ?? 0));
/** 한 번 되받아친다 */
function counterHit(b: BattleState, r: Rng, d: BattleUnit, a: BattleUnit): number {
  const n = hit(b, r, d, a, counterRateOf(b, d));
  d.countered = (d.countered ?? 0) + 1;
  return n;
}

/** 장창병(창병 2단계부터)은 달려든 기병을 먼저 찌른다 */
const strikesFirst = (b: BattleState, d: BattleUnit, a: BattleUnit) => d.type === 'spear' && tierOf(d) >= 2 && a.type === 'cavalry' && canCounter(b, d, a);
/** 극병(창병 3단계)이 함께 베는, 곁에 붙은 다른 적들 */
export const sweepTargets = (b: BattleState, a: BattleUnit, d: BattleUnit) =>
  a.type === 'spear' && tierOf(a) >= 3 ? b.units.filter((o) => !o.routed && o.side !== a.side && o.id !== d.id && dist(o, a) === 1) : [];
/** 연노병(궁병 3단계)은 두 번 쏜다 */
const shootsTwice = (a: BattleUnit) => a.type === 'archer' && tierOf(a) >= 3;

/** 공격 한 번의 결과를 미리 셈한다: 상대가 잃을 병사, 곁의 적이 함께 잃을 병사, 되받을 피해 (난수 없음) */
export function forecast(b: BattleState, a: BattleUnit, d: BattleUnit): { dealt: number; sweep: number; taken: number; first: boolean } {
  const back = (troops: number, morale: number) => Math.min(a.troops, Math.floor(estimateDamage(b, { ...d, troops, morale }, a) * counterRateOf(b, d)));
  const lost = (u: BattleUnit, n: number) => Math.max(0, u.morale - Math.ceil((n / u.maxTroops) * BATTLE.moraleLossPerTroopShare));
  const first = strikesFirst(b, d, a) ? back(d.troops, d.morale) : 0;
  const me = first ? { ...a, troops: a.troops - first, morale: lost(a, first) } : a;
  if (me.troops <= 0 || me.morale <= 0) return { dealt: 0, sweep: 0, taken: first, first: true };
  const dealt = Math.min(d.troops, Math.floor(estimateDamage(b, me, d) * (shootsTwice(a) ? 1 + TIER.secondShot : 1)));
  const sweep = sweepTargets(b, a, d).reduce((n, o) => n + Math.min(o.troops, Math.floor(estimateDamage(b, me, o) * TIER.sweepRate)), 0);
  const left = d.troops - dealt;
  const taken = first || (canCounter(b, d, a) && left > 0 ? back(left, lost(d, dealt)) : 0);
  return { dealt, sweep, taken, first: first > 0 };
}

/** 병력·사기 피해를 주고, 무너지면 사로잡을지 굴린다 */
export function damage(b: BattleState, r: Rng, d: BattleUnit, troops: number, morale: number, captureBonus = 0) {
  d.troops = Math.max(0, d.troops - troops);
  d.morale = Math.max(0, d.morale - morale - Math.ceil((troops / d.maxTroops) * BATTLE.moraleLossPerTroopShare));
  if (!d.routed && (d.troops <= 0 || d.morale <= 0)) rout(b, r, d, captureBonus);
}

export function rout(b: BattleState, r: Rng, d: BattleUnit, captureBonus = 0) {
  d.routed = true;
  b.log.unshift(`${d.name} 부대가 무너졌다!`);
  if (d.officerId && b.setpiece?.champion === d.officerId) {
    for (const u of alive(b, d.side)) u.morale = Math.max(1, u.morale - SETPIECE.championFall);
    b.log.unshift(`${j(d.name, '이가')} 무너지자 온 진영이 술렁인다 (사기 −${SETPIECE.championFall})`);
  }
  if (d.officerId && nextRandom(r) < BATTLE.captureChance + captureBonus) {
    b.captured.push({ officerId: d.officerId, bySide: d.side === 'attack' ? 'defend' : 'attack' });
    b.log.unshift(`${j(d.name, '을를')} 사로잡았다!`);
  }
}

/** 이동. 새 상태를 돌려준다. */
export function moveUnit(b0: BattleState, unitId: string, x: number, y: number): BattleState {
  const b = structuredClone(b0);
  const u = b.units.find((v) => v.id === unitId)!;
  if (u.done || b.result) return b0;
  if (!reachable(b, u).has(`${x},${y}`)) return b0;
  u.run = dist(u, { x, y });
  u.x = x;
  u.y = y;
  u.moved = true;
  if (u.spent) u.done = true; // 호표기의 공격 뒤 이동
  if (u.side === 'attack' && !b.pitched && x === b.keep.x && y === b.keep.y) {
    b.log.unshift(`${u.name} 부대가 ${b.setpiece ? '본영' : '본성'}을 점령했다!`);
    b.result = 'attackerWin';
  }
  reachDepot(b, u);
  takeSite(b, u);
  return b;
}

/** 피해를 알리는 줄을, 그 피해로 생긴 줄('무너졌다', '사로잡았다')보다 먼저 일어난 일로 적는다 */
export const logBefore = (b: BattleState, before: number, msg: string) => { b.log.splice(b.log.length - before, 0, msg); };

/** 맞은 부대가 되받아칠 수 있는가: 때린 쪽이 자기 사거리 안에 있어야 한다. 발석차는 반격하지 못한다 */
export const canCounter = (b: BattleState, d: BattleUnit, a: { x: number; y: number }): boolean =>
  d.type !== 'catapult' && inReach(b, d, d.x, d.y, a.x, a.y);

/** 공격 (상대 사거리 안에서 치면 반격을 받는다). r은 난수 상태(게임 상태의 seed를 넘긴다). */
export function attackUnit(b0: BattleState, r: Rng, unitId: string, targetId: string): BattleState {
  const b = structuredClone(b0);
  const a = b.units.find((v) => v.id === unitId)!;
  const d = b.units.find((v) => v.id === targetId)!;
  if (a.done || b.result || !targetsFrom(b, a).some((t) => t.id === d.id)) return b0;
  const before = b.log.length;
  const first = strikesFirst(b, d, a) ? counterHit(b, r, d, a) : 0;
  if (a.routed) {
    earn(d, 8, { war: 1, leadership: 1 });
    logBefore(b, before, `${a.name} → ${d.name}: 창에 먼저 찔려 병사 ${first.toLocaleString()} 잃음`);
    a.moved = true;
    a.done = true;
    checkEnd(b);
    return b;
  }
  let dmg = hit(b, r, a, d, 1);
  if (shootsTwice(a) && !d.routed) dmg += hit(b, r, a, d, TIER.secondShot);
  let msg = `${a.name} → ${d.name}: 병사 ${dmg.toLocaleString()} 피해${shootsTwice(a) ? ' (두 번 쏘기)' : ''}`;
  const beside = sweepTargets(b, a, d);
  if (beside.length) msg += `, 곁의 ${beside.map((o) => o.name).join('·')}에게 ${beside.reduce((n, o) => n + hit(b, r, a, o, TIER.sweepRate), 0).toLocaleString()}`;
  if (first) msg += `, 먼저 찔려 ${first.toLocaleString()} 잃음`;
  else if (!d.routed && canCounter(b, d, a)) {
    const back = counterHit(b, r, d, a);
    msg += `, 반격 ${back.toLocaleString()}`;
  }
  if (!a.routed) a.morale = Math.min(100, a.morale + BATTLE.moraleWinGain);
  earn(a, 4 + dmg / 300 + (d.routed ? 10 : 0), { war: 1, leadership: 1 });
  earn(d, 2, { leadership: 1 });
  logBefore(b, before, msg);
  endStrike(a);
  checkEnd(b);
  return b;
}

/** 전투 중 쌓은 경험치 (끝나면 장수에게 넘긴다) */
export function earn(u: BattleUnit, exp: number, growth: BattleUnit['growth']) {
  if (!u.officerId) return;
  u.exp = (u.exp ?? 0) + exp;
  u.growth = { ...(u.growth ?? {}) };
  for (const k of Object.keys(growth) as (keyof BattleUnit['growth'])[]) u.growth[k] = (u.growth[k] ?? 0) + (growth[k] ?? 0);
}

export function waitUnit(b0: BattleState, unitId: string): BattleState {
  const b = structuredClone(b0);
  const u = b.units.find((v) => v.id === unitId)!;
  u.moved = true;
  u.done = true;
  return b;
}

export function checkEnd(b: BattleState) {
  if (b.result) return;
  const boss = b.river?.commander ? b.units.find((u) => u.id === b.river!.commander) : undefined;
  if (boss?.routed) {
    b.result = 'defenderWin';
    b.log.unshift(`북군 총대장 ${boss.name}의 부대가 무너졌다. 북군이 모두 달아난다!`);
    return;
  }
  if (b.pitched) {
    if (!alive(b, 'attack').length || !alive(b, 'defend').length) fieldBroken(b);
    return;
  }
  if (alive(b, 'attack').length === 0) {
    b.result = 'defenderWin';
    b.log.unshift('공격군이 모두 무너졌다');
  } else if (alive(b, 'defend').length === 0) {
    b.result = 'attackerWin';
    b.log.unshift('수비군이 모두 무너졌다');
  }
}

/** 명령이 없는 수비 AI 부대가 본영에서 나가 싸우는 거리. 결전의 본영은 성보다 작다 */
const guardReach = (b: BattleState) => (b.setpiece ? 4 : CASTLE.guard);

/** AI 부대가 따를 명령 (없으면 공격군은 본영으로, 수비군은 본영 둘레를 지킨다) */
const aiOrder = (b: BattleState, u: BattleUnit) => (b.pitched ? pitchedOrder(b, u) : u.side === 'attack' ? northOrder(b, u) : southOrder(b, u) ?? orderFor(b, u));

/** 부대 하나가 움직일 때마다 그때의 전장을 받는다 (화면에서 한 부대씩 보여 줄 때) */
export type OnStep = (b: BattleState) => void;

/** AI가 한쪽 부대를 모두 움직인다 */
export function runAI(b0: BattleState, r: Rng, side: Side, onStep?: OnStep): BattleState {
  let b = b0, told = b0;
  const tell = () => {
    if (!onStep || b === told) return;
    onStep(b);
    if (b.lastDuel) b = { ...b, lastDuel: null }; // 일기토는 그 장면에서 한 번만 보여 준다
    told = b;
  };
  /** 공격을 마친 호표기를 적의 손이 덜 닿는 자리로 물린다 */
  const settle = () => {
    for (const { id } of b.units.filter((u) => u.side === side && u.spent && !u.done && !u.routed)) {
      if (b.result) return;
      b = pullBack(b, id);
    }
    tell();
  };
  if (side === 'defend' && b.pitched && shouldWithdraw(b)) {
    b = structuredClone(b);
    fallBack(b, '수비군이 성으로 물러났다');
    if (b.result) { onStep?.(b); return b; }
  }
  if (side === 'defend' && !b.setpiece && !b.pitched && alive(b, 'defend').length && alive(b, 'attack').length) {
    b = structuredClone(b);
    if (!b.defense) choosePlan(b, r);
    updatePlan(b);
  }
  if (side === 'defend') { tell(); b = fireTowers(b, r); }
  for (const u0 of b0.units.filter((u) => u.side === side && !u.routed)) {
    tell();
    settle();
    if (b.result) break;
    let u = b.units.find((v) => v.id === u0.id)!;
    if (u.routed || u.done) continue;
    // 필살기: 지금 자리에서 효과가 크면 먼저 쓴다 (돌파류는 쓰고 나서 계속 움직인다)
    if (u.confused <= 0) {
      const ub = aiUltimate(b, r, u);
      if (ub) {
        b = ub;
        u = b.units.find((v) => v.id === u0.id)!;
        if (u.routed || u.done || b.result) continue;
      }
    }
    const enemies = alive(b, side === 'attack' ? 'defend' : 'attack');
    if (!enemies.length) break;
    const onKeep = !b.pitched && u.side === 'defend' && u.x === b.keep.x && u.y === b.keep.y;
    const spots = onKeep || u.hold ? new Map([[`${u.x},${u.y}`, 0]]) : reachable(b, u);
    if (onFire(b, u.x, u.y) && spots.size > 1) spots.delete(`${u.x},${u.y}`); // 불타는 배에서 내린다
    keepDeck(b, u, spots);
    if (b.pitched) marchTogether(b, u, spots);
    const engine = u.type === 'ram' || u.type === 'catapult';
    const blocked = side === 'attack' && keepBlocked(b);

    // 동남풍이 불면 발 빠른 부대가 배를 태우러 간다
    if (b.river && side === 'defend' && u.confused <= 0) {
      const fb = aiFire(b, r, u, spots);
      if (fb) { b = fb; continue; }
    }

    if (side === 'defend' && u.confused <= 0) {
      const rb = aiRaid(b, r, u, spots);
      if (rb) {
        b = rb;
        // 창고 앞을 막은 적 옆에 섰으면 그 적을 친다
        const mu = b.units.find((v) => v.id === u0.id)!;
        const foes = mu.done || b.result ? [] : targetsFrom(b, mu);
        if (foes.length) b = attackUnit(b, r, mu.id, foes.reduce((a, c) => (forecast(b, mu, c).dealt > forecast(b, mu, a).dealt ? c : a)).id);
        continue;
      }
    }

    // 0) 병기는 성이 막혀 있으면 먼저 성문·성벽을 친다
    if (engine && blocked && u.confused <= 0) {
      const sb = bestStructureHit(b, u, spots);
      if (sb) {
        if (sb.x !== u.x || sb.y !== u.y) b = moveUnit(b, u.id, sb.x, sb.y);
        b = attackStructure(b, r, u.id, sb.tx, sb.ty);
        continue;
      }
    }

    const order = aiOrder(b, u);
    // 1) 이동 후 공격할 수 있으면, 예상 피해가 가장 크고 받는 반격이 작은 곳을 고른다
    let bestScore = -Infinity, bestSpot: [number, number] | null = null, bestTarget: BattleUnit | null = null;
    for (const key of spots.keys()) {
      const [x, y] = key.split(',').map(Number);
      // 수비군은 방침이 정한 곳을 벗어나지 않는다 (농성이면 성 둘레)
      if (order ? dist({ x, y }, order.center) > order.reach : side === 'defend' && dist({ x, y }, b.keep) > (u.roam ?? guardReach(b))) continue;
      for (const t of targetsFrom(b, u, x, y)) {
        const moved = { ...u, x, y, run: dist(u, { x, y }) };
        const f = forecast(b, moved, t);
        const shots = shootsTwice(u) ? 1 + TIER.secondShot : 1;
        const dealt = f.first ? f.dealt : estimateDamage(b, moved, t) * shots;
        const taken = f.first ? f.taken : canCounter(b, t, moved) ? estimateDamage(b, t, moved) * counterRateOf(b, t) : 0;
        const finish = dealt >= t.troops ? 2000 : 0;
        const score = dealt + f.sweep - taken * 0.7 + finish + raidBonus(b, u, t) + siteTaste(b, u, x, y) + (side === 'defend' ? chaseBonus(b, t) : 0);
        if (score > bestScore) { bestScore = score; bestSpot = [x, y]; bestTarget = t; }
      }
    }
    if (u.confused > 0) continue;
    // 치료로 되찾을 병사가 공격으로 줄 피해보다 많으면 치료한다
    const healed = aiHeal(b, r, u, bestScore);
    if (healed) { b = healed; continue; }
    if (bestSpot && bestTarget && !(u.intelligence >= 80 && bestScore < 400)) {
      if (bestSpot[0] !== u.x || bestSpot[1] !== u.y) b = moveUnit(b, u.id, bestSpot[0], bestSpot[1]);
      if (b.result) break;
      const mu = b.units.find((v) => v.id === u.id)!;
      if (canUltimate(b, mu) && ['smash', 'volley', 'charge'].includes(mu.ult!.kind) && ultTargets(b, mu).some((t) => t.id === bestTarget!.id) && bestTarget.troops >= 800) {
        b = castUltimate(b, r, u.id, bestTarget.id);
        continue;
      }
      b = attackUnit(b, r, u.id, bestTarget.id);
      continue;
    }

    // 계략·일기토 (지금 자리에서)
    const special = aiSpecial(b, r, u);
    if (special) { b = special; continue; }
    if (bestSpot && bestTarget) {
      if (bestSpot[0] !== u.x || bestSpot[1] !== u.y) b = moveUnit(b, u.id, bestSpot[0], bestSpot[1]);
      if (b.result) break;
      b = attackUnit(b, r, u.id, bestTarget.id);
      continue;
    }

    // 성이 막혀 있으면 칠 수 있는 성문·성벽을 친다 (성문 먼저)
    if (blocked) {
      const sb = bestStructureHit(b, u, spots);
      if (sb) {
        if (sb.x !== u.x || sb.y !== u.y) b = moveUnit(b, u.id, sb.x, sb.y);
        b = attackStructure(b, r, u.id, sb.tx, sb.ty);
        continue;
      }
    }

    // 2) 공격할 수 없으면: 공격군은 본성 쪽으로(가까운 적이 있으면 그쪽), 성이 막혀 있으면 성문 쪽으로.
    //    수비군은 본성을 지키거나 가까운 적 쪽으로
    const keepEmpty = !unitAt(b, b.keep.x, b.keep.y);
    const near = nearest(enemies, u);
    const gate = b.fort ? Object.keys(b.fort.hp).map(Number).find((i) => b.tiles[i] === 'gate') : undefined;
    const goal = side === 'attack' && !order
      ? (dist(near, u) <= 4 && !engine ? near : blocked && gate !== undefined ? { x: gate % b.width, y: Math.floor(gate / b.width) } : b.keep)
      : order ? order.goal ?? near : (keepEmpty || (!b.setpiece && u.roam === undefined && dist(u, b.keep) > guardReach(b)) ? b.keep : near);
    const field = distanceField(b, goal, u.type, side);
    let best: [number, number] = [u.x, u.y];
    let bestD = field[u.y * b.width + u.x];
    for (const key of spots.keys()) {
      const [x, y] = key.split(',').map(Number);
      if (side === 'defend' && !order && dist({ x, y }, b.keep) > (u.roam ?? guardReach(b) - 1) && (b.setpiece || dist({ x, y }, b.keep) >= dist(u, b.keep))) continue;
      const d = field[y * b.width + x];
      if (d < bestD) { bestD = d; best = [x, y]; }
    }
    if (best[0] !== u.x || best[1] !== u.y) b = moveUnit(b, u.id, best[0], best[1]);
    if (!b.result) b = waitUnit(b, u.id);
  }
  tell();
  settle();
  return b;
}

/** AI: 공격을 마친 호표기의 남은 이동. 빈 본성이 닿으면 들어가고, 아니면 받을 피해가 가장 작은 자리로 */
function pullBack(b: BattleState, id: string): BattleState {
  const u = b.units.find((v) => v.id === id)!;
  const foes = alive(b, u.side === 'attack' ? 'defend' : 'attack');
  const order = aiOrder(b, u);
  const spots = reachable(b, u);
  if (u.side === 'attack' && !b.pitched && spots.has(`${b.keep.x},${b.keep.y}`)) return moveUnit(b, id, b.keep.x, b.keep.y);
  if (u.hold || (!b.pitched && u.side === 'defend' && u.x === b.keep.x && u.y === b.keep.y)) return waitUnit(b, id);
  let best = { x: u.x, y: u.y }, bestRisk = Infinity;
  for (const [key, cost] of spots) {
    const [x, y] = key.split(',').map(Number), me = { ...u, x, y };
    if (onFire(b, x, y) || (order ? dist(me, order.center) > order.reach : u.side === 'defend' && dist(me, b.keep) > (u.roam ?? guardReach(b)))) continue;
    const risk = foes.reduce((n, f) => n + (inReach(b, f, f.x, f.y, x, y) ? estimateDamage(b, f, me) : 0), 0) + cost;
    if (risk < bestRisk) { bestRisk = risk; best = { x, y }; }
  }
  return best.x === u.x && best.y === u.y ? waitUnit(b, id) : moveUnit(b, id, best.x, best.y);
}

/** 목표까지 지형 비용을 따진 거리표 (부대는 무시). 강을 돌아가는 길도 찾는다. */
export function distanceField(b: BattleState, goal: { x: number; y: number }, type: UnitType, side: Side = 'attack'): number[] {
  // 공격군 길찾기에서 성벽·성문은 '부수고 지나갈' 칸으로 본다 (성문이 더 싸다)
  const cost = (t: Terrain) => (side === 'attack' && (t === 'gate' || t === 'wall') ? (t === 'gate' ? 3 : 7) : isNaval(b) && t === 'water' ? 1 : moveCost(t, type, side));
  const d = Array(b.width * b.height).fill(Infinity);
  d[goal.y * b.width + goal.x] = 0;
  const queue: [number, number][] = [[goal.x, goal.y]];
  while (queue.length) {
    queue.sort((a, c) => d[a[1] * b.width + a[0]] - d[c[1] * b.width + c[0]]);
    const [x, y] = queue.shift()!;
    const here = d[y * b.width + x];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= b.width || ny >= b.height) continue;
      // 거꾸로 걷는 것이므로 지금 칸에 들어가는 비용을 쓴다
      const c = cost(tileAt(b, x, y));
      if (!Number.isFinite(c) || !Number.isFinite(cost(tileAt(b, nx, ny)))) continue;
      if (here + c < d[ny * b.width + nx]) {
        d[ny * b.width + nx] = here + c;
        queue.push([nx, ny]);
      }
    }
  }
  return d;
}

/** 공격군이 성벽을 부수지 않고는 본성에 닿을 수 없는가 (부대는 무시) */
export function keepBlocked(b: BattleState): boolean {
  if (!b.fort || !Object.keys(b.fort.hp).length) return false;
  const seen = new Set<number>();
  const q: number[] = [];
  for (let y = 0; y < b.height; y++) { seen.add(y * b.width); q.push(y * b.width); }
  while (q.length) {
    const i = q.pop()!;
    if (i === b.keep.y * b.width + b.keep.x) return false;
    const x = i % b.width, y = Math.floor(i / b.width);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= b.width || ny >= b.height) continue;
      const ni = ny * b.width + nx;
      if (seen.has(ni) || !Number.isFinite(moveCost(b.tiles[ni], 'spear', 'attack'))) continue;
      seen.add(ni);
      q.push(ni);
    }
  }
  return true;
}

/** 갈 수 있는 자리 중 성문·성벽을 가장 잘 칠 수 있는 곳 (성문, 남은 내구도가 적은 곳 우선) */
function bestStructureHit(b: BattleState, u: BattleUnit, spots: Map<string, number>) {
  let best: { x: number; y: number; tx: number; ty: number } | null = null, bestScore = -Infinity;
  for (const key of spots.keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const t of structuresFrom(b, u, x, y)) {
      // 충차는 성문을 노린다 (성문이 없으면 성벽)
      if (u.type === 'ram' && t.kind !== 'gate' && Object.keys(b.fort!.hp).some((i) => b.tiles[Number(i)] === 'gate')) continue;
      const dmg = estimateStructure(u, t.kind);
      const score = Math.min(1, dmg / structureHp(b, t)) * (t.kind === 'gate' ? 2 : t.kind === 'tower' ? TOWER.aiTaste : 1) - (spots.get(key) ?? 0) * 0.001;
      if (score > bestScore) { bestScore = score; best = { x, y, tx: t.x, ty: t.y }; }
    }
  }
  return best;
}

const nearest = (list: BattleUnit[], from: { x: number; y: number }) =>
  list.reduce((a, c) => (dist(c, from) < dist(a, from) ? c : a));

/** 오늘 닿는 지원군을 전장 끝에 세운다 (수비군은 오른쪽, 공격군은 왼쪽). 자리는 들어오는 모서리에서 가까운 빈칸 */
function reliefArrive(b: BattleState) {
  const here = [...(b.relief ?? []), ...(b.aid ?? [])].filter((r) => r.day <= b.day);
  if (!here.length) return;
  if (b.relief) b.relief = b.relief.filter((r) => r.day > b.day);
  if (b.aid) b.aid = b.aid.filter((r) => r.day > b.day);
  for (const { unit, north, from } of here) {
    const corner = { x: unit.side === 'attack' ? 0 : b.width - 1, y: north ? 0 : b.height - 1 };
    let best: { x: number; y: number } | null = null;
    for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) {
      if (unitAt(b, x, y) || !Number.isFinite(moveCost(tileAt(b, x, y), unit.type, unit.side))) continue;
      if (!best || dist({ x, y }, corner) < dist(best, corner)) best = { x, y };
    }
    b.units.push({ ...unit, ...best });
    b.log.unshift(`${from}에서 ${unit.name}의 지원군이 도착했다! (병사 ${unit.troops.toLocaleString()})`);
  }
}

/** 플레이어 차례가 끝나면: 상대 AI가 움직이고 다음 날이 된다 */
export function endBattleTurn(b0: BattleState, r: Rng, playerSide: Side, onStep?: OnStep): BattleState {
  let b = b0;
  // 사람이 지킬 때도 궁병탑은 하루를 마치면 저절로 쏜다
  if (playerSide === 'defend') { b = fireTowers(b, r); if (b !== b0) onStep?.(b); }
  if (!b.result) b = runAI(b, r, playerSide === 'attack' ? 'defend' : 'attack', onStep);
  if (b.result) return b;
  b = structuredClone(b);
  b.day += 1;
  for (const u of b.units) {
    u.moved = false;
    u.done = false;
    delete u.run;
    delete u.countered;
    delete u.spent;
    if (u.confused > 0) {
      u.confused -= 1;
      if (u.confused > 0) { u.moved = true; u.done = true; } // 아직 혼란: 이번 날도 못 움직인다
      else b.log.unshift(`${u.name} 부대가 혼란에서 벗어났다`);
    }
  }
  if (b.river) riverDay(b, r);
  if (b.depot) depotDay(b, r);
  if (b.result) return b;
  if (b.pitched && b.day > b.pitched.until) {
    if (b.log[0]?.startsWith('──')) b.log.shift();
    b.log.unshift(`── ${b.day}일째 ──`);
    beginSiege(b, '들판에서 승부가 나지 않아 수비군이 성으로 물러났다', true);
    reliefArrive(b);
    return b;
  }
  if (b.day > b.maxDays) {
    b.result = 'defenderWin';
    b.log.unshift(`${b.maxDays}일이 지나 공격군이 물러났다`);
  } else {
    if (b.log[0]?.startsWith('──')) b.log[0] = `── ${b.day}일째 ──`; // 아무 일 없던 날은 줄을 합친다
    else b.log.unshift(`── ${b.day}일째 ──`);
    reliefArrive(b);
  }
  return b;
}
