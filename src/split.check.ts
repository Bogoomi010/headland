// node src/split.check.ts — 좌우 비교 보기 줄 짝짓기
import assert from 'node:assert';
import { headPath, treeName, goneOnDiscard, inlineMarks, shownPart, parseWorktrees, parseBlame, parseConflicts, parseDiff, parseReflog, parseStatus, parseSubs, toSplit, unstageArgs, noPick, cachedArgs, caseTwins, inWay } from './lib/changes.ts';
import { makeTurns } from './lib/turns.ts';

// 충돌 구간: Rust resolve_markers 의 검사와 같은 입력. 충돌 밖의 ======= 는 보통 글자, 원본 구간은 버림
assert.deepEqual(parseConflicts('top\r\n<<<<<<< HEAD\r\nA1\r\n||||||| base\r\nO\r\n=======\r\nB1\r\nB2\r\n>>>>>>> side\r\ntitle\n=======\n<<<<<<< HEAD\nA2\n=======\n>>>>>>> side\nend'), [
  { t: 'text', lines: ['top'] },
  { t: 'conflict', ours: ['A1'], theirs: ['B1', 'B2'], oursLabel: 'HEAD', theirsLabel: 'side' },
  { t: 'text', lines: ['title', '======='] },
  { t: 'conflict', ours: ['A2'], theirs: [], oursLabel: 'HEAD', theirsLabel: 'side' },
  { t: 'text', lines: ['end'] },
]);
assert.equal(parseConflicts('<<<<<<< HEAD\nA\n=======\nB\n'), null);
assert.equal(parseConflicts('<<<<<<< HEAD\nTitle\n=======\n=======\nB\n>>>>>>> side\n'), null); // 내용에 ======= 줄이 든 구간
assert.deepEqual(parseConflicts('plain\n'), [{ t: 'text', lines: ['plain'] }]);

// blame: commit 정보는 처음 나올 때만 적힘. 같은 commit 이 떨어져서 다시 나오면 새 묶음. 내용 줄의 'author' 는 정보로 읽지 않음
{
  const a = 'a'.repeat(40), b = 'b'.repeat(40);
  const rows = parseBlame(`${a} 1 1 2\nauthor Kim\nauthor-time 100\nsummary first\nfilename f\n\tauthor x\n${a} 2 2\n\tline2\r\n${b} 1 3 1\nauthor Lee\nauthor-time 200\nsummary second\nfilename f\n\t\n${a} 3 4 1\n\tline4\n`);
  assert.deepEqual(rows.map((r) => [r.hash[0], r.n, r.text, r.author, r.time, r.summary, r.first]), [
    ['a', 1, 'author x', 'Kim', 100, 'first', true],
    ['a', 2, 'line2', 'Kim', 100, 'first', false],
    ['b', 3, '', 'Lee', 200, 'second', true],
    ['a', 4, 'line4', 'Kim', 100, 'first', true],
  ]);
  assert.deepEqual(parseBlame(''), []);
  // 직전 판: previous 줄의 부모 commit 과 그때의 파일 이름 (없으면 그 commit 이 파일을 처음 만든 것)
  assert.deepEqual(parseBlame(`${a} 1 1 1\nauthor Kim\nprevious ${b} old name.txt\nfilename f\n\tx\n${b} 2 2 1\nauthor Lee\nfilename f\n\ty\n`).map((r) => r.prev), [{ hash: b, file: 'old name.txt' }, null]);
}

// reflog: 줄 순서가 번호, %gd 의 중괄호 안이 시각
assert.deepEqual(parseReflog('aaa\x1fHEAD@{1765360000}\x1freset: moving to HEAD~1\x1fbase\x1e\nbbb\x1fHEAD@{1765350000}\x1fcommit: two\x1ftwo\x1e\n'), [
  { hash: 'aaa', n: 0, time: 1765360000, action: 'reset: moving to HEAD~1', subject: 'base' },
  { hash: 'bbb', n: 1, time: 1765350000, action: 'commit: two', subject: 'two' },
]);
assert.deepEqual(parseReflog(''), []);

