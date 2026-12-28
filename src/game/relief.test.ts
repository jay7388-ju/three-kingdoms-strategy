import { describe, expect, it } from 'vitest';
import { endBattleTurn } from '../battle/battle';
import { withdraw } from '../battle/pitched';
import { SCENARIOS } from '../data/scenarios';
import { startNextPending } from './ai';
import { autoBattleKeepPlayer } from './autoplay';
import { aidSources, canSendAid, canSendRelief, chooseRelief, RELIEF, reliefDay, reliefSources, sendRelief } from './relief';
import { cityById, createGame, endTurn, officerById, type GameState } from './state';
import { expeditionFood, resolveBattle, startExpedition, type ExpeditionPick } from './war';

/** 성에 원래 있던 병사 */
const garrison = (s: GameState) => s.battle!.units.filter((u) => u.side === 'defend' && !u.homeCityId).reduce((a, u) => a + u.troops, 0);
const total = (s: GameState) => s.cities.reduce((a, c) => a + c.troops, 0);

/** 동탁의 낙양이 진류를 친다. 복양은 진류의 이웃. me가 조조면 내 방어전, 아니면 다른 세력끼리의 싸움 */
function setup(me = 'caocao', troops = 8000) {
  const s = createGame(SCENARIOS[0], 3, 'normal', me);
  const to = cityById(s, 'chenliu');
  const helper = cityById(s, to.neighbors.find((n) => n !== 'luoyang')!);
  for (const c of s.cities) c.forceId = c.id === to.id || c.id === helper.id ? 'caocao' : 'dongzhuo';
  Object.assign(to, { troops, training: 60 });
  Object.assign(helper, { troops: 12000, food: 50000, training: 60 });
  Object.assign(cityById(s, 'luoyang'), { troops: 60000, food: 90000, training: 60 });
  const team = s.officers.filter((o) => o.forceId === 'caocao');
  team.forEach((o, i) => { o.cityId = i < 2 ? helper.id : to.id; });
  const foe = s.officers.filter((o) => o.forceId === 'dongzhuo').slice(0, 2);
  for (const o of foe) o.cityId = 'luoyang';
  const attack: ExpeditionPick[] = foe.map((o) => ({ officerId: o.id, type: 'spear', troops: 10000 }));
  return { s, to: to.id, helper: helper.id, help: team.slice(0, 2).map((o) => o.id), attack };
}

