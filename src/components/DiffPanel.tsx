// 시트(변경사항, 스태시)와 커밋 상세의 왼쪽으로 펼쳐지는 변경 내용 패널
// 보기 방식 두 가지: 통합(한 줄씩, 위아래) / 나란히(왼쪽 이전, 오른쪽 이후). 고른 방식은 ga.diff.view 에 저장
// 왼쪽 가장자리를 끌어 너비 조절 (ga.diff.width)
// 부분 stage(onPick 을 받았을 때): 구간 머리의 버튼은 그 구간 전체, 통합 보기에서는 줄 번호 쪽을 눌러 고른 줄만
import { Fragment, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import Preview, { type PreviewKind, type Src } from './Preview';
import { inlineMarks, parseDiff, toSplit, type DRow, type InlineMark } from '../lib/changes';
import { lsGet, lsSet } from '../lib/git';
import { getTheme, type Theme } from '../lib/theme';
import Badge, { type BadgeVariant } from '../ui/Badge';
import Button from '../ui/Button';
import PathLabel from '../ui/PathLabel';
import { useDragWidth } from '../ui/useDragWidth';
import { t } from '../i18n';

export type DiffData =
  | { key: string; kind: 'msg'; text: string }
  | { key: string; kind: 'lines'; rows: DRow[]; note: string; add: number; del: number };

// 새로 읽은 변경 내용이 보던 것과 같으면 보던 것을 그대로 둠: 파일 감시의 새로고침(창을 다시 볼 때, 빌드가 파일을 쓰는 동안)마다
// 새 배열이 오면 고른 줄이 풀리고 "더 보기"로 펼친 줄이 접힘
// ponytail: JSON 으로 견줌. 수만 줄짜리 변경을 열어 둔 채 새로고침이 잦아 느려지면 원본 출력을 함께 두고 그것을 견줄 것
export const keepDiff = (old: DiffData | null, now: DiffData): DiffData => (old && JSON.stringify(old) === JSON.stringify(now) ? old : now);

// 변경 내용 만들기 (변경사항 시트, 스태시 시트 공용). 새 파일은 전체를 추가 줄로
export function textData(key: string, text: string): DiffData {
  if (text.includes('\0')) return { key, kind: 'msg', text: t('바이너리 파일입니다') };
  const ls = text.split('\n');
  if (ls[ls.length - 1] === '') ls.pop();
  return { key, kind: 'lines', add: ls.length, del: 0, note: ls.length > 3000 ? t('앞 3000줄만 표시') : '', rows: ls.slice(0, 3000).map((s, i) => ({ t: 'add', n: i + 1, s })) };
}
export function diffData(key: string, out: string): DiffData {
  const p = parseDiff(out);
  if (p.binary) return { key, kind: 'msg', text: t('바이너리 파일입니다') };
  if (!p.rows.length) return { key, kind: 'msg', text: t('표시할 변경 내용이 없습니다.') };
  return { key, kind: 'lines', rows: p.rows, note: '', add: p.rows.filter((r) => r.t === 'add').length, del: p.rows.filter((r) => r.t === 'del').length };
}

type View = 'unified' | 'split';
// 한 번에 그리는 줄 수: 수만 줄짜리 변경을 통째로 그리면 화면이 한동안 멈춤. 나머지는 "더 보기"로 이어 그림
const CHUNK = 3000;

const Msg = ({ text }: { text: string }) => <div className="px-5 py-12 text-center text-caption leading-normal text-gray font-sans">{text}</div>;

const Hunk = ({ r, className = '', action }: { r: DRow; className?: string; action?: ReactNode }) => (
  <div className={`flex min-h-5 items-center border-y border-line bg-canvas px-3 whitespace-pre text-silver ${className}`}>
    {action}<span>{r.s}</span>{r.x && <span className="ml-2 text-gray">{r.x}</span>}
  </div>
);

// 줄 글자: 짝지은 줄에서 바뀐 부분만 더 진하게 (lib/changes 의 inlineMarks). 줄 끝만 바뀐 줄은 글자가 같아 보이므로 끝에 CRLF 또는 LF 를 적음
const lineText = (r: DRow, m?: InlineMark) => (m?.[2] ? <>{r.s}<span title={t('줄 끝만 바뀐 줄 (CRLF, LF)')} className="ml-2 rounded-chip bg-fill px-1 font-sans text-[10px] text-gray select-none">{r.s.endsWith('\r') ? 'CRLF' : 'LF'}</span></>
  : !m || m[0] === m[1] ? r.s || ' '
  : <>{r.s.slice(0, m[0])}<span className={r.t === 'add' ? 'bg-add-hl' : 'bg-del-hl'}>{r.s.slice(m[0], m[1])}</span>{r.s.slice(m[1])}</>);

// 부분 stage 용: 고른 줄(rows 의 번호), 줄 번호 쪽을 눌렀을 때, 구간 머리에 놓을 버튼
type PickProps = { pick?: Set<number>; onLine?: (i: number, shift: boolean) => void; hunkBtn?: (i: number) => ReactNode };

const Lines = memo(function Lines({ rows, note, pick, onLine, hunkBtn }: { rows: DRow[]; note: string } & PickProps) {
  const marks = useMemo(() => inlineMarks(rows), [rows]);
  return (
    <div className="min-w-max">
      {rows.map((r, i) => {
        if (r.t === 'hunk') return <Hunk key={i} r={r} action={hunkBtn?.(i)} />;
        if (r.t === 'note') return <div key={i} className="flex min-h-5 whitespace-pre text-silver"><span className="pr-4">{r.s}</span></div>;
        const bg = r.t === 'add' ? 'bg-add-bg' : r.t === 'del' ? 'bg-del-bg' : '';
        const on = !!pick?.has(i);
        const gutter = (
          <>
            <span className="w-13 flex-none pr-2 text-right text-silver select-none">{r.o === undefined ? '' : r.o}</span>
            <span className="w-13 flex-none pr-2 text-right text-silver select-none">{r.n === undefined ? '' : r.n}</span>
            <span className={`w-4.5 flex-none text-center select-none ${r.t === 'add' ? 'text-success' : r.t === 'del' ? 'text-danger' : ''}`}>{r.t === 'add' ? '+' : r.t === 'del' ? '−' : ''}</span>
          </>
        );
        return (
          <div key={i} data-line={i} data-picked={on || undefined} className={`flex min-h-5 whitespace-pre ${bg} ${on ? 'shadow-[inset_3px_0_0_var(--color-brand)]' : ''}`}>
            {/* 바뀐 줄만 고를 수 있음. 글자 쪽은 눌러도 고르지 않음 (끌어서 복사할 수 있게) */}
            {onLine && r.t !== 'ctx'
              ? <span role="checkbox" aria-checked={on} title={t('줄 번호를 눌러 줄 선택 (Shift 는 범위)')} onClick={(ev) => onLine(i, ev.shiftKey)} className={`flex flex-none cursor-pointer ${on ? 'bg-brand-subtle' : 'hover:bg-fill'}`}>{gutter}</span>
              : gutter}
            <span className="pr-4">{lineText(r, marks.get(r))}</span>
          </div>
        );
      })}
      {note && <Msg text={note} />}
    </div>
  );
});

// 나란히: 왼쪽 = 이전(옛 줄 번호), 오른쪽 = 이후(새 줄 번호). 반쪽이 좁아 긴 줄은 접어서 보여 줌
const Split = memo(function Split({ rows, note, hunkBtn }: { rows: DRow[]; note: string; hunkBtn?: PickProps['hunkBtn'] }) {
  const sr = useMemo(() => toSplit(rows), [rows]);
  const marks = useMemo(() => inlineMarks(rows), [rows]);
  const side = (r: DRow | undefined, left: boolean) => {
    const bg = !r ? 'bg-fill/60 diff-hatch' : r.t === 'del' ? 'bg-del-bg' : r.t === 'add' ? 'bg-add-bg' : '';
    const num = r ? (left ? r.o : r.n) : undefined;
    return (
      <>
        <span className={`min-h-5 pr-2 text-right text-silver select-none ${bg}`}>{num ?? ''}</span>
        <span className={`min-h-5 pr-3 whitespace-pre-wrap break-all ${bg} ${left ? 'border-r border-line' : ''}`}>{r ? lineText(r, marks.get(r)) : ''}</span>
      </>
    );
  };
  return (
    <div>
      <div className="grid grid-cols-[3rem_minmax(0,1fr)_3rem_minmax(0,1fr)]">
        {sr.map((x, i) => x.kind === 'full'
          ? (x.row.t === 'hunk' ? <Hunk key={i} r={x.row} className="col-span-4" action={hunkBtn?.(rows.indexOf(x.row))} /> : <div key={i} className="col-span-4 min-h-5 px-3 whitespace-pre text-silver">{x.row.s}</div>)
          : <Fragment key={i}>{side(x.l, true)}{side(x.r, false)}</Fragment>)}
      </div>
      {note && <Msg text={note} />}
    </div>
  );
});

type Props = {
  file: string; staged: boolean; data: DiffData | null; onClose: () => void; tag?: { text: string; variant: BadgeVariant };
  preview?: { kind: PreviewKind; srcs: Src[]; onError: (e: unknown) => string }; // 그림, HTML, PDF 미리보기
  modal?: boolean; // 심플 화면: 옆에 붙는 패널이 아니라 감싼 자리를 가득 채움 (너비 조절 없음)
  icon?: ReactNode; // 머리 줄 맨 앞 (모달에서는 배지 대신 파일 상태 아이콘)
  onPick?: (picked: number[], total: number, drop?: boolean) => void; // 부분 stage(staged 이면 unstage): 고른 줄의 번호(rows 기준)와 전체 줄 수. drop = stage 대신 그 줄의 변경을 폐기 (stage 안 된 쪽에서만)
};

// 심플 화면의 코드 뷰: 창 전체를 덮는 모달. 어두운 바깥을 누르거나 Esc 로 닫음
// 설정 "코드 보기 전체 창" (ga.diff.max, 꺼야 '0')
export const diffMaxOn = () => lsGet('ga.diff.max') !== '0';
export const setDiffMax = (on: boolean) => lsSet('ga.diff.max', on ? '1' : '0');

export function DiffModal(props: Props) {
  const { onClose } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true); // 캡처 단계: 뒤에 있는 창이 같이 닫히지 않게
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  // 코드 뷰를 여는 동안 창을 최대화하고, 닫으면 원래 크기로 (설정의 "코드 보기 전체 창", 기본 켜짐). 원래 최대화였거나 보는 중에 직접 되돌렸으면 건드리지 않음
  useEffect(() => {
    if (!diffMaxOn()) return;
    const w = getCurrentWindow();
    let alive = true, mine = false;
    w.isMaximized().then((m) => { if (alive && !m) { mine = true; w.toggleMaximize().catch(() => {}); } }).catch(() => {});
    return () => {
      alive = false;
      if (mine) w.isMaximized().then((m) => { if (m) w.toggleMaximize().catch(() => {}); }).catch(() => {});
    };
  }, []);
  return (
    <div data-diff-modal className="fixed inset-x-0 top-(--ga-sheet-top) bottom-0 z-30 flex animate-fade bg-black/45 p-3.5" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DiffPanel {...props} modal />
    </div>
  );
}

