import {
  ArrowLeft,
  ChevronUp,
  MoreHorizontal,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import {
  getDramaDetail,
  warmDramaStream,
} from '../../lib/fanqie/api';
import { readDramaHistory } from '../../lib/drama/history';
import type {
  FanqieDramaCard,
  FanqieDramaDetail,
  FanqieDramaKind,
} from '../../lib/fanqie/types';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { DramaPlayerChrome } from './player/DramaPlayerChrome';
import {
  preferredDramaFormat,
  readDramaQuality,
  useDramaPlayer,
} from './player/useDramaPlayer';
import { useDramaFeed } from './useDramaFeed';
import styles from './DramaFeedPage.module.css';

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap]!, copy[index]!];
  }
  return copy;
}

function FeedMenu({
  open,
  onToggle,
  onShuffle,
  onReshuffle,
}: {
  open: boolean;
  onToggle: () => void;
  onShuffle: () => void;
  onReshuffle: () => void;
}) {
  return (
    <div className={styles.menuWrap} data-feed-menu>
      <button
        type="button"
        className={styles.menuButton}
        onClick={onToggle}
        aria-label="更多"
        aria-expanded={open}
      >
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <div className={styles.menu}>
          <button type="button" className={styles.menuItem} onClick={onShuffle}>
            <Shuffle size={14} />
            换一部
          </button>
          <button
            type="button"
            className={styles.menuItem}
            onClick={onReshuffle}
          >
            <RotateCcw size={14} />
            重新洗牌
          </button>
        </div>
      )}
    </div>
  );
}

