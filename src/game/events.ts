import { addPact, borders, forceAlive } from './diplomacy';
import { j } from './josa';
import { dropItems } from './items';
import { nextRandom } from './random';
import { chooseSworn, STORY_EVENTS, swornNotice } from './story';
import { cityById, forceOf, isRuler, playerForce, type GameState } from './state';

/** 화면에 띄울 사건 알림. options가 있으면 플레이어가 고른다. */
export interface EventNotice {
  eventId: string;
  title: string;
  text: string;
  options?: string[];
  scene?: { bg: SceneId; who: string[] }; // 장면 그림과 등장하는 장수
}

export type SceneId = 'cottage' | 'cottage-snow' | 'peach' | 'camp' | 'fire' | 'wedding';
/** 고른 결과. options와 eventId를 주면 그 사건의 선택이 이어진다 */
export type ChoiceResult = Omit<EventNotice, 'eventId'> & { eventId?: string };

export interface HistEvent {
  id: string;
  scenario: string | string[]; // 시나리오 id (여럿이면 그 모두에서)
  year: number;
  month: number; // 이 날짜 이후 조건이 맞는 첫 달에 한 번 일어난다
  until?: number; // 이 해가 지나면 더는 일어나지 않는다
  when: (s: GameState) => boolean;
  run: (s: GameState) => EventNotice | null; // 상태를 바꾸고 알림을 돌려준다 (플레이어와 상관없으면 null도 된다)
  choose?: (s: GameState, option: number) => ChoiceResult; // 선택지가 있는 사건: 고른 결과
}

const alive = (s: GameState, id: string) => s.officers.some((o) => o.id === id);
const officer = (s: GameState, id: string) => s.officers.find((o) => o.id === id);
const rulerOfForce = (s: GameState, forceId: string, officerId: string) =>
  forceAlive(s, forceId) && forceOf(s, forceId)?.rulerId === officerId && officer(s, officerId)?.forceId === forceId;
const owns = (s: GameState, forceId: string, cityId: string) => cityById(s, cityId).forceId === forceId;

/** 세력의 새 군주를 세운다. 이을 사람이 없으면 세력이 흩어지고 도시는 공백지가 된다. */
export function succeed(s: GameState, forceId: string): string {
  const f = forceOf(s, forceId);
  if (!f) return '';
  const heirs = s.officers.filter((o) => o.forceId === forceId && !o.captiveOf)
    .sort((a, b) => b.stats.charisma + b.stats.leadership - (a.stats.charisma + a.stats.leadership));
  if (!heirs.length) {
    for (const c of s.cities) if (c.forceId === forceId) { c.forceId = null; delete c.delegated; }
    return `${j(f.name, '은는')} 이을 사람이 없어 흩어졌다`;
  }
  const h = heirs[0];
  f.rulerId = h.id;
  h.loyalty = 100;
  for (const o of s.officers) if (o.forceId === forceId && o.id !== h.id) o.loyalty = Math.max(0, o.loyalty - 5);
  return `${j(h.name, '이가')} 뒤를 이어 ${f.name}을 이끈다`;
}

/** 장수가 세상을 떠난다. 군주였다면 뒤를 잇게 한다. */
export function killOfficer(s: GameState, id: string): string {
  const o = officer(s, id);
  if (!o) return '';
  const wasRuler = isRuler(s, id) ? o.forceId : null;
  dropItems(s, id, o.cityId);
  s.officers = s.officers.filter((x) => x.id !== id);
  return wasRuler ? succeed(s, wasRuler) : '';
}

const COALITION = ['caocao', 'yuanshao', 'yuanshu', 'sunjian', 'gongsunzan', 'liubei', 'taoqian'];