// 이름 변경: 옛 경로를 기억해 stage 해제와 폐기에 함께 넘김. stage 한 새 파일을 또 고친 줄(AM)도 폐기하면 없어지는 파일
{
  const st = parseStatus(['RM new.txt', 'old.txt', 'AM add.txt', ' M e.txt', ''].join('\0'));
  assert.deepEqual(st.staged.map((e) => `${e.file}:${e.code}:${e.from ?? ''}`), ['new.txt:R:old.txt', 'add.txt:A:']);
  assert.deepEqual(st.unstaged.map((e) => `${e.file}:${e.code}`), ['new.txt:M', 'add.txt:M', 'e.txt:M']);
  assert.deepEqual(unstageArgs(['new.txt', 'add.txt'], st.staged), ['reset', '-q', '--', 'new.txt', 'old.txt', 'add.txt']);
  assert.deepEqual(goneOnDiscard(st.unstaged, st.staged).map((e) => e.file), ['add.txt']);
  // 마지막 commit 안에서의 경로: 추적을 중지한 파일(D 와 ? 두 줄)은 새 파일이 아님
  const cut = parseStatus(['D  cut.txt', '?? cut.txt', '?? n.txt', ''].join('\0'));
  assert.deepEqual([...st.unstaged.map((e) => headPath(st.staged, e)), ...cut.unstaged.map((e) => headPath(cut.staged, e))], ['old.txt', '', 'e.txt', 'cut.txt', '']);
  assert.deepEqual(goneOnDiscard(cut.unstaged, cut.staged).map((e) => e.file), ['n.txt']);
}

// 충돌 파일: XY 가 unmerged 짝인 것만 (그냥 추가, 수정은 아님)
{
  const st = parseStatus(['UU a.txt', 'AA b.txt', 'DU c.txt', 'A  d.txt', ' M e.txt', '?? f.txt', ''].join('\0'));
  assert.deepEqual(st.conflicts, ['a.txt', 'b.txt', 'c.txt']);
  // 충돌 파일은 stage 안 됨 쪽에만 (unstage 로 충돌 기록이 지워지지 않게)
  assert.deepEqual(st.staged.map((e) => e.file), ['d.txt']);
  assert.deepEqual(st.unstaged.map((e) => `${e.file}:${e.code}:${e.xy ?? ''}`), ['a.txt:U:UU', 'b.txt:U:AA', 'c.txt:U:DU', 'e.txt:M:', 'f.txt:?:']);
}

