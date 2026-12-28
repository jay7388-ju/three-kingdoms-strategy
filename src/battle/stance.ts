// 수비 방침: 성을 지키는 AI가 싸움을 시작할 때 어떻게 막을지 정한다.
// 병력 비, 땅의 생김새, 이끄는 장수의 성격으로 고르고, 싸움이 기울면 방침을 바꾼다.
// 결전(적벽·관도·호로관)과 지원군은 저마다 정해진 움직임이 있어 여기서 다루지 않는다.
import { nextRandom } from '../game/random';
import { alive, distanceField, sideTotal, tileAt, unitAt } from './battle';
import { CASTLE, moveCost, STANCE, TERRAIN_DEFENSE } from './rules';
import type { BattleState, BattleUnit, DefensePlan } from './types';

type Rng = { seed: number };
type Spot = { x: number; y: number };
const dist = (a: Spot, b: Spot) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export const PLAN_INFO: Record<DefensePlan, { name: string; desc: string }> = {
  castle: { name: '농성', desc: '성벽에 기대어 지킨다' },
  field: { name: '출성', desc: '성문을 열고 나와 들판에서 맞선다' },
  choke: { name: '길목 지키기', desc: '좁은 길목에 진을 치고 기다린다' },
  ambush: { name: '매복', desc: '숲과 언덕에 흩어져 있다가 한꺼번에 덮친다' },
  raid: { name: '기습', desc: '발 빠른 부대가 돌아 나가 궁병과 병기를 노린다' },
  chase: { name: '반격', desc: '기세를 잡고 성을 나와 몰아친다' },
};

/** 이 부대가 지금 따를 명령: center에서 reach칸 안에서만 움직이고, 칠 적이 없으면 goal로 간다 */
export interface Order { center: Spot; reach: number; goal: Spot | null; hunt: boolean }

/** 공격군이 성으로 오는 가장 빠른 길 (출발점 → 성문 앞) */
function route(b: BattleState): Spot[] {
  const f = distanceField(b, b.keep, 'spear', 'attack');
  const at = (p: Spot) => f[p.y * b.width + p.x];
  const foes = alive(b, 'attack');
  let p: Spot = foes.map(({ x, y }) => ({ x, y })).sort((a, c) => at(a) - at(c))[0];
  const out = [p];
  while (at(p) > 0) {
    const next = [[1, 0], [0, 1], [0, -1], [-1, 0]].map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }))
      .filter((q) => q.x >= 0 && q.y >= 0 && q.x < b.width && q.y < b.height)
      .reduce((a, c) => (at(c) < at(a) ? c : a));
    if (!(at(next) < at(p)) || ['wall', 'gate', 'castle', 'keep'].includes(tileAt(b, next.x, next.y))) break;
    out.push((p = next));
  }
  return out;
}

const shut = (b: BattleState, x: number, y: number) => x < 0 || y < 0 || x >= b.width || y >= b.height || !Number.isFinite(moveCost(tileAt(b, x, y), 'cavalry'));

/** 길에서 양옆이 막힌 좁은 곳 (여울·다리·고갯길). 성에 너무 붙은 곳은 뺀다 */
function chokeOn(b: BattleState, path: Spot[]): Spot | null {
  const tight = path.filter((p) => dist(p, b.keep) > CASTLE.guard + 1 && p.x > 5 && ((shut(b, p.x, p.y - 1) && shut(b, p.x, p.y + 1)) || (shut(b, p.x - 1, p.y) && shut(b, p.x + 1, p.y))));
  return tight.at(-1) ?? null;
}

/** 성에서 걸어 나갈 수 있는 빈칸들과 그 거리 */
function ground(b: BattleState): (Spot & { d: number; route: number })[] {
  const home = distanceField(b, b.keep, 'spear', 'defend');
  const path = route(b);
  const out: (Spot & { d: number; route: number })[] = [];
  for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) {
    const d = home[y * b.width + x];
    if (!Number.isFinite(d) || ['wall', 'gate', 'castle', 'keep'].includes(tileAt(b, x, y))) continue;
    out.push({ x, y, d, route: Math.min(...path.map((p) => dist(p, { x, y }))) });
  }
  return out;
}

