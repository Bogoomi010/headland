// branch 비교표: 기준 branch 하나와 나머지 branch 들의 차이를 한 표로. 줄을 누르면 그 둘의 비교 창
// 한쪽에만 있는 commit 수와, 그중 반대쪽에 같은 변경이 없는 수(cherry-pick 으로 이미 옮긴 것은 뺌), 갈라진 때 (Rust 의 branch_gap)
import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Dialog, { fieldCls } from '../ui/Dialog';
import Badge from '../ui/Badge';
import type { RailItem } from './BranchRail';
import { relTime } from '../lib/git';
import { branchRefs, pool, type BranchRef } from '../spread';
import { t, tx } from '../i18n';

type Props = {
  repo: string;
  base: string; // 처음 기준 (ref 전체 이름: refs/heads/… 또는 refs/remotes/…)
  branch: string; // 현재 branch
  locals: RailItem[];
  remotes: string[];
  onCompare: (base: string, target: string) => void;
  onBase: (base: string) => void; // 기준을 바꿈 (부모가 기억)
  onClose: () => void;
};
type Gap = { ahead: number; behind: number; ahead_new: number | null; behind_new: number | null; fork: number | null };

export default function BranchTableDialog({ repo, base: base0, branch, locals, remotes, onCompare, onBase, onClose }: Props) {
  const all = branchRefs(locals, remotes, true);
  const base = all.some((b) => b.ref === base0) ? base0 : all[0]?.ref ?? '';
  const [gaps, setGaps] = useState<Record<string, Gap | string>>({}); // ref → 차이 (글자면 오류)
  const run = useRef(0);
  // 기준이 원격 branch 면 그것을 추적하는 로컬 branch 도 보임 (기준과 다를 수 있음)
  const rows: BranchRef[] = branchRefs(locals, remotes).concat(all.filter((b) => b.ref === base && b.remote)).filter((b, i, xs) => b.ref !== base && xs.findIndex((x) => x.ref === b.ref) === i);

  useEffect(() => {
    const id = ++run.current;
    setGaps({});
    if (!base) return;
    pool(rows, 4, async (r) => {
      if (id !== run.current) return;
      let g: Gap | string;
      try { g = await invoke<Gap>('branch_gap', { repo, base, other: r.ref }); } catch (e) { g = tx(String(e)); }
      if (id === run.current) setGaps((m) => ({ ...m, [r.ref]: g }));
    });
    return () => { run.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 기준이 바뀔 때만 다시 셈 (branch 목록은 창을 여는 동안 그대로)
  }, [base, repo]);

  const cell = (n: number, fresh: number | null) => (
    <span className="w-22 flex-none text-right font-mono text-small" title={fresh === null ? t('commit {n}개. commit이 너무 많아 변경 내용은 견주지 않았습니다.', { n }) : t('commit {n}개, 그중 반대쪽에 같은 변경이 없는 것 {m}개', { n, m: fresh })}>
      <span className={n ? 'text-ink' : 'text-silver'}>{n}</span>
      {n > 0 && fresh !== null && <span className={fresh ? 'text-gray' : 'text-success'}>{` (${fresh})`}</span>}
    </span>
  );
  const baseName = all.find((b) => b.ref === base)?.name ?? '';
  return (
    <Dialog title={t('branch 비교표')} width={760} onClose={onClose}>
      <label className="flex items-center gap-2 text-small whitespace-nowrap text-gray">{t('기준')}
        <select value={base} onChange={(e) => onBase(e.target.value)} className={`${fieldCls} max-w-80`}>
          {all.map((b) => <option key={b.ref} value={b.ref}>{b.remote ? `${b.name} (${t('원격')})` : b.name}</option>)}
        </select>
      </label>
      <div className="text-small text-gray">{t('괄호 안은 반대쪽에 같은 변경이 없는 commit 수입니다 (cherry-pick 으로 이미 옮긴 변경은 뺌). 줄을 누르면 기준과의 비교를 엽니다.')}</div>
      {/* 좁은 창에서는 수가 이름 아래 줄로 내려감 (제목 줄도 같은 모양) */}
      <div className="flex flex-wrap items-center gap-x-2 px-2.5 text-micro font-semibold tracking-wide text-silver">
        <span className="min-w-32 flex-1">branch</span>
        <span className="ml-auto flex gap-2">
        <span className="w-22 flex-none text-right">{t('이 branch에만')}</span>
        <span className="w-22 flex-none text-right">{t('기준에만')}</span>
        <span className="w-22 flex-none text-right">{t('갈라진 때')}</span>
        </span>
      </div>
      <div role="list" aria-label={t('branch 비교표')} className="max-h-[min(26rem,52vh)] min-h-24 flex-none overflow-y-auto rounded-btn border border-line">
        {!rows.length && <div className="px-3 py-2 text-small text-gray">{t('견줄 다른 branch가 없습니다.')}</div>}
        {rows.map((r) => {
          const g = gaps[r.ref];
          return (
            <button type="button" role="listitem" key={r.ref} onClick={() => onCompare(base, r.ref)} title={t('{base} 와 {name} 비교', { base: baseName, name: r.name })}
              className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-line px-2.5 py-1.5 text-left text-caption transition-colors last:border-b-0 hover:bg-fill">
              <span className="flex min-w-32 flex-1 items-center gap-2"><span className="min-w-0 truncate text-ink">{r.name}</span>
              {!r.remote && r.name === branch && <Badge variant="brand">{t('현재')}</Badge>}
              {r.remote && <span className="flex-none text-small text-gray">{t('원격')}</span>}</span>
              <span className="ml-auto flex items-center gap-2">
              {g === undefined ? <span className="w-70 flex-none text-right text-small text-silver">{t('세는 중…')}</span>
                : typeof g === 'string' ? <span className="w-70 flex-none truncate text-right text-small text-danger" title={g}>{g}</span>
                : g.ahead + g.behind === 0 ? <span className="w-70 flex-none text-right text-small text-gray">{t('기준과 같음')}</span>
                : (<>
                  {cell(g.ahead, g.ahead_new)}
                  {cell(g.behind, g.behind_new)}
                  <span className="w-22 flex-none text-right text-small text-gray">{g.fork === null ? t('공통 조상 없음') : relTime(g.fork)}</span>
                </>)}
              </span>
            </button>
          );
        })}
      </div>
    </Dialog>
  );
}
