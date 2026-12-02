import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { SectionHeader } from '../../components/layout/SectionHeader';
import { Reveal } from '../../components/motion/Reveal';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { getCalendar, getWorks } from '../../lib/galgame/api';
import type {
  GalgameCalendarMonth,
  GalgameListPage,
} from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

interface HomeData {
  latest: GalgameListPage;
  top: GalgameListPage;
  calendar: GalgameCalendarMonth;
}

function HomeSkeleton() {
  return (
    <div aria-hidden="true">
      {[0, 1, 2].map((section) => (
        <div key={section} className={styles.section}>
          <Skeleton style={{ width: 180, height: 26 }} />
          <div className={styles.skeletonGrid} style={{ marginTop: 16 }}>
            {Array.from({ length: 10 }, (_, index) => (
              <div key={index} className={styles.skeletonCard}>
                <Skeleton className={styles.skeletonThumb} />
                <Skeleton style={{ width: '82%', height: 12 }} />
                <Skeleton style={{ width: '56%', height: 10 }} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function GalgameHomeView() {
  const [data, setData] = useState<HomeData | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void Promise.all([
      getWorks({ sort: 'resource_updated_desc', limit: 12 }),
      getWorks({ sort: 'rating_desc', limit: 12 }),
      getCalendar(),
    ])
      .then(([latest, top, calendar]) => {
        if (controller.signal.aborted) return;
        setData({ latest, top, calendar });
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : 'Galgame 加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  if (status === 'loading') return <HomeSkeleton />;
  if (status === 'error') {
    return <ErrorState title="Galgame 没加载出来" message={error} onRetry={reload} />;
  }
  if (!data) return null;

  const calendarItems = data.calendar.items.slice(0, 12);
  const isEmpty =
    !data.latest.items.length && !data.top.items.length && !calendarItems.length;

  if (isEmpty) {
    return (
      <EmptyState
        title="资料库还没有内容"
        description="上游暂时没有返回作品，稍后再刷新看看。"
        action={<Button onClick={reload}>刷新</Button>}
      />
    );
  }

  return (
    <div>
      <Reveal>
        <section className={styles.section}>
          <SectionHeader
            index="01"
            title="最近更新"
            eyebrow="GALGAME / UPDATED"
            action={
              <Link to="/galgame" className={styles.moreLink}>
                进入资料库
                <ChevronRight size={13} />
              </Link>
            }
          />
          {data.latest.items.length ? (
            <GalgameGrid items={data.latest.items} fill />
          ) : (
            <EmptyState
              title="最近没有更新"
              description="上游还没有新的资源，过一会儿再看看。"
            />
          )}
        </section>
      </Reveal>

      <Reveal>
        <section className={styles.section}>
          <SectionHeader
            index="02"
            title="高分作品"
            eyebrow="GALGAME / TOP RATED"
            action={
              <Link
                to="/browse?type=galgame&gsort=rating_desc"
                className={styles.moreLink}
              >
                按评分逛
                <ChevronRight size={13} />
              </Link>
            }
          />
          {data.top.items.length ? (
            <GalgameGrid items={data.top.items} fill />
          ) : (
            <EmptyState
              title="暂时还没有评分"
              description="等站内评分攒起来后再来看。"
            />
          )}
        </section>
      </Reveal>

      <Reveal>
        <section className={styles.section}>
          <SectionHeader
            index="03"
            title="本月发售"
            eyebrow={`GALGAME / ${data.calendar.calendar_month}`}
            action={
              <Link to="/browse?type=galgame" className={styles.moreLink}>
                看全部作品
                <ChevronRight size={13} />
              </Link>
            }
          />
          {calendarItems.length ? (
            <GalgameGrid items={calendarItems} fill />
          ) : (
            <EmptyState
              title="这个月没有新作"
              description="换个时间或者去资料库翻翻旧作。"
            />
          )}
        </section>
      </Reveal>

      <Reveal>
        <section className={styles.section}>
          <SectionHeader index="04" title="继续逛" eyebrow="GALGAME / MORE" />
          <div className={styles.entryGrid}>
            <Link to="/galgame" className={styles.entryCard}>
              <strong>资料库</strong>
              <span>按平台、语言、资源类型和网盘筛选有资源的作品。</span>
            </Link>
            <Link to="/galgame/library" className={styles.entryCard}>
              <strong>信息库</strong>
              <span>包含没有下载资源的条目，按人气和发售时间翻。</span>
            </Link>
            <Link
              to="/browse?type=galgame&view=rank"
              className={styles.entryCard}
            >
              <strong>排行榜</strong>
              <span>热度榜和综合评分榜，入口在分类页。</span>
            </Link>
            <Link to="/galgame/resources" className={styles.entryCard}>
              <strong>资源</strong>
              <span>全站下载资源流，按发布时间或下载量排序。</span>
            </Link>
            <Link to="/galgame/calendar" className={styles.entryCard}>
              <strong>发售日历</strong>
              <span>按月查看新作发售日，今天发售的作品会高亮。</span>
            </Link>
            <Link to="/galgame/walkthroughs" className={styles.entryCard}>
              <strong>攻略</strong>
              <span>公开路线攻略索引，完整路线图在原站查看。</span>
            </Link>
            <Link to="/galgame/websites" className={styles.entryCard}>
              <strong>网站</strong>
              <span>Galgame 相关网站收录，按分类筛选。</span>
            </Link>
            <Link to="/galgame/companies" className={styles.entryCard}>
              <strong>会社</strong>
              <span>按发行商、开发商和品牌浏览作品。</span>
            </Link>
            <Link to="/galgame/tags" className={styles.entryCard}>
              <strong>标签</strong>
              <span>按题材、角色和玩法标签找作品。</span>
            </Link>
          </div>
        </section>
      </Reveal>
    </div>
  );
}
