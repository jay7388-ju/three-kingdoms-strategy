import { useBack } from '../app/native';
import { useEffect, useState } from 'react';
import { getSettings, onSettings, play, setSettings, type SoundSettings } from '../audio/sound';

/** 설정 창: 음악·효과음 크기, 화면 효과, 전투 부대 그림 */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  useBack(true, onClose);
  const [s, setS] = useState<SoundSettings>(getSettings());
  useEffect(() => onSettings(setS), []);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="duel" onClick={onClose}>
      <div className="duel-box settings-box" onClick={(e) => e.stopPropagation()}>
        <h2>설정</h2>
        <label className="set-row">
          <span>음악</span>
          <input type="range" min={0} max={1} step={0.05} value={s.music} onChange={(e) => setSettings({ music: +e.target.value })} />
          <small>{pct(s.music)}</small>
        </label>
        <label className="set-row">
          <span>효과음</span>
          <input type="range" min={0} max={1} step={0.05} value={s.sfx} onChange={(e) => setSettings({ sfx: +e.target.value })} onPointerUp={() => play('hit')} />
          <small>{pct(s.sfx)}</small>
        </label>
        <div className="set-row">
          <span>화면 효과</span>
          <div className="set-pick">
            <button className={s.fx === 'high' ? 'on' : ''} onClick={() => setSettings({ fx: 'high' })}>높음</button>
            <button className={s.fx === 'low' ? 'on' : ''} onClick={() => setSettings({ fx: 'low' })}>낮음</button>
          </div>
          <small>{s.fx === 'high' ? '안개·날씨·전환 효과' : '느린 컴퓨터용'}</small>
        </div>
        <div className="set-row">
          <span>전략 지도</span>
          <div className="set-pick">
            <button className={s.map === 'art' ? 'on' : ''} onClick={() => setSettings({ map: 'art' })}>그림</button>
            <button className={s.map === 'real' ? 'on' : ''} onClick={() => setSettings({ map: 'real' })}>실제 지형</button>
            <button className={s.map === 'ink' ? 'on' : ''} onClick={() => setSettings({ map: 'ink' })}>수묵화</button>
          </div>
          <small>{s.map === 'art' ? '정성 들인 일러스트 지도' : s.map === 'real' ? '실측 고도로 그린 산·평야' : '붓으로 그린 옛 지도'}</small>
        </div>
        <div className="set-row">
          <span>성 안 화면</span>
          <div className="set-pick">
            <button className={s.castle !== 'code' ? 'on' : ''} onClick={() => setSettings({ castle: 'art' })}>그림</button>
            <button className={s.castle === 'code' ? 'on' : ''} onClick={() => setSettings({ castle: 'code' })}>변하는 그림</button>
          </div>
          <small>{s.castle === 'code' ? '성 단계·가게·병사·논밭이 키운 만큼 그림에 보여요' : '정성 들인 한 장 그림, 숫자는 이름표에'}</small>
        </div>
        <div className="set-row">
          <span>전투 속도</span>
          <div className="set-pick">
            <button className={s.speed !== 2 ? 'on' : ''} onClick={() => setSettings({ speed: 1 })}>보통</button>
            <button className={s.speed === 2 ? 'on' : ''} onClick={() => setSettings({ speed: 2 })}>빠르게</button>
          </div>
          <small>부대 이동·공격 연출 속도</small>
        </div>
        <div className="set-row">
          <span>전투 부대</span>
          <div className="set-pick">
            <button className={s.units === 'art' ? 'on' : ''} onClick={() => setSettings({ units: 'art' })}>그림 병사</button>
            <button className={s.units === 'sprite' ? 'on' : ''} onClick={() => setSettings({ units: 'sprite' })}>도트 병사</button>
            <button className={s.units === 'token' ? 'on' : ''} onClick={() => setSettings({ units: 'token' })}>장기말</button>
          </div>
          <small>다음 전투부터</small>
        </div>
        <p className="small">소리는 모두 코드로 합성해요. 첫 클릭 뒤부터 들려요.</p>
        <button className="end-turn" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}

export function SettingsButton({ className = 'ghost' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>설정</button>
      {open && <SettingsDialog onClose={() => setOpen(false)} />}
    </>
  );
}
