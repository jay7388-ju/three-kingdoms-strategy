import { fieldRatio, SITE_INFO } from '../battle/pitched';
import { PITCHED } from '../battle/rules';
import { cityById, forceOf, type GameState } from '../game/state';
import { answerField } from '../game/war';

/** 방어 전투를 시작하기 전: 성을 나가 들판에서 맞설지, 성에서 지킬지 고른다 */
export function FieldDialog({ state, onPick }: { state: GameState; onPick: (s: GameState) => void }) {
  const b = state.battle!;
  const to = cityById(state, b.cityId);
  const sum = (side: 'attack' | 'defend') => b.units.filter((u) => u.side === side).reduce((a, u) => a + u.troops, 0);
  const good = fieldRatio(b.units) >= PITCHED.advise;
  const loot = Math.floor(sum('attack') * PITCHED.lootPerTroop);
  return (
    <div className="duel relief-wrap">
      <div className="duel-box relief field-ask">
        <h2>어디서 막을까요?</h2>
        <p>{forceOf(state, b.attackerForceId)?.name}의 병사 {sum('attack').toLocaleString()}명이 {to.name}에 쳐들어와요. 지키는 병사는 {sum('defend').toLocaleString()}명이에요.</p>
        <div className="field-ways">
          <section>
            <h3>야전 {good && <small>책사의 추천</small>}</h3>
            <p>성을 나가 들판에서 맞서요. 성벽은 없지만 거점 셋을 두고 넓게 싸워요.</p>
            <ul>
              <li>모두 물리치면 적의 병량 {loot.toLocaleString()}을 얻고 성도 상하지 않아요</li>
              <li>밀리면 성으로 물러나 공성전을 이어 가요</li>
              <li>{SITE_INFO.works.name}나 {SITE_INFO.granary.name}를 빼앗기면 공성전이 불리해져요</li>
              <li>남은 병사가 너무 적으면 성을 잃어요</li>
            </ul>
            <button className={good ? 'end-turn' : 'ghost-dark'} onClick={() => onPick(answerField(state, true))}>나가서 맞서기</button>
          </section>
          <section>
            <h3>농성 {!good && <small>책사의 추천</small>}</h3>
            <p>성벽에 기대어 지켜요. 적은 병력으로도 오래 버틸 수 있어요.</p>
            <ul>
              <li>적은 성문부터 부숴야 들어올 수 있어요</li>
              <li>부서진 성은 싸움이 끝난 뒤에도 한동안 남아요</li>
            </ul>
            <button className={good ? 'ghost-dark' : 'end-turn'} onClick={() => onPick(answerField(state, false))}>성에서 지키기</button>
          </section>
        </div>
      </div>
    </div>
  );
}
