// 시작 화면: 폴더 열기 / 클론 / 최근 저장소 / 경로 직접 입력
// 열어 둔 저장소가 없으면 메인 창의 화면 전체로, 저장소를 보는 중이면 따로 뜨는 창(OpenerWindow) 안에 그려짐(win)
import { useRef, useState, type KeyboardEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { nameFromUrl, parentDir, repoName } from '../lib/repos';
import { cancelNet, type Report } from '../lib/git';
import Button from '../ui/Button';
import { t, tx } from '../i18n';

const inputCls = 'mt-1 w-full rounded-btn border border-line bg-surface px-2.5 py-2 text-body text-ink outline-none transition-colors focus:border-brand';

type Props = {
  recent: string[];
  hidden?: boolean; // 보는 작성자 때문에 숨은 최근 저장소가 있음
  report: Report;
  onOpen: (path: string) => Promise<boolean>;
  onRemoveRecent: (path: string) => void;
  clone?: boolean; // clone 입력 칸을 펼친 채로 ("+ clone" 으로 열었을 때)
  win?: boolean; // 따로 뜨는 창 안: 카드 테두리와 제목 없이 창을 채움
  onHold?: (v: boolean) => void; // 폴더를 고르는 중이거나 clone 중 (그동안 창을 닫지 않게)
};

export default function StartScreen({ recent, hidden, report, onOpen, onRemoveRecent, clone: withClone = false, win, onHold }: Props) {
  const [cloneOpen, setCloneOpen] = useState(withClone);
  const [url, setUrl] = useState('');
  const [parent, setParent] = useState(() => (recent[0] ? parentDir(recent[0]) : ''));
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef<{ stop: boolean } | null>(null); // 도는 clone (취소의 되풀이가 다음 clone 을 끝내지 않게 하나마다 새로)
  const [manual, setManual] = useState('');

  const dest = parent && name.trim() ? `${parent.replace(/[\\/]+$/, '')}\\${name.trim()}` : '';

  // 폴더 선택 창 → 고른 경로를 use 에 넘김 (취소하면 아무 일 없음)
  const pickFolder = async (title: string, use: (path: string) => unknown) => {
    onHold?.(true);
    try {
      const p = await open({ directory: true, multiple: false, title });
      if (typeof p === 'string') await use(p);
    } catch (e) { report(String(e), true); }
    finally { onHold?.(false); }
  };
  const openFolder = () => pickFolder(t('저장소 폴더 선택'), onOpen);
  const browse = () => pickFolder(t('저장 위치 선택'), setParent);
  const onEnter = (e: KeyboardEvent) => { if (e.key === 'Enter') clone(); };
  // 명령을 통째로 붙여 넣은 것(git clone <주소>)은 뒤의 주소만 씀
  const address = (v: string) => v.trim().replace(/^git +clone +/i, '');
  const onUrl = (v: string) => {
    report(''); // 고치기 시작하면 앞의 오류는 지움
    setUrl(v);
    if (!nameEdited) setName(nameFromUrl(address(v)));
  };
  const clone = async () => {
    if (!url.trim() || !dest) return;
    setBusy(true);
    onHold?.(true);
    report(t('clone 중… 저장소 크기에 따라 시간이 걸립니다'));
    try {
      running.current = { stop: false };
      const path = await invoke<string>('git_clone', { url: address(url), dest }).finally(() => { running.current = null; });
      if (await onOpen(path)) { report(t('clone 완료')); setUrl(''); setName(''); setNameEdited(false); setCloneOpen(false); }
    } catch (e) {
      // 머리말을 붙임: git 의 첫 줄(Cloning into 'C:\…')이 그대로 가면 오류 창이 드라이브 글자의 ':' 에서 제목을 자름
      const err = tx(String(e).trim()); // Rust 쪽 문장은 여기서 현재 언어로 (머리말을 붙인 뒤에는 키와 맞지 않음)
      if (String(e).trim() === '취소했습니다') report(err); // i18n-ok: 취소는 오류가 아님
      else report(t('{what} 실패: {err}', { what: 'clone', err }), true);
    } finally {
      setBusy(false);
      onHold?.(false);
    }
  };

  return (
    <div className={win ? 'min-h-0 flex-1 overflow-y-auto' : 'flex min-h-0 items-start justify-center overflow-y-auto bg-canvas px-4 py-10 isle:bg-transparent'}>
      <div className={win ? 'p-5' : 'w-full max-w-140 rounded-card border border-line bg-surface p-6 shadow-subtle'}>
        {!win && <h2 className="m-0 font-display text-title">{t('저장소 열기')}</h2>}
        <div className={`flex gap-2 ${win ? '' : 'mt-4'}`}>
          <Button variant="primary" size="md" onClick={openFolder} disabled={busy}>{t('폴더 열기')}</Button>
          {/* 누르면 아래에 clone 입력 칸이 펼쳐지는 토글: 펼쳐져 있으면 채운 모양 */}
          <Button variant="outline" size="md" aria-pressed={cloneOpen} className={cloneOpen ? '!bg-brand-subtle' : ''} onClick={() => setCloneOpen((v) => !v)} disabled={busy}>{t('clone')}</Button>
        </div>

        {cloneOpen && (
          <div className="mt-4 rounded-card border border-line p-4">
            <label className="block text-small text-gray">
              {t('저장소 주소')}
              <input value={url} spellCheck={false} disabled={busy} placeholder={t('https://… 또는 git@…:…')} onChange={(e) => onUrl(e.target.value)} onKeyDown={onEnter} autoFocus className={inputCls} />
            </label>
            <div className="mt-2.5 text-small text-gray">
              {t('저장 위치')}
              <div className="mt-1 flex items-center gap-2">
                <span title={parent} className="min-w-0 flex-1 truncate rounded-btn bg-canvas px-2.5 py-2 font-mono text-small text-ink">{parent || t('(선택 안 됨)')}</span>
                <Button onClick={browse} disabled={busy}>{t('찾아보기')}</Button>
              </div>
            </div>
            <label className="mt-2.5 block text-small text-gray">
              {t('폴더 이름')}
              <input value={name} spellCheck={false} disabled={busy} onChange={(e) => { setName(e.target.value); setNameEdited(true); report(''); }} onKeyDown={onEnter} className={inputCls} />
            </label>
            <code className="my-3 block rounded-chip bg-canvas px-2.5 py-2 font-mono text-small break-all text-gray">{dest ? `→ ${dest}` : t('→ (주소, 저장 위치, 폴더 이름 입력 필요)')}</code>
            <Button variant="primary" disabled={busy || !url.trim() || !dest} onClick={clone}>{busy ? t('clone 중…') : t('clone')}</Button>
            {busy && <Button className="ml-2" onClick={() => { const r = running.current; if (!r || r.stop) return; r.stop = true; cancelNet(true, () => running.current === r); }}>{t('취소')}</Button>}
            {busy && <div className="mt-2 text-small text-gray">{t('clone 중… 저장소 크기에 따라 시간이 걸립니다')}</div>}
          </div>
        )}

        <h3 className="mt-6 mb-1 font-display text-body font-bold">{t('최근 저장소')}</h3>
        {recent.length === 0 ? (
          <div className="text-small text-gray">{hidden ? t('지금 고른 작성자의 저장소가 없습니다. 작성자에서 전역 설정을 고르면 모두 보입니다.') : t('최근 연 저장소가 없습니다')}</div>
        ) : (
          <ul className="m-0 list-none p-0">
            {recent.map((p) => (
              <li key={p} className="group flex items-center rounded-chip hover:bg-fill">
                <button type="button" title={p} onClick={() => onOpen(p)} disabled={busy} className="flex min-w-0 flex-1 items-baseline px-2 py-1.5 text-left">
                  <b className="max-w-1/2 flex-none truncate text-body">{repoName(p)}</b>
                  {/* 넘치면 앞을 줄임(dir=rtl): 이름이 같은 저장소는 경로의 끝쪽에서 갈림 */}
                  <span dir="rtl" className="ml-2 min-w-0 truncate font-mono text-small text-gray"><bdi dir="ltr">{p}</bdi></span>
                </button>
                <button
                  type="button"
                  aria-label={t('{name} 최근 목록에서 제거', { name: repoName(p) })}
                  title={t('목록에서 제거')}
                  onClick={() => onRemoveRecent(p)}
                  className="mr-1 flex size-5 flex-none items-center justify-center rounded-chip text-silver hover:text-ink"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}

        <label className="mt-5 block text-small text-gray">
          {t('경로 직접 입력')}
          <input
            value={manual}
            spellCheck={false}
            disabled={busy}
            placeholder={'D:\\Repos\\' + t('프로젝트')}
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={async (e) => { if (e.key === 'Enter' && manual.trim() && (await onOpen(manual))) setManual(''); }}
            className={`${inputCls} font-mono text-small`}
          />
        </label>
      </div>
    </div>
  );
}
