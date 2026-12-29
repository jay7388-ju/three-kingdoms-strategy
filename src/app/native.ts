import { useEffect, useRef } from 'react';

/** 안드로이드 앱(android/)이 웹 화면에 넣어 주는 연결. 브라우저에서는 없다 */
interface NativeBridge { saveFile(name: string, text: string): void }
export const native = (): NativeBridge | undefined => (globalThis as unknown as { AndroidApp?: NativeBridge }).AndroidApp;

/** 손가락으로 하는 기기 (휴대폰·태블릿, 앱도) */
export const touchDevice = () => !!native() || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);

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

const GUARDS = 4;
/**
 * 휴대폰 브라우저의 뒤로 가기: 게임을 떠나는 대신 열린 창을 닫게 한다.
 * 같은 주소의 방문 기록을 몇 칸 미리 쌓아 두고, 뒤로 가기로 한 칸 줄 때마다 goBack을 부른다.
 * 크롬은 사람이 누르지 않았는데 쌓은 기록을 건너뛰므로, 화면을 누를 때 모자란 만큼 채운다.
 */
export function guardBrowserBack() {
  if (native() || !touchDevice()) return;
  const depth = () => (history.state as { tkBack?: number } | null)?.tkBack ?? 0;
  let leaving = false;
  addEventListener('click', () => {
    // 이 누름으로 창이 열릴 수 있으니 화면이 바뀐 뒤에 센다
    setTimeout(() => {
      if (stack.length) for (let d = depth() + 1; d <= GUARDS; d++) history.pushState({ tkBack: d }, '');
    }, 50);
  }, true);
  addEventListener('popstate', () => {
    if (leaving) { leaving = false; return; }
    // 닫을 것이 없으면(제목 화면) 쌓아 둔 칸을 한꺼번에 건너뛴다
    if (!goBack() && depth() > 0) { leaving = true; history.go(-depth()); }
  });
}
