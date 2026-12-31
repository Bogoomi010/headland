import { useRef, useState, type ReactNode } from 'react';
import type { RepoTab } from '../lib/repos';
import { samePath, useMainOf } from '../lib/repos';
import { inSight } from '../lib/uiMode';
import { BranchIcon, ChangesIcon, ChevronIcon, DiscardIcon, ReflogIcon, FetchIcon, FolderIcon, FolderLargeIcon, IgnoreIcon, MergeIcon, PullIcon, PushIcon, RefreshIcon, SettingsIcon, StashIcon, TagLargeIcon, TerminalIcon } from '../ui/icons';
import Roll from '../ui/Roll';
import Pic, { type PicName } from '../ui/Pic';
import { t } from '../i18n';
import { useAway, useEsc } from '../ui/useEsc';

export type CurBranch = { name: string; color: string };

/** 저장소 목록의 이름 줄: worktree 면 이름 옆에 어느 저장소의 worktree 인지 (두 화면의 저장소 목록이 함께 씀) */
export function RepoName({ path, name, className }: { path: string; name: string; className: string }) {
  const main = useMainOf(path);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className={`min-w-0 truncate ${className}`}>{name}</span>
      {main && <span title={main} className="max-w-3/5 flex-none truncate rounded-badge bg-fill px-1.5 text-[11px] leading-4.5 font-normal text-gray">{t('{name} 의 worktree', { name: main })}</span>}
    </span>
  );
}

type Props = {
  tabs: RepoTab[];
  active: string; // '' = 시작 화면
  cur: CurBranch | null;
  branchTick: number; // 브랜치 전환마다 증가 (전환 연출 트리거)
  branchFrom: string; // 전환 전 브랜치 이름
  changeN: number;
  stashN: number;
  onTab: (path: string) => void;
  onClose: (path: string) => void;
  onAdd: () => void;
  watching: boolean;
  onReload: () => void;
  onFetch: () => void;
  fetchCmd: string; // fetch 단추가 실행할 명령
  track: { upstream: string; ahead: number; behind: number; gone: boolean } | null; // 현재 브랜치 원격 추적 (분리된 HEAD 면 null)
  noRemote?: string; // 등록된 원격이 없어 fetch 할 수 없는 까닭
  pushWhy: string; // push 할 수 없는 까닭 ('' = 할 수 있음)
  mergeWhy: string; // 지금 merge 할 수 없는 까닭 ('' = 할 수 있음)
  pullWhy: string; // 지금 pull 할 수 없는 까닭
  onPush: () => void;
  onPull: () => void;
  onSheet: (s: 'changes' | 'stash') => void;
  onAction: (a: TopAction) => void;
  net: 'fetch' | 'pull' | 'push' | 'other' | null; // 진행 중인 원격 작업 (other: 다른 저장소의 것. 단추만 막음)
  netWhy: string; // 원격 작업이 도는 동안 단추를 막는 까닭 ('' = 없음)
};

export type TopAction = 'branch' | 'merge' | 'tag' | 'reflog' | 'discard' | 'ignore' | 'settings' | 'explorer' | 'terminal';

// 현재 브랜치 알약. tick 이 (마운트 이후) 바뀌면 루트를 key 로 다시 만들어 글로우+이름 슬라이드를 처음부터 재생
function BranchPill({ cur, tick, from }: { cur: CurBranch; tick: number; from: string }) {
  const base = useRef(tick);
  const fx = tick !== base.current;
  return (
    <span
      key={tick}
      title={cur.name}
      style={{ ['--c' as string]: cur.color }}
      className={`inline-flex max-w-60 min-w-0 items-center gap-1.5 self-center truncate rounded-full @max-[44rem]/top:hidden bg-[color-mix(in_srgb,var(--c)_16%,transparent)] px-2.5 text-small leading-5.5 ga-ink ${fx ? 'fx-pill-glow' : ''} ga-pill isle:mt-2.5 isle:h-8.5 isle:self-start isle:gap-2 isle:overflow-visible isle:px-3 isle:text-caption isle:font-semibold isle:text-ink @max-[50rem]/top:isle:hidden!`}
    >
      <i className="size-1.5 flex-none rounded-full bg-(--c) isle:size-2.25" />
      <span className="relative flex min-w-0 overflow-hidden">
        <span data-pill-name className={`truncate ${fx ? 'fx-slide-in' : ''}`}>{cur.name}</span>
        {fx && from && <span aria-hidden data-pill-ghost className="fx-slide-out pointer-events-none absolute inset-0 truncate">{from}</span>}
      </span>
    </span>
  );
}

