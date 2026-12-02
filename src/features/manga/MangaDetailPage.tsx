import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Heart,
  Layers,
  MessageSquare,
  Star,
  UserRound,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PageContainer } from '../../components/layout/PageContainer';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatRelativeTime } from '../../lib/format/date';
import { formatPlayCount } from '../../lib/format/number';
import {
  detailLinkState,
  useDetailBack,
  useDetailOrigin,
} from '../../lib/navigation/detail-back';
import {
  addMangaFavorite,
  isMangaFavorite,
  removeMangaFavorite,
} from '../../lib/manga/favorites';
import { readMangaHistory } from '../../lib/manga/history';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { getMangaAlbum, writebackJmFavorite } from './api';
import { MangaGate } from './MangaGate';
import { MangaGrid } from './MangaGrid';
import type { MangaAlbum, MangaSeriesChapter } from './types';
import styles from './MangaDetailPage.module.css';

const CHAPTER_COLLAPSE = 60;

function DetailSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <div className={styles.skeletonHero}>
        <Skeleton className={styles.skeletonCover} />
        <div className={styles.skeletonInfo}>
          <Skeleton style={{ width: '46%', height: 30 }} />
          <Skeleton style={{ width: '68%', height: 14, marginTop: 14 }} />
          <Skeleton style={{ width: '100%', height: 64, marginTop: 18 }} />
          <Skeleton style={{ width: 180, height: 40, marginTop: 20 }} />
        </div>
      </div>
      <Skeleton style={{ width: '100%', height: 260, marginTop: 24 }} />
    </div>
  );
}

