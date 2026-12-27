// 성 안에서 보는 책사의 조언: 이 도시에서 이번 달에 할 일을 고르고, 저마다 맡길 장수까지 짝지어 준다 (상태는 바꾸지 않는다)
import type { City, Officer } from '../data/types';
import { ADVICE, foodLasts, serving, threatTo } from './advice';
import { isBorder } from './ai';
import { cityCaps, promotion } from './cityLevel';
import { COMMANDS, KEY_STAT, canCommand, costOf, recruitChance, recruitTargets, type CommandId } from './commands';
import { pactChance, pactTargets } from './diplomacy';
import { governorOf, governorPerk, governorPool } from './governor';
import { j } from './josa';
import { foodFor, goldToHarvest } from './market';
import { DIFFICULTY, RULES } from './rules';
import { ARMS, TIER_COST, TIER_NAMES, WALL_LEVELS, fortDamage, tiersOf, wallLevel } from './siege';
import { cityById, foodUpkeep, forceOf, isRuler, playerForce, type GameState } from './state';
import { cargoText, incoming, type Cargo } from './transport';
import { reachable, travelMonths, travelText } from './travel';

export interface CityTask {
  cmd: CommandId;
  officerId: string; // 맡길 장수 (포상이면 받을 장수)
  target?: string; // 병량 사기면 쓸 금
  cargo?: Cargo; // 수송이면 보낼 양
  urgent?: boolean;
  title: string;
  why: string;
}

interface Want {
  cmd: CommandId;
  target?: string;
  cargo?: Cargo;
  urgent?: boolean;
  why: string;
  what?: string; // 제목에 쓸 일 이름 (없으면 명령 이름)
  fit?: (o: Officer) => number; // 장수를 고르는 기준 (없으면 명령에 맞는 능력치)
  note?: (o: Officer) => string; // 그 장수를 고른 까닭
}

const MIN_CHANCE = 0.15; // 성공할 확률이 이보다 낮은 등용·휴전은 권하지 않는다
const FAIR_STAT = 50; // 급하지 않은 일은 맞는 능력치가 이만큼 되는 장수에게 먼저 맡긴다
const DRAFT_ROOM = 3000; // 이만큼 더 모아도 수확까지 병량이 버틸 때만 징병을 권한다
const FAIR_TRAINING = 80;
const SPARE_MONTHS = 3; // 다른 도시를 도울 때 수확까지 먹을 병량에 이만큼을 더 남긴다
const AID_MIN = { food: 500, troops: 2000 }; // 이보다 적으면 보내라고 하지 않는다

const floor100 = (n: number) => Math.floor(n / 100) * 100;
const pct = (p: number) => `${Math.round(p * 100)}%`;

/** 누가 맡아도 결과가 같은 일은 개발에 덜 아까운 장수에게 */
const spareFit = (o: Officer) => 1 - o.stats.politics / 200;

/** 이 도시에서 도와줄 만한 우리 도시: 병량이 모자란 곳에는 남는 병량을, 위협받는 접경에는 뒤쪽의 병력을 보낸다 */
function aid(s: GameState, c: City): Want[] {
  const out: Want[] = [];
  const toHarvest = (RULES.harvestMonth - s.month + 12) % 12;
  const spareFood = floor100(c.food - foodUpkeep(c) * (toHarvest + SPARE_MONTHS));
  const spareTroops = isBorder(s, c) ? 0 : floor100(c.troops / 2);
  const push = (to: City, cargo: Cargo, months: number, why: string) => out.push({
    cmd: 'transport', target: to.id, cargo, urgent: true, what: `${to.name}에 ${cargo.food ? '병량' : '병력'} 보내기`, why, fit: spareFit, note: () => `${cargoText(cargo)}, ${travelText(months)}`,
  });
  for (const { city: to, steps } of reachable(s, c)) {
    if (incoming(s, to).length) continue; // 이미 가고 있으면 기다린다
    const months = travelMonths(steps);
    const left = foodLasts(s, to);
    if (left !== null && left < 3 && months <= left && spareFood >= AID_MIN.food) {
      const need = Math.ceil((foodUpkeep(to) * toHarvest - to.food) / 100) * 100;
      push(to, { gold: 0, food: Math.min(spareFood, need), troops: 0 }, months, `${to.name}의 병량이 ${left < 1 ? '곧 떨어져요' : `${left}달치뿐이에요`}. 여기는 넉넉해요.`);
    } else if (left === null && spareTroops >= AID_MIN.troops && (threatTo(s, to)?.danger ?? 0) >= 1 && foodLasts(s, { ...to, troops: to.troops + spareTroops }) === null)
      push(to, { gold: 0, food: 0, troops: spareTroops }, months, `${j(to.name, '이가')} 위험해요. 여기는 적과 맞닿지 않아 병력을 나눠 줄 수 있어요.`);
  }
  return out.slice(0, 1);
}

