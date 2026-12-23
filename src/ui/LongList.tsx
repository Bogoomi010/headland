// 긴 목록: 앞에서부터 step 줄씩만 그리고, 끝 가까이 내리면 이어 그림.
// 무시 목록에 넣지 않은 node_modules 처럼 파일이 수만 개면, 다 그린 화면은 글자 하나 칠 때마다 0.3초씩 멈춤
// ponytail: 한 번 그린 줄은 남음. 수만 줄을 끝까지 내려 보는 일이 잦아지면 보이는 줄만 그리는 방식으로
import { useCallback, useState, type ReactNode } from 'react';

// need: 이만큼은 꼭 그림 (키보드로 고른 줄이 아직 그리지 않은 곳에 있을 때)
export default function LongList<T>({ items, row, need = 0, step = 300 }: { items: T[]; row: (x: T, i: number) => ReactNode; need?: number; step?: number }) {
  const [n, setN] = useState(step);
  const cap = Math.max(n, need);
  const end = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setN(cap + step); }, { scrollMargin: '800px' });
    io.observe(el);
    return () => io.disconnect();
  }, [cap, step]);
  return <>{items.slice(0, cap).map(row)}{items.length > cap && <div ref={end} className="h-px" />}</>;
}
