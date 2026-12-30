// 브랜치 창 (SourceTree식 두 탭): 새 브랜치(기준 커밋, 바로 체크아웃) / 브랜치 삭제(로컬, 원격 다중 선택, 강제 삭제)
import { useState, type ReactNode } from 'react';
import type { RailItem } from './BranchRail';
import { askOk, list, lostBy, tryGit, type Report } from '../lib/git';
import { branchNameError, fitCase, splitRemote } from '../push';
import Dialog, { Choice, ErrText, fieldCls, useErr } from '../ui/Dialog';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import { t } from '../i18n';

export type Exec = (args: string[], okMsg: string) => Promise<boolean>; // git 실행 → 성공 시 보고 + 새로고침
export type Done = (msg: string) => Promise<void>; // 보고('' 이면 생략) + 새로고침

type Props = {
  tab: 'new' | 'delete';
  repo: string;
  branch: string; // 현재 브랜치 ('' = 분리된 HEAD)
  locals: RailItem[];
  remotes: string[];
  startHash: string; // 그래프에서 선택한 커밋 ('' = 없음)
  startRef?: string; // 브랜치 우클릭 메뉴에서 고른 기준 브랜치 (있으면 startHash 보다 먼저)
  startName?: string; // 새 branch 이름 칸의 처음 값 (원격 branch 더블클릭: 원격 branch 이름)
  exec: Exec;
  switchTo: (name: string, args: string[], told: string) => Promise<boolean>; // 전환: 작업 중인 변경이 겹치면 stash 에 넣고 할지 물음
  done: Done;
  report: Report;
  leaveOk?: (to: string) => Promise<boolean>; // 분리된 HEAD 에서 다른 곳으로 전환할 때: 어느 branch 에도 없는 commit 을 떠나도 되는지
  keepWhy: (name: string) => string | undefined; // 그 로컬 branch 를 지울 수 없는 까닭
  unborn?: string; // 현재 branch 에 commit 이 없어 HEAD 를 기준으로 삼을 수 없는 까닭
  stopped: string; // 멈춘 작업이 있어 전환할 수 없는 까닭 ('' = 전환할 수 있음)
  onClose: () => void;
};

export default function BranchDialog(p: Props) {
  const [tab, setTab] = useState(p.tab);
  const tabBtn = (k: 'new' | 'delete', label: string) => (
    <button type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
      className={`-mb-px border-b-2 px-3 py-1.5 text-caption font-medium transition-colors ${tab === k ? 'border-brand text-ink' : 'border-transparent text-gray hover:text-ink'}`}>{label}</button>
  );
  const tabs = <div role="tablist" className="mb-1 flex border-b border-line">{tabBtn('new', t('새 branch'))}{tabBtn('delete', t('branch 삭제'))}</div>;
  return tab === 'new' ? <NewBranch {...p} tabs={tabs} /> : <DeleteBranches {...p} tabs={tabs} />;
}

