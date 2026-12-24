// 9단계 2차: 장수 등급·병종 적성·필살기·가상 장수
import type { Officer, Stats } from '../data/types';

export type Grade = 'S' | 'A' | 'B' | 'C';
/** 장수 등급. SS는 능력치로 오를 수 없고 정해 둔 장수만 받는다 */
export type OfficerGrade = 'SS' | Grade;
export const SS_OFFICERS = new Set(['ju', 'jae']);
export type AptKey = 'spear' | 'cavalry' | 'archer' | 'siege';
export type Aptitude = Record<AptKey, Grade>;
export const APT_NAME: Record<AptKey, string> = { spear: '창', cavalry: '기', archer: '궁', siege: '병기' };
/** 적성에 따른 공격·방어 배수 */
export const APT_MUL: Record<Grade, number> = { S: 1.15, A: 1.07, B: 1, C: 0.9 };
/** 병종 → 적성 칸 (충차·발석차는 '병기') */
export const aptKeyOf = (type: string): AptKey => (type === 'ram' || type === 'catapult' ? 'siege' : (type as AptKey));

const sum = (s: Stats) => s.leadership + s.war + s.intelligence + s.politics + s.charisma;
const baseStats = (o: Pick<Officer, 'stats' | 'itemBonus'>): Stats => {
  const b = o.itemBonus ?? {};
  return { leadership: o.stats.leadership - (b.leadership ?? 0), war: o.stats.war - (b.war ?? 0), intelligence: o.stats.intelligence - (b.intelligence ?? 0), politics: o.stats.politics - (b.politics ?? 0), charisma: o.stats.charisma - (b.charisma ?? 0) };
};

/**
 * 장수 등급. 다섯 능력치 합계(S 400·A 360·B 310 이상)와, 한 분야에서 빼어난 정도(가장 높은 능력치 97·92·85 이상) 중 높은 쪽.
 * 그래서 무력만 뛰어난 장비·여포도 S급이 된다 (가장 높은 능력치에서 매력은 뺀다). 보물로 오른 능력치는 빼고 본다.
 */
export function officerGrade(o: Pick<Officer, 'stats' | 'itemBonus'> & { id?: string }): OfficerGrade {
  if (o.id && SS_OFFICERS.has(o.id)) return 'SS';
  const s = baseStats(o);
  // 매력은 '빼어난 분야'로 치지 않는다 (합계에는 들어간다)
  const t = sum(s), top = Math.max(s.leadership, s.war, s.intelligence, s.politics);
  const bySum = t >= 400 ? 0 : t >= 360 ? 1 : t >= 310 ? 2 : 3;
  const byTop = top >= 97 ? 0 : top >= 92 ? 1 : top >= 85 ? 2 : 3;
  return (['S', 'A', 'B', 'C'] as Grade[])[Math.min(bySum, byTop)];
}

/** 이름난 장수의 적성 (나머지 칸은 능력치로 정한다). S는 여기서만 준다 */
export const APT_OVERRIDE: Record<string, Partial<Aptitude>> = {
  guanyu: { spear: 'S', cavalry: 'A' }, zhangfei: { spear: 'S', cavalry: 'A' }, zhaoyun: { cavalry: 'S', spear: 'A' },
  machao: { cavalry: 'S' }, lubu: { cavalry: 'S', spear: 'A' }, zhangliao: { cavalry: 'S' }, gongsunzan: { cavalry: 'S' },
  xiahouyuan: { archer: 'S', cavalry: 'A' }, huangzhong: { archer: 'S' }, taishici: { archer: 'S' }, sunshangxiang: { archer: 'A' },
  xuchu: { spear: 'S' }, dianwei: { spear: 'S' }, caoren: { spear: 'S' }, xuhuang: { spear: 'A' }, zhanghe: { spear: 'A', cavalry: 'A' },
  ganning: { archer: 'A', spear: 'A' }, sunce: { cavalry: 'A', spear: 'A' }, sunjian: { spear: 'A', cavalry: 'A' },
  mateng: { cavalry: 'A' }, pangde: { cavalry: 'A' }, yanliang: { cavalry: 'A' }, wenchou: { cavalry: 'A' }, madai: { cavalry: 'A' },
  zhugeliang: { siege: 'S', archer: 'A' }, simayi: { siege: 'A' }, zhouyu: { siege: 'A' }, caocao: { siege: 'A', cavalry: 'A' },
  lumeng: { siege: 'A' }, chendeng: { siege: 'A' }, manchong: { siege: 'A' }, gaoshun: { spear: 'S' }, huanggai: { spear: 'A' },
};

