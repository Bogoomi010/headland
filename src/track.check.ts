import assert from 'node:assert';
import { neverPushed, parseTrack } from './track.ts';

assert.deepEqual(parseTrack(''), { ahead: 0, behind: 0, gone: false });
assert.deepEqual(parseTrack('ahead 3'), { ahead: 3, behind: 0, gone: false });
assert.deepEqual(parseTrack('behind 2'), { ahead: 0, behind: 2, gone: false });
assert.deepEqual(parseTrack('ahead 1, behind 2'), { ahead: 1, behind: 2, gone: false });
assert.deepEqual(parseTrack('gone'), { ahead: 0, behind: 0, gone: true });
assert.equal(neverPushed('origin/main', true, []), true); // 빈 저장소를 clone 한 직후
assert.equal(neverPushed('origin/main', true, ['fork/main']), true);
assert.equal(neverPushed('origin/main', true, ['origin/dev']), false); // 다른 branch 가 있으면 지워진 것
assert.equal(neverPushed('origin/main', false, []), false);

console.log('track.check OK');
