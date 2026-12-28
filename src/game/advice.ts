// 책사의 조언: 지금 상태를 보고 이번 달에 챙길 일을 급한 순서로 골라 준다 (상태는 바꾸지 않는다)
import type { City, Officer } from '../data/types';
import { BATTLE } from '../battle/rules';
import { attackRatio, isBorder } from './ai';
import { aidSources, reliefSources } from './relief';
import { canCommand, recruitTargets, stageLock } from './commands';
import { cityCaps, promotion } from './cityLevel';
import { DIPLO, atWar, borders, pactBetween, pactName } from './diplomacy';
import { governorOf, governorPerk, governorPool } from './governor';
import { j } from './josa';
import { reachable, travelMonths } from './travel';
import { foodFor } from './market';
import { activeCoalition, coalitionName, coalitionNeed } from './coalition';
import { vsPlayerNeed } from './renown';
import { DIFFICULTY, RULES } from './rules';
import { ARMS, TIER_COST, WALL_UPGRADE_COST, fortDamage, tiersOf, wallLevel } from './siege';
import { cityById, foodUpkeep, forceOf, isRuler, playerForce, type GameState } from './state';
import { expeditionFood } from './war';

export const ADVICE = {
  shakyLoyalty: 60, // 이보다 낮으면 포상을 권한다
  watchRatio: 0.8, // 적이 쳐들어올 기준의 이만큼이면 미리 알린다
  attackRatio: 1.3, // 우리 전력이 이만큼 앞서면 출진을 권한다
  graceNotice: 2, // 공격받지 않는 기간이 이만큼 남으면 미리 알린다
  lowTraining: 50,
  brokenFort: 0.2,
  spareGold: 2500,
  pactEnding: 2,
  perKind: 2, // 같은 종류의 조언은 이만큼만
};

export interface Advice {
  id: string;
  urgent?: boolean;
  title: string;
  text: string;
  cityId?: string; // 누르면 갈 도시
  building?: 'office' | 'fields' | 'market' | 'barracks' | 'wall' | 'inn'; // 있으면 성 안의 이 건물로 바로 간다
}

export const serving = (s: GameState, c: City): Officer[] => s.officers.filter((o) => o.cityId === c.id && o.forceId === c.forceId && !o.captiveOf && !o.travel);
const byLead = (a: Officer, b: Officer) => b.stats.leadership - a.stats.leadership;

/** 조언해 줄 사람: 군주를 뺀 아군 가운데 지력이 가장 높은 장수 */
export function adviserOf(s: GameState): Officer | null {
  const me = playerForce(s).id;
  return s.officers.filter((o) => o.forceId === me && !o.captiveOf && !isRuler(s, o.id))
    .sort((a, b) => b.stats.intelligence - a.stats.intelligence)[0] ?? null;
}

/** 다음 수확까지 병량이 모자라면 몇 달 버티는지, 넉넉하면 null */
export function foodLasts(s: GameState, c: City): number | null {
  const use = foodUpkeep(c);
  const months = (RULES.harvestMonth - s.month + 12) % 12;
  return use > 0 && c.food < use * months ? Math.floor(c.food / use) : null;
}

/** 이 도시를 가장 위협하는 이웃 적 도시. danger가 1 이상이면 쳐들어올 만하다 */
export function threatTo(s: GameState, c: City): { from: City; danger: number } | null {
  const need = vsPlayerNeed(s);
  let worst: { from: City; danger: number } | null = null;
  for (const n of c.neighbors) {
    const from = cityById(s, n);
    if (!from.forceId || from.forceId === c.forceId || !atWar(s, from.forceId, c.forceId)) continue;
    // AI처럼 장수 한 명은 남기고 친다
    const all = serving(s, from).sort(byLead);
    const danger = attackRatio(s, from, c, all.slice(0, Math.min(BATTLE.maxUnits, Math.max(1, all.length - 1)))) / (need * coalitionNeed(s, from.forceId, c));
    if (danger >= ADVICE.watchRatio && (!worst || danger > worst.danger)) worst = { from, danger };
  }
  return worst;
}

/** 쳐들어왔을 때 지원군을 보낼 이웃이 있으면 알려 준다 */
const helpFor = (s: GameState, c: City) => {
  const names = reliefSources(s, c).map((x) => x.city.name);
  return names.length ? ` 쳐들어오면 ${names.join('·')}에서 지원군을 보낼 수 있어요.` : '';
};

