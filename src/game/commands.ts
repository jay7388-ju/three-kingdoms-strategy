import type { City, Officer } from '../data/types';
import { nextRandom, randInt } from './random';
import { RULES } from './rules';
import { cityById, isRuler, officerById, rulerOf, type GameState } from './state';
import { j } from './josa';
import { DIPLO, rumor, sendEnvoy, sow } from './diplomacy';
import { devCaps } from '../data/terrain';
import { searchItem } from './items';
import { GROWTH, gainExp, hasSkill, type StatKey } from './growth';

export type CommandId = 'farm' | 'trade' | 'wall' | 'draft' | 'train' | 'search' | 'recruit' | 'move' | 'alliance' | 'truce' | 'sow' | 'rumor' | 'reward';

export interface CommandInfo {
  id: CommandId;
  label: string;
  stat: string; // 효과에 쓰이는 능력치 설명
  cost: number; // 금
  desc: string;
}

export const COMMANDS: CommandInfo[] = [
  { id: 'farm', label: '농업 개발', stat: '정치', cost: RULES.devCost, desc: '농업을 올려 가을 수확을 늘린다' },
  { id: 'trade', label: '상업 개발', stat: '정치', cost: RULES.devCost, desc: '상업을 올려 매달 금 수입을 늘린다' },
  { id: 'wall', label: '성벽 보수', stat: '정치', cost: RULES.devCost, desc: '방어를 올려 공성전에 대비한다' },
  { id: 'draft', label: '징병', stat: '매력', cost: RULES.draftCost, desc: '병사를 모은다. 인구가 줄고 훈련도가 내려간다' },
  { id: 'train', label: '훈련', stat: '통솔', cost: 0, desc: '병사 훈련도를 올린다' },
  { id: 'search', label: '탐색', stat: '지력·매력', cost: 0, desc: '숨은 인재나 금·병량을 찾는다' },
  { id: 'recruit', label: '등용', stat: '매력', cost: 0, desc: '이 도시의 재야 장수를 영입한다' },
  { id: 'move', label: '이동', stat: '-', cost: 0, desc: '이웃한 아군 도시로 옮긴다' },
  { id: 'alliance', label: '동맹', stat: '정치·매력', cost: DIPLO.alliance.cost, desc: `${DIPLO.alliance.months}개월 동안 서로 공격하지 않는다. 맺기 어렵다` },
  { id: 'truce', label: '휴전', stat: '정치·매력', cost: DIPLO.truce.cost, desc: `${DIPLO.truce.months}개월 동안 서로 공격하지 않는다` },
  { id: 'sow', label: '이간', stat: '지력', cost: DIPLO.sowCost, desc: '이웃한 적 도시 장수의 충성을 떨어뜨린다' },
  { id: 'rumor', label: '유언비어', stat: '지력', cost: DIPLO.rumorCost, desc: '이웃한 적 도시의 훈련도와 금을 깎는다' },
];

/** 대상을 골라야 하는 명령 */
export const NEEDS_TARGET: CommandId[] = ['recruit', 'move', 'alliance', 'truce', 'sow', 'rumor'];

export interface CommandResult {
  state: GameState;
  ok: boolean;
  message: string;
}

/** 명령을 내릴 수 있는지 확인. 안 되면 이유를 돌려준다. */
export function canCommand(s: GameState, officerId: string, cmd: CommandId): string | null {
  const o = officerById(s, officerId);
  const c = cityById(s, o.cityId);
  if (!o.forceId || o.captiveOf || c.forceId !== o.forceId) return '아군 도시에 있는 아군 장수만 명령할 수 있다';
  if (cmd !== 'reward' && s.acted.includes(o.id)) return '이번 달에 이미 명령을 받았다';
  const info = COMMANDS.find((x) => x.id === cmd);
  const cost = cmd === 'reward' ? RULES.rewardCost : info?.cost ?? 0;
  if (c.gold < cost) return `금이 부족하다 (${cost} 필요)`;
  const caps = devCaps(c);
  if (cmd === 'farm' && c.agriculture >= caps.agriculture) return `이 땅의 농업 상한(${caps.agriculture})에 이르렀다`;
  if (cmd === 'trade' && c.commerce >= caps.commerce) return `이 땅의 상업 상한(${caps.commerce})에 이르렀다`;
  if (cmd === 'wall' && c.defense >= caps.defense) return '방어가 이미 최대다';
  if (cmd === 'train' && c.training >= 100) return '훈련도가 이미 최대다';
  if (cmd === 'draft' && c.population < 20000) return '인구가 너무 적다';
  return null;
}

