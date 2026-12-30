// commit 검색 묶음: 찾는 중과 일치 수, ▲▼, 검색 칸, 검색 대상(내용, 파일, 코드). 히스토리(GraphView)와 섬 지도(IslandMap)가 함께 씀. Ctrl+F 는 검색 칸으로
// simple(심플 화면의 위 띠): 520px 보다 좁으면 돋보기 버튼 하나로 접고, 누르면 아래로 펼침. lead: 묶음 앞에 놓을 것(히스토리의 범위 선택과 개수)
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Search } from '../lib/useCommitSearch';
import Button from '../ui/Button';
import { SearchIcon } from '../ui/icons';
import Segmented from '../ui/Segmented';
import { t } from '../i18n';
import { useAway } from '../ui/useEsc';

// 칸이 400px 보다 좁을 때 위 도구 줄에서 놓이는 순서
const NARROW = (n: 2 | 3) => (n === 2 ? '@max-[400px]/top:order-2' : '@max-[400px]/top:order-3');

type Props = {
  search: Search;
  simple: boolean;
  count: number; // 불러온 commit 수 (더 오래된 commit 에서 이어 찾을 수 있을 때의 안내)
  selected: string | null; // 고른 commit: 마지막 일치를 골랐으면 Enter 가 더 찾기
  lead?: ReactNode;
  className?: string; // 심플 화면이 아닐 때의 바깥 줄
  pill?: boolean; // 묶음을 알약(ga-pill)에 담음: 섬 지도의 위 줄처럼 바다 위에 놓일 때. 바깥 칸은 자리(컨테이너 너비)만 잡고 알약은 내용만큼
};