/** 적성: 이름난 장수는 정해 둔 값, 나머지는 능력치로 (A·B·C) */
export function aptitudeOf(o: Pick<Officer, 'id' | 'stats' | 'itemBonus'> & { apt?: Partial<Aptitude> }): Aptitude {
  const s = baseStats(o);
  const g = (v: number): Grade => (v >= 85 ? 'A' : v >= 68 ? 'B' : 'C');
  const auto: Aptitude = {
    spear: g(s.leadership * 0.5 + s.war * 0.5),
    cavalry: g(s.leadership * 0.4 + s.war * 0.6),
    archer: g(s.leadership * 0.5 + s.intelligence * 0.3 + s.war * 0.2),
    siege: g(s.leadership * 0.4 + s.intelligence * 0.6),
  };
  return { ...auto, ...(APT_OVERRIDE[o.id] ?? {}), ...(o.apt ?? {}) };
}

/** 가장 잘 맞는 병종 (창·기·궁 중) */
export function bestArm(o: Parameters<typeof aptitudeOf>[0]): 'spear' | 'cavalry' | 'archer' {
  const a = aptitudeOf(o);
  const rank = (x: Grade) => 'SABC'.indexOf(x);
  return (['cavalry', 'spear', 'archer'] as const).reduce((best, k) => (rank(a[k]) < rank(a[best]) ? k : best), 'cavalry' as 'spear' | 'cavalry' | 'archer');
}

// ── 필살기 ──
export type UltKind = 'smash' | 'sweep' | 'volley' | 'charge' | 'fire' | 'roar' | 'rally';
export const ULT_KIND: Record<UltKind, { desc: string; target: 'enemy' | 'self' }> = {
  smash: { desc: '붙어 있는 적 하나에 2.2배 일격, 반격 없음', target: 'enemy' },
  sweep: { desc: '둘러싼 적 모두에게 1.3배 공격, 반격 없음', target: 'self' },
  volley: { desc: '사거리 안의 적 하나에 2배 사격', target: 'enemy' },
  charge: { desc: '1.6배 공격 뒤 한 번 더 움직이고 행동', target: 'enemy' },
  fire: { desc: '3칸 안의 적과 그 둘레에 불 (지력에 비례)', target: 'enemy' },
  roar: { desc: '2칸 안의 적 사기 −20, 무력이 낮은 적은 하루 혼란', target: 'self' },
  rally: { desc: '3칸 안의 아군 사기 +25, 혼란 회복', target: 'self' },
};
export interface Ultimate { name: string; kind: UltKind }
/** 명장 필살기 (전투마다 한 번) */
export const ULTIMATES: Record<string, Ultimate> = {
  guanyu: { name: '청룡언월', kind: 'smash' }, zhangfei: { name: '장판 호령', kind: 'roar' }, zhaoyun: { name: '단기 돌파', kind: 'charge' },
  lubu: { name: '무쌍', kind: 'sweep' }, machao: { name: '금마 돌격', kind: 'charge' }, zhangliao: { name: '요래 습격', kind: 'sweep' },
  xuchu: { name: '호치 일격', kind: 'smash' }, dianwei: { name: '쌍극 난무', kind: 'sweep' }, huangzhong: { name: '백보천양', kind: 'volley' },
  taishici: { name: '신궁', kind: 'volley' }, xiahouyuan: { name: '신속 강습', kind: 'charge' }, zhugeliang: { name: '팔진 화계', kind: 'fire' },
  zhouyu: { name: '적벽 화공', kind: 'fire' }, luxun: { name: '연영 화공', kind: 'fire' }, simayi: { name: '응시 호령', kind: 'rally' },
  caocao: { name: '패왕 호령', kind: 'rally' }, liubei: { name: '인덕의 깃발', kind: 'rally' }, sunjian: { name: '강동 맹호', kind: 'smash' },
  sunce: { name: '소패왕', kind: 'sweep' }, sunquan: { name: '강동의 기개', kind: 'rally' }, ganning: { name: '백기 야습', kind: 'charge' },
  gongsunzan: { name: '백마의종', kind: 'charge' }, pangtong: { name: '연환계', kind: 'roar' }, jiaxu: { name: '난세 독계', kind: 'roar' },
  guojia: { name: '귀재의 계책', kind: 'fire' }, diaochan: { name: '경국지색', kind: 'roar' }, sunshangxiang: { name: '궁요희', kind: 'volley' },
  gaoshun: { name: '함진영', kind: 'smash' }, yanliang: { name: '하북 일격', kind: 'smash' },
  // 가상 SS·S급
  ju: { name: '주작천화', kind: 'fire' }, jae: { name: '파천무', kind: 'sweep' },
  yuhaneul: { name: '천뢰일섬', kind: 'smash' }, chaewonbyeol: { name: '유성 화살', kind: 'volley' }, jieunseo: { name: '봉화 연환', kind: 'fire' },
};
export const ultimateOf = (id: string): Ultimate | null => ULTIMATES[id] ?? null;

