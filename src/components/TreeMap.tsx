// worktree 화면 (섬 지도의 한 단계 위, worktree 가 둘 이상일 때): worktree 하나가 테마 섬 하나, 가운데에 큰 건물 하나 (갈라진 뒤 바뀐 줄이 많을수록 큼).
// 섬을 누르면 그 worktree 의 섬 지도(IslandMap)로 들어감: 그 안의 branch 섬들도 같은 테마. 우클릭은 branch 목록의 worktree 메뉴와 같고, 테마는 그 메뉴나 이름판의 색 단추로 고름.
// 섬의 모양과 자리는 lands.ts, 테마와 건물 크기는 themes.ts
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { disc, baseOf, isle, spots } from '../lands';
import { REF_ARGS, ringsOf, type Box, type Cell } from '../islands';
import type { Git } from '../lib/git';
import { keepThemes, themesOf, treeState, type Tree } from '../lib/trees';
import { awake as awakeNow, calm as still, plainIsle, subscribeUi } from '../lib/uiMode';
import { TILT } from '../planet';
import { artOf, linesOf, scaleOf, THEMES, tierOf, type Slot, type Theme } from '../themes';
import type { MenuItem } from '../ui/ContextMenu';
import { useAway, useEsc } from '../ui/useEsc';
import { t } from '../i18n';
import { LABEL, lookOf, textWidth, useZoom, ZOOM_OUT } from './IslandMap';
import { ART, PX, url } from './IslandPlanet';
import { SeaBack, SeaClouds, SeaDefs, shore, useSeaClock, useSeaMirror } from './IslandSea';
import { dots, SeaLife } from './SeaLife';
import ThemePicker from './ThemePicker';

const S = 11; // IslandMap 의 칸 반지름과 같게
const W = S * 15.5, H = S * 13.5; // 섬 사이의 가로, 세로 간격
const BIG = 1.45; // 건물은 섬 지도의 마을 그림보다 크게
const ROOF = S * 7; // 가장 큰 건물이 섬 가운데에서 위로 솟는 높이
const CLIFF = S * 0.75;
const xy = (c: Cell) => [S * Math.sqrt(3) * (c[0] + c[1] / 2), S * 1.5 * c[1] * TILT];
const outline = (cells: Cell[]) => ringsOf(cells).map((g) => 'M' + g.map(([X, Y]) => `${((X * S * Math.sqrt(3)) / 2).toFixed(1)} ${((Y * S * TILT) / 2).toFixed(1)}`).join('L') + 'Z').join('');
const PLAZA = outline(disc(1));

// 갈라진 뒤 바뀐 줄 수: base...head 마다 한 번만 읽음 (commit 이 같으면 결과도 같음)
const lineMemo = new Map<string, number>();
/** heads 마다 바뀐 줄 수를 하나씩 차례로 읽음 (잠금 파일, 묶은 결과는 빼고). bases 가 둘(로컬과 원격의 기본 branch)이면 적은 쪽. 아직 못 읽었으면 0 */
function useLines(git: Git, bases: string[], heads: string[]) {
  const [, tick] = useState(0);
  const key = JSON.stringify([bases, heads]);
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const h of heads) for (const b of bases) {
        const range = `${b}...${h}`;
        if (b === h || lineMemo.has(range)) continue;
        const out = await git(['diff', '--numstat', '-z', '-M', range], true);
        if (!live) return;
        if (out !== null) { lineMemo.set(range, linesOf(out)); tick((n) => n + 1); }
      }
    })();
    return () => { live = false; };
  }, [git, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (head: string) => { const got = bases.flatMap((b) => (b === head ? [0] : lineMemo.get(`${b}...${head}`) ?? [])); return got.length ? Math.min(...got) : 0; };
}

// 너비 w 를 넘으면 줄임. 폴더 이름은 가운데를 (app-login, app-search 처럼 앞이 같은 이름이 많음), 상태는 끝을
const cut = (s: string, w: number, size: number, weight: number, mid = false) => {
  if (textWidth(s, size, weight) <= w) return s;
  const at = (n: number) => (mid ? `${s.slice(0, n >> 2)}…${s.slice(s.length - n + (n >> 2))}` : s.slice(0, n) + '…');
  let n = s.length - 1;
  while (n > 0 && textWidth(at(n), size, weight) > w) n--;
  return at(n);
};