function FeedSlide({
  item,
  muted,
  onMutedChange,
  onBack,
  onOpenDetail,
  onNextSeries,
  onPrevSeries,
  menuOpen,
  onToggleMenu,
  onShuffle,
  onReshuffle,
}: {
  item: FanqieDramaCard;
  muted: boolean;
  onMutedChange: (muted: boolean) => void;
  onBack: () => void;
  onOpenDetail: () => void;
  onNextSeries: () => void;
  onPrevSeries: () => void;
  menuOpen: boolean;
  onToggleMenu: () => void;
  onShuffle: () => void;
  onReshuffle: () => void;
}) {
  const [detail, setDetail] = useState<FanqieDramaDetail | null>(null);
  const [detailStatus, setDetailStatus] = useState<
    'idle' | 'loading' | 'ready' | 'error'
  >('idle');
  const [episodeIndex, setEpisodeIndex] = useState(() => {
    const record = readDramaHistory().find(
      (entry) => entry.seriesId === item.seriesId,
    );
    return record ? Math.max(0, record.episodeIndex) : 0;
  });
  const fallbackEpisode = useMemo(
    () => ({
      vid: item.firstVid,
      cover: item.cover,
      duration: item.duration,
      vertical: item.vertical,
      episodeCount: item.episodeCount,
    }),
    [item.firstVid, item.cover, item.duration, item.vertical, item.episodeCount],
  );

  useEffect(() => {
    if (detail) return;
    let cancelled = false;
    // oxlint-disable-next-line react/set-state-in-effect
    setDetailStatus('loading');
    getDramaDetail(item.seriesId)
      .then((result) => {
        if (cancelled) return;
        setDetail(result);
        setDetailStatus('ready');
        setEpisodeIndex((current) =>
          Math.min(current, Math.max(0, result.episodes.length - 1)),
        );
      })
      .catch(() => {
        if (!cancelled) setDetailStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [detail, item.seriesId]);

  const player = useDramaPlayer({
    seriesId: item.seriesId,
    detail,
    episodeIndex,
    fallbackEpisode,
    title: item.title,
    kind: item.kind,
    autoplayOnMount: true,
    // 刷剧是滑动预览，默认 540p 就够；用户手动改过清晰度则沿用。
    defaultQuality: '540p',
    startMuted: true,
    muted,
    onMutedChange,
    saveHistory: true,
    bodyScrollLock: false,
    // 刷剧页已经会预热下一部的第 1 集；再预热下一集会把两个准备槽都占满。
    prefetchNext: false,
    holdControls: menuOpen,
    onEpisodeChange: (next) => setEpisodeIndex(next),
    onEnded: onNextSeries,
    onArrowUp: onPrevSeries,
    onArrowDown: onNextSeries,
  });

  const topExtra = (
    <FeedMenu
      open={menuOpen}
      onToggle={() => {
        player.revealControls();
        onToggleMenu();
      }}
      onShuffle={onShuffle}
      onReshuffle={onReshuffle}
    />
  );

  return (
    <DramaPlayerChrome
      player={player}
      title={item.title}
      poster={item.cover}
      backdrop={item.cover}
      vertical={item.vertical === true}
      variant="feed"
      onBack={onBack}
      onTitleClick={onOpenDetail}
      topExtra={topExtra}
      onNextSeries={onNextSeries}
      episodesLoading={detailStatus === 'loading'}
      hint={
        <>
          <ChevronUp size={13} />
          上滑换一部
          <span>·</span>
          单击暂停
        </>
      }
    />
  );
}

/**
 * 非当前屏只画一张封面，不挂播放器。刷剧页一屏一个完整播放器会把
 * 十几条 video、模糊背景和控制栏都留在内存里，桌面端能吃到几个 GB。
 */
function FeedPlaceholder({ item }: { item: FanqieDramaCard }) {
  return (
    <div
      className={styles.placeholder}
      style={{
        backgroundImage: item.cover ? `url(${item.cover})` : undefined,
      }}
    >
      <div className={styles.placeholderShade} aria-hidden="true" />
      <div className={styles.placeholderInfo}>
        <span className={styles.placeholderKind} data-kind={item.kind}>
          {item.kind === 'manju' ? '漫剧' : '短剧'}
        </span>
        <strong>{item.title}</strong>
        <span>
          第 1 集
          {item.episodeCount > 0 ? ` · 共 ${item.episodeCount} 集` : ''}
        </span>
      </div>
    </div>
  );
}

export function DramaFeedPage() {
  useDocumentTitle('竖屏短剧');
  const navigate = useNavigate();
  const [kind, setKind] = useState<FanqieDramaKind>('video');
  const feed = useDramaFeed(kind, { initialPages: 3, progressive: true });
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const loadMoreRef = useRef(feed.loadMore);
  const didInitScrollRef = useRef(false);

  useEffect(() => {
    loadMoreRef.current = feed.loadMore;
  }, [feed.loadMore]);

  // 刷剧页是沉浸式全屏，打开时锁住页面滚动，退出时恢复。
  useEffect(() => {
    const previousBody = document.body.style.overflow;
    const previousHtml = document.documentElement.style.overflow;
    const previousGutter = document.documentElement.style.scrollbarGutter;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.scrollbarGutter = 'auto';
    return () => {
      document.body.style.overflow = previousBody;
      document.documentElement.style.overflow = previousHtml;
      document.documentElement.style.scrollbarGutter = previousGutter;
    };
  }, []);

  const itemMap = useMemo(
    () => new Map(feed.items.map((item) => [item.seriesId, item])),
    [feed.items],
  );

  // 每次进入都重新洗牌；加载更多时只把新到的剧随机塞到队尾。
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setOrder((current) => {
      const kept = current.filter((id) => itemMap.has(id));
      const keptSet = new Set(kept);
      const fresh = feed.items
        .filter((item) => !keptSet.has(item.seriesId))
        .map((item) => item.seriesId);
      if (!kept.length) return shuffle(fresh);
      return fresh.length ? [...kept, ...shuffle(fresh)] : kept;
    });
  }, [feed.items, itemMap]);

  const orderedItems = useMemo(
    () =>
      order
        .map((id) => itemMap.get(id))
        .filter((item): item is FanqieDramaCard => Boolean(item)),
    [order, itemMap],
  );

  // 在当前这一部停留 1.5 秒后才预热下一部；快速划过的不浪费转码。
  useEffect(() => {
    const next = orderedItems[active + 1];
    if (!next?.firstVid) return;
    const timer = window.setTimeout(() => {
      warmDramaStream(
        next.firstVid,
        readDramaQuality('540p'),
        preferredDramaFormat(),
      );
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [active, orderedItems]);

  // 直接用滚动位置判断当前是哪一屏，比 IntersectionObserver 稳；
  // 顺带在接近底部时补下一批。
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    if (!didInitScrollRef.current && orderedItems.length) {
      // 浏览器可能恢复上一次内部滚动位置；刷剧页每次进来都从第一屏开始。
      didInitScrollRef.current = true;
      container.scrollTop = 0;
      setActive(0);
    }
    const onScroll = () => {
      if (!orderedItems.length) return;
      const rawIndex = Math.round(
        container.scrollTop / Math.max(1, container.clientHeight),
      );
      const index = Math.max(
        0,
        Math.min(orderedItems.length - 1, rawIndex),
      );
      setActive((current) => (current === index ? current : index));
      // 只在“最后一部剧”这一屏自动补货；到了底部提示屏就停下，
      // 避免 scroll-snap/锚定把底部提示一直顶在视口里、无限翻页。
      if (rawIndex === orderedItems.length - 1) {
        loadMoreRef.current();
      }
    };
    onScroll();
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [orderedItems.length]);

  useEffect(() => {
    // 滑到下一部时把菜单收起来，别让它跟着新卡片一直开着。
    // oxlint-disable-next-line react/set-state-in-effect
    setMenuOpen(false);
  }, [active]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-feed-menu]')) return;
      setMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  const switchKind = (next: FanqieDramaKind) => {
    if (next === kind) return;
    setKind(next);
    setActive(0);
    setOrder([]);
    setMenuOpen(false);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const goNext = useCallback(() => {
    const next = active + 1;
    if (next < orderedItems.length) {
      slideRefs.current[next]?.scrollIntoView({ behavior: 'smooth' });
    } else {
      feed.loadMore();
    }
  }, [active, orderedItems.length, feed]);

  const goPrev = useCallback(() => {
    const next = Math.max(0, active - 1);
    slideRefs.current[next]?.scrollIntoView({ behavior: 'smooth' });
  }, [active]);

  const goRandom = useCallback(() => {
    if (orderedItems.length < 2) return;
    let next = Math.floor(Math.random() * orderedItems.length);
    if (next === active) next = (next + 1) % orderedItems.length;
    slideRefs.current[next]?.scrollIntoView({ behavior: 'smooth' });
    setMenuOpen(false);
  }, [active, orderedItems.length]);

  const reshuffle = useCallback(() => {
    // 先把已经拿到的剧重新洗一遍，立刻有反应；后台再补一批新的。
    setOrder((current) => shuffle(current));
    setActive(0);
    setMenuOpen(false);
    scrollRef.current?.scrollTo({ top: 0 });
    feed.reload();
  }, [feed]);

  if (feed.status === 'loading' && !feed.items.length) {
    return (
      <div className={styles.page}>
        <div className={styles.stageTop}>
          <Link to="/browse?type=drama" className={styles.backLink}>
            <ArrowLeft size={16} />
            <span>返回</span>
          </Link>
        </div>
        <div className={styles.loadingStage}>
          <Skeleton className={styles.loadingVideo} />
          <span>正在洗牌，马上开演…</span>
        </div>
      </div>
    );
  }

  if (feed.status === 'error' && !feed.items.length) {
    return (
      <div className={styles.page}>
        <div className={styles.stageTop}>
          <Link to="/browse?type=drama" className={styles.backLink}>
            <ArrowLeft size={16} />
            <span>返回</span>
          </Link>
        </div>
        <div className={styles.errorStage}>
          <ErrorState
            title="竖屏短剧暂时打不开"
            message={feed.error}
            onRetry={feed.reload}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.scroller} ref={scrollRef}>
        {orderedItems.map((item, index) => (
          <div
            key={item.seriesId}
            data-index={index}
            ref={(node) => {
              slideRefs.current[index] = node;
            }}
            className={styles.slideWrap}
          >
            {index === active ? (
              <FeedSlide
                item={item}
                muted={muted}
                onMutedChange={setMuted}
                onBack={() => navigate('/browse?type=drama')}
                onOpenDetail={() =>
                  navigate(`/drama/${encodeURIComponent(item.seriesId)}`)
                }
                onNextSeries={goNext}
                onPrevSeries={goPrev}
                menuOpen={menuOpen}
                onToggleMenu={() => setMenuOpen((value) => !value)}
                onShuffle={goRandom}
                onReshuffle={reshuffle}
              />
            ) : (
              <FeedPlaceholder item={item} />
            )}
          </div>
        ))}

        <div className={styles.feedEnd}>
          {feed.loadingMore ? (
            <>
              <span className={styles.loader} />
              <span>正在翻下一批…</span>
            </>
          ) : feed.hasMore ? (
            <>
              <span>还有更多好剧在后面</span>
              <button
                type="button"
                className={styles.moreButton}
                onClick={feed.loadMore}
              >
                继续加载
              </button>
            </>
          ) : (
            <>
              <span>已经刷到底啦，今天的快乐额度满了</span>
              <div className={styles.endActions}>
                <button
                  type="button"
                  className={styles.moreButton}
                  onClick={reshuffle}
                >
                  重新洗牌
                </button>
                <Link to="/browse?type=drama" className={styles.moreButton}>
                  去片库
                </Link>
              </div>
            </>
          )}
        </div>
      </div>

      <div className={styles.kindTabs} role="tablist" aria-label="刷剧频道">
        <button
          type="button"
          role="tab"
          aria-selected={kind === 'video'}
          data-active={kind === 'video'}
          onClick={() => switchKind('video')}
        >
          短剧
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={kind === 'manju'}
          data-active={kind === 'manju'}
          onClick={() => switchKind('manju')}
        >
          漫剧
        </button>
      </div>
    </div>
  );
}
