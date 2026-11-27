// 배경 그림 위 히스토리의 색 톤 판정 (lib/background.ts 가 씀)
export type Tone = 'light' | 'dark';

/**
 * rgba: 그림에 테마 바탕색을 투명도만큼 덮은 뒤의 픽셀들(4개씩 r, g, b, a).
 * 평균 밝기가 중간보다 밝으면 'light'(라이트 테마 색, 어두운 글자), 아니면 'dark'(밝은 글자)
 */
export function toneOf(rgba: ArrayLike<number>): Tone {
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) sum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  return sum / (rgba.length / 4) > 128 ? 'light' : 'dark';
}

/**
 * 그래프 선 색이 바탕색과 겹치지 않게 하는 값. rgba 는 toneOf 와 같은 픽셀들.
 * 바탕 평균색의 색상 둘레 ±AVOID 도를 색상환에서 빼고, 남은 호에 선 색상을 펴 놓음:
 * 선 색상 = h0 + (원래 색상) × k. lib/git.ts 의 laneVar 가 --lane-h0, --lane-k 로 읽음.
 * 바탕이 무채색에 가까우면 겹칠 색상이 없으므로 null (원래 배치 그대로)
 */
const AVOID = 50;
export function laneArc(rgba: ArrayLike<number>): { h0: number; k: number } | null {
  let r = 0, g = 0, b = 0;
  const n = (rgba.length / 4) * 255;
  for (let i = 0; i < rgba.length; i += 4) { r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; }
  r /= n; g /= n; b /= n;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(max + min - 1)); // HSL 채도
  if (sat < 0.2) return null;
  const hue = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return { h0: Math.round(hue + AVOID) % 360, k: (360 - 2 * AVOID) / 360 };
}
