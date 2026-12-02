import clsx from 'clsx';
import { Bell, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import { Skeleton } from '../../../components/ui/Skeleton';
import {
  WEEKDAY_LABELS,
  addDays,
  formatDateKey,
  formatWeekRange,
  parseDateKey,
  startOfWeek,
} from '../../../lib/format/date';
import { formatSchedule } from '../../../lib/format/schedule';
import type { CalendarVideo } from '../../../lib/myuko';
import { useCalendar } from '../hooks/useCalendar';
import styles from './FollowingCalendar.module.css';

export function FollowingCalendar({
  loggedIn,
  onRequireLogin,
}: {
  loggedIn: boolean;
  onRequireLogin: () => void;
}) {
  const [selectedDate, setSelectedDate] = useState(() => formatDateKey(new Date()));
  const [todayKey] = useState(() => formatDateKey(new Date()));
  const [onlySubscribed, setOnlySubscribed] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const calendar = useCalendar(selectedDate);
  const selected = parseDateKey(selectedDate);
  const weekStart = startOfWeek(selected);
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const effectiveSubscribed = (video: CalendarVideo) =>
    overrides[video.videoId] ?? video.isSubscribed;

  const allVideos = calendar.data?.groups.flatMap((group) => group.videos) ?? [];
  const subscribedCount = allVideos.filter(effectiveSubscribed).length;
  const groups = (calendar.data?.groups ?? [])
    .map((group) => ({
      ...group,
      videos: group.videos.filter(
        (video) => !onlySubscribed || effectiveSubscribed(video),
      ),
    }))
    .filter((group) => group.videos.length > 0);

  const toggleSubscribe = async (video: CalendarVideo) => {
    if (!loggedIn) {
      onRequireLogin();
      return;
    }
    if (busyId) return;
    const desired = !effectiveSubscribed(video);
    setBusyId(video.videoId);
    setNotice('');
    try {
      const { myukoApi } = await import('../../../lib/myuko/browser');
      await myukoApi.subscribeVideo(video.videoId, desired);
      setOverrides((current) => ({ ...current, [video.videoId]: desired }));
      setNotice(
        desired
          ? `已加入追番：${video.videoName}`
          : `已取消追番：${video.videoName}`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '追番操作失败');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className={styles.calendar}>
      <div className={styles.weekBar}>
        <div className={styles.weekNav}>
          <button
            type="button"
            className={styles.weekArrow}
            aria-label="上一周"
            onClick={() => setSelectedDate(formatDateKey(addDays(selected, -7)))}
          >
            <ChevronLeft size={16} />
          </button>
          <span className={styles.weekLabel}>{formatWeekRange(weekStart)}</span>
          <button
            type="button"
            className={styles.weekArrow}
            aria-label="下一周"
            onClick={() => setSelectedDate(formatDateKey(addDays(selected, 7)))}
          >
            <ChevronRight size={16} />
          </button>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setSelectedDate(todayKey)}
        >
          回到今天
        </Button>
      </div>

      <div className={styles.days}>
        {days.map((day, index) => {
          const key = formatDateKey(day);
          const active = key === selectedDate;
          const isToday = key === todayKey;
          return (
            <button
              key={key}
              type="button"
              className={clsx(styles.day, active && styles.dayActive)}
              aria-pressed={active}
              aria-label={`${day.getMonth() + 1}月${day.getDate()}日 周${WEEKDAY_LABELS[index]}`}
              onClick={() => setSelectedDate(key)}
            >
              <span className={styles.dayWeek}>周{WEEKDAY_LABELS[index]}</span>
              <span className={styles.dayNum}>{day.getDate()}</span>
              <span
                className={clsx(styles.dayDot, isToday && styles.dayDotToday)}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>

      <div className={styles.toolbar}>
        <Chip
          active={onlySubscribed}
          onClick={() => setOnlySubscribed((value) => !value)}
        >
          只看已追{subscribedCount > 0 ? ` · ${subscribedCount}` : ''}
        </Chip>
        {notice && <span className={styles.notice}>{notice}</span>}
        {!loggedIn && (
          <button type="button" className={styles.loginHint} onClick={onRequireLogin}>
            登录后可追番
          </button>
        )}
      </div>

      {calendar.status === 'loading' && <CalendarSkeleton />}

      {calendar.status === 'error' && (
        <ErrorState
          title="放送日历没加载出来"
          message={calendar.error?.message}
          onRetry={calendar.reload}
        />
      )}

      {calendar.status === 'success' && groups.length === 0 && (
        <EmptyState
          title={onlySubscribed ? '这一天没有已追的更新' : '这一天没有放送'}
          description={
            onlySubscribed
              ? '取消「只看已追」看看这一天还有哪些作品。'
              : '换一天看看，或者去分类页随便逛逛。'
          }
        />
      )}

      {calendar.status === 'success' &&
        groups.map((group) => (
          <section key={group.updateTime} className={styles.group}>
            <h3 className={styles.groupTime}>
              <Clock size={14} />
              {group.updateTime}
            </h3>
            <div className={styles.rows}>
              {group.videos.map((video) => {
                const subscribed = effectiveSubscribed(video);
                return (
                  <article key={video.videoId} className={styles.row}>
                    <Link to={`/anime/${video.videoId}`} className={styles.cover}>
                      {video.coverUrl ? (
                        <img
                          src={video.coverUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span>{video.videoName.slice(0, 1)}</span>
                      )}
                    </Link>
                    <div className={styles.info}>
                      <Link to={`/anime/${video.videoId}`} className={styles.name}>
                        {video.videoName}
                      </Link>
                      <p className={styles.meta}>
                        {[video.episodeNum, video.categoryName, video.typeItemName]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <p className={styles.schedule}>
                        {formatSchedule(video.updateDesc)}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={clsx(styles.bell, subscribed && styles.bellActive)}
                      aria-pressed={subscribed}
                      aria-label={
                        subscribed
                          ? `取消追番 ${video.videoName}`
                          : `追番 ${video.videoName}`
                      }
                      disabled={busyId === video.videoId}
                      onClick={() => void toggleSubscribe(video)}
                    >
                      <Bell size={17} fill={subscribed ? 'currentColor' : 'none'} />
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
    </div>
  );
}

function CalendarSkeleton() {
  return (
    <div className={styles.skeletonRows}>
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className={styles.skeletonRow}>
          <Skeleton className={styles.skeletonCover} />
          <div className={styles.skeletonText}>
            <Skeleton className={styles.skeletonTitle} />
            <Skeleton className={styles.skeletonMeta} />
          </div>
        </div>
      ))}
    </div>
  );
}
