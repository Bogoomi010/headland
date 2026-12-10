import { useSyncExternalStore } from 'react';

// CSS 미디어 조건이 지금 맞는지 (창 크기가 바뀌면 다시 그림). styles.css 의 slim, mid 와 같은 조건을 JS 에서도 알아야 할 때 씀
export function useMedia(q: string) {
  return useSyncExternalStore(
    (cb) => { const m = matchMedia(q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => matchMedia(q).matches,
  );
}