function ChapterGrid({
  chapters,
  watchedId,
  order,
  albumId,
  origin,
}: {
  chapters: MangaSeriesChapter[];
  watchedId: string;
  order: 'asc' | 'desc';
  albumId: string;
  origin: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? chapters : chapters.slice(0, CHAPTER_COLLAPSE);
  return (
    <div className={styles.chapterBlock}>
      <div className={styles.chapterGrid}>
        {visible.map((chapter, index) => {
          const number = order === 'asc' ? index + 1 : chapters.length - index;
          const watched = chapter.id === watchedId;
          return (
            <Link
              key={chapter.id}
              to={`/manga/${albumId}/read/${chapter.id}`}
              state={detailLinkState(origin)}
              className={`${styles.chapterTicket} ${
                watched ? styles.chapterWatched : ''
              }`}
              title={chapter.name}
              aria-label={`${chapter.name || `第 ${number} 话`}${
                watched ? '，上次看到这里' : ''
              }`}
            >
              {watched && (
                <span className={styles.watchedBadge}>
                  <Heart size={9} fill="currentColor" />
                  上次看到
                </span>
              )}
              <span className={styles.chapterIndex}>
                {String(number).padStart(2, '0')}
              </span>
              <span className={styles.chapterName}>
                {chapter.name || `第 ${number} 话`}
              </span>
            </Link>
          );
        })}
      </div>
      {chapters.length > CHAPTER_COLLAPSE && (
        <div className={styles.chapterToggle}>
          <Button
            variant="secondary"
            size="sm"
            icon={expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? '收起章节' : `展开全部 ${chapters.length} 话`}
          </Button>
        </div>
      )}
    </div>
  );
}

export function MangaDetailPage() {
  const { id = '' } = useParams();
  const { manga } = useSiteAuth();
  const back = useDetailBack('/browse?type=manga');
  const origin = useDetailOrigin();
  const [album, setAlbum] = useState<MangaAlbum | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [favorite, setFavorite] = useState(() => isMangaFavorite(id));
  const [notice, setNotice] = useState('');
  const [favBusy, setFavBusy] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [chapterOrder, setChapterOrder] = useState<'asc' | 'desc'>('asc');
  useDocumentTitle(album?.title);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void getMangaAlbum(id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setAlbum(result.album);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '漫画详情加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setFavorite(isMangaFavorite(id));
  }, [id]);

  const history = useMemo(
    () => readMangaHistory().find((item) => item.albumId === id) ?? null,
    [id],
  );

  /**
   * JM 的单行本（例如 1494071）series 是空数组，章节就是专辑本身。
   * 这里补一个「第 1 话」，否则详情页没有入口、阅读器也进不去。
   */
  const chapters = useMemo<MangaSeriesChapter[]>(() => {
    if (!album) return [];
    if (album.series.length) return album.series;
    return [{ id: album.id, name: '第 1 话', sort: 0 }];
  }, [album]);

  const continueChapter = useMemo(() => {
    if (!album) return null;
    if (history?.chapterId) {
      const found = chapters.find((chapter) => chapter.id === history.chapterId);
      if (found) return found;
    }
    return chapters[0] ?? null;
  }, [album, chapters, history]);

  const orderedChapters = useMemo(
    () => (chapterOrder === 'asc' ? chapters : [...chapters].reverse()),
    [chapters, chapterOrder],
  );

  if (!manga.enabled) {
    return (
      <PageContainer>
        <MangaGate />
      </PageContainer>
    );
  }

  if (status === 'loading') {
    return (
      <PageContainer>
        <DetailSkeleton />
      </PageContainer>
    );
  }

  if (status === 'error' || !album) {
    return (
      <PageContainer>
        <div className={styles.errorBox}>
          <h1>这部漫画没打开</h1>
          <p>{error || '上游没有返回详情'}</p>
          <div className={styles.errorActions}>
            <Button onClick={() => setReloadKey((value) => value + 1)}>
              重试
            </Button>
            <Button variant="secondary" onClick={back}>
              返回上一页
            </Button>
          </div>
        </div>
      </PageContainer>
    );
  }

  const toggleFavorite = async () => {
    if (favBusy) return;
    setFavBusy(true);
    const next = !favorite;
    try {
      if (next) {
        addMangaFavorite({
          albumId: album.id,
          title: album.title,
          cover: album.cover,
          coverPath: album.coverPath,
          author: album.authors.join(' / '),
          category: album.tags[0] ?? '',
          categorySub: '',
        });
      } else {
        removeMangaFavorite(album.id);
      }
      setFavorite(next);
      setNotice(next ? '已加入本站收藏' : '已取消收藏');
      if (manga.writeback && manga.jm.status === 'linked') {
        try {
          await writebackJmFavorite(album.id, next);
          setNotice(
            next
              ? '已加入本站收藏，并同步到 JM 云端'
              : '已取消收藏，并同步到 JM 云端',
          );
        } catch (reason) {
          setNotice(
            `${next ? '已加入本站收藏' : '已取消收藏'}；JM 云端写回失败：${
              reason instanceof Error ? reason.message : '请稍后重试'
            }`,
          );
        }
      }
    } finally {
      setFavBusy(false);
    }
  };

  const readTarget = continueChapter
    ? `/manga/${album.id}/read/${continueChapter.id}`
    : '';

  return (
    <PageContainer className={styles.page}>
      <button type="button" className={styles.back} onClick={back}>
        <ArrowLeft size={15} />
        返回上一页
      </button>

      <section className={styles.hero}>
        <div className={styles.cover}>
          {album.cover ? (
            <img src={album.cover} alt={album.title} />
          ) : (
            <div className={styles.coverFallback}>{album.title.slice(0, 1)}</div>
          )}
          <span className={styles.jmBadge}>JM{album.id}</span>
        </div>
        <div className={styles.info}>
          <div className={styles.head}>
            <span className={styles.kicker}>MANGA / 漫画详情</span>
            <h1>{album.title}</h1>
          </div>
          <div className={styles.body}>
          <div className={styles.metaRow}>
            {album.authors.length ? (
              <span>
                <UserRound size={13} />
                {album.authors.join(' / ')}
              </span>
            ) : null}
            <span>
              <BookOpen size={13} />
              共 {chapters.length} 话
            </span>
            {album.category ? (
              <span>
                <Layers size={13} />
                {album.category}
              </span>
            ) : null}
            {album.addTime ? (
              <span>
                <CalendarDays size={13} />
                收录于 {formatRelativeTime(album.addTime)}
              </span>
            ) : null}
            <button
              type="button"
              className={styles.copyId}
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(`JM${album.id}`)
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1600);
                  })
                  .catch(() => setNotice('复制失败，请手动记下 JM 号'));
              }}
            >
              JM{album.id}
              <Copy size={11} />
              {copied ? '已复制' : ''}
            </button>
          </div>
          <div className={styles.stats}>
            <span>
              <Eye size={14} />
              {formatPlayCount(album.stats.views) || 0} 阅读
            </span>
            <span>
              <Heart size={14} />
              {formatPlayCount(album.stats.likes) || 0}
            </span>
            <span>
              <MessageSquare size={14} />
              {formatPlayCount(album.stats.comments) || 0}
            </span>
            <span>
              <Star size={14} />
              {album.stats.photos} 页
            </span>
          </div>
          {album.tags.length ? (
            <div className={styles.tags}>
              {album.tags.slice(0, 12).map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          ) : null}
          {album.description ? (
            <div className={styles.descBlock}>
              <p
                className={`${styles.description} ${
                  descExpanded ? styles.descriptionOpen : ''
                }`}
              >
                {album.description}
              </p>
              {album.description.length > 140 ? (
                <button
                  type="button"
                  className={styles.descToggle}
                  onClick={() => setDescExpanded((value) => !value)}
                >
                  {descExpanded ? '收起简介' : '展开简介'}
                  {descExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
              ) : null}
            </div>
          ) : (
            <p className={styles.descriptionEmpty}>JM 上游没有提供简介。</p>
          )}
          <div className={styles.actions}>
            {readTarget ? (
              <Link
                to={readTarget}
                state={detailLinkState(origin)}
                className={styles.readLink}
              >
                <BookOpen size={16} />
                {history?.chapterId ? '继续阅读' : '开始阅读'}
              </Link>
            ) : null}
            <Button
              variant={favorite ? 'primary' : 'secondary'}
              icon={<Star size={15} fill={favorite ? 'currentColor' : 'none'} />}
              disabled={favBusy}
              onClick={() => void toggleFavorite()}
            >
              {favorite ? '已收藏' : '收藏'}
            </Button>
          </div>
          {notice ? <p className={styles.notice}>{notice}</p> : null}
          {history ? (
            <p className={styles.historyHint}>
              上次看到 {history.chapterName || '某一话'}
              {history.total > 0 ? ` · 第 ${history.page + 1}/${history.total} 页` : ''}
            </p>
          ) : null}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <header className={styles.sectionHead}>
          <div>
            <span className={styles.sectionKicker}>CHAPTERS</span>
            <h2>章节</h2>
          </div>
          <div className={styles.sectionActions}>
            <span>
              {chapters.length} 话
              {!album.series.length ? ' · 单行本' : ''}
            </span>
            <Button
              variant="secondary"
              size="sm"
              icon={<ArrowUpDown size={13} />}
              onClick={() =>
                setChapterOrder((value) => (value === 'asc' ? 'desc' : 'asc'))
              }
            >
              {chapterOrder === 'asc' ? '正序' : '倒序'}
            </Button>
          </div>
        </header>
        <ChapterGrid
          chapters={orderedChapters}
          watchedId={history?.chapterId ?? ''}
          order={chapterOrder}
          albumId={album.id}
          origin={origin}
        />
        {!album.series.length ? (
          <p className={styles.singleHint}>
            这是 JM 单行本，全部内容都在第 1 话里，点上面的章节或「开始阅读」即可。
          </p>
        ) : null}
      </section>

      {album.related.length ? (
        <section className={styles.section}>
          <header className={styles.sectionHead}>
            <div>
              <span className={styles.sectionKicker}>RELATED</span>
              <h2>相关推荐</h2>
            </div>
          </header>
          <MangaGrid items={album.related} limit={12} />
        </section>
      ) : null}
    </PageContainer>
  );
}