export default function DiffPanel({ file, staged, data, onClose, tag, preview, modal, icon, onPick }: Props) {
  const key = `${staged ? 1 : 0}:${file}`;
  const d = data && data.key === key ? data : null;
  // HTML 은 미리보기와 코드 변경을 탭으로, 그림과 PDF 는 미리보기만 (텍스트 diff 가 없음)
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const showPreview = !!preview && (preview.kind !== 'html' || tab === 'preview');
  const [view, setView] = useState<View>(() => (lsGet('ga.diff.view') === 'split' ? 'split' : 'unified'));
  // 코드 패널만의 라이트, 다크 (처음엔 앱 테마를 따르고, 한 번 누르면 그 값을 저장)
  const [look, setLook] = useState<Theme>(() => { const v = lsGet('ga.diff.theme'); return v === 'light' || v === 'dark' ? v : getTheme(); });
  const flipLook = () => { const n: Theme = look === 'dark' ? 'light' : 'dark'; setLook(n); lsSet('ga.diff.theme', n); };
  const pickView = (v: View) => { setView(v); lsSet('ga.diff.view', v); setPick(new Set()); };
  // 부분 stage: 고른 줄은 변경 내용이 새로 오면 풀림
  const rows = onPick && data?.kind === 'lines' ? data.rows : null;
  // 그릴 줄: 앞에서부터 cap 줄 (줄 번호는 전체와 같아서 줄 고르기, 구간 버튼은 그대로 맞음). 다른 변경 내용이 오면 한도는 처음으로
  const all = data?.kind === 'lines' ? data.rows : null;
  const [capFor, setCapFor] = useState<{ rows: DRow[] | null; n: number }>({ rows: null, n: CHUNK });
  const cap = capFor.rows === all ? capFor.n : CHUNK;
  const shown = useMemo(() => (all && all.length > cap ? all.slice(0, cap) : all), [all, cap]);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const anchor = useRef(-1); // Shift 범위의 시작 줄
  useEffect(() => { setPick(new Set()); anchor.current = -1; }, [rows]);
  const changed = (i: number) => rows![i].t === 'add' || rows![i].t === 'del';
  const onLine = (i: number, shift: boolean) => {
    const a = anchor.current;
    anchor.current = i;
    setPick((p) => {
      const x = new Set(p);
      if (shift && a >= 0) { for (let k = Math.min(a, i); k <= Math.max(a, i); k++) if (changed(k)) x.add(k); }
      else if (x.has(i)) x.delete(i);
      else x.add(i);
      return x;
    });
  };
  const hunkBtn = (h: number) => {
    const idx: number[] = [];
    for (let k = h + 1; k < rows!.length && rows![k].t !== 'hunk'; k++) if (changed(k)) idx.push(k);
    return (
      <>
        <button type="button" onClick={() => onPick!(idx, rows!.length)} className="mr-2.5 flex-none rounded-chip bg-fill px-1.5 font-sans text-small text-ink transition-colors hover:bg-brand-subtle">
          {staged ? t('unstage hunk') : t('stage hunk')}
        </button>
        {!staged && (
          <button type="button" onClick={() => onPick!(idx, rows!.length, true)} className="mr-2.5 flex-none rounded-chip bg-fill px-1.5 font-sans text-small text-danger transition-colors hover:bg-danger-subtle">
            {t('hunk 폐기')}
          </button>
        )}
      </>
    );
  };
  // 쓸 수 있는 최대 폭: 이 패널의 오른쪽 끝(= 붙어 있는 시트나 상세 패널의 왼쪽 끝) - 왼쪽 여백
  // 좁은 창(mid)은 시트 옆에 설 자리가 없어 시트를 덮음. 닫으면 시트로 돌아감
  const box = useRef<HTMLElement>(null);
  const { width, handle } = useDragWidth('ga.diff.width', 820, 280, () => (box.current?.getBoundingClientRect().right ?? window.innerWidth - 560) - 48);
  return (
    <section
      ref={box}
      data-code={look}
      style={modal ? undefined : { width: `min(${width}px, calc(100vw - var(--sheet-w, 560px) - 48px))` }}
      className={`ga-code ${modal ? 'relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface' : 'relative flex h-full min-w-70 flex-none animate-slide flex-col border-l border-line bg-surface mid:absolute mid:inset-0 mid:z-10 mid:w-auto! mid:min-w-0 mid:[&>[role=separator]]:hidden'}`}
    >
      {!modal && handle}
      <div className={`flex items-center gap-2.5 border-b border-line px-4 ${modal ? 'py-2.5' : 'py-3.5'}`}>
        {icon}
        <PathLabel path={file} />
        {!icon && <Badge variant={tag?.variant ?? (staged ? 'success' : 'warn')}>{tag?.text ?? (staged ? t('commit에 포함') : t('작업 중'))}</Badge>}
        {d?.kind === 'lines' && (d.add || d.del) ? (
          <span className="flex-none font-mono text-small"><span className="text-success">{`+${d.add}`}</span><span className="ml-1.5 text-danger">{`−${d.del}`}</span></span>
        ) : null}
        {!showPreview && d?.kind === 'lines' && (
          <div role="radiogroup" aria-label={t('보기 방식')} className="flex flex-none rounded-btn bg-fill p-0.5">
            {(['unified', 'split'] as const).map((v) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => pickView(v)}
                title={v === 'unified' ? t('한 줄씩 위아래로 보기') : t('이전과 이후를 좌우로 나란히 보기')}
                className={`rounded-[calc(var(--radius-btn)-2px)] px-2 py-0.5 text-small whitespace-nowrap transition-colors ${view === v ? 'bg-surface font-semibold text-ink shadow-subtle' : 'text-gray hover:text-ink'}`}>
                {v === 'unified' ? t('통합') : t('나란히')}
              </button>
            ))}
          </div>
        )}
        {!showPreview && rows && pick.size > 0 && (
          <Button size="xs" variant="primary" className="flex-none" onClick={() => onPick!([...pick].sort((a, b) => a - b), rows.length)}>
            {staged ? t('선택한 줄 unstage ({n})', { n: pick.size }) : t('선택한 줄 stage ({n})', { n: pick.size })}
          </Button>
        )}
        {!showPreview && rows && pick.size > 0 && !staged && (
          <Button size="xs" className="flex-none text-danger" onClick={() => onPick!([...pick].sort((a, b) => a - b), rows.length, true)}>
            {t('선택한 줄 폐기 ({n})', { n: pick.size })}
          </Button>
        )}
        <Button size="xs" title={look === 'dark' ? t('코드 화면을 밝게') : t('코드 화면을 어둡게')} onClick={flipLook}>{look === 'dark' ? '☀' : '☾'}</Button>
        <Button size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
      </div>
      {preview?.kind === 'html' && (
        <div role="tablist" className="flex gap-1 border-b border-line px-3 pt-1.5">
          {(['preview', 'code'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-3 py-1 text-caption font-medium transition-colors ${tab === k ? 'border-brand text-ink' : 'border-transparent text-gray hover:text-ink'}`}>
              {k === 'preview' ? t('미리보기') : t('코드 변경')}
            </button>
          ))}
        </div>
      )}
      <div className={`flex-1 font-mono text-small leading-5 ${showPreview ? 'min-h-0 overflow-hidden' : 'overflow-auto'}`}>
        {showPreview && preview && <Preview file={file} kind={preview.kind} srcs={preview.srcs} onError={preview.onError} />}
        {!showPreview && data?.kind === 'msg' && <Msg text={data.text} />}
        {!showPreview && data?.kind === 'lines' && shown && (view === 'split'
          ? <Split rows={shown} note={data.note} hunkBtn={rows ? hunkBtn : undefined} />
          : <Lines rows={shown} note={data.note} pick={rows ? pick : undefined} onLine={rows ? onLine : undefined} hunkBtn={rows ? hunkBtn : undefined} />)}
        {!showPreview && all && shown && all.length > shown.length && (
          <div className="flex items-center justify-center gap-2.5 px-5 py-4 font-sans text-small text-gray">
            {t('전체 {total}줄 중 앞 {n}줄 표시', { total: all.length, n: shown.length })}
            <Button size="xs" onClick={() => setCapFor({ rows: all, n: cap + CHUNK * 3 })}>{t('{n}줄 더 보기', { n: Math.min(all.length - shown.length, CHUNK * 3) })}</Button>
          </div>
        )}
      </div>
    </section>
  );
}
