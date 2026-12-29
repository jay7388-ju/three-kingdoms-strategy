import { endBattleTurn, runAI } from '../battle/battle';
import { BATTLE } from '../battle/rules';
import type { City, Officer } from '../data/types';
import { canCommand, costOf, runCommand, type CommandId } from './commands';
import { governorOf, governorPool } from './governor';
import { j } from './josa';
import { coalitionNeed, launchStrike, strikeTarget } from './coalition';
import { aiDiplomacy, atWar } from './diplomacy';
import { WAR_RULES, warRival } from './greatWar';
import { goldToHarvest } from './market';
import { nextRandom } from './random';
import { vsPlayerNeed, warlike } from './renown';
import { DIFFICULTY, RULES } from './rules';
import { cityById, foodUpkeep, forceOf, isRuler, type GameState } from './state';
import { canExpedition, firstStrike, MIN_UNIT_TROOPS, resolveBattle, startExpedition, suggestType, type ExpeditionPick } from './war';
import { ARMS, enginesOf, fortDamage, tiersOf, wallLevel, wallStrength, TIER_WORTH } from './siege';

const DELEGATE_FOCUS = 0.75; // 맡긴 도시에서 중점에 맞는 명령을 내릴 확률
const DELEGATE_RICH = 2600; // 맡긴 도시의 금이 이보다 많으면 비싼 일(병종 강화·성 개축)도 한다

export const isBorder = (s: GameState, c: City) => c.neighbors.some((n) => cityById(s, n).forceId !== c.forceId);

/** 한 장수에게 맡길 내정 명령을 고른다 */
function chooseCommand(s: GameState, o: Officer, c: City): { cmd: CommandId; target?: string } | null {
  const border = isBorder(s, c);
  const ok = (cmd: CommandId) => canCommand(s, o.id, cmd) === null;
  // 등용할 재야 장수가 보이면 먼저
  const free = s.officers.find((x) => x.cityId === c.id && !x.forceId && !x.hidden && !x.captiveOf);
  if (free && o.stats.charisma >= 60) return { cmd: 'recruit', target: free.id };
  // 병량이 1년을 못 버티면 농업
  if (c.food < (c.troops / RULES.troopsPerFood) * 8 && ok('farm')) return { cmd: 'farm' };
  // 조건과 금이 되면 도시를 승격한다
  if (ok('promote') && nextRandom(s) < 0.5) return { cmd: 'promote' };
  // 접경이면 병력과 훈련
  const wantTroops = border ? 15000 + c.population / 20 : 6000;
  if (c.troops < wantTroops && ok('draft') && o.stats.charisma >= 50) return { cmd: 'draft' };
  if (c.training < (border ? 70 : 45) && ok('train') && o.stats.leadership >= 60) return { cmd: 'train' };
  if (border && (c.defense < 600 || fortDamage(c) > 0.15) && ok('wall') && nextRandom(s) < (fortDamage(c) > 0.15 ? 0.7 : 0.3)) return { cmd: 'wall' };
  // 9단계: 돈이 넉넉하면 성 개축·병종 강화·공성 병기 (접경 도시 위주)
  if (border && c.gold > 2600) {
    const roll = nextRandom(s);
    const okT = (cmd: CommandId, t?: string) => canCommand(s, o.id, cmd, t) === null;
    if (roll < 0.15 && wallLevel(c) < 3 && c.gold > 4000 && okT('fortify')) return { cmd: 'fortify' };
    if (roll < 0.55) {
      const arm = suggestType(o);
      const pick = [arm, ...ARMS].find((a) => okT('upgrade', a));
      if (pick) return { cmd: 'upgrade', target: pick };
    }
    // 이웃 적 도시가 석성 이상이면 병기를 갖춘다
    const hard = c.neighbors.some((n) => { const x = cityById(s, n); return x.forceId !== c.forceId && wallLevel(x) >= 2; });
    const e = enginesOf(c);
    if (roll < 0.8 && (hard || e.ram === 0) && e.ram + e.catapult < 3) {
      const t = e.ram <= e.catapult ? 'ram' : 'catapult';
      if (okT('forge', t)) return { cmd: 'forge', target: t };
    }
  }
  if (nextRandom(s) < 0.08 && ok('search')) return { cmd: 'search' };
  // 그 밖에는 낮은 쪽을 개발
  const order: CommandId[] = c.agriculture <= c.commerce ? ['farm', 'trade'] : ['trade', 'farm'];
  for (const cmd of order) if (ok(cmd)) return { cmd };
  if (ok('train')) return { cmd: 'train' };
  return null;
}