const d = parseDiff(['@@ -1,4 +1,5 @@ fn', ' a', '-b', '-c', '+B', '+C', '+D', ' e', '-f', '\\ No newline at end of file'].join('\n'));
const s = toSplit(d.rows);
const pic = s.map((x) => (x.kind === 'full' ? `[${x.row.t}]` : `${x.l?.s ?? '_'}|${x.r?.s ?? '_'}`));
assert.deepEqual(pic, ['[hunk]', 'a|a', 'b|B', 'c|C', '_|D', 'e|e', 'f|_', '\\ No newline at end of file|_']); // 안내 줄은 줄바꿈이 없는 쪽에
// 줄 번호: 왼쪽은 옛 번호, 오른쪽은 새 번호
const bc = s[2]; assert.ok(bc.kind === 'pair' && bc.l?.o === 2 && bc.r?.n === 2);
// 추가만 / 삭제만
assert.deepEqual(toSplit(parseDiff('@@ -0,0 +1,2 @@\n+x\n+y').rows).filter((x) => x.kind === 'pair').map((x) => x.kind === 'pair' && [!!x.l, x.r?.s]), [[false, 'x'], [false, 'y']]);
// 추가 뒤에 다시 삭제가 오면 따로 짝지음
assert.deepEqual(toSplit([{ t: 'add', n: 1, s: 'A' }, { t: 'del', o: 1, s: 'z' }]).map((x) => x.kind === 'pair' && `${x.l?.s ?? '_'}|${x.r?.s ?? '_'}`), ['_|A', 'z|_']);
// 줄 안에서 바뀐 부분: 같은 수의 지운 줄과 추가 줄만 짝지음, 닮지 않은 줄과 수가 다른 묶음은 표시 없음
{
  const rs = parseDiff('@@ -1,4 +1,5 @@\n-  foo(a, b);\n-const x = 1;\n+  foo(a, b, c);\n+let y = compute();\n ctx\n-one\n+one\n+two').rows;
  const mk = inlineMarks(rs);
  const cut = (i: number) => { const r = mk.get(rs[i]); return r ? rs[i].s.slice(r[0], r[1]) : null; };
  assert.deepEqual([1, 2, 3, 4, 6, 7, 8].map(cut), ['', null, ', c', null, null, null, null]);
  const emo = inlineMarks([{ t: 'del', o: 1, s: 'say \u{1F600} hi there' }, { t: 'add', n: 1, s: 'say \u{1F601} hi there' }]);
  assert.deepEqual([...emo.values()], [[4, 6], [4, 6]]);
  // 줄 끝만 다른 짝
  // 보이지 않는 글자만 바뀐 줄 (BOM, zero-width space): 그 글자를 바뀐 부분으로 (LineText 가 이름을 붙임)
  for (const c of ['\ufeff', '\u200b']) assert.deepEqual([...inlineMarks([{ t: 'del', o: 1, s: c + 'using A;\r' }, { t: 'add', n: 1, s: 'using A;\r' }]).values()], [[0, 1], [0, 0]]);
  assert.deepEqual([...inlineMarks([{ t: 'del', o: 1, s: 'same\r' }, { t: 'add', n: 1, s: 'same' }]).values()], [[0, 0, 'eol'], [0, 0, 'eol']]);
  // 글자가 같은 짝은 인코딩만 다름. 한쪽에만 '줄바꿈 없음' 안내가 있는 마지막 짝과 ASCII 뿐인 줄은 아님
  const nl = { t: 'note' as const, s: '' }, was = { t: 'del' as const, s: '한글' }, now = { t: 'add' as const, s: '한글' }, enc = [[0, 0, 'enc'], [0, 0, 'enc']];
  for (const rs of [[was, now], [was, nl, now, nl]]) assert.deepEqual([...inlineMarks(rs).values()], enc);
  for (const rs of [[was, nl, now], [was, now, nl], [{ ...was, s: '}' }, { ...now, s: '}' }]]) assert.ok(![...inlineMarks(rs).values()].some((v) => v[2]));
}
// worktree 목록: 주 worktree, branch 가 있는 것, HEAD 분리(잠김), 폴더가 없어진 것
assert.deepEqual(
  parseWorktrees('worktree C:/r/main\nHEAD aaa\nbranch refs/heads/main\n\nworktree C:/r/w a\nHEAD bbb\nbranch refs/heads/feat/x\n\nworktree C:/r/d\nHEAD ccc\ndetached\nlocked\n\nworktree C:/r/gone\nHEAD ddd\nbranch refs/heads/o\nprunable gitdir file points to non-existent location\n\n'),
  [{ path: 'C:\\r\\main', head: 'aaa', branch: 'main', prunable: false, locked: false, main: true }, { path: 'C:\\r\\w a', head: 'bbb', branch: 'feat/x', prunable: false, locked: false, main: false },
    { path: 'C:\\r\\d', head: 'ccc', branch: '', prunable: false, locked: true, main: false }, { path: 'C:\\r\\gone', head: 'ddd', branch: 'o', prunable: true, locked: false, main: false }],
);
// bare 저장소: 그 묶음은 빠지고, 딸린 worktree 는 주 worktree 가 아님 (제거할 수 있음)
{ // worktree 이름: 폴더 이름이 겹치면 갈리는 윗폴더부터
  const all = ['C:\\r\\a\\app', 'C:\\r\\b\\App', 'C:\\r\\web'];
  assert.deepEqual(all.map((p) => treeName(p, all)), ['a\\app', 'b\\App', 'web']);
  assert.equal(treeName('C:\\r\\web\\'), 'web');
}
// submodule: 다른 commit 에 있을 뿐인 것(false)과 안쪽 파일이 바뀐 것(true), 보통 파일은 나오지 않음
const oid = 'a'.repeat(40);
assert.deepEqual([...parseSubs(['1 .M N... 100644 100644 100644', '1 .M SC.. 160000 160000 160000', '1 .M S..U 160000 160000 160000', '1 MM SCM. 160000 160000 160000'].map((l, i) => `${l} ${oid} ${oid} libs/o ${i}`).join('\0') + '\0')], [['libs/o 1', false], ['libs/o 2', true], ['libs/o 3', true]]);
assert.deepEqual(parseWorktrees('worktree C:/r/bare.git\nbare\n\nworktree C:/r/w\nHEAD aaa\nbranch refs/heads/main\n\n').map((w) => w.main), [false]);
// 줄, hunk 고르기를 막는 파일과 stage 된 이름 변경의 diff 인자
{
  const st = parseStatus(['R  new.txt', 'old.txt', 'D  gone.txt', ' D loose.txt', 'M  m.txt', '?? n.txt', ''].join('\0'));
  assert.deepEqual(st.staged.map((e) => noPick(e, true)), [true, true, false]);
  assert.deepEqual(st.unstaged.map((e) => noPick(e, false)), [false, true]); // 작업 폴더에서 지운 파일은 줄 단위로 되살릴 수 있음, 새 파일은 안 됨
  assert.deepEqual(cachedArgs(st.staged[0], 'new.txt'), ['diff', '--cached', '-M', '--', 'new.txt', 'old.txt']);
  assert.deepEqual(cachedArgs(st.staged[2], 'm.txt'), ['diff', '--cached', '--', 'm.txt']);
}
// 겹친 조회: 늦게 시작한 쪽이 먼저 끝났으면 먼저 시작한 쪽은 버림. 차례대로 끝나면 둘 다 넣음. 이름이 다르면 서로 상관없음
{
  const turn = makeTurns();
  const a = turn('x'), b = turn('x'), c = turn('y');
  assert.deepEqual([b(), a(), c()], [true, false, true]);
  const d = turn('x'), e = turn('x');
  assert.deepEqual([d(), e()], [true, true]);
}
// 끝에 줄바꿈이 없는 파일의 마지막 줄: 안내 줄이 사이에 끼어도 짝을 지음 (바뀐 부분 표시, 나란히 보기)
{
  const N = '\\ No newline at end of file', { rows } = parseDiff(['@@ -1 +1 @@', '-ab', N, '+ac', N].join('\n'));
  assert.deepEqual([...inlineMarks(rows).values()], [[1, 2], [1, 2]]);
  assert.deepEqual(toSplit(rows).map((x) => (x.kind === 'pair' ? [x.l?.s, x.r?.s] : x.row.t)), ['hunk', ['ab', 'ac'], [N, N]]);
}
// 아주 긴 줄: 바뀐 곳 조금 앞부터 5000자. 짧은 줄은 통째로, 끝에서 바뀌면 끝까지
assert.deepEqual([shownPart('abc', 2), shownPart('x'.repeat(9000), 30), shownPart('x'.repeat(9000), 3000), shownPart('x'.repeat(9000), 8990)], [[0, 3], [0, 5000], [2960, 7960], [4000, 9000]]);
{
  const y = 'a'.repeat(100), w = 'b'.repeat(9000), z = 'c'.repeat(9000), m = [...inlineMarks([{ t: 'del', s: y + w }, { t: 'add', s: y + z }]).values()];
  assert.deepEqual(m, [[100, 9100], [100, 9100]]); // 절반 넘게 바뀌었어도 긴 줄은 바뀐 곳을 알려 줌
}

