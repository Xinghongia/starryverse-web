import {
  CalendarCheck,
  Check,
  Coins,
  Flame,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Server,
  Sparkles,
  Star,
  Wifi,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { SiteApiError } from '../../lib/site/api';
import {
  checkInJmDaily,
  getJmDaily,
  getJmProfile,
  updateJmSettings,
} from './api';
import type {
  MangaAccountProfile,
  MangaDaily,
  MangaDailyRecord,
} from './types';
import styles from './JmAccountPanel.module.css';

function errorText(reason: unknown): string {
  if (reason instanceof SiteApiError) return reason.message;
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

function localDayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function recordDayKey(value: string, fallbackYear: number): string {
  const raw = value.trim().replaceAll('/', '-');
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw);
  if (!match) {
    const short = /^(\d{1,2})-(\d{1,2})$/.exec(raw);
    if (!short) return '';
    return `${fallbackYear}-${String(short[1]).padStart(2, '0')}-${String(short[2]).padStart(2, '0')}`;
  }
  return `${match[1]}-${String(match[2]).padStart(2, '0')}-${String(match[3]).padStart(2, '0')}`;
}

function previousDayKey(key: string): string {
  const date = new Date(`${key}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() - 1);
  return localDayKey(date);
}

interface DailyView {
  today: MangaDailyRecord | null;
  todaySigned: boolean;
  streak: number;
  days: { record: MangaDailyRecord; key: string; label: string; isToday: boolean }[];
}

function buildDailyView(daily: MangaDaily | null): DailyView {
  if (!daily?.records.length) {
    return { today: null, todaySigned: false, streak: 0, days: [] };
  }
  const now = new Date();
  const todayKey = localDayKey(now);
  const fallbackIndex = now.getDate() - 1;
  const entries = daily.records.map((record, index) => ({
    record,
    index,
    key: recordDayKey(record.date, now.getFullYear()),
  }));
  const hasDates = entries.some((entry) => entry.key);
  const todayEntry = hasDates
    ? entries.find((entry) => entry.key === todayKey) ?? null
    : entries[fallbackIndex] ?? null;
  const dated = new Map(entries.filter((entry) => entry.key).map((entry) => [entry.key, entry.record]));
  let streak = 0;
  if (hasDates) {
    let key = todayKey;
    while (dated.get(key)?.signed) {
      streak += 1;
      key = previousDayKey(key);
      if (!key) break;
    }
  } else {
    let index = todayEntry?.index ?? -1;
    while (index >= 0 && daily.records[index]?.signed) {
      streak += 1;
      index -= 1;
    }
  }
  return {
    today: todayEntry?.record ?? null,
    todaySigned: Boolean(todayEntry?.record.signed),
    streak,
    days: entries.map((entry) => ({
      record: entry.record,
      key: entry.key,
      label: entry.key ? entry.key.slice(5).replace('-', '.') : String(entry.index + 1),
      isToday: entry === todayEntry,
    })),
  };
}

export function JmAccountPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { manga, refresh } = useSiteAuth();
  const [account, setAccount] = useState<MangaAccountProfile | null>(null);
  const [daily, setDaily] = useState<MangaDaily | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');
  const [dailyStatus, setDailyStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [dailyError, setDailyError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const linked = manga.jm.status === 'linked';

  useEffect(() => {
    if (!open || !linked) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    void getJmProfile(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setAccount(result);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(errorText(reason));
        setStatus('error');
      });
    return () => controller.abort();
  }, [open, linked, reloadKey]);

  useEffect(() => {
    if (!open || !linked) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setDailyStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setDailyError('');
    void getJmDaily(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setDaily(result.daily);
        setDailyStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setDailyError(errorText(reason));
        setDailyStatus('error');
      });
    return () => controller.abort();
  }, [open, linked, reloadKey]);

  const view = useMemo(() => buildDailyView(daily), [daily]);
  const profile = account?.profile ?? manga.jm.profile;
  const settings = account?.settings ?? {
    imageShunt: manga.imageShunt,
    apiOrigin: manga.apiOrigin,
  };
  const apiHosts = account?.apiHosts ?? [];
  const apiHostLocked = account?.apiHostLocked ?? false;
  const loginOrigin = account?.loginOrigin ?? '';

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const signIn = async () => {
    if (!daily?.dailyId || view.todaySigned) return;
    setBusy('signin');
    setError('');
    try {
      const result = await checkInJmDaily(daily.dailyId);
      setNotice(result.message || '签到成功');
      const refreshed = await getJmDaily();
      setDaily(refreshed.daily);
      setDailyStatus('success');
    } catch (reason) {
      setDailyError(errorText(reason));
    } finally {
      setBusy('');
    }
  };

  const saveNetwork = async (patch: { imageShunt?: number; apiOrigin?: string }) => {
    setBusy(patch.apiOrigin !== undefined ? 'origin' : 'shunt');
    setError('');
    setNotice('');
    try {
      const result = await updateJmSettings(patch);
      await refresh();
      setAccount((current) =>
        current
          ? {
              ...current,
              settings: {
                imageShunt: result.manga.imageShunt,
                apiOrigin: result.manga.apiOrigin,
              },
            }
          : current,
      );
      setNotice(
        patch.apiOrigin !== undefined
          ? patch.apiOrigin
            ? 'API 域名已切换；下一次公开内容请求会优先走这条线路'
            : '已恢复自动选择 API 线路'
          : `图片分流已切换为线路 ${patch.imageShunt}`,
      );
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="JM 个人中心"
      eyebrow="JM / ACCOUNT"
      size="lg"
    >
      <div className={styles.panel}>
        {notice && <p className={styles.notice}>{notice}</p>}
        {error && <p className={styles.error}>{error}</p>}

        {status === 'loading' && !account ? (
          <div className={styles.profileSkeleton} aria-hidden="true">
            <Skeleton style={{ width: 64, height: 64, borderRadius: 20 }} />
            <div>
              <Skeleton style={{ width: 180, height: 18 }} />
              <Skeleton style={{ width: 240, height: 12, marginTop: 10 }} />
              <Skeleton style={{ width: 200, height: 8, marginTop: 12 }} />
            </div>
          </div>
        ) : status === 'error' ? (
          <div className={styles.loadError}>
            <p>{error || 'JM 资料加载失败'}</p>
            <Button variant="secondary" size="sm" icon={<RefreshCw size={13} />} onClick={reload}>
              重试
            </Button>
          </div>
        ) : (
          <section className={styles.profileCard}>
            <div className={styles.avatar}>
              {(profile?.username || manga.jm.username || 'J').slice(0, 1)}
            </div>
            <div className={styles.profileMain}>
              <span className={styles.kicker}>
                <Sparkles size={12} />
                JM MEMBER
              </span>
              <h3>{profile?.username || manga.jm.username || `用户 ${manga.jm.upstreamUserId}`}</h3>
              <div className={styles.levelRow}>
                <span className={styles.level}>
                  {profile?.levelName || 'JM 会员'} Lv.{profile?.level ?? 1}
                </span>
                <span className={styles.coin}>
                  <Coins size={13} />
                  {profile?.coin ?? 0} 金币
                </span>
                <span className={styles.favorite}>
                  <Star size={13} />
                  {profile?.favoriteCount ?? 0}
                  {profile?.favoriteMax ? ` / ${profile.favoriteMax}` : ''} 收藏
                </span>
              </div>
              <div className={styles.expBar} aria-hidden="true">
                <i style={{ width: `${Math.min(100, profile?.expPercent ?? 0)}%` }} />
              </div>
              <span className={styles.expText}>
                经验 {profile?.exp ?? 0} / {profile?.nextLevelExp ?? 0} · JM
                {manga.jm.upstreamUserId}
              </span>
            </div>
          </section>
        )}

        <section className={styles.section}>
          <header className={styles.sectionHead}>
            <div>
              <span className={styles.kicker}>DAILY CHECK-IN</span>
              <h3>
                <CalendarCheck size={16} />
                每日签到
              </h3>
            </div>
            {view.streak > 0 && (
              <span className={styles.streak}>
                <Flame size={14} />
                连续 {view.streak} 天
              </span>
            )}
          </header>

          {dailyStatus === 'loading' && !daily ? (
            <div className={styles.dailySkeleton} aria-hidden="true">
              {Array.from({ length: 14 }, (_, index) => (
                <Skeleton key={index} className={styles.daySkeleton} />
              ))}
            </div>
          ) : dailyStatus === 'error' ? (
            <p className={styles.inlineError}>{dailyError}</p>
          ) : (
            <>
              <div className={styles.dailySummary}>
                <div
                  className={`${styles.dailyState} ${
                    view.todaySigned ? styles.dailyDone : styles.dailyReady
                  }`}
                >
                  <span className={styles.dot} aria-hidden="true" />
                  <div>
                    <strong>
                      {view.todaySigned
                        ? '今天已签到'
                        : daily?.dailyId
                          ? '今天还未签到'
                          : '今天暂时无法签到'}
                    </strong>
                    <em>{daily?.eventName || '每日签到活动'}</em>
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  icon={
                    busy === 'signin' ? (
                      <Loader2 size={14} className={styles.spin} />
                    ) : (
                      <Check size={14} />
                    )
                  }
                  disabled={
                    busy === 'signin' ||
                    view.todaySigned ||
                    !daily?.dailyId ||
                    dailyStatus !== 'success'
                  }
                  onClick={() => void signIn()}
                >
                  {busy === 'signin'
                    ? '签到中…'
                    : view.todaySigned
                      ? '今日已签到'
                      : '立即签到'}
                </Button>
              </div>

              {view.days.length ? (
                <div className={styles.dayGrid}>
                  {view.days.map((day, index) => (
                    <div
                      key={`${day.key}-${index}`}
                      className={`${styles.day} ${day.record.signed ? styles.daySigned : ''} ${
                        day.isToday ? styles.dayToday : ''
                      } ${day.record.bonus ? styles.dayBonus : ''}`}
                      title={`${day.key || `第 ${index + 1} 天`}${day.record.signed ? '，已签到' : '，未签到'}`}
                    >
                      <b>{day.record.signed ? <Check size={14} /> : index + 1}</b>
                      <span>{day.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={styles.inlineEmpty}>上游没有返回签到日历，仍然可以点「立即签到」。</p>
              )}

              <p className={styles.dailyReward}>
                连续 3 天可获得 {daily?.threeDaysCoin ?? 0} 金币；签到奖励以 JM 上游为准。
              </p>
            </>
          )}
        </section>

        <section className={styles.section}>
          <header className={styles.sectionHead}>
            <div>
              <span className={styles.kicker}>NETWORK</span>
              <h3>
                <Wifi size={16} />
                线路偏好
              </h3>
            </div>
          </header>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <strong>
                <ImageIcon size={14} />
                图片分流线路
              </strong>
              <span>换线路会重新取章节图片清单；当前章节刷新后生效。</span>
            </div>
            <select
              className={styles.select}
              value={settings.imageShunt}
              disabled={busy === 'shunt'}
              onChange={(event) =>
                void saveNetwork({ imageShunt: Number(event.target.value) })
              }
            >
              {[1, 2, 3, 4].map((value) => (
                <option key={value} value={value}>
                  线路 {value}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.settingRow}>
            <div className={styles.settingCopy}>
              <strong>
                <Server size={14} />
                API 域名
              </strong>
              <span>
                {apiHostLocked
                  ? '服务器已用 JM_API_BASE 固定线路，个人中心不能切换。'
                  : '只影响公开内容与章节请求；账号数据仍固定在登录线路。'}
              </span>
            </div>
            <select
              className={styles.select}
              value={settings.apiOrigin}
              disabled={apiHostLocked || busy === 'origin' || !apiHosts.length}
              onChange={(event) =>
                void saveNetwork({ apiOrigin: event.target.value })
              }
            >
              <option value="">自动选择</option>
              {apiHosts.map((host) => (
                <option key={host} value={host}>
                  {host.replace(/^https?:\/\/(www\.)?/, '')}
                </option>
              ))}
            </select>
          </div>

          {loginOrigin && (
            <p className={styles.networkHint}>
              登录线路：{loginOrigin.replace(/^https?:\/\/(www\.)?/, '')}
              。切换 API 域名后，如果收藏/签到提示会话失效，请重新绑定 JM 账号。
            </p>
          )}
        </section>
      </div>
    </Modal>
  );
}
