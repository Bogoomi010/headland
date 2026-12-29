// reflog 창: HEAD 가 거쳐 온 기록. reset, rebase, amend 로 branch 에서 빠진 commit 을 찾아 그 자리에서 새 branch 로 되살림
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import { relTime, type Git } from '../lib/git';
import { parseReflog, type ReflogEntry } from '../lib/changes';
import { t } from '../i18n';

type Props = {
  git: Git;
  loaded: (hash: string) => boolean; // 그 commit 이 지금 히스토리에 불려 와 있는지
  onBranch: (hash: string) => void; // 그 commit 에서 새 branch 창 열기
  onShow: (hash: string) => void; // 가운데 보기(히스토리나 섬 지도)에서 그 commit 고르기
  onCopy: (hash: string) => void;
  onClose: () => void;
};

// ponytail: 최근 300개만. 더 옛 기록이 필요해지면 "더 불러오기"를 붙일 것
const MAX = 300;

export default function ReflogDialog({ git, loaded, onBranch, onShow, onCopy, onClose }: Props) {
  const [list, setList] = useState<ReflogEntry[] | null>(null);
  const [sel, setSel] = useState(0);
  useEffect(() => {
    // --date=unix: %gd 가 HEAD@{번호} 대신 HEAD@{시각} 으로 나와 그 기록이 남은 때를 알 수 있음 (번호는 줄 순서)
    git(['log', '-g', '--date=unix', '-n', String(MAX), '--format=%H%x1f%gd%x1f%gs%x1f%s%x1e', 'HEAD'], true).then((raw) => setList(parseReflog(raw ?? '')));
  }, [git]);
  const cur = list?.[sel];
  // 목록에 포커스를 두고 화살표로 고름, Enter 는 확인 버튼과 같음
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (list?.length) box.current?.focus(); }, [list]);
  useEffect(() => { box.current?.children[sel]?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const onKey = (e: KeyboardEvent) => {
    if (!list || !cur) return;
    const to = ({ ArrowDown: sel + 1, ArrowUp: sel - 1, PageDown: sel + 10, PageUp: sel - 10, Home: 0, End: list.length - 1 } as Record<string, number>)[e.key];
    if (e.key === 'Enter') { e.preventDefault(); onBranch(cur.hash); }
    else if (to !== undefined) { e.preventDefault(); setSel(Math.max(0, Math.min(list.length - 1, to))); }
  };
  return (
    <Dialog
      title={t('reflog')}
      sub={t('HEAD 가 거쳐 온 기록')}
      width={680}
      onClose={onClose}
      onSubmit={cur ? () => onBranch(cur.hash) : undefined}
      submitLabel={t('여기에서 새 branch…')}
      extra={cur && (
        <span className="flex gap-2">
          <Button size="xs" onClick={() => onCopy(cur.hash)}>{t('SHA 복사')}</Button>
          <Button size="xs" disabled={!loaded(cur.hash)} title={loaded(cur.hash) ? undefined : t('지금 화면에 없는 commit입니다. 새 branch를 만들면 보입니다.')} onClick={() => onShow(cur.hash)}>{t('이 commit으로 이동')}</Button>
        </span>
      )}
    >
      <div className="text-small text-gray">{t('reset, rebase, amend 로 branch에서 빠진 commit도 여기에 남아 있습니다. 줄을 고르고 그 자리에서 새 branch를 만들면 되살릴 수 있습니다.')}</div>
      <div ref={box} role="listbox" aria-label="reflog" tabIndex={0} onKeyDown={onKey} className="outline-none max-h-[min(24rem,50vh)] min-h-24 flex-none overflow-y-auto rounded-btn border border-line">
        {list === null ? <div className="px-3 py-2 text-small text-gray">{t('불러오는 중…')}</div>
          : !list.length ? <div className="px-3 py-2 text-small text-gray">{t('기록이 없습니다.')}</div>
          : list.map((e, i) => (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={i === sel}
              key={i}
              onClick={() => setSel(i)}
              className={`flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left text-caption transition-colors ${i === sel ? 'bg-brand-subtle shadow-[inset_2px_0_0_var(--color-brand)]' : 'hover:bg-fill'}`}
            >
              <span className="w-8 flex-none text-right font-mono text-small text-silver">{e.n}</span>
              <span className="min-w-0 flex-1 truncate text-ink" title={`${e.action}\n${e.subject}`}>{(e.action || e.subject).replace(/\b[0-9a-f]{40,64}\b/g, (h) => h.slice(0, 7))}</span>
              <span className="flex-none text-small whitespace-nowrap text-gray">{relTime(e.time)}</span>
              <span className="flex-none font-mono text-small text-silver">{e.hash.slice(0, 7)}</span>
            </button>
          ))}
      </div>
    </Dialog>
  );
}
