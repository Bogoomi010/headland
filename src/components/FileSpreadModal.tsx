// 파일의 branch 별 보기: 파일 하나가 branch 마다 어떤 내용인지, 내용이 같은 branch 끼리 묶어 보임. 묶음을 누르면 기준 묶음과의 차이
// 베이스가 따로 없는 저장소에서 "사실상 공통인 내용"과 "어느 branch 만 다른지"를 보려는 것. 창 전체를 덮고 Esc 나 어두운 바깥으로 닫음
import { useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import PathLabel from '../ui/PathLabel';
import DiffPanel, { diffData, type DiffData } from './DiffPanel';
import type { RailItem } from './BranchRail';
import type { Git } from '../lib/git';
import { blobOf, branchRefs, groupByBlob, pool, type BlobGroup } from '../spread';
import { t } from '../i18n';

type Props = {
  git: Git;
  file: string;
  branch: string; // 현재 branch
  locals: RailItem[];
  remotes: string[];
  onClose: () => void;
};

export default function FileSpreadModal({ git, file, branch, locals, remotes, onClose }: Props) {
  const [groups, setGroups] = useState<BlobGroup[] | null>(null);
  const [base, setBase] = useState(''); // 기준 묶음의 blob
  const [cur, setCur] = useState<string | null>(null); // 보고 있는 묶음의 blob
  const [diff, setDiff] = useState<DiffData | null>(null);
  const want = useRef('');
  const of = (blob: string | null) => groups?.find((g) => g.blob === blob);

  const open = async (blob: string, from = base) => {
    const [a, b] = [of(from), of(blob)];
    if (!a || !b) return;
    const key = `${from}:${blob}`;
    want.current = key;
    setCur(blob);
    setDiff(null);
    const out = await git(['diff', '--no-renames', a.refs[0].ref, b.refs[0].ref, '--', file]);
    if (out !== null && want.current === key) setDiff(diffData(`0:${file}`, out));
  };
  useEffect(() => {
    let live = true;
    const refs = branchRefs(locals, remotes);
    const rows = refs.map((ref) => ({ ref, blob: '' }));
    pool(rows, 4, async (r) => { r.blob = blobOf(await git(['ls-tree', r.ref.ref, '--', file], true)); }).then(() => {
      if (!live) return;
      const gs = groupByBlob(rows);
      setGroups(gs);
      // 기준: 현재 branch 가 든 묶음, 없으면 가장 많은 묶음
      setBase((gs.find((g) => g.refs.some((r) => !r.remote && r.name === branch)) ?? gs[0])?.blob ?? '');
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 창을 열 때 한 번 (부모가 key 로 새로 만듦)
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true); // 캡처 단계: 뒤에 있는 창이 같이 닫히지 않게
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const kinds = groups?.filter((g) => g.blob).length ?? 0;
  return (
    <div data-diff-modal className="fixed inset-x-0 top-(--ga-sheet-top) bottom-0 z-30 flex animate-fade gap-2.5 bg-black/45 p-3.5" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label={t('branch 별로 보기')} className={`flex h-full w-80 flex-none flex-col overflow-hidden rounded-card border border-line bg-surface mid:w-60 ${cur !== null ? 'slim:hidden' : 'slim:w-auto slim:flex-1'}`}>
        <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
          <b className="flex-none text-caption">{t('branch 별로 보기')}</b>
          <PathLabel path={file} />
          <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        {groups && <div className="px-3 pt-2.5 pb-1 text-micro font-semibold tracking-wide text-silver">{t('서로 다른 내용 {n}가지', { n: kinds })}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
          {groups === null && <div className="px-1.5 py-2 text-small text-gray">{t('불러오는 중…')}</div>}
          {groups?.map((g) => (
            <div key={g.blob} role="button" tabIndex={0} data-blob={g.blob} onClick={() => open(g.blob)} onKeyDown={(e) => { if (e.key === 'Enter') open(g.blob); }}
              className={`mb-1 cursor-pointer rounded-chip px-1.5 py-1.5 transition-colors hover:bg-fill ${cur === g.blob ? 'bg-fill' : ''}`}>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-mono text-small text-gray">{g.blob ? g.blob.slice(0, 7) : t('파일 없음')}</span>
                <span className="flex-none text-small text-gray">{t('branch {n}개', { n: g.refs.length })}</span>
                {g.blob === base ? <Badge variant="brand">{t('기준')}</Badge>
                  : <Button size="xs" title={t('이 내용을 기준으로 삼아 다른 묶음과 견줌')} onClick={(e) => { e.stopPropagation(); setBase(g.blob); if (cur !== null) open(cur, g.blob); }}>{t('기준으로')}</Button>}
              </div>
              <div className="mt-0.5 max-h-32 overflow-y-auto text-caption break-words text-ink">{g.refs.map((r) => r.name).join(', ')}</div>
            </div>
          ))}
        </div>
      </section>
      {cur !== null && (cur === base
        ? <section className="flex h-full min-w-0 flex-1 items-center justify-center rounded-card border border-line bg-surface text-caption text-gray" onClick={() => setCur(null)}>{t('기준과 같은 내용입니다. 다른 묶음을 누르면 기준과의 차이를 봅니다.')}</section>
        : <DiffPanel file={file} staged={false} data={diff} tag={{ text: of(cur)?.refs[0].name ?? '', variant: 'neutral' }} onClose={() => setCur(null)} modal />)}
    </div>
  );
}
