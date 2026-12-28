// 강 위의 결전 (적벽): 북군이 배를 늘어놓은 강을 건너고, 남군은 바람이 바뀌면 배에 불을 놓는다
import { nextRandom } from '../game/random';
import { alive, checkEnd, createBattle, damage, distanceField, earn, moveUnit, reachable, sideTotal, stepCost, type UnitPlan } from './battle';
import { RIVER, SETPIECE, UNIT_INFO } from './rules';
import type { Order } from './stance';
import type { BattleState, BattleUnit, RiverState, Setpiece, Terrain } from './types';

type Rng = { seed: number };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const xy = (b: BattleState, i: number) => ({ x: i % b.width, y: Math.floor(i / b.width) });

/** 결전에 나선 부대: 어느 세력의 어느 도시에서 왔는가 */
export type RiverPlan = UnitPlan & Pick<BattleUnit, 'forceId' | 'homeCityId' | 'naval' | 'atkMul'> & { moraleBonus?: number };

/** 자리: 북군은 배 위(총대장과 곁의 부대는 북안 진영), 남군은 나루와 본영. 배 앞자리 셋이 선봉 */
const CAMP = { x: 2, y: 11 };
const CAMP_SPOTS = [[4, 10], [4, 12]];
const NORTH_SPOTS = [[13, 11], [13, 7], [13, 15], [12, 10], [12, 12], [12, 5], [11, 8], [11, 14], [12, 17], [11, 11], [10, 9], [10, 13]];
const SOUTH_SPOTS = [[23, 9], [23, 4], [23, 13], [26, 11], [23, 18], [24, 11], [24, 6], [24, 15]];

/** 왼쪽 북안과 배, 가운데 강, 오른쪽 남안(나루 넷)과 본영 */
export function riverField(linked: boolean): { tiles: Terrain[]; keep: { x: number; y: number } } {
  const { width: W, height: H } = SETPIECE;
  const tiles: Terrain[] = Array(W * H).fill('water');
  const set = (x: number, y: number, t: Terrain) => { tiles[y * W + x] = t; };
  const landings = [4, 9, 13, 18];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x <= 4; x++) set(x, y, x >= 3 && (y < 4 || y > 17) ? 'forest' : 'plain');
    for (let x = 8; x <= 13; x++) {
      const corner = (x === 8 || x === 13) && (y === 2 || y === 19);
      if (y >= 2 && y <= 19 && !corner && (linked || (x + y) % 3 !== 0)) set(x, y, 'ship');
    }
    // 남안: 물가는 절벽이고 나루로만 오른다
    set(22, y, landings.includes(y) ? 'plain' : 'mountain');
    for (let x = 23; x < W; x++) set(x, y, 'plain');
  }
  for (const [x, y] of [[23, 0], [24, 0], [25, 1], [29, 1], [23, 7], [25, 19], [23, 21], [24, 21], [31, 21], [30, 20], [30, 14], [28, 5], [27, 17]]) set(x, y, 'forest');
  for (const [x, y] of [[24, 8], [24, 14], [30, 6], [23, 11], [26, 16], [26, 4], [29, 11]]) set(x, y, 'hill');
  for (const [x, y] of NORTH_SPOTS) set(x, y, 'ship'); // 북군은 모두 배 위에서 시작한다
  const keep = { x: 26, y: 11 };
  set(keep.x, keep.y, 'keep');
  return { tiles, keep };
}

