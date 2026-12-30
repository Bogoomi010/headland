// 툴바 동작 창: 병합 / 태그 / 폐기, 저장소 설정의 원격 탭
import { useEffect, useRef, useState } from 'react';
import type { Exec, Done } from './BranchDialog';
import { goneOnDiscard, type Entry } from '../lib/changes';
import { open } from '@tauri-apps/plugin-dialog';
import { askOk, failText, lines, lsGet, lsSet, tryGit, type Report } from '../lib/git';
import { hookSaid } from '../lib/gitHint';
import { parentDir, repoName } from '../lib/repos';
import { branchNameError, fitCase } from '../push';
import Dialog, { Choice, ErrText, fieldCls, useErr } from '../ui/Dialog';
import { useEsc } from '../ui/useEsc';
import Button from '../ui/Button';
import { t } from '../i18n';
import StatusIcon from '../ui/StatusIcon';
import LongList from '../ui/LongList';
import PathLabel from '../ui/PathLabel';
import { statusLabel } from './ChangesSheet';

// 이번 merge 가 실제로 충돌로 멈춘 경우만 (git 이 시작도 하지 않고 거부할 때의 문장에도 conflict 가 들어 있음: 그때 취소를 권하면 먼저 하던 작업이 취소됨)
const isConflict = (err: string) => /^CONFLICT \(|Automatic merge failed/m.test(err);

// rebase 는 내 merge commit 을 없애고 그 안의 commit 을 하나씩 다시 적용함: 있으면 미리 알릴 글 (없으면 '')
export const mergeNote = async (repo: string, onto: string) => {
  const r = await tryGit(repo, ['log', '--merges', '--format=%h', `${onto}..HEAD`, '--']), n = r.ok ? lines(r.out).length : 0;
  return n ? t('내 commit에 merge commit이 {n}개 있습니다. rebase하면 merge commit은 없어지고 합쳐 둔 commit이 하나씩 다시 적용되어, 이미 해결한 충돌이 또 날 수 있습니다.', { n }) : '';
};

// 갈라진 한쪽(side)에만 있는 commit total 개 가운데 전에 반대쪽(ref)에 있던 것의 수. 원격에 있던 내 commit: 누가 강제 push 로 원격의 기록을 바꿈. 내 branch 에 있던 원격 commit: push 한 것을 내가 고쳐 씀(amend, rebase, reset)
// ponytail: branch 가 옮겨 다닌 최근 50 자리(reflog)만 봄. 그보다 오래된 일은 알리지 않음
const wasThere = async (repo: string, ref: string, side: string, total: number) => {
  const old = await tryGit(repo, ['log', '-g', '-n', '50', '--format=%H', ref, '--']);
  if (!old.ok) return 0;
  const tips = lines(old.out), first = await tryGit(repo, ['rev-parse', '-q', '--verify', `${ref}@{${tips.length}}`]); // 목록에는 옮겨 간 뒤의 자리만 있음: 맨 처음 옮기기 전의 자리(clone 한 그대로)는 따로 물음
  if (first.ok && !/^0+$/.test(first.out.trim())) tips.push(first.out.trim());
  const never = await tryGit(repo, ['log', '--format=%h', side, `^${ref}`, ...tips.map((h) => `^${h}`), '--']);
  return never.ok ? total - lines(never.out).length : 0;
};

// ---------- 갈라진 branch 의 pull ----------
// 로컬과 원격에 서로 없는 commit 이 있으면 git 은 합치는 방법이 정해져 있지 않다며 pull 을 거부함. 그래서 여기서 고르게 함 (고른 값은 다음 기본값)
export function PullDialog({ repo, branch, upstream, ahead, behind, onPull, onClose }: { repo: string; branch: string; upstream: string; ahead: number; behind: number; onPull: (how: 'merge' | 'rebase') => void; onClose: () => void }) {
  const [how, setHow] = useState<'merge' | 'rebase'>(() => (lsGet('ga.pull.how') === 'rebase' ? 'rebase' : 'merge'));
  const [note, setNote] = useState('');
  const [cut, setCut] = useState(0), [redone, setRedone] = useState(0);
  useEffect(() => {
    const up = `refs/remotes/${upstream}`, own = `refs/heads/${branch}`;
    mergeNote(repo, upstream).then(setNote); wasThere(repo, up, own, ahead).then(setCut); wasThere(repo, own, up, behind).then(setRedone);
  }, [repo, branch, upstream, ahead, behind]);
  return (
    <Dialog title={t('pull')} pic="pull" sub={upstream} onClose={onClose} onSubmit={() => { lsSet('ga.pull.how', how); onPull(how); }} submitLabel={`git pull ${how === 'rebase' ? '--rebase' : '--no-rebase'}`}>
      <div className="text-caption text-ink">{t('로컬과 원격이 갈라졌습니다 (내 commit {ahead}개, 원격 commit {behind}개). 합치는 방법을 고르세요.', { ahead, behind })}</div>
      {cut > 0 && <div className="text-small text-warn">{t('내 commit 가운데 {n}개는 전에 원격에 있던 것입니다. 누군가 강제 push로 원격의 기록을 바꾼 것일 수 있습니다. 합치면 원격에서 뺀 commit이 다시 들어갈 수 있으니 먼저 확인하세요.', { n: cut })}</div>}
      {redone > 0 && <div className="text-small text-warn">{t('원격 commit 가운데 {n}개는 이 branch에서 고쳐 쓰기 전의 commit입니다 (amend, rebase, reset). 합치면 고치기 전의 commit이 다시 들어옵니다.', { n: redone })}{redone === behind && ` ${t('고친 내용으로 원격을 바꾸려면 여기서 취소하고 터미널에서 git push --force-with-lease --force-if-includes 를 실행하세요. 함께 쓰는 branch라면 먼저 알리세요.')}`}</div>}
      <Choice on={how === 'merge'} title={t('merge')} onPick={() => setHow('merge')}>
        <div className="text-small text-gray">{t('원격 commit을 내 branch에 합칩니다. merge commit이 하나 생깁니다.')}</div>
      </Choice>
      <Choice on={how === 'rebase'} title={t('rebase')} onPick={() => setHow('rebase')}>
        <div className="text-small text-gray">{t('내 commit을 원격 commit 뒤로 옮깁니다. 히스토리가 한 줄로 남고 내 commit의 해시가 바뀝니다.')}</div>
        {note && <div className="mt-1 text-small text-warn">{note}</div>}
      </Choice>
    </Dialog>
  );
}

// ---------- 새 worktree ----------
// branch 하나를 다른 폴더에 따로 checkout 해 둠 (git worktree add <폴더> <branch>). 기본 자리와 이름은 본 worktree(home) 의 폴더를 따름: 어느 worktree 에서 만들어도 같게
export function WorktreeDialog({ repo, home, branch, onDone, report, onClose }: { repo: string; home: string; branch: string; onDone: (path: string, on: boolean, hook: string) => void; report: Report; onClose: () => void }) {
  const [parent, setParent] = useState(() => parentDir(home));
  const [name, setName] = useState(() => `${repoName(home).replace(':', '')}-${branch.replace(/[\\/]/g, '-')}`);
  const [busy, setBusy] = useState(false);
  const { err, setErr, on } = useErr('worktree', report);
  const under = parent.trim().replace(/^"(.*)"$/, '$1'), dest = under && name.trim() ? `${under.replace(/[\\/]+$/, '')}\\${name.trim()}` : ''; // 탐색기의 "경로로 복사"는 따옴표를 붙임
  const browse = async () => {
    try { const p = await open({ directory: true, multiple: false, title: t('저장 위치 선택') }); if (typeof p === 'string') { setParent(p); setErr(''); } }
    catch (e) { setErr(String(e)); }
  };
  const submit = async () => {
    if (!dest) return setErr(parent.trim() ? t('폴더 이름을 입력하세요') : t('저장 위치를 입력하세요'));
    // 상대 경로: git 은 저장소 기준으로 만들지만 이어서 여는 openRepo 는 받지 못함
    if (!/^([a-z]:[\\/]|\\\\)/i.test(dest)) return setErr(t('드라이브부터 시작하는 전체 경로를 입력하세요: {path}', { path: dest }));
    setBusy(true);
    const r = await tryGit(repo, ['worktree', 'add', dest, branch]);
    setBusy(false);
    if (r.ok) onDone(dest, on.current, hookSaid(r.out)); else setErr(r.err);
  };
  return (
    <Dialog title={t('새 worktree')} sub={branch} onClose={onClose} onSubmit={submit} submitLabel={t('worktree 만들기')} busy={busy}>
      <div className="text-small text-gray">{t('이 branch를 다른 폴더에 따로 checkout해 둡니다. 지금 폴더의 작업은 그대로 두고, 그 폴더에서 이 branch를 작업할 수 있습니다.')}</div>
      <label className="text-small text-gray">{t('저장 위치')}
        <span className="mt-1 flex gap-2">
          <input value={parent} spellCheck={false} onChange={(e) => { setParent(e.target.value); setErr(''); }} className={`${fieldCls} font-mono`} />
          <Button onClick={browse} disabled={busy}>{t('찾아보기')}</Button>
        </span>
      </label>
      <label className="text-small text-gray">{t('폴더 이름')}
        <input value={name} spellCheck={false} onChange={(e) => { setName(e.target.value); setErr(''); }} className={`${fieldCls} mt-1 font-mono`} />
      </label>
      <code className="block rounded-chip bg-canvas px-2.5 py-2 font-mono text-small break-all text-gray">{`git worktree add ${/\s/.test(dest) ? `"${dest}"` : dest || '…'} ${branch}`}</code>
      {err && <ErrText text={err} />}
    </Dialog>
  );
}

// ---------- 병합 ----------
export function MergeDialog({ repo, branch, locals, remotes, tags, initial = '', done, kept, report, onClose }: {
  repo: string; branch: string; locals: string[]; remotes: string[]; tags: string[]; initial?: string; done: Done; report: Report; onClose: () => void;
  kept: () => void; // merge 는 끝났는데 git 이 잠시 넣어 둔 변경(merge.autoStash)을 꺼내다 충돌해 stash 에 남았음을 알림
}) {
  const [src, setSrc] = useState(initial); // 원격 branch 는 refs/remotes/ 까지: 이름이 같은 로컬 branch 와 가르려고
  const name = src.replace(/^refs\/remotes\//, '');
  const [noFF, setNoFF] = useState(false);
  const [squash, setSquash] = useState(false); // commit 하나로 합쳐 가져오기: merge commit 없이 변경만 stage (--no-ff 와 함께 쓸 수 없음)
  const { err, setErr, on } = useErr('merge', report);
  const [busy, setBusy] = useState(false);
  // 이름이 같은 tag 나 로컬 branch 가 있을 때만 전체 이름으로 가리킴: 이름만 넘기면 git 이 그쪽을 merge 하고, 늘 전체 이름이면 merge commit 의 메시지에 그대로 적힘
  const far = src !== name, ref = !tags.includes(name) && !(far && locals.includes(name)) ? name : far ? src : `refs/heads/${name}`;
  const [none, setNone] = useState(false); // 가져올 commit 이 없음 (이미 들어 있음)
  useEffect(() => {
    let live = true;
    setNone(false);
    if (src) tryGit(repo, ['log', '-1', '--format=%h', `HEAD..${ref}`, '--']).then((r) => { if (live) setNone(r.ok && !r.out.trim()); });
    return () => { live = false; };
  }, [repo, src, ref]);
  const submit = async () => {
    if (!src) return setErr(t('merge할 branch를 고르세요'));
    setBusy(true);
    const top = async () => { const s = await tryGit(repo, ['rev-parse', '-q', '--verify', 'refs/stash']); return s.ok ? s.out.trim() : ''; };
    const before = await top();
    const r = await tryGit(repo, ['merge', ...(squash ? ['--squash', '--ff'] : noFF ? ['--no-ff'] : []), ref]);
    setBusy(false);
    if (r.ok && (await top()) !== before) { await done(''); kept(); onClose(); return; }
    if (r.ok && /^Already up to date/m.test(r.out)) { const m = t('이미 들어 있어 merge할 commit이 없습니다.'); if (on.current) setErr(m); else await done(m); return; }
    if (r.ok) { await done(squash ? t('{src} 의 변경을 stage했습니다. 변경에서 확인한 뒤 commit하세요.', { src: name }) : t('{src} → {branch} merge 완료', { src: name, branch })); onClose(); return; }
    // 충돌로 멈췄으면 cherry-pick 처럼 창을 닫고 원문을 알림: 히스토리 위의 띠와 변경에서 이어 감
    if (isConflict(r.err)) { onClose(); report(failText('merge', r.err), true); }
    else setErr(r.err);
    await done('');
  };
  return (
    <Dialog title={t('merge')} pic="merge" width={560} onClose={onClose} onSubmit={submit} submitLabel={t('merge')} busy={busy}>
      {/* 방향을 눈으로 보이게: 왼쪽(가져올 브랜치) → 오른쪽(받는 브랜치 = 현재 브랜치, 바꿀 수 없음) */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
        <label className="text-small text-gray">{t('가져올 branch')}
          <select autoFocus={!initial} value={src} onChange={(e) => { setSrc(e.target.value); setErr(''); }} className={`${fieldCls} mt-1`}>
            <option value="">{t('branch 선택…')}</option>
            <optgroup label={t('로컬')}>{locals.filter((l) => l !== branch).map((l) => <option key={l} value={l}>{l}</option>)}</optgroup>
            <optgroup label={t('원격')}>{remotes.map((r) => <option key={r} value={`refs/remotes/${r}`}>{r}</option>)}</optgroup>
          </select>
        </label>
        <span aria-hidden className="pb-1.5 text-title text-brand">→</span>
        <div className="text-small text-gray">{t('받는 branch (현재 branch)')}
          <div title={branch} className="mt-1 truncate rounded-btn border border-line bg-fill px-2.5 py-1.5 text-caption font-semibold text-ink">{branch || 'detached HEAD'}</div>
        </div>
      </div>
      {src && branch && <div className="text-small text-gray">{none ? t('{src} 의 commit은 이미 모두 {branch} 에 들어 있습니다.', { src: name, branch }) : t('{src} 의 commit이 {branch} 에 들어옵니다. {src} 는 바뀌지 않습니다.', { src: name, branch })}</div>}
      <label className="flex items-center gap-2 text-caption text-ink">
        <input type="checkbox" checked={noFF && !squash} disabled={squash} onChange={(e) => setNoFF(e.target.checked)} className="accent-(--color-brand)" />{t('fast-forward할 수 있어도 merge commit 만들기 (--no-ff)')}
      </label>
      <label className="flex items-center gap-2 text-caption text-ink" title={t('merge commit을 만들지 않습니다. 가져올 branch의 변경 전체가 stage된 채로 남고, 직접 commit하면 commit 하나가 됩니다.')}>
        <input type="checkbox" checked={squash} onChange={(e) => setSquash(e.target.checked)} className="accent-(--color-brand)" />{t('commit 하나로 합쳐 가져오기 (--squash)')}
      </label>
      {err && <ErrText text={err} />}
    </Dialog>
  );
}

// ---------- 태그 ----------
// remote: 만든 tag 를 push 할 원격 (등록된 첫 원격, 없으면 '')
export function TagDialog({ startHash, locals, tags, remote, unborn, exec, onClose }: { startHash: string; locals: string[]; tags: string[]; remote: string; unborn?: string; exec: Exec; onClose: () => void }) {
  const [name, setName] = useState('');
  const [from, setFrom] = useState<'head' | 'commit'>(startHash ? 'commit' : 'head');
  const [target, setTarget] = useState(startHash.slice(0, 10));
  const [msg, setMsg] = useState('');
  const [push, setPush] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState(''); // 만들었는데 push 가 실패한 tag: 그대로 다시 누르면 push 만 함. 무엇이든 고쳤으면 새로 만듦 (이름이 같으면 이미 있다고 알림)
  const now = JSON.stringify([name.trim(), from, target.trim(), msg.trim()]), onlyPush = made === now;
  const submit = async () => {
    const e = onlyPush ? '' : branchNameError(name, tags); // 태그 이름 규칙은 브랜치와 같음
    if (e) return setErr(t(e.replace(/branch/g, 'tag'))); // i18n-ok: 한국어 키 안의 단어 바꾸기
    if (from === 'commit' && !target.trim()) return setErr(t('대상 commit을 입력하세요'));
    if (from === 'head' && unborn) return setErr(unborn);
    const n = fitCase(name.trim(), tags);
    setBusy(true);
    const at = target.trim();
    // 대상이 로컬 branch 이름이면 refs/heads/ 로 (이름이 같은 tag 가 있으면 git 이 경고만 하고 tag 쪽 commit 에 붙임)
    let ok = onlyPush || await exec(['tag', ...(msg.trim() ? ['-a', '--cleanup=whitespace', '-m', msg.trim()] /* 기본값은 # 으로 시작하는 줄을 지움 */ : []), n, ...(from === 'commit' ? ['--end-of-options', locals.includes(at) ? `refs/heads/${at}` : at] : [])], t('tag {n} 만듦', { n }));
    if (ok) setMade(now);
    if (ok && push) ok = await exec(['push', remote, `refs/tags/${n}`], t('tag {n} push 완료', { n }));
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={t('tag')} pic="tag" onClose={onClose} onSubmit={submit} submitLabel={onlyPush && push ? t('push') : t('tag 만들기')} busy={busy}>
      <label className="text-small text-gray">{t('tag 이름')}
        <input autoFocus value={name} spellCheck={false} placeholder="v1.2.0" onChange={(e) => { setName(e.target.value); setErr(''); }} className={`${fieldCls} mt-1`} />
      </label>
      <Choice on={from === 'head'} title={t('현재 위치 (HEAD)')} onPick={() => { setFrom('head'); setErr(''); }} />
      <Choice on={from === 'commit'} title={t('지정한 commit')} onPick={() => { setFrom('commit'); setErr(''); }}>
        <input value={target} list="tag-targets" spellCheck={false} placeholder={t('commit 해시, branch')} onChange={(e) => { setTarget(e.target.value); setErr(''); }} className={`${fieldCls} mt-1.5 font-mono`} />
        <datalist id="tag-targets">{locals.map((l) => <option key={l} value={l} />)}</datalist>
      </Choice>
      <label className="text-small text-gray">{t('메시지 (선택, 입력하면 주석 tag)')}
        <textarea value={msg} rows={1} onChange={(e) => setMsg(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} className={`${fieldCls} mt-1 block max-h-48 field-sizing-content resize-none`} />
      </label>
      {remote && <label className="flex items-center gap-2 text-caption text-ink">
        <input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} className="accent-(--color-brand)" />{t('만든 뒤 {remote} 에 push', { remote })}
      </label>}
      {err && <div className="text-small text-danger">{err}</div>}
    </Dialog>
  );
}

// ---------- 폐기 ----------
// 추적 파일: HEAD 상태로 되돌림(스테이징 포함). 추적 안 된 파일, 스테이징된 새 파일(A): 디스크에서 삭제 (안에 다른 git 저장소가 있는 폴더는 지우지 않음)
const isNew = (e: Entry) => goneOnDiscard([e], []).length > 0;
export function DiscardDialog({ entries, note, onDiscard, onClose }: { entries: Entry[]; note: (es: Entry[]) => string; onDiscard: (es: Entry[]) => Promise<boolean>; onClose: () => void }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const all = entries.length > 0 && entries.every((e) => sel.has(e.file));
  const toggle = (f: string) => setSel((s) => { const x = new Set(s); if (x.has(f)) x.delete(f); else x.add(f); return x; });
  const pick = entries.filter((e) => sel.has(e.file)); // 창이 떠 있는 사이 사라진 변경은 세지 않음
  const submit = async () => {
    const gone = pick.filter(isNew).length;
    if (!(await askOk(`${t('변경 {n}개를 폐기할까요? 되돌릴 수 없습니다.', { n: pick.length })}${note(pick)}\n\n${gone ? `${t('새 파일 {n}개는 삭제됩니다.', { n: gone })}\n` : ''}${pick.slice(0, 12).map((e) => e.file).join('\n')}${pick.length > 12 ? '\n…' : ''}`))) return;
    setBusy(true);
    const ok = await onDiscard(pick);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={t('폐기')} sub={t('작업 중인 변경을 마지막 commit 상태로')} width={560} onClose={onClose} onSubmit={entries.length ? submit : undefined} submitLabel={`${t('선택한 변경 폐기')}${pick.length ? ` (${pick.length})` : ''}`} danger busy={busy} off={!pick.length}>
      {entries.length === 0 ? <div className="py-6 text-center text-caption text-gray">{t('폐기할 변경이 없습니다')}</div> : (
        <>
          <label className="flex items-center gap-2 px-2.5 text-caption text-gray">
            <input type="checkbox" checked={all} onChange={() => setSel(all ? new Set() : new Set(entries.map((e) => e.file)))} className="accent-(--color-danger)" />{t('전체 선택')}
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-btn border border-line">
            <LongList items={entries} row={(e) => (
              <label key={e.file} className="flex cursor-pointer items-center gap-2 border-b border-line px-2.5 py-1.5 text-caption last:border-b-0 hover:bg-fill">
                <input type="checkbox" checked={sel.has(e.file)} onChange={() => toggle(e.file)} className="accent-(--color-danger)" />
                <StatusIcon code={e.untracked ? '?' : e.code} label={statusLabel(e.untracked ? '?' : e.code)} />
                <PathLabel path={e.file} from={e.from} />
                {isNew(e) && <span className="flex-none text-small text-danger">{t('디스크에서 삭제됨')}</span>}
              </label>
            )} />
          </div>
        </>
      )}
    </Dialog>
  );
}

// ---------- 원격 관리 (저장소 설정 창의 탭 내용) ----------
type Remote = { name: string; url: string };
export function RemotePanel({ repo, exec, onLinked }: { repo: string; exec: Exec; onLinked: (name: string) => void }) { // onLinked: 원격을 더했거나 주소를 바꾼 뒤 바로 fetch (받아 온 것이 있어야 목록과 메뉴에 나옴)
  const [list, setList] = useState<Remote[] | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const load = async () => {
    const r = await tryGit(repo, ['remote', '-v']);
    if (!r.ok) return setErr(r.err);
    const m = new Map<string, string>();
    // 줄 모양: <이름> TAB <주소> (fetch). 주소에 공백이 들어갈 수 있어 공백으로 자르지 않음. 부분 clone 은 뒤에 [blob:none] 같은 표시가 더 붙음
    for (const l of lines(r.out)) { const [n, rest = ''] = l.split('\t'); const u = rest.replace(/ \((fetch|push)\)( \[[^\]]*\])?$/, ''); if (n && u && !m.has(n)) m.set(n, u); }
    setList([...m].map(([n, u]) => ({ name: n, url: u })));
    setEdit((e) => Object.fromEntries(Object.entries(e).filter(([n]) => m.has(n)))); // 없어진 원격의 고치던 칸은 닫음 (남으면 Esc 를 가로챔)
    if (!m.size) setName((v) => v || 'origin'); // 첫 원격은 보통 origin (추가에 실패했으면 적던 이름 그대로)
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번
  const stopEdit = (n: string) => setEdit(({ [n]: _, ...rest }) => rest);
  useEsc(() => setEdit({}), Object.keys(edit).length > 0); // 주소를 고치던 중의 Esc 는 창이 아니라 그 칸을 닫음
  // 앞의 명령이 끝나기 전에 거듭 누른 것은 버림 (추가를 두 번 누르면 둘째가 '이미 있음'으로 실패). 실패해도 목록을 다시 읽음: 앱 밖에서 지운 원격이 남지 않게
  const going = useRef(false);
  const run = async (args: string[], msg: string) => {
    if (going.current) return false;
    going.current = true;
    setErr('');
    try {
      const ok = await exec(args, msg);
      await load();
      return ok;
    } finally { going.current = false; }
  };
  const saveUrl = async (n: string, u: string) => {
    if (!u.trim()) return setErr(t('주소를 입력하세요'));
    if (list?.some((r) => r.name === n && r.url === u.trim())) return stopEdit(n);
    if (await run(['remote', 'set-url', n, u.trim()], t('원격 {name} 주소 변경', { name: n }))) { stopEdit(n); onLinked(n); }
  };
  const add = async () => {
    const n = name.trim();
    if (!/^[\w.-]+$/.test(n) || /^[-.]|\.\.|\.lock$/.test(n)) return setErr(t('원격 이름은 영문, 숫자, ._- 만 쓸 수 있습니다')); // 뒤쪽 조건은 이 글자들 가운데 git 이 거부하는 것과 옵션으로 읽히는 '-'
    // 대소문자만 다른 이름은 git 이 받아 주지만, Windows 에서는 원격 추적 branch 의 폴더가 하나라 fetch 가 있던 원격의 것을 덮어씀
    if (list?.some((r) => r.name.toLowerCase() === n.toLowerCase())) return setErr(t('같은 이름이 이미 있습니다. 다른 이름으로 하거나, 있던 것을 먼저 지우세요.'));
    if (!url.trim()) return setErr(t('주소를 입력하세요'));
    if (await run(['remote', 'add', name.trim(), url.trim()], t('원격 {name} 추가', { name: name.trim() }))) { setName(''); setUrl(''); onLinked(name.trim()); }
  };
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-btn border border-line">
        {list === null ? !err && <div className="p-4 text-center text-caption text-gray">{t('불러오는 중…')}</div>
          : list.length === 0 ? <div className="p-4 text-center text-caption text-gray">{t('원격 저장소가 없습니다')}</div>
          : list.map((r) => {
            const e = edit[r.name];
            return (
              <div key={r.name} className="flex items-center gap-2 border-b border-line px-2.5 py-2 last:border-b-0">
                <span className="w-24 flex-none truncate text-caption font-semibold text-ink" title={r.name}>{r.name}</span>
                {e === undefined
                  ? <span className="min-w-0 flex-1 font-mono text-small break-all text-gray">{r.url}</span>
                  : <input autoFocus value={e} spellCheck={false} onChange={(ev) => setEdit({ ...edit, [r.name]: ev.target.value })} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); saveUrl(r.name, e); } }} className={`${fieldCls} flex-1 font-mono`} />}
                {e === undefined ? (
                  <>
                    <Button size="xs" onClick={() => setEdit({ ...edit, [r.name]: r.url })}>{t('주소 변경')}</Button>
                    <Button size="xs" className="!text-danger" onClick={async () => { if (await askOk(`${t("원격 '{name}' 을(를) 목록에서 제거할까요?", { name: r.name })}\n\n${r.url}\n\n${t('서버의 저장소는 지워지지 않습니다. 이 원격의 원격 추적 branch는 로컬에서 사라집니다.')}`)) run(['remote', 'remove', r.name], t('원격 {name} 제거', { name: r.name })); }}>{t('제거')}</Button>
                  </>
                ) : (
                  <>
                    <Button size="xs" variant="primary" onClick={() => saveUrl(r.name, e)}>{t('저장')}</Button>
                    <Button size="xs" onClick={() => stopEdit(r.name)}>{t('취소')}</Button>
                  </>
                )}
              </div>
            );
          })}
      </div>
      <div className="mt-1 text-small font-semibold text-gray">{t('원격 추가')}</div>
      {/* 좁은 창에서는 주소 칸과 버튼이 다음 줄로 내려감 */}
      <div className="flex flex-wrap gap-2">
        <input value={name} spellCheck={false} placeholder={t('이름 (upstream)')} onChange={(e) => { setName(e.target.value); setErr(''); }} className={`${fieldCls} w-36! flex-none`} />
        <input value={url} spellCheck={false} placeholder={t('https://… 또는 git@…:…')} onChange={(e) => { setUrl(e.target.value); setErr(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} className={`${fieldCls} min-w-0 flex-[1_1_12rem]`} />
        <Button variant="primary" onClick={add}>{t('추가')}</Button>
      </div>
      {err && <div className="text-small whitespace-pre-wrap text-danger">{err}</div>}
    </>
  );
}
