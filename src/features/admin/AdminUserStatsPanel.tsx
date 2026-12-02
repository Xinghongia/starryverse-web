import type { EChartsCoreOption } from 'echarts/core';
import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EChart } from '../../components/charts/EChart';
import { Chip } from '../../components/ui/Chip';
import { Skeleton } from '../../components/ui/Skeleton';
import { useChartPalette } from '../../lib/charts/palette';
import { getAdminUserStats } from '../../lib/site/admin-api';
import { statsAddDays, statsToday } from '../../lib/stats/date';
import {
  formatStatsComparison,
  formatStatsDuration,
} from '../../lib/stats/format';
import {
  STATS_MODULE_LABELS,
  type StatsSummary,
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

/** 后台用户详情里的“统计”Tab：跨设备合并后的只读阅读统计。 */
export function AdminUserStatsPanel({ userId }: { userId: number }) {
  const [days, setDays] = useState<RangeDays>(30);
  const [data, setData] = useState<StatsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const palette = useChartPalette();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const to = statsToday();
      const from = statsAddDays(to, -(days - 1));
      setData(await getAdminUserStats(userId, { from, to }));
    } catch (err) {
      setError(err instanceof Error ? err.message : '统计加载失败');
    } finally {
      setLoading(false);
    }
  }, [days, userId]);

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
      grid: { left: 6, right: 8, top: 20, bottom: 6, containLabel: true },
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
      yAxis: {
        type: 'value',
        name: '分钟',
        nameTextStyle: { color: palette.inkSoft, fontSize: 10 },
        splitLine: { lineStyle: { color: palette.line, type: 'dashed' } },
        axisLabel: { color: palette.inkSoft, fontSize: 10 },
      },
      series: [
        {
          name: '时长',
          type: 'line',
          smooth: true,
          symbol: 'none',
          data: daily.map((point) => Math.round(point.seconds / 60)),
          lineStyle: { width: 2, color: palette.accent },
          areaStyle: { color: palette.accent, opacity: 0.1 },
          itemStyle: { color: palette.accent },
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
          label: { show: false },
          data: modules.map((item) => ({
            name: STATS_MODULE_LABELS[item.module],
            value: Math.max(1, Math.round(item.seconds / 60)),
            itemStyle: { color: palette.modules[item.module] },
          })),
        },
      ],
    };
  }, [data, palette]);

  const hourOption = useMemo<EChartsCoreOption>(() => {
    const hours = data?.hours ?? Array.from({ length: 24 }, () => 0);
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.surface,
        borderColor: palette.line,
        textStyle: { color: palette.ink },
      },
      grid: { left: 6, right: 8, top: 20, bottom: 6, containLabel: true },
      xAxis: {
        type: 'category',
        data: Array.from({ length: 24 }, (_, index) => `${index}时`),
        axisLine: { lineStyle: { color: palette.line } },
        axisTick: { show: false },
        axisLabel: {
          color: palette.inkSoft,
          fontSize: 10,
          interval: 5,
        },
      },
      yAxis: {
        type: 'value',
        name: '分钟',
        nameTextStyle: { color: palette.inkSoft, fontSize: 10 },
        splitLine: { lineStyle: { color: palette.line, type: 'dashed' } },
        axisLabel: { color: palette.inkSoft, fontSize: 10 },
      },
      series: [
        {
          name: '时长',
          type: 'bar',
          data: hours.map((value) => Math.round(value / 60)),
          itemStyle: {
            color: palette.indigo,
            borderRadius: [2, 2, 0, 0],
          },
          barMaxWidth: 10,
        },
      ],
    };
  }, [data, palette]);

  const works = (data?.works ?? []).slice(0, 8);
  const hasData = Boolean(data && data.totalSeconds > 0);

  return (
    <div className={styles.userStats}>
      <section className={adminStyles.card}>
        <header className={styles.panelHead}>
          <div>
            <h3>阅读统计</h3>
            <p>
              跨设备合并后的只读记录。
              {data && (
                <>
                  {' '}
                  较上期{' '}
                  {formatStatsComparison(
                    data.totalSeconds,
                    data.previousTotalSeconds,
                  )}
                  。
                </>
              )}
            </p>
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
        </header>

        {error && <p className={styles.errorNote}>{error}</p>}

        {loading && !data ? (
          <div className={adminStyles.skeletonList}>
            <Skeleton className={adminStyles.skeletonStat} />
            <Skeleton className={adminStyles.skeletonBlock} />
          </div>
        ) : !hasData || !data ? (
          <p className={adminStyles.empty}>
            这个用户在当前范围里还没有阅读统计。
          </p>
        ) : (
          <div className={adminStyles.miniStats}>
            <div className={adminStyles.miniStat}>
              <strong>{formatStatsDuration(data.totalSeconds)}</strong>
              <span>总时长</span>
            </div>
            <div className={adminStyles.miniStat}>
              <strong>{data.activeDays}</strong>
              <span>活跃天数</span>
            </div>
            <div className={adminStyles.miniStat}>
              <strong>{data.currentStreak}</strong>
              <span>连续天数</span>
            </div>
            <div className={adminStyles.miniStat}>
              <strong>{data.workCount}</strong>
              <span>作品数</span>
            </div>
          </div>
        )}
      </section>

      {hasData && data && (
        <>
          <div className={styles.chartGrid}>
            <section className={adminStyles.card}>
              <header className={adminStyles.cardHead}>
                <div>
                  <h3>每日趋势</h3>
                  <p>
                    {data.from} — {data.to}
                  </p>
                </div>
              </header>
              <EChart
                option={trendOption}
                height={260}
                ariaLabel="用户每日时长趋势"
              />
            </section>
            <section className={adminStyles.card}>
              <header className={adminStyles.cardHead}>
                <div>
                  <h3>模块构成</h3>
                  <p>所选范围内各模块总时长。</p>
                </div>
              </header>
              <EChart
                option={donutOption}
                height={260}
                ariaLabel="用户模块构成"
              />
            </section>
          </div>

          <div className={styles.split}>
            <section className={adminStyles.card}>
              <header className={adminStyles.cardHead}>
                <div>
                  <h3>作品排行</h3>
                  <p>累计 ≥ 5 分钟的作品。</p>
                </div>
              </header>
              {works.length === 0 ? (
                <p className={styles.emptyNote}>
                  这个范围还没有单部超过 5 分钟的作品。
                </p>
              ) : (
                <ol className={styles.workList}>
                  {works.map((work, index) => (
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
                          {STATS_MODULE_LABELS[work.module]} ·{' '}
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
                  <h3>时段分布</h3>
                  <p>按小时汇总的阅读与观看时长。</p>
                </div>
              </header>
              <EChart
                option={hourOption}
                height={220}
                ariaLabel="用户时段分布"
              />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
