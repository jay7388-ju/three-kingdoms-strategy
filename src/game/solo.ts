// 단판: 제목 화면에서 결전 하나만 골라 싸우고 점수를 받는다 (적벽·관도·호로관)
import { SCENARIOS } from '../data/scenarios';
import { EVENTS } from './events'; // guandu.ts·hulao.ts를 바로 부르면 서로 물린 import 순서가 꼬인다
import { setupCliffs } from './redCliffs';
import type { Difficulty } from './rules';
import type { SoloId } from './soloScore';
import { cityById, createGame, type GameState } from './state';

interface SoloDef {
  title: string;
  scenarioId: string;
  forces: string[]; // 고를 수 있는 세력
  setup: (s: GameState, forceId: string) => void;
}

/** 이야기에 나오는 결전 알림을 그대로 쓰되, 싸우는 답만 남긴다 */
const fight = (s: GameState, eventId: string, text?: string) => {
  const n = EVENTS.find((e) => e.id === eventId)!.run(s)!;
  s.eventQueue = [{ ...n, text: text ?? n.text, options: ['싸운다'] }];
};
const give = (s: GameState, forceId: string | null, troops: number, ids: string[]) => {
  for (const id of ids) Object.assign(cityById(s, id), { forceId, troops, training: 65 });
};

export const SOLO: Record<SoloId, SoloDef> = {
  cliffs: { title: '적벽대전', scenarioId: '208-red-cliffs', forces: ['sunquan', 'liubei', 'caocao'], setup: setupCliffs },
  guandu: {
    title: '관도대전', scenarioId: '189-anti-dongzhuo', forces: ['caocao', 'yuanshao'],
    // 200년 10월: 조조가 하남을, 원소가 하북을 쥐고 있다
    setup: (s, forceId) => {
      Object.assign(s, { year: 200, month: 10 });
      give(s, 'caocao', 44000, ['chenliu', 'puyang', 'xuchang', 'runan', 'luoyang', 'xiaopei', 'xiapi']);
      give(s, 'yuanshao', 60000, ['ye', 'nanpi', 'pingyuan', 'jinyang', 'beiping']);
      give(s, null, 3000, ['changan', 'tianshui']); // 동탁은 이미 없다
      for (const o of s.officers) if (['zhangliao', 'jiaxu'].includes(o.id)) Object.assign(o, { forceId: 'caocao', cityId: 'xuchang', loyalty: 90 }); // 이때는 조조의 장수다
      const held = (f: string) => s.cities.filter((c) => c.forceId === f).map((c) => c.id);
      s.greatWar = { start: 0, side: null, cities: { caocao: held('caocao'), yuanshao: held('yuanshao') } };
      fight(s, 'guandu-battle', forceId === 'caocao' ? '원소의 대군이 관도수 앞까지 밀려왔다. 진영을 굳게 지키며 틈을 기다려야 한다. 원소의 군량이 있는 곳만 알아낸다면 단숨에 뒤집을 수 있다.' : undefined);
    },
  },
  hulao: {
    title: '호로관 전투', scenarioId: '189-anti-dongzhuo', forces: ['liubei', 'caocao', 'sunjian', 'dongzhuo'],
    setup: (s) => {
      Object.assign(s, { year: 190, month: 2 });
      for (const c of s.cities) if (c.forceId) give(s, c.forceId, 30000, [c.id]);
      fight(s, 'hulao');
    },
  },
};

/** 단판을 시작한다. 맹장전(elite)은 어려움에서 적이 더 강하다 */
export function createSolo(id: SoloId, forceId: string, difficulty: Difficulty, opt: { elite?: boolean; seed?: number } = {}): GameState {
  const d = SOLO[id];
  const s = createGame(SCENARIOS.find((x) => x.id === d.scenarioId)!, opt.seed, opt.elite ? 'hard' : difficulty, forceId);
  s.solo = { id, ...(opt.elite ? { elite: true } : {}) };
  s.log = [];
  d.setup(s, forceId);
  return s;
}
