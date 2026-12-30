// push 대상 선택 창: 원격 브랜치 선택(추적 중이면 기본 선택, 없으면 빈값) / 같은 이름으로 새로 만들기 / 다른 이름으로 새로 만들기
import { useEffect, useState } from 'react';
import { branchNameError, pushArgs, splitRemote, strayUpstream, type PushTarget } from '../push';
import { rewrote } from '../lib/git';
import Dialog, { Choice, fieldCls } from '../ui/Dialog';
import { t } from '../i18n';

type Props = {
  repo: string;
  local: string;
  upstream: string; // '' = 추적 없음
  ahead: number; // upstream 에 없는 commit 수 (보낼 곳이 upstream 일 때만 맞음)
  behind: number; // upstream 에만 있는 commit 수
  remoteBranches: string[]; // origin/develop …
  remotes: string[]; // 등록된 원격 이름들
  tags: string[]; // 로컬 tag 이름들
  locals: string[]; // 로컬 branch 이름들
  onCancel: () => void;
  onPush: (args: string[]) => void;
};

type Kind = PushTarget['kind'];

export default function PushDialog({ repo, local, upstream, ahead, behind, remoteBranches, remotes, tags, locals, onCancel, onPush }: Props) {
  const stray = strayUpstream(local, upstream, locals);
  const [kind, setKind] = useState<Kind>(upstream && !stray ? 'pick' : 'same'); // 처음 push 하는 branch 는 같은 이름으로 만드는 일이 대부분
  const live = remoteBranches.includes(upstream); // 추적하던 branch 가 원격에서 지워졌으면 고르지 않은 채로: 그대로 push 하면 서버에 되살아남
  const [picked, setPicked] = useState(live ? upstream : '');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  // 원격이 앞서 있으면 보내 봐야 거부됨 (이 앱에는 강제 push 가 없음): 보내기 전에 까닭을 알림. push 한 것을 고쳐 쓴 branch 면 할 일이 다름
  const [late, setLate] = useState('');
  useEffect(() => { if (live && behind) rewrote(repo, local, upstream).then((r) => setLate(r || t('원격에 내 쪽에 없는 commit이 있습니다. pull 로 먼저 받은 뒤 push 하세요.'))); }, [repo, local, upstream, live, behind]);
  // 새로 만들 원격: 추적 중인 원격 → 등록된 첫 원격(origin 이 있으면 origin). 원격이 둘 이상이면 창에서 고름
  const [remote, setRemote] = useState(splitRemote(upstream || '/').remote || remotes[0] || 'origin');
  const at = remotes.length > 1 && (
    <select value={remote} onChange={(e) => { setRemote(e.target.value); setErr(''); }} aria-label={t('원격')} className={`${fieldCls} w-auto! max-w-40 min-w-0`}>
      {remotes.map((r) => <option key={r} value={r}>{r}</option>)}
    </select>
  );

  // 이미 있는 원격 branch: 새로 만드는 것이 아님
  const there = remoteBranches.includes(`${remote}/${local}`);
  const choose = (k: Kind) => { setKind(k); setErr(''); };
  const dest = kind === 'pick' ? picked : kind === 'same' ? `${remote}/${local}` : name.trim() && `${remote}/${name.trim()}`;
  const stuck = live && dest === upstream ? late : '';
  const submit = () => {
    if (kind === 'pick' && !picked) return setErr(t('보낼 원격 branch를 고르세요'));
    if (kind === 'other') { const e = branchNameError(name, remoteBranches.filter((b) => b.startsWith(`${remote}/`)).map((b) => splitRemote(b).branch)); if (e) return setErr(t(e)); }
    // 같은 이름의 원격 branch 가 이미 있고 따로 추적하는 것이 있음(fork 의 main 으로 보내지만 pull 은 upstream 에서): 목록에서 고른 것처럼 추적은 그대로 둠
    const target: PushTarget = kind === 'pick' ? { kind, remoteBranch: picked } : kind === 'same' ? (there && live && !stray ? { kind: 'pick', remoteBranch: `${remote}/${local}` } : { kind }) : { kind, name };
    onPush(pushArgs(local, target, remote, tags));
  };

  return (
    <Dialog title={t('push')} pic="push" sub={`${local}${live && dest === upstream ? `, ${t('commit {n}개', { n: ahead })}` : ''}`} onClose={onCancel} onSubmit={submit} off={!!stuck} submitLabel={dest ? t('{dest}(으)로 push', { dest }) : t('push')}>
      <Choice on={kind === 'pick'} title={t('원격 branch 선택')} onPick={() => choose('pick')} err={err || stuck}>
        <select value={picked} onChange={(e) => { setPicked(e.target.value); setErr(''); }} aria-label={t('원격 branch 선택')} className={`${fieldCls} mt-1.5`}>
          <option value="">{t('원격 branch 선택…')}</option>
          {remoteBranches.map((r) => <option key={r} value={r}>{r === upstream ? `${r}  ${t('(추적 중)')}` : r}</option>)}
        </select>
        {!live && <div className="mt-1 text-small text-gray">{upstream ? t('추적하던 {upstream} 이(가) 보이지 않습니다. 원격에서 삭제된 branch일 수 있습니다.', { upstream }) : t('추적 중인 원격 branch가 없습니다')}</div>}
      </Choice>
      {!(there && remotes.length < 2 && upstream === `${remote}/${local}`) && <Choice on={kind === 'same'} title={there ? t('같은 이름의 원격 branch') : t('같은 이름으로 새로 만들기')} onPick={() => choose('same')} err={err || stuck}>
        {at ? <div className="mt-1.5 flex items-center gap-1.5 text-small text-gray">{at}<span className="min-w-0 truncate">/ {local}</span></div> : <div className="mt-0.5 truncate text-small text-gray">{remote}/{local}</div>}
      </Choice>}
      <Choice on={kind === 'other'} title={t('다른 이름으로 새로 만들기')} onPick={() => choose('other')} err={err || stuck}>
        <div className="mt-1.5 flex items-center gap-1.5">
          {at}<span className="text-small text-gray">{at ? '/' : `${remote}/`}</span>
          <input value={name} spellCheck={false} placeholder={t('feature/새-branch')} onChange={(e) => { setName(e.target.value); setErr(''); }} aria-label={t('다른 이름으로 새로 만들기')} className={`${fieldCls} flex-1`} />
        </div>
      </Choice>
    </Dialog>
  );
}
