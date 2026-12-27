import type { City, Officer } from '../data/types';
import { nextRandom, randInt } from './random';
import { RULES } from './rules';
import { cityById, isRuler, officerById, rulerOf, type GameState } from './state';
import { j } from './josa';
import { DIPLO, rumor, sendEnvoy, sow } from './diplomacy';
import { devCaps } from '../data/terrain';
import { CITY_LEVELS, LEVEL_FOR_STAGE, cityCaps, cityLevel, levelDraft, maxCityLevel, promotion } from './cityLevel';
import { BOND_RULES, hasPartnerIn } from './bonds';
import { isRecluse } from './story';
import { governorPerk, governorScore } from './governor';
import { depart, reachable, travelMonths } from './travel';
import { CARGO, cargoText, unload, type Cargo } from './transport';
import { foodFor } from './market';
import { searchItem } from './items';
import { GROWTH, gainExp, hasSkill, type StatKey } from './growth';
import { ARMS, ENGINES, ENGINE_INFO, TIER_COST, TIER_NAMES, WALL_LEVELS, WALL_UPGRADE_COST, enginesOf, tiersOf, wallLevel, type Arm, type Engine } from './siege';

export type CommandId = 'farm' | 'trade' | 'buyfood' | 'wall' | 'draft' | 'train' | 'search' | 'recruit' | 'move' | 'transport' | 'alliance' | 'truce' | 'marriage' | 'sow' | 'rumor' | 'reward' | 'fortify' | 'forge' | 'upgrade' | 'promote' | 'appoint';

export interface CommandInfo {
  id: CommandId;
  label: string;
  stat: string; // 효과에 쓰이는 능력치 설명
  cost: number; // 금
  desc: string;
}

export const COMMANDS: CommandInfo[] = [
  { id: 'farm', label: '농업 개발', stat: '정치', cost: RULES.devCost, desc: '농업을 올려 가을 수확을 늘린다' },
  { id: 'trade', label: '상업 개발', stat: '정치', cost: RULES.devCost, desc: '상업을 올려 매달 금 수입을 늘린다' },
  { id: 'buyfood', label: '병량 사기', stat: '-', cost: 0, desc: `금으로 병량을 산다. 금 1에 병량 ${RULES.foodPerGold}이다` },
  { id: 'wall', label: '성벽 보수', stat: '정치', cost: RULES.devCost, desc: '방어를 올리고 부서진 성문·성벽을 고친다' },
  { id: 'fortify', label: '성 개축', stat: '정치', cost: 0, desc: '성을 한 단계 높인다 (토성 → 석성 → 견고한 성). 성문·성벽 내구도가 크게 오른다' },
  { id: 'forge', label: '병기 제작', stat: '지력', cost: 0, desc: '공성 병기를 만든다. 충차는 성문을, 발석차는 멀리서 성벽과 적을 친다' },
  { id: 'upgrade', label: '병종 강화', stat: '통솔', cost: 0, desc: '이 도시의 창병·기병·궁병 중 하나를 한 단계 높인다. 높은 단계는 출진 병량이 더 든다' },
  { id: 'promote', label: '승격', stat: '정치', cost: 0, desc: '도시 레벨을 하나 올린다. 농업·상업·인구가 기준을 넘어야 한다' },
  { id: 'draft', label: '징병', stat: '매력', cost: RULES.draftCost, desc: '병사를 모은다. 인구가 줄고 훈련도가 내려간다' },
  { id: 'train', label: '훈련', stat: '통솔', cost: 0, desc: '병사 훈련도를 올린다' },
  { id: 'search', label: '탐색', stat: '지력·매력', cost: 0, desc: '숨은 인재나 금·병량을 찾는다' },
  { id: 'recruit', label: '등용', stat: '매력', cost: 0, desc: '이 도시나 이웃 도시의 재야 장수를 영입한다. 이웃 도시면 성공률이 조금 낮다' },
  { id: 'move', label: '이동', stat: '-', cost: 0, desc: '우리 땅으로 이어진 도시로 여러 명을 함께 보낸다. 이웃 도시는 바로, 먼 도시는 몇 달 걸린다' },
  { id: 'transport', label: '수송', stat: '-', cost: 0, desc: '우리 땅으로 이어진 도시로 금·병량·병력을 보낸다. 이웃 도시는 바로, 먼 도시는 몇 달 걸린다' },
  { id: 'appoint', label: '태수 임명', stat: '정치·통솔·매력', cost: 0, desc: '도시를 책임질 태수를 세운다. 능력만큼 도시가 달마다 저절로 자란다. 명령 횟수를 쓰지 않는다' },
  { id: 'alliance', label: '동맹', stat: '정치·매력', cost: DIPLO.alliance.cost, desc: `${DIPLO.alliance.months}개월 동안 서로 공격하지 않는다. 맺기 어렵다` },
  { id: 'truce', label: '휴전', stat: '정치·매력', cost: DIPLO.truce.cost, desc: `${DIPLO.truce.months}개월 동안 서로 공격하지 않는다` },
  { id: 'marriage', label: '혼인', stat: '정치·매력', cost: DIPLO.marriage.cost, desc: `동맹이나 휴전 중인 세력과 집안을 맺는다. ${DIPLO.marriage.months / 12}년 동안 이어지는 혼인 동맹이 된다` },
  { id: 'sow', label: '이간', stat: '지력', cost: DIPLO.sowCost, desc: '이웃한 적 도시 장수의 충성을 떨어뜨린다' },
  { id: 'rumor', label: '유언비어', stat: '지력', cost: DIPLO.rumorCost, desc: '이웃한 적 도시의 훈련도와 금을 깎는다' },
];

