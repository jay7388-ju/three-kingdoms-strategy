import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { runAiForces, startNextPending } from './ai';
import { autoBattleKeepPlayer } from './autoplay';
import { DIFFICULTY } from './rules';
import { cityById, createGame, isRuler, playerForce, type GameState } from './state';
import { advanceMonth, checkOutcome } from './turn';
import { resolveBattle, startExpedition } from './war';

const scenario = scenarioData as Scenario;

/** 이긴 것으로 치고 전투를 마무리한다 */
function finishAs(s: GameState, result: 'attackerWin' | 'defenderWin') {
  return resolveBattle({ ...s, battle: { ...s.battle!, result } });
}

describe('점검: 오래 돌려도 상태가 어긋나지 않는다', () => {
  it('살아 있는 세력의 군주는 늘 자기 세력에 있고, 아군 장수는 자기 도시에 있다', () => {
    for (const seed of [3, 17, 42]) {
      let s = createGame(scenario, seed, 'hard');
      for (let m = 0; m < 96 && !s.outcome; m++) {
        s = advanceMonth(s);
        while (s.battle) {
          s = autoBattleKeepPlayer(s);
          s = resolveBattle(s);
          s = checkOutcome(s);
          if (!s.outcome) s = startNextPending(s);
        }
        for (const f of s.forces) {
          if (!s.cities.some((c) => c.forceId === f.id)) continue;
          expect(isRuler(s, f.rulerId), `${s.year}.${s.month} ${f.name} 군주`).toBe(true);
        }
        for (const o of s.officers) {
          const c = cityById(s, o.cityId);
          if (o.forceId && !o.captiveOf) expect(c.forceId, `${o.name} @ ${c.name}`).toBe(o.forceId);
          if (o.captiveOf) expect(c.forceId, `포로 ${o.name}`).toBe(o.captiveOf);
        }
      }
    }
  }, 120000);
});

describe('점검: 패배 처리', () => {
  it('이웃에 아군 도시가 없어도 멀리 있는 자기 세력 도시로 물러난다', () => {
    let s = createGame(scenario, 1);
    // 원소의 업을 조조가 친다. 업 주변 원소 도시를 모두 다른 세력으로 바꿔 이웃 피난처를 없앤다
    const ye = cityById(s, 'ye');
    for (const n of ye.neighbors) if (cityById(s, n).forceId === 'yuanshao') cityById(s, n).forceId = 'gongsunzan';
    const far = s.cities.find((c) => c.forceId === 'yuanshao' && c.id !== 'ye');
    if (!far) { cityById(s, 'beiping').forceId = 'yuanshao'; }
    const ruler = s.officers.find((o) => o.id === s.forces.find((f) => f.id === 'yuanshao')!.rulerId)!;
    ruler.cityId = 'ye';
    ye.neighbors.push('chenliu'); cityById(s, 'chenliu').neighbors.push('ye');
    s = { ...s, battle: null };
    const caocao = s.officers.find((o) => o.forceId === 'caocao')!;
    s = startExpedition(s, 'chenliu', 'ye', [{ officerId: caocao.id, type: 'spear', troops: 2000 }]);
    s = finishAs(s, 'attackerWin');
    const r = s.officers.find((o) => o.id === ruler.id)!;
    expect(r.forceId).toBe('yuanshao');
    expect(cityById(s, r.cityId).forceId).toBe('yuanshao');
  });

  it('도시를 빼앗기면 그 도시에 갇혀 있던 포로는 풀려난다', () => {
    let s = createGame(scenario, 2);
    const me = playerForce(s);
    const prisoner = s.officers.find((o) => o.forceId === 'dongzhuo' && !isRuler(s, o.id))!;
    prisoner.cityId = 'chenliu';
    prisoner.captiveOf = me.id;
    s = { ...s, pendingAttacks: [] };
    const enemy = s.cities.find((c) => c.neighbors.includes('chenliu') && c.forceId && c.forceId !== me.id)!;
    enemy.troops = 30000;
    const atk = s.officers.find((o) => o.forceId === enemy.forceId)!;
    atk.cityId = enemy.id;
    s = startExpedition(s, enemy.id, 'chenliu', [{ officerId: atk.id, type: 'spear', troops: 5000 }]);
    s = finishAs(s, 'attackerWin');
    const p = s.officers.find((o) => o.id === prisoner.id)!;
    expect(p.captiveOf).toBeUndefined();
    expect(cityById(s, p.cityId).forceId).toBe(p.forceId);
  });
});

describe('점검: 난이도', () => {
  it('유예 기간에는 AI가 플레이어 도시를 노리지 않는다', () => {
    for (const d of ['easy', 'normal'] as const) {
      let s = createGame(scenario, 5, d);
      cityById(s, 'chenliu').troops = 500; // 아주 약하게
      for (let m = 0; m < DIFFICULTY[d].graceMonths; m++) {
        s = runAiForces(s);
        expect(s.pendingAttacks.length, `${d} ${m}`).toBe(0);
        s = { ...s, monthsPlayed: s.monthsPlayed + 1, acted: [] };
      }
    }
  });
});