export function adviceFor(s: GameState): Advice[] {
  if (s.battle || s.outcome || s.solo) return [];
  const me = playerForce(s);
  const mine = s.cities.filter((c) => c.forceId === me.id);
  const ready = (c: City) => serving(s, c).filter((o) => !s.acted.includes(o.id));
  const out: { rank: number; advice: Advice }[] = [];
  const add = (rank: number, items: Advice[]) => out.push(...items.slice(0, ADVICE.perKind).map((advice) => ({ advice, rank: advice.urgent ? rank : rank + 100 })));

  // 떠날 것 같은 장수
  const shaky = mine.flatMap((c) => serving(s, c)).filter((o) => !isRuler(s, o.id) && o.loyalty < ADVICE.shakyLoyalty).sort((a, b) => a.loyalty - b.loyalty);
  if (shaky.length) {
    const low = shaky[0];
    const urgent = low.loyalty < RULES.leaveLoyalty;
    const home = cityById(s, low.cityId);
    add(1, [{
      id: 'loyalty', urgent, cityId: home.id, building: 'office',
      title: urgent ? `${j(low.name, '이가')} 떠나려 해요` : `${low.name}의 충성이 낮아요`,
      text: `${home.name}에 있고 충성은 ${low.loyalty}예요.${shaky.length > 1 ? ` 흔들리는 장수가 ${shaky.length - 1}명 더 있어요.` : ''} ${home.gold < RULES.rewardCost ? `포상할 금 ${RULES.rewardCost}이 이 도시에 없어요.` : '관청에서 포상하세요. 포상은 명령 횟수를 쓰지 않아요.'}`,
    }]);
  }

  // 쳐들어올 만한 적
  const graceLeft = DIFFICULTY[s.difficulty].graceMonths - s.monthsPlayed;
  const threats = mine.flatMap((c) => { const t = threatTo(s, c); return t ? [{ c, ...t }] : []; }).sort((a, b) => b.danger - a.danger);
  if (graceLeft <= ADVICE.graceNotice) {
    add(2, threats.map(({ c, from, danger }) => {
      const foe = forceOf(s, from.forceId)!;
      return {
        id: `threat-${c.id}`, urgent: danger >= 1, cityId: c.id, building: ready(c).length ? 'barracks' as const : undefined,
        title: danger >= 1 ? `${j(foe.name, '이가')} ${j(c.name, '을를')} 칠 수 있어요` : `${foe.name} 쪽 ${c.name} 수비가 아슬아슬해요`,
        text: `${from.name}의 적병은 ${from.troops.toLocaleString()}, 우리는 ${c.troops.toLocaleString()}(훈련 ${c.training})이에요. 병영에서 징병·훈련을 하거나, 안전한 도시에서 병력을 수송하거나, 관청에서 휴전을 청해 보세요.${helpFor(s, c)}`,
      };
    }));
  }

  // 연합군이 이번 달이 끝나면 칠 도시
  const strike = activeCoalition(s)?.strike;
  const aim = strike?.month === s.monthsPlayed ? mine.find((c) => c.id === strike.cityId) : undefined;
  if (aim) add(0, [{
    id: 'coalition-strike', urgent: true, cityId: aim.id, building: ready(aim).length ? 'barracks' : undefined,
    title: `${j(coalitionName(s), '이가')} ${j(aim.name, '을를')} 노려요`,
    text: `이번 달이 끝나면 함께 쳐들어와요. 지금 병력은 ${aim.troops.toLocaleString()}, 장수는 ${serving(s, aim).length}명이에요. 이웃 도시에서 장수를 옮기고 병력을 보내 두세요. 장수가 많아야 부대를 나눠 지킬 수 있어요.${helpFor(s, aim)}`,
  }]);

  // 병량
  add(3, mine.flatMap((c) => { const left = foodLasts(s, c); return left === null ? [] : [{ c, left }]; }).sort((a, b) => a.left - b.left).map(({ c, left }) => ({
    id: `food-${c.id}`, urgent: left < 3, cityId: c.id, building: left < 3 && foodFor(c.gold) >= foodUpkeep(c) ? 'market' as const : 'fields' as const,
    title: left < 1 ? `${c.name}의 병량이 이번 달에 떨어져요` : `${c.name}의 병량이 ${left}달치뿐이에요`,
    text: `${RULES.harvestMonth}월 수확까지 모자라요. 병량이 떨어지면 달마다 병사 ${Math.round(RULES.starvationLoss * 100)}%가 달아나요. 징병을 멈추고 농업을 올리세요. 급하면 시장에서 금으로 사거나, 다른 도시 관청의 「수송」으로 보내거나, 주막에서 탐색해 구할 수도 있어요.`,
  })));

  // 영입할 수 있는 인재: 도시마다 한 번. 그 도시에 명령할 장수가 없으면 이웃한 우리 도시에서 부른다
  add(4, s.cities.flatMap((home) => {
    const at = [home, ...home.neighbors.map((n) => cityById(s, n))].find((c) => c.forceId === me.id && ready(c).length);
    const free = at ? recruitTargets(s, at).filter((o) => o.cityId === home.id) : [];
    return at && free.length ? [{ at, home, free, far: at.id !== home.id }] : [];
  }).sort((a, b) => Number(a.far) - Number(b.far)).map(({ at, home, free, far }) => ({
    id: `recruit-${home.id}`, cityId: at.id, building: 'inn' as const,
    title: `${home.name}에 재야 장수 ${j(free[0].name, '이가')} 있어요`,
    text: `${far ? `이웃한 ${at.name}의 ` : ''}주막에서 등용하세요. ${far ? '같은 도시일 때보다 조금 어려우니 매력이 높은 장수를 보내세요.' : '매력이 높은 장수를 보내면 잘 따라와요.'}${free.length > 1 ? ` (모두 ${free.length}명)` : ''}`,
  })));

  // 장수가 없는 도시
  add(5, mine.filter((c) => !s.officers.some((o) => o.cityId === c.id && o.forceId === me.id && !o.captiveOf)).flatMap((c) => {
    const way = reachable(s, c).find(({ city: n }) => serving(s, n).length >= 2 && ready(n).length);
    const from = way?.city, months = way ? travelMonths(way.steps) : 0;
    return from ? [{
      id: `empty-${c.id}`, cityId: from.id, building: 'office' as const,
      title: `${c.name}에 장수가 없어요`,
      text: `장수가 없으면 명령도 못 내리고 지키기도 어려워요. ${from.name}의 관청에서 한 명을 ${j(c.name, '으로')} 옮기세요.${months ? ` ${months}달 뒤 도착해요.` : ''}`,
    }] : [];
  }));

  // 칠 만한 이웃: 도시마다 가장 쉬운 곳 하나. 위협받는 도시에서는 권하지 않는다
  add(6, mine.filter((c) => !threats.some((t) => t.c.id === c.id)).flatMap((c) => {
    const go = ready(c).sort(byLead).slice(0, BATTLE.maxUnits);
    if (!go.length || c.food < expeditionFood(c.troops)) return [];
    return c.neighbors.map((n) => cityById(s, n)).filter((to) => to.forceId !== me.id && atWar(s, me.id, to.forceId))
      .map((to) => ({ c, to, ratio: attackRatio(s, c, to, go) })).filter((x) => x.ratio >= ADVICE.attackRatio);
  }).sort((a, b) => b.ratio - a.ratio).filter((x, i, all) => all.findIndex((y) => y.to.id === x.to.id || y.c.id === x.c.id) === i).map(({ c, to }) => ({
    id: `attack-${to.id}`, cityId: c.id,
    title: `${c.name}에서 ${j(to.name, '을를')} 쳐 볼 만해요`,
    text: `${to.forceId ? `${forceOf(s, to.forceId)!.name}의 병력은 ${to.troops.toLocaleString()}` : `주인 없는 도시이고 수비병은 ${to.troops.toLocaleString()}`}, 우리는 ${c.troops.toLocaleString()}이에요. 도시 정보의 「출진」을 누르세요. ${c.name}에도 지킬 병력을 조금 남겨 두세요.${reliefSources(s, to).length ? ' 이웃에서 적의 지원군이 올 수 있어요.' : ''}${aidSources(s, c, to).length ? ` ${aidSources(s, c, to).map((x) => x.city.name).join('·')}에서 지원군도 한 부대씩 부를 수 있어요.` : ''}`,
  })));

  // 곧 끝나는 약속
  add(7, s.forces.flatMap((f) => {
    const p = f.id === me.id ? null : pactBetween(s, me.id, f.id);
    const left = p ? p.until - s.monthsPlayed : Infinity;
    return p && left <= ADVICE.pactEnding && borders(s, me.id, f.id) ? [{
      id: `pact-${f.id}`, title: `${f.name}과의 ${j(pactName(p), '이가')} ${left}달 뒤 끝나요`,
      text: `끝나면 서로 공격할 수 있어요. 맞닿은 도시의 수비를 챙기고, 끝난 뒤 다시 휴전을 청할 금 ${DIPLO.truce.cost}도 남겨 두세요.`,
    }] : [];
  }));

  // 접경 도시 손보기 (맡긴 도시는 AI가 알아서 한다)
  const manual = mine.filter((c) => !c.delegated && ready(c).length);
  add(8, manual.filter((c) => fortDamage(c) >= ADVICE.brokenFort && c.gold >= RULES.devCost).map((c) => ({
    id: `fort-${c.id}`, cityId: c.id, building: 'wall' as const,
    title: `${c.name}의 성벽이 부서져 있어요`, text: `파손 ${Math.round(fortDamage(c) * 100)}%예요. 성벽 보수를 맡기면 훨씬 빨리 고쳐요.`,
  })));
  add(9, manual.filter((c) => isBorder(s, c) && c.troops > 0 && c.training < ADVICE.lowTraining).sort((a, b) => a.training - b.training).map((c) => ({
    id: `train-${c.id}`, cityId: c.id, building: 'barracks' as const,
    title: `${c.name} 병사들의 훈련이 모자라요`, text: `적과 맞닿은 도시인데 훈련도가 ${c.training}이에요. 훈련은 금이 들지 않고, 통솔이 높은 장수가 잘해요.`,
  })));
  const vacant = mine.filter((c) => !c.delegated && serving(s, c).length && !governorOf(s, c));
  add(9.2, vacant.slice(0, 1).map((c) => {
    const o = governorPool(s, c)[0];
    return {
      id: `governor-${c.id}`, cityId: c.id, building: 'office' as const,
      title: `${c.name}에 태수를 세우세요`,
      text: `${j(o.name, '이가')} 잘 어울려요. 태수가 있으면 달마다 ${j(governorPerk(o), '이가')} 저절로 붙어요. 임명은 명령 횟수를 쓰지 않아요.${vacant.length > 1 ? ` 태수가 없는 도시가 ${vacant.length - 1}곳 더 있어요.` : ''}`,
    };
  }));
  add(9.5, manual.flatMap((c) => {
    const p = promotion(c), o = ready(c)[0];
    return p && canCommand(s, o.id, 'promote') === null ? [{
      id: `promote-${c.id}`, cityId: c.id, building: 'office' as const,
      title: `${j(c.name, '을를')} 승격할 수 있어요`,
      text: `금 ${p.info.cost.toLocaleString()}이 들어요. 레벨 ${p.level} ${j(p.info.name, '이가')} 되면 개발 상한과 수입이 오르고, 새 혜택도 생겨요: ${p.info.perk}.`,
    }] : [];
  }));
  add(10, manual.filter((c) => c.gold >= ADVICE.spareGold).flatMap((c) => {
    const arm = ARMS.some((a) => tiersOf(c)[a] < 3 && !stageLock(c, tiersOf(c)[a] + 1) && TIER_COST[tiersOf(c)[a]] <= c.gold);
    const wall = wallLevel(c) < 3 && !stageLock(c, wallLevel(c) + 1) && WALL_UPGRADE_COST[wallLevel(c)] <= c.gold;
    return arm || wall ? [{
      id: `gold-${c.id}`, cityId: c.id, building: arm ? 'barracks' as const : 'wall' as const,
      title: `${c.name}에 금이 넉넉해요`, text: `금 ${j(c.gold.toLocaleString(), '이가')} 쌓여 있어요. ${[arm && '병영의 병종 강화', wall && '성벽의 성 개축'].filter(Boolean).join('나 ')}에 써 보세요.`,
    }] : [];
  }));

  // 할 일이 남은 장수
  const waiting = manual.reduce((a, c) => a + ready(c).length, 0);
  if (waiting) {
    const c = [...manual].sort((a, b) => ready(b).length - ready(a).length)[0];
    const caps = cityCaps(c);
    const farm = c.agriculture / caps.agriculture <= c.commerce / caps.commerce;
    const grown = c.agriculture >= caps.agriculture && c.commerce >= caps.commerce;
    add(11, [{
      id: 'idle', cityId: c.id, building: grown ? 'barracks' : farm ? 'fields' : 'market',
      title: `명령을 기다리는 장수가 ${waiting}명 있어요`,
      text: `${c.name}에 ${ready(c).length}명이 있어요. ${grown ? `${promotion(c) ? '이 레벨의 개발은 다 했어요. 승격 조건은 관청에서 볼 수 있어요. 그동안' : '개발은 끝났으니'} 훈련이나 탐색을 맡기세요.` : farm ? `농업(${c.agriculture}/${caps.agriculture})부터 올려 보세요. 정치가 높은 장수가 잘해요.` : `상업(${c.commerce}/${caps.commerce})부터 올려 보세요. 정치가 높은 장수가 잘해요.`}`,
    }]);
  } else add(11, [{ id: 'turn', title: '이번 달 명령을 다 내렸어요', text: '위쪽의 붉은 「턴 종료」를 누르면 다음 달로 넘어가요.' }]);

  return out.sort((a, b) => a.rank - b.rank).map((x) => x.advice);
}
