// 시트(변경사항, 스태시)와 커밋 상세의 왼쪽으로 펼쳐지는 변경 내용 패널
// 보기 방식 두 가지: 통합(한 줄씩, 위아래) / 나란히(왼쪽 이전, 오른쪽 이후). 고른 방식은 ga.diff.view 에 저장
// 왼쪽 가장자리를 끌어 너비 조절 (ga.diff.width)
// 부분 stage(onPick 을 받았을 때): 구간 머리의 버튼은 그 구간 전체, 통합 보기에서는 줄 번호 쪽을 눌러 고른 줄만
import { Fragment, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Preview, { type PreviewData } from './Preview';
import type { Op } from './OpBanner';
import { inlineMarks, parseDiff, TOO_BIG, toSplit, type DRow, type Entry, type InlineMark } from '../lib/changes';
import { lsGet, lsSet, type Git } from '../lib/git';
import { getTheme, type Theme } from '../lib/theme';
import Badge, { type BadgeVariant } from '../ui/Badge';
import Button from '../ui/Button';
import LineText from '../ui/LineText';
import PathLabel from '../ui/PathLabel';
import { useDragWidth } from '../ui/useDragWidth';
import { t, tx } from '../i18n';
import Overlay from '../ui/Overlay';

export type DiffData =
  | { key: string; kind: 'msg'; text: string }
  | { key: string; kind: 'lines'; rows: DRow[]; note: string; add: number; del: number; whole?: boolean }; // whole: 파일 전체로만 stage 할 수 있음 (git 에게는 바이너리인데 글로 바꿔 보여 준 것: UTF-16, docx 등)

// 새로 읽은 변경 내용이 보던 것과 같으면 보던 것을 그대로 둠: 파일 감시의 새로고침(창을 다시 볼 때, 빌드가 파일을 쓰는 동안)마다
// 새 배열이 오면 고른 줄이 풀리고 "더 보기"로 펼친 줄이 접힘
// ponytail: JSON 으로 견줌. 수만 줄짜리 변경을 열어 둔 채 새로고침이 잦아 느려지면 원본 출력을 함께 두고 그것을 견줄 것
export const keepDiff = (old: DiffData | null, now: DiffData): DiffData => (old && JSON.stringify(old) === JSON.stringify(now) ? old : now);

const tooBig = (key: string): DiffData => ({ key, kind: 'msg', text: t('내용이 너무 커서 표시하지 않습니다 (20MB 넘음).') });

// 변경 내용 만들기 (변경사항 시트, 스태시 시트 공용). 새 파일은 전체를 추가 줄로
export function textData(key: string, text: string): DiffData {
  if (text === TOO_BIG) return tooBig(key);
  if (text.includes('\0')) return { key, kind: 'msg', text: t('바이너리 파일입니다') };
  const ls = text.split('\n');
  if (ls[ls.length - 1] === '') ls.pop();
  if (!ls.length) return { key, kind: 'msg', text: t('빈 파일입니다.') };
  return { key, kind: 'lines', add: ls.length, del: 0, note: ls.length > 3000 ? t('앞 3000줄만 표시') : '', rows: ls.slice(0, 3000).map((s, i) => ({ t: 'add', n: i + 1, s })) };
}
// 추적하지 않는 새 파일을 디스크에서 읽음 (두 화면의 변경 창 공용). 못 읽으면 그 이유를 그대로: 너무 큼, 다른 프로그램이 잠금 등
export const newFileData = (repo: string, key: string, file: string): Promise<DiffData> => file.endsWith('/')
  ? Promise.resolve({ key, kind: 'msg', text: t('새 폴더입니다. 안의 파일은 올린 뒤 확인할 수 있습니다.') })
  : invoke<string>('read_repo_file', { repo, rel: file }).then((s) => textData(key, s), (e) => ({ key, kind: 'msg', text: tx(String(e)) }));
// bin: numstat 이 바이너리로 센 파일. work: 아직 stage 하지 않은 수정됨 파일. 목록에 있는데 diff 가 비면 줄바꿈처럼 git 이 commit 할 때 맞추는 차이뿐임
export function diffData(key: string, out: string, work = false, bin = false): DiffData {
  if (out === TOO_BIG) return tooBig(key);
  const p = parseDiff(out);
  if (p.binary) return { key, kind: 'msg', text: t('바이너리 파일입니다') };
  if (/^-Subproject commit (\w+)\r?\n\+Subproject commit \1-dirty$/m.test(out)) return { key, kind: 'msg', text: t('submodule 안에 아직 commit하지 않은 변경이 있습니다. 그 폴더를 저장소로 열어 commit한 뒤 여기서 stage하세요.') };
  if (!p.rows.length) {
    const mode = /^old mode (\d+)\r?\nnew mode (\d+)/m.exec(out), name = /^rename from (.+?)\r?\nrename to/m.exec(out);
    return { key, kind: 'msg', text: name ? t('내용은 그대로이고 이름만 바뀌었습니다. 옛 이름: {name}', { name: name[1] })
      : mode ? t('내용은 그대로이고 파일 권한만 바뀌었습니다 ({a} → {b}).', { a: mode[1], b: mode[2] })
      : /^(new|deleted) file mode/m.test(out) ? t('빈 파일입니다.')
      : work ? t('줄바꿈 문자(CRLF, LF)처럼 commit에 남지 않는 차이만 있습니다. stage하면 목록에서 사라집니다.') : t('표시할 변경 내용이 없습니다.') };
  }
  return { key, kind: 'lines', rows: p.rows, note: '', whole: bin, add: p.rows.filter((r) => r.t === 'add').length, del: p.rows.filter((r) => r.t === 'del').length };
}
// 충돌 파일은 HEAD 쪽 내용과 견줌: 그냥 diff 는 두 쪽을 한꺼번에 견준 다른 형식이라 줄이 어긋나 보임.
// 견줄 것이 없으면(출력에 diff 가 없음) 그 까닭과 양쪽을 고르면 어떻게 되는지 알림: 한쪽에 없는 파일이거나, 바이너리(UTF-16)라 git 이 충돌 표시를 넣지 못하고 HEAD 쪽 내용을 그대로 둔 파일
export async function conflictData(git: Git, key: string, { file, xy = '' }: Entry, sides: Sides): Promise<DiffData | null> {
  const out = await git(['diff', '--ours', '--', file]);
  if (out === null) return null;
  if (out === TOO_BIG || out.includes('diff --git')) return diffData(key, out);
  const { ours, theirs } = sideNames(sides);
  const gone = (now: string, other: string): DiffData => ({ key, kind: 'msg', text: t('한쪽에서 지웠거나 이름을 바꾼 파일입니다. 우클릭 메뉴의 충돌 해결에서 “{now}” 을(를) 고르면 지금 내용대로 남고, “{other}” 을(를) 고르면 이 파일이 지워집니다.', { now, other }) });
  if (xy === 'DD') return { key, kind: 'msg', text: t('양쪽 모두 지웠거나 이름을 바꾼 파일입니다. 우클릭 메뉴의 충돌 해결에서 어느 쪽을 골라도 이 이름은 목록에서 빠집니다.') };
  if (/DU|UA/.test(xy)) return gone(theirs, ours);
  if (/UD|AU/.test(xy)) return gone(ours, theirs);
  const d = diffData(key, (await git(['diff', '-R', '--theirs', '--', file])) ?? '');
  return d.kind === 'lines' ? { ...d, note: t('우클릭 메뉴의 충돌 해결에서 “{other}” 을(를) 고르면 위와 같이 바뀝니다. 지금 파일은 “{now}” 을(를) 고른 내용과 같습니다.', { now: ours, other: theirs }) } : d;
}
// 충돌한 양쪽의 이름 (파일 메뉴의 충돌 해결과 위 안내가 같은 말을 씀)
// rebase 와 stash 꺼내기에서는 내 것이 theirs 임: rebase 의 ours = 올라탈 쪽, stash 의 ours = 현재 branch 에 commit 된 내용(방금 pull 한 것도 들어 있음)
export type Sides = Exclude<Op, ''> | 'stash';
export const mineLast = (s: Sides) => s === 'rebase' || s === 'stash';
export const sideNames = (s: Sides) => (s === 'rebase' ? { ours: t('기준 쪽 사용 (올라탈 branch)'), theirs: t('내 commit 쪽 사용 (옮기는 commit)') }
  : s === 'stash' ? { ours: t('현재 branch 쪽 사용 (commit된 내용)'), theirs: t('내 변경 사용 (stash에 넣었던 내용)') }
  : { ours: t('내 것 사용 (현재 branch)'), theirs: s === 'revert' ? t('되돌린 쪽 사용 (그 commit 전의 내용)') : t('상대 것 사용 (가져온 변경)') });

type View = 'unified' | 'split';
// 한 번에 그리는 줄 수: 수만 줄짜리 변경을 통째로 그리면 화면이 한동안 멈춤. 나머지는 "더 보기"로 이어 그림
const CHUNK = 3000;

const Msg = ({ text }: { text: string }) => <div className="px-5 py-12 text-center text-caption leading-normal text-gray font-sans">{text}</div>;

const Hunk = ({ r, className = '', action }: { r: DRow; className?: string; action?: ReactNode }) => (
  <div className={`flex min-h-5 items-center border-y border-line bg-canvas px-3 whitespace-pre text-silver select-none ${action ? 'isle:py-1' : ''} ${className}`}>
    {action}<span>{r.s}</span>{r.x && <span className="ml-2 text-gray">{r.x}</span>}
  </div>
);

// 줄 글자: 짝지은 줄에서 바뀐 부분만 더 진하게 (lib/changes 의 inlineMarks). 줄 끝이나 인코딩만 바뀐 줄은 글자가 같아 보이므로 끝에 CRLF, LF 또는 인코딩이라고 적음
const lineText = (r: DRow, m?: InlineMark) => (m?.[2] ? <>{r.s && <LineText s={r.s} />}<span title={m[2] === 'enc' ? t('글자는 같고 인코딩만 바뀐 줄') : t('줄 끝만 바뀐 줄 (CRLF, LF)')} className="ml-2 rounded-chip bg-fill px-1 font-sans text-[10px] text-gray select-none">{m[2] === 'enc' ? t('인코딩') : r.s.endsWith('\r') ? 'CRLF' : 'LF'}</span></>
  : <LineText s={r.s} mark={m && [m[0], m[1]]} hl={r.t === 'add' ? 'bg-add-hl' : 'bg-del-hl'} />);

// 부분 stage 용: 고른 줄(rows 의 번호), 줄 번호 쪽을 눌렀을 때, 구간 머리에 놓을 버튼
type PickProps = { pick?: Set<number>; onLine?: (i: number, shift: boolean) => void; hunkBtn?: (i: number) => ReactNode };

const Lines = memo(function Lines({ rows, pick, onLine, hunkBtn }: { rows: DRow[] } & PickProps) {
  const marks = useMemo(() => inlineMarks(rows), [rows]);
  return (
    <div className="min-w-max">
      {rows.map((r, i) => {
        if (r.t === 'hunk') return <Hunk key={i} r={r} action={hunkBtn?.(i)} />;
        if (r.t === 'note') return <div key={i} className="flex min-h-5 whitespace-pre text-silver"><span className="pr-4 pl-30.5">{r.s}</span></div>; // pl-30.5: 줄 번호 두 칸(w-13)과 +− 칸(w-4.5) 너비, 코드 글자와 같은 자리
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
    </div>
  );
});

// 나란히: 왼쪽 = 이전(옛 줄 번호), 오른쪽 = 이후(새 줄 번호). 반쪽이 좁아 긴 줄은 접어서 보여 줌
// 글자를 끌어 고르면 누른 쪽만 골라짐(data-half): 두 쪽의 줄이 번갈아 섞여 복사되지 않게
const Split = memo(function Split({ rows, hunkBtn }: { rows: DRow[]; hunkBtn?: PickProps['hunkBtn'] }) {
  const sr = useMemo(() => toSplit(rows), [rows]);
  const marks = useMemo(() => inlineMarks(rows), [rows]);
  const side = (r: DRow | undefined, left: boolean) => {
    const bg = !r ? 'bg-fill/60 diff-hatch' : r.t === 'del' ? 'bg-del-bg' : r.t === 'add' ? 'bg-add-bg' : '';
    const num = r ? (left ? r.o : r.n) : undefined;
    return (
      <>
        <span className={`min-h-5 pr-2 text-right text-silver select-none ${bg}`}>{num ?? ''}</span>
        <span data-half={left ? 'l' : 'r'} className={`min-h-5 pr-3 whitespace-pre-wrap break-all ${bg} ${left ? 'border-r border-line' : ''} ${r?.t === 'note' ? 'text-silver' : ''}`}>{r ? lineText(r, marks.get(r)) : ''}</span>
      </>
    );
  };
  return (
    <div data-copy="r" onMouseDown={(e) => { const s = e.target instanceof Element && e.target.closest<HTMLElement>('[data-half]'); if (s) e.currentTarget.dataset.copy = s.dataset.half; }}
      className="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem_minmax(0,1fr)] data-[copy=l]:[&_[data-half=r]]:select-none data-[copy=r]:[&_[data-half=l]]:select-none">
      {sr.map((x, i) => x.kind === 'full'
        ? (x.row.t === 'hunk' ? <Hunk key={i} r={x.row} className="col-span-4" action={hunkBtn?.(rows.indexOf(x.row))} /> : <div key={i} className="col-span-4 min-h-5 px-3 whitespace-pre text-silver">{x.row.s}</div>)
        : <Fragment key={i}>{side(x.l, true)}{side(x.r, false)}</Fragment>)}
    </div>
  );
});

type Props = {
  file: string; staged: boolean; data: DiffData | null; onClose: () => void; tag?: { text: string; variant: BadgeVariant };
  preview?: PreviewData; // 그림, HTML, PDF 미리보기
  modal?: boolean; // 심플 화면: 옆에 붙는 패널이 아니라 감싼 자리를 가득 채움 (너비 조절 없음)
  icon?: ReactNode; // 머리 줄 맨 앞 (모달에서는 배지 대신 파일 상태 아이콘)
  onPick?: (picked: number[], rows: DRow[], drop?: boolean) => void; // 부분 stage(staged 이면 unstage): 고른 줄의 번호(rows 기준)와 전체 줄 (고른 글자와 줄 수를 견줌). drop = stage 대신 그 줄의 변경을 폐기 (stage 안 된 쪽에서만)
};

// 심플 화면의 코드 뷰: 창 전체를 덮는 모달. 어두운 바깥을 누르거나 Esc 로 닫음
export function DiffModal(props: Props) {
  const { onClose } = props;
  return (
    <Overlay onClose={onClose}>
      <DiffPanel {...props} modal />
    </Overlay>
  );
}

export default function DiffPanel({ file, staged, data: got, onClose, tag, preview, modal, icon, onPick }: Props) {
  const data = got?.key === `${staged ? 1 : 0}:${file}` ? got : null; // 다른 파일의 것은 쓰지 않음 (새 파일을 읽는 동안, 읽지 못했을 때)
  // HTML 과 SVG 는 미리보기와 코드 변경을 탭으로, 다른 그림과 PDF 는 미리보기만 (텍스트 diff 가 없음)
  const tabs = preview?.kind === 'html' || (!!preview && /\.svg$/i.test(file));
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const showPreview = !!preview && (!tabs || tab === 'preview');
  const [view, setView] = useState<View>(() => (lsGet('ga.diff.view') === 'split' ? 'split' : 'unified'));
  // 코드 패널만의 라이트, 다크 (처음엔 앱 테마를 따르고, 한 번 누르면 그 값을 저장)
  const [look, setLook] = useState<Theme>(() => { const v = lsGet('ga.diff.theme'); return v === 'light' || v === 'dark' ? v : getTheme(); });
  const flipLook = () => { const n: Theme = look === 'dark' ? 'light' : 'dark'; setLook(n); lsSet('ga.diff.theme', n); };
  const pickView = (v: View) => { setView(v); lsSet('ga.diff.view', v); setPick(new Set()); anchor.current = -1; };
  // 부분 stage: 고른 줄은 변경 내용이 새로 오면 풀림
  const rows = onPick && data?.kind === 'lines' && !data.whole ? data.rows : null;
  const note = data?.kind !== 'lines' ? '' : onPick && data.whole ? t('바이너리 파일을 글로 바꿔 보여 준 것이라 줄이나 hunk로 나누지 못하고 파일 전체로만 stage할 수 있습니다.') : data.note;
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
  // 누르면 다음 hunk 가 그 자리로 올라옴: 더블클릭의 둘째 클릭은 치지 않음
  const hunkBtn = (h: number) => {
    const idx: number[] = [];
    for (let k = h + 1; k < rows!.length && rows![k].t !== 'hunk'; k++) if (changed(k)) idx.push(k);
    return (
      <>
        <button type="button" data-btn="" data-size="xs" onClick={(e) => { if (e.detail !== 2) onPick!(idx, rows!); }} className="mr-2.5 flex-none rounded-chip bg-fill px-1.5 font-sans text-small text-ink transition-colors hover:bg-brand-subtle">
          {staged ? t('unstage hunk') : t('stage hunk')}
        </button>
        {!staged && (
          <button type="button" data-btn="danger" data-size="xs" onClick={(e) => { if (e.detail !== 2) onPick!(idx, rows!, true); }} className="mr-2.5 flex-none rounded-chip bg-fill px-1.5 font-sans text-small text-danger transition-colors hover:bg-danger-subtle">
            {t('hunk 폐기')}
          </button>
        )}
      </>
    );
  };
  // 쓸 수 있는 최대 폭: 이 패널의 오른쪽 끝(= 붙어 있는 시트나 상세 패널의 왼쪽 끝) - 왼쪽 여백
  // 좁은 창(mid)은 시트 옆에 설 자리가 없어 시트를 덮음. 닫으면 시트로 돌아감
  const box = useRef<HTMLElement>(null);
  // PageUp, PageDown 은 파일 목록에 포커스가 있어도 변경 내용을 넘김 (화살표는 목록에서 다음 파일로). 코드 칸 안에서는 브라우저가 함
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = box.current?.querySelector('[data-scroll]'), at = e.target as HTMLElement;
      if (!/^Page(Up|Down)$/.test(e.key) || e.defaultPrevented || !el || el.contains(at) || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return;
      // 이 패널 위에 다른 창이나 메뉴(blame, 충돌 해결)가 떠 있으면 그쪽 것
      const top = [...document.querySelectorAll('[role="dialog"], [role="menu"]')].pop();
      if (top && !top.parentElement?.contains(el) && !(top.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
      e.preventDefault();
      el.scrollBy({ top: (e.key === 'PageDown' ? 1 : -1) * (el.clientHeight - 40) });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const { width, handle } = useDragWidth('ga.diff.width', 820, 280, () => (box.current?.getBoundingClientRect().right ?? window.innerWidth - 560) - 48);
  return (
    <section
      ref={box}
      data-code={look}
      style={modal ? undefined : { width: `min(${width}px, calc(100vw - var(--sheet-w, 560px) - 48px))`, ['--want' as string]: `${width}px` }}
      className={`ga-code ${modal ? 'ga-plate relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-line bg-surface' : 'ga-plate relative flex h-full min-w-70 flex-none animate-slide flex-col border-l border-line bg-surface isle:overflow-hidden mid:absolute mid:inset-0 mid:z-10 mid:w-auto! mid:min-w-0 mid:[&>[role=separator]]:hidden'}`}
    >
      {!modal && handle}
      <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-line px-4 ${modal ? 'py-2.5' : 'py-3.5'}`}>
        {icon}
        {/* 자리가 모자라면 단추들이 다음 줄로 내려가 파일 이름이 한 글자로 줄지 않음 */}
        <span className="flex min-w-32 flex-1"><PathLabel path={file} /></span>
        {/* 줄을 고르는 동안은 단추 둘이 더 들어옴: 파일 이름이 잘리지 않게 표시와 줄 수를 뺌 */}
        {!icon && !pick.size && <Badge variant={tag?.variant ?? (staged ? 'success' : 'warn')}>{tag?.text ?? (staged ? t('commit에 포함') : t('작업 중'))}</Badge>}
        {data?.kind === 'lines' && !pick.size && (data.add || data.del) ? (
          <span className="flex-none font-mono text-small"><span className="text-success">{`+${data.add}`}</span><span className="ml-1.5 text-danger">{`−${data.del}`}</span></span>
        ) : null}
        {!showPreview && data?.kind === 'lines' && (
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
          <Button size="xs" variant="primary" className="flex-none" onClick={() => onPick!([...pick].sort((a, b) => a - b), rows)}>
            {staged ? t('선택한 줄 unstage ({n})', { n: pick.size }) : t('선택한 줄 stage ({n})', { n: pick.size })}
          </Button>
        )}
        {!showPreview && rows && pick.size > 0 && !staged && (
          <Button size="xs" variant="danger" className="flex-none" onClick={() => onPick!([...pick].sort((a, b) => a - b), rows, true)}>
            {t('선택한 줄 폐기 ({n})', { n: pick.size })}
          </Button>
        )}
        <Button size="xs" className="ml-auto" title={look === 'dark' ? t('코드 화면을 밝게') : t('코드 화면을 어둡게')} onClick={flipLook}>{look === 'dark' ? '☀' : '☾'}</Button>
        <Button data-x="" size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
      </div>
      {tabs && (
        <div role="tablist" className="flex gap-1 border-b border-line px-3 pt-1.5">
          {(['preview', 'code'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-3 py-1 text-caption font-medium transition-colors ${tab === k ? 'border-brand text-ink' : 'border-transparent text-gray hover:text-ink'}`}>
              {k === 'preview' ? t('미리보기') : t('코드 변경')}
            </button>
          ))}
        </div>
      )}
      <div data-scroll tabIndex={-1} className={`flex-1 font-mono text-small leading-5 outline-none isle:bg-(--fld) ${showPreview ? 'min-h-0 overflow-hidden' : 'overflow-auto'}`}>
        {showPreview && preview && <Preview file={file} {...preview} />}
        {!showPreview && data?.kind === 'msg' && <Msg text={data.text} />}
        {!showPreview && data?.kind === 'lines' && shown && (view === 'split'
          ? <Split rows={shown} hunkBtn={rows ? hunkBtn : undefined} />
          : <Lines rows={shown} pick={rows ? pick : undefined} onLine={rows ? onLine : undefined} hunkBtn={rows ? hunkBtn : undefined} />)}
        {!showPreview && note && <Msg text={note} />}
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
