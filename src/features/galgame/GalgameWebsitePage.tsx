import { ChevronLeft, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getWebsite } from '../../lib/galgame/api';
import type { GalgameWebsite } from '../../lib/galgame/types';
import styles from './galgame.module.css';

export function GalgameWebsitePage() {
  const { id = '' } = useParams();
  const host = id;
  const [website, setWebsite] = useState<GalgameWebsite | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  useDocumentTitle(website ? website.title : 'Galgame 网站');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void getWebsite(host)
      .then((data) => {
        if (controller.signal.aborted) return;
        setWebsite(data);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '网站加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [host]);

  if (status === 'loading') {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <div className={styles.entityHead} aria-hidden="true">
          <Skeleton className={styles.entityLogo} />
          <div style={{ flex: 1 }}>
            <Skeleton style={{ width: 220, height: 30, marginBottom: 10 }} />
            <Skeleton style={{ width: '60%', height: 13 }} />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error' || !website) {
    return (
      <div>
        <Link to="/galgame/websites" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回网站列表
        </Link>
        {status === 'error' ? (
          <ErrorState title="网站没加载出来" message={error} />
        ) : (
          <EmptyState
            title="没有找到这个网站"
            description="网站可能已下架或迁移。"
          />
        )}
      </div>
    );
  }

  const icon = website.icon?.url || website.external_icon_url || '';
  const urls = (website.urls ?? []).filter(Boolean);
  const tags = website.website_tags ?? [];

  return (
    <div>
      <Link to="/galgame/websites" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回网站列表
      </Link>

      <header className={styles.entityHead}>
        <div className={styles.entityLogo}>
          {icon ? (
            <img src={icon} alt="" />
          ) : (
            <span>{website.title.slice(0, 1)}</span>
          )}
        </div>
        <div className={styles.entityInfo}>
          <span className={styles.workKicker}>GALGAME / WEBSITE</span>
          <h1 className={styles.entityTitle}>{website.title}</h1>
          <div className={styles.entityMeta}>
            <span>{website.host}</span>
            {website.website_category && (
              <span>{website.website_category.label}</span>
            )}
            {website.founded && <span>成立于 {website.founded}</span>}
            {website.language && <span>{website.language}</span>}
          </div>
          {website.description && (
            <p className={styles.entityIntro}>{website.description}</p>
          )}
          {tags.length > 0 && (
            <div className={styles.tagRow}>
              {tags.map((tag) => (
                <span key={tag.id} className={styles.tagPill}>
                  {tag.label}
                </span>
              ))}
            </div>
          )}
          {urls.length > 0 && (
            <div className={styles.entityLinks}>
              {urls.map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.originLink}
                >
                  打开网站
                  <ExternalLink size={13} />
                </a>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className={styles.resultHead}>
        <span>
          {website.view_count ?? 0} 浏览 · {website.like_count ?? 0} 赞 ·{' '}
          {website.favorite_count ?? 0} 收藏 · {website.comment_count ?? 0} 评论
        </span>
        <span>数据来自 kungal.com，非官方接入</span>
      </div>
    </div>
  );
}
