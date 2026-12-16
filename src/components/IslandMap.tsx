// 섬 지도: 섬 하나가 branch 하나(그 branch 에만 있는 commit), 칸 하나가 commit 하나.
// 섬 가운데가 오래된 commit, 바닷가가 최근 commit. 갈라져 나온 섬은 갈라진 칸과 다리로 이어짐.
// 칸을 누르면 왼쪽에서 그 섬의 기록 줄이, 오른쪽에서 그 commit 의 세부가 밀려 나옴
// git 기능이 지도에서 보이는 모습:
//   push 안 한 commit = 점선 테두리의 빈 칸 (push 중에는 깜빡임), 원격에만 있는 branch = 흐린 섬 (fetch, pull 중에는 깜빡임)
//   fetch, pull, commit, merge, cherry-pick 뒤 새로 생기거나 주인이 바뀐 칸 = 솟아오르는 움직임
//   merge = 들어온 commit 칸에서 merge commit 칸으로 가는 실선 (고른 섬, 고른 commit 에 닿는 것만 진하게),
//   같은 변경(cherry-pick, rebase) = 고른 칸에서 짝 칸으로 가는 점선
//   섬(칸, 바탕 땅, 이름표 어디든)을 끌어 다른 로컬 branch 의 섬에 놓으면 그 branch 로 merge 하는 메뉴 (칸에서 시작했으면 cherry-pick 도)
// 글자, 선 굵기, 표시 점은 지도 크기, 확대와 상관없이 화면 px 로 그림 (useZoom 의 px)
import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode, type WheelEvent } from 'react';
import { fmtDate, laneVar, lsGet, lsSet, type Git } from '../lib/git';
import {
  LOG_ARGS, REF_ARGS, claim, hashOf, labelCands, tone, defaultRef, mainOf, freshTiles, layLabels, mergeLinks, parseCommits, parseRefs, place, pushed, tileIndex, twins,
  type Cell, type Flag, type ICommit, type Island, type Rect,
} from '../islands';
import { t } from '../i18n';
import Badge from '../ui/Badge';

