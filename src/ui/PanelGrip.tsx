/** 세운 휴대폰: 아래 창을 지도 위로 넓게 펴고 접는 손잡이 (넓은 화면에서는 보이지 않는다) */
export function PanelGrip({ wide, onWide }: { wide: boolean; onWide: (w: boolean) => void }) {
  return <button className="panel-grip" aria-expanded={wide} onClick={() => onWide(!wide)}>{wide ? '▼ 지도 보기' : '▲ 넓게 보기'}</button>;
}
