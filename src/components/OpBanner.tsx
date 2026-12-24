// 멈춰 있는 작업(merge, rebase, cherry-pick, revert, 터미널에서 한 am) 띠: 히스토리 위에 놓여 계속, 건너뛰기, 취소를 앱 안에서 함
// 변경 창 안에도 같은 띠가 놓임(onChanges 없이): 시트가 히스토리 위의 띠를 가리므로 해결한 자리에서 바로 이어 감
// 충돌이 남아 있으면 빨강 바탕에 계속이 잠기고, 모두 풀리면 초록 바탕으로 바뀜
import Button from '../ui/Button';
import { t } from '../i18n';

export type Op = '' | 'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'am';
export type OpHow = 'continue' | 'skip' | 'abort';

type Props = { op: Exclude<Op, ''>; squash?: boolean; held?: boolean; conflicts: number; busy: boolean; onChanges?: () => void; onRun: (how: OpHow) => void };

// squash: merge --squash 의 충돌. 이을 것이 없어 취소만 있음 / held: 잠시 넣어 둔 변경(autostash)이 있음. 그동안 변경 목록에 보이지 않아 잃은 줄 알기 쉬움
export default function OpBanner({ op, squash, held, conflicts, busy, onChanges, onRun }: Props) {
  return (
    <div role="status" data-op={op} className={`flex flex-none flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-4 py-2 text-caption text-ink ga-plate isle:relative isle:z-4 isle:mb-3 ${conflicts ? 'bg-danger-subtle' : 'bg-success-subtle'}`}>
      <span className="min-w-0 flex-[1_1_14rem]">
        <b className="mr-2 whitespace-nowrap">{t('{op} 진행 중', { op: squash ? 'merge --squash' : op })}</b>
        <span className="text-gray">{conflicts ? t('충돌 파일 {n}개를 해결한 뒤 stage하세요. 파일 우클릭 메뉴에 충돌 해결이 있습니다.', { n: conflicts }) : t('충돌이 남아 있지 않습니다. 계속을 누르면 이어서 진행합니다.')}{held && ` ${t('잠시 넣어 둔 변경은 끝나거나 취소하면 돌아옵니다.')}`}</span>
      </span>
      <span className="flex flex-none flex-wrap items-center gap-1.5">
        {onChanges && <Button size="xs" variant="white" onClick={onChanges}>{t('변경 보기')}</Button>}
        {!squash && <Button size="xs" variant="primary" disabled={busy || conflicts > 0} title={`git ${op} --continue`} onClick={() => onRun('continue')}>{t('계속')}</Button>}
        {/* merge 에는 건너뛸 commit 이 없음 */}
        {op !== 'merge' && <Button size="xs" variant="white" disabled={busy} title={`git ${op} --skip`} onClick={() => onRun('skip')}>{t('건너뛰기')}</Button>}
        <Button size="xs" variant="danger" disabled={busy} title={squash ? 'git reset --merge' : `git ${op} --abort`} onClick={() => onRun('abort')}>{t('취소')}</Button>
      </span>
    </div>
  );
}