export default function TreeMap({ git, stamp, trees, onEnter, onMenu }: { git: Git; stamp: string; trees: Tree[]; onEnter: (path: string) => void; onMenu: (e: MouseEvent, path: string, lead: MenuItem[]) => void }) {
  const box = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const awake = useSyncExternalStore(subscribeUi, awakeNow), noMotion = useSyncExternalStore(subscribeUi, still);
  const [tuned] = useState(lookOf), plain = useSyncExternalStore(subscribeUi, plainIsle), look = plain ? { ...tuned, sea: false } : tuned, calm = noMotion || look.fps < 0, has = (l: (typeof look.off)[number]) => look.sea && !look.off.includes(l); // 하늘, 움직임은 섬 지도의 지도 설정을 따름
  useSeaClock(box, look.fps, look.sea && awake && !calm);
  useSeaMirror(box, look.sea);
  const [lid, setLid] = useState<HTMLDivElement | null>(null);

  const pathKey = JSON.stringify(trees.map((w) => w.path)), [themeN, setThemeN] = useState(0), [themeFor, setThemeFor] = useState<string | null>(null);
  const themes = useMemo(() => themesOf(JSON.parse(pathKey)), [pathKey, themeN]);
  const pickTheme = useCallback((path: string, k: Theme) => { keepThemes(new Map([[path, k]])); setThemeN((n) => n + 1); }, []);
  const [picking, setPicking] = useState<'left' | 'right' | false>(false); // 테마 판을 놓은 쪽: 테마를 고를 땅의 반대쪽 (바뀌는 모습이 보이게)
  const askTheme = (path: string) => { const l = map.lands.find((x) => x.path === path); setThemeFor(path); setPicking(l && l.x > zoom.view[0] + zoom.view[2] / 2 ? 'left' : 'right'); };
  useAway(panel, () => setPicking(false), !!picking);
  useEsc(() => setPicking(false), !!picking);

  const [raw, setRaw] = useState('');
  useEffect(() => { let live = true; void git(REF_ARGS, true).then((r) => { if (live && r !== null) setRaw(r); }); return () => { live = false; }; }, [git, stamp]);
  const base = useMemo(() => baseOf(raw, trees[0]), [raw, trees]);
  const linesAt = useLines(git, raw ? base.tips : [], trees.map((w) => w.head));

  // 자리와 모양은 worktree 목록이나 지도 칸의 가로세로 비가 바뀔 때만. 칸이 지도보다 가로로 넓으면 남는 폭만큼 섬을 옆으로 벌림 (높이에 맞춰 작아진 지도에서 이름판이 잘리지 않게)
  const [shape, setShape] = useState(() => (innerWidth - 52) / Math.max(1, innerHeight - 226)); // 지도 칸의 비. 처음은 위아래 단추 줄을 뺀 어림값, 그린 뒤에는 잰 값
  const map = useMemo(() => {
    const paths: string[] = JSON.parse(pathKey), cells = spots(paths.length, shape), across = cells.map((c) => c[0]), down = cells.map((c) => c[1]);
    const high = (Math.max(...down) - Math.min(...down)) * H + ROOF + S * 9, wide = Math.min(shape > 4 ? 5 : 2.4, Math.max(1, (shape * high) / ((Math.max(...across) - Math.min(...across) + 0.9) * W)));
    const at = cells.map(([x, y]) => [x * W * wide, y * H]);
    const lands = paths.map((path, i) => { const { ground, trees: wood } = isle(path); return { path, x: at[i][0], y: at[i][1], d: outline(ground), wood, pts: ground.map(xy).map(([x, y]) => ({ x: x + at[i][0], y: y + at[i][1] })) }; });
    const xs = lands.map((l) => l.x), ys = lands.map((l) => l.y), x0 = Math.min(...xs) - W * wide * 0.45, y0 = Math.min(...ys) - ROOF - S * 3;
    return { lands, wide, pts: lands.flatMap((l) => l.pts), view: [x0, y0, Math.max(...xs) + W * wide * 0.45 - x0, Math.max(...ys) + S * 6 - y0] as Box };
  }, [pathKey, shape]);
  const zoom = useZoom(map.view), px = zoom.px;
  const over = (kids: ReactNode) => <svg data-sea-over="" viewBox={zoom.viewBox} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 size-full origin-top-left overflow-visible will-change-transform">{kids}</svg>;
  const seen4 = Math.round((zoom.view[2] / zoom.view[3] || 1) * 4) / 4;
  useLayoutEffect(() => setShape(seen4), [seen4]);
  const ar = Math.round((zoom.full[2] / zoom.full[3] || 1) * 4) / 4, wave = (only: boolean) => has('waves') && <SeaBack box={map.view} pts={map.pts} ar={ar} out={ZOOM_OUT * 1.6} still={only} />;
  const image = (key: string, art: string, x: number, y: number, f = 1) => { const [w, h, ox, oy] = ART[art], k = PX * f; return <image key={key} href={url(art)} x={x - ox * k} y={y - oy * k} width={w * k} height={h * k} />; };

  // 이름판: 폴더 이름, branch, 상태. 섬 사이가 좁게 보이면(많거나 축소) 이름과 남은 작업만. 글자는 화면 px, 너비는 섬 간격 안으로
  const room = (W * map.wide) / px - 12, tight = H / px < 175;
  const sign = (w: Tree, T: (typeof THEMES)[Theme], top: number) => {
    const max = Math.min(room, 280) - 36, state = w.wait ? '' : treeState(w), full = w.name + (w.cur ? ` (${t('현재')})` : ''), name = textWidth(full, LABEL, 700) > max ? w.name : full; // 좁으면 '현재'는 노란 테두리로만
    const rows = [[name, LABEL, 700], ...(tight ? [state] : [w.branch || 'detached HEAD', state || (w.wait ? '' : t('변경 없음'))]).filter(Boolean).map((s) => [s, LABEL - 2, 500])] as [string, number, number][];
    const lines = rows.map(([s, z, b], j) => [cut(s, max, z, b, !j), z, b] as const), sw = Math.max(...lines.map(([s, z, b]) => textWidth(s, z, b))) + 36, sh = 9 + lines.length * 13;
    return (
      <g transform={`translate(0 ${top.toFixed(1)}) scale(${px}) translate(${(-sw / 2).toFixed(1)} ${-sh - 4})`}>
        {/* 카툰 바다는 남색 판에 노란 테두리(현재), 심플 섬은 섬 지도의 단순한 이름표처럼 앱의 기본 색. 충돌의 빨간 판은 둘 다 */}
        <rect width={sw} height={sh} rx={8} fill={w.conflicts ? '#c92a43' : look.sea ? '#27456b' : 'var(--color-surface)'} stroke={w.cur ? (look.sea ? '#ffd23f' : 'var(--color-brand-dark)') : look.sea ? '#fffdf4' : 'var(--color-line)'} strokeWidth={2} />
        {lines.map(([s, z, b], j) => <text key={j} x={9} y={14.5 + j * 13} fontSize={z} fontWeight={b} fill={w.conflicts || look.sea ? '#fff' : j ? 'var(--color-gray)' : 'var(--color-ink)'}>{s}</text>)}
        <g role="button" tabIndex={0} aria-label={t('{name} 테마', { name: w.name })} onClick={(e) => { e.stopPropagation(); askTheme(w.path); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); askTheme(w.path); } }}>
          <title>{t('테마 고르기')}</title>
          <rect x={sw - 26} width={26} height={sh} fill="none" pointerEvents="all" />
          <circle cx={sw - 14} cy={sh / 2} r={6.5} fill={T.g} stroke={T.rim} strokeWidth={2} />
        </g>
      </g>
    );
  };

  // 아래쪽 섬이 위쪽 섬을 덮게 위에서부터
  const shown = map.lands.flatMap((l) => {
    const w = trees.find((x) => x.path === l.path), theme = w && themes.get(w.path);
    if (!w || !theme) return [];
    const tier = w.branch && w.branch === base.name ? 6 : tierOf(linesAt(w.head)), art = artOf(theme, String(tier) as Slot), f = scaleOf(theme, tier) * BIG; // 기본 branch 는 갈라진 것이 없는 원래 땅: 가장 큰 건물
    return [{ l, w, theme, T: THEMES[theme], tier, art, f }];
  }).sort((a, b) => a.l.y - b.l.y);
  const door = (w: Tree) => ({ className: 'cursor-pointer', onClick: () => onEnter(w.path), onContextMenu: (e: MouseEvent) => { e.preventDefault(); onMenu(e, w.path, [{ label: t('테마 고르기'), onClick: () => askTheme(w.path) }, { sep: true }]); } });
  const tip = (w: Tree) => <title>{[w.path, w.branch || 'detached HEAD', treeState(w)].filter(Boolean).join('\n')}</title>;
  // 이름판은 구름에 가리지 않게 그 위의 층(lid)에. portal 이라 휠, 옮기기 이벤트는 지도 svg 로 올라감
  const signs = shown.map(({ l, w, T, art, f }) => <g key={l.path} data-sign={l.path} transform={`translate(${l.x} ${l.y})`} {...door(w)}>{tip(w)}{sign(w, T, Math.min(-ART[art][3] * PX * f, -S * 3))}</g>);
  // 바다 생물이 피할 점들: 섬 위로 솟은 건물과 이름판까지
  const lifeKeep = () => [...(box.current?.querySelectorAll<SVGGElement>('[data-tree], [data-sign]') ?? [])].flatMap((e) => {
    const l = map.lands.find((x) => x.path === (e.dataset.tree ?? e.dataset.sign)), b = e.getBBox();
    return l ? dots({ x: l.x + b.x, y: l.y + b.y, width: b.width, height: b.height }) : [];
  });

  return (
    <main className="flex min-w-0 flex-1 flex-col pt-10.5">
      <div className="relative flex min-h-0 flex-1">
        <div ref={box} data-sea={look.sea ? look.sky : undefined} className={`fx-isle relative z-0 min-w-0 flex-1 p-3 ${look.sea ? '' : 'overflow-clip'}`} onContextMenu={(e) => e.preventDefault()}
          onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove('fx-isle'); }}>
          {look.sea && <div className="pointer-events-none absolute inset-3">{over(<>
            {wave(true)}
            {map.lands.map((l, i) => <g key={l.path} transform={`translate(${l.x} ${l.y})`}>{shore(l.d, i, false, false, [0, 0, 1])}</g>)}
          </>)}</div>}
          {look.sea && <div className="pointer-events-none absolute inset-3">{over(wave(false))}</div>}
          <svg ref={zoom.ref} viewBox={zoom.viewBox} preserveAspectRatio="xMidYMid meet" onWheel={zoom.onWheel} className={`relative block size-full origin-top-left overflow-visible select-none will-change-transform ${zoom.cursor}`}
            onPointerDown={zoom.panDown} onPointerMove={zoom.panMove} onPointerUp={zoom.panUp} onLostPointerCapture={zoom.panUp} {...zoom.noMiddle}>
            <rect x={zoom.full[0] - zoom.full[2]} y={zoom.full[1] - zoom.full[3]} width={zoom.full[2] * 3} height={zoom.full[3] * 3} fill="none" pointerEvents="all" />
            {look.sea && <SeaDefs />}
            {shown.map(({ l, w, theme, T, tier, art, f }) => {
              const blob = (fill: string, dy: number, sw: number) => <path d={l.d} transform={dy ? `translate(0 ${dy.toFixed(1)})` : undefined} fill={fill} stroke={fill} strokeWidth={S * sw} strokeLinejoin="round" />;
              const things: [number, ReactNode][] = [[0.1, image('work', art, 0, 0, f)], ...l.wood.map((c, j): [number, ReactNode] => { const [x, y] = xy(c); return [y, image(`t${j}`, artOf(theme, j % 2 ? 'tb' : 'ta'), x, y)]; })];
              return (
                <g key={l.path} transform={`translate(${l.x} ${l.y})`} data-tree={l.path} data-land={theme} data-tier={tier} role="button" tabIndex={0} {...door(w)} style={{ outlineWidth: 2 * px, outlineOffset: 3 * px, outlineColor: '#fffdf4' }}
                  aria-label={[w.name, w.branch || 'detached HEAD', treeState(w)].filter(Boolean).join(', ')}
                  onKeyDown={(e) => { if (e.key === 'Enter') onEnter(w.path); }}>
                  {tip(w)}
                  {w.cur && [CLIFF, 0].map((dy) => <Fragment key={dy}>{blob(look.sea ? '#ffd23f' : 'var(--color-brand-dark)', dy, 0.52 + (12 * px) / S)}</Fragment>)}{/* 지금 연 worktree: 섬 지도의 현재 섬과 같은 띠 (카툰 바다는 노랑, 심플 섬은 보라) */}
                  {blob(T.c2, CLIFF, 0.52)}{blob(T.c1, CLIFF * 0.55, 0.52)}{blob(T.rim, S * 0.11, 0.52)}{blob(T.g, 0, 0.07)}
                  <path d={PLAZA} fill={T.rim} stroke={T.rim} strokeWidth={S * 0.15} strokeLinejoin="round" />
                  {things.sort((a, b) => a[0] - b[0]).map((x) => x[1])}
                </g>
              );
            })}
            {look.sea ? lid && createPortal(over(<g pointerEvents="auto">{signs}</g>), lid) : signs}
          </svg>
          {look.sea && <div className="pointer-events-none absolute inset-3">{over(<>
            <SeaLife on={has('decor') && awake && !calm} busy={false} view={zoom.view} px={px} cells={map.pts} lanes={lifeKeep} />
            {has('clouds') && <SeaClouds box={map.view} o={0.5} />}
          </>)}</div>}
          {look.sea && <div ref={setLid} className="pointer-events-none absolute inset-3 select-none" />}
        </div>
        {picking && (
          <div ref={panel} className={`fx-fade absolute top-0 bottom-2 z-10 flex flex-col ${picking === 'left' ? 'left-0 items-start' : 'right-0 items-end'}`}>
            <div role="group" aria-label={t('worktree 테마')} className="min-h-0 w-56 overflow-y-auto rounded-card border border-line bg-surface py-1.5 shadow-subtle"><ThemePicker themes={themes} open={themeFor} setOpen={setThemeFor} onPick={pickTheme} /></div>
          </div>
        )}
      </div>
    </main>
  );
}