// ── 가상 장수 (jay 허락으로 받은 이름. 두 시나리오에 똑같이 나온다) ──
// 자리와 시기는 새 게임마다 무작위 (jay 결정 2026-12-22): 절반은 시작부터 어느 도시에 숨어 있고, 나머지는 몇 년에 걸쳐 나타난다.
// S급 셋은 서로 멀리 떨어진 곳에 두고, 처음부터 있는 건 한 명뿐. 나머지 둘은 소문과 함께 나온다. SS급은 늘 나중에 나온다.
type S5 = [number, number, number, number, number];
interface Fictional { id: string; name: string; stats: S5; apt?: Partial<Aptitude>; skills?: string[]; male?: true }
const F = (id: string, name: string, stats: S5, apt: Partial<Aptitude> = {}, skills?: string[]): Fictional => ({ id, name, stats, apt, skills });
export const FICTIONAL: Fictional[] = [
  // SS급 2명: 책사 하나, 무장 하나 (이름과 성별은 jay가 정했다). 역사 장수 가운데 합계가 가장 높은 주유(442)보다 높다
  F('ju', '주', [94, 58, 100, 98, 96], { siege: 'S', archer: 'A' }, ['fireMaster', 'strategist', 'insight']),
  { ...F('jae', '재', [98, 100, 80, 74, 94], { spear: 'S', cavalry: 'S' }, ['charge', 'duelist', 'ironwall']), male: true },
  // S급 3명
  F('yuhaneul', '유하늘', [92, 96, 70, 60, 86], { spear: 'S', cavalry: 'A' }, ['duelist', 'charge']),
  F('chaewonbyeol', '채원별', [93, 86, 84, 60, 85], { archer: 'S' }, ['archery', 'ironwall']),
  F('jieunseo', '지은서', [88, 38, 97, 92, 89], { siege: 'S', archer: 'A' }, ['fireMaster', 'strategist', 'siege']),
  // A급 4명
  F('minseoyun', '민서윤', [88, 90, 62, 50, 76], { cavalry: 'A' }, ['charge']),
  F('nayeonu', '나연우', [58, 36, 86, 93, 89], {}, ['farming', 'commerce']),
  F('daeuna', '다은아', [82, 80, 78, 70, 80]),
  F('yerinji', '예린지', [86, 78, 80, 70, 68], { spear: 'A' }, ['defender', 'ironwall']),
  // B급 7명
  F('jisubin', '지수빈', [76, 80, 56, 48, 62], {}, ['siege']),
  F('soyeona', '소연아', [70, 58, 76, 72, 68], {}, ['defender']),
  F('hyerinji', '혜린지', [72, 82, 58, 46, 70], { archer: 'A' }),
  F('minchaerin', '민채린', [62, 50, 72, 80, 78], {}, ['builder']),
  F('yujua', '유주아', [78, 76, 64, 50, 60]),
  F('subina', '수빈아', [66, 72, 70, 58, 70]),
  F('dahyeonseo', '다현서', [74, 70, 74, 60, 64], {}, ['siege']),
  // C급 6명
  F('haeunbi', '하은비', [50, 40, 66, 74, 72]),
  F('jiyuna', '지유나', [64, 66, 48, 40, 58]),
  F('seeuna', '세은아', [42, 34, 70, 72, 80]),
  F('gaeunseo', '가은서', [60, 62, 56, 50, 64]),
  F('chaeyujin', '채유진', [58, 48, 62, 66, 58]),
  F('nahyeonji', '나현지', [62, 64, 52, 46, 54]),
];
/** 처음부터 숨어 있는 수 (등급별): S 1 · A 2 · B 4 · C 3 = 10명 */
const START_COUNT: Record<OfficerGrade, number> = { SS: 0, S: 1, A: 2, B: 4, C: 3 };

