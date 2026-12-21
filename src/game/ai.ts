import { endBattleTurn, runAI } from '../battle/battle';
import { BATTLE } from '../battle/rules';
import type { City, Officer } from '../data/types';
import { canCommand, runCommand, type CommandId } from './commands';
import { j } from './josa';
import { aiDiplomacy, atWar } from './diplomacy';
import { nextRandom } from './random';
import { DIFFICULTY, RULES } from './rules';
import { cityById, forceOf, isRuler, type GameState, type PendingAttack } from './state';
import { canExpedition, MIN_UNIT_TROOPS, resolveBattle, startExpedition, suggestType } from './war';

const isBorder = (s: GameState, c: City) => c.neighbors.some((n) => cityById(s, n).forceId !== c.forceId);

/** 한 장수에게 맡길 내정 명령을 고른다 */
function chooseCommand(s: GameState, o: Officer, c: City): { cmd: CommandId; target?: string } | null {
  const border = isBorder(s, c);
  const ok = (cmd: CommandId) => canCommand(s, o.id, cmd) === null;
  // 등용할 재야 장수가 보이면 먼저
  const free = s.officers.find((x) => x.cityId === c.id && !x.forceId && !x.hidden && !x.captiveOf);
  if (free && o.stats.charisma >= 60) return { cmd: 'recruit', target: free.id };
  // 병량이 1년을 못 버티면 농업
  if (c.food < (c.troops / RULES.troopsPerFood) * 8 && ok('farm')) return { cmd: 'farm' };
  // 접경이면 병력과 훈련
  const wantTroops = border ? 15000 + c.population / 20 : 6000;
  if (c.troops < wantTroops && ok('draft') && o.stats.charisma >= 50) return { cmd: 'draft' };
  if (c.training < (border ? 70 : 45) && ok('train') && o.stats.leadership >= 60) return { cmd: 'train' };
  if (border && c.defense < 600 && ok('wall') && nextRandom(s) < 0.3) return { cmd: 'wall' };
  if (nextRandom(s) < 0.08 && ok('search')) return { cmd: 'search' };
  // 그 밖에는 낮은 쪽을 개발
  const order: CommandId[] = c.agriculture <= c.commerce ? ['farm', 'trade'] : ['trade', 'farm'];
  for (const cmd of order) if (ok(cmd)) return { cmd };
  if (ok('train')) return { cmd: 'train' };
  return null;
}

/** 공격 전력 추정 */
function attackPower(from: City, officers: Officer[]): number {
  if (!officers.length) return 0;
  const troops = Math.floor(from.troops * (1 - RULES.aiKeepTroops));
  const lead = officers.reduce((a, o) => a + o.stats.leadership, 0) / officers.length;
  return troops * (0.8 + lead / 250) * (0.6 + from.training / 250);
}

function defensePower(s: GameState, to: City): number {
  const guards = s.officers.filter((o) => o.cityId === to.id && o.forceId && o.forceId === to.forceId && !o.captiveOf);
  const lead = guards.length ? guards.reduce((a, o) => a + o.stats.leadership, 0) / guards.length : 45;
  return Math.max(500, to.troops) * (1 + to.defense / 800) * (0.8 + lead / 250) * (0.6 + to.training / 250) * (guards.length ? 1 : 0.8);
}

/** AI끼리의 전투는 양쪽 모두 AI로 끝까지 돌린다 */
export function autoBattle(state: GameState): GameState {
  let b = state.battle!;
  const r = { seed: state.seed };
  for (let i = 0; i < BATTLE.maxDays + 2 && !b.result; i++) {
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
  const pending: PendingAttack[] = [];
  const diff = DIFFICULTY[s.difficulty ?? 'normal'];
  s.offers = []; // 지난달 제안 중 답하지 않은 것은 사라진다
  const graced = s.monthsPlayed < diff.graceMonths;

  for (const f of s.forces.filter((x) => !x.isPlayer)) {
    const cities = s.cities.filter((c) => c.forceId === f.id);
    if (!cities.length) continue;

    // 1) 공격 (한 달에 한 번까지)
    const rested = (s.aiNextAttack?.[f.id] ?? 0) <= s.monthsPlayed;
    if (rested && nextRandom(s) < diff.aggression) {
      let best: { from: City; to: City; ratio: number; officers: Officer[] } | null = null;
      for (const from of cities) {
        const mine = s.officers
          .filter((o) => o.cityId === from.id && o.forceId === f.id && !o.captiveOf && !s.acted.includes(o.id))
          .sort((a, b) => b.stats.leadership - a.stats.leadership);
        // 도시에 장수 한 명은 남긴다
        const go = mine.slice(0, Math.min(BATTLE.maxUnits, Math.max(1, mine.length - 1)));
        if (!go.length || (mine.length === 1 && isRuler(s, mine[0].id) && cities.length === 1 && nextRandom(s) < 0.5)) continue;
        const atk = attackPower(from, go);
        for (const n of from.neighbors) {
          const to = cityById(s, n);
          if (to.forceId === f.id || !atWar(s, f.id, to.forceId)) continue;
          const vsPlayer = !!forceOf(s, to.forceId)?.isPlayer;
          if (vsPlayer && graced) continue;
          const ratio = atk / defensePower(s, to);
          const need = vsPlayer ? diff.vsPlayerRatio : RULES.aiAttackRatio;
          if (ratio >= need && (!best || ratio / need > best.ratio)) best = { from, to, ratio: ratio / need, officers: go };
        }
      }
      if (best) {
        const total = Math.floor(best.from.troops * (1 - RULES.aiKeepTroops));
        const sum = best.officers.reduce((a, o) => a + o.stats.leadership, 0);
        const picks = best.officers
          .map((o) => ({ officerId: o.id, type: suggestType(o), troops: Math.floor((total * o.stats.leadership) / sum / 100) * 100 }))
          .filter((p) => p.troops >= MIN_UNIT_TROOPS);
        if (picks.length && canExpedition(s, best.from.id, best.to.id, picks) === null) {
          s.aiNextAttack = { ...s.aiNextAttack, [f.id]: s.monthsPlayed + 1 + diff.aiRest };
          const target = forceOf(s, best.to.forceId);
          if (target?.isPlayer) {
            // 플레이어 도시: 다음 달 초에 직접 방어 전투를 한다
            pending.push({ fromCityId: best.from.id, toCityId: best.to.id, picks });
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

  s.pendingAttacks = [...s.pendingAttacks, ...pending];
  s.log = [...news, ...keepLog].slice(0, 80);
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
    // 쳐들어온 쪽이 첫날 먼저 움직인다
    const r = { seed: s.seed };
    s = { ...s, battle: runAI(s.battle!, r, 'attack'), seed: r.seed };
  }
  return s;
}
