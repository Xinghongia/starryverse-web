import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getWalkthroughs } from '../../lib/galgame/api';
import type { GalgameWalkthrough } from '../../lib/galgame/types';
import styles from './galgame.module.css';

const LANGUAGE_LABELS: Record<string, string> = {
  ja: '日文',
  'zh-cn': '中文',
  'zh-tw': '繁体中文',
  en: '英文',
};

function WalkthroughRow({ walkthrough }: { walkthrough: GalgameWalkthrough }) {
  const meta = [
    walkthrough.source_site,
    walkthrough.source_author ? `作者 ${walkthrough.source_author}` : '',
    walkthrough.text_lang
      ? LANGUAGE_LABELS[walkthrough.text_lang] ?? walkthrough.text_lang
      : '',
    walkthrough.ending_count ? `${walkthrough.ending_count} 个结局` : '',
    walkthrough.segment_count ? `${walkthrough.segment_count} 个分段` : '',
    walkthrough.source_updated_date
      ? `更新 ${walkthrough.source_updated_date}`
      : '',
  ].filter(Boolean);

  return (
    <Link
      to={`/galgame/walkthrough/${walkthrough.id}`}
      className={styles.walkthroughItem}
    >
      <span className={styles.walkthroughMain}>
        <strong>
          作品 #{walkthrough.work_id} 的路线攻略
          {walkthrough.is_nsfw ? ' · 18+' : ''}
        </strong>
        <small>{meta.join(' · ') || '路线攻略'}</small>
        {walkthrough.chart_characters &&
          walkthrough.chart_characters.length > 0 && (
            <small>
              角色：
              {walkthrough.chart_characters
                .map(
                  (character) =>
                    character.catalog_character?.catalog_name?.display_name ||
                    character.source_name ||
                    character.key,
                )
                .join('、')}
            </small>
          )}
      </span>
      <span className={styles.walkthroughArrow}>查看</span>
    </Link>
  );
}

export function GalgameWalkthroughsPage() {
  useDocumentTitle('Galgame 攻略');
  const [items, setItems] = useState<GalgameWalkthrough[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    setCursor(null);
    void getWalkthroughs()
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setCursor(data.next_cursor ?? null);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '攻略加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const loadMore = async () => {
    if (more || !cursor) return;
    setMore(true);
    try {
      const data = await getWalkthroughs(cursor);
      setItems((current) => [...current, ...(data.items ?? [])]);
      setCursor(data.next_cursor ?? null);
    } catch {
      // 保留已加载攻略，下次再点。
    } finally {
      setMore(false);
    }
  };

  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / WALKTHROUGHS</span>
          <h1 className={styles.heading}>攻略</h1>
          <p className={styles.subheading}>
            公开的路线攻略索引；完整路线图请到原站查看。
          </p>
        </div>
      </header>

      {status === 'loading' && (
        <div className={styles.walkthroughList} aria-hidden="true">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className={styles.walkthroughItem}>
              <div style={{ flex: 1 }}>
                <Skeleton style={{ width: '42%', height: 14 }} />
                <Skeleton
                  style={{ width: '70%', height: 11, marginTop: 9 }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {status === 'error' && (
        <ErrorState title="攻略没加载出来" message={error} onRetry={reload} />
      )}

      {status === 'success' && items.length === 0 && (
        <EmptyState
          title="还没有攻略"
          description="上游暂时没有返回攻略，稍后再看看。"
        />
      )}

      {status === 'success' && items.length > 0 && (
        <div className={styles.walkthroughList}>
          {items.map((walkthrough) => (
            <WalkthroughRow
              key={walkthrough.id}
              walkthrough={walkthrough}
            />
          ))}
          {cursor && (
            <div className={styles.loadMoreRow}>
              <Button
                variant="secondary"
                size="sm"
                disabled={more}
                onClick={() => void loadMore()}
              >
                {more ? '加载中…' : '加载更多攻略'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