describe('지원군', () => {
  it('보내면 병사·병량·명령을 쓰고, 정한 날에 전장 오른쪽 끝에 닿는다', () => {
    const { s, to, helper, help, attack } = setup();
    let g = startExpedition(s, 'luoyang', to, attack);
    expect(g.battle!.relief).toBeUndefined(); // 내 도시는 저절로 부르지 않는다
    expect(reliefSources(g, cityById(g, to)).map((x) => x.city.id)).toEqual([helper]);
    const picks: ExpeditionPick[] = [{ officerId: help[0], type: 'spear', troops: 5000 }];
    const before = cityById(g, helper);
    g = sendRelief(g, picks);
    expect(cityById(g, helper)).toMatchObject({ troops: before.troops - 5000, food: before.food - expeditionFood(5000) });
    expect(g.acted).toContain(help[0]);
    expect(canSendRelief(g, [{ officerId: help[1], type: 'spear', troops: 1000 }])).not.toBeNull(); // 한 번만

    const day = reliefDay(cityById(g, helper), cityById(g, to));
    let b = g.battle!;
    const r = { seed: 1 };
    while (b.day < day) {
      expect(b.units.some((u) => u.officerId === help[0])).toBe(false);
      b = endBattleTurn(b, r, 'defend');
    }
    const u = b.units.find((x) => x.officerId === help[0])!;
    expect(u).toMatchObject({ side: 'defend', troops: 5000, homeCityId: helper, x: b.width - 1, done: false });
    expect(b.relief).toHaveLength(0);
  });

  it('이기든 지든 남은 병사는 떠나온 도시로 돌아가고, 도착 전에 끝나도 잃지 않는다', () => {
    for (const result of ['attackerWin', 'defenderWin'] as const) for (const arrived of [false, true]) {
      const { s, to, helper, help, attack } = setup();
      let g = sendRelief(startExpedition(s, 'luoyang', to, attack), [{ officerId: help[0], type: 'archer', troops: 5000 }]);
      if (arrived) {
        g.battle!.day = RELIEF.farDays - 1;
        for (const u of g.battle!.units) u.confused = 9; // 아무도 싸우지 않게
        g = { ...g, battle: endBattleTurn(g.battle!, { seed: 1 }, 'defend') };
        g.battle!.units.find((u) => u.officerId === help[0])!.troops = 4000;
      }
      // 성을 빼앗기면 그 성의 병사 절반도 이웃으로 물러난다 (전부터 있던 규칙). 지원군은 거기에 섞여 반으로 줄지 않는다
      const fled = result === 'attackerWin' ? Math.floor(garrison(g) / 2) : 0;
      g = resolveBattle({ ...g, battle: { ...g.battle!, result } });
      expect(cityById(g, helper).troops).toBe((arrived ? 11000 : 12000) + fled);
      expect(officerById(g, help[0])).toMatchObject({ cityId: helper, forceId: 'caocao' });
      expect(cityById(g, to).forceId).toBe(result === 'attackerWin' ? 'dongzhuo' : 'caocao');
      if (result === 'defenderWin') expect(cityById(g, to).troops).toBeLessThanOrEqual(8000);
      expect(total(g)).toBeLessThanOrEqual(total(s));
      expect(g.log.some((l) => l.includes('지원군'))).toBe(true);
    }
  });

  it('무너진 지원군은 돌아오지 않고, 사로잡힌 장수는 포로 처리를 따른다', () => {
    const { s, to, helper, help, attack } = setup();
    const id = help.find((x) => !s.forces.some((f) => f.rulerId === x))!;
    const g = sendRelief(startExpedition(s, 'luoyang', to, attack), [{ officerId: id, type: 'spear', troops: 5000 }]);
    const b = g.battle!;
    b.units.push({ ...b.relief![0].unit, troops: 0, routed: true });
    b.relief = [];
    b.captured.push({ officerId: id, bySide: 'attack' });
    b.result = 'attackerWin';
    const after = resolveBattle(g);
    expect(cityById(after, helper).troops).toBe(7000 + Math.floor(garrison(g) / 2));
    const o = officerById(after, id);
    expect(cityById(after, o.cityId).forceId).toBe(o.captiveOf ?? o.forceId);
  });

  it('명령을 쓴 장수, 모자란 병사·병량, 병기, 너무 많은 부대, 둘째 날은 안 된다', () => {
    const { s, to, helper, help, attack } = setup();
    const g = startExpedition(s, 'luoyang', to, attack);
    const p = (o: Partial<ExpeditionPick> = {}): ExpeditionPick => ({ officerId: help[0], type: 'spear', troops: 3000, ...o });
    expect(canSendRelief(g, [p()])).toBeNull();
    for (const bad of [[], [p({ troops: 500 })], [p({ troops: 12001 })], [p({ troops: NaN })], [p({ type: 'ram' })], [p(), p()], [p({ officerId: attack[0].officerId })]]) expect(canSendRelief(g, bad)).not.toBeNull();
    expect(canSendRelief({ ...g, acted: [help[0]] }, [p()])).not.toBeNull();
    expect(canSendRelief({ ...g, battle: { ...g.battle!, day: 2 } }, [p()])).not.toBeNull();
    const poor = structuredClone(g);
    cityById(poor, helper).food = 10;
    expect(canSendRelief(poor, [p()])).toContain('병량');
  });

  it('다른 세력은 수비가 모자랄 때만 저절로 부르고, 한 장수는 한 달에 한 번만 나선다', () => {
    const weak = setup('dongzhuo', 4000);
    let g = startExpedition(weak.s, 'luoyang', weak.to, weak.attack);
    expect(g.battle!.relief).toHaveLength(1);
    const sent = g.battle!.relief![0].unit.officerId!;
    expect(weak.help).toContain(sent);
    expect(cityById(g, weak.helper).troops).toBeGreaterThan(0);
    g = resolveBattle({ ...g, battle: { ...g.battle!, result: 'defenderWin' } });
    expect(cityById(g, weak.helper).troops).toBe(12000);
    const again = startExpedition({ ...g, acted: [] }, 'luoyang', weak.to, weak.attack);
    expect(again.battle!.relief?.some((x) => x.unit.officerId === sent) ?? false).toBe(false);
    expect(endTurn(g).relieved).toEqual([]);

    const strong = setup('dongzhuo', 40000);
    const h = startExpedition(strong.s, 'luoyang', strong.to, strong.attack);
    expect(h.battle!.relief).toBeUndefined();
    expect(chooseRelief(h)).toEqual([]);
  });

  it('쳐들어온 전투는 첫날에 지원군을 부를 수 있는 채로 시작한다', () => {
    const { s, to, help, attack } = setup();
    const g = startNextPending({ ...s, pendingAttacks: [{ fromCityId: 'luoyang', toCityId: to, picks: attack }] });
    expect(canSendRelief(g, [{ officerId: help[0], type: 'spear', troops: 3000 }])).toBeNull();
  });

  /** 조조가 진양에서 업을 친다. 복양과 거록도 조조의 도시 */
  function assault() {
    const s = createGame(SCENARIOS[0], 3, 'normal', 'caocao');
    const ye = cityById(s, 'ye');
    const [from, ...rest] = ye.neighbors;
    for (const c of s.cities) c.forceId = ye.neighbors.includes(c.id) ? 'caocao' : 'dongzhuo';
    for (const id of ye.neighbors) Object.assign(cityById(s, id), { troops: 20000, food: 50000, training: 60 });
    Object.assign(ye, { troops: 6000, training: 60 });
    const team = s.officers.filter((o) => o.forceId === 'caocao').slice(0, 5);
    team.forEach((o, i) => { o.cityId = i < 2 ? from : i < 4 ? rest[0] : rest[1]; });
    for (const o of s.officers.filter((x) => x.forceId === 'dongzhuo')) o.cityId = 'luoyang';
    const pick = (i: number, troops = 5000): ExpeditionPick => ({ officerId: team[i].id, type: 'spear', troops });
    const aid = (i: number, troops = RELIEF.aidMaxTroops) => pick(i, troops); // 지원군 한 부대
    return { s, from, a: rest[0], b: rest[1], pick, aid, team };
  }

  it('칠 때: 목표의 다른 이웃인 내 도시마다 한 부대가 며칠 뒤 왼쪽 끝으로 온다', () => {
    const { s, from, a, b, pick, aid, team } = assault();
    expect(aidSources(s, cityById(s, from), cityById(s, 'ye')).map((x) => x.city.id).sort()).toEqual([a, b].sort());
    expect(canSendAid(s, from, 'ye', [aid(2), aid(4)])).toBeNull();
    expect(canSendAid(s, from, 'ye', [aid(2), aid(3)])).toContain('도시마다'); // 한 도시에서 둘은 안 된다
    for (const bad of [[aid(1)], [aid(2, RELIEF.aidMaxTroops + 1)], [aid(2, 500)], [{ ...aid(2), type: 'ram' as const }]]) expect(canSendAid(s, from, 'ye', bad)).not.toBeNull();
    expect(canSendAid({ ...s, acted: [team[2].id] }, from, 'ye', [aid(2)])).not.toBeNull();

    const g = startExpedition(s, from, 'ye', [pick(0)], [aid(2), aid(4)]);
    expect(cityById(g, a)).toMatchObject({ troops: 20000 - RELIEF.aidMaxTroops, food: 50000 - expeditionFood(RELIEF.aidMaxTroops) });
    expect(g.acted).toEqual(expect.arrayContaining([team[0].id, team[2].id, team[4].id]));
    let bt = g.battle!;
    for (const u of bt.units) u.confused = 9;
    while (bt.day < RELIEF.farDays) bt = endBattleTurn(bt, { seed: 1 }, 'attack');
    const came = bt.units.filter((u) => u.homeCityId);
    expect(came.map((u) => u.officerId).sort()).toEqual([team[2].id, team[4].id].sort());
    for (const u of came) { expect(u.side).toBe('attack'); expect(u.x).toBeLessThanOrEqual(2); }
    expect(new Set(bt.units.map((u) => u.id)).size).toBe(bt.units.length);
  });

  it('칠 때 온 지원군은 이기든 지든 돌아가고, 본대가 모두 무너진 채 이기면 성에 남는다', () => {
    for (const result of ['attackerWin', 'defenderWin'] as const) for (const mode of ['road', 'arrived', 'alone'] as const) {
      const { s, from, a, pick, aid, team } = assault();
      const g = startExpedition(s, from, 'ye', [pick(0)], [aid(2)]);
      const bt = g.battle!;
      if (mode !== 'road') { bt.units.push({ ...bt.aid![0].unit, troops: 2000 }); bt.aid = []; }
      if (mode === 'alone') Object.assign(bt.units[0], { troops: 0, routed: true });
      bt.result = result;
      const after = resolveBattle(g);
      const stays = mode === 'alone' && result === 'attackerWin';
      expect(cityById(after, a).troops).toBe(20000 - RELIEF.aidMaxTroops + (stays ? 0 : mode === 'road' ? RELIEF.aidMaxTroops : 2000));
      expect(officerById(after, team[2].id).cityId).toBe(stays ? 'ye' : a);
      if (result === 'attackerWin') expect(cityById(after, 'ye').troops).toBe(stays ? 2000 : 5000);
      else expect(cityById(after, from).troops).toBe(mode === 'alone' ? 15000 : 20000);
    }
  });

  it('맡긴 도시의 전투를 AI에게 맡기면 이웃한 맡긴 도시가 지원군을 보낸다. 직접 다스리는 도시의 병사는 쓰지 않는다', () => {
    for (const delegated of [true, undefined] as const) {
      const { s, to, helper, attack } = setup();
      cityById(s, to).delegated = true;
      cityById(s, helper).delegated = delegated;
      const g = autoBattleKeepPlayer(startExpedition(s, 'luoyang', to, attack));
      const came = [...g.battle!.units, ...(g.battle!.relief ?? []).map((r) => r.unit)].some((u) => u.homeCityId === helper);
      expect(came).toBe(!!delegated);
      expect(cityById(g, helper).troops).toBe(delegated ? 12000 - Math.floor((12000 * RELIEF.delegatedShare * (cityById(s, helper).neighbors.every((n) => cityById(s, n).forceId === 'caocao') ? 2 : 1)) / 100) * 100 : 12000);
    }
  });

  it('들판에서 싸울 때도 지원군이 오고, 이어지는 공성전에 함께 간다', () => {
    const { s, from, a, pick, aid, team } = assault();
    const foes = s.officers.filter((o) => o.forceId === 'dongzhuo').slice(0, 2);
    for (const o of foes) o.cityId = 'ye';
    cityById(s, 'ye').troops = 7500;
    const meets = (help: ExpeditionPick[]) => !!startExpedition(s, from, 'ye', [pick(0), pick(1)], help).battle!.pitched;
    expect(meets([])).toBe(true);
    expect(meets([aid(2), aid(4)])).toBe(false); // 지원군까지 보면 병력 차가 커서 성에서 지킨다
    let g = startExpedition(s, from, 'ye', [pick(0), pick(1)], [pick(2, 1000)]);
    let bt = g.battle!;
    expect(bt.pitched).toBeTruthy();
    for (const u of bt.units) u.confused = 9;
    while (bt.day < RELIEF.farDays) bt = endBattleTurn(bt, { seed: 1 }, 'attack');
    const id = team[2].id, at = bt.units.find((u) => u.officerId === id)!;
    expect(bt.pitched).toBeTruthy();
    expect(at).toMatchObject({ side: 'attack', homeCityId: a });
    expect(at.x).toBeLessThanOrEqual(2);
    bt = withdraw(bt);
    expect(bt.pitched).toBeUndefined();
    expect(bt.units.find((u) => u.officerId === id)).toMatchObject({ homeCityId: a, x: 2 });
    g = resolveBattle({ ...g, battle: { ...bt, result: 'attackerWin' } });
    expect(cityById(g, a).troops).toBe(20000);
    expect(officerById(g, id).cityId).toBe(a);

    // 아직 오는 중에 성으로 물러나도 잃지 않는다
    const early = withdraw(startExpedition(s, from, 'ye', [pick(0), pick(1)], [pick(2, 1000)]).battle!);
    expect(early.aid).toHaveLength(1);
  });
});
