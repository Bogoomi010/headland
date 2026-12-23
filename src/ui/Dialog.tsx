// 가운데 모달 창 공용 틀: 바깥 클릭, Esc, 오른쪽 위 ✕ 로 닫기, Enter 제출. 확인/취소 버튼은 footer 로
import { useRef, useState, type ReactNode } from 'react';
import Button from './Button';
import Pic, { type PicName } from './Pic';
import { t } from '../i18n';
import { deniedHost } from '../sshkey';
import { useEsc, useTrap } from './useEsc';

type Props = {
  title: string;
  pic?: PicName; // 섬 모드의 제목 앞 그림
  sub?: ReactNode; // 제목 옆 회색 보조 문구
  width?: number;
  onClose: () => void;
  onSubmit?: () => void; // 없으면 확인 버튼 없음
  submitLabel?: ReactNode;
  danger?: boolean; // 되돌리기 어려운 동작: 확인 버튼 빨강
  busy?: boolean;
  noCancel?: boolean; // 알림 창: 확인 버튼 하나만
  extra?: ReactNode; // 버튼 줄 왼쪽 (예: 복사)
  children: ReactNode;
};

export default function Dialog({ title, pic, sub, width = 460, onClose, onSubmit, submitLabel, danger, busy, noCancel, extra, children }: Props) {
  useEsc(onClose);
  const box = useRef<HTMLFormElement>(null);
  // 처음 포커스: 글 칸이나 고른 라디오, 없으면 확인 버튼. 되돌리기 어려운 동작은 Enter 로 바로 실행되지 않게 창 자체
  useTrap(box, danger ? '' : 'input:not([type=radio]:not(:checked), [type=checkbox], :disabled), textarea, button[type=submit]');
  return (
    <div className="fixed inset-0 z-35 flex animate-fade items-center justify-center bg-black/45 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => { e.preventDefault(); if (!busy) onSubmit?.(); }}
        style={{ width: `min(${width}px, 100%)` }}
        className="flex max-h-full flex-col gap-2 rounded-card border border-line bg-surface p-5 shadow-subtle outline-none isle:p-4"
      >
        <div className="mb-1.5 flex flex-none items-start gap-2">
          <h2 className="m-0 min-w-0 flex-1 font-display text-title font-semibold">
            {pic && <Pic of={pic} className="float-left mr-2" />}{title}{sub && <span className="ml-2 text-caption font-normal text-gray">{sub}</span>}
          </h2>
          <Button data-x="" size="xs" title={t('닫기 (Esc)')} onClick={onClose}>✕</Button>
        </div>
        {/* 창이 낮으면(심플 화면 515px) 가운데만 줄어들거나 스크롤: 제목과 버튼 줄은 늘 보임 */}
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1">{children}</div>
        <div className="mt-2 flex flex-none items-center justify-end gap-2 isle:gap-2.5 isle:pb-1">
          {extra && <div className="mr-auto">{extra}</div>}
          {!noCancel && <Button onClick={onClose}>{onSubmit ? t('취소') : t('닫기')}</Button>}
          {onSubmit && (
            <Button type="submit" autoFocus={noCancel} variant="primary" disabled={busy} className={danger ? '!bg-danger hover:!bg-danger/85' : ''}>
              <span className="max-w-64 truncate">{busy ? t('실행 중…') : submitLabel ?? t('확인')}</span>
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

export const fieldCls = 'w-full rounded-btn border border-line bg-surface px-2.5 py-1.5 text-caption text-ink outline-none transition-colors focus:border-brand';

// 라디오 선택 카드 (push, 브랜치 창 공용). 카드 안의 칸을 누르거나 고치면 그 카드가 골라짐 (Tab 으로 지나가기만 하면 그대로)
export function Choice({ on, title, onPick, err, children }: { on: boolean; title: string; onPick: () => void; err?: string; children?: ReactNode }) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 rounded-btn border px-3 py-2.5 transition-colors ${on ? 'border-brand bg-brand-subtle/40' : 'border-line hover:bg-fill'}`}>
      <input type="radio" name="choice" checked={on} onChange={onPick} className="mt-1 accent-(--color-brand)" />
      <div className="min-w-0 flex-1" onInput={() => { if (!on) onPick(); }} onMouseDown={(e) => { if (!on && (e.target as Element).matches('input, select')) onPick(); }}>
        <div className="text-body font-medium text-ink">{title}</div>
        {children}
        {on && err && <div className="mt-1 text-small text-danger">{err}</div>}
      </div>
    </label>
  );
}

// 한 줄 입력 창 (예: 브랜치 이름 변경)
export function PromptDialog({ title, label, initial = '', validate, submitLabel, onSubmit, onClose }: {
  title: string; label: string; initial?: string; validate?: (v: string) => string; submitLabel: string; onSubmit: (v: string) => void | Promise<void>; onClose: () => void;
}) {
  const [v, setV] = useState(initial);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const e = validate?.(v) ?? '';
    if (e) return setErr(e);
    setBusy(true);
    await onSubmit(v);
    setBusy(false);
  };
  return (
    <Dialog title={title} onClose={onClose} onSubmit={submit} submitLabel={submitLabel} busy={busy}>
      <label className="text-small text-gray">{label}
        <input autoFocus value={v} spellCheck={false} onFocus={(e) => e.target.select()} onChange={(e) => { setV(e.target.value); setErr(''); }} className={`${fieldCls} mt-1`} />
      </label>
      {err && <div className="text-small text-danger">{err}</div>}
    </Dialog>
  );
}

// 자주 나는 git 오류 → 할 일 한 줄 (모르는 오류는 '')
function gitErrorHint(msg: string): string {
  if (/^program not found$/im.test(msg)) return t('이 PC 에서 git 을 찾지 못했습니다. Git for Windows(git-scm.com)를 설치한 뒤 앱을 껐다가 다시 켜세요.');
  if (/Please tell me who you are|empty ident name|no (name|email) was given/i.test(msg))
    return t('commit 작성자의 이름과 이메일이 정해져 있지 않습니다. 화면 오른쪽 위의 작성자 단추를 눌러 작성자를 추가한 뒤 다시 하세요.');
  if (/would be overwritten by (merge|checkout)|Please commit your changes or stash them/i.test(msg))
    return t('작업 중인 변경이 겹쳐서 멈췄습니다. 그 파일들을 commit하거나 stash(또는 폐기)한 뒤 다시 하세요.');
  if (/would be overwritten by (cherry-pick|revert)/i.test(msg))
    return t('stage한 변경이 있으면 cherry-pick이나 revert를 할 수 없습니다. commit하거나 unstage(또는 stash)한 뒤 다시 하세요.');
  if (/cannot rebase: |Your index contains uncommitted changes/i.test(msg))
    return t('commit하지 않은 변경이 있으면 rebase할 수 없습니다. commit하거나 stash(또는 폐기)한 뒤 다시 하세요.');
  if (/untracked working tree files would be (overwritten|removed)/i.test(msg))
    return t('추적하지 않는 같은 이름의 파일이 있습니다. 옮기거나 지운 뒤 다시 하세요.');
  if (/rejected[\s\S]*(fetch first|non-fast-forward)/i.test(msg))
    return t('원격에 내 쪽에 없는 commit이 있습니다. pull 로 먼저 받은 뒤 push 하세요.');
  if (/no such ref was fetched/i.test(msg)) return t('추적하던 원격 branch가 없습니다 (원격에서 지워졌거나 이름이 바뀜). branch 우클릭 메뉴의 원격 branch 추적에서 다른 원격 branch를 고르거나 추적을 해제하세요.');
  if (/divergent branches|Need to specify how to reconcile/i.test(msg))
    return t('로컬과 원격이 갈라졌습니다. pull 을 다시 누르면 merge 와 rebase 중에서 고를 수 있습니다.');
  if (/already (used by worktree|checked out) at/i.test(msg)) return t('이 branch는 다른 worktree 에서 checkout 중입니다. branch 목록의 우클릭 메뉴에서 그 worktree 를 열 수 있습니다.');
  // 충돌을 한쪽으로만 해결해 남는 변경이 없으면 --continue 가 거부됨: 건너뛰기로 넘어가야 함
  if (/is now empty|No changes - did you forget to use 'git add'/i.test(msg)) return t('충돌을 해결하고 나니 이 commit에 남는 변경이 없습니다. 화면 위쪽 띠의 건너뛰기를 누르면 이 commit을 빼고 이어서 진행합니다.');
  if (/pathspec .* did not match/i.test(msg)) return t('그 commit에는 이 파일이 없습니다 (그 commit에서 지웠거나 이름을 바꾼 파일).');
  if (/do not have the initial commit yet|does not have any commits yet/i.test(msg)) return t('아직 commit이 하나도 없는 저장소에서는 할 수 없는 작업입니다. 먼저 첫 commit을 만드세요.');
  if (/must be run in a work tree|cannot use bare repository/i.test(msg)) return t('작업 폴더가 없는 저장소입니다 (bare 저장소이거나 .git 폴더 안). 파일이 있는 작업 폴더를 여세요.');
  if (/CONFLICT/.test(msg)) return t('충돌이 생겼습니다. 변경에서 충돌 파일을 해결하세요. merge 나 rebase 가 멈춘 것이면 화면 위쪽 띠에서 계속하거나 취소할 수 있습니다.');
  // 아래 인증 안내의 'Permission denied' 보다 먼저: 파일을 못 쓴 오류에도 그 글자가 들어 있음
  if (/index\.lock|Another git process seems to be running/i.test(msg)) return t('다른 git 작업이 실행 중입니다. 끝난 뒤 다시 하세요. 실행 중인 git 이 없는데도 되풀이되면 저장소의 .git 폴더에 남은 index.lock 파일을 지우세요.');
  if (/dubious ownership/i.test(msg)) return t('이 폴더의 소유자가 지금 Windows 사용자와 달라서 git 이 거부했습니다. 오류 내용에 적힌 git config --global --add safe.directory 명령을 터미널에서 한 번 실행하면 열립니다.');
  if (/cannot switch branch (while|in the middle)/i.test(msg)) return t('merge나 rebase 같은 작업이 멈춰 있는 동안에는 branch를 전환할 수 없습니다. 화면 위쪽 띠에서 계속하거나 취소한 뒤 다시 하세요.');
  if (/refusing to merge unrelated histories/i.test(msg)) return t('두 쪽에 공통 조상 commit이 없습니다 (서로 다른 저장소에서 시작한 기록). 이 앱에서는 합칠 수 없습니다.');
  if (/Filename too long/i.test(msg)) return t('경로가 Windows 의 길이 제한(260자)을 넘습니다. 저장소를 더 짧은 경로로 옮기거나, 터미널에서 git config --global core.longpaths true 를 실행하세요.');
  if (/unable to unlink|Unlink of file|unable to (create|write) file|failed to delete|Device or resource busy/i.test(msg)) return t('다른 프로그램이 파일을 쓰고 있어 바꾸지 못했습니다. 그 파일을 연 프로그램(편집기, 실행 중인 빌드 등)을 닫은 뒤 다시 하세요.');
  if (/Repository not found|does not appear to be a git repository/i.test(msg)) return t('그 주소에서 저장소를 찾지 못했습니다. 주소가 맞는지, 그 저장소를 볼 권한이 있는지 확인하세요. 이미 연 저장소의 원격 주소는 저장소 설정에서 고칩니다.');
  if (/Permission denied \(publickey/i.test(msg)) return t('서버가 이 PC 의 SSH 키를 모릅니다. 공개 키를 서버에 등록한 뒤 다시 하세요.');
  if (/Authentication failed|could not read Username|Permission denied|terminal prompts disabled/i.test(msg))
    return t('인증에 실패했습니다. 사용자 이름과 비밀번호(GitHub 처럼 비밀번호를 받지 않는 서버는 토큰)를 확인한 뒤 다시 하세요.');
  if (/Could not resolve host|unable to access|Connection (refused|timed out)/i.test(msg)) return t('원격 서버에 연결하지 못했습니다. 네트워크와 원격 주소를 확인하세요.');
  if (/already exists/i.test(msg)) return t('같은 이름이 이미 있습니다. 다른 이름으로 하거나, 있던 것을 먼저 지우세요.');
  return '';
}

// 창 안에 적는 git 오류: 할 일 안내 + 원문
export function ErrText({ text }: { text: string }) {
  const hint = gitErrorHint(text);
  return (
    <div className="max-h-40 flex-none overflow-y-auto text-small whitespace-pre-wrap break-words text-danger">
      {hint && <div className="mb-1.5 rounded-btn bg-warn-subtle px-2.5 py-1.5 text-ink">{hint}</div>}
      {text}
    </div>
  );
}

// 오류 알림 모달: 할 일 안내 + 원문(줄바꿈 유지, 복사), 확인으로 닫기
// onSshKey: 서버가 SSH 키를 거절한 오류면 "SSH 키 등록" 버튼으로 그 서버의 등록 창을 엶
export function ErrorDialog({ title, body: raw, onClose, onSshKey }: { title: string; body: string; onClose: () => void; onSshKey?: (host: string) => void }) {
  const [copied, setCopied] = useState(false);
  const body = raw.replace(/[^\n]*\r(?!\n)/g, ''); // git 의 진행 표시는 CR 로 같은 줄을 덮어 씀: 터미널처럼 마지막 것만 남김
  const hint = gitErrorHint(body);
  const host = onSshKey ? deniedHost(body) : null;
  const copy = () => navigator.clipboard?.writeText(body).then(() => setCopied(true), () => {});
  return (
    <Dialog title={title} width={640} onClose={onClose} onSubmit={onClose} submitLabel={t('확인')} noCancel
      extra={<span className="flex gap-2"><Button size="xs" onClick={copy}>{copied ? t('복사됨') : t('오류 내용 복사')}</Button>{host !== null && <Button size="xs" variant="subtle" onClick={() => onSshKey!(host)}>{t('SSH 키 등록')}</Button>}</span>}>
      {hint && <div className="rounded-btn bg-warn-subtle px-3 py-2 text-caption text-ink">{hint}</div>}
      <pre className="m-0 max-h-80 min-h-0 overflow-auto rounded-btn bg-canvas px-3 py-2.5 font-mono text-small whitespace-pre-wrap break-all text-danger">{body}</pre>
    </Dialog>
  );
}
