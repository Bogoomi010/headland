// 파일의 한 줄: 바뀐 부분(mark)은 hl 색으로. 아주 긴 줄은 바뀐 곳 둘레만 보여 주고 앞에 그렇다고 적음 (shownPart)
import { shownPart } from '../lib/changes';
import { t } from '../i18n';

export default function LineText({ s, mark = [0, 0], hl }: { s: string; mark?: [number, number]; hl?: string }) {
  const [from, to] = shownPart(s, mark[0]), v = s.slice(from, to), a = mark[0] - from, b = Math.min(mark[1], to) - from;
  return (
    <>
      {to - from < s.length && <span className="mr-2 rounded-chip bg-fill px-1 font-sans text-[10px] text-gray select-none">{t('긴 줄: {all}자 중 {n}자만 표시', { all: s.length.toLocaleString(), n: (to - from).toLocaleString() })}</span>}
      {from > 0 && '…'}
      {a < b ? <>{v.slice(0, a)}<span className={hl}>{v.slice(a, b)}</span>{v.slice(b)}</> : v || ' '}
      {to < s.length && '…'}
    </>
  );
}
