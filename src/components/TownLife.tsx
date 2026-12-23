// 마을에서 늘 움직이는 것 ("섬 장식" 층): 풍차 날개와 굴뚝 연기. 지도 svg 위의 따로 합성되는 svg 에 그려 칸 수와 상관없이 그 자리만 다시 칠함. 움직임은 바다의 시계(useSeaClock)
// 풍차의 몸체는 섬 그림(windmill.png), 날개는 한 줄로 이어 붙인 장들(tools/planet/mill.py). 움직임 FPS 가 높을수록 장이 많은 그림을 써서 부드럽게 돎
import type { ReactNode } from 'react';
import { smoky, type Thing } from '../planet';
import type { Box, Look } from '../islands';
import { PX } from './IslandPlanet';
import meta from '../assets/planet/art.json';
import mill12 from '../assets/life/mill12.png';
import mill24 from '../assets/life/mill24.png';
import mill48 from '../assets/life/mill48.png';

const S = 11; // IslandMap 의 칸 반지름과 같게
const [W, H, OX, OY] = meta.mill;
const FRAMES: Record<Look['fps'], [number, string]> = { [-1]: [12, mill12], 15: [12, mill12], 30: [24, mill24], 60: [48, mill48], 0: [48, mill48] };
const CHIMNEY: Record<string, [number, number]> = { home_a: [-18, -72], home_b: [-11, -101], blacksmith: [-29, -96] }; // 굴뚝 끝 (원점에서, 그림 px)
const PUFF = 9; // 연기 한 덩이의 반지름 (그림 px)
const SMOKE = 16; // 한 번에 보이는 굴뚝 연기의 한도 (덩이 셋씩, 프레임마다 옮김)

// towns = 섬마다의 마을, at = 섬 i 의 칸 k 의 지도 좌표, px = 화면 1px 의 지도 길이, wrap = 섬 i 의 그림을 그 섬과 함께 미끄러지고 흐려지게 감쌈.
// 연기는 칸이 화면에서 알아볼 만큼 클 때(반지름 10px), 보이는 범위 안의 굴뚝만
export function TownLife({ towns, at, f, fps, view, px, smoke, wrap }: {
  towns: Thing[][]; at: (i: number, k: number) => number[]; f: number; fps: Look['fps']; view: Box; px: number; smoke: boolean; wrap: (i: number, kids: ReactNode) => ReactNode;
}) {
  const s = PX * f, [n, href] = FRAMES[fps];
  let left = smoke && S * f >= 10 * px ? SMOKE : 0;
  return towns.map((town, i) => {
    const kids: ReactNode[] = [];
    for (const { k, art } of town) {
      if (art === 'windmill') {
        const [x, y] = at(i, k);
        kids.push(
          <svg key={k} x={x - OX * s} y={y - OY * s} width={W * s} height={H * s} viewBox={`0 0 ${W} ${H}`}>
            <image key={n} href={href} width={W * n} height={H} data-m="mill" data-p={(k % 7) * 0.31} data-v={`${n},${W}`} />
          </svg>,
        );
      } else if (left && smoky(k, art)) {
        const [x, y] = at(i, k), [cx, cy] = CHIMNEY[art.replace(/_[a-z]+$/, '')];
        if (x < view[0] || y < view[1] || x > view[0] + view[2] || y > view[1] + view[3]) continue;
        left--;
        for (let j = 0; j < 3; j++) kids.push(<circle key={`${k}:${j}`} r={PUFF * s} fill="#f7f7f4" opacity={0} data-m="smoke" data-p={j * 1.2 + (k % 5) * 0.5} data-v={`${(x + cx * s).toFixed(2)},${(y + cy * s).toFixed(2)},${s.toFixed(4)}`} />);
      }
    }
    return kids.length ? wrap(i, kids) : null;
  });
}
