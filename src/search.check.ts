import assert from 'node:assert';
import { matchCommits } from './search.ts';
import type { Commit } from './graph.ts';

const mk = (hash: string, subject: string, author: string): Commit => ({ hash, parents: [], refs: [], subject, author, time: 0 });
const cs = [
  mk('abcdef1234567890', '[PEP]_드라이버 수정', 'Kim'),
  mk('0123456789abcdef', '[ZTASE]_패치 적용', 'Lee'),
  mk('fedcba9876543210', 'Merge branch develop', 'Kim'),
];
const m = (q: string) => [...matchCommits(cs, q)];

assert.deepEqual(m('드라이버'), ['abcdef1234567890']);
assert.deepEqual(m('[PEP]'), ['abcdef1234567890']);
assert.deepEqual(m('[pep]'), ['abcdef1234567890']);
assert.deepEqual(m('MERGE'), ['fedcba9876543210']);
assert.deepEqual(m('lee'), ['0123456789abcdef']);
assert.deepEqual(m('abcd'), ['abcdef1234567890']);
assert.deepEqual(m('0123'), ['0123456789abcdef']);
assert.deepEqual(m('abc'), []); // 3자 hex 는 해시 접두 매칭 안 함
assert.deepEqual(m('kim 드라이버'), ['abcdef1234567890']);
assert.deepEqual(m('kim 패치'), []);
assert.equal(matchCommits(cs, '').size, 0);
assert.equal(matchCommits(cs, '   ').size, 0);
// 본문: 단어마다 제목, 작성자, 본문 가운데 어디에 있어도 됨
const body = new Map([['abcdef1234567890', 'fixes: shop-455']]);
assert.deepEqual([...matchCommits(cs, 'SHOP-455 kim', body)], ['abcdef1234567890']);
assert.deepEqual(m('SHOP-455'), []);
console.log('search.check OK');