function NewBranch({ branch, locals, remotes, startHash, startRef = '', startName = '', exec, switchTo, leaveOk, unborn, stopped, onClose, tabs }: Props & { tabs: ReactNode }) {
  const [name, setName] = useState(startName);
  const [from, setFrom] = useState<'head' | 'commit'>(startRef || startHash ? 'commit' : 'head');
  const [hash, setHash] = useState(startRef || startHash.slice(0, 10));
  const [go, setGo] = useState(true), checkout = go && !stopped; // 멈춘 작업이 있으면 만들기만 함
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const e = branchNameError(name, locals.map((l) => l.name));
    if (e) return setErr(t(e));
    if (from === 'commit' && !hash.trim()) return setErr(t('commit을 입력하세요'));
    if (from === 'head' && unborn && !checkout) return setErr(unborn); // checkout 까지 하면 git 이 빈 branch 의 이름만 바꿔 됨
    const start = from === 'commit' ? [hash.trim()] : [];
    if (checkout && start.length && leaveOk && !(await leaveOk(start[0]))) return;
    setBusy(true);
    // --no-track: 원격 브랜치를 기준으로 삼아도 새 브랜치가 그 원격 브랜치를 추적하지 않게 함 (이름이 다른 브랜치로 잘못 push 하는 것 방지)
    // 단, 원격 branch 를 같은 이름의 로컬 branch 로 따는 경우에는 추적(--track): 만든 뒤 pull 과 push 가 바로 됨
    const same = from === 'commit' && remotes.includes(hash.trim()) && splitRemote(hash.trim()).branch === name.trim();
    const track = same ? '--track' : '--no-track', as = fitCase(name.trim(), locals.map((l) => l.name));
    const told = t('branch {name} 만듦', { name: as });
    const rev = start.length ? ['--end-of-options', ...start] : []; // '-' 로 시작하는 입력을 git 이 옵션으로 읽지 않게
    const ok = checkout && start.length ? await switchTo(start[0], [track, '--create', as, ...rev], told) : await exec(checkout ? ['switch', track, '--create', as] : ['branch', track, as, ...rev], told);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={t('branch')} pic="branch" onClose={onClose} onSubmit={submit} submitLabel={t('branch 만들기')} busy={busy}>
      {tabs}
      <div className="text-small text-gray">{t('현재 branch:')} <span className="text-ink">{branch || 'detached HEAD'}</span></div>
      <label className="text-small text-gray">{t('새 branch')}
        <input autoFocus value={name} spellCheck={false} placeholder={t('feature/새-branch')} onChange={(e) => { setName(e.target.value); setErr(''); }} className={`${fieldCls} mt-1`} />
      </label>
      <Choice on={from === 'head'} title={t('현재 위치 (HEAD)')} onPick={() => { setFrom('head'); setErr(''); }} />
      <Choice on={from === 'commit'} title={t('지정한 commit')} onPick={() => { setFrom('commit'); setErr(''); }}>
        <input value={hash} spellCheck={false} placeholder={t('commit 해시, branch, tag')} onChange={(e) => { setHash(e.target.value); setErr(''); }} className={`${fieldCls} mt-1.5 font-mono`} />
        {!startRef && startHash && <div className="mt-1 text-small text-gray">{t('고른 commit이 채워져 있습니다')}</div>}
      </Choice>
      <label title={stopped || undefined} className={`flex items-center gap-2 text-caption ${stopped ? 'text-silver' : 'text-ink'}`}>
        <input type="checkbox" disabled={!!stopped} checked={checkout} onChange={(e) => setGo(e.target.checked)} className="accent-(--color-brand)" />{t('새 branch checkout')}
      </label>
      {err && <div className="text-small text-danger">{err}</div>}
    </Dialog>
  );
}

