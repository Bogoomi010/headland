// SSH 키 등록 창: 이 PC 의 공개 키를 골라 복사하고, 서버의 키 등록 페이지를 엶. id_ed25519 가 없으면 새로 만들 수 있음.
// GitHub, gitlab.com 은 로그인으로 바로 등록할 수 있음 (브라우저에서 코드 승인, src-tauri/src/keylogin.rs)
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import Dialog, { Choice, fieldCls } from '../ui/Dialog';
import Button from '../ui/Button';
import { keyPage, remoteHost } from '../sshkey';
import { t, tx } from '../i18n';

type Key = { name: string; public: string };
type Login = { device_code: string; user_code: string; uri: string; interval: number };

// host: 등록할 서버 (오류 창에서 열면 그 서버, 설정에서 열면 '' 이라 저장소의 첫 원격에서 찾음)
export default function SshKeyDialog({ host: given, repo, onClose }: { host: string; repo: string; onClose: () => void }) {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [pick, setPick] = useState('');
  const [host, setHost] = useState(given);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; err?: boolean } | null>(null);
  const fail = (e: unknown) => setNote({ text: tx(String(e).trim()), err: true });
  const load = (want?: string) => invoke<Key[]>('ssh_keys').then((k) => { setKeys(k); setPick((p) => want ?? (k.some((x) => x.name === p) ? p : k[0]?.name ?? '')); }, fail);
  useEffect(() => {
    load();
    // ponytail: 원격이 여러 서버면 첫 원격의 서버만 봄. 서버를 고르게 하려면 목록으로 바꾸기
    if (!given && repo) invoke<string>('git', { repo, args: ['remote', '-v'] }).then((s) => setHost(remoteHost(s.split('\n')[0]?.split(/\s+/)[1] ?? '')), () => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번
  const key = keys?.find((k) => k.name === pick);
  const page = keyPage(host);
  // 로그인 등록: svc 는 되는 서버일 때 서비스 이름, login 은 승인을 기다리는 동안의 코드
  const [svc, setSvc] = useState('');
  const [login, setLogin] = useState<Login | null>(null);
  useEffect(() => { invoke<string | null>('key_login_name', { host }).then((n) => setSvc(n ?? ''), () => {}); }, [host]);
  useEffect(() => {
    if (!login || !key) return;
    let stop = false; // 창을 닫거나 다른 키를 고르면 그만 물음
    let wait = login.interval;
    let timer = setTimeout(async function ask() {
      try {
        const r = await invoke<string>('key_login_poll', { host, deviceCode: login.device_code, key: key.public });
        if (stop) return;
        if (r === 'done') { setLogin(null); setNote({ text: t('{name} 에 키를 등록했습니다', { name: svc }) }); return; }
        if (r === 'slow') wait += 5; // 서버가 간격을 늘리라고 함
        timer = setTimeout(ask, wait * 1000);
      } catch (e) { if (!stop) { setLogin(null); fail(e); } }
    }, wait * 1000);
    return () => { stop = true; clearTimeout(timer); };
  }, [login]); // eslint-disable-line react-hooks/exhaustive-deps -- 코드를 받은 때의 키와 서버로 끝까지
  const startLogin = () => { setNote(null); invoke<Login>('key_login_start', { host }).then(setLogin, fail); };
  const copy = () => key && navigator.clipboard?.writeText(key.public).then(() => setNote({ text: t('공개 키를 복사했습니다') }), fail);
  const create = async () => {
    if (pass !== pass2) return setNote({ text: t('passphrase 가 서로 다릅니다'), err: true });
    setBusy(true);
    try {
      await invoke('ssh_keygen', { passphrase: pass });
      setPass(''); setPass2('');
      await load('id_ed25519.pub');
      setNote({ text: t('새 키를 만들었습니다') });
    } catch (e) { fail(e); }
    setBusy(false);
  };
  return (
    <Dialog title={t('SSH 키 등록')} sub={host} width={560} onClose={onClose}>
      <div className="text-caption text-ink">{t('서버에 이 PC 의 공개 키를 등록하면 SSH 로 연결할 수 있습니다. 공개 키를 복사해 서버의 SSH 키 설정에 붙여넣으세요.')}</div>
      {keys === null ? !note && <div className="p-4 text-center text-caption text-gray">{t('불러오는 중…')}</div> : (
        <>
          {keys.length === 0 && <div className="text-caption text-gray">{t('이 PC 에 SSH 키가 없습니다.')}</div>}
          {keys.map((k) => {
            const [type, , comment] = k.public.split(' ');
            return (
              <Choice key={k.name} on={k.name === pick} title={k.name} onPick={() => { setPick(k.name); setNote(null); setLogin(null); }}>
                <div className="truncate text-small text-gray">{type}{comment ? `, ${comment}` : ''}</div>
              </Choice>
            );
          })}
          {key && (
            <>
              <pre className="m-0 max-h-24 flex-none overflow-auto rounded-btn bg-canvas px-3 py-2 font-mono text-small whitespace-pre-wrap break-all text-ink">{key.public}</pre>
              <div className="flex items-center gap-2">
                <Button variant="subtle" onClick={copy}>{t('공개 키 복사')}</Button>
                {page && <Button onClick={() => invoke('open_url', { url: page }).catch(fail)}>{t('등록 페이지 열기')}</Button>}
                {svc && !login && <Button onClick={startLogin}>{t('{name} 로그인으로 등록', { name: svc })}</Button>}
              </div>
              {login && (
                <div ref={(el) => el?.scrollIntoView({ block: 'nearest' })} className="flex flex-col items-start gap-2 rounded-btn bg-canvas px-3 py-2">
                  <div className="text-small text-ink">{t('승인 페이지를 열어 아래 코드를 입력하세요. 승인하면 키가 등록됩니다.')}</div>
                  <div className="font-mono text-title tracking-widest text-ink select-text">{login.user_code}</div>
                  <Button onClick={() => invoke('open_url', { url: login.uri }).catch(fail)}>{t('승인 페이지 열기')}</Button>
                </div>
              )}
            </>
          )}
          {!keys.some((k) => k.name === 'id_ed25519.pub') && (
            <div className="mt-1 flex flex-col gap-2 border-t border-line pt-3">
              <div className="text-small text-gray">{t('새 키 만들기 (id_ed25519)')}</div>
              <input type="password" value={pass} autoComplete="new-password" placeholder={t('passphrase (비워 두면 없음)')} aria-label={t('passphrase (비워 두면 없음)')} onChange={(e) => { setPass(e.target.value); setNote(null); }} className={fieldCls} />
              <input type="password" value={pass2} autoComplete="new-password" placeholder={t('passphrase 다시 입력')} aria-label={t('passphrase 다시 입력')} onChange={(e) => { setPass2(e.target.value); setNote(null); }} className={fieldCls} />
              <div><Button disabled={busy} onClick={create}>{t('새 키 만들기')}</Button></div>
            </div>
          )}
        </>
      )}
      {note && <div className={`text-small whitespace-pre-wrap ${note.err ? 'text-danger' : 'text-success'}`}>{note.text}</div>}
    </Dialog>
  );
}
