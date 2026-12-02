import { useSearchParams } from 'react-router-dom';
import { Tabs } from '../../../components/ui/Tabs';
import styles from './NovelBrowsePanel.module.css';
import {
  parsePageParam,
  parsePageSize,
} from '../../search/pagination';
import {
  normalizeNovelSort,
  type NovelSort,
} from '../../novel/sort';
import { NovelCategoryPanel } from '../../novel/components/NovelCategoryPanel';
import { NovelRankPanel } from '../../novel/components/NovelRankPanel';

const NOVEL_PAGE_SIZES = [10, 20, 30] as const;

type NovelView = 'category' | 'rank';

function parseIntParam(value: string | null, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function NovelBrowsePanel() {
  const [params, setParams] = useSearchParams();
  const view: NovelView = params.get('view') === 'rank' ? 'rank' : 'category';
  const tag = params.get('tag') ?? '';
  const page = parsePageParam(params.get('npage'), 1);
  const size = parsePageSize(params.get('nsize'), NOVEL_PAGE_SIZES, 20);
  // 小说频道默认「评分高」；听书频道仍走 normalizeNovelSort 的默认值。
  const sortParam = params.get('nsort');
  const sort = sortParam === null ? 'score' : normalizeNovelSort(sortParam);
  const algo = parseIntParam(params.get('algo'), 101);
  const category = parseIntParam(params.get('rcat'), 0);

  const update = (
    changes: Record<string, string | null>,
    options?: { replace?: boolean },
  ) => {
    const next = new URLSearchParams(params);
    next.set('type', 'novel');
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: options?.replace });
  };

  const changeTag = (nextTag: string, options?: { replace?: boolean }) => {
    update({ tag: nextTag, npage: '1' }, options);
  };

  const changeView = (next: string) => {
    if (next === view) return;
    update({ view: next });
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
        groupId="novel-browse-view"
      />

      <div className={styles.body}>
        {view === 'category' && (
          <NovelCategoryPanel
            tag={tag}
            page={page}
            size={size}
            sort={sort}
            defaultTag="玄幻"
            onTagChange={changeTag}
            onPageChange={(next) => update({ npage: String(next) })}
            onPageSizeChange={(next) =>
              update({ nsize: String(next), npage: '1' })
            }
            onSortChange={(next: NovelSort) => update({ nsort: next })}
          />
        )}

        {view === 'rank' && (
          <NovelRankPanel
            algo={algo}
            category={category}
            onSelect={(next) => {
              update({
                ...(next.algo !== undefined ? { algo: String(next.algo) } : {}),
                ...(next.category !== undefined
                  ? { rcat: String(next.category) }
                  : {}),
              });
            }}
          />
        )}
      </div>
    </>
  );
}
