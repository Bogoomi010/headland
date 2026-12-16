import assert from 'node:assert';
import { cellKey, countDirs, heat, layout, parseLog, tilesOf, topDir, unquote } from './territory.ts';

// 경로: 최상위 폴더, 최상위 파일은 '/', git 이 따옴표로 감싼 한글 경로
assert.equal(topDir('src/a/b.ts'), 'src');
assert.equal(topDir('README.md'), '/');
assert.equal(unquote('plain/a.txt'), 'plain/a.txt');
assert.equal(unquote('"\\352\\260\\200/a b.txt"'), '가/a b.txt');
assert.equal(unquote('"a\\"b\\\\c"'), 'a"b\\c');

// log: tag 가 붙은 commit 에서 구간이 바뀜. tag 앞의 최신 commit 은 이름 없는 구간. 바이너리는 0줄이지만 폴더는 남음
const raw = [
  '\x01h3\x1fkim\x1f300\x1fHEAD -> main\x1fthird\n\n2\t1\tsrc/a.ts\n-\t-\timg/x.png\n',
  '\x01h2\x1flee\x1f200\x1ftag: v2, origin/main\x1fsecond\n\n5\t0\t"\\352\\260\\200/b.txt"\n1\t1\tREADME.md\n',
  '\x01h1\x1fkim\x1f100\x1ftag: v1\x1ffirst\n\n10\t0\tsrc/a.ts\n3\t0\tsrc/b.ts\n',
].join('');
const h = parseLog(raw);
assert.deepEqual(h.segs, ['', 'v2', 'v1']);
assert.deepEqual(h.commits.map((c) => [c.hash, c.seg, c.at]), [['h3', 0, 300], ['h2', 1, 200], ['h1', 2, 100]]);
assert.deepEqual(h.commits[0].dirs, { src: 3, img: 0 });
assert.deepEqual(h.commits[1].dirs, { 가: 5, '/': 2 });
assert.deepEqual(h.commits[2].dirs, { src: 13 });
assert.deepEqual(parseLog(''), { segs: [], commits: [] });
// 맨 위 commit 에 tag 가 있으면 이름 없는 구간이 생기지 않음
assert.deepEqual(parseLog('\x01h\x1fa\x1f1\x1ftag: v9\x1fs\n').segs, ['v9']);

// 파일 수
assert.deepEqual([...countDirs('src/a.ts\0src/b.ts\0README.md\0가/c\0')], [['src', 2], ['/', 1], ['가', 1]]);

// 배치: 칸이 겹치지 않고, 폴더마다 정한 칸 수를 채우고, 땅이 한 덩어리로 이어지고, 다시 해도 같은 지도
const dirs = new Map([['big', 400], ['mid', 60], ['small', 3], ['/', 1]]);
const { regions, owner } = layout(dirs);
assert.deepEqual(regions.map((r) => r.name), ['big', 'mid', 'small', '/']);
regions.forEach((r) => assert.equal(r.cells.length, tilesOf(r.files)));
assert.equal(owner.size, regions.reduce((s, r) => s + r.cells.length, 0));
const seen = new Set([cellKey(regions[0].cells[0])]);
for (let grew = true; grew;) {
  grew = false;
  for (const k of owner.keys()) {
    if (seen.has(k)) continue;
    const [q, r] = k.split(',').map(Number);
    if ([[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].some(([a, b]) => seen.has(cellKey([q + a, r + b])))) { seen.add(k); grew = true; }
  }
}
assert.equal(seen.size, owner.size);
assert.deepEqual(layout(dirs).regions, regions);

// 색 진하기: 안 바뀌면 0, 가장 많이 바뀐 곳이 1, 많이 바뀔수록 진함
assert.equal(heat(0, 100), 0);
assert.equal(heat(100, 100), 1);
assert.ok(heat(1, 100) > 0 && heat(1, 100) < heat(50, 100) && heat(50, 100) < 1);

console.log('territory ok');
