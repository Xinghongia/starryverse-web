import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getWebsiteCategories, getWebsites } from '../../lib/galgame/api';
import type {
  GalgameWebsite,
  GalgameWebsiteCategory,
} from '../../lib/galgame/types';
import styles from './galgame.module.css';

function WebsiteRow({ website }: { website: GalgameWebsite }) {
  const icon = website.icon?.url || website.external_icon_url || '';
  return (
    <Link
      to={`/galgame/website/${encodeURIComponent(website.host)}`}
      className={styles.websiteItem}
    >
      <span className={styles.websiteIcon}>
        {icon ? (
          <img src={icon} alt="" loading="lazy" />
        ) : (
          <em>{website.title.slice(0, 1)}</em>
        )}
      </span>
      <span className={styles.websiteMain}>
        <strong>{website.title}</strong>
        <small>{website.host}</small>
        {website.description && (
          <small className={styles.websiteDescription}>
            {website.description}
          </small>
        )}
        <span className={styles.websiteTags}>
          {website.website_category && (
            <em>{website.website_category.label}</em>
          )}
          {(website.website_tags ?? []).slice(0, 4).map((tag) => (
            <em key={tag.id}>{tag.label}</em>
          ))}
        </span>
      </span>
    </Link>
  );
}

export function GalgameWebsitesPage() {
  useDocumentTitle('Galgame 网站');
  const [categories, setCategories] = useState<GalgameWebsiteCategory[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [items, setItems] = useState<GalgameWebsite[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    void getWebsiteCategories()
      .then((data) => setCategories(data.items ?? []))
      .catch(() => {
        // 分类失败不影响网站列表。
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    setCursor(null);
    void getWebsites(undefined, categoryId || undefined)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setCursor(data.next_cursor ?? null);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '网站加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [categoryId, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const loadMore = async () => {
    if (more || !cursor) return;
    setMore(true);
    try {
      const data = await getWebsites(cursor, categoryId || undefined);
      setItems((current) => [...current, ...(data.items ?? [])]);
      setCursor(data.next_cursor ?? null);
    } catch {
      // 保留已加载网站，下次再点。
    } finally {
      setMore(false);
    }
  };

  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / WEBSITES</span>
          <h1 className={styles.heading}>网站资料库</h1>
          <p className={styles.subheading}>
            收录 Galgame 相关网站，按分类筛选；点击进入网站详情。
          </p>
        </div>
      </header>

      <div className={styles.toolbar}>
        <span className={styles.toolbarLabel}>分类</span>
        <Chip active={!categoryId} onClick={() => setCategoryId('')}>
          全部
        </Chip>
        {categories.map((category) => (
          <Chip
            key={category.id}
            active={category.id === categoryId}
            onClick={() => setCategoryId(category.id)}
          >
            {category.label}
          </Chip>
        ))}
      </div>

      {status === 'loading' && (
        <div className={styles.websiteList} aria-hidden="true">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className={styles.websiteItem}>
              <Skeleton style={{ width: 48, height: 48, borderRadius: 6 }} />
              <div style={{ flex: 1 }}>
                <Skeleton style={{ width: '40%', height: 13 }} />
                <Skeleton
                  style={{ width: '68%', height: 10, marginTop: 8 }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {status === 'error' && (
        <ErrorState title="网站没加载出来" message={error} onRetry={reload} />
      )}

      {status === 'success' && items.length === 0 && (
        <EmptyState
          title="这个分类还没有网站"
          description="换个分类，或者稍后再来看看。"
        />
      )}

      {status === 'success' && items.length > 0 && (
        <div className={styles.websiteList}>
          {items.map((website) => (
            <WebsiteRow key={website.id} website={website} />
          ))}
          {cursor && (
            <div className={styles.loadMoreRow}>
              <Button
                variant="secondary"
                size="sm"
                disabled={more}
                onClick={() => void loadMore()}
              >
                {more ? '加载中…' : '加载更多网站'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
