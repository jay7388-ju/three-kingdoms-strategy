import { useEffect } from 'react';
import { toastTime } from './toastTime';

export interface ToastMsg { text: string; ok: boolean }

/** 화면 아래의 짧은 알림. 읽을 만큼 두었다가 저절로 사라지고, 누르면 바로 닫힌다 */
export function Toast({ msg, onClose }: { msg: ToastMsg | null; onClose: () => void }) {
  // onClose는 그릴 때마다 새로 만들어지므로 넣지 않는다 (넣으면 다시 그릴 때마다 시간이 처음부터 간다)
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onClose, toastTime(msg.text));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msg]);
  if (!msg) return null;
  return <div className={`toast ${msg.ok ? '' : 'bad'}`} role="status" title="누르면 닫혀요" onClick={onClose}>{msg.text}</div>;
}
