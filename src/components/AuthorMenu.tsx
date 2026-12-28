// 작성자 전환: 제목 표시줄에 commit 작성자를 보이고, 누르면 등록해 둔 작성자 중에서 골라 바꿈.
// 작성자를 고르면 그 작성자의 저장소만 탭과 최근 목록에 보이고, 전역 설정 작성자를 고르면 모든 저장소가 보임.
// 줄의 폴더 버튼은 지금 연 저장소의 작성자를 그 줄의 작성자로 정함 (저장소 설정의 "작성자" 탭과 같은 일). 작성자 추가, 수정, 삭제도 여기서 함
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Avatar from '../ui/Avatar';
import { fieldCls } from '../ui/Dialog';
import { FolderIcon } from '../ui/icons';
import { loadAuthors, sameAuthor as same, saveAuthors, uniqAuthors as uniq, type Author, type RepoAuthors } from '../lib/authors';
import { askOk } from '../lib/git';
import { t, tx } from '../i18n';
import { useEsc } from '../ui/useEsc';
import { inSight } from '../lib/uiMode';

type Props = {
  view: Author | null; // 지금 보는 작성자 (null = 정한 적 없음: 전역 설정 작성자로 봄)
  repo: string | null; // 지금 연 저장소 (없으면 null): 줄의 폴더 버튼이 이 저장소의 작성자를 정함
  repoAuthor: Author | null; // 지금 연 저장소가 commit 에 쓰는 작성자 (저장소를 안 열었으면 null)
  authors: RepoAuthors; // 저장소별 작성자와 전역 작성자
  repos: string[]; // Headland 가 아는 저장소 (열어 둔 것, 최근 것): 수정, 삭제가 닿는 범위
  onView: (a: Author) => void;
  // git 설정을 바꿈: 저장소별 작성자를 다시 읽어야 함. old 를 now 로 고쳤거나(now 가 null 이면 삭제) 전역만 바꿨으면 둘 다 없음
  onChange: (old?: Author, now?: Author | null) => void;
};

const iconBtn = 'grid size-6 flex-none place-items-center rounded-btn text-gray hover:bg-surface';

