import clsx from 'clsx';
import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mascot } from '../../components/brand/Mascot';
import { ErrorState } from '../../components/feedback/ErrorState';
import motion from '../../components/motion/Stagger.module.css';
import { staggerStyle } from '../../components/motion/stagger';
import { Skeleton } from '../../components/ui/Skeleton';
import rankStyles from '../novel/components/NovelRankPanel.module.css';
import { getLightNovelAwards } from './api';
import type { LightNovelAwardEntry, LightNovelAwards } from './types';
import styles from './LightNovelAwards.module.css';

const CURRENT_YEAR = new Date().getFullYear();

function fallbackYears(): number[] {
  const years: number[] = [];
  for (let year = CURRENT_YEAR; year >= 2005; year -= 1) {
    years.push(year);
  }
  return years;
}

function AwardCover({ entry }: { entry: LightNovelAwardEntry }) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(entry.cover) && !failed;
  return (
    <div className={clsx(rankStyles.cover, styles.awardCover)}>
      {showImage ? (
        <img
          src={entry.cover}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className={styles.placeholder}>
          <span className={styles.placeholderStar} aria-hidden="true">
            ✦
          </span>
          <Mascot size={34} />
        </div>
      )}
    </div>
  );
}

function AwardRow({ entry }: { entry: LightNovelAwardEntry }) {
  const content = (
    <>
      <span
        className={clsx(
          rankStyles.position,
          entry.rank <= 3 && rankStyles[`top${entry.rank}`],
        )}
      >
        {entry.rank}
      </span>
      <AwardCover entry={entry} />
      <div className={rankStyles.info}>
        <div className={rankStyles.titleRow}>
          <h3>{entry.title}</h3>
        </div>
        <p className={rankStyles.meta}>
          {entry.aid ? '文库8 已收录 · 点击查看详情' : '文库8 暂无收录'}
        </p>
      </div>
      <ChevronRight
        size={16}
        className={rankStyles.arrow}
        style={entry.aid ? undefined : { visibility: 'hidden' }}
      />
    </>
  );
  if (entry.aid) {
    return (
      <Link to={`/lightnovel/${entry.aid}`} className={rankStyles.row}>
        {content}
      </Link>
    );
  }
  return (
    <div className={clsx(rankStyles.row, styles.missingRow)}>{content}</div>
  );
}

function AwardsSkeleton() {
  return (
    <div className={rankStyles.list} aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className={rankStyles.skeletonRow}>
          <Skeleton style={{ width: 26, height: 26 }} />
          <Skeleton className={rankStyles.skeletonCover} />
          <div className={rankStyles.skeletonInfo}>
            <Skeleton style={{ width: '52%', height: 18 }} />
            <Skeleton style={{ width: '26%', height: 11, marginTop: 8 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LightNovelAwardsPanel({
  year,
  onYearChange,
}: {
  year: number;
  onYearChange: (year: number) => void;
}) {
  const [data, setData] = useState<LightNovelAwards | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    getLightNovelAwards(year, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error ? reason.message : '大赏榜单加载失败',
        );
        setLoading(false);
      });
    return () => controller.abort();
  }, [year, reload]);

  const years = data?.years ?? fallbackYears();

  return (
    <div className={styles.panel}>
      <div className={rankStyles.categoryRow}>
        <span className={styles.yearLabel}>年份</span>
        {years.map((item) => (
          <button
            key={item}
            type="button"
            className={clsx(
              rankStyles.categoryChip,
              year === item && rankStyles.categoryChipActive,
            )}
            onClick={() => onYearChange(item)}
          >
            {item}
          </button>
        ))}
      </div>

      {loading && <AwardsSkeleton />}

      {!loading && error && (
        <ErrorState
          title="大赏榜单暂时打不开"
          message={error}
          onRetry={() => setReload((value) => value + 1)}
        />
      )}

      {!loading && !error && data && (
        <>
          {data.divisions.map((division) => (
            <section key={division.id} className={styles.section}>
              <header className={styles.sectionHead}>
                <div>
                  <span className={styles.kicker}>
                    KONO LIGHT NOVEL GA SUGOI · {data.year}
                  </span>
                  <h3>{division.title}</h3>
                </div>
                <span className={styles.count}>
                  {division.entries.length} 部
                </span>
              </header>
              <div className={rankStyles.list}>
                {division.entries.map((entry, index) => (
                  <div
                    key={`${division.id}-${entry.rank}`}
                    className={motion.item}
                    style={staggerStyle(index)}
                  >
                    <AwardRow entry={entry} />
                  </div>
                ))}
              </div>
            </section>
          ))}
          <p className={styles.note}>
            榜单来自文库8「这本轻小说真厉害！」专题；官方未收录的作品只显示书名和统一占位封面，不能点进详情。
            2017 年起官方分文库/单行本两个部门，更早年份是单个 TOP20。
          </p>
        </>
      )}
    </div>
  );
}
