import {
  Activity,
  ArrowRight,
  Database,
  RefreshCw,
  ScrollText,
  Ticket,
  UserPlus,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAdminOverview,
  type AdminOverview,
} from '../../lib/site/admin-api';
import {
  actionLabel,
  formatAdminTime,
} from './labels';
import styles from './admin.module.css';

export function AdminOverviewPage() {
  useDocumentTitle('后台概览');
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getAdminOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : '后台数据加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className={styles.page}>
        <div className={styles.stats}>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className={styles.skeletonStat} />
          ))}
        </div>
        <Skeleton className={styles.skeletonBlock} />
      </div>
    );
  }

  if (error && !data) {
    return <ErrorState title="后台概览没加载出来" message={error} onRetry={load} />;
  }

  if (!data) return null;

  const cloudTotal = Object.values(data.collections).reduce(
    (sum, value) => sum + value,
    0,
  );

  return (
    <div className={styles.page}>
      <section className={`${styles.hero} corner-ticks`}>
        <div>
          <span className={styles.eyebrow}>TONIGHT'S PAPERWORK</span>
          <h2>值班室今天也在正常营业</h2>
          <p>
            用户、邀请码、云端数据和操作日志都在这边。所有后台操作都会落日志，密码和 token
            不会出现在这里。
          </p>
        </div>
        <div className={styles.heroActions}>
          <Link to="/admin/invites" className={styles.primaryLink}>
            <Ticket size={15} />
            生成邀请码
          </Link>
          <Link to="/admin/users" className={styles.secondaryLink}>
            <Users size={15} />
            用户管理
          </Link>
          <button type="button" className={styles.ghostButton} onClick={() => void load()}>
            <RefreshCw size={14} />
            刷新
          </button>
        </div>
      </section>

      <section className={styles.stats}>
        <StatCard
          icon={<Users size={18} />}
          label="用户总数"
          value={data.users.total}
          note={`管理员 ${data.users.admins} 人`}
          tone="sakura"
        />
        <StatCard
          icon={<UserPlus size={18} />}
          label="近 7 天注册"
          value={data.users.recent7d}
          note="含所有新账号"
          tone="gold"
        />
        <StatCard
          icon={<Activity size={18} />}
          label="活跃登录"
          value={data.sessions.active}
          note="未过期且未撤销"
          tone="accent"
        />
        <StatCard
          icon={<Ticket size={18} />}
          label="未用邀请码"
          value={data.invites.unused}
          note={`已用 ${data.invites.used} · 过期 ${data.invites.expired}`}
          tone="ink"
        />
      </section>

      <div className={styles.split}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <div>
              <h3>云端数据</h3>
              <p>管理员可查看内容，但每次查看都会记日志。</p>
            </div>
            <Database size={18} />
          </header>
          <div className={styles.miniStats}>
            <MiniStat label="书架" value={data.collections.shelf ?? 0} />
            <MiniStat label="动漫历史" value={data.collections.anime_history ?? 0} />
            <MiniStat label="小说进度" value={data.collections.novel_progress ?? 0} />
            <MiniStat
              label="轻小说进度"
              value={data.collections.lightnovel_progress ?? 0}
            />
            <MiniStat label="听书进度" value={data.collections.audio_progress ?? 0} />
            <MiniStat label="动漫收藏" value={data.collections.anime_favorites ?? 0} />
            <MiniStat label="短剧历史" value={data.collections.drama_history ?? 0} />
            <MiniStat label="短剧收藏" value={data.collections.drama_favorites ?? 0} />
            <MiniStat label="漫画收藏" value={data.collections.manga_favorites ?? 0} />
            <MiniStat label="漫画历史" value={data.collections.manga_history ?? 0} />
            <MiniStat label="美图收藏" value={data.collections.gallery_favorites ?? 0} />
            <MiniStat label="美图历史" value={data.collections.gallery_history ?? 0} />
          </div>
          <p className={styles.cardFoot}>当前云端活动记录共 {cloudTotal} 条。</p>
        </section>

        <section className={styles.card}>
          <header className={styles.cardHead}>
            <div>
              <h3>最近操作</h3>
              <p>注册、登录、邀请码和后台动作。</p>
            </div>
            <Link to="/admin/logs" className={styles.inlineLink}>
              全部日志 <ArrowRight size={13} />
            </Link>
          </header>
          {data.recentLogs.length === 0 ? (
            <p className={styles.empty}>还没有日志。</p>
          ) : (
            <ul className={styles.logList}>
              {data.recentLogs.map((log) => (
                <li key={log.id}>
                  <span className={styles.logDot} />
                  <div>
                    <strong>{actionLabel(log.action)}</strong>
                    <span>
                      {log.actorUsername || '系统'} · {formatAdminTime(log.createdAt)}
                    </span>
                  </div>
                  <ScrollText size={14} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  note: string;
  tone: 'sakura' | 'gold' | 'accent' | 'ink';
}) {
  return (
    <article className={styles.statCard} data-tone={tone}>
      <span className={styles.statIcon}>{icon}</span>
      <strong>{value.toLocaleString('zh-CN')}</strong>
      <span className={styles.statLabel}>{label}</span>
      <small>{note}</small>
    </article>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className={styles.miniStat}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
