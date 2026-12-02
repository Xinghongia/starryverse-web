import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Headphones,
  List,
  Play,
  Search,
  Star,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PageContainer } from '../../components/layout/PageContainer';
import { Badge } from '../../components/ui/Badge';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getBookDetail } from '../../lib/fanqie/api';
import type {
  FanqieBookDetail,
  FanqieChapter,
  FanqieDirectory,
} from '../../lib/fanqie/types';
import { formatPlayCount, formatScore } from '../../lib/format/number';
import {
  detailLinkState,
  useDetailBack,
  useDetailOrigin,
} from '../../lib/navigation/detail-back';
import {
  SHELF_EVENT,
  SHELF_STORAGE_KEY,
  addToShelf,
  isOnShelf,
  removeFromShelf,
} from '../../lib/shelf/shelf';
import { readAudioProgress } from '../audio/progress';
import { BookReviews } from './components/BookReviews';
import { loadDirectoryCached } from './directory-cache';
import { readProgress } from './progress';
import styles from './NovelDetailPage.module.css';

const EMPTY_CHAPTERS: FanqieChapter[] = [];

function statusLabel(status: number): string {
  if (status === 0) return '完结';
  if (status === 1) return '连载中';
  if (status === 4) return '停更';
  return '';
}

function DetailSkeleton() {
  return (
    <div className={styles.skeletonHero} aria-hidden="true">
      <Skeleton className={styles.skeletonCover} />
      <div className={styles.skeletonInfo}>
        <Skeleton style={{ width: '46%', height: 34 }} />
        <Skeleton style={{ width: '26%', height: 14, marginTop: 12 }} />
        <Skeleton style={{ width: '70%', height: 14, marginTop: 22 }} />
        <Skeleton style={{ width: '62%', height: 14, marginTop: 8 }} />
        <Skeleton style={{ width: '100%', height: 70, marginTop: 24 }} />
      </div>
    </div>
  );
}