export const EVENTS: HistEvent[] = [
  // ── 189년 반동탁연합 ──
  {
    id: 'coalition', scenario: '189-anti-dongzhuo', year: 190, month: 1, until: 190,
    when: (s) => owns(s, 'dongzhuo', 'luoyang') && rulerOfForce(s, 'dongzhuo', 'dongzhuo'),
    run: (s) => {
      const members = COALITION.filter((f) => forceAlive(s, f));
      for (let i = 0; i < members.length; i++) for (let k = i + 1; k < members.length; k++) addPact(s, members[i], members[k], 'alliance');
      for (const p of s.pacts ?? []) if (!p.marriage && members.includes(p.a) && members.includes(p.b)) p.until = s.monthsPlayed + 12;
      return { eventId: 'coalition', title: '반동탁연합', text: `낙양을 쥔 동탁의 폭정에 맞서 제후들이 손을 잡았다. ${members.map((f) => forceOf(s, f)!.name).join(', ')}이 1년 동안 동맹을 맺는다.` };
    },
  },
  {
    id: 'move-capital', scenario: '189-anti-dongzhuo', year: 190, month: 3, until: 191,
    when: (s) => owns(s, 'dongzhuo', 'luoyang') && owns(s, 'dongzhuo', 'changan') && rulerOfForce(s, 'dongzhuo', 'dongzhuo'),
    run: (s) => {
      const ly = cityById(s, 'luoyang'), ca = cityById(s, 'changan');
      const moved = Math.floor(ly.population * 0.4);
      ly.population -= moved;
      ca.population = Math.min(800000, ca.population + Math.floor(moved / 2));
      ly.commerce = Math.floor(ly.commerce * 0.6);
      ca.gold += Math.floor(ly.gold / 2);
      ly.gold -= Math.floor(ly.gold / 2);
      const dz = officer(s, 'dongzhuo');
      if (dz?.cityId === 'luoyang') dz.cityId = 'changan';
      return { eventId: 'move-capital', title: '장안 천도', text: '동탁이 낙양을 불태우고 황제를 장안으로 옮겼다. 낙양의 백성과 재물이 크게 줄었다.' };
    },
  },
  {
    id: 'sunjian-death', scenario: '189-anti-dongzhuo', year: 191, month: 4, until: 193,
    when: (s) => rulerOfForce(s, 'sunjian', 'sunjian'),
    run: (s) => {
      const next = killOfficer(s, 'sunjian');
      return { eventId: 'sunjian-death', title: '강동의 호랑이 지다', text: `손견이 형주를 치던 중 현산에서 매복한 화살에 맞아 전사했다. ${next}` };
    },
  },
  {
    id: 'lianhuan', scenario: '189-anti-dongzhuo', year: 192, month: 4, until: 194,
    when: (s) => rulerOfForce(s, 'dongzhuo', 'dongzhuo') && officer(s, 'lubu')?.forceId === 'dongzhuo' && !officer(s, 'lubu')?.captiveOf,
    run: (s) => {
      const lubu = officer(s, 'lubu')!;
      // 여포를 먼저 떠나보내야 동탁의 뒤를 여포가 잇는 일이 없다
      lubu.forceId = null;
      lubu.loyalty = 0;
      const next = killOfficer(s, 'dongzhuo');
      return { eventId: 'lianhuan', title: '연환계', text: `왕윤과 초선의 연환계에 넘어간 여포가 동탁을 찔렀다. 여포는 그대로 떠돌이가 되었다. ${next}` };
    },
  },
  {
    id: 'taoqian-death', scenario: '189-anti-dongzhuo', year: 194, month: 12, until: 196,
    when: (s) => rulerOfForce(s, 'taoqian', 'taoqian'),
    run: (s) => {
      if (forceAlive(s, 'liubei') && borders(s, 'taoqian', 'liubei')) {
        for (const c of s.cities) if (c.forceId === 'taoqian') { c.forceId = 'liubei'; delete c.delegated; }
        for (const o of s.officers) if (o.forceId === 'taoqian' && o.id !== 'taoqian') { o.forceId = 'liubei'; o.loyalty = 70; }
        dropItems(s, 'taoqian', officer(s, 'taoqian')!.cityId);
        s.officers = s.officers.filter((o) => o.id !== 'taoqian');
        return { eventId: 'taoqian-death', title: '서주 양도', text: '병든 도겸이 숨을 거두며 서주를 유비에게 맡겼다. 도겸군의 도시와 장수가 모두 유비군에 들어갔다.' };
      }
      const next = killOfficer(s, 'taoqian');
      return { eventId: 'taoqian-death', title: '도겸 병사', text: `서주목 도겸이 병으로 세상을 떠났다. ${next}` };
    },
  },
  {
    id: 'liuyan-death', scenario: '189-anti-dongzhuo', year: 194, month: 6, until: 196,
    when: (s) => rulerOfForce(s, 'liuyan', 'liuyan'),
    run: (s) => {
      const next = killOfficer(s, 'liuyan');
      return { eventId: 'liuyan-death', title: '유언 병사', text: `익주목 유언이 등창으로 세상을 떠났다. ${next}` };
    },
  },

  // ── 208년 적벽대전 ──
  {
    id: 'sun-liu-alliance', scenario: ['207-three-visits', '208-red-cliffs'], year: 208, month: 9, until: 208,
    when: (s) => forceAlive(s, 'sunquan') && forceAlive(s, 'liubei') && owns(s, 'caocao', 'jiangling'),
    run: (s) => {
      addPact(s, 'sunquan', 'liubei', 'alliance');
      return { eventId: 'sun-liu-alliance', title: '손유 동맹', text: `${officer(s, 'zhugeliang')?.forceId === 'liubei' ? '제갈량이' : '유비의 사신이'} 강동으로 건너가 손권을 설득했다. 손권과 유비가 조조에 맞서 2년 동맹을 맺는다.` };
    },
  },
  {
    id: 'red-cliffs', scenario: ['207-three-visits', '208-red-cliffs'], year: 208, month: 11, until: 209,
    when: (s) => owns(s, 'caocao', 'jiangling') && forceAlive(s, 'sunquan') && rulerOfForce(s, 'caocao', 'caocao'),
    run: (s) => {
      if (playerForce(s).id === 'caocao') {
        return {
          eventId: 'red-cliffs', title: '황개의 투항',
          text: '손권군의 노장 황개가 몰래 사람을 보내 배를 이끌고 항복하겠다고 한다. 바람은 동남쪽으로 바뀌고 있다.',
          options: ['받아들인다', '의심하고 배를 흩어 둔다'],
        };
      }
      return fireAtRedCliffs(s);
    },
    choose: (s, option) => {
      if (option === 0) return fireAtRedCliffs(s);
      cityById(s, 'jiangling').training = Math.max(0, cityById(s, 'jiangling').training - 5);
      return { title: '흩어진 수채', text: '배를 흩어 두자 화공은 통하지 않았다. 다만 장병들은 강바람에 지쳐 간다 (강릉 훈련 −5).' };
    },
  },
  {
    id: 'zhouyu-death', scenario: ['207-three-visits', '208-red-cliffs'], year: 210, month: 12, until: 212,
    when: (s) => alive(s, 'zhouyu'),
    run: (s) => {
      const o = officer(s, 'zhouyu')!;
      const f = o.forceId ? forceOf(s, o.forceId) : null;
      const next = killOfficer(s, 'zhouyu');
      return { eventId: 'zhouyu-death', title: '주유 병사', text: `${f ? f.name + '의 ' : ''}주유가 서른여섯의 나이로 병사했다. ${next}`.trim() };
    },
  },
  {
    id: 'mateng-death', scenario: ['207-three-visits', '208-red-cliffs'], year: 211, month: 7, until: 213,
    when: (s) => rulerOfForce(s, 'mateng', 'mateng') && alive(s, 'machao'),
    run: (s) => {
      const next = killOfficer(s, 'mateng');
      return { eventId: 'mateng-death', title: '마등의 죽음', text: `마등이 허도에서 죽임을 당했다. 서량의 군사들이 복수를 다짐한다. ${next}` };
    },
  },
  ...STORY_EVENTS,
];

