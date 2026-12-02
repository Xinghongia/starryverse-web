import {
  ChevronLeft,
  ChevronRight,
  Download,
  MessageCircle,
  MessagesSquare,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import motion from '../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../components/motion/stagger';
import { Avatar } from '../../components/ui/Avatar';
import { CursorPagination } from '../../components/ui/CursorPagination';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { NovelGridSkeleton } from '../novel/NovelGridSkeleton';
import {
  getLightNovelAuthor,
  getLightNovelDownloadPage,
  getLightNovelList,
  getLightNovelRank,
  getLightNovelReviewThread,
  getLightNovelReviews,
} from './api';
import { LightNovelBookGrid } from './LightNovelBookGrid';
import type {
  LightNovelBook,
  LightNovelDownloadPage,
  LightNovelPage,
  LightNovelReviewPost,
  LightNovelReviewThread,
  LightNovelReviewThreadDetail,
} from './types';
import styles from './LightNovelDetail.module.css';

function errorText(reason: unknown, fallback: string): string {
  return reason instanceof Error ? reason.message : fallback;
}

/* ---------------------------------- 相关推荐 --------------------------------- */

function RelatedBooksRow({
  title,
  eyebrow,
  classId,
  tag,
  excludeAid,
  moreHref,
}: {
  title: string;
  eyebrow: string;
  classId?: string;
  tag?: string;
  excludeAid: number;
  moreHref: string;
}) {
  const [books, setBooks] = useState<LightNovelBook[]>([]);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const fillSession = useRef(0);
  const fillRef = useRef({
    loading: false,
    page: 0,
    totalPages: 1,
    seen: new Set<number>([excludeAid]),
    done: false,
  });

  const loadPage = useCallback(
    async (page: number, signal?: AbortSignal): Promise<LightNovelPage> => {
      if (tag) return getLightNovelList({ tag, page }, signal);
      return getLightNovelRank(
        { sort: 'allvisit', classId, page },
        signal,
      );
    },
    [classId, tag],
  );

  useEffect(() => {
    if (!tag && !classId) {
      // oxlint-disable-next-line react/set-state-in-effect
      setStatus('error');
      return;
    }
    const controller = new AbortController();
    fillSession.current += 1;
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setBooks([]);
    fillRef.current = {
      loading: false,
      page: 0,
      totalPages: 1,
      seen: new Set<number>([excludeAid]),
      done: false,
    };
    loadPage(1, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const fresh = result.books.filter((book) => book.aid !== excludeAid);
        setBooks(fresh);
        fillRef.current = {
          loading: false,
          page: result.page,
          totalPages: result.totalPages,
          seen: new Set([excludeAid, ...fresh.map((book) => book.aid)]),
          done: result.page >= result.totalPages,
        };
        setStatus('success');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, [classId, excludeAid, loadPage, tag]);

  const fill = useCallback(
    async (missing: number) => {
      const state = fillRef.current;
      const session = fillSession.current;
      if (state.loading || state.done) return;
      state.loading = true;
      try {
        let need = missing;
        let attempts = 0;
        while (need > 0 && !state.done && attempts < 3) {
          const nextPage = state.page + 1;
          if (nextPage > state.totalPages) {
            state.done = true;
            break;
          }
          attempts += 1;
          const result = await loadPage(nextPage);
          if (fillSession.current !== session) return;
          state.page = result.page;
          state.totalPages = result.totalPages;
          if (result.page >= result.totalPages) state.done = true;
          const fresh = result.books
            .filter((book) => !state.seen.has(book.aid))
            .slice(0, need);
          for (const book of fresh) state.seen.add(book.aid);
          if (fresh.length) {
            need -= fresh.length;
            setBooks((previous) => [...previous, ...fresh]);
          }
          if (!result.books.length) state.done = true;
        }
      } catch {
        // 补位失败就留白，不影响推荐本身。
      } finally {
        state.loading = false;
      }
    },
    [loadPage],
  );

  if (status === 'error' || (status === 'success' && books.length === 0)) {
    return null;
  }

  return (
    <section className={styles.related}>
      <header className={styles.relatedHead}>
        <div>
          <span className={styles.eyebrow}>{eyebrow}</span>
          <h2>{title}</h2>
        </div>
        <Link to={moreHref} className={styles.moreLink}>
          更多
          <ChevronRight size={14} />
        </Link>
      </header>
      {status === 'loading' ? (
        <NovelGridSkeleton count={8} />
      ) : (
        <LightNovelBookGrid books={books} onMissing={fill} />
      )}
    </section>
  );
}

export function LightNovelRelatedRows({
  classId,
  tag,
  aid,
}: {
  classId: string;
  tag: string;
  aid: number;
}) {
  return (
    <>
      {classId && (
        <RelatedBooksRow
          title="同文库推荐"
          eyebrow="SAME LIBRARY"
          classId={classId}
          excludeAid={aid}
          moreHref={`/browse?type=lightnovel&lnclass=${classId}`}
        />
      )}
      {tag && (
        <RelatedBooksRow
          title="同标签推荐"
          eyebrow="SAME TAG"
          tag={tag}
          excludeAid={aid}
          moreHref={`/browse?type=lightnovel&lntag=${encodeURIComponent(tag)}`}
        />
      )}
    </>
  );
}

/* ---------------------------------- 同作者作品 --------------------------------- */

export function LightNovelAuthorDialog({
  name,
  onClose,
}: {
  name: string;
  onClose: () => void;
}) {
  const [books, setBooks] = useState<LightNovelBook[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setPage(1);
  }, [name]);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    getLightNovelAuthor(name, page, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setBooks(result.books);
        setPage(result.page);
        setTotalPages(result.totalPages);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorText(reason, '作者作品加载失败'));
        setStatus('error');
      });
    return () => controller.abort();
  }, [name, page, reload]);

  return (
    <Modal
      open
      onClose={onClose}
      title={`${name || '作者'}的作品`}
      eyebrow="AUTHOR FILE"
      size="lg"
    >
      <div className={styles.dialogBody}>
        {status === 'loading' && <NovelGridSkeleton count={8} />}
        {status === 'error' && (
          <ErrorState
            title="作者作品暂时打不开"
            message={error}
            onRetry={() => setReload((value) => value + 1)}
          />
        )}
        {status === 'success' && books.length === 0 && (
          <EmptyState
            title="作者页还没有作品"
            description="文库8 暂时没有返回这位作者的其他作品。"
          />
        )}
        {status === 'success' && books.length > 0 && (
          <>
            <LightNovelBookGrid books={books} fill={false} />
            <CursorPagination
              page={page}
              pageSize={10}
              loadedCount={books.length}
              hasMore={page < totalPages}
              onPageChange={setPage}
              note="文库8 作者页每页固定 10 部。"
            />
          </>
        )}
      </div>
    </Modal>
  );
}

