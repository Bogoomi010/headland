// 경로: 폴더는 흐리게, 파일 이름은 진하게. 폴더(끝이 /)는 이름 뒤에 / 를 붙여 표시
// 자리가 모자라면 폴더만 줄어듦(말줄임): 좁은 창에서도 파일 이름은 끝까지 보임. 이름이 칸보다 길 때만 이름도 말줄임 (폴더 자리는 첫 글자와 '…' 만큼 남김: 다 없어지면 맨 위 폴더의 파일로 보임)
// 이름 쪽은 줄지 않는 칸(flex-none)이어야 함: 줄어드는 비율만 낮추면 1px 만 줄어도 말줄임이 생겨 확장자가 잘림
// from: 이름을 바꾼 파일의 옛 경로. '옛 이름 → 새 이름' 으로 (폴더가 그대로면 옛 쪽은 이름만)
export default function PathLabel({ path, from, tip = from ? `${from} → ${path}` : path }: { path: string; from?: string; tip?: string }) {
  if (from) {
    const cut = path.lastIndexOf('/') + 1, here = from.slice(0, cut) === path.slice(0, cut) && !from.includes('/', cut);
    return (
      <span className="flex min-w-0 flex-1 gap-1.5">
        <span className="flex max-w-[45%] min-w-0 flex-[0_1_auto]"><PathLabel path={here ? from.slice(cut) : from} tip={tip} /></span>
        <span className="flex-none text-silver">→</span>
        <PathLabel path={path} tip={tip} />
      </span>
    );
  }
  const folder = path.endsWith('/');
  const p = folder ? path.slice(0, -1) : path;
  const i = p.lastIndexOf('/');
  return (
    <span className="flex min-w-0 flex-1 overflow-hidden text-left whitespace-nowrap" title={tip}>
      {i >= 0 && <span className="min-w-0 truncate text-silver">{p.slice(0, i)}</span>}
      <span className={`flex-none truncate text-ink ${i < 0 ? 'max-w-full' : 'max-w-[calc(100%-1.75rem)]'}`}>{i >= 0 && <span className="text-silver">/</span>}{p.slice(i + 1) + (folder ? '/' : '')}</span>
    </span>
  );
}
