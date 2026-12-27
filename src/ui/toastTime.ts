/** 알림을 띄워 두는 시간(밀리초): 글이 길수록 오래, 4~10초 */
export const toastTime = (text: string) => Math.min(10000, Math.max(4000, 2500 + text.length * 90));
