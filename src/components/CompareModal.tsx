// 비교 창: 두 commit 사이(또는 commit 과 작업 폴더 사이)에 달라진 파일 목록과 파일별 변경 내용. 창 전체를 덮고 Esc 나 어두운 바깥으로 닫음
// ponytail: --no-renames 로 이름 바뀐 파일은 삭제 하나와 추가 하나로 보임 (목록의 경로를 그대로 git 에 넘기려고). 이름 추적이 필요해지면 -z 출력으로 바꿀 것
import { useEffect, useRef, useState } from 'react';
import Button from '../ui/Button';
import PathLabel from '../ui/PathLabel';
import LongList from '../ui/LongList';
import { arrowRows } from '../ui/arrowRows';
import DiffPanel, { diffData, type DiffData } from './DiffPanel';
import { lines, type Git } from '../lib/git';
import { t } from '../i18n';
import Overlay from '../ui/Overlay';

type Props = {
  git: Git;
  base: string; // 이전 쪽 commit (해시나 branch 이름)
  target: string; // 이후 쪽 commit. '' = 작업 폴더의 지금 내용 (새 파일은 빠짐)
  onClose: () => void;
};
const short = (r: string) => (/^[0-9a-f]{40,64}$/.test(r) ? r.slice(0, 7) : r); // 해시는 줄이고 branch 이름은 그대로
type FileRow = { file: string; bin: boolean; add: number; del: number };

export default function CompareModal({ git, base, target, onClose }: Props) {
  const range = target ? [base, target] : [base];
  const [files, setFiles] = useState<FileRow[] | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [only, setOnly] = useState(0); // base 에만 있는 commit 수: 두 끝을 그대로 견주므로 그 변경은 target 이 되돌린 것처럼 보임
  const [diff, setDiff] = useState<DiffData | null>(null);
  const want = useRef(''); // 마지막으로 누른 파일 (늦게 온 앞 파일의 결과는 버림)
  const open = async (file: string) => {
    want.current = file;
    setCur(file);
    setDiff(null);
    const out = await git(['diff', '--no-renames', ...range, '--', file]);
    if (out !== null && want.current === file) setDiff(diffData(`0:${file}`, out));
  };
  useEffect(() => {
    let live = true;
    git(['diff', '--no-renames', '--numstat', ...range, '--']).then((out) => {
      if (!live) return;
      if (out === null) return onClose(); // 실패: 오류 창이 이미 떴으니 이 창은 닫음 ("같음"으로 보이지 않게)
      const fs = lines(out ?? '').map((l) => l.split('\t')).filter((p) => p.length >= 3).map(([a, d, ...rest]) => ({ file: rest.join('\t'), bin: a === '-', add: Number(a) || 0, del: Number(d) || 0 }));
      setFiles(fs);
      if (fs.length) open(fs[0].file);
    });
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
          <span className="line-clamp-3 min-w-0 flex-1 font-mono text-small break-all text-gray" title={`git diff ${range.join(' ')}`}>{short(base)} → {target ? short(target) : t('작업 폴더')}</span>
          <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        {files && files.length > 0 && (
          <div className="flex items-center gap-2 px-3 pt-2.5 pb-1 text-micro font-semibold tracking-wide text-silver">
            <span className="flex-1">{t('변경 파일 {n}개', { n: files.length })}</span>
            <span className="font-mono font-normal"><span className="text-success">{`+${add}`}</span> <span className="text-danger">{`−${del}`}</span></span>
          </div>
        )}
        {only > 0 && files && files.length > 0 && <div className="px-3 pb-1.5 text-small text-gray">{t('{base} 에만 있는 commit {n}개의 변경은 되돌린 것처럼 보입니다.', { base: short(base), n: only })}</div>}
        <div onKeyDown={arrowRows} className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
          {files === null && <div className="px-1.5 py-2 text-small text-gray">{t('불러오는 중…')}</div>}
          {files?.length === 0 && <div className="px-1.5 py-2 text-small text-gray">{t('두 쪽의 내용이 같습니다.')}</div>}
          <LongList items={files ?? []} row={(f, i) => (
            <button key={f.file} type="button" data-row autoFocus={i === 0} onClick={() => open(f.file)} className={`flex w-full items-center gap-2 rounded-chip px-1.5 py-1 text-left transition-colors hover:bg-fill ${cur === f.file ? 'bg-fill' : ''}`}>
              <PathLabel path={f.file} />
              <span className="flex-none font-mono text-micro text-gray">{f.bin ? 'bin' : `+${f.add} −${f.del}`}</span>
            </button>
          )} />
        </div>
      </section>
      {cur && <DiffPanel file={cur} staged={false} data={diff} tag={{ text: target ? short(target) : t('작업 폴더'), variant: 'neutral' }} onClose={() => setCur(null)} modal />}
    </Overlay>
  );
}
