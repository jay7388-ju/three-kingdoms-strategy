// 야전: 수비군이 성을 나와 들판에서 맞서는 싸움. 성 대신 거점 셋을 두고 다툰다.
// 야전이 끝나지 않거나 수비군이 물러나면, 남은 부대로 그 도시의 공성전이 이어진다.
import type { FieldProfile } from '../data/terrain';
import { nextRandom, randInt } from '../game/random';
import { alive, sideTotal, unitAt } from './battle';
import { moveCost, PITCHED } from './rules';
import type { Order } from './stance';
import type { BattleState, BattleUnit, PitchedLayout, Side, Site, SiteKind, Terrain } from './types';

type Spot = { x: number; y: number };
const dist = (a: Spot, b: Spot) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const isEngine = (u: BattleUnit) => u.type === 'ram' || u.type === 'catapult';
const pct = (v: number) => `${Math.round(v * 100)}%`;

export const SITE_INFO: Record<SiteKind, { name: string; effect: string }> = {
  height: { name: '고지', effect: `차지한 쪽의 공격 +${pct(PITCHED.heightAttack)}` },
  works: { name: '공방 터', effect: `공격군이 차지하면 이어지는 공성전에서 성문·성벽 내구도 −${pct(PITCHED.siteWalls)}` },
  granary: { name: '군량 창고', effect: `공격군이 차지하면 이어지는 공성전에서 수비군 사기 −${PITCHED.siteMorale}` },
};
export const PITCHED_NAME: Record<PitchedLayout, string> = {
  plains: '너른 들판', ford: '강을 낀 들판', woodland: '숲 들판', ridge: '언덕 능선', lanes: '산 사이 세 갈래 길', lakes: '호수 들판',
};

// ── 어디서 싸울지 ──

/** 나와 싸울 만한 병력 비 (수비 ÷ 공격). 이끄는 장수가 용맹하면 적은 병력으로도 나온다 */
export const meetAt = (lead: { war: number; intelligence: number }) =>
  lead.war >= lead.intelligence + 15 ? PITCHED.meet.bold : lead.intelligence >= 80 ? PITCHED.meet.sly : PITCHED.meet.usual;

/** 수비 ÷ 공격 병력. 병기 부대는 들판에서 싸우지 않으므로 세지 않는다 */
export function fieldRatio(units: { side: Side; type: string; troops: number }[]): number {
  const sum = (side: Side) => units.reduce((a, u) => a + (u.side === side && u.type !== 'ram' && u.type !== 'catapult' ? u.troops : 0), 0);
  return sum('defend') / Math.max(1, sum('attack'));
}
/** 에워싸이지 않을 만큼 부대가 있는가 */
export const enoughUnits = (defend: number, attack: number) => defend > 0 && defend * PITCHED.outnumber >= attack;
const fighters = (b: BattleState, side: Side) => b.units.filter((u) => u.side === side && !isEngine(u));

/** 수비군이 들판에 나설 수는 있는가: 장수가 이끄는 부대가 넉넉하고 병력 차가 너무 크지 않아야 한다 */
export const canMeet = (b: BattleState) =>
  !b.setpiece && !b.pitched && !!b.fort && fighters(b, 'attack').length > 0 && enoughUnits(fighters(b, 'defend').filter((u) => u.officerId).length, fighters(b, 'attack').length) && fieldRatio(b.units) >= PITCHED.playerMin;

/** AI 수비군이 성을 나와 맞서는가. 공격군의 오고 있는 지원군까지 센다 */
export function willMeet(b: BattleState): boolean {
  if (!canMeet(b)) return false;
  const lead = fighters(b, 'defend').reduce((a, u) => (u.leadership > a.leadership ? u : a));
  return fieldRatio([...b.units, ...(b.aid ?? []).map((r) => r.unit)]) >= meetAt(lead);
}

// ── 전장 ──

const { width: W, height: H } = PITCHED;
const SITES: { kind: SiteKind; x: number; y: number; side: Side | null }[] = [
  { kind: 'height', x: 13, y: 8, side: null },
  { kind: 'works', x: 18, y: 3, side: 'defend' },
  { kind: 'granary', x: 18, y: 13, side: 'defend' },
];

const fitting = (p: FieldProfile | undefined): PitchedLayout[] => [
  'plains', 'ridge',
  ...(p && (p.river > 0 || p.coast) ? ['ford', 'ford'] as const : []),
  ...(p && (p.lake || p.river > 0 || p.coast) ? ['lakes'] as const : []),
  ...(!p || p.forest >= 2 ? ['woodland'] as const : []),
  ...(p && p.mountains > 0 ? ['lanes', 'lanes'] as const : []),
];

