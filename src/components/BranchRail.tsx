import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { lsGet, lsSet } from '../lib/git';
import Badge from '../ui/Badge';
import { ChevronIcon, CloudIcon, FolderIcon, LaptopIcon, SearchIcon, TagIcon } from '../ui/icons';
import { useDragWidth } from '../ui/useDragWidth';
import { buildTree, type TreeNode } from '../tree';
import { splitRemote } from '../push';
import { t, tc } from '../i18n';
import { glide } from '../lib/uiMode';

// worktree: 이 branch 를 checkout 해 둔 worktree 의 경로 (없으면 ''. 현재 branch 는 지금 연 폴더)
export type RailItem = { name: string; upstream: string; near?: boolean /* 로컬 branch 를 추적함 */; track: { ahead: number; behind: number; gone: boolean }; worktree: string };
// main: 주 worktree (제거할 수 없음), cur: 지금 연 폴더
export type RailWorktree = { path: string; head: string; branch: string; held?: string; prunable: boolean; locked: boolean; main: boolean; cur: boolean };
// names: 등록된 원격의 이름들 (git remote). remote 는 원격 branch 들
export type Rail = { local: RailItem[]; remote: string[]; worktrees: RailWorktree[]; names: string[] };

type Props = {
  rail: Rail;
  tags: string[];
  branch: string;
  settleTick: number; // 브랜치 전환 후 데이터 갱신이 끝날 때마다 증가 (현재 행 스크롤, 하이라이트 트리거)
  colorOf: (name: string) => string;
  onJump: (name: string) => void;
  onHover: (name: string | null) => void;
  onSwitch: (name: string) => void;
  onTrack: (remote: string) => void; // 원격 branch 더블클릭: 같은 이름의 로컬 branch 만들기 창
  onMenu: (e: MouseEvent, kind: 'local' | 'remote' | 'tag' | 'worktree', name: string) => void; // 우클릭 메뉴 (worktree 는 name 이 폴더 경로)
  onWorktree: (path: string) => void; // worktree 더블클릭: 그 폴더를 저장소로 열기
  onCommit: (hash: string) => void; // commit 하나를 가운데 보기에서 골라 보임
  simple?: boolean; // 심플 화면: 추적 칩은 '추적' 글자 없이 구름 아이콘만
  onFind?: (needle: string) => void; // 찾는 글자(소문자, 앞뒤 공백 뺌)가 바뀔 때: 섬 지도가 맞는 섬만 또렷하게
};

