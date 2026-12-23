// 다른 worktree 의 commit 안 한 작업 보기 (읽기 전용): 그 폴더를 checkout 하거나 고치지 않고 파일 목록과 변경 내용만
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Button from '../ui/Button';
import PathLabel from '../ui/PathLabel';
import Overlay from '../ui/Overlay';
import { arrowRows } from '../ui/arrowRows';
import DiffPanel, { diffData, keepDiff, textData, type DiffData } from './DiffPanel';
import { tryGit } from '../lib/git';
import { treeName, treeState, type Tree } from '../lib/trees';
import { t } from '../i18n';

export default function TreeSheet({ path, tree, onOpen, onClose }: { path: string; tree?: Tree; onOpen: () => void; onClose: () => void }) {
  const files = tree?.files ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const cur = picked ?? files[0]?.file ?? null;
  const untracked = files.find((f) => f.file === cur)?.untracked;
  const [diff, setDiff] = useState<DiffData | null>(null);
  // 보는 동안에도 그 worktree 에서 고치는 중일 수 있어 몇 초마다 다시 읽음
  useEffect(() => {
    if (!cur) return;
    let live = true;
    const key = `0:${cur}`;
    const read = async () => {
      let d: DiffData;
      if (untracked) {
        try { d = textData(key, await invoke<string>('read_repo_file', { repo: path, rel: cur })); }
        catch (e) { d = { key, kind: 'msg', text: String(e) }; }
      } else {
        const r = await tryGit(path, ['diff', 'HEAD', '--', cur]);
        d = r.ok ? diffData(key, r.out) : { key, kind: 'msg', text: r.err };
      }
      if (live) setDiff((old) => keepDiff(old, d));
    };
    void read();
    const id = window.setInterval(() => { if (!document.hidden) void read(); }, 4000);
    return () => { live = false; window.clearInterval(id); };
  }, [path, cur, untracked]);
  return (
    <Overlay onClose={onClose} className="gap-2.5">
      <section role="dialog" aria-modal="true" aria-label={treeName(path)} className="flex h-full w-72 flex-none flex-col overflow-hidden rounded-card border border-line bg-surface mid:w-52">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
          <b className="min-w-0 flex-1 truncate text-caption" title={path}>{treeName(path)}</b>
          <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        <div className="px-3 pt-2 text-small text-gray">
          {tree?.branch && <div className="truncate">{tree.branch}</div>}
          <div>{(tree && treeState(tree)) || t('변경이 없습니다')}</div>
        </div>
        <div onKeyDown={arrowRows} className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
          {files.map((f, i) => (
            <button key={f.file} type="button" data-row autoFocus={i === 0} onClick={() => setPicked(f.file)} className={`flex w-full items-center gap-2 rounded-chip px-1.5 py-1 text-left transition-colors hover:bg-fill ${cur === f.file ? 'bg-fill' : ''}`}>
              <span className={`w-3 flex-none text-center font-mono text-micro ${f.code === 'U' ? 'text-danger' : 'text-gray'}`}>{f.code}</span>
              <PathLabel path={f.file} />
            </button>
          ))}
        </div>
        <div className="border-t border-line p-2"><Button size="xs" onClick={onOpen}>{t('worktree 열기')}</Button></div>
      </section>
      {cur && <DiffPanel file={cur} staged={false} data={diff} tag={{ text: treeName(path), variant: 'neutral' }} onClose={onClose} modal />}
    </Overlay>
  );
}