/** 야전 전장. 같은 도시는 늘 같은 들판이다 */
export function makePitchedField(cityId: string, profile?: FieldProfile, want?: PitchedLayout): { tiles: Terrain[]; layout: PitchedLayout; sites: Site[] } {
  let h = 2166136261;
  for (const ch of `${cityId}:field`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const r = { seed: h };
  const fits = fitting(profile);
  const roll = randInt(r, 0, 999);
  const layout = want ?? fits[roll % fits.length];
  const tiles: Terrain[] = Array(W * H).fill('plain');
  const set = (x: number, y: number, t: Terrain) => { if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = t; };
  const clump = (t: Terrain, size: number, cx = randInt(r, 5, W - 6), cy = randInt(r, 0, H - 1)) => {
    for (let k = 0; k < size; k++) set(cx + randInt(r, -1, 1), cy + randInt(r, -1, 1), t);
  };
  const blob = (t: Terrain, cx: number, cy: number, rx: number, ry: number) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) set(x, y, t);
  };
  const forest = profile?.forest ?? 2, hills = profile?.hills ?? 1;
  for (let i = 0; i < 3 + forest * 2; i++) clump('forest', 5);
  for (let i = 0; i < 2 + hills * 2; i++) clump('hill', 4);
  switch (layout) {
    case 'plains': break;
    case 'ford': { // 고지 앞을 흐르는 강. 여울 넷
      let x = randInt(r, 9, 10);
      const fords = [[1, 3], [5, 7], [9, 11], [13, 15]].map(([a, c]) => randInt(r, a, c));
      for (let y = 0; y < H; y++) {
        set(x, y, fords.includes(y) ? 'plain' : 'river');
        if (nextRandom(r) < 0.35 && !fords.includes(y) && !fords.includes(y + 1)) { x = Math.max(8, Math.min(11, x + (nextRandom(r) < 0.5 ? -1 : 1))); set(x, y, 'river'); }
      }
      break;
    }
    case 'woodland':
      for (const [x, y] of [[8, 3], [8, 13], [12, 5], [12, 12], [16, 8], [20, 5], [20, 11]]) blob('forest', x + randInt(r, -1, 1), y + randInt(r, -1, 1), 2.4, 2);
      break;
    case 'ridge': // 고지에서 위아래로 뻗은 언덕 줄
      for (let y = 0; y < H; y++) if (y !== 4 && y !== 12) { const x = 13 + Math.round(Math.sin(y / 2.5)); set(x, y, 'hill'); set(x + 1, y, 'hill'); }
      break;
    case 'lanes': // 산 둘이 길을 셋으로 나눈다
      blob('mountain', 12, 4.5 + nextRandom(r), 3.4, 1.7);
      blob('mountain', 12, 11 + nextRandom(r), 3.4, 1.7);
      break;
    case 'lakes':
      blob('river', randInt(r, 8, 9), randInt(r, 4, 5), 3.1, 2.1);
      blob('river', randInt(r, 13, 15), randInt(r, 12, 13), 2.9, 2.1);
      break;
  }
  if (roll % 2) for (let y = 0; y < H / 2; y++) for (let x = 0; x < W; x++) { const a = y * W + x, c = (H - 1 - y) * W + x; [tiles[a], tiles[c]] = [tiles[c], tiles[a]]; }
  // 거점과 그 둘레, 양쪽 출발 줄은 비운다
  for (const s of SITES) for (let y = s.y - 1; y <= s.y + 1; y++) for (let x = s.x - 1; x <= s.x + 1; x++) set(x, y, s.kind === 'height' ? 'hill' : 'plain');
  for (let y = 0; y < H; y++) for (const x of [0, 1, 2, W - 3, W - 2, W - 1]) set(x, y, 'plain');
  // 기병도 모든 거점과 맞은편까지 갈 수 있어야 한다. 막혔으면 그 줄을 튼다
  for (const [gx, gy] of [...SITES.map((s) => [s.x, s.y]), [W - 3, 8]]) if (!connected(tiles, gx, gy)) for (let x = 0; x < W; x++) if (!Number.isFinite(moveCost(tiles[gy * W + x], 'cavalry'))) set(x, gy, 'plain');
  return { tiles, layout, sites: SITES.map((s) => ({ ...s })) };
}

function connected(tiles: Terrain[], gx: number, gy: number): boolean {
  const seen = new Set([0]), q = [0];
  while (q.length) {
    const i = q.pop()!, x = i % W, y = Math.floor(i / W);
    if (x === gx && y === gy) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, n = ny * W + nx;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(n) || !Number.isFinite(moveCost(tiles[n], 'cavalry'))) continue;
      seen.add(n);
      q.push(n);
    }
  }
  return false;
}

// ── 야전 시작과 끝 ──

