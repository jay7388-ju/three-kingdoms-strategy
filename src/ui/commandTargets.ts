import type { City, Officer } from '../data/types';
import { recruitChance, recruitTargets, stageLock, type CommandId } from '../game/commands';
import { pactChance, pactTargets, rumorChance, rumorTargets, sowChance, sowTargets } from '../game/diplomacy';
import { ARMS, ENGINES, ENGINE_INFO, TIER_COST, TIER_NAMES, TIER_PERK, enginesOf, tiersOf } from '../game/siege';
import { forceOf, playerForce, type GameState } from '../game/state';
import { reachable, travelMonths, travelText } from '../game/travel';

export const statLine = (o: Officer) =>
  `통${o.stats.leadership} 무${o.stats.war} 지${o.stats.intelligence} 정${o.stats.politics} 매${o.stats.charisma}`;

export interface Target { id: string; label: string; off?: boolean }

/** 대상을 골라야 하는 명령의 대상 목록 (도시 창과 성 안 화면이 같이 쓴다) */
export function commandTargets(state: GameState, city: City, selected: Officer | null, cmd: CommandId): Target[] {
  const me = playerForce(state);
  if (cmd === 'move' || cmd === 'transport')
    return reachable(state, city).map(({ city: c, steps }) => ({ id: c.id, label: `${c.name} · ${travelText(travelMonths(steps))}` }));
  if (!selected) return [];
  const pct = (p: number) => `${Math.round(p * 100)}%`;
  if (cmd === 'recruit')
    return recruitTargets(state, city).map((o) => {
      const far = o.cityId === city.id ? '' : `${state.cities.find((c) => c.id === o.cityId)!.name}, `;
      return { id: o.id, label: `${o.name} (${far}${statLine(o)}) · 성공 ${pct(recruitChance(state, selected, o))}` };
    });
  if (cmd === 'alliance' || cmd === 'truce' || cmd === 'marriage')
    return pactTargets(state, me.id, cmd).map((f) => ({ id: f.id, label: `${f.name} · 성공 ${pct(pactChance(state, selected, f.id, cmd))}` }));
  if (cmd === 'sow')
    return sowTargets(state, selected).map((o) => ({ id: o.id, label: `${o.name} (${forceOf(state, o.forceId)?.name}, 충성 ${o.loyalty}) · 성공 ${pct(sowChance(state, selected, o))}` }));
  if (cmd === 'forge')
    return ENGINES.map((e) => ({ id: e, label: `${ENGINE_INFO[e].name} · 금 ${ENGINE_INFO[e].cost} (보유 ${enginesOf(city)[e]}) — ${ENGINE_INFO[e].desc}`, off: city.gold < ENGINE_INFO[e].cost }));
  if (cmd === 'upgrade')
    return ARMS.filter((a) => tiersOf(city)[a] < 3).map((a) => {
      const t = tiersOf(city)[a];
      return { id: a, label: `${TIER_NAMES[a][t - 1]} → ${TIER_NAMES[a][t]} · 금 ${TIER_COST[t]} (${TIER_PERK[a][t]})`, off: city.gold < TIER_COST[t] || !!stageLock(city, t + 1) };
    });
  if (cmd === 'rumor')
    return rumorTargets(state, selected).map((c) => ({ id: c.id, label: `${c.name} (${forceOf(state, c.forceId)?.name}) · 성공 ${pct(rumorChance(state, selected, c))}` }));
  return [];
}

export const TARGET_PROMPT: Partial<Record<CommandId, string>> = {
  recruit: '누구를 등용할까요?', move: '어디로 옮길까요?', alliance: '어느 세력에 동맹을 청할까요?',
  truce: '어느 세력에 휴전을 청할까요?', marriage: '어느 세력과 혼인을 맺을까요?', sow: '누구를 이간할까요?', rumor: '어느 도시에 소문을 퍼뜨릴까요?',
  forge: '무엇을 만들까요?', upgrade: '어느 병종을 강화할까요?',
};