/** 개발 상승량: 정치가 높을수록 크고, 이미 높은 수치일수록 작아진다 */
const devGain = (s: GameState, o: Officer, current: number, cap: number = RULES.maxStat) => {
  const base = 4 + o.stats.politics / 10 + randInt(s, 0, 4);
  return Math.max(1, Math.round(base * (1 - current / (cap * RULES.devFalloff))));
};

/** 명령을 마친다: 행동을 쓰고, 경험치를 주고, 기록을 남긴다 */
function finish(s: GameState, o: Officer, message: string, growth: Partial<Record<StatKey, number>> = {}): CommandResult {
  s.acted.push(o.id);
  const ups = gainExp(o, Object.keys(growth).length ? GROWTH.domesticExp : 0, growth);
  const mine = !!s.forces.find((f) => f.id === o.forceId)?.isPlayer;
  s.log = [...(mine ? ups : []), message, ...s.log].slice(0, 80);
  return { state: s, ok: true, message: mine && ups.length ? `${message} · ${ups.join(' · ')}` : message };
}

/**
 * 명령 실행. 원래 상태는 건드리지 않고 새 상태를 돌려준다.
 * targetId: 등용(재야 장수 id), 이동(도시 id), 포상(장수 id)에 쓴다.
 */
export function runCommand(state: GameState, officerId: string, cmd: CommandId, targetId?: string): CommandResult {
  const why = canCommand(state, officerId, cmd);
  if (why) return { state, ok: false, message: why };
  const s = structuredClone(state);
  const o = officerById(s, officerId);
  const c: City = cityById(s, o.cityId);

  switch (cmd) {
    case 'farm':
    case 'trade':
    case 'wall': {
      c.gold -= RULES.devCost;
      const key = cmd === 'farm' ? 'agriculture' : cmd === 'trade' ? 'commerce' : 'defense';
      const before = c[key];
      const cap = devCaps(c)[key];
      const skill = cmd === 'farm' ? 'farming' : cmd === 'trade' ? 'commerce' : 'builder';
      const gain = Math.round(devGain(s, o, before, cap) * (hasSkill(o, skill) ? 1.3 : 1));
      c[key] = Math.min(cap, before + gain);
      const name = cmd === 'farm' ? '농업' : cmd === 'trade' ? '상업' : '방어';
      return finish(s, o, `${c.name}: ${o.name}의 ${name} 개발로 ${name} ${before} → ${c[key]}`, { politics: 1 });
    }
    case 'draft': {
      c.gold -= RULES.draftCost;
      const want = Math.round((RULES.draftBase + o.stats.charisma * RULES.draftPerCharisma) * (hasSkill(o, 'fame') ? 1.25 : 1));
      const got = Math.min(want, Math.floor(c.population * RULES.draftMaxPopShare));
      c.training = Math.floor((c.training * c.troops) / (c.troops + got));
      c.troops += got;
      c.population -= got;
      return finish(s, o, `${c.name}: ${j(o.name, '이가')} 병사 ${got.toLocaleString()}명을 모았다 (훈련도 ${c.training})`, { charisma: 1 });
    }
    case 'train': {
      const before = c.training;
      c.training = Math.min(100, before + 5 + Math.floor(o.stats.leadership / 10) + randInt(s, 0, 3) + (hasSkill(o, 'drill') ? 3 : 0));
      return finish(s, o, `${c.name}: ${o.name}의 훈련으로 훈련도 ${before} → ${c.training}`, { leadership: 1 });
    }
    case 'search': {
      const hidden = s.officers.filter((x) => x.cityId === c.id && x.hidden);
      const pFind = 0.25 + (o.stats.intelligence + o.stats.charisma) / 400;
      if (hidden.length && nextRandom(s) < pFind) {
        const found = hidden[randInt(s, 0, hidden.length - 1)];
        found.hidden = false;
        return finish(s, o, `${c.name}: ${j(o.name, '이가')} 재야의 인재 ${j(found.name, '을를')} 찾아냈다!`, { intelligence: 1 });
      }
      const treasure = searchItem(s, o);
      if (treasure) return finish(s, o, `${c.name}: ${treasure}`, { intelligence: 1 });
      const roll = nextRandom(s);
      if (roll < 0.4) {
        const g = randInt(s, 50, 200);
        c.gold += g;
        return finish(s, o, `${c.name}: ${o.name}의 탐색으로 금 ${g} 획득`, { intelligence: 1 });
      }
      if (roll < 0.6) {
        const f = randInt(s, 500, 2000);
        c.food += f;
        return finish(s, o, `${c.name}: ${o.name}의 탐색으로 병량 ${f.toLocaleString()} 획득`, { intelligence: 1 });
      }
      return finish(s, o, `${c.name}: ${o.name}의 탐색은 성과가 없었다`, { intelligence: 1 });
    }
    case 'recruit': {
      const t = targetId ? s.officers.find((x) => x.id === targetId) : undefined;
      if (!t || t.forceId || t.hidden || t.captiveOf || t.cityId !== c.id) return { state, ok: false, message: '등용할 재야 장수를 골라야 한다' };
      const ruler = rulerOf(s, o.forceId!);
      const p = Math.max(0.05, Math.min(0.95, 0.25 + (o.stats.charisma - 50) / 100 + ruler.stats.charisma / 500 - (t.stats.charisma - 50) / 300 + (hasSkill(o, 'virtue') ? 0.1 : 0)));
      if (nextRandom(s) < p) {
        t.forceId = o.forceId;
        t.loyalty = 70 + randInt(s, 0, 15);
        return finish(s, o, `${c.name}: ${j(t.name, '이가')} ${o.name}의 설득에 응해 합류했다! (충성 ${t.loyalty})`, { charisma: 1 });
      }
      return finish(s, o, `${c.name}: ${j(t.name, '은는')} ${o.name}의 권유를 거절했다`, { charisma: 1 });
    }
    case 'move': {
      const dest = targetId ? s.cities.find((x) => x.id === targetId) : undefined;
      if (!dest || dest.forceId !== o.forceId || !c.neighbors.includes(dest.id)) return { state, ok: false, message: '이웃한 아군 도시를 골라야 한다' };
      o.cityId = dest.id;
      return finish(s, o, `${j(o.name, '이가')} ${c.name}에서 ${j(dest.name, '으로')} 이동했다`);
    }
    case 'alliance':
    case 'truce':
    case 'sow':
    case 'rumor': {
      if (!targetId) return { state, ok: false, message: '대상을 골라야 한다' };
      const r = cmd === 'sow' ? sow(s, o, targetId) : cmd === 'rumor' ? rumor(s, o, targetId) : sendEnvoy(s, o, cmd, targetId);
      if (!r.ok) return { state, ok: false, message: r.message };
      return finish(s, o, r.message, cmd === 'sow' || cmd === 'rumor' ? { intelligence: 1 } : { politics: 1, charisma: 1 });
    }
    case 'reward': {
      const t = targetId ? s.officers.find((x) => x.id === targetId) : o;
      if (!t || t.forceId !== o.forceId || isRuler(s, t.id)) return { state, ok: false, message: '군주가 아닌 아군 장수에게만 포상할 수 있다' };
      if (t.loyalty >= 100) return { state, ok: false, message: '충성도가 이미 최대다' };
      c.gold -= RULES.rewardCost;
      const before = t.loyalty;
      t.loyalty = Math.min(100, before + 8 + randInt(s, 0, 4));
      // 포상은 명령 횟수를 쓰지 않는다
      s.log = [`${t.name}에게 금 ${RULES.rewardCost} 포상. 충성 ${before} → ${t.loyalty}`, ...s.log].slice(0, 80);
      return { state: s, ok: true, message: s.log[0] };
    }
  }
}
