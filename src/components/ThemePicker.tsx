// worktree 테마 고르기 (worktree 화면 TreeMap): worktree 마다 지금 테마를 보이고, 누르면 21개 그림에서 고름. 이름판의 색 단추나 섬 우클릭으로 엶
import { treeName } from '../lib/changes';
import { artOf, THEME_KEYS, type Theme } from '../themes';
import { ChevronIcon } from '../ui/icons';
import { t } from '../i18n';
import { url } from './IslandPlanet';

export const themeName: Record<Theme, () => string> = {
  stoneage: () => t('선사 시대'), egypt: () => t('고대 이집트'), greek: () => t('그리스 로마'), maya: () => t('마야 밀림'), viking: () => t('북유럽 바이킹'), arabia: () => t('아라비안 나이트'), medieval: () => t('중세 성'),
  joseon: () => t('조선 한양'), bonsai: () => t('분재 정원'), pirate: () => t('해적 섬'), west: () => t('서부 개척'), steam: () => t('증기 산업'), modern: () => t('현대 도시'), neon: () => t('네온 시티'),
  space: () => t('우주 기지'), icy: () => t('얼음 왕국'), ocean: () => t('바닷속 도시'), mushroom: () => t('버섯 숲'), candy: () => t('과자 나라'), spooky: () => t('유령 마을'), funfair: () => t('놀이공원'),
};
const Pic = ({ k, className }: { k: Theme; className: string }) => <img src={url(artOf(k, '5'))} alt="" draggable={false} className={`object-contain ${className}`} />;

const reveal = (el: HTMLElement | null) => { el?.scrollIntoView({ block: 'nearest' }); el?.previousElementSibling?.scrollIntoView({ block: 'nearest' }); }; // 지도에서 열면 그 worktree 의 이름과 그림들이 보이게

export default function ThemePicker({ themes, open, setOpen, onPick }: { themes: Map<string, Theme>; open: string | null; setOpen: (path: string | null) => void; onPick: (path: string, k: Theme) => void }) {
  const name = (p: string) => treeName(p, [...themes.keys()]);
  return [...themes].map(([path, now]) => (
    <div key={path}>
      <button type="button" aria-expanded={open === path} onClick={() => setOpen(open === path ? null : path)} title={path} className="flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-fill">
        <Pic k={now} className="size-8 flex-none" />
        <span className="min-w-0 flex-1"><span className="block truncate text-caption text-ink">{name(path)}</span><span className="block truncate text-micro text-gray">{themeName[now]()}</span></span>
        <ChevronIcon size={10} className={`flex-none text-gray transition-transform ${open === path ? 'rotate-90' : ''}`} />
      </button>
      {open === path && (
        <div ref={reveal} role="listbox" aria-label={t('{name} 테마', { name: name(path) })} className="grid grid-cols-3 gap-1 px-2 pt-1 pb-2">
          {THEME_KEYS.map((k) => {
            const by = [...themes].find(([p, x]) => x === k && p !== path)?.[0];
            return (
              <button key={k} type="button" role="option" aria-selected={k === now} onClick={() => onPick(path, k)} title={by ? t('{name} 에서 쓰는 중', { name: name(by) }) : undefined}
                className={`flex min-w-0 flex-col items-center gap-0.5 rounded-btn border px-0.5 py-1 ${k === now ? 'border-brand bg-brand-subtle' : 'border-transparent hover:bg-fill'}`}>
                <Pic k={k} className="h-11 w-full" />
                <span className={`w-full text-center text-micro leading-3 ${k === now ? 'font-semibold text-brand-dark' : 'text-ink'}`}>{themeName[k]()}</span>
                {by && <span className="w-full truncate text-center text-micro leading-3 text-silver">{name(by)}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  ));
}
