// node src/split.check.ts — 좌우 비교 보기 줄 짝짓기
import assert from 'node:assert';
import { parseDiff, parseStatus, toSplit } from './lib/changes.ts';

// 충돌 파일: XY 가 unmerged 짝인 것만 (그냥 추가, 수정은 아님)
assert.deepEqual(parseStatus(['UU a.txt', 'AA b.txt', 'DU c.txt', 'A  d.txt', ' M e.txt', '?? f.txt', ''].join('\0')).conflicts, ['a.txt', 'b.txt', 'c.txt']);

const d = parseDiff(['@@ -1,4 +1,5 @@ fn', ' a', '-b', '-c', '+B', '+C', '+D', ' e', '-f', '\\ No newline at end of file'].join('\n'));
const s = toSplit(d.rows);
const pic = s.map((x) => (x.kind === 'full' ? `[${x.row.t}]` : `${x.l?.s ?? '_'}|${x.r?.s ?? '_'}`));
assert.deepEqual(pic, ['[hunk]', 'a|a', 'b|B', 'c|C', '_|D', 'e|e', 'f|_', '[note]']);
// 줄 번호: 왼쪽은 옛 번호, 오른쪽은 새 번호
const bc = s[2]; assert.ok(bc.kind === 'pair' && bc.l?.o === 2 && bc.r?.n === 2);
// 추가만 / 삭제만
assert.deepEqual(toSplit(parseDiff('@@ -0,0 +1,2 @@\n+x\n+y').rows).filter((x) => x.kind === 'pair').map((x) => x.kind === 'pair' && [!!x.l, x.r?.s]), [[false, 'x'], [false, 'y']]);
// 추가 뒤에 다시 삭제가 오면 따로 짝지음
assert.deepEqual(toSplit([{ t: 'add', n: 1, s: 'A' }, { t: 'del', o: 1, s: 'z' }]).map((x) => x.kind === 'pair' && `${x.l?.s ?? '_'}|${x.r?.s ?? '_'}`), ['_|A', 'z|_']);
console.log('split ok');