/** 이 도시에서 할 만한 일을 급한 순서로 */
function wants(s: GameState, c: City): Want[] {
  const me = playerForce(s).id;
  const out: Want[] = [];
  const caps = cityCaps(c);
  const left = foodLasts(s, c);

  // 수확 전에 병량이 떨어지면 병사가 달아나니 무엇보다 먼저 산다 (포상할 금은 남긴다)
  if (left !== null && left < 3 && !incoming(s, c).some((x) => x.food > 0)) {
    const gold = goldToHarvest(s, c, c.gold - RULES.rewardCost);
    if (gold > 0 && foodFor(gold) >= foodUpkeep(c)) out.push({ cmd: 'buyfood', target: String(gold), urgent: true, why: `병량이 ${left < 1 ? '이번 달에 떨어져요' : `${left}달치뿐이에요`}. 시장에서 바로 살 수 있어요.`, fit: spareFit, note: () => `금 ${gold.toLocaleString()}으로 병량 ${foodFor(gold).toLocaleString()}` });
  }

  // 쳐들어올 만한 적. 아직 공격받지 않는 기간이면 급하지 않으니 뒤로 미룬다
  const threat = threatTo(s, c);
  const grace = DIFFICULTY[s.difficulty].graceMonths - s.monthsPlayed;
  const defend: Want[] = [];
  if (threat) {
    const foe = forceOf(s, threat.from.forceId)!;
    const urgent = threat.danger >= 1 && grace <= ADVICE.graceNotice;
    const facing = `${threat.from.name}의 ${foe.name} 병력은 ${threat.from.troops.toLocaleString()}, 우리는 ${c.troops.toLocaleString()}이에요.${grace > 0 ? ` 앞으로 ${grace}달은 쳐들어오지 않으니 미리 준비해요.` : ''}`;
    if (foodLasts(s, { ...c, troops: c.troops + DRAFT_ROOM }) === null) defend.push({ cmd: 'draft', urgent, why: facing });
    if (c.troops > 0 && c.training < FAIR_TRAINING) defend.push({ cmd: 'train', urgent, why: `${foe.name}에 맞서려면 훈련이 더 필요해요. 지금 훈련도는 ${c.training}이에요.` });
    if (urgent && pactTargets(s, me, 'truce').some((f) => f.id === foe.id)) {
      const fit = (o: Officer) => pactChance(s, o, foe.id, 'truce');
      defend.push({ cmd: 'truce', target: foe.id, urgent, what: `${foe.name}과의 휴전`, why: '싸우지 않고 시간을 벌 수 있어요.', fit, note: (o) => `성공 확률 ${pct(fit(o))}` });
    }
    if (urgent) out.push(...defend);
  }

  // 병량
  if (left !== null) {
    out.push({ cmd: 'farm', urgent: left < 3, why: `병량이 ${left < 1 ? '이번 달에 떨어져요' : `${left}달치뿐이에요`}. ${RULES.harvestMonth}월 수확을 늘려 두세요.` });
    if (left < 3) out.push({ cmd: 'search', urgent: true, why: '탐색하다 보면 병량을 구할 때도 있어요.' });
  }

  if (DIFFICULTY[s.difficulty].graceMonths - s.monthsPlayed <= ADVICE.graceNotice || s.cities.some((x) => x.forceId === me && foodLasts(s, x) !== null)) out.push(...aid(s, c));

  // 인재
  for (const t of recruitTargets(s, c).slice(0, ADVICE.perKind)) {
    const fit = (o: Officer) => recruitChance(s, o, t);
    const far = t.cityId !== c.id;
    out.push({ cmd: 'recruit', target: t.id, what: `${t.name} 등용`, why: `${far ? `이웃 ${cityById(s, t.cityId).name}에` : '이 도시에'} 주인 없는 장수 ${j(t.name, '이가')} 있어요.`, fit, note: (o) => `성공 확률 ${pct(fit(o))}` });
  }

  const p = promotion(c);
  if (p?.ready) out.push({ cmd: 'promote', what: `${p.info.name} 승격`, why: `조건을 다 채웠어요. 금 ${j(p.info.cost.toLocaleString(), '이가')} 들고, 개발 상한과 수입이 올라요.` });
  if (fortDamage(c) >= ADVICE.brokenFort) out.push({ cmd: 'wall', why: `성문과 성벽이 ${pct(fortDamage(c))} 부서져 있어요.` });
  if (isBorder(s, c) && c.troops > 0 && c.training < ADVICE.lowTraining) out.push({ cmd: 'train', why: `다른 세력이나 빈 땅과 맞닿은 도시인데 훈련도가 ${c.training}이에요. 금은 들지 않아요.` });
  if (!out.some((w) => w.cmd === 'draft')) out.push(...defend);

  // 금이 넉넉하면 군비 (승격할 금을 먼저 모은다)
  if (c.gold >= ADVICE.spareGold && !p?.ready) {
    const tiers = tiersOf(c);
    const arm = [...ARMS].sort((a, b) => tiers[a] - tiers[b])[0];
    if (tiers[arm] < 3) out.push({ cmd: 'upgrade', target: arm, what: `${TIER_NAMES[arm][tiers[arm] - 1]} 강화`, why: `금이 넉넉해요. 금 ${TIER_COST[tiers[arm]].toLocaleString()}으로 ${j(TIER_NAMES[arm][tiers[arm]], '이가')} 돼요.` });
    if (wallLevel(c) < 3) out.push({ cmd: 'fortify', why: `금이 넉넉해요. ${j(WALL_LEVELS[wallLevel(c)].name, '으로')} 고쳐 쌓으면 훨씬 단단해져요.` });
  }

  // 개발: 상한에서 먼 쪽부터. 승격 조건이 남았으면 그것을 목표로 알려 준다
  const dev = ([['farm', '농업', c.agriculture, caps.agriculture, `${RULES.harvestMonth}월에 병량을 더 거둬요`], ['trade', '상업', c.commerce, caps.commerce, '매달 금이 더 들어와요']] as const).map(([cmd, label, now, cap, gain]) => {
    const need = p?.needs.find((n) => n.label === label && !n.ok);
    return { cmd, rate: now / cap, why: `${label} ${now}/${cap}. 올리면 ${gain}.${need ? ` ${label} ${j(String(need.need), '은는')} ${p!.info.name} 승격 조건이기도 해요.` : ''}` };
  });
  out.push(...dev.sort((a, b) => a.rate - b.rate).map(({ cmd, why }) => ({ cmd, why })));
  out.push({ cmd: 'search', why: '숨은 인재나 보물, 금을 찾을 수도 있어요.' });
  if (c.troops > 0 && c.training < FAIR_TRAINING) out.push({ cmd: 'train', why: `훈련도 ${j(String(c.training), '을를')} 더 올려 두면 싸울 때 든든해요. 금은 들지 않아요.` });
  return out;
}