/** 부대마다 설 자리를 하나씩 고른다. 점수가 낮을수록 좋다 */
function assign<C extends Spot>(b: BattleState, units: BattleUnit[], cells: C[], score: (u: BattleUnit, c: C) => number): Record<string, Spot> {
  const posts: Record<string, Spot> = {};
  // 앞에 설 창병·기병부터 자리를 잡는다
  for (const u of [...units].sort((a, c) => Number(a.type === 'archer') - Number(c.type === 'archer'))) {
    const free = cells.filter((c) => Number.isFinite(moveCost(tileAt(b, c.x, c.y), u.type, 'defend')) && !Object.values(posts).some((p) => p.x === c.x && p.y === c.y));
    if (!free.length) continue;
    const { x, y } = free.reduce((a, c) => (score(u, c) < score(u, a) ? c : a));
    posts[u.id] = { x, y };
  }
  return posts;
}

const cover = (b: BattleState, c: Spot) => (1 - TERRAIN_DEFENSE[tileAt(b, c.x, c.y)]) * 10;

/** 그 방침으로 나갈 부대와 자리. 이 전장에서 쓸 수 없는 방침이면 null */
function postsFor(b: BattleState, plan: DefensePlan): Record<string, Spot> | null {
  const out = alive(b, 'defend').filter((u) => u.roam === undefined && !(u.x === b.keep.x && u.y === b.keep.y));
  if (plan === 'castle' || !out.length) return plan === 'castle' ? {} : null;
  const cells = ground(b);
  if (plan === 'raid') {
    const crew = out.filter((u) => u.type === 'cavalry').slice(0, 2);
    // 길에서 비켜난 쪽으로 돌아 나간다
    const side = cells.filter((c) => c.x >= 8 && c.x <= 12 && c.route >= 4);
    if (!crew.length || !side.length) return null;
    return assign(b, crew, side, (_u, c) => c.d - cover(b, c));
  }
  const path = route(b);
  if (plan === 'ambush') {
    const hide = cells.filter((c) => ['forest', 'hill'].includes(tileAt(b, c.x, c.y)) && c.route >= 2 && c.route <= 4 && c.x >= 7 && dist(c, b.keep) > CASTLE.guard);
    if (out.length < 2 || hide.length < out.length) return null;
    return assign(b, out, hide, (u, c) => c.d * 0.5 + c.route * (u.type === 'archer' ? 0 : 1.5));
  }
  const choke = plan === 'choke' ? chokeOn(b, path) : null;
  if (plan === 'choke' && (!choke || out.length < 2)) return null;
  // 들판: 길의 성 쪽 3분의 1 지점 앞에 선다
  const front = choke ?? path[Math.floor(path.length * STANCE.fieldAt)];
  const here = cells.find((c) => c.x === front.x && c.y === front.y);
  if (!here) return null;
  const line = cells.filter((c) => dist(c, front) <= 4 && c.d < here.d && !(choke && dist(c, front) === 0));
  return assign(b, out, line, (u, c) => Math.abs(dist(c, front) - (u.type === 'archer' ? 3 : 1)) * 2 - cover(b, c));
}

/** 싸움이 시작될 때 한 번 방침을 정한다 */
export function choosePlan(b: BattleState, r: Rng): void {
  // 이미 싸우던 중이면(자동 전투로 넘겼거나 예전 저장) 하던 대로 성을 지킨다
  if (b.day > 1) { b.defense = { plan: 'castle', first: 'castle', posts: {}, sprung: false }; return; }
  const units = alive(b, 'defend');
  const lead = units.reduce((a, u) => (u.leadership > a.leadership ? u : a));
  const q = sideTotal(b, 'defend').troops / Math.max(1, sideTotal(b, 'attack').troops);
  const mix = STANCE.mix.find((m) => q >= m.from)!;
  const bold = lead.war >= lead.intelligence + 15 ? STANCE.temper : 1, sly = lead.intelligence >= 80 ? STANCE.temper : 1;
  const options = (Object.entries(mix.weight) as [DefensePlan, number][]).flatMap(([plan, w]) => {
    const posts = w > 0 && (units.length > 1 || plan === 'castle') ? postsFor(b, plan) : null;
    return posts ? [{ plan, posts, w: w * (plan === 'field' || plan === 'raid' ? bold : plan === 'choke' || plan === 'ambush' ? sly : 1) }] : [];
  });
  let roll = nextRandom(r) * options.reduce((a, o) => a + o.w, 0);
  const got = options.find((o) => (roll -= o.w) < 0) ?? options[0];
  b.defense = { plan: got.plan, first: got.plan, posts: got.posts, sprung: false };
  // 매복은 들킬 때까지 말하지 않는다
  if (got.plan !== 'ambush') announce(b, got.plan, lead);
}

