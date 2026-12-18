// 변경이 든 branch 창: commit 하나의 변경이 어느 branch 에 들어 있는지 보이고, 없는 로컬 branch 에 옮김
// cherry-pick 으로 옮긴 commit 은 해시가 달라 `branch --contains` 로는 나오지 않으므로 변경 내용으로 견줌 (Rust 의 same_change)
import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Dialog from '../ui/Dialog';
import Badge, { type BadgeVariant } from '../ui/Badge';
import type { RailItem } from './BranchRail';
import { askOk, lines, type Git } from '../lib/git';
import { branchRefs, whereIs, type BranchRef, type Hit, type Where } from '../spread';
import { t, tx } from '../i18n';

type Props = {
  repo: string;
  git: Git;
  commit: { hash: string; subject: string; parents: string[] };
  branch: string; // 현재 branch ('' = 분리된 HEAD)
  locals: RailItem[];
  remotes: string[];
  onShow: (hash: string) => void; // 히스토리에서 그 commit 고르기
  onMoved: () => void; // branch 가 바뀜: 화면 새로고침
  onClose: () => void;
};

// 옮기면 어떻게 되는지 (Rust 의 port_commit). wait: 아직 알아보는 중
type Port = { state: 'wait' | 'clean' | 'conflict' | 'empty' | 'dirty' | 'done' | 'error'; files?: string[]; new?: string; err?: string };
type Row = BranchRef & { where: Where };

const BADGE: Record<Where['kind'], [BadgeVariant, string]> = { // i18n-ok: 그릴 때 t() 를 거침
  has: ['success', '들어 있음'], // i18n-ok
  same: ['brand', '같은 변경'], // i18n-ok
  moved: ['warn', '옮겼지만 내용 다름'], // i18n-ok
  none: ['neutral', '아직 없음'], // i18n-ok
};

