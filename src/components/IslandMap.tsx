// 섬 지도: 섬 하나가 branch 하나(그 branch 에만 있는 commit), 칸 하나가 commit 하나.
// 섬 가운데가 오래된 commit, 바닷가가 최근 commit. 칸이 진할수록 그 commit 이 고친 줄이 많음. 갈라져 나온 섬은 갈라진 칸과 다리로 이어짐.
// 칸을 누르면 왼쪽에서 그 섬의 기록 줄이, 오른쪽에서 그 commit 의 세부가 밀려 나옴
// git 기능이 지도에서 보이는 모습:
//   push 안 한 commit = 점선 테두리의 빈 칸 (push 중에는 깜빡임), 원격에만 있는 commit 의 섬 = 흐린 섬 (fetch, pull 중에는 원격 섬이 깜빡임)
//   fetch, pull, commit, merge, cherry-pick 뒤 새로 생기거나 주인이 바뀐 칸 = 솟아오르는 움직임
//   merge = 들어온 commit 칸에서 merge commit 칸으로 가는 실선 (고른 섬, 고른 commit 에 닿는 것만 진하게),
//   같은 변경(cherry-pick, rebase) = 고른 칸에서 짝 칸으로 가는 점선
//   섬(칸, 바탕 땅, 이름표 어디든)을 끌어 다른 로컬 branch 의 섬에 놓으면 그 branch 로 merge 하는 메뉴 (칸에서 시작했으면 cherry-pick 도)
//   섬 double click = 그 branch 로 checkout (브랜치 지도와 같음). 브랜치 지도의 click, hover, 검색이 지도를 움직이고 비춤 (MapCtl, find)
// 움직임: 카메라(useZoom)는 모두 짧게 미끄러지고, 지도 전체를 다시 그리지 않아도 되는 것(hover 카드, 고리, 띠)은 자기 상태만 바꿈 (useApi)
// 그리는 비용: 확대, 옮기기 중에는 다시 그리지 않고 그린 svg 를 transform 으로 합성만 함 (useZoom). 다시 그릴 때도 섬 둘레의 굵은 선은 칸마다가 아니라 섬 윤곽 하나로 (outline)
// 글자, 선 굵기, 표시 점은 지도 크기, 확대와 상관없이 화면 px 로 그림 (useZoom 의 px. 움직이는 동안은 함께 커졌다가 멈추면 돌아옴)
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode, type RefObject, type WheelEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { fmtDate, laneVar, lsGet, lsSet, type Git } from '../lib/git';
import { layout, type Edge } from '../graph';
import LongList from '../ui/LongList';
import DiffPanel from './DiffPanel';
import FindBar from './FindBar';
import { useCommitSearch } from '../lib/useCommitSearch';
import { FileName, ofCommit, useFileDiff } from './fileDiff';
import Switch from '../ui/Switch';
import { useDragWidth } from '../ui/useDragWidth';
import { useAway, useEsc } from '../ui/useEsc';
import { ChevronIcon, SettingsIcon } from '../ui/icons';
import { foundOn, LONE, loneHead,
  LOG_ARGS, readMap, MAX_LOG, parseTags, claimHere, edgeMoves, flights, hashOf, heirs, labelCands, shade, readSizes, SIZE_ARGS, defaultRef, mainOf, freshTiles, layLabels, mergeLinks, parseCommits, parseRefs, place, pushed, pushedNow, reached, rootsOf, renamed, keptSeeds, ringsOf, seedOf, seasOf, stickEnd, tileIndex, twins,
  apart, carry, narrow, trimSea, cellRef, into, lens, lookFrom, lookText, LOOK_RANGE, SKIES, FPS, SEA_LAYERS, cellKey, hullSpans, laySeaNames, pieces, portAt, qAt, qDir, qLen, qPart, seaSpans, seenOf, tipOf, type Box, type Look, type SeaLayer, type Cell, type Flag, type ICommit, type Island, type Rect,
} from '../islands';
import { t, tc } from '../i18n';
import { awake as awakeNow, calm as still, paintIsle, plainIsle, subscribeUi } from '../lib/uiMode';
import Badge from '../ui/Badge';
import { Boats, DROP, Lighthouse, MOOR, Reply, SEA_LOOP, SeaBack, SeaClouds, SeaDefs, Splashes, Trips, early, fog, gloss, lateBy, sand, shore, useSeaClock, useSeaMirror, type Early, type Splash } from './IslandSea';
import { PX, PlanetDefs, town } from './IslandPlanet';
import { TownWind, type Pin } from './TownWind';
import { TownLife } from './TownLife';
import { dots, SeaLife } from './SeaLife';
import { splitRemote } from '../push';
import { postTo } from '../life';
import { chase, filmPath, filmWait, frameOf } from '../film';
import { TILT, village, type Thing } from '../planet';
import type { Tree } from '../lib/trees';
import { SKIN, THEMES, townArt, type Theme } from '../themes';
import { Delta } from './ChangesSheet';

const S = 11; // 육각 칸 반지름
const DRAWER = 300;
// commit 마다 [더한 줄, 지운 줄] (칸의 진하기는 둘의 합, 칸 카드). commit 은 바뀌지 않아 저장소를 옮겨도 그대로 둠.
// ponytail: 앱을 끄면 사라져 다시 켜면 다시 읽음 (commit 수천 개면 처음 수십 초). 기다림이 문제되면 해시별로 저장
const SIZES = new Map<string, [number, number]>();
export const LAND = 'var(--land, color-mix(in srgb, var(--color-silver) 30%, var(--color-surface)))'; // 칸의 바탕색: worktree 테마가 있으면 그 땅 색 (지도 칸의 --land)
// 지도 좌표의 세로 배율: 카툰 바다면 TILT (마을 그림과 같은 각도로 누운 지도), 단순한 지도면 1. 지도가 그릴 때마다 look.sea 로 정함 (IslandMap).
// 칸 → 지도 좌표(xy, corner, rimOf, outline)만 누르고 나머지(섬 모양, 선, 이름표, 칸 찾기, 카메라)는 그 결과를 씀. 깃발, 등대, 글자 같은 그림은 누르지 않음
let TY = 1;
const xy = (c: Cell) => [S * Math.sqrt(3) * (c[0] + c[1] / 2), S * 1.5 * c[1] * TY];
const corner = (x: number, y: number, deg: number) => [x + S * Math.cos((deg * Math.PI) / 180), y + S * Math.sin((deg * Math.PI) / 180) * TY];
const num = (n: number) => n.toLocaleString();
// 확대 한계: 화면에 보이는 칸 간격(가로, px)이 가장 크게 CELL_MAX, 가장 작게 CELL_MIN (지도 전체가 그보다 작게 보여야 다 들어가면 지도 전체까지). 지도 칸 크기를 모를 때는 지도 전체의 8배
const CELL = S * Math.sqrt(3), CELL_MAX = 40, CELL_MIN = 16;
export const ZOOM_OUT = 3; // 가장 작게 보아도 지도 전체의 3배 너비까지 (물결을 까는 범위)
const MIN_W = S * 34, MIN_H = S * 26; // 지도 전체 범위의 가장 작은 크기 (칸 반지름의 34배, 26배)
// 섬 색: branch 이름에서만 고른 레인 색. 히스토리의 레인과 상관없어 checkout 해도 바뀌지 않음 (이웃 섬이 같은 색일 수 있음). 지도가 떠 있는 동안 branch 목록의 점도 이 색 (onTints)
export const colorOf = (isl: { name: string; local: boolean; seed?: string }) => laneVar(Math.abs(hashOf(seedOf(isl))) % 100);
const OWN = 200; // 읽는 범위가 찼을 때 따로 읽는 현재 branch 의 commit 수 (본섬에 없는 것 중 최근)
const ANIM = 400; // ponytail: 한 번에 움직이는 칸 수의 한도. 넘으면 움직임 없이 그림
// 본섬 기억 (원격 기본 branch 가 없는 저장소): ga.map.main 에 [저장소 경로(소문자), branch] 목록, 최근에 쓴 MAINS 개만. 저장소 경로 = 본 worktree 의 폴더 (IslandMap 의 seat).
// 앱을 다시 켜도, 다른 branch 를 checkout 한 채 켜도 본섬이 그대로
const MAINS = 50;
const mainsOf = (): [string, string][] => { try { const v = JSON.parse(lsGet('ga.map.main') ?? '[]'); return Array.isArray(v) ? (v.filter(Array.isArray) as [string, string][]) : []; } catch { return []; } };
const keptMain = (repo: string) => mainsOf().find(([p]) => p === repo.toLowerCase())?.[1] ?? null;
const keepMain = (repo: string, name: string) => {
  const k = repo.toLowerCase(), all = mainsOf();
  const last = all[all.length - 1];
  if (last?.[0] === k && last[1] === name) return;
  lsSet('ga.map.main', JSON.stringify([...all.filter(([p]) => p !== k), [k, name]].slice(-MAINS)));
};
// 섬 자리 기억: ga.map.seeds 에 [저장소 경로(소문자), [열쇠, q, r][]] 목록 (최근에 쓴 MAINS 개). 앱을 다시 켜도 섬들이 그 씨앗 칸에 (place 의 kept).
// 열쇠 = 이름 + 로컬 여부, 그리고 seedOf + '~' (섬의 뿌리 기억용): 원격에만 있던 branch 를 따라가는 로컬 branch 를 만들거나 로컬 branch 를 지워 원격 섬이 되면
// 모양과 색은 그대로, 자리는 제 해역으로 옮겨 감. 이름을 바꾼 섬(renamed)은 옛 섬의 seedOf 를 이어받아 모양, 색, 자리가 그대로:
// 그 seed 를 네 번째 값으로 기억 (다시 켜도 그대로). 다섯 번째 값 = 섬의 뿌리 commit (claim 의 kept: 함께 쓰는 기록이 지난번 섬에 그대로),
// 여섯 번째 값 = 끝 commit (지도를 처음 그릴 때 기억해 둔 섬들을 지난번 섬으로: 지도가 닫혀 있는 동안 이름을 바꾼 branch 도 알아봄)
// 저장소마다 세 번째 값 1 = 해역(seasOf)으로 놓는 배치로 기억한 것. 없는 옛 기억은 처음 그릴 때 해역에 들어가는 섬(원격 섬 전부, 작은 해역이 생기는 로컬 섬)만
// 기억된 자리를 쓰지 않고 한 번 새로 놓음 (흩어져 기억된 자리를 풂. 나머지 섬과 뿌리, seed, 끝 commit 기억은 그대로)
// ponytail: 다시 읽을 때마다 목록 전체를 읽고 씀 (섬 수백 개인 저장소 50개면 수 MB). 그만큼 커지면 저장소마다 열쇠를 나눔
type SeedRow = [string, number, number, (string | null)?, string?, string?];
type SeedList = [string, SeedRow[], 1?][];
const seedsAll = (): SeedList => { try { const v = JSON.parse(lsGet('ga.map.seeds') ?? '[]'); return Array.isArray(v) ? (v.filter(Array.isArray) as SeedList) : []; } catch { return []; } };
const seedRows = (repo: string) => {
  const got = seedsAll().find(([p]) => p === repo.toLowerCase())?.[1];
  return (Array.isArray(got) ? got : []).filter((e) => typeof e?.[1] === 'number' && typeof e[2] === 'number');
};
const seedsGrouped = (repo: string) => seedsAll().find(([p]) => p === repo.toLowerCase())?.[2] === 1;
// 기억해 둔 섬 (열쇠 = 이름 + 로컬 여부, 끝 commit 을 적은 줄만): 지도를 처음 그릴 때의 지난번 섬
const rowIslands = (rows: SeedRow[]): Island[] => rows.flatMap(([k, , , s, , tip]) => {
  const local = k.endsWith('true');
  return typeof tip === 'string' && (local || k.endsWith('false')) ? [{ name: k.slice(0, local ? -4 : -5), local, parent: -1, fork: 0, commits: [tip], seed: s ?? undefined }] : [];
});
const keepSeeds = (repo: string, islands: Island[], cells: Cell[][]) => {
  const k = repo.toLowerCase(), m = new Map<string, (number | string | null)[]>();
  for (const local of [false, true]) islands.forEach((x, i) => { if (x.local === local) m.set(seedOf(x) + '~', [...cells[i][0], null, x.commits[0]]).set(x.name + x.local, [...cells[i][0], x.seed ?? null, x.commits[0], tipOf(x)]); });
  lsSet('ga.map.seeds', JSON.stringify([...seedsAll().filter(([p]) => p !== k), [k, [...m].map(([key, v]) => [key, ...v]), 1]].slice(-MAINS)));
};
export type MapRef = { name: string; local: boolean; hash: string }; // 섬(branch. '' = 분리된 HEAD)과 그 위의 commit 칸
type Data = {
  commits: Map<string, ICommit>; islands: Island[]; flags: Flag[]; tags: { name: string; island: number; index: number }[]; cells: Cell[][]; owner: Map<string, number>;
  limited: boolean; // 읽는 범위(최근 MAX_LOG 개)가 차서 더 오래된 commit 은 읽지 않음
  own: string[]; // 읽는 범위 밖이지만 현재 branch 의 것이라 따로 읽은 commit
  where: Map<string, [number, number]>; // commit → [섬, 순번]
  out: Set<string> | null; // push 된 commit (원격이 없으면 null)
  near: Set<string>; // 로컬 branch 에서 닿는 commit (나머지 = 원격에만 있는 commit)
  far: boolean[]; // 섬 전체를 흐리게 그릴지: 원격 branch 의 섬이고 commit 이 모두 원격에만 있음 (pull 로 일부만 로컬에 들어왔으면 나머지 칸만 흐리게)
  same: Map<string, string[]>; // 같은 변경의 다른 commit
  fresh: Map<string, number>; // 방금 생겼거나 섬이 바뀐 commit → 움직임 순서
  intro: boolean; // 이 지도를 처음 그림 (지도가 통째로 떠오름)
  moved: Map<number, [number, number]>; // 지난번과 자리가 바뀐 섬 → 옛 자리 - 새 자리 (지도 좌표)
  fly: Map<string, [number, number]>; // 다른 섬에서 온 칸, 다시 쓴 commit 의 칸 → 옛 자리에서 오는 거리 (flights)
  kept: Set<string>; // 지금 지도에 있는 commit 과, 다시 써서 새 칸이 이어받은 옛 commit (가라앉는 섬에서 그리지 않음)
  novel: Set<string>; // 이번에 처음 생긴 commit (방금 push 된 것, 다시 써서 이어받은 것은 빼고): 그 merge 선이 그려짐
  gen: number; // 몇 번째로 읽은 자료인지 (자리가 바뀐 섬의 그림을 새로 만드는 key)
  // 지난번에 있다가 없어진 섬 (branch 를 지우거나 merge 로 본섬에 들어감): 옛 모습 그대로 옛 자리에서 가라앉음 (지도에 아직 있는 칸은 빼고).
  // bare = 섬은 남고 칸만 빠짐 (reset, amend): 빠진 칸만 가라앉음
  gone: { key: string; isl: Island; cells: Cell[]; out: Set<string> | null; bare: boolean; far: boolean }[];
  unpinned: { key: string; x: number; y: number; i: number }[]; // 지난번에 있다가 없어진 깃발: 그 commit 이 아직 있으면 그 칸(섬 i 와 같이 미끄러짐), 없으면 옛 자리에서 오므라듦
};
// 처음 열 때 섬 위의 표시(이름표, 다리, merge 선, 현재 테두리, HEAD)는 섬들이 떠오른 뒤에 스며듦 (fx-fade 를 늦춤. 다음에 다시 그릴 때 늦춤만 빠져 움직임이 다시 돌지 않음)
// 자리가 바뀐 섬 i 의 그림: key 에 gen 을 붙여 새로 만들고, 옛 자리에서 미끄러져 오게 (fx-glide). 이름표, 다리, 깃발은 따로 (fx-late, fx-path, fx-move)
const glideOf = (data: Data, i: number) => {
  const m = data.moved.get(i);
  return m ? { key: `:${data.gen}`, cls: 'fx-glide', vars: { ['--gx' as string]: `${m[0]}px`, ['--gy' as string]: `${m[1]}px` } } : { key: '', cls: '', vars: undefined };
};
type Pt = [number, number];
/** 끄는 섬 i 와 누른 자리: k = 누른 commit 칸의 순번 (이름표에서 시작하면 null), ox, oy = 누른 지도 좌표 */
type Grab = { i: number; k: number | null; ox: number; oy: number };
/** 앱이 지도를 움직임 (branch 지도의 click, hover): go = 그 branch 의 섬(섬이 없으면 그 칸)으로 옮겨 고름, 지도에 없으면 false. peek = 그 섬 둘레 띠(칸이면 고리), null 이면 지움. at, ring = commit 으로 (tag). pick = 지도에서 고른 commit, commit = 그 commit 의 부모 수와 붙은 이름 (지도에 없으면 null) */
export type MapCtl = { go: (name: string) => boolean; peek: (name: string | null) => void; at: (hash: string) => boolean; ring: (hash: string | null) => void; pick: () => string | null; commit: (hash: string) => { parents: number; refs: string[] } | null };
/** 섬을 다른 섬에 놓음: src 를 dst 로 merge, hash = 끌기를 시작한 commit 칸 (이름표에서 시작하면 null) */
export type BranchDrop = { src: string; local: boolean; dst: string; hash: string | null };
type Shape = ReturnType<typeof shapes>;

// 칸은 육각보다 작게(TILE) 그리고 ROUND 굵기의 같은 색 둥근 테두리를 두른 모양으로 모서리를 굴림. 남는 틈으로 바탕 땅이 보임
const TILE = 0.74, ROUND = S * 0.2;
export const LABEL = 12; // 섬 이름 글자 크기 (화면 px)
const SEA_NAME = [2.4, 1.5]; // 해역 이름 글자 크기 (칸 반지름의 배수: 큰 해역, 작은 해역. 지도 좌표라 지도와 함께 커지고 작아짐)
const SEA_BAND = [7.2, 3.4]; // 해역 띠의 선 굵기 (칸 반지름의 배수: 섬 윤곽에서 큰 해역은 칸 반지름의 3.6배, 작은 해역은 1.7배 바깥까지)
const HEX = [30, 90, 150, 210, 270, 330];
const hexPoints = (x: number, y: number, f = 1) => HEX.map((a) => {
  const [px, py] = corner(x, y, a);
  return `${(x + (px - x) * f).toFixed(1)},${(y + (py - y) * f).toFixed(1)}`;
}).join(' ');
// 굴린 칸: 둥근 테두리를 선으로 긋지 않고, 꼭짓점마다 반지름 ROUND/2 의 호를 넣은 모양을 채우기만 (같은 모양, 수천 칸의 선 그리기가 빠져 확대 때 덜 끊김)
// f = 지도 설정의 칸 크기 배율 (배율마다 꼭짓점 호를 한 번만 계산)
const RW = ROUND / 2, rims = new Map<string, number[][][]>();
const rimOf = (f: number) => {
  let rim = rims.get(f + ':' + TY);
  if (!rim) {
    const t = S * TILE * f;
    rim = HEX.map((a) => [a - 30, a + 30].map((b) => [t * Math.cos((a * Math.PI) / 180) + RW * Math.cos((b * Math.PI) / 180), (t * Math.sin((a * Math.PI) / 180) + RW * Math.sin((b * Math.PI) / 180)) * TY]));
    rims.set(f + ':' + TY, rim);
  }
  return rim;
};
const tilePath = (x: number, y: number, f: number) => rimOf(f).map(([[ax, ay], [bx, by]], k) => `${k ? 'L' : 'M'}${(x + ax).toFixed(1)} ${(y + ay).toFixed(1)}A${RW} ${RW} 0 0 1 ${(x + bx).toFixed(1)} ${(y + by).toFixed(1)}`).join('') + 'Z';
const line = (a: number[], b: number[]) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
// 다리, merge 선: 늘 같은 쪽(시계 방향)으로 길이의 bend 만큼 휜 곡선. 곧은 선이 다른 섬을 가로지르는 것보다 덜 겹치고 지도 길처럼 보임
const bend = (a: number[], b: number[]) => [(a[0] + b[0]) / 2 - (b[1] - a[1]) * 0.16, (a[1] + b[1]) / 2 + (b[0] - a[0]) * 0.16];
const quad = (q: number[]) => `M${q[0].toFixed(1)} ${q[1].toFixed(1)}Q${q[2].toFixed(1)} ${q[3].toFixed(1)} ${q[4].toFixed(1)} ${q[5].toFixed(1)}`;
const arc = (a: number[], b: number[]) => quad([...a, ...bend(a, b), ...b]);
// 배 몸통 반지름: 돛단배 SAIL, 화물선 SHIP (hullSpans 의 r, 구운 그림의 원점에서 뱃머리, 고물까지)
const SAIL = S, SHIP = S * 2;
// 다리는 칸 12개 반지름 안팎의 조각으로 나눠 그림: 긴 점선 하나는 그 사각 범위에 걸친 화면 조각마다 처음부터 끝까지 다시 점을 찍어 그리므로 (확대, 옮긴 뒤 다시 그릴 때 가장 큰 비용)
// ponytail: 조각 길이는 지도 좌표 고정. 아주 크게 확대하면 조각이 화면에서 길어지고, 아주 멀리서 보면 조각 수만큼 요소가 늚. 문제가 되면 확대 단계별 길이로
const BRIDGE = S * 12;
const short = (s: string) => (s.length > 24 ? s.slice(0, 23) + '…' : s);
// 글자 폭(화면 px): 앱 글꼴로 실제로 잰 값 (canvas measureText, 한 번 잰 것은 기억). canvas 를 못 쓰면 어림값 (라틴 0.6em, 한중일 1em)
const widths = new Map<string, number>();
let pen: CanvasRenderingContext2D | null | undefined;
export const textWidth = (s: string, size = LABEL, weight = 600) => {
  const k = `${document.documentElement.lang} ${weight} ${size} ${s}`; // 언어마다 글꼴이 다름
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
// 칸들을 육각형 하나씩 이은 path 하나 (끄는 섬 사본의 칸)
const hexPath = (cells: Cell[], f: number) => cells.map((c) => { const [x, y] = xy(c); return `M${hexPoints(x, y, f).replace(/ /g, 'L')}Z`; }).join('');
// 칸들의 바깥 윤곽(구멍 포함) path: 둘레 띠, 절벽, 바탕 땅, 테두리를 굵은 선으로 그릴 때 칸마다의 육각형 대신 씀 (둥근 이음의 굵은 선은 모양이 같고,
// 선이 칸 수가 아니라 둘레 길이만큼이라 확대, 옮기기 때 지도를 다시 칠하는 시간이 크게 줆). 칠하지 않는 선만 그리면 안쪽이 비므로 위에 땅이 덮일 때만
const outline = (cells: Cell[]) => ringsOf(cells).map((g) => 'M' + g.map(([X, Y]) => `${((X * S * Math.sqrt(3)) / 2).toFixed(1)} ${((Y * S * TY) / 2).toFixed(1)}`).join('L') + 'Z').join('');
// 섬 둘레 띠의 path: 절벽이 있는 섬(themed, IslandSea 의 sand)은 절벽 밑까지 감싸게 내린 윤곽을 하나 더
const belt = (d: string, themed: boolean) => (themed ? d + d.replace(/ (-?[\d.]+)(?=[LZ])/g, (_, y) => ' ' + (Number(y) + S * DROP).toFixed(1)) : d);
const LEGEND_HEX = '8,2.5 12.8,5.2 12.8,10.8 8,13.5 3.2,10.8 3.2,5.2';

// 섬 모양은 배치가 바뀔 때만 계산 (섬마다 칸 중심의 범위와 가운데, 둘레 띠용 육각 path, 다리, merge 선, 이름표가 피할 칸, 전체 범위)
// 해역(seasOf)마다 섬 번호와 이름 자리, 섬 이름표 글자(label: 그려진 해역 이름이 말해 주는 앞부분을 뗀 이름), 이름표가 피할 해역 이름 자리(names)
function shapes({ islands, cells, commits, where }: Data) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pts: { x: number; y: number; i: number }[] = [];
  const path = seasOf(islands);
  const owner = new Map<string, number>(); // 칸 → 섬 (섬 간격을 벌린 뒤의 최종 칸): merge 선의 바다 구간
  cells.forEach((cs, i) => cs.forEach((c) => owner.set(cellKey(c), i)));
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
    const a = parent && xy(parent[Math.min(isl.fork, parent.length - 1)]), b = xy(cells[i][0]);
    const bridge = a ? pieces(a, bend(a, b), b, BRIDGE) : [];
    const label = (isl.local ? isl.name : splitRemote(isl.name).branch).split('/').slice(path[i].length - 1).join('/');
    return { cx: sx / cells[i].length, l, top, r, bot, own, bridge, fork: a ?? null, hex: outline(cells[i]), label };
  });
  const by = new Map<string, { key: string; name: string; big: boolean; of: number[] }>();
  path.forEach((p, i) => p.forEach((s, d) => {
    if (!s) return;
    const key = p.slice(0, d + 1).join('/').toLowerCase(), r = by.get(key) ?? { key, name: s, big: !d, of: [] };
    r.of.push(i);
    by.set(key, r);
  }));
  // 해역 이름 자리 (laySeaNames): 해역 섬들 위 가운데, 아래 가운데, 위 왼쪽, 위 오른쪽, 아래 왼쪽, 아래 오른쪽 중 섬 칸과 다른 해역 이름에 안 겹치는 첫 자리. 큰 해역부터
  const all = [...by.values()].map((r) => {
    const top = Math.min(...r.of.map((i) => land[i].top)), bot = Math.max(...r.of.map((i) => land[i].bot)), cx = (Math.min(...r.of.map((i) => land[i].l)) + Math.max(...r.of.map((i) => land[i].r))) / 2;
    const fs = S * (r.big ? SEA_NAME[0] : SEA_NAME[1]), ls = fs * (r.big ? 0.33 : 0.2), w = r.name.length * (fs * 0.62 + ls), gap = S * (r.big ? 5.2 : 1.7);
    const at = [[cx, top - gap], [cx, bot + gap + fs * 0.75], [cx - w * 0.6, top - gap], [cx + w * 0.6, top - gap], [cx - w * 0.6, bot + gap + fs * 0.75], [cx + w * 0.6, bot + gap + fs * 0.75]];
    return { ...r, fs, ls, w, at, cands: at.map(([x, y]) => ({ x: x - w / 2, y: y - fs * 0.8, w, h: fs })) };
  });
  const order = all.map((_, j) => j).sort((a, b) => +all[b].big - +all[a].big);
  const pick = laySeaNames(order.map((j) => all[j].cands), pts, S), chosen = new Map(order.map((j, n) => [j, pick[n]]));
  const seas = all.map(({ at, cands, ...r }, j) => { const [cx, y] = at[chosen.get(j)!]; return { ...r, cx, y }; });
  const names = seas.flatMap((r) => Array.from({ length: Math.ceil(r.w / S) + 1 }, (_, k) => ({ x: r.cx - r.w / 2 + k * S, y: r.y - r.fs * 0.35, i: -1 })));
  const at = (h: string) => { const [i, k] = where.get(h)!; return { i, p: xy(cells[i][k]) }; };
  // merge 선: 굽은 선 q 와 그중 어느 섬의 칸에도 놓이지 않는 바다 구간(sea: [t0, t1, k0, k1][]).
  // 카툰 바다는 바다 구간만 그리고(wet) 배도 바다 구간에서만 보임. 단순한 지도는 선 전체(arc)를 칸 위에 그림 (어느 commit 에서 들어왔는지)
  // ponytail: 선마다 seaSpans (칸 반지름 67개 길이의 선 하나에 약 0.07ms), merge 선 수천 개면 카툰 바다일 때만 따로 계산
  const merges = mergeLinks(commits, where).map(([from, to]) => {
    const a = at(from), b = at(to), q = [...a.p, ...bend(a.p, b.p), ...b.p], sea = seaSpans(q, owner, S, S * TY);
    return { from, to, fi: a.i, ti: b.i, a: a.p, b: b.p, q, sea, wet: sea.map(([t0, t1]) => quad(qPart(q, t0, t1))).join('') };
  });
  // 배의 data-wet: 몸통(반지름 r)이 섬 칸에 걸치지 않는 구간(hullSpans)의 길이 비율 "k0 k1 ...". 움직임 시계가 이 구간 밖에서는 배를 감춤. 그런 구간이 없으면 '' (배를 띄우지 않음)
  const hulls = new Map<string, string>();
  const hullOf = (q: number[], r: number) => {
    const key = r + ':' + q.join();
    let h = hulls.get(key);
    if (h === undefined) hulls.set(key, (h = hullSpans(q, r, owner, S, S * TY).map((w) => `${w[2].toFixed(4)} ${w[3].toFixed(4)}`).join(' ')));
    return h;
  };
  const seaOf = (q: number[]) => hullOf(q, SHIP);
  // merge 화물선이 바다에 나오는 자리(출항 물결)와 닿아 머무는 자리(하역): [x, y, 뱃길 길이 비율]. hullOf(q, SHIP) 이 빈 선에는 부르지 않음
  const portOf = (m: { q: number[] }, last: boolean) => portAt(m.q, SHIP, last, owner, S, S * TY)!;
  // 전체 범위: 섬들 둘레에 pad. 작은 저장소도 칸이 화면 가득 커지지 않게 가로 MIN_W, 세로 MIN_H 보다 작으면 섬들을 가운데 두고 넓힘
  // 큰 해역이 있으면 그 띠와 이름까지 들어가게 pad 를 넓힘
  const pad = S * (seas.some((r) => r.big) ? 8 : 4), w = Math.max(x1 - x0 + pad * 2, MIN_W), h = Math.max(y1 - y0 + pad * 2, MIN_H);
  const box = (islands.length ? [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h] : [0, 0, 1, 1]) as Box;
  return { land, merges, pts, box, seas, names, hullOf, seaOf, portOf };
}

