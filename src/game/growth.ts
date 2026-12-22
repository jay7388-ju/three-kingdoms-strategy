import type { Officer, Stats } from '../data/types';
import { j } from './josa';

export type StatKey = keyof Stats;
export const STAT_NAME: Record<StatKey, string> = { leadership: '통솔', war: '무력', intelligence: '지력', politics: '정치', charisma: '매력' };

/** 특기. 효과는 10~30%로 작게: 있으면 좋지만 판을 깨지는 않는다 */
export type SkillId =
  | 'charge' | 'ironwall' | 'archery' | 'strategist' | 'fireMaster' | 'inspire' | 'duelist' | 'insight'
  | 'fame' | 'farming' | 'commerce' | 'builder' | 'drill' | 'virtue' | 'eloquence' | 'siege' | 'defender';

export const SKILLS: Record<SkillId, { name: string; desc: string; kind: 'battle' | 'domestic' }> = {
  charge: { name: '돌격', desc: '기병으로 공격할 때 피해 +15%', kind: 'battle' },
  ironwall: { name: '철벽', desc: '받는 피해 −10%', kind: 'battle' },
  archery: { name: '궁술', desc: '궁병으로 공격할 때 피해 +15%', kind: 'battle' },
  strategist: { name: '신산', desc: '계략 성공률 +15%', kind: 'battle' },
  fireMaster: { name: '화공', desc: '화계 피해 +30%', kind: 'battle' },
  inspire: { name: '고무', desc: '고무로 올리는 사기 +50%', kind: 'battle' },
  duelist: { name: '일기', desc: '일기토 명중 +8%', kind: 'battle' },
  insight: { name: '간파', desc: '이 부대를 노린 계략 성공률 −15%', kind: 'battle' },
  siege: { name: '공성', desc: '성문·성벽에 주는 피해 +30%', kind: 'battle' },
  defender: { name: '수성', desc: '성 안에서 받는 피해 −15%', kind: 'battle' },
  fame: { name: '명성', desc: '징병으로 모으는 병사 +25%', kind: 'domestic' },
  farming: { name: '농정', desc: '농업 개발 +30%', kind: 'domestic' },
  commerce: { name: '상재', desc: '상업 개발 +30%', kind: 'domestic' },
  builder: { name: '축성', desc: '성벽 보수 +30%', kind: 'domestic' },
  drill: { name: '조련', desc: '훈련으로 올리는 훈련도 +3', kind: 'domestic' },
  virtue: { name: '인덕', desc: '등용·포로 설득 성공률 +10%', kind: 'domestic' },
  eloquence: { name: '변설', desc: '동맹·휴전 성공률 +10%', kind: 'domestic' },
};

export const GROWTH = {
  maxLevel: 20,
  statCap: 100,
  expToNext: (level: number) => 60 + level * 40, // 레벨 1→2: 100, 10→11: 460
  skillLevels: [4, 8, 12, 16], // 이 레벨에 오르면 특기 하나를 새로 얻을 수 있다
  maxSkills: 4,
  domesticExp: 8, // 내정 명령 한 번
  battleJoinExp: 15, // 전투에 나가면
  battleWinExp: 25, // 이긴 쪽
};

export const hasSkill = (o: { skills?: string[] } | null | undefined, id: SkillId) => !!o?.skills?.includes(id);

/** 능력치에 어울리는 특기 후보 (앞쪽이 더 어울린다) */
function fittingSkills(st: Stats): SkillId[] {
  const c: [SkillId, number][] = [
    ['charge', st.war + st.leadership / 2 - 120],
    ['ironwall', st.leadership - 80],
    ['siege', st.leadership / 2 + st.intelligence / 2 - 82],
    ['defender', st.leadership / 2 + st.politics / 2 - 80],
    ['archery', st.leadership / 2 + st.intelligence / 2 - 72],
    ['strategist', st.intelligence - 82],
    ['fireMaster', st.intelligence - 86],
    ['inspire', st.charisma / 2 + st.intelligence / 2 - 78],
    ['duelist', st.war - 88],
    ['insight', st.intelligence - 78],
    ['fame', st.charisma - 84],
    ['farming', st.politics - 78],
    ['commerce', st.politics / 2 + st.intelligence / 2 - 78],
    ['builder', st.politics / 2 + st.leadership / 2 - 75],
    ['drill', st.leadership - 82],
    ['virtue', st.charisma - 86],
    ['eloquence', st.politics / 2 + st.charisma / 2 - 82],
  ];
  return c.filter(([, v]) => v >= 0).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** 시나리오 시작 때 특기가 비어 있는 장수에게 능력치에 맞는 특기를 1~3개 준다 */
export function initialSkills(o: Officer): SkillId[] {
  const total = Object.values(o.stats).reduce((a, b) => a + b, 0);
  const n = total >= 400 ? 3 : total >= 320 ? 2 : 1;
  const fit = fittingSkills(o.stats);
  return (fit.length ? fit : (['drill'] as SkillId[])).slice(0, n);
}

/**
 * 경험치를 준다. growth는 이번 경험으로 단련된 능력치 (레벨이 오르면 가장 많이 단련된 능력치가 오른다).
 * 레벨이 오르면 바뀐 내용을 문장으로 돌려준다.
 */
export function gainExp(o: Officer, amount: number, growth: Partial<Record<StatKey, number>>): string[] {
  const out: string[] = [];
  if (amount <= 0) return out;
  o.exp += Math.round(amount);
  o.growth = { ...(o.growth ?? {}) };
  for (const k of Object.keys(growth) as StatKey[]) o.growth[k] = (o.growth[k] ?? 0) + (growth[k] ?? 0);
  while (o.level < GROWTH.maxLevel && o.exp >= GROWTH.expToNext(o.level)) {
    o.exp -= GROWTH.expToNext(o.level);
    o.level += 1;
    // 가장 많이 단련된 능력치 두 개가 오른다 (첫째 +2, 둘째 +1). 단련이 없으면 가장 높은 능력치 +1
    const trained = (Object.keys(o.growth) as StatKey[]).filter((k) => (o.growth![k] ?? 0) > 0)
      .sort((a, b) => (o.growth![b] ?? 0) - (o.growth![a] ?? 0));
    const ups: [StatKey, number][] = trained.length
      ? [[trained[0], 2], ...(trained[1] ? [[trained[1], 1] as [StatKey, number]] : [])]
      : [[(Object.keys(o.stats) as StatKey[]).sort((a, b) => o.stats[b] - o.stats[a])[0], 1]];
    const parts: string[] = [];
    for (const [k, n] of ups) {
      const before = o.stats[k];
      o.stats[k] = Math.min(GROWTH.statCap + (o.itemBonus?.[k] ?? 0), before + n);
      if (o.stats[k] > before) parts.push(`${STAT_NAME[k]} +${o.stats[k] - before}`);
    }
    o.growth = {};
    let line = `${o.name} 레벨 ${o.level}!${parts.length ? ' ' + parts.join(', ') : ''}`;
    if (GROWTH.skillLevels.includes(o.level) && o.skills.length < GROWTH.maxSkills) {
      const next = fittingSkills(o.stats).find((id) => !o.skills.includes(id));
      if (next) {
        o.skills = [...o.skills, next];
        line += ` · 특기 ${j(SKILLS[next].name, '을를')} 익혔다`;
      }
    }
    out.push(line);
  }
  return out;
}

/** 다음 레벨까지 진행률 0~1 */
export const expProgress = (o: Officer) => (o.level >= GROWTH.maxLevel ? 1 : o.exp / GROWTH.expToNext(o.level));