/** 대상을 골라야 하는 명령 */
export const NEEDS_TARGET: CommandId[] = ['recruit', 'move', 'transport', 'alliance', 'truce', 'marriage', 'sow', 'rumor', 'forge', 'upgrade'];

/** 명령에 맞는 능력치 (장수 고를 때 높은 순으로) */
export const KEY_STAT: Partial<Record<CommandId, (o: Officer) => number>> = {
  farm: (o) => o.stats.politics, trade: (o) => o.stats.politics, wall: (o) => o.stats.politics, fortify: (o) => o.stats.politics, promote: (o) => o.stats.politics,
  forge: (o) => o.stats.intelligence, upgrade: (o) => o.stats.leadership, train: (o) => o.stats.leadership, draft: (o) => o.stats.charisma,
  search: (o) => (o.stats.intelligence + o.stats.charisma) / 2, recruit: (o) => o.stats.charisma,
  alliance: (o) => (o.stats.politics + o.stats.charisma) / 2, truce: (o) => (o.stats.politics + o.stats.charisma) / 2,
  marriage: (o) => (o.stats.politics + o.stats.charisma) / 2,
  sow: (o) => o.stats.intelligence, rumor: (o) => o.stats.intelligence, appoint: governorScore,
};

/** 성 개축·병기·병종 강화·병량 사기의 금 (대상에 따라 다르다) */
export function costOf(c: City, cmd: CommandId, target?: string): number {
  if (cmd === 'fortify') return WALL_UPGRADE_COST[wallLevel(c)] ?? 0;
  if (cmd === 'buyfood') return Number(target ?? 0); // 대상이 곧 쓸 금이다
  if (cmd === 'promote') return promotion(c)?.info.cost ?? 0;
  if (cmd === 'forge') return target ? ENGINE_INFO[target as Engine]?.cost ?? 0 : Math.min(...ENGINES.map((e) => ENGINE_INFO[e].cost));
  if (cmd === 'upgrade') return target ? TIER_COST[tiersOf(c)[target as Arm]] ?? 0 : Math.min(...ARMS.map((a) => TIER_COST[tiersOf(c)[a]] ?? Infinity));
  return COMMANDS.find((x) => x.id === cmd)?.cost ?? 0;
}

