import { nextRandom, randInt } from './random';
import { officerById, playerForce, rulerOf, type GameState } from './state';
import { releaseTo } from './war';
import { j } from './josa';
import { BOND_RULES, hasPartnerIn } from './bonds';
import { hasSkill } from './growth';
import { equip, ITEM_RULES, itemsOf } from './items';

export const prisonersOf = (s: GameState, forceId: string) => s.officers.filter((o) => o.captiveOf === forceId);

/** 등용 확률: 우리 군주의 매력이 높고, 포로의 옛 주군 충성이 낮을수록 높다 */
export function persuadeChance(s: GameState, officerId: string): number {
  const o = officerById(s, officerId);
  const ruler = rulerOf(s, playerForce(s).id);
  return Math.max(0.05, Math.min(0.9, 0.25 + (ruler.stats.charisma - 70) / 100 + (100 - o.loyalty) / 200 + (hasSkill(ruler, 'virtue') ? 0.1 : 0)
    + (hasPartnerIn(s, o.id, playerForce(s).id) ? BOND_RULES.persuadeTo : 0) + (hasPartnerIn(s, o.id, o.forceId) ? BOND_RULES.persuadeAway : 0)));
}

function log(s: GameState, msg: string) {
  s.log = [msg, ...s.log].slice(0, 80);
}

export function persuadePrisoner(state: GameState, officerId: string): { state: GameState; ok: boolean } {
  const s = structuredClone(state);
  const o = officerById(s, officerId);
  const me = playerForce(s);
  if (o.captiveOf !== me.id || o.captiveRefused) return { state, ok: false };
  if (nextRandom(s) < persuadeChance(state, officerId)) {
    o.forceId = me.id;
    o.loyalty = 55 + randInt(s, 0, 20);
    o.captiveOf = undefined;
    o.captiveRefused = undefined;
    log(s, `포로 ${j(o.name, '이가')} 우리 편이 되었다! (충성 ${o.loyalty})`);
    return { state: s, ok: true };
  }
  o.captiveRefused = true;
  log(s, `포로 ${j(o.name, '은는')} 등용을 거절했다`);
  return { state: s, ok: false };
}

export function releasePrisoner(state: GameState, officerId: string): GameState {
  const s = structuredClone(state);
  const o = officerById(s, officerId);
  releaseTo(s, o);
  log(s, `포로 ${j(o.name, '을를')} 풀어 주었다`);
  return s;
}

export function executePrisoner(state: GameState, officerId: string): GameState {
  const s = structuredClone(state);
  const o = officerById(s, officerId);
  // 처형한 포로의 보물은 우리 군주가 거둔다 (자리가 없으면 그 도시에 남는다)
  const ruler = rulerOf(s, playerForce(s).id);
  const loot = itemsOf(s, o.id);
  for (const it of loot) equip(s, it.id, itemsOf(s, ruler.id).length < ITEM_RULES.maxPerOfficer ? ruler.id : null, o.cityId);
  s.officers = s.officers.filter((x) => x.id !== officerId);
  log(s, `포로 ${j(o.name, '을를')} 처형했다${loot.length ? ` (보물 ${loot.map((x) => x.name).join(', ')} 몰수)` : ''}`);
  return s;
}
