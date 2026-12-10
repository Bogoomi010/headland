// blame 창: 파일의 줄마다 그 줄을 마지막으로 고친 commit(짧은 해시, 작성자, 날짜)을 왼쪽에 보여 줌. 창 전체를 덮고 Esc 나 어두운 바깥으로 닫음
// 같은 commit 이 이어지는 줄은 한 묶음: 첫 줄에만 정보를 적고 묶음마다 바탕을 번갈아 칠함. 묶음을 누르면 히스토리에서 그 commit 을 고름
import { useEffect, useMemo, useState } from 'react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import PathLabel from '../ui/PathLabel';
import { fmtDate, type Git } from '../lib/git';
import { parseBlame } from '../lib/changes';
import { t } from '../i18n';

type Props = {
  git: Git;
  file: string;
  rev: string; // '' = 작업 폴더의 지금 내용
  loaded: (hash: string) => boolean; // 그 commit 이 지금 히스토리에 불려 와 있는지
  onPick: (hash: string) => void;
  onClose: () => void;
};

const NONE = /^0+$/; // 아직 commit 하지 않은 줄

export default function BlameModal({ git, file, rev, loaded, onPick, onClose }: Props) {
  const [raw, setRaw] = useState<string | null | undefined>(undefined); // undefined = 불러오는 중, null = 실패
  useEffect(() => {
    let live = true;
    git(['blame', '--porcelain', ...(rev ? [rev] : []), '--', file], true).then((out) => { if (live) setRaw(out); });
    return () => { live = false; };
  }, [git, file, rev]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true); // 캡처 단계: 뒤에 있는 창이 같이 닫히지 않게
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const rows = useMemo(() => (raw ? parseBlame(raw) : []), [raw]);
  // 묶음 번호의 홀짝으로 바탕을 번갈아 칠함
  const band = useMemo(() => { let k = 0; return rows.map((r) => (r.first ? ++k : k) % 2 === 0); }, [rows]);
  return (
    <div data-diff-modal data-blame className="fixed inset-x-0 top-(--ga-sheet-top) bottom-0 z-30 flex animate-fade bg-black/45 p-3.5" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label="blame" className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface">
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
          <b className="flex-none text-caption">blame</b>
          <PathLabel path={file} />
          <Badge variant="neutral">{rev ? rev.slice(0, 7) : t('작업 폴더')}</Badge>
          <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        <div className="flex-1 overflow-auto font-mono text-small leading-5">
          {raw === undefined && <div className="px-4 py-3 font-sans text-gray">{t('불러오는 중…')}</div>}
          {raw === null && <div className="px-4 py-3 font-sans text-gray">{t('이 파일은 blame 을 볼 수 없습니다. 새 파일이거나, 그 commit 에 없는 파일이거나, 바이너리입니다.')}</div>}
          {raw === '' && <div className="px-4 py-3 font-sans text-gray">{t('빈 파일입니다.')}</div>}
          {/* ponytail: 줄을 모두 그림 (화면 밖 줄은 content-visibility 로 건너뜀). 수만 줄 파일에서 느리면 보이는 줄만 그리게 바꿀 것 */}
          <div className="w-max min-w-full">
            {rows.map((r, i) => {
              const none = NONE.test(r.hash);
              const can = !none && loaded(r.hash);
              return (
                <div
                  key={i}
                  style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 20px' }}
                  className={`flex ${band[i] ? 'bg-canvas' : 'bg-surface'} ${r.first && i ? 'border-t border-line' : ''}`}
                >
                  <button
                    type="button"
                    tabIndex={r.first ? 0 : -1}
                    disabled={!can}
                    onClick={() => onPick(r.hash)}
                    title={none ? t('아직 commit하지 않은 줄') : `${r.summary}\n${r.author}, ${fmtDate(r.time, true)}\n${r.hash}${can ? '' : '\n' + t('불러온 범위 밖')}`}
                    className="sticky left-0 flex w-64 flex-none items-center gap-2 border-r border-line bg-inherit px-2 text-left font-sans enabled:cursor-pointer enabled:hover:text-brand slim:w-28"
                  >
                    {r.first && (
                      <>
                        {!none && <span className="flex-none font-mono text-silver">{r.hash.slice(0, 7)}</span>}
                        <span className="min-w-0 flex-1 truncate text-ink">{none ? t('commit 안 됨') : r.author}</span>
                        {!none && <span className="flex-none text-gray slim:hidden">{fmtDate(r.time)}</span>}
                      </>
                    )}
                  </button>
                  <span className="w-12 flex-none px-2 text-right text-silver select-none">{r.n}</span>
                  <span className="pr-4 whitespace-pre text-ink">{r.text}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
