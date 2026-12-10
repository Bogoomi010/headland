// 변경 내용 패널의 미리보기: 그림(이전/지금 나란히), HTML(스크립트 없이 그리기), PDF(웹뷰 내장 보기)
import { useEffect, useState, type ReactNode } from 'react';
import { t } from '../i18n';

const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif',
  svg: 'image/svg+xml', html: 'text/html;charset=utf-8', htm: 'text/html;charset=utf-8', pdf: 'application/pdf',
};
export type PreviewKind = 'image' | 'html' | 'pdf';
const extOf = (file: string) => file.slice(file.lastIndexOf('.') + 1).toLowerCase();
/** 미리보기 가능한 파일이면 종류, 아니면 null */
export function previewKind(file: string): PreviewKind | null {
  const x = extOf(file);
  if (!TYPES[x]) return null;
  return x === 'pdf' ? 'pdf' : x.startsWith('htm') ? 'html' : 'image';
}

export type Src = { label: string; load: () => Promise<ArrayBuffer> };
type Loaded = { url: string; size: number } | { err: string } | null;

const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default function Preview({ file, kind, srcs, onError }: { file: string; kind: PreviewKind; srcs: Src[]; onError: (e: unknown) => string }) {
  // 불러온 결과는 어떤 파일, 대상의 것인지(sig)와 함께 둠: 파일을 바꾼 직후 첫 그림에서 이전 파일 결과(개수도 다름)를 읽지 않게
  const sig = `${file}|${srcs.map((s) => s.label).join('|')}`;
  const [st, setSt] = useState<{ sig: string; items: Loaded[] }>({ sig: '', items: [] });
  const items = st.sig === sig ? st.items : [];
  const [dims, setDims] = useState<Record<number, string>>({});
  useEffect(() => {
    let live = true;
    const urls: string[] = [];
    const put = (i: number, v: Loaded) => setSt((p) => {
      const xs = p.sig === sig ? [...p.items] : srcs.map(() => null);
      xs[i] = v;
      return { sig, items: xs };
    });
    setSt({ sig, items: srcs.map(() => null) });
    setDims({});
    srcs.forEach((s, i) => {
      s.load().then(
        (buf) => {
          const url = URL.createObjectURL(new Blob([buf], { type: TYPES[extOf(file)] }));
          urls.push(url);
          if (live) put(i, { url, size: buf.byteLength });
          else URL.revokeObjectURL(url);
        },
        (e) => { if (live) put(i, { err: onError(e) }); },
      );
    });
    return () => { live = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 파일, 불러올 대상이 바뀔 때만 (srcs 는 매번 새 배열)
  }, [sig]);

  const box = (it: Loaded, body: (url: string) => ReactNode) =>
    it === null ? <div className="p-6 text-center text-caption text-gray">{t('불러오는 중...')}</div>
      : 'err' in it ? <div className="p-6 text-center text-caption text-danger">{it.err}</div>
      : body(it.url);

  if (kind === 'image') {
    return (
      <div className={`grid h-full min-h-0 gap-3 p-3 font-sans ${srcs.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {srcs.map((s, i) => {
          const it = items[i] ?? null;
          return (
            <figure key={s.label} className="m-0 flex min-h-0 min-w-0 flex-col overflow-hidden rounded-btn border border-line">
              {srcs.length > 1 && <figcaption className="border-b border-line bg-canvas px-3 py-1.5 text-small font-semibold text-gray">{s.label}</figcaption>}
              <div className="flex min-h-40 flex-1 items-center justify-center overflow-auto bg-[repeating-conic-gradient(var(--color-fill)_0_25%,transparent_0_50%)] bg-[length:16px_16px] p-3">
                {box(it, (url) => (
                  <img
                    src={url}
                    alt={file}
                    onLoad={(e) => { const im = e.currentTarget; setDims((d) => ({ ...d, [i]: `${im.naturalWidth} × ${im.naturalHeight}` })); }}
                    className="max-h-full max-w-full object-contain [image-rendering:auto]"
                  />
                ))}
              </div>
              {it && 'size' in it && <div className="border-t border-line px-3 py-1 text-small text-silver">{[dims[i], kb(it.size)].filter(Boolean).join(', ')}</div>}
            </figure>
          );
        })}
      </div>
    );
  }
  // HTML 은 sandbox(스크립트, 폼, 팝업 막음), PDF 는 웹뷰 내장 보기
  const it = items[srcs.length - 1] ?? null;
  return (
    <div className="flex h-full min-h-0 flex-col font-sans">
      {kind === 'html' && <div className="border-b border-line px-4 py-1.5 text-small text-gray">{t('스크립트는 실행하지 않고, 같은 폴더의 그림이나 CSS 는 불러오지 않습니다')}</div>}
      <div className="min-h-0 flex-1 bg-white">
        {box(it, (url) => <iframe title={file} src={url} {...(kind === 'html' ? { sandbox: '' } : {})} className="h-full w-full border-0" />)}
      </div>
    </div>
  );
}
