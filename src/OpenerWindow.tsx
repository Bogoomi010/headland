// 저장소 열기 창: 메인 창과 따로 뜨는 창이라 메인 창 밖으로도 옮길 수 있음 (주소 ?win=opener 로 뜸)
// 저장소를 보는 중에 "저장소 열기, clone" 을 누르면 열림. 메인 창을 누르면 닫히고(메인이 opener-close 를 보냄), 고른 저장소는 메인 창에 넘김(opener-open)
// 최근 저장소 목록은 두 창이 같은 localStorage 를 씀. 목록에서 빼면 메인 창에 알림(opener-recent)
import { useEffect, useRef, useState } from 'react';
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import StartScreen from './components/StartScreen';
import AskpassDialog from './components/AskpassDialog';
import { loadRecent, rootOrInit, saveRecent, samePath } from './lib/repos';
import { askOk, asking } from './lib/git';
import { inView, loadView, useRepoAuthors } from './lib/authors';
import { ErrText } from './ui/Dialog';
import { t, tx } from './i18n';

export default function OpenerWindow() {
  const [recent, setRecent] = useState(loadRecent);
  const [note, setNote] = useState<{ msg: string; err: boolean } | null>(null);
  // 메인 창과 같이, 지금 보는 작성자의 저장소만 최근 목록에 보임
  const authors = useRepoAuthors(recent);
  const view = loadView(), mine = recent.filter((p) => inView(authors, view, p));
  const hold = useRef(false); // 폴더를 고르는 중이거나 clone 중: 메인 창을 눌러도 닫지 않음
  const close = () => { getCurrentWindow().close().catch(() => {}); };

  useEffect(() => {
    const un = listen('opener-close', () => { if (!hold.current && !asking()) close(); }); // 이 창의 확인 창이 떠 있으면 닫지 않음
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !hold.current) close(); };
    window.addEventListener('keydown', onKey);
    return () => { un.then((f) => f()); window.removeEventListener('keydown', onKey); };
  }, []);

  // 저장소가 맞는지 여기서 먼저 확인: 아니면 이 창에 오류를 보이고 열어 둠. 맞으면 메인 창에 넘기고 닫음
  const onOpen = async (path: string) => {
    setNote(null); // 앞 시도의 오류를 지움
    try {
      const root = await rootOrInit(path.trim().replace(/^"(.*)"$/, '$1')); // 탐색기의 "경로로 복사"는 따옴표를 붙임
      if (!root) return false;
      await emitTo('main', 'opener-open', root);
      close();
      return true;
    } catch (e) {
      setNote({ msg: tx(String(e).trim()), err: true });
      return false;
    }
  };
  const onRemoveRecent = async (path: string) => {
    if (!(await askOk(t('최근 저장소 목록에서 제거할까요?\n\n{path}\n\n폴더, 파일은 지우지 않습니다.', { path })))) return;
    const left = loadRecent().filter((p) => !samePath(p, path));
    saveRecent(left);
    setRecent(left);
    emitTo('main', 'opener-recent').catch(() => {});
  };

  return (
    <div className="flex h-screen flex-col bg-surface text-ink">
      <div data-tauri-drag-region className="flex h-9 flex-none items-center border-b border-line pl-3 select-none">
        <span data-tauri-drag-region className="flex-1 self-stretch font-display text-[12.5px] leading-9 font-semibold">{t('저장소 열기')}</span>
        <button type="button" title={t('닫기 (Esc)')} aria-label={t('닫기 (Esc)')} onClick={() => { if (!hold.current) close(); }} className="grid h-9 w-11.5 flex-none place-items-center text-ink transition-colors hover:bg-fill">✕</button>
      </div>
      <StartScreen win clone={location.search.includes('clone=1')} recent={mine} hidden={mine.length < recent.length} report={(msg, err) => setNote({ msg: tx(msg), err: !!err })} onOpen={onOpen} onRemoveRecent={onRemoveRecent} onHold={(v) => { hold.current = v; }} />
      {/* clone 중의 인증 질문(처음 보는 서버, passphrase): 메인 창에도 뜨지만 이 창에 가려지므로 여기에도 띄움 */}
      <AskpassDialog />
      {note?.msg && <div role="status" className="flex-none border-t border-line px-4 py-2 text-small break-words text-gray">{note.err ? <ErrText text={note.msg} /> : note.msg}</div>}
    </div>
  );
}
