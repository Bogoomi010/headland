// 경로: 폴더는 흐리게, 파일 이름은 진하게. 폴더(끝이 /)는 이름 뒤에 / 를 붙여 표시
export default function PathLabel({ path }: { path: string }) {
  const folder = path.endsWith('/');
  const p = folder ? path.slice(0, -1) : path;
  const i = p.lastIndexOf('/');
  return (
    <span className="min-w-0 flex-1 truncate text-left" title={path}>
      {i >= 0 && <span className="text-silver">{p.slice(0, i + 1)}</span>}
      <span className="text-ink">{p.slice(i + 1) + (folder ? '/' : '')}</span>
    </span>
  );
}
