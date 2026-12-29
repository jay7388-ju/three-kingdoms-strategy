import { useBack } from '../app/native';
import type { Officer } from '../data/types';
import { GROWTH, SKILLS, STAT_NAME, expProgress, type SkillId, type StatKey } from '../game/growth';
import { cityById, forceOf, isRuler, playerForce, type GameState } from '../game/state';
import { governorOf } from '../game/governor';
import { travelText } from '../game/travel';
import { bonusText, itemsOf, ITEM_RULES, KIND_NAME } from '../game/items';
import { ageOf, deathChance } from '../game/life';
import { BOND_RULES, bondsOf } from '../game/bonds';
import { useState } from 'react';
import { Portrait } from './Portrait';
import { APT_NAME, ULT_KIND, aptitudeOf, officerGrade, ultimateOf, type AptKey } from '../game/officers';

/** 장수 정보 창: 능력치, 레벨, 특기, 전공 */
export function OfficerDialog({ state, officer: o, onClose, onGrant }: { state: GameState; officer: Officer; onClose: () => void; onGrant?: (itemId: string, toId: string) => void }) {
  useBack(true, onClose);
  const [granting, setGranting] = useState<string | null>(null);
  const items = itemsOf(state, o.id);
  const mine = o.forceId === playerForce(state).id && !o.captiveOf;
  const receivers = state.officers.filter((x) => x.forceId === o.forceId && x.id !== o.id && !x.captiveOf && itemsOf(state, x.id).length < ITEM_RULES.maxPerOfficer);
  const f = forceOf(state, o.forceId);
  // 아직 나오지 않았거나 세상을 떠난 사람, 숨어 있는 사람은 보여 주지 않는다
  const bonds = bondsOf(state, o.id).filter((bd) => bd.members.some((id) => id !== o.id && state.officers.some((x) => x.id === id && !x.hidden)));
  const age = ageOf(state, o);
  const risk = deathChance(age + 1);
  const feats = o.feats ?? { battles: 0, wins: 0, duels: 0, captures: 0 };
  const trained = (Object.keys(o.growth ?? {}) as StatKey[]).filter((k) => (o.growth![k] ?? 0) > 0)
    .sort((a, b) => (o.growth![b] ?? 0) - (o.growth![a] ?? 0));
  return (
    <div className="duel" onClick={onClose}>
      <div className="duel-box officer-box" onClick={(e) => e.stopPropagation()}>
        <div className="officer-head">
          <Portrait state={state} officer={o} width={112} />
          <div>
            <h2>{o.name}{o.courtesy && <small> 자 {o.courtesy}</small>} <span className={`grade grade-${officerGrade(o)}`} title="장수 등급 (능력치 합계나 가장 뛰어난 능력치로 정해요)">{officerGrade(o)}급</span></h2>
            <p className="small">
              {f ? f.name : '재야'}{isRuler(state, o.id) ? ' · 군주' : ''} · {cityById(state, o.cityId).name}{o.travel ? `(으)로 가는 중, ${travelText(o.travel)}` : governorOf(state, cityById(state, o.cityId))?.id === o.id ? ' 태수' : ''} · {age}세
              {!isRuler(state, o.id) && o.forceId && ` · 충성 ${o.loyalty}`}
              {risk > 0 && ` · 올해 병사 위험 ${Math.round(risk * 100)}%`}
            </p>
          </div>
        </div>

        <div className="level-row">
          <b>레벨 {o.level}</b>
          <span className="bar exp"><i style={{ width: `${expProgress(o) * 100}%` }} /></span>
          <small>{o.level >= GROWTH.maxLevel ? '최고 레벨' : `${o.exp} / ${GROWTH.expToNext(o.level)}`}</small>
        </div>

        <table className="stat-table">
          <tbody>
            {(Object.keys(STAT_NAME) as StatKey[]).map((k) => (
              <tr key={k}>
                <th>{STAT_NAME[k]}</th>
                <td><span className="bar"><i style={{ width: `${Math.min(100, o.stats[k])}%` }} /><b>{o.stats[k]}{o.itemBonus?.[k] ? <small className="plus"> (+{o.itemBonus[k]})</small> : null}</b></span></td>
                <td className="small">{trained[0] === k ? '다음에 +2' : trained[1] === k ? '다음에 +1' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="apt-row">
          <b>병종 적성</b>
          {(Object.keys(APT_NAME) as AptKey[]).map((k) => { const g = aptitudeOf(o)[k]; return <span key={k} className={`apt apt-${g}`}>{APT_NAME[k]} {g}</span>; })}
        </div>
        {ultimateOf(o.id) && <p className="ult-line"><b>필살기 ★ {ultimateOf(o.id)!.name}</b> <small>{ULT_KIND[ultimateOf(o.id)!.kind].desc} (전투마다 한 번)</small></p>}

        <h3>특기</h3>
        {o.skills.length === 0 && <p className="small">아직 없어요. 레벨 {GROWTH.skillLevels.join('·')}에 새로 익힐 수 있어요.</p>}
        <ul className="skills">
          {o.skills.map((id) => {
            const sk = SKILLS[id as SkillId];
            return sk ? <li key={id}><b>{sk.name}</b> <span className={`tag ${sk.kind === 'battle' ? '' : 'gray'}`}>{sk.kind === 'battle' ? '전투' : '내정'}</span> {sk.desc}</li> : null;
          })}
        </ul>

        {bonds.length > 0 && (
          <>
            <h3>인연</h3>
            <ul className="skills">
              {bonds.map((bd) => (
                <li key={bd.name + bd.members.join()}>
                  <b>{bd.name}</b> {bd.members.filter((id) => id !== o.id).map((id) => state.officers.find((x) => x.id === id)).filter((x) => !!x && !x.hidden)
                    .map((x) => `${x!.name} (${x!.forceId ? forceOf(state, x!.forceId)?.name : '재야'})`).join(', ')}
                </li>
              ))}
            </ul>
            <p className="small">같은 편으로 한 전장에 서면 공격 +{Math.round((BOND_RULES.attack - 1) * 100)}%. 같은 세력에 있으면 이간·회유에 잘 넘어가지 않아요.</p>
          </>
        )}

        <h3>보물 <small>{items.length} / {ITEM_RULES.maxPerOfficer}</small></h3>
        {items.length === 0 && <p className="small">없어요. 탐색으로 도시에 숨은 보물을 찾을 수 있어요.</p>}
        <ul className="skills">
          {items.map((it) => (
            <li key={it.id}>
              <b>{it.name}</b> <span className="tag gray">{KIND_NAME[it.kind]}</span> {bonusText(it.bonus)}{it.kind === 'horse' ? ', 부대 이동 +1' : ''}
              {mine && onGrant && receivers.length > 0 && <button className="mini" onClick={() => setGranting(granting === it.id ? null : it.id)}>하사</button>}
              <div className="small">{it.desc}</div>
              {granting === it.id && (
                <div className="targets">
                  <p>누구에게 내릴까요? (받은 장수 충성 +{ITEM_RULES.giftLoyalty[0]}~{ITEM_RULES.giftLoyalty[1]}{isRuler(state, o.id) ? '' : `, ${o.name} 충성 −${ITEM_RULES.takeLoyalty}`})</p>
                  {receivers.map((r) => <button key={r.id} onClick={() => { onGrant?.(it.id, r.id); setGranting(null); }}>{r.name} (충성 {isRuler(state, r.id) ? '군주' : r.loyalty}, {cityById(state, r.cityId).name})</button>)}
                </div>
              )}
            </li>
          ))}
        </ul>

        <h3>전공</h3>
        <p className="small">출전 {feats.battles} · 승리 {feats.wins} · 일기토 승리 {feats.duels} · 사로잡음 {feats.captures}</p>
        <p className="small hint">내정 명령을 하면 정치·매력·지력·통솔이, 전투에서 싸우면 무력·통솔이, 계략을 쓰면 지력이 단련돼요. 레벨이 오를 때 가장 많이 단련된 능력치가 올라요.</p>
        <div className="battle-actions"><button className="end-turn" onClick={onClose}>닫기</button></div>
      </div>
    </div>
  );
}