/** 맡긴 도시의 중점에 맞는 명령. 지금 할 만한 것이 없으면 null */
function focusCommand(s: GameState, o: Officer, c: City): { cmd: CommandId; target?: string } | null {
  const ok = (cmd: CommandId, target?: string) => canCommand(s, o.id, cmd, target) === null;
  const months = c.food / Math.max(1, c.troops / RULES.troopsPerFood); // 병량으로 버티는 달
  switch (c.delegateFocus) {
    case 'farm':
    case 'trade':
      if (ok(c.delegateFocus)) return { cmd: c.delegateFocus };
      return ok('promote') ? { cmd: 'promote' } : null; // 상한에 이르렀으면 승격해야 더 올린다
    case 'troops': {
      if (c.training < 70 && ok('train')) return { cmd: 'train' };
      // 병량이 모자라거나 인구에 비해 병사가 많으면 더 모으지 않는다
      if (c.troops < 15000 + c.population / 10 && months >= 12 && ok('draft')) return { cmd: 'draft' };
      const arm = c.gold > DELEGATE_RICH ? [suggestType(o), ...ARMS].find((a) => ok('upgrade', a)) : undefined;
      if (arm) return { cmd: 'upgrade', target: arm };
      return ok('train') ? { cmd: 'train' } : null;
    }
    case 'wall':
      if (fortDamage(c) === 0 && c.gold - costOf(c, 'fortify') > DELEGATE_RICH / 2 && ok('fortify')) return { cmd: 'fortify' };
      return ok('wall') ? { cmd: 'wall' } : null;
    case 'talent': {
      const free = s.officers.find((x) => x.cityId === c.id && !x.forceId && !x.hidden && !x.captiveOf);
      if (free && o.stats.charisma >= 60) return { cmd: 'recruit', target: free.id };
      return ok('search') ? { cmd: 'search' } : null;
    }
    default: return null;
  }
}

/** 맡긴 도시의 명령: 넷 중 셋은 중점에 맞게, 나머지는 도시 형편에 맞게. 병량이 급하면 농업이 먼저다 */
function chooseDelegated(s: GameState, o: Officer, c: City): { cmd: CommandId; target?: string } | null {
  // 병량이 두 달을 못 버티고 수확도 멀면 시장에서 산다. 다른 세력은 사지 않는다 (사게 하면 189년의 도시 함락이 셋 중 하나쯤 줄어든다)
  const buy = c.food < foodUpkeep(c) * 2 ? goldToHarvest(s, c) : 0;
  if (buy > 0) return { cmd: 'buyfood', target: String(buy) };
  if (!c.delegateFocus) return chooseCommand(s, o, c);
  const hungry = c.food < (c.troops / RULES.troopsPerFood) * 8;
  if (hungry || nextRandom(s) >= DELEGATE_FOCUS) return chooseCommand(s, o, c);
  return focusCommand(s, o, c) ?? chooseCommand(s, o, c);
}

/** 공격 전력 추정 */
function attackPower(from: City, officers: Officer[]): number {
  if (!officers.length) return 0;
  const troops = Math.floor(from.troops * (1 - RULES.aiKeepTroops));
  const lead = officers.reduce((a, o) => a + o.stats.leadership, 0) / officers.length;
  return troops * (0.8 + lead / 250) * (0.6 + from.training / 250);
}

