import {
  ChevronRight,
  Clapperboard,
  Flame,
  Play,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { SectionHeader } from '../../components/layout/SectionHeader';
import { PosterGridSkeleton } from '../../components/media/PosterGridSkeleton';
import { Skeleton } from '../../components/ui/Skeleton';
import type { FanqieDramaKind } from '../../lib/fanqie/types';
import { DramaGrid } from './DramaGrid';
import { useDramaFeed } from './useDramaFeed';
import styles from './DramaHomeView.module.css';

function DramaHomeSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <Skeleton className={styles.skeletonHero} />
      <div className={styles.skeletonSection}>
        <Skeleton style={{ width: 160, height: 24 }} />
        <PosterGridSkeleton count={12} />
      </div>
    </div>
  );
}

function Hero({
  posters,
  loading,
}: {
  posters: Array<{ seriesId: string; title: string; cover: string }>;
  loading: boolean;
}) {
  if (loading && !posters.length) {
    return <Skeleton className={styles.heroSkeleton} />;
  }
  const [first, second, third] = posters;
  return (
    <section className={styles.hero}>
      <div className={styles.heroCopy}>
        <span className={styles.heroKicker}>
          <Star size={12} fill="currentColor" />
          SHORT PLAY / 短剧放映厅
        </span>
        <h2>
          一集三分钟，
          <em>快乐不打烊</em>
        </h2>
        <p>
          甜宠、逆袭、脑洞轮番上场。竖着一滑就是下一部，
          看到哪儿、收藏了啥，都帮你记着。
        </p>
        <div className={styles.heroTags} aria-hidden="true">
          {['甜宠', '逆袭', '反转', '悬疑', '脑洞'].map((tag, index) => (
            <span key={tag} data-tone={index % 3}>
              {tag}
            </span>
          ))}
        </div>
        <div className={styles.heroActions}>
          <Link to="/drama/feed" className={styles.primaryAction}>
            <Play size={15} fill="currentColor" />
            开始刷剧
          </Link>
          <Link to="/browse?type=drama" className={styles.secondaryAction}>
            <Clapperboard size={15} />
            逛逛片库
          </Link>
        </div>
      </div>

      <div className={styles.collage} aria-hidden={!first}>
        {third && (
          <div className={styles.posterC}>
            <img src={third.cover} alt="" loading="lazy" />
            <span>{third.title}</span>
          </div>
        )}
        {second && (
          <div className={styles.posterB}>
            <img src={second.cover} alt="" loading="lazy" />
            <span>{second.title}</span>
          </div>
        )}
        <div className={styles.posterA}>
          {first?.cover ? (
            <img src={first.cover} alt="" />
          ) : (
            <div className={styles.posterFallback}>
              <Sparkles size={26} />
              短剧
            </div>
          )}
          <div className={styles.posterMeta}>
            <strong>{first?.title || '今日短剧'}</strong>
            <span>点开就开演</span>
          </div>
          <span className={styles.ticket}>今日放映</span>
          <span className={styles.tape} aria-hidden="true" />
        </div>
        <span className={styles.sticker}>
          <Flame size={13} />
          3 分钟一集
        </span>
      </div>
    </section>
  );
}

function DramaSection({
  index,
  kicker,
  title,
  kind,
  items,
  status,
  error,
  onRetry,
}: {
  index: string;
  kicker: string;
  title: string;
  kind: FanqieDramaKind;
  items: ReturnType<typeof useDramaFeed>['items'];
  status: ReturnType<typeof useDramaFeed>['status'];
  error: string;
  onRetry: () => void;
}) {
  return (
    <section className={styles.section}>
      <SectionHeader
        index={index}
        title={title}
        eyebrow={kicker}
        action={
          <Link
            to={`/browse?type=drama&kind=${kind}`}
            className={styles.moreLink}
          >
            全部
            <ChevronRight size={14} />
          </Link>
        }
      />
      {status === 'loading' && !items.length && (
        <PosterGridSkeleton count={12} />
      )}
      {status === 'error' && !items.length && (
        <ErrorState title="这一栏暂时打不开" message={error} onRetry={onRetry} />
      )}
      {status === 'ready' && (
        <DramaGrid
          items={items}
          empty={
            <EmptyState
              title="暂时没有内容"
              description="稍后再来看看，或者去搜索找剧。"
            />
          }
        />
      )}
    </section>
  );
}

export function DramaHomeView() {
  // 首页固定每个频道 30 部：桌面 6 列 5 行、手机 3 列 10 行，刚好对齐。
  const video = useDramaFeed('video', { initialPages: 6 });
  const manju = useDramaFeed('manju', { initialPages: 6 });

  const showSkeleton =
    video.status === 'loading' &&
    manju.status === 'loading' &&
    !video.items.length &&
    !manju.items.length;

  const posters = video.items.slice(0, 3).map((item) => ({
    seriesId: item.seriesId,
    title: item.title,
    cover: item.cover,
  }));

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of video.items) {
      for (const name of item.categories) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 8)
      .map(([name]) => name);
  }, [video.items]);

  if (showSkeleton) {
    return <DramaHomeSkeleton />;
  }

  return (
    <div className={styles.view}>
      <Hero posters={posters} loading={video.status === 'loading'} />

      {categories.length > 0 && (
        <section className={styles.tasteSection}>
          <div className={styles.tasteHead}>
            <span className={styles.tasteTitle}>
              <Sparkles size={15} />
              今天想看点什么
            </span>
            <span className={styles.tasteNote}>点一个口味，直接翻片库</span>
          </div>
          <div className={styles.tasteTags}>
            {categories.map((name, index) => (
              <Link
                key={name}
                to={`/browse?type=drama&dcat=${encodeURIComponent(name)}`}
                className={styles.tasteTag}
                data-tone={index % 4}
              >
                {name}
              </Link>
            ))}
          </div>
        </section>
      )}

      <Link
        to="/browse?type=drama&dview=rank"
        className={styles.rankBanner}
      >
        <span className={styles.rankIcon}>
          <Trophy size={22} />
        </span>
        <span className={styles.rankText}>
          <strong>短剧热播榜</strong>
          <span>热播榜、高分榜、长篇榜，看看今天谁在上头</span>
        </span>
        <ChevronRight size={18} />
      </Link>

      <DramaSection
        index="01"
        kicker="SHORT PLAY"
        title="短剧热播"
        kind="video"
        items={video.items}
        status={video.status}
        error={video.error}
        onRetry={video.reload}
      />
      <DramaSection
        index="02"
        kicker="MOTION COMIC"
        title="漫剧精选"
        kind="manju"
        items={manju.items}
        status={manju.status}
        error={manju.error}
        onRetry={manju.reload}
      />

      <div className={styles.homeFooter}>
        <Link to="/browse?type=drama" className={styles.moreLink}>
          去片库看更多
          <ChevronRight size={14} />
        </Link>
      </div>
    </div>
  );
}
