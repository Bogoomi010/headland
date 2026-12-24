// %(upstream:track,nobracket) 텍스트 → push/pull 개수와 원격 삭제 여부
export function parseTrack(s: string): { ahead: number; behind: number; gone: boolean } {
  return {
    ahead: Number(/ahead (\d+)/.exec(s)?.[1] ?? 0),
    behind: Number(/behind (\d+)/.exec(s)?.[1] ?? 0),
    gone: /\bgone\b/.test(s),
  };
}

// 빈 저장소를 clone 하면 git 은 아직 없는 원격 branch 를 추적한다고 적어 두고 'gone' 이라고 답함: 그 원격에서 본 branch 가 하나도 없으면 지워진 것이 아니라 push 한 적이 없는 것
export const neverPushed = (upstream: string, gone: boolean, remotes: string[]) => gone && !remotes.some((r) => r.startsWith(upstream.slice(0, upstream.indexOf('/') + 1)));