export function createRiverBattle(opts: {
  attackerForceId: string;
  defenderForceId: string;
  fromCityId: string;
  cityId: string;
  setpiece: Setpiece;
  river: Pick<RiverState, 'windDay' | 'linked' | 'defector'>;
  north: RiverPlan[];
  south: RiverPlan[];
  northAI: boolean; // 북군이 AI면 이야기대로 배에서 대치한다. 사람이면 첫날부터 마음대로 움직인다
}): BattleState {
  const b = createBattle({ ...opts, cityDefense: 0, attackers: opts.north, defenders: opts.south });
  const { tiles, keep } = riverField(opts.river.linked);
  delete b.layout;
  b.width = SETPIECE.width;
  b.height = SETPIECE.height;
  b.tiles = tiles;
  b.keep = keep;
  b.maxDays = RIVER.maxDays;
  b.setpiece = opts.setpiece;
  const place = (side: 'attack' | 'defend', plans: RiverPlan[], spots: number[][]) =>
    b.units.filter((u) => u.side === side).forEach((u, i) => {
      const p = plans[i];
      [u.x, u.y] = spots[i];
      u.forceId = p.forceId;
      u.homeCityId = p.homeCityId;
      if (p.naval) u.naval = true;
      if (p.atkMul) u.atkMul = p.atkMul;
      u.morale = Math.max(20, Math.min(100, u.morale + (p.moraleBonus ?? 0)));
      delete u.moveBonus; // 배에서는 명마도 소용없다
    });
  // 첫 부대가 총대장이다. 선봉은 물에 익숙한 부대부터, 그다음은 통솔이 낮은(뒤에 오는) 부대부터
  const rest = opts.north.map((_, i) => i).slice(1);
  const van = [...rest].sort((a, c) => Number(!!opts.north[c].naval) - Number(!!opts.north[a].naval) || c - a).slice(0, RIVER.vanguard);
  const guard = opts.northAI ? rest.filter((i) => !van.includes(i)).slice(0, Math.min(RIVER.reserve, Math.max(0, rest.length - 5))) : [];
  const fleet = rest.filter((i) => !van.includes(i) && !guard.includes(i));
  place('attack', opts.north, opts.north.map((_, i) => (i === 0 ? [CAMP.x, CAMP.y]
    : guard.includes(i) ? CAMP_SPOTS[guard.indexOf(i)]
    : van.includes(i) ? NORTH_SPOTS[van.indexOf(i)] : NORTH_SPOTS[RIVER.vanguard + fleet.indexOf(i)])));
  place('defend', opts.south, SOUTH_SPOTS);
  const ships = tiles.filter((t) => t === 'ship').length;
  const north = b.units.filter((u) => u.side === 'attack');
  b.river = {
    ...opts.river, wind: 'nw', fire: {}, ships, goal: Math.ceil(ships * (opts.river.linked ? RIVER.goal : RIVER.looseGoal)),
    phase: 'standoff', commander: north[0].id, camp: CAMP, assaultDay: opts.river.windDay + RIVER.assaultAfter,
    ...(opts.northAI ? { posts: Object.fromEntries(north.filter((_, i) => !van.includes(i)).map((u) => [u.id, { x: u.x, y: u.y }])) } : {}),
  };
  b.log = ['강을 사이에 두고 두 군대가 마주 섰다'];
  return b;
}

export const onFire = (b: BattleState, x: number, y: number) => b.river?.fire[y * b.width + x] !== undefined;
/** 탔거나 타고 있는 배 칸 수 */
export const burntShips = (b: BattleState) => (b.river ? b.river.ships - b.tiles.filter((t, i) => t === 'ship' && b.river!.fire[i] === undefined).length : 0);

const ignite = (b: BattleState, i: number) => { if (b.river && b.tiles[i] === 'ship' && b.river.fire[i] === undefined) b.river.fire[i] = RIVER.burnDays; };
/** 화계·화공 필살기에 맞은 부대가 배 위에 있으면 배에도 불이 붙는다 (동남풍일 때만) */
export function igniteUnder(b: BattleState, t: { x: number; y: number }) {
  if (b.river?.wind === 'se') ignite(b, t.y * b.width + t.x);
}

/** 거짓 항복한 장수는 의심받지 않고 멀리서도 배를 보낼 수 있다 */
export const fireRange = (b: BattleState, u: BattleUnit) => (b.river?.defector && u.officerId === b.river.defector ? RIVER.defectorRange : RIVER.fireRange);

