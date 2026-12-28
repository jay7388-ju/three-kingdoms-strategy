// 관도 결전: 관도대전(story.ts)이 시작되고 두 달 뒤, 조조나 원소로 하면 직접 싸운다
import { createFieldBattle, DEPOT, guanduField } from '../battle/field';
import { SETPIECE } from '../battle/rules';
import type { BattleState } from '../battle/types';
import type { HistEvent } from './events';
import { WAR_RULES } from './greatWar';
import type { Difficulty } from './rules';
import { autoFight, capTroops, muster, settleSetpiece } from './setpiece';
import { toughen } from './soloScore';
import { cityById, forceOf, playerForce, type GameState } from './state';
import { front, wuchao } from './story';

export const GUANDU = {
  maxDays: 20,
  tipDay: 7,
  elite: 1.1, // 조조의 정예: 공격 배수
  guard: 2500, // 오소를 지키는 군사
  /** 원소군은 조조군의 몇 배까지 */
  ratio: { caocao: { easy: 0.8, normal: 0.88, hard: 0.93 }, yuanshao: { easy: 1.1, normal: 1.02, hard: 0.97 } } as Record<'caocao' | 'yuanshao', Record<Difficulty, number>>,
  /** 단판: 양쪽 군사가 꽉 찬 채로 만나므로 따로 맞춘다 */
  soloRatio: { caocao: { easy: 1.17, normal: 1.21, hard: 1.26 }, yuanshao: { easy: 1.31, normal: 1.25, hard: 1.21 } } as Record<'caocao' | 'yuanshao', Record<Difficulty, number>>,
};
type Rival = 'caocao' | 'yuanshao';

/** 접경과 그 이웃의 자기 도시 */
function camps(s: GameState, f: Rival): string[] {
  const fr = front(s, f).map((c) => c.id);
  return [...new Set(fr.flatMap((id) => [id, ...cityById(s, id).neighbors]))].filter((id) => cityById(s, id).forceId === f);
}

export function makeGuandu(s: GameState): BattleState | null {
  const yc = camps(s, 'yuanshao'), cc = camps(s, 'caocao');
  if (!yc.length || !cc.length) return null;
  let yuan = muster(s, { forceId: 'yuanshao', cities: yc, slots: SETPIECE.attackers, land: true, first: ['yanliang', 'wenchou'] }, 0.85);
  let cao = muster(s, { forceId: 'caocao', cities: cc, slots: SETPIECE.defenders, land: true, first: ['caocao'] });
  // 단판: 장수 명단에 없는 원소의 부장들도 한 부대씩 이끈다
  if (s.solo && yuan.length) for (const name of ['고람', '한맹']) yuan.push({ officerId: null, name, type: 'spear', troops: yuan[0].troops, leadership: 72, war: 74, intelligence: 45, training: 65, forceId: 'yuanshao' });
  if (yuan.length < 2 || cao.length < 2) return null;
  const me = playerForce(s).id as Rival;
  const total = (l: typeof cao) => l.reduce((a, p) => a + p.troops, 0);
  const ratio = (s.solo ? GUANDU.soloRatio : GUANDU.ratio)[me === 'yuanshao' ? 'yuanshao' : 'caocao'][s.difficulty ?? 'normal'];
  cao = capTroops(cao, total(yuan) / (ratio - 0.25));
  yuan = capTroops(yuan, total(cao) * ratio);
  return toughen(s, createFieldBattle({
    field: guanduField(), attackerForceId: 'yuanshao', defenderForceId: 'caocao', fromCityId: front(s, 'yuanshao')[0].id, cityId: front(s, 'caocao')[0].id,
    maxDays: GUANDU.maxDays, depotTip: GUANDU.tipDay, opening: '관도수를 사이에 두고 원소의 대군과 조조가 마주 섰다',
    setpiece: {
      id: 'guandu', title: '관도대전', attackerName: forceOf(s, 'yuanshao')!.name, defenderName: forceOf(s, 'caocao')!.name,
      help: `원소군은 ${GUANDU.maxDays}일 안에 조조의 본영을 빼앗으면 이겨요. 조조군은 버티다가, 허유가 군량의 자리를 알려 주면 왼쪽 아래 오소에 부대를 들여보내 불태울 수 있어요. 군량이 타면 원소군의 사기가 날마다 떨어져요. 아래쪽 산길이 오소로 가는 지름길이에요.`,
    },
    attackers: [...yuan, { officerId: null, name: '오소 수비대', type: 'spear', troops: GUANDU.guard, leadership: 55, war: 60, intelligence: 35, training: 50, forceId: 'yuanshao', hold: true, at: [DEPOT.x + 1, DEPOT.y] }],
    defenders: cao.map((p) => ({ ...p, atkMul: GUANDU.elite })),
  }));
}

export const GUANDU_BATTLE: HistEvent = {
  id: 'guandu-battle', scenario: '189-anti-dongzhuo', year: 193, month: 1,
  when: (s) => !!s.greatWar && !s.greatWar.fought && s.monthsPlayed >= s.greatWar.start + WAR_RULES.battleAfter
    && ['caocao', 'yuanshao'].includes(playerForce(s).id) && !!makeGuandu(s),
  run: (s) => ({
    eventId: 'guandu-battle', title: '관도의 결전', scene: { bg: 'camp', who: ['caocao', 'yuanshao'] },
    text: playerForce(s).id === 'caocao'
      ? '원소의 대군이 관도수 앞까지 밀려왔다. 군사는 저쪽이 훨씬 많다. 진영을 굳게 지키며 틈을 기다려야 한다.'
      : '관도수 너머에 조조의 진영이 보인다. 군사는 우리가 훨씬 많다. 다만 군량이 뒤쪽 오소에 모여 있어, 오래 끌면 위험하다.',
    options: ['직접 지휘한다', '장수들에게 맡긴다', '싸움을 미루고 대치한다'],
  }),
  choose: (s, option) => {
    if (option === 2) return { title: '이어지는 대치', text: '섣불리 나서지 않기로 했다. 두 군대는 관도수를 사이에 두고 서로를 노려본다.' };
    const b = s.greatWar ? makeGuandu(s) : null;
    if (!b) return { title: '흩어진 전장', text: '그사이 판세가 바뀌어 관도에서 맞붙을 일은 없어졌다.' };
    s.battle = b;
    if (option === 0) return null;
    autoFight(s);
    settleSetpiece(s);
    return { title: '관도에서 온 소식', text: `관도의 결전에서 ${s.greatWar?.battle === 'caocao' ? '조조' : '원소'}군이 이겼다.` };
  },
};

export function afterGuandu(s: GameState, b: BattleState) {
  if (!s.greatWar) return;
  const winner: Rival = b.result === 'attackerWin' ? 'yuanshao' : 'caocao';
  s.greatWar.fought = true;
  s.greatWar.battle = winner;
  const out = b.depot?.burnt && winner === 'caocao'
    ? { ...wuchao(s, true), eventId: 'guandu-fought' }
    : { eventId: 'guandu-fought', title: winner === 'caocao' ? '물러서는 대군' : '무너진 관도 진영', scene: { bg: 'camp' as const, who: [winner] },
      text: winner === 'caocao' ? '원소의 대군은 끝내 관도를 넘지 못했다.' : '조조의 본영이 무너졌다. 원소의 깃발이 관도수를 건넜다. 역사와는 다른 천하가 다가온다.' };
  out.text += ` (큰 싸움의 승부에서 도시 ${WAR_RULES.battleLead}곳을 빼앗은 것과 같다)`;
  s.eventQueue = [...(s.eventQueue ?? []), out];
}
