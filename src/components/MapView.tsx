// 지도 보기: 폴더 지도(바뀐 양)와 branch 섬 지도 중 하나를 고름. 고른 종류는 ga.map.mode 에 두어 다시 열어도, 다시 켜도 그대로
import { useState, type MouseEvent, type PointerEvent } from 'react';
import { lsGet, lsSet, type Git } from '../lib/git';
import Segmented from '../ui/Segmented';
import IslandMap, { type MapRef } from './IslandMap';
import TerritoryView from './TerritoryView';
import { t } from '../i18n';

type Props = {
  repo: string;
  head: string | null;
  stamp: string;
  git: Git;
  branch: string;
  colorOf: (name: string) => string;
  onMenu: (e: MouseEvent, ref?: MapRef) => void;
  onDrop: (e: PointerEvent, ref: MapRef) => void;
  onMerge: (name: string) => void;
  busy: 'fetch' | 'pull' | 'push' | null;
};

export default function MapView({ repo, head, stamp, git, branch, colorOf, onMenu, onDrop, onMerge, busy }: Props) {
  const [mode, setModeState] = useState<'folder' | 'branch'>(() => (lsGet('ga.map.mode') === 'branch' ? 'branch' : 'folder'));
  const setMode = (m: 'folder' | 'branch') => { setModeState(m); lsSet('ga.map.mode', m); };
  const modes = <Segmented small label={t('지도 종류')} value={mode} onChange={setMode} items={[{ key: 'folder', label: t('폴더') }, { key: 'branch', label: 'branch' }]} />;
  return mode === 'folder'
    ? <TerritoryView repo={repo} head={head} git={git} onMenu={onMenu} modes={modes} />
    : <IslandMap key={repo} repo={repo} stamp={stamp} git={git} branch={branch} head={head} colorOf={colorOf} onMenu={onMenu} onDrop={onDrop} onMerge={onMerge} busy={busy} modes={modes} />;
}