export default function AuthorMenu({ view, repo, repoAuthor, authors, repos, onView, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(loadAuthors);
  // 입력 칸: null = 닫힘, old 가 없으면 새 작성자 추가, 있으면 그 작성자 수정
  const [form, setForm] = useState<{ old?: Author } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [asGlobal, setAsGlobal] = useState(false); // 새 작성자를 전역 설정으로 쓸지
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false); // git 설정을 바꾸는 중: 저장 버튼을 다시 누르지 못하게
  const box = useRef<HTMLDivElement>(null);
  const fail = (e: unknown) => setErr(tx(String(e).trim()));
  const save = (l: Author[]) => { setList(l); saveAuthors(l); };
  const global = authors.global ?? { name: '', email: '' };
  const known = [...authors.byRepo.values()]; // 저장소가 쓰고 있는 작성자 (저장소마다 하나)

  // 열 때 목록을 다시 읽음 (따로 뜬 창이나 저장소 설정에서 바뀌었을 수 있음)
  useEffect(() => { if (open) setList(loadAuthors()); else { setForm(null); setErr(''); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);
  useEsc(() => setOpen(false), open);

  const cur = view ?? global; // 체크가 붙는 줄
  // 버튼에는 실제로 commit 에 쓰이는 작성자를 보임: 전역 설정으로 모든 저장소를 볼 때는 보는 작성자와 다를 수 있음
  const now = repoAuthor ?? cur;
  const who = (a: Author) => (a.name || a.email ? `${a.name} <${a.email}>` : t('(정해지지 않음)'));
  const pick = (a: Author) => { setOpen(false); onView(a); };
  const openForm = (old?: Author) => { setForm({ old }); setName(old?.name ?? ''); setEmail(old?.email ?? ''); setAsGlobal(!global.name || !global.email); /* 전역이 비어 있으면 켜 둠: 끄고 추가하면 목록에만 들어가 commit 은 그대로 막힘 */ setErr(''); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const a = { name: name.trim(), email: email.trim() };
    if (!a.name || !a.email) return setErr(t('이름과 이메일을 모두 입력하세요'));
    if (!/^\S+@\S+$/.test(a.email)) return setErr(t('이메일 형식이 아닙니다 (예: name@example.com)'));
    const old = form?.old;
    setBusy(true);
    try {
      if (old) {
        // 수정: 전역 설정과, 이 작성자를 쓰는 저장소의 git 설정까지 새 값으로 바꿈
        if (!same(old, a)) await invoke('edit_author', { repos, oldName: old.name, oldEmail: old.email, name: a.name, email: a.email });
        save(uniq(list.map((x) => (same(x, old) ? a : x))));
        onChange(old, a);
      } else {
        if (asGlobal) await invoke('set_global_identity', a);
        // 전역을 바꾸면 그전 전역 작성자도 목록에 남겨 다시 고를 수 있게 함
        save(uniq([...list, ...(asGlobal && global.name && global.email ? [global] : []), a]));
        if (asGlobal) onChange(global, a); // 그전 전역 작성자로 보고 있었으면 새 전역 작성자로 옮겨 봄 (그대로 두면 저장소가 모두 가려짐)
      }
      setForm(null);
    } catch (e2) { fail(e2); onChange(); } // 일부 저장소만 바뀐 채 실패했을 수 있음
    setBusy(false);
  };
  // 삭제: 이 작성자를 쓰는 저장소가 있으면 물어본 뒤, 그 저장소들의 저장소 값을 지워 전역 설정을 따르게 함
  const remove = async (a: Author) => {
    const n = known.filter((k) => same(k, a)).length;
    if (n > 0 && !(await askOk(t("'{name}' 작성자를 삭제할까요?\n\n이 작성자를 쓰는 저장소 {n}개는 전역 설정의 작성자를 따르게 됩니다.", { name: a.name, n })))) return;
    try {
      if (n > 0) await invoke('edit_author', { repos, oldName: a.name, oldEmail: a.email, name: '', email: '' });
      save(list.filter((x) => !same(x, a)));
      onChange(a, null);
    } catch (e) { fail(e); onChange(); }
  };
  // 지금 연 저장소의 작성자를 이 줄의 작성자로 정함. 전역 설정 줄이면 저장소 값을 지워 전역 설정을 따르게 함
  const apply = async (a: Author, isGlobal: boolean) => {
    try {
      await invoke('set_repo_identity', { repo, name: isGlobal ? '' : a.name, email: isGlobal ? '' : a.email });
      // 전역 설정이 폴더마다 다른 작성자를 쓰게 되어 있으면(includeIf) 저장소 값을 지우는 것만으로는 바뀌지 않음: 저장소에 적음
      const [now] = isGlobal && a.name ? await invoke<([string, string] | null)[]>('repo_authors', { repos: [repo] }) : [null];
      if (now && !same({ name: now[0], email: now[1] }, a)) await invoke('set_repo_identity', { repo, name: a.name, email: a.email });
      setErr(''); onChange();
    } catch (e) { fail(e); }
  };
  // tag 가 있는 줄 = 전역 설정 줄: 수정만 되고 삭제는 없음 (git 의 전역 설정이라 목록에서 뺄 수 없음)
  const row = (a: Author, tag?: string) => {
    const on = same(a, cur);
    const mine = !!repoAuthor && same(a, repoAuthor); // 지금 연 저장소가 쓰는 작성자
    const applyLabel = mine ? t('열린 저장소의 작성자') : t('열린 저장소의 작성자로 정하기');
    return (
      <div key={tag ?? `${a.name}\n${a.email}`} className={`flex items-center rounded-btn pr-1 ${on ? 'bg-brand-subtle' : 'hover:bg-fill'}`}>
        <button type="button" role="menuitemradio" aria-checked={on} onClick={() => pick(a)} className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-left">
          <Avatar name={a.name || '?'} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className={`truncate text-body font-medium ${on ? 'text-brand' : 'text-ink'}`}>{a.name || t('(정해지지 않음)')}</span>
              {tag && <span className="flex-none rounded-full border border-line px-1.5 text-[10.5px] text-gray">{tag}</span>}
            </span>
            <span className="block truncate text-small text-gray">{a.email}</span>
          </span>
          <span className={`w-3 flex-none text-brand ${on ? '' : 'invisible'}`}>✓</span>
        </button>
        {repo && <button type="button" disabled={mine} aria-pressed={mine} title={applyLabel} aria-label={`${a.name}: ${applyLabel}`} onClick={() => apply(a, !!tag)} className={`grid size-6 flex-none place-items-center rounded-btn ${mine ? 'text-brand' : 'text-gray hover:bg-surface hover:text-ink'}`}><FolderIcon /></button>}
        <button type="button" title={t('작성자 수정')} aria-label={t('{name} 수정', { name: a.name })} onClick={() => openForm(a)} className={`${iconBtn} hover:text-ink`}>✎</button>
        {!tag && <button type="button" title={t('작성자 삭제')} aria-label={t('{name} 삭제', { name: a.name })} onClick={() => remove(a)} className={`${iconBtn} hover:text-danger`}>✕</button>}
      </div>
    );
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        title={t('commit 작성자: {who}', { who: who(now) })}
        aria-label={t('commit 작성자')}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-9 items-center gap-1.5 px-2 text-ink transition-colors hover:bg-fill ${open ? 'bg-fill' : ''}`}
      >
        <Avatar name={now.name || '?'} />
        <span className="hidden max-w-32 truncate text-small sm:inline">{now.name || t('(정해지지 않음)')}</span>
      </button>
      {open && (
        <div role="menu" aria-label={t('commit 작성자')} className="absolute top-full right-0 z-21 flex max-h-[calc(100vh-3rem)] w-72 flex-col overflow-y-auto slim:fixed slim:top-9 slim:right-3 slim:w-[min(18rem,calc(100vw-1.5rem))] gap-0.5 rounded-card border border-line bg-surface p-2 shadow-subtle">
          <div className="px-2 pt-1 text-small text-gray">{t('작성자 전환')}</div>
          <div className="px-2 pb-1.5 text-small text-silver">{t('고른 작성자의 저장소만 보입니다. 전역 설정을 고르면 모두 보입니다. 폴더 버튼으로 열린 저장소의 작성자를 정합니다.')}</div>
          {row(global, t('전역 설정'))}
          {/* 전역 설정과 같은 작성자는 위의 전역 줄 하나로만 보임 */}
          {/* 직접 추가한 작성자 + 저장소가 쓰고 있는 작성자 */}
          {uniq([...list, ...known.filter((k) => k.name && k.email)]).filter((a) => !same(a, global)).map((a) => row(a))}
          {form ? (
            <form ref={inSight} onSubmit={submit} className="mt-1.5 flex flex-col gap-1.5 border-t border-line px-1 pt-2.5">
              <div className="px-0.5 text-small text-gray">{form.old ? t('작성자 수정') : t('작성자 추가')}</div>
              <input autoFocus value={name} spellCheck={false} placeholder={t('이름')} aria-label={t('이름')} onChange={(e) => { setName(e.target.value); setErr(''); }} className={fieldCls} />
              <input value={email} spellCheck={false} placeholder={t('이메일')} aria-label={t('이메일')} onChange={(e) => { setEmail(e.target.value); setErr(''); }} className={fieldCls} />
              {form.old ? (
                <div className="px-0.5 text-small text-gray">{t('이 작성자를 쓰는 저장소의 git 설정도 함께 바뀝니다.')}</div>
              ) : (
                <label className="flex items-start gap-2 px-0.5 text-caption text-ink">
                  <input type="checkbox" checked={asGlobal} onChange={(e) => setAsGlobal(e.target.checked)} className="mt-0.5 accent-(--color-brand)" />
                  <span>{t('전역 설정으로 사용')}<span className="block text-small text-gray">{t('작성자를 따로 정하지 않은 모든 저장소에 적용')}</span></span>
                </label>
              )}
              <div className="flex justify-end gap-1.5">
                <button type="button" onClick={() => { setForm(null); setErr(''); }} className="ga-key flex h-7 items-center rounded-btn border border-line px-2.5 text-caption text-ink transition-colors hover:bg-fill">{t('취소')}</button>
                <button type="submit" disabled={busy} className="ga-key ga-go flex h-7 items-center rounded-btn bg-brand px-2.5 text-caption font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50">{form.old ? t('저장') : t('추가')}</button>
              </div>
            </form>
          ) : (
            <button type="button" onClick={() => openForm()} className="mt-1 flex items-center gap-2.5 rounded-btn border-t border-line px-2 py-2 text-left text-body text-ink hover:bg-fill isle:border-t-0">
              <span className="grid size-5 flex-none place-items-center rounded-full border border-line text-gray">+</span>{t('작성자 추가')}
            </button>
          )}
          {err && <div className="px-2 pt-1 text-small whitespace-pre-wrap text-danger">{err}</div>}
        </div>
      )}
    </div>
  );
}
