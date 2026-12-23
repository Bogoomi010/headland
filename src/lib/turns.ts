// 같은 것을 읽는 조회가 겹치면(파일 감시의 새로고침과 stage 뒤의 새로고침) 먼저 시작한 쪽이 늦게 끝나 새 결과를 옛것으로 덮을 수 있음.
// turn(이름) 으로 시작 순서를 받아 두고, 결과를 넣기 직전에 부름: 더 늦게 시작한 조회의 결과가 이미 들어갔으면 false (버림)
export function makeTurns() {
  const seen = new Map<string, { n: number; done: number }>();
  return (name: string) => {
    const s = seen.get(name) ?? { n: 0, done: 0 };
    seen.set(name, s);
    const me = ++s.n;
    return () => { if (me < s.done) return false; s.done = me; return true; };
  };
}