function defensePower(s: GameState, to: City): number {
  const guards = s.officers.filter((o) => o.cityId === to.id && o.forceId && o.forceId === to.forceId && !o.captiveOf && !o.travel);
  const lead = guards.length ? guards.reduce((a, o) => a + o.stats.leadership, 0) / guards.length : 45;
  return Math.max(500, to.troops) * (1 + to.defense / 800) * (0.8 + lead / 250) * (0.6 + to.training / 250) * (guards.length ? 1 : 0.8);
}

/** 공격 쪽이 수비 쪽보다 얼마나 센가 (1이면 비슷). AI의 출진 판단과 책사의 조언이 같이 쓴다 */
export function attackRatio(s: GameState, from: City, to: City, officers: Officer[]): number {
  if (!officers.length) return 0;
  // 성이 높을수록 지키기 쉽다. 병기가 있으면 그 이점이 크게 줄고, 강화한 병종은 더 세다
  const e = enginesOf(from);
  // 실제 공성 승률이 높아서(9할 넘음) 성벽 부담은 절반만 따진다
  const wall = 1 + (wallStrength(to) - 1) * (e.ram + e.catapult > 0 ? 0.25 : 0.5);
  const tierMul = officers.reduce((a, o) => a + TIER_WORTH[tiersOf(from)[suggestType(o)] - 1], 0) / officers.length;
  return (attackPower(from, officers) * tierMul) / (defensePower(s, to) * wall);
}

/** 알아서 출진할 때의 부대: 병력 8할을 통솔 비율로 나누고, 있으면 병기를 가져간다. AI 세력과 공격 지시가 같이 쓴다 */
export function marchPicks(from: City, to: City, officers: Officer[]): ExpeditionPick[] {
  const total = Math.floor(from.troops * (1 - RULES.aiKeepTroops));
  const sum = officers.reduce((a, o) => a + o.stats.leadership, 0);
  const picks: ExpeditionPick[] = officers
    .map((o) => ({ officerId: o.id, type: suggestType(o), troops: Math.floor((total * o.stats.leadership) / sum / 100) * 100 }))
    .filter((p) => p.troops >= MIN_UNIT_TROOPS);
  // 병기를 가져간다: 막내 장수가 충차를, 석성 이상이면 그다음이 발석차를 맡는다 (병사는 최소만)
  const e = enginesOf(from);
  const slots = [...picks].sort((a, b) => a.troops - b.troops);
  if (picks.length >= 2 && e.ram > 0) Object.assign(slots[0], { type: 'ram', troops: MIN_UNIT_TROOPS });
  if (picks.length >= 3 && e.catapult > 0 && wallLevel(to) >= 2) Object.assign(slots[1], { type: 'catapult', troops: MIN_UNIT_TROOPS });
  return picks;
}

/** AI끼리의 전투는 양쪽 모두 AI로 끝까지 돌린다 */
export function autoBattle(state: GameState): GameState {
  let b = state.battle!;
  const r = { seed: state.seed };
  for (let i = 0; i < b.maxDays + 2 && !b.result; i++) {
    b = runAI(b, r, 'attack');
    if (!b.result) b = endBattleTurn(b, r, 'attack');
  }
  const s = { ...state, battle: { ...b, lastDuel: null }, seed: r.seed };
  return resolveBattle(s);
}