/* ---------------------------------- 电子书下载 --------------------------------- */

export function LightNovelDownloadDialog({
  aid,
  type,
  label,
  onClose,
}: {
  aid: number;
  type: string;
  label: string;
  onClose: () => void;
}) {
  const [page, setPage] = useState<LightNovelDownloadPage | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    getLightNovelDownloadPage(aid, type, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setPage(result);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorText(reason, '下载链接获取失败'));
        setStatus('error');
      });
    return () => controller.abort();
  }, [aid, type, reload]);

  return (
    <Modal
      open
      onClose={onClose}
      title={label}
      eyebrow="EBOOK DOWNLOAD"
      size="lg"
    >
      <div className={styles.dialogBody}>
        <p className={styles.downloadDialogNote}>
          链接由文库8 官方生成，直接指向官方下载服务器；本站只代为读取，不保存文件，也不会暴露服务账号。
        </p>

        {status === 'loading' && (
          <div className={styles.downloadEntries} aria-hidden="true">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className={styles.downloadEntrySkeleton}>
                <Skeleton style={{ width: '28%', height: 14 }} />
                <Skeleton style={{ width: '72%', height: 11, marginTop: 9 }} />
              </div>
            ))}
          </div>
        )}

        {status === 'error' && (
          <ErrorState
            title="下载链接暂时拿不到"
            message={error}
            onRetry={() => setReload((value) => value + 1)}
          />
        )}

        {status === 'success' && page && (
          <>
            {page.title && (
              <p className={styles.downloadDialogTitle}>{page.title}</p>
            )}
            <div className={styles.downloadEntries}>
              {page.entries.map((entry) => (
                <article
                  key={entry.label}
                  className={styles.downloadEntry}
                >
                  <strong>{entry.label}</strong>
                  <div className={styles.downloadLinks}>
                    {entry.links.map((link) => (
                      <a
                        key={`${entry.label}-${link.label}-${link.url}`}
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.downloadLink}
                      >
                        <Download size={13} />
                        {link.label}
                      </a>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/* ----------------------------------- 吐槽吧 ---------------------------------- */

function ReviewListSkeleton() {
  return (
    <div className={styles.reviewList} aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className={styles.reviewSkeleton}>
          <Skeleton style={{ width: '62%', height: 15 }} />
          <Skeleton style={{ width: '34%', height: 10, marginTop: 8 }} />
        </div>
      ))}
    </div>
  );
}

export function LightNovelReviewsSection({
  aid,
  onOpenAll,
  onOpenThread,
}: {
  aid: number;
  onOpenAll: () => void;
  onOpenThread: (rid: number) => void;
}) {
  const [threads, setThreads] = useState<LightNovelReviewThread[]>([]);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    getLightNovelReviews(aid, 1, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setThreads(result.threads);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorText(reason, '吐槽吧加载失败'));
        setStatus('error');
      });
    return () => controller.abort();
  }, [aid, reload]);

  return (
    <section className={styles.reviews}>
      <header className={styles.relatedHead}>
        <div>
          <span className={styles.eyebrow}>COMMUNITY</span>
          <h2>
            <MessagesSquare size={18} />
            吐槽吧
          </h2>
        </div>
        <button type="button" className={styles.moreLink} onClick={onOpenAll}>
          全部吐槽
          <ChevronRight size={14} />
        </button>
      </header>

      {status === 'loading' && <ReviewListSkeleton />}

      {status === 'error' && (
        <div className={styles.reviewError}>
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReload((value) => value + 1)}
          >
            <RefreshCw size={13} />
            重试
          </button>
        </div>
      )}

      {status === 'success' && threads.length === 0 && (
        <p className={styles.reviewEmpty}>
          还没有人吐槽，等第一个读者来占楼。
        </p>
      )}

      {status === 'success' && threads.length > 0 && (
        <div className={styles.reviewList}>
          {threads.slice(0, 6).map((thread, index) => (
            <button
              key={thread.rid}
              type="button"
              className={`${styles.reviewRow} ${motion.item}`}
              style={staggerStyle(index)}
              onClick={() => onOpenThread(thread.rid)}
            >
              <span className={styles.reviewTitle}>{thread.title}</span>
              <span className={styles.reviewMeta}>
                {thread.author || '匿名'} · {thread.updatedAt}
              </span>
              <span className={styles.reviewStats}>
                <MessageCircle size={11} />
                {thread.replies} 回复 · {thread.views} 查看
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function ReviewListPanel({
  aid,
  onOpenThread,
}: {
  aid: number;
  onOpenThread: (rid: number) => void;
}) {
  const [threads, setThreads] = useState<LightNovelReviewThread[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    getLightNovelReviews(aid, page, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setThreads(result.threads);
        setPage(result.page);
        setTotalPages(result.totalPages);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorText(reason, '吐槽列表加载失败'));
        setStatus('error');
      });
    return () => controller.abort();
  }, [aid, page, reload]);

  if (status === 'loading') return <ReviewListSkeleton />;
  if (status === 'error') {
    return (
      <ErrorState
        title="吐槽列表暂时打不开"
        message={error}
        onRetry={() => setReload((value) => value + 1)}
      />
    );
  }
  if (threads.length === 0) {
    return (
      <EmptyState
        title="还没有吐槽"
        description="文库8 的这本书还没有人开帖。"
      />
    );
  }

  return (
    <>
      <div className={styles.threadList}>
        {threads.map((thread, index) => (
          <button
            key={thread.rid}
            type="button"
            className={`${styles.threadRow} ${motion.item}`}
            style={staggerStyle(index)}
            onClick={() => onOpenThread(thread.rid)}
          >
            <span className={styles.threadTitle}>{thread.title}</span>
            <span className={styles.threadMeta}>
              {thread.author || '匿名'} · {thread.updatedAt}
            </span>
            <span className={styles.threadStats}>
              {thread.replies} 回复 · {thread.views} 查看
            </span>
          </button>
        ))}
      </div>
      <CursorPagination
        page={page}
        pageSize={20}
        loadedCount={threads.length}
        hasMore={page < totalPages}
        onPageChange={setPage}
        note="文库8 吐槽列表每页 20 帖。"
      />
    </>
  );
}

function ReviewThreadSkeleton() {
  return (
    <div className={styles.postList} aria-hidden="true">
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className={styles.postSkeleton}>
          <Skeleton style={{ width: 44, height: 44, borderRadius: 999 }} />
          <div className={styles.postSkeletonBody}>
            <Skeleton style={{ width: '32%', height: 14 }} />
            <Skeleton style={{ width: '88%', height: 11, marginTop: 10 }} />
            <Skeleton style={{ width: '72%', height: 11, marginTop: 6 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ReviewPostCard({ post }: { post: LightNovelReviewPost }) {
  const meta = [
    post.level,
    post.joinedAt ? `加入 ${post.joinedAt}` : '',
    post.experience ? `经验 ${post.experience}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <article className={styles.post}>
      <div className={styles.postUser}>
        <Avatar
          src={post.avatar || undefined}
          name={post.author}
          size={44}
          className={styles.postAvatar}
        />
        <div className={styles.postUserInfo}>
          <strong>{post.author}</strong>
          {meta && <span>{meta}</span>}
        </div>
        <span className={styles.postFloor}>#{post.floor}</span>
      </div>
      <p className={styles.postContent}>{post.content}</p>
      <span className={styles.postTime}>{post.postedAt}</span>
    </article>
  );
}

function ReviewThreadPanel({
  rid,
  onBack,
}: {
  rid: number;
  onBack: () => void;
}) {
  const [thread, setThread] = useState<LightNovelReviewThreadDetail | null>(
    null,
  );
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    getLightNovelReviewThread(rid, page, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setThread(result);
        setPage(result.page);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorText(reason, '帖子加载失败'));
        setStatus('error');
      });
    return () => controller.abort();
  }, [rid, page, reload]);

  return (
    <>
      <div className={styles.threadHead}>
        <button type="button" className={styles.backButton} onClick={onBack}>
          <ChevronLeft size={15} />
          返回列表
        </button>
        {thread && <span className={styles.threadBook}>{thread.bookTitle}</span>}
      </div>

      {thread && (
        <h3 className={styles.threadHeading}>{thread.title}</h3>
      )}

      {status === 'loading' && <ReviewThreadSkeleton />}

      {status === 'error' && (
        <ErrorState
          title="这个帖子暂时打不开"
          message={error}
          onRetry={() => setReload((value) => value + 1)}
        />
      )}

      {status === 'success' && thread && thread.posts.length === 0 && (
        <EmptyState title="帖子是空的" description="等楼主回来补内容。" />
      )}

      {status === 'success' && thread && thread.posts.length > 0 && (
        <>
          <div className={styles.postList}>
            {thread.posts.map((post, index) => (
              <div
                key={`${post.floor}-${index}`}
                className={motion.item}
                style={staggerStyle(index)}
              >
                <ReviewPostCard post={post} />
              </div>
            ))}
          </div>
          <CursorPagination
            page={page}
            pageSize={10}
            loadedCount={thread.posts.length}
            hasMore={page < thread.totalPages}
            onPageChange={setPage}
            note="文库8 帖子每页 10 楼。"
          />
        </>
      )}
    </>
  );
}

export function LightNovelReviewDialog({
  aid,
  initialRid,
  onClose,
}: {
  aid: number;
  initialRid: number | null;
  onClose: () => void;
}) {
  const [view, setView] = useState<
    { kind: 'list' } | { kind: 'thread'; rid: number }
  >(initialRid ? { kind: 'thread', rid: initialRid } : { kind: 'list' });

  return (
    <Modal
      open
      onClose={onClose}
      title={view.kind === 'thread' ? '吐槽帖子' : '吐槽吧'}
      eyebrow="BOOK REVIEWS"
      size="lg"
    >
      <div className={styles.dialogBody}>
        {view.kind === 'list' ? (
          <ReviewListPanel
            aid={aid}
            onOpenThread={(rid) => setView({ kind: 'thread', rid })}
          />
        ) : (
          <ReviewThreadPanel
            rid={view.rid}
            onBack={() => setView({ kind: 'list' })}
          />
        )}
      </div>
    </Modal>
  );
}
