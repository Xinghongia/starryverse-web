import {
  formatStatsComparison,
  formatStatsDuration,
} from '../../../lib/stats/format';
import {
  STATS_MODULE_LABELS,
  type StatsSummary,
} from '../../../lib/stats/types';
import styles from '../StatsPage.module.css';

function formatDay(day: string): string {
  const [, month, date] = day.split('-');
  return `${Number(month)} 月 ${Number(date)} 日`;
}

export function Insights({
  summary,
  scope,
  moduleLabel,
}: {
  summary: StatsSummary;
  scope: {
    seconds: number;
    activeDays: number;
    hours: number[];
    daily: StatsSummary['daily'];
    previousSeconds: number;
  };
  moduleLabel: string;
}) {
  const items: string[] = [];
  const best = [...scope.daily].sort((a, b) => b.seconds - a.seconds)[0];
  if (best && best.seconds > 0) {
    items.push(
      `最活跃的一天是 ${formatDay(best.day)}，${formatStatsDuration(best.seconds)}。`,
    );
  }

  const maxHour = Math.max(...scope.hours);
  if (maxHour > 0) {
    const hour = scope.hours.indexOf(maxHour);
    items.push(
      `你最常在 ${hour} 点前后打开${moduleLabel === '全部' ? '内容' : moduleLabel}。`,
    );
  }

  if (scope.activeDays > 0) {
    items.push(
      `平均每个活跃日 ${formatStatsDuration(scope.seconds / scope.activeDays)}。`,
    );
  }

  if (scope.previousSeconds > 0) {
    items.push(
      `比上一周期 ${formatStatsComparison(scope.seconds, scope.previousSeconds)}。`,
    );
  }

  if (moduleLabel === '全部') {
    const top = [...summary.modules].sort((a, b) => b.seconds - a.seconds)[0];
    if (top) {
      items.push(
        `最常打开的是 ${STATS_MODULE_LABELS[top.module]}，共 ${formatStatsDuration(top.seconds)}。`,
      );
    }
  }

  if (items.length === 0) {
    items.push('还没有足够的记录，先去看一点内容吧。');
  }

  const [lead, ...rest] = items;

  return (
    <div className={styles.insights}>
      <p className={styles.insightLead}>{lead}</p>
      {rest.length > 0 && (
        <ul className={styles.insightList}>
          {rest.slice(0, 3).map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