const S = 11; // 육각 칸 반지름
const DRAWER = 300;
const LAND = 'color-mix(in srgb, var(--color-silver) 30%, var(--color-surface))';
const xy = (c: Cell) => [S * Math.sqrt(3) * (c[0] + c[1] / 2), S * 1.5 * c[1]];
const corner = (x: number, y: number, deg: number) => [x + S * Math.cos((deg * Math.PI) / 180), y + S * Math.sin((deg * Math.PI) / 180)];
const num = (n: number) => n.toLocaleString();
type Box = [number, number, number, number]; // viewBox: x, y, 너비, 높이
const ZOOM_MAX = 8; // 가장 크게: 지도 전체의 8배
const ZOOM_OUT = 3; // 가장 작게: 지도 전체의 3분의 1
// 섬 색: branch 이름에서만 고른 레인 색. 히스토리의 레인과 상관없어 checkout 해도 바뀌지 않음 (이웃 섬이 같은 색일 수 있음)
const colorOf = (name: string) => laneVar(Math.abs(hashOf(name)) % 100);
const MAX = 3000; // ponytail: 모든 branch 를 합쳐 최근 3000 commit 만 읽음. 더 오래된 commit 은 섬에서 빠짐
const ANIM = 400; // ponytail: 한 번에 움직이는 칸 수의 한도. 넘으면 움직임 없이 그림
// 본섬 기억 (원격 기본 branch 가 없는 저장소): ga.map.main 에 [저장소 경로(소문자), branch] 목록, 최근에 쓴 MAINS 개만.
// 앱을 다시 켜도, 다른 branch 를 checkout 한 채 켜도 본섬이 그대로
const MAINS = 50;
const mainsOf = (): [string, string][] => { try { const v = JSON.parse(lsGet('ga.map.main') ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const keptMain = (repo: string) => mainsOf().find(([p]) => p === repo.toLowerCase())?.[1] ?? null;
const keepMain = (repo: string, name: string) => {
  const k = repo.toLowerCase(), all = mainsOf();
  const last = all[all.length - 1];
  if (last?.[0] === k && last[1] === name) return;
  lsSet('ga.map.main', JSON.stringify([...all.filter(([p]) => p !== k), [k, name]].slice(-MAINS)));
};
export type MapRef = { name: string; local: boolean; hash: string }; // 섬(branch)과 그 위의 commit 칸
type Data = {
  commits: Map<string, ICommit>; islands: Island[]; flags: Flag[]; cells: Cell[][]; owner: Map<string, number>;
  where: Map<string, [number, number]>; // commit → [섬, 순번]
  out: Set<string> | null; // push 된 commit (원격이 없으면 null)
  same: Map<string, string[]>; // 같은 변경의 다른 commit
  fresh: Map<string, number>; // 방금 생겼거나 섬이 바뀐 commit → 움직임 순서
};
type Pt = [number, number];
/** 끄는 섬 i 와 누른 자리: k = 누른 commit 칸의 순번 (이름표에서 시작하면 null), ox, oy = 누른 지도 좌표 */
type Grab = { i: number; k: number | null; ox: number; oy: number };
/** 섬을 다른 섬에 놓음: src 를 dst 로 merge, hash = 끌기를 시작한 commit 칸 (이름표에서 시작하면 null) */
export type BranchDrop = { src: string; dst: string; hash: string | null };
type Shape = ReturnType<typeof shapes>;

// 칸은 육각보다 작게(TILE) 그리고 같은 색 둥근 테두리(ROUND)로 모서리를 굴림. 남는 틈으로 바탕 땅이 보임
const TILE = 0.74, ROUND = S * 0.2;
const LABEL = 12; // 섬 이름 글자 크기 (화면 px)
const HEX = [30, 90, 150, 210, 270, 330];
const hexPoints = (x: number, y: number, f = 1) => HEX.map((a) => {
  const [px, py] = corner(x, y, a);
  return `${(x + (px - x) * f).toFixed(1)},${(y + (py - y) * f).toFixed(1)}`;
}).join(' ');
const line = (a: number[], b: number[]) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
const short = (s: string) => (s.length > 24 ? s.slice(0, 23) + '…' : s);
// 글자 폭(화면 px): 앱 글꼴로 실제로 잰 값 (canvas measureText, 한 번 잰 것은 기억). canvas 를 못 쓰면 어림값 (라틴 0.6em, 한중일 1em)
const widths = new Map<string, number>();
let pen: CanvasRenderingContext2D | null | undefined;
const textWidth = (s: string, size = LABEL, weight = 600) => {
  const k = `${weight} ${size} ${s}`;
  let w = widths.get(k);
  if (w === undefined) {
    pen ??= document.createElement('canvas').getContext('2d');
    if (pen) { pen.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`; w = pen.measureText(s).width; }
    else w = [...s].reduce((a, ch) => a + (ch.charCodeAt(0) > 0x2e7f ? 1 : 0.6), 0) * size;
    widths.set(k, w);
  }
  return w;
};
// 왼쪽 기록 줄: 화면 밖 줄은 그리기를 미룸 (줄이 수천 개여도 섬을 고를 때 느려지지 않게). 크기는 한 줄 높이 어림값
const ROW = { contentVisibility: 'auto', containIntrinsicSize: 'auto 44px' } as const;
// 칸들을 육각형 하나씩 이은 path 하나 (둘레 띠, 끄는 섬의 사본)
const hexPath = (cells: Cell[], f: number) => cells.map((c) => { const [x, y] = xy(c); return `M${hexPoints(x, y, f).replace(/ /g, 'L')}Z`; }).join('');
const LEGEND_HEX = '8,2.5 12.8,5.2 12.8,10.8 8,13.5 3.2,10.8 3.2,5.2';

// 섬 모양은 배치가 바뀔 때만 계산 (섬마다 칸 중심의 범위와 가운데, 둘레 띠용 육각 path, 다리, merge 선, 이름표가 피할 칸, 전체 범위)
function shapes({ islands, cells, commits, where }: Data) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pts: { x: number; y: number; i: number }[] = [];
  const land = islands.map((isl, i) => {
    let sx = 0, l = Infinity, top = Infinity, r = -Infinity, bot = -Infinity;
    const own: { x: number; y: number }[] = [];
    for (const c of cells[i]) {
      const [x, y] = xy(c);
      pts.push({ x, y, i });
      own.push({ x, y });
      sx += x; l = Math.min(l, x); r = Math.max(r, x); top = Math.min(top, y); bot = Math.max(bot, y);
    }
    x0 = Math.min(x0, l); x1 = Math.max(x1, r); y0 = Math.min(y0, top); y1 = Math.max(y1, bot);
    const parent = cells[isl.parent];
    const bridge = parent ? line(xy(parent[Math.min(isl.fork, parent.length - 1)]), xy(cells[i][0])) : '';
    return { cx: sx / cells[i].length, l, top, r, bot, own, bridge, hex: hexPath(cells[i], 1) };
  });
  const at = (h: string) => { const [i, k] = where.get(h)!; return { i, p: xy(cells[i][k]) }; };
  const merges = mergeLinks(commits, where).map(([from, to]) => {
    const a = at(from), b = at(to);
    return { from, to, fi: a.i, ti: b.i, a: a.p, b: b.p };
  });
  const pad = S * 4;
  const box = (islands.length ? [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2] : [0, 0, 1, 1]) as Box;
  return { land, merges, pts, box };
}

// 섬마다 바탕 땅과 칸. 자료, 색, 원격 작업이 바뀔 때만 다시 그림 (휠 확대 때마다 수천 칸을 다시 그리지 않게).
// 바탕 땅은 칸보다 넓게 깔아 섬 윤곽을 둥글게 하고, 칸과 같은 data-i, data-k 를 달아 틈을 눌러도 그 칸으로 침.
// 섬마다 바닷가(그 branch 의 최근 commit)일수록 branch 색이 진함 (tone: 날짜가 아니라 섬 안 순서). push 안 한 commit 은 테두리만 (나이와 상관없이 잘 보이는 진하기)
const Tiles = memo(function Tiles({ data, busy }: { data: Data; busy: Props['busy'] }) {
  const base = 'color-mix(in srgb, var(--c) 16%, var(--color-canvas))';
  return data.islands.map((isl, i) => (
    <g key={isl.name + isl.local} style={{ ['--c' as string]: colorOf(isl.name) }} opacity={isl.local ? 1 : 0.45}
      className={!isl.local && (busy === 'fetch' || busy === 'pull') ? 'fx-tide' : undefined}>
      <g fill={base} stroke={base} strokeWidth={S * 0.5} strokeLinejoin="round">
        {isl.commits.map((h, k) => {
          const [x, y] = xy(data.cells[i][k]);
          return <polygon key={h} data-i={i} data-k={k} points={hexPoints(x, y)} />;
        })}
      </g>
      {isl.commits.map((h, k) => {
        const [x, y] = xy(data.cells[i][k]), fresh = data.fresh.get(h), solid = !data.out || data.out.has(h);
        const pct = tone(k, isl.commits.length);
        const col = `color-mix(in srgb, var(--c) ${pct}%, ${LAND})`;
        const edge = solid ? col : `color-mix(in srgb, var(--c) ${Math.max(pct, 85)}%, ${LAND})`;
        const cls = [fresh !== undefined && 'fx-land', !solid && busy === 'push' && 'fx-tide'].filter(Boolean).join(' ') || undefined;
        return (
          <polygon key={h} data-i={i} data-k={k} points={hexPoints(x, y, solid ? TILE : TILE + 0.06)} strokeLinejoin="round"
            fill={solid ? col : `color-mix(in srgb, ${col} 16%, transparent)`} stroke={edge}
            strokeWidth={solid ? ROUND : S * 0.16} strokeDasharray={solid ? undefined : `${S * 0.26} ${S * 0.2}`}
            className={cls} style={fresh !== undefined ? { animationDelay: `${Math.min(fresh * 40, 1200)}ms` } : undefined} />
        );
      })}
    </g>
  ));
});

// 끄는 동안 포인터를 따라가는 섬의 반투명한 사본: 바탕 땅과 칸을 한 path 씩으로 (섬을 고를 때만 다시 만들고, 움직일 때는 바깥 transform 만 바뀜)
const Ghost = memo(function Ghost({ cells, color }: { cells: Cell[]; color: string }) {
  const path = (f: number) => hexPath(cells, f);
  return (
    <g style={{ ['--c' as string]: color }} opacity={0.55}>
      <path d={path(1)} fill="color-mix(in srgb, var(--c) 30%, var(--color-canvas))" stroke="color-mix(in srgb, var(--c) 30%, var(--color-canvas))" strokeWidth={S * 0.5} strokeLinejoin="round" />
      <path d={path(TILE)} fill="var(--c)" />
    </g>
  );
});

// 섬 이름표: 화면 px 크기로, 지금 보이는 범위(view) 안의 섬만. 자리 후보는 바닷가 둘레 12 방향, 마지막으로 자기 땅 위 (labelCands).
// 범위 밖으로 잘리거나 겹치거나 다른 섬을 덮는 자리는 건너뛰고, 맞는 자리가 없으면 그리지 않음 (현재 branch, 고른 섬, 큰 섬 순).
// 현재 branch 의 이름 바로 뒤(GAP)에 "현재" 배지. 현재 branch 가 섬 없이 남의 칸에 있으면 spot(그 칸과 이름)에 같은 이름표를 따로 두고,
// HEAD 분리면 spot 에 "detached HEAD" 를 배지 모양으로만 (현재 배지 없음). 이름표의 너비는 그리는 모양 그대로 (잰 글자 폭 + 여백 + 배지)
// 이름표도 섬을 끄는 손잡이: data-i 와 data-label 을 달고 칸과 같은 지도 이벤트로 처리됨
const PAD = 3, GAP = 4, BADGE = LABEL * 0.8; // 이름표 양옆 여백, 이름과 배지 사이, 배지 글자 크기 (화면 px)
const pill = (s: string) => textWidth(s, BADGE, 500) + 10; // 배지 너비 (화면 px)
type Spot = { x: number; y: number; name: string; detached: boolean };
function Labels({ islands, shape, px, view, cur, sel, spot }: {
  islands: Island[]; shape: Shape; px: number; view: Box; cur: number; sel: number; spot: Spot | null;
}) {
  const [vx, vy, vw, vh] = view;
  const f = LABEL * px, h = f * 1.25, edge = S * 1.25 + 4 * px; // edge: 칸 중심에서 바탕 땅 끝을 지나 이름표까지
  const badge = t('현재');
  // 이름표 너비 (화면 px): 이름만 / 이름 + 배지 / 배지 모양 이름만
  const width = (name: string, kind: 'plain' | 'current' | 'detached') =>
    kind === 'detached' ? pill(name) + PAD * 2 : textWidth(short(name)) + PAD * 2 + (kind === 'current' ? GAP + pill(badge) : 0);
  const sx = spot?.x, sy = spot?.y, sn = spot?.name, sd = spot?.detached;
  const placed = useMemo(() => {
    const items = islands.map((isl, i) => {
      const { l, top, r, bot, own } = shape.land[i], w = width(isl.name, i === cur ? 'current' : 'plain') * px;
      return { box: { x: l - S * 1.25, y: top - S * 1.25, w: r - l + S * 2.5, h: bot - top + S * 2.5 }, cands: labelCands(own, w, h, edge) };
    });
    if (sx !== undefined && sy !== undefined && sn !== undefined) {
      const w = width(sn, sd ? 'detached' : 'current') * px;
      items.push({ box: { x: sx - S, y: sy - S, w: S * 2, h: S * 2 }, cands: labelCands([{ x: sx, y: sy }], w, h, S * 0.3 + 4 * px) });
    }
    const size = [...islands.map((x) => x.commits.length), 0];
    return layLabels(items, size, [islands.length, cur, sel], { x: vx, y: vy, w: vw, h: vh }, shape.pts, S);
  }, [islands, shape, px, cur, sel, sx, sy, sn, sd, vx, vy, vw, vh, edge, h]); // eslint-disable-line react-hooks/exhaustive-deps
  // 배지: canvas 위에 brand-subtle 을 겹쳐 지도 위에서도 BranchRail 의 배지와 같은 색. x0 = 왼쪽 끝 (지도 좌표)
  const tag = (x0: number, y: number, s: string, mark: string) => {
    const w = pill(s) * px;
    return (
      <g {...{ [mark]: '' }} pointerEvents="none">
        <rect x={x0} y={y + f * 0.1} width={w} height={f * 1.15} rx={f * 0.35} fill="var(--color-canvas)" />
        <rect x={x0} y={y + f * 0.1} width={w} height={f * 1.15} rx={f * 0.35} fill="var(--color-brand-subtle)" />
        <text x={x0 + w / 2} y={y + f * 0.95} textAnchor="middle" fontSize={BADGE * px} fill="var(--color-brand-dark)" className="font-medium">{s}</text>
      </g>
    );
  };
  const name = (x: number, y: number, s: string, anchor: 'start' | 'middle', attrs?: object) => (
    <text {...attrs} x={x} y={y + f} textAnchor={anchor} fill="var(--color-ink)" stroke="var(--color-canvas)" strokeWidth={3 * px} paintOrder="stroke" fontSize={f} className="font-semibold">{short(s)}</text>
  );
  // 이름 + 바로 뒤 "현재" 배지: 왼쪽 끝에서부터 그려 배지가 늘 이름 끝에서 GAP 만큼
  const current = (at: Rect, s: string) => (
    <>
      {name(at.x + PAD * px, at.y, s, 'start')}
      {tag(at.x + (PAD + textWidth(short(s)) + GAP) * px, at.y, badge, 'data-current-badge')}
    </>
  );
  const sp = placed.get(islands.length);
  return (
    <>
      {islands.map((isl, i) => {
        const at = placed.get(i);
        if (!at) return null;
        if (i === cur) return <g key={isl.name + isl.local} data-i={i} data-label="" data-current-label="" className="cursor-grab">{current(at, isl.name)}</g>;
        return <g key={isl.name + isl.local} className="cursor-grab">{name(at.x + at.w / 2, at.y, isl.name, 'middle', { 'data-i': i, 'data-label': '' })}</g>;
      })}
      {spot && sp && (
        <g data-current-label="" pointerEvents="none">
          {spot.detached ? tag(sp.x + PAD * px, sp.y, spot.name, 'data-detached-head') : current(sp, spot.name)}
        </g>
      )}
    </>
  );
}

// 지도 아래 왼쪽 범례: 지도에 실제로 있는 표시만. 칸 위에서도 읽히게 바탕을 깖. hint: 끄는 동안 놓으면 무엇을 하는지
function Legend({ data, shape, hint }: { data: Data; shape: Shape; hint: string | null }) {
  const items: [ReactNode, string][] = [];
  if (data.out && data.out.size < data.where.size) items.push([<polygon points={LEGEND_HEX} fill="none" stroke="var(--color-gray)" strokeWidth="1.4" strokeDasharray="2.4 1.8" />, t('push 안 한 commit')]);
  if (data.islands.some((x) => !x.local)) items.push([<polygon points={LEGEND_HEX} fill="var(--color-gray)" stroke="var(--color-gray)" strokeWidth="1.6" strokeLinejoin="round" opacity="0.45" />, t('원격에만 있는 commit')]);
  if (data.islands.length > 1) items.push([<path d="M1 8H15" stroke="var(--color-silver)" strokeWidth="2.2" strokeDasharray="1 3.4" strokeLinecap="round" />, t('갈라진 곳')]);
  if (shape.merges.length) items.push([<path d="M1 8H15" stroke="var(--color-ink)" strokeWidth="1.6" strokeLinecap="round" />, 'merge']);
  if (data.same.size) items.push([<path d="M1 8H15" stroke="var(--color-warn)" strokeWidth="1.6" strokeDasharray="3 2.4" />, t('같은 변경')]);
  if (!items.length && !hint) return null;
  return (
    <div className="pointer-events-none absolute bottom-2 left-3 flex flex-wrap gap-x-3 gap-y-0.5 rounded-btn bg-canvas/85 px-2 py-1 text-micro text-gray">
      {hint && <div data-hint="" className="w-full font-semibold text-ink">{hint}</div>}
      {items.map(([icon, label]) => (
        <span key={label} className="flex items-center gap-1">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">{icon}</svg>{label}
        </span>
      ))}
    </div>
  );
}

function Drawer({ open, side, children }: { open: boolean; side: 'left' | 'right'; children: ReactNode }) {
  return (
    <div style={{ width: open ? DRAWER : 0 }} className="relative flex-none overflow-hidden transition-[width] duration-200 motion-reduce:transition-none">
      <aside style={{ width: DRAWER }} className={`absolute inset-y-0 flex flex-col bg-surface ${side === 'left' ? 'right-0 border-r' : 'left-0 border-l'} border-line`}>{children}</aside>
    </div>
  );
}

const Head = ({ kind, title, mono, onClose }: { kind: string; title: string; mono?: boolean; onClose: () => void }) => (
  <div className="relative flex-none border-b border-line py-2.5 pr-10 pl-3.5">
    <div className="text-micro text-silver">{kind}</div>
    <div className={`text-body font-semibold break-all text-ink ${mono ? 'font-mono' : ''}`}>{title}</div>
    <button type="button" aria-label={t('닫기')} onClick={onClose} className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-btn text-gray transition-colors hover:bg-fill hover:text-ink">×</button>
  </div>
);
const Stats = ({ items }: { items: [string, ReactNode][] }) => (
  <div className={`grid flex-none gap-x-1 gap-y-2 border-b border-line px-3.5 py-2.5 ${items.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
    {items.map(([k, v]) => <div key={k} className="min-w-0 text-micro text-silver">{k}<div className="truncate text-caption font-semibold text-ink">{v}</div></div>)}
  </div>
);

/**
 * 지도 보기 범위: 휠 확대, 축소(마우스가 가리키는 칸을 제자리에), 가운데 버튼으로 끌어 옮기기, 처음 크기로, 고른 칸 보이게 옮기기.
 * 지도보다 좁게 볼 때는 지도 밖으로 나가지 않고, 넓게 볼 때는 지도가 가운데. box(지도 전체 범위)가 바뀌면 처음 크기로.
 * view: 화면에 실제로 보이는 범위 (viewBox 를 svg 비율로 넓힌 것: 가운데 맞춤이라 남는 쪽 여백도 포함). px: 화면 1px 이 지도 좌표로 얼마인지. ref 를 svg 에 달아야 정확함.
 * 옮기기: 가운데 버튼(휠)을 누른 채 끌면 칸, 땅, 이름표 위 어디서든 옮김. 왼쪽 버튼은 옮기지 않음 (고르기, 끌어 놓기에 씀).
 * svg 의 pointerdown 에 panDown, pointermove 에 panMove, pointerup 과 lostpointercapture 에 panUp (셋 다 옮기기가 맡았으면 true:
 * 부르는 쪽은 자기 처리를 건너뜀). 옮기는 동안만 pointer capture 를 잡아 svg 밖으로 나갔다 와도 이어지고 밖에서 놓아도 끝남.
 * noMiddle 은 svg 에 펼쳐 웹뷰의 가운데 버튼 동작(자동 스크롤, 붙여넣기)을 막음
 */
function useZoom(box: Box | null) {
  const [view, setView] = useState<Box | null>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  const [panning, setPanning] = useState(false);
  const watch = useRef<ResizeObserver | null>(null);
  const pan = useRef<{ id: number; cx: number; cy: number; from: Box | null; moved: boolean } | null>(null);
  useEffect(() => setView(null), [box]);
  const ref = useCallback((el: SVGSVGElement | null) => {
    watch.current?.disconnect();
    watch.current = null;
    if (!el) return;
    watch.current = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]));
    watch.current.observe(el);
  }, []);
  const base = box ?? ([0, 0, 1, 1] as Box);
  const [bx, by, bw, bh] = base;
  const fit = (v: number, lo: number, size: number, full: number) => (size >= full ? lo + (full - size) / 2 : Math.min(Math.max(v, lo), lo + full - size));
  const clamp = ([x, y, w, h]: Box): Box => [fit(x, bx, w, bw), fit(y, by, h, bh), w, h];

  // 앞 휠이 아직 그려지기 전에 다음 휠이 와도 이어서 계산되게 이전 값에서 출발
  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const step = e.deltaY < 0 ? 0.8 : 1.25;
    setView((v) => {
      const [x, y, w] = v ?? base, nw = Math.min(bw * ZOOM_OUT, Math.max(bw / ZOOM_MAX, w * step)), k = nw / w, nh = bh * (nw / bw);
      return clamp([p.x - (p.x - x) * k, p.y - (p.y - y) * k, nw, nh]);
    });
  };
  const capture = useRef<{ el: SVGSVGElement; id: number } | null>(null);
  const release = () => {
    const c = capture.current;
    capture.current = null;
    try { if (c?.el.hasPointerCapture(c.id)) c.el.releasePointerCapture(c.id); } catch { /* 이미 풀림 */ }
  };
  const panDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 1) return false;
    e.preventDefault();
    pan.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, from: view, moved: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); capture.current = { el: e.currentTarget, id: e.pointerId }; } catch { /* 흉내 낸 포인터 */ }
    return true;
  };
  const panMove = (e: PointerEvent<SVGSVGElement>) => {
    const p = pan.current;
    if (!p || e.pointerId !== p.id) return false;
    const dx = e.clientX - p.cx, dy = e.clientY - p.cy, m = e.currentTarget.getScreenCTM();
    if ((!dx && !dy) || !m) return true;
    if (!p.moved) { p.moved = true; setPanning(true); }
    const [x, y, w, h] = p.from ?? base;
    setView(clamp([x - dx / m.a, y - dy / m.d, w, h]));
    return true;
  };
  const panUp = (e: PointerEvent<SVGSVGElement>) => {
    const p = pan.current;
    if (!p || e.pointerId !== p.id) return false;
    pan.current = null;
    release();
    if (p.moved) setPanning(false);
    return true;
  };
  /** Esc: 옮기던 중이면 처음 자리로 되돌리고 true */
  const panCancel = () => {
    const p = pan.current;
    if (!p) return false;
    pan.current = null;
    release();
    if (p.moved) { setView(p.from); setPanning(false); }
    return true;
  };
  const noMiddle = {
    onMouseDown: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
    onAuxClick: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
  };
  const fitAll = () => setView(null);
  /** 사각형(x0, y0)-(x1, y1)이 가장자리에서 margin 안쪽에 보이게: 지금 배율에 들어가면 가장 적게 옮기고, 안 들어가면 그 사각형에 맞춰 확대. 이미 보이면 그대로 */
  const reveal = (x0: number, y0: number, x1: number, y1: number, margin: number) => setView((v) => {
    if (!v) return v;
    const [vx, vy, w, h] = v;
    const a = [x0 - margin, y0 - margin, x1 + margin, y1 + margin];
    if (a[2] - a[0] > w || a[3] - a[1] > h) {
      const k = Math.max((a[2] - a[0]) / bw, (a[3] - a[1]) / bh), nw = bw * k, nh = bh * k;
      return clamp([(a[0] + a[2] - nw) / 2, (a[1] + a[3] - nh) / 2, nw, nh]);
    }
    const nx = a[0] < vx ? a[0] : a[2] > vx + w ? a[2] - w : vx;
    const ny = a[1] < vy ? a[1] : a[3] > vy + h ? a[3] - h : vy;
    return nx === vx && ny === vy ? v : clamp([nx, ny, w, h]);
  });

  const cur = view ?? base, [, , vw, vh] = cur;
  const px = size && size[0] > 0 && size[1] > 0 ? Math.max(vw / size[0], vh / size[1]) : vw / bw;
  const cursor = panning ? 'cursor-grabbing [&_*]:cursor-grabbing' : '';
  const seen: Box = size && size[0] > 0 && size[1] > 0 ? [cur[0] - (size[0] * px - vw) / 2, cur[1] - (size[1] * px - vh) / 2, size[0] * px, size[1] * px] : cur;
  return { view: seen, viewBox: cur.join(' '), px, ref, onWheel, panDown, panMove, panUp, panCancel, noMiddle, fitAll, reveal, cursor };
}

