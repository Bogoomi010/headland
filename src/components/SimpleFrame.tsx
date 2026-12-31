// 심플 화면의 위아래 테두리. 히스토리(그림)는 가운데에 그대로 두고, 조작은 전부 여기에 둠
// 위: 저장소, 브랜치, 검색(그래프가 옮겨 그림), fetch, 더 보기 / 아래: 변경, pull, push, 스태시 (commit 은 변경사항 창에서)
import { useRef, useState, type ReactNode } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { repoName, samePath, type RepoTab } from '../lib/repos';
import { relTime, type Report } from '../lib/git';
import { parseStashSubject, type Stash } from '../lib/stash';
import { inSight } from '../lib/uiMode';
import { useMenu } from '../ui/ContextMenu';
import { BranchIcon, ChangesIcon, ChevronIcon, ClockIcon, DotsIcon, FetchIcon, FolderIcon, ListIcon, RefreshIcon, StashIcon } from '../ui/icons';
import Roll from '../ui/Roll';
import Pic from '../ui/Pic';
import { t } from '../i18n';
import { useAway, useEsc } from '../ui/useEsc';
import type { Mark } from './GraphView';
import { RepoName, type CurBranch } from './TopBar';

type Net = 'fetch' | 'pull' | 'push' | 'other' | null; // other: 다른 저장소의 작업
// 버튼 모양은 같고 색만 다름: 보통(테두리), 주 동작(보라 채움: pull, push), 아이콘만(테두리 없음)
const SHAPE = 'relative flex h-8 flex-none items-center gap-1.5 rounded-chip border text-caption whitespace-nowrap transition-colors disabled:cursor-default disabled:opacity-40';
const BTN = `ga-key ${SHAPE} isle:h-9.5 isle:gap-1.75 isle:px-3 border-line bg-surface px-2.5 text-ink enabled:hover:border-silver`;
const PRIMARY = `ga-key ${SHAPE} isle:h-9.5 isle:gap-1.75 isle:px-3 border-transparent bg-brand px-2.5 font-medium text-white enabled:hover:bg-brand-dark`;
const GHOST = `ga-key ${SHAPE} isle:h-9.5 isle:px-2.75 border-transparent px-2 text-ink enabled:hover:bg-fill`;
const SMALL = 'flex-none rounded-chip border border-line px-2 py-0.5 text-small transition-colors hover:border-silver'; // 글자색은 쓰는 곳에서
const BAR = <i aria-hidden className="mx-1 h-5.5 w-px flex-none bg-line isle:hidden" />;
// 위, 아래 띠가 좁을 때 버튼 글자를 숨김 (아이콘만 남음)
const HIDE_TOP = '@max-[640px]/top:hidden';
const HIDE_BOT = '@max-[600px]/bot:hidden';
const NO_NAME = '@max-[460px]/top:group-has-[[data-find]:not(:empty)]/head:hidden';

// 버튼에 붙어 열리는 목록: 바깥을 누르거나 Esc 로 닫힘
function usePop() {
  const [on, setOn] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useAway(box, () => setOn(false), on);
  // 찾는 글자가 든 검색 칸에서 누른 Esc 는 그 칸이 받음 (글자만 지우고 목록은 그대로)
  useEsc((e) => { if (e.target instanceof HTMLInputElement && e.target.type === 'search' && e.target.value) return false; setOn(false); }, on);
  return { on, setOn, box };
}

// 그래프의 동그라미와 같은 모양 (버튼 앞에 붙여 어느 커밋이 움직이는지 알림)
function Glyph({ mark }: { mark: Mark }) {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden className="flex-none">
      {mark === 'u' && <><circle cx={8} cy={8} r={6.5} fill="none" stroke="currentColor" strokeWidth={1.3} /><circle cx={8} cy={8} r={3.4} fill="currentColor" /></>}
      {mark !== 'u' && <circle cx={8} cy={8} r={mark === 'w' ? 5.5 : 4.5} fill="none" stroke="currentColor" strokeWidth={1.8} strokeDasharray="2.6 2.2" />}
    </svg>
  );
}

