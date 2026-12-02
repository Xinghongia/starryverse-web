import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getTag, getTagWorks } from '../../lib/galgame/api';
import type {
  GalgameTag,
  GalgameWorkSummary,
} from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

const PAGE_SIZE = 24;

const TAG_KIND_LABELS: Record<string, string> = {
  content: '内容标签',
  meta: '元标签',
};

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function tagIntro(tag: GalgameTag): string {
  const intros = tag.intros ?? [];
  const preferred =
    intros.find((item) => item.locale === 'zh-Hans') ||
    intros.find((item) => item.locale === 'zh-CN') ||
    intros.find((item) => item.locale === 'zh-Hant') ||
    intros.find((item) => item.locale === 'ja') ||
    intros[0];
  return preferred?.value ?? '';
}

export function GalgameTagPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [tag, setTag] = useState<GalgameTag | null>(null);
  const [works, setWorks] = useState<GalgameWorkSummary[]>([]);
  const [workTotal, setWorkTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useDocumentTitle(tag ? tag.display_name : 'Galgame 标签');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void Promise.all([getTag(id), getTagWorks(id, page, PAGE_SIZE)])
      .then(([tagData, workData]) => {
        if (controller.signal.aborted) return;
        setTag(tagData);
        setWorks(workData.items ?? []);
        setWorkTotal(workData.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '标签加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id, page, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const changePage = (next: number) => {
    const nextParams = new URLSearchParams(params);
    if (next > 1) nextParams.set('page', String(next));
    else nextParams.delete('page');
    setParams(nextParams);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (status === 'loading' && !tag) {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <Skeleton style={{ width: 260, height: 32, marginBottom: 12 }} />
        <Skeleton style={{ width: '50%', height: 13, marginBottom: 24 }} />
        <div className={styles.grid} aria-hidden="true">
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index} className={styles.skeletonCard}>
              <Skeleton className={styles.skeletonThumb} />
              <Skeleton style={{ width: '82%', height: 12 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (status === 'error' && !tag) {
    return (
      <div>
        <Link to="/galgame/tags" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回标签列表
        </Link>
        <ErrorState title="标签没加载出来" message={error} onRetry={reload} />
      </div>
    );
  }

  if (!tag) return null;

  const intro = tagIntro(tag);
  const subtags = tag.subtags ?? [];

  return (
    <div>
      <Link to="/galgame/tags" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回标签列表
      </Link>

      <header className={styles.tagHead}>
        <span className={styles.workKicker}>GALGAME / TAG</span>
        <h1 className={styles.entityTitle}>{tag.display_name}</h1>
        <div className={styles.entityMeta}>
          {tag.tag_kind && (
            <span>{TAG_KIND_LABELS[tag.tag_kind] ?? tag.tag_kind}</span>
          )}
          {typeof tag.catalog_work_count === 'number' && (
            <span>
              {tag.catalog_work_count.toLocaleString('zh-CN')} 部作品
            </span>
          )}
          {typeof tag.descendant_count === 'number' &&
            tag.descendant_count > 0 && (
              <span>{tag.descendant_count} 个子标签</span>
            )}
          {tag.is_sexual && <span>18+</span>}
        </div>
        {intro && <p className={styles.entityIntro}>{intro}</p>}
      </header>

      {subtags.length > 0 && (
        <section className={styles.subtagSection}>
          <h2 className={styles.blockTitle}>子标签</h2>
          <div className={styles.tagRow}>
            {subtags.map((subtag) => (
              <Link
                key={subtag.id}
                to={`/galgame/tag/${subtag.id}`}
                className={styles.tagPill}
              >
                {subtag.display_name}
                {typeof subtag.catalog_work_count === 'number' && (
                  <em>{subtag.catalog_work_count}</em>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className={styles.resultHead}>
        <span>作品 · 共 {workTotal.toLocaleString('zh-CN')} 部</span>
        <span>按资源更新时间排序</span>
      </div>

      {status === 'error' && (
        <p className={styles.inlineError}>{error}，下面是上一次加载的结果。</p>
      )}

      {works.length === 0 ? (
        <EmptyState
          title="这个标签下还没有资源作品"
          description="可以到 kungal 原站查看完整资料。"
        />
      ) : (
        <GalgameGrid items={works} fill />
      )}

      {workTotal > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={workTotal}
          pageSizeOptions={[PAGE_SIZE]}
          onPageChange={changePage}
          disabled={status === 'loading'}
          unit="部"
        />
      )}
    </div>
  );
}
