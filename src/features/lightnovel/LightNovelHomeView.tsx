import clsx from 'clsx';
import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { getLightNovelHome, getLightNovelRank } from './api';
import { LightNovelBookGrid } from './LightNovelBookGrid';
import type { LightNovelBook, LightNovelHomeSection } from './types';
import styles from '../home/components/NovelHomeView.module.css';
import localStyles from './LightNovelHomeView.module.css';

function HomeSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <Skeleton style={{ width: '26%', height: 22 }} />
      <div className={styles.skeletonGrid}>
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className={styles.skeletonCard}>
            <Skeleton className={styles.skeletonCover} />
            <Skeleton style={{ width: '78%', height: 13, marginTop: 9 }} />
            <Skeleton style={{ width: '44%', height: 10, marginTop: 6 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** 首页每个区块至少铺满 3 行；不够就顺着榜单再翻页补位。 */
function HomeSection({ section }: { section: LightNovelHomeSection }) {
  const [books, setBooks] = useState<LightNovelBook[]>(section.books);
  const fillSession = useRef(0);
  const fillRef = useRef({
    page: section.page,
    totalPages: section.totalPages,
    seen: new Set(section.books.map((book) => book.aid)),
    loading: false,
    done: section.page >= section.totalPages,
  });

  useEffect(() => {
    fillSession.current += 1;
    // oxlint-disable-next-line react/set-state-in-effect
    setBooks(section.books);
    fillRef.current = {
      page: section.page,
      totalPages: section.totalPages,
      seen: new Set(section.books.map((book) => book.aid)),
      loading: false,
      done: section.page >= section.totalPages,
    };
  }, [section]);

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
          const result = await getLightNovelRank({
            sort: section.id,
            page: nextPage,
          });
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
        // 补位失败就留白，不影响本区块正文。
      } finally {
        state.loading = false;
      }
    },
    [section.id],
  );

  return (
    <section className={styles.section}>
      <header className={clsx(styles.sectionHead, localStyles.sectionHead)}>
        <div>
          <span className={styles.kicker}>LIGHT NOVEL</span>
          <h2>{section.title}</h2>
        </div>
        <Link
          to={`/browse?type=lightnovel&view=rank&lnsort=${section.id}`}
          className={clsx(styles.moreLink, localStyles.moreLink)}
        >
          更多
          <ChevronRight size={14} />
        </Link>
      </header>
      <LightNovelBookGrid books={books} minRows={3} onMissing={fill} />
    </section>
  );
}

export function LightNovelHomeView() {
  const [sections, setSections] = useState<LightNovelHomeSection[] | null>(
    null,
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    getLightNovelHome(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSections(result.sections);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error
            ? reason.message
            : '轻小说首页加载失败',
        );
      });
    return () => controller.abort();
  }, [reload]);

  if (error) {
    const serviceMissing = error.includes('服务账号');
    return (
      <div className={styles.panel}>
        <ErrorState
          title={
            serviceMissing ? '轻小说频道还没配置好' : '轻小说首页暂时打不开'
          }
          message={
            serviceMissing
              ? '文库8 的首页、列表和排行榜需要管理员在后台配置一个服务账号；书页和阅读不受影响。'
              : error
          }
          onRetry={() => setReload((value) => value + 1)}
        />
      </div>
    );
  }

  if (!sections) {
    return (
      <div className={styles.panel}>
        <HomeSkeleton />
        <HomeSkeleton />
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      {sections.map((section) => (
        <HomeSection key={section.id} section={section} />
      ))}
      <p className={styles.sourceNote}>
        内容来自轻小说文库（文库8），本站只做阅读代理；排行榜按文库8 的访问和推荐数据生成。
      </p>
    </div>
  );
}
