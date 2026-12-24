// ref 알약(라벨이라 완전 둥글게 허용): 로컬=채움, 원격=외곽선+구름, 태그=청록+태그 아이콘. 현재 브랜치에는 "현재" 표시
// --pill-base: 배경 그림 위에서만 theme.css 가 넣는 바탕색. 반투명 바탕이 그림 색에 묻히지 않게 그 위에 색을 얹음
import type { CSSProperties } from 'react';
import { CloudIcon, TagIcon } from './icons';
import { t } from '../i18n';

type Props = { name: string; colorOf: (n: string) => string; remotes: Set<string>; current?: boolean };

// 자리가 모자라면 줄어들며 이름을 말줄임 (아이콘과 '현재' 표시는 그대로). 여러 개면 긴 것이 더 많이 줄어듦. 현재 branch 의 짧은 이름(main 등)은 줄지 않음
const BASE = 'inline-flex max-w-55 min-w-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-small leading-[18px]';

export default function RefPill({ name, colorOf, remotes, current = false }: Props) {
  if (name.startsWith('tag: ')) {
    return (
      <span className={`${BASE} bg-tag-subtle text-tag`} title={name}>
        <TagIcon size={11} />
        <span className="min-w-[2ch] truncate">{name.slice(5)}</span>
      </span>
    );
  }
  const remote = remotes.has(name);
  const style = { '--c': colorOf(name) } as CSSProperties;
  return (
    <span
      style={style}
      title={name + (remote ? ` (${t('원격')})` : '')}
      className={`${BASE} ga-ink ${current && name.length < 12 ? 'flex-none' : ''} ${remote ? 'bg-[var(--pill-base,transparent)] ring-1 ring-[color-mix(in_srgb,var(--c)_55%,transparent)]' : 'bg-[color-mix(in_srgb,var(--c)_16%,var(--pill-base,transparent))]'}`}
    >
      {remote && <CloudIcon size={11} />}
      <span className="min-w-[2ch] truncate">{name}</span>
      {current && <span className="flex-none rounded-badge bg-(--ci) px-1.5 text-[10px] leading-3.5 font-bold text-surface">{t('현재')}</span>}
    </span>
  );
}
