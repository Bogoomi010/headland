// 오래 걸리는 작업만 알림: 0.5초 안에 끝나면 화면을 바꾸지 않음 (빠른 stage 마다 단추가 깜빡이지 않게)
import { useState } from 'react';

export function useSlow() {
  const [n, setN] = useState(0); // 0.5초를 넘긴 작업의 수: 겹친 작업 중 하나가 먼저 끝나도 나머지는 도는 중
  const watch = async <T,>(p: Promise<T>) => {
    let on = false;
    const id = window.setTimeout(() => { on = true; setN((x) => x + 1); }, 500);
    try { return await p; } finally { clearTimeout(id); if (on) setN((x) => x - 1); }
  };
  return [n > 0, watch] as const;
}
