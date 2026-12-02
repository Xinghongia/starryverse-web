import { useSearchParams } from 'react-router-dom';
import { Tabs } from '../../../components/ui/Tabs';
import { MangaCategoryPanel } from './MangaCategoryPanel';
import { MangaRankPanel } from './MangaRankPanel';
import styles from './MangaBrowsePanel.module.css';

type MangaView = 'category' | 'rank';

export function MangaBrowsePanel() {
  const [params, setParams] = useSearchParams();
  const view: MangaView = params.get('view') === 'rank' ? 'rank' : 'category';

  const changeView = (next: string) => {
    if (next === view) return;
    const nextParams = new URLSearchParams(params);
    nextParams.set('type', 'manga');
    if (next === 'rank') nextParams.set('view', 'rank');
    else nextParams.delete('view');
    setParams(nextParams);
  };

  return (
    <>
      <Tabs
        items={[
          { id: 'category', label: '分类' },
          { id: 'rank', label: '排行榜' },
        ]}
        activeId={view}
        onChange={changeView}
        groupId="manga-browse-view"
      />

      <div className={styles.body}>
        {view === 'category' ? <MangaCategoryPanel /> : <MangaRankPanel />}
      </div>
    </>
  );
}
