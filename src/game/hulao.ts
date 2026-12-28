// 호로관 전투: 반동탁연합(190년 1월) 다음 달, 관문을 막아선 여포와 싸운다
import { createFieldBattle, hulaoField, type FieldPlan } from '../battle/field';
import { SETPIECE } from '../battle/rules';
import type { BattleState } from '../battle/types';
import { forceAlive } from './diplomacy';
import type { HistEvent } from './events';
import type { Difficulty } from './rules';
import { autoFight, capTroops, muster, settleSetpiece } from './setpiece';
import { toughen } from './soloScore';
import { cityById, forceOf, isRuler, playerForce, type GameState } from './state';

export const HULAO = {
  maxDays: 24,
  gate: 180,
  wall: 1500,
  /** 연합군은 동탁군의 몇 배까지 */
  ratio: { coalition: { easy: 1.05, normal: 0.93, hard: 0.88 }, dongzhuo: { easy: 0.76, normal: 0.86, hard: 0.92 } } as Record<'coalition' | 'dongzhuo', Record<Difficulty, number>>,
  /** 이끄는 제후마다 장수들의 힘이 달라 비율을 조금 고친다 */
  lead: { liubei: 0.95, sunjian: 1.17 } as Record<string, number>,
  soloLead: { caocao: 0.92 } as Record<string, number>,
  soloDefend: { easy: 0.74, normal: 0.82, hard: 0.87 } as Record<Difficulty, number>, // 단판에서 동탁으로 지킬 때: 제후가 모두 멀쩡해 연합군이 더 강하다
};
const LEAGUE = ['liubei', 'caocao', 'sunjian', 'yuanshao', 'gongsunzan', 'yuanshu', 'taoqian'];
const officer = (s: GameState, id: string) => s.officers.find((o) => o.id === id);
const leagueOf = (s: GameState) => LEAGUE.filter((f) => forceAlive(s, f) && !(s.pacts ?? []).some((p) => (p.a === f && p.b === 'dongzhuo') || (p.b === f && p.a === 'dongzhuo')));

export function makeHulao(s: GameState): BattleState | null {
  const me = playerForce(s).id;
  const league = leagueOf(s);
  // 유비 삼형제가 있으면 앞장서고, 플레이어 세력이 그다음, 남은 자리는 다른 제후들이 하나씩
  const order = [...new Set([...(league.includes('liubei') ? ['liubei'] : []), ...(league.includes(me) ? [me] : []), ...league])];
  const attackers: FieldPlan[] = [];
  for (const f of order) {
    const slots = Math.min(SETPIECE.attackers - attackers.length, f === 'liubei' ? 3 : f === me ? 2 : 1);
    if (slots > 0) attackers.push(...muster(s, { forceId: f, cities: s.cities.filter((c) => c.forceId === f).map((c) => c.id), slots, land: true, first: ['liubei', 'guanyu', 'zhangfei'] }, 0.7));
  }
  const guards = muster(s, { forceId: 'dongzhuo', cities: ['luoyang', 'changan'], slots: SETPIECE.defenders, land: true, first: ['lubu'] }, 0.8);
  // 플레이어가 연합군인데 보낼 군사가 없으면 지휘할 부대가 없으므로 싸움이 열리지 않는다
  if (league.includes(me) && !attackers.some((p) => p.forceId === me)) return null;
  if (attackers.length < 3 || guards.length < 2 || guards[0].officerId !== 'lubu') return null;
  // 장안에서 온 부대가 앞장선 여포의 부대보다 크지 않게
  for (const g of guards) g.troops = Math.min(g.troops, guards[0].troops);
  const total = (l: FieldPlan[]) => l.reduce((a, p) => a + p.troops, 0);
  const ratio = (s.solo && me === 'dongzhuo' ? HULAO.soloDefend : HULAO.ratio[me === 'dongzhuo' ? 'dongzhuo' : 'coalition'])[s.difficulty ?? 'normal'] * (HULAO.lead[me] ?? 1) * ((s.solo && HULAO.soloLead[me]) || 1);
  // 먼 길을 온 제후들은 군사가 적다: 수비군도 관문의 좁은 자리에 맞춰 줄인다
  const defenders: FieldPlan[] = capTroops(guards, total(attackers) / (ratio - 0.1));
  const lead = league.includes(me) ? me : attackers[0].forceId!;
  return toughen(s, createFieldBattle({
    field: hulaoField(), attackerForceId: lead, defenderForceId: 'dongzhuo', fromCityId: attackers.find((p) => p.forceId === lead)!.homeCityId!, cityId: 'luoyang',
    maxDays: HULAO.maxDays, fort: { level: 2, gate: HULAO.gate, wall: HULAO.wall }, opening: '호로관 앞에 방천화극을 든 여포가 홀로 말을 세웠다',
    setpiece: {
      id: 'hulao', title: '호로관 전투', attackerName: '반동탁연합군', defenderName: forceOf(s, 'dongzhuo')!.name, champion: 'lubu',
      help: `연합군은 ${HULAO.maxDays}일 안에 관문을 부수고 본영을 빼앗거나 동탁군을 모두 무너뜨리면 이겨요. 여포는 병사 피해를 절반도 받지 않지만, 무너지면 동탁군의 사기가 꺾여요. 유비·관우·장비가 여포 2칸 안에 모이면 셋이 함께 일기토를 걸 수 있어요. 동탁군은 관문에서 버티면 이겨요.`,
    },
    attackers: capTroops(attackers, total(defenders) * ratio) as FieldPlan[],
    defenders: defenders.map((p) => (p.officerId === 'lubu' ? { ...p, roam: 7 } : p)),
  }));
}

