import { useSearchParams } from 'react-router-dom';
import { Tabs } from '../../components/ui/Tabs';
import {
  parsePageParam,
  parsePageSize,
} from '../search/pagination';
import { normalizeNovelSort, type NovelSort } from '../novel/sort';
import { NovelCategoryPanel } from '../novel/components/NovelCategoryPanel';
import { AudioRankPanel } from './AudioRankPanel';
import styles from './AudioBrowsePanel.module.css';

const AUDIO_PAGE_SIZES = [10, 20, 30] as const;

export function AudioBrowsePanel() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'rank' ? 'rank' : 'category';
  const tag = params.get('tag') ?? '';
  const page = parsePageParam(params.get('npage'), 1);
  const size = parsePageSize(params.get('nsize'), AUDIO_PAGE_SIZES, 20);
  const sort = normalizeNovelSort(params.get('nsort'));
  const rankType = params.get('rtype') === '0' ? 0 : 1;
  const rankPage = parsePageParam(params.get('rpage'), 1);

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.set('type', 'audio');
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };

  const changeTag = (nextTag: string, options?: { replace?: boolean }) => {
    const next = new URLSearchParams(params);
    next.set('type', 'audio');
    if (nextTag) next.set('tag', nextTag);
    else next.delete('tag');
    next.set('npage', '1');
    setParams(next, { replace: options?.replace });
  };

  return (
    <>
      <Tabs
        items={[
          { id: 'category', label: '分类' },
          { id: 'rank', label: '排行榜' },
        ]}
        activeId={view}
        onChange={(next) => update({ view: next === 'category' ? null : next })}
        groupId="audio-browse-view"
      />

      <div className={styles.body}>
        {view === 'category' ? (
          <NovelCategoryPanel
            tag={tag}
            page={page}
            size={size}
            sort={sort}
            tabType={2}
            audio
            onTagChange={changeTag}
            onPageChange={(next) => update({ npage: String(next) })}
            onPageSizeChange={(next) =>
              update({ nsize: String(next), npage: '1' })
            }
            onSortChange={(next: NovelSort) => update({ nsort: next })}
          />
        ) : (
          <AudioRankPanel
            type={rankType}
            page={rankPage}
            onTypeChange={(next) =>
              update({ rtype: next === 1 ? null : String(next), rpage: '1' })
            }
            onPageChange={(next) => update({ rpage: String(next) })}
          />
        )}
      </div>
    </>
  );
}
