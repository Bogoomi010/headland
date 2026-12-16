// branch 섬 지도: 섬 하나가 branch 하나(그 branch 에만 있는 commit), 칸 하나가 commit 하나.
// 섬 가운데가 오래된 commit, 바닷가가 최근 commit. 갈라져 나온 섬은 갈라진 칸과 다리로 이어짐.
// 칸을 누르면 왼쪽에서 그 섬의 기록 줄이, 오른쪽에서 그 commit 의 세부가 밀려 나옴
// git 기능이 지도에서 보이는 모습:
//   push 안 한 commit = 점선 테두리의 빈 칸 (push 중에는 깜빡임), 원격에만 있는 branch = 흐린 섬 (fetch, pull 중에는 깜빡임)
//   fetch, pull, commit, merge, cherry-pick 뒤 새로 생기거나 주인이 바뀐 칸 = 솟아오르는 움직임
//   merge = 들어온 commit 칸에서 merge commit 칸으로 가는 실선 (고른 섬, 고른 commit 에 닿는 것만 진하게),
//   같은 변경(cherry-pick, rebase) = 고른 칸에서 짝 칸으로 가는 점선
//   다른 섬의 칸을 현재 branch 의 섬에 끌어다 놓으면 cherry-pick, merge 를 고르는 메뉴,
//   섬 이름표를 끌어다 놓으면 그 branch 를 바로 merge (merge 창이 한 번 더 물음)
// 글자, 선 굵기, 표시 점은 지도 크기, 확대와 상관없이 화면 px 로 그림 (useZoom 의 px)
import { memo, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { fmtDate, laneVar, type Git } from '../lib/git';
import {
  LOG_ARGS, REF_ARGS, claim, defaultRef, freshTiles, layLabels, mergeLinks, parseCommits, parseRefs, place, pushed, tileIndex, twins,
  type Flag, type ICommit, type Island,
} from '../islands';
import { cellKey, type Cell } from '../territory';
import { Drawer, Head, LAND, S, Stats, corner, mapEsc, num, useZoom, xy, type Box } from './TerritoryView';
import { t } from '../i18n';

const MAX = 3000; // ponytail: 모든 branch 를 합쳐 최근 3000 commit 만 읽음. 더 오래된 commit 은 섬에서 빠짐
const ANIM = 400; // ponytail: 한 번에 움직이는 칸 수의 한도. 넘으면 움직임 없이 그림
const mains = new Map<string, string>(); // 저장소 → 지난번 본섬 branch (원격 기본 branch 가 없을 때 이번 실행 동안 본섬을 그대로 두려고)
export type MapRef = { name: string; local: boolean; hash: string }; // 섬(branch)과 그 위의 commit 칸
type Data = {
  commits: Map<string, ICommit>; islands: Island[]; flags: Flag[]; cells: Cell[][]; owner: Map<string, number>;
  where: Map<string, [number, number]>; // commit → [섬, 순번]
  out: Set<string> | null; // push 된 commit (원격이 없으면 null)
  same: Map<string, string[]>; // 같은 변경의 다른 commit
  fresh: Map<string, number>; // 방금 생겼거나 섬이 바뀐 commit → 움직임 순서
};
type Pt = [number, number];
/** 누르거나 끄는 것: 칸(k = 순번) 또는 섬 전체(k = null, 이름표), from 은 끌기 선이 시작하는 지도 좌표 */
type Grab = { i: number; k: number | null; from: number[] };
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
const textWidth = (s: string) => [...s].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e7f ? 1 : 0.6), 0) * LABEL; // 화면 px 어림값
// 왼쪽 기록 줄: 화면 밖 줄은 그리기를 미룸 (줄이 수천 개여도 섬을 고를 때 느려지지 않게). 크기는 한 줄 높이 어림값
const ROW = { contentVisibility: 'auto', containIntrinsicSize: 'auto 44px' } as const;
const LEGEND_HEX = '8,2.5 12.8,5.2 12.8,10.8 8,13.5 3.2,10.8 3.2,5.2';

