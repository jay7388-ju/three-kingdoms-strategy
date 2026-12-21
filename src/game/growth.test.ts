import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../data/scenarios';
import { runCommand } from './commands';
import { GROWTH, gainExp, initialSkills } from './growth';
import { cityById, createGame, officerById, playerForce } from './state';
import { resolveBattle, startExpedition } from './war';
import { estimateDamage, createBattle } from '../battle/battle';

const sc = SCENARIOS[0];

describe('장수 성장', () => {
  it('시작할 때 능력치에 맞는 특기를 1~3개 받는다', () => {
    const s = createGame(sc, 1);
    for (const o of s.officers) {
      expect(o.skills.length).toBeGreaterThanOrEqual(1);
      expect(o.skills.length).toBeLessThanOrEqual(3);
    }
    expect(officerById(s, 'zhangfei').skills).toContain('charge');
    expect(initialSkills(officerById(s, 'xunyu'))).toContain('farming');
  });

  it('경험치가 차면 레벨이 오르고, 가장 많이 단련한 능력치가 오른다', () => {
    const o = structuredClone(createGame(sc, 1).officers.find((x) => x.id === 'caoren')!);
    const war0 = o.stats.war, int0 = o.stats.intelligence;
    const lines = gainExp(o, GROWTH.expToNext(1), { war: 5, intelligence: 2 });
    expect(o.level).toBe(2);
    expect(o.stats.war).toBe(war0 + 2);
    expect(o.stats.intelligence).toBe(int0 + 1);
    expect(lines[0]).toMatch(/레벨 2/);
  });

  it('능력치는 100을 넘지 않고, 레벨 4에 새 특기를 익힌다', () => {
    const o = structuredClone(createGame(sc, 1).officers.find((x) => x.id === 'lubu')!);
    o.skills = o.skills.slice(0, 1);
    for (let i = 0; i < 3; i++) gainExp(o, GROWTH.expToNext(o.level), { war: 3 });
    expect(o.level).toBe(4);
    expect(o.stats.war).toBe(100 + (o.itemBonus?.war ?? 0)); // 기본 능력치는 100까지, 보물이 그 위에 더해진다
    expect(o.skills.length).toBe(2);
  });

  it('내정 명령을 하면 경험치가 쌓이고, 농정 특기는 개발을 더 올린다', () => {
    const s = createGame(sc, 4);
    const o = s.officers.find((x) => x.forceId === playerForce(s).id && x.id !== 'caocao')!;
    o.skills = [];
    const plain = runCommand(s, o.id, 'farm');
    expect(officerById(plain.state, o.id).exp).toBe(GROWTH.domesticExp);
    const s2 = structuredClone(s);
    officerById(s2, o.id).skills = ['farming'];
    const skilled = runCommand(s2, o.id, 'farm');
    const gain = (r: typeof plain) => cityById(r.state, o.cityId).agriculture - cityById(s, o.cityId).agriculture;
    expect(gain(skilled)).toBeGreaterThan(gain(plain));
  });

  it('돌격 특기는 기병 공격 피해를 올리고, 전투가 끝나면 전공과 경험치를 받는다', () => {
    const unit = (skills: string[]) => ({ officerId: 'x', name: 'x', type: 'cavalry' as const, troops: 5000, leadership: 80, war: 80, intelligence: 50, training: 60, skills });
    const b1 = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'f', cityId: 'xuchang', cityDefense: 0, attackers: [unit([])], defenders: [unit([])] });
    const b2 = createBattle({ attackerForceId: 'a', defenderForceId: 'd', fromCityId: 'f', cityId: 'xuchang', cityDefense: 0, attackers: [unit(['charge'])], defenders: [unit([])] });
    expect(estimateDamage(b2, b2.units[0], b2.units[1])).toBeGreaterThan(estimateDamage(b1, b1.units[0], b1.units[1]));

    let s = createGame(sc, 5);
    const me = playerForce(s).id;
    const o = s.officers.find((x) => x.forceId === me)!;
    s = startExpedition(s, 'chenliu', 'xuchang', [{ officerId: o.id, type: 'cavalry', troops: 3000 }]);
    s = resolveBattle({ ...s, battle: { ...s.battle!, result: 'attackerWin' } });
    const after = officerById(s, o.id);
    expect(after.feats).toEqual({ battles: 1, wins: 1, duels: 0, captures: 0 });
    expect(after.exp + (after.level - 1) * 100).toBeGreaterThanOrEqual(GROWTH.battleJoinExp + GROWTH.battleWinExp);
  });
});
