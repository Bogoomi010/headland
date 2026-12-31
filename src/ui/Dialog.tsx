// 가운데 모달 창 공용 틀: 바깥 클릭, Esc, 오른쪽 위 ✕ 로 닫기, Enter 제출. 확인/취소 버튼은 footer 로
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Button from './Button';
import Pic, { type PicName } from './Pic';
import { t } from '../i18n';
import type { Report } from '../lib/git';
import { gitErrorHint, shown } from '../lib/gitHint';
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
  off?: boolean; // 아직 고른 것이 없음: 확인 버튼을 끔
  cancelLabel?: string;
  noCancel?: boolean; // 알림 창: 확인 버튼 하나만
  extra?: ReactNode; // 버튼 줄 왼쪽 (예: 복사)
  children: ReactNode;
};

export default function Dialog({ title, pic, sub, width = 460, onClose, onSubmit, submitLabel, danger, busy, off, cancelLabel, noCancel, extra, children }: Props) {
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
        onSubmit={(e) => { e.preventDefault(); if (!busy && !off) onSubmit?.(); }}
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
        <div className="mt-2 flex flex-none flex-wrap items-center justify-end gap-2 isle:gap-2.5 isle:pb-1">
          {extra && <div className="mr-auto">{extra}</div>}
          {!noCancel && <Button onClick={onClose}>{cancelLabel ?? (onSubmit ? t('취소') : t('닫기'))}</Button>}
          {onSubmit && (
            <Button type="submit" autoFocus={noCancel} variant="primary" disabled={busy || off} className={danger ? '!bg-danger hover:!bg-danger/85' : ''}>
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

// 창의 오류 칸. 실행 중에 창을 닫았으면 적을 칸이 없으므로 report(앱의 오류 창)로 냄. on.current = 창이 아직 떠 있는지
export function useErr(cmd: string, report: Report) {
  const [err, set] = useState('');
  const on = useRef(true);
  useEffect(() => { on.current = true; return () => { on.current = false; }; }, []);
  const setErr = (s: string) => { if (on.current) set(s); else if (s) report(`${t('git {cmd} 실패', { cmd })}: ${s}`, true); };
  return { err, setErr, on };
}

// 창 안에 적는 git 오류: 할 일 안내 + 원문
export function ErrText({ text }: { text: string }) {
  const hint = gitErrorHint(text, t);
  return (
    <div className="max-h-40 flex-none overflow-y-auto text-small whitespace-pre-wrap break-words text-danger">
      {hint && <div className="mb-1.5 rounded-btn bg-warn-subtle px-2.5 py-1.5 text-ink">{hint}</div>}
      {shown(text, !!hint)}
    </div>
  );
}

// 오류 알림 모달: 할 일 안내 + 원문(줄바꿈 유지, 복사), 확인으로 닫기
// note: 오류가 아니라 끝난 일에 덧붙이는 안내 (본문 = 실행할 명령)
// onSshKey: 서버가 SSH 키를 거절한 오류면 "SSH 키 등록" 버튼으로 그 서버의 등록 창을 엶
export function ErrorDialog({ title, body: raw, hint: given, note, onClose, onSshKey }: { title: string; body: string; hint?: string; note?: boolean; onClose: () => void; onSshKey?: (host: string) => void }) {
  const [copied, setCopied] = useState(false);
  const body = raw.replace(/[^\n]*\r(?!\n)/g, ''); // git 의 진행 표시는 CR 로 같은 줄을 덮어 씀: 터미널처럼 마지막 것만 남김
  const hint = given || gitErrorHint(`${title}\n${body}`, t); // 제목(git stash 충돌 등)까지 보고 고름
  const host = onSshKey ? deniedHost(body) : null;
  const copy = () => navigator.clipboard?.writeText(body).then(() => setCopied(true), () => {});
  return (
    <Dialog title={title} width={640} onClose={onClose} onSubmit={onClose} submitLabel={t('확인')} noCancel
      extra={<span className="flex gap-2"><Button size="xs" onClick={copy}>{copied ? t('복사됨') : note ? t('복사') : t('오류 내용 복사')}</Button>{host !== null && <Button size="xs" variant="subtle" onClick={() => onSshKey!(host)}>{t('SSH 키 등록')}</Button>}</span>}>
      {hint && <div className="rounded-btn bg-warn-subtle px-3 py-2 text-caption text-ink">{hint}</div>}
      <pre className={`m-0 max-h-80 min-h-0 overflow-auto rounded-btn bg-canvas px-3 py-2.5 font-mono text-small whitespace-pre-wrap break-all ${note ? 'text-ink' : 'text-danger'}`}>{shown(hint ? body.replace(t('넣어 둔 변경은 stash 목록에 그대로 있습니다.'), '').trimEnd() : body, !!hint)}</pre>{/* 그 글은 안내에 이미 있음 (gitErrorHint) */}
    </Dialog>
  );
}
