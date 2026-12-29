import { useEffect, useState } from 'react';
import { playerForce, type GameState } from '../game/state';

/** 처음 하는 사람을 위한 단계별 안내. 할 일을 하면 저절로 다음으로 넘어간다 */
const KEY = 'tk-tutorial';
/** 처음 안내를 다시 켠다 (화면에는 Tutorial을 새로 띄우면 나온다) */
export const resetTutorial = () => localStorage.setItem(KEY, '0');

type Step = { id: string; title: string; text: string; next?: string; done?: (s: GameState, sel: string | null, start: GameState) => boolean; battle?: boolean };

const STEPS: Step[] = [
  { id: 'welcome', title: '천하를 향해', text: '도시를 늘려 다른 세력을 모두 꺾으면 천하통일이에요. 한 턴은 한 달이고, 장수 한 명은 한 달에 명령을 하나 할 수 있어요.', next: '시작하기' },
  { id: 'city', title: '우리 도시 고르기', text: '지도에서 우리 세력 깃발이 꽂힌 성을 눌러 보세요. 오른쪽(휴대폰은 아래)에 도시 정보와 장수가 나와요. 지도는 끌어서 옮기고 휠이나 두 손가락으로 확대해요.', done: (s, sel) => !!sel && s.cities.find((c) => c.id === sel)?.forceId === playerForce(s).id },
  { id: 'command', title: '명령 내리기', text: '도시 정보의 「성 안으로」를 누르거나 도시를 두 번 눌러 성 안에 들어가요. 논밭·시장·병영 같은 건물을 누르고 맡길 장수를 고르면 명령이 내려져요. 명령을 하나 내려 보세요.', done: (s, _sel, st) => s.acted.some((id) => s.officers.find((o) => o.id === id)?.forceId === playerForce(s).id) && s.acted.length > st.acted.length },
  { id: 'turn', title: '한 달 보내기', text: '명령을 다 내렸으면 위쪽의 붉은 「턴 종료」 도장을 눌러요. 다른 세력도 움직이고, 7월에는 병량을 거둬요.', done: (s, _sel, st) => s.month !== st.month || s.year !== st.year },
  { id: 'war', title: '출진과 외교', text: '병력이 모이면 도시 정보나 성 안의 「출진」으로 이웃 도시를 쳐요. 혼자 다 상대하기 어려우면 외교 명령으로 동맹·휴전을 맺어요. 장수 이름을 누르면 능력치·특기·보물이 나와요. 무엇을 할지 모르겠으면 「책사의 조언」을, 규칙이 궁금하면 위쪽 「도움말」을 보세요.', next: '알겠어요' },
  { id: 'battle', battle: true, title: '전투', text: '아군 부대를 누르면 파란 칸으로 이동하고, 빨간 칸의 적을 공격해요. 지력이 높으면 계략, 무력이 높으면 일기토도 돼요. 창병은 기병에, 기병은 궁병에, 궁병은 창병에 강해요. 공격군은 본성을 차지하면 이겨요.', next: '싸우러 가기' },
];

export function Tutorial({ state, selected }: { state: GameState; selected: string | null }) {
  const [step, setStep] = useState<number>(() => {
    const v = localStorage.getItem(KEY);
    return v === 'done' ? -1 : Math.max(0, Number(v) || 0);
  });
  const [start, setStart] = useState(state); // 이 단계를 시작할 때의 상태
  const cur = step >= 0 ? STEPS[step] : null;

  const go = (n: number) => {
    const v = n >= STEPS.length ? -1 : n;
    localStorage.setItem(KEY, v < 0 ? 'done' : String(v));
    setStep(v);
    setStart(state);
  };

  useEffect(() => {
    if (cur?.done && cur.done(state, selected, start)) go(step + 1);
  });

  if (!cur) return null;
  // 전투 안내는 전투 화면에서만, 나머지는 지도에서만
  if (!!cur.battle !== !!state.battle) return null;
  return (
    <div className={`coach ${cur.battle ? 'in-battle' : ''}`}>
      <small>안내 {step + 1} / {STEPS.length}</small>
      <b>{cur.title}</b>
      <p>{cur.text}</p>
      <div className="coach-actions">
        {cur.next ? <button className="end-turn" onClick={() => go(step + 1)}>{cur.next}</button> : <span className="coach-wait">해 보면 다음으로 넘어가요</span>}
        <button className="coach-skip" onClick={() => go(STEPS.length)}>안내 끄기</button>
      </div>
    </div>
  );
}
