import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { runCommand } from './commands';
import { grantItem, itemsOf, searchItem } from './items';
import { deathChance, newYear } from './life';
import { createGame, isRuler, officerById, playerForce } from './state';
import { executePrisoner } from './prisoners';
import { startExpedition } from './war';

const [s189, , s208] = SCENARIOS;

describe('보물', () => {
  it('처음부터 가진 보물의 능력치가 더해져 있다', () => {
    const s = createGame(s189, 1);
    const lubu = officerById(s, 'lubu');
    const base = s189.officers.find((o) => o.id === 'lubu')!.stats.war;
    expect(itemsOf(s, 'lubu').map((i) => i.id).sort()).toEqual(['chitu', 'fangtian']);
    expect(lubu.stats.war).toBe(base + 10);
    expect(lubu.itemBonus?.war).toBe(10);
  });

  it('하사하면 능력치가 옮겨 가고 받은 장수의 충성이 오른다', () => {
    let s = createGame(s208, 1, 'normal', 'liubei');
    const guanyu = officerById(s, 'guanyu'), zhaoyun = officerById(s, 'zhaoyun');
    const war0 = guanyu.stats.war, zy0 = zhaoyun.stats.war, loy0 = zhaoyun.loyalty;
    const r = grantItem(s, 'qinglong', 'zhaoyun');
    expect(r.ok).toBe(true);
    s = r.state;
    expect(officerById(s, 'guanyu').stats.war).toBe(war0 - 5);
    expect(officerById(s, 'zhaoyun').stats.war).toBe(zy0 + 5);
    expect(officerById(s, 'zhaoyun').loyalty).toBeGreaterThan(loy0);
    expect(grantItem(s, 'yitian', 'zhaoyun').ok).toBe(false); // 다른 세력의 보물
  });

  it('탐색으로 숨은 보물을 찾을 수 있다', () => {
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const s = createGame(s189, seed);
      const o = s.officers.find((x) => x.forceId === playerForce(s).id && x.cityId === 'chenliu')!;
      const r = runCommand(s, o.id, 'search');
      if (itemsOf(r.state, o.id).some((i) => i.id === 'jueying')) found = true;
    }
    expect(found).toBe(true);
    expect(typeof searchItem).toBe('function');
  });

  it('명마를 가진 장수의 부대는 한 칸 더 움직인다', () => {
    const s = startExpedition(createGame(s208, 1, 'normal', 'liubei'), 'jiangxia', 'jiangling', [
      { officerId: 'liubei', type: 'spear', troops: 3000 }, { officerId: 'zhangfei', type: 'spear', troops: 3000 }]);
    const u = (id: string) => s.battle!.units.find((x) => x.officerId === id)!;
    expect(u('liubei').moveBonus).toBe(1);
    expect(u('zhangfei').moveBonus).toBe(0);
  });

  it('처형한 포로의 보물은 우리 군주가 거둔다', () => {
    let s = createGame(s189, 1);
    const lubu = officerById(s, 'lubu');
    lubu.captiveOf = playerForce(s).id;
    lubu.cityId = 'chenliu';
    s = executePrisoner(s, 'lubu');
    expect(itemsOf(s, 'caocao').map((i) => i.id)).toContain('chitu');
  });
});

describe('나이와 수명', () => {
  it('나이가 들수록 병사 위험이 커진다', () => {
    expect(deathChance(50)).toBe(0);
    expect(deathChance(65)).toBeGreaterThan(deathChance(60));
    expect(deathChance(99)).toBeLessThanOrEqual(0.4);
  });

  it('새해에 16세가 된 인재가 재야에 숨어 나타난다', () => {
    const s0 = createGame(s189, 1);
    const s = newYear({ ...s0, year: 198, month: 1 });
    const zg = s.officers.find((o) => o.id === 'zhugeliang')!;
    expect(zg.hidden).toBe(true);
    expect(zg.forceId).toBeNull();
    expect((s.reserve ?? []).some((o) => o.id === 'zhugeliang')).toBe(false);
  });

  it('늙은 군주가 죽으면 뒤를 잇는다 (오래 돌려도 살아 있는 세력엔 군주가 있다)', () => {
    let s = createGame(s189, 3);
    for (let y = 0; y < 30; y++) {
      s = newYear({ ...s, year: 189 + y, month: 1 });
      for (const f of s.forces) if (s.cities.some((c) => c.forceId === f.id)) expect(isRuler(s, f.rulerId)).toBe(true);
    }
    expect(s.officers.some((o) => o.id === 'taoqian')).toBe(false); // 132년생: 30년 뒤엔 세상을 떴다
  });
});