/** 막 시작한 공성전을 야전으로 바꾼다. 성은 따로 넣어 두었다가 이어지는 공성전에 쓴다 */
export function takeField(b0: BattleState, profile?: FieldProfile): BattleState {
  if (!canMeet(b0)) return b0;
  const b = structuredClone(b0);
  const { tiles, layout, sites } = makePitchedField(b.cityId, profile);
  const rear = b.units.filter(isEngine);
  b.units = b.units.filter((u) => !isEngine(u));
  b.pitched = { until: PITCHED.days, layout, sites, rear, home: { width: b.width, height: b.height, tiles: b.tiles, keep: b.keep, layout: b.layout, fort: b.fort } };
  b.width = W;
  b.height = H;
  b.tiles = tiles;
  b.keep = { x: W - 3, y: Math.floor(H / 2) };
  delete b.fort;
  delete b.layout;
  delete b.defense;
  for (const side of ['attack', 'defend'] as const) {
    const us = alive(b, side);
    us.forEach((u, i) => {
      u.x = side === 'attack' ? 2 : PITCHED.lineAt;
      u.y = Math.round(((i + 1) * H) / (us.length + 1)) - 1;
      delete u.roam;
    });
  }
  const lead = alive(b, 'defend').reduce((a, u) => (u.leadership > a.leadership ? u : a));
  b.log.unshift(`【야전】 ${lead.name}의 수비군이 성을 나와 들판에서 맞선다`);
  return b;
}

/** 부대가 거점에 들어서면 그편의 것이 된다 */
export function takeSite(b: BattleState, u: BattleUnit) {
  const s = b.pitched?.sites.find((v) => v.x === u.x && v.y === u.y);
  if (!s || s.side === u.side) return;
  s.side = u.side;
  b.log.unshift(`【거점】 ${u.name} 부대가 ${s.kind === 'granary' ? '군량 창고를' : s.kind === 'works' ? '공방 터를' : '고지를'} 차지했다`);
}

/** 고지를 쥔 쪽의 공격 배율 */
export const heightMul = (b: BattleState, side: Side) =>
  b.pitched?.sites.some((s) => s.kind === 'height' && s.side === side) ? 1 + PITCHED.heightAttack : 1;

/** 뒤에 두었던 병기 부대를 다시 부른다 */
function callRear(b: BattleState) {
  b.units.push(...b.pitched!.rear);
  b.pitched!.rear = [];
}

/** 야전에서 한쪽이 모두 무너졌을 때. 수비군이 무너졌으면 흩어진 병사를 모아 성으로 들어가고, 너무 적으면 성문이 열린다 */
export function fieldBroken(b: BattleState) {
  if (!alive(b, 'attack').length) {
    b.result = 'defenderWin';
    callRear(b);
    b.log.unshift('들판에서 공격군이 모두 무너졌다');
    return;
  }
  fallBack(b, '흩어진 수비군이 성으로 모여들었다');
}

/** 들판에서 밀린 수비군이 성으로 들어간다. 지킬 병사가 너무 적고 올 지원군도 없으면 성문이 열린다 (b를 바꾼다) */
export function fallBack(b: BattleState, why: string) {
  const left = b.units.reduce((a, u) => a + (canRegather(b, u) ? u.troops * PITCHED.regather : u.side === 'defend' && !u.routed ? u.troops : 0), 0);
  if (b.relief?.length || left >= sideTotal(b, 'attack').troops * PITCHED.yield) { beginSiege(b, why); return; }
  b.result = 'attackerWin';
  callRear(b);
  b.log.unshift('들판에서 크게 진 수비군이 성을 버리고 달아났다');
}

const canRegather = (b: BattleState, u: BattleUnit) =>
  u.side === 'defend' && u.routed && u.troops * PITCHED.regather >= PITCHED.minUnit && !b.captured.some((c) => c.officerId === u.officerId);

