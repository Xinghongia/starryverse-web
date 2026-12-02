import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { getRankings } from '../../lib/galgame/api';
import type { GalgameRankingEntry } from '../../lib/galgame/types';
import { workCover, workTitle } from './work';
import styles from './galgame.module.css';

type RankKind = 'works' | 'rated-works';

const KINDS = [
  { id: 'works', label: '热度榜' },
  { id: 'rated-works', label: '评分榜' },
] as const;

function formatViews(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)} 万`;
  return String(Math.trunc(value));
}

function RankSkeleton() {
  return (
    <div className={styles.rankList} aria-hidden="true">
      {Array.from({ length: 10 }, (_, index) => (
        <div key={index} className={styles.rankRow}>
          <Skeleton style={{ width: 24, height: 18 }} />
          <Skeleton style={{ width: 44, height: 58, borderRadius: 4 }} />
          <div className={styles.rankMain}>
            <Skeleton style={{ width: '52%', height: 13 }} />
            <Skeleton style={{ width: '34%', height: 10 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function GalgameRankPanel() {
  const { galgame } = useSiteAuth();
  const [kind, setKind] = useState<RankKind>('works');
  const [items, setItems] = useState<GalgameRankingEntry[]>([]);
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
    void getRankings(kind, 20)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '排行榜加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [kind, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  return (
    <div>
      <Tabs
        items={KINDS.map((item) => ({ id: item.id, label: item.label }))}
        activeId={kind}
        onChange={(next) => setKind(next as RankKind)}
        groupId="galgame-rank-kind"
      />

      <div className={styles.resultHead}>
        <span>
          {status === 'loading'
            ? '正在加载…'
            : kind === 'works'
              ? '按站内浏览量排序，最多 20 部'
              : '按多个评分站的综合评分排序，最多 20 部'}
        </span>
        <span>数据来自 kungal.com，非官方接入</span>
      </div>

      {status === 'loading' && <RankSkeleton />}

      {status === 'error' && (
        <ErrorState title="排行榜没加载出来" message={error} onRetry={reload} />
      )}

      {status === 'success' && items.length === 0 && (
        <EmptyState
          title="这个榜单暂时为空"
          description="上游还没有足够的统计数据，过一会儿再来看看。"
        />
      )}

      {status === 'success' && items.length > 0 && (
        <ol className={styles.rankList}>
          {items.map((entry) => {
            const work = entry.work ?? entry.work_summary;
            if (!work) return null;
            const cover = workCover(work, galgame.enabled);
            const meta = [
              work.release_date?.slice(0, 4),
              work.maker?.display_name,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <li key={`${kind}-${work.id}`}>
                <Link to={`/galgame/${work.id}`} className={styles.rankRow}>
                  <span className={styles.rankNo}>{entry.rank}</span>
                  <span className={styles.rankCover}>
                    {cover ? (
                      <img src={cover} alt="" loading="lazy" />
                    ) : (
                      <em>{workTitle(work).slice(0, 1)}</em>
                    )}
                  </span>
                  <span className={styles.rankMain}>
                    <strong>{workTitle(work)}</strong>
                    <small>{meta || 'Galgame'}</small>
                  </span>
                  <span className={styles.rankMetric}>
                    {kind === 'works'
                      ? `${formatViews(entry.metric_value)} 浏览`
                      : `${entry.metric_value.toFixed(1)} 分`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