/**
 * 가상 장수를 놓는다. rnd는 0~1 난수. 처음부터 있는 장수(숨은 재야)와, 나중에 나올 장수(debutYear가 있는 예비)로 나눠 돌려준다.
 */
export function placeFictional(startYear: number, cities: { id: string; x: number; y: number }[], rnd: () => number): { now: Officer[]; later: Officer[] } {
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = <T,>(arr: T[]) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
  const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  // S급 셋과 SS급 둘: 첫 자리는 무작위, 다음은 이미 고른 자리에서 가장 먼 도시 5곳 중 하나
  const sCities: typeof cities = [pick(cities)];
  while (sCities.length < 5) {
    const far = [...cities].filter((c) => !sCities.includes(c))
      .sort((a, b) => Math.min(...sCities.map((x) => d2(x, b))) - Math.min(...sCities.map((x) => d2(x, a))));
    sCities.push(pick(far.slice(0, 5)));
  }
  const now: Officer[] = [], later: Officer[] = [];
  const byGrade: Record<OfficerGrade, Fictional[]> = { SS: [], S: [], A: [], B: [], C: [] };
  for (const f of FICTIONAL) {
    const [leadership, war, intelligence, politics, charisma] = f.stats;
    byGrade[officerGrade({ id: f.id, stats: { leadership, war, intelligence, politics, charisma } })].push(f);
  }
  let si = 0;
  for (const g of ['S', 'SS', 'A', 'B', 'C'] as OfficerGrade[]) {
    shuffle(byGrade[g]).forEach((f, i) => {
      const city = g === 'S' || g === 'SS' ? sCities[si++] : pick(cities);
      const [leadership, war, intelligence, politics, charisma] = f.stats;
      const debut = i < START_COUNT[g] ? 0 : 1 + Math.floor(rnd() * 4); // 1~4년 뒤
      const o: Officer = {
        id: f.id, name: f.name, birthYear: startYear + debut - 18 - Math.floor(rnd() * 9), female: !f.male, fictional: true,
        stats: { leadership, war, intelligence, politics, charisma },
        forceId: null, cityId: city.id, loyalty: 0, level: 1, exp: 0, skills: f.skills ?? [], apt: f.apt, hidden: true,
      };
      if (debut) later.push({ ...o, debutYear: startYear + debut }); else now.push(o);
    });
  }
  return { now, later };
}
