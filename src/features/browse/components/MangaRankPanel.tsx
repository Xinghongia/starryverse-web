import { Crown, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { Pagination } from '../../../components/ui/Pagination';
import { Skeleton } from '../../../components/ui/Skeleton';
import { formatRelativeTime } from '../../../lib/format/date';
import { getMangaCategories, getMangaCategoryList } from '../../manga/api';
import type {
  MangaCategory,
  MangaItem,
  MangaListPage,
} from '../../manga/types';
import styles from './MangaRankPanel.module.css';

const PAGE_SIZE = 30;
const RANKS = [
  ['mv', '总排行'],
  ['mv_m', '月排行'],
  ['mv_w', '周排行'],
  ['mv_t', '日排行'],
] as const;

function RankSkeleton() {
  return (
    <div className={styles.list} aria-hidden="true">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className={styles.skeletonRow}>
          <Skeleton style={{ width: 26, height: 26 }} />
          <Skeleton className={styles.skeletonCover} />
          <div className={styles.skeletonInfo}>
            <Skeleton style={{ width: '46%', height: 16 }} />
            <Skeleton style={{ width: '30%', height: 11, marginTop: 8 }} />
            <Skeleton style={{ width: '70%', height: 11, marginTop: 10 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function RankRow({ item, position }: { item: MangaItem; position: number }) {
  const [failed, setFailed] = useState(false);
  const meta = [item.author, item.category].filter(Boolean).join(' · ');
  return (
    <Link to={`/manga/${item.id}`} className={styles.row}>
      <span
        className={`${styles.position} ${
          position <= 3 ? styles[`top${position}`] : ''
        }`}
      >
        {position <= 3 ? <Crown size={15} /> : null}
        {position}
      </span>
      <div className={styles.cover}>
        {item.cover && !failed ? (
          <img
            src={item.cover}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
          />
        ) : (
          <span>{item.title.slice(0, 1)}</span>
        )}
      </div>
      <div className={styles.info}>
        <h3>{item.title}</h3>
        <p className={styles.meta}>{meta || '佚名'}</p>
        <div className={styles.footer}>
          {item.updatedAt > 0 && (
            <span>更新于 {formatRelativeTime(item.updatedAt)}</span>
          )}
          {item.categorySub && <span>{item.categorySub}</span>}
        </div>
      </div>
      <RefreshCw size={15} className={styles.arrow} />
    </Link>
  );
}

export function MangaRankPanel() {
  const [params, setParams] = useSearchParams();
  const requestedRank = params.get('mrank') ?? 'mv';
  const rank = RANKS.some(([value]) => value === requestedRank)
    ? requestedRank
    : 'mv';
  const category = params.get('mrcat') ?? '';
  const page = Math.max(1, Number.parseInt(params.get('mrpage') ?? '1', 10) || 1);

  const [categories, setCategories] = useState<MangaCategory[]>([]);
  const [metaStatus, setMetaStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [metaError, setMetaError] = useState('');
  const [list, setList] = useState<MangaListPage | null>(null);
  const [listStatus, setListStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [listError, setListError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setMetaStatus('loading');
    void getMangaCategories(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setCategories(result.categories.filter((item) => Boolean(item.slug)));
        setMetaStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setMetaError(reason instanceof Error ? reason.message : '分类加载失败');
        setMetaStatus('error');
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setListStatus('loading');
    setListError('');
    void getMangaCategoryList(category, rank, page, controller.signal, PAGE_SIZE)
      .then((result) => {
        if (controller.signal.aborted) return;
        setList(result);
        setListStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setListError(reason instanceof Error ? reason.message : '排行榜加载失败');
        setListStatus('error');
      });
    return () => controller.abort();
  }, [category, rank, page, reloadKey]);

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.set('type', 'manga');
    next.set('view', 'rank');
    for (const [key, value] of Object.entries(changes)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };

  const activeRank = RANKS.find(([value]) => value === rank)?.[1] ?? '总排行';
  const activeCategory = categories.find((item) => item.slug === category);

  return (
    <div className={styles.page}>
      <section className={styles.panel}>
        <header className={styles.head}>
          <div>
            <span className={styles.eyebrow}>RANKING</span>
            <h2>漫画排行榜</h2>
          </div>
          <span className={styles.caption}>
            {activeRank}
            {activeCategory ? ` · ${activeCategory.name}` : ''}
          </span>
        </header>

        <div className={styles.rankTabs} role="tablist" aria-label="漫画榜单">
          {RANKS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={value === rank}
              className={`${styles.rankTab} ${
                value === rank ? styles.rankTabActive : ''
              }`}
              onClick={() => update({ mrank: value, mrpage: null })}
            >
              {label}
            </button>
          ))}
        </div>

        {metaStatus === 'loading' ? (
          <div className={styles.categorySkeleton} aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => (
              <Skeleton key={index} className={styles.chipSkeleton} />
            ))}
          </div>
        ) : metaStatus === 'error' ? (
          <p className={styles.inlineError}>{metaError}</p>
        ) : (
          <div className={styles.categoryRow}>
            <button
              type="button"
              className={`${styles.categoryChip} ${
                !category ? styles.categoryChipActive : ''
              }`}
              onClick={() => update({ mrcat: null, mrpage: null })}
            >
              全部
            </button>
            {categories.map((item) => (
              <button
                key={item.id || item.slug}
                type="button"
                className={`${styles.categoryChip} ${
                  item.slug === category ? styles.categoryChipActive : ''
                }`}
                onClick={() => update({ mrcat: item.slug, mrpage: null })}
              >
                {item.name}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className={styles.listSection}>
        <div className={styles.listHead}>
          <div>
            <span className={styles.kicker}>MANGA RANK</span>
            <h2>{activeCategory?.name || '全部漫画'}</h2>
          </div>
          <span className={styles.total}>
            {listStatus === 'success' && list
              ? `共 ${list.total.toLocaleString('zh-CN')} 部`
              : '正在加载'}
          </span>
        </div>

        {listStatus === 'loading' ? (
          <RankSkeleton />
        ) : listStatus === 'error' ? (
          <ErrorState
            message={listError}
            onRetry={() => setReloadKey((value) => value + 1)}
          />
        ) : !list?.items.length ? (
          <EmptyState
            title="这个榜单暂时没有漫画"
            description="换一个榜单或分类再看看。"
          />
        ) : (
          <>
            <div className={styles.list}>
              {list.items.map((item, index) => (
                <RankRow
                  key={item.id}
                  item={item}
                  position={(page - 1) * PAGE_SIZE + index + 1}
                />
              ))}
            </div>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={list.total}
              pageSizeOptions={[PAGE_SIZE]}
              onPageChange={(next) => update({ mrpage: String(next) })}
              unit="部"
              className={styles.pagination}
            />
          </>
        )}
      </section>
    </div>
  );
}
