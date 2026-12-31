// 비교 창: 두 commit 사이(또는 commit 과 작업 폴더 사이)에 달라진 파일 목록과 파일별 변경 내용. 창 전체를 덮고 Esc 나 어두운 바깥으로 닫음
import { useEffect, useState } from 'react';
import Button from '../ui/Button';
import LongList from '../ui/LongList';
import { arrowRows } from '../ui/arrowRows';
import DiffPanel from './DiffPanel';
import { between, FileName, useFileDiff } from './fileDiff';
import { lines, type Git } from '../lib/git';
import { t } from '../i18n';
import Overlay from '../ui/Overlay';

type Props = {
  repo: string;
  git: Git;
  base: string; // 이전 쪽 commit (해시나 branch 이름)
  target: string; // 이후 쪽 commit. '' = 작업 폴더의 지금 내용 (새 파일은 빠짐)
  fresh: number; // 작업 폴더의 추적하지 않는 새 파일 수
  nameOf: (hash: string) => string | undefined; // 그 commit 에 붙은 tag 나 branch 이름
  onClose: () => void;
};

export default function CompareModal({ repo, git, base, target, fresh, nameOf, onClose }: Props) {
  const range = target ? [base, target] : [base];
  const short = (r: string) => (/^[0-9a-f]{40,64}$/.test(r) ? nameOf(r) ?? r.slice(0, 7) : r.replace(/^refs\/(heads|tags)\//, '')); // 해시는 tag 나 branch 이름으로, 없으면 줄여서
  // 읽지 못했으면 오류 창이 이미 떴으니 이 창은 닫음 ("같음"으로 보이지 않게)
  const { files, cur, open, diff, preview } = useFileDiff(repo, git, between(base, target), (fs, go) => { if (!fs) onClose(); else if (fs.length) go(fs[0]); });
  const [only, setOnly] = useState(0); // base 에만 있는 commit 수: 두 끝을 그대로 견주므로 그 변경은 target 이 되돌린 것처럼 보임
  useEffect(() => {
    let live = true;
    if (target) git(['log', '--format=%h', `${target}..${base}`, '--'], true).then((out) => { if (live) setOnly(lines(out).length); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 창을 열 때 한 번 (부모가 key 로 새로 만듦)
  }, []);
  const add = files?.reduce((s, f) => s + f.add, 0) ?? 0, del = files?.reduce((s, f) => s + f.del, 0) ?? 0;
  return (
    <Overlay onClose={onClose} className="gap-2.5">
      <section role="dialog" aria-modal="true" aria-label={t('비교')} className={`flex h-full w-72 flex-none flex-col overflow-hidden rounded-card border border-line bg-surface mid:w-52 ${cur ? 'slim:hidden' : 'slim:w-auto slim:flex-1'}`}>
        <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
          <b className="flex-none text-caption">{t('비교')}</b>
          <span className="line-clamp-3 min-w-0 flex-1 font-mono text-small wrap-anywhere text-gray" title={`git diff ${range.join(' ')}`}>{short(base)} → {target ? short(target) : t('작업 폴더')}</span>
          <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        {files && files.length > 0 && (
          <div className="flex items-center gap-2 px-3 pt-2.5 pb-1 text-micro font-semibold tracking-wide text-silver">
            <span className="flex-1">{t('변경 파일 {n}개', { n: files.length })}</span>
            <span className="font-mono font-normal"><span className="text-success">{`+${add}`}</span> <span className="text-danger">{`−${del}`}</span></span>
          </div>
        )}
        {only > 0 && files && files.length > 0 && <div className="px-3 pb-1.5 text-small text-gray">{t('{base} 에만 있는 commit {n}개의 변경은 되돌린 것처럼 보입니다.', { base: short(base), n: only })}</div>}
        {!target && fresh > 0 && files && <div className="px-3 pb-1.5 text-small text-gray">{t('추적하지 않는 새 파일 {n}개는 나오지 않습니다.', { n: fresh })}</div>}
        <div onKeyDown={arrowRows} className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
          {files === null && <div className="px-1.5 py-2 text-small text-gray">{t('불러오는 중…')}</div>}
          {files?.length === 0 && <div className="px-1.5 py-2 text-small text-gray">{t('두 쪽의 내용이 같습니다.')}</div>}
          <LongList items={files ?? []} row={(f, i) => (
            <button key={f.file} type="button" data-row autoFocus={i === 0} onClick={() => open(f)} className={`flex w-full items-center gap-2 rounded-chip px-1.5 py-1 text-left transition-colors hover:bg-fill ${cur?.file === f.file ? 'bg-fill' : ''}`}>
              <FileName r={f} />
            </button>
          )} />
        </div>
      </section>
      {cur && <DiffPanel file={cur.file} staged={false} data={diff} preview={preview} tag={{ text: target ? short(target) : t('작업 폴더'), variant: 'neutral' }} onClose={() => open(null)} modal />}
    </Overlay>
  );
}