const announce = (b: BattleState, plan: DefensePlan, lead: BattleUnit) => {
  b.log.unshift(`【수비】 ${lead.name}의 ${PLAN_INFO[plan].name}! ${PLAN_INFO[plan].desc}`);
};

/** 날마다 형세를 보고 방침을 바꾼다: 기울면 성으로 물러나고, 앞서면 성을 나와 몰아친다 */
export function updatePlan(b: BattleState): void {
  const p = b.defense!;
  const units = alive(b, 'defend'), foes = alive(b, 'attack');
  if (!units.length || !foes.length) return;
  const q = sideTotal(b, 'defend').troops / Math.max(1, sideTotal(b, 'attack').troops);
  const lead = units.reduce((a, u) => (u.leadership > a.leadership ? u : a));
  if (p.plan === 'ambush' && !p.sprung && foes.some((f) => dist(f, b.keep) <= CASTLE.guard + 1 || Object.entries(p.posts).some(([id, s]) => units.some((u) => u.id === id) && dist(f, s) <= STANCE.springAt))) {
    p.sprung = true;
    announce(b, 'ambush', lead);
  }
  if (p.plan === 'castle') {
    if (q >= STANCE.chaseAt && units.length > 1) { p.plan = 'chase'; announce(b, 'chase', lead); }
  } else if (q < STANCE.fallbackAt) {
    p.plan = 'castle';
    p.posts = {};
    b.log.unshift('수비군이 성 안으로 물러난다');
  }
}

/** 부대 하나가 받을 명령. null이면 성을 지킨다 */
export function orderFor(b: BattleState, u: BattleUnit): Order | null {
  const p = b.defense;
  if (!p || u.roam !== undefined || p.plan === 'castle') return null;
  // 지친 부대와, 본성이 비었을 때는 돌아온다
  if (u.troops < u.maxTroops * STANCE.tired || u.morale < STANCE.shaken || !unitAt(b, b.keep.x, b.keep.y)) return null;
  const far = b.width + b.height;
  if (p.plan === 'chase') return { center: b.keep, reach: far, goal: null, hunt: true };
  const post = p.posts[u.id];
  if (!post) return null;
  const near = Math.min(...alive(b, 'attack').map((f) => dist(f, post)));
  switch (p.plan) {
    case 'choke': return { center: post, reach: STANCE.chokeReach, goal: post, hunt: false };
    case 'ambush': return p.sprung ? { center: post, reach: far, goal: null, hunt: true } : { center: post, reach: 0, goal: post, hunt: false };
    case 'raid': return near <= STANCE.raidAt || b.day > 4 ? { center: b.keep, reach: far, goal: softTarget(b, u), hunt: true } : { center: post, reach: 0, goal: post, hunt: false };
    default: return { center: post, reach: STANCE.fieldReach, goal: near <= STANCE.fieldReach ? null : post, hunt: false };
  }
}

const soft = (t: BattleUnit) => t.type === 'archer' || t.type === 'ram' || t.type === 'catapult';
/** 기습 부대가 노릴 궁병·병기 가운데 가장 가까운 것 */
function softTarget(b: BattleState, u: BattleUnit): Spot | null {
  const list = alive(b, 'attack').filter(soft);
  return list.length ? list.reduce((a, c) => (dist(c, u) < dist(a, u) ? c : a)) : null;
}
/** 기습 부대는 같은 값이면 궁병과 병기를 먼저 친다 */
export const raidBonus = (b: BattleState, u: BattleUnit, t: BattleUnit) => (b.defense?.plan === 'raid' && b.defense.posts[u.id] && soft(t) ? STANCE.raidTaste : 0);
