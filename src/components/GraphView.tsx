// 커밋 그래프: SVG 한 장(선/점) + 행 div(ref 알약, 제목, 작성자, 시간). 행은 memo 로 필요한 것만 다시 그림
// 보이는 줄과 그 앞뒤만 그림 (줄 높이가 모두 ROW_H 라 자리를 셈으로 앎): 불러온 줄을 다 그리면 수만 줄에서 화면이 10초 넘게 멈춤
import { memo, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Search } from '../lib/useCommitSearch';
import { laneGap, links, nameAt, pillMax, textLanes, type Edge, type Link, type Row } from '../graph';
import { fmtDate, laneVar, relTime } from '../lib/git';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { AllBranchesIcon, OneBranchIcon, SearchIcon } from '../ui/icons';
import RefPill from '../ui/RefPill';
import Segmented from '../ui/Segmented';
import { t } from '../i18n';
import { glide } from '../lib/uiMode';

const ROW_H = 30;
const PAD = 14;
const OVER = 40; // 보이는 곳의 위아래로 더 그리는 줄 수
// lw: 레인 간격 (graph.ts 의 laneGap). 반올림: 간격이 홀수여도 2px 선이 픽셀에 딱 맞게
const laneX = (lane: number, lw: number) => Math.round(PAD + lane * lw + lw / 2);

export type FocusInfo = { hash: string; set: Set<string>; label: string; anc: number; desc: number };
export type ScrollReq = { hash: string; n: number; fx?: boolean }; // fx: 브랜치 지도에서 이동 → 도착 후 레인 비추기 + 행 물들이기
type Beam = { hash: string; chain: Set<string>; p0: Map<string, string>; tint: string; n: number };
// 심플 화면의 동그라미 모양: w = 커밋 안 한 변경, u = push 안 한 커밋, i = pull 안 한 커밋 (원격에만 있음)
export type Mark = 'w' | 'u' | 'i';

type Opts = { branch: string; remotes: Set<string>; colorOf: (name: string) => string; date: boolean; pills: number; tight: boolean }; // date: 시간을 '3분 전' 대신 날짜와 시각으로 (심플 화면). pills: 줄에 보일 알약 개수. tight: 글 칸이 좁아 시각 칸을 숨김

// 선 하나의 모양: 같은 레인을 지나는 동안은 세로선 하나로, 레인을 옮기는 줄에서만 곡선
const linkPath = ({ at, lanes }: Link, lw: number) => lanes.reduce((d, n, k) => {
  const x1 = laneX(n, lw), y1 = (at + k) * ROW_H + ROW_H / 2;
  if (!k) return `M${x1} ${y1}`;
  if (n === lanes[k - 1]) return n === lanes[k + 1] ? d : `${d}V${y1}`;
  const x0 = laneX(lanes[k - 1], lw);
  return `${d}C${x0} ${y1 - ROW_H * 0.4} ${x1} ${y1 - ROW_H * 0.6} ${x1} ${y1}`;
}, '');

// dim: 0 그대로, 1 흐리게, 2 굵게(beam). thin: 레인이 아주 많아 간격이 좁을 때
const LinkLine = memo(function LinkLine({ d, color, dim, dash, thin }: { d: string; color: number; dim: number; dash: boolean; thin: boolean }) {
  return (
    <path
      d={d}
      style={{ stroke: laneVar(color) }}
      strokeDasharray={dash ? '4 4' : undefined}
      className={`fill-none transition-[opacity,stroke-width] duration-300 [stroke-linecap:round] ${dim === 2 ? 'stroke-4' : thin ? 'stroke-1' : 'stroke-2'} ${dim === 1 ? 'opacity-[0.18]' : ''}`}
    />
  );
});

const DotRow = memo(function DotRow({ row, i, lw, head, dim, mark }: { row: Row; i: number; lw: number; head: boolean; dim: boolean; mark?: Mark }) {
  const cx = laneX(row.lane, lw), cy = i * ROW_H + ROW_H / 2;
  const col = laneVar(row.color);
  return (
    <g data-mark={mark} className={`transition-opacity ${dim ? 'opacity-[0.18]' : ''}`}>
      {head && <circle cx={cx} cy={cy} r={11} fill={col} opacity={0.2} />}
      {head && <circle data-head-ring className="fx-head-ring" cx={cx} cy={cy} r={5} fill="none" stroke={col} strokeWidth={1.5} />}
      {mark === 'u' && !head && <circle cx={cx} cy={cy} r={7.5} fill="var(--color-surface)" stroke={col} strokeWidth={1.4} />}
      {mark === 'w' || mark === 'i'
        ? <circle cx={cx} cy={cy} r={mark === 'w' ? 5.5 : 4.5} fill="var(--color-surface)" stroke={col} strokeWidth={1.8} strokeDasharray="2.6 2.2" />
        : row.isMerge
        ? <circle cx={cx} cy={cy} r={4.5} fill="var(--color-surface)" stroke={col} strokeWidth={2} />
        : <circle cx={cx} cy={cy} r={head ? 6 : 4.5} fill={col} />}
    </g>
  );
});