/** 이 도시에서 등용할 수 있는 찾아낸 재야 장수. 이 도시 사람이 먼저, 그다음이 이웃 도시(주인은 상관없다) */
export function recruitTargets(s: GameState, c: City): Officer[] {
  const free = s.officers.filter((o) => !o.forceId && !o.hidden && !o.captiveOf);
  return [c.id, ...c.neighbors].flatMap((id) => free.filter((o) => o.cityId === id));
}

/** 등용 성공 확률. 다른 도시에 있는 장수는 조금 어렵다 */
export function recruitChance(s: GameState, o: Officer, t: Officer): number {
  const ruler = rulerOf(s, o.forceId!);
  const p = 0.25 + (o.stats.charisma - 50) / 100 + ruler.stats.charisma / 500 - (t.stats.charisma - 50) / 300
    + (hasSkill(o, 'virtue') ? 0.1 : 0) + (hasPartnerIn(s, t.id, o.forceId) ? BOND_RULES.persuadeTo : 0)
    - (t.cityId === o.cityId ? 0 : RULES.recruitFarPenalty);
  return Math.max(0.05, Math.min(0.95, p));
}

export interface CommandResult {
  state: GameState;
  ok: boolean;
  message: string;
}

/** 도시 레벨이 낮아 아직 올릴 수 없는 단계면 그 까닭 (stage = 올라갈 병종·성 단계) */
export function stageLock(c: City, stage: number): string | null {
  const need = LEVEL_FOR_STAGE[stage - 1] ?? 1;
  return cityLevel(c) < need ? `도시 레벨 ${need}(${CITY_LEVELS[need - 1].name})부터 할 수 있다` : null;
}

/** 명령을 내릴 수 있는지 확인. 안 되면 이유를 돌려준다. */
export function canCommand(s: GameState, officerId: string, cmd: CommandId, target?: string): string | null {
  const o = officerById(s, officerId);
  const c = cityById(s, o.cityId);
  if (!o.forceId || o.captiveOf || c.forceId !== o.forceId) return '아군 도시에 있는 아군 장수만 명령할 수 있다';
  if (cmd !== 'reward' && o.travel) return `이동 중이다 (${o.travel}달 뒤 도착)`;
  if (cmd === 'appoint') return c.governorId === o.id ? '이미 이 도시의 태수다' : null;
  if (cmd !== 'reward' && s.acted.includes(o.id)) return '이번 달에 이미 명령을 받았다';
  const cost = cmd === 'reward' ? RULES.rewardCost : costOf(c, cmd, target);
  if (cmd === 'fortify' && wallLevel(c) >= 3) return '이미 가장 높은 성이다';
  if (cmd === 'fortify' && stageLock(c, wallLevel(c) + 1)) return stageLock(c, wallLevel(c) + 1);
  if (cmd === 'promote') {
    const p = promotion(c);
    if (!p) return `${j(c.name, '은는')} 이미 가장 높은 레벨이다 (최고 ${maxCityLevel(c)})`;
    const lack = p.needs.filter((n) => !n.ok);
    if (lack.length) return `${lack.map((n) => `${n.label} ${n.need.toLocaleString()}`).join(', ')} 이상이어야 한다`;
  }
  if (cmd === 'upgrade' && ARMS.every((a) => tiersOf(c)[a] >= 3)) return '모든 병종이 이미 최고 단계다';
  if (cmd === 'upgrade' && target && tiersOf(c)[target as Arm] >= 3) return `${TIER_NAMES[target as Arm][2]}는 이미 최고 단계다`;
  if (cmd === 'upgrade') {
    const locks = (target ? [target as Arm] : ARMS.filter((a) => tiersOf(c)[a] < 3)).map((a) => stageLock(c, tiersOf(c)[a] + 1));
    if (locks.every((x) => x)) return locks[0];
  }
  if (cmd === 'forge' && ENGINES.reduce((a, e) => a + enginesOf(c)[e], 0) >= 6) return '병기를 더 둘 곳이 없다 (최대 6대)';
  if (cmd === 'buyfood' && target !== undefined && !(Number.isInteger(cost) && cost > 0)) return '쓸 금이 올바르지 않다';
  if (cmd === 'buyfood' && c.gold < 1) return '병량을 살 금이 없다';
  if (c.gold < cost) return `금이 부족하다 (${cost} 필요)`;
  const caps = cityCaps(c), land = devCaps(c);
  const capWhy = (name: string, cap: number, top: number) => (cap < top && cityLevel(c) < maxCityLevel(c) ? `지금 레벨의 ${name} 상한(${cap})에 이르렀다. 승격하면 더 올릴 수 있다` : cap < top ? `이 도시의 ${name} 상한(${cap})에 이르렀다` : `이 땅의 ${name} 상한(${cap})에 이르렀다`);
  if (cmd === 'farm' && c.agriculture >= caps.agriculture) return capWhy('농업', caps.agriculture, land.agriculture);
  if (cmd === 'trade' && c.commerce >= caps.commerce) return capWhy('상업', caps.commerce, land.commerce);
  if (cmd === 'wall' && c.defense >= caps.defense && !c.fortDamage) return '방어가 이미 최대이고 부서진 곳도 없다';
  if (cmd === 'train' && c.training >= 100) return '훈련도가 이미 최대다';
  if (cmd === 'draft' && c.population < 20000) return '인구가 너무 적다';
  return null;
}

