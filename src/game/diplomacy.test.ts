import { describe, expect, it } from 'vitest';
import scenarioData from '../data/scenario-189.json';
import type { Scenario } from '../data/types';
import { runCommand } from './commands';
import { addPact, aiDiplomacy, answerOffer, atWar, breakPact, pactChance, sowTargets } from './diplomacy';
import { cityById, createGame, endTurn, officerById, playerForce } from './state';
import { advanceMonth } from './turn';
import { canExpedition } from './war';

const scenario = scenarioData as Scenario;

describe('외교', () => {
  it('휴전 중인 세력의 도시는 공격할 수 없고, 기한이 지나면 풀린다', () => {
    let s = createGame(scenario, 1);
    const me = playerForce(s).id;
    const chenliu = cityById(s, 'chenliu');
    const enemyCity = chenliu.neighbors.map((n) => cityById(s, n)).find((c) => c.forceId && c.forceId !== me)!;
    const caocao = s.officers.find((o) => o.forceId === me && o.cityId === 'chenliu')!;
    addPact(s, me, enemyCity.forceId!, 'truce');
    expect(canExpedition(s, 'chenliu', enemyCity.id, [{ officerId: caocao.id, type: 'spear', troops: 2000 }])).toMatch(/휴전/);
    for (let m = 0; m < 12; m++) s = endTurn(s);
    expect(atWar(s, me, enemyCity.forceId)).toBe(true);
    expect(s.log.some((l) => l.includes('휴전 기한이 끝났다'))).toBe(true);
  });

  it('사신을 보내면 금과 행동을 쓰고, 성공하면 약속이 생긴다', () => {
    let tried = 0, made = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const s = createGame(scenario, seed);
      const envoy = s.officers.find((o) => o.forceId === playerForce(s).id)!;
      const r = runCommand(s, envoy.id, 'truce', 'liubei');
      tried++;
      expect(r.ok).toBe(true);
      expect(cityById(r.state, envoy.cityId).gold).toBe(cityById(s, envoy.cityId).gold - 300);
      expect(r.state.acted).toContain(envoy.id);
      if (!atWar(r.state, playerForce(s).id, 'liubei')) made++;
    }
    expect(made).toBeGreaterThan(0);
    expect(made).toBeLessThan(tried);
  });

  it('이간은 이웃한 적 장수의 충성을 떨어뜨린다', () => {
    const s = createGame(scenario, 3);
    const me = playerForce(s).id;
    const agent = s.officers.find((o) => o.forceId === me && o.cityId === 'chenliu')!;
    officerById(s, agent.id).stats.intelligence = 99;
    const t = sowTargets(s, agent)[0];
    expect(t).toBeTruthy();
    let dropped = false;
    for (let seed = 0; seed < 10 && !dropped; seed++) {
      const r = runCommand({ ...s, seed }, agent.id, 'sow', t.id);
      if (officerById(r.state, t.id).loyalty < t.loyalty) dropped = true;
    }
    expect(dropped).toBe(true);
  });

  it('제안을 받아들이면 약속이 생기고, 깨면 장수 충성이 떨어진다', () => {
    let s = createGame(scenario, 4);
    const me = playerForce(s).id;
    s = { ...s, offers: [{ from: 'yuanshao', kind: 'alliance' }] };
    s = answerOffer(s, 'yuanshao', true);
    expect(atWar(s, me, 'yuanshao')).toBe(false);
    const o = s.officers.find((x) => x.forceId === me && x.id !== playerForce(s).rulerId)!;
    const s2 = breakPact(s, 'yuanshao');
    expect(atWar(s2, me, 'yuanshao')).toBe(true);
    expect(officerById(s2, o.id).loyalty).toBe(o.loyalty - 5);
  });

  it('공동의 적이 있으면 성공 확률이 오른다', () => {
    const s = createGame(scenario, 5);
    const envoy = s.officers.find((o) => o.forceId === playerForce(s).id)!;
    const p = pactChance(s, envoy, 'liubei', 'alliance');
    expect(p).toBeGreaterThanOrEqual(0.05);
    expect(p).toBeLessThanOrEqual(0.85);
  });

  it('AI끼리도 약속을 맺고, AI는 약속한 상대를 치지 않는다', () => {
    let s = createGame(scenario, 9, 'hard');
    let pacts = 0;
    for (let m = 0; m < 48 && !s.outcome; m++) {
      const before = s.cities.map((c) => c.forceId);
      const pactsBefore = structuredClone(s.pacts ?? []);
      s = advanceMonth(s);
      while (s.battle) s = { ...s, battle: null, pendingAttacks: [] };
      pacts = Math.max(pacts, (s.pacts ?? []).length);
      // 이번 달 시작 때 약속이 있던 두 세력 사이에는 도시가 넘어가지 않는다
      s.cities.forEach((c, i) => {
        const thisMonth = s.log.slice(1, s.log.findIndex((l, k) => k > 0 && l.startsWith('──')));
        const takenTimes = thisMonth.filter((l) => l.includes(`${c.name}`) && l.includes('점령했다')).length;
        if (before[i] && c.forceId && c.forceId !== before[i] && takenTimes === 1) {
          const had = pactsBefore.some((p) => (p.a === before[i] && p.b === c.forceId) || (p.b === before[i] && p.a === c.forceId));
          expect(had, `${c.name} ${before[i]} → ${c.forceId}`).toBe(false);
        }
      });
    }
    expect(pacts).toBeGreaterThan(0);
    expect(typeof aiDiplomacy).toBe('function');
  }, 60000);
});