// 섬 모양은 배치가 바뀔 때만 계산 (섬마다 칸 중심의 범위와 가운데, 다리, merge 선, 이름표가 피할 칸, 전체 범위)
function shapes({ islands, cells, commits, where }: Data) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pts: { x: number; y: number; i: number }[] = [];
  const land = islands.map((isl, i) => {
    let sx = 0, l = Infinity, top = Infinity, r = -Infinity, bot = -Infinity;
    for (const c of cells[i]) {
      const [x, y] = xy(c);
      pts.push({ x, y, i });
      sx += x; l = Math.min(l, x); r = Math.max(r, x); top = Math.min(top, y); bot = Math.max(bot, y);
    }
    x0 = Math.min(x0, l); x1 = Math.max(x1, r); y0 = Math.min(y0, top); y1 = Math.max(y1, bot);
    const parent = cells[isl.parent];
    const bridge = parent ? line(xy(parent[Math.min(isl.fork, parent.length - 1)]), xy(cells[i][0])) : '';
    return { cx: sx / cells[i].length, l, top, r, bot, bridge };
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
// 최근 commit 일수록 branch 색이 진함. push 안 한 commit 은 테두리만 (나이와 상관없이 잘 보이는 진하기)
const Tiles = memo(function Tiles({ data, colorOf, busy }: { data: Data; colorOf: (name: string) => string; busy: Props['busy'] }) {
  const ats = [...data.commits.values()].map((c) => c.at), lo = Math.min(...ats), span = Math.max(...ats) - lo || 1;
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
        const c = data.commits.get(h)!, [x, y] = xy(data.cells[i][k]), fresh = data.fresh.get(h), solid = !data.out || data.out.has(h);
        const pct = Math.round(28 + 72 * Math.pow((c.at - lo) / span, 2));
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

// 섬 이름표: 화면 px 크기로, 지금 보이는 범위(view) 안의 섬만. 자리 후보는 섬 위, 아래, 오른쪽, 왼쪽 순.
// 범위 밖으로 잘리거나 겹치거나 다른 섬을 덮는 자리는 건너뛰고, 맞는 자리가 없으면 그리지 않음 (고른 섬, 현재 branch 의 섬, 큰 섬 순).
// 이름표는 섬 전체를 끄는 손잡이: data-i 와 data-label 을 달고 칸과 같은 지도 이벤트로 처리됨
function Labels({ islands, shape, px, view, first }: { islands: Island[]; shape: Shape; px: number; view: Box; first: number[] }) {
  const [a, b] = first;
  const [vx, vy, vw, vh] = view;
  const f = LABEL * px, h = f * 1.25, edge = S * 1.25 + 4 * px; // edge: 칸 중심에서 바탕 땅 끝을 지나 이름표까지
  const placed = useMemo(() => {
    const items = islands.map((isl, i) => {
      const { cx, l, top, r, bot } = shape.land[i], w = (textWidth(short(isl.name)) + 6) * px, cy = (top + bot) / 2;
      const box = { x: l - S * 1.25, y: top - S * 1.25, w: r - l + S * 2.5, h: bot - top + S * 2.5 };
      const cands = [
        { x: cx - w / 2, y: top - edge - h, w, h },
        { x: cx - w / 2, y: bot + edge, w, h },
        { x: r + edge, y: cy - h / 2, w, h },
        { x: l - edge - w, y: cy - h / 2, w, h },
      ];
      return { box, cands };
    });
    return layLabels(items, islands.map((x) => x.commits.length), [a, b], { x: vx, y: vy, w: vw, h: vh }, shape.pts, S);
  }, [islands, shape, px, a, b, vx, vy, vw, vh, edge, h]);
  return islands.map((isl, i) => {
    const at = placed.get(i);
    return at && (
      <text key={isl.name + isl.local} data-i={i} data-label="" x={at.x + at.w / 2} y={at.y + f} textAnchor="middle"
        fill="var(--color-ink)" stroke="var(--color-canvas)" strokeWidth={3 * px} paintOrder="stroke" fontSize={f} className="cursor-grab font-semibold">
        {short(isl.name)}
      </text>
    );
  });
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
      {hint && <div className="w-full font-semibold text-ink">{hint}</div>}
      {items.map(([icon, label]) => (
        <span key={label} className="flex items-center gap-1">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">{icon}</svg>{label}
        </span>
      ))}
    </div>
  );
}

type Props = {
  repo: string;
  stamp: string; // ref 가 움직이면 바뀌는 값 (다시 읽을 때)
  git: Git;
  branch: string; // 현재 branch ('' = HEAD 분리)
  head: string | null; // HEAD 의 commit (HEAD 분리일 때 그 칸에 고리를 그림)
  colorOf: (name: string) => string; // 섬 색. 참조가 바뀌면 칸을 다시 그리므로 고정된 함수를 넘김
  onMenu: (e: MouseEvent, ref?: MapRef) => void; // 우클릭: 섬 위면 그 branch 와 commit, 바다면 현재 branch
  onDrop: (e: PointerEvent, ref: MapRef) => void; // 다른 섬의 칸을 현재 branch 의 섬에 끌어다 놓음
  onMerge: (name: string) => void; // 다른 섬의 이름표를 현재 branch 의 섬에 끌어다 놓음: 그 branch(섬에 적힌 ref 이름)를 merge
  busy: 'fetch' | 'pull' | 'push' | null; // 진행 중인 원격 작업
  modes?: ReactNode;
};

// 지도 화면: 자료 읽기, 고르기와 끌어 놓기 상태, 왼쪽 기록 줄, 가운데 지도, 오른쪽 commit 세부
export default function IslandMap({ repo, stamp, git, branch, head, colorOf, onMenu, onDrop, onMerge, busy, modes }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [sel, setSel] = useState<string | null>(null); // 왼쪽 패널: 고른 섬(branch 이름)
  const [pick, setPick] = useState<string | null>(null); // 오른쪽 패널: 고른 commit
  const [drag, setDrag] = useState<(Grab & { x: number; y: number }) | null>(null); // 끌고 있는 것과 포인터 자리(지도 좌표)
  const down = useRef<(Grab & { cx: number; cy: number }) | null>(null); // 누른 것과 누른 화면 자리
  const skip = useRef(false); // 끌어다 놓은 직후의 click 은 고르기로 치지 않음 (다음 누름에서 풀림)
  const seen = useRef<Map<string, string> | null>(null); // 지난번에 그린 commit → 섬
  const clearT = useRef(0); // 바다 click 으로 선택을 지우는 타이머 (double click 이면 취소)
  const onEsc = useRef<(e: KeyboardEvent) => void>(() => {});
  const tip = useRef<HTMLTitleElement>(null); // React 가 <title> 을 HTML 로 적어 둠. 실제로는 svg title, textContent 만 씀

  // 읽기: 본섬은 원격의 기본 branch (그 로컬 branch 가 있으면 그쪽). 그것이 없으면 지난번 본섬이 아직 있는 동안 그 branch,
  // 처음이면 현재 branch (그래서 checkout 이나 HEAD 분리로 지도가 뒤섞이지 않음)
  useEffect(() => {
    let off = false;
    Promise.all([git(REF_ARGS, true), git(['log', ...LOG_ARGS, '-n', String(MAX)], true)]).then(([refs, log]) => {
      if (off) return;
      const def = defaultRef(refs ?? ''), list = parseRefs(refs ?? ''), commits = parseCommits(log ?? ''), prev = mains.get(repo);
      const keep = !def && prev && list.some((r) => r.name === prev) ? prev : null;
      const first = (def ? [def.replace(/^[^/]+\//, ''), def, branch] : [keep ?? branch]).filter((x): x is string => !!x);
      const { islands, flags } = claim(list, commits, first);
      if (islands[0]) mains.set(repo, islands[0].name);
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

  const bar = (body: ReactNode) => <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-small text-gray">{body}<span className="flex-1" />{modes}</div>;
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
  const labelAt = (e: MouseEvent) => { const d = (e.target as SVGElement).dataset; return d.label === undefined ? -1 : Number(d.i); };
  const newest = (i: number) => islands[i].commits.length - 1;
  const flagsAt = (i: number, k: number) => flags.filter((f) => f.island === i && f.index === k);
  const color = (c: ICommit) => laneVar(authors.indexOf(c.author));

  const selI = islands.findIndex((x) => x.name === sel);
  const island = islands[selI];
  const spot = (pick && where.get(pick)) || null;
  const picked = spot && commits.get(pick!);
  // 현재 branch 가 서 있는 칸: 그 branch 의 섬 끝, 또는 그 branch 가 깃발로 꽂힌 칸. 끌어 놓는 곳도 이 섬
  const here = ((): Pt | null => {
    const i = islands.findIndex((x) => x.local && x.name === branch);
    if (i >= 0) return [i, cells[i].length - 1];
    const f = flags.find((x) => x.local && x.name === branch);
    return f ? [f.island, f.index] : null;
  })();
  const ring = here ?? (!branch && head ? where.get(head) ?? null : null); // HEAD 고리: HEAD 분리면 HEAD commit 칸
  const mates = (picked ? data.same.get(picked.hash) ?? [] : []).filter((h) => where.has(h));
  const joined = (picked?.merged ?? []).filter((h) => where.has(h));
  const merges = shape.merges
    .map((m) => ({ ...m, strong: m.fi === selI || m.ti === selI || m.from === pick || m.to === pick }))
    .sort((a, b) => Number(a.strong) - Number(b.strong));

  // 패널에서 고른 commit 이 보이는 범위 밖이면 그 칸이 보이게 옮김 (지도에서 누른 칸은 이미 보이므로 옮기지 않음)
  const show = (h: string) => { const [x, y] = pos(h); zoom.reveal(x, y, S * 2 + u(24)); };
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
  // 끌어 놓기: 다른 섬의 칸이나 이름표를 누르고 6px 넘게 움직이면 끌기 시작. 현재 branch 의 섬(칸, 바탕 땅)에 놓으면
  // 칸은 onDrop(메뉴), 이름표는 onMerge. 현재 branch 의 섬이 지도에 없거나 자기 섬이면 끌리지 않음.
  // 바다를 누르고 끌면 지도를 옮김(useZoom), 바다 click 은 선택을 지움, 바다 double click 은 처음 크기로
  const svgPt = (e: PointerEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM()!.inverse();
    return [m.a * e.clientX + m.c * e.clientY + m.e, m.b * e.clientX + m.d * e.clientY + m.f];
  };
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    skip.current = false;
    down.current = null;
    const p = at(e), l = labelAt(e);
    zoom.panStart(e, !p && l < 0);
    if (e.button !== 0 || !here) return;
    if (p && p[0] !== here[0]) down.current = { i: p[0], k: p[1], from: xy(cells[p[0]][p[1]]), cx: e.clientX, cy: e.clientY };
    else if (l >= 0 && l !== here[0]) down.current = { i: l, k: null, from: svgPt(e), cx: e.clientX, cy: e.clientY };
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (zoom.panMove(e)) return;
    const d = down.current;
    if (!d || (!drag && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 6)) return;
    const [x, y] = svgPt(e);
    setDrag({ i: d.i, k: d.k, from: d.from, x, y });
  };
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    zoom.panEnd();
    down.current = null;
    if (!drag) return;
    setDrag(null);
    skip.current = true;
    const d = (document.elementFromPoint(e.clientX, e.clientY) as SVGElement | null)?.dataset;
    if (!here || d?.k === undefined || Number(d.i) !== here[0] || drag.i === here[0]) return;
    if (drag.k === null) onMerge(islands[drag.i].name);
    else onDrop(e, refOf(drag.i, drag.k));
  };
  const onClick = (e: MouseEvent) => {
    if (skip.current) { skip.current = false; return; }
    if (!zoom.clickOk()) return;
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
  const onLeave = () => { zoom.panEnd(); down.current = null; setDrag(null); };
  // Esc: 끌던 것(칸, 이름표, 지도 옮기기)을 놓지 않고 취소, 아니면 오른쪽 패널, 그다음 왼쪽 패널을 닫음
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
  const aim = drag && here && drag.i !== here[0] ? here[0] : -1; // 끌어다 놓을 섬
  const dash = (a: number, b: number) => `${u(a)} ${u(b)}`;

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-canvas">
      {bar(<>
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
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onLeave} onClick={onClick} onDoubleClick={onDouble}>
              <g fill="none" stroke="var(--color-silver)" strokeWidth={u(2.4)} strokeDasharray={dash(1.5, 4)} strokeLinecap="round" pointerEvents="none">
                {shape.land.map((l, i) => l.bridge && <path key={i} d={l.bridge} />)}
              </g>
              {/* 고른 섬(검정)과 끌어다 놓을 섬(보라)의 둘레 띠: 바탕 땅보다 조금 넓게 먼저 그림 */}
              {islands.map((_, i) => (i === aim || i === selI) && (
                <g key={i} pointerEvents="none" fill="none" stroke={i === aim ? 'var(--color-brand)' : 'var(--color-ink)'} strokeWidth={S * 0.5 + u(3.4)} strokeLinejoin="round">
                  {cells[i].map((c) => <polygon key={cellKey(c)} points={hexPoints(...(xy(c) as Pt))} />)}
                </g>
              ))}
              <g className="cursor-pointer" onPointerOver={onOver}>
                <title ref={tip} />
                <Tiles data={data} colorOf={colorOf} busy={busy} />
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
                {ring && (() => {
                  const [x, y] = xy(cells[ring[0]][ring[1]]);
                  return <circle cx={x} cy={y} r={S * 0.42} fill="none" stroke="var(--color-ink)" strokeWidth={u(2)} />;
                })()}
              </g>
              <Labels islands={islands} shape={shape} px={px} view={zoom.view} first={[selI, here ? here[0] : -1]} />
              {/* 끌기 표시: 시작점에서 포인터까지 점선, 칸이면 칸 모양, 섬 전체면 branch 이름을 섬 색으로 */}
              {drag && (
                <g pointerEvents="none" stroke="var(--color-brand)" strokeWidth={u(1.6)}>
                  <path d={line(drag.from, [drag.x, drag.y])} strokeDasharray={dash(2, 3)} fill="none" />
                  {drag.k !== null
                    ? <polygon points={hexPoints(drag.x, drag.y, TILE)} strokeLinejoin="round" fill={colorOf(islands[drag.i].name)} opacity={0.85} />
                    : <text x={drag.x} y={drag.y - u(8)} textAnchor="middle" fontSize={u(LABEL)} fill={colorOf(islands[drag.i].name)}
                        stroke="var(--color-canvas)" strokeWidth={u(3)} paintOrder="stroke" className="font-semibold">{short(islands[drag.i].name)}</text>}
                </g>
              )}
            </svg>
          ) : <div className="flex size-full items-center justify-center text-caption text-gray">{t('지도에 표시할 branch가 없습니다')}</div>}
          <Legend data={data} shape={shape} hint={drag ? (drag.k === null ? t('현재 branch의 섬에 놓으면 merge') : t('현재 branch의 섬에 놓으면 cherry-pick 또는 merge')) : null} />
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