/** 섬 i 의 진하기: 끄는 중(dim)에 놓을 수 없는 섬과 찾는 것이 없는 섬(found 밖)은 흐리게, 원격 섬은 조금 흐리게 */
const fadeOf = (data: Data, i: number, dim: number | null, found: Set<number> | null) => {
  const isl = data.islands[i], off = dim !== null ? i === dim || !isl.local : !!found && !found.has(i);
  return off ? (data.far[i] ? 0.18 : 0.3) : data.far[i] ? 0.45 : 1;
};
/** 장면에 맞춰 늦게 솟는 칸(late)이 있는 섬의, 그 칸들이 솟기 전 둘레와 솟는 시각 (IslandSea 의 early) */
const earlyOf = (data: Data, i: number, late?: Map<string, number>): Early | undefined => {
  const at = data.islands[i].commits.map((h) => late?.get(h)), ms = Math.min(...at.map((x) => x ?? Infinity));
  return ms < Infinity ? { d: outline(data.cells[i].filter((_, k) => at[k] === undefined)), ms, gen: data.gen } : undefined;
};
/** 섬마다의 마을 (theme = 이 worktree 의 테마 그림으로). HEAD(head), 깃발, tag 의 칸은 비우고, 밭은 칸을 다 덮으므로 push 안 한 칸에는 두지 않음 (점선 칸이 보이게, push 하면 생김) */
const townsOf = ({ islands, commits, cells, flags, tags, out }: Data, head: string | null, theme: Theme): Thing[][] => {
  const skip = new Set([...flags, ...tags].map((f) => islands[f.island].commits[f.index]));
  if (head) skip.add(head);
  return islands.map((isl, i) => village(isl.commits, isl.commits.map((h) => commits.get(h)?.author ?? ''), cells[i], skip, !commits.has(commits.get(isl.commits[0])?.parent ?? isl.commits[0]))
    .filter((t) => !out || out.has(isl.commits[t.k]) || (t.art !== 'grain' && t.art !== 'dirt')).map((t) => ({ ...t, art: townArt(theme, t.art) })));
};
const NO_TOWNS: Thing[][] = [];

// 섬마다 바탕 땅과 칸. 자료, 색, 원격 작업이 바뀔 때만 다시 그림 (휠 확대 때마다 수천 칸을 다시 그리지 않게).
// 바탕 땅은 칸보다 넓게 깔아 섬 윤곽을 둥글게 하고, data-i 를 달아 칸 사이 틈을 누르면 가장 가까운 칸으로 침 (at).
// 칸은 그 commit 이 고친 줄이 많을수록 branch 색이 진함 (shade, 줄 수는 SIZES). push 안 한 commit 은 테두리만 (줄 수와 상관없이 잘 보이는 진하기)
// 끄는 중(dim = 끄는 섬)에는 놓을 수 없는 섬(끄는 섬 자신, 원격에만 있는 섬)이 흐려져 받을 수 있는 섬이 드러남.
// 끄지 않을 때 found(브랜치 지도에서 찾는 것이 있는 섬들)가 있으면 그 밖의 섬이 흐려짐
// 흐린 섬 아래에는 얕은 바다 색 땅을 깔아 그 아래의 고른 섬 띠, 이름표 띠가 비쳐 섬이 칙칙해지지 않게
// sea(카툰 바다)면 섬 땅은 외곽선과 모래 (IslandSea), 칸 위에 장식(towns = 섬마다의 마을)과 안개
const Tiles = memo(function Tiles({ data, busy, dim, found, tile, sea, late, towns, themed }: { sized: number; themed: boolean; sea: boolean; data: Data; busy: Props['busy']; dim: number | null; found: Set<number> | null; tile: number; late?: Map<string, number>; towns: Thing[][] }) {
  const under = sea ? 'var(--sea-shallow)' : 'var(--color-canvas)';
  return data.islands.map((isl, i) => {
    const g = glideOf(data, i), o = fadeOf(data, i, dim, found), d = o < 1 ? outline(data.cells[i]) : '', e = data.far[i] ? earlyOf(data, i, late) : undefined;
    return (
      <g key={isl.name + isl.local + g.key} style={{ ['--c' as string]: colorOf(isl), ...g.vars }}
        className={g.cls}>
        {d && (
          <g key={e?.gen} fill={under} stroke={under} strokeWidth={S * (sea ? 0.95 : 0.5)} strokeLinejoin="round" {...early(e)}>
            <path d={d} /><path d={d} transform={`translate(0 ${S * 0.3})`} />
          </g>
        )}
        <g opacity={o} className={['fx-op', !isl.local && (busy === 'fetch' || busy === 'pull') && 'fx-tide'].filter(Boolean).join(' ')}>
          {land(isl, i, data.cells[i], data.out, { fresh: data.fresh, busy, fly: data.fly, gen: data.gen, tile, near: data.far[i] ? undefined : data.near, themed, sea: sea && { fog: (h) => !data.near.has(h), shine: data.where.size <= ANIM, loop: data.islands.length <= SEA_LOOP && data.where.size <= ANIM, late, town: towns[i] } })}
        </g>
      </g>
    );
  });
});
// 섬 하나의 절벽, 바탕 땅, 칸 (Tiles, 가라앉는 섬). 절벽 = 바탕 땅을 조금 아래로 내린 어두운 그림자 (바다 위로 솟은 땅처럼). 칸의 진하기, 점선은 위의 설명대로.
// fly 에 있는 칸은 옛 자리에서 날아오고(fx-fly, 그 칸이 새로 생긴 것이면 순서대로 조금씩 늦게), 솟아오르지 않음.
// 가라앉는 섬에서는 hide(Data.kept: 다른 섬으로 갔거나 남은 칸, 새 칸이 이어받은 칸)를 그리지 않고, bare 면 절벽과 바탕 땅도 그리지 않음.
// 로컬에도 있는 commit 과 섞인 섬(지도 설정 join, 일부만 pull 한 원격 섬)은 원격에만 있는 칸(near 에 없음)만 원격 섬처럼 흐리게
// sea(카툰 바다): 외곽선과 모래 띠 위에 칸, push 안 한 칸은 모래 빛, 그 위에 마을(town), 원격에만 있는 칸에 안개.
// shine = 칸마다 빛 반사 (지도의 칸이 ANIM 을 넘으면 뺌), loop = 안개가 흔들림. 가라앉는 섬(hide)에는 장식, 안개 없음. late = 한 번짜리 장면에 맞춰 늦게 솟는 칸 (ms)
type SeaFx = { fog?: (hash: string) => boolean; shine: boolean; loop: boolean; late?: Map<string, number>; town?: Thing[] };
type LandFx = { fresh?: Map<string, number>; busy?: Props['busy']; fly?: Map<string, [number, number]>; gen?: number; hide?: Set<string>; bare?: boolean; tile?: number; near?: Set<string>; themed: boolean; sea: SeaFx | false };
function land(isl: Island, i: number, cells: Cell[], out: Set<string> | null, { fresh, busy, fly, gen, hide, bare, tile = 1, near, themed, sea }: LandFx) {
  const base = 'color-mix(in srgb, var(--c) 16%, var(--color-canvas))';
  const cliff = `color-mix(in srgb, ${base} 82%, #000)`, d = bare ? '' : outline(cells);
  const pts = sea && !hide ? cells.map(xy) : null;
  // 장면에 맞춰 늦게 솟는 칸은 그 둘레의 땅, 빛 반사, 마을도 그때 나타남
  const late = sea &&sea.late?.size && !hide ? isl.commits.flatMap((h, k) => { const ms = sea.late!.get(h); return ms === undefined ? [] : [{ k, ms }]; }) : [], lateK = new Set(late.map((x) => x.k)), lateMs = Math.min(...late.map((x) => x.ms));
  return (
    <>
      {d && sea && (late.length ? sand(outline(cells.filter((_, k) => !lateK.has(k))), i, themed, { d: outline(late.map((x) => cells[x.k])), ms: lateMs, gen }) : sand(d, i, themed))}
      {d && !sea && <path d={d} transform={`translate(0 ${S * 0.3})`} fill={cliff} stroke={cliff} strokeWidth={S * 0.5} strokeLinejoin="round" />}
      {d && !sea && <path d={d} data-i={i} fill={base} stroke={base} strokeWidth={S * 0.5} strokeLinejoin="round" />}
      {isl.commits.map((h, k) => {
        if (hide?.has(h)) return null;
        const [x, y] = xy(cells[k]), n = fresh?.get(h), f = sea && sea.late?.has(h) ? undefined : fly?.get(h), solid = !out || out.has(h);
        const z = SIZES.get(h), pct = shade(z && z[0] + z[1]);
        const col = `color-mix(in srgb, var(--c) calc(${pct}% * var(--dye, 1)), ${LAND})`;
        const cls = ['fx-tile', f ? 'fx-fly' : n !== undefined && 'fx-land', !solid && busy === 'push' && 'fx-tide'].filter(Boolean).join(' ');
        const style = f ? { ['--tx' as string]: `${f[0]}px`, ['--ty' as string]: `${f[1]}px`, animationDelay: n !== undefined ? `${Math.min(n * 20, 300)}ms` : undefined }
          : n !== undefined ? { animationDelay: `${(sea ? sea.late?.get(h) : undefined) ?? Math.min(n * 40, 1200)}ms` } : undefined;
        return solid ? (
          <path key={f ? `${h}:${gen}` : h} data-i={i} data-k={k} d={tilePath(x, y, tile)} fill={col} opacity={near && !near.has(h) ? 0.45 : undefined} className={cls} style={style} />
        ) : (
          <path key={f ? `${h}:${gen}` : h} data-i={i} data-k={k} d={`M${hexPoints(x, y, TILE * tile + 0.06).replace(/ /g, 'L')}Z`} strokeLinejoin="round"
            fill={sea ? '#fff7dc' : `color-mix(in srgb, ${col} 16%, transparent)`} stroke={`color-mix(in srgb, var(--c) ${Math.max(pct, 85)}%, ${LAND})`}
            strokeWidth={S * 0.16} strokeDasharray={`${S * 0.26} ${S * 0.2}`} className={cls} style={style} />
        );
      })}
      {sea && pts && sea.shine && <g>{isl.commits.map((h, k) => (!out || out.has(h) ? <g key={h} {...(lateK.has(k) && { className: 'fx-fade', style: lateBy(lateMs) })}>{gloss(pts[k][0], pts[k][1], tile, TY)}</g> : null))}</g>}
      {sea && pts && sea.town && town(sea.town.filter((x) => !lateK.has(x.k)), pts, tile, i)}
      {sea && pts && sea.town && late.length > 0 && <g key={`town${gen}`} className="fx-fade" style={lateBy(lateMs)}>{town(sea.town.filter((x) => lateK.has(x.k)), pts, tile, i)}</g>}
      {sea && pts && fog(isl.commits.flatMap((h, k) => (sea.fog?.(h) ? [{ h, at: pts[k] }] : [])), sea.loop, sea.late)}
    </>
  );
}

// 끄는 동안 포인터를 따라가는 섬의 반투명한 사본: 바탕 땅과 칸을 한 path 씩으로 (섬을 고를 때만 다시 만들고, 움직일 때는 바깥 transform 만 바뀜)
const Ghost = memo(function Ghost({ cells, color, tile }: { cells: Cell[]; color: string; tile: number }) {
  return (
    <g style={{ ['--c' as string]: color }} opacity={0.55}>
      <path d={outline(cells)} fill="color-mix(in srgb, var(--c) 30%, var(--color-canvas))" stroke="color-mix(in srgb, var(--c) 30%, var(--color-canvas))" strokeWidth={S * 0.5} strokeLinejoin="round" />
      <path d={hexPath(cells, TILE * tile)} fill="var(--c)" />
    </g>
  );
});

// 섬 이름표: 화면 px 크기로, 지금 보이는 범위(view) 안의 섬만. 자리 후보는 바닷가 둘레 12 방향, 마지막으로 자기 땅 위 (labelCands).
// 범위 밖으로 잘리거나 겹치거나 다른 섬을 덮는 자리는 건너뛰고, 맞는 자리가 없으면 그리지 않음 (현재 branch, 고른 섬, 큰 섬 순).
// 지난번 자리가 아직 맞으면 그 자리를 먼저 씀 (확대, 옮기기 중에 이름표가 이쪽저쪽으로 뛰지 않게).
// 현재 branch 의 이름 바로 뒤(GAP)에 "현재" 배지. 현재 branch 가 섬 없이 남의 칸에 있으면 spot(그 칸과 이름)에 같은 이름표를 따로 두고,
// HEAD 분리면 spot 에 "detached HEAD" 를 배지 모양으로만 (현재 배지 없음). 이름표의 너비는 그리는 모양 그대로 (잰 글자 폭 + 여백 + 배지)
// 이름표도 섬을 끄는 손잡이: data-i 와 data-label 을 달고 칸과 같은 지도 이벤트로 처리됨.
// 섬 없는 현재 branch 의 이름표(spot)는 data-i 가 SPOT: 누르면 그 칸을 고르고, 우클릭과 끌어다 놓기는 현재 branch 로 받음 (제 섬이 없어 끌 수는 없음)
const SPOT = -2;
const PAD = 3, GAP = 4, BADGE = LABEL * 0.8; // 이름표 양옆 여백, 이름과 배지 사이, 배지 글자 크기 (화면 px)
const pill = (s: string) => textWidth(s, BADGE, 500) + 10; // 배지 너비 (화면 px)
type Spot = { x: number; y: number; name: string; detached: boolean; on: number }; // on = 그 칸이 있는 섬
// found(브랜치 지도에서 찾는 것이 있는 섬들)가 있으면 맞는 섬의 이름표가 먼저 자리를 잡고, 안 맞는 섬의 이름표는 흐림.
// 자리가 바뀐 섬의 이름표는 섬이 미끄러져 온 뒤에 나타남 (fx-late)
// sea(카툰 바다)면 이름표는 크림색 알약 모양 (아니면 canvas 바탕의 이름). late = 섬의 칸이 모두 늦게 솟으면 그 늦춤: 이름표가 아니라 늘 있는 바깥 g 에 주어, 기다리는 동안 확대해 이름표가 새로 놓여도 처음부터 다시 기다리지 않음
function Labels({ data, shape, px, view, cur, sel, spot, onHover, found, was, sea, late }: {
  data: Data; shape: Shape; px: number; view: Box; cur: number; sel: number; spot: Spot | null; onHover: (i: number) => void; found: Set<number> | null; was: { current: Map<string, number> }; sea: boolean; late: (i: number) => ReturnType<typeof lateBy> | undefined;
}) {
  const { islands } = data;
  const [vx, vy, vw, vh] = view;
  const f = LABEL * px, h = f * 1.25, edge = S * 1.25 + 4 * px; // edge: 칸 중심에서 바탕 땅 끝을 지나 이름표까지
  const badge = t('현재');
  // 이름표 너비 (화면 px): 이름만 / 이름 + 배지 / 배지 모양 이름만
  const width = (name: string, kind: 'plain' | 'current' | 'detached') =>
    kind === 'detached' ? pill(name) + PAD * 2 : textWidth(short(name)) + PAD * 2 + (kind === 'current' ? GAP + pill(badge) : 0);
  const sx = spot?.x, sy = spot?.y, sn = spot?.name, sd = spot?.detached, so = spot?.on;
  // was: 섬(이름, spot 은 '') → 지난번에 고른 후보 번호 (layLabels 의 pref). 지도가 들고 있어 이름표를 껐다 켜도 같은 자리
  const keyOf = (i: number) => (i < islands.length ? islands[i].name + islands[i].local : '');
  const placed = useMemo(() => {
    const items: Parameters<typeof layLabels>[0] = islands.map((_, i) => {
      const { l, top, r, bot, own, label } = shape.land[i], w = width(label, i === cur ? 'current' : 'plain') * px;
      return { box: { x: l - S * 1.25, y: top - S * 1.25, w: r - l + S * 2.5, h: bot - top + S * 2.5 }, cands: labelCands(own, w, h, edge), pref: was.current.get(keyOf(i)) };
    });
    if (sx !== undefined && sy !== undefined && sn !== undefined) {
      const w = width(sn, sd ? 'detached' : 'current') * px;
      items.push({ box: { x: sx - S, y: sy - S, w: S * 2, h: S * 2 }, cands: labelCands([{ x: sx, y: sy }], w, h, S * 0.3 + 4 * px), pref: was.current.get(''), on: so });
    }
    const size = [...islands.map((x) => x.commits.length), 0];
    const got = layLabels(items, size, [islands.length, cur, sel, ...(found ?? [])], { x: vx, y: vy, w: vw, h: vh }, [...shape.pts, ...shape.names], S); // 해역 이름 자리도 피함
    for (const [i, r] of got) was.current.set(keyOf(i), items[i].cands.indexOf(r));
    return got;
  }, [islands, shape, px, cur, sel, sx, sy, sn, sd, so, vx, vy, vw, vh, edge, h, found]); // eslint-disable-line react-hooks/exhaustive-deps
  // 배지: canvas 위에 brand-subtle 을 겹쳐 지도 위에서도 BranchRail 의 배지와 같은 색. x0 = 왼쪽 끝 (지도 좌표)
  const tag = (x0: number, y: number, s: string, mark: string) => {
    const w = pill(s) * px;
    return (
      <g {...{ [mark]: '' }}>
        <rect x={x0} y={y + f * 0.1} width={w} height={f * 1.15} rx={f * 0.35} fill={sea ? '#ffd23f' : 'var(--color-canvas)'} />
        {!sea && <rect x={x0} y={y + f * 0.1} width={w} height={f * 1.15} rx={f * 0.35} fill="var(--color-brand-subtle)" />}
        <text x={x0 + w / 2} y={y + f * 0.95} textAnchor="middle" fontSize={BADGE * px} fill={sea ? '#27456b' : 'var(--color-brand-dark)'} className="font-medium">{s}</text>
      </g>
    );
  };
  const name = (x: number, y: number, s: string, anchor: 'start' | 'middle', attrs?: object) => (
    <text {...attrs} x={x} y={y + f} textAnchor={anchor} fill={sea ? '#27456b' : 'var(--color-ink)'} stroke={sea ? 'none' : 'var(--color-canvas)'} strokeWidth={3 * px} paintOrder="stroke" fontSize={f} className="font-semibold">{short(s)}</text>
  );
  const pillBg = (at: Rect, attrs?: object) => sea && (
    <rect {...attrs} x={at.x - 2 * px} y={at.y - 1 * px} width={at.w + 4 * px} height={at.h + 2 * px} rx={(at.h + 2 * px) / 2} fill="#fffdf4" stroke="#27456b" strokeWidth={1.5 * px} />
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
        const at = placed.get(i), wait = late(i), box = (kid?: ReactNode) => <g key={isl.name + isl.local} className={wait && 'fx-fade'} style={wait}>{kid}</g>;
        if (!at) return box();
        const hover = { onPointerEnter: () => onHover(i), onPointerLeave: () => onHover(-1), opacity: found && !found.has(i) ? 0.35 : undefined };
        const g = glideOf(data, i), key = isl.name + isl.local + g.key, cls = g.cls ? 'fx-late' : 'fx-fade';
        const label = shape.land[i].label;
        if (i === cur) return box(<g key={key} data-i={i} data-label="" data-current-label="" className={cls} {...hover}>{pillBg(at)}{current(at, label)}</g>);
        return box(<g key={key} className={cls} {...hover}>{pillBg(at, { 'data-i': i, 'data-label': '' })}{name(at.x + at.w / 2, at.y, label, 'middle', { 'data-i': i, 'data-label': '' })}</g>);
      })}
      {spot && sp && (
        <g data-i={SPOT} data-label="" data-current-label="" className="fx-fade">
          {!spot.detached && pillBg(sp)}
          {spot.detached ? tag(sp.x + PAD * px, sp.y, spot.name, 'data-detached-head') : current(sp, spot.name)}
        </g>
      )}
    </>
  );
}

