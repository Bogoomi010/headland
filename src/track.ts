// %(upstream:track,nobracket) 텍스트 → push/pull 개수와 원격 삭제 여부
export function parseTrack(s: string): { ahead: number; behind: number; gone: boolean } {
  return {
    ahead: Number(/ahead (\d+)/.exec(s)?.[1] ?? 0),
    behind: Number(/behind (\d+)/.exec(s)?.[1] ?? 0),
    gone: /\bgone\b/.test(s),
  };
}
