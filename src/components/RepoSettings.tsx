// 저장소 설정 창: 원격, 사용자 정보, 고급
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Exec } from './BranchDialog';
import { RemotePanel } from './OpsDialogs';
import Dialog, { fieldCls } from '../ui/Dialog';
import Button from '../ui/Button';
import Segmented from '../ui/Segmented';
import { t, tx } from '../i18n';

const errText = (e: unknown) => tx(String(e).trim());
const pathCls = 'min-w-0 flex-1 truncate rounded-btn bg-canvas px-2.5 py-1.5 font-mono text-small text-ink';

// ---------- 저장소 설정 ----------
type Tab = 'remote' | 'user' | 'adv';
const AUTO_FETCH_MIN = [5, 10, 30];

export function RepoSettingsDialog({ repo, exec, autoMin, onAutoMin, onClose }: {
  repo: string; exec: Exec; autoMin: number; onAutoMin: (min: number) => void; onClose: () => void; // autoMin: 자동 fetch 주기(분), 0 = 끔
}) {
  const [tab, setTab] = useState<Tab>('remote');
  const [id, setId] = useState<string[] | null>(null); // [저장소 이름, 저장소 이메일, 전역 이름, 전역 이메일]
  const [useGlobal, setUseGlobal] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState<{ text: string; err?: boolean } | null>(null);
  const fail = (e: unknown) => setNote({ text: errText(e), err: true });
  useEffect(() => {
    invoke<string[]>('repo_identity', { repo }).then((v) => { setId(v); setName(v[0]); setEmail(v[1]); setUseGlobal(!v[0] && !v[1]); }, fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번
  const who = (n: string, e: string) => (n || e ? `${n} <${e}>` : t('(정해지지 않음)'));
  const saveUser = async () => {
    if (!useGlobal && (!name.trim() || !email.trim())) return setNote({ text: t('이름과 이메일을 모두 입력하세요'), err: true });
    try {
      await invoke('set_repo_identity', { repo, name: useGlobal ? '' : name, email: useGlobal ? '' : email });
      setNote({ text: t('저장됨') });
    } catch (e) { fail(e); }
  };
  const edit = (set: (v: string) => void) => (e: { target: { value: string } }) => { set(e.target.value); setNote(null); };
  const config = `${repo}\\.git\\config`;
  return (
    <Dialog title={t('저장소 설정')} width={600} onClose={onClose} onSubmit={tab === 'user' && id ? saveUser : undefined} submitLabel={t('저장')}>
      <div>
        <Segmented<Tab> label={t('저장소 설정')} value={tab} onChange={(k) => { setTab(k); setNote(null); }}
          items={[{ key: 'remote', label: t('원격') }, { key: 'user', label: t('사용자 정보') }, { key: 'adv', label: t('고급') }]} />
      </div>
      <div className="flex min-h-56 flex-1 flex-col gap-2.5">
        {tab === 'remote' && <RemotePanel repo={repo} exec={exec} />}
        {tab === 'user' && (id === null ? !note && <div className="p-4 text-center text-caption text-gray">{t('불러오는 중…')}</div> : (
          <>
            <label className="flex items-center gap-2 text-caption text-ink">
              <input type="checkbox" checked={useGlobal} onChange={(e) => { setUseGlobal(e.target.checked); setNote(null); }} className="accent-(--color-brand)" />{t('전역 사용자 설정 사용')}
            </label>
            <label className="text-small text-gray">{t('이름')}
              <input value={name} disabled={useGlobal} spellCheck={false} onChange={edit(setName)} className={`${fieldCls} mt-1 disabled:opacity-50`} />
            </label>
            <label className="text-small text-gray">{t('이메일')}
              <input value={email} disabled={useGlobal} spellCheck={false} onChange={edit(setEmail)} className={`${fieldCls} mt-1 disabled:opacity-50`} />
            </label>
            <div className="text-caption text-ink">{t('이 저장소의 commit 작성자: {who}', { who: useGlobal ? who(id[2], id[3]) : who(name.trim(), email.trim()) })}</div>
            <div className="text-small text-gray">{t('전역 설정: {who}', { who: who(id[2], id[3]) })}</div>
          </>
        ))}
        {tab === 'adv' && (
          <>
            <div className="text-small text-gray">{t('원격 상태 자동 확인')}</div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-caption text-ink">
                <input type="checkbox" checked={autoMin > 0} onChange={(e) => onAutoMin(e.target.checked ? 10 : 0)} className="accent-(--color-brand)" />{t('자동으로 fetch')}
              </label>
              <select aria-label={t('원격 상태 자동 확인')} value={autoMin || 10} disabled={!autoMin} onChange={(e) => onAutoMin(Number(e.target.value))} className={`${fieldCls} !w-28 disabled:opacity-50`}>
                {AUTO_FETCH_MIN.map((m) => <option key={m} value={m}>{t('{n}분마다', { n: m })}</option>)}
              </select>
            </div>
            <div className="text-small text-gray">{t('다른 원격 작업이 없을 때만 실행합니다. 실패해도 알리지 않고 다음 차례에 다시 시도합니다.')}</div>
            <div className="mt-2 text-small text-gray">{t('설정 파일')}</div>
            <div className="flex items-center gap-2">
              <span title={config} className={pathCls}>{config}</span>
              <Button onClick={() => invoke('open_path', { repo, rel: '.git/config' }).catch(fail)}>{t('열기')}</Button>
            </div>
          </>
        )}
        {note && <div className={`text-small whitespace-pre-wrap ${note.err ? 'text-danger' : 'text-success'}`}>{note.text}</div>}
      </div>
    </Dialog>
  );
}