function fireAtRedCliffs(s: GameState): EventNotice {
  const jl = cityById(s, 'jiangling');
  const lost = Math.floor(jl.troops * 0.5);
  jl.troops -= lost;
  jl.training = Math.max(0, jl.training - 20);
  jl.food = Math.floor(jl.food * 0.6);
  return { eventId: 'red-cliffs', title: '적벽의 불길', text: `동남풍을 탄 화공선이 조조군의 수채를 덮쳤다. 강릉의 병사 ${lost.toLocaleString()}명을 잃고 병량이 불탔다.` };
}

/** 해마다 생길 수 있는 재해·풍년 (플레이어 도시만 알린다) */
function randomEvents(s: GameState): string[] {
  const me = playerForce(s).id;
  const news: string[] = [];
  for (const c of s.cities) {
    if (!c.forceId) continue;
    const mine = c.forceId === me;
    const r = nextRandom(s);
    if ((s.month === 6 || s.month === 7) && r < 0.025) {
      c.food = Math.floor(c.food * 0.7);
      c.agriculture = Math.max(0, c.agriculture - 15);
      if (mine) news.push(`${c.name}에 메뚜기 떼가 몰려와 병량이 줄었다`);
    } else if ((s.month === 7 || s.month === 8) && r < 0.045) {
      c.population = Math.floor(c.population * 0.97);
      c.defense = Math.max(0, c.defense - 30);
      if (mine) news.push(`${c.name}에 큰물이 나 성벽이 무너졌다`);
    } else if (s.month === 8 && r < 0.08) {
      c.food += Math.floor(c.agriculture * 12);
      if (mine) news.push(`${c.name}에 풍년이 들었다`);
    } else if (r > 0.993) {
      c.population = Math.floor(c.population * 0.95);
      c.troops = Math.floor(c.troops * 0.95);
      if (mine) news.push(`${c.name}에 돌림병이 돌았다`);
    }
  }
  return news;
}