/** 이 도시에서 이번 달에 할 일. 장수 한 명에게 하나씩, 도시의 금 안에서 짝짓는다 */
export function cityAdvice(s: GameState, c: City): CityTask[] {
  if (s.battle || s.outcome || s.solo) return [];
  const here = serving(s, c);
  let gold = c.gold;
  const out: CityTask[] = [];

  // 포상은 명령 횟수를 쓰지 않으니 따로 먼저
  const shaky = here.filter((o) => !isRuler(s, o.id) && o.loyalty < ADVICE.shakyLoyalty).sort((a, b) => a.loyalty - b.loyalty)[0];
  if (shaky && gold >= RULES.rewardCost) {
    gold -= RULES.rewardCost;
    const urgent = shaky.loyalty < RULES.leaveLoyalty;
    out.push({ cmd: 'reward', officerId: shaky.id, urgent, title: `${shaky.name}에게 포상하세요`, why: `충성이 ${shaky.loyalty}밖에 안 돼서 ${urgent ? '떠날 수 있어요' : '흔들리고 있어요'}. 포상은 명령 횟수를 쓰지 않아요.` });
  }

  // 태수 임명도 명령 횟수를 쓰지 않는다 (맡긴 도시는 알아서 세운다)
  const lead = governorPool(s, c)[0];
  if (lead && !c.delegated && !governorOf(s, c)) out.push({ cmd: 'appoint', officerId: lead.id, title: `${j(lead.name, '을를')} 태수로 세우세요`, why: `달마다 ${j(governorPerk(lead), '이가')} 저절로 붙어요. 임명은 명령 횟수를 쓰지 않아요.` });

  let free = here.filter((o) => !s.acted.includes(o.id));
  const list = wants(s, c);
  // 먼저 잘 맞는 장수끼리 짝짓고, 남은 장수에게는 서툴러도 남은 일을 맡긴다
  for (const [w, strict] of [...list.map((w) => [w, true] as const), ...list.map((w) => [w, false] as const)]) {
    if (!free.length) break;
    if (out.some((t) => t.cmd === w.cmd && t.target === w.target)) continue;
    const cost = costOf(c, w.cmd, w.target);
    if (cost > gold) continue;
    const fit = w.fit ?? KEY_STAT[w.cmd] ?? (() => 0);
    const who = free.filter((o) => canCommand(s, o.id, w.cmd, w.target) === null).sort((a, b) => fit(b) - fit(a))[0];
    if (!who || (w.fit && fit(who) < MIN_CHANCE) || (strict && !w.fit && !w.urgent && fit(who) < FAIR_STAT)) continue;
    const info = COMMANDS.find((x) => x.id === w.cmd)!;
    gold -= cost;
    free = free.filter((o) => o !== who);
    out.push({
      cmd: w.cmd, officerId: who.id, target: w.target, cargo: w.cargo, urgent: w.urgent,
      title: `${who.name}에게 ${j(w.what ?? info.label, '을를')} 맡기세요`,
      why: `${w.why} (${w.note ? w.note(who) : `${info.stat} ${Math.round(fit(who))}`})`,
    });
  }
  return out.sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent));
}
