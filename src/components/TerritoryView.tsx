// 지도 보기: 최상위 폴더를 육각 칸 땅으로 그리고, 바뀐 줄 수만큼 진하게 칠함.
// 땅을 누르면 왼쪽에서 그 폴더의 기록 줄이, 줄의 commit 을 누르면 오른쪽에서 세부(영향 범위)가 밀려 나옴
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode, type WheelEvent } from 'react';
import { fmtDate, laneVar, type Git } from '../lib/git';
import { LOG_ARGS, NEIGHBORS, cellKey, countDirs, heat, layout, parseLog, type Cell, type Region, type TCommit, type THistory } from '../territory';
import Button from '../ui/Button';
import { t } from '../i18n';

export const S = 11; // 육각 칸 반지름
const MAX = 500; // ponytail: 최근 500 commit 만 읽음. 더 오래된 기록이 필요해지면 "더 보기" 추가
const DRAWER = 300;
export const ANG = [0, 300, 240, 180, 120, 60]; // NEIGHBORS 와 같은 순서의 이웃 방향(도)
export const LAND = 'color-mix(in srgb, var(--color-silver) 30%, var(--color-surface))';
export const xy = (c: Cell) => [S * Math.sqrt(3) * (c[0] + c[1] / 2), S * 1.5 * c[1]];
export const corner = (x: number, y: number, deg: number) => [x + S * Math.cos((deg * Math.PI) / 180), y + S * Math.sin((deg * Math.PI) / 180)];
export const num = (n: number) => n.toLocaleString();
const total = (c: TCommit) => Object.values(c.dirs).reduce((a, b) => a + b, 0);

type Data = THistory & { regions: Region[]; owner: Map<string, number> };
export type Box = [number, number, number, number]; // viewBox: x, y, 너비, 높이
const ZOOM_MAX = 8; // 가장 크게: 지도 전체의 8배
const ZOOM_OUT = 3; // 가장 작게: 지도 전체의 3분의 1
type Edge = { d: string; other: number | undefined }; // other: 맞닿은 땅 번호 (undefined = 바다)

// 땅 모양은 배치가 바뀔 때만 계산 (칸, 땅 사이 경계선, 이름 자리)
function shapes({ regions, owner }: Pick<Data, 'regions' | 'owner'>) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const land = regions.map((r, i) => {
    const hexes: string[] = [];
    const edges: Edge[] = [];
    let sx = 0, sy = 0;
    for (const c of r.cells) {
      const [x, y] = xy(c);
      sx += x; sy += y;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      hexes.push([30, 90, 150, 210, 270, 330].map((a) => corner(x, y, a).map((v) => v.toFixed(1)).join(',')).join(' '));
      NEIGHBORS.forEach((n, k) => {
        const other = owner.get(cellKey([c[0] + n[0], c[1] + n[1]]));
        if (other === i) return;
        const [a, b] = [corner(x, y, ANG[k] - 30), corner(x, y, ANG[k] + 30)];
        edges.push({ d: `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`, other });
      });
    }
    return { hexes, edges, cx: sx / r.cells.length, cy: sy / r.cells.length };
  });
  const pad = S + 6;
  return { land, box: (regions.length ? [x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2] : [0, 0, 1, 1]) as Box };
}

export function Drawer({ open, side, children }: { open: boolean; side: 'left' | 'right'; children: ReactNode }) {
  return (
    <div style={{ width: open ? DRAWER : 0 }} className="relative flex-none overflow-hidden transition-[width] duration-200 motion-reduce:transition-none">
      <aside style={{ width: DRAWER }} className={`absolute inset-y-0 flex flex-col bg-surface ${side === 'left' ? 'right-0 border-r' : 'left-0 border-l'} border-line`}>{children}</aside>
    </div>
  );
}

