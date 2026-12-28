// 변경 내용 패널의 미리보기: 그림(이전/지금 나란히), HTML(스크립트 없이 그리기), PDF(웹뷰 내장 보기)
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Entry } from '../lib/changes';
import { extOf } from '../sort';
import { t, tx } from '../i18n';

const TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif',
  svg: 'image/svg+xml', html: 'text/html;charset=utf-8', htm: 'text/html;charset=utf-8', pdf: 'application/pdf',
};
type PreviewKind = 'image' | 'html' | 'pdf';
function kindOf(file: string): PreviewKind | null {
  const x = extOf(file);
  if (typeof TYPES[x] !== 'string') return null; // 확장자가 constructor 여도
  return x === 'pdf' ? 'pdf' : x.startsWith('htm') ? 'html' : 'image';
}

type Src = { label: string; load: () => Promise<ArrayBuffer> };
export type PreviewData = { kind: PreviewKind; srcs: Src[] };
// 변경한 파일의 미리보기: 무엇과 무엇을 나란히 볼지. 미리보기가 없는 파일이면 undefined
// stage 됨 = 마지막 commit 과 stage된 버전, 작업 중 = stage된 버전과 작업 폴더 파일, 충돌 = 충돌 해결 메뉴의 두 선택지(sides)
export function previewOf(repo: string, e: Entry, staged: boolean, sides: { ours: string; theirs: string }): PreviewData | undefined {
  const kind = kindOf(e.file), f = e.file;
  if (!kind) return undefined;
  const blob = (rev: string, rel = f) => () => invoke<ArrayBuffer>('git_blob', { repo, rev, rel });
  const srcs: Src[] = [];
  if (e.code === 'U') {
    if (kind !== 'image' || !/^(UU|AA)$/.test(e.xy ?? '')) return undefined; // 한쪽에서 지운 파일은 설명 글로
    srcs.push({ label: sides.ours, load: blob(':2') }, { label: sides.theirs, load: blob(':3') });
  } else if (staged) {
    if (e.code !== 'A') srcs.push({ label: t('이전 (마지막 commit)'), load: blob('HEAD', e.from ?? f) }); // 이름을 바꾼 파일은 마지막 commit 에 옛 이름으로 있음
    if (e.code !== 'D') srcs.push({ label: t('지금 (commit에 포함)'), load: blob('') });
  } else {
    if (!e.untracked && e.code !== 'A') srcs.push({ label: t('이전 (stage된 버전)'), load: blob('') }); // A: git add -N 으로 이름만 올린 새 파일
    if (e.code !== 'D') srcs.push({ label: t('지금 (작업 폴더)'), load: () => invoke<ArrayBuffer>('read_repo_bytes', { repo, rel: f }) });
  }
  // HTML, PDF 는 한 화면이라 '지금' 쪽만 (지워진 파일이면 이전 쪽)
  return { kind, srcs: kind === 'image' ? srcs : srcs.slice(-1) };
}
// commit 상세와 비교 창의 그림: 이전 판과 이후 판 (b 가 '' 이면 작업 폴더). patch: 그 파일의 git diff 출력 (새 파일, 지운 파일은 있는 쪽만)
export function revPreview(repo: string, r: { file: string; from?: string }, a: string, b: string, patch: string): PreviewData | undefined {
  if (kindOf(r.file) !== 'image') return undefined;
  const blob = (rev: string, rel: string) => () => invoke<ArrayBuffer>('git_blob', { repo, rev, rel }), srcs: Src[] = [];
  const add = /^new file mode/m.test(patch), del = /^deleted file mode/m.test(patch); // 둘 다: 형식이 바뀐 파일(바로가기와 일반 파일), 양쪽이 다 있음
  if (!add || del) srcs.push({ label: t('이전'), load: blob(a, r.from ?? r.file) });
  if (!del || add) srcs.push({ label: t('이후'), load: b ? blob(b, r.file) : () => invoke<ArrayBuffer>('read_repo_bytes', { repo, rel: r.file }) });
  return { kind: 'image', srcs };
}
type Loaded = { url: string; size: number } | { err: string } | null;

const same = (a: ArrayBuffer, b: ArrayBuffer) => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  return x.every((v, i) => v === y[i]);
};
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default function Preview({ file, kind, srcs }: PreviewData & { file: string }) {
  // 불러온 결과는 어떤 파일, 대상의 것인지(sig)와 함께 둠: 파일을 바꾼 직후 첫 그림에서 이전 파일 결과(개수도 다름)를 읽지 않게
  const sig = `${file}|${srcs.map((s) => s.label).join('|')}`;
  const [st, setSt] = useState<{ sig: string; items: Loaded[] }>({ sig: '', items: [] });
  const items = st.sig === sig ? st.items : [];
  const [dims, setDims] = useState<Record<number, string>>({});
  // 보이고 있는 내용. 변경을 다시 읽을 때마다(srcs 가 새 배열) 파일도 다시 읽되, 내용이 그대로면 두어 깜빡이거나 PDF 가 첫 쪽으로 돌아가지 않게
  const shown = useRef<{ sig: string; got: ({ url: string; buf: ArrayBuffer } | null)[] }>({ sig: '', got: [] });
  const drop = () => { shown.current.got.forEach((g) => g && URL.revokeObjectURL(g.url)); shown.current = { sig: '', got: [] }; };
  useEffect(() => drop, []);
  useEffect(() => {
    let live = true;
    const put = (i: number, v: Loaded) => setSt((p) => {
      const xs = p.sig === sig ? [...p.items] : srcs.map(() => null);
      xs[i] = v;
      return { sig, items: xs };
    });
    if (shown.current.sig !== sig) {
      drop();
      shown.current.sig = sig;
      setSt({ sig, items: srcs.map(() => null) });
      setDims({});
    }
    const { got } = shown.current;
    srcs.forEach((s, i) => {
      const keep = (g: { url: string; buf: ArrayBuffer } | null) => { if (got[i]) URL.revokeObjectURL(got[i]!.url); got[i] = g; };
      s.load().then(
        (buf) => {
          if (!live || (got[i] && same(got[i]!.buf, buf))) return;
          const url = URL.createObjectURL(new Blob([buf], { type: TYPES[extOf(file)] }));
          keep({ url, buf });
          put(i, { url, size: buf.byteLength });
        },
        (e) => { if (live) { keep(null); put(i, { err: tx(String(e)) }); } },
      );
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, srcs]);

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
                    /* 그리지 못한 그림 (깨짐, 빈 파일, 받지 않은 LFS 포인터): 내용이 바뀌면 다시 읽은 결과가 이것을 덮음 */
                    onError={() => setSt((p) => ({ ...p, items: p.items.map((x) => (x && 'url' in x && x.url === url ? { err: t('그림을 열 수 없습니다. 파일이 깨졌거나 비어 있거나, Git LFS 에서 아직 받지 않은 것일 수 있습니다.') } : x)) }))}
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