function DeleteBranches({ repo, branch, locals, remotes, exec, done, report, keepWhy, onClose, tabs }: Props & { tabs: ReactNode }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const { err, setErr } = useErr('branch', report);
  const rows = [...locals.map((l) => ({ name: l.name, remote: false, gone: l.track.gone, off: keepWhy(l.name), away: !!l.worktree })), ...remotes.map((r) => ({ name: r, remote: true, gone: false, off: undefined, away: false }))];
  // 추적하던 원격 branch 가 서버에서 지워진 로컬 branch (fetch --prune 뒤에 드러남): 정리 후보라 한 번에 고르게 함
  const gone = rows.filter((r) => r.gone && !r.off).map((r) => r.name);
  // 고른 것의 키: 로컬과 원격을 가름 (로컬 branch 이름이 `origin/foo` 처럼 원격 branch 와 같을 수 있음)
  const id = (r: { name: string; remote: boolean }) => (r.remote ? 'r:' : 'l:') + r.name;
  const count = rows.filter((r) => sel.has(id(r))).length; // 일부만 지워지고 실패했을 때, 이미 지운 것은 세지 않음
  const toggle = (n: string) => setSel((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; });

  const submit = async () => {
    const loc = rows.filter((r) => !r.remote && sel.has(id(r))).map((r) => r.name);
    const rem = rows.filter((r) => r.remote && sel.has(id(r))).map((r) => r.name);
    if (!loc.length && !rem.length) return setErr(t('지울 branch를 고르세요'));
    const msg = [loc.length && t('로컬 {n}개:\n{list}', { n: loc.length, list: list(loc) }), rem.length && t('원격 {n}개 (서버에서 삭제):\n{list}', { n: rem.length, list: list(rem) })].filter(Boolean).join('\n');
    const lost = loc.length && (force || rem.length) ? (await lostBy(repo, loc, rem)).text : ''; // 원격도 지우면 강제가 아니어도: git 은 그 원격 branch 에 있다는 이유로 로컬을 지움
    if (!(await askOk(`${t('branch를 삭제할까요?')}${force ? ` ${t('(강제)')}` : ''}\n\n${msg}${lost && `\n\n${lost}`}${rem.length ? `\n\n${t('원격 branch 삭제는 다른 사람에게도 바로 반영됩니다.')}` : ''}`))) return;
    setBusy(true);
    let ok = true;
    if (loc.length) {
      let r = await tryGit(repo, ['branch', force ? '-D' : '-d', ...loc]);
      // 병합 안 된 브랜치: 강제 삭제 다시 묻기
      // git 은 지울 수 있는 것은 이미 지웠음: 거부된 것만 다시 지움 (전부 다시 넘기면 이미 없는 branch 때문에 실패로 끝남)
      const kept = [...(r.ok ? '' : r.err).matchAll(/branch '(.+?)' is not fully merged/g)].map((m) => m[1]);
      // 다른 이유로 거부된 branch(다른 worktree 에서 쓰는 중 등)의 오류: 강제 삭제가 되어도 가려지지 않게 따로 둠
      const other = kept.length ? (r.ok ? '' : r.err).split('\n').filter((l) => /^error: /.test(l) && !/is not fully merged/.test(l)).join('\n') : '';
      if (!r.ok && !force && kept.length && await askOk(`${t('merge되지 않은 commit이 있는 branch가 있습니다. 강제로 삭제할까요?')}\n\n${list(kept)}\n\n${(await lostBy(repo, kept, rem)).text}`)) {
        r = await tryGit(repo, ['branch', '-D', ...kept]);
        if (other) r = { ok: false, err: [other, r.ok ? '' : r.err].filter(Boolean).join('\n') };
      }
      if (!r.ok) { ok = false; setErr(r.err); }
    }
    const byRemote = new Map<string, string[]>();
    for (const rb of rem) { const { remote, branch: b } = splitRemote(rb); byRemote.set(remote, [...(byRemote.get(remote) ?? []), b]); }
    for (const [remote, bs] of byRemote) ok = (await exec(['push', remote, '--delete', ...bs.map((b) => `refs/heads/${b}`)], t('원격 branch {n}개 삭제', { n: bs.length }))) && ok; // refs/heads/: 원격에 이름이 같은 tag 가 있어도 branch 만 지움
    if (ok) await done(t('branch {n}개 삭제', { n: loc.length + rem.length }));
    else await done('');
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Dialog title={t('branch')} pic="branch" width={520} onClose={onClose} onSubmit={submit} submitLabel={`${t('branch 삭제')}${count ? ` (${count})` : ''}`} danger busy={busy}>
      {tabs}
      {gone.length > 0 && (
        <div className="flex items-center gap-2 text-small text-gray">
          <span className="min-w-0 flex-1">{t('원격 branch가 삭제된 로컬 branch가 {n}개 있습니다. 서버에서 merge가 끝나 지워진 작업일 수 있습니다.', { n: gone.length })}</span>
          <Button size="xs" className="flex-none" onClick={() => setSel((s) => new Set([...s, ...gone.map((n) => 'l:' + n)]))}>{t('{n}개 선택', { n: gone.length })}</Button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto rounded-btn border border-line">
        {rows.map((r) => {
          const cur = !r.remote && r.name === branch;
          return (
            <label key={(r.remote ? 'r:' : 'l:') + r.name} title={r.off || r.name}
              className={`flex items-center gap-2 border-b border-line px-2.5 py-1.5 text-caption last:border-b-0 ${r.off ? 'opacity-45' : 'cursor-pointer hover:bg-fill'}`}>
              <input type="checkbox" disabled={!!r.off} checked={sel.has(id(r))} onChange={() => toggle(id(r))} className="accent-(--color-danger)" />
              <span className="min-w-0 flex-1 truncate text-ink">{r.name}</span>
              {cur && <Badge variant="brand">{t('현재')}</Badge>}{!cur && r.away && <Badge variant="neutral" className="flex-none">worktree</Badge>}
              {r.gone && <Badge variant="neutral" className="flex-none text-silver">{t('원격 삭제됨')}</Badge>}
              <span className="w-8 flex-none text-right text-small text-gray">{r.remote ? t('원격') : t('로컬')}</span>
            </label>
          );
        })}
      </div>
      <label className="flex items-center gap-2 text-caption text-ink">
        <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} className="accent-(--color-danger)" />{t('merge 상태에 관계없이 강제 삭제')}
      </label>
      {err && <ErrText text={err} />}
    </Dialog>
  );
}
