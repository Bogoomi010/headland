import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Commit } from '../graph';
import { fmtDate, lines, type Git, type Report } from '../lib/git';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import PathLabel from '../ui/PathLabel';
import RefPill from '../ui/RefPill';
import DiffPanel, { DiffModal, diffData, type DiffData } from './DiffPanel';
import { t } from '../i18n';

type FileRow = { file: string; a: string; d: string; add: number; del: number };

type Props = {
  commit: Commit;
  commits: Commit[];
  remotes: Set<string>;
  branch: string;
  colorOf: (n: string) => string;
  git: Git;
  report: Report;
  onSelect: (hash: string | null, scroll?: boolean) => void;
  onFileMenu: (ev: { clientX: number; clientY: number }, file: string) => void; // 파일 우클릭 메뉴
  modal?: boolean; // 심플 화면: 코드 뷰를 옆 패널이 아니라 창 전체 모달로
};

function Relation({ label, hashes, loaded, onSelect }: { label: string; hashes: string[]; loaded: Set<string>; onSelect: (h: string) => void }) {
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
      <span className="w-8 text-gray">{label}</span>
      {!hashes.length && <span className="text-gray">{t('없음')}</span>}
      {hashes.map((h) => (
        <Button key={h} size="xs" className="font-mono" disabled={!loaded.has(h)} title={loaded.has(h) ? h : t('불러온 범위 밖')} onClick={() => onSelect(h)}>
          {h.slice(0, 7)}
        </Button>
      ))}
    </div>
  );
}

// 부모 쪽에서 key={hash} 로 호출하므로 커밋이 바뀌면 상태가 새로 시작된다
export default function DetailPanel({ commit: c, commits, remotes, branch, colorOf, git, report, onSelect, onFileMenu, modal }: Props) {
  const [msg, setMsg] = useState(c.subject);
  const [files, setFiles] = useState<FileRow[] | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [diff, setDiff] = useState<DiffData | null>(null);
  const want = useRef(''); // 마지막으로 누른 파일 (늦게 온 앞 파일의 결과는 버림)

  useEffect(() => {
    let live = true;
    git(['show', '-s', '--format=%B', c.hash]).then((b) => {
      if (live && b !== null) setMsg(b.replace(/\s+$/, '') || c.subject);
    });
    // --no-renames: 이름 바뀐 파일이 'old => new' 가 아니라 삭제 하나와 추가 하나로 나옴 (목록의 경로를 그대로 변경 내용, blame, 되돌리기에 넘기므로)
    git(['show', '--numstat', '--no-renames', '--format=', '--diff-merges=first-parent', c.hash]).then((out) => {
      if (!live || out === null) return;
      setFiles(lines(out).map((l) => l.split('\t')).filter((p) => p.length >= 3).map(([a, d, ...rest]) => (
        { file: rest.join('\t'), a, d, add: Number(a) || 0, del: Number(d) || 0 }
      )));
    });
    return () => { live = false; };
  }, [c.hash]);

  // 파일을 누르면 변경사항 시트와 같은 변경 내용 패널이 이 패널 왼쪽으로 펼쳐짐. 같은 파일을 다시 누르면 닫힘
  const openFile = async (file: string) => {
    if (cur === file) return setCur(null);
    want.current = file;
    setCur(file);
    setDiff(null);
    const out = await git(['show', '--format=', '--diff-merges=first-parent', c.hash, '--', file]);
    if (out !== null && want.current === file) setDiff(diffData(`0:${file}`, out));
  };
  // Esc: 변경 내용 패널 먼저 닫음 (캡처 단계: 앱의 선택 해제보다 먼저)
  useEffect(() => {
    if (!cur) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[data-diff-modal]')) { e.stopPropagation(); setCur(null); } }; // 창 전체를 덮는 창(blame, 비교, 코드 뷰)이 위에 떠 있으면 그 창이 스스로 닫힘
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [cur]);

  const loaded = new Set(commits.map((x) => x.hash));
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
      <div className="mb-3 max-h-55 overflow-y-auto break-words whitespace-pre-wrap">
        <div className="font-display text-body font-semibold">{title}</div>
        {body && <div className="mt-1.5 text-caption">{body}</div>}
      </div>
      {/* 패널이 좁으면 날짜가 통째로 다음 줄로 내려감 (이름과 날짜가 낱말마다 꺾이지 않게) */}
      <div className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <Avatar name={c.author} />
        <span className="min-w-0 truncate font-medium">{c.author}</span>
        <span className="whitespace-nowrap text-gray">{fmtDate(c.time, true)}</span>
      </div>
      <div className="mb-2.5 flex max-h-30 flex-wrap gap-1.25 overflow-y-auto">
        {refs.map((r) => <RefPill key={r} name={r} colorOf={colorOf} remotes={remotes} current={c.refs.includes('HEAD') && r === branch} />)}
      </div>
      <Relation label={t('부모')} hashes={c.parents} loaded={loaded} onSelect={(h) => onSelect(h, true)} />
      <Relation label={t('자식')} hashes={children} loaded={loaded} onSelect={(h) => onSelect(h, true)} />
      <div>
        {files && <div className="mt-4 mb-1.5 text-micro font-semibold tracking-wide text-silver">{t('변경 파일 {n}개', { n: files.length })}</div>}
        {files?.map((f) => (
          <button
            key={f.file}
            type="button"
            onClick={() => openFile(f.file)}
            onContextMenu={(e) => { e.preventDefault(); onFileMenu(e, f.file); }}
            className={`flex w-full items-center gap-2 rounded-chip px-1.5 py-1 text-left transition-colors hover:bg-fill ${cur === f.file ? 'bg-fill' : ''}`}
          >
            <PathLabel path={f.file} />
            <span className="flex-none font-mono text-micro text-gray">{f.a === '-' ? 'bin' : `+${f.add} −${f.del}`}</span>
            <span className={`h-1 w-11 flex-none overflow-hidden rounded-xs ${f.add + f.del ? 'bg-danger/85' : 'bg-line'}`}>
              <i className="block h-full bg-success" style={{ width: f.add + f.del ? `${(f.add / (f.add + f.del)) * 100}%` : '0' }} />
            </span>
          </button>
        ))}
      </div>
      {cur && modal && <DiffModal file={cur} staged={false} data={diff} tag={{ text: c.hash.slice(0, 7), variant: 'neutral' }} onClose={() => setCur(null)} />}
      {cur && !modal && (
        // 시트와 같은 모양: 상세 패널(--ga-right) 왼쪽 영역을 어둡게 덮고 그 오른쪽 끝에 패널을 붙임. 어두운 곳을 누르면 닫힘
        // --sheet-w 는 패널이 남는 폭을 계산할 때 씀
        // data-diff-side: 떠 있는 동안 히스토리의 화살표 이동을 멈춤 (선택이 옮겨 가면 보던 변경 내용이 닫힘)
        <div
          data-diff-side
          style={{ ['--sheet-w' as string]: 'var(--ga-right)' } as CSSProperties}
          className="fixed top-(--ga-top) right-(--ga-right) bottom-(--ga-bottom) left-0 z-10 flex animate-fade justify-end bg-black/35"
          onClick={(e) => { if (e.target === e.currentTarget) setCur(null); }}
        >
          <DiffPanel file={cur} staged={false} data={diff} tag={{ text: c.hash.slice(0, 7), variant: 'neutral' }} onClose={() => setCur(null)} />
        </div>
      )}
    </>
  );
}
