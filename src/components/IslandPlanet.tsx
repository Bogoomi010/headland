// git planet 마을 그림 (카툰 바다의 "섬 장식" 층): 무엇을 어느 칸에 둘지는 planet.ts 의 village, 그림은 미리 구운 PNG (tools/planet/bake.py). 바다 물건(등대, 배, 깃발 등)의 그림도 여기서 (art).
// 그림은 지도와 같은 각도(TILT)로 내려다본 모양이라, 지도 세로를 TILT 로 누른 카툰 바다에서 칸에 맞게 앉음
import { village } from '../planet';
import type { Cell } from '../islands';
import meta from '../assets/planet/art.json';

const S = 11; // IslandMap 의 칸 반지름과 같게
export const ART = meta.art as Record<string, number[]>; // 이름 → [너비, 높이, 원점 x, 원점 y] (그림 px, 원점 = 칸 가운데 바닥이 놓이는 자리)
const PNG = import.meta.glob<string>('../assets/planet/*.png', { eager: true, query: '?url', import: 'default' });
const url = (k: string) => PNG[`../assets/planet/${k}.png`];
export const PX = (S * Math.sqrt(3)) / 2 / meta.ppu; // 그림 1px 의 지도 좌표 (구울 때 모델 1 단위 = 칸 너비의 반 = ppu px)
const SEA = new Set(['light', 'boat', 'cargo', 'plane', 'canopy', 'crate', 'box', 'flag_head', 'flag_tag', 'cloud_big', 'cloud_small']); // 바다 물건: 카툰 바다의 SeaDefs 가 정의

// 그림 정의: 섬마다 같은 그림을 다시 읽지 않게 한 번만 두고 <use> 로 찍음 (마을 그림만)
export function PlanetDefs() {
  return (
    <defs>
      {Object.entries(ART).filter(([k]) => !SEA.has(k)).map(([k, [w, h]]) => <image key={k} id={`pl-${k}`} href={url(k)} width={w} height={h} />)}
    </defs>
  );
}

// 바다 물건 그림 하나 (원점이 0, 0, 그림 px). tint 가 있는 그림은 그 면을 currentColor 로 칠함: <이름>_tint.png 의 밝기를 mask 로 색 rect 를 덮음
export function art(k: string) {
  const [w, h, ox, oy] = ART[k], at = { x: -ox, y: -oy, width: w, height: h };
  if (!meta.tint.includes(k)) return <image href={url(k)} {...at} />;
  return (
    <>
      <mask id={`pl-tint-${k}`}><image href={url(k + '_tint')} {...at} /></mask>
      <image href={url(k)} {...at} />
      <rect {...at} fill="currentColor" mask={`url(#pl-tint-${k})`} />
    </>
  );
}

// 섬 하나의 마을: commits, authors = 섬의 commit 과 그 작성자 (오래된 순), cells, pts = 그 칸과 지도 좌표, skip = 비워 둘 칸, f = 칸 크기 배율, cut = 더 오래된 commit 을 읽지 않은 섬,
// out = push 된 commit (원격이 없으면 null): 밭은 칸을 다 덮으므로 push 안 한 칸에는 두지 않음 (점선 칸이 보이게, push 하면 생김).
// 화면 y 순(뒤에서 앞으로)으로 찍어 앞 칸의 그림이 뒤 칸의 그림을 가림
export function town(commits: string[], authors: string[], cells: Cell[], pts: number[][], skip: Set<string>, f: number, cut: boolean, out: Set<string> | null) {
  const list = village(commits, authors, cells, skip, cut).filter((t) => !out || out.has(commits[t.k]) || (t.art !== 'grain' && t.art !== 'dirt')).sort((a, b) => pts[a.k][1] - pts[b.k][1] || pts[a.k][0] - pts[b.k][0]);
  if (!list.length) return null;
  const k = PX * f;
  return (
    <g pointerEvents="none">
      {list.map(({ k: j, art }) => {
        const [, , ox, oy] = ART[art], [x, y] = pts[j];
        return <use key={j} href={`#pl-${art}`} transform={`translate(${(x - ox * k).toFixed(1)} ${(y - oy * k).toFixed(1)}) scale(${k.toFixed(4)})`} />;
      })}
    </g>
  );
}