/** 개발 상승량: 정치가 높을수록 크고, 이미 높은 수치일수록 작아진다 */
const devGain = (s: GameState, o: Officer, current: number, cap: number = RULES.maxStat) => {
  const base = 4 + o.stats.politics / 10 + randInt(s, 0, 4);
  return Math.max(1, Math.round(base * (1 - current / (cap * RULES.devFalloff))));
};

/** 명령을 마친다: 행동을 쓰고, 경험치를 주고, 기록을 남긴다 */
function finish(s: GameState, o: Officer, message: string, growth: Partial<Record<StatKey, number>> = {}): CommandResult {
  s.acted.push(o.id);
  const ups = gainExp(o, Object.keys(growth).length ? GROWTH.domesticExp : 0, growth);
  const mine = !!s.forces.find((f) => f.id === o.forceId)?.isPlayer;
  s.log = [...(mine ? ups : []), message, ...s.log].slice(0, 80);
  return { state: s, ok: true, message: mine && ups.length ? `${message} · ${ups.join(' · ')}` : message };
}

/** 장수 여럿을 함께 보낸다. 한 명이라도 갈 수 없으면 아무도 떠나지 않는다 */
export function moveOfficers(state: GameState, officerIds: string[], destId?: string): CommandResult {
  const fail = (message: string): CommandResult => ({ state, ok: false, message });
  if (!officerIds.length) return fail('보낼 장수를 골라야 한다');
  const s = structuredClone(state);
  const team = officerIds.map((id) => officerById(s, id));
  const from = cityById(s, team[0].cityId);
  if (team.some((o) => o.cityId !== from.id)) return fail('같은 도시에 있는 장수만 함께 보낼 수 있다');
  for (const o of team) {
    const why = canCommand(state, o.id, 'move');
    if (why) return fail(`${o.name}: ${why}`);
  }
  const way = reachable(s, from).find((x) => x.city.id === destId);
  if (!way) return fail('우리 땅으로 이어진 아군 도시를 골라야 한다');
  for (const o of team) {
    if (from.governorId === o.id) delete from.governorId; // 떠나면 태수 자리도 내놓는다
    depart(o, way.city, way.steps);
    s.acted.push(o.id);
  }
  const months = travelMonths(way.steps);
  const names = j(team.map((o) => o.name).join('·'), '이가');
  const message = months ? `${names} ${from.name}에서 ${j(way.city.name, '으로')} 떠났다 (${months}달 뒤 도착)` : `${names} ${from.name}에서 ${j(way.city.name, '으로')} 이동했다`;
  s.log = [message, ...s.log].slice(0, 80);
  return { state: s, ok: true, message };
}

