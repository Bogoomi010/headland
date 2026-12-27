// 파일의 한 줄: 바뀐 부분(mark)은 hl 색으로. 아주 긴 줄은 바뀐 곳 둘레만 보여 주고 앞에 그렇다고 적음 (shownPart)
import { Fragment } from 'react';
import { shownPart } from '../lib/changes';
import { t } from '../i18n';

// 눈에 보이지 않는 글자: 이것만 넣거나 뺀 줄은 두 줄이 같아 보이므로 바뀐 부분에서만 이름을 붙임.
// U+200C, U+200D 는 emoji 와 페르시아 글에 늘 쓰여 뺌
const HIDDEN = /([\u000b\u000c\ufeff\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\u00ad])/;
// 진짜 글자는 그대로 두어 복사하면 원문. dir="ltr": 방향을 뒤집는 글자(U+202E 등) 뒤에서도 이름이 거꾸로 보이지 않게
const reveal = (s: string) => !HIDDEN.test(s) ? s : s.split(HIDDEN).map((p, i) => i % 2 === 0 ? p : (
  <Fragment key={i}><span dir="ltr" className="rounded-chip bg-fill px-1 font-sans text-[10px] text-gray select-none">{p === '\ufeff' ? 'BOM' : `U+${p.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`}</span>{p}</Fragment>
));

export default function LineText({ s, mark = [0, 0], hl }: { s: string; mark?: [number, number]; hl?: string }) {
  const [from, to] = shownPart(s, mark[0]), v = s.slice(from, to), a = mark[0] - from, b = Math.min(mark[1], to) - from;
  return (
    <>
      {to - from < s.length && <span className="mr-2 rounded-chip bg-fill px-1 font-sans text-[10px] text-gray select-none">{t('긴 줄: {all}자 중 {n}자만 표시', { all: s.length.toLocaleString(), n: (to - from).toLocaleString() })}</span>}
      {from > 0 && '…'}
      {a < b ? <>{v.slice(0, a)}<span className={hl}>{reveal(v.slice(a, b))}</span>{v.slice(b)}</> : v || <br />}
      {to < s.length && '…'}
    </>
  );
}