// 저장소 선택 버튼: 현재 저장소 이름 + 열린 개수. 누르면 아래로 목록(전환, × 닫기, 휠 클릭 닫기) + 저장소 열기
function RepoMenu({ tabs, active, onTab, onClose, onAdd }: Pick<Props, 'tabs' | 'active' | 'onTab' | 'onClose' | 'onAdd'>) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useAway(box, () => setOpen(false), open);
  useEsc(() => setOpen(false), open);
  const curTab = active ? tabs.find((t) => samePath(t.path, active)) : undefined;
  const pick = (f: () => void) => { setOpen(false); f(); };
  return (
    <div ref={box} className="relative flex min-w-26 items-center isle:mt-2.5 isle:self-start">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        title={curTab?.path ?? t('저장소 열기')}
        onClick={() => setOpen((v) => !v)}
        className={`ga-key flex h-8 max-w-64 min-w-0 items-center gap-2 rounded-btn border isle:h-8.5 isle:px-3 border-line px-2.5 text-caption font-semibold text-ink transition-colors hover:bg-fill ${open ? 'bg-fill' : ''}`}
      >
        <FolderIcon size={14} className="text-gray" />
        <span className="truncate">{curTab?.name ?? t('저장소 열기')}</span>
        {tabs.length > 0 && <span className="flex-none rounded-full bg-fill px-1.5 text-small font-normal leading-4 text-gray @max-[34rem]/top:hidden @max-[62rem]/top:isle:hidden">{tabs.length}</span>}
        <ChevronIcon size={12} className={`text-gray transition-transform ${open ? '-rotate-90' : 'rotate-90'}`} />
      </button>
      {open && (
        <div role="menu" className="fx-pop origin-top-left absolute top-full left-0 z-20 mt-1.5 flex max-h-[calc(100vh-6.5rem)] w-80 max-w-[calc(100vw-2rem)] flex-col rounded-card border border-line bg-surface p-1.5 shadow-subtle">
          <div className="min-h-0 overflow-y-auto">
            {tabs.map((tab) => {
              const on = samePath(tab.path, active);
              return (
                <div
                  key={tab.path}
                  ref={on ? inSight : undefined}
                  role="menuitem"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) pick(() => { if (!on) onTab(tab.path); }); }}
                  title={tab.path}
                  onClick={() => pick(() => { if (!on) onTab(tab.path); })}
                  onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
                  onAuxClick={(e) => { if (e.button === 1) pick(() => onClose(tab.path)); }}
                  className={`group flex cursor-pointer items-center gap-2 rounded-chip px-2 py-1.5 transition-colors ${on ? 'bg-brand-subtle' : 'hover:bg-fill'}`}
                >
                  <span className="w-3.5 flex-none text-center text-small text-brand">{on && '✓'}</span>
                  <span className="min-w-0 flex-1">
                    <RepoName path={tab.path} name={tab.name} className={`text-caption font-medium ${on ? 'text-brand' : 'text-ink'}`} />
                    {/* 넘치면 앞을 줄임(dir=rtl): 이름이 같은 저장소는 경로의 끝쪽에서 갈림 */}
                    <span dir="rtl" className="block truncate text-left text-small text-silver"><bdi dir="ltr">{tab.path}</bdi></span>
                  </span>
                  <button
                    type="button"
                    aria-label={t('{name} 닫기', { name: tab.name })}
                    onClick={(e) => { e.stopPropagation(); pick(() => onClose(tab.path)); }}
                    className="flex size-5 flex-none items-center justify-center rounded-chip text-silver opacity-0 transition-[opacity,color] group-hover:opacity-100 hover:bg-fill hover:text-ink focus-visible:opacity-100"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
          {tabs.length > 0 && <div className="mx-1 my-1.5 h-px flex-none bg-line" />}
          <button
            type="button"
            role="menuitem"
            onClick={() => pick(onAdd)}
            className="flex w-full flex-none items-center gap-2 rounded-chip px-2 py-1.5 text-left text-caption font-medium text-brand transition-colors hover:bg-fill"
          >
            <span className="w-3.5 flex-none text-center">+</span>
            {t('저장소 열기, clone')}
          </button>
        </div>
      )}
    </div>
  );
}