// 지도 아래 왼쪽 범례: 지도에 실제로 있는 표시만. 칸 위에서도 읽히게 바탕을 깖
// sea(카툰 바다)면 같은 항목을 그 모양으로 (모래 칸, 안개 낀 칸, 점선 뱃길, 돛단배)
function Legend({ data, shape, forks, merges, same, sea }: { data: Data; shape: Shape; forks: boolean; merges: boolean; same: boolean; sea: boolean }) {
  const items: [ReactNode, string][] = [];
  if (data.out && data.out.size < data.where.size) items.push([<polygon points={LEGEND_HEX} fill={sea ? '#fff7dc' : 'none'} stroke="var(--color-gray)" strokeWidth="1.4" strokeDasharray="2.4 1.8" />, t('push 안 한 commit')]);
  const far = useMemo(() => data.islands.some((x) => x.commits.some((h) => !data.near.has(h))), [data]);
  if (far) items.push([<>
    <polygon points={LEGEND_HEX} fill="var(--color-gray)" stroke="var(--color-gray)" strokeWidth="1.6" strokeLinejoin="round" opacity="0.45" />
    {sea && <g fill="#fff" stroke="var(--color-gray)" strokeWidth="0.6"><circle cx="6" cy="8.5" r="3" /><circle cx="10" cy="7.5" r="3.4" /></g>}
  </>, t('원격에만 있는 commit')]);
  if (forks && shape.land.some((l) => l.bridge.length)) items.push([sea ? <><rect y="3.5" width="16" height="9" rx="4.5" fill="var(--sea2)" /><path d="M2.6 8H14" stroke="var(--sea-foam)" strokeWidth="2.2" strokeDasharray="1 3.4" strokeLinecap="round" /></> : <path d="M1 8H15" stroke="var(--color-silver)" strokeWidth="2.2" strokeDasharray="1 3.4" strokeLinecap="round" />, t('갈라진 곳')]); // 바다 조각 위에: 점선이 흰빛이라 밝은 화면의 범례 바탕에서는 안 보임
  if (merges && shape.merges.length) items.push([sea ? <use href="#sea-boat" transform="translate(8.7 12.5) scale(0.085)" style={{ color: 'var(--color-brand)' }} /> : <path d="M1 8H15" stroke="var(--color-ink)" strokeWidth="1.6" strokeLinecap="round" />, t('merge')]);
  if (same) items.push([<path d="M1 8H15" stroke="var(--color-warn)" strokeWidth="1.6" strokeDasharray="3 2.4" />, t('같은 변경')]);
  if (!items.length) return null;
  return (
    <div className="@container pointer-events-none absolute inset-x-0 bottom-0"><div className="ga-pill flex w-fit flex-wrap gap-x-3.5 gap-y-0.5 px-3 py-1.25 text-[11.5px] leading-4 text-ink @max-[15rem]:hidden [@media(max-height:260px)]:hidden">
      {items.map(([icon, label]) => (
        <span key={label} className="flex items-center gap-1 whitespace-nowrap">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">{icon}</svg>{label}
        </span>
      ))}
    </div></div>
  );
}

// 칸 hover 카드와 기록 줄 hover 고리: 지도 전체를 다시 그리지 않게 자기 상태만 바뀜. 지도는 api.current 로 알려 줌
type Api<T> = { current: ((v: T) => void) | null };
function useApi<T>(api: Api<T>, init: T) {
  const [v, set] = useState<T>(init);
  useEffect(() => { api.current = set; return () => { api.current = null; }; }, [api]);
  return v;
}
/** 가리킨 칸: 섬 i 의 k 번째, x, y = 지도 칸(상자) 안의 자리 */
type Hover = { i: number; k: number; x: number; y: number } | null;
// 칸 카드: branch(섬 색 점), 그 칸을 가리키는 다른 branch, 제목, hash, 날짜, 작성자, 더한 줄과 지운 줄(읽은 뒤에만, 변경 목록의 Delta), push 안 됨 또는 원격에만 있음.
// 자리는 그리기 전에 카드의 실제 크기로 정함: 포인터 오른쪽 아래, 모자라면 반대쪽, 거기도 모자라면 지도 칸 안으로 밀어 넣음
function Card({ data, api }: { data: Data; api: Api<Hover> }) {
  const h = useApi<Hover>(api, null);
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const c = el.current, b = c?.offsetParent;
    if (!c || !b || !h) return;
    const side = (p: number, size: number, max: number, after: number, before: number) => Math.max(0, Math.min(p + after + size <= max ? p + after : p - before - size, max - size));
    c.style.left = `${side(h.x, c.offsetWidth, b.clientWidth, 14, 14)}px`;
    c.style.top = `${side(h.y, c.offsetHeight, b.clientHeight, 18, 10)}px`;
  });
  const isl = h && data.islands[h.i], hash = isl?.commits[h!.k], c = hash ? data.commits.get(hash) : undefined;
  if (!h || !isl || !hash || !c) return null;
  const name = cellRef(data.islands, data.flags, data.near, h.i, h.k).name, marks = data.flags.filter((f) => f.island === h.i && f.index === h.k && f.name !== name).map((f) => f.name);
  const tagged = data.tags.filter((x) => x.island === h.i && x.index === h.k).map((x) => x.name);
  const state = !data.near.has(hash) ? t('원격에만 있는 commit') : data.out && !data.out.has(hash) ? t('push 안 한 commit') : null;
  const lines = SIZES.get(hash);
  return (
    <div ref={el} data-card=""
      className="fx-fade pointer-events-none absolute z-10 w-max max-w-72 rounded-card border border-line bg-surface px-3 py-2 shadow-subtle">
      <div className="flex min-w-0 items-center gap-1.5 text-small font-semibold text-ink">
        <i style={{ background: colorOf(isl) }} className="size-2 flex-none rounded-full" />
        <span className="truncate">{name}</span>
      </div>
      {marks.length > 0 && <div className="truncate font-mono text-micro text-tag">{marks.join(', ')}</div>}
      {tagged.length > 0 && <div className="truncate font-mono text-micro text-tag">{tagged.map((n) => `tag ${n}`).join(', ')}</div>}
      <div className="mt-1 line-clamp-2 text-caption break-words text-ink">{c.subject}</div>
      <div className="mt-1 flex gap-2 font-mono text-micro text-silver">
        <span>{hash.slice(0, 7)}</span><span>{fmtDate(c.at)}</span><span className="truncate">{c.author}</span>
      </div>
      {lines && (lines[0] || lines[1]) ? <Delta add={lines[0]} del={lines[1]} className="mt-1 block" /> : null}
      {state && <div className="mt-1 text-micro font-medium text-gray">{state}</div>}
    </div>
  );
}
// 왼쪽 기록 줄에서 가리킨 commit 의 칸 둘레 고리
function Ring({ data, api, f, width }: { data: Data; api: Api<string | null>; f: number; width: number }) {
  const h = useApi<string | null>(api, null);
  const w = h ? data.where.get(h) : undefined;
  if (!w) return null;
  const [x, y] = xy(data.cells[w[0]][w[1]]);
  return <polygon key={h} className="fx-fade" points={hexPoints(x, y, f)} fill="none" stroke="var(--on-sky)" strokeWidth={width} strokeLinejoin="round" pointerEvents="none" />;
}

// 이름표를 가리키면 그 섬의 둘레 띠 (이름표가 어느 섬 것인지)
function Outline({ shape, api, width, themed }: { shape: Shape; api: Api<number>; width: number; themed: boolean }) {
  const i = useApi(api, -1), l = shape.land[i];
  if (!l) return null;
  return <path key={i} className="fx-fade" d={belt(l.hex, themed)} fill="none" stroke="var(--on-sky)" strokeOpacity={0.4} strokeWidth={width} strokeLinejoin="round" pointerEvents="none" />;
}
// 섬 둘레의 얕은 바다: 바탕 땅보다 넓게 깐 옅은 띠 (지도처럼 보이게). 배치가 바뀔 때만 다시 그림
// sea(카툰 바다)면 그림자, 얕은 바다, 물거품(foam 이면, 섬 가운데와 반지름을 줌) (IslandSea 의 shore)
const Shallows = memo(function Shallows({ shape, data, sea, foam, loop, late }: { shape: Shape; data: Data; sea: boolean; foam: boolean; loop: boolean; late?: Map<string, number> }) {
  return (
    <g fill="none" stroke="color-mix(in srgb, var(--color-tag) 7%, var(--color-canvas))" strokeWidth={S * 2.6} strokeLinejoin="round" pointerEvents="none">
      {shape.land.map((l, i) => {
        const g = glideOf(data, i), cls = g.cls, style = g.vars;
        if (sea) {
          const ps = data.cells[i].map(xy), cx = ps.reduce((a, p) => a + p[0], 0) / ps.length, cy = ps.reduce((a, p) => a + p[1], 0) / ps.length;
          const c = [cx, cy, S + Math.max(...ps.map((p) => Math.hypot(p[0] - cx, p[1] - cy)))];
          return <g key={i + g.key} className={cls} style={style}>{shore(l.hex, i, foam, loop, c, earlyOf(data, i, late))}</g>;
        }
        return <path key={i + g.key} d={l.hex} className={cls} style={style} />;
      })}
    </g>
  );
});
// 해역: 그 해역 섬들의 윤곽을 아주 굵은 둥근 선과 칠로 그려 한 덩어리로 (한 g 의 opacity 라 겹쳐도 이음매가 없음), 카툰 바다면 바깥에 옅은 테 한 겹.
// 큰 해역(원격마다)은 넓고 짙게, 작은 해역은 좁고 밝게. 섬이 미끄러지면 띠도 섬마다 같이 (얕은 바다 띠처럼). 배치가 바뀔 때만 다시 그림.
// names 면 이름만 (지도 svg 에서 얕은 바다 띠 위, 칸 아래에 그려 띠에 묻히지 않게): 큰 해역은 띠 위쪽 바깥에 대문자로 벌려 쓴 기울인 글자, 작은 해역은 띠 위쪽 안에 작게. 지도 좌표 크기
// late 의 칸이 솟을 때까지 띠는 옛 둘레로, 이름은 옛 자리(was = 지난 회차의 해역)에 두었다가 그때 옮김. 새로 생긴 해역은 그때 나타남
const Seas = memo(function Seas({ shape, data, sea, names, late, was }: { shape: Shape; data: Data; sea: boolean; names?: boolean; late?: Map<string, number>; was?: Shape['seas'] }) {
  if (!shape.seas.length) return null;
  const held = (r: Shape['seas'][number]) => ({ ms: Math.min(...r.of.map((i) => earlyOf(data, i, late)?.ms ?? Infinity)), old: was?.find((x) => x.key === r.key) });
  const ink = (k: number) => `color-mix(in srgb, var(--color-ink) ${k}%, var(--color-canvas))`;
  if (names) return (
    <g pointerEvents="none" fontFamily="Georgia, 'Times New Roman', serif" fontStyle="italic" textAnchor="middle" fill={sea ? 'var(--sea-name)' : ink(45)} className="fx-fade">
      {shape.seas.map((r) => {
        // 다른 해역에 밀려 옮기는 이름도 그 칸들이 솟을 때 (자리가 그대로면 두고)
        const { ms: own, old } = held(r), ms = !old ? own : old.cx !== r.cx || old.y !== r.y ? Math.min(...(late?.values() ?? []), Infinity) : Infinity, fx = ms < Infinity && { className: old ? 'fx-glide' : 'fx-fade', style: { ...lateBy(ms), ...(old && { ['--gx' as string]: `${old.cx - r.cx}px`, ['--gy' as string]: `${old.y - r.y}px` }) } };
        return <text key={r.key + (fx ? data.gen : '')} x={r.cx} y={r.y} fontSize={r.fs} letterSpacing={r.ls} opacity={r.big ? 0.75 : 0.85} {...fx}>{r.big ? r.name.toUpperCase() : r.name}</text>;
      })}
    </g>
  );
  const band = (big: boolean, rim: boolean, color: string, opacity: number) => (
    <g fill={color} stroke={color} opacity={opacity} strokeWidth={S * (SEA_BAND[big ? 0 : 1] + (rim ? 0.5 : 0))} strokeLinejoin="round">
      {shape.seas.filter((r) => r.big === big).flatMap((r) => {
        const { ms, old } = held(r);
        return r.of.map((i) => {
          const g = glideOf(data, i), e = ms < Infinity && !old ? { d: '', ms, gen: data.gen } : earlyOf(data, i, late);
          return <g key={r.key + ':' + i + g.key} className={g.cls} style={g.vars}><g key={e?.gen} {...early(e)}><path d={shape.land[i].hex} /></g></g>;
        });
      })}
    </g>
  );
  return (
    <g pointerEvents="none">
      {sea && band(true, true, 'var(--sea-foam)', 0.3)}
      {band(true, false, sea ? 'var(--sea-deep)' : ink(6), sea ? 0.16 : 1)}
      {sea && band(false, true, 'var(--sea-foam)', 0.35)}
      {band(false, false, sea ? 'var(--sea-cove)' : ink(3), sea ? 0.45 : 1)}
    </g>
  );
});

// 왼쪽 기록 줄의 commit 목록 (새것이 위): 섬, 고른 commit 이 바뀔 때만 다시 그림 (지도가 미끄러지는 프레임마다 수천 줄을 다시 맞추지 않게)
// 줄 우클릭은 그 commit 의 메뉴 (지도의 칸 우클릭, 히스토리의 줄 우클릭과 같음). 방금 생긴 commit 의 줄은 스며듦. 점은 작성자 색
// 선은 히스토리처럼 레인으로 (graph.ts 의 layout, 섬의 commit 은 부모가 늘 앞이라 그대로 넣음): 섬 안에서 갈라지고 합친 줄(지워진 branch 에서 merge 로 들어온 commit)은 옆 레인, 본 줄은 섬 색.
// 섬 밖으로 이어지는 선은 그 섬 색의 짧은 끝 (레인을 차지하면 목록 끝까지 남음. 옆으로 가는 끝은 줄 경계에 닿지 않게: 이웃 줄의 끝과 이어져 없는 레인처럼 보이지 않게): 갈라져 나온 곳은 아래로, merge 로 들어온 다른 섬은 오른쪽 아래로, 여기서 갈라져 나간 섬은 오른쪽 위로.
// 줄마다 제 몫만 그림 (ROW 의 content-visibility 가 줄 밖을 자름): 위 절반은 앞 줄에서 오는 선, 아래 절반은 다음 줄로 가는 선
const X0 = 18, LW = 12, JOIN = 16, RH = 44; // 본 줄의 x, 레인 간격, 점 가운데의 높이, 줄 높이 (text-caption 한 줄 + text-micro 한 줄 + 위아래 5px)
const Rows = memo(function Rows({ data, i, pick, onPick, onMenu, ring, color }: {
  data: Data; i: number; pick: string | null; onPick: (h: string) => void; onMenu: (e: MouseEvent, h: string, f?: Flag) => void; ring: Api<string | null>; color: (c: ICommit) => string;
}) {
  const isl = data.islands[i];
  const g = useMemo(() => {
    const mine = new Set(isl.commits), list = [...isl.commits].reverse().map((h) => data.commits.get(h)!);
    const { rows, maxLanes } = layout(list.map((c) => ({ hash: c.hash, parents: [c.parent, ...c.merged].filter((p): p is string => !!p && mine.has(p)), refs: [], subject: c.subject, author: c.author, time: c.at })));
    const tint = (h: string) => { const w = data.where.get(h); return w ? colorOf(data.islands[w[0]]) : 'var(--color-silver)'; }, kids = new Map<number, string[]>();
    data.islands.forEach((x) => { if (x.parent === i) kids.set(x.fork, [...(kids.get(x.fork) ?? []), colorOf(x)]); });
    const ends = list.map((c, n) => ({ down: c.parent && !mine.has(c.parent) ? tint(c.parent) : null, ins: c.merged.filter((p) => !mine.has(p)).map(tint), outs: kids.get(list.length - 1 - n) ?? [] }));
    const cols = maxLanes + (ends.some((e) => e.ins.length || e.outs.length) ? 1 : 0);
    return { rows, ends, side: maxLanes, cols, lw: Math.min(LW, 96 / cols), main: colorOf(isl) };
  }, [data, i, isl]);
  const x = (lane: number) => X0 + lane * g.lw, tone = (e: Edge) => (e.fromLane === 0 && e.toLane === 0 ? g.main : laneVar(e.color));
  const bend = (a: number, b: number, y0: number, y1: number) => `M${x(a)} ${y0}C${x(a)} ${(y0 + y1) / 2} ${x(b)} ${(y0 + y1) / 2} ${x(b)} ${y1}`;
  return g.rows.map((r, n) => {
    const h = r.commit.hash, c = data.commits.get(h)!, k = isl.commits.length - 1 - n, marks = data.flags.filter((f) => f.island === i && f.index === k), end = g.ends[n];
    return (
      <div key={h} data-h={h} role="button" tabIndex={0} onClick={() => onPick(h)} onKeyDown={(e) => { if (e.key === 'Enter') onPick(h); }} onContextMenu={(e) => onMenu(e, h)} style={{ ...ROW, paddingLeft: x(g.cols - 1) + 16 }}
        onMouseEnter={() => ring.current?.(h)} onMouseLeave={() => ring.current?.(null)}
        className={`relative cursor-pointer rounded-btn py-1.25 pr-2 transition-colors ${pick === h ? 'bg-warn-subtle' : 'hover:bg-fill'} ${data.novel.has(h) ? 'fx-fade' : ''}`}>
        <svg aria-hidden className="pointer-events-none absolute inset-y-0 left-0 h-full" width={x(g.cols)}>
          <g fill="none" strokeWidth={2} strokeLinecap="round">
            {g.rows[n - 1]?.edges.map((e, j) => <path key={`u${j}`} d={`M${x(e.toLane)} -1V${JOIN}`} stroke={tone(e)} />)}
            {r.edges.map((e, j) => <path key={j} d={e.fromLane === e.toLane ? `M${x(e.fromLane)} ${JOIN}V${RH + 1}` : bend(e.fromLane, e.toLane, JOIN, RH + 1)} stroke={tone(e)} />)}
            {end.down && <path d={`M${x(r.lane)} ${JOIN}V${RH + 1}`} stroke={end.down} />}
            {end.ins.map((col, j) => <path key={`i${j}`} d={bend(r.lane, g.side, JOIN, JOIN + 14)} stroke={col} />)}
            {end.outs.map((col, j) => <path key={`o${j}`} d={bend(r.lane, g.side, JOIN, JOIN - 12)} stroke={col} />)}
          </g>
          <circle cx={x(r.lane)} cy={JOIN} r={5} fill={color(c)} stroke="var(--color-surface)" strokeWidth={2} />
        </svg>
        <div title={c.subject} className="truncate text-caption text-ink">{c.subject}</div>
        <div className="flex gap-2 font-mono text-micro whitespace-nowrap text-silver">
          <span>{h.slice(0, 7)}</span><span className="min-w-0 truncate">{fmtDate(c.at)}</span>
          {marks.map((f) => <span key={f.name} onContextMenu={(e) => { e.stopPropagation(); onMenu(e, h, f); }} title={f.name} className="min-w-0 truncate text-tag">{f.name}</span>)}
        </div>
      </div>
    );
  });
});

// commit 메시지 전체 (DetailPanel 과 같은 git 명령과 나누기: 첫 줄이 제목, 나머지가 본문). 길면 파일 목록 자리를 남기고 안에서 스크롤. 부모가 key={hash} 로 부름
function Message({ git, hash, subject }: { git: Git; hash: string; subject: string }) {
  const [msg, setMsg] = useState(subject);
  useEffect(() => {
    let live = true;
    git(['show', '-s', '--format=%B', hash]).then((b) => { if (live && b !== null) setMsg(b.replace(/\s+$/, '') || subject); });
    return () => { live = false; };
  }, [git, hash, subject]);
  const title = msg.split('\n', 1)[0], body = msg.slice(title.length).trim();
  return (
    <div className="max-h-[max(min(13.75rem,30vh),45vh-7rem)] flex-none overflow-y-auto border-b border-line px-3.5 py-2.5 text-caption break-words whitespace-pre-wrap text-ink select-text">
      <div className="font-semibold">{title}</div>
      {body && <div className="mt-1.5">{body}</div>}
    </div>
  );
}

