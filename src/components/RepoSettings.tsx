// 저장소 설정 창: 원격, 작성자, 고급. 작성자 탭은 이 저장소의 commit 작성자를 등록해 둔 작성자 중에서 고름 (목록 추가는 제목 표시줄의 작성자 메뉴)
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { Exec } from './BranchDialog';
import { RemotePanel } from './OpsDialogs';
import Dialog, { Choice } from '../ui/Dialog';
import Button from '../ui/Button';
import Segmented from '../ui/Segmented';
import { loadAuthors, sameAuthor, uniqAuthors, type Author } from '../lib/authors';
import { t, tx } from '../i18n';

const errText = (e: unknown) => tx(String(e).trim());
const pathCls = 'min-w-0 flex-1 truncate rounded-btn bg-canvas px-2.5 py-1.5 font-mono text-small text-ink';

// ---------- 저장소 설정 ----------
type Tab = 'remote' | 'author' | 'adv';

// known: 다른 저장소들이 쓰고 있는 작성자 (고를 수 있는 목록에 합침). onAuthor: 이 저장소의 작성자를 바꿈 (보는 작성자와 저장소 목록을 다시 맞춰야 함)
export function RepoSettingsDialog({ repo, exec, known, onAuthor, onRemote, onClose }: { repo: string; exec: Exec; known: Author[]; onAuthor: () => void; onRemote: (name: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('remote');
  const [id, setId] = useState<string[] | null>(null); // [저장소 이름, 저장소 이메일, 전역 이름, 전역 이메일]
  const [err, setErr] = useState('');
  const fail = (e: unknown) => setErr(errText(e));
  const readId = () => invoke<string[]>('repo_identity', { repo }).then(setId, fail);
  useEffect(() => { readId(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번
  const local = id && (id[0] || id[1]) ? { name: id[0] || id[2], email: id[1] || id[3] } : null; // 이 저장소에 정한 작성자 (비운 쪽은 git 처럼 전역 값)
  const global = { name: id?.[2] ?? '', email: id?.[3] ?? '' };
  const list = uniqAuthors([...loadAuthors(), ...known, ...(local ? [local] : [])]).filter((a) => a.name && a.email && !sameAuthor(a, global));
  // null = 저장소 값을 지워 전역 설정을 따름
  const pick = (a: Author | null) => invoke('set_repo_identity', { repo, name: a?.name ?? '', email: a?.email ?? '' }).then(() => { setErr(''); readId(); onAuthor(); }, fail);
  // 설정 파일의 실제 자리 (worktree 에서는 .git 이 파일이고 설정은 본 저장소의 .git 안에 있음)
  const [config, setConfig] = useState(`${repo}\\.git\\config`);
  useEffect(() => {
    invoke<string>('git', { repo, args: ['rev-parse', '--git-path', 'config'] }).then((p) => {
      const x = p.trim().split('/').join('\\');
      if (x) setConfig(/^[A-Za-z]:|^\\\\/.test(x) ? x : `${repo}\\${x}`);
    }, () => {});
  }, [repo]);
  return (
    <Dialog title={t('저장소 설정')} width={600} onClose={onClose}>
      <div>
        <Segmented<Tab> label={t('저장소 설정')} value={tab} onChange={(k) => { setTab(k); setErr(''); }}
          items={[{ key: 'remote', label: t('원격') }, { key: 'author', label: t('작성자') }, { key: 'adv', label: t('고급') }]} />
      </div>
      <div className="flex min-h-56 flex-1 flex-col gap-2.5">
        {tab === 'remote' && <RemotePanel repo={repo} exec={exec} onLinked={onRemote} />}
        {tab === 'author' && (id === null ? !err && <div className="p-4 text-center text-caption text-gray">{t('불러오는 중…')}</div> : (
          <>
            <div className="text-caption text-ink">{t('이 저장소의 commit 작성자')}</div>
            <Choice on={!local || sameAuthor(local, global)} title={global.name || t('(정해지지 않음)')} onPick={() => pick(null)}>
              <div className="truncate text-small text-gray">{[global.email, t('전역 설정')].filter(Boolean).join(', ')}</div>
            </Choice>
            {list.map((a) => (
              <Choice key={`${a.name}\n${a.email}`} on={!!local && sameAuthor(local, a)} title={a.name} onPick={() => pick(a)}>
                <div className="truncate text-small text-gray">{a.email}</div>
              </Choice>
            ))}
            <div className="text-small text-gray">{t('작성자를 바꾸면 이 저장소는 그 작성자를 골랐을 때 보입니다. 새 작성자는 제목 표시줄의 작성자 메뉴에서 추가합니다.')}</div>
          </>
        ))}
        {tab === 'adv' && (
          <>
            <div className="text-small text-gray">{t('설정 파일')}</div>
            <div className="flex items-center gap-2">
              <span title={config} className={pathCls}>{config}</span>
              <Button onClick={() => invoke('open_path', { repo, rel: '.git/config' }).catch(fail)}>{t('열기')}</Button>
            </div>
          </>
        )}
        {err && <div className="text-small whitespace-pre-wrap text-danger">{err}</div>}
      </div>
    </Dialog>
  );
}
