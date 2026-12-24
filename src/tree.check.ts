import assert from 'node:assert';
import { buildTree, type TreeNode } from './tree.ts';

const id = (s: string) => s;
const shape = (t: TreeNode<string>[]): string[] => t.map((n) => (n.kind === 'folder' ? n.name + '/' : n.name));

// 평탄한 이름
const flat = buildTree(['b', 'a', 'c'], id);
assert.deepEqual(shape(flat), ['a', 'b', 'c']);
assert.ok(flat.every((n) => n.kind === 'leaf'));

// 중첩 a/b/c
const nested = buildTree(['a/b/c'], id);
assert.equal(nested.length, 1);
const a = nested[0];
assert.ok(a.kind === 'folder' && a.name === 'a' && a.path === 'a' && a.count === 1);
const b = a.kind === 'folder' ? a.children[0] : null;
assert.ok(b && b.kind === 'folder' && b.path === 'a/b' && b.count === 1);
const c = b && b.kind === 'folder' ? b.children[0] : null;
assert.ok(c && c.kind === 'leaf' && c.name === 'c' && c.full === 'a/b/c' && c.item === 'a/b/c');

// 잎 먼저, 폴더 나중
const mixed = buildTree(
  ['version/dev_0.9.0.13', 'mtls_certgen_test', 'feature2/x', 'feature/y', 'docs/z', 'develop_kbk', 'develop'],
  id,
);
assert.deepEqual(shape(mixed), ['develop', 'develop_kbk', 'mtls_certgen_test', 'docs/', 'feature/', 'feature2/', 'version/']);

// 중첩 깊이에서도 잎 먼저
const deep = buildTree(['a/x', 'a/b/y', 'a/c'], id);
const da = deep[0];
assert.ok(da.kind === 'folder');
assert.deepEqual(shape(da.kind === 'folder' ? da.children : []), ['c', 'x', 'b/']);

// 개수 (재귀)
const cnt = buildTree(['f/a', 'f/b', 'f/g/c', 'f/g/d', 'x'], id);
const f = cnt.find((n) => n.kind === 'folder');
assert.ok(f && f.kind === 'folder' && f.count === 4);
const g = f && f.kind === 'folder' ? f.children.find((n) => n.kind === 'folder') : null;
assert.ok(g && g.kind === 'folder' && g.count === 2 && g.path === 'f/g');

// 숫자 순서
const nums = buildTree(['back_up/dev_0.9.0.11', 'back_up/dev_0.9.0.6'], id);
const bu = nums[0];
assert.ok(bu.kind === 'folder');
assert.deepEqual(shape(bu.kind === 'folder' ? bu.children : []), ['dev_0.9.0.6', 'dev_0.9.0.11']);

// 준 순서 그대로 (tag: git 이 최신 버전부터 줌). 폴더는 그래도 뒤로
assert.deepEqual(shape(buildTree(['app/2', 'v1.2.0', 'v1.2.0-rc1', 'app/1', 'v1.1.0'], id, true)), ['v1.2.0', 'v1.2.0-rc1', 'v1.1.0', 'app/']);

console.log('tree.check OK');