export default function SpreadDialog({ repo, git, commit, branch, locals, remotes, onShow, onMoved, onClose }: Props) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [ports, setPorts] = useState<Record<string, Port>>({}); // 로컬 branch 이름 → 옮기기 결과
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const live = useRef(true);
  const movable = commit.parents.length === 1; // merge commit 과 첫 commit 은 옮기지 않음

  const load = async () => {
    const all = branchRefs(locals, remotes, true);
    const inRefs = async (hash: string) => new Set(lines(await git(['for-each-ref', '--contains', hash, '--format=%(refname)', 'refs/heads', 'refs/remotes'], true)));
    let hits: Hit[] = [];
    try { hits = await invoke<Hit[]>('same_change', { repo, hash: commit.hash }); } catch (e) { setErr(tx(String(e))); }
    const [contains, ...hitRefs] = await Promise.all([inRefs(commit.hash), ...hits.map((h) => inRefs(h.hash))]);
    if (!live.current) return;
    const rs = whereIs(all, contains, hits, hitRefs);
    setRows(rs);
    // 없는 로컬 branch 마다 옮기면 충돌하는지 미리 알아봄 (아무것도 바꾸지 않음)
    const todo = movable ? rs.filter((r) => !r.remote && r.where.kind === 'none') : [];
    setPorts(Object.fromEntries(todo.map((r) => [r.name, { state: 'wait' } as Port])));
    if (!todo.length) return;
    let plan: (Port & { err?: string | null })[];
    try { plan = await invoke('port_commit', { repo, hash: commit.hash, branches: todo.map((r) => r.name), apply: false }); }
    catch (e) { plan = todo.map(() => ({ state: 'error', err: tx(String(e)) })); }
    if (live.current) setPorts(Object.fromEntries(todo.map((r, i) => [r.name, plan[i].err ? { state: 'error', err: tx(plan[i].err!) } : plan[i]])));
  };
  useEffect(() => {
    live.current = true;
    load();
    return () => { live.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 창을 열 때 한 번 (부모가 key 로 새로 만듦)
  }, []);

  const clean = (rows ?? []).filter((r) => !r.remote && ports[r.name]?.state === 'clean').map((r) => r.name); // 충돌 없이 옮길 수 있는 branch
  const picked = clean.filter((n) => sel.has(n));
  const submit = async () => {
    const h = commit.hash.slice(0, 10);
    if (!(await askOk(`${t('commit {hash} 의 변경을 branch {n}개에 새 commit으로 옮길까요?', { hash: h, n: picked.length })}\n\n${picked.join('\n')}\n\n${t('branch마다 commit이 하나씩 생깁니다. push 는 하지 않습니다.')}\n\ngit cherry-pick ${h}`))) return;
    setBusy(true);
    let res: (Port & { err?: string | null })[];
    try { res = await invoke('port_commit', { repo, hash: commit.hash, branches: picked, apply: true }); }
    catch (e) { res = picked.map(() => ({ state: 'error', err: tx(String(e)) })); }
    setPorts((m) => ({ ...m, ...Object.fromEntries(picked.map((name, i) => [name, res[i].err ? { state: 'error', err: tx(res[i].err!) } : res[i].state === 'clean' ? { ...res[i], state: 'done' } : res[i]])) }));
    const moved = res.filter((p) => !p.err && p.state === 'clean').length;
    setSel(new Set());
    setBusy(false);
    if (moved) onMoved();
  };

  const count = (k: Where['kind']) => rows?.filter((r) => r.where.kind === k).length ?? 0;
  const note = (r: Row): { text: string; tone: string; title?: string } | null => {
    const p = ports[r.name];
    if (r.remote || !p) return null;
    if (p.state === 'wait') return { text: t('알아보는 중…'), tone: 'text-silver' };
    if (p.state === 'clean') return { text: t('충돌 없이 옮길 수 있음'), tone: 'text-gray' };
    if (p.state === 'done') return { text: t('옮김'), tone: 'text-success' };
    if (p.state === 'empty') return { text: t('같은 내용이 이미 있음'), tone: 'text-gray', title: t('옮겨도 바뀌는 것이 없습니다. 이 branch의 파일이 이미 그 변경을 담고 있습니다.') };
    if (p.state === 'dirty') return { text: t('commit하지 않은 변경이 있어 옮기지 않음'), tone: 'text-warn', title: t('이 branch를 checkout한 작업 폴더에 commit하지 않은 변경이 있습니다. commit하거나 stash한 뒤 다시 하세요.') };
    if (p.state === 'conflict') { const fs = p.files ?? []; return { text: fs.length > 1 ? t('충돌: {file} 외 {n}개', { file: fs[0], n: fs.length - 1 }) : t('충돌: {file}', { file: fs[0] ?? '' }), tone: 'text-danger', title: fs.join('\n') }; }
    return { text: t('실패'), tone: 'text-danger', title: p.err };
  };

  return (
    <Dialog
      title={t('변경이 든 branch')}
      sub={<span className="font-mono">{commit.hash.slice(0, 7)}</span>}
      width={720}
      onClose={onClose}
      onSubmit={picked.length ? submit : undefined}
      submitLabel={t('고른 branch {n}개에 옮기기', { n: picked.length })}
      busy={busy}
    >
      <div className="truncate text-caption text-ink" title={commit.subject}>{commit.subject}</div>
      <div className="text-small text-gray">
        {movable
          ? t('이 commit의 변경이 branch마다 들어 있는지 봅니다. 해시가 달라도 바뀐 줄이 같으면 같은 변경으로 봅니다. 없는 로컬 branch는 골라서 옮길 수 있습니다.')
          : t('이 commit이 들어 있는 branch를 봅니다. merge commit과 첫 commit은 변경 내용으로 견주거나 옮기지 않습니다.')}
      </div>
      {rows && (
        <div className="flex flex-wrap gap-x-3 text-small text-gray">
          <span>{t('들어 있음 {n}', { n: count('has') })}</span>
          <span>{t('같은 변경 {n}', { n: count('same') })}</span>
          <span>{t('옮겼지만 내용 다름 {n}', { n: count('moved') })}</span>
          <span>{t('아직 없음 {n}', { n: count('none') })}</span>
          {/* 고객사 branch 수십 개에 같은 수정을 넣을 때 하나씩 누르지 않게 */}
          {clean.length > 1 && (
            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-ink">
              <input type="checkbox" disabled={busy} checked={picked.length === clean.length} onChange={(e) => setSel(new Set(e.target.checked ? clean : []))} className="accent-(--color-brand)" />
              {t('옮길 수 있는 branch {n}개 모두 고르기', { n: clean.length })}
            </label>
          )}
        </div>
      )}
      <div role="list" aria-label={t('변경이 든 branch')} className="max-h-[min(26rem,52vh)] min-h-24 flex-none overflow-y-auto rounded-btn border border-line">
        {rows === null ? <div className="px-3 py-2 text-small text-gray">{t('불러오는 중…')}</div>
          : !rows.length ? <div className="px-3 py-2 text-small text-gray">{t('branch가 없습니다.')}</div>
          : rows.map((r) => {
            const [variant, label] = BADGE[r.where.kind];
            const hit = r.where.kind === 'same' || r.where.kind === 'moved' ? r.where.hit : null;
            const n = note(r);
            const can = !r.remote && ports[r.name]?.state === 'clean';
            const moved = ports[r.name]?.state === 'done' ? ports[r.name].new : undefined;
            return (
              <label key={r.ref} role="listitem" data-where={moved ? 'done' : r.where.kind} className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-line px-2.5 py-1.5 text-caption last:border-b-0 ${can ? 'cursor-pointer hover:bg-fill' : ''}`}>
                <input type="checkbox" disabled={!can || busy} checked={can && sel.has(r.name)} onChange={() => setSel((s) => { const x = new Set(s); if (x.has(r.name)) x.delete(r.name); else x.add(r.name); return x; })}
                  className={`accent-(--color-brand) ${can ? '' : 'invisible'}`} />
                <span className="min-w-32 flex-1 truncate text-ink" title={r.name}>{r.name}</span>
                {/* 좁은 창에서는 이름 아래 줄로 내려감 */}
                <span className="ml-auto flex max-w-full min-w-0 items-center gap-2">
                {!r.remote && r.name === branch && <Badge variant="brand">{t('현재')}</Badge>}
                {n && <span className={`max-w-64 min-w-0 truncate text-small ${n.tone}`} title={n.title ?? n.text}>{n.text}</span>}
                {(hit || moved) && (
                  <button type="button" title={hit ? `${hit.subject}\n${t('히스토리에서 보기')}` : t('히스토리에서 보기')} onClick={(e) => { e.preventDefault(); onShow(hit?.hash ?? moved!); }}
                    className="flex-none rounded-chip px-1 font-mono text-small text-brand hover:bg-brand-subtle">{(hit?.hash ?? moved!).slice(0, 7)}</button>
                )}
                {!moved && <Badge variant={variant}>{t(label)}</Badge>}
                <span className="w-12 flex-none text-right text-small text-gray">{r.remote ? t('원격') : t('로컬')}</span>
                </span>
              </label>
            );
          })}
      </div>
      {err && <div className="text-small whitespace-pre-wrap text-danger">{err}</div>}
    </Dialog>
  );
}