// 형식이 바뀐 파일(파일 → 바로가기)은 diff 가 두 구간: 둘째 머리말이 내용 줄로 보이지 않고, 줄과 hunk 로는 고를 수 없음
{
  const N = '\\ No newline at end of file', two = ['diff --git a/l b/l', 'deleted file mode 100644', '--- a/l', '+++ /dev/null', '@@ -1 +0,0 @@', '-x', 'diff --git a/l b/l', 'new file mode 120000', '--- /dev/null', '+++ b/l', '@@ -0,0 +1 @@', '+t', N].join('\n');
  assert.deepEqual(parseDiff(two).rows.map((r) => `${r.t} ${r.s}`), ['hunk @@ -1 +0,0 @@', 'del x', 'hunk @@ -0,0 +1 @@', 'add t', `note ${N}`]);
  assert.deepEqual([true, false].map((staged) => noPick({ file: 'l', code: 'T', untracked: false }, staged)), [true, true]);
}
// 대소문자만 다른 짝, 파일 자리에 생긴 폴더(와 그 반대)
assert.deepEqual([...caseTwins(['case.txt', 'Case.txt', 'a', 'a'])], ['case.txt', 'Case.txt']);
assert.deepEqual(inWay(['x', 'y/in.txt', 'z', 'r', 'ab'], ['X/in.txt', 'y', 'z', 'r/', 'abc']), { stuck: new Set(['x', 'r', 'y/in.txt']), by: ['X/in.txt', 'r/', 'y'] });
console.log('split ok');
