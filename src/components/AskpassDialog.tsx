// ssh, git 이 묻는 것(키 passphrase, 처음 보는 서버 확인, 사용자 이름, 비밀번호)을 받는 입력 창.
// Rust askpass.rs 가 'askpass' 로 질문을 보내고, 답(취소면 null)을 askpass_reply 로 돌려받음. 여러 개면 하나씩 차례로
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import Dialog, { fieldCls } from '../ui/Dialog';
import { t } from '../i18n';

type Q = { id: number; prompt: string };

export default function AskpassDialog() {
  const [qs, setQs] = useState<Q[]>([]);
  useEffect(() => {
    const un = listen<Q>('askpass', (e) => setQs((q) => [...q, e.payload]));
    // 메인 창과 저장소 열기 창이 함께 띄움(clone 은 저장소 열기 창에서 함): 한쪽에서 답하면 다른 쪽 것은 닫음
    const un2 = listen<number>('askpass-done', (e) => setQs((q) => q.filter((x) => x.id !== e.payload)));
    return () => { for (const u of [un, un2]) u.then((f) => f()).catch(() => { /* 브라우저 미리보기 */ }); };
  }, []);
  const q = qs[0];
  if (!q) return null;
  const done = (answer: string | null) => {
    invoke('askpass_reply', { id: q.id, answer }).catch(() => {});
    emit('askpass-done', q.id).catch(() => {});
    setQs((x) => x.slice(1));
  };
  return <Ask key={q.id} prompt={q.prompt} onDone={done} />;
}

function Ask({ prompt, onDone }: { prompt: string; onDone: (answer: string | null) => void }) {
  const [v, setV] = useState('');
  const confirm = /\(yes\/no/i.test(prompt); // 처음 보는 서버: 지문 확인 뒤 yes
  const title = confirm ? t('처음 연결하는 서버') : /passphrase/i.test(prompt) ? t('SSH 키 passphrase') : t('인증 정보 입력');
  return (
    <Dialog title={title} width={520} onClose={() => onDone(null)} onSubmit={() => onDone(confirm ? 'yes' : v)} submitLabel={confirm ? t('연결') : t('확인')}>
      <pre className="m-0 max-h-48 overflow-auto rounded-btn bg-canvas px-3 py-2 font-mono text-small whitespace-pre-wrap break-all text-ink">{prompt}</pre>
      {confirm ? (
        <div className="text-small text-gray">{t('서버 지문이 맞는지 확인한 뒤 연결하세요. 연결하면 이 서버를 기억합니다.')}</div>
      ) : (
        <input
          autoFocus
          type={!/^Username for /.test(prompt) && /passphrase|password|PIN/i.test(prompt) ? 'password' : 'text'} // 사용자 이름 질문에도 서버 주소가 들어 있어 그 안의 글자에 맞을 수 있음
          value={v}
          spellCheck={false}
          autoComplete="off"
          aria-label={title}
          onChange={(e) => setV(e.target.value)}
          className={fieldCls}
        />
      )}
    </Dialog>
  );
}
