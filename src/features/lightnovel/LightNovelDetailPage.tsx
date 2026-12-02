import clsx from 'clsx';
import {
  ArrowLeft,
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  FileText,
  List,
  Package,
  Play,
  Search,
  Sparkles,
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
import { getLightNovelBook, getLightNovelDirectory } from './api';
import { libraryIdForCategory } from './constants';
import { formatLightNovelWordCount } from './format';
import {
  LightNovelAuthorDialog,
  LightNovelDownloadDialog,
  LightNovelRelatedRows,
  LightNovelReviewDialog,
  LightNovelReviewsSection,
} from './LightNovelDetailExtras';
import { readLightNovelProgress } from './progress';
import type { LightNovelDetail, LightNovelDirectory } from './types';
import detailStyles from '../novel/NovelDetailPage.module.css';
import styles from './LightNovelDetail.module.css';

const EMPTY_CHAPTERS: LightNovelDirectory['chapters'] = [];

function DetailSkeleton() {
  return (
    <div className={detailStyles.skeletonHero} aria-hidden="true">
      <Skeleton className={detailStyles.skeletonCover} />
      <div className={detailStyles.skeletonInfo}>
        <Skeleton style={{ width: '46%', height: 34 }} />
        <Skeleton style={{ width: '26%', height: 14, marginTop: 12 }} />
        <Skeleton style={{ width: '70%', height: 14, marginTop: 22 }} />
        <Skeleton style={{ width: '62%', height: 14, marginTop: 8 }} />
        <Skeleton style={{ width: '100%', height: 70, marginTop: 24 }} />
      </div>
    </div>
  );
}

export function LightNovelDetailPage() {
  const { aid = '' } = useParams();
  const id = Number(aid);
  const navigate = useNavigate();
  const { user } = useSiteAuth();
  const [detail, setDetail] = useState<LightNovelDetail | null>(null);
  const [directory, setDirectory] = useState<LightNovelDirectory | null>(null);
  const [detailError, setDetailError] = useState('');
  const [directoryError, setDirectoryError] = useState('');
  const [loading, setLoading] = useState(true);
  const [abstractOpen, setAbstractOpen] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [filter, setFilter] = useState('');
  const [openVolumes, setOpenVolumes] = useState<Record<string, boolean>>({});
  const [onShelf, setOnShelf] = useState(() =>
    Number.isInteger(id) && id > 0 ? isOnShelf('lightnovel', String(id)) : false,
  );
  const [authorOpen, setAuthorOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [reviewRid, setReviewRid] = useState<number | null>(null);
  const [downloadTarget, setDownloadTarget] = useState<{
    type: string;
    label: string;
  } | null>(null);

  useDocumentTitle(detail?.title || '轻小说详情');

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setDetail(null);
    setDirectory(null);
    setDetailError('');
    setDirectoryError('');
    setFilter('');
    setCoverFailed(false);
    setOpenVolumes({});
    setAuthorOpen(false);
    setReviewsOpen(false);
    setReviewRid(null);
    setDownloadTarget(null);
    getLightNovelBook(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setDetailError(
            reason instanceof Error ? reason.message : '详情加载失败',
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    getLightNovelDirectory(id, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return;
        setDirectory(value);
        setOpenVolumes(
          Object.fromEntries(value.volumes.map((volume) => [volume.id, true])),
        );
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setDirectoryError(
            reason instanceof Error ? reason.message : '目录加载失败',
          );
        }
      });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) return;
    const sync = () => setOnShelf(isOnShelf('lightnovel', String(id)));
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
  }, [id]);

  const progress = useMemo(
    () => (Number.isInteger(id) && id > 0 ? readLightNovelProgress(id) : null),
    [id],
  );
  const chapters = directory?.chapters ?? EMPTY_CHAPTERS;
  const progressChapter = progress
    ? chapters.find((chapter) => chapter.id === progress.chapterId)
    : undefined;
  const startChapter = progressChapter ?? chapters[0] ?? null;
  const startHref =
    startChapter && Number.isInteger(id)
      ? `/lightnovel/${id}/read/${startChapter.id}`
      : '';

  const filteredChapters = useMemo(() => {
    const keyword = filter.trim().toLowerCase();
    if (!keyword) return [];
    return chapters.filter((chapter) =>
      chapter.title.toLowerCase().includes(keyword),
    );
  }, [chapters, filter]);

  const goBack = useDetailBack('/browse?type=lightnovel');
  const playOrigin = useDetailOrigin();

  const handleShelf = () => {
    if (!detail || !Number.isInteger(id)) return;
    if (onShelf) {
      removeFromShelf('lightnovel', String(id));
      return;
    }
    if (!user) {
      navigate(
        `/login?redirect=${encodeURIComponent(`/lightnovel/${id}`)}`,
      );
      return;
    }
    addToShelf({
      mediaType: 'lightnovel',
      id: String(id),
      title: detail.title,
      author: detail.author,
      cover: detail.cover,
      category: detail.category,
    });
  };

  if (!Number.isInteger(id) || id <= 0) {
    return (
      <PageContainer>
        <ErrorState title="没找到这本书" message="链接里缺少作品编号。" />
      </PageContainer>
    );
  }

  if (loading && !detail) {
    return (
      <PageContainer className={detailStyles.page}>
        <DetailSkeleton />
      </PageContainer>
    );
  }

  if (detailError && !detail) {
    return (
      <PageContainer className={detailStyles.page}>
        <ErrorState
          title="这本书暂时打不开"
          message={detailError}
          onRetry={() => window.location.reload()}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer className={detailStyles.page}>
      <nav className={detailStyles.crumbs} aria-label="面包屑">
        <button type="button" onClick={goBack}>
          <ArrowLeft size={14} />
          返回上一页
        </button>
        <span>/</span>
        <span>{detail?.category || '轻小说'}</span>
      </nav>

      <section className={detailStyles.hero}>
        <div className={detailStyles.posterColumn}>
          <div className={clsx(detailStyles.poster, 'corner-ticks')}>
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
          <div className={detailStyles.posterMeta}>
            <span>{detail?.status || '状态未知'}</span>
            <span>
              {formatLightNovelWordCount(detail?.wordCount ?? '') ||
                '字数未知'}
            </span>
          </div>
        </div>

        <div className={detailStyles.info}>
          <div className={detailStyles.infoHead}>
            <span className={detailStyles.kicker}>LIGHT NOVEL</span>
            <h1 className={detailStyles.title}>
              {detail?.title || '未命名作品'}
            </h1>
            <p className={detailStyles.author}>
              {detail?.author && detail.author !== '佚名' ? (
                <button
                  type="button"
                  className={styles.authorButton}
                  onClick={() => setAuthorOpen(true)}
                >
                  {detail.author}
                  <ChevronRight size={13} />
                </button>
              ) : (
                detail?.author || '佚名'
              )}
            </p>
            <div className={detailStyles.badges}>
              {detail?.category && (
                <Badge tone="sakura">{detail.category}</Badge>
              )}
              {detail?.status && (
                <Badge tone={detail.status === '已完结' ? 'ink' : 'accent'}>
                  {detail.status}
                </Badge>
              )}
              {detail?.wordCount && (
                <Badge>{formatLightNovelWordCount(detail.wordCount)}</Badge>
              )}
              {detail?.anime && (
                <Badge tone="gold">
                  <Sparkles size={11} />
                  动画化
                </Badge>
              )}
            </div>
          </div>

          <div className={detailStyles.infoBody}>
            {detail?.tags && detail.tags.length > 0 && (
              <div className={detailStyles.tags}>
                {detail.tags.slice(0, 8).map((tag) => (
                  <span key={tag} className={detailStyles.tag}>
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <p
              className={clsx(
                detailStyles.abstract,
                abstractOpen && detailStyles.abstractOpen,
              )}
            >
              {detail?.intro || '这本书还没有简介。'}
            </p>
            {detail?.intro && detail.intro.length > 110 && (
              <button
                type="button"
                className={detailStyles.expand}
                onClick={() => setAbstractOpen((value) => !value)}
              >
                {abstractOpen ? '收起简介' : '展开简介'}
                {abstractOpen ? (
                  <ChevronUp size={14} />
                ) : (
                  <ChevronDown size={14} />
                )}
              </button>
            )}

            <div className={detailStyles.actions}>
              {startHref ? (
                <Link
                  to={startHref}
                  state={detailLinkState(playOrigin)}
                  className={buttonClassName(
                    'primary',
                    'md',
                    detailStyles.readButton,
                  )}
                >
                  <Play size={16} />
                  {progressChapter ? '继续阅读' : '开始阅读'}
                </Link>
              ) : (
                <span className={detailStyles.waiting}>
                  <BookOpen size={16} />
                  目录加载中…
                </span>
              )}
              <button
                type="button"
                className={clsx(
                  buttonClassName('secondary', 'md'),
                  detailStyles.shelfButton,
                )}
                data-on-shelf={onShelf}
                aria-pressed={onShelf}
                disabled={!detail}
                onClick={handleShelf}
              >
                {onShelf ? (
                  <BookmarkCheck size={16} />
                ) : (
                  <BookmarkPlus size={16} />
                )}
                {onShelf ? '已在书架' : '加入书架'}
              </button>
              {detail?.latestChapterId && (
                <Link
                  to={`/lightnovel/${id}/read/${detail.latestChapterId}`}
                  state={detailLinkState(playOrigin)}
                  className={detailStyles.originalLink}
                >
                  最新章节
                </Link>
              )}
              {progressChapter && (
                <span className={detailStyles.progressHint}>
                  上次读到：{progressChapter.title}
                  {progress && progress.fraction > 0.02
                    ? ` · ${Math.round(progress.fraction * 100)}%`
                    : ''}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {detail?.downloads && detail.downloads.length > 0 && (
        <section className={styles.downloads}>
          <header className={styles.downloadHead}>
            <div>
              <span className={styles.eyebrow}>EBOOK</span>
              <h2>
                <Download size={18} />
                电子书下载
              </h2>
            </div>
          </header>
          <div className={styles.downloadGrid}>
            {detail.downloads.map((item) => (
              <button
                key={item.type}
                type="button"
                className={styles.downloadCard}
                onClick={() =>
                  setDownloadTarget({ type: item.type, label: item.label })
                }
              >
                <span className={styles.downloadIcon}>
                  {item.type === 'jar' ? (
                    <Package size={16} />
                  ) : item.type === 'umd' ? (
                    <BookOpen size={16} />
                  ) : (
                    <FileText size={16} />
                  )}
                </span>
                <strong>{item.label}</strong>
                <span>点击获取下载链接</span>
              </button>
            ))}
          </div>
          <p className={styles.downloadNote}>
            链接由后台已登录的文库8 服务账号代为读取，不会暴露账号；下载直接走文库8 官方服务器，本站不保存电子书文件。
          </p>
        </section>
      )}

      <section className={detailStyles.chapters}>
        <header className={detailStyles.chaptersHead}>
          <div>
            <span className={detailStyles.kicker}>CONTENTS</span>
            <h2>
              <List size={18} />
              目录
              {chapters.length > 0 && <small>共 {chapters.length} 章</small>}
            </h2>
          </div>
          <div className={detailStyles.chapterTools}>
            <label className={detailStyles.filter}>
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
          <p className={detailStyles.chapterError}>{directoryError}</p>
        )}

        {!directoryError && chapters.length === 0 && (
          <EmptyState
            title="目录还没出来"
            description="稍后再试，或者返回分类换一本。"
          />
        )}

        {filter && filteredChapters.length === 0 && (
          <p className={detailStyles.chapterError}>没有匹配的章节。</p>
        )}

        {filter && filteredChapters.length > 0 && (
          <ol className={styles.chapterList}>
            {filteredChapters.map((chapter, chapterIndex) => (
              <li key={chapter.id}>
                <Link
                  to={`/lightnovel/${id}/read/${chapter.id}`}
                  state={detailLinkState(playOrigin)}
                  className={clsx(
                    styles.chapter,
                    progressChapter?.id === chapter.id &&
                      styles.chapterActive,
                  )}
                >
                  <span className={styles.chapterIndex}>
                    {String(chapterIndex + 1).padStart(3, '0')}
                  </span>
                  <span className={styles.chapterTitle}>
                    {chapter.title}
                  </span>
                  <span className={styles.chapterMark}>
                    {chapter.volume}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}

        {!filter &&
          directory?.volumes.map((volume) => {
            const open = openVolumes[volume.id] ?? true;
            return (
              <div key={volume.id} className={styles.volume}>
                <button
                  type="button"
                  className={styles.volumeHead}
                  aria-expanded={open}
                  onClick={() =>
                    setOpenVolumes((current) => ({
                      ...current,
                      [volume.id]: !open,
                    }))
                  }
                >
                  <span>{volume.title}</span>
                  <small>{volume.chapters.length} 章</small>
                  <ChevronDown
                    size={16}
                    className={clsx(styles.volumeChevron, open && styles.volumeChevronOpen)}
                  />
                </button>
                {open && (
                  <ol className={styles.chapterList}>
                    {volume.chapters.map((chapter, chapterIndex) => (
                      <li key={chapter.id}>
                        <Link
                          to={`/lightnovel/${id}/read/${chapter.id}`}
                          state={detailLinkState(playOrigin)}
                          className={clsx(
                            styles.chapter,
                            progressChapter?.id === chapter.id &&
                              styles.chapterActive,
                          )}
                        >
                          <span className={styles.chapterIndex}>
                            {String(chapterIndex + 1).padStart(3, '0')}
                          </span>
                          <span className={styles.chapterTitle}>
                            {chapter.title}
                          </span>
                          {progressChapter?.id === chapter.id && (
                            <span className={styles.chapterMark}>
                              上次读到
                            </span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
      </section>

      {detail && (
        <LightNovelRelatedRows
          classId={libraryIdForCategory(detail.category)}
          tag={detail.tags[0] ?? ''}
          aid={id}
        />
      )}

      {detail && (
        <LightNovelReviewsSection
          aid={id}
          onOpenAll={() => {
            setReviewRid(null);
            setReviewsOpen(true);
          }}
          onOpenThread={(rid) => {
            setReviewRid(rid);
            setReviewsOpen(true);
          }}
        />
      )}

      {downloadTarget && (
        <LightNovelDownloadDialog
          aid={id}
          type={downloadTarget.type}
          label={downloadTarget.label}
          onClose={() => setDownloadTarget(null)}
        />
      )}

      {authorOpen && detail?.author && (
        <LightNovelAuthorDialog
          name={detail.author}
          onClose={() => setAuthorOpen(false)}
        />
      )}

      {reviewsOpen && (
        <LightNovelReviewDialog
          aid={id}
          initialRid={reviewRid}
          onClose={() => setReviewsOpen(false)}
        />
      )}
    </PageContainer>
  );
}
