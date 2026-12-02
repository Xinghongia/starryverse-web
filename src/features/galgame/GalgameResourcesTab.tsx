import { Copy, ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { formatCommentTime } from '../../lib/format/date';
import { downloadResource, getWorkResources } from '../../lib/galgame/api';
import type {
  GalgameResource,
  GalgameResourceDownload,
} from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { languageLabel, platformLabel, resourceTypeLabel } from './work';

function timeText(value: string): string {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? formatCommentTime(timestamp) : '';
}

export function GalgameResourcesTab({ workId }: { workId: string }) {
  const [resources, setResources] = useState<GalgameResource[]>([]);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [downloadingId, setDownloadingId] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [download, setDownload] = useState<{
    resource: GalgameResource;
    data: GalgameResourceDownload;
  } | null>(null);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void getWorkResources(workId)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResources(data.items ?? []);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '资源加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [workId, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const fetchDownload = async (resource: GalgameResource) => {
    if (downloadingId) return;
    setDownloadingId(resource.id);
    setDownloadError('');
    try {
      const data = await downloadResource(resource.id);
      setDownload({ resource, data });
    } catch (reason) {
      setDownloadError(
        reason instanceof Error ? reason.message : '下载信息获取失败',
      );
    } finally {
      setDownloadingId('');
    }
  };

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(''), 1500);
    } catch {
      // 剪贴板不可用时保持原文可手动选中。
    }
  };

  if (status === 'loading') {
    return (
      <div className={styles.resourceList} aria-hidden="true">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className={styles.resourceRow}>
            <Skeleton style={{ width: '42%', height: 15 }} />
            <Skeleton
              style={{ width: '70%', height: 11, marginTop: 10 }}
            />
            <Skeleton style={{ width: 96, height: 30, marginTop: 14 }} />
          </div>
        ))}
      </div>
    );
  }

  if (status === 'error') {
    return <ErrorState title="资源没加载出来" message={error} onRetry={reload} />;
  }

  if (resources.length === 0) {
    return (
      <EmptyState
        title="这部作品还没有下载资源"
        description="可以到 kungal 原站看看，或者稍后再来。"
        action={
          <Button variant="secondary" onClick={reload}>
            刷新
          </Button>
        }
      />
    );
  }

  return (
    <div>
      <div className={styles.resultHead}>
        <span>共 {resources.length} 个资源</span>
        <span>下载链接来自 kungal.com，非官方接入</span>
      </div>

      {downloadError && <p className={styles.inlineError}>{downloadError}</p>}

      <div className={styles.resourceList}>
        {resources.map((resource) => {
          const meta = [
            resourceTypeLabel(resource.resource_type),
            resource.resource_platforms
              .map(platformLabel)
              .join(' / '),
            resource.resource_languages
              .map(languageLabel)
              .join(' / '),
            resource.provider_names.join(' / '),
            resource.size,
            `${resource.download_count} 次下载`,
            timeText(resource.updated_at),
          ].filter(Boolean);
          const expired = resource.state === 'expired';
          return (
            <article key={resource.id} className={styles.resourceRow}>
              <div className={styles.resourceHead}>
                <strong>
                  {resource.title || resourceTypeLabel(resource.resource_type)}
                  {resource.version_label ? ` · ${resource.version_label}` : ''}
                </strong>
                <span
                  className={
                    expired ? styles.stateExpired : styles.stateValid
                  }
                >
                  {expired ? '已失效' : '可用'}
                </span>
              </div>
              <div className={styles.resourceMeta}>
                {meta.map((item) => (
                  <span key={item}>{item}</span>
                ))}
              </div>
              <div className={styles.resourceActions}>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={expired || downloadingId === resource.id}
                  onClick={() => void fetchDownload(resource)}
                >
                  {downloadingId === resource.id ? '获取中…' : '获取下载'}
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      <Modal
        open={Boolean(download)}
        onClose={() => setDownload(null)}
        title="下载信息"
        eyebrow="GALGAME / RESOURCE"
        size="md"
      >
        {download && (
          <div className={styles.downloadBody}>
            <p className={styles.downloadTitle}>
              {download.resource.title ||
                resourceTypeLabel(download.resource.resource_type)}
            </p>

            <div className={styles.downloadLinks}>
              {download.data.download_urls.length > 0 ? (
                download.data.download_urls.map((url) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.downloadLink}
                  >
                    <span>{url}</span>
                    <ExternalLink size={13} />
                  </a>
                ))
              ) : (
                <p className={styles.modalNote}>没有可用的下载链接。</p>
              )}
            </div>

            {download.data.extraction_code && (
              <div className={styles.codeRow}>
                <span>提取码</span>
                <code>{download.data.extraction_code}</code>
                <button
                  type="button"
                  className={styles.copyButton}
                  onClick={() =>
                    void copy(download.data.extraction_code, 'code')
                  }
                >
                  <Copy size={13} />
                  {copied === 'code' ? '已复制' : '复制'}
                </button>
              </div>
            )}

            {download.data.archive_password && (
              <div className={styles.codeRow}>
                <span>解压码</span>
                <code>{download.data.archive_password}</code>
                <button
                  type="button"
                  className={styles.copyButton}
                  onClick={() =>
                    void copy(download.data.archive_password, 'password')
                  }
                >
                  <Copy size={13} />
                  {copied === 'password' ? '已复制' : '复制'}
                </button>
              </div>
            )}

            <p className={styles.modalNote}>
              链接由 kungal.com 用户分享，可能失效；请注意下载安全。
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