// 줄에 보이는 ref: HEAD 자체는 빼고, 현재 branch, 로컬 branch, 원격 branch, tag 순서로 (개수가 넘쳐 뒤쪽이 +N 으로 묶여도 현재 branch 는 남게)
const shownRefs = (refs: string[], remotes: Set<string>, cur = '') => {
  const rank = (n: string) => (n === cur ? -1 : n.startsWith('tag: ') ? 2 : remotes.has(n) ? 1 : 0);
  return refs.filter((n) => n !== 'HEAD' && !n.endsWith('/HEAD')).sort((a, b) => rank(a) - rank(b));
};
// 범위 버튼의 글자: 자리가 모자라면 아이콘만. 영어와 일본어는 글자가 길어 심플 화면의 기본 창에서도 검색 버튼과 겹치므로 더 일찍 숨김
const WORDS = '@max-[640px]/top:hidden [html:lang(ja)_&]:@max-[720px]/top:hidden [html:not(:lang(ko),:lang(zh))_&]:@max-[600px]/sbar:hidden';
// 히스토리 칸이 400px 보다 좁을 때 위 도구 줄에서 놓이는 순서
const NARROW = (n: 2 | 3) => (n === 2 ? '@max-[400px]/top:order-2' : '@max-[400px]/top:order-3');
// 말풍선(줄에 마우스를 올려 두면 뜸)을 줄 위에 띄울 때 필요한 높이. 이보다 위쪽 여백이 좁은 맨 위쪽 줄에서는 아래에 띄움
const TIP_ROOM = 116;
type Tip = { i: number; hash: string; below: boolean; left: number; width: number };

const GraphRow = memo(function GraphRow({ row, i, W, sel, hit, dim, flash, tint, soft, o }: { row: Row; i: number; W: number; sel: boolean; hit: boolean; dim: boolean; flash: number; tint?: string; soft?: boolean; o: Opts }) {
  const c = row.commit;
  const hasHead = c.refs.includes('HEAD');
  const all = shownRefs(c.refs, o.remotes, hasHead ? o.branch : '');
  // ref 가 많은 commit: 앞의 몇 개만 알약으로, 나머지는 +N (이름은 툴팁). 다 보이면 알약이 두어 글자씩으로 쪼그라들어 아무것도 못 읽음
  const refs = all.slice(0, o.pills), more = all.slice(o.pills);
  // 알약 칸은 46% 까지, 메시지가 짧으면 메시지가 쓰고 남는 데까지. ponytail: 메시지 폭은 글자 수로 어림함(한글과 한자 13px, 나머지 7.5px), 어긋나면 canvas measureText 로
  const rest = [...c.subject].reduce((w, ch) => w + (ch > '\u2e80' ? 13 : 7.5), 54 + (o.tight ? 0 : o.date ? 118 : 84));
  return (
    <div
      data-i={i}
      style={{ paddingLeft: W }}
      className={`flex h-7.5 cursor-pointer items-center gap-2.5 pr-4 transition-[background-color,opacity] ${sel ? 'bg-brand-subtle' : hit ? 'bg-warn-subtle isle:bg-warn-subtle/55' : 'hover:bg-fill'} ${dim ? 'opacity-20' : ''} ${flash ? 'relative' : ''}`}
    >
      {flash > 0 && <span key={flash} data-row-flash className="fx-flash" style={tint ? { background: `color-mix(in srgb, ${tint} 28%, transparent)` } : undefined} />}
      <span style={{ maxWidth: `max(46%, 100% - ${rest}px)` }} className="flex flex-[0_1_auto] gap-1.25 overflow-hidden">
        {hasHead && !c.refs.includes(o.branch) && (
          <span className="flex-none rounded-full bg-neutral-subtle px-2 text-small leading-[18px] whitespace-nowrap text-warn">detached HEAD</span>
        )}
        {/* 글 칸이 좁으면(o.tight) '현재' 표시를 빼고 이름을 보임: 현재 branch 는 큰 점과 왼쪽 목록으로 알 수 있음 */}
        {refs.map((n) => <RefPill key={n} name={n} colorOf={o.colorOf} remotes={o.remotes} current={hasHead && n === o.branch && !o.tight} />)}
        {more.length > 0 && <span title={more.map((n) => n.replace(/^tag: /, '')).join(', ')} className="flex-none rounded-full bg-neutral-subtle px-1.5 text-small leading-[18px] text-gray">+{more.length}</span>}
      </span>
      <span data-subj className={`min-w-0 flex-1 truncate ${row.isMerge || soft ? 'text-gray' : ''}`}>{c.subject}</span>
      {c.author ? <Avatar name={c.author} /> : <span className="size-5 flex-none" />}
      {/* 커밋 안 한 변경 줄(작성자 없음)은 날짜 대신 '방금'. 글 칸이 좁으면(o.tight) 시각 칸을 숨겨 메시지에 자리를 줌 (시각은 상세 패널과 말풍선에 있음) */}
      <span className={`${o.date ? 'w-27' : 'w-18.5'} flex-none text-right text-small text-silver ${o.tight ? 'hidden' : ''}`} title={o.date ? relTime(c.time) : c.hash.startsWith('WORK') ? undefined : `${fmtDate(c.time, true)}, ${c.hash.slice(0, 7)}`}>{o.date && c.author ? fmtDate(c.time, true) : relTime(c.time)}</span>
    </div>
  );
});