// commit 이 바꾼 파일 목록(노멀 화면의 상세와 같은 git 명령). 파일을 누르면 코드 변경 창이 뜸. 부모가 key={hash} 로 부르므로 commit 이 바뀌면 새로 시작
function Files({ repo, git, hash, onMenu }: { repo: string; git: Git; hash: string; onMenu: (e: MouseEvent, file: string, from?: string) => void }) {
  const { files, cur, open, diff, preview } = useFileDiff(repo, git, ofCommit(hash));
  const [box, setBox] = useState<CSSProperties | null>(null); // 코드 변경 패널이 덮을 자리: 지도 영역 중 이 패널 왼쪽 (좁은 창이면 이 패널까지)
  const root = useRef<HTMLDivElement>(null);
  const fit = () => {
    const m = root.current?.closest('main')?.getBoundingClientRect(), a = root.current?.closest('aside')?.getBoundingClientRect();
    if (!m || !a) return;
    // 이 패널과 같은 높이로, 왼쪽에 간격(12px)을 두고 나란히. 그 자리가 코드를 읽기에 좁으면(420px 아래) 이 패널도 덮음 (닫으면 돌아옴).
    // branch 패널과는 겹치지 않게 나란히(--beside), 그 자리가 모자라면 통째로 덮음(--whole). isle.css 가 고름
    const end = a.left - 12 - m.left < 420 ? a.right : a.left - 12;
    const l = root.current?.closest('main')?.querySelector('aside'), whole = end - m.left, beside = whole - (l && l !== root.current?.closest('aside') && l.parentElement!.offsetWidth ? l.parentElement!.offsetWidth + 12 : 0);
    setBox({ top: a.top, bottom: innerHeight - a.bottom, left: m.left, right: innerWidth - end, ['--whole' as string]: `${whole}px`, ['--beside' as string]: `${beside}px` });
  };
  const close = () => void open(null);
  // 열린 동안 이 패널의 너비를 끌어 바꾸거나 창 크기가 바뀌면 코드 변경 패널도 따라 붙음
  useEffect(() => {
    const a = cur && root.current?.closest('aside');
    if (!a) return;
    const ro = new ResizeObserver(fit);
    ro.observe(a);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps
  useEsc(close, !!cur); // 변경 내용 패널 먼저 닫음
  if (!files) return null;
  return (
    <div ref={root} className="px-2 py-2.5">
      <div className="px-1.5 pb-1 text-small font-semibold text-gray">{t('변경 파일 {n}개', { n: files.length })}</div>
      <LongList items={files} row={(f) => (
        <button key={f.file} type="button" onClick={() => { fit(); void open(cur?.file === f.file ? null : f); }} onContextMenu={(e) => { e.preventDefault(); onMenu(e, f.file, f.from); }} className={`flex w-full items-center gap-2 rounded-chip px-1.5 py-1 text-left transition-colors hover:bg-fill ${cur?.file === f.file ? 'bg-fill' : ''}`}>
          <FileName r={f} />
        </button>
      )} />
      {cur && box && (
        // data-diff-side: 떠 있는 동안 지도의 화살표 이동을 멈춤. 패널 밖의 지도 자리를 누르면 닫힘
        <div data-diff-side data-beside="" style={box} className="fixed z-20 flex justify-end" onMouseDown={(e) => { if (e.button === 0 && e.target === e.currentTarget) close(); }}>
          <DiffPanel file={cur.file} staged={false} data={diff} preview={preview} tag={{ text: hash.slice(0, 7), variant: 'neutral' }} onClose={close} />
        </div>
      )}
    </div>
  );
}

// 밀려 나오는 패널: 지도 쪽 가장자리를 끌어 너비 조절 (useDragWidth). 열려 있을 때만 손잡이가 있고, 바깥이 손잡이의 걸친 3px 까지는 자르지 않음 (overflow-clip-margin).
// 끄는 동안은 너비 전환을 꺼 손을 바로 따라옴
// max: 좁은 창에서 두 패널이 창 밖으로 밀리지 않게 하는 한도 (저장한 너비는 그대로)
function Drawer({ open, side, max, children }: { open: boolean; side: 'left' | 'right'; max: number; children: ReactNode }) {
  const { width: want, handle, dragging } = useDragWidth(`ga.map.drawer.${side}`, DRAWER, 220, () => Math.round(window.innerWidth * 0.4), side === 'left' ? 'right' : 'left'), width = Math.min(want, max);
  return (
    <div style={{ width: open ? width : 0, overflowClipMargin: open ? 5 : undefined }} className={`relative z-4 flex-none overflow-clip ${open ? (side === 'left' ? 'mr-3' : 'ml-3') : ''} ${dragging ? '' : 'transition-[width] duration-200'}`}>
      <aside style={{ width }} className={`absolute inset-y-0 flex select-none ${side === 'left' ? 'right-0' : 'left-0'}`}><div className="ga-plate flex min-w-0 flex-1 flex-col overflow-hidden bg-surface">{children}</div>{open && handle}</aside>
    </div>
  );
}

const Head = ({ kind, title, mono, onClose }: { kind: string; title: string; mono?: boolean; onClose: () => void }) => (
  <div className="relative flex-none border-b border-line py-2.5 pr-10 pl-3.5">
    <div className="text-micro text-silver">{kind}</div>
    <div className={`text-body font-semibold break-all text-ink ${mono ? 'font-mono' : ''}`}>{title}</div>
    <button type="button" data-btn="" data-x="" aria-label={t('닫기')} onClick={onClose} className="absolute top-2 right-2">✕</button>
  </div>
);
// 지도 설정 (지도 오른쪽 위 단추로 여닫는 판, 앱 전체에 한 벌로 기억. 값은 islands 의 Look)
export const lookOf = () => lookFrom(lsGet('ga.map.look'));
// 값 슬라이더: 끄는 동안 실시간으로 지도에 적용. 한 칸이 0.05 라 값이 바뀔 때만 다시 그림 (섬 간격은 git 을 다시 읽지 않고 자리만 다시 셈)
function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block px-3 py-1.5">
      <span className="text-caption text-ink">{label}</span>
      <span className="mt-1 flex items-center gap-2">
        <span className="w-8 flex-none font-mono text-micro text-gray">{value.toFixed(2)}</span>
        <input type="range" min={min} max={max} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))}
          className="h-4 min-w-0 flex-1 cursor-pointer accent-brand" />
      </span>
    </label>
  );
}
const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <details open className="group border-t border-line first:border-t-0">
    <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-small font-semibold text-gray select-none hover:text-ink [&::-webkit-details-marker]:hidden">
      <ChevronIcon size={10} className="transition-transform group-open:rotate-90" />{title}
    </summary>
    <div className="pb-1.5">{children}</div>
  </details>
);
// 카툰 바다의 층 이름 (지도 설정의 층별 스위치)
const layerName: Record<SeaLayer, () => string> = {
  waves: () => t('잔물결'), foam: () => t('물거품'), clouds: () => t('구름'), decor: () => t('섬 장식'), beam: () => t('등대 불빛'),
  tags: () => t('tag 깃발'), boats: () => t('돛단배'), trips: () => t('비행기와 화물선'), splash: () => t('칸 움직임 효과'), film: () => t('따라가는 카메라'),
};
// low = commit 패널이 열려 있음: 판을 그 닫기 단추 아래로 내림. 판은 바깥을 누르거나 Esc 로도 닫힘
function Tune({ look, set, low }: { look: Look; set: (v: Partial<Look>) => void; low: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useAway(root, () => setOpen(false), open);
  useEsc(() => setOpen(false), open);
  // 몇 개 중 하나 고르기 (카툰 바다의 하늘, 움직임 FPS)
  const pick = <T extends string | number>(label: string, all: readonly T[], v: T, on: (x: T) => void, name: (x: T) => string) => (
    <div role="radiogroup" aria-label={label} className="mx-3 my-1.5 flex overflow-hidden rounded-btn border border-line">
      {all.map((s) => (
        <button key={s} type="button" role="radio" aria-checked={v === s} onClick={() => on(s)}
          className={`flex-1 py-1 text-caption transition-colors ${v === s ? 'bg-brand text-white' : 'text-ink hover:bg-fill'}`}>{name(s)}</button>
      ))}
    </div>
  );
  const toggle = (label: string, k: 'join' | 'names' | 'forks' | 'merges') => (
    <div className="flex items-center justify-between gap-3 px-3 py-1.5"><span className="text-caption text-ink">{label}</span><Switch label={label} checked={look[k]} onChange={(v) => set({ [k]: v })} /></div>
  );
  return (
    <div ref={root} data-map-tune="" className={`pointer-events-none absolute -top-10.5 right-0 z-10 flex flex-col items-end gap-1.5 select-none ${open ? 'bottom-2' : ''}`}>
      <button type="button" title={t('지도 설정')} aria-label={t('지도 설정')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="ga-key pointer-events-auto grid size-9 flex-none place-items-center">
        <SettingsIcon size={17} />
      </button>
      {open && (
        <div className={`fx-fade pointer-events-auto min-h-0 w-56 overflow-y-auto rounded-card border border-line bg-surface py-0.5 shadow-subtle ${low ? 'mt-10' : ''}`}>
          <Section title={t('배치')}>
            <Slider label={t('섬 간격')} value={look.gap} min={LOOK_RANGE.gap[0]} max={LOOK_RANGE.gap[1]} onChange={(gap) => set({ gap })} />
            {toggle(t('로컬과 원격 branch를 한 섬으로'), 'join')}
          </Section>
          <Section title={t('표시')}>
            {toggle(t('branch 이름'), 'names')}
            {toggle(t('branch 선'), 'forks')}
            {toggle(t('merge 선'), 'merges')}
            <Slider label={t('칸 크기')} value={look.tile} min={LOOK_RANGE.tile[0]} max={LOOK_RANGE.tile[1]} onChange={(tile) => set({ tile })} />
            <Slider label={t('선 굵기')} value={look.line} min={LOOK_RANGE.line[0]} max={LOOK_RANGE.line[1]} onChange={(line) => set({ line })} />
          </Section>
          {look.sea && (
            <Section title={t('카툰 바다')}>
              {pick(t('하늘'), SKIES, look.sky, (sky) => set({ sky }), (s) => ({ day: t('낮'), sunset: t('노을'), night: t('밤') })[s])}
              {/* Windows 에서 애니메이션 효과를 끄면 고를 것이 없음 */}
              {!still() && <span className="block px-3 pt-1.5 text-caption text-ink">{t('움직임 FPS')}</span>}
              {!still() && pick(t('움직임 FPS'), FPS, look.fps, (fps) => set({ fps }), (s) => (s < 0 ? t('끔') : s ? String(s) : t('최대')))}
              {SEA_LAYERS.map((k) => (
                <div key={k} className="flex items-center justify-between gap-3 px-3 py-1.5"><span className="text-caption text-ink">{layerName[k]()}</span>
                  <Switch label={layerName[k]()} checked={!look.off.includes(k)} onChange={(v) => set({ off: v ? look.off.filter((x) => x !== k) : [...look.off, k] })} /></div>
              ))}
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
const Stats = ({ items }: { items: [string, ReactNode][] }) => (
  <div className={`grid flex-none gap-x-1 gap-y-2 border-b border-line px-3.5 py-2.5 ${items.length === 4 ? 'grid-cols-[repeat(auto-fit,minmax(max(5rem,40%),1fr))]' : 'grid-cols-[repeat(auto-fit,minmax(5rem,1fr))]'}`}>
    {items.map(([k, v]) => <div key={k} className="min-w-0 text-micro text-silver">{k}<div title={typeof v === 'string' ? v : undefined} className="truncate text-caption font-semibold text-ink">{v}</div></div>)}
  </div>
);

const ease = (k: number) => 1 - Math.pow(1 - k, 3);
type Area = { l: number; t: number; w: number; h: number; ww: number; wh: number }; // svg 의 화면 자리와 크기, 그때의 창 크기

/**
 * 지도 보기 범위(카메라): 휠 확대, 축소(마우스가 가리키는 칸을 제자리에), 끌어 옮기기, 처음 크기로, 고른 칸 보이게 옮기기, 섬에 맞춰 확대.
 * 움직임은 모두 fly 로 짧게 미끄러짐 (동작 줄이기 설정이면 바로). goal = 가는 중인 곳: 미끄러지는 중에 휠을 더 굴리면 거기서 이어 계산.
 * view(state) = svg 가 그린 범위, now = 지금 보이는 범위. 움직이는 동안은 view 를 두고 transform 으로 now 를 보이고(move), 멈추면 view 를 now 로(put).
 * 지도보다 좁게 볼 때는 지도 밖으로 나가지 않고, 넓게 볼 때는 지도가 가운데. view null = 지도 전체 (box 가 바뀌어도 전체).
 * box(지도 전체 범위)가 바뀌면 (commit, checkout, fetch 로 다시 그림) 확대한 범위는 그대로 두고 새 지도 안으로만 당김.
 * 지도 칸이 창 안에서 좁아지고 넓어지면 (옆 패널이 열리고 닫힘) 배율과 지도의 화면 자리를 그대로 두고 가장자리만 밀림 (onArea). 창 크기가 바뀌면 지도가 창에 맞춰 커지고 작아짐
 * (지도 전체보다 축소해 두었으면 창을 줄일 때 섬보다 둘레의 바다가 먼저 줄고, 창을 다시 키우면 그 범위로 돌아옴: trimSea, roomy).
 * whole = 지도 전체로 보던 중에 옆 패널이 열리고 닫혔으면 그 전의 지도 칸: 가운데에서 벗어나 있어도 '지도 전체'라 패널이 돌아오면 view null 로, 창 크기나 box 가 바뀌면 다시 지도 전체로.
 * focus = 그때도 가려지지 않게 둘 사각형 (고른 칸, 섬): reveal 이 정하고, 손으로 옮기거나 확대하면 지움.
 * view: 화면에 실제로 보이는 범위 (viewBox 를 svg 비율로 넓힌 것: 가운데 맞춤이라 남는 쪽 여백도 포함). px: 화면 1px 이 지도 좌표로 얼마인지. ref 를 svg 에 달아야 정확함.
 * 옮기기: 가운데 버튼으로만, 칸, 땅, 이름표 위 어디서든 (왼쪽 버튼은 고르기와 끌어 놓기에 씀).
 * 놓을 때 빠르게 밀고 있었으면 그 방향으로 조금 더 미끄러짐.
 * svg 의 pointerdown 에 panDown, pointermove 에 panMove, pointerup 과 lostpointercapture 에 panUp (옮기기가 맡았으면 truthy:
 * 부르는 쪽은 자기 처리를 건너뜀. panUp 은 실제로 움직였으면 'moved' 라 그 뒤 click 을 무시하게 함).
 * 옮기는 동안만 pointer capture 를 잡아 svg 밖으로 나갔다 와도 이어지고 밖에서 놓아도 끝남.
 * noMiddle 은 svg 에 펼쳐 웹뷰의 가운데 버튼 동작(자동 스크롤, 붙여넣기)을 막음
 */
export function useZoom(box: Box | null, film?: RefObject<boolean>) {
  const [view, setView] = useState<Box | null>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  const [panning, setPanning] = useState(false);
  const watch = useRef<ResizeObserver | null>(null);
  const pan = useRef<{ id: number; cx: number; cy: number; from: Box | null; moved: boolean; trail: [number, number, number][] } | null>(null);
  const now = useRef<Box | null>(null); // 지금 그린 범위 (put 이 바로 바꿔, 그리기 전에도 최신)
  const goal = useRef<Box | null>(null); // 가는 중인 범위 (멈춰 있으면 now 와 같음)
  const trip = useRef<{ from: Box; to: Box | null; t0: number; ms: number; fixed?: boolean } | null>(null); // 미끄러지는 중이면 어디서 어디로 (fixed = 도착점을 지도 좌표로 고정)
  const focus = useRef<number[] | null>(null);
  const area = useRef<Area | null>(null);
  const whole = useRef<Area | null>(null);
  const onArea = useRef((_o: Area | null, _r: Area, _was: Area | null) => {});
  const far = useRef(1); // 지도 칸이 넓어질 때 지도 전체의 몇 배까지 넓게 보아도 되는지: 맞춘 것(지도 전체, 섬)이면 1, 휠로 손수 정했으면 축소 한계까지
  const roomy = useRef<{ v: Box; o: Area; to: Box | null } | null>(null); // 창 크기가 바뀌기 전의 축소한 범위와 지도 칸, 그것으로 정한 지금 범위 (그 뒤 지도를 움직였으면 to 가 goal 과 달라 새로 잡음)
  const anim = useRef(0);
  const own = useRef(false), filming = film ?? own, vel = useRef([0, 0, 0]), back = useRef<{ v: Box | null; w: Area | null }>({ v: null, w: null }), touched = useRef(-1e9); // 따라가는 카메라 (track): 따라가는 중인지, 그 속도, 돌아갈 자리(goal, whole), 손으로 지도를 만진 때
  // 움직이는 동안(미끄러짐, 옮기기)은 지도를 다시 그리지 않고 이미 그린 그림(drawn = view)을 CSS transform 으로 now 자리에 옮기고 키움 (합성만:
  // 섬, 칸, 다리가 수천 개여도 끊기지 않음). 멈출 때 put 이 viewBox 를 바꿔 한 번 다시 그리고, 그 프레임에 transform 을 지움 (그동안 글자, 선은 잠깐 함께 커짐)
  const el = useRef<SVGSVGElement | null>(null);
  const drawn = useRef<Box | null>(null);
  const dims = useRef<[number, number] | null>(null);
  const home = useRef<Box>([0, 0, 1, 1]);
  // 배율이 바뀐 움직임이 다 멈추면 두 프레임 동안(한 프레임이면 안쪽 층이 새 배율을 못 받음) will-change 를 뗌: will-change 층(과 그 안의 층)은 처음 래스터한 배율을 계속 써서
  // 다시 그려도 흐린 채 남을 수 있음 (확대한 섬이 계단지게 흐림). 떼면 지금 배율로 다시 래스터되고, 다시 붙여 움직일 때는 합성만
  const scaled = useRef(false);
  const aim = () => {
    const s = el.current, sz = dims.current, a = drawn.current ?? home.current, b = now.current ?? home.current;
    if (!s) return 1;
    if (!sz || a.every((n, j) => n === b[j])) {
      if (scaled.current && !trip.current && !pan.current) { scaled.current = false; s.style.willChange = 'auto'; requestAnimationFrame(() => requestAnimationFrame(() => { s.style.willChange = ''; })); }
      s.style.transform = '';
      return 1;
    }
    const [tx, ty, k] = lens(a, b, sz);
    s.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
    if (Math.abs(k - 1) > 1e-3) scaled.current = true;
    return k;
  };
  const put = (v: Box | null) => { now.current = v; setView(v); aim(); }; // aim: 이미 그 범위로 그려 있으면(미리 그림) 다시 그리지 않으므로 여기서 맞춤
  // 움직이는 중에도 다시 그릴 때: 그린 그림보다 2.5배 넘게 크게 보이면(확대, 흐려짐) 지금 자리로. 0.6배보다 작게 보이면(축소, 합성할 타일이 늘어 오히려 느림)
  // 가는 곳(goal)으로 미리: 남은 길은 그림을 키우기만 하고(싸다), 다 가서는 다시 그리지 않음
  const move = (v: Box | null) => { now.current = v; const k = aim(); if (k > 2.5) setView(v); else if (k < 0.6) setView(goal.current); };
  useLayoutEffect(() => { drawn.current = view; aim(); });
  useEffect(() => () => cancelAnimationFrame(anim.current), []);
  // 지도 범위가 바뀌면 섬들이 미끄러지는 동안(fx-glide) 카메라도 같이: 지도 전체면 옛 범위에서 새 범위로, 확대 중이면 새 지도 안으로 (그리기 전에 시작)
  const last = useRef<Box | null>(null);
  useLayoutEffect(() => {
    const prev = last.current;
    last.current = box;
    if (!prev || !box || prev.every((n, j) => n === box[j])) return;
    if (filming.current) return; // 따라가는 중: 새 범위는 돌아갈 때 씀
    const v = goal.current, w = whole.current, r = area.current, m = roomy.current?.to === v ? roomy.current : null, n = m && r ? trimSea(m.v, m.o, r, box) : v;
    if (!now.current) put(prev);
    fly(w && r ? hold(carry(box, w, r, bw / bh), [r.w, r.h]) : n && clamp(n), 520);
    whole.current = w;
    if (m) roomy.current = { ...m, to: goal.current }; // worktree 지도는 창 비율로 범위가 바뀜: 창을 다시 키우면 돌아갈 범위를 이어 기억
  }, [box]); // eslint-disable-line react-hooks/exhaustive-deps
  // 크기가 바뀐 그 프레임에 범위도 고쳐 그림 (flushSync: 기다리면 한 프레임 동안 지도가 줄어 보임)
  const ref = useCallback((node: SVGSVGElement | null) => {
    watch.current?.disconnect();
    watch.current = null;
    area.current = null;
    el.current = node;
    if (!node) return;
    watch.current = new ResizeObserver(([{ contentRect: c }]) => {
      const t = node.style.transform;
      node.style.transform = ''; // 움직이는 중의 transform 을 뺀 제자리
      const b = node.getBoundingClientRect(), o = area.current;
      node.style.transform = t;
      // 크기는 배치된 크기로: 처음 떠오르는 동안(fx-isle)은 화면의 사각형이 가운데를 두고 작아져 있음
      const r = { l: b.left + (b.width - c.width) / 2, t: b.top + (b.height - c.height) / 2, w: c.width, h: c.height, ww: innerWidth, wh: innerHeight };
      if (!r.w || !r.h) return; // 최소화
      area.current = r;
      dims.current = [r.w, r.h];
      flushSync(() => {
        setSize([r.w, r.h]);
        onArea.current(o && o.ww === r.ww && o.wh === r.wh ? o : null, r, o);
      });
    });
    watch.current.observe(node);
  }, []);
  const base = box ?? ([0, 0, 1, 1] as Box);
  home.current = base;
  const [bx, by, bw, bh] = base;
  // 범위 너비 한계 (CELL_MAX, CELL_MIN): 범위 너비가 nw 면 화면 1px 이 지도 길이 nw * q (가운데 맞춤이라 가로, 세로 중 꽉 차는 쪽)
  // ponytail: 작은 저장소의 지도 전체(MIN_W, MIN_H)는 큰 창에서 CELL_MAX 보다 크게 보일 수 있음 (그때는 더 확대만 막음)
  const q = size && size[0] > 0 && size[1] > 0 ? Math.max(1 / size[0], bh / bw / size[1]) : 0;
  const wIn = q ? CELL / CELL_MAX / q : bw / 8, wOut = Math.max(bw, Math.min(bw * ZOOM_OUT, q ? CELL / CELL_MIN / q : bw * ZOOM_OUT));
  // over = 범위 밖으로 이만큼까지는 둠
  const fit = (v: number, lo: number, size: number, full: number, over = 0) => {
    const mid = Math.min(0, (full - size) / 2); // 지도보다 넓게 보면 가운데
    return Math.min(Math.max(v, lo + mid + Math.min(0, over)), lo + (mid || full - size) + Math.max(0, over));
  };
  // from = 움직이기 전 범위: 옆 패널이 열려 이미 지도 밖으로 나가 있으면(whole) 그만큼은 당기지 않음 (휠, 끌기의 첫 움직임에 지도가 튀지 않게)
  const clamp = ([x, y, w, h]: Box, from: Box = base): Box => {
    const over = (j: 0 | 1) => (from[j] - fit(from[j], base[j], from[j + 2], base[j + 2])) * (w / from[2]);
    return [fit(x, bx, w, bw, over(0)), fit(y, by, h, bh, over(1)), w, h];
  };
  // 사각형 a 가 보이게 v 를 가장 적게 옮긴 범위 (지도 밖으로는 나가지 않음). 이 배율로 안 들어가면 null
  const reach = (v: Box, a: number[], s = size) => { const to = into(v, a, s); return to && clamp(to, v); };
  const hold = (v: Box, s: [number, number]) => (focus.current && reach(v, focus.current, s)) || v;
  // 지도 칸이 o 에서 r 로: 범위마다 자기 배율을 그대로, 지도 점의 화면 자리도 그대로 (carry). 미끄러지는 중이면 출발점과 도착점도.
  // 지도 전체로 보던 중이면 지도 안으로 당기지도 않음 (누른 섬이 double click 사이에 포인터 밑에서 움직이지 않게). o 가 null 이면 창 크기가 바뀐 것: 그때는 다시 지도 전체로.
  // 섬에 맞춰 확대하는 중(fixed)이면 도착점은 그대로: 그 사이 열린 패널만큼 밀리지 않고 새 지도 칸의 가운데에 섬이 옴
  onArea.current = (o, r, was) => {
    if (!o) {
      if (whole.current) { halt(); whole.current = goal.current = null; put(null); }
      const film = filming.current, g = film ? back.current.v : goal.current;
      if (roomy.current?.to !== g) roomy.current = null;
      if (!roomy.current && g && was && g[2] > bw) roomy.current = { v: g, o: was, to: g };
      const m = roomy.current;
      if (!m) return;
      const n = trimSea(m.v, m.o, r, base), to = (m.to = n && clamp(n));
      if (film) { back.current.v = to; return; }
      goal.current = to;
      if (trip.current) trip.current.to = to; else put(to);
      return;
    }
    roomy.current = null;
    const s: [number, number] = [r.w, r.h], p = trip.current;
    if (!p && !now.current) whole.current = o;
    // 좁은 칸(양쪽 창이 열린 작은 창)에서 맞춘 배율은 그 칸의 것: 칸이 넓어져 지도 전체보다 넓게 보이게 되면 이어 가지 않고 거기서 멈춤 (섬들이 점만 해져 빈 바다로 보임)
    let w = whole.current, all = w && carry(base, w, r, bw / bh);
    if (all && all[2] > bw * (1 + 1e-4)) { w = whole.current = null; all = base; }
    const move = (v: Box) => { const to = carry(v, o, r, bw / bh); return w ? to : clamp(to[2] > v[2] ? narrow(to, bw * far.current) : to); };
    if (p) { p.from = move(p.from); if (!p.fixed) p.to = all ? hold(all, s) : p.to && hold(move(p.to), s); }
    const v = all && !p ? all : move(now.current ?? base);
    put(v.every((n, j) => Math.abs(n - base[j]) < bw * 1e-4) ? null : hold(v, s)); // 지도 전체로 돌아오면 다시 '지도 전체'
    if (!p && !now.current) whole.current = null;
    goal.current = p ? p.to : now.current;
  };

  // to 로 ms 동안 미끄러짐 (to null = 지도 전체). 가는 동안은 그린 그림을 옮기기만 하고(move), 다 가면 다시 그림(put)
  const fly = (to: Box | null, ms: number) => {
    cancelAnimationFrame(anim.current);
    filming.current = false;
    goal.current = to;
    whole.current = roomy.current = null;
    if (ms <= 0 || still()) { trip.current = null; put(to); return; }
    trip.current = { from: now.current ?? base, to, t0: performance.now(), ms };
    const step = (t: number) => {
      const p = trip.current;
      if (!p) return;
      const k = Math.min(1, (t - p.t0) / p.ms);
      if (k >= 1) { trip.current = null; put(p.to); return; }
      const e = ease(k), end = p.to ?? home.current;
      move(p.from.map((a, j) => a + (end[j] - a) * e) as Box);
      anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };
  const halt = () => { cancelAnimationFrame(anim.current); filming.current = false; trip.current = null; goal.current = now.current; };
  // 사건을 따라가는 카메라: at(시작한 뒤 ms) = 볼 곳 [가운데 x, 가운데 y, 보이는 너비], null 이면 끝 (보던 자리로 돌아감). 용수철로 부드럽게 뒤쫓고(chase), 갈 곳이 멀면 조금 물러나서 감.
  // 다른 움직임(휠, 옮기기, 고른 칸 보이기)이 시작되면 거기서 멈춤 (fly, halt). 따라가는 중에 다시 부르면 이어서 새 길로.
  const track = (at: (ms: number) => number[] | null) => {
    if (still()) return;
    cancelAnimationFrame(anim.current);
    if (!filming.current) { back.current = { v: goal.current, w: whole.current }; vel.current = [0, 0, 0]; }
    filming.current = true;
    trip.current = whole.current = null;
    const b = now.current ?? home.current, s = [b[0] + b[2] / 2, b[1] + b[3] / 2, Math.log(b[2])], v = vel.current, t0 = performance.now();
    let last = t0, drew = 0;
    const step = (t: number) => {
      const h = home.current, to = at(t - t0), { v: bv, w: bwhole } = back.current, r = area.current, wide = seenOf(h, dims.current)[2] / h[2];
      const end = bwhole && r ? carry(h, bwhole, r, h[2] / h[3]) : bv ?? h;
      const g = to ? [to[0], to[1], Math.log(Math.min(Math.max((to[2] + Math.max(0, Math.hypot(to[0] - s[0], to[1] - s[1]) - to[2] * 0.2) * 0.7) / wide, wIn), h[2]))] : [end[0] + end[2] / 2, end[1] + end[3] / 2, Math.log(end[2])];
      chase(s, v, g, Math.min(0.05, Math.max(0, t - last) / 1000), to ? 5.2 : 4);
      last = t;
      const W = Math.exp(s[2]);
      if (!to && Math.abs(s[2] - g[2]) < 0.002 && Math.hypot(s[0] - g[0], s[1] - g[1]) < W * 0.002) {
        filming.current = false;
        whole.current = bwhole;
        goal.current = bwhole || bv ? end : null;
        put(goal.current);
        return;
      }
      const H = (W * h[3]) / h[2], n: Box = [s[0] - W / 2, s[1] - H / 2, W, H];
      goal.current = n;
      move(n);
      // 다가가는 동안 이름표가 함께 커지고 그림이 흐려지지 않게 가끔, 거의 멈추면 한 번 다시 그림
      const far = Math.abs(Math.log((drawn.current ?? h)[2] / W));
      if (t - drew > 200 && (far > 0.34 || (to && far > 0.1 && Math.abs(v[2]) < 0.06))) { drew = t; setView(n); }
      anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  };
  /** 지도를 누름: 따라가던 카메라를 그 자리에 멈춤 (따라가던 중이 아니면 고르기나 끌기일 뿐) */
  const touch = () => {
    if (!filming.current) return;
    touched.current = performance.now();
    halt();
    put(now.current);
  };

  // 휠 한 칸(100)에 약 1.2배, 터치패드처럼 잘게 오는 휠은 그만큼 잘게. 가리키는 점의 화면 위치는 goal 에서도 같게.
  // 터치패드 pinch 는 웹뷰가 Ctrl + 휠(배율 = exp(-deltaY / 100))로 보내 손가락을 벌린 만큼 확대되게 5배 (Ctrl + 마우스 휠도 빨라짐, 한 번에 1.65배까지)
  // 가로 휠(터치패드 두 손가락 가로 밀기, Shift + 휠)은 옆으로 옮김
  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    touched.current = performance.now();
    const m = e.currentTarget.getScreenCTM();
    if (!m) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const g = goal.current ?? base, to = clamp([g[0] + e.deltaX * (e.deltaMode === 1 ? 33 : 1) * px, g[1], g[2], g[3]], g);
      focus.current = null;
      if (to[0] !== g[0]) fly(to, 120);
      return;
    }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const c = now.current ?? base, g = goal.current ?? base;
    const fx = (p.x - c[0]) / c[2], fy = (p.y - c[1]) / c[3];
    const dy = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
    const nw = Math.min(wOut, Math.max(Math.min(wIn, g[2]), g[2] * Math.exp(Math.max(-0.5, Math.min(0.5, dy * (e.ctrlKey ? 0.01 : 0.002))))));
    const nh = bh * (nw / bw), ax = g[0] + fx * g[2], ay = g[1] + fy * g[3];
    focus.current = null;
    far.current = wOut / bw;
    fly(clamp([ax - fx * nw, ay - fy * nh, nw, nh], g), 160);
  };
  const capture = useRef<{ el: SVGSVGElement; id: number } | null>(null);
  const release = () => {
    const c = capture.current;
    capture.current = null;
    try { if (c?.el.hasPointerCapture(c.id)) c.el.releasePointerCapture(c.id); } catch { /* 이미 풀림 */ }
    setPanning(false); // 끌기 아이콘은 지도를 미는 가운데 버튼을 누른 동안만
  };
  const panDown = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 1) return false;
    e.preventDefault();
    setPanning(true);
    touched.current = performance.now();
    halt();
    pan.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, from: now.current, moved: false, trail: [] };
    try { e.currentTarget.setPointerCapture(e.pointerId); capture.current = { el: e.currentTarget, id: e.pointerId }; } catch { /* 흉내 낸 포인터 */ }
    return true;
  };
  // 4px 안쪽의 떨림은 click 으로 둠 (바다 click = 선택 지우기)
  const panMove = (e: PointerEvent<SVGSVGElement>) => {
    const p = pan.current;
    if (!p || e.pointerId !== p.id) return false;
    const dx = e.clientX - p.cx, dy = e.clientY - p.cy, m = e.currentTarget.getScreenCTM();
    if (!m || (!p.moved && Math.hypot(dx, dy) < 4)) return true;
    if (!p.moved) { p.moved = true; focus.current = whole.current = null; }
    p.trail = [...p.trail.slice(-5), [e.timeStamp, e.clientX, e.clientY]];
    const [x, y, w, h] = p.from ?? base;
    const to = clamp([x - dx / m.a, y - dy / m.d, w, h], p.from ?? base);
    goal.current = to;
    move(to);
    return true;
  };
  // 놓기 직전 100ms 의 속도로 계속 미끄러짐: ease 의 처음 속도(3 x 거리 / 시간)가 놓을 때 속도와 같게
  const panUp = (e: PointerEvent<SVGSVGElement>): false | 'still' | 'moved' => {
    const p = pan.current;
    if (!p || e.pointerId !== p.id) return false;
    pan.current = null;
    release();
    if (!p.moved) return 'still';
    const recent = p.trail.filter(([t]) => e.timeStamp - t < 100), m = e.currentTarget.getScreenCTM();
    if (recent.length > 1 && m) {
      const [t0, x0, y0] = recent[0], [t1, x1, y1] = recent[recent.length - 1], dt = Math.max(t1 - t0, 1);
      const vx = (x1 - x0) / dt, vy = (y1 - y0) / dt, T = 420;
      if (Math.hypot(vx, vy) > 0.4) {
        const [x, y, w, h] = now.current ?? base;
        fly(clamp([x - (vx * T) / 3 / m.a, y - (vy * T) / 3 / m.d, w, h], [x, y, w, h]), T);
        return 'moved';
      }
    }
    put(now.current);
    return 'moved';
  };
  /** Esc: 옮기던 중이면 처음 자리로 되돌리고 true */
  const panCancel = () => {
    const p = pan.current;
    if (!p) return false;
    pan.current = null;
    release();
    if (p.moved) fly(p.from, 200);
    return true;
  };
  const noMiddle = {
    onMouseDown: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
    onAuxClick: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
  };
  const fitAll = () => { focus.current = null; far.current = 1; fly(null, 380); };
  // 사각형에 맞춘 범위 (지도 비율 그대로, 가장 크게 확대 한계)
  const around = (a: number[]): Box => {
    far.current = 1;
    const k = Math.max((a[2] - a[0]) / bw, (a[3] - a[1]) / bh, wIn / bw), nw = bw * k, nh = bh * k;
    return clamp([(a[0] + a[2] - nw) / 2, (a[1] + a[3] - nh) / 2, nw, nh]);
  };
  /**
   * 사각형(x0, y0)-(x1, y1)이 가장자리에서 margin 안쪽에 보이게: 지금 배율에 들어가면 가장 적게 옮기고, 안 들어가면 그 사각형에 맞춰 확대. 이미 보이면 그대로.
   * move false 면 옮기지 않고 focus 로만 둠 (지도에서 누른 것: 이미 보이고, double click 사이에 지도가 움직이면 안 됨)
   */
  const reveal = (x0: number, y0: number, x1: number, y1: number, margin: number, move = true) => {
    const a = [x0 - margin, y0 - margin, x1 + margin, y1 + margin], v = goal.current;
    focus.current = a;
    if (!move || !v) return;
    const to = reach(v, a);
    if (!to) fly(around(a), 380);
    else if (to.some((n, j) => Math.abs(n - v[j]) > bw * 1e-6)) fly(to, 320);
  };
  /** 화면 px 만큼 바로 옮김 (끌던 섬이 가장자리에 닿았을 때) */
  const nudge = (dx: number, dy: number) => {
    const c = now.current;
    if (!c) return;
    halt();
    whole.current = null;
    const to = clamp([c[0] + dx * px, c[1] + dy * px, c[2], c[3]], c);
    goal.current = to;
    put(to);
  };
  /** 사각형에 맞춰 확대해 가운데에 (섬 double click) */
  const frame = (x0: number, y0: number, x1: number, y1: number, margin: number) => {
    focus.current = [x0 - margin, y0 - margin, x1 + margin, y1 + margin];
    fly(around(focus.current), 420);
    if (trip.current) trip.current.fixed = true;
  };

  const cur = view ?? base, seen = seenOf(cur, size);
  const px = size && size[0] > 0 && size[1] > 0 ? seen[2] / size[0] : cur[2] / bw;
  const cursor = panning ? 'cursor-grabbing [&_*]:cursor-grabbing' : '';
  // full: 창 전체를 지도 좌표로 (바다가 창 전체에 보이므로, 화면 밖에서 오고 가는 것과 그릴지 정하는 범위). 판에 가려지지 않는 범위는 view
  const a = area.current, full: Box = a ? [seen[0] - a.l * px, seen[1] - a.t * px, a.ww * px, a.wh * px] : seen;
  return { view: seen, full, viewBox: cur.join(' '), px, ref, onWheel, panDown, panMove, panUp, panCancel, noMiddle, fitAll, reveal, frame, nudge, cursor, track, touch, touched };
}

/** 지도가 키를 받을지: 앱의 창, 메뉴, 변경 내용이 떠 있거나 입력 칸에 있으면 그쪽에 맡김 (히스토리의 화살표 이동과 같은 조건) */
const mapKey = () => {
  const a = document.activeElement as HTMLElement | null;
  return !document.querySelector('[role="dialog"], [role="menu"], [data-diff-modal], [data-diff-side]') && !(a && (a.closest('input, textarea, select') || a.isContentEditable));
};
// ↑, ↓ = 고른 commit 의 섬에서 한 칸씩 새것, 옛것 쪽 (기록 줄의 위, 아래). PageUp, PageDown = 10칸씩, Home, End = 가장 새것, 가장 옛것. 가장 옛것에서 더 옛것 쪽은 갈라진 칸으로
const STEP: Record<string, number> = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10, Home: Infinity, End: -Infinity };

type Props = {
  scene?: boolean; // 말풍선 창(BubbleWindow)의 지도: 판과 줄 없이 지도만, 늘 카툰 바다로, 따라가는 카메라와 장면을 켬
  trees: Tree[]; // 저장소의 worktree 들 (하나뿐이면 빔)
  onBack?: () => void; // worktree 화면(TreeMap)으로 (worktree 가 둘 이상일 때만)
  repo: string;
  stamp: string; // ref 가 움직이면 바뀌는 값 (다시 읽을 때)
  git: Git;
  branch: string; // 현재 branch ('' = HEAD 분리)
  head: string | null; // HEAD 의 commit (HEAD 분리일 때 그 칸에 고리를 그림)
  logBad: boolean; // git log 가 실패함: 섬이 없어도 'commit이 없다'고 하지 않음
  onMenu: (e: { clientX: number; clientY: number }, ref?: MapRef) => void; // 우클릭: 섬 위면 그 branch 와 commit, 바다면 현재 branch
  onBranchDrop: (e: PointerEvent, d: BranchDrop) => void; // 섬을 다른 로컬 branch 의 섬에 끌어다 놓음
  onFileMenu: (hash: string) => (e: MouseEvent, file: string, from?: string) => void; // commit 패널의 파일 우클릭
  onSwitch: (name: string, local: boolean) => void; // 섬 double click: 로컬이면 checkout, 원격이면 그 branch 를 따라가는 로컬 branch 만들기
  ctl: { current: MapCtl | null }; // 앱이 지도를 움직이는 손잡이 (지도가 채움)
  onTints: (json: string) => void; // 섬 이름 → 섬 색 (branch 목록이 같은 색을 씀. 글자로 주어 그대로면 앱이 다시 그리지 않음)
  find: string; // 브랜치 지도에서 찾는 글자 (소문자): 이 글자가 든 branch, tag 가 없는 섬은 흐리게
  busy: 'fetch' | 'pull' | 'push' | null; // 진행 중인 원격 작업
  answer: number; // 성공한 fetch, pull 의 수 (origin 의 답)
  findAt?: HTMLElement | null; // 심플 화면: commit 검색 묶음을 옮겨 그릴 위 띠 (히스토리와 같은 자리). 없으면 지도 위 줄 오른쪽에
};

// 지도 화면: 자료 읽기, 고르기와 끌어 놓기 상태, 왼쪽 기록 줄, 가운데 지도, 오른쪽 commit 세부
export default function IslandMap({ scene, repo, trees, stamp, git, branch, head, logBad, onMenu, onBranchDrop, onFileMenu, onSwitch, onTints, ctl, find, busy, answer, onBack, findAt }: Props) {
  // 지도와 양쪽 패널이 나눠 쓰는 너비 (drawerMax)
  const [room, setRoom] = useState(9999), roomRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const ro = new ResizeObserver(() => setRoom(node.clientWidth));
    ro.observe(node);
    return () => ro.disconnect();
  }, []);
  const seat = trees[0]?.path ?? repo; // 섬 자리, 주인, 본섬 기억의 열쇠: 본 worktree 의 폴더. 같은 저장소의 섬은 어느 worktree 에서 들어와도 같은 자리, 같은 주인
  const theme = SKIN, themed = theme !== 'bonsai';
  const [data, setData] = useState<Data | null>(null);
  const [sel, setSel] = useState<string | null>(null); // 왼쪽 패널: 고른 섬(branch 이름)
  const [pick, setPick] = useState<string | null>(null); // 오른쪽 패널: 고른 commit
  const [lid, setLid] = useState<HTMLDivElement | null>(null); // 이름표를 그리는 맨 위 층 (lift). div 인 까닭: portal 을 받은 svg 요소는 누르면 포커스 테두리가 생김
  const [drag, setDrag] = useState<(Grab & { x: number; y: number; over: number }) | null>(null); // 끄는 섬, 포인터 자리(지도 좌표), 그 아래 섬(-1 = 없음)
  const down = useRef<(Grab & { cx: number; cy: number }) | null>(null); // 누른 것과 누른 화면 자리
  const skip = useRef(false); // 끌어다 놓은 직후의 click 은 고르기로 치지 않음 (다음 누름에서 풀림)
  const seaAt = useRef<[number, number] | null>(null); // 바다에서 왼쪽 버튼을 누른 화면 자리 (6px 넘게 끌었다 놓으면 click 으로 치지 않음)
  const seen = useRef<Map<string, string> | null>(null); // 지난번에 그린 commit → 섬
  const seenOut = useRef<Set<string> | null>(null); // 지난번의 push 된 commit
  const seenAt = useRef<Map<string, [number, number]>>(new Map()); // 지난번의 섬 자리 (첫 칸의 지도 좌표)
  const seenSpot = useRef<Map<string, number[]>>(new Map()); // 지난번의 칸 자리 (commit → 지도 좌표)
  const seenTY = useRef(1); // 지난번 자리를 잴 때의 지도 세로 배율
  const gen = useRef(0);
  const last = useRef<Data | null>(null); // 지난번 자료 (없어진 섬의 칸)
  const raw = useRef<{ key: string; v: [string | null, string | null, string | null, string?]; gap: number } | null>(null); // 지난번 읽은 git 출력 (refs, log, tag, 현재 branch 의 commit)과 그때의 저장소, stamp, 섬 간격
  const tapped = useRef<{ i: number; t: number } | null>(null); // 마지막 첫 click 의 때와 누른 섬 (이름표도, 섬 없는 현재 branch 면 SPOT, 바다면 -1). 옆 패널을 눌렀으면 null
  const clearT = useRef(0); // 바다 click 으로 선택을 지우는 타이머 (double click 이면 취소)
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  const list = useRef<HTMLDivElement>(null); // 왼쪽 기록 줄의 스크롤 칸
  const labelWas = useRef(new Map<string, number>()); // 이름표 자리 기억 (Labels)
  // checkout 으로 떠난 branch (그 섬의 테두리가 사라지는 움직임). n = 그때마다 새 key. 그리기 전에 정해 옛 테두리가 한 프레임도 비지 않게
  const [was, setWas] = useState<{ name: string; n: number } | null>(null);
  const prevBranch = useRef(branch);
  useLayoutEffect(() => {
    if (prevBranch.current !== branch) setWas({ name: prevBranch.current, n: performance.now() });
    prevBranch.current = branch;
  }, [branch]);
  // 섬이 미끄러지기 시작한 때. 나중에(고를 때, checkout 할 때) 생긴 띠, 고리의 fx-glide 를 이때에 맞춤: 다 미끄러진 뒤면 옛 자리에서 다시 오지 않고 제자리에 바로
  const glideAt = useRef({ gen: 0, t: 0 });
  useLayoutEffect(() => { if (data) glideAt.current = { gen: data.gen, t: performance.now() }; }, [data]);
  const card = useRef<((h: Hover) => void) | null>(null); // 칸 hover 카드
  const cardT = useRef(0), cardOn = useRef(false); // 카드가 뜨기를 기다리는 타이머, 지금 떠 있는지
  const ring = useRef<((h: string | null) => void) | null>(null); // 기록 줄 hover 고리
  const lit = useRef<((i: number) => void) | null>(null); // 이름표 hover 섬 띠
  const ctlNow = useRef<MapCtl | null>(null); // 마지막으로 그린 상태의 손잡이 (앱의 ctl 은 이것을 부름)
  const ready = !!data;
  useEffect(() => {
    if (!ready) return;
    ctl.current = { go: (n) => ctlNow.current?.go(n) ?? false, peek: (n) => ctlNow.current?.peek(n), at: (h) => ctlNow.current?.at(h) ?? false, ring: (h) => ctlNow.current?.ring(h), pick: () => ctlNow.current?.pick() ?? null, commit: (h) => ctlNow.current?.commit(h) ?? null };
    return () => { ctl.current = null; };
  }, [ctl, ready]);
  const box = useRef<HTMLDivElement>(null); // 지도 칸 (카드 자리의 기준)
  const edge = useRef({ cx: 0, cy: 0, raf: 0, el: null as SVGSVGElement | null }); // 끄는 포인터가 가장자리에 있으면 지도를 그쪽으로 흘림
  const tick = useRef(() => {});
  useEffect(() => () => cancelAnimationFrame(edge.current.raf), []);
  const [drop, setDrop] = useState<{ i: number; x: number; y: number; ox: number; oy: number; s: number; ok: boolean } | null>(null); // 놓은 섬 사본의 마지막 움직임
  // 창이 숨으면(최소화) 현재 테두리와 바다 움직임이 멈춤 (보이지 않는 동안 화면을 계속 다시 칠하지 않게). 포커스를 잃어도 창이 보이면 계속 돎 (설정 "다른 창 쓸 때 멈춤"을 켜면 멈춤)
  const awake = useSyncExternalStore(subscribeUi, awakeNow), noMotion = useSyncExternalStore(subscribeUi, still);
  const [tuned, setLook] = useState(lookOf), plain = useSyncExternalStore(subscribeUi, plainIsle);
  const look: Look = scene ? { ...tuned, sea: true, fps: tuned.fps < 0 ? 30 : tuned.fps, off: tuned.off.filter((l) => l !== 'film' && l !== 'trips' && l !== 'splash') } : plain ? { ...tuned, sea: false } : tuned; // 지도 설정 (Tune). ⚙ 설정의 섬 그림이 단순이면 카툰 바다 대신 예전 단순한 지도로
  TY = look.sea ? TILT : 1;
  const seaFx = useRef<{ gen: number; list: Splash[]; late: Map<string, number>; mail: Set<string>; end: number; seas?: Shape['seas']; was?: Shape['seas'] }>({ gen: -1, list: [], late: new Map(), mail: new Set(), end: 0 }); // 카툰 바다의 한 번짜리 장면 (자료를 읽은 회차마다). end = 늦는 칸이 다 솟은 시각, seas = 지금 해역, was = 지난 회차의 해역
  const tune = useCallback((v: Partial<Look>) => setLook((o) => { const n = { ...o, ...v }; lsSet('ga.map.look', lookText(n)); paintIsle(); return n; }), []);
  // 원격 작업: net = 마지막 작업과 끝난 때 (자료는 끝난 뒤에 읽힘), ask = 등대가 origin 에 묻기 시작한 때 (금방 끝나도 한 번은 깜빡이고, 끝나면 0)
  const net = useRef({ kind: busy, end: 0 }), [ask, setAsk] = useState(0);
  useEffect(() => {
    if (busy) net.current = { kind: busy, end: Infinity }; else net.current.end = performance.now();
    if (busy === 'fetch' || busy === 'pull') { setAsk(performance.now()); return; }
    const id = window.setTimeout(() => setAsk(0), 1200);
    return () => clearTimeout(id);
  }, [busy]);
  // 카툰 바다의 움직임 시계: 창이 가려진 동안, Windows 의 애니메이션 효과나 지도의 FPS "끔"이면 멈춤
  const calmSea = noMotion || look.fps < 0, mute = useRef(-1);
  const filming = useRef(false), homeAt = useRef<number[] | null>(null); // 따라가는 카메라가 움직이는 중, 등대 자리
  useSeaClock(box, look.fps, look.sea && awake && !calmSea, filming);
  useSeaMirror(box, look.sea);
  const has = (l: SeaLayer) => look.sea && !look.off.includes(l); // 켜 둔 카툰 층

  // 읽기: 본섬은 원격의 기본 branch (그 로컬 branch 가 있으면 그쪽). 그것이 없으면 기억해 둔 본섬이 아직 있는 동안 그 branch,
  // 처음이면 mainOf 가 고른 것 (그래서 checkout, 다시 켜기, HEAD 분리로 지도가 뒤섞이지 않음)
  useEffect(() => {
    let off = false;
    // 지도 설정만 바뀜(같은 저장소, 같은 stamp): git 을 다시 읽지 않고 지난번 읽은 것으로 다시 셈. 섬 간격이 바뀐 것이면 섬은 미끄러지지 않고 바로 (슬라이더를 끄는 동안 따라옴)
    const lone = branch ? '' : head ?? ''; // 분리된 HEAD: ref 에 없어 stamp 로는 바뀐 줄 모름
    const key = `${repo}\n${stamp}\n${lone}`, again = raw.current?.key === key, jump = again && raw.current!.gap !== look.gap;
    (again ? Promise.resolve(raw.current!.v) : readMap(git, lone)).then(async ([refs, log, tagRaw, mine]: NonNullable<typeof raw.current>['v']) => {
      // 다시 읽다가 git 이 실패하면(빈 저장소는 빈 글자) 지난번 지도를 그대로: 모든 섬이 가라앉았다 다시 솟거나 섬 자리 기억이 지워지지 않게
      if (off || ((refs === null || log === null) && last.current)) return;
      const list = parseRefs(refs ?? ''), top = parseCommits(log ?? '', t('(메시지 없음)')), read = top.size;
      // 지난번 목록의 끝이 잘려 있었으면(읽는 범위가 참) 이번 끝을 지난번 끝(그중 아직 남은 마지막 commit)에 묶음: branch 를 지워 commit 이 빠져도(squash merge 뒤 지우기,
      // fetch --prune) 더 오래된 commit 이 끝으로 들어와 본섬 뿌리가 자라고 이웃 섬들이 자리를 옮기지 않게. 새 commit 이 쌓이면 끝이 다시 밀려남. 앱을 다시 켜면 풀림
      if (last.current?.limited) stickEnd(top, last.current.commits);
      const limited = read >= MAX_LOG || top.size < read; // 이번 목록의 끝이 잘림 (더 오래된 commit 이 있음)
      const { first, keep } = mainOf(list, top, defaultRef(refs ?? ''), branch, keptMain(seat) ?? keptMain(repo));
      const alone = lone && loneHead(list, top, lone);
      if (alone) list.push(alone);
      // 읽는 범위가 찼으면 현재 branch 의 commit 은 따로 읽어 더함: 오래된 branch 를 checkout 해도 지금 있는 섬은 늘 보이게. 본섬에 다 들어간 branch 면 끝 commit 하나
      const here = limited && list.find((r) => r.local && r.name === branch)?.tip;
      if (mine === undefined && here) {
        const own = (n: number, not: string[]) => git(['log', LOG_ARGS[2], '-n', String(n), here, '--not', ...not, '--'], true);
        mine = (await own(OWN, list.filter((r) => first.includes(r.name) && r.name !== branch).map((r) => r.tip))) || (top.has(here) ? '' : await own(1, [])) || '';
        if (off) return;
      }
      raw.current = { key, v: [refs, log, tagRaw, mine], gap: look.gap };
      const extra = [...parseCommits(mine ?? '', t('(메시지 없음)'))].filter(([h]) => !top.has(h)), commits = new Map([...extra, ...top]);
      if (keep) keepMain(seat, keep);
      const kept0 = seedRows(seat).length ? seat : repo, rows = seedRows(kept0);
      // 지난번 섬: 지도를 처음 그리면(앱을 켬, 히스토리 화면에서 돌아옴) 기억해 둔 섬들 (지도가 닫혀 있는 동안 이름을 바꾼 branch 도 알아봄)
      const prev = last.current, was = prev?.islands ?? rowIslands(rows);
      const { islands, flags } = claimHere(list, commits, first, branch, rootsOf(rows, was, prev?.flags ?? [], list), look.join);
      const { names, fresh: born } = freshTiles(islands, seen.current, ANIM), intro = !seen.current, out = pushed(list, commits);
      seen.current = names;
      // 섬은 지난번 자리에 (keptSeeds). 본섬이 커져 그 자리가 좁아지면 새 자리를 찾음: 바뀐 섬은 옛 자리에서 미끄러져 옴
      const ren = renamed(islands, was), spotOf = keptSeeds(rows, islands, ren), sea = seasOf(islands);
      const loose = new Set(seedsGrouped(kept0) ? [] : islands.filter((x, i) => !x.local || sea[i].length > 1)); // 해역 전의 기억: 해역에 들어가는 섬만 한 번 새로
      const map = place(islands, (x) => (loose.has(x) ? undefined : spotOf(x))), at = new Map<string, [number, number]>(), moved = new Map<number, [number, number]>();
      if (islands.length) keepSeeds(seat, islands, map.cells);
      map.cells = apart(map.cells, look.gap); // 섬 간격: 기억은 벌리기 전 자리로, 그 뒤의 계산(옮긴 섬, 날아오는 칸, 가라앉는 섬)은 벌린 자리로
      // 지난번 뒤에 카툰 바다를 켜고 껐으면 지난번 자리를 지금 세로 배율로 (그것만으로 섬이 옮기거나 칸이 날아오지 않게)
      if (seenTY.current !== TY) { for (const p of [...seenAt.current.values(), ...seenSpot.current.values()]) p[1] *= TY / seenTY.current; seenTY.current = TY; }
      islands.forEach((x, i) => {
        const n = xy(map.cells[i][0]) as [number, number], o = seenAt.current.get(x.name + x.local);
        at.set(x.name + x.local, n);
        if (o && !jump && Math.hypot(o[0] - n[0], o[1] - n[1]) > 1e-6) moved.set(i, [o[0] - n[0], o[1] - n[1]]);
      });
      seenAt.current = at;
      // 다른 섬에서 온 칸(fresh 중 지난번에도 있던 것: fast-forward merge, pull)은 옛 섬의 자리에서 날아옴.
      // ponytail: 섬 모양만 바뀐 칸은 날리지 않음 (바탕 땅은 새 모양으로 바로 바뀌어 칸이 바다 위를 떠다님). 바탕 땅도 칸마다 움직이게 되면 그때
      const where = tileIndex(islands), spots = new Map<string, number[]>();
      islands.forEach((x, i) => x.commits.forEach((h, k) => spots.set(h, xy(map.cells[i][k]))));
      // 다시 쓴 commit (rebase, 메시지를 그대로 둔 amend: 작성자, 작성 시각, 제목이 같은 옛 commit 이 지도에서 빠짐)은 옛 칸을 이어받음:
      // 옛 칸의 자리(from)에서 오고, 옛 칸은 가라앉지 않음 (kept). cherry-pick 은 옛 commit 이 남아 있어 새 칸으로 솟아오름
      const before = seenSpot.current, old = last.current, from = new Map(before), kept = new Set(where.keys());
      if (old) for (const [h, o] of heirs(born.keys(), commits, old.commits)) { const p = before.get(o); if (p) { from.set(h, p); kept.add(o); } }
      // 읽는 범위(최근 MAX_LOG 개)의 경계를 넘나든 오래된 commit 은 가라앉거나 솟지 않음 (git 에는 그대로 있음): 밀려난 것(drop)은 kept, 다시 들어온 것(back)은 솟지 않음
      const { drop, back } = old ? edgeMoves(old.commits, commits, old.limited, limited) : { drop: new Set<string>(), back: new Set<string>() };
      for (const h of old?.own ?? []) if (!commits.has(h)) drop.add(h);
      for (const [h] of extra) if (old && !old.commits.has(h)) back.add(h);
      for (const h of drop) kept.add(h);
      // 솟아오를 칸: 새 칸, 섬이 바뀐 칸 중 자리도 바뀐 것 (섬과 같이 옮겼거나 branch 이름만 바꾸면 그대로), 방금 push 된 칸 (점선 빈 칸이 채워지며)
      const shift = (h: string) => moved.get(where.get(h)![0]) ?? [0, 0];
      const still = (h: string) => {
        const o = from.get(h), n = spots.get(h), s = n && shift(h);
        return !!o && !!n && !!s && Math.abs(o[0] - n[0] - s[0]) <= 0.5 && Math.abs(o[1] - n[1] - s[1]) <= 0.5;
      };
      const fresh = new Map<string, number>();
      for (const h of born.keys()) if (!still(h) && !back.has(h)) fresh.set(h, fresh.size);
      for (const h of pushedNow(seenOut.current, out)) if (!fresh.has(h) && fresh.size < ANIM) fresh.set(h, fresh.size);
      seenOut.current = out;
      const novel = new Set([...born.keys()].filter((h) => !from.has(h) && !back.has(h))); // 이번에 처음 생긴 commit (push, 이어받은 칸, 범위 안으로 다시 들어온 칸은 빼고)
      const came = new Map([...fresh.keys()].map((h) => [h, spots.get(h)!]));
      const fly = flights(came, from, shift, ANIM);
      seenSpot.current = spots;
      // 칸이 모두 제자리에 있는 섬(이름만 바뀜), 칸이 모두 읽는 범위 밖으로 밀려난 섬은 가라앉지 않음
      const gone = old ? old.islands.flatMap((x, i) => {
        const bare = at.has(x.name + x.local);
        return (bare && x.commits.every((h) => kept.has(h))) || x.commits.every(still) || x.commits.every((h) => drop.has(h)) ? [] : [{ key: x.name + x.local, isl: x, cells: old.cells[i], out: old.out, bare, far: old.far[i] }];
      }) : [];
      const pins = new Set(flags.map((f) => f.name + f.local));
      const unpinned = old ? old.flags.flatMap((f) => {
        if (pins.has(f.name + f.local)) return [];
        const w = where.get(old.islands[f.island].commits[f.index]), [x, y] = xy(w ? map.cells[w[0]][w[1]] : old.cells[f.island][f.index]);
        return [{ key: f.name + f.local, x, y, i: w ? w[0] : -1 }];
      }) : [];
      const tags = parseTags(tagRaw ?? '').flatMap((x) => { const w = where.get(x.hash); return w ? [{ name: x.name, island: w[0], index: w[1] }] : []; }); // 지도에 칸이 있는 tag 만
      const near = reached(list, commits, true) ?? new Set<string>(), far = islands.map((x) => !x.local && x.commits.every((h) => !near.has(h)));
      last.current = { commits, limited, own: extra.map(([h]) => h), islands, flags, tags, ...map, where, out, near, far, same: twins(commits), fresh, intro, moved, fly, kept, novel, gen: ++gen.current, gone, unpinned };
      for (const [x, o] of ren) setSel((s) => (s === o.name ? x.name : s)); // 고른 섬의 이름을 바꿔도 계속 고름
      setDrag(null); // 끌던 섬의 번호는 앞 자료의 것: 섬이 줄었으면 없는 섬을 그리게 됨
      setData(last.current);
    });
    return () => { off = true; };
  }, [repo, stamp, branch ? '' : head, look.gap, look.join]); // eslint-disable-line react-hooks/exhaustive-deps
  // 지도에 있는 commit 의 고친 줄 수를 최근 것부터 200개씩 읽음 (줄 수를 세는 git 은 느려 지도를 먼저 그리고 읽은 만큼 칠함).
  // 실패하면(내용을 그때그때 받는 저장소에서 이 PC에 없는 내용) 다음에 지도를 다시 읽을 때까지 멈춤: 모르는 칸은 가운데 진하기
  const [sized, setSized] = useState(0);
  useEffect(() => {
    if (!data) return;
    let off = false;
    const todo = [...data.where.keys()].filter((h) => !SIZES.has(h)).sort((a, b) => data.commits.get(b)!.at - data.commits.get(a)!.at);
    (async () => {
      for (let i = 0; i < todo.length && !off; i += 200) {
        const part = todo.slice(i, i + 200), out = await git([...SIZE_ARGS, ...part, '--'], true);
        if (out === null) return;
        readSizes(out, part, SIZES);
        if (!off) setSized((n) => n + 1);
      }
    })();
    return () => { off = true; };
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const shape = useMemo(() => (data ? shapes(data) : null), [data, look.sea]); // look.sea: 지도 세로 배율(TY)이 바뀜
  const hideCard = () => { window.clearTimeout(cardT.current); cardOn.current = false; card.current?.(null); };
  // 다시 읽으면(자동 fetch 등) 칸 카드, 이름표 띠, 끌던 섬을 지움: 섬 번호, 칸 순번으로 기억해 다른 commit, 섬을 가리킬 수 있음 (끌던 섬이면 다른 branch 를 merge).
  // 없어진 섬, commit 의 선택도 지움 (남겨 두면 같은 이름이 다시 생길 때 패널이 저절로 열림)
  useEffect(() => {
    hideCard(); lit.current?.(-1);
    if (down.current) { down.current = null; skip.current = true; }
    tapped.current = null;
    setDrag(null);
    if (!data) return;
    onTints(JSON.stringify(data.islands.map((x) => [x.name, colorOf(x)])));
    // 고른 commit 이 남았으면 고른 섬은 그 commit 의 섬 (지도 설정 join 을 바꾸거나 pull 하면 commit 이 원격 섬과 로컬 섬을 오감)
    const at = pick ? data.where.get(pick) : undefined;
    setSel((s) => (!s ? s : at ? data.islands[at[0]].name : data.islands.some((x) => x.name === s) ? s : null));
    setPick((p) => (p && data.where.has(p) ? p : null));
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoom = useZoom(shape?.box ?? null, filming);
  // 따라가는 카메라 (film.ts): 원격에 묻는 동안은 등대로, 장면이 시작되면(wait 가 있으면) 그 길로. 답이 온 뒤 잠깐 기다려도 새 칸이 없으면 돌아감
  const filmOn = () => has('film') && awake && !calmSea && !drag && !down.current && performance.now() - zoom.touched.current > 3000; // 방금 손으로 지도를 움직였으면 가만히 둠
  useEffect(() => {
    const h = homeAt.current;
    if ((busy !== 'fetch' && busy !== 'pull') || !h || !has('beam') || !filmOn()) return;
    zoom.track(() => (performance.now() < net.current.end + 1500 ? [h[0] + S * 1.5, h[1] - S * 1.5, S * 12] : null));
  }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const l = seaFx.current.list;
    if (l[0]?.wait && mute.current !== data?.gen) zoom.track(filmPath(l, S, MOOR));
  }, [data?.gen]); // eslint-disable-line react-hooks/exhaustive-deps
  // 포인터는 그대로인데 지도가 움직이면(미끄러지는 카메라, 창 크기 바꾸기) 칸 카드가 옛 칸을 가리키므로 지움 (다음에 움직이면 다시 뜸)
  useEffect(hideCard, [zoom.viewBox, zoom.px]); // eslint-disable-line react-hooks/exhaustive-deps
  const authors = useMemo(() => [...new Set([...(data?.commits.values() ?? [])].reverse().map((c) => c.author))], [data]);
  const color = useCallback((c: ICommit) => laneVar(authors.indexOf(c.author)), [authors]); // 작성자 색 (오래된 commit 부터 셈: 새 commit 이 와도 색이 그대로)
  const pickNow = useRef<(h: string) => void>(() => {});
  const onPick = useCallback((h: string) => pickNow.current(h), []); // 기록 줄 click (늘 같은 함수라 Rows 가 다시 그려지지 않음)
  const menuNow = useRef<(e: MouseEvent, h: string, f?: Flag) => void>(() => {});
  const onRowMenu = useCallback((e: MouseEvent, h: string, f?: Flag) => menuNow.current(e, h, f), []); // 기록 줄 우클릭 (같은 까닭으로 늘 같은 함수)
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
  // 고른 commit 의 줄이 기록 줄에서 가려져 있으면 보이게 (지도에서 칸을 누르거나 화살표로 옮겼을 때). 패널 안에서만 스크롤
  useEffect(() => {
    const box = list.current, el = pick ? box?.querySelector(`[data-h="${pick}"]`) : null;
    if (!box || !el) return;
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.top < b.top) box.scrollTop += r.top - b.top;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
  }, [pick, sel]);

  // commit 검색 (히스토리와 같은 묶음, 지도의 칸에서 찾음): 맞는 칸에 테두리, 맞는 칸이 없는 섬은 흐리게. Enter, ▼ 는 새것부터 차례로 그 칸을 고름
  // ponytail: 지도 밖의 더 오래된 commit 은 찾지 않음(limit 를 칸 수보다 크게 줘 "더 찾기"가 없음). 지도에 칸이 없어 고를 수 없으므로
  const all = useMemo(() => (data ? [...data.commits.values()] : []), [data?.commits]); // eslint-disable-line react-hooks/exhaustive-deps
  const order = useMemo(() => [...all].sort((a, b) => b.at - a.at).map((commit) => ({ commit })), [all]);
  const search = useCommitSearch({ repo, commits: all, rows: order, git, limit: all.length + 1, allBranches: true, selected: pick, select: (h) => { ctlNow.current?.at(h); }, reach: async () => false });
  const hits = data && search.active && search.matches.size ? search.matches : null; // 찾은 것이 없으면 흐리게 하지 않음 (히스토리와 같음)
  // 찾는 것이 있는 섬들: 브랜치 지도의 검색(이름)과 commit 검색을 함께 쓰면 둘 다 맞는 섬만
  const found = useMemo(() => {
    const named = data && foundOn(data.islands, [...data.flags, ...data.tags], find), hit = data && hits && new Set([...hits].flatMap((h) => { const w = data.where.get(h); return w ? [w[0]] : []; }));
    return named && hit ? new Set([...named].filter((i) => hit.has(i))) : hit || named;
  }, [data, find, hits]);
  const townWas = useRef<{ data: Data; head: string | null; theme: Theme; list: Thing[][] } | null>(null); // 마지막으로 센 마을 (자료, HEAD, 테마가 바뀔 때만 다시)
  const pinWas = useRef<{ data: Data; tags: boolean; list: Pin[] } | null>(null); // 바람에 펄럭일 깃발 (TownWind): 아래 지도 svg 의 branch 깃발, tag 깃발과 같은 자리, 같은 차례
  const bar = (body: ReactNode, end?: ReactNode) => !scene && <div className="@container flex-none pr-12 select-none"><div className="flex min-h-10.5 gap-2 @max-[220px]:flex-wrap">
    {onBack && <button type="button" data-back="" onClick={onBack} title={t('worktree 섬으로 돌아가기')} aria-label={t('worktree 섬으로 돌아가기')} className="ga-pill relative z-4 flex min-h-7.5 flex-none cursor-pointer items-center gap-1 self-start pr-3 pl-2 text-[12.5px] font-semibold text-ink hover:text-brand-dark"><ChevronIcon size={11} className="rotate-180" /><span className="@max-[420px]:hidden">{t('worktree 섬으로 돌아가기')}</span></button>}
    {body && <div className="ga-pill relative z-4 flex min-h-7.5 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 self-start px-3 text-[12.5px] text-gray @max-[220px]:order-last @max-[220px]:basis-full">{body}</div>}{end}</div></div>;
  if (!data || !shape) {
    return (
      <main className="flex min-w-0 flex-1 flex-col">
        {bar(null)}
        <div className="flex flex-1 items-center justify-center text-caption text-gray">{!scene && <span className="ga-pill flex items-center gap-2 px-3.5 py-1.5"><span className="fx-spin text-brand" />{t('불러오는 중…')}</span>}</div>
      </main>
    );
  }

  const { commits, islands, flags, cells, where } = data;
  const { px } = zoom;
  const u = (n: number) => n * px; // 화면 px → 지도 좌표
  // 표시는 화면 px 로 그리되, 칸이 작게 보이면 칸과 같이 줄어듦 (칸 크기 설정 tile 까지 따져 보이는 칸을 넘지 않게)
  const hu = (n: number) => u(n) * Math.min(1, (S * 0.5 * look.tile) / u(9)); // 칸 위 표시(HEAD, 깃발, merge 끝점, 고리): 칸이 고리(9px)보다 작게 보이면 고리, 점, 선이 칸과 같이 줄어듦
  // 섬 둘레 테두리, 띠: 칸 반지름이 9px 보다 작게 보이면 칸과 같이 가늘어짐 (바탕 땅은 칸 크기 설정과 상관없어 S 로).
  // 아래 한도 0.25: 현재 branch 테두리의 보라 부분이 화면 1px 아래로 내려가 안 보이지 않게
  const cu = (n: number) => u(n) * Math.max(0.25, Math.min(1, S / u(9)));
  const pos = (h: string) => { const [i, k] = where.get(h)!; return xy(cells[i][k]); };
  const nameAt = (i: number, k: number) => cellRef(islands, flags, data.near, i, k); // 칸의 branch (로컬 섬에 들어온 원격 commit 은 그 원격 branch)
  const refOf = (i: number, k: number): MapRef => { const b = nameAt(i, k); return { name: b.name === LONE ? '' : b.name, local: b.local, hash: islands[i].commits[k] }; };
  // 누른 칸 [섬, 순번]. 바탕 땅(섬마다 path 하나)의 틈이면 그 섬에서 누른 자리에 가장 가까운 칸. 이름표는 칸이 아님 (labelAt)
  const at = (e: MouseEvent): Pt | null => {
    const el = e.target as SVGGraphicsElement, d = el.dataset;
    if (d.i === undefined || d.label !== undefined) return null;
    const i = Number(d.i), m = d.k === undefined ? el.getScreenCTM()?.inverse() : null;
    if (!m) return d.k === undefined ? null : [i, Number(d.k)];
    const x = m.a * e.clientX + m.c * e.clientY + m.e, y = m.b * e.clientX + m.d * e.clientY + m.f;
    let k = 0, best = Infinity;
    cells[i].forEach((c, j) => { const [cx, cy] = xy(c), v = (cx - x) ** 2 + (cy - y) ** 2; if (v < best) { best = v; k = j; } });
    return [i, k];
  };
  // 이름표: 글자나 배지를 눌러도 data-label 을 단 이름표(현재 branch 는 g)로 침. 섬 없는 현재 branch 의 이름표면 SPOT
  const labelAt = (e: MouseEvent) => { const d = (e.target as Element).closest<SVGElement>('[data-label]')?.dataset; return d ? Number(d.i) : -1; };
  const newest = (i: number) => islands[i].tip ?? islands[i].commits.length - 1; // branch 끝의 순번
  const flagsAt = (i: number, k: number) => flags.filter((f) => f.island === i && f.index === k && f.name !== nameAt(i, k).name); // 그 칸의 branch 말고

  const selI = islands.findIndex((x) => x.name === sel);
  const island = islands[selI];
  // 새 자료를 처음 그릴 때 섬과 같이 생긴 그림은 그대로 두고, 그 뒤에 생긴 것만 섬의 미끄러짐 시각에 맞춤 (glideAt).
  const sync = (el: Element | null) => {
    const g = glideAt.current;
    if (!el?.matches('.fx-glide')) return; // getAnimations 는 스타일을 다시 셈: 맞출 움직임이 없으면 부르지 않음
    for (const a of el.getAnimations() as CSSAnimation[]) {
      if (a.animationName === 'fx-glide' && g.gen === data.gen) a.startTime = g.t;
    }
  };
  const spot = (pick && where.get(pick)) || null;
  const picked = spot && commits.get(pick!);
  // 좁은 창: 두 패널이 함께 열리면 나눠 쓰고(지도 자리 48px 은 남김), 나눌 자리도 없으면 commit 패널만 보임 (닫으면 branch 패널이 돌아옴)
  const solo = !!island && !!picked && room < 460, drawerMax = Math.floor(island && picked && !solo ? (room - 72) / 2 : room - 36); // 패널마다 사이 12px, 지도의 안쪽 여백 24px (둘 다 열리면 지도 24px 도)
  // 현재 branch: 자기 섬이 있으면 curI. 섬 없이 남의 칸에 깃발로만 있거나 HEAD 가 분리돼 있으면 그 칸(here)에 이름표를 따로 닮.
  // here = HEAD 가 서 있는 칸 ("여기"). 현재 branch 나 HEAD commit 이 지도에 없으면 null (표시 없음)
  const curI = islands.findIndex((x) => x.local && x.name === (branch || LONE));
  const wasI = was ? islands.findIndex((x) => x.local && x.name === was.name) : -1;
  const rim = look.sea ? S * 0.95 : S * 0.5; // 섬의 외곽선(단순한 지도면 바탕 땅) 굵기: 섬 둘레 띠는 이보다 굵게 그려 그 바깥으로 보이게
  // 현재 branch 섬의 테두리: 카툰 바다는 외곽선 바깥의 금테 (blink 면 은은하게 빛남). 단순한 지도는 진한 보라, 바탕 땅에서 canvas 틈만큼 떨어뜨림 (blink 면 보라 선만 깜빡임)
  const curLine = (i: number, blink = false, d = shape.land[i].hex) => look.sea ? (
    <path d={belt(d, themed)} stroke="#ffd23f" strokeWidth={rim + cu(12)} {...(blink ? { 'data-m': 'glow' } : {})} />
  ) : (
    <>
      <path d={shape.land[i].hex} stroke="var(--color-brand-dark)" strokeWidth={rim + cu(15)} className={blink ? 'fx-blink' : undefined} />
      <path d={shape.land[i].hex} stroke="var(--color-canvas)" strokeWidth={rim + cu(5.5)} />
    </>
  );
  const here = ((): Pt | null => {
    if (curI >= 0) return [curI, newest(curI)];
    const f = branch ? flags.find((x) => x.local && x.name === branch) : null;
    return f ? [f.island, f.index] : !branch && head ? where.get(head) ?? null : null;
  })();
  const curName = branch || LONE;
  const hereXY = here && xy(cells[here[0]][here[1]]);
  homeAt.current = hereXY;
  const headHash = here && islands[here[0]].commits[here[1]];
  if (has('decor') && (townWas.current?.data !== data || townWas.current.head !== headHash || townWas.current.theme !== theme)) townWas.current = { data, head: headHash, theme, list: townsOf(data, headHash, theme) };
  const towns = has('decor') ? townWas.current!.list : NO_TOWNS;
  if (pinWas.current?.data !== data || pinWas.current.tags !== has('tags')) pinWas.current = { data, tags: has('tags'), list: [
    ...flags.map((x) => ({ x, art: 'flag_head', dx: -S * 0.15, id: x.name + x.local })), ...(has('tags') ? data.tags.map((x) => ({ x, art: 'flag_tag', dx: S * 0.3, id: x.name })) : []),
  ].map(({ x, art, dx, id }) => { const [px0, y] = xy(cells[x.island][x.index]), hash = islands[x.island].commits[x.index]; return { key: `${art}:${id}:${hash}`, hash, art, x: px0 + dx, y }; }) };
  const spotTag = curI < 0 && hereXY ? { x: hereXY[0], y: hereXY[1], name: curName, detached: !branch, on: here[0] } : null;
  const mates = (picked ? data.same.get(picked.hash) ?? [] : []).filter((h) => where.has(h));
  const joined = (picked?.merged ?? []).filter((h) => where.has(h));
  const merges = shape.merges
    .map((m) => ({ ...m, strong: m.fi === selI || m.ti === selI || m.from === pick || m.to === pick }))
    .sort((a, b) => Number(a.strong) - Number(b.strong));

  // 패널에서 고른 commit 이 보이는 범위 밖이면 그 칸이 보이게 옮김. move false = 지도에서 누른 칸: 옮기지 않고, 옆 패널이 열려도 가려지지 않게만
  const show = (h: string, move = true) => { const [x, y] = pos(h); zoom.reveal(x, y, x, y, S * 2 + u(24), move); };
  // 위 줄의 현재 branch 를 누르면: 그 섬(또는 HEAD 칸)이 보이게 옮기고(안 들어가면 맞춰 확대) 그 섬을 고름
  const goHere = () => {
    if (!here) return;
    if (curI >= 0) { const l = shape.land[curI]; setSel(islands[curI].name); zoom.reveal(l.l, l.top, l.r, l.bot, S * 2 + u(24)); }
    else { setSel(islands[here[0]].name); setPick(islands[here[0]].commits[here[1]]); show(islands[here[0]].commits[here[1]]); }
  };
  const jump = (h: string) => { setSel(islands[where.get(h)![0]].name); setPick(h); show(h); };
  const flagOf = (name: string) => flags.find((f) => f.name === name);
  // 앱의 손잡이: 섬이면 고르고 그 섬이 보이게(안 들어가면 맞춰 확대), 섬 없이 남의 칸에 있는 branch 면 그 칸으로
  ctlNow.current = {
    go: (name) => {
      const j = islands.findIndex((x) => x.name === name), f = j < 0 ? flagOf(name) : undefined;
      if (j >= 0) { const l = shape.land[j]; setSel(name); setPick(null); zoom.reveal(l.l, l.top, l.r, l.bot, S * 2 + u(24)); return true; }
      if (f) { jump(islands[f.island].commits[f.index]); return true; }
      return false;
    },
    peek: (name) => {
      const j = name ? islands.findIndex((x) => x.name === name) : -1, f = name && j < 0 ? flagOf(name) : undefined;
      lit.current?.(j);
      ring.current?.(f ? islands[f.island].commits[f.index] : null);
    },
    at: (h) => { if (!where.has(h)) return false; jump(h); return true; },
    ring: (h) => { lit.current?.(-1); ring.current?.(h); },
    pick: () => pick,
    commit: (h) => {
      const c = commits.get(h), [refs, , tagRaw] = raw.current?.v ?? [];
      return c ? { parents: (c.parent ? 1 : 0) + c.merged.length, refs: [...parseRefs(refs ?? '').filter((r) => r.tip === h).map((r) => r.name), ...parseTags(tagRaw ?? '').filter((x) => x.hash === h).map((x) => `tag: ${x.name}`)] } : null;
    },
  };
  const toggle = (h: string) => { if (pick === h) setPick(null); else { setPick(h); show(h); } };
  // 패널의 값을 누르면 그 칸으로 가는 글자 (위 줄의 현재 branch 와 같은 모양)
  const go = (label: string, to: () => void) => (
    <button type="button" title={label} onClick={to} className="max-w-full cursor-pointer truncate text-left hover:text-brand-dark">{label}</button>
  );
  pickNow.current = toggle;
  menuNow.current = (e, h, f) => { e.preventDefault(); const [i, k] = where.get(h)!; onMenu(e, f ? { ...refOf(i, k), name: f.name, local: f.local } : refOf(i, k)); };
  const link = (title: string, list: string[]) => list.length > 0 && (
    <div className="px-3.5 py-2.5">
      <div className="pb-1 text-small font-semibold text-gray">{title}</div>
      {list.map((h) => (
        <div key={h} role="button" tabIndex={0} onClick={() => { ring.current?.(null); jump(h); }} onKeyDown={(e) => { if (e.key === 'Enter') jump(h); }}
          onMouseEnter={() => ring.current?.(h)} onMouseLeave={() => ring.current?.(null)}
          className="flex cursor-pointer gap-2 rounded-btn py-0.5 font-mono text-small hover:bg-fill">
          <span className="text-silver">{h.slice(0, 7)}</span>
          <span title={nameAt(...where.get(h)!).name} className="truncate text-tag">{nameAt(...where.get(h)!).name}</span>
        </div>
      ))}
    </div>
  );

  // 칸 카드: 가리킨 칸(바탕 땅 포함) 옆에 (자리는 Card 가 정함). 누르고 있거나 끄는 중에는 숨김
  // 처음에는 포인터가 250ms 머물러야 뜨고(지도를 가로지를 때 깜빡이지 않게), 뜬 뒤에는 칸을 옮겨 다니는 대로 바로 따라감
  const showCard = (h: Hover) => {
    window.clearTimeout(cardT.current);
    if (!h) { cardOn.current = false; card.current?.(null); }
    else if (cardOn.current) card.current?.(h);
    else cardT.current = window.setTimeout(() => { cardOn.current = true; card.current?.(h); }, 250);
  };
  const onHover = (e: PointerEvent<SVGGElement>) => {
    const p = at(e), r = box.current?.getBoundingClientRect();
    if (!p || !r || e.buttons || drag) { showCard(null); return; }
    showCard({ i: p[0], k: p[1], x: e.clientX - r.left, y: e.clientY - r.top });
  };
  // 끌어 놓기: 섬의 칸, 바탕 땅, 이름표를 왼쪽 버튼으로 누르고 6px 넘게 움직이면 그 섬(branch) 전체를 끔.
  // 다른 로컬 branch 의 섬 위에 놓으면 onBranchDrop (원격에만 있는 섬과 자기 섬은 받지 않음). 그 밖에 놓으면 아무 일 없음.
  // 가운데 버튼은 지도 옮기기(useZoom)라 끌기를 시작하지 않음. 바다 click 은 선택을 지움 (왼쪽 버튼으로 바다를 6px 넘게 끌었다 놓은 것은 click 이 아님)
  const svgPt = (e: PointerEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM()!.inverse();
    return [m.a * e.clientX + m.c * e.clientY + m.e, m.b * e.clientX + m.d * e.clientY + m.f];
  };
  const isleAt = (x: number, y: number) => { const i = document.elementFromPoint(x, y)?.closest<SVGElement>('[data-i]')?.dataset.i; return i === undefined ? -1 : Number(i) === SPOT && !branch && here ? here[0] : Number(i); }; // 분리된 HEAD 의 이름표는 그 칸의 섬으로
  const target = (src: number, j: number) => j >= 0 && j !== src && islands[j].local && islands[j].name !== LONE;
  const dragRef = !drag ? null : drag.k === null ? islands[drag.i] : nameAt(drag.i, drag.k), dragName = dragRef?.name ?? ''; // merge 할 branch: 끌기를 시작한 칸의 branch
  const dropOn = (j: number) => (!drag ? '' : j === SPOT ? branch : target(drag.i, j) ? islands[j].name : ''); // j 에 놓으면 받는 branch (받지 않으면 '')
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const p = at(e), l = labelAt(e);
    zoom.touch();
    showCard(null);
    skip.current = false;
    down.current = null;
    seaAt.current = e.button === 0 && !p && l < 0 ? [e.clientX, e.clientY] : null;
    if (zoom.panDown(e)) return;
    if (e.button !== 0 || (!p && l < 0) || islands[p ? p[0] : l].name === LONE) return; // 분리된 HEAD 의 섬은 merge 할 branch 가 아님
    const [ox, oy] = svgPt(e);
    down.current = { i: p ? p[0] : l, k: p ? p[1] : null, ox, oy, cx: e.clientX, cy: e.clientY };
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (zoom.panMove(e)) return;
    const d = down.current;
    if (!d || (!drag && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 6)) return;
    const [x, y] = svgPt(e);
    setDrag({ i: d.i, k: d.k, ox: d.ox, oy: d.oy, x, y, over: isleAt(e.clientX, e.clientY) });
    Object.assign(edge.current, { cx: e.clientX, cy: e.clientY, el: e.currentTarget });
    if (!edge.current.raf) edge.current.raf = requestAnimationFrame(() => tick.current());
  };
  // 가장자리 48px 안에서는 가까울수록 빠르게 (한 프레임에 많아야 12px) 옮기고, 끄는 섬의 자리를 새 범위로 다시 잼
  tick.current = () => {
    const g = edge.current, el = g.el, E = 48;
    g.raf = 0;
    if (!el || !drag) return;
    const r = el.getBoundingClientRect();
    const push = (v: number, lo: number, hi: number) => (v < lo + E ? v - lo - E : v > hi - E ? v - hi + E : 0) / 4;
    const vx = push(g.cx, r.left, r.right), vy = push(g.cy, r.top, r.bottom);
    if (!vx && !vy) return;
    zoom.nudge(vx, vy);
    const m = el.getScreenCTM()?.inverse();
    if (m) setDrag((d) => d && { ...d, x: m.a * g.cx + m.c * g.cy + m.e, y: m.b * g.cx + m.d * g.cy + m.f, over: isleAt(g.cx, g.cy) });
    g.raf = requestAnimationFrame(() => tick.current());
  };
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    const panned = zoom.panUp(e);
    if (panned) { if (panned === 'moved') skip.current = true; return; }
    const s = seaAt.current;
    if (s && Math.hypot(e.clientX - s[0], e.clientY - s[1]) > 6) skip.current = true; // 습관대로 바다를 끌어도 선택과 패널이 그대로
    down.current = null;
    if (!drag) return;
    setDrag(null);
    skip.current = true;
    const dst = dropOn(isleAt(e.clientX, e.clientY));
    letGo(!!dst);
    if (!dst) return;
    onBranchDrop(e, { src: dragName, local: !!dragRef?.local, dst, hash: drag.k === null ? null : islands[drag.i].commits[drag.k] });
  };
  const onClick = (e: MouseEvent) => {
    if (skip.current) { skip.current = false; return; }
    const p = at(e), l = labelAt(e);
    window.clearTimeout(clearT.current);
    if (e.detail > 1) return; // double click 의 둘째 click 은 고르지 않음 (onDouble)
    // 칸: 고르지 않은 섬이면 섬만 고르고, 고른 섬이면 그 commit
    if (p) {
      const h = islands[p[0]].commits[p[1]];
      if (sel === islands[p[0]].name) setPick(h);
      else { setSel(islands[p[0]].name); setPick(null); }
      show(h, false);
    }
    else if (l === SPOT) { if (headHash) { setSel(islands[where.get(headHash)![0]].name); setPick(headHash); show(headHash, false); } }
    else if (l >= 0) { const b = shape.land[l]; setSel(islands[l].name); setPick(null); zoom.reveal(b.l, b.top, b.r, b.bot, S * 2, false); }
    else clearT.current = window.setTimeout(() => { setSel(null); setPick(null); }, 250);
  };
  // double click 은 첫 click 이 누른 섬으로 침 (tapped, 1초 안. 지도와 옆 패널을 감싼 칸이 받음): 첫 click 이 연 패널이 그 자리를 덮으면 둘째 click 은 패널에 떨어짐. 그 click 은 패널에 주지 않음
  const firstTap = (e: MouseEvent) => (tapped.current && e.timeStamp - tapped.current.t < 1000 ? tapped.current.i : null);
  const onTap = (e: MouseEvent) => {
    const map = !!box.current?.contains(e.target as Node);
    if (e.detail === 1) tapped.current = map ? { i: at(e)?.[0] ?? labelAt(e), t: e.timeStamp } : null;
    else if (e.detail > 1 && !map && firstTap(e) !== null) e.stopPropagation();
  };
  // double click: 다른 branch 의 섬이면 그 branch 로 checkout (원격에만 있는 섬은 같은 이름의 로컬 branch 만들기. branch 지도의 double click 과 같음),
  // 현재 branch 의 섬(섬이 없으면 그 칸이 있는 섬)이면 그 섬에 맞춰 확대, 바다면 지도 전체로. 첫 click 이 연 칸의 commit 패널은 닫음 (그 칸을 보려던 것이 아님)
  const onDouble = (e: MouseEvent) => {
    const i = firstTap(e);
    if (i === null) return;
    window.clearTimeout(clearT.current);
    if (i === -1) { zoom.fitAll(); return; }
    setPick(null);
    if (list.current) list.current.scrollTop = 0; // 첫 click 이 그 줄까지 내린 기록 줄도 섬을 고른 처음처럼 맨 위로
    if (i !== SPOT && i !== curI) { onSwitch(islands[i].name, islands[i].local); return; }
    const b = shape.land[i === SPOT && here ? here[0] : i];
    if (b) zoom.frame(b.l, b.top, b.r, b.bot, S * 5);
  };
  // 끌기를 끝냄: 받는 섬이 있으면 사본이 그 자리에서 가라앉고, 없으면 제자리로 돌아감
  const letGo = (ok: boolean) => { if (drag) setDrop({ i: drag.i, x: drag.x, y: drag.y, ox: drag.ox, oy: drag.oy, s: shrink(drag.i), ok }); };
  // 끄는 사본의 배율: 화면에서 180px 를 넘는 섬은 누른 점을 중심으로 줄여 받을 섬들을 가리지 않게
  const shrink = (i: number) => { const b = shape.land[i]; return Math.min(1, (180 * px) / (Math.max(b.r - b.l, b.bot - b.top) + S * 2.5)); };
  const onLeave = () => { down.current = null; letGo(false); setDrag(null); };
  // 화살표 (STEP): 고른 commit 에서 그 섬을 따라 옮기고 칸이 보이게 (히스토리 화면의 화살표 이동과 같음)
  // Esc: 끌던 것(섬, 지도 옮기기)을 놓지 않고 취소, 아니면 오른쪽 패널, 그다음 왼쪽 패널을 닫음
  onKey.current = (e) => {
    if (!mapKey()) return;
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { // 메뉴 키: 고른 commit 의 우클릭 메뉴 (히스토리와 같음). 포커스가 있는 줄은 제 메뉴를 엶
      const b = spot && !document.activeElement?.closest('[data-h], [data-row]') && document.querySelector(`[data-i="${spot[0]}"][data-k="${spot[1]}"]`)?.getBoundingClientRect();
      if (spot && b) { e.preventDefault(); onMenu({ clientX: b.left + b.width / 2, clientY: b.bottom }, refOf(spot[0], spot[1])); }
      return;
    }
    const step = STEP[e.key];
    // 섬만 고르고 commit 은 고르지 않았으면 기록 줄의 맨 위(가장 새것, End 면 가장 옛것)부터.
    // 섬의 가장 오래된 commit 에서 더 옛것 쪽이면 갈라진 칸(첫 부모)으로 넘어감 (기록을 따라 섬을 건너감)
    if (step !== undefined && !drag && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
      let to: string | undefined = island?.commits[step === -Infinity ? 0 : island.commits.length - 1];
      if (spot) {
        const isl = islands[spot[0]], k = Math.min(isl.commits.length - 1, Math.max(0, spot[1] + step));
        to = k !== spot[1] ? isl.commits[k] : step < 0 && isl.parent >= 0 ? islands[isl.parent].commits[isl.fork] : undefined;
      }
      if (to) { e.preventDefault(); jump(to); }
      return;
    }
    if (e.key !== 'Escape') return;
    if (down.current || drag) { down.current = null; letGo(false); setDrag(null); skip.current = true; return; }
    if (zoom.panCancel()) return;
    if (pick) setPick(null);
    else if (sel) setSel(null);
  };
  const onContext = (e: MouseEvent) => {
    e.preventDefault();
    const p = at(e), l = labelAt(e);
    onMenu(e, p ? refOf(p[0], p[1]) : l >= 0 ? refOf(l, newest(l)) : l === SPOT && headHash ? { name: branch, local: true, hash: headHash } : undefined);
  };
  const aim = drag && target(drag.i, drag.over) ? drag.over : -1, dst = drag ? dropOn(drag.over) : ''; // 지금 놓으면 받는 섬, 받는 branch
  const hint = !drag ? null : dst ? t('{dst}에 {src} merge', { dst: short(dst), src: short(dragName) })
    : drag.over >= 0 && drag.over !== drag.i && !islands[drag.over].local ? t('원격 branch에는 merge할 수 없음') : t('다른 branch의 섬에 놓으면 merge');
  const dash = (a: number, b: number, f = 1) => `${u(a) * f} ${u(b) * f}`;
  // 다리와 merge 선 굵기: 화면 px 이되 칸에 맞춘 한도 (멀리서 굵은 선이 섬을 덮거나 점선이 뭉치지 않게). 다리 점선 간격도 같은 비율로
  const bridgeW = Math.min(u(4 * look.line), S * 0.6), bridgeF = bridgeW / u(4 * look.line), mergeW = Math.min(u(1.5 * look.line), S * 0.3);
  // 끄는 글자의 판 너비(화면 px). 오른쪽 끝을 넘으면 포인터 왼쪽에
  const hintW = drag && hint ? Math.max(textWidth(short(dragName)), textWidth(hint, LABEL - 1, 500)) + 20 : 0, flip = !!drag && drag.x + u(14 + hintW) > zoom.view[0] + zoom.view[2];

  // 카툰 바다의 배: 최근 merge 의 돛단배, 방금 생긴 merge 의 화물선 (지도를 처음 그릴 때 이미 있던 merge 는 빼고). merge 선을 끄거나 움직임 줄이기면 없음
  // ponytail: 돛단배는 merge commit 날짜로 최근 4개, 화물선은 한 번에 2척까지
  const sail = look.sea && look.merges && !calmSea;
  // 배는 몸통이 섬 칸에 걸치지 않는 구간(shape.hullOf)에서만 보임. 그런 구간이 없는 선(바다 구간이 몸통보다 짧은 선)에는 띄우지 않음
  const boatOf = (m: Shape['merges'][number], key: string, r: number) => ({ key, d: arc(m.a, m.b), sea: shape.hullOf(m.q, r), color: colorOf(islands[m.fi]), len: Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) });
  const afloat = (m: Shape['merges'][number], r: number) => { const L = qLen(m.q); return m.sea.some((s) => (s[3] - s[2]) * L > r * 2) && !!shape.hullOf(m.q, r); };
  const recent: Shape['merges'] = [];
  if (sail) for (const m of [...shape.merges].sort((a, b) => commits.get(b.to)!.at - commits.get(a.to)!.at)) {
    if (afloat(m, SAIL)) recent.push(m);
    if (recent.length >= 4) break;
  }
  // 원격에서 온 새 칸 (fetch, 자동 fetch: 아직 원격에만 있는 새 commit. pull: 현재 섬에 들어온 칸, 원격 섬에서 옮겨 오는 칸도): 섬마다 우편 비행기 한 대가 와서 상자를 떨어뜨리고, 상자가 놓일 때 그 섬의 새 칸들이 솟음.
  // 섬의 새 칸이 화면에 하나도 없으면 비행기 없이 바로 솟음. 새 commit 이 없으면 아무것도 오지 않음 (등대에 origin 이 답할 뿐)
  // ponytail: 한 번에 섬 3개까지, 나머지 섬의 칸은 바로 솟음
  const mail: Splash[] = [], mailLate = new Map<string, number>(), film = seaFx.current.gen !== data.gen && filmOn();
  if (seaFx.current.gen !== data.gen && (has('trips') || has('splash')) && !calmSea && !data.intro) {
    const pull = net.current.kind === 'pull' && performance.now() - net.current.end < 10000, by = new Map<number, string[]>();
    const mine = pull && here ? [...data.fresh.keys()].filter((h) => data.where.get(h)?.[0] === here[0]) : [];
    for (const h of pull ? (mine.some((x) => data.out?.has(x)) ? mine : []) : [...data.novel].filter((x) => data.where.has(x) && !data.near.has(x))) { const i = data.where.get(h)![0]; by.set(i, [...(by.get(i) ?? []), h]); }
    const v = zoom.view, posOf = (h: string) => { const w = data.where.get(h)!; return xy(cells[w[0]][w[1]]); };
    const drops: { to: string; hs: string[]; x: number; y: number }[] = [];
    for (const hs of by.values()) {
      const to = hs.sort((a, b) => data.where.get(b)![1] - data.where.get(a)![1]).find((h) => { const [x, y] = posOf(h); return film || (x > v[0] && y > v[1] && x < v[0] + v[2] && y < v[1] + v[3]); });
      if (to && drops.length < 3) drops.push({ to, hs, x: posOf(to)[0], y: posOf(to)[1] });
    }
    // 비행기는 보이는 범위 밖에서 옴: 카메라가 따라가면 지금이 아니라 카메라가 볼 범위 (하나면 비행기를 뒤쫓을 만큼 넓게)
    const [cx, cy, cw] = film && drops.length ? frameOf(drops, S) : [0, 0, 0], fw = drops.length > 1 ? cw * 1.2 : S * 44;
    const from: Box = film ? [cx - fw / 2, cy - fw / 3, fw, (fw * 2) / 3] : zoom.full, dot = film ? cw / 1000 : px, wait = film ? filmWait('fetch') : 0;
    for (const { to, hs, x, y } of drops) {
      const post = has('trips') ? postTo(x, y, from, dot, PX * look.tile) : undefined, at = 1300 + (post?.over ?? mail.length * 250);
      mail.push({ key: `${data.gen}:${to}`, kind: 'fetch', x, y, at, post, wait });
      hs.forEach((h, j) => mailLate.set(h, wait + at + Math.min(600, j * 40)));
    }
  }
  const brought = seaFx.current.gen !== data.gen ? new Set(mailLate.keys()) : seaFx.current.mail; // 비행기가 가져온 칸: merge 화물선, 물방울 장면은 따로 띄우지 않음
  const wait = film ? mail[0]?.wait ?? filmWait('merge') : seaFx.current.gen === data.gen ? seaFx.current.list[0]?.wait ?? 0 : 0; // 이번 회차의 장면을 늦추는 시간 (카메라가 따라가지 않으면 0)
  if (calmSea || !look.sea) mute.current = data.gen; // 움직임을 끄거나 단순한 지도로 바꾸면 이번 회차의 장면은 끝난 것으로 봄 (다시 켤 때 처음부터 돌지 않게)
  const ships = sail && !data.intro && mute.current !== data.gen ? shape.merges.filter((m) => data.novel.has(m.to) && !brought.has(m.to) && afloat(m, SHIP)).slice(0, 2).map((m) => ({ ...boatOf(m, `${data.gen}:${m.to}`, SHIP), ports: [shape.portOf(m, false)[2], shape.portOf(m, true)[2]], wait })) : [];
  const boats = recent.filter((m) => !ships.some((s) => s.key === `${data.gen}:${m.to}`)).map((m) => boatOf(m, m.from + m.to, SAIL)); // 화물선이 가는 길에는 돛단배를 겹쳐 띄우지 않음
  // 한 번짜리 장면 (움직임 시안): 자료를 새로 읽은 회차에 처음 생긴 칸마다. 원격에서 온 칸은 위의 우편, merge commit 이면 컨테이너와 색종이(화물선이 건너면 닿은 뒤에),
  // 그 밖은 물결과 물방울. 그 칸은 장면에 맞춰 늦게 솟고 등대는 그 뒤에 건너뜀. 날아오는 칸, 처음 그림, 움직임 줄이기는 빼고
  // ponytail: 한 번에 장면 3개까지 (낙하산 상자도). 나머지 새 칸은 지금의 솟아오름
  if (seaFx.current.gen !== data.gen) {
    const list = mail, late = mailLate;
    if (has('splash') && !calmSea && !data.intro) for (const h of data.novel) {
      const w = data.where.get(h);
      if (list.length >= 3) break;
      if (!w || data.fly.has(h) || late.has(h) || !data.near.has(h)) continue;
      const [x, y] = xy(cells[w[0]][w[1]]), key = `${data.gen}:${h}`, m = shape.merges.find((q) => q.to === h);
      const s: Splash = m ? { key, kind: 'merge', x, y, color: colorOf(islands[m.fi]), ...(has('trips') && ships.some((q) => q.key === key) ? { at: MOOR.rise, from: shape.portOf(m, true), sail: shape.portOf(m, false), dir: qDir(m.q, shape.portOf(m, true)[2]) } : { at: 700, from: [x - S * 2, y - S * 4] }) }
        : { key, kind: 'commit', x, y, at: 300 };
      list.push({ ...s, wait });
      late.set(h, wait + s.at);
    }
    seaFx.current = { gen: data.gen, list, late, mail: brought, end: performance.now() + Math.max(0, ...late.values()) + 600, was: seaFx.current.seas };
  }
  seaFx.current.seas = shape.seas;
  const held = look.sea ? seaFx.current.late : undefined, heldMs = (i: number) => Math.min(...islands[i].commits.map((h) => held?.get(h) ?? Infinity)); // 섬 i 의 늦게 솟는 칸들이 솟는 시각
  // 칸이 모두 늦게 솟는 섬의 다리, 이름표와 그 칸의 tag 깃발도 그때 나타남. 장면이 끝난 뒤에 새로 그려지는 것(확대, 표시 켜기)은 늦추지 않음
  const fresh = performance.now() < seaFx.current.end ? held : undefined, lateIsle = (i: number) => (fresh?.size && islands[i].commits.every((h) => fresh.has(h)) ? lateBy(heldMs(i)) : undefined);
  // 바다 생물이 피할 점들 (나올 때 한 번만 셈): 돛단배의 뱃길(칸 반지름마다 한 점), 해역 이름, 그려진 이름표 (화면 px 크기라 배율마다 다름)
  const lifeKeep = () => [
    ...recent.flatMap((m) => { const n = Math.ceil(qLen(m.q) / S); return Array.from({ length: n + 1 }, (_, j) => qAt(m.q, j / n)); }),
    ...shape!.names.map((p) => [p.x, p.y]),
    ...[...(box.current?.querySelectorAll<SVGRectElement>('rect[data-label], [data-current-label] rect') ?? [])].flatMap((e) => dots(e.getBBox())),
  ];
  const lateMine = look.sea && curI >= 0 ? islands[curI].commits.map((h) => seaFx.current.late.get(h)) : [], lateMs = Math.min(...lateMine.map((x) => x ?? Infinity));
  const lateRim = lateMs < Infinity ? { ms: lateMs, d: outline(cells[curI].filter((_, k) => lateMine[k] === undefined)) } : null;
  const headLate = here ? seaFx.current.late.get(islands[here[0]].commits[here[1]]) : undefined;
  // 새 칸에 상자가 놓이는 장면이면 상자가 치워질 때 건너감
  const headOn = headLate === undefined ? undefined : seaFx.current.list.find((s) => s.key === `${data.gen}:${headHash}`), clear = headOn?.sail ? MOOR.fade - MOOR.rise + 100 : headOn?.kind === 'fetch' ? 1300 : 500;
  const hop = { t0: performance.now(), late: !awake || calmSea ? -1 : headLate === undefined ? 0 : headLate + clear }; // 등대와 그 불빛이 새 HEAD 칸으로 건너기: 이번 그리기의 시각과 그때부터 시작까지 (ms). 둘이 같은 값을 써야 어긋나지 않음
  // merge 선 (카툰 바다면 섬 아래의 뱃길)
  const mergeInner = (
    <g stroke={look.sea ? 'var(--sea-foam)' : 'var(--color-ink)'} strokeWidth={mergeW} className="fx-fade">
      {/* 방금 생긴 merge commit 의 선: 들어온 commit 에서 merge commit 쪽으로 그려지고 끝점이 박힘. 고른 섬의 선이 아니어도 진하게 그려진 뒤 흐려짐 (fx-lit) */}
      {look.merges && merges.map((m) => {
        const born = data.novel.has(m.to);
        return (
          <g key={m.from + m.to} opacity={m.strong ? (look.sea ? 0.95 : 0.75) : look.sea ? 0.45 : 0.14} className={born ? 'fx-lit' : undefined}>
            <path d={look.sea ? m.wet : arc(m.a, m.b)} pathLength={born ? 1 : undefined} className={born ? 'fx-path fx-draw' : 'fx-path'} />
            <circle cx={m.b[0]} cy={m.b[1]} r={hu(2.5 * look.line)} fill={look.sea ? 'var(--sea-foam)' : 'var(--color-ink)'} stroke="none" className={born ? 'fx-move fx-pin' : 'fx-move'} style={born ? { animationDelay: '600ms' } : undefined} />
          </g>
        );
      })}
    </g>
  );
  const seaAr = Math.round((zoom.full[2] / zoom.full[3] || 1) * 4) / 4; // 창 비율 (물결을 두는 범위)
  // 섬 아래의 바다 (카툰 바다의 물결, 얕은 바다와 물거품, 현재 branch 테두리). 카툰 바다면 지도 svg 아래의 따로 합성되는 svg(over) 들에 (움직이는 층이
  // 멈춘 층을 함께 다시 칠하지 않게), 끄면 지도 svg 안에. 배, 비행기, 한 번짜리 장면, 구름은 지도 svg 위의 svg 하나에
  const wave = (still: boolean) => has('waves') && <SeaBack box={shape.box} pts={shape.pts} ar={seaAr} out={ZOOM_OUT * 1.6} still={still} />;
  const calm = wave(true), waves = wave(false);
  const lap = has('foam') && islands.length <= SEA_LOOP && data.where.size <= ANIM; // 물거품이 움직임 (작은 지도만)
  const shallow = <Shallows shape={shape} data={data} sea={look.sea} foam={has('foam')} loop={lap} late={look.sea ? seaFx.current.late : undefined} />;
  const rims = (
    <>
      {/* 현재 branch 의 섬: 늘 깜빡이는 진한 보라 테두리. 바탕 땅에서 canvas 틈만큼 떨어뜨려, 안쪽의 고른 섬, 놓을 섬 띠와 함께 보임 */}
      {curI >= 0 && (
        <g key={islands[curI].name + glideOf(data, curI).key} ref={sync} data-current-outline={islands[curI].name} pointerEvents="none" fill="none" strokeLinejoin="round"
          className={glideOf(data, curI).cls || 'fx-fade'} style={glideOf(data, curI).vars}>
          {/* 새 칸이 늦게 솟으면 테두리도 그때 새 모양으로 (그 전에는 옛 둘레) */}
          {lateRim ? <>{curLine(curI, awake, lateRim.d)}<g key={data.gen} className="fx-fade" style={lateBy(lateRim.ms)}>{curLine(curI, awake)}</g></> : curLine(curI, awake)}
        </g>
      )}
      {/* checkout 으로 떠난 섬의 테두리: 잠깐 남아 사라짐 */}
      {wasI >= 0 && wasI !== curI && <g key={was!.n} className="fx-out" pointerEvents="none" fill="none" strokeLinejoin="round">{curLine(wasI)}</g>}
    </>
  );
  const seas = <Seas shape={shape} data={data} sea={look.sea} late={held} was={seaFx.current.was} />;
  const under = <>{seas}{calm}{waves}{shallow}{rims}</>;
  // 겹친 svg 하나마다 창 크기의 메모리가 들어, 멈춘 그림은 하나로 (물결은 얕은 바다와 겹치지 않아 위에 두어도 같은 그림)
  const sheets = lap ? [<>{seas}{calm}</>, waves, shallow, rims] : [<>{seas}{calm}{shallow}</>, waves, rims];
  const over = (kids: ReactNode) => (
    <svg data-sea-over="" viewBox={zoom.viewBox} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 size-full origin-top-left overflow-visible will-change-transform">{kids}</svg>
  );
  // 카툰 바다의 이름표와 끌기 표시는 배와 구름에 가리지 않게 그 위의 층(lid)에 그림. React 의 이벤트는 portal 을 넘어 지도 svg 로 올라가므로 누르기, 끌기는 그대로
  const lift = (kids: ReactNode) => (look.sea ? lid && createPortal(over(<g pointerEvents="auto" className="cursor-default">{kids}</g>), lid) : kids);
  // 가리킨 칸의 고리, 고른 칸의 고리와 같은 변경의 칸으로 잇는 선: 카툰 바다면 마을을 그리는 canvas 위의 svg 에, 아니면 지도 svg 안에
  const ringOn = <Ring data={data} api={ring} f={1.02} width={hu(2.2)} />;
  // commit 검색에 맞는 칸의 테두리: 히스토리의 일치 줄과 같은 색
  const hitsOn = hits && <g pointerEvents="none" fill="none" stroke="var(--color-warn)" strokeWidth={hu(2.4)} strokeLinejoin="round" className="fx-fade">{[...hits].map((h) => { const w = where.get(h); if (!w) return null; const [x, y] = xy(cells[w[0]][w[1]]); return <polygon key={h} points={hexPoints(x, y, 1.02)} />; })}</g>;
  const spotOn = (
    <>
      {spot && mates.map((h) => {
        const a = xy(cells[spot[0]][spot[1]]), b = pos(h);
        return (
          <g key={h} stroke="var(--color-warn)" strokeDasharray={dash(3, 2.4)}>
            <path d={line(a, b)} strokeWidth={u(1.6)} />
            <polygon points={hexPoints(b[0], b[1], 0.96)} strokeLinejoin="round" strokeWidth={hu(1.8)} />
          </g>
        );
      })}
      {spot && (
        <g key={pick + glideOf(data, spot[0]).key} ref={sync} className={glideOf(data, spot[0]).cls} style={glideOf(data, spot[0]).vars}>
          <polygon points={hexPoints(...(xy(cells[spot[0]][spot[1]]) as Pt), 0.96)} stroke="var(--color-ink)" strokeWidth={hu(5.5)} strokeLinejoin="round" />
          <polygon className="fx-ping" points={hexPoints(...(xy(cells[spot[0]][spot[1]]) as Pt), 0.96)} stroke="var(--color-warn)" strokeWidth={hu(2.4)} strokeLinejoin="round" />
        </g>
      )}
    </>
  );
  const mergeLines = look.sea ? <g fill="none" strokeLinecap="round" pointerEvents="none">{mergeInner}</g> : mergeInner;
  return (
    <main className="flex min-w-0 flex-1 flex-col">
      {bar(<>
        <button type="button" data-current-branch={curName} disabled={!here} onClick={goHere} title={here ? undefined : t('지도에 없음')}
          className="flex min-w-0 items-center gap-1.5 rounded-btn text-ink enabled:cursor-pointer enabled:hover:text-brand-dark disabled:text-silver">
          {branch ? (
            <>
              <span title={curName} className="truncate font-semibold">{short(curName)}</span>
              <Badge variant="brand" className="flex-none">{t('현재')}</Badge>
            </>
          ) : <Badge variant="brand" className="flex-none">{curName}</Badge> /* HEAD 분리: "detached HEAD" 가 곧 표시 (현재 배지 없음) */}
        </button>
        <span>{tc('목록', 'branch')} <b className="font-semibold text-ink">{num(islands.length + flags.length - Number(islands[curI]?.name === LONE))}</b></span>
        <span>{tc('목록', 'commit')} <b className="font-semibold text-ink">{num(commits.size)}</b></span>
        {data.limited && <span className="text-silver">{t('최근 commit {n}개 기준', { n: num(MAX_LOG) })}</span>}
      </>, findAt === undefined && <div className="relative z-5 flex min-h-7.5 min-w-8 flex-1 items-center self-start"><FindBar search={search} simple pill count={all.length} selected={pick} /></div>)}{/* 위 줄은 좁아 심플 화면의 묶음(좁으면 돋보기 하나로 접힘)을 씀 */}
      {findAt && createPortal(<FindBar search={search} simple count={all.length} selected={pick} />, findAt)}

      <div ref={roomRef} className="relative flex min-h-0 flex-1" onClickCapture={onTap} onDoubleClick={onDouble}>
        <Drawer open={!!island && !solo} side="left" max={drawerMax}>
          {island && (
            <>
              <Head kind={t('branch')} title={island.name} onClose={() => setSel(null)} />
              {/* 갈라진 곳, 마지막 commit 을 누르면 그 칸으로 (갈라진 섬의 그 칸, 이 섬의 바닷가 칸) */}
              <Stats items={[
                [tc('목록', 'commit'), num(island.commits.length)],
                [t('갈라진 곳'), islands[island.parent] ? go(islands[island.parent].name, () => jump(islands[island.parent].commits[Math.min(island.fork, islands[island.parent].commits.length - 1)])) : '-'],
                [t('마지막 commit'), go(fmtDate(commits.get(island.commits[newest(selI)])!.at), () => jump(island.commits[newest(selI)]))],
              ]} />
              {/* key: 다른 섬을 고르면 맨 위(가장 새것)부터 */}
              <div key={island.name} ref={list} className="relative min-h-0 flex-1 overflow-y-auto py-1.5 pr-1">
                <Rows data={data} i={selI} pick={pick} onPick={onPick} onMenu={onRowMenu} ring={ring} color={color} />
              </div>
            </>
          )}
        </Drawer>

        {/* svg 는 따로 합성되는 층(will-change): 옮기고 키우는 동안 transform 만 바뀜. 범위 밖도 그려(overflow-visible) 옮길 때 가장자리가 비지 않고, 지도 칸이 자름 */}
        {/* 심플 섬은 칸 밖을 자름(overflow-clip): 창보다 넓게 깐 빈 칸(rect)이 위 줄과 목록을 덮어 누를 수 없게 됨. 카툰 바다는 화면 틀이 isle:z 로 위에 있어 판 아래로 바다가 이어짐 */}
        {/* 처음에는 지도가 통째로 떠오름 (fx-isle). 다 떠오르면 떼어, 그 뒤에 생기는 표시는 저마다의 효과로 */}
        <div ref={box} data-sea={look.sea ? look.sky : undefined} style={!themed || !look.sea ? undefined : ({ '--land': THEMES[theme].g, '--sea-sand': THEMES[theme].rim, '--cliff1': THEMES[theme].c1, '--cliff2': THEMES[theme].c2, '--dye': 0.25 } as CSSProperties)} className={`relative z-0 min-w-0 flex-1 p-3 ${look.sea ? '' : 'overflow-clip'} ${data.intro ? 'fx-isle' : ''}`} onContextMenu={onContext}
          onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove('fx-isle'); }}>
          {look.sea && islands.length > 0 && sheets.map((x, j) => <div key={j} className="pointer-events-none absolute inset-3">{over(x)}</div>)}
          {islands.length ? (
            <svg ref={zoom.ref} viewBox={zoom.viewBox} onWheel={(e) => { showCard(null); zoom.onWheel(e); }} className={`block size-full origin-top-left overflow-visible select-none will-change-transform ${look.sea ? 'relative ' : ''}${drag ? 'cursor-grabbing [&_*]:cursor-grabbing' : zoom.cursor}`} preserveAspectRatio="xMidYMid meet"
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onLostPointerCapture={zoom.panUp} onPointerLeave={onLeave}
              onClick={onClick} {...zoom.noMiddle}>
              {/* 판과 판 사이로 보이는 바다도 지도: 창 전체보다 넓게 깐 빈 칸이 휠, 옮기기, 우클릭을 받음 */}
              <rect x={zoom.full[0] - zoom.full[2]} y={zoom.full[1] - zoom.full[3]} width={zoom.full[2] * 3} height={zoom.full[3] * 3} fill="none" pointerEvents="all" />
              {look.sea && <SeaDefs ships />}
              {has('decor') && <PlanetDefs theme={theme} />}
              {!look.sea && under}
              {look.names && <Seas shape={shape} data={data} sea={look.sea} names late={held} was={seaFx.current.was} />}
              {look.sea && mergeLines}
              {look.forks && <>
                <g fill="none" stroke={look.sea ? 'var(--sea-foam)' : 'var(--color-gray)'} strokeWidth={bridgeW} strokeDasharray={dash(2 * look.line, 8 * look.line, bridgeF)} strokeLinecap="round" pointerEvents="none" className="fx-fade">
                  {/* 고른 섬의 다리(갈라져 나온 곳, 거기서 갈라져 나간 섬)는 진하게. 원격 해역 섬의 다리(본섬까지 길어짐)는 평소에 흐리게. 새 섬의 다리는 스며듦 (fx-fade 는 처음 그릴 때만 돎) */}
                  {shape.land.flatMap((l, i) => l.bridge.map((q, j) => {
                    const lit = selI >= 0 && (i === selI || islands[i].parent === selI);
                    return <path key={`${islands[i].name}${islands[i].local}:${j}`} d={quad(q)} strokeDashoffset={q[6]} className="fx-path fx-fade" style={lateIsle(i)} stroke={lit ? 'var(--on-sky)' : undefined} opacity={!lit && !islands[i].local ? 0.5 : undefined} />;
                  }))}
                </g>
                {/* 갈라진 commit 표시: 다리가 닿는 부모 섬의 칸에 고리 (어느 commit 에서 갈라져 나갔는지). 원격 섬의 고리는 그 다리처럼 평소에 흐리게. 칸이 모두 늦게 솟는 섬의 고리는 그때 나타남 */}
                <g fill="none" stroke="var(--on-sky)" strokeWidth={hu(1.8)} pointerEvents="none" className="fx-fade">
                  {shape.land.map((l, i) => {
                    const late = !!held?.size && islands[i].commits.every((h) => held.has(h));
                    return l.fork && <circle key={`${islands[i].name}${islands[i].local}:fork${late ? data.gen : ''}`} cx={l.fork[0]} cy={l.fork[1]} r={hu(7)} className={late ? 'fx-fade' : 'fx-path'} style={late ? lateBy(heldMs(i)) : undefined} opacity={!islands[i].local && !(selI >= 0 && (i === selI || islands[i].parent === selI)) ? 0.5 : undefined} />;
                  })}
                </g>
              </>}
              <Outline shape={shape} api={lit} width={rim + cu(3.4)} themed={themed} />
              {data.gone.map((g) => {
                // pull: 비행기가 상자로 옮겨 올 칸은 상자가 놓일 때까지 원격 섬에 남아 있다가 함께 가라앉음
                const moved = look.sea ? g.isl.commits.filter((h) => seaFx.current.late.has(h)) : [], ms = Math.min(...moved.map((h) => seaFx.current.late.get(h)!));
                return (
                <g key={g.key + data.gen} className="fx-gone" pointerEvents="none" style={{ ['--c' as string]: colorOf(g.isl), animationDelay: moved.length ? `${ms}ms` : undefined }} opacity={g.far ? 0.45 : 1}>
                  {land(g.isl, -1, g.cells, g.out, { hide: moved.length ? new Set([...data.kept].filter((h) => !moved.includes(h))) : data.kept, bare: g.bare && !moved.length, tile: look.tile, themed, sea: look.sea && { shine: false, loop: false } })}
                </g>
                );
              })}
              {/* 고른 섬(앱 테마가 아니라 하늘에 맞춘 색 --on-sky)과 끌어다 놓을 섬(그 색 테를 두른 보라)의 둘레 띠: 바탕 땅보다 조금 넓게 먼저 그림 */}
              {islands.map((_, i) => (i === aim || i === selI) && (
                <g key={i + glideOf(data, i).key} ref={sync} data-drop-target={i === aim ? islands[i].name : undefined} className={glideOf(data, i).cls || 'fx-fade'} style={glideOf(data, i).vars}
                  pointerEvents="none" fill="none" stroke={i === aim ? 'var(--color-brand)' : 'var(--on-sky)'} strokeWidth={rim + cu(3.4)} strokeLinejoin="round">
                  {i === aim && <path d={belt(shape.land[i].hex, themed)} stroke="var(--on-sky)" strokeWidth={rim + cu(7)} />}
                  <path d={belt(shape.land[i].hex, themed)} />
                </g>
              ))}
              <g className="cursor-pointer" onPointerMove={onHover} onPointerLeave={() => showCard(null)}>
                {/* 섬 가장자리에서 화면 12px 까지는 그 섬을 누른 것으로 침 (섬과 이름표 사이 틈, 작게 보이는 섬). 모든 섬 아래에 깔아 옆 섬의 칸을 가리지 않음 */}
                {shape.land.map((l, i) => <path key={`${islands[i].name}${islands[i].local}:hit`} data-i={i} d={l.hex} fill="none" strokeWidth={24} vectorEffect="non-scaling-stroke" pointerEvents="stroke" />)}
                <Tiles data={data} busy={busy} dim={drag ? drag.i : null} found={found} tile={look.tile} sea={look.sea} late={held} towns={towns} themed={themed} sized={sized} />
              </g>
              {!look.sea && ringOn}
              {!look.sea && hitsOn}
              <g fill="none" strokeLinecap="round" pointerEvents="none">
                {!look.sea && mergeLines}
                {!look.sea && spotOn}
              </g>
              <g pointerEvents="none">
                {/* 다른 branch 가 가리키는 칸의 흰 점: 새로 생기면 박히듯 나타나고(처음 열 때는 섬이 떠오른 뒤), branch 가 옮기면 미끄러지고, 없어지면 오므라듦 */}
                {data.unpinned.map((f) => {
                  const g = glideOf(data, f.i);
                  return (
                    <g key={f.key + data.gen} className={g.cls} style={g.vars}>
                      <circle cx={f.x} cy={f.y} r={hu(3.5)} fill="var(--color-surface)" stroke="var(--color-ink)" strokeWidth={hu(1.3)} className="fx-unpin" />
                    </g>
                  );
                })}
                {flags.map((f) => {
                  const [x, y] = xy(cells[f.island][f.index]);
                  // 카툰 바다: 칸에 꽂힌 노란 깃발
                  if (look.sea) return (
                    <g key={f.name + f.local + islands[f.island].commits[f.index]} data-town="pin" transform={`translate(${x} ${y})`}>
                      <g className="fx-pin" style={{ animationDelay: `${seaFx.current.late.get(islands[f.island].commits[f.index]) ?? 0}ms` }}>
                        <use href="#sea-flag" transform={`translate(${-S * 0.15} 0) scale(${PX * look.tile})`} />
                      </g>
                    </g>
                  );
                  return <circle key={f.name + f.local} cx={x} cy={y} r={hu(3.5)} fill="var(--color-surface)" stroke="var(--color-ink)" strokeWidth={hu(1.3)} className="fx-move fx-pin" />;
                })}
                {/* tag 깃발: branch 깃발(노랑)과 달리 하늘색, 같은 칸이면 조금 오른쪽. 카툰 바다는 켠 층(tags)만, 단순한 지도는 층 스위치가 없어 늘 tag 색 점 */}
                {(has('tags') || !look.sea) && data.tags.map((x) => {
                  const [px0, py0] = xy(cells[x.island][x.index]);
                  if (!look.sea) return <circle key={x.name} cx={px0 + S * 0.3} cy={py0} r={hu(3.5)} fill="var(--color-tag)" stroke="var(--color-ink)" strokeWidth={hu(1.3)} className="fx-move fx-pin" />;
                  return (
                    <g key={x.name} data-town="pin" transform={`translate(${px0} ${py0})`}>
                      <g className="fx-pin" style={{ animationDelay: `${fresh?.get(islands[x.island].commits[x.index]) ?? 0}ms` }}>
                        <use href="#sea-tag" transform={`translate(${S * 0.3} 0) scale(${PX * look.tile})`} />
                      </g>
                    </g>
                  );
                })}
                {/* HEAD 칸 ("여기"): 진한 보라로 채운 점과 고리 (깃발보다 크고 색이 다름). HEAD 가 옮기면 새 칸으로 미끄러지고 그 자리에서 물결이 세 번 퍼짐 */}
                {hereXY && !look.sea && (
                  <g data-head={curName} className="fx-fade">
                    <circle cx={hereXY[0]} cy={hereXY[1]} r={S * 0.5 * look.tile} fill="none" stroke="var(--color-brand)" strokeWidth={hu(2)} className="fx-here" key={here!.join()} />
                    <circle cx={hereXY[0]} cy={hereXY[1]} r={S * 0.5 * look.tile} fill="none" stroke="var(--color-brand-dark)" strokeWidth={hu(2.4)} className="fx-move" />
                    <circle cx={hereXY[0]} cy={hereXY[1]} r={hu(4.5)} fill="var(--color-brand-dark)" stroke="var(--color-canvas)" strokeWidth={hu(1.5)} className="fx-move" />
                  </g>
                )}
              </g>
              {/* 이름표는 아래쪽 범례 줄(약 34px)에는 놓지 않음 (범례에 가려지지 않게) */}
              {look.names && lift(<Labels data={data} shape={shape} px={px} view={[zoom.view[0], zoom.view[1], zoom.view[2], zoom.view[3] - u(34)]} cur={curI} sel={selI} spot={spotTag} onHover={(i) => lit.current?.(drag ? -1 : i)} found={found} was={labelWas} sea={look.sea} late={lateIsle} />)}
              {drop && cells[drop.i] && (
                <g pointerEvents="none" className={drop.ok ? 'fx-sink' : 'fx-return'}
                  style={{ ['--x' as string]: `${drop.x}px`, ['--y' as string]: `${drop.y}px`, ['--s' as string]: drop.s, ['--nx' as string]: `${-drop.ox}px`, ['--ny' as string]: `${-drop.oy}px` }}
                  onAnimationEnd={() => setDrop(null)}>
                  <Ghost cells={cells[drop.i]} color={colorOf(islands[drop.i])} tile={look.tile} />
                </g>
              )}
              {/* 끌기 표시: 섬의 반투명한 사본이 포인터를 따라가고, 그 옆에 branch 이름과 지금 놓으면 할 일 (받는 섬 위면 보라) */}
              {drag && lift(
                <g pointerEvents="none" data-drag-ghost={islands[drag.i].name}>
                  <g transform={`translate(${drag.x} ${drag.y}) scale(${shrink(drag.i)}) translate(${-drag.ox} ${-drag.oy})`}><Ghost cells={cells[drag.i]} color={colorOf(islands[drag.i])} tile={look.tile} /></g>
                  {/* 범례, 위 줄과 같은 판 (ga-pill) */}
                  <g transform={`translate(${drag.x + u(flip ? -14 - hintW : 14)} ${drag.y}) scale(${px})`}>
                    <rect y={-28} width={hintW} height={44} rx={12} fill="var(--color-surface)" stroke="var(--ol)" strokeWidth={2} />
                    <text x={10} y={-10} fontSize={LABEL} fill="var(--color-ink)" className="font-semibold">{short(dragName)}</text>
                    <text data-hint="" x={10} y={6} fontSize={LABEL - 1} fill={dst ? 'var(--color-brand-dark)' : 'var(--color-gray)'} className="font-medium">{hint}</text>
                  </g>
                </g>
              )}
            </svg>
          ) : <div className="flex size-full items-center justify-center text-caption text-gray"><span className="ga-pill px-3.5 py-1.5">{logBad ? t('commit 목록을 읽지 못했습니다.') : head ? t('지도에 표시할 branch가 없습니다') : t('아직 commit이 없습니다. 첫 commit을 만들면 섬이 생깁니다.')}</span></div>}
          {has('decor') && !calmSea && islands.length > 0 && <TownWind box={box} towns={towns} pins={pinWas.current!.list} hashOf={(i, k) => islands[i].commits[k]} at={(i, k) => xy(cells[i][k])} f={look.tile}
            gen={data.gen} list={mute.current === data.gen ? [] : seaFx.current.list} late={fresh ?? new Map()} head={{ hash: headHash ?? null, xy: hereXY, leave: fresh ? hop.late : -1 }} filming={filming} />}
          {look.sea && islands.length > 0 && (
            <div className="pointer-events-none absolute inset-3">
              {over(<>
                {/* 마을(TownWind)보다 위: 가리킨 칸과 고른 칸의 고리, 등대 */}
                {ringOn}
                {hitsOn}
                <g fill="none" strokeLinecap="round">{spotOn}</g>
                {hereXY && <g className="fx-fade"><Lighthouse x={hereXY[0]} y={hereXY[1]} f={look.tile} name={curName} {...hop} /></g>}
                {hereXY && has('beam') && <g className="fx-fade"><Lighthouse beam x={hereXY[0]} y={hereXY[1]} f={look.tile} ask={calmSea ? 0 : ask} {...hop} /></g>}
                {/* 늦게 솟는 칸의 날개와 연기는 그 섬(j)의 칸들이 솟을 때 나타나게 따로 */}
                {has('decor') && [-1, ...(held?.size ? islands.flatMap((_, i) => (heldMs(i) < Infinity ? [i] : [])) : [])].map((j) => <g key={j < 0 ? j : `${j}:${data.gen}`} {...(j >= 0 && { className: 'fx-fade', style: lateBy(heldMs(j)) })}><TownLife towns={held?.size ? towns.map((ts, i) => (j < 0 || i === j ? ts.filter((x) => held.has(islands[i].commits[x.k]) === j >= 0) : [])) : towns} at={(i, k) => xy(cells[i][k])} f={look.tile} fps={look.fps} view={zoom.full} px={px} smoke={!calmSea} wrap={(i, kids) => {
                  const g = glideOf(data, i);
                  return <g key={islands[i].name + islands[i].local + g.key} ref={sync} className={g.cls} style={g.vars}><g className="fx-op" opacity={fadeOf(data, i, drag ? drag.i : null, found)}>{kids}</g></g>;
                }} /></g>)}
                <SeaLife on={has('decor') && awake && !calmSea} busy={!!busy} view={zoom.view} px={zoom.px} cells={shape.pts} lanes={lifeKeep} />
                {sail && has('boats') && <Boats list={boats} f={1} />}
                {has('trips') && !calmSea && <Trips busy={busy} ships={ships} view={zoom.full} home={hereXY} sea={shape.seaOf} f={1} />}
                {has('beam') && !calmSea && <Reply answer={answer} view={zoom.full} />}
                {(has('splash') || has('trips')) && !calmSea && <Splashes list={mute.current === data.gen ? [] : seaFx.current.list} f={look.tile} />}
              </>)}
            </div>
          )}
          {look.sea && islands.length > 0 && has('clouds') && <div className="pointer-events-none absolute inset-3">{over(<SeaClouds box={shape.box} o={Math.min(0.8, Math.max(0.25, Math.round((1.35 - S / zoom.px / 44) * 20) / 20))} />)}</div>}
          {look.sea && islands.length > 0 && <div ref={setLid} className="pointer-events-none absolute inset-3 select-none" />}
          {!scene && <Legend data={data} shape={shape} forks={look.forks} merges={look.merges} same={mates.length > 0} sea={look.sea} />}
          <Card data={data} api={card} />
        </div>
        {!scene && <Tune look={look} set={tune} low={!!picked} />}

        <Drawer open={!!picked} side="right" max={drawerMax}>
          {picked && spot && (
            <>
              <Head kind={t('commit')} title={picked.hash.slice(0, 7)} mono onClose={() => setPick(null)} />
              <Message key={picked.hash} git={git} hash={picked.hash} subject={picked.subject} />
              <Stats items={[
                [t('작성자'), picked.author],
                [t('날짜'), fmtDate(picked.at, true)],
                [t('branch'), nameAt(spot[0], spot[1]).name],
                ...(data.out ? [[t('push'), !data.near.has(picked.hash) ? t('원격에만 있음') : data.out.has(picked.hash) ? t('됨') : t('안 됨')] as [string, ReactNode]] : []),
              ]} />
              <div className="min-h-0 flex-1 overflow-y-auto">
                <Files key={picked.hash} repo={repo} git={git} hash={picked.hash} onMenu={onFileMenu(picked.hash)} />
                {data.tags.some((x) => x.island === spot[0] && x.index === spot[1]) && (
                  <div className="px-3.5 py-2.5">
                    <div className="pb-1 text-small font-semibold text-gray">{t('이 commit의 tag')}</div>
                    {data.tags.filter((x) => x.island === spot[0] && x.index === spot[1]).map((x) => <div key={x.name} title={x.name} className="truncate py-0.5 font-mono text-small text-tag">{x.name}</div>)}
                  </div>
                )}
                {flagsAt(spot[0], spot[1]).length > 0 && (
                  <div className="px-3.5 py-2.5">
                    <div className="pb-1 text-small font-semibold text-gray">{t('이 commit을 가리키는 branch')}</div>
                    {flagsAt(spot[0], spot[1]).map((f) => <div key={f.name + f.local} title={f.name} className="truncate py-0.5 font-mono text-small text-tag">{f.name}</div>)}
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