// SourceTree식 툴바 버튼: 큰 아이콘 위 + 이름 아래, 개수는 오른쪽 위 배지, 원격 작업 중이면 아이콘 자리에 스피너
function Tool({ icon, pic, label, title, onClick, disabled, busy, count = 0 }: {
  icon: ReactNode; pic?: PicName; label: string; title: string; onClick: () => void; disabled?: boolean; busy?: boolean; count?: number;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={label}
      aria-busy={busy}
      disabled={disabled && !busy}
      onClick={busy ? undefined : onClick}
      className="relative flex min-w-13 flex-none flex-col items-center justify-center gap-1 rounded-btn px-1.5 py-1.5 @max-[74rem]/top:min-w-9 @max-[42rem]/top:min-w-8! @max-[42rem]/top:px-1! text-ink transition-colors enabled:hover:bg-fill enabled:active:bg-neutral-subtle disabled:cursor-default disabled:opacity-35 isle:min-w-12.25 @max-[74rem]/top:isle:min-w-10.5 @max-[74rem]/top:isle:px-1 @max-[62rem]/top:isle:min-w-9.5! @max-[62rem]/top:isle:px-0.5! isle:gap-0.5 isle:rounded-[10px] isle:py-0.5 isle:font-semibold isle:enabled:active:translate-y-0.5 isle:disabled:opacity-100 isle:disabled:*:not-[b]:opacity-42"
    >
      {pic && <Pic of={pic} />}
      {busy ? <span className={`fx-spin text-brand ${pic ? 'isle:hidden!' : ''}`} style={{ width: 18, height: 18 }} /> : <span className={`text-brand isle:text-ink ${pic ? 'isle:hidden' : 'isle:mt-1.5 isle:mb-1.25 @max-[74rem]/top:isle:my-1.75'}`}>{icon}</span>}
      <span className={`text-[11px] leading-3.5 whitespace-nowrap isle:text-[11.5px] @max-[74rem]/top:hidden ${busy ? 'text-brand' : ''}`}>{busy ? t('{label} 중', { label }) : label}</span>
      {count > 0 && (
        <b className="ga-count absolute top-0.5 right-1 min-w-4 rounded-full bg-brand px-1 text-center text-[10px] leading-4 font-semibold text-white isle:-top-px">{count > 999 ? '999+' : <Roll n={count} />}</b>
      )}
    </button>
  );
}