/** 지도의 Esc 를 받을지: 앱의 창이나 메뉴가 열려 있거나 입력 칸에 있으면 그쪽에 맡김 */
const mapEsc = (e: KeyboardEvent) => {
  const a = document.activeElement as HTMLElement | null;
  return e.key === 'Escape' && !document.querySelector('[role="dialog"], [role="menu"]') && !(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable));
};

type Props = {
  repo: string;
  stamp: string; // ref 가 움직이면 바뀌는 값 (다시 읽을 때)
  git: Git;
  branch: string; // 현재 branch ('' = HEAD 분리)
  head: string | null; // HEAD 의 commit (HEAD 분리일 때 그 칸에 고리를 그림)
  onMenu: (e: MouseEvent, ref?: MapRef) => void; // 우클릭: 섬 위면 그 branch 와 commit, 바다면 현재 branch
  onBranchDrop: (e: PointerEvent, d: BranchDrop) => void; // 섬을 다른 로컬 branch 의 섬에 끌어다 놓음
  busy: 'fetch' | 'pull' | 'push' | null; // 진행 중인 원격 작업
};

// 지도 화면: 자료 읽기, 고르기와 끌어 놓기 상태, 왼쪽 기록 줄, 가운데 지도, 오른쪽 commit 세부
export default function IslandMap({ repo, stamp, git, branch, head, onMenu, onBranchDrop, busy }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [sel, setSel] = useState<string | null>(null); // 왼쪽 패널: 고른 섬(branch 이름)
  const [pick, setPick] = useState<string | null>(null); // 오른쪽 패널: 고른 commit
  const [drag, setDrag] = useState<(Grab & { x: number; y: number; over: number }) | null>(null); // 끄는 섬, 포인터 자리(지도 좌표), 그 아래 섬(-1 = 없음)
  const down = useRef<(Grab & { cx: number; cy: number }) | null>(null); // 누른 것과 누른 화면 자리
  const skip = useRef(false); // 끌어다 놓은 직후의 click 은 고르기로 치지 않음 (다음 누름에서 풀림)
  const seen = useRef<Map<string, string> | null>(null); // 지난번에 그린 commit → 섬
  const clearT = useRef(0); // 바다 click 으로 선택을 지우는 타이머 (double click 이면 취소)
  const onEsc = useRef<(e: KeyboardEvent) => void>(() => {});
  const tip = useRef<HTMLTitleElement>(null); // React 가 <title> 을 HTML 로 적어 둠. 실제로는 svg title, textContent 만 씀

  // 읽기: 본섬은 원격의 기본 branch (그 로컬 branch 가 있으면 그쪽). 그것이 없으면 기억해 둔 본섬이 아직 있는 동안 그 branch,
  // 처음이면 mainOf 가 고른 것 (그래서 checkout, 다시 켜기, HEAD 분리로 지도가 뒤섞이지 않음)
  useEffect(() => {
    let off = false;
    Promise.all([git(REF_ARGS, true), git(['log', ...LOG_ARGS, '-n', String(MAX)], true)]).then(([refs, log]) => {
      if (off) return;
      const list = parseRefs(refs ?? ''), commits = parseCommits(log ?? '');
      const { first, keep } = mainOf(list, commits, defaultRef(refs ?? ''), branch, keptMain(repo));
      if (keep) keepMain(repo, keep);
      const { islands, flags } = claim(list, commits, first);
      const { names, fresh } = freshTiles(islands, seen.current, ANIM);
      seen.current = names;
      setData({ commits, islands, flags, ...place(islands), where: tileIndex(islands), out: pushed(list, commits), same: twins(commits), fresh });
    });
    return () => { off = true; };
  }, [repo, stamp]); // eslint-disable-line react-hooks/exhaustive-deps

  const shape = useMemo(() => (data ? shapes(data) : null), [data]);
  const zoom = useZoom(shape?.box ?? null);
  const authors = useMemo(() => [...new Set([...(data?.commits.values() ?? [])].map((c) => c.author))], [data]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => onEsc.current(e);
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  const bar = (body: ReactNode) => <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-small text-gray">{body}</div>;
  if (!data || !shape) {
    return (
      <main className="flex min-w-0 flex-1 flex-col bg-canvas">
        {bar(null)}
        <div className="flex flex-1 items-center justify-center text-caption text-gray">{t('불러오는 중…')}</div>
      </main>
    );
  }

  const { commits, islands, flags, cells, where } = data;
  const { px } = zoom;
  const u = (n: number) => n * px; // 화면 px → 지도 좌표
  const dot = (n: number) => Math.min(u(n), S * 0.35); // 표시 점: 화면 px, 칸이 아주 작게 보일 때만 칸에 맞춤
  const pos = (h: string) => { const [i, k] = where.get(h)!; return xy(cells[i][k]); };
  const refOf = (i: number, k: number): MapRef => ({ name: islands[i].name, local: islands[i].local, hash: islands[i].commits[k] });
  const at = (e: MouseEvent): Pt | null => { const d = (e.target as SVGElement).dataset; return d.i === undefined || d.k === undefined ? null : [Number(d.i), Number(d.k)]; };
  // 이름표: 글자나 배지를 눌러도 data-label 을 단 이름표(현재 branch 는 g)로 침
  const labelAt = (e: MouseEvent) => { const d = (e.target as Element).closest<SVGElement>('[data-label]')?.dataset; return d ? Number(d.i) : -1; };
  const newest = (i: number) => islands[i].commits.length - 1;
  const flagsAt = (i: number, k: number) => flags.filter((f) => f.island === i && f.index === k);
  const color = (c: ICommit) => laneVar(authors.indexOf(c.author));

  const selI = islands.findIndex((x) => x.name === sel);
  const island = islands[selI];
  const spot = (pick && where.get(pick)) || null;
  const picked = spot && commits.get(pick!);
  // 현재 branch: 자기 섬이 있으면 curI. 섬 없이 남의 칸에 깃발로만 있거나 HEAD 가 분리돼 있으면 그 칸(here)에 이름표를 따로 닮.
  // here = HEAD 가 서 있는 칸 ("여기"). 현재 branch 나 HEAD commit 이 지도에 없으면 null (표시 없음)
  const curI = islands.findIndex((x) => x.local && x.name === branch);
  const here = ((): Pt | null => {
    if (curI >= 0) return [curI, newest(curI)];
    const f = branch ? flags.find((x) => x.local && x.name === branch) : null;
    return f ? [f.island, f.index] : !branch && head ? where.get(head) ?? null : null;
  })();
  const curName = branch || 'detached HEAD';
  const hereXY = here && xy(cells[here[0]][here[1]]);
  const spotTag = curI < 0 && hereXY ? { x: hereXY[0], y: hereXY[1], name: curName, detached: !branch } : null;
  const mates = (picked ? data.same.get(picked.hash) ?? [] : []).filter((h) => where.has(h));
  const joined = (picked?.merged ?? []).filter((h) => where.has(h));
  const merges = shape.merges
    .map((m) => ({ ...m, strong: m.fi === selI || m.ti === selI || m.from === pick || m.to === pick }))
    .sort((a, b) => Number(a.strong) - Number(b.strong));

  // 패널에서 고른 commit 이 보이는 범위 밖이면 그 칸이 보이게 옮김 (지도에서 누른 칸은 이미 보이므로 옮기지 않음)
  const show = (h: string) => { const [x, y] = pos(h); zoom.reveal(x, y, x, y, S * 2 + u(24)); };
  // 위 줄의 현재 branch 를 누르면: 그 섬(또는 HEAD 칸)이 보이게 옮기고(안 들어가면 맞춰 확대) 그 섬을 고름
  const goHere = () => {
    if (!here) return;
    if (curI >= 0) { const l = shape.land[curI]; setSel(islands[curI].name); zoom.reveal(l.l, l.top, l.r, l.bot, S * 2 + u(24)); }
    else { setSel(islands[here[0]].name); setPick(islands[here[0]].commits[here[1]]); show(islands[here[0]].commits[here[1]]); }
  };
  const jump = (h: string) => { setSel(islands[where.get(h)![0]].name); setPick(h); show(h); };
  const toggle = (h: string) => { if (pick === h) setPick(null); else { setPick(h); show(h); } };
  const link = (title: string, list: string[]) => list.length > 0 && (
    <div className="px-3.5 py-2.5">
      <div className="pb-1 text-small font-semibold text-gray">{title}</div>
      {list.map((h) => (
        <div key={h} role="button" tabIndex={0} onClick={() => jump(h)} onKeyDown={(e) => { if (e.key === 'Enter') jump(h); }}
          className="flex cursor-pointer gap-2 rounded-btn py-0.5 font-mono text-small hover:bg-fill">
          <span className="text-silver">{h.slice(0, 8)}</span>
          <span className="truncate text-tag">{islands[where.get(h)![0]].name}</span>
        </div>
      ))}
    </div>
  );

  // 칸 tooltip: 칸마다 title 을 달지 않고, 가리킨 칸(바탕 땅 포함)의 글을 하나뿐인 title 에 넣음
  const onOver = (e: PointerEvent<SVGGElement>) => {
    const p = at(e);
    if (!tip.current) return;
    tip.current.textContent = p ? `${[islands[p[0]].name, ...flagsAt(p[0], p[1]).map((f) => f.name)].join(', ')}\n${commits.get(islands[p[0]].commits[p[1]])!.subject}` : '';
  };
  // 끌어 놓기: 섬의 칸, 바탕 땅, 이름표를 왼쪽 버튼으로 누르고 6px 넘게 움직이면 그 섬(branch) 전체를 끔.
  // 다른 로컬 branch 의 섬 위에 놓으면 onBranchDrop (원격에만 있는 섬과 자기 섬은 받지 않음). 그 밖에 놓으면 아무 일 없음.
  // 가운데 버튼은 지도 옮기기(useZoom)라 끌기를 시작하지 않음. 바다 click 은 선택을 지움, 바다 double click 은 처음 크기로
  const svgPt = (e: PointerEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM()!.inverse();
    return [m.a * e.clientX + m.c * e.clientY + m.e, m.b * e.clientX + m.d * e.clientY + m.f];
  };
  const isleAt = (x: number, y: number) => { const i = document.elementFromPoint(x, y)?.closest<SVGElement>('[data-i]')?.dataset.i; return i === undefined ? -1 : Number(i); };
  const target = (src: number, j: number) => j >= 0 && j !== src && islands[j].local;
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (zoom.panDown(e)) return;
    skip.current = false;
    down.current = null;
    const p = at(e), l = labelAt(e);
    if (e.button !== 0 || (!p && l < 0)) return;
    const [ox, oy] = svgPt(e);
    down.current = { i: p ? p[0] : l, k: p ? p[1] : null, ox, oy, cx: e.clientX, cy: e.clientY };
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (zoom.panMove(e)) return;
    const d = down.current;
    if (!d || (!drag && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 6)) return;
    const [x, y] = svgPt(e);
    setDrag({ i: d.i, k: d.k, ox: d.ox, oy: d.oy, x, y, over: isleAt(e.clientX, e.clientY) });
  };
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    if (zoom.panUp(e)) return;
    down.current = null;
    if (!drag) return;
    setDrag(null);
    skip.current = true;
    const j = isleAt(e.clientX, e.clientY);
    if (!target(drag.i, j)) return;
    onBranchDrop(e, { src: islands[drag.i].name, dst: islands[j].name, hash: drag.k === null ? null : islands[drag.i].commits[drag.k] });
  };
  const onClick = (e: MouseEvent) => {
    if (skip.current) { skip.current = false; return; }
    const p = at(e), l = labelAt(e);
    window.clearTimeout(clearT.current);
    if (p) { setSel(islands[p[0]].name); setPick(islands[p[0]].commits[p[1]]); }
    else if (l >= 0) setSel(islands[l].name);
    else if (e.detail === 1) clearT.current = window.setTimeout(() => { setSel(null); setPick(null); }, 250);
  };
  const onDouble = (e: MouseEvent) => {
    if (at(e) || labelAt(e) >= 0) return;
    window.clearTimeout(clearT.current);
    zoom.fitAll();
  };
  const onLeave = () => { down.current = null; setDrag(null); };
  // Esc: 끌던 것(섬, 지도 옮기기)을 놓지 않고 취소, 아니면 오른쪽 패널, 그다음 왼쪽 패널을 닫음
  onEsc.current = (e) => {
    if (!mapEsc(e)) return;
    if (down.current || drag) { down.current = null; setDrag(null); skip.current = true; return; }
    if (zoom.panCancel()) return;
    if (pick) setPick(null);
    else if (sel) setSel(null);
  };
  const onContext = (e: MouseEvent) => {
    e.preventDefault();
    const p = at(e), l = labelAt(e);
    onMenu(e, p ? refOf(p[0], p[1]) : l >= 0 ? refOf(l, newest(l)) : undefined);
  };
  const aim = drag && target(drag.i, drag.over) ? drag.over : -1; // 지금 놓으면 받는 섬
  const hint = !drag ? null : aim >= 0 ? t('{dst}로 {src} merge', { dst: islands[aim].name, src: islands[drag.i].name }) : t('다른 branch의 섬에 놓으면 merge');
  const dash = (a: number, b: number) => `${u(a)} ${u(b)}`;

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-canvas">
      {bar(<>
        <button type="button" data-current-branch={curName} disabled={!here} onClick={goHere} title={here ? undefined : t('지도에 없음')}
          className="flex min-w-0 items-center gap-1.5 rounded-btn text-ink enabled:cursor-pointer enabled:hover:text-brand-dark disabled:text-silver">
          {branch ? (
            <>
              <span className="truncate font-semibold">{short(curName)}</span>
              <Badge variant="brand" className="flex-none">{t('현재')}</Badge>
            </>
          ) : <Badge variant="brand" className="flex-none">{curName}</Badge> /* HEAD 분리: "detached HEAD" 가 곧 표시 (현재 배지 없음) */}
        </button>
        <span>branch <b className="font-semibold text-ink">{num(islands.length + flags.length)}</b></span>
        <span>commit <b className="font-semibold text-ink">{num(commits.size)}</b></span>
        {commits.size >= MAX && <span className="text-silver">{t('최근 commit {n}개 기준', { n: MAX })}</span>}
      </>)}

      <div className="flex min-h-0 flex-1">
        <Drawer open={!!island} side="left">
          {island && (
            <>
              <Head kind="branch" title={island.name} onClose={() => setSel(null)} />
              <Stats items={[
                ['commit', num(island.commits.length)],
                [t('갈라진 곳'), islands[island.parent]?.name ?? '-'],
                [t('마지막 commit'), fmtDate(commits.get(island.commits[island.commits.length - 1])!.at)],
              ]} />
              <div className="relative min-h-0 flex-1 overflow-y-auto py-1.5 pr-1">
                {[...island.commits].reverse().map((h, n) => {
                  const c = commits.get(h)!, marks = flagsAt(selI, island.commits.length - 1 - n);
                  return (
                    <div key={h} role="button" tabIndex={0} onClick={() => toggle(h)} onKeyDown={(e) => { if (e.key === 'Enter') toggle(h); }} style={ROW}
                      className={`relative cursor-pointer rounded-btn py-1.25 pr-2 pl-8.5 transition-colors ${pick === h ? 'bg-warn-subtle' : 'hover:bg-fill'}`}>
                      <i className="absolute inset-y-0 left-4 w-0.5 bg-line" />
                      <i style={{ background: color(c) }} className="absolute top-2.5 left-3 box-content size-2 rounded-full border-2 border-surface" />
                      <div title={c.subject} className="truncate text-caption text-ink">{c.subject}</div>
                      <div className="flex gap-2 font-mono text-micro text-silver">
                        <span>{h.slice(0, 8)}</span><span>{fmtDate(c.at)}</span>
                        {marks.map((f) => <span key={f.name} className="truncate text-tag">{f.name}</span>)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Drawer>

        <div className="relative min-w-0 flex-1 p-3" onContextMenu={onContext}>
          {islands.length ? (
            <svg ref={zoom.ref} viewBox={zoom.viewBox} onWheel={zoom.onWheel} className={`block size-full select-none ${zoom.cursor}`} preserveAspectRatio="xMidYMid meet"
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onLostPointerCapture={zoom.panUp} onPointerLeave={onLeave}
              onClick={onClick} onDoubleClick={onDouble} {...zoom.noMiddle}>
              {/* 현재 branch 의 섬: 늘 보이는 진한 보라 테두리. 바탕 땅에서 canvas 틈만큼 떨어뜨려, 안쪽의 고른 섬, 놓을 섬 띠와 함께 보임 */}
              {curI >= 0 && (
                <g data-current-outline={islands[curI].name} pointerEvents="none" fill="none" strokeLinejoin="round">
                  <path d={shape.land[curI].hex} stroke="var(--color-brand-dark)" strokeWidth={S * 0.5 + u(10)} />
                  <path d={shape.land[curI].hex} stroke="var(--color-canvas)" strokeWidth={S * 0.5 + u(5.5)} />
                </g>
              )}
              <g fill="none" stroke="var(--color-silver)" strokeWidth={u(2.4)} strokeDasharray={dash(1.5, 4)} strokeLinecap="round" pointerEvents="none">
                {shape.land.map((l, i) => l.bridge && <path key={i} d={l.bridge} />)}
              </g>
              {/* 고른 섬(검정)과 끌어다 놓을 섬(보라)의 둘레 띠: 바탕 땅보다 조금 넓게 먼저 그림 */}
              {islands.map((_, i) => (i === aim || i === selI) && (
                <g key={i} data-drop-target={i === aim ? islands[i].name : undefined} pointerEvents="none" fill="none" stroke={i === aim ? 'var(--color-brand)' : 'var(--color-ink)'} strokeWidth={S * 0.5 + u(3.4)} strokeLinejoin="round">
                  <path d={shape.land[i].hex} />
                </g>
              ))}
              <g className="cursor-pointer" onPointerOver={onOver}>
                <title ref={tip} />
                <Tiles data={data} busy={busy} />
              </g>
              <g fill="none" strokeLinecap="round" pointerEvents="none">
                <g stroke="var(--color-ink)" strokeWidth={u(1.5)}>
                  {merges.map((m) => (
                    <g key={m.from + m.to} opacity={m.strong ? 0.75 : 0.14}>
                      <path d={line(m.a, m.b)} />
                      <circle cx={m.b[0]} cy={m.b[1]} r={dot(2.5)} fill="var(--color-ink)" stroke="none" />
                    </g>
                  ))}
                </g>
                {spot && mates.map((h) => {
                  const a = xy(cells[spot[0]][spot[1]]), b = pos(h);
                  return (
                    <g key={h} stroke="var(--color-warn)" strokeDasharray={dash(3, 2.4)}>
                      <path d={line(a, b)} strokeWidth={u(1.6)} />
                      <polygon points={hexPoints(b[0], b[1], 0.96)} strokeLinejoin="round" strokeWidth={u(1.8)} />
                    </g>
                  );
                })}
                {spot && <polygon points={hexPoints(...(xy(cells[spot[0]][spot[1]]) as Pt), 0.96)} stroke="var(--color-warn)" strokeWidth={u(2.4)} strokeLinejoin="round" />}
              </g>
              <g pointerEvents="none">
                {flags.map((f) => {
                  const [x, y] = xy(cells[f.island][f.index]);
                  return <circle key={f.name + f.local} cx={x} cy={y} r={dot(3.5)} fill="var(--color-surface)" stroke="var(--color-ink)" strokeWidth={u(1.3)} />;
                })}
                {/* HEAD 칸 ("여기"): 진한 보라로 채운 점과 고리. 깃발(흰 점)보다 크고 색이 달라 칸이 작아도 구별됨 */}
                {hereXY && (
                  <g data-head={curName}>
                    <circle cx={hereXY[0]} cy={hereXY[1]} r={Math.max(S * 0.5, u(9))} fill="none" stroke="var(--color-brand-dark)" strokeWidth={u(2.4)} />
                    <circle cx={hereXY[0]} cy={hereXY[1]} r={u(4.5)} fill="var(--color-brand-dark)" stroke="var(--color-canvas)" strokeWidth={u(1.5)} />
                  </g>
                )}
              </g>
              <Labels islands={islands} shape={shape} px={px} view={zoom.view} cur={curI} sel={selI} spot={spotTag} />
              {/* 끌기 표시: 섬의 반투명한 사본이 포인터를 따라가고, 그 옆에 branch 이름 */}
              {drag && (
                <g pointerEvents="none" data-drag-ghost={islands[drag.i].name}>
                  <g transform={`translate(${drag.x - drag.ox} ${drag.y - drag.oy})`}><Ghost cells={cells[drag.i]} color={colorOf(islands[drag.i].name)} /></g>
                  <text x={drag.x + u(14)} y={drag.y - u(10)} fontSize={u(LABEL)} fill="var(--color-ink)"
                    stroke="var(--color-canvas)" strokeWidth={u(3)} paintOrder="stroke" className="font-semibold">{short(islands[drag.i].name)}</text>
                </g>
              )}
            </svg>
          ) : <div className="flex size-full items-center justify-center text-caption text-gray">{t('지도에 표시할 branch가 없습니다')}</div>}
          <Legend data={data} shape={shape} hint={hint} />
        </div>

        <Drawer open={!!picked} side="right">
          {picked && spot && (
            <>
              <Head kind="commit" title={picked.hash.slice(0, 8)} mono onClose={() => setPick(null)} />
              <div className="flex-none border-b border-line px-3.5 py-2.5 text-caption break-words text-ink">{picked.subject}</div>
              <Stats items={[
                [t('작성자'), <span style={{ color: color(picked) }}>{picked.author}</span>],
                [t('날짜'), fmtDate(picked.at)],
                ['branch', islands[spot[0]].name],
                ...(data.out ? [['push', data.out.has(picked.hash) ? t('됨') : t('안 됨')] as [string, ReactNode]] : []),
              ]} />
              <div className="min-h-0 flex-1 overflow-y-auto">
                {flagsAt(spot[0], spot[1]).length > 0 && (
                  <div className="px-3.5 py-2.5">
                    <div className="pb-1 text-small font-semibold text-gray">{t('이 commit을 가리키는 branch')}</div>
                    {flagsAt(spot[0], spot[1]).map((f) => <div key={f.name + f.local} className="truncate py-0.5 font-mono text-small text-tag">{f.name}</div>)}
                  </div>
                )}
                {link(t('merge로 들어온 commit'), joined)}
                {link(t('작성자, 시각, 제목이 같은 commit'), mates)}
              </div>
            </>
          )}
        </Drawer>
      </div>
    </main>
  );
}
