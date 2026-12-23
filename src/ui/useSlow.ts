// 오래 걸리는 작업만 알림: 0.5초 안에 끝나면 화면을 바꾸지 않음 (빠른 stage 마다 단추가 깜빡이지 않게)
import { useState } from 'react';

export function useSlow() {
  const [slow, setSlow] = useState(false);
  const watch = async <T,>(p: Promise<T>) => {
    const id = window.setTimeout(() => setSlow(true), 500);
    try { return await p; } finally { clearTimeout(id); setSlow(false); }
  };
  return [slow, watch] as const;
}