type Props = Omit<Opts, 'date' | 'pills' | 'tight'> & {
  rows: Row[];
  maxLanes: number;
  headHash: string | null;
  settleTick: number; // 브랜치 전환 후 데이터 갱신이 끝날 때마다 증가 (HEAD 행 스크롤, 하이라이트 트리거)
  selected: string | null;
  focus: FocusInfo | null;
  scrollReq: ScrollReq | null;
  count: number;
  hasMore: boolean;
  allBranches: boolean;
  onScope: (all: boolean) => void;
  onMore: () => void;
  onSelect: (hash: string | null) => void;
  onHover: (hash: string | null) => void;
  search: Search;
  // 심플 화면 전용. bar: 검색 묶음을 옮겨 그릴 자리(위 테두리). 주면 그림 안에는 선과 커밋만 남고, 끝까지 내리면 자동으로 더 불러옴
  bar?: HTMLElement | null;
  marks?: Map<string, Mark>;
  onMenu?: (at: { clientX: number; clientY: number }, hash: string) => void; // 줄 우클릭 메뉴
  banner?: ReactNode; // 히스토리 바로 위에 놓는 띠 (멈춰 있는 작업)
  loading: boolean; // 저장소를 처음 읽는 중. 다 읽었는데 줄이 없으면 commit 이 없는 저장소라고 알림
  logBad: boolean; // git log 가 실패해 줄이 없음
};