/** 화공선을 보낼 수 있는 배 칸 */
export function fireTargets(b: BattleState, u: BattleUnit, x = u.x, y = u.y): { x: number; y: number }[] {
  if (!b.river || b.river.wind !== 'se' || u.side !== 'defend' || !u.officerId || u.spent) return [];
  const range = fireRange(b, u);
  return b.tiles.flatMap((t, i) => (t === 'ship' && b.river!.fire[i] === undefined && dist(xy(b, i), { x, y }) <= range ? [xy(b, i)] : []));
}

/** 오늘 불을 놓을 수 있는 자리 (이동하고 나서 놓는 자리까지, 가까운 순) */
export function fireSpots(b: BattleState, u: BattleUnit): { x: number; y: number }[] {
  if (u.done || u.routed || u.confused > 0) return [];
  return [...reachable(b, u)].sort((a, c) => a[1] - c[1])
    .map(([k]) => { const [x, y] = k.split(',').map(Number); return { x, y }; })
    .filter(({ x, y }) => fireTargets(b, u, x, y).length > 0);
}

/** 막는 적이 없을 때, 불을 놓을 수 있는 자리까지 며칠 걸리는가 (1이면 오늘 닿는다) */
export function fireTurns(b: BattleState, u: BattleUnit): number {
  const cost: number[] = Array(b.tiles.length).fill(Infinity);
  const range = fireRange(b, u), ships = b.tiles.flatMap((t, i) => (t === 'ship' && b.river!.fire[i] === undefined ? [xy(b, i)] : []));
  const start = u.y * b.width + u.x, queue = [start];
  cost[start] = 0;
  let best = Infinity;
  while (queue.length) {
    const i = queue.shift()!, p = xy(b, i);
    if (cost[i] >= best) continue;
    if (ships.some((s) => dist(s, p) <= range)) { best = cost[i]; continue; }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = p.x + dx, y = p.y + dy, n = y * b.width + x;
      if (x < 0 || y < 0 || x >= b.width || y >= b.height) continue;
      const c = cost[i] + stepCost(b, u, x, y);
      if (c < cost[n]) { cost[n] = c; queue.push(n); }
    }
  }
  return Math.max(1, Math.ceil(best / (UNIT_INFO[u.type].move + (u.moveBonus ?? 0))));
}

/** 남군에게 알려 줄 화공 때: 바람까지 남은 날, 오늘 떠나야 할 부대, 오늘 불을 놓을 수 있는 부대 */
export function fireTiming(b: BattleState): { left: number; go: BattleUnit[]; ready: BattleUnit[] } {
  const v = b.river!, crew = alive(b, 'defend').filter((u) => u.officerId);
  if (v.wind === 'se') return { left: 0, go: [], ready: crew.filter((u) => fireSpots(b, u).length > 0).sort((a, c) => fireChance(b, c) - fireChance(b, a)) };
  const left = Math.max(1, v.windDay - b.day);
  // 사흘 넘게 물 위에 떠 있어야 하는 부대에게는 권하지 않는다
  const go = crew.filter((u) => !u.moved && !u.done).map((u) => ({ u, n: fireTurns(b, u) })).filter(({ n }) => n > 1 && n <= 3 && n - 1 >= left).sort((a, c) => a.n - c.n);
  return { left, go: go.map(({ u }) => u), ready: [] };
}

export function fireChance(b: BattleState, u: BattleUnit): number {
  return Math.min(0.95, RIVER.fireBase + u.intelligence / 300 + (b.river?.defector ? 0.15 : 0) + (u.skills.includes('fireMaster') ? 0.15 : 0) + (u.naval ? 0.05 : 0));
}

