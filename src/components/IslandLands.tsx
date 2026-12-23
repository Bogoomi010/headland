// worktree 대륙 그림: checkout 한 branch 의 섬을 받치는 테마 땅(절벽, 풀밭), 큰 건물(갈라진 뒤 바뀐 줄 수), 공사 칸(변경 파일 하나에 한 칸), 장식.
// 자리는 lands.ts, 테마와 크기는 themes.ts. 섬의 칸(commit)은 그 위에 IslandMap 의 Tiles 가 그림
import type { KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react';
import { treeName, treeState, type Tree } from '../lib/trees';
import { around, SITES, type Land } from '../lands';
import type { Cell } from '../islands';
import { artOf, scaleOf, THEMES, type Theme } from '../themes';
import { t } from '../i18n';
import { ART, PX } from './IslandPlanet';
import { shore } from './IslandSea';

/** 대륙 하나에 그릴 것. tier = 큰 건물 크기 1~6, 0 이면 없음 */
export type Lot = { land: Land; tree: Tree; theme: Theme; tier: number };
type Geo = { xy: (c: Cell) => number[]; outline: (cells: Cell[]) => string; hexPoints: (x: number, y: number, f?: number) => string };
const K = 11 / 27; // 시안(칸 반지름 27)의 치수를 지도의 칸 크기로
export const CLIFF = 20 * K; // 절벽 높이 (지도 좌표)
const GOODS = ['lumber', 'crate', 'wheelbarrow'];

/** 이름판 둘째 줄: 섬이 없으면 branch 이름도 (지도에 그 이름표가 없음) */
export const lotState = ({ land, tree }: Lot) => [land.i < 0 ? tree.branch || 'detached HEAD' : '', tree.wait ? '' : treeState(tree) || t('변경 없음')].filter(Boolean).join(', ');
/** 큰 건물 꼭대기의 지도 좌표 (이름판이 그 위에) */
export const roofOf = ({ land, theme, tier }: Lot, xy: Geo['xy']) => {
  if (!land.plot || !tier) return null;
  const [x, y] = xy(land.plot);
  return [x, y - ART[artOf(theme, String(tier) as '1')][3] * PX * scaleOf(theme, tier)];
};
/** 누르면 그 worktree 의 변경 내용, 우클릭이면 테마 고르기. 왼쪽 버튼만 지도에 넘기지 않음 (가운데 버튼은 지도 옮기기) */
export const lotDoor = (lot: Lot, onTree: (path: string) => void, onTheme: (path: string) => void) => ({
  role: 'button', tabIndex: 0, 'aria-label': `${treeName(lot.tree.path)}: ${lotState(lot)}`, style: { cursor: 'pointer' },
  onPointerDown: (e: PointerEvent) => { if (e.button === 0) e.stopPropagation(); },
  onClick: (e: MouseEvent) => { e.stopPropagation(); onTree(lot.tree.path); },
  onDoubleClick: (e: MouseEvent) => e.stopPropagation(),
  onContextMenu: (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); onTheme(lot.tree.path); },
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter') onTree(lot.tree.path); },
});