export const Head = ({ kind, title, mono, onClose }: { kind: string; title: string; mono?: boolean; onClose: () => void }) => (
  <div className="relative flex-none border-b border-line py-2.5 pr-10 pl-3.5">
    <div className="text-micro text-silver">{kind}</div>
    <div className={`text-body font-semibold break-all text-ink ${mono ? 'font-mono' : ''}`}>{title}</div>
    <button type="button" aria-label={t('닫기')} onClick={onClose} className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-btn text-gray transition-colors hover:bg-fill hover:text-ink">×</button>
  </div>
);
export const Stats = ({ items }: { items: [string, ReactNode][] }) => (
  <div className={`grid flex-none gap-x-1 gap-y-2 border-b border-line px-3.5 py-2.5 ${items.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
    {items.map(([k, v]) => <div key={k} className="min-w-0 text-micro text-silver">{k}<div className="truncate text-caption font-semibold text-ink">{v}</div></div>)}
  </div>
);

/**
 * 지도 보기 범위: 휠 확대, 축소(마우스가 가리키는 칸을 제자리에), 끌어서 옮기기, 처음 크기로, 고른 칸 보이게 옮기기.
 * 지도보다 좁게 볼 때는 지도 밖으로 나가지 않고, 넓게 볼 때는 지도가 가운데. box(지도 전체 범위)가 바뀌면 처음 크기로.
 * z: 1 = 지도 전체, 작을수록 확대. lw: 선 굵기 배율 (확대할 때만 화면 굵기를 지킴).
 * view: 지금 보이는 범위 (viewBox 값). px: 화면 1px 이 지도 좌표로 얼마인지. ref 를 svg 에 달아야 정확함.
 * 옮기기: svg 의 pointerdown 마다 panStart(e, 옮겨도 되는 자리인지), pointermove 에 panMove(옮기는 중이면 true),
 * pointerup, pointerleave 에 panEnd. 6px 넘게 움직여야 옮기기이고, 그 뒤의 click 은 clickOk() 가 false 로 한 번 먹음.
 * pointer capture 는 쓰지 않음 (svg 밖으로 나가면 옮기기가 끝남)
 */
export function useZoom(box: Box | null) {
  const [view, setView] = useState<Box | null>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  const [panning, setPanning] = useState(false);
  const watch = useRef<ResizeObserver | null>(null);
  const pan = useRef<{ cx: number; cy: number; from: Box | null; moved: boolean } | null>(null);
  const eat = useRef(false);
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
  const panStart = (e: PointerEvent<SVGSVGElement>, ok = true) => {
    eat.current = false;
    pan.current = ok && e.button === 0 ? { cx: e.clientX, cy: e.clientY, from: view, moved: false } : null;
  };
  const panMove = (e: PointerEvent<SVGSVGElement>) => {
    const p = pan.current;
    if (!p) return false;
    const dx = e.clientX - p.cx, dy = e.clientY - p.cy, m = e.currentTarget.getScreenCTM();
    if ((!p.moved && Math.hypot(dx, dy) < 6) || !m) return true;
    if (!p.moved) { p.moved = true; setPanning(true); }
    const [x, y, w, h] = p.from ?? base;
    setView(clamp([x - dx / m.a, y - dy / m.d, w, h]));
    return true;
  };
  const panEnd = () => {
    const p = pan.current;
    pan.current = null;
    if (p?.moved) { eat.current = true; setPanning(false); }
  };
  /** Esc: 옮기던 중이면 처음 자리로 되돌리고 true */
  const panCancel = () => {
    const p = pan.current;
    if (!p) return false;
    pan.current = null;
    if (p.moved) { setView(p.from); setPanning(false); }
    eat.current = true;
    return true;
  };
  const clickOk = () => { const ok = !eat.current; eat.current = false; return ok; };
  const fitAll = () => setView(null);
  /** 점(x, y)이 가장자리에서 margin 안쪽에 보이게 확대 배율은 그대로 두고 가장 적게 옮김. 이미 보이면 그대로 */
  const reveal = (x: number, y: number, margin: number) => setView((v) => {
    if (!v) return v;
    const [vx, vy, w, h] = v;
    const nx = x - margin < vx ? x - margin : x + margin > vx + w ? x + margin - w : vx;
    const ny = y - margin < vy ? y - margin : y + margin > vy + h ? y + margin - h : vy;
    return nx === vx && ny === vy ? v : clamp([nx, ny, w, h]);
  });

  const cur = view ?? base, [, , vw, vh] = cur;
  const z = vw / bw;
  const px = size && size[0] > 0 && size[1] > 0 ? Math.max(vw / size[0], vh / size[1]) : z;
  const canPan = vw < bw * 0.999 || vh < bh * 0.999;
  const cursor = panning ? 'cursor-grabbing [&_*]:cursor-grabbing' : canPan ? 'cursor-grab' : '';
  return { view: cur, viewBox: cur.join(' '), z, lw: Math.min(z, 1), px, ref, onWheel, panStart, panMove, panEnd, panCancel, clickOk, fitAll, reveal, cursor };
}

/** 지도의 Esc 를 받을지: 앱의 창이나 메뉴가 열려 있거나 입력 칸에 있으면 그쪽에 맡김 */
export const mapEsc = (e: KeyboardEvent) => {
  const a = document.activeElement as HTMLElement | null;
  return e.key === 'Escape' && !document.querySelector('[role="dialog"], [role="menu"]') && !(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable));
};

// onMenu: 지도 우클릭 (현재 branch 의 메뉴를 띄움). modes: 위 띠에 놓을 지도 종류 선택
export default function TerritoryView({ repo, head, git, onMenu, modes }: { repo: string; head: string | null; git: Git; onMenu: (e: MouseEvent) => void; modes?: ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [seg, setSeg] = useState(-1); // -1 = 전체
  const [sel, setSel] = useState<number | 'all' | null>(null); // 왼쪽 패널: 땅 번호, 'all' = 전체 기록, null = 닫힘
  const [pick, setPick] = useState<string | null>(null); // 오른쪽 패널: 고른 commit

  useEffect(() => {
    let off = false;
    setData(null); setSeg(-1); setSel(null); setPick(null);
    Promise.all([git(['log', ...LOG_ARGS, '-n', String(MAX), 'HEAD'], true), git(['ls-files', '-z'], true)]).then(([log, files]) => {
      if (!off) setData({ ...parseLog(log ?? ''), ...layout(countDirs(files ?? '')) });
    });
    return () => { off = true; };
  }, [repo, head]); // eslint-disable-line react-hooks/exhaustive-deps

  const shape = useMemo(() => (data ? shapes(data) : null), [data]);
  const zoom = useZoom(shape?.box ?? null);
  const authors = useMemo(() => [...new Set(data?.commits.map((c) => c.author))], [data]);
  // Esc: 옮기던 지도를 되돌림, 아니면 오른쪽 패널, 그다음 왼쪽 패널을 닫음
  const onEsc = useRef<(e: KeyboardEvent) => void>(() => {});
  onEsc.current = (e) => {
    if (!mapEsc(e)) return;
    if (zoom.panCancel()) return;
    if (pick) setPick(null);
    else if (sel !== null) setSel(null);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => onEsc.current(e);
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
  if (!data || !shape) return <main className="flex min-w-0 flex-1 flex-col bg-canvas"><div className="flex flex-none justify-end px-4 py-2.5">{modes}</div><div className="flex flex-1 items-center justify-center text-caption text-gray">{t('불러오는 중…')}</div></main>;

  const { regions, commits, segs } = data;
  const idx = new Map(regions.map((r, i) => [r.name, i]));
  const live = seg < 0 ? commits : commits.filter((c) => c.seg === seg);
  const vals = regions.map((r) => live.reduce((s, c) => s + (c.dirs[r.name] ?? 0), 0));
  const max = Math.max(...vals, 1);
  const picked = commits.find((c) => c.hash === pick);
  const foot = new Set(picked ? Object.keys(picked.dirs).map((d) => idx.get(d)) : []);
  const segName = (i: number) => segs[i] || t('tag 없음');
  const color = (c: TCommit) => laneVar(authors.indexOf(c.author));

  // 왼쪽 줄: 고른 땅을 건드린 commit 만 (전체 기록이면 전부)
  const name = typeof sel === 'number' ? regions[sel].name : null;
  const own = (c: TCommit) => (name === null ? total(c) : c.dirs[name] ?? 0);
  const rows = name === null ? live : live.filter((c) => name in c.dirs);
  const rowMax = Math.max(...rows.map(own), 1);
  const { z, lw } = zoom;
  const footRows = picked ? Object.entries(picked.dirs).sort((a, b) => b[1] - a[1]) : [];

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-canvas">
      <div className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-small text-gray">
        <span>commit <b className="font-semibold text-ink">{num(live.length)}</b></span>
        <span>{t('변경 줄')} <b className="font-semibold text-ink">{num(vals.reduce((a, b) => a + b, 0))}</b></span>
        <span>{t('바뀐 폴더')} <b className="font-semibold text-ink">{vals.filter(Boolean).length} / {regions.length}</b></span>
        {commits.length >= MAX && <span className="text-silver">{t('최근 commit {n}개 기준', { n: MAX })}</span>}
        <span className="flex-1" />
        {modes}
        <Button size="xs" variant={sel === 'all' ? 'subtle' : 'secondary'} aria-pressed={sel === 'all'} onClick={() => setSel(sel === 'all' ? null : 'all')}>{t('전체 기록')}</Button>
      </div>

      <div className="flex min-h-0 flex-1">
        <Drawer open={sel !== null} side="left">
          {sel !== null && (
            <>
              <Head kind={name === null ? t('저장소') : t('폴더')} title={name ?? t('전체 기록')} onClose={() => setSel(null)} />
              <Stats items={[name === null ? [t('폴더'), num(regions.length)] : [t('파일'), num(regions[sel as number].files)], ['commit', num(rows.length)], [t('변경 줄'), num(rows.reduce((s, c) => s + own(c), 0))]]} />
              <div className="relative min-h-0 flex-1 overflow-y-auto py-1.5 pr-1">
                {!rows.length && <div className="px-3.5 py-3 text-small text-silver">{t('이 구간에서는 바뀌지 않은 폴더입니다')}</div>}
                {rows.map((c, i) => {
                  const size = Math.round(6 + 8 * Math.pow(own(c) / rowMax, 0.35));
                  return (
                    <div key={c.hash}>
                      {(i === 0 || rows[i - 1].seg !== c.seg) && segs.length > 1 && (
                        <div className="relative pt-2 pb-1 pl-8.5 font-mono text-micro font-semibold text-tag">
                          <i className="absolute inset-y-0 left-4 w-0.5 bg-line" />
                          <i className="absolute top-3 left-3 size-2.5 rotate-45 border-2 border-tag bg-surface" />
                          {segName(c.seg)}
                        </div>
                      )}
                      <div role="button" tabIndex={0} onClick={() => setPick(pick === c.hash ? null : c.hash)} onKeyDown={(e) => { if (e.key === 'Enter') setPick(pick === c.hash ? null : c.hash); }}
                        className={`relative cursor-pointer rounded-btn py-1.25 pr-2 pl-8.5 transition-colors ${pick === c.hash ? 'bg-warn-subtle' : 'hover:bg-fill'}`}>
                        <i className="absolute inset-y-0 left-4 w-0.5 bg-line" />
                        <i style={{ width: size, height: size, background: color(c), left: 17 - size / 2 - 2, top: 14 - size / 2 - 2 }} className="absolute box-content rounded-full border-2 border-surface" />
                        <div title={c.subject} className="truncate text-caption text-ink">{c.subject}</div>
                        <div className="flex gap-2 font-mono text-micro text-silver"><span>{c.hash.slice(0, 8)}</span><span>{fmtDate(c.at)}</span><span className="ml-auto text-gray">{num(own(c))}</span></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Drawer>

        <div className="min-w-0 flex-1 p-3" onContextMenu={(e) => { e.preventDefault(); onMenu(e); }}>
          {regions.length ? (
            <svg ref={zoom.ref} viewBox={zoom.viewBox} onWheel={zoom.onWheel} className={`block size-full select-none ${zoom.cursor}`} preserveAspectRatio="xMidYMid meet"
              onPointerDown={(e) => zoom.panStart(e)} onPointerMove={zoom.panMove} onPointerUp={zoom.panEnd} onPointerLeave={zoom.panEnd}
              onDoubleClick={(e) => { if (e.target === e.currentTarget) zoom.fitAll(); }}>
              {regions.map((r, i) => (
                <g key={r.name} onClick={() => { if (zoom.clickOk()) setSel(sel === i ? null : i); }} className="cursor-pointer" style={{ fill: vals[i] ? `color-mix(in srgb, var(--color-brand) ${Math.round(heat(vals[i], max) * 100)}%, ${LAND})` : LAND }}>
                  <title>{`${r.name}: ${num(vals[i])}`}</title>
                  {shape.land[i].hexes.map((p) => <polygon key={p} points={p} stroke="var(--color-canvas)" strokeWidth={0.6 * lw} className="transition-[fill] duration-200" />)}
                </g>
              ))}
              <g fill="none" strokeLinecap="round" pointerEvents="none">
                {shape.land.map((l) => l.edges.map((e) => <path key={e.d} d={e.d} stroke={e.other === undefined ? 'var(--color-line)' : 'var(--color-canvas)'} strokeWidth={2.2 * lw} />))}
                {shape.land.map((l, i) => foot.has(i) && l.edges.filter((e) => !foot.has(e.other)).map((e) => <path key={'f' + e.d} d={e.d} stroke="var(--color-warn)" strokeWidth={2.6 * lw} />))}
                {typeof sel === 'number' && shape.land[sel].edges.map((e) => <path key={'s' + e.d} d={e.d} stroke="var(--color-ink)" strokeWidth={2.6 * lw} />)}
              </g>
              {/* 확대하면 작은 땅의 이름도 나옴 */}
              {regions.map((r, i) => r.cells.length >= 5 * z * z && (
                <text key={r.name} x={shape.land[i].cx} y={shape.land[i].cy + 3} textAnchor="middle" pointerEvents="none" fill="var(--color-ink)" stroke="var(--color-surface)" strokeWidth={3 * z} paintOrder="stroke" fontSize={9.5 * z} className="font-semibold">
                  {r.name.length > 13 ? r.name.slice(0, 12) + '…' : r.name}
                </text>
              ))}
            </svg>
          ) : <div className="flex size-full items-center justify-center text-caption text-gray">{t('지도에 표시할 파일이 없습니다')}</div>}
        </div>

        <Drawer open={!!picked} side="right">
          {picked && (
            <>
              <Head kind="commit" title={picked.hash.slice(0, 8)} mono onClose={() => setPick(null)} />
              <div className="flex-none border-b border-line px-3.5 py-2.5 text-caption break-words text-ink">{picked.subject}</div>
              <Stats items={[[t('작성자'), <span style={{ color: color(picked) }}>{picked.author}</span>], [t('날짜'), fmtDate(picked.at)], ['tag', segs[picked.seg] || '-'], [t('변경 줄'), num(total(picked))]]} />
              <div className="flex-none px-3.5 pt-2.5 pb-1 text-small font-semibold text-gray">{t('영향 범위: 폴더 {n}개', { n: footRows.length })}</div>
              <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
                {footRows.map(([d, v]) => (
                  <button key={d} type="button" disabled={!idx.has(d)} onClick={() => setSel(idx.get(d)!)} className="grid w-full grid-cols-[minmax(0,1fr)_60px_44px] items-center gap-2 rounded-btn px-2 py-1 text-left text-small text-ink transition-colors enabled:hover:bg-fill">
                    <span title={d} className="truncate">{d}</span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-fill"><i style={{ width: `${v ? Math.max(4, Math.round((v / (footRows[0][1] || 1)) * 100)) : 0}%` }} className="block h-full rounded-full bg-warn" /></span>
                    <span className="text-right font-mono text-micro text-gray">{num(v)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </Drawer>
      </div>

      {segs.length > 1 && (
        <div className="flex flex-none items-start overflow-x-auto border-t border-line bg-surface px-2 pt-2.5 pb-2">
          {[-1, ...segs.map((_, i) => segs.length - 1 - i)].map((i, k) => {
            const n = i < 0 ? commits.length : commits.filter((c) => c.seg === i).length;
            return (
              <button key={i} type="button" aria-pressed={seg === i} onClick={() => setSeg(i)} className={`group relative min-w-16 flex-1 px-1 text-center font-mono text-micro ${seg === i ? 'font-semibold text-tag' : 'text-gray'}`}>
                {k > 0 && <i className="absolute top-1.5 right-1/2 -left-1/2 h-0.5 bg-line" />}
                <i className={`relative z-10 mx-auto mb-1 block size-3.5 rounded-full border-2 transition-colors ${seg === i ? 'border-tag bg-tag' : 'border-silver bg-surface group-hover:border-tag'}`} />
                <span className="block truncate">{i < 0 ? t('전체') : segName(i)}</span>
                <span className="block text-silver">{num(n)}</span>
              </button>
            );
          })}
        </div>
      )}
    </main>
  );
}