/** 화공: 배에 불을 놓는다. 묶인 배라면 옆 배까지 한꺼번에 */
export function setFire(b0: BattleState, r: Rng, unitId: string, x: number, y: number): BattleState {
  const b = structuredClone(b0);
  const u = b.units.find((v) => v.id === unitId)!;
  if (u.done || b.result || !fireTargets(b, u).some((t) => t.x === x && t.y === y)) return b0;
  u.moved = true;
  u.done = true;
  if (nextRandom(r) >= fireChance(b, u)) {
    b.log.unshift(`${u.name}의 화공선이 배에 닿지 못했다`);
    earn(u, 3, { intelligence: 1 });
    return b;
  }
  ignite(b, y * b.width + x);
  if (b.river!.linked) for (const [dx, dy] of [[-1, 0], [0, -1]]) if (x + dx >= 0 && y + dy >= 0) ignite(b, (y + dy) * b.width + x + dx);
  b.log.unshift(`${u.name}의 화공! 북군의 배가 불길에 휩싸인다`);
  earn(u, 12, { intelligence: 2 });
  checkShips(b);
  return b;
}

function checkShips(b: BattleState) {
  if (b.result || !b.river || burntShips(b) < b.river.goal) return;
  const v = b.river;
  if (v.phase === undefined) { // 규칙이 바뀌기 전에 시작한 싸움
    b.result = 'defenderWin';
    b.log.unshift('북군의 배가 거의 다 타 버렸다. 남은 군사가 북쪽으로 달아난다!');
    return;
  }
  if (routedFleet(b)) return;
  v.phase = 'chase';
  v.fallen = true;
  v.assaultDay = b.day + RIVER.regroup;
  for (const u of alive(b, 'attack')) if (u.id !== v.commander) u.morale = Math.max(Math.min(u.morale, RIVER.fearFloor), u.morale - RIVER.shock);
  b.log.unshift(`선단이 무너졌다! ${v.posts ? '남은 북군이 북쪽 진영으로 달아난다' : '돌아갈 배를 잃은 북군의 사기가 꺾인다'} (북군 사기 −${RIVER.shock})`);
}

/** 선단이 무너진 뒤인가 (배가 목표만큼 탔고, 그래서 추격이 시작됐다) */
export const routedFleet = (b: BattleState) => !!b.river?.fallen;
export const commanderOf = (b: BattleState) => b.units.find((u) => u.id === b.river?.commander);

/** 선단이 멀쩡할 때 남군이 북군 진영까지 돌아왔는가 */
const raided = (b: BattleState) => alive(b, 'defend').some((e) => dist(e, b.river!.camp!) <= RIVER.guardReach);

/** AI 북군이 받을 명령. null이면 남군의 본영으로 쳐들어간다 */
export function northOrder(b: BattleState, u: BattleUnit): Order | null {
  const v = b.river;
  if (!v?.phase || !v.camp) return null;
  // 총대장은 끝까지 진영을 지킨다 (사람의 부대를 자동으로 맡겼을 때도)
  if (u.id === v.commander) return { center: { x: u.x, y: u.y }, reach: 0, goal: { x: u.x, y: u.y }, hunt: false };
  if (!v.posts || v.phase === 'assault') return null;
  if (v.phase === 'chase') return { center: v.camp, reach: RIVER.campReach, goal: v.camp, hunt: false };
  const post = v.posts[u.id];
  if (!post) return null; // 선봉
  // 남군이 뒤로 돌아 진영을 노리면 배를 비우고 막으러 간다
  if (raided(b)) return { center: v.camp, reach: RIVER.guardReach, goal: null, hunt: true };
  // 자리가 탔으면 진영으로 물러난다
  const i = post.y * b.width + post.x;
  if (b.tiles[i] === 'water' || v.fire[i] !== undefined) return { center: v.camp, reach: RIVER.campReach, goal: v.camp, hunt: false };
  return { center: post, reach: RIVER.deckReach, goal: post, hunt: false };
}