export default function TopBar({ tabs, active, cur,branchTick, branchFrom, changeN, stashN, watching, onTab, onClose, onAdd, onReload, onFetch, fetchCmd, track, noRemote, pushWhy, mergeWhy, pullWhy, onPush, onPull, onSheet, onAction, net, netWhy }: Props) {
  const bar = <i aria-hidden className="mx-1 h-9 w-px flex-none bg-line isle:mx-1.25 @max-[74rem]/top:isle:mx-0.75 isle:h-10 isle:w-0.5 isle:rounded-full @max-[74rem]/top:mx-0.5 @max-[74rem]/top:h-5" />;
  return (
    // 창이 좁아지면(@container/top): 74rem 아래는 버튼 이름을 빼고 아이콘만(이름은 툴팁), 44rem 아래는 현재 branch 알약도 뺌(branch 지도에 보임). 섬 테마는 단추가 커서 62rem 아래에서 더 좁히고 저장소 수도 뺌: 저장소와 branch 이름이 먼저 보이게
    // 그래도 모자라면 저장소 버튼이 먼저 줄고, 마지막에는 버튼들이 두 줄로 접힘: 어느 너비에서도 모든 버튼이 눌림
    <header className="@container/top relative flex min-h-16 isle:pointer-events-none isle:[&>*:not(:empty)]:pointer-events-auto min-w-0 items-stretch gap-3.5 border-b border-line bg-surface px-4 mid:gap-1.5 mid:px-3 isle:z-5 isle:gap-2 isle:border-0 isle:bg-transparent isle:px-3.5 isle:pt-1 isle:pb-3.5 isle:has-[[role=menu]]:z-21">
      {net && <div aria-hidden className="fx-progress" />}
      <RepoMenu tabs={tabs} active={active} onTab={onTab} onClose={onClose} onAdd={onAdd} />
      {active && cur && <BranchPill cur={cur} tick={branchTick} from={branchFrom} />}
      <span className="flex-1" />
      {active && (
        // 줄지 않는 칸(flex-none): 저장소 버튼과 branch 알약이 다 준 뒤에야, 남은 너비(max-w)를 넘는 만큼만 두 줄로 접힘
        <div className="flex max-w-[calc(100%-7rem)] flex-none flex-wrap mid:max-w-[calc(100%-7rem)] items-center justify-end gap-0.5 py-0.5 ga-plate isle:max-w-[calc(100%-7rem)]! isle:min-h-16 isle:gap-0 isle:bg-surface isle:px-1.75">
          {/* 실시간 감시가 켜져 있으면 자동 반영되므로 숨김. 감시 시작에 실패했을 때만 수동 새로고침 */}
          {!watching && <><Tool icon={<RefreshIcon />} label={t('새로고침')} title={t('실시간 감시가 꺼져 있어 직접 새로고침합니다')} onClick={onReload} />{bar}</>}
          <Tool pic="fetch" icon={<FetchIcon />} label={t('fetch')} busy={net === 'fetch'} disabled={!!netWhy || !!noRemote} title={netWhy || noRemote || fetchCmd} onClick={onFetch} />
          <Tool pic="pull" icon={<PullIcon />} label={t('pull')} count={track?.behind} busy={net === 'pull'} disabled={!!netWhy || !!pullWhy} title={netWhy || pullWhy || (track ? `git pull (${track.upstream})` : 'git pull')} onClick={onPull} />
          <Tool pic="push" icon={<PushIcon />} label={t('push')} count={track?.ahead} busy={net === 'push'} disabled={!!netWhy || !!pushWhy} title={netWhy || pushWhy || (track?.upstream && !track.gone ? `git push (${track.upstream})` : t('추적 중인 원격 branch가 없습니다. 누르면 push할 곳을 고릅니다.'))} onClick={onPush} />
          {bar}
          <Tool pic="changes" icon={<ChangesIcon />} label={t('변경')} count={changeN} title={t('변경사항: stage, diff, commit')} onClick={() => onSheet('changes')} />
          <Tool pic="stash" icon={<StashIcon />} label={t('stash')} count={stashN} title={t('stash 목록, apply, 새 stash')} onClick={() => onSheet('stash')} />
          {bar}
          <Tool pic="branch" icon={<BranchIcon />} label={t('branch')} title={t('새 branch, branch 삭제')} onClick={() => onAction('branch')} />
          <Tool pic="merge" icon={<MergeIcon />} label={t('merge')} disabled={!cur || !!mergeWhy} title={mergeWhy || t('다른 branch를 현재 branch로 merge')} onClick={() => onAction('merge')} />
          <Tool pic="tag" icon={<TagLargeIcon />} label={t('tag')} title={t('tag 만들기')} onClick={() => onAction('tag')} />
          <Tool icon={<ReflogIcon />} label={t('reflog')} title={t('HEAD 가 거쳐 온 기록 (branch에서 빠진 commit 되살리기)')} onClick={() => onAction('reflog')} />
          <Tool icon={<DiscardIcon />} label={t('폐기')} disabled={!changeN} title={changeN ? t('작업 중인 변경 폐기') : t('폐기할 변경이 없습니다')} onClick={() => onAction('discard')} />
          {bar}
          <Tool icon={<IgnoreIcon />} label={t('무시 목록')} title={t('.gitignore 편집')} onClick={() => onAction('ignore')} />
          <Tool icon={<SettingsIcon />} label={t('저장소 설정')} title={t('원격 저장소, commit 작성자')} onClick={() => onAction('settings')} />
          <Tool icon={<FolderLargeIcon />} label={t('탐색기')} title={t('저장소 폴더를 탐색기로 열기')} onClick={() => onAction('explorer')} />
          <Tool icon={<TerminalIcon />} label={t('터미널')} title={t('저장소 폴더에서 터미널 열기')} onClick={() => onAction('terminal')} />
        </div>
      )}
    </header>
  );
}
