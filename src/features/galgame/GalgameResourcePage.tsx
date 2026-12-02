import { ChevronLeft, Copy, ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { formatCommentTime } from '../../lib/format/date';
import {
  downloadResource,
  getResourceDetail,
} from '../../lib/galgame/api';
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

function nodeText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const record = node as Record<string, unknown>;
  if (typeof record.value === 'string') return record.value;
  if (typeof record.text === 'string') return record.text;
  if (Array.isArray(record.children)) {
    const inner = record.children.map(nodeText).join('');
    return record.object === 'paragraph' || record.object === 'heading'
      ? `${inner}\n`
      : inner;
  }
  return '';
}

export function GalgameResourcePage() {
  const { id = '' } = useParams();
  const [resource, setResource] = useState<GalgameResource | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [download, setDownload] = useState<GalgameResourceDownload | null>(
    null,
  );
  const [copied, setCopied] = useState('');
  useDocumentTitle(
    resource?.work?.display_name || resource?.title || 'Galgame 资源',
  );

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void getResourceDetail(id)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResource(data);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '资源加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const fetchDownload = async () => {
    if (downloading || !resource) return;
    setDownloading(true);
    setDownloadError('');
    try {
      setDownload(await downloadResource(resource.id));
    } catch (reason) {
      setDownloadError(
        reason instanceof Error ? reason.message : '下载信息获取失败',
      );
    } finally {
      setDownloading(false);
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
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <Skeleton style={{ width: 280, height: 30, marginBottom: 12 }} />
        <Skeleton style={{ width: '60%', height: 13, marginBottom: 24 }} />
        <Skeleton style={{ width: '100%', height: 120 }} />
      </div>
    );
  }

  if (status === 'error' || !resource) {
    return (
      <div>
        <Link to="/galgame/resources" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回资源列表
        </Link>
        {status === 'error' ? (
          <ErrorState title="资源没加载出来" message={error} onRetry={reload} />
        ) : (
          <EmptyState
            title="没有找到这个资源"
            description="资源可能已迁移或下架。"
          />
        )}
      </div>
    );
  }

  const work = resource.work;
  const expired = resource.state === 'expired';
  const description = nodeText(resource.content)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const meta = [
    resourceTypeLabel(resource.resource_type),
    resource.resource_platforms.map(platformLabel).join(' / '),
    resource.resource_languages.map(languageLabel).join(' / '),
    resource.provider_names.join(' / '),
    resource.size,
    `${resource.download_count} 次下载`,
    timeText(resource.updated_at),
  ].filter(Boolean);

  return (
    <div>
      <Link to="/galgame/resources" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回资源列表
      </Link>

      <header className={styles.tagHead}>
        <span className={styles.workKicker}>GALGAME / RESOURCE</span>
        <h1 className={styles.entityTitle}>
          {work?.display_name || resource.title || '资源'}
          {resource.version_label ? ` · ${resource.version_label}` : ''}
        </h1>
        <div className={styles.entityMeta}>
          {meta.map((item) => (
            <span key={item}>{item}</span>
          ))}
          <span className={expired ? styles.stateExpired : styles.stateValid}>
            {expired ? '已失效' : '可用'}
          </span>
        </div>
        {work && (
          <div className={styles.entityLinks}>
            <Link
              to={`/galgame/${work.id}`}
              className={styles.originLink}
            >
              查看作品
            </Link>
          </div>
        )}
      </header>

      {description && (
        <section className={styles.detailSection}>
          <h2 className={styles.blockTitle}>资源说明</h2>
          <p className={styles.workIntro}>{description}</p>
        </section>
      )}

      {downloadError && <p className={styles.inlineError}>{downloadError}</p>}

      <div className={styles.resourceActions}>
        <Button
          variant="primary"
          disabled={expired || downloading}
          onClick={() => void fetchDownload()}
        >
          {downloading ? '获取中…' : expired ? '资源已失效' : '获取下载'}
        </Button>
      </div>

      <p className={styles.modalNote}>
        资源链接由 kungal.com 用户分享，注意下载安全；失效资源可以在原站反馈。
      </p>

      <Modal
        open={Boolean(download)}
        onClose={() => setDownload(null)}
        title="下载信息"
        eyebrow="GALGAME / RESOURCE"
      >
        {download && (
          <div className={styles.downloadBody}>
            <div className={styles.downloadLinks}>
              {download.download_urls.length > 0 ? (
                download.download_urls.map((url) => (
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

            {download.extraction_code && (
              <div className={styles.codeRow}>
                <span>提取码</span>
                <code>{download.extraction_code}</code>
                <button
                  type="button"
                  className={styles.copyButton}
                  onClick={() => void copy(download.extraction_code, 'code')}
                >
                  <Copy size={13} />
                  {copied === 'code' ? '已复制' : '复制'}
                </button>
              </div>
            )}

            {download.archive_password && (
              <div className={styles.codeRow}>
                <span>解压码</span>
                <code>{download.archive_password}</code>
                <button
                  type="button"
                  className={styles.copyButton}
                  onClick={() =>
                    void copy(download.archive_password, 'password')
                  }
                >
                  <Copy size={13} />
                  {copied === 'password' ? '已复制' : '复制'}
                </button>
              </div>
            )}

            <p className={styles.modalNote}>
              链接来自 kungal.com 用户分享，可能失效。
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
