// commit 상세, 지도의 commit 패널, 비교 창이 함께 쓰는 것: 바뀐 파일 목록과, 누른 파일의 변경 내용(그림이면 이전과 이후)
import { useEffect, useRef, useState } from 'react';
import type { Git } from '../lib/git';
import { numRows, type NumRow } from '../lib/changes';
import PathLabel from '../ui/PathLabel';
import { diffData, type DiffData } from './DiffPanel';
import { revPreview, type PreviewData } from './Preview';
import { t } from '../i18n';

// a, b: 견주는 두 판 (b 가 '' 이면 작업 폴더)
type Range = { cmd: string[]; a: string; b: string };
// merge commit 은 첫 부모와 견줌 (받은 branch 에 들어온 변경)
// --diff-merges=<값> 은 git 2.31 부터라 -m --first-parent 로
export const ofCommit = (hash: string): Range => ({ cmd: ['show', '--format=', '-m', '--first-parent', hash], a: `${hash}^`, b: hash });
export const between = (a: string, b: string): Range => ({ cmd: b ? ['diff', a, b] : ['diff', a], a, b });

// 범위는 처음 것만 봄: 부르는 쪽이 key 로 새로 만듦. onFiles: 목록을 처음 읽었을 때 (null = 실패, 오류는 git 이 알림)
export function useFileDiff(repo: string, git: Git, range: Range, onFiles?: (fs: NumRow[] | null, open: (r: NumRow) => void) => void) {
  const { cmd: [name, ...rest], a, b } = range;
  const [files, setFiles] = useState<NumRow[] | null>(null);
  const [cur, setCur] = useState<NumRow | null>(null);
  const [got, setGot] = useState<{ diff: DiffData; preview?: PreviewData } | null>(null);
  const want = useRef<NumRow | null>(null); // 마지막으로 누른 파일 (늦게 온 앞 파일의 결과는 버림)
  const open = async (r: NumRow | null) => {
    want.current = r;
    setCur(r);
    setGot(null);
    if (!r) return;
    const out = await git([name, '-M', ...rest, '--', r.file, ...(r.from ? [r.from] : [])]); // 이름 변경은 옛 경로도 함께 주어야 바뀐 줄만 나옴
    if (out !== null && want.current === r) setGot({ diff: diffData(`0:${r.file}`, out), preview: revPreview(repo, r, a, b, out) });
  };
  useEffect(() => {
    let live = true;
    git([name, '-M', '--numstat', '-z', ...rest, '--']).then((out) => {
      if (!live) return;
      const fs = out === null ? null : numRows(out);
      if (fs) setFiles(fs);
      onFiles?.(fs, open);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { files, cur, open, diff: got?.diff ?? null, preview: got?.preview };
}

// 목록의 파일 이름과 줄 수
export function FileName({ r }: { r: NumRow }) {
  return (
    <>
      <PathLabel path={r.file} from={r.from} />
      <span className="flex-none font-mono text-micro text-gray">{r.bin ? t('바이너리') : `+${r.add} −${r.del}`}</span>
    </>
  );
}
