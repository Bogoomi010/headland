// node src/tone.check.ts
import assert from 'node:assert';
import { laneArc, toneOf } from './tone.ts';

const px = (r: number, g: number, b: number, n = 4) => Array.from({ length: n }, () => [r, g, b, 255]).flat();
assert.equal(toneOf(px(134, 214, 255)), 'light'); // 밝은 하늘색 그림 그대로(투명도 0%)
assert.equal(toneOf(px(51, 72, 82)), 'dark'); // 같은 그림에 다크 바탕색을 74% 덮은 결과
assert.equal(toneOf(px(22, 35, 63)), 'dark'); // 어두운 그림
assert.equal(toneOf([...px(255, 255, 255, 3), ...px(0, 0, 0, 1)]), 'light'); // 섞인 그림은 평균으로
assert.equal(toneOf([...px(255, 255, 255, 1), ...px(0, 0, 0, 3)]), 'dark');
// 선 색상: 하늘색 바탕(색상 약 200도)에서는 모든 번호의 선이 그 둘레 50도 밖에 놓여야 함
const arc = laneArc(px(134, 214, 255))!;
for (let i = 0; i < 100; i++) {
  const h = (arc.h0 + Math.round((i * 137.508) % 360) * arc.k) % 360;
  const dist = Math.min(Math.abs(h - 200), 360 - Math.abs(h - 200));
  assert.ok(dist >= 49, `선 ${i} 색상 ${h}`);
}
assert.equal(laneArc(px(120, 120, 120)), null); // 회색 바탕: 그대로
assert.equal(laneArc(px(22, 23, 29)), null); // 다크 테마 바탕색에 가까운 어두운 무채색
assert.equal(laneArc(px(255, 60, 60))!.h0, 50); // 빨강(0도) 바탕: 50도부터 시작
console.log('tone ok');