/** AI 세력들의 한 달 행동: 내정, 포상, 장수 배치, 공격 */
export function runAiForces(state: GameState): GameState {
  let s = structuredClone(state);
  const keepLog = s.log;
  const news: string[] = [];
  const diff = DIFFICULTY[s.difficulty ?? 'normal'];
  s.offers = []; // 지난달 제안 중 답하지 않은 것은 사라진다
  launchStrike(s); // 반대 연합의 총공격 (예고하지 않는다)
  const graced = s.monthsPlayed < diff.graceMonths;

  for (const f of s.forces.filter((x) => !x.isPlayer)) {
    const cities = s.cities.filter((c) => c.forceId === f.id);
    if (!cities.length) continue;

    // 1) 공격 (한 달에 한 번까지)
    const rested = (s.aiNextAttack?.[f.id] ?? 0) <= s.monthsPlayed;
    const rival = warRival(s, f.id); // 관도대전 중이면 맞수를 먼저 노린다
    const mood = warlike(s, f.id); // 플레이어가 커질수록 맞닿은 세력이 거세진다
    const strike = strikeTarget(s, f.id); // 연합군 총공격 달이면 쉬지 않고 플레이어를 친다
    if (strike || (rested && nextRandom(s) < mood.aggression * (rival ? WAR_RULES.aggression : 1))) {
      let best: { from: City; to: City; ratio: number; officers: Officer[] } | null = null;
      for (const from of cities) {
        const mine = s.officers
          .filter((o) => o.cityId === from.id && o.forceId === f.id && !o.captiveOf && !s.acted.includes(o.id))
          .sort((a, b) => b.stats.leadership - a.stats.leadership);
        // 도시에 장수 한 명은 남긴다
        const go = mine.slice(0, Math.min(BATTLE.maxUnits, Math.max(1, mine.length - 1)));
        if (!go.length || (mine.length === 1 && isRuler(s, mine[0].id) && cities.length === 1 && nextRandom(s) < 0.5)) continue;
        for (const n of from.neighbors) {
          const to = cityById(s, n);
          if (to.forceId === f.id || !atWar(s, f.id, to.forceId)) continue;
          const vsPlayer = !!forceOf(s, to.forceId)?.isPlayer;
          if (vsPlayer ? graced : strike) continue;
          const ratio = attackRatio(s, from, to, go);
          const need = (vsPlayer ? vsPlayerNeed(s) : RULES.aiAttackRatio) * (!rival ? 1 : to.forceId === rival ? WAR_RULES.rivalNeed : WAR_RULES.otherNeed) * coalitionNeed(s, f.id, to);
          if (ratio >= need && (!best || ratio / need > best.ratio)) best = { from, to, ratio: ratio / need, officers: go };
        }
      }
      if (best) {
        const picks = marchPicks(best.from, best.to, best.officers);
        if (picks.length && canExpedition(s, best.from.id, best.to.id, picks) === null) {
          s.aiNextAttack = { ...s.aiNextAttack, [f.id]: s.monthsPlayed + 1 + mood.rest };
          const target = forceOf(s, best.to.forceId);
          if (target?.isPlayer) {
            // 플레이어 도시: 다음 달 초에 직접 방어 전투를 한다
            s.pendingAttacks = [...s.pendingAttacks, { fromCityId: best.from.id, toCityId: best.to.id, picks }];
            for (const p of picks) s.acted.push(p.officerId);
          } else {
            // 이 전투에서 새로 생긴 기록만 뉴스로 고른다
            s = autoBattle(startExpedition({ ...s, log: [] }, best.from.id, best.to.id, picks));
            news.push(...s.log.filter((l) => /점령|멸망|실패/.test(l)));
          }
        }
      }
    }

    // 외교: 휴전·동맹, 플레이어에게 제안, 이간
    news.push(...aiDiplomacy(s, f.id));

    // 2) 충성이 낮은 장수에게 포상
    for (const o of s.officers.filter((x) => x.forceId === f.id && !x.captiveOf && !isRuler(s, x.id) && x.loyalty < RULES.aiRewardBelow)) {
      const c = cityById(s, o.cityId);
      if (c.forceId === f.id && c.gold > 600) s = runCommand(s, o.id, 'reward', o.id).state;
    }

    // 3) 접경이 아닌 도시에 장수가 셋 이상이면 하나를 접경으로 보낸다
    for (const c of s.cities.filter((x) => x.forceId === f.id && !isBorder(s, x))) {
      const here = s.officers.filter((o) => o.cityId === c.id && o.forceId === f.id && !o.captiveOf && !s.acted.includes(o.id) && !isRuler(s, o.id));
      const dest = c.neighbors.map((n) => cityById(s, n)).find((x) => x.forceId === f.id && isBorder(s, x));
      if (here.length >= 3 && dest) s = runCommand(s, here[here.length - 1].id, 'move', dest.id).state;
    }

    // 4) 남은 장수는 내정
    for (const o of s.officers.filter((x) => x.forceId === f.id && !x.captiveOf && !s.acted.includes(x.id))) {
      const c = cityById(s, o.cityId);
      if (c.forceId !== f.id) continue;
      const pick = chooseCommand(s, o, c);
      if (pick) s = runCommand(s, o.id, pick.cmd, pick.target).state;
    }
  }

  s.log = [...news, ...keepLog].slice(0, 80);
  return s;
}

