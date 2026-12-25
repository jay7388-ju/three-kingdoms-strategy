import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { cityAdvice } from './cityAdvice';
import { cityById, createGame, endTurn, foodUpkeep, officersIn, type GameState } from './state';
import { sendCargo } from './commands';
import { CARGO, incoming, type Cargo } from './transport';
import { reachable, travelMonths } from './travel';

const none: Cargo = { gold: 0, food: 0, troops: 0 };
/** 조조 땅을 진류에서 steps칸 떨어진 도시까지 넓힌 상태 */
function setup(steps: number) {
  const s = createGame(SCENARIOS[0], 3, 'normal', 'caocao');
  for (const c of s.cities) c.forceId = 'caocao';
  const from = cityById(s, 'chenliu');
  Object.assign(from, { gold: 3000, food: 50000, troops: 10000, training: 80 });
  const to = reachable(s, from).find((x) => x.steps === steps)!.city;
  Object.assign(to, { gold: 100, food: 20000, troops: 5000, training: 20 });
  return { s, to: to.id, who: officersIn(s, 'chenliu').find((o) => o.forceId === 'caocao')!.id };
}
const sum = (s: GameState, k: keyof Cargo) => s.cities.reduce((a, c) => a + c[k], 0) + (s.shipments ?? []).reduce((a, x) => a + x[k], 0);

describe('수송', () => {
  it('이웃 도시에는 바로 닿고, 훈련도는 머릿수대로 섞이고, 장수는 명령을 쓰고 남는다', () => {
    const { s, to, who } = setup(1);
    const r = sendCargo(s, who, to, { gold: 1000, food: 2000, troops: 5000 });
    expect(r.ok).toBe(true);
    expect(cityById(r.state, 'chenliu')).toMatchObject({ gold: 2000, food: 48000, troops: 5000, training: 80 });
    expect(cityById(r.state, to)).toMatchObject({ gold: 1100, food: 22000, troops: 10000, training: 50 });
    expect(r.state.acted).toContain(who);
    expect(r.state.officers.find((o) => o.id === who)!.cityId).toBe('chenliu');
    expect(cityById(s, 'chenliu').gold).toBe(3000); // 원래 상태는 그대로
    expect(sendCargo(r.state, who, to, { ...none, gold: 1 }).ok).toBe(false);
  });

  it('먼 도시에는 정한 달에 닿고, 보낸 만큼만 들어온다', () => {
    const { s, to, who } = setup(3);
    let now = sendCargo(s, who, to, { gold: 700, food: 0, troops: 3000 }).state;
    for (const { key } of CARGO) expect(sum(now, key)).toBe(sum(s, key));
    let still = { ...s, acted: [who] }; // 보내지 않았을 때와 견준다
    for (let m = travelMonths(3); m > 0; m--) {
      expect(incoming(now, cityById(now, to))).toMatchObject([{ months: m }]);
      expect(cityById(now, to).troops).toBe(5000);
      now = endTurn(now);
      still = endTurn(still);
    }
    expect(now.shipments).toHaveLength(0);
    expect(cityById(now, to).troops).toBe(8000);
    expect(cityById(now, to).gold - cityById(still, to).gold).toBe(700);
    expect(now.log.some((l) => l.includes('수송대가 도착했다'))).toBe(true);
  });

  it('가던 도시를 빼앗기면 가까운 우리 도시로 들어가고, 우리 도시가 없으면 사라진다', () => {
    const { s, to, who } = setup(3);
    const sent = sendCargo(s, who, to, { ...none, troops: 3000 }).state;
    sent.shipments![0].months = 1;
    cityById(sent, to).forceId = 'dongzhuo';
    const next = endTurn(sent);
    expect(cityById(next, to).troops).toBe(5000);
    expect(next.log.some((l) => l.includes('길을 돌린'))).toBe(true);
    expect(sum(next, 'troops')).toBe(sum(sent, 'troops'));
    for (const c of sent.cities) c.forceId = 'dongzhuo';
    expect(endTurn(sent).shipments).toHaveLength(0);
  });

  it('가진 것보다 많이, 빈손으로, 이어지지 않은 곳으로는 보내지 못한다', () => {
    const { s, to, who } = setup(1);
    for (const cargo of [none, { ...none, gold: 3001 }, { ...none, gold: -5 }, { ...none, food: 1.5 }, { ...none, troops: NaN }]) {
      const r = sendCargo(s, who, to, cargo);
      expect(r.ok).toBe(false);
      expect(r.state).toBe(s);
    }
    cityById(s, to).forceId = 'dongzhuo';
    expect(sendCargo(s, who, to, { ...none, gold: 100 }).ok).toBe(false);
  });

  it('병량이 급한 우리 도시가 있으면 넉넉한 도시에서 보내라고 권하고, 그대로 보낼 수 있다', () => {
    const { s, to } = setup(1);
    s.month = 1;
    for (const c of s.cities) c.food = 200000;
    const poor = cityById(s, to);
    poor.food = foodUpkeep(poor) * 2;
    const task = cityAdvice(s, cityById(s, 'chenliu')).find((t) => t.cmd === 'transport')!;
    expect(task).toMatchObject({ target: to, urgent: true });
    const r = sendCargo(s, task.officerId, task.target!, task.cargo!);
    expect(r.ok).toBe(true);
    const fed = cityById(r.state, to);
    expect(fed.food).toBeGreaterThanOrEqual(foodUpkeep(fed) * 6);
    expect(cityAdvice(r.state, cityById(r.state, 'chenliu')).some((t) => t.cmd === 'transport')).toBe(false);
  });
});
