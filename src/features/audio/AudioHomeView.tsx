import { Headphones } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { getAudioHome } from '../../lib/fanqie/api';
import type {
  FanqieAudioHome,
  FanqieAudioHomeSection,
} from '../../lib/fanqie/types';
import { NovelBookGrid } from '../novel/NovelBookGrid';
import { AudioRankStrip } from './AudioRankStrip';
import { useAudioFiller } from './useAudioFiller';
import styles from './AudioHomeView.module.css';

function AudioHomeSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      {Array.from({ length: 2 }, (_, section) => (
        <div key={section} className={styles.skeletonSection}>
          <Skeleton style={{ width: '28%', height: 22 }} />
          <div className={styles.skeletonGrid}>
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className={styles.skeletonCard}>
                <Skeleton className={styles.skeletonCover} />
                <Skeleton style={{ width: '78%', height: 13, marginTop: 9 }} />
                <Skeleton style={{ width: '44%', height: 10, marginTop: 6 }} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function AudioHomeSection({
  section,
  index,
}: {
  section: FanqieAudioHomeSection;
  index: number;
}) {
  const seen = section.books.map((book) => book.id);
  const { fillers, fill } = useAudioFiller(index * 30, seen);

  return (
    <section className={styles.section}>
      <header className={styles.sectionHead}>
        <div>
          <span className={styles.eyebrow}>AUDIO SHELF</span>
          <h2>{section.title}</h2>
        </div>
        <Link
          to={`/browse?type=audio&tag=${encodeURIComponent(section.title.replace('听书', ''))}`}
          className={styles.moreLink}
        >
          更多
        </Link>
      </header>
      <NovelBookGrid
        books={[...section.books, ...fillers]}
        fill
        onMissing={(missing) => void fill(missing, seen)}
      />
    </section>
  );
}

export function AudioHomeView() {
  const [home, setHome] = useState<FanqieAudioHome | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    getAudioHome(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setHome(result);
        setStatus('ready');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '听书推荐加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [reload]);

  if (status === 'loading') return <AudioHomeSkeleton />;

  if (status === 'error') {
    return (
      <ErrorState
        title="听书推荐暂时打不开"
        message={error}
        onRetry={() => setReload((value) => value + 1)}
      />
    );
  }

  if (!home?.sections.length) {
    return (
      <EmptyState
        title="暂时没有听书推荐"
        description="去分类页按标签找找看。"
        action={
          <Link to="/browse?type=audio" className={styles.moreButton}>
            去听书分类
          </Link>
        }
      />
    );
  }

  return (
    <div className={styles.view}>
      <div className={styles.intro}>
        <span className={styles.kicker}>AUDIO / 听书</span>
        <p>
          <Headphones size={15} />
          真人讲书和智能朗读都在这里；点进作品就能听，也可以先加入书架。
        </p>
      </div>

      <AudioRankStrip />

      {home.sections.map((section, index) => (
        <AudioHomeSection key={section.id} section={section} index={index} />
      ))}
    </div>
  );
}
