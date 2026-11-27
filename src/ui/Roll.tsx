// 숫자 넘김: 값이 바뀌면 옛 숫자는 위로 빠지고 새 숫자가 아래에서 올라옴 (styles.css 의 fx-roll-*). 처음 그릴 때는 움직이지 않음
import { useRef } from 'react';

export default function Roll({ n }: { n: number }) {
  const cur = useRef(n);
  const old = useRef<number | null>(null);
  if (cur.current !== n) { old.current = cur.current; cur.current = n; }
  return (
    <span className="relative inline-flex overflow-hidden">
      {old.current !== null && <span key={`o${n}`} aria-hidden className="fx-roll-out">{old.current}</span>}
      <span key={n} className={old.current !== null ? 'fx-roll-in' : undefined}>{n}</span>
    </span>
  );
}
