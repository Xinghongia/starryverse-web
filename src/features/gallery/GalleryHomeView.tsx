import { ChevronRight, Flame, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { SectionHeader } from '../../components/layout/SectionHeader';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { getGalleryHome } from './api';
import { GalleryCard } from './GalleryCard';
import type { GalleryHome, GalleryTerm } from './types';
import styles from './gallery.module.css';

function HomeSkeleton() {
  return (
    <div className={styles.section} aria-hidden="true">
      <Skeleton style={{ width: 180, height: 26 }} />
      <div className={styles.skeletonGrid}>
        {Array.from({ length: 10 }, (_, index) => (
          <div key={index} className={styles.skeletonCard}>
            <Skeleton className={styles.skeletonThumb} />
            <Skeleton style={{ width: '82%', height: 12 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

function TermLinks({
  terms,
  param,
}: {
  terms: GalleryTerm[];
  param: 'gc' | 'gt';
}) {
  return (
    <div className={styles.chips}>
      {terms.map((term) => (
        <Link
          key={`${term.kind}:${term.id}`}
          to={`/browse?type=gallery&${param}=${term.id}`}
          className={styles.tagLink}
        >
          {term.name}
          <span className={styles.tagCount}>{term.count}</span>
        </Link>
      ))}
    </div>
  );
}

export function GalleryHomeView() {
  const [data, setData] = useState<GalleryHome | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [range, setRange] = useState('last24hours');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getGalleryHome());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '美图加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  const activeHot = useMemo(() => {
    if (!data) return [];
    return (
      data.popular.find((item) => item.range === range)?.items ??
      data.popular[0]?.items ??
      []
    );
  }, [data, range]);

  if (loading && !data) return <HomeSkeleton />;
  if (error && !data) {
    return (
      <ErrorState
        title="美图没加载出来"
        message={error}
        onRetry={load}
      />
    );
  }
  if (!data) return null;

  return (
    <div>
      <section className={styles.section}>
        <SectionHeader
          index="01"
          title="最新写真"
          eyebrow="GALLERY / LATEST"
          action={
            <Link to="/browse?type=gallery" className={styles.moreLink}>
              看更多
              <ChevronRight size={13} />
            </Link>
          }
        />
        {data.latest.length ? (
          <div className={styles.grid}>
            {data.latest.slice(0, 15).map((item, index) => (
              <GalleryCard key={item.id} item={item} index={index} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="暂时没有新写真"
            description="上游还没有内容，过一会儿再刷新看看。"
          />
        )}
      </section>

      <section className={styles.section}>
        <SectionHeader
          index="02"
          title="热门榜"
          eyebrow="GALLERY / TRENDING"
          action={
            <Link
              to="/browse?type=gallery&gv=popular"
              className={styles.moreLink}
            >
              看完整榜
              <ChevronRight size={13} />
            </Link>
          }
        />
        <Tabs
          items={data.popular.map((item) => ({
            id: item.range,
            label: item.label,
          }))}
          activeId={range}
          onChange={setRange}
          groupId="gallery-home-hot"
        />
        {activeHot.length ? (
          <div className={styles.grid}>
            {activeHot.slice(0, 12).map((item, index) => (
              <GalleryCard key={item.id} item={item} index={index} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="榜单暂时为空"
            description="上游的浏览统计还没更新。"
          />
        )}
      </section>

      <section className={styles.section}>
        <SectionHeader
          index="03"
          title="按内容类型逛"
          eyebrow="GALLERY / CATEGORIES"
        />
        <TermLinks terms={data.taxonomy.types} param="gc" />
        <div className={styles.sectionHead}>
          <h2>
            <Flame size={16} /> 热门 cosplayer
          </h2>
          <p>按作品数量排序</p>
        </div>
        <TermLinks terms={data.taxonomy.cosplayers.slice(0, 24)} param="gc" />
        <div className={styles.sectionHead}>
          <h2>
            <Sparkles size={16} /> 游戏 / 动漫系列
          </h2>
          <p>分类和标签混排</p>
        </div>
        <TermLinks terms={data.taxonomy.series.slice(0, 24)} param="gc" />
        <div className={styles.sectionHead}>
          <h2>标签</h2>
          <p>角色、服装和题材</p>
        </div>
        <TermLinks terms={data.taxonomy.tags.slice(0, 24)} param="gt" />
      </section>
    </div>
  );
}