/** 야전을 마치고 성으로 물러난다. 이어서 공성전 (b를 바꾼다). fresh: 새 날 아침이면 양쪽 모두 바로 움직일 수 있다 */
export function beginSiege(b: BattleState, why: string, fresh = false) {
  const p = b.pitched!;
  for (const u of b.units) if (canRegather(b, u)) { u.troops = Math.floor(u.troops * PITCHED.regather); u.routed = false; }
  callRear(b);
  const held = (kind: SiteKind) => p.sites.some((s) => s.kind === kind && s.side === 'attack');
  Object.assign(b, p.home);
  delete b.pitched;
  b.maxDays = b.day + PITCHED.siegeDays;
  b.lastDuel = null;
  const lost: string[] = [];
  if (held('works') && b.fort) {
    for (const k of Object.keys(b.fort.hp).map(Number)) b.fort.hp[k] = Math.max(1, Math.round(b.fort.hp[k] - b.fort.max[k] * PITCHED.siteWalls));
    lost.push(`공방 터를 잃어 성벽이 약하다`);
  }
  if (held('granary')) lost.push('군량을 잃어 수비군의 사기가 떨어졌다');
  for (const u of b.units) {
    if (u.routed) continue;
    u.morale = Math.max(PITCHED.restMorale, u.morale) - (u.side === 'defend' && held('granary') ? PITCHED.siteMorale : 0);
    u.moved = u.done = !fresh;
    u.confused = 0;
    delete u.spent;
    delete u.run;
    delete u.roam;
  }
  const foes = alive(b, 'attack');
  foes.forEach((u, i) => { u.x = 2; u.y = Math.round(((i + 1) * b.height) / (foes.length + 1)) - 1; });
  // 통솔이 높은 순서로 본성부터 성 안을 채운다
  const inside: Spot[] = [];
  b.tiles.forEach((t, i) => { if (t === 'castle' || t === 'keep') inside.push({ x: i % b.width, y: Math.floor(i / b.width) }); });
  inside.sort((a, c) => dist(a, b.keep) - dist(c, b.keep));
  alive(b, 'defend').sort((a, c) => c.leadership - a.leadership).forEach((u, i) => Object.assign(u, inside[i]));
  b.log.unshift(`【공성】 ${[why, ...lost].join('. ')}`);
}

/** 수비군이 스스로 성으로 물러난다 */
export function withdraw(b0: BattleState): BattleState {
  if (!b0.pitched || b0.result) return b0;
  const b = structuredClone(b0);
  beginSiege(b, '수비군이 성으로 물러났다');
  return b;
}

/** 야전이 여기서 끝나면 적이 버리고 가는 병량 */
export const lootOf = (b: BattleState) =>
  b.pitched && b.result === 'defenderWin' && !alive(b, 'attack').some((u) => !isEngine(u))
    ? Math.floor(b.units.filter((u) => u.side === 'attack').reduce((a, u) => a + u.maxTroops, 0) * PITCHED.lootPerTroop) : 0;

// ── AI ──

const nearestTo = <T extends Spot>(list: T[], u: Spot) => list.reduce((a, c) => (dist(c, u) < dist(a, u) ? c : a));

/** 수비 AI가 들판을 버리고 성으로 물러날 때인가 */
export const shouldWithdraw = (b: BattleState) => sideTotal(b, 'defend').troops < sideTotal(b, 'attack').troops * PITCHED.retreatAt;

/** 들판의 AI 부대가 따를 명령. 빼앗을 거점이 적보다 가까우면 거점으로, 아니면 적에게 간다 */
export function pitchedOrder(b: BattleState, u: BattleUnit): Order {
  const foes = alive(b, u.side === 'attack' ? 'defend' : 'attack'), mates = alive(b, u.side);
  const far = b.width + b.height;
  const near = nearestTo(foes, u);
  const open = b.pitched!.sites.filter((s) => {
    const on = unitAt(b, s.x, s.y);
    return s.side !== u.side && (!on || on.id === u.id) && !mates.some((m) => m.id !== u.id && dist(m, s) < dist(u, s));
  });
  const site = open.length ? nearestTo(open, u) : null;
  const goal = site && dist(site, u) <= dist(near, u) - PITCHED.siteLean ? { x: site.x, y: site.y } : null;
  const met = foes.some((f) => mates.some((m) => dist(f, m) <= PITCHED.engageAt));
  // 병력이 모자란 수비군은 가까운 거점에 진을 치고 적이 다가오기를 기다린다
  if (u.side === 'defend' && !met && sideTotal(b, 'defend').troops < sideTotal(b, 'attack').troops) {
    const post = nearestTo(b.pitched!.sites.filter((s) => s.side === 'defend').concat(goal ? [site!] : []).concat({ kind: 'works', side: 'defend', ...b.keep }), u);
    return { center: u, reach: far, goal: { x: post.x, y: post.y }, hunt: false };
  }
  return { center: u, reach: far, goal, hunt: true };
}

/** 적과 멀 때는 빠른 부대도 걸음을 맞춘다 (먼저 가서 홀로 싸우지 않게) */
export function marchTogether(b: BattleState, u: BattleUnit, spots: Map<string, number>) {
  const foes = alive(b, u.side === 'attack' ? 'defend' : 'attack');
  if (dist(nearestTo(foes, u), u) <= PITCHED.engageAt + 2) return;
  for (const [k, cost] of [...spots]) if (cost > PITCHED.marchPace) spots.delete(k);
}

/** 거점을 차지하는 자리에 주는 점수 */
export const siteTaste = (b: BattleState, u: BattleUnit, x: number, y: number) =>
  b.pitched?.sites.some((s) => s.x === x && s.y === y && s.side !== u.side) ? PITCHED.siteTaste : 0;

export const siteAt = (b: BattleState, x: number, y: number) => b.pitched?.sites.find((s) => s.x === x && s.y === y);