export const HULAO_EVENT: HistEvent = {
  id: 'hulao', scenario: '189-anti-dongzhuo', year: 190, month: 2, until: 190,
  when: (s) => cityById(s, 'luoyang').forceId === 'dongzhuo' && isRuler(s, 'dongzhuo') && officer(s, 'lubu')?.forceId === 'dongzhuo' && !officer(s, 'lubu')?.captiveOf
    && (playerForce(s).id === 'dongzhuo' || leagueOf(s).includes(playerForce(s).id)) && !!makeHulao(s),
  run: (s) => {
    const dong = playerForce(s).id === 'dongzhuo';
    return {
      eventId: 'hulao', title: '호로관', scene: { bg: 'pass', who: dong ? ['dongzhuo', 'lubu'] : ['lubu', 'liubei', 'guanyu', 'zhangfei'], art: leagueOf(s).includes('liubei') ? 'hulao' : undefined },
      text: dong
        ? '연합군이 낙양의 동쪽 관문 호로관까지 밀려왔다. 여포가 나서며 말한다. “저들의 목을 베어 성문에 걸겠습니다.”'
        : '낙양으로 가는 길목 호로관을 여포가 막아섰다. 제후들의 장수가 차례로 쓰러지자 아무도 나서지 못한다. 이때 고리눈의 장수가 장팔사모를 들고 말을 달린다.',
      options: ['직접 지휘한다', '장수들에게 맡긴다', dong ? '관문을 닫고 버틴다' : '군사를 아낀다'],
    };
  },
  choose: (s, option) => {
    if (option === 2) return { title: '닫힌 관문', text: '두 군대는 호로관을 사이에 두고 노려보기만 했다. 큰 싸움은 벌어지지 않았다.' };
    const b = makeHulao(s);
    if (!b) return { title: '흩어진 군사', text: '호로관에 모일 군사가 모자랐다. 싸움은 벌어지지 않았다.' };
    s.battle = b;
    if (option === 0) return null;
    autoFight(s);
    settleSetpiece(s);
    return { title: '호로관에서 온 소식', text: `호로관 전투가 ${s.wars![s.wars!.length - 1].fieldWon ? '연합군' : '동탁군'}의 승리로 끝났다.` };
  },
};

export function afterHulao(s: GameState, b: BattleState) {
  const won = b.result === 'attackerWin';
  const me = playerForce(s).id;
  const mine = b.units.flatMap((u) => { const o = u.officerId ? officer(s, u.officerId) : undefined; return o && o.forceId === me && !o.captiveOf ? [o] : []; });
  const victory = won === (me !== 'dongzhuo');
  if (victory) {
    for (const o of mine) o.loyalty = Math.min(100, o.loyalty + 8);
    const home = s.cities.find((c) => c.id === officer(s, playerForce(s).rulerId)?.cityId);
    if (home) home.gold += 1500;
  }
  if (won) {
    const ly = cityById(s, 'luoyang');
    ly.troops = Math.floor(ly.troops * 0.75);
    ly.training = Math.max(0, ly.training - 15);
    ly.fortDamage = Math.max(ly.fortDamage ?? 0, 0.5);
  } else {
    // 진 연합은 서로를 탓하며 곧 흩어진다
    for (const p of s.pacts ?? []) if (p.kind === 'alliance' && !p.marriage && LEAGUE.includes(p.a) && LEAGUE.includes(p.b)) p.until = Math.min(p.until, s.monthsPlayed + 3);
  }
  s.eventQueue = [...(s.eventQueue ?? []), {
    eventId: 'hulao-after', title: won ? '열린 호로관' : '흩어지는 연합', scene: { bg: won ? 'camp' : 'pass', who: won ? ['liubei', 'guanyu', 'zhangfei'] : ['lubu'] },
    text: (won
      ? '호로관이 열리자 낙양이 술렁인다. 동탁이 성을 버리고 장안으로 달아날 채비를 한다는 소문이 돈다 (낙양 병력 −25%, 훈련 −15, 성벽 파손).'
      : '여포의 방천화극 앞에 연합군이 물러섰다. 제후들은 서로를 탓하기 시작했고, 동맹은 석 달을 넘기지 못할 것이다.')
      + (victory ? ' 이긴 장수들의 이름이 널리 퍼진다 (나선 장수 충성 +8, 금 +1,500).' : ''),
  }];
}
