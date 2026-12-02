import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { SectionHeader } from '../../../components/layout/SectionHeader';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/Skeleton';
import {
  getMangaHome,
  getMangaWeek,
  getMangaWeekList,
} from '../../manga/api';
import { MangaCard } from '../../manga/MangaCard';
import { MangaGrid } from '../../manga/MangaGrid';
import type {
  MangaHomeBlock,
  MangaListPage,
  MangaWeek,
} from '../../manga/types';
import styles from './MangaHomeView.module.css';

const WEEKLY_STEP = 12;

/** 上游期数文本没有空格（2026第267期11.27 - 11.20），这里补成可读格式。 */
function formatPeriodLabel(label: string): string {
  const match = /^(\d{4})\s*第\s*(\d+)\s*期\s*(.*)$/.exec(label.trim());
  if (!match) return label;
  const dates = match[3]?.trim().replace(/\s*-\s*/, ' – ');
  return `${match[1]} · 第${match[2]}期${dates ? ` · ${dates}` : ''}`;
}

function MangaHomeSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <Skeleton className={styles.skeletonHero} />
      {[0, 1].map((row) => (
        <div key={row} className={styles.skeletonSection}>
          <Skeleton style={{ width: 160, height: 24 }} />
          <div className={styles.skeletonStrip}>
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className={styles.skeletonCard}>
                <Skeleton className={styles.skeletonCover} />
                <Skeleton style={{ width: '78%', height: 12, marginTop: 8 }} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function MangaStrip({ block }: { block: MangaHomeBlock }) {
  const moreTo =
    block.filter && !/^\d+$/.test(block.filter)
      ? `/browse?type=manga&mc=${encodeURIComponent(block.filter)}`
      : '/browse?type=manga';
  return (
    <section className={styles.section}>
      <SectionHeader
        index={String(block.id || '').padStart(2, '0')}
        title={block.title}
        eyebrow={block.type === 'category_id' ? '分类更新' : 'MANGA PICK'}
        action={
          <Link to={moreTo} className={styles.moreLink}>
            看更多
            <ChevronRight size={13} />
          </Link>
        }
      />
      <div className={styles.strip}>
        {block.items.map((item, index) => (
          <div key={item.id} className={styles.stripItem}>
            <MangaCard item={item} index={index} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function MangaHomeView() {
  const [blocks, setBlocks] = useState<MangaHomeBlock[]>([]);
  const [week, setWeek] = useState<MangaWeek | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [periodId, setPeriodId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [weekly, setWeekly] = useState<MangaListPage | null>(null);
  const [weeklyStatus, setWeeklyStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [weeklyError, setWeeklyError] = useState('');
  const [weeklyLimit, setWeeklyLimit] = useState(WEEKLY_STEP);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void Promise.all([
      getMangaHome(controller.signal),
      getMangaWeek(controller.signal).catch(() => null),
    ])
      .then(([home, weekResult]) => {
        if (controller.signal.aborted) return;
        setBlocks(home.blocks);
        if (weekResult) {
          setWeek(weekResult);
          setPeriodId((current) => current || weekResult.periods[0]?.id || '');
          setTypeId((current) => current || weekResult.types[0]?.id || '');
        }
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '漫画首页加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (!periodId) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setWeeklyStatus('loading');
    setWeeklyError('');
    setWeeklyLimit(WEEKLY_STEP);
    void getMangaWeekList(periodId, typeId, 1, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setWeekly(result);
        setWeeklyStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setWeeklyError(reason instanceof Error ? reason.message : '每周必看加载失败');
        setWeeklyStatus('error');
      });
    return () => controller.abort();
  }, [periodId, typeId]);

  const heroItems = useMemo(
    () => (blocks[0]?.items ?? []).slice(0, 3),
    [blocks],
  );
  const first = heroItems[0];

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  if (status === 'loading') return <MangaHomeSkeleton />;
  if (status === 'error') {
    return <ErrorState message={error} onRetry={reload} />;
  }
  if (!blocks.length && !week) {
    return (
      <EmptyState
        title="漫画书架还是空的"
        description="上游暂时没有返回内容，稍后再刷新看看。"
        action={<Button onClick={reload}>刷新</Button>}
      />
    );
  }

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.kicker}>
            <Sparkles size={13} />
            MANGA / 漫画工坊
          </span>
          <h2>
            一页一页，
            <em>慢慢看</em>
          </h2>
          <p>
            日漫、韩漫、同人和单本都在这里。收藏和历史会同步到本站账号云端，
            JM 官方云端默认只读，不会随手改。
          </p>
          <div className={styles.heroActions}>
            {first ? (
              <Link to={`/manga/${first.id}`} className={styles.primaryAction}>
                开始看漫画
                <ArrowRight size={14} />
              </Link>
            ) : null}
            <Link to="/browse?type=manga" className={styles.secondaryAction}>
              逛逛漫画库
            </Link>
            <a href="#manga-week" className={styles.ghostAction}>
              <CalendarDays size={14} />
              每周必看
            </a>
          </div>
        </div>
        <div className={styles.collage} aria-hidden={!first}>
          {heroItems[2] && (
            <div className={styles.posterC}>
              <img src={heroItems[2].cover} alt="" loading="lazy" />
            </div>
          )}
          {heroItems[1] && (
            <div className={styles.posterB}>
              <img src={heroItems[1].cover} alt="" loading="lazy" />
            </div>
          )}
          <div className={styles.posterA}>
            {first?.cover ? (
              <img src={first.cover} alt="" />
            ) : (
              <div className={styles.posterFallback}>漫画</div>
            )}
            <span className={styles.posterTag}>今日开卷</span>
          </div>
        </div>
      </section>

      <section id="manga-week" className={styles.section}>
        <SectionHeader index="01" title="每周必看" eyebrow="WEEKLY PICKS" />

        <div className={styles.weeklyToolbar}>
          <label className={styles.periodField}>
            <span className={styles.controlLabel}>
              <CalendarDays size={13} />
              期数
            </span>
            <span className={styles.selectWrap}>
              <select
                className={styles.periodSelect}
                aria-label="选择每周必看期数"
                value={periodId}
                disabled={!week?.periods.length}
                onChange={(event) => setPeriodId(event.target.value)}
              >
                {week?.periods.length ? (
                  week.periods.map((period) => (
                    <option key={period.id} value={period.id}>
                      {formatPeriodLabel(period.label)}
                    </option>
                  ))
                ) : (
                  <option value="">暂无可选期数</option>
                )}
              </select>
              <ChevronDown size={14} className={styles.selectChevron} aria-hidden="true" />
            </span>
          </label>

          <div className={styles.typeField} role="group" aria-label="每周必看类型">
            <span className={styles.controlLabel}>类型</span>
            <div className={styles.chips}>
              {week?.types.length ? (
                week.types.map((type) => (
                  <button
                    key={type.id}
                    type="button"
                    className={`${styles.chip} ${type.id === typeId ? styles.chipActive : ''}`}
                    onClick={() => setTypeId(type.id)}
                  >
                    {type.label}
                  </button>
                ))
              ) : (
                <span className={styles.controlEmpty}>类型加载中…</span>
              )}
            </div>
          </div>
        </div>

        {weeklyStatus === 'loading' && !weekly ? (
          <div className={styles.weeklySkeleton} aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className={styles.skeletonCard}>
                <Skeleton className={styles.skeletonCover} />
                <Skeleton style={{ width: '70%', height: 12, marginTop: 8 }} />
              </div>
            ))}
          </div>
        ) : weeklyStatus === 'error' ? (
          <p className={styles.inlineError}>{weeklyError}</p>
        ) : weekly?.items.length ? (
          <>
            <MangaGrid items={weekly.items.slice(0, weeklyLimit)} />
            {weekly.items.length > weeklyLimit && (
              <div className={styles.weeklyMore}>
                <Button
                  variant="secondary"
                  onClick={() =>
                    setWeeklyLimit((value) =>
                      Math.min(weekly.items.length, value + 6),
                    )
                  }
                >
                  再看一批
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className={styles.inlineEmpty}>这一期暂时没有内容，换一期看看。</p>
        )}
      </section>

      {blocks.map((block) => (
        <MangaStrip key={`${block.id}-${block.title}`} block={block} />
      ))}

      <section className={styles.footerCta}>
        <div>
          <span className={styles.kicker}>KEEP BROWSING</span>
          <h2>还没看够？去漫画库慢慢翻</h2>
          <p>分类、排行和搜索都在片库里；开启漫画频道后，收藏和历史会跟着账号走。</p>
        </div>
        <Link to="/browse?type=manga" className={styles.primaryAction}>
          进入漫画库
          <ArrowRight size={14} />
        </Link>
      </section>
    </div>
  );
}
