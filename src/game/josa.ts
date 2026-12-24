/** 한국어 조사: 앞말의 받침에 맞춰 붙인다. j('여포', '을를') → '여포를' */
export function j(word: string, pair: '이가' | '을를' | '은는' | '과와' | '으로'): string {
  const last = word.charCodeAt(word.length - 1);
  const isHangul = last >= 0xac00 && last <= 0xd7a3;
  // 숫자는 읽는 소리로: 영·일·삼·육·칠·팔은 받침이 있고, 일·칠·팔은 ㄹ 받침
  const jong = isHangul ? (last - 0xac00) % 28 : { 0: 21, 1: 8, 3: 16, 6: 1, 7: 8, 8: 8 }[word.slice(-1)] ?? 0;
  if (pair === '으로') return word + (jong === 0 || jong === 8 ? '로' : '으로'); // ㄹ 받침은 '로'
  const has = jong !== 0;
  const [a, b] = { 이가: ['이', '가'], 을를: ['을', '를'], 은는: ['은', '는'], 과와: ['과', '와'] }[pair];
  return word + (has ? a : b);
}
