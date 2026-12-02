import { useSearchParams } from 'react-router-dom';
import { Tabs } from '../../components/ui/Tabs';
import { GalgameArchivePanel } from './GalgameArchivePanel';
import { GalgameRankPanel } from './GalgameRankPanel';
import styles from './galgame.module.css';

export function GalgameBrowsePanel() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'rank' ? 'rank' : 'archive';

  const changeView = (next: string) => {
    if (next === view) return;
    const nextParams = new URLSearchParams(params);
    nextParams.set('type', 'galgame');
    if (next === 'rank') nextParams.set('view', 'rank');
    else nextParams.delete('view');
    setParams(nextParams);
  };

  return (
    <>
      <Tabs
        items={[
          { id: 'archive', label: '资料库' },
          { id: 'rank', label: '排行榜' },
        ]}
        activeId={view}
        onChange={changeView}
        groupId="galgame-browse-view"
      />
      <div className={styles.browseBody}>
        {view === 'archive' ? (
          <GalgameArchivePanel mode="resource" />
        ) : (
          <GalgameRankPanel />
        )}
      </div>
    </>
  );
}
