import clsx from 'clsx';
import { Download, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { useStatsSync } from '../../app/providers/stats-sync-context';
import { Sparkle } from '../../components/brand/Sparkle';
import { PageContainer } from '../../components/layout/PageContainer';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useStatsChartPalette } from '../../lib/charts/stats-palette';
import { statsToday } from '../../lib/stats/date';
import {
  readStatsGoal,
  STATS_GOAL_EVENT,
  STATS_GOAL_OPTIONS,
  writeStatsGoal,
} from '../../lib/stats/goal';
import {
  formatStatsComparison,
  formatStatsDuration,
} from '../../lib/stats/format';
import {
  STATS_MODULES,
  STATS_MODULE_LABELS,
  type StatsModule,
} from '../../lib/stats/types';
import { Achievements } from './components/Achievements';
import { ActivityHeatmap } from './components/ActivityHeatmap';
import { HourlyChart } from './components/HourlyChart';
import { Insights } from './components/Insights';
import { ModuleBreakdown } from './components/ModuleBreakdown';
import { ModuleDonut } from './components/ModuleDonut';
import { ModuleTrendChart } from './components/ModuleTrendChart';
import { RangeSwitcher } from './components/RangeSwitcher';
import { WorkRanking } from './components/WorkRanking';
import {
  normalizeStatsModule,
  resolveStatsRange,
  useStatsData,
  type StatsRangeKey,
} from './hooks/useStatsData';
import styles from './StatsPage.module.css';

