import {
  Clock3,
  Flame,
  LayoutGrid,
  Lock,
  Moon,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { StatsSummary } from '../../../lib/stats/types';
import styles from '../StatsPage.module.css';

interface Badge {
  id: string;
  label: string;
  icon: LucideIcon;
  unlocked: boolean;
}

export function Achievements({
  summary,
  heatmap,
}: {
  summary: StatsSummary;
  heatmap: StatsSummary;
}) {
  const nightSeconds = summary.hours
    .slice(0, 5)
    .reduce((sum, value) => sum + value, 0);
  const badges: Badge[] = [
    {
      id: 'first',
      label: '初次打卡',
      icon: Sparkles,
      unlocked: heatmap.totalSeconds > 0,
    },
    {
      id: 'week',
      label: '连续 7 天',
      icon: Flame,
      unlocked: summary.longestStreak >= 7,
    },
    {
      id: 'ten',
      label: '十小时',
      icon: Clock3,
      unlocked: heatmap.totalSeconds >= 10 * 3600,
    },
    {
      id: 'hundred',
      label: '一百小时',
      icon: Trophy,
      unlocked: heatmap.totalSeconds >= 100 * 3600,
    },
    {
      id: 'night',
      label: '夜猫子',
      icon: Moon,
      unlocked: nightSeconds >= 1800,
    },
    {
      id: 'all',
      label: '全模块',
      icon: LayoutGrid,
      unlocked: heatmap.modules.length >= 7,
    },
  ];

  return (
    <ul className={styles.badgeGrid}>
      {badges.map((badge) => {
        const Icon = badge.icon;
        return (
          <li
            key={badge.id}
            className={styles.badge}
            data-unlocked={badge.unlocked}
          >
            <span className={styles.badgeIcon}>
              {badge.unlocked ? <Icon size={17} /> : <Lock size={13} />}
            </span>
            <span>{badge.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
