import { useEffect, useRef } from 'react';

/** 안드로이드 앱(android/)이 웹 화면에 넣어 주는 연결. 브라우저에서는 없다 */
interface NativeBridge { saveFile(name: string, text: string): void }
export const native = (): NativeBridge | undefined => (globalThis as unknown as { AndroidApp?: NativeBridge }).AndroidApp;

type Handler = { run: () => void };
const stack: Handler[] = [];

/** 휴대폰의 뒤로 가기: 가장 나중에 열린 것 하나를 닫는다. 닫을 것이 없으면 false (앱이 나갈지 묻는다) */
export function goBack(): boolean {
  const top = stack.at(-1);
  top?.run();
  return !!top;
}
if (typeof window !== 'undefined') Object.assign(window, { __appBack: goBack });

/** active인 동안 뒤로 가기를 누르면 fn을 부른다 */
export function useBack(active: boolean, fn: () => void) {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  useEffect(() => {
    if (!active) return;
    const h: Handler = { run: () => latest.current() };
    stack.push(h);
    return () => { stack.splice(stack.indexOf(h), 1); };
  }, [active]);
}
