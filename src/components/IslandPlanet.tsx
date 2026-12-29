// git planet 마을 그림 (카툰 바다의 "섬 장식" 층): 무엇을 어느 칸에 둘지는 planet.ts 의 village, 그림은 미리 구운 PNG (tools/planet/bake.py). 바다 물건(등대, 배, 깃발 등)의 그림도 여기서 (art).
// 그림은 지도와 같은 각도(TILT)로 내려다본 모양이라, 지도 세로를 TILT 로 누른 카툰 바다에서 칸에 맞게 앉음
import type { Thing } from '../planet';
import type { Theme } from '../themes';
import meta from '../assets/planet/art.json';
import themed from '../assets/themes/art.json';

const S = 11; // IslandMap 의 칸 반지름과 같게
export const ART: Record<string, number[]> = { ...meta.art, ...themed }; // 이름 → [너비, 높이, 원점 x, 원점 y] (그림 px, 원점 = 칸 가운데 바닥이 놓이는 자리)
const PNG = import.meta.glob<string>(['../assets/planet/*.png', '!../assets/planet/cargo*.png'], { eager: true, query: '?url', import: 'default' });
const WEBP = import.meta.glob<string>('../assets/themes/*.webp', { eager: true, query: '?url&no-inline', import: 'default' }); // worktree 테마 (themes.ts). no-inline: 작은 그림이 코드에 글자로 들어가지 않게
export const url = (k: string) => PNG[`../assets/planet/${k}.png`] ?? WEBP[`../assets/themes/${k}.webp`];
export const PX = (S * Math.sqrt(3)) / 2 / meta.ppu; // 그림 1px 의 지도 좌표 (구울 때 모델 1 단위 = 칸 너비의 반 = ppu px)
const SEA = new Set(['light', 'boat', 'cargo', 'canopy', 'crate', 'box', 'flag_head', 'flag_tag', 'cloud_big', 'cloud_small']); // 바다 물건: 카툰 바다의 SeaDefs 가 정의

// 그림 정의: 섬마다 같은 그림을 다시 읽지 않게 한 번만 두고 <use> 로 찍음 (지금 테마의 마을 그림만)
export function PlanetDefs({ theme }: { theme: Theme }) {
  const keys = theme === 'bonsai' ? Object.keys(meta.art).filter((k) => !SEA.has(k) && !k.startsWith('work_')) : Object.keys(themed).filter((k) => k.startsWith(theme + '_'));
  return (
    <defs>
      {keys.map((k) => [k, ART[k]] as const).map(([k, [w, h]]) => <image key={k} id={`pl-${k}`} href={url(k)} width={w} height={h} />)}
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

/** 마을에 놓을 때의 배율: 테마의 큰 건물(4~6)은 worktree 섬에 혼자 서는 크기라, 두 칸 떨어진 옆 건물과 받침이 겹치지 않게 줄임 */
export const fit = (art: string) => (/_[456]$/.test(art) ? 0.75 : 1);
// 섬 하나의 마을 list(village): pts = 칸의 지도 좌표, f = 칸 크기 배율, i = 섬 순번 (data-town: 가까이서 보면 TownWind 가 이 그림을 가리고 대신 그림). 화면 y 순(뒤에서 앞으로)으로 찍어 앞 칸의 그림이 뒤 칸의 그림을 가림. 풍차 날개와 굴뚝 연기는 TownLife
export function town(list: Thing[], pts: number[][], f: number, i: number) {
  if (!list.length) return null;
  return (
    <g pointerEvents="none" data-town={i}>
      {[...list].sort((a, b) => pts[a.k][1] - pts[b.k][1] || pts[a.k][0] - pts[b.k][0]).map(({ k: j, art }) => {
        const [, , ox, oy] = ART[art], [x, y] = pts[j], k = PX * f * fit(art);
        return <use key={j} href={`#pl-${art}`} transform={`translate(${(x - ox * k).toFixed(1)} ${(y - oy * k).toFixed(1)}) scale(${k.toFixed(4)})`} />;
      })}
    </g>
  );
}