/**
 * 플레이어가 맡긴(위임) 도시: 아직 명령하지 않은 장수에게 AI가 내정 명령을 내린다.
 * 태수가 없으면 먼저 세운다. 출진·이동·외교는 하지 않는다. 충성이 낮은 장수는 금이 있으면 포상한다.
 */
export function runDelegated(state: GameState): GameState {
  let s = state;
  const me = s.forces.find((f) => f.isPlayer);
  if (!me) return s;
  const cities = s.cities.filter((c) => c.delegated && c.forceId === me.id);
  if (!cities.length) return s;
  s = structuredClone(s);
  let done = 0;
  for (const c0 of cities) {
    // 태수가 없으면 가장 어울리는 장수를 세운다
    const c = cityById(s, c0.id), best = governorPool(s, c)[0];
    if (best && !governorOf(s, c)) s = runCommand(s, best.id, 'appoint').state;
    const here = () => s.officers.filter((o) => o.cityId === c0.id && o.forceId === me.id && !o.captiveOf && !s.acted.includes(o.id));
    for (const o of here()) {
      if (isRuler(s, o.id)) continue;
      if (o.loyalty < 70 && cityById(s, c0.id).gold > 600 && canCommand(s, o.id, 'reward', o.id) === null) { s = runCommand(s, o.id, 'reward', o.id).state; done++; }
    }
    for (const o of here()) {
      const pick = chooseDelegated(s, o, cityById(s, c0.id));
      if (pick) { s = runCommand(s, o.id, pick.cmd, pick.target).state; done++; }
    }
  }
  if (done) s.log = [`맡긴 도시 ${cities.length}곳에서 명령 ${done}개를 내렸다`, ...s.log].slice(0, 80);
  return s;
}

/** 대기 중인 AI 공격이 있으면 첫 번째를 방어 전투로 시작한다 (조건이 바뀌었으면 건너뛴다) */
export function startNextPending(state: GameState): GameState {
  let s = state;
  while (!s.battle && s.pendingAttacks.length) {
    const [p, ...rest] = s.pendingAttacks;
    s = { ...s, pendingAttacks: rest };
    const from = cityById(s, p.fromCityId);
    const to = cityById(s, p.toCityId);
    if (!from.forceId || from.forceId === to.forceId || !atWar(s, from.forceId, to.forceId)) continue;
    // 병력이 줄었으면 비율대로 줄인다
    const want = p.picks.reduce((a, x) => a + x.troops, 0);
    const scale = Math.min(1, (from.troops * (1 - RULES.aiKeepTroops)) / want);
    const picks = p.picks
      .filter((x) => s.officers.some((o) => o.id === x.officerId && o.cityId === from.id && o.forceId === from.forceId && !o.captiveOf))
      .map((x) => ({ ...x, troops: Math.floor((x.troops * scale) / 100) * 100 }))
      .filter((x) => x.troops >= MIN_UNIT_TROOPS);
    const s2 = { ...s, acted: s.acted.filter((id) => !picks.some((x) => x.officerId === id)) };
    if (!picks.length || canExpedition(s2, from.id, to.id, picks) !== null) continue;
    const atk = forceOf(s, from.forceId)!;
    s = startExpedition(s2, from.id, to.id, picks);
    s.log = [`${j(atk.name, '이가')} ${j(to.name, '을를')} 공격해 왔다! 성을 지켜라`, ...s.log].slice(0, 80);
    // 야전이냐 농성이냐를 고르기 전에는 움직이지 않는다 (answerField)
    if (!s.battle!.askField) s = firstStrike(s);
  }
  return s;
}