/** 대치하는 부대는 배와 땅을 떠나 강으로 나가지 않는다 */
export function keepDeck(b: BattleState, u: BattleUnit, spots: Map<string, number>) {
  if (b.river?.phase !== 'standoff' || !b.river.posts?.[u.id] || raided(b)) return;
  for (const k of [...spots.keys()]) {
    const [x, y] = k.split(',').map(Number);
    if ((x !== u.x || y !== u.y) && b.tiles[y * b.width + x] === 'water') spots.delete(k);
  }
}

/** AI 남군: 선단이 무너지면 총대장을 쫓아 강을 건넌다. 이미 멀리 나간 부대는 끝까지 쫓는다 */
export function southOrder(b: BattleState, u: BattleUnit): Order | null {
  const boss = commanderOf(b);
  if (!routedFleet(b) || !boss || boss.routed) return null;
  const out = dist(u, b.keep) > 8;
  if (!out && (b.river!.phase !== 'chase' || alive(b, 'attack').some((e) => dist(e, b.keep) <= 6)
    || sideTotal(b, 'defend').troops < sideTotal(b, 'attack').troops * RIVER.chaseMin)) return null;
  return { center: b.keep, reach: b.width + b.height, goal: { x: boss.x, y: boss.y }, hunt: true };
}
/** AI 북군이 받는 피해 배수: 달아날 때는 대열이 흐트러져 더 다치고, 선단이 무너지기 전의 총대장은 친위대가 지킨다 */
export function campDamage(b: BattleState, u: BattleUnit): number {
  const v = b.river;
  if (!v?.posts || u.side !== 'attack') return 1;
  if (v.phase === 'chase') return RIVER.disarray;
  return !v.fallen && u.id === v.commander ? RIVER.bodyguard : 1;
}
export const chaseBonus = (b: BattleState, t: BattleUnit) => (routedFleet(b) && t.id === b.river!.commander ? RIVER.chaseTaste : 0);

/** 하루가 바뀔 때: 바람, 불길에 다치는 부대, 옆 배로 번지는 불 */
export function riverDay(b: BattleState, r: Rng) {
  const v = b.river!;
  const burning = Object.keys(v.fire).map(Number);
  for (const u of b.units) {
    if (u.routed || !onFire(b, u.x, u.y)) continue;
    const loss = Math.min(u.troops, Math.floor(u.maxTroops * RIVER.burnTroops));
    b.log.unshift(`불타는 배 위에서 ${u.name} 부대가 병사 ${loss.toLocaleString()}명을 잃었다`);
    damage(b, r, u, loss, RIVER.burnMorale);
  }
  // 돌아갈 배가 타는 것을 보는 북군은 사기가 꺾인다
  if (burning.length && !routedFleet(b)) {
    const fear = Math.min(RIVER.fearMax, burning.length);
    const floor = v.phase ? RIVER.fearFloor : 1;
    for (const u of alive(b, 'attack')) if (!v.phase || u.id !== v.commander) u.morale = Math.max(Math.min(u.morale, floor), u.morale - fear);
    b.log.unshift(`돌아갈 배가 불타자 북군이 술렁인다 (북군 사기 −${fear})`);
  }
  const p = v.linked ? RIVER.spread.linked : RIVER.spread.loose;
  for (const i of burning) {
    const { x, y } = xy(b, i);
    // 동남풍: 불은 북서쪽(왼쪽·위)으로 잘 번진다
    for (const [dx, dy, down] of [[-1, 0, 1], [0, -1, 1], [1, 0, 0], [0, 1, 0]]) {
      if (x + dx < 0 || y + dy < 0 || x + dx >= b.width || y + dy >= b.height) continue;
      if (nextRandom(r) < (down ? p.down : p.other)) ignite(b, (y + dy) * b.width + x + dx);
    }
    v.fire[i] -= 1;
    if (v.fire[i] <= 0) { delete v.fire[i]; b.tiles[i] = 'water'; }
  }
  if (v.wind === 'nw' && b.day >= v.windDay) {
    v.wind = 'se';
    b.log.unshift('바람이 바뀌었다! 동남풍이 북쪽 배를 향해 분다');
  }
  checkEnd(b);
  checkShips(b);
  if (!b.result && v.posts && v.phase !== 'assault' && b.day >= v.assaultDay!) {
    b.log.unshift(routedFleet(b) ? '북군이 흩어진 군사를 모아 마지막 총공격에 나섰다!' : '북군의 모든 배가 닻을 올렸다. 총공격이다!');
    v.phase = 'assault';
    for (const u of alive(b, 'attack')) {
      u.morale = Math.max(u.morale, RIVER.rally);
      if (routedFleet(b)) u.troops += Math.floor((u.maxTroops - u.troops) * RIVER.regather);
    }
  }
}

