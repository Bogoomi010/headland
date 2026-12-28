import { useEffect, useState, type CSSProperties } from 'react';
import type { Commit } from '../graph';
import { fmtDate, type Git, type Report } from '../lib/git';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import LongList from '../ui/LongList';
import { arrowRows } from '../ui/arrowRows';
import RefPill from '../ui/RefPill';
import DiffPanel, { DiffModal } from './DiffPanel';
import { FileName, ofCommit, useFileDiff } from './fileDiff';
import { t } from '../i18n';
import { useEsc } from '../ui/useEsc';

type Props = {
  repo: string;
  commit: Commit;
  commits: Commit[];
  remotes: Set<string>;
  branch: string;
  colorOf: (n: string) => string;
  git: Git;
  report: Report;
  onSelect: (hash: string | null) => void;
  onFileMenu: (ev: { clientX: number; clientY: number }, file: string, from?: string) => void; // 파일 우클릭 메뉴
  modal?: boolean; // 심플 화면: 코드 뷰를 옆 패널이 아니라 창 전체 모달로
};

function Relation({ label, hashes, onSelect }: { label: string; hashes: string[]; onSelect: (h: string) => void }) {
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
      <span className="min-w-10 text-gray">{label}</span>
      {!hashes.length && <span className="text-gray">{t('없음')}</span>}
      {hashes.map((h) => (
        <Button key={h} size="xs" className="font-mono" title={h} onClick={() => onSelect(h)}>
          {h.slice(0, 7)}
        </Button>
      ))}
    </div>
  );
}

// 부모 쪽에서 key={hash} 로 호출하므로 커밋이 바뀌면 상태가 새로 시작된다
export default function DetailPanel({ repo, commit: c, commits, remotes, branch, colorOf, git, report, onSelect, onFileMenu, modal }: Props) {
  const [msg, setMsg] = useState(c.subject);
  const [by, setBy] = useState<{ name: string; at: number } | null>(null); // 실제로 commit 한 사람과 때
  const { files, cur, open, diff, preview } = useFileDiff(repo, git, ofCommit(c.hash));

  useEffect(() => {
    let live = true;
    git(['show', '-s', '--format=%cn%x1f%ct%x1f%B', c.hash]).then((o) => {
      if (!live || o === null) return;
      const [name, at, ...b] = o.split('\x1f');
      setMsg(b.join('\x1f').replace(/\s+$/, '') || c.subject);
      setBy({ name, at: Number(at) });
    });
    return () => { live = false; };
  }, [c.hash]);

  // 파일을 누르면 변경사항 시트와 같은 변경 내용 패널이 이 패널 왼쪽으로 펼쳐짐. 같은 파일을 다시 누르면 닫힘
  const close = () => void open(null);
  useEsc(close, !!cur); // 변경 내용 패널 먼저 닫음

  const children = commits.filter((x) => x.parents.includes(c.hash)).map((x) => x.hash);
  const title = msg.split('\n', 1)[0];
  const body = msg.slice(title.length).trim();
  const refs = c.refs.filter((n) => n !== 'HEAD' && !n.endsWith('/HEAD'));

  return (
    <>
      <div className="mb-3 flex items-center gap-1.5">
        <Button className="font-mono" title={c.hash}>{c.hash.slice(0, 7)}</Button>
        <Button
          size="xs"
          title={t('전체 해시 복사')}
          onClick={async () => {
            try { await navigator.clipboard.writeText(c.hash); report(t('해시를 복사했습니다')); } catch { report(t('복사 실패'), true); }
          }}
        >
          {t('복사')}
        </Button>
        <span className="flex-1" />
        <Button size="xs" title={t('닫기 (Esc)')} onClick={() => onSelect(null)}>✕</Button>
      </div>
      <div className="mb-3 max-h-[max(13.75rem,45vh)] overflow-y-auto break-words whitespace-pre-wrap">
        <div className="font-display text-body font-semibold">{title}</div>
        {body && <div className="mt-1.5 text-caption">{body}</div>}
      </div>
      {/* 패널이 좁으면 날짜가 통째로 다음 줄로 내려감 (이름과 날짜가 낱말마다 꺾이지 않게) */}
      <div className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <Avatar name={c.author} />
        <span className="min-w-0 truncate font-medium">{c.author}</span>
        <span className="whitespace-nowrap text-gray">{fmtDate(c.time, true)}</span>
        {/* cherry-pick, rebase, amend 한 commit: 적힌 날짜는 처음 쓴 때라 언제 이 branch 에 들어왔는지 알 수 없음 */}
        {by && (by.at - c.time > 60 || (by.name !== c.author && by.name !== 'GitHub')) && <span className="basis-full text-small text-gray">{t('{name} 이(가) {date} 에 commit', { name: by.name, date: fmtDate(by.at, true) })}</span>}
      </div>
      <div className="mb-2.5 flex max-h-30 flex-wrap gap-1.25 overflow-y-auto">
        {refs.map((r) => <RefPill key={r} name={r} colorOf={colorOf} remotes={remotes} current={c.refs.includes('HEAD') && r === branch} />)}
      </div>
      <Relation label={t('부모')} hashes={c.parents} onSelect={onSelect} />
      <Relation label={t('자식')} hashes={children} onSelect={onSelect} />
      <div onKeyDown={arrowRows}>
        {files && <div className="mt-4 mb-1.5 text-micro font-semibold tracking-wide text-silver">{t('변경 파일 {n}개', { n: files.length })}</div>}
        <LongList items={files ?? []} row={(f) => (
          <button
            key={f.file}
            type="button"
            data-row
            onClick={() => open(cur?.file === f.file ? null : f)}
            onContextMenu={(e) => { e.preventDefault(); onFileMenu(e, f.file, f.from); }}
            className={`flex w-full items-center gap-2 rounded-chip px-1.5 py-1 text-left transition-colors hover:bg-fill ${cur?.file === f.file ? 'bg-fill' : ''}`}
          >
            <FileName r={f} />
            <span className={`h-1 w-11 flex-none overflow-hidden rounded-xs ${f.add + f.del ? 'bg-danger/85' : 'bg-line'}`}>
              <i className="block h-full bg-success" style={{ width: f.add + f.del ? `${(f.add / (f.add + f.del)) * 100}%` : '0' }} />
            </span>
          </button>
        )} />
      </div>
      {cur && modal && <DiffModal file={cur.file} staged={false} data={diff} preview={preview} tag={{ text: c.hash.slice(0, 7), variant: 'neutral' }} onClose={close} />}
      {cur && !modal && (
        // 시트와 같은 모양: 상세 패널(--ga-right) 왼쪽 영역을 어둡게 덮고 그 오른쪽 끝에 패널을 붙임. 어두운 곳을 누르면 닫힘
        // --sheet-w 는 패널이 남는 폭을 계산할 때 씀
        // data-diff-side: 떠 있는 동안 히스토리의 화살표 이동을 멈춤 (선택이 옮겨 가면 보던 변경 내용이 닫힘)
        <div
          data-diff-side
          style={{ ['--sheet-w' as string]: 'var(--ga-right)' } as CSSProperties}
          className="fixed top-(--ga-top) right-(--ga-right) bottom-(--ga-bottom) left-0 z-10 flex animate-fade justify-end bg-black/35"
          onMouseDown={(e) => { if (e.button === 0 && e.target === e.currentTarget) close(); }}
        >
          <DiffPanel file={cur.file} staged={false} data={diff} preview={preview} tag={{ text: c.hash.slice(0, 7), variant: 'neutral' }} onClose={close} />
        </div>
      )}
    </>
  );
}
