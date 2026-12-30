// 마지막 commit 수정(amend) 체크 (두 화면의 변경 창 공통)
import { t } from '../i18n';

// why: 지금 할 수 없는 까닭 ('' = 할 수 있음)
export default function AmendCheck({ on, why, onChange }: { on: boolean; why: string; onChange: (on: boolean) => void }) {
  return (
    <label
      title={why || t('새 commit을 만들지 않고 마지막 commit에 stage한 변경과 메시지를 덮어씁니다 (git commit --amend)')}
      className={`flex items-center gap-1.5 text-small whitespace-nowrap ${!why ? 'cursor-pointer text-gray' : 'text-silver'}`}
    >
      <input type="checkbox" disabled={!!why} checked={on} onChange={(e) => onChange(e.target.checked)} className="accent-(--color-brand)" />
      {t('마지막 commit 수정 (amend)')}
    </label>
  );
}
