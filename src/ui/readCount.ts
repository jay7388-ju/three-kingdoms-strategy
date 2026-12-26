/** 글자에서 숫자만 읽는다: '20,500'은 20500, 빈 칸은 0 */
export const readCount = (text: string) => Number(text.replace(/\D/g, '').slice(0, 9));