export default function GraphView(p: Props) {
  const { rows, maxLanes, headHash, selected, focus, scrollReq, onSelect, onHover, onMenu } = p;
  // 목록 너비: 레인 간격과 줄의 알약 개수를 여기에 맞춤 (branch 가 많아도 메시지 자리가 남게)
  const [listW, setListW] = useState(0);
  const lw = laneGap(listW, maxLanes, PAD);
  const W = PAD * 2 + maxLanes * lw;
  const textW = listW - W; // 글 칸: 알약, 메시지, 작성자, 시각
  const [win, setWin] = useState({ from: 0, to: OVER * 2 }); // 그리는 줄의 범위
  const measure = () => {
    const box = scrollRef.current;
    if (!box) return;
    const step = OVER / 2, from = Math.max(0, Math.floor(box.scrollTop / ROW_H / step) * step - OVER), to = Math.ceil((box.scrollTop + box.clientHeight) / ROW_H / step) * step + OVER;
    setWin((w) => (w.from === from && w.to === to ? w : { from, to }));
  };
  useLayoutEffect(measure, [rows]); // 줄이 줄면(저장소를 바꿈) 스크롤 자리가 당겨지므로 다시 잼
  // 그리지 않은 줄로도 스크롤하고 자리를 잴 수 있게, 보이지 않는 표식 하나를 그 줄에 놓고 돌려줌 (줄이 없으면 null)
  const markRef = useRef<HTMLDivElement>(null);
  const rowAt = (i: number) => { if (i >= 0 && markRef.current) markRef.current.style.top = `${i * ROW_H}px`; return i < 0 ? null : markRef.current; };
  const searchRef = useRef<HTMLInputElement>(null);
  const { search } = p;
  // 1분마다 'n분 전' 을 다시 적음 (줄은 memo 라 o 가 바뀌어야 다시 그림)
  const [min, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { const id = window.setInterval(tick, 60_000); return () => window.clearInterval(id); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo<Opts>(() => ({ branch: p.branch, remotes: p.remotes, colorOf: p.colorOf, date: p.bar !== undefined, pills: pillMax(textW), tight: textW < 330 }), [p.branch, p.remotes, p.colorOf, p.bar !== undefined, pillMax(textW), textW < 330, min]);

  // 포커스(조상+자손) 밖은 흐리게. 선은 양끝이 모두 포커스 안이거나 불러온 범위 밖으로 나가는 경우만 진하게
  // 검색 중이면 일치한 커밋이 포커스를 대신함 (검색이 선택 포커스보다 우선)
  // 브랜치 지도에서 이동한 직후 잠깐(beam): 그 브랜치의 첫 부모 줄기만 굵게, 나머지는 흐리게 (포커스, 검색보다 우선)
  const [beam, setBeam] = useState<Beam | null>(null);
  const dimSet = beam?.chain ?? (search.active ? (search.matches.size ? search.matches : null) : focus?.set ?? null); // 찾은 것이 없으면 흐리게 하지 않음
  const lines = useMemo(() => links(rows), [rows]);
  const pads = useMemo(() => textLanes(rows, maxLanes), [rows, maxLanes]);
  const paths = useMemo(() => lines.map((l) => linkPath(l, lw)), [lines, lw]);
  const { edgeDim, dotDim } = useMemo(() => {
    const set = dimSet;
    const loaded = new Set(rows.map((r) => r.commit.hash));
    const onEdge = (e: Edge) => !set || (set.has(e.child ?? '') && (set.has(e.hash ?? '') || !loaded.has(e.hash ?? '')));
    const onBeam = (e: Edge) => !!beam && beam.chain.has(e.child ?? '') && beam.p0.get(e.child ?? '') === e.hash;
    return {
      edgeDim: lines.map(({ e }) => (onBeam(e) ? 2 : onEdge(e) ? 0 : 1)),
      dotDim: rows.map((r) => !!set && !set.has(r.commit.hash)),
    };
  }, [rows, lines, dimSet, beam]);
  // 점선: 커밋 안 한 변경과 pull 안 한 커밋에서 내려가는 선
  const marks = p.marks;
  const dashed = (e: Edge) => { const m = marks?.get(e.child ?? ''); return m === 'w' || m === 'i'; };
  // 심플 화면: 끝 가까이 내리면 더 불러옴 (불러오는 중의 거듭된 요청은 App 의 onMore 가 거름)
  const onScroll = () => {
    measure();
    const box = scrollRef.current;
    if (p.bar === undefined || !box || !p.hasMore || box.scrollTop + box.clientHeight < box.scrollHeight - 240) return;
    p.onMore();
  };

  // 이동 요청 하나에 한 번만: rows 는 새로고침마다 바뀌므로, 이미 옮긴 요청으로 다시 옮기면 사용자가 내려 둔 목록이 옛 자리로 되돌아감
  const scrolled = useRef(0);
  useEffect(() => {
    if (!scrollReq || scrolled.current === scrollReq.n) return;
    const i = rows.findIndex((r) => r.commit.hash === scrollReq.hash);
    if (i < 0) return;
    scrolled.current = scrollReq.n;
    rowAt(i)?.scrollIntoView({ block: 'center', behavior: glide() });
  }, [scrollReq, rows]);

  // 새로 찾은 것이 화면에 하나도 없으면(보이는 줄이 모두 흐림) 아래쪽 첫 일치로 한 번 옮김. 같은 검색어의 결과가 새로고침으로 다시 와도 옮기지 않음
  const asked = `${search.mode}|${search.q.trim()}`, shownFor = useRef('');
  useEffect(() => {
    const box = scrollRef.current;
    if (!search.active) shownFor.current = '';
    if (!search.active || search.busy || !box || shownFor.current === asked) return;
    shownFor.current = asked;
    const top = box.scrollTop / ROW_H, hits = rows.flatMap((r, i) => (search.matches.has(r.commit.hash) ? [i] : []));
    if (hits.some((i) => i >= top && i + 1 <= top + box.clientHeight / ROW_H)) return;
    rowAt(hits.find((i) => i > top) ?? hits.pop() ?? -1)?.scrollIntoView({ block: 'center', behavior: glide() });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 찾기가 끝나는 순간에만
  }, [asked, search.active, search.busy]);

  // fx 이동: 스크롤이 멈춘 뒤 beam 1.4초 (이미 보이는 행이면 바로)
  useEffect(() => {
    if (!scrollReq?.fx) return;
    const i = rows.findIndex((r) => r.commit.hash === scrollReq.hash);
    const el = rowAt(i);
    const box = scrollRef.current;
    if (i < 0 || !el || !box) return;
    const byHash = new Map(rows.map((r) => [r.commit.hash, r.commit]));
    const chain = new Set<string>(), p0 = new Map<string, string>();
    for (let c = byHash.get(scrollReq.hash); c && !chain.has(c.hash); c = byHash.get(c.parents[0])) {
      chain.add(c.hash);
      if (c.parents[0]) p0.set(c.hash, c.parents[0]);
    }
    let off = 0;
    const start = () => {
      if (off) return;
      off = window.setTimeout(() => setBeam(null), 1400);
      setBeam({ hash: scrollReq.hash, chain, p0, tint: laneVar(rows[i].color), n: scrollReq.n });
    };
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    // ponytail: scrollend 미발생(스크롤 거리 0 근처) 대비 700ms 안전 타이머
    const fallback = window.setTimeout(start, r.top >= b.top && r.bottom <= b.bottom ? 0 : 700);
    box.addEventListener('scrollend', start, { once: true });
    return () => { box.removeEventListener('scrollend', start); window.clearTimeout(fallback); window.clearTimeout(off); setBeam(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 이동 요청에만 반응 (자동 새로고침으로 rows 가 바뀌어도 다시 재생 안 함)
  }, [scrollReq]);

  // 브랜치 전환: HEAD 행이 안 보이면 가운데로 스크롤 + 행 하이라이트 한 번 (1.2초 뒤 제거)
  const scrollRef = useRef<HTMLDivElement>(null);
  // layout effect: 첫 그림 전에 너비를 알아야 줄 간격이 한 번 출렁이지 않음
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    setListW(box.clientWidth);
    measure();
    const ro = new ResizeObserver(() => { setListW(box.clientWidth); measure(); });
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  const [flash, setFlash] = useState(0);
  const headRef = useRef(headHash);
  headRef.current = headHash;
  useEffect(() => {
    if (!p.settleTick) return;
    const el = headRef.current ? rowAt(rows.findIndex((r) => r.commit.hash === headRef.current)) : null;
    if (!el) return;
    const box = scrollRef.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (box && (r.top < box.top || r.bottom > box.bottom)) {
      el.scrollIntoView({ block: 'center', behavior: glide() });
    }
    setFlash(p.settleTick);
    const t = window.setTimeout(() => setFlash(0), 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 전환 완료 신호(settleTick)에만 반응
  }, [p.settleTick]);

  // 좁은 창에서는 상세 패널이 아래쪽을 덮음(--ga-under → scroll-padding): 고른 줄이 그 밑에 깔리면 보이는 곳까지 올림
  useEffect(() => {
    const box = scrollRef.current;
    const el = selected ? rowAt(rows.findIndex((r) => r.commit.hash === selected)) : null;
    if (!box || !el) return;
    const pad = parseFloat(getComputedStyle(box).scrollPaddingBottom) || 0;
    if (!pad) return;
    // 56: 패널 바로 위에 뜨는 선택 알림 자리
    const over = el.getBoundingClientRect().bottom - (box.getBoundingClientRect().bottom - pad - 56);
    if (over > 0) box.scrollBy({ top: over, behavior: glide() });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 선택이 바뀔 때만
  }, [selected]);

  // ↑, ↓: 고른 commit 에서 위아래 줄로 선택을 옮김. 고른 것이 없으면 HEAD 줄부터 (입력 칸 안이거나 창, 메뉴가 떠 있으면 무시. 맨 위의 'commit 안 한 변경' 줄로는 가지 않음)
  // PageUp, PageDown 은 10줄씩, Home, End 는 불러온 범위의 처음과 끝으로
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey); // 메뉴 키: 고른 commit 의 우클릭 메뉴
      const step = key ? 0 : ({ ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10, Home: -Infinity, End: Infinity } as Record<string, number>)[e.key];
      if (step === undefined || !selected && !/^Arrow/.test(e.key) || e.ctrlKey || e.altKey || e.metaKey || (e.shiftKey && !key)) return;
      if ((e.target instanceof Element && e.target.closest('input, textarea, select')) || document.querySelector('[role="dialog"], [role="menu"], [data-diff-modal], [data-diff-side]')) return;
      const i = rows.findIndex((r) => r.commit.hash === selected);
      if (key) {
        if (i < 0 || !onMenu || (e.target instanceof Element && e.target.closest('[data-row]'))) return; // 상세 패널의 파일 줄은 제 메뉴를 엶
        e.preventDefault();
        const at = rowAt(i)!;
        at.scrollIntoView({ block: 'nearest' });
        const b = at.getBoundingClientRect();
        return void requestAnimationFrame(() => onMenu({ clientX: b.left + PAD * 2 + pads[i] * lw, clientY: b.bottom }, rows[i].commit.hash)); // 방금 한 스크롤의 이벤트가 지나간 뒤에: 메뉴는 스크롤하면 닫힘
      }
      let j = selected ? Math.min(rows.length - 1, Math.max(0, i + step)) : Math.max(0, rows.findIndex((r) => r.commit.hash === headRef.current));
      while (marks?.get(rows[j]?.commit.hash) === 'w') j++;
      if (selected && i < 0 || j === i || j >= rows.length) return;
      e.preventDefault();
      onSelect(rows[j].commit.hash);
      rowAt(j)?.scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, rows, marks, onSelect, onMenu, pads, lw]);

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

  const hashAt = (t: EventTarget | null) => {
    if (!(t instanceof Element)) return null;
    const r = t.closest<HTMLElement>('[data-i]');
    return r ? rows[Number(r.dataset.i)].commit.hash : null;
  };
  const clearOnBlank = (e: MouseEvent) => {
    if (e.target instanceof Element && !e.target.closest('[data-i], button')) onSelect(null);
  };

  const simple = p.bar !== undefined;
  const shown = rows.slice(win.from, win.to);

  // 말풍선: 줄에 마우스를 잠깐 올려 두면 그 commit 의 메시지, ref, 작성자, 시각, hash 를 줄 위에 띄움.
  // 창이 좁아 메시지가 잘린(또는 아예 안 보이는) 줄에서만 뜸
  const [tip, setTip] = useState<Tip | null>(null);
  const tipTimer = useRef(0);
  const tipAt = useRef(-1);
  const hoverTip = (target: EventTarget | null) => {
    const el = target instanceof Element ? target.closest<HTMLElement>('[data-i]') : null;
    const i = el ? Number(el.dataset.i) : -1;
    if (i === tipAt.current) return;
    tipAt.current = i;
    window.clearTimeout(tipTimer.current);
    setTip(null);
    if (!el) return;
    tipTimer.current = window.setTimeout(() => {
      const subj = el.querySelector<HTMLElement>('[data-subj]'), box = scrollRef.current;
      if (el.title || !subj || !box || subj.scrollWidth <= subj.clientWidth) return;
      setTip({ i, hash: rows[i]?.commit.hash ?? '', below: i * ROW_H - box.scrollTop < TIP_ROOM, left: box.scrollLeft + 10, width: Math.min(box.clientWidth - 20, 440) });
    }, 300);
  };
  useEffect(() => () => window.clearTimeout(tipTimer.current), []);
  // 마우스를 움직여 들어왔을 때부터 hover 로 봄: 메뉴나 창이 닫히며 가만히 있던 마우스 아래에 히스토리가 드러난 것만으로 다른 줄이 흐려지지 않게
  const over = useRef(false);
  const hoverRow = (target: EventTarget | null) => { onHover(hashAt(target)); hoverTip(target); };
  // 레인의 선 위에서는 그 선의 branch 이름을 툴팁으로 (선은 줄 아래에 깔려 있어 마우스를 직접 받지 못하므로 줄에서 자리로 찾음)
  const hoverLine = (e: MouseEvent) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-i]') : null;
    if (!el) return;
    const b = el.getBoundingClientRect(), x = e.clientX - b.left, lane = Math.round((x - PAD - lw / 2) / lw);
    const name = x < W && Math.abs(x - laneX(lane, lw)) <= 5 ? nameAt(rows, Number(el.dataset.i), e.clientY - b.top >= ROW_H / 2, lane) : '';
    if (el.title !== name) el.title = name;
  };
  const tipRow = tip && rows[tip.i]?.commit.hash === tip.hash ? rows[tip.i] : undefined; // 그사이 목록이 바뀌었으면(저장소 전환, 새 commit) 숨김
  const tipRefs = tipRow ? shownRefs(tipRow.commit.refs, p.remotes, tipRow.commit.refs.includes('HEAD') ? p.branch : '') : [];
  // 심플 화면의 위 띠가 좁으면(520px 아래) 검색 묶음을 아이콘 하나로 접고, 누르면 아래로 펼침. 넓을 때는 sOpen 이 켜져 있어도 그대로 한 줄
  const [sOpen, setSOpen] = useState(false);
  const sbarRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sOpen) return;
    const onDown = (e: PointerEvent) => { if (!(e.target instanceof Node && sbarRef.current?.contains(e.target))) setSOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [sOpen]);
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
  }, [sOpen, p.bar]);
  const hint = search.mode === 'text' ? t('commit 검색 — 메시지, 작성자, 해시') : search.mode === 'file' ? t('파일 경로 — 예: src/App.tsx') : t('코드 — 이 글자를 넣거나 뺀 commit');
  // Enter 가 할 일: 아직 가 보지 않은 일치가 있으면 그리로, 마지막 일치이거나 일치가 없으면 더 오래된 commit 에서 찾음
  const found = !search.more ? undefined : search.order.length && search.order[search.order.length - 1] !== selected ? t('(불러온 {n}개 중, Enter 로 이동)', { n: p.count }) : t('(불러온 {n}개 중, Enter 로 더 찾기)', { n: p.count });
  const head = (
      <div ref={sbarRef} className={simple ? '@container/sbar relative flex min-w-0 flex-1 items-center gap-2' : '@container/top flex flex-wrap items-center gap-x-3 gap-y-2 overflow-hidden px-4 py-2.5'}>
        {/* 범위 선택: 심플 화면에서는 위 띠의 branch 버튼 바로 오른쪽에 놓임 */}
        <Segmented
          small
          label={t('범위')}
          value={p.allBranches ? 'all' : 'cur'}
          onChange={(k) => p.onScope(k === 'all')}
          items={[
            { key: 'all', title: t('모든 branch'), label: <span className="flex items-center gap-1"><AllBranchesIcon size={13} /><span className={WORDS}>{t('모든 branch')}</span></span> },
            { key: 'cur', title: t('현재 branch'), label: <span className="flex items-center gap-1"><OneBranchIcon size={13} /><span className={WORDS}>{t('현재 branch')}</span></span> },
          ]}
        />
        {/* 검색 중에 좁으면 전체 개수보다 일치 개수를 보임 */}
        {!simple && <span className={`whitespace-nowrap text-gray ${search.active ? '@max-[900px]/top:hidden' : '@max-[640px]/top:hidden'}`}>{p.count ? t('commit {n}개', { n: p.hasMore ? `${p.count}+` : p.count }) : ''}</span>}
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
          className={`flex min-w-0 items-center justify-end gap-2 ${simple ? `flex-1 ${sOpen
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
  return (
    <main className="ga-bg relative flex min-w-0 flex-1 flex-col">
      {/* 늘 한 줄: 상세 패널이 열려 좁아질 때 줄이 바뀌면 목록이 밀려, 같은 자리를 이어 누를 때 다른 commit 이 눌림. 심플 화면에서는 위 테두리로 옮겨 그림 */}
      {simple ? p.bar && createPortal(head, p.bar) : head}
      {p.banner}
      <div ref={scrollRef} className={`relative flex-1 scroll-pb-(--ga-under) overflow-auto pb-[calc(var(--ga-under,0px)+5rem)] ${simple ? 'pt-1.5' : ''}`} onClick={clearOnBlank} onScroll={onScroll}>
        {!rows.length && <div className="px-4 py-10 text-center text-caption text-gray [animation:fade_150ms_ease_300ms_backwards]">{p.loading ? t('불러오는 중…') : p.logBad ? t('commit 목록을 읽지 못했습니다.') : t('아직 commit이 없습니다. 변경에서 파일을 stage하고 첫 commit을 만드세요.')}</div>}
        <div className="relative">
          <svg className="pointer-events-none absolute top-0 left-0 overflow-visible [overflow-anchor:none]" width={W} height={rows.length * ROW_H + ROW_H / 2}>
            <g>{lines.map(({ e, at, lanes }, i) => at < win.to && at + lanes.length > win.from && <LinkLine key={`${e.child} ${e.hash}`} d={paths[i]} color={e.color} dim={edgeDim[i]} dash={dashed(e)} thin={lw < 4} />)}</g>
            <g>{shown.map((r, n) => <DotRow key={r.commit.hash} row={r} i={win.from + n} lw={lw} head={r.commit.hash === headHash} dim={dotDim[win.from + n]} mark={marks?.get(r.commit.hash)} />)}</g>
          </svg>
          <div
            className="relative overflow-clip" // 표식이 옛 자리에 남아도 스크롤 높이가 늘지 않게
            onClick={(ev) => { const h = hashAt(ev.target); if (h) onSelect(h); }}
            onContextMenu={(ev) => { const h = hashAt(ev.target); if (h && onMenu) { ev.preventDefault(); onMenu(ev, h); } }}
            onMouseOver={(ev) => { if (over.current) hoverRow(ev.target); }}
            onMouseMove={(ev) => { if (!over.current) { over.current = true; hoverRow(ev.target); } hoverLine(ev); }}
            onMouseLeave={() => { over.current = false; hoverRow(null); }}
          >
            {/* 그리지 않은 줄의 자리. 새 commit 이 위에 들어올 때 브라우저가 보던 줄을 제자리에 붙들게(scroll anchoring) 이 칸의 style 이 아니라 따로 둠. 선과 표식은 그 기준에서 뺌 */}
            <div style={{ height: Math.min(win.from, rows.length) * ROW_H }} />
            <div ref={markRef} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-7.5 [overflow-anchor:none]" />
            {shown.map((r, n) => (
              <GraphRow key={r.commit.hash} row={r} i={win.from + n} W={PAD * 2 + pads[win.from + n] * lw} sel={r.commit.hash === selected} hit={search.active && search.matches.has(r.commit.hash)} dim={dotDim[win.from + n]} flash={r.commit.hash === beam?.hash ? beam.n : r.commit.hash === headHash ? flash : 0} tint={r.commit.hash === beam?.hash ? beam.tint : undefined} soft={marks?.get(r.commit.hash) === 'w' || marks?.get(r.commit.hash) === 'i'} o={o} />
            ))}
            <div style={{ height: Math.max(0, rows.length - win.to) * ROW_H }} />
          </div>
          {tip && tipRow && (
            // 줄 위(맨 위쪽 줄은 아래)에 보이는 폭에 맞춰 띄우고, 꼬리가 그 commit 의 점을 가리킴. 누를 것이 없어 마우스는 그대로 통과
            <div
              role="tooltip"
              style={{ left: tip.left, width: tip.width, ...(tip.below ? { top: (tip.i + 1) * ROW_H + 8 } : { bottom: (rows.length - tip.i) * ROW_H + 8 }) }}
              className="pointer-events-none absolute z-10 animate-fade rounded-card border border-line bg-surface px-3 py-2 shadow-subtle"
            >
              <i aria-hidden style={{ left: Math.max(14, Math.min(tip.width - 14, laneX(tipRow.lane, lw) - tip.left)) }} className={`absolute -ml-1.25 size-2.5 rotate-45 border-line bg-surface ${tip.below ? '-top-1.5 border-t border-l' : '-bottom-1.5 border-r border-b'}`} />
              <div className="line-clamp-2 font-semibold wrap-break-word">{tipRow.commit.subject}</div>
              {tipRefs.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.25">
                  {/* 8개까지만: 더 많으면 말풍선이 창 위로 넘침. 전부는 상세 패널에 */}
                  {tipRefs.slice(0, 8).map((n) => <RefPill key={n} name={n} colorOf={p.colorOf} remotes={p.remotes} current={n === p.branch && tipRow.commit.refs.includes('HEAD')} />)}
                  {tipRefs.length > 8 && <span className="rounded-full bg-neutral-subtle px-1.5 text-small leading-[18px] text-gray">+{tipRefs.length - 8}</span>}
                </div>
              )}
              {tipRow.commit.author && (
                <div className="mt-1.5 flex items-center gap-1.5 text-small text-gray">
                  <Avatar name={tipRow.commit.author} />
                  <span className="min-w-0 truncate">{tipRow.commit.author}</span>
                  <span className="flex-1" />
                  <span className="flex-none">{relTime(tipRow.commit.time)}</span>
                  <span className="flex-none font-mono text-silver">{tipRow.commit.hash.slice(0, 7)}</span>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="p-4 text-center">
          {p.hasMore && !simple && <Button variant="outline" onClick={p.onMore}>{t('더 불러오기')}</Button>}
        </div>
      </div>
      {/* 좁으면 두 줄로 꺾여 아래쪽 commit 을 가리므로 보이지 않음 */}
      {focus && focus.hash === selected && !o.tight && (
        <div className="pointer-events-none absolute right-[calc(var(--ga-side,0px)+1rem)] bottom-[calc(var(--ga-under,0px)+0.875rem)] rounded-card border border-line bg-surface/90 px-3 py-2 text-small text-ink shadow-subtle backdrop-blur-sm">
          {t('선택: {label}, 조상 {anc}, 자손 {desc}', { label: focus.label, anc: p.hasMore ? `${focus.anc}+` : focus.anc, desc: focus.desc })}
        </div>
      )}
    </main>
  );
}
