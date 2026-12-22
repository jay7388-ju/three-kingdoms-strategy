import { useEffect, useState } from 'react';
import { playerForce, type GameState } from '../game/state';

/** 처음 하는 사람을 위한 단계별 안내. 할 일을 하면 저절로 다음으로 넘어간다 */
const KEY = 'tk-tutorial';

type Step = { id: string; title: string; text: string; next?: string; done?: (s: GameState, sel: string | null, start: GameState) => boolean; battle?: boolean };

const STEPS: Step[] = [
  { id: 'welcome', title: '천하를 향해', text: '도시를 늘려 다른 세력을 모두 꺾으면 천하통일이에요. 한 턴은 한 달이고, 장수 한 명은 한 달에 명령을 하나 할 수 있어요.', next: '시작하기' },
  { id: 'city', title: '우리 도시 고르기', text: '지도에서 우리 세력 깃발이 꽂힌 성을 눌러 보세요. 오른쪽에 도시 정보와 장수가 나와요. 지도는 끌어서 옮기고 휠로 확대해요.', done: (s, sel) => !!sel && s.cities.find((c) => c.id === sel)?.forceId === playerForce(s).id },
  { id: 'command', title: '명령 내리기', text: '도시 정보의 「성 안으로」를 누르거나 도시를 두 번 눌러 성 안에 들어가요. 논밭·시장·병영 같은 건물을 누르고 맡길 장수를 고르면 명령이 내려져요. 명령을 하나 내려 보세요.', done: (s, _sel, st) => s.acted.some((id) => s.officers.find((o) => o.id === id)?.forceId === playerForce(s).id) && s.acted.length > st.acted.length },
  { id: 'turn', title: '한 달 보내기', text: '명령을 다 내렸으면 위쪽의 붉은 「턴 종료」 도장을 눌러요. 다른 세력도 움직이고, 7월에는 병량을 거둬요.', done: (s, _sel, st) => s.month !== st.month || s.year !== st.year },
  { id: 'war', title: '출진과 외교', text: '병력이 모이면 도시 정보의 「출진」으로 이웃 도시를 쳐요. 혼자 다 상대하기 어려우면 외교 명령으로 동맹·휴전을 맺어요. 장수 이름을 누르면 능력치·특기·보물이 나와요.', next: '알겠어요' },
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

const resetTutorial = () => localStorage.setItem(KEY, '0');

/** 도움말: 규칙 요약 */
export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="duel" onClick={onClose}>
      <div className="duel-box help-box" onClick={(e) => e.stopPropagation()}>
        <h2>도움말</h2>
        <h3>목표</h3>
        <p>다른 세력의 도시를 모두 빼앗으면 천하통일. 우리 도시가 하나도 남지 않으면 멸망이에요.</p>
        <h3>내정</h3>
        <ul>
          <li>명령은 성 안에서: 도시의 「성 안으로」(또는 도시 두 번 누르기) → 건물 → 장수. 논밭=농업, 시장=상업, 병영=징병·훈련·강화, 공방=병기, 성벽=보수·개축, 관청=외교·계략·이동·포상, 주막=탐색·등용.</li>
          <li>농업 → 7월에 병량, 상업 → 매달 금. 땅마다 개발 상한이 달라요 (막대의 붉은 눈금).</li>
          <li>징병은 금과 인구로 병사를 모으고, 훈련은 전투력을 올려요. 성벽은 수비를 돕고요.</li>
          <li>탐색으로 숨은 인재와 보물을 찾고, 등용으로 재야 장수를 데려와요. 충성이 낮으면 포상해요.</li>
        </ul>
        <h3>군사</h3>
        <ul>
          <li>출진: 이웃 도시를 골라 장수마다 병과(창·기·궁)와 병력을 정해요. 병력의 4배만큼 병량이 들어요.</li>
          <li>전투는 30일. 공격군은 본성을 차지하거나 적을 모두 무너뜨리면 이기고, 버티면 수비군이 이겨요.</li>
          <li>사로잡은 장수는 등용·석방·처형할 수 있어요.</li>
        </ul>
        <h3>공성</h3>
        <ul>
          <li>성은 토성 → 석성 → 견고한 성 3단계예요. 큰 도읍과 험한 곳은 더 튼튼해요. 성 개축으로 단계를 올려요.</li>
          <li>성문·성벽을 부숴야 성 안으로 들어가요. 토성은 병기 없이도 며칠이면 뚫려요. 충차는 성문, 발석차는 멀리서 성벽에 강해요 (병기 제작).</li>
          <li>부서진 성은 다음 공격까지 남아요. 매달 조금씩 회복되고, 성벽 명령으로 빨리 고쳐요.</li>
          <li>병종 강화: 창병→장창병→극병, 기병→철기병→호표기, 궁병→장궁병→연노병. 도시마다 금으로 올리고, 높은 단계는 병량을 더 먹어요.</li>
        </ul>
        <h3>장수</h3>
        <ul>
          <li>등급 S·A·B·C: 능력치 합계나 가장 뛰어난 능력치(매력 제외)로 정해요.</li>
          <li>병종 적성 S·A·B·C: 적성이 높은 병종을 맡기면 더 세게 싸워요 (S는 공격 +15%). 출진할 때 병종 옆에 적성이 보여요.</li>
          <li>명장은 필살기가 있어요. 전투마다 한 번, 부대를 고르고 ★ 버튼으로 써요.</li>
          <li>가상 장수 20명은 새 게임마다 다른 도시에 숨어 있어요. 절반은 몇 년 뒤 소문과 함께 나타나요. 탐색으로 찾아 등용하세요.</li>
        </ul>
        <h3>편의</h3>
        <ul>
          <li>도시 창의 'AI에게 맡기기'를 켜면 턴 종료 때 남은 장수에게 AI가 내정·징병·방어 명령을 내려요.</li>
          <li>저장은 10칸이에요. 파일로 내보내 다른 기기에서 이어 할 수 있어요.</li>
          <li>전투: 이동한 뒤 행동 전이면 '이동 취소', '적 범위'로 적이 닿는 칸 보기, 적 부대를 누르면 그 부대 범위. 연출 속도는 '빠르게'로.</li>
          <li>휴대폰에서는 두 손가락으로 지도를 확대·축소해요.</li>
        </ul>
        <h3>외교</h3>
        <ul>
          <li>동맹(2년)·휴전(1년)을 맺으면 서로 공격할 수 없어요. 이간·유언비어로 적의 충성을 흔들어요.</li>
          <li>혼인: 동맹이나 휴전 중인 세력과 맺으면 5년 혼인 동맹이 돼요. 깨면 아군 충성이 더 크게 떨어져요.</li>
        </ul>
        <h3>이야기와 인연</h3>
        <ul>
          <li>조건이 맞으면 삼국지 이야기가 장면으로 나와요. 고른 답과 판세에 따라 역사와 다르게 흘러가고, 조건이 안 맞으면 아예 일어나지 않아요.</li>
          <li>의형제·부부·일가처럼 인연 있는 장수가 한 전장에 서면 공격 +10%, 같은 세력에 있으면 쉽게 배신하지 않아요. 장수 정보의 '인연'에서 볼 수 있어요.</li>
          <li>함께 세 번 이긴 아군 장수 둘은 의형제를 맺겠다고 청하기도 해요.</li>
        </ul>
        <h3>성장</h3>
        <ul>
          <li>명령과 전투로 경험치를 얻어 레벨이 오르고, 많이 쓴 능력치가 자라요. 4·8·12·16레벨에 특기를 배워요.</li>
          <li>60세가 넘으면 병으로 세상을 떠날 수 있고, 젊은 인재가 16세가 되면 나타나요.</li>
        </ul>
        <div className="battle-actions" style={{ justifyContent: 'center' }}>
          <button onClick={() => { resetTutorial(); location.reload(); }} title="처음 안내를 다시 보여 줘요 (진행은 자동 저장에서 이어져요)">안내 다시 보기</button>
          <button className="end-turn" onClick={onClose}>닫기</button>
        </div>
      </div>
    </div>
  );
}