/** 장수 한 명의 명령으로 짐을 보낸다. 장수는 도시에 남는다 */
export function sendCargo(state: GameState, officerId: string, destId: string, cargo: Cargo): CommandResult {
  const fail = (message: string): CommandResult => ({ state, ok: false, message });
  const why = canCommand(state, officerId, 'transport');
  if (why) return fail(why);
  if (CARGO.some((x) => !Number.isInteger(cargo[x.key]) || cargo[x.key] < 0)) return fail('보낼 양이 올바르지 않다');
  if (CARGO.every((x) => cargo[x.key] === 0)) return fail('보낼 것을 정해야 한다');
  const s = structuredClone(state);
  const o = officerById(s, officerId);
  const from = cityById(s, o.cityId);
  const short = CARGO.find((x) => cargo[x.key] > from[x.key]);
  if (short) return fail(`${from.name}에 ${j(short.name, '이가')} 모자란다 (${from[short.key].toLocaleString()} 있음)`);
  const way = reachable(s, from).find((x) => x.city.id === destId);
  if (!way) return fail('우리 땅으로 이어진 아군 도시를 골라야 한다');

  for (const x of CARGO) from[x.key] -= cargo[x.key];
  const months = travelMonths(way.steps);
  const { gold, food, troops } = cargo;
  if (months) s.shipments = [...(s.shipments ?? []), { gold, food, troops, forceId: from.forceId!, toCityId: destId, training: from.training, months }];
  else unload(way.city, cargo, from.training);
  s.acted.push(o.id);
  const message = `${j(o.name, '이가')} ${from.name}에서 ${j(way.city.name, '으로')} ${j(cargoText(cargo), '을를')} ${months ? `보냈다 (${months}달 뒤 도착)` : '옮겼다'}`;
  s.log = [message, ...s.log].slice(0, 80);
  return { state: s, ok: true, message };
}

/**
 * 명령 실행. 원래 상태는 건드리지 않고 새 상태를 돌려준다.
 * targetId: 등용(재야 장수 id), 이동(도시 id), 포상(장수 id), 병량 사기(쓸 금)에 쓴다.
 */