export default function FindBar({ search, simple, count, selected, lead, className, pill }: Props) {
  const searchRef = useRef<HTMLInputElement>(null);
  // Ctrl+F: 검색창으로 (시트가 열려 있으면 무시)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      setSOpen(true);
      requestAnimationFrame(() => { searchRef.current?.focus(); searchRef.current?.select(); });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 심플 화면의 위 띠가 좁으면(520px 아래) 검색 묶음을 아이콘 하나로 접고, 누르면 아래로 펼침. 넓을 때는 sOpen 이 켜져 있어도 그대로 한 줄
  const [sOpen, setSOpen] = useState(false);
  const sbarRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useAway(sbarRef, () => setSOpen(false), sOpen);
  // 펼친 검색 묶음은 위 띠의 오른쪽에 맞추되, 왼쪽이 창에서 12px 안으로 들어오게 모자란 만큼만 오른쪽으로 옮김 (창 오른쪽에서도 12px 는 남김). 창, 위 띠, 묶음의 너비가 바뀌면 다시 잼
  useLayoutEffect(() => {
    const el = sbarRef.current, pop = popRef.current;
    if (!sOpen || !el || !pop) return;
    const root = document.documentElement;
    const place = () => {
      const right = el.getBoundingClientRect().right;
      el.style.setProperty('--pop-right', `${-Math.min(Math.max(12 + pop.offsetWidth - right, 0), root.clientWidth - 12 - right)}px`);
    };
    place(); // observer 는 그린 뒤에 불려, 그 전의 focus 가 창 밖의 입력 칸을 보이려고 화면을 옆으로 밂
    const ro = new ResizeObserver(place); // 자리만 옮기고 너비는 그대로라 되풀이해 불리지 않음
    for (const x of [el, pop, root]) ro.observe(x);
    return () => ro.disconnect();
  }, [sOpen, simple]);
  const hint = search.mode === 'text' ? t('commit 검색 — 메시지, 작성자, 해시') : search.mode === 'file' ? t('파일 경로 — 예: src/App.tsx') : t('코드 — 이 글자를 넣거나 뺀 commit');
  // Enter 가 할 일: 아직 가 보지 않은 일치가 있으면 그리로, 마지막 일치이거나 일치가 없으면 더 오래된 commit 에서 찾음
  const found = !search.more ? undefined : search.order.length && search.order[search.order.length - 1] !== selected ? t('(불러온 {n}개 중, Enter 로 이동)', { n: count }) : t('(불러온 {n}개 중, Enter 로 더 찾기)', { n: count });
  return (
    <div ref={sbarRef} className={simple ? '@container/sbar relative flex min-w-0 flex-1 items-center gap-2' : className}>
      {lead}
      {simple && (
        <span className="ml-auto hidden @max-[520px]/sbar:inline-flex">
          <Button
            size="xs"
            aria-expanded={sOpen}
            title={t('commit 검색')}
            aria-label={t('commit 검색')}
            className={search.q ? '!text-brand' : ''}
            onClick={() => { const v = !sOpen; setSOpen(v); if (v) requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true })); }}
          >
            <SearchIcon size={13} />{search.active && !search.busy && search.matches.size > 0 && <span className="font-mono">{search.matches.size}</span>}
          </Button>
        </span>
      )}
      <div
        ref={popRef}
        className={`flex min-w-0 items-center justify-end gap-2 ${simple ? `${pill ? 'ga-pill ml-auto flex-[0_1_auto] px-1.5 py-0.5' : 'flex-1'} ${sOpen
          ? '@max-[520px]/sbar:absolute @max-[520px]/sbar:top-full @max-[520px]/sbar:right-(--pop-right) @max-[520px]/sbar:z-20 @max-[520px]/sbar:mt-2 @max-[520px]/sbar:w-max @max-[520px]/sbar:max-w-[calc(100vw-24px)] @max-[520px]/sbar:flex-wrap @max-[520px]/sbar:justify-start @max-[520px]/sbar:rounded-card @max-[520px]/sbar:border @max-[520px]/sbar:border-line @max-[520px]/sbar:bg-surface @max-[520px]/sbar:p-2.5 @max-[520px]/sbar:shadow-subtle'
          : '@max-[520px]/sbar:hidden'}` : 'flex-1 @max-[480px]/top:basis-full @max-[400px]/top:contents'}`} // 400px 아래: 풀어서 검색 대상, 검색어, 일치 수를 저마다의 줄에
      >
        {search.busy && search.q.trim() && <span className={`flex-none text-small whitespace-nowrap text-gray [animation:fade_150ms_ease_300ms_backwards] ${NARROW(3)}`}>{t('찾는 중…')}</span>}
        {search.active && !search.busy && (
          <span className={`flex-none text-small whitespace-nowrap ${NARROW(3)} ${search.matches.size ? 'text-ink' : 'text-gray'}`} title={found}>{search.matches.size ? t('{n}개 일치', { n: search.matches.size }) : t('일치 없음')}</span>
        )}
        {/* 심플 화면의 위 띠는 한 줄이라 툴팁으로만. 자리가 모자라면 검색 칸보다 먼저 줄어듦 */}
        {search.active && !search.busy && !simple && found && <span className={`min-w-0 flex-[0_99_auto] truncate text-small text-gray ${NARROW(3)}`} title={found}>{found}</span>}
        <Button size="xs" className={simple ? '' : search.active ? NARROW(3) : '@max-[400px]/top:hidden'} title={t('이전 일치 (Shift+Enter)')} disabled={!search.order.length} onClick={() => search.onStep(-1)}>▲</Button>
        <Button size="xs" className={simple ? '' : search.active ? NARROW(3) : '@max-[400px]/top:hidden'} title={t('다음 일치 (Enter)')} disabled={!search.order.length && !search.more} onClick={() => search.onStep(1)}>▼</Button>
        <div className={`relative flex min-w-24 items-center ${simple ? 'flex-[1_1_10rem] max-w-44 @max-[520px]/sbar:order-first @max-[520px]/sbar:w-72 @max-[520px]/sbar:max-w-none @max-[520px]/sbar:flex-none' : `flex-[1_1_17rem] max-w-85 ${NARROW(2)} @max-[400px]/top:basis-full`}`}>
          <SearchIcon size={13} className="pointer-events-none absolute left-2.5 text-silver" />
          <input
            ref={searchRef}
            value={search.q}
            spellCheck={false}
            aria-label={t('commit 검색')}
            title={hint}
            placeholder={simple && search.mode === 'text' ? t('검색') : hint}
            onChange={(e) => search.onQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); search.onStep(e.shiftKey ? -1 : 1); }
              else if (e.key === 'Escape') { e.stopPropagation(); search.onQ(''); e.currentTarget.blur(); setSOpen(false); }
            }}
            className={`w-full rounded-btn border border-line bg-surface py-1 pl-8 text-caption text-ellipsis text-ink outline-none transition-colors placeholder:text-silver focus:border-brand ${search.q ? 'pr-7' : 'pr-2'}`}
          />
          {search.q && (
            <button
              type="button"
              title={t('검색어 지우기 (Esc)')}
              aria-label={t('검색어 지우기')}
              onClick={() => { search.onQ(''); searchRef.current?.focus(); }}
              className="absolute right-1.5 rounded-chip px-1 text-small text-gray transition-colors hover:bg-fill hover:text-ink"
            >✕</button>
          )}
        </div>
        <Segmented
          small
          label={t('검색 대상')}
          value={search.mode}
          onChange={search.onMode}
          items={[{ key: 'text', label: t('내용') }, { key: 'file', label: t('파일') }, { key: 'code', label: t('코드') }]}
        />
      </div>
    </div>
  );
}
