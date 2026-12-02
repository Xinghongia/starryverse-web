import { RotateCcw, SlidersHorizontal, Tag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import { Pagination } from '../../../components/ui/Pagination';
import { Skeleton } from '../../../components/ui/Skeleton';
import { getMangaCategories, getMangaCategoryList } from '../../manga/api';
import { MangaGrid } from '../../manga/MangaGrid';
import type {
  MangaCategory,
  MangaListPage,
  MangaTagGroup,
} from '../../manga/types';
import styles from './MangaCategoryPanel.module.css';

const PAGE_SIZE = 30;
const ORDERS = [
  ['', '最新'],
  ['tf', '最多爱心'],
] as const;
const TAG_LIMIT = 18;

function BrowseSkeleton() {
  return (
    <div className={styles.skeletonGrid} aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index}>
          <Skeleton className={styles.skeletonCover} />
          <Skeleton style={{ width: '76%', height: 12, marginTop: 8 }} />
        </div>
      ))}
    </div>
  );
}

function FilterSkeleton() {
  return (
    <div className={styles.categorySkeleton} aria-hidden="true">
      {Array.from({ length: 10 }, (_, index) => (
        <Skeleton key={index} className={styles.chipSkeleton} />
      ))}
    </div>
  );
}

export function MangaCategoryPanel() {
  const [params, setParams] = useSearchParams();
  const category = params.get('mc') ?? '';
  const order = params.get('mo') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('mpage') ?? '1', 10) || 1);

  const [categories, setCategories] = useState<MangaCategory[]>([]);
  const [tagGroups, setTagGroups] = useState<MangaTagGroup[]>([]);
  const [metaStatus, setMetaStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [metaError, setMetaError] = useState('');
  const [list, setList] = useState<MangaListPage | null>(null);
  const [listStatus, setListStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [listError, setListError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [tagsExpanded, setTagsExpanded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setMetaStatus('loading');
    void getMangaCategories(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setCategories(result.categories);
        setTagGroups(result.tagGroups);
        setMetaStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setMetaError(reason instanceof Error ? reason.message : '漫画分类加载失败');
        setMetaStatus('error');
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setListStatus('loading');
    setListError('');
    void getMangaCategoryList(category, order, page, controller.signal, PAGE_SIZE)
      .then((result) => {
        if (controller.signal.aborted) return;
        setList(result);
        setListStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setListError(reason instanceof Error ? reason.message : '漫画列表加载失败');
        setListStatus('error');
      });
    return () => controller.abort();
  }, [category, order, page, reloadKey]);

  const update = (next: {
    mc?: string;
    mo?: string;
    mpage?: number;
  }) => {
    const nextParams = new URLSearchParams(params);
    if (next.mc !== undefined) {
      if (next.mc) nextParams.set('mc', next.mc);
      else nextParams.delete('mc');
      nextParams.delete('mpage');
    }
    if (next.mo !== undefined) {
      if (next.mo) nextParams.set('mo', next.mo);
      else nextParams.delete('mo');
      nextParams.delete('mpage');
    }
    if (next.mpage !== undefined) {
      if (next.mpage > 1) nextParams.set('mpage', String(next.mpage));
      else nextParams.delete('mpage');
    }
    setParams(nextParams);
  };

  const activeCategory = categories.find(
    (item) =>
      (item.slug && item.slug === category) ||
      (item.children ?? []).some(
        (child) => `${item.slug}_${child.slug}` === category,
      ),
  );
  const heading = activeCategory?.name || '全部漫画';
  const activeCount = (category ? 1 : 0) + (order ? 1 : 0);
  const reset = () => {
    update({ mc: '', mo: '' });
  };

  const tags = tagGroups.flatMap((group) =>
    group.tags.map((tag) => ({ group: group.title, tag })),
  );
  const visibleTags = tagsExpanded ? tags : tags.slice(0, TAG_LIMIT);

  return (
    <div className={styles.page}>
      <section className={styles.panel} aria-label="漫画筛选与排序">
        <header className={styles.head}>
          <div>
            <span className={styles.eyebrow}>FILTER</span>
            <h2 className={styles.title}>筛选</h2>
          </div>
          <div className={styles.headActions}>
            {activeCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw size={14} />}
                onClick={reset}
              >
                重置 {activeCount}
              </Button>
            )}
            <button
              type="button"
              className={styles.toggle}
              aria-expanded={filterOpen}
              onClick={() => setFilterOpen((value) => !value)}
            >
              <SlidersHorizontal size={15} />
              筛选
              {activeCount > 0 && <span className={styles.badge}>{activeCount}</span>}
            </button>
          </div>
        </header>

        <div className={styles.body} data-open={filterOpen}>
          <div className={styles.row}>
            <span className={styles.label}>排序</span>
            <div className={styles.options}>
              {ORDERS.map(([value, label]) => (
                <Chip
                  key={value || 'latest'}
                  active={order === value}
                  onClick={() => update({ mo: value })}
                >
                  {label}
                </Chip>
              ))}
            </div>
          </div>

          <div className={styles.row}>
            <span className={styles.label}>分类</span>
            <div className={styles.options}>
              {metaStatus === 'loading' ? (
                <FilterSkeleton />
              ) : metaStatus === 'error' ? (
                <span className={styles.note}>{metaError}</span>
              ) : (
                <>
                  <Chip active={!category} onClick={() => update({ mc: '' })}>
                    全部
                  </Chip>
                  {categories
                    .filter((item) => Boolean(item.slug))
                    .map((item) => {
                      const value = item.slug;
                      const active =
                        value === category ||
                        (item.children ?? []).some(
                          (child) => `${item.slug}_${child.slug}` === category,
                        );
                      return (
                        <Chip
                          key={item.id || item.name}
                          active={active}
                          onClick={() => update({ mc: value })}
                        >
                          {item.name}
                          {item.total > 0 && (
                            <span className={styles.count}>
                              {item.total.toLocaleString('zh-CN')}
                            </span>
                          )}
                        </Chip>
                      );
                    })}
                </>
              )}
            </div>
          </div>

          <div className={styles.row}>
            <span className={styles.label}>子分类</span>
            <div className={styles.options}>
              {activeCategory?.children.length ? (
                activeCategory.children.map((child) => {
                  const value = `${activeCategory.slug}_${child.slug}`;
                  return (
                    <Chip
                      key={child.id || child.slug}
                      active={category === value}
                      onClick={() => update({ mc: value })}
                    >
                      {child.name}
                    </Chip>
                  );
                })
              ) : (
                <span className={styles.note}>
                  {activeCategory ? '这个分类没有子分类' : '选择主分类后显示子分类'}
                </span>
              )}
            </div>
          </div>

          <div className={styles.row}>
            <span className={styles.label}>标签</span>
            <div className={styles.options}>
              {metaStatus === 'loading' ? (
                <FilterSkeleton />
              ) : tags.length ? (
                <>
                  {visibleTags.map(({ group, tag }) => (
                    <Link
                      key={`${group}-${tag}`}
                      to={`/search?q=${encodeURIComponent(tag)}&scope=manga`}
                      className={styles.tag}
                    >
                      <Tag size={11} />
                      {tag}
                    </Link>
                  ))}
                  {tags.length > TAG_LIMIT && (
                    <button
                      type="button"
                      className={styles.more}
                      onClick={() => setTagsExpanded((value) => !value)}
                    >
                      {tagsExpanded ? '收起' : `更多 (${tags.length - TAG_LIMIT})`}
                    </button>
                  )}
                </>
              ) : (
                <span className={styles.note}>暂无热门标签</span>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className={styles.listSection}>
        <div className={styles.listHead}>
          <div>
            <span className={styles.kicker}>MANGA LIBRARY</span>
            <h2>{heading}</h2>
          </div>
          <span className={styles.total}>
            {listStatus === 'success' && list
              ? `共 ${list.total.toLocaleString('zh-CN')} 部`
              : '正在加载'}
          </span>
        </div>

        {listStatus === 'loading' ? (
          <BrowseSkeleton />
        ) : listStatus === 'error' ? (
          <ErrorState
            message={listError}
            onRetry={() => setReloadKey((value) => value + 1)}
          />
        ) : !list?.items.length ? (
          <EmptyState
            title="这个分类暂时没有漫画"
            description="换一个分类或排序再看看。"
            action={
              activeCount > 0 ? (
                <Button variant="secondary" onClick={reset}>
                  清除筛选
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <MangaGrid items={list.items} />
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={list.total}
              pageSizeOptions={[PAGE_SIZE]}
              onPageChange={(next) => update({ mpage: next })}
              unit="部"
              className={styles.pagination}
            />
          </>
        )}
      </section>
    </div>
  );
}