export function runCommand(state: GameState, officerId: string, cmd: CommandId, targetId?: string): CommandResult {
  const why = canCommand(state, officerId, cmd, targetId);
  if (why) return { state, ok: false, message: why };
  const s = structuredClone(state);
  const o = officerById(s, officerId);
  const c: City = cityById(s, o.cityId);

  switch (cmd) {
    case 'farm':
    case 'trade':
    case 'wall': {
      c.gold -= RULES.devCost;
      const key = cmd === 'farm' ? 'agriculture' : cmd === 'trade' ? 'commerce' : 'defense';
      const before = c[key];
      const cap = cityCaps(c)[key];
      const skill = cmd === 'farm' ? 'farming' : cmd === 'trade' ? 'commerce' : 'builder';
      const gain = Math.round(devGain(s, o, before, devCaps(c)[key]) * (hasSkill(o, skill) ? 1.3 : 1));
      c[key] = Math.min(cap, before + gain);
      const name = cmd === 'farm' ? '농업' : cmd === 'trade' ? '상업' : '방어';
      let fixed = '';
      if (cmd === 'wall' && c.fortDamage) {
        c.fortDamage = Math.max(0, Math.round((c.fortDamage - 0.3 - o.stats.politics / 500) * 100) / 100) || undefined;
        fixed = c.fortDamage ? ', 성문·성벽 일부 수리' : ', 성문·성벽 수리 완료';
      }
      return finish(s, o, `${c.name}: ${o.name}의 ${name} 개발로 ${name} ${before} → ${c[key]}${fixed}`, { politics: 1 });
    }
    case 'buyfood': {
      if (!targetId) return { state, ok: false, message: '쓸 금을 정해야 한다' };
      const gold = costOf(c, cmd, targetId), food = foodFor(gold);
      c.gold -= gold;
      c.food += food;
      return finish(s, o, `${c.name}: ${j(o.name, '이가')} 금 ${gold.toLocaleString()}으로 병량 ${j(food.toLocaleString(), '을를')} 샀다`);
    }
    case 'draft': {
      c.gold -= RULES.draftCost;
      const want = Math.round((RULES.draftBase + o.stats.charisma * RULES.draftPerCharisma) * (hasSkill(o, 'fame') ? 1.25 : 1) * levelDraft(c));
      const got = Math.min(want, Math.floor(c.population * RULES.draftMaxPopShare));
      c.training = Math.floor((c.training * c.troops) / (c.troops + got));
      c.troops += got;
      c.population -= got;
      return finish(s, o, `${c.name}: ${j(o.name, '이가')} 병사 ${got.toLocaleString()}명을 모았다 (훈련도 ${c.training})`, { charisma: 1 });
    }
    case 'train': {
      const before = c.training;
      c.training = Math.min(100, before + 5 + Math.floor(o.stats.leadership / 10) + randInt(s, 0, 3) + (hasSkill(o, 'drill') ? 3 : 0));
      return finish(s, o, `${c.name}: ${o.name}의 훈련으로 훈련도 ${before} → ${c.training}`, { leadership: 1 });
    }
    case 'search': {
      const hidden = s.officers.filter((x) => x.cityId === c.id && x.hidden && !isRecluse(s, x.id));
      const pFind = 0.25 + (o.stats.intelligence + o.stats.charisma) / 400;
      if (hidden.length && nextRandom(s) < pFind) {
        const found = hidden[randInt(s, 0, hidden.length - 1)];
        found.hidden = false;
        return finish(s, o, `${c.name}: ${j(o.name, '이가')} 재야의 인재 ${j(found.name, '을를')} 찾아냈다!`, { intelligence: 1 });
      }
      const treasure = searchItem(s, o);
      if (treasure) return finish(s, o, `${c.name}: ${treasure}`, { intelligence: 1 });
      const roll = nextRandom(s);
      if (roll < 0.4) {
        const g = randInt(s, 50, 200);
        c.gold += g;
        return finish(s, o, `${c.name}: ${o.name}의 탐색으로 금 ${g} 획득`, { intelligence: 1 });
      }
      if (roll < 0.6) {
        const f = randInt(s, 500, 2000);
        c.food += f;
        return finish(s, o, `${c.name}: ${o.name}의 탐색으로 병량 ${f.toLocaleString()} 획득`, { intelligence: 1 });
      }
      return finish(s, o, `${c.name}: ${o.name}의 탐색은 성과가 없었다`, { intelligence: 1 });
    }
    case 'recruit': {
      const t = recruitTargets(s, c).find((x) => x.id === targetId);
      if (!t) return { state, ok: false, message: '이 도시나 이웃 도시의 재야 장수를 골라야 한다' };
      const from = t.cityId === c.id ? '' : `${cityById(s, t.cityId).name}의 `;
      if (nextRandom(s) < recruitChance(s, o, t)) {
        t.forceId = o.forceId;
        t.cityId = c.id; // 이웃 도시에 있었으면 설득한 장수의 도시로 온다
        t.loyalty = 70 + randInt(s, 0, 15);
        return finish(s, o, `${c.name}: ${from}${j(t.name, '이가')} ${o.name}의 설득에 응해 합류했다! (충성 ${t.loyalty})`, { charisma: 1 });
      }
      return finish(s, o, `${c.name}: ${from}${j(t.name, '은는')} ${o.name}의 권유를 거절했다`, { charisma: 1 });
    }
    case 'move':
      return moveOfficers(state, [officerId], targetId);
    case 'transport':
      return { state, ok: false, message: '보낼 양을 정해야 한다' }; // 실제로 보내는 것은 sendCargo
    case 'appoint': {
      // 임명은 명령 횟수를 쓰지 않는다
      c.governorId = o.id;
      const message = `${j(o.name, '이가')} ${c.name}의 태수가 되었다 (달마다 ${governorPerk(o)})`;
      s.log = [message, ...s.log].slice(0, 80);
      return { state: s, ok: true, message };
    }
    case 'alliance':
    case 'truce':
    case 'marriage':
    case 'sow':
    case 'rumor': {
      if (!targetId) return { state, ok: false, message: '대상을 골라야 한다' };
      const r = cmd === 'sow' ? sow(s, o, targetId) : cmd === 'rumor' ? rumor(s, o, targetId) : sendEnvoy(s, o, cmd, targetId);
      if (!r.ok) return { state, ok: false, message: r.message };
      return finish(s, o, r.message, cmd === 'sow' || cmd === 'rumor' ? { intelligence: 1 } : { politics: 1, charisma: 1 });
    }
    case 'fortify': {
      const lv = wallLevel(c);
      c.gold -= WALL_UPGRADE_COST[lv];
      c.wallLevel = lv + 1;
      c.fortDamage = undefined;
      return finish(s, o, `${c.name}: ${o.name}의 감독으로 성을 ${j(WALL_LEVELS[lv].name, '으로')} 개축했다!`, { politics: 1 });
    }
    case 'promote': {
      const p = promotion(c)!;
      c.gold -= p.info.cost;
      c.level = p.level;
      return finish(s, o, `${j(c.name, '이가')} 레벨 ${p.level} ${j(p.info.name, '으로')} 승격했다! ${p.info.perk}`, { politics: 1 });
    }
    case 'forge': {
      const e = targetId as Engine;
      if (!ENGINES.includes(e)) return { state, ok: false, message: '만들 병기를 골라야 한다' };
      c.gold -= ENGINE_INFO[e].cost;
      const stock = enginesOf(c);
      // 지력이 높으면 가끔 하나를 더 만든다
      const extra = nextRandom(s) < o.stats.intelligence / 400 ? 1 : 0;
      stock[e] = Math.min(6, stock[e] + 1 + extra);
      c.engines = stock;
      return finish(s, o, `${c.name}: ${j(o.name, '이가')} ${ENGINE_INFO[e].name} ${1 + extra}대를 만들었다 (보유 ${stock[e]})`, { intelligence: 1 });
    }
    case 'upgrade': {
      const a = targetId as Arm;
      if (!ARMS.includes(a)) return { state, ok: false, message: '강화할 병종을 골라야 한다' };
      const t = tiersOf(c);
      c.gold -= TIER_COST[t[a]];
      t[a] += 1;
      c.tiers = t;
      return finish(s, o, `${c.name}: ${o.name}의 조련으로 ${j(TIER_NAMES[a][t[a] - 2], '이가')} ${j(TIER_NAMES[a][t[a] - 1], '으로')} 거듭났다!`, { leadership: 1 });
    }
    case 'reward': {
      const t = targetId ? s.officers.find((x) => x.id === targetId) : o;
      if (!t || t.forceId !== o.forceId || isRuler(s, t.id)) return { state, ok: false, message: '군주가 아닌 아군 장수에게만 포상할 수 있다' };
      if (t.loyalty >= 100) return { state, ok: false, message: '충성도가 이미 최대다' };
      c.gold -= RULES.rewardCost;
      const before = t.loyalty;
      t.loyalty = Math.min(100, before + 8 + randInt(s, 0, 4));
      // 포상은 명령 횟수를 쓰지 않는다
      s.log = [`${t.name}에게 금 ${RULES.rewardCost} 포상. 충성 ${before} → ${t.loyalty}`, ...s.log].slice(0, 80);
      return { state: s, ok: true, message: s.log[0] };
    }
  }
}