const Fire = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(K * 1.1).toFixed(3)})`}>
    <path d="M0 4C-15 4-15-12-7-19C-7-12-2-13-3-31C9-24 16-10 11-2C9 3 5 4 0 4Z" fill="#ff6a2b" />
    <path d="M0 3C-7 3-8-6-3-11C-2-7 1-8 1-16C7-10 8-4 5 0C4 2 2 3 0 3Z" fill="#ffd23f" />
  </g>
);

// decor = 건물과 장식 그림 (카툰 바다의 "섬 장식" 층). 끄면 땅과 공사 칸만. wrap = 섬 i 와 함께 미끄러지고 흐려지게 감쌈
export function Lands({ lots, sea, decor, geo: { xy, outline, hexPoints }, wrap, onTree, onTheme }: {
  lots: Lot[]; sea: boolean; decor: boolean; geo: Geo; wrap: (i: number, key: string, kids: ReactNode) => ReactNode; onTree: (path: string) => void; onTheme: (path: string) => void;
}) {
  const hex = (x: number, y: number, f: number) => `M${hexPoints(x, y, f).replace(/ /g, 'L')}Z`;
  const image = (key: string, art: string, [x, y]: number[], f = 1) => {
    const [, , ox, oy] = ART[art], k = PX * f;
    return <use key={key} href={`#pl-${art}`} transform={`translate(${(x - ox * k).toFixed(1)} ${(y - oy * k).toFixed(1)}) scale(${k.toFixed(4)})`} />;
  };
  return (
    <>
      {sea && <g pointerEvents="none">{lots.map(({ land }, j) => land.i < 0 && <g key={land.path} className="fx-fade">{shore(outline(land.ground), j, false, false, [0, 0, 1])}</g>)}</g>}
      {lots.map((lot) => {
        const { land, tree, theme, tier } = lot, T = THEMES[theme], d = outline(land.ground), door = lotDoor(lot, onTree, onTheme);
        const blob = (fill: string, dy: number, w: number) => <path d={d} transform={dy ? `translate(0 ${(dy * K).toFixed(1)})` : undefined} fill={fill} stroke={fill} strokeWidth={w * K} strokeLinejoin="round" />;
        const n = tree.files.length, shown = land.sites.slice(0, Math.min(n, SITES)), bad = Math.min(tree.conflicts, shown.length), more = n > SITES ? n - SITES + 1 : 0;
        const roof = roofOf(lot, xy), at = land.plot && xy(land.plot);
        const things: [number, ReactNode][] = !decor ? [] : [
          ...land.props.map(({ c, s }, j): [number, ReactNode] => [xy(c)[1], image(`p${j}`, artOf(theme, s), xy(c))]),
          // 빈 공사 칸에는 나무 (변경 파일이 생기면 비켜 줌)
          ...land.sites.slice(n).filter((_, j) => (j + n) % 2 === 0).map((c, j): [number, ReactNode] => [xy(c)[1], image(`e${j}`, artOf(theme, j % 2 ? 'tb' : 'ta'), xy(c))]),
          ...(roof ? [[at![1], image('work', artOf(theme, String(tier) as '1'), at!, scaleOf(theme, tier))] as [number, ReactNode]] : []),
          ...shown.flatMap((c, j): [number, ReactNode][] => { const [x, y] = xy(c); return j < bad || (more && j === shown.length - 1) ? [] : [[y, j % 3 === 1 ? <use key={`s${j}`} href="#sea-crate" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${PX})`} /> : image(`s${j}`, GOODS[j % 3], [x, y])]]; }),
        ];
        return wrap(land.i, land.path, (
          <g data-land={theme} data-tier={tier}>
            {/* 섬이 있는 대륙의 땅은 그 섬의 이름표처럼 (누르면 고르고, 끌고, 우클릭 메뉴). 섬이 없으면 worktree 를 엶 */}
            <g {...(land.i >= 0 ? { 'data-i': land.i, 'data-label': '' } : door)}>{blob(T.c2, CLIFF / K, 14)}{blob(T.c1, 11, 14)}{blob(T.rim, 3, 14)}{blob(T.g, 0, 2)}</g>
            <g {...door} aria-hidden={land.i < 0 || undefined}>
              {at && <path d={outline(around(land.plot!))} fill={T.rim} stroke={T.rim} strokeWidth={4 * K} strokeLinejoin="round" />}
              {shown.map((c, j) => {
                const [x, y] = xy(c), last = more > 0 && j === shown.length - 1;
                return (
                  <g key={j}>
                    <title>{last ? t('변경 {n}개', { n }) : tree.files[j].file}</title>
                    <path d={hex(x, y, 0.88)} fill="#b5674a" stroke={j < bad ? '#c92a43' : '#fff3c9'} strokeWidth={(j < bad ? 4 : 2.5) * K} strokeDasharray={j < bad ? undefined : `${6 * K} ${4 * K}`} strokeLinejoin="round" />
                    {last && <text x={x} y={y + 3} textAnchor="middle" fontSize={8.5} fill="#fff" className="font-bold">+{more}</text>}
                  </g>
                );
              })}
              {roof && decor && <rect x={roof[0] - (at![1] - roof[1]) * 0.4} y={roof[1]} width={(at![1] - roof[1]) * 0.8} height={at![1] - roof[1]} fill="none" pointerEvents="all" />}
            </g>
            <g pointerEvents="none">
              {things.sort((a, b) => a[0] - b[0]).map((x) => x[1])}
              {shown.slice(0, bad).map((c, j) => { const [x, y] = xy(c); return <Fire key={j} x={x + 1.5} y={y + 1} />; })}
            </g>
          </g>
        ));
      })}
    </>
  );
}
