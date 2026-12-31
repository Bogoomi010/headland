// 말풍선의 소식 뽑기와 크기 확인: node src/bubble.check.ts
import assert from 'node:assert/strict';
import { boxOf, listed, newsOf, rowsOf, sizeFrom, type News, type Snap } from './bubble.ts';

let at = 1000;
const c = (h: string, parents = '', subject = h, author = 'A', t = ++at) => [h, parents, t, author, subject].join('\x1f');
const ref = (name: string, h: string, up = '') => `refs/${name}\t${h}\t\t${up}`;
const snap = (refs: string[], log: string[], branch = 'main', head = ''): Snap => ({ refs: refs.join('\n'), log: log.join('\n'), tags: '', branch, head });
const base = [c('b', 'a'), c('a')], f1 = c('f1', 'b', 'pay', 'M'), was = snap([ref('heads/main', 'b', 'origin/main'), ref('heads/feat', 'f1'), ref('remotes/origin/main', 'b')], [f1, ...base]);
const main = (h: string, more: string[] = [], up = 'b') => [ref('heads/main', h, 'origin/main'), ref('remotes/origin/main', up), ...more];
const feat = ref('heads/feat', 'f1');
const brief = (n: News[]) => n.map((x) => [x.kind, x.branch, x.n, x.hash, ...(x.from ? [x.from] : [])].join(' '));

assert.deepEqual(newsOf(was, was), []);
// commit: branch 마다 하나로 묶고 가장 새 것의 제목
const two = newsOf(was, snap(main('d', [feat]), [c('d', 'c', 'newest'), c('c', 'b'), f1, ...base]));
assert.deepEqual(brief(two), ['commit main 2 d']);
assert.equal(two[0].subject, 'newest');
// merge: 어느 branch 에서 몇 개가 왔는지. branch 를 지웠으면 이름 없이
const m = c('m', 'b f1', 'Merge');
assert.deepEqual(brief(newsOf(was, snap(main('m', [feat]), [m, f1, ...base]))), ['merge main 1 m feat']);
assert.deepEqual(brief(newsOf(was, snap(main('m'), [m, f1, ...base]))), ['merge main 1 m']);
// 원격에만 있는 새 commit = fetch. 내 commit 을 push 한 것은 소식이 아님
assert.deepEqual(brief(newsOf(was, snap(main('b', [feat], 'r'), [c('r', 'b'), f1, ...base]))), ['fetch origin/main 1 r']);
const mine = [c('d', 'b'), f1, ...base];
assert.deepEqual(newsOf(snap(main('d', [feat]), mine), snap(main('d', [feat], 'd'), mine)), []);
// 다시 쓴 commit (작성자, 때, 제목이 같음), branch 지우기, reset 은 소식이 아님
assert.deepEqual(newsOf(was, snap(main('b', [ref('heads/feat', 'f2')]), [f1.replace('f1', 'f2'), ...base])), []);
assert.deepEqual(newsOf(was, snap(main('a'), [c('a')])), []);
// 여러 branch: 가장 새 소식이 마지막. HEAD 가 분리된 채 만든 commit 도
assert.deepEqual(brief(newsOf(was, snap(main('d', [ref('heads/feat', 'g')]), [c('d', 'b', 'x', 'A', 5001), c('g', 'f1', 'y', 'A', 5000), f1, ...base]))), ['commit feat 1 g', 'commit main 1 d']);
assert.deepEqual(brief(newsOf(was, snap(main('b', [feat]), [c('z', 'b'), f1, ...base], '', 'z'))), ['commit detached HEAD 1 z']);
// 처음 만든 저장소의 첫 commit
assert.deepEqual(brief(newsOf(snap([], []), snap([ref('heads/main', 'a')], [c('a')]))), ['commit main 1 a']);

assert.deepEqual(['', 'x', 's', 'off', null].map(sizeFrom), ['m', 'm', 's', 'off', 'm']);
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...two[0], hash: String(i) }));
for (const n of [2, 3, 4, 5, 9]) { const { rows, rest } = listed(many(n)); assert.equal(rows.length + rest, n); assert.equal(rows.length + (rest ? 1 : 0), rowsOf('m', many(n))); assert.equal(rows[0].hash, String(n - 1)); }
assert.deepEqual((['s', 'm', 'l'] as const).map((s) => boxOf(s, two).width), [268, 348, 428]);
assert.ok(boxOf('l', two).height > boxOf('m', two).height && boxOf('m', two).height > boxOf('s', two).height && boxOf('m', many(5)).height > boxOf('m', two).height);
console.log('bubble ok');