// 저장소 한 줄: 왼쪽 네모(열린 저장소는 첫 글자, 최근은 시계), 이름과 경로 두 줄, 오른쪽에 현재 표시 또는 x
function RepoRow({ name, path, kind, onPick, onX, xLabel }: { name: string; path: string; kind: 'cur' | 'open' | 'recent'; onPick: () => void; onX?: () => void; xLabel?: string }) {
  const cur = kind === 'cur';
  return (
    <div ref={cur ? inSight : undefined} role="menuitem" tabIndex={0} title={path} onClick={onPick} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onPick(); }} className={`flex cursor-pointer items-center gap-2.5 rounded-chip border px-2 py-1.5 transition-colors ${cur ? 'border-brand bg-brand-subtle' : 'border-transparent hover:bg-fill'}`}>
      <span className={`grid size-7.5 flex-none place-items-center rounded-chip text-caption font-bold ${cur ? 'bg-brand text-white' : kind === 'recent' ? 'border border-dashed border-line text-silver' : 'bg-fill text-gray'}`}>
        {kind === 'recent' ? <ClockIcon /> : (name[0] ?? '?').toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <RepoName path={path} name={name} className="text-caption font-bold" />
        <span dir="rtl" className="block truncate text-left font-mono text-small text-silver"><bdi dir="ltr">{path}</bdi></span>
      </span>
      {cur && <span className="flex-none rounded-badge bg-brand px-2 text-[11px] leading-5 font-semibold text-white">{t('현재')}</span>}
      <button type="button" aria-label={xLabel} title={xLabel} onClick={(e) => { e.stopPropagation(); onX?.(); }} className="grid size-6 flex-none place-items-center rounded-chip text-silver transition-colors hover:bg-fill hover:text-ink">×</button>
    </div>
  );
}

type TopProps = {
  tabs: RepoTab[];
  active: string; // '' = 시작 화면
  recent: string[];
  cur: CurBranch | null;
  onOpen: (path: string) => void;
  onClose: (path: string) => void;
  onRemoveRecent: (path: string) => void;
  onStart: () => void; // 시작 화면으로 (클론은 거기서)
  report: Report;
  watching: boolean;
  onReload: () => void;
  onFetch: () => void;
  fetchCmd: string; // fetch 단추가 실행할 명령
  noRemote?: string; // 등록된 원격이 없어 fetch 할 수 없는 까닭
  net: Net;
  netWhy: string; // 원격 작업이 도는 동안 단추를 막는 까닭 ('' = 없음)
  onMore: (at: { clientX: number; clientY: number }) => void;
  setBar: (el: HTMLElement | null) => void; // 검색 묶음이 그려질 자리
  branches: ReactNode; // 브랜치 목록 (브랜치 지도)
};

