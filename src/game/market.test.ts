import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { runDelegated } from './ai';
import { cityAdvice } from './cityAdvice';
import { canCommand, runCommand } from './commands';
import { foodFor, foodShort, goldToHarvest } from './market';
import { cityById, createGame, foodUpkeep, officersIn } from './state';

/** 1월의 진류. 병량은 months달치 */
function setup(months: number, gold = 3000) {
  const s = createGame(SCENARIOS[0], 3, 'normal', 'caocao');
  const c = cityById(s, 'chenliu');
  s.month = 1;
  Object.assign(c, { gold, troops: 10000 });
  c.food = foodUpkeep(c) * months;
  return { s, c, who: officersIn(s, c.id).find((o) => o.forceId === 'caocao')!.id };
}

describe('병량 사기', () => {
  it('금을 낸 만큼 병량이 바로 들어오고 명령을 하나 쓴다', () => {
    const { s, c, who } = setup(2);
    const r = runCommand(s, who, 'buyfood', '500');
    expect(r.ok).toBe(true);
    expect(cityById(r.state, c.id)).toMatchObject({ gold: 2500, food: c.food + foodFor(500) });
    expect(r.state.acted).toContain(who);
    expect(c.gold).toBe(3000); // 원래 상태는 그대로
    expect(runCommand(r.state, who, 'buyfood', '500').ok).toBe(false);
  });

  it('가진 금보다 많이, 또는 올바르지 않은 양으로는 사지 못한다', () => {
    const { s, who } = setup(2);
    for (const bad of [undefined, '', '0', '-5', '1.5', 'abc', '3001']) {
      const r = runCommand(s, who, 'buyfood', bad);
      expect(r.ok).toBe(false);
      expect(r.state).toBe(s);
    }
    expect(canCommand(setup(2, 0).s, who, 'buyfood')).toContain('금이 없다');
  });

  it('수확까지 먹을 만큼을 셈한다', () => {
    const { s, c } = setup(2);
    expect(foodShort(s, { ...c, food: c.food + foodFor(goldToHarvest(s, c)) })).toBe(0);
    expect(goldToHarvest(s, c, 100)).toBe(100);
    s.month = 7; // 이번 달에 거둔다
    expect(goldToHarvest(s, c)).toBe(0);
  });

  it('책사는 병량이 급하고 금이 있을 때만 권하고, 그대로 살 수 있다', () => {
    const { s, c } = setup(1);
    const task = cityAdvice(s, c).find((t) => t.cmd === 'buyfood')!;
    expect(task.urgent).toBe(true);
    const r = runCommand(s, task.officerId, 'buyfood', task.target);
    expect(r.ok).toBe(true);
    expect(cityAdvice(r.state, cityById(r.state, c.id)).some((t) => t.cmd === 'buyfood')).toBe(false);
    for (const x of [setup(1, 150), setup(12)]) expect(cityAdvice(x.s, x.c).some((t) => t.cmd === 'buyfood')).toBe(false);
  });

  it('맡긴 도시도 병량이 떨어지기 전에 산다', () => {
    const { s, c } = setup(1);
    c.delegated = true;
    const after = runDelegated(s);
    expect(foodShort(after, { ...cityById(after, c.id), troops: 10000 })).toBe(0);
  });
});