export function StatsPage() {
  const [params, setParams] = useSearchParams();
  const range = resolveStatsRange(params);
  const activeModule = normalizeStatsModule(params.get('module'));
  const module = activeModule === 'all' ? null : activeModule;
  const moduleLabel = module ? STATS_MODULE_LABELS[module] : '全部';
  const { user } = useSiteAuth();
  const {
    syncing,
    lastSyncedAt,
    error: syncError,
  } = useStatsSync();
  const { summary, heatmap, cloud, refreshing, error, reload } =
    useStatsData(range);
  const palette = useStatsChartPalette();
  useDocumentTitle('数据统计');

  const [goalMinutes, setGoalMinutes] = useState(readStatsGoal);

  useEffect(() => {
    const sync = () => setGoalMinutes(readStatsGoal());
    window.addEventListener(STATS_GOAL_EVENT, sync);
    return () => window.removeEventListener(STATS_GOAL_EVENT, sync);
  }, []);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };

  const changeRange = (key: StatsRangeKey) => {
    if (key === 'custom') {
      updateParams({ range: 'custom', from: range.from, to: range.to });
      return;
    }
    updateParams({
      range: key === '30d' ? null : key,
      from: null,
      to: null,
    });
  };

  const applyCustomRange = (from: string, to: string) => {
    updateParams({ range: 'custom', from, to });
  };

  const changeModule = (next: StatsModule | 'all') => {
    updateParams({ module: next === 'all' ? null : next });
  };

  const handleGoalChange = (value: number) => {
    setGoalMinutes(writeStatsGoal(value));
  };

  const scope = useMemo(() => {
    const scopeDaily = summary.daily.map((point) => ({
      ...point,
      seconds: module ? (point.modules[module] ?? 0) : point.seconds,
    }));
    const moduleTotal = module
      ? summary.modules.find((item) => item.module === module)
      : null;
    return {
      seconds: module ? (moduleTotal?.seconds ?? 0) : summary.totalSeconds,
      workCount: module ? (moduleTotal?.works ?? 0) : summary.workCount,
      works: module
        ? summary.works.filter((work) => work.module === module)
        : summary.works,
      hours: module
        ? (summary.moduleHours[module] ??
          Array.from({ length: 24 }, () => 0))
        : summary.hours,
      previousSeconds: module
        ? (summary.previousModules[module] ?? 0)
        : summary.previousTotalSeconds,
      daily: scopeDaily,
      activeDays: scopeDaily.filter((point) => point.seconds >= 60).length,
    };
  }, [summary, module]);

  const today = statsToday();
  const todayLabel = today.replaceAll('-', '.');
  const todayPoint = heatmap.daily.find((point) => point.day === today);
  const todaySeconds = module
    ? (todayPoint?.modules[module] ?? 0)
    : (todayPoint?.seconds ?? 0);
  const goalSeconds = Math.max(1, goalMinutes * 60);
  const goalPercent = Math.min(
    100,
    Math.round((todaySeconds / goalSeconds) * 100),
  );
  const goalDone = goalPercent >= 100;
  const hasAnyData =
    summary.totalSeconds > 0 ||
    heatmap.totalSeconds > 0 ||
    summary.works.length > 0;

  const syncClock = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  const syncLabel = syncError
    ? '同步失败'
    : syncing
      ? '同步中'
      : syncClock
        ? `已同步 ${syncClock}`
        : '等待同步';

  const exportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      range: { from: summary.from, to: summary.to },
      module: activeModule,
      summary,
      heatmap,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `starryverse-stats-${summary.from}-${summary.to}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <PageContainer className={styles.page}>
      <article className={styles.sheet}>
        <header className={styles.masthead}>
          <div className={styles.mastheadMain}>
            <span className={styles.kicker}>
              <Sparkle size={9} />
              ALMANAC / 阅读年鉴
            </span>
            <h1 className={styles.title}>阅读与观看</h1>
            <p className={styles.lede}>
              把读过的、看过的、听过的，安静地记在这里。
            </p>
          </div>
          <div className={styles.mastheadActions}>
            {user && (
              <span
                className={styles.syncStatus}
                data-state={
                  syncError ? 'error' : syncing ? 'syncing' : 'idle'
                }
              >
                <i />
                {syncLabel}
              </span>
            )}
            <button
              type="button"
              className={styles.textButton}
              onClick={reload}
              disabled={refreshing || syncing}
            >
              <RefreshCw
                size={13}
                className={refreshing || syncing ? styles.spinning : ''}
              />
              {refreshing || syncing ? '同步中' : '刷新'}
            </button>
            <button
              type="button"
              className={styles.textButton}
              onClick={exportData}
            >
              <Download size={13} />
              导出
            </button>
          </div>
        </header>

        {!user && (
          <div className={styles.guestLine}>
            <span>目前只记录在这台浏览器。</span>
            <Link
              to={`/login?redirect=${encodeURIComponent('/stats')}`}
            >
              登录后并入账号云端 →
            </Link>
          </div>
        )}

        {error && <p className={styles.errorLine}>{error}</p>}

        {!hasAnyData ? (
          <section className={styles.emptyState}>
            <span className={styles.emptyKicker}>EMPTY LEDGER</span>
            <h2>从下一集、下一章开始。</h2>
            <p>
              去看一集动漫、读一章小说或听一段书，这里会慢慢长成你的阅读年鉴。
            </p>
            <Link to="/browse" className={styles.primaryLink}>
              去逛逛
            </Link>
          </section>
        ) : (
          <>
            <section className={styles.section}>
              <div className={styles.rail}>
                <span className={styles.railLabel}>今日</span>
                <span className={styles.railMeta}>{todayLabel}</span>
              </div>
              <div className={styles.todayBody}>
                <div className={styles.todayLead}>
                  <span className={styles.todayScope}>
                    {moduleLabel} · 今天
                  </span>
                  <strong className={styles.todayValue}>
                    {formatStatsDuration(todaySeconds)}
                  </strong>
                  {module ? (
                    <span className={styles.todayNote}>
                      这个模块今天的记录
                    </span>
                  ) : (
                    <div className={styles.goalLine}>
                      <div className={styles.goalTrack}>
                        <i style={{ width: `${goalPercent}%` }} />
                      </div>
                      <div className={styles.goalMeta}>
                        <span>
                          {goalDone
                            ? '今日目标已达成'
                            : `目标 ${goalMinutes} 分钟 · ${goalPercent}%`}
                        </span>
                        <select
                          className={styles.goalSelect}
                          value={goalMinutes}
                          onChange={(event) =>
                            handleGoalChange(Number(event.target.value))
                          }
                          aria-label="每日目标"
                        >
                          {STATS_GOAL_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {option} 分钟
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                <dl className={styles.ledger}>
                  <div>
                    <dt>连续</dt>
                    <dd>
                      {summary.currentStreak}
                      <small>天</small>
                    </dd>
                    <span>最长 {summary.longestStreak} 天</span>
                  </div>
                  <div>
                    <dt>活跃</dt>
                    <dd>
                      {scope.activeDays}
                      <small>天</small>
                    </dd>
                    <span>本范围</span>
                  </div>
                  <div>
                    <dt>作品</dt>
                    <dd>
                      {scope.workCount}
                      <small>部</small>
                    </dd>
                    <span>≥ 5 分钟</span>
                  </div>
                </dl>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.rail}>
                <span className={styles.railLabel}>范围</span>
                <span className={styles.railMeta}>RANGE</span>
              </div>
              <div className={styles.rangeBody}>
                <RangeSwitcher
                  value={range.key}
                  from={range.from}
                  to={range.to}
                  onSelect={changeRange}
                  onApplyCustom={applyCustomRange}
                />

                <div
                  className={styles.moduleTabs}
                  role="group"
                  aria-label="内容模块"
                >
                  <button
                    type="button"
                    className={clsx(
                      styles.moduleTab,
                      !module && styles.moduleTabActive,
                    )}
                    style={
                      {
                        '--module-color': palette.accent,
                      } as CSSProperties
                    }
                    onClick={() => changeModule('all')}
                  >
                    <i />
                    全部
                  </button>
                  {STATS_MODULES.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={clsx(
                        styles.moduleTab,
                        module === item && styles.moduleTabActive,
                      )}
                      style={
                        {
                          '--module-color': palette.modules[item],
                        } as CSSProperties
                      }
                      onClick={() => changeModule(item)}
                    >
                      <i />
                      {STATS_MODULE_LABELS[item]}
                    </button>
                  ))}
                </div>

                <div className={styles.summaryLine}>
                  <span>
                    总计{' '}
                    <strong>{formatStatsDuration(scope.seconds)}</strong>
                  </span>
                  <span>
                    较上期{' '}
                    <strong>
                      {formatStatsComparison(
                        scope.seconds,
                        scope.previousSeconds,
                      )}
                    </strong>
                  </span>
                  <span>
                    {cloud
                      ? '账号云端'
                      : user
                        ? '本机 · 同步中'
                        : '本机'}
                  </span>
                </div>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.rail}>
                <span className={styles.railLabel}>小结</span>
                <span className={styles.railMeta}>NOTES</span>
              </div>
              <Insights
                summary={summary}
                scope={scope}
                moduleLabel={moduleLabel}
              />
            </section>

            <section className={styles.section}>
              <div className={styles.rail}>
                <span className={styles.railLabel}>趋势</span>
                <span className={styles.railMeta}>TREND</span>
              </div>
              <div className={styles.chartSplit}>
                <div className={styles.chartPane}>
                  <header className={styles.paneHead}>
                    <h2>
                      {module ? `${moduleLabel}时长` : '每日时长'}
                    </h2>
                    <span>
                      {summary.from} — {summary.to}
                    </span>
                  </header>
                  <ModuleTrendChart summary={summary} module={module} />
                </div>
                <div className={styles.chartPane}>
                  <header className={styles.paneHead}>
                    <h2>模块构成</h2>
                    <span>按分钟</span>
                  </header>
                  <ModuleDonut
                    summary={summary}
                    activeModule={module}
                    onSelectModule={(next) =>
                      changeModule(next ?? 'all')
                    }
                  />
                </div>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.rail}>
                <span className={styles.railLabel}>星图</span>
                <span className={styles.railMeta}>STAR CHART</span>
              </div>
              <div className={styles.starBody}>
                <header className={styles.paneHead}>
                  <h2>年度星图</h2>
                  <span>最近 365 天 · 最亮的一天有一颗星</span>
                </header>
                <div className={styles.heatmapScroll}>
                  <div className={styles.heatmapInner}>
                    <ActivityHeatmap summary={heatmap} module={module} />
                  </div>
                </div>
                <p className={styles.mobileHint}>
                  左右滑动查看全年
                </p>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.rail}>
                <span className={styles.railLabel}>明细</span>
                <span className={styles.railMeta}>DETAILS</span>
              </div>
              <div className={styles.detailsBody}>
                <ModuleBreakdown
                  summary={summary}
                  activeModule={activeModule}
                  onSelect={changeModule}
                />

                <div className={styles.twoCols}>
                  <section className={styles.pane}>
                    <header className={styles.paneHead}>
                      <h2>作品排行</h2>
                      <span>
                        {module ? moduleLabel : '全部'} · 本范围
                      </span>
                    </header>
                    {scope.works.length > 0 ? (
                      <WorkRanking works={scope.works} />
                    ) : (
                      <p className={styles.emptyNote}>
                        这个范围还没有单部超过 5 分钟的作品。
                      </p>
                    )}
                  </section>

                  <section className={styles.pane}>
                    <header className={styles.paneHead}>
                      <h2>时段分布</h2>
                      <span>{module ? moduleLabel : '全部模块'}</span>
                    </header>
                    <HourlyChart
                      hours={scope.hours}
                      moduleLabel={moduleLabel}
                    />
                  </section>
                </div>
              </div>
            </section>

            <section className={styles.section}>
              <div className={styles.rail}>
                <span className={styles.railLabel}>里程碑</span>
                <span className={styles.railMeta}>MILESTONES</span>
              </div>
              <Achievements summary={summary} heatmap={heatmap} />
            </section>
          </>
        )}

        <footer className={styles.colophon}>
          <span>STARRYVERSE · 阅读年鉴</span>
          <span>记录只属于你</span>
        </footer>
      </article>
    </PageContainer>
  );
}