export function SimpleTop(p: TopProps) {
  const repo = usePop(), br = usePop();
  const [path, setPath] = useState('');
  const curTab = p.active ? p.tabs.find((x) => samePath(x.path, p.active)) : undefined;
  const recent = p.recent.filter((r) => !p.tabs.some((x) => samePath(x.path, r)));
  const pick = (f: () => void) => { repo.setOn(false); f(); };
  const pickFolder = async () => {
    repo.setOn(false);
    try {
      const d = await open({ directory: true, multiple: false, title: t('저장소 폴더 선택') });
      if (typeof d === 'string') p.onOpen(d);
    } catch (e) { p.report(String(e), true); }
  };
  const openPath = () => { if (path.trim()) pick(() => { p.onOpen(path); setPath(''); }); };
  return (
    // 좁으면(@max-[640px]/top) 버튼 글자를 숨기고 저장소 이름과 branch 이름은 줄여서 보임. 더 좁으면(@max-[460px]/top, 탐색기에 붙인 패널) 검색이 있는 히스토리에서는 이름도 숨겨 아이콘만 남김 (이름은 툴팁)
    <header className="group/head @container/top relative flex h-12 isle:pointer-events-none isle:[&>*:not(:empty)]:pointer-events-auto min-w-0 items-center gap-2 px-3 isle:z-5 isle:items-start isle:gap-2.25 isle:px-3.5 isle:pt-1.25 isle:has-[[aria-expanded=true]]:z-21">
      {p.net && <div aria-hidden className="fx-progress" />}
      <div ref={repo.box} className="relative flex min-w-0 flex-[0_1_auto]">
        <button type="button" aria-haspopup="true" aria-expanded={repo.on} title={curTab?.path ?? t('저장소 열기')} onClick={() => repo.setOn((v) => !v)} className={`${BTN} max-w-64 min-w-0 shrink! font-semibold @max-[640px]/top:max-w-36`}>
          <FolderIcon size={14} className="text-gray" />
          <span className={`truncate ${NO_NAME}`}>{curTab?.name ?? t('저장소 열기')}</span>
          {p.tabs.length > 0 && <span className="flex-none font-normal text-silver @max-[640px]/top:hidden">{p.tabs.length}</span>}
          <ChevronIcon size={12} className={`text-gray transition-transform ${repo.on ? '-rotate-90' : 'rotate-90'}`} />
        </button>
        {repo.on && (
          <div role="menu" className="fx-pop origin-top-left absolute top-full left-0 z-21 mt-1.5 flex max-h-[calc(100vh-6rem)] w-88 max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-card border border-line bg-surface shadow-subtle">
            <div className="min-h-0 overflow-y-auto p-1.5">
              {p.tabs.length > 0 && <div className="px-2 pt-1 pb-1 text-[11px] text-silver">{t('열린 저장소')} {p.tabs.length}</div>}
              {p.tabs.map((tab) => {
                const on = samePath(tab.path, p.active);
                return <RepoRow key={tab.path} name={tab.name} path={tab.path} kind={on ? 'cur' : 'open'} onPick={() => pick(() => { if (!on) p.onOpen(tab.path); })} onX={() => pick(() => p.onClose(tab.path))} xLabel={t('{name} 닫기', { name: tab.name })} />;
              })}
              {recent.length > 0 && <div className="px-2 pt-2.5 pb-1 text-[11px] text-silver">{t('최근 저장소')}</div>}
              {recent.map((r) => <RepoRow key={r} name={repoName(r)} path={r} kind="recent" onPick={() => pick(() => p.onOpen(r))} onX={() => p.onRemoveRecent(r)} xLabel={t('목록에서 제거')} />)}
            </div>
            <div className="flex-none border-t border-line bg-canvas p-2.5">
              <div className="flex gap-2">
                <button type="button" onClick={pickFolder} className={`${BTN} flex-1! justify-center`}><FolderIcon size={14} />{t('저장소 열기')}</button>
                <button type="button" onClick={() => pick(p.onStart)} className={`${BTN} flex-1! justify-center`}>+ {t('clone')}</button>
              </div>
              <div className="mt-2 flex gap-1.5">
                <input value={path} spellCheck={false} placeholder={t('경로 직접 입력')} onChange={(e) => setPath(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') openPath(); }} className="h-8 min-w-0 flex-1 rounded-chip border border-line bg-surface px-2.5 isle:h-9.5 font-mono text-small text-ink outline-none placeholder:font-sans placeholder:text-silver focus:border-brand" />
                <button type="button" onClick={openPath} className={BTN}>{t('열기')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
      {p.active && p.cur && (
        <div ref={br.box} className="relative flex min-w-0 flex-[0_1_auto]">
          <button type="button" aria-haspopup="true" aria-expanded={br.on} title={p.cur.name} onClick={() => br.setOn((v) => !v)} className={`${BTN} max-w-60 min-w-0 shrink! @max-[640px]/top:max-w-36`}>
            <span style={{ color: p.cur.color }} className="flex flex-none"><BranchIcon size={14} /></span>
            <span data-pill-name className={`truncate ${NO_NAME}`}>{p.cur.name}</span>
            <ChevronIcon size={12} className={`text-gray transition-transform ${br.on ? '-rotate-90' : 'rotate-90'}`} />
          </button>
          {br.on && <div className="fx-pop origin-top-left absolute top-full left-0 z-21 mt-1.5 flex max-h-[min(70vh,100vh-6rem)] flex-col overflow-hidden rounded-card border border-line bg-surface shadow-subtle">{p.branches}</div>}
        </div>
      )}
      {/* 이름이 길어도 접힌 검색 아이콘과 범위 칸의 자리는 남김 (@container 는 내용 너비가 0 이라 최소 너비를 정해 둠) */}
      {p.active && <div ref={p.setBar} data-find="" className="flex min-w-0 flex-1 items-center justify-end isle:h-9.5 @min-[460px]/top:not-empty:min-w-32" />}
      {p.active && (
        <>
          {BAR}
          {!p.watching && <button type="button" title={t('실시간 감시가 꺼져 있어 직접 새로고침합니다')} onClick={p.onReload} className={BTN}><RefreshIcon size={15} /><span className={HIDE_TOP}>{t('새로고침')}</span></button>}
          <button type="button" title={p.netWhy || p.noRemote || p.fetchCmd} disabled={!!p.netWhy || !!p.noRemote} aria-busy={p.net === 'fetch'} onClick={p.onFetch} className={BTN}>
            <Pic of="fetch" />{p.net === 'fetch' ? <span className="fx-spin text-brand isle:hidden!" /> : <FetchIcon size={15} className="isle:hidden" />}<span className={HIDE_TOP}>{t('fetch')}</span>
          </button>
          <button type="button" aria-label={t('더 보기')} title={t('더 보기')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); p.onMore({ clientX: r.left, clientY: r.bottom + 6 }); }} className={GHOST}><DotsIcon /></button>
        </>
      )}
    </header>
  );
}

type BottomProps = {
  changeN: number;
  onChanges: () => void; // 변경사항 창 (파일 상태, stage, unstage, 변경 내용, commit)
  onStash: () => void;
  stashWhy: string; // 새 stash 를 만들 수 없는 까닭 ('' = 할 수 있음)
  stashes: Stash[];
  onStashOp: (op: 'apply' | 'drop', s: Stash) => void;
  onStashSheet: () => void; // 스태시의 파일과 변경 내용 보기
  track: { upstream: string; ahead: number; behind: number; gone: boolean } | null; // 현재 브랜치 원격 추적 (분리된 HEAD 면 null)
  pushWhy: string; // push 할 수 없는 까닭 ('' = 할 수 있음)
  pullWhy: string; // 지금 pull 할 수 없는 까닭 ('' = 할 수 있음)
  onPull: () => void;
  onPush: () => void;
  net: Net;
  netWhy: string; // 원격 작업이 도는 동안 단추를 막는 까닭 ('' = 없음)
  status: string;
  down?: boolean; // 가로 띠(창 맨 위에 놓임): stash 목록을 아래로 엶
};

// 왼쪽: 변경, pull, push / 가운데: 상태 글 / 오른쪽: stash, stash 목록. commit 은 변경사항 창에서 함
export function SimpleBottom(p: BottomProps) {
  const st = usePop();
  const [openMenu, menu] = useMenu();
  return (
    // 좁으면(@max-[600px]/bot) 버튼 글자를 숨기고 아이콘과 개수만 남김 (이름은 툴팁)
    // relative z-20 bg-canvas: 변경 창(z-10)이 이 줄 뒤에서 올라오게
    <footer className={`@container/bot relative z-20 flex isle:pointer-events-none isle:[&>*:not([data-status-line])]:pointer-events-auto min-w-0 items-center gap-2 bg-canvas px-3 py-3 isle:gap-2.25 isle:bg-transparent isle:px-3.5 ${p.down ? 'isle:pt-2.25 isle:pb-2.25' : 'isle:pt-2 isle:pb-4'}`}>
      <button type="button" data-act="changes" title={t('변경사항: stage, diff, commit')} onClick={p.onChanges} className={BTN}><Pic of="changes" /><ChangesIcon size={15} className="isle:hidden" /><span className={HIDE_BOT}>{t('변경')}</span>{p.changeN > 0 && <Roll n={p.changeN} />}</button>
      <button type="button" data-act="pull" disabled={!!p.netWhy || !!p.pullWhy} aria-busy={p.net === 'pull'} title={p.netWhy || p.pullWhy || (p.track ? `git pull (${p.track.upstream})` : 'git pull')} onClick={p.onPull} className={PRIMARY}>
        <Pic of="pull" />{p.net === 'pull' ? <span className="fx-spin isle:hidden!" /> : <span className="flex isle:hidden"><Glyph mark="i" /></span>}<span className={HIDE_BOT}>{t('pull')}</span>{!!p.track?.behind && <span className="ga-count"><Roll n={p.track.behind} /></span>}
      </button>
      <button type="button" data-act="push" disabled={!!p.netWhy || !!p.pushWhy} aria-busy={p.net === 'push'} title={p.netWhy || p.pushWhy || (p.track?.upstream && !p.track.gone ? `git push (${p.track.upstream})` : t('추적 중인 원격 branch가 없습니다. 누르면 push할 곳을 고릅니다.'))} onClick={p.onPush} className={`ga-go ${PRIMARY}`}>
        <Pic of="push" />{p.net === 'push' ? <span className="fx-spin isle:hidden!" /> : <span className="flex isle:hidden"><Glyph mark="u" /></span>}<span className={HIDE_BOT}>{t('push')}</span>{!!p.track?.ahead && <span className="ga-count"><Roll n={p.track.ahead} /></span>}
      </button>
      <span data-status-line className="min-w-0 flex-1 px-1 text-small leading-snug text-gray">{p.status && <span className="ga-pill line-clamp-2 break-words isle:w-fit isle:max-w-full isle:px-3 isle:py-1">{p.status}</span>}</span>
      <button type="button" data-act="stash" disabled={!p.changeN || !!p.stashWhy} title={p.stashWhy || (p.changeN ? 'git stash push --include-untracked' : t('stash할 변경이 없습니다'))} onClick={p.onStash} className={BTN}><Pic of="stash" /><StashIcon size={15} className="isle:hidden" /><span className={HIDE_BOT}>{t('stash')}</span></button>
      <div ref={st.box} className="relative flex flex-none">
        <button type="button" data-act="stash-list" aria-haspopup="true" aria-expanded={st.on} title={t('stash 목록')} onClick={() => st.setOn((v) => !v)} className={BTN}><ListIcon size={15} /><span className={HIDE_BOT}>{t('stash 목록')}</span>{p.stashes.length > 0 && <Roll n={p.stashes.length} />}</button>
        {st.on && (
          <div role="menu" className={`fx-pop absolute right-0 z-20 w-110 max-w-[calc(100vw-1.5rem)] rounded-card border border-line bg-surface p-1.5 shadow-subtle ${p.down ? 'top-full mt-1.5 origin-top-right' : 'bottom-full mb-1.5 origin-bottom-right'}`}>
            {!p.stashes.length && <div className="px-2 py-3 text-center text-small text-gray">{t('stash가 없습니다.')}</div>}
            <div className="max-h-[50vh] overflow-y-auto">
              {p.stashes.map((s) => {
                const { branch: from, message, wip } = parseStashSubject(s.subject);
                return (
                  <div key={s.hash} onContextMenu={(ev) => openMenu(ev, [{ label: t('적용'), onClick: () => { st.setOn(false); p.onStashOp('apply', s); } }, { label: t('제거'), danger: true, onClick: () => { st.setOn(false); p.onStashOp('drop', s); } }])} className="flex items-center gap-2 rounded-chip px-2 py-1.5 hover:bg-fill">
                    <span className="flex-none font-mono text-small text-silver">{s.ref}</span>
                    <span className="flex min-w-0 flex-1 flex-col" title={s.subject}>
                      <span className="truncate text-caption">{wip ? t('메시지 없음 (“{title}” 다음에 넣음)', { title: message }) : message || t('(메시지 없음)')}</span>
                      <span className="truncate text-small text-silver">{[from, relTime(s.time)].filter(Boolean).join(', ')}</span>
                    </span>
                    {/* 적용: 작업 폴더에만 되살림 (stash 는 목록에 남고, 원격으로 나가는 것은 없음). 제거: 목록에서 지움 */}
                    <button type="button" data-btn="" data-size="xs" title={`git stash apply ${s.ref}`} className={`${SMALL} text-ink`} onClick={() => { st.setOn(false); p.onStashOp('apply', s); }}>{t('적용')}</button>
                    <button type="button" data-btn="danger" data-size="xs" title={`git stash drop ${s.ref}`} className={`${SMALL} text-danger`} onClick={() => { st.setOn(false); p.onStashOp('drop', s); }}>{t('제거')}</button>
                  </div>
                );
              })}
            </div>
            {p.stashes.length > 0 && (
              <div className="mt-1 border-t border-line px-2 pt-1.5 text-right">
                <button type="button" className="text-small text-brand hover:underline" onClick={() => { st.setOn(false); p.onStashSheet(); }}>{t('파일과 변경 내용 보기')}</button>
              </div>
            )}
            {menu}
          </div>
        )}
      </div>
    </footer>
  );
}
