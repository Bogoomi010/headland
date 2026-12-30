import assert from 'node:assert';
import { byName, sortFiles, type SortState } from './sort.ts';

const run = (paths: string[], s: SortState, st: Record<string, { add?: number; del?: number; bin?: boolean }> = {}) =>
  sortFiles(paths, s, (p) => ({ path: p, ...st[p] }));

// name: 자연 정렬, 대소문자 무시, 기준은 파일 이름
assert.deepEqual(run(['x/file10.txt', 'a/file2.txt', 'b/File1.txt'], { key: 'name', asc: true }), ['b/File1.txt', 'a/file2.txt', 'x/file10.txt']);
assert.deepEqual(run(['x/file10.txt', 'a/file2.txt', 'b/File1.txt'], { key: 'name', asc: false }), ['x/file10.txt', 'a/file2.txt', 'b/File1.txt']);

// type: 확장자 없음이 먼저, .cpp < .h < .pdb, 점 파일은 확장자로 취급
const t = ['z.pdb', 'b.h', 'a.cpp', 'Makefile', '.gitignore', 'c.cpp', 'a.tar.gz'];
assert.deepEqual(run(t, { key: 'type', asc: true }), ['Makefile', 'a.cpp', 'c.cpp', '.gitignore', 'a.tar.gz', 'b.h', 'z.pdb']);
assert.deepEqual(run(t, { key: 'type', asc: false }), ['z.pdb', 'b.h', 'a.tar.gz', '.gitignore', 'a.cpp', 'c.cpp', 'Makefile']);

// change: 바이너리/미상은 가장 작음 → 내림차순에서 맨 뒤
const st = { a: { add: 1, del: 1 }, b: { add: 10, del: 0 }, c: { bin: true }, d: {} };
assert.deepEqual(run(['a', 'b', 'c', 'd'], { key: 'change', asc: false }, st), ['b', 'a', 'c', 'd']);
assert.deepEqual(run(['a', 'b', 'c', 'd'], { key: 'change', asc: true }, st), ['c', 'd', 'a', 'b']);

// path: 같은 폴더 파일이 붙어 있음
assert.deepEqual(run(['b/x.txt', 'a/z.txt', 'top.txt', 'b/a.txt', 'a/a.txt'], { key: 'path', asc: true }), ['top.txt', 'a/a.txt', 'a/z.txt', 'b/a.txt', 'b/x.txt']);

// type: 숫자로는 같은 확장자(.1, .01)도 끼리끼리
assert.deepEqual(run(['a.1', 'b.01', 'c.1'], { key: 'type', asc: true }), ['b.01', 'a.1', 'c.1']);

// branch 고르기 상자: 숫자는 수로, 대소문자 구분 없이
assert.deepEqual(['Zeta', 'alpha', 'feature/10', 'feature/2', 'main'].sort(byName), ['alpha', 'feature/2', 'feature/10', 'main', 'Zeta']);

// 입력 배열은 변경하지 않음
const src = ['b', 'a'];
run(src, { key: 'name', asc: true });
assert.deepEqual(src, ['b', 'a']);
console.log('sort.check OK');
