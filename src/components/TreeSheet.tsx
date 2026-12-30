// 다른 worktree 의 commit 안 한 작업 보기 (읽기 전용): 그 폴더를 checkout 하거나 고치지 않고 파일 목록과 변경 내용만
import { useEffect, useMemo, useReducer, useState } from 'react';
import Button from '../ui/Button';
import PathLabel from '../ui/PathLabel';
import Overlay from '../ui/Overlay';
import { arrowRows } from '../ui/arrowRows';
import LongList from '../ui/LongList';
import DiffPanel, { diffData, keepDiff, newFileData, type DiffData } from './DiffPanel';
import { revPreview } from './Preview';
import { tryGit } from '../lib/git';
import { gitErrorHint } from '../lib/gitHint';
import { treeName } from '../lib/changes';
import { treeState, type Tree } from '../lib/trees';
import { t } from '../i18n';

// git 의 빈 tree: 해시가 64자인 저장소(SHA-256)는 값이 다름
const empty = (head: string) => (head.length === 64 ? '6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321' : '4b825dc642cb6eb9a060e54bf8d69288fbee4904');

export default function TreeSheet({ path, tree, onOpen, onClose }: { path: string; tree?: Tree; onOpen: () => void; onClose: () => void }) {
  const files = tree?.files ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const cur = picked ?? files[0]?.file ?? null, name = tree?.name ?? treeName(path);
  const entry = files.find((f) => f.file === cur), untracked = entry?.untracked, from = entry?.from;
  const [diff, setDiff] = useState<DiffData | null>(null);
  const [seen, look] = useReducer((n: number) => n + 1, 0); // 그림도 글처럼 다시 읽게 (내용이 같으면 Preview 가 그대로 둠)
  // 보는 동안에도 그 worktree 에서 고치는 중일 수 있어 몇 초마다 다시 읽음
  const unborn = !!tree && /^0*$/.test(tree.head), base = unborn ? empty(tree.head) : 'HEAD'; // commit 이 아직 없는 branch(worktree add --orphan)는 빈 tree 와 비교
  useEffect(() => {
    if (!cur) return;
    let live = true;
    const key = `0:${cur}`;
    const read = async () => {
      let d: DiffData;
      if (untracked) d = await newFileData(path, key, cur);
      else {
        const r = await tryGit(path, ['diff', '-M', '--ignore-submodules=none', base, '--', cur, ...(from ? [from] : [])]); // 이름 변경은 옛 경로도 함께 (바뀐 줄만 나오게)
        d = r.ok ? diffData(key, r.out) : { key, kind: 'msg', text: r.err };
      }
      if (live) { setDiff((old) => keepDiff(old, d)); look(); }
    };
    void read();
    const id = window.setInterval(() => { if (!document.hidden) void read(); }, 4000);
    return () => { live = false; window.clearInterval(id); };
  }, [path, cur, untracked, from, base]);
  const gone = entry?.code === 'D', fresh = untracked || !!entry?.added || unborn; // 새 파일과 지운 파일은 있는 쪽만, 새로 stage 한 뒤 지운 파일은 어느 쪽에도 없음
  const preview = useMemo(() => (cur && !(fresh && gone) ? revPreview(path, { file: cur, from }, 'HEAD', '', fresh ? 'new file mode' : gone ? 'deleted file mode' : '') : undefined), [path, cur, from, fresh, gone, seen]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Overlay onClose={onClose} className="gap-2.5">
      <section role="dialog" aria-modal="true" aria-label={name} className="flex h-full w-72 flex-none flex-col overflow-hidden rounded-card border border-line bg-surface mid:w-52">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
          <b className="min-w-0 flex-1 truncate text-caption" title={path}>{name}</b>
          <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        <div className="px-3 pt-2 text-small text-gray">
          {tree?.branch && <div className="truncate">{tree.branch}</div>}
          <div>{!tree || tree.wait ? t('불러오는 중…') : treeState(tree) || t('변경이 없습니다')}</div>
          {tree?.err && <div className="mt-1 break-words"><div className="text-ink">{gitErrorHint(tree.err, t)}</div><div className="mt-1 text-danger">{tree.err}</div></div>}
        </div>
        <div onKeyDown={arrowRows} className="min-h-0 flex-1 overflow-y-auto px-1.5 py-2">
          <LongList items={files} row={(f, i) => (
            <button key={f.file} type="button" data-row autoFocus={i === 0} onClick={() => setPicked(f.file)} className={`flex w-full items-center gap-2 rounded-chip px-1.5 py-1 text-left transition-colors hover:bg-fill ${cur === f.file ? 'bg-fill' : ''}`}>
              <span className={`w-3 flex-none text-center font-mono text-micro ${f.code === 'U' ? 'text-danger' : 'text-gray'}`}>{f.code}</span>
              <PathLabel path={f.file} from={f.from} />
            </button>
          )} />
        </div>
        <div className="border-t border-line p-2"><Button size="xs" onClick={onOpen}>{t('worktree 열기')}</Button></div>
      </section>
      {cur && <DiffPanel file={cur} staged={false} data={diff} preview={preview} tag={{ text: name, variant: 'neutral' }} onClose={onClose} modal />}
    </Overlay>
  );
}
