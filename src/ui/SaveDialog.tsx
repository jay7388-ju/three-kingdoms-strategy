import { native, useBack } from '../app/native';
import { useRef, useState } from 'react';
import { exportSave, importSave, loadGame, MANUAL_SLOTS, saveGame, saveInfo, type SaveSlot } from '../game/save';
import type { GameState } from '../game/state';

const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * 저장·불러오기 창. 저장할 때는 1~10칸 중 하나를 고르고, 불러올 때는 자동 저장도 고를 수 있다.
 * 파일로 내보내기·가져오기로 다른 기기에 옮길 수 있다.
 */
export function SaveDialog({ mode, state, onLoad, onClose, onSaved }: {
  mode: 'save' | 'load';
  state?: GameState;
  onLoad: (s: GameState) => void;
  onClose: () => void;
  onSaved?: (msg: string, ok: boolean) => void;
}) {
  useBack(true, onClose);
  const [, bump] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const slots: SaveSlot[] = mode === 'load' ? ['auto', ...MANUAL_SLOTS] : [...MANUAL_SLOTS];

  const pickSlot = (slot: SaveSlot) => {
    if (mode === 'save' && state) {
      const ok = saveGame(state, slot);
      onSaved?.(ok ? `${slot}번 칸에 저장했어요` : '저장하지 못했어요 (브라우저 저장 공간을 확인해 주세요)', ok);
      bump((n) => n + 1);
      if (ok) onClose();
      return;
    }
    const s = loadGame(slot);
    if (s) onLoad(s);
  };

  const download = () => {
    if (!state) return;
    const { name, text } = exportSave(state);
    const app = native();
    if (app) { app.saveFile(name, text); return; } // 앱에서는 어디에 저장할지 휴대폰이 묻고, 결과도 휴대폰이 알린다
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onSaved?.('파일로 내보냈어요', true);
  };

  const upload = async (f: File | undefined) => {
    if (!f) return;
    const s = importSave(await f.text());
    if (!s) { setErr('이 게임의 저장 파일이 아니거나 너무 오래된 판이에요'); return; }
    onLoad(s);
  };

  return (
    <div className="duel" onClick={onClose}>
      <div className="duel-box save-box" onClick={(e) => e.stopPropagation()}>
        <h2>{mode === 'save' ? '저장' : '불러오기'}</h2>
        <div className="save-slots">
          {slots.map((slot) => {
            const info = saveInfo(slot);
            return (
              <button key={slot} disabled={mode === 'load' && !info} onClick={() => pickSlot(slot)}>
                <b>{slot === 'auto' ? '자동 저장' : `${slot}번 칸`}</b>
                <small>{info ? `${info.force ?? ''} · ${info.year}년 ${info.month}월 · ${when(info.savedAt)}` : '비어 있음'}</small>
                {mode === 'save' && info && <em>덮어쓰기</em>}
              </button>
            );
          })}
        </div>
        <div className="battle-actions save-file">
          {mode === 'save' && <button onClick={download} title="다른 기기나 브라우저로 옮길 때 써요">파일로 내보내기</button>}
          <button onClick={() => file.current?.click()} title="내보낸 저장 파일을 불러와요">파일에서 불러오기</button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <button className="ghost-dark" onClick={onClose}>닫기</button>
        </div>
        {err && <p className="warn">{err}</p>}
      </div>
    </div>
  );
}
