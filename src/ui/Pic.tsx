// 섬 모드의 도구 그림: 지도에서 같은 일을 나타내는 섬 그림 (fetch 등대, pull 낙하산 상자, push 화물선). 섬 모드가 아니면 isle.css 가 숨김
export type PicName = 'fetch' | 'pull' | 'push' | 'changes' | 'stash' | 'branch' | 'merge' | 'tag';

export default function Pic({ of, className = '' }: { of: PicName; className?: string }) {
  return <i aria-hidden data-pic={of} className={`ga-pic ${className}`} />;
}
