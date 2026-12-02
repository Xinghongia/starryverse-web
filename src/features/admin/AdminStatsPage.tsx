import type { EChartsCoreOption } from 'echarts/core';
import {
  BookOpen,
  CalendarDays,
  Clock,
  RefreshCw,
  Users,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EChart } from '../../components/charts/EChart';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Avatar } from '../../components/ui/Avatar';
import { Chip } from '../../components/ui/Chip';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useChartPalette } from '../../lib/charts/palette';
import { getAdminStats } from '../../lib/site/admin-api';
import { statsAddDays, statsToday } from '../../lib/stats/date';
import {
  formatStatsComparison,
  formatStatsDuration,
} from '../../lib/stats/format';
import {
  STATS_MODULE_LABELS,
  type AdminStatsSummary,
  type StatsModule,
} from '../../lib/stats/types';
import adminStyles from './admin.module.css';
import styles from './AdminStatsPage.module.css';

const RANGES = [
  { key: 7, label: '近 7 天' },
  { key: 30, label: '近 30 天' },
  { key: 90, label: '近 90 天' },
  { key: 365, label: '近 365 天' },
] as const;

type RangeDays = (typeof RANGES)[number]['key'];

export function AdminStatsPage() {
  useDocumentTitle('数据统计');
  const [days, setDays] = useState<RangeDays>(30);
  const [data, setData] = useState<AdminStatsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [workModule, setWorkModule] = useState<StatsModule | 'all'>('all');
  const palette = useChartPalette();

  const workModules = useMemo(
    () => [
      ...new Set((data?.topWorks ?? []).map((work) => work.module)),
    ],
    [data],
  );
  const visibleWorks = useMemo(() => {
    const works = data?.topWorks ?? [];
    return (
      workModule === 'all'
        ? works
        : works.filter((work) => work.module === workModule)
    ).slice(0, 10);
  }, [data, workModule]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const to = statsToday();
      const from = statsAddDays(to, -(days - 1));
      setData(await getAdminStats({ from, to }));
    } catch (err) {
      setError(err instanceof Error ? err.message : '统计加载失败');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  const trendOption = useMemo<EChartsCoreOption>(() => {
    const daily = data?.daily ?? [];
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.surface,
        borderColor: palette.line,
        textStyle: { color: palette.ink },
      },
      legend: {
        bottom: 0,
        textStyle: { color: palette.inkSoft, fontSize: 11 },
      },
      grid: { left: 6, right: 8, top: 24, bottom: 42, containLabel: true },
      xAxis: {
        type: 'category',
        data: daily.map((point) => point.day.slice(5)),
        axisLine: { lineStyle: { color: palette.line } },
        axisTick: { show: false },
        axisLabel: {
          color: palette.inkSoft,
          fontSize: 10,
          hideOverlap: true,
        },
      },
      yAxis: [
        {
          type: 'value',
          name: '分钟',
          nameTextStyle: { color: palette.inkSoft, fontSize: 10 },
          splitLine: {
            lineStyle: { color: palette.line, type: 'dashed' },
          },
          axisLabel: { color: palette.inkSoft, fontSize: 10 },
        },
        {
          type: 'value',
          name: '人',
          nameTextStyle: { color: palette.inkSoft, fontSize: 10 },
          splitLine: { show: false },
          axisLabel: { color: palette.inkSoft, fontSize: 10 },
        },
      ],
      series: [
        {
          name: '总时长',
          type: 'bar',
          data: daily.map((point) => Math.round(point.seconds / 60)),
          itemStyle: {
            color: palette.accent,
            borderRadius: [3, 3, 0, 0],
          },
          barMaxWidth: 18,
        },
        {
          name: '活跃用户',
          type: 'line',
          yAxisIndex: 1,
          data: daily.map((point) => point.users),
          smooth: true,
          symbol: 'none',
          lineStyle: { width: 2, color: palette.indigo },
          itemStyle: { color: palette.indigo },
        },
      ],
    };
  }, [data, palette]);

  const donutOption = useMemo<EChartsCoreOption>(() => {
    const modules = data?.modules ?? [];
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: palette.surface,
        borderColor: palette.line,
        textStyle: { color: palette.ink },
        formatter: '{b}: {c} 分钟（{d}%）',
      },
      legend: {
        bottom: 0,
        textStyle: { color: palette.inkSoft, fontSize: 11 },
      },
      series: [
        {
          type: 'pie',
          radius: ['50%', '72%'],
          center: ['50%', '43%'],
          itemStyle: { borderColor: palette.surface, borderWidth: 2 },
          label: {
            color: palette.ink,
            fontSize: 10,
            formatter: '{b}\n{d}%',
          },
          labelLine: { lineStyle: { color: palette.line } },
          data: modules.map((item) => ({
            name: STATS_MODULE_LABELS[item.module],
            value: Math.max(1, Math.round(item.seconds / 60)),
            itemStyle: { color: palette.modules[item.module] },
          })),
        },
      ],
    };
  }, [data, palette]);

  if (loading && !data) {
    return (
      <div className={adminStyles.page}>
        <div className={adminStyles.stats}>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className={adminStyles.skeletonStat} />
          ))}
        </div>
        <Skeleton className={adminStyles.skeletonBlock} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <ErrorState
        title="统计没加载出来"
        message={error}
        onRetry={() => void load()}
      />
    );
  }

  if (!data) return null;

  return (
    <div className={adminStyles.page}>
      <section className={styles.headRow}>
        <div>
          <h2>全站阅读与观看</h2>
          <p>只统计聚合数据，不展示单个用户的阅读内容。</p>
        </div>
        <div className={styles.headActions}>
          <div className={styles.rangeRow} role="group" aria-label="统计范围">
            {RANGES.map((range) => (
              <Chip
                key={range.key}
                active={range.key === days}
                onClick={() => setDays(range.key)}
              >
                {range.label}
              </Chip>
            ))}
          </div>
          <button
            type="button"
            className={styles.refreshButton}
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw size={14} />
            {loading ? '加载中…' : '刷新'}
          </button>
        </div>
      </section>

      {error && <p className={styles.errorNote}>{error}</p>}

      <section className={styles.statGrid}>
        <article className={adminStyles.statCard} data-tone="accent">
          <span className={adminStyles.statIcon}>
            <Users size={18} />
          </span>
          <strong>{data.activeUsers.toLocaleString('zh-CN')}</strong>
          <span className={adminStyles.statLabel}>活跃用户</span>
          <small>
            较上期{' '}
            {formatStatsComparison(
              data.activeUsers,
              data.previousActiveUsers,
            )}
          </small>
        </article>
        <article className={adminStyles.statCard} data-tone="gold">
          <span className={adminStyles.statIcon}>
            <Clock size={18} />
          </span>
          <strong>{formatStatsDuration(data.totalSeconds)}</strong>
          <span className={adminStyles.statLabel}>总时长</span>
          <small>
            较上期{' '}
            {formatStatsComparison(
              data.totalSeconds,
              data.previousTotalSeconds,
            )}
          </small>
        </article>
        <article className={adminStyles.statCard} data-tone="sakura">
          <span className={adminStyles.statIcon}>
            <Zap size={18} />
          </span>
          <strong>{formatStatsDuration(data.avgSecondsPerUser)}</strong>
          <span className={adminStyles.statLabel}>人均时长</span>
          <small>按活跃用户计算</small>
        </article>
        <article className={adminStyles.statCard} data-tone="ink">
          <span className={adminStyles.statIcon}>
            <Users size={18} />
          </span>
          <strong>{data.todayActiveUsers.toLocaleString('zh-CN')}</strong>
          <span className={adminStyles.statLabel}>今日活跃</span>
          <small>{data.to} 当天</small>
        </article>
        <article className={adminStyles.statCard} data-tone="accent">
          <span className={adminStyles.statIcon}>
            <BookOpen size={18} />
          </span>
          <strong>{data.activeWorks.toLocaleString('zh-CN')}</strong>
          <span className={adminStyles.statLabel}>活跃作品</span>
          <small>累计 ≥ 5 分钟</small>
        </article>
        <article className={adminStyles.statCard} data-tone="ink">
          <span className={adminStyles.statIcon}>
            <CalendarDays size={18} />
          </span>
          <strong>{data.avgActiveDays.toFixed(1)}</strong>
          <span className={adminStyles.statLabel}>人均活跃天数</span>
          <small>活跃用户平均</small>
        </article>
      </section>

      <div className={styles.chartGrid}>
        <section className={adminStyles.card}>
          <header className={adminStyles.cardHead}>
            <div>
              <h3>每日趋势</h3>
              <p>柱状为总时长，折线为活跃用户。</p>
            </div>
          </header>
          <EChart option={trendOption} height={300} ariaLabel="全站每日趋势" />
        </section>
        <section className={adminStyles.card}>
          <header className={adminStyles.cardHead}>
            <div>
              <h3>模块分布</h3>
              <p>所选范围内各模块总时长。</p>
            </div>
          </header>
          {data.modules.length > 0 ? (
            <EChart option={donutOption} height={300} ariaLabel="模块分布" />
          ) : (
            <p className={styles.emptyNote}>暂无数据</p>
          )}
        </section>
      </div>

      <div className={styles.split}>
        <section className={adminStyles.card}>
          <header className={adminStyles.cardHead}>
            <div>
              <h3>热门作品</h3>
              <p>按全站累计时长排序。</p>
            </div>
          </header>
          {workModules.length > 0 && (
            <div
              className={styles.workFilter}
              role="group"
              aria-label="作品模块"
            >
              <Chip
                active={workModule === 'all'}
                onClick={() => setWorkModule('all')}
              >
                全部
              </Chip>
              {workModules.map((module) => (
                <Chip
                  key={module}
                  active={workModule === module}
                  onClick={() => setWorkModule(module)}
                >
                  {STATS_MODULE_LABELS[module]}
                </Chip>
              ))}
            </div>
          )}
          {visibleWorks.length === 0 ? (
            <p className={styles.emptyNote}>暂无数据</p>
          ) : (
            <ol className={styles.workList}>
              {visibleWorks.map((work, index) => (
                <li
                  key={`${work.module}:${work.workId}`}
                  className={styles.workRow}
                >
                  <span className={styles.workRank}>
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className={styles.workCover}>
                    {work.cover ? (
                      <img
                        src={work.cover}
                        alt=""
                        referrerPolicy="no-referrer"
                        loading="lazy"
                      />
                    ) : (
                      work.title.slice(0, 1)
                    )}
                  </span>
                  <div className={styles.workInfo}>
                    <strong>{work.title}</strong>
                    <span>
                      {STATS_MODULE_LABELS[work.module]} · {work.users} 人 ·{' '}
                      {formatStatsDuration(work.seconds)}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className={adminStyles.card}>
          <header className={adminStyles.cardHead}>
            <div>
              <h3>用户时长排行</h3>
              <p>范围内前 20 名，点击进入详情。</p>
            </div>
          </header>
          {data.topUsers.length === 0 ? (
            <p className={styles.emptyNote}>暂无数据</p>
          ) : (
            <ol className={styles.rankList}>
              {data.topUsers.map((user, index) => {
                const name =
                  user.nickname || user.username || `UID ${user.userId}`;
                return (
                  <li key={user.userId} className={styles.rankRow}>
                    <span className={styles.rankIndex}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <Link
                      to={`/admin/users/${user.userId}`}
                      className={styles.rankUser}
                    >
                      <Avatar src={user.avatarUrl} name={name} size={30} />
                      <div>
                        <strong>{name}</strong>
                        <span>
                          @{user.username} · UID {user.userId}
                        </span>
                      </div>
                    </Link>
                    <div className={styles.rankValue}>
                      <strong>{formatStatsDuration(user.seconds)}</strong>
                      <span>
                        活跃 {user.activeDays} 天 · 最近{' '}
                        {user.lastDay || '—'}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