/** 새 달이 시작될 때: 역사 사건과 재해. 알림은 eventQueue에 쌓는다. */
export function runEvents(state: GameState): GameState {
  const s = structuredClone(state);
  const fired = new Set(s.firedEvents ?? []);
  const notices: EventNotice[] = [];
  const date = s.year * 12 + s.month;
  for (const e of EVENTS) {
    if (![e.scenario].flat().includes(s.scenarioId) || fired.has(e.id)) continue;
    if (date < e.year * 12 + e.month) continue;
    if (e.until !== undefined && s.year > e.until) { fired.add(e.id); continue; }
    if (!e.when(s)) continue;
    fired.add(e.id);
    const n = e.run(s);
    if (n) notices.push(n);
  }
  // 의형제 청은 다른 이야기가 없는 달에만
  const sworn = notices.length || s.eventQueue?.length ? null : swornNotice(s);
  if (sworn) notices.push(sworn);
  const news = randomEvents(s);
  s.firedEvents = [...fired];
  s.eventQueue = [...(s.eventQueue ?? []), ...notices];
  s.log = [...notices.filter((n) => !n.options).map((n) => `【${n.title}】 ${n.text}`), ...news, ...s.log].slice(0, 80);
  return s;
}

/** 플레이어가 사건 알림을 닫거나 선택지를 고른다 */
export function resolveNotice(state: GameState, option?: number): GameState {
  const s = structuredClone(state);
  const [n, ...rest] = s.eventQueue ?? [];
  if (!n) return state;
  s.eventQueue = rest;
  if (n.options && option !== undefined) {
    const r = n.eventId.startsWith('sworn:') ? chooseSworn(s, n.eventId, option) : EVENTS.find((x) => x.id === n.eventId)?.choose?.(s, option);
    if (r) s.eventQueue = [{ ...r, eventId: r.eventId ?? n.eventId + '-result' }, ...s.eventQueue];
    s.log = [`【${r?.title ?? n.title}】 ${r?.text ?? n.options[option]}`, ...s.log].slice(0, 80);
  }
  return s;
}