const C_KEY = 'ga.rail.collapsed'; // 접힌 폴더 키 `<구역>:<경로>` 의 JSON 배열
const readCollapsed = (): Set<string> => {
  try {
    const a = JSON.parse(lsGet(C_KEY) ?? '[]');
    return new Set(Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
};
const saveCollapsed = (s: Set<string>) => lsSet(C_KEY, JSON.stringify([...s]));

const ROW = 'flex min-w-0 cursor-pointer select-none items-center gap-2 rounded-chip px-2 py-1 transition-colors hover:bg-fill';
const INDENT = 14;
const pad = (depth: number): CSSProperties => ({ paddingLeft: 8 + depth * INDENT });

// 목록의 키보드: ↑, ↓ 로 줄과 폴더를 옮겨 다니고(찾기 칸에서는 ↓ 로 들어감) Enter 로 그 줄을 누름. 우클릭 메뉴는 메뉴 키나 Shift+F10
const onRailKey = (e: KeyboardEvent<HTMLElement>) => {
  const at = e.target as HTMLElement, els = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-row], button[aria-expanded]')], i = els.indexOf(at);
  const find = at.matches('input[type=search]'), first = els.find((x) => x.matches('[data-row]'));
  if (i < 0 && !find) return;
  if (e.key === 'ContextMenu' || e.key === 'F10') return e.stopPropagation(); // 이어서 오는 contextmenu 를 줄이 받음
  const to = e.key === 'ArrowDown' ? (find ? first : els[i + 1]) : e.key === 'ArrowUp' && !find ? els[i - 1] : undefined;
  const hit = e.key === 'Enter' ? (find ? first : at.matches('[data-row]') ? at : undefined) : undefined;
  if (!to && !hit && !(i >= 0 && /^Arrow(Up|Down)$/.test(e.key))) return; // 끝에서 더 눌러도 히스토리의 선택이 움직이지 않게
  e.preventDefault();
  e.stopPropagation();
  to?.focus();
  hit?.click();
};

function Item({ title, name, depth, current, flash = 0, color, hollow, glyph, onClick, onHover, onDoubleClick, onContextMenu, children }: {
  title: string; name: string; depth: number; current?: boolean; flash?: number; color: string; hollow?: boolean; glyph?: ReactNode; onClick: () => void; onHover?: (on: boolean) => void; onDoubleClick?: () => void; onContextMenu?: (e: MouseEvent) => void; children?: ReactNode;
}) {
  return (
    <div
      style={{ ...pad(depth), ['--c' as string]: color } as CSSProperties}
      data-current={current ? 'true' : undefined}
      data-row
      tabIndex={current ? 0 : -1}
      onMouseDown={(e) => { if (e.button === 2) e.preventDefault(); }} // 마우스로 누른 줄에는 포커스를 남기지 않음: 그 뒤의 화살표는 히스토리가 받게
      onClick={(e) => { if (e.detail) e.currentTarget.blur(); onClick(); }}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu && ((e) => { e.preventDefault(); onContextMenu(e); })}
      onMouseMove={() => onHover?.(true)} // 마우스를 움직였을 때만: 창이 닫히거나 목록이 밀려 가만히 있던 마우스 아래에 온 것만으로 히스토리가 흐려지지 않게
      onMouseLeave={() => onHover?.(false)}
      className={`${ROW} @max-[240px]/rail:flex-wrap @max-[240px]/rail:justify-end @max-[240px]/rail:gap-x-1.5 @max-[240px]/rail:gap-y-0.5 ${current ? "relative bg-[color-mix(in_srgb,var(--c)_12%,transparent)] before:absolute before:inset-y-0.5 before:left-0 before:w-[3px] before:rounded-full before:bg-brand before:content-['']" : ''}`}
    >
      {flash > 0 && <span key={flash} data-row-flash className="fx-flash rounded-chip" />}
      {glyph ?? <i className={`size-2 flex-none rounded-full ${hollow ? 'bg-transparent ring-[1.5px] ring-(--c) ring-inset' : 'bg-(--c)'} ${current ? 'fx-dot-breathe' : ''}`} />}
      <span className="min-w-10 flex-1 truncate" title={title}>{name}</span>
      {children}
    </div>
  );
}

function Folder({ name, count, depth, open, onToggle }: { name: string; count: number; depth: number; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" style={pad(depth)} onClick={onToggle} aria-expanded={open} title={name} className={`${ROW} w-full text-left select-none`}>
      <ChevronIcon className={`text-silver transition-transform ${open ? 'rotate-90' : ''}`} />
      <FolderIcon className="text-gray" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="flex-none text-small text-silver">{count}</span>
    </button>
  );
}