export function NovelDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user: siteUser } = useSiteAuth();
  const [detail, setDetail] = useState<FanqieBookDetail | null>(null);
  const [directory, setDirectory] = useState<FanqieDirectory | null>(null);
  const [detailError, setDetailError] = useState('');
  const [directoryError, setDirectoryError] = useState('');
  const [loading, setLoading] = useState(true);
  const [abstractOpen, setAbstractOpen] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [filter, setFilter] = useState('');
  const [sortDesc, setSortDesc] = useState(false);

  useDocumentTitle(detail?.title || '小说详情');

  // 换书时需要先清空上一本的状态，这是外部数据同步。
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setDetail(null);
    setDirectory(null);
    setDetailError('');
    setDirectoryError('');
    setFilter('');
    setSortDesc(false);
    setCoverFailed(false);

    getBookDetail(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setDetailError(reason instanceof Error ? reason.message : '详情加载失败');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    loadDirectoryCached(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDirectory(value);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setDirectoryError(reason instanceof Error ? reason.message : '目录加载失败');
        }
      });

    return () => controller.abort();
  }, [id]);

  const isAudio = detail?.isAudio ?? false;
  const audioProgress = useMemo(() => readAudioProgress(id), [id]);
  const readingProgress = useMemo(() => readProgress(id), [id]);
  const progress = isAudio ? audioProgress : readingProgress;
  const shelfType = isAudio ? 'audio' : 'novel';
  const [onShelf, setOnShelf] = useState(() => isOnShelf('novel', id));

  useEffect(() => {
    if (!id) return;
    const sync = () => setOnShelf(isOnShelf(shelfType, id));
    const onStorage = (event: StorageEvent) => {
      if (event.key === SHELF_STORAGE_KEY || event.key === null) sync();
    };
    sync();
    window.addEventListener(SHELF_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SHELF_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [id, shelfType]);

  const handleShelf = () => {
    if (!detail) return;
    if (onShelf) {
      removeFromShelf(shelfType, id);
      return;
    }
    if (!siteUser) {
      navigate(`/login?redirect=${encodeURIComponent(`/novel/${id}`)}`);
      return;
    }
    addToShelf({
      mediaType: shelfType,
      id,
      title: detail.title,
      author: detail.author,
      cover: detail.cover,
      category: detail.category,
    });
  };

  const chapters = directory?.chapters ?? EMPTY_CHAPTERS;
  const filteredChapters = useMemo(() => {
    const keyword = filter.trim().toLowerCase();
    const list = keyword
      ? chapters.filter(
          (chapter) =>
            chapter.title.toLowerCase().includes(keyword) ||
            chapter.id.includes(keyword),
        )
      : chapters;
    return sortDesc ? [...list].reverse() : list;
  }, [chapters, filter, sortDesc]);
  const progressChapter = progress
    ? chapters.find((chapter) => chapter.id === progress.chapterId)
    : undefined;
  const startChapter = progressChapter ?? chapters[0];
  const listenHref = `/novel/${id}/listen`;
  const startHref = isAudio
    ? listenHref
    : startChapter
      ? `/novel/${id}/read/${startChapter.id}`
      : '';
  const status = detail ? statusLabel(detail.creationStatus) : '';
  const score = detail ? formatScore(Number(detail.score)) : '';
  const words = detail ? formatPlayCount(detail.wordNumber) : '';
  const readCount =
    detail?.subInfo || (detail ? formatPlayCount(Number(detail.readCount)) : '');
  const serialLabel = detail?.serialCount
    ? `${detail.serialCount} 章`
    : '目录待加载';
  const readLabel =
    readCount &&
    readCount.replace(/\s+/g, '') !== serialLabel.replace(/\s+/g, '')
      ? readCount
      : '';
  const primaryLabel = isAudio
    ? progressChapter
      ? '继续收听'
      : '开始收听'
    : progressChapter
      ? '继续阅读'
      : '开始阅读';

  const goBack = useDetailBack('/browse?type=novel');
  const playOrigin = useDetailOrigin();

  if (!id) {
    return (
      <PageContainer>
        <ErrorState title="没找到这本书" message="链接里缺少作品编号。" />
      </PageContainer>
    );
  }

  if (loading && !detail) {
    return (
      <PageContainer className={styles.page}>
        <DetailSkeleton />
      </PageContainer>
    );
  }

  if (detailError && !detail) {
    return (
      <PageContainer className={styles.page}>
        <ErrorState
          title="这本书暂时打不开"
          message={detailError}
          onRetry={() => window.location.reload()}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer className={styles.page}>
      <nav className={styles.crumbs} aria-label="面包屑">
        <button type="button" onClick={goBack}>
          <ArrowLeft size={14} />
          返回上一页
        </button>
        <span>/</span>
        <span>{detail?.category || '小说'}</span>
      </nav>

      <section className={styles.hero}>
        <div className={styles.posterColumn}>
          <div className={clsx(styles.poster, 'corner-ticks')}>
            {detail?.cover && !coverFailed ? (
              <img
                src={detail.cover}
                alt=""
                onError={() => setCoverFailed(true)}
              />
            ) : (
              <span>{detail?.title?.slice(0, 1) || '书'}</span>
            )}
          </div>
          <div className={styles.posterMeta}>
            <span>{serialLabel}</span>
            {readLabel && <span>{readLabel}</span>}
          </div>
        </div>

        <div className={styles.info}>
          <div className={styles.infoHead}>
            <span className={styles.kicker}>NOVEL FILE</span>
            <h1 className={styles.title}>{detail?.title || '未命名作品'}</h1>
            <p className={styles.author}>
              {detail?.authorId ? (
                <Link
                  to={`/author/${detail.authorId}`}
                  className={styles.authorLink}
                >
                  {detail.author || '佚名'}
                  <ChevronRight size={13} />
                </Link>
              ) : (
                detail?.author || '佚名'
              )}
            </p>

            <div className={styles.badges}>
              {detail?.category && <Badge tone="sakura">{detail.category}</Badge>}
              {detail?.isAudio && <Badge tone="gold">听书</Badge>}
              {status && (
                <Badge tone={detail?.creationStatus === 0 ? 'ink' : 'accent'}>
                  {status}
                </Badge>
              )}
              {words && <Badge>{words}字</Badge>}
              {score && (
                <Badge tone="gold">
                  <Star size={11} />
                  {score}
                </Badge>
              )}
            </div>
          </div>

          <div className={styles.infoBody}>
            {detail?.tags && detail.tags.length > 0 && (
              <div className={styles.tags}>
                {detail.tags.slice(0, 6).map((tag) => (
                  <span key={tag} className={styles.tag}>
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <p
              className={clsx(
                styles.abstract,
                abstractOpen && styles.abstractOpen,
              )}
            >
              {detail?.abstract || '这本书还没有简介。'}
            </p>
            {detail?.abstract && detail.abstract.length > 110 && (
              <button
                type="button"
                className={styles.expand}
                onClick={() => setAbstractOpen((value) => !value)}
              >
                {abstractOpen ? '收起简介' : '展开简介'}
                {abstractOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            )}

            <div className={styles.actions}>
              {startHref ? (
                <Link
                  to={startHref}
                  state={detailLinkState(playOrigin)}
                  className={buttonClassName('primary', 'md', styles.readButton)}
                >
                  {isAudio ? <Headphones size={16} /> : <Play size={16} />}
                  {primaryLabel}
                </Link>
              ) : (
                <span className={styles.waiting}>
                  <BookOpen size={16} />
                  目录加载中…
                </span>
              )}
              {!isAudio && (
                <Link
                  to={listenHref}
                  state={detailLinkState(playOrigin)}
                  className={buttonClassName('secondary', 'md', styles.shelfButton)}
                >
                  <Headphones size={16} />
                  听书
                </Link>
              )}
              <button
                type="button"
                className={clsx(
                  buttonClassName('secondary', 'md'),
                  styles.shelfButton,
                )}
                data-on-shelf={onShelf}
                aria-pressed={onShelf}
                disabled={!detail}
                onClick={handleShelf}
              >
                {onShelf ? <BookmarkCheck size={16} /> : <BookmarkPlus size={16} />}
                {onShelf ? '已在书架' : '加入书架'}
              </button>
              {isAudio && detail?.originalBookId && (
                <Link
                  to={`/novel/${detail.originalBookId}`}
                  className={styles.originalLink}
                >
                  原著小说
                  <ChevronRight size={13} />
                </Link>
              )}
              {progressChapter && (
                <span className={styles.progressHint}>
                  {isAudio ? '上次听到' : '上次读到'}：{progressChapter.title}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      <BookReviews bookId={id} />

      <section className={styles.chapters}>
        <header className={styles.chaptersHead}>
          <div>
            <span className={styles.kicker}>CONTENTS</span>
            <h2>
              <List size={18} />
              目录
              {chapters.length > 0 && <small>共 {chapters.length} 章</small>}
            </h2>
          </div>
          <div className={styles.chapterTools}>
            <div className={styles.sortGroup} role="group" aria-label="章节排序">
              <button
                type="button"
                className={styles.sortButton}
                data-active={!sortDesc}
                aria-pressed={!sortDesc}
                onClick={() => setSortDesc(false)}
              >
                <ArrowUpNarrowWide size={13} />
                正序
              </button>
              <button
                type="button"
                className={styles.sortButton}
                data-active={sortDesc}
                aria-pressed={sortDesc}
                onClick={() => setSortDesc(true)}
              >
                <ArrowDownWideNarrow size={13} />
                倒序
              </button>
            </div>
            <label className={styles.filter}>
              <Search size={14} />
              <input
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="搜章节名"
                aria-label="搜索章节"
              />
            </label>
          </div>
        </header>

        {directoryError && (
          <p className={styles.chapterError}>{directoryError}</p>
        )}

        {!directoryError && chapters.length === 0 && (
          <EmptyState title="目录还没出来" description="稍后再试，或者返回书库换一本。" />
        )}

        {filteredChapters.length > 0 && (
          <ol className={styles.chapterList}>
            {filteredChapters.map((chapter) => (
              <li key={chapter.id}>
                <Link
                  to={
                    isAudio
                      ? `/novel/${id}/listen?chapter=${chapter.id}`
                      : `/novel/${id}/read/${chapter.id}`
                  }
                  state={detailLinkState(playOrigin)}
                  className={clsx(
                    styles.chapter,
                    progressChapter?.id === chapter.id && styles.chapterActive,
                  )}
                >
                  <span className={styles.chapterIndex}>
                    {String(chapter.index + 1).padStart(3, '0')}
                  </span>
                  <span className={styles.chapterTitle}>{chapter.title}</span>
                  {progressChapter?.id === chapter.id && (
                    <span className={styles.chapterMark}>
                      {isAudio ? '上次听到' : '上次读到'}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        )}

        {filter && filteredChapters.length === 0 && (
          <p className={styles.chapterError}>没有匹配的章节。</p>
        )}
      </section>
    </PageContainer>
  );
}