/** 남군 AI: 동남풍이 불면 불을 잘 놓을 둘(배가 흩어져 있으면 셋)이 배를 태우러 간다. 본영에 선 부대는 남는다 */
export function aiFire(b: BattleState, r: Rng, u: BattleUnit, spots: Map<string, number>): BattleState | null {
  if (b.river?.wind !== 'se' || routedFleet(b) || !u.officerId || (u.x === b.keep.x && u.y === b.keep.y)) return null;
  const crew = alive(b, 'defend').filter((v) => v.officerId && !(v.x === b.keep.x && v.y === b.keep.y))
    .sort((a, c) => fireChance(b, c) + (c.naval ? 0.2 : 0) - fireChance(b, a) - (a.naval ? 0.2 : 0)).slice(0, b.river.linked ? 2 : 3);
  if (!crew.some((v) => v.id === u.id)) return null;
  // 배가 흩어져 있으면 불이 더디니, 본영이 위태로울 때는 지키는 게 먼저다
  if (!b.river.linked && alive(b, 'attack').some((e) => dist(e, b.keep) <= 4)) return null;
  let best: { x: number; y: number; t: { x: number; y: number } } | null = null, bestScore = -Infinity;
  for (const key of spots.keys()) {
    const [x, y] = key.split(',').map(Number);
    const danger = alive(b, 'attack').filter((e) => dist(e, { x, y }) === 1).length;
    for (const t of fireTargets(b, u, x, y)) {
      // 바람을 타고 번질 배가 많은 곳 (오른쪽 아래)
      const near = b.tiles.filter((k, i) => k === 'ship' && !onFire(b, xy(b, i).x, xy(b, i).y) && xy(b, i).x <= t.x && xy(b, i).y <= t.y).length;
      const score = near - danger * 4;
      if (score > bestScore) { bestScore = score; best = { x, y, t }; }
    }
  }
  if (best) {
    const nb = best.x !== u.x || best.y !== u.y ? moveUnit(b, u.id, best.x, best.y) : b;
    return setFire(nb, r, u.id, best.t.x, best.t.y);
  }
  // 아직 멀면 가장 가까운 배 쪽으로 간다
  const goals = b.tiles.flatMap((k, i) => (k === 'ship' && b.river!.fire[i] === undefined ? [xy(b, i)] : []));
  if (!goals.length) return null;
  const goal = goals.reduce((a, c) => (dist(c, u) < dist(a, u) ? c : a));
  const field = distanceField(b, goal, u.type, 'defend');
  const at = (k: string) => { const [x, y] = k.split(',').map(Number); return field[y * b.width + x]; };
  const step = [...spots.keys()].reduce((a, c) => (at(c) < at(a) ? c : a));
  const [x, y] = step.split(',').map(Number);
  if (x === u.x && y === u.y) return null; // 길이 막혔으면 앞의 적부터
  const nb = moveUnit(b, u.id, x, y);
  const done = structuredClone(nb);
  Object.assign(done.units.find((v) => v.id === u.id)!, { moved: true, done: true });
  return done;
}