// 최상위 구역: 아이콘 + 제목 + 개수, 헤더로 접기/펴기 (열림 상태는 localStorage 에 기억)
// force: 이름으로 찾는 동안은 접혀 있어도 펼쳐 보임 (접힘 기억은 그대로)
function Section({ id, title, count, icon, first, force, children }: { id: string; title: string; count: number; icon: ReactNode; first?: boolean; force?: boolean; children: ReactNode }) {
  const key = 'ga.rail.' + id;
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(key) !== '0'; } catch { return true; }
  });
  const toggle = () => {
    setOpen(!open);
    try { localStorage.setItem(key, open ? '0' : '1'); } catch { /* 저장 불가여도 동작 */ }
  };
  return (
    <section className={first ? '' : 'mt-3 border-t border-line pt-3 isle:mt-2 isle:border-t-[1.5px] isle:pt-1.5'}>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full cursor-pointer items-center gap-2 rounded-chip px-2 py-1 text-left select-none hover:bg-fill">
        <span className="flex-none text-gray">{icon}</span>
        <span className="min-w-0 truncate text-[12.5px] font-semibold text-ink" title={title}>{title}</span>
        <Badge variant="neutral" className="flex-none">{count}</Badge>
        <span className="flex-1" />
        <ChevronIcon className={`flex-none text-silver transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {(open || force) && children}
    </section>
  );
}

export default function BranchRail({ rail, tags, branch, settleTick, colorOf, onJump, onHover, onSwitch, onTrack, onMenu, onWorktree, onCommit, simple, onFind }: Props) {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  // 이름으로 찾기: 로컬 branch, 원격 branch, tag 를 이름에 이 글자가 든 것만 남김 (대소문자 구분 없음). 찾는 동안은 폴더와 구역을 모두 펼침
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const hit = (name: string) => !needle || name.toLowerCase().includes(needle);
  useEffect(() => onFind?.(needle), [needle]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { onFind?.(''); onHover(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 닫히면(심플 화면의 팝오버) 지도도, 가리키던 줄의 강조도 원래대로
  const find = (
    <div className="relative flex flex-none items-center">
      <SearchIcon size={13} className="pointer-events-none absolute left-2.5 text-silver" />
      <input
        type="search"
        value={q}
        spellCheck={false}
        autoFocus={simple} // 심플 화면의 목록은 눌러서 여는 팝오버: 열자마자 바로 입력 (노멀 화면의 옆 기둥은 늘 떠 있어 포커스를 가져가지 않음)
        aria-label={t('이름으로 찾기')}
        placeholder={t('이름으로 찾기')}
        onChange={(e) => setQ(e.target.value)}
        // Esc: 찾는 글자가 있으면 그것만 지움 (팝오버는 그대로)
        onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); } }}
        className="w-full min-w-0 rounded-btn border border-line bg-surface py-1 pr-1.5 pl-8 text-caption text-ink outline-none transition-colors placeholder:text-silver focus:border-brand"
      />
    </div>
  );
  // 심플 화면에서 체크한 구역들 (구역마다 오른쪽에 창 하나, 다음에 열 때도 그대로)
  const [shown, setShown] = useState(() => (lsGet('ga.rail.simple.open') ?? 'local').split(',').filter(Boolean));
  const toggleShown = (id: string) => {
    const next = shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id];
    setShown(next);
    lsSet('ga.rail.simple.open', next.join(','));
  };
  const asideRef = useRef<HTMLElement>(null);
  // 현재 행이 가려져 있으면 가운데로 스크롤. 반환 false = 그 행이 아직 없음
  const showCur = (behavior?: ScrollBehavior) => {
    const el = asideRef.current?.querySelector<HTMLElement>('[data-current="true"]'), box = asideRef.current?.getBoundingClientRect();
    if (!el || !box) return false;
    const r = el.getBoundingClientRect();
    if (r.top < box.top || r.bottom > box.bottom) el.scrollIntoView({ block: 'center', behavior });
    return true;
  };
  // 브랜치 전환: 현재 행이 보이게 + 행 하이라이트 한 번 (폴더 펼침 렌더 뒤에 찾도록 rAF)
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (!settleTick) return;
    setFlash(settleTick);
    const raf = requestAnimationFrame(() => { showCur(glide()); });
    const t = window.setTimeout(() => setFlash(0), 1200);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(t); };
  }, [settleTick]);
  const toggleFolder = (key: string) => {
    const next = new Set(collapsed);
    if (!next.delete(key)) next.add(key);
    setCollapsed(next);
    saveCollapsed(next);
  };
  // 현재 브랜치가 들어 있는 폴더는 불러오기/새로고침 때 항상 펼침
  useEffect(() => {
    if (!branch.includes('/')) return;
    const parts = branch.split('/').slice(0, -1);
    const keys = parts.map((_, i) => 'local:' + parts.slice(0, i + 1).join('/'));
    setCollapsed((c) => {
      if (!keys.some((k) => c.has(k))) return c;
      const next = new Set(c);
      keys.forEach((k) => next.delete(k));
      saveCollapsed(next);
      return next;
    });
  }, [branch, rail]);

  const renderTree = <T,>(section: string, nodes: TreeNode<T>[], depth: number, leaf: (n: Extract<TreeNode<T>, { kind: 'leaf' }>, depth: number) => ReactNode): ReactNode =>
    nodes.map((n) => {
      if (n.kind === 'leaf') return leaf(n, depth);
      const key = `${section}:${n.path}`;
      const open = !!needle || !collapsed.has(key);
      return (
        <div key={key}>
          <Folder name={n.name} count={n.count} depth={depth} open={open} onToggle={() => toggleFolder(key)} />
          {open && renderTree(section, n.children, depth + 1, leaf)}
        </div>
      );
    });

  // 목록을 펼치거나 저장소를 열면 현재 branch 가 보이게 (한 번만: 그 뒤의 새로고침은 사용자가 둔 자리 그대로). 접힌 폴더에 있으면 위에서 펼친 다음 렌더에서
  const shownCur = useRef(false);
  useLayoutEffect(() => {
    shownCur.current = rail.local.length > 0 && (shownCur.current || showCur());
  });

  const { width, handle } = useDragWidth('ga.rail.width', 248, 160, () => 560, 'right');
  // 심플 화면: 구역 창마다 따로 끄는 너비 (긴 branch 이름을 보려고 한 창만 넓힐 수 있게)
  const paneW = {
    local: useDragWidth('ga.rail.simple.w.local', 232, 160, () => 720, 'right'),
    remote: useDragWidth('ga.rail.simple.w.remote', 232, 160, () => 720, 'right'),
    tag: useDragWidth('ga.rail.simple.w.tag', 232, 160, () => 720, 'right'),
    worktree: useDragWidth('ga.rail.simple.w.worktree', 232, 160, () => 720, 'right'),
  };
  // 팝오버가 창 오른쪽 밖으로 나가지 않게: 남은 폭을 재서 최대 너비로 (넘치면 창들이 비율대로 줄어듦)
  const rootRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    if (!simple) return;
    const fit = () => { const el = rootRef.current; if (el) setRoom(innerWidth - el.getBoundingClientRect().left - 12); };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [simple]);

  const locals = rail.local.filter((i) => hit(i.name));
  const remotes = rail.remote.filter((r) => !r.endsWith('/HEAD') && hit(r));
  const tagsHit = tags.filter(hit);
  const localTree = buildTree(locals, (i) => i.name);
  const remoteTree = buildTree(remotes, (r) => r);
  const tagTree = buildTree(tagsHit, (t) => t, true); // 최신 버전부터 (git 이 준 순서)

  const localList = renderTree('local', localTree, 0, (n, depth) => {
          const it = n.item;
          const current = it.name === branch;
          const { ahead, behind, gone } = it.track;
          const live = !!it.upstream && !gone;
          return (
            <Item
              key={n.full}
              name={n.name}
              title={it.name}
              depth={depth}
              current={current}
              flash={current ? flash : 0}
              color={colorOf(n.full)}
              onClick={() => onJump(n.full)}
              onHover={(on) => onHover(on ? n.full : null)}
              onDoubleClick={() => onSwitch(n.full)}
              onContextMenu={(e) => onMenu(e, 'local', n.full)}
            >
              {/* 좁아지면(240px 아래, ↑ 와 ↓ 가 다 있으면 기본 너비인 280px 아래) '현재' 배지는 숨김: 현재 branch 는 줄 배경색과 왼쪽 막대로 알 수 있고, 추적 칩과 이름에 자리를 내줌. worktree 배지가 있으면 구름 칩이, ↑ 와 ↓ 가 다 있으면 worktree 배지가 자리를 내줌 */}
              {current && <Badge variant="brand" className={`flex-none ${live && ahead && behind ? '@max-[280px]/rail:hidden' : '@max-[240px]/rail:hidden'}`}>{t('현재')}</Badge>}
              {!current && it.worktree && <Badge variant="neutral" className={`flex-none ${live && ahead && behind ? '@max-[320px]/rail:hidden' : ''}`} title={t('다른 worktree 에서 checkout 중: {path}', { path: it.worktree })}>worktree</Badge>}
              {live && ahead > 0 && <Badge variant="success" className="font-mono" title={t('원격({upstream})보다 앞 {n}개 — push 필요', { upstream: it.upstream, n: ahead })}>{ahead}↑</Badge>}
              {live && behind > 0 && <Badge variant="brand" className="font-mono !text-brand" title={t('원격({upstream})보다 뒤 {n}개 — pull 필요', { upstream: it.upstream, n: behind })}>{behind}↓</Badge>}
              {gone && <Badge variant="neutral" className="min-w-0 flex-initial! truncate text-silver" title={t('원격 branch({upstream})가 삭제됨 — merge가 끝났다면 로컬 branch 정리 후보', { upstream: it.upstream })}>{t('원격 삭제됨')}</Badge>}
              {/* 원격 추적 여부를 확실히: 추적 중 = 하늘색 구름 칩(이름이 다르면 원격 이름까지. 아주 좁으면 ↑↓ 수가 대신함), 추적 없음 = 점선 칩 안에 노트북 아이콘 (두 화면 모두 글자 없이, 뜻은 툴팁) */}
              {live ? (
                <span title={t('원격 추적: {upstream}', { upstream: it.upstream })} className={`inline-flex h-4.5 max-w-28 min-w-0 shrink items-center gap-1 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--color-track)_16%,transparent)] px-1.5 text-[11px] leading-4.5 text-(--color-sky) isle:bg-transparent isle:px-0.5 isle:text-gray ${it.upstream.slice(it.upstream.indexOf('/') + 1) === it.name ? 'flex-wrap' : ''} ${ahead && behind ? '@max-[280px]/rail:hidden' : ahead || behind ? it.worktree && !current ? '@max-[240px]/rail:hidden' : '@max-[180px]/rail:hidden' : ''}`}>
                  <CloudIcon size={11} />
                  {/* 원격 이름이 같으면 '추적' 한 마디, 다르면 원격 이름. 심플 화면과 좁은 목록(280px 아래)은 '추적' 글자를 빼고 구름만 (툴팁에 원격 이름). '추적' 이 다 들어가지 않으면 다음 줄로 넘어가 보이지 않음(flex-wrap): 'T.' 처럼 잘려 남지 않게. 이름이 먼저 보이게 칩이 줄어듦 */}
                  {splitRemote(it.upstream).branch !== it.name ? <span className={`truncate ${current || ahead || behind ? '@max-[280px]/rail:hidden' : '@max-[200px]/rail:hidden'}`}>{it.upstream}</span> : !simple && <span className="truncate @max-[280px]/rail:hidden">{t('추적')}</span>}
                </span>
              ) : !gone && (
                <span title={t('원격 branch를 추적하지 않는 로컬 전용 branch')} className="inline-flex h-4.5 flex-none items-center rounded-full border border-dashed border-line px-1.5 text-gray isle:border-0 isle:px-0.5"><LaptopIcon size={12} /></span>
              )}
            </Item>
          );
        });
  const remoteList = renderTree('remote', remoteTree, 0, (n, depth) => (
          <Item
            key={n.full}
            name={n.name}
            title={n.full}
            depth={depth}
            hollow
            color={colorOf(n.full)}
            onClick={() => onJump(n.full)}
            onHover={(on) => onHover(on ? n.full : null)}
            onDoubleClick={() => onTrack(n.full)}
            onContextMenu={(e) => onMenu(e, 'remote', n.full)}
          />
        ));
  const tagList = renderTree('tag', tagTree, 0, (n, depth) => (
          <Item
            key={n.full}
            name={n.name}
            title={n.full}
            depth={depth}
            color=""
            glyph={<TagIcon className="text-tag" />}
            onClick={() => onJump('tag: ' + n.full)}
            onHover={(on) => onHover(on ? 'tag: ' + n.full : null)}
            onContextMenu={(e) => onMenu(e, 'tag', n.full)}
          />
        ));
  // worktree: 폴더 이름과 거기서 checkout 중인 branch. 클릭은 그 branch 로(HEAD 가 분리돼 있으면 그 commit 으로) 이동, 더블클릭은 그 폴더를 저장소로 열기
  const baseName = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
  const wts = rail.worktrees.filter((w) => hit(baseName(w.path)) || hit(w.branch));
  const wtList = wts.map((w) => (
          <Item
            key={w.path}
            name={baseName(w.path)}
            title={w.path}
            depth={0}
            current={w.cur}
            color={w.branch ? colorOf(w.branch) : ''}
            glyph={<FolderIcon className="flex-none text-gray" />}
            onClick={() => { if (w.branch) onJump(w.branch); else if (w.head) onCommit(w.head); }}
            onDoubleClick={() => { if (!w.cur && !w.prunable) onWorktree(w.path); }}
            onContextMenu={(e) => onMenu(e, 'worktree', w.path)}
          >
            <span className={`max-w-[55%] min-w-0 truncate text-small text-gray ${w.prunable ? '@max-[240px]/rail:hidden' : '@max-[180px]/rail:hidden'}`} title={w.branch || w.head}>{w.branch || w.head.slice(0, 7)}</span>
            {w.cur && <Badge variant="brand" className="flex-none @max-[240px]/rail:hidden">{t('현재')}</Badge>}
            {w.prunable && <Badge variant="neutral" className="flex-none text-silver" title={t('이 worktree 의 폴더가 없습니다. 우클릭 메뉴에서 기록을 정리할 수 있습니다.')}>{t('폴더 없음')}</Badge>}
          </Item>
        ));
  const parts = [
    { id: 'local', title: t('로컬 branch'), count: locals.length, icon: <LaptopIcon size={16} />, list: localList },
    { id: 'remote', title: t('원격 branch'), count: remotes.length, icon: <CloudIcon size={16} />, list: remoteList },
    { id: 'tag', title: tc('목록', 'tag'), count: tagsHit.length, icon: <TagIcon size={16} />, list: tagList },
    // worktree 를 따로 만들어 쓰는 저장소에만 (주 worktree 하나뿐이면 구역을 내지 않음)
    ...(rail.worktrees.length > 1 ? [{ id: 'worktree', title: t('worktree'), count: wts.length, icon: <FolderIcon size={16} />, list: wtList }] : []),
  ];

  // 심플 화면(팝오버): 왼쪽 체크박스로 구역을 고르면, 고른 구역마다 오른쪽에 목록 창이 하나씩 붙어 팝오버가 옆으로 늘어남
  if (simple) {
    const open = parts.filter((p) => shown.includes(p.id));
    return (
      // 좁은 창(slim): 구역 고르기는 위에 한 줄(아이콘과 개수만), 목록은 그 아래에 팝오버 너비대로 쌓음. 옆으로 늘어놓으면 branch 이름이 두어 글자만 보임
      <div ref={rootRef} onKeyDown={onRailKey} style={{ maxWidth: room || undefined }} className="ga-rail relative flex min-h-0 flex-none slim:min-w-64 slim:flex-[0_1_auto] slim:flex-col">
        <nav aria-label={t('branch 지도')} className="flex w-max max-w-56 min-w-46 flex-none flex-col gap-0.5 border-r border-line bg-canvas px-2 pt-3.5 pb-3 slim:w-auto slim:max-w-none slim:min-w-0 slim:flex-row slim:flex-wrap slim:border-r-0 slim:border-b slim:py-2">
          <div className="px-2 pb-2 text-small font-semibold text-gray slim:hidden">{t('branch 지도')}</div>
          <div className="mb-1.5 slim:order-first slim:mb-0.5 slim:basis-full">{find}</div>
          {parts.map((p) => {
            const on = shown.includes(p.id);
            return (
              <label
                key={p.id}
                title={p.title}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-chip px-2 py-1.5 select-none transition-colors slim:w-auto slim:min-w-0 slim:flex-1 slim:justify-center slim:gap-1 slim:px-1.5 ${on ? 'bg-brand-subtle text-ink' : 'text-gray hover:bg-fill hover:text-ink'}`}
              >
                <input type="checkbox" checked={on} onChange={() => toggleShown(p.id)} className="size-3.5 flex-none cursor-pointer accent-brand" />
                <span className="flex-none">{p.icon}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold slim:hidden">{p.title}</span>
                <Badge variant="neutral" className="flex-none">{p.count}</Badge>
              </label>
            );
          })}
        </nav>
        {open.map((p) => {
          const w = paneW[p.id as keyof typeof paneW];
          return (
            <div key={p.id} style={{ width: w.width }} className="@container/rail relative flex min-h-0 min-w-32 flex-[0_1_auto] border-r border-line last:border-r-0 slim:w-auto! slim:border-r-0 slim:border-b slim:last:border-b-0 slim:[&>[role=separator]]:hidden">
              <aside ref={p.id === 'local' ? asideRef : undefined} aria-label={p.title} className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-surface px-2.5 pt-3 pb-4">
                <div className="flex items-center gap-1.5 px-2 pb-2 text-small font-semibold text-gray">{p.icon}{p.title}</div>
                {p.count ? p.list : <div className="px-2 py-1.5 text-small text-gray">{t('없음')}</div>}
              </aside>
              {w.handle}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div style={{ width }} className="ga-rail @container/rail relative flex min-h-0 flex-none mid:max-w-[max(30vw,10rem)] isle:z-4">
    <aside ref={asideRef} onKeyDown={onRailKey} className="ga-plate min-w-0 flex-1 overflow-y-auto overflow-x-hidden border-r border-line bg-surface px-2.5 pt-3.5 pb-5 isle:px-2 isle:pt-2.75">
      <div className="px-2 pb-2 text-small font-semibold text-gray isle:text-[12.5px] isle:font-bold isle:text-ink">{t('branch 지도')}</div>
      <div className="mb-2.5 isle:mx-1 isle:mb-2">{find}</div>
      {parts.map((p, i) => <Section key={p.id} id={p.id} title={p.title} count={p.count} icon={p.icon} first={i === 0} force={!!needle}>{p.list}</Section>)}
    </aside>
      {handle}
    </div>
  );
}
