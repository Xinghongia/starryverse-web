import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCompany, getCompanyWorks } from '../../lib/galgame/api';
import type {
  GalgameCompany,
  GalgameWorkSummary,
} from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

const PAGE_SIZE = 24;

const COMPANY_KIND_LABELS: Record<string, string> = {
  publisher: '发行商',
  developer: '开发商',
  brand: '品牌',
  other: '其他',
};

const LINK_LABELS: Record<string, string> = {
  official_site: '官网',
  vndb: 'VNDB',
  bangumi: 'Bangumi',
  erogamescape: 'ErogameScape',
  twitter: 'Twitter',
  web: '网页',
  wikipedia: '维基百科',
};

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function companyKindLabel(value: string | undefined): string {
  return value ? COMPANY_KIND_LABELS[value] ?? value : '会社';
}

function pickIntro(company: GalgameCompany): string {
  const intros = company.intros ?? [];
  const preferred =
    intros.find((item) => item.locale === 'zh-Hans') ||
    intros.find((item) => item.locale === 'zh-CN') ||
    intros.find((item) => item.locale === 'zh-Hant') ||
    intros.find((item) => item.locale === 'ja') ||
    intros[0];
  return preferred?.value ?? '';
}

export function GalgameCompanyPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [company, setCompany] = useState<GalgameCompany | null>(null);
  const [works, setWorks] = useState<GalgameWorkSummary[]>([]);
  const [workTotal, setWorkTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useDocumentTitle(company ? company.display_name : 'Galgame 会社');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void Promise.all([getCompany(id), getCompanyWorks(id, page, PAGE_SIZE)])
      .then(([companyData, workData]) => {
        if (controller.signal.aborted) return;
        setCompany(companyData);
        setWorks(
          (workData.items ?? [])
            .map((item) => item.work_summary)
            .filter(Boolean),
        );
        setWorkTotal(workData.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '会社加载失败');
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

  if (status === 'loading' && !company) {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <div className={styles.entityHead} aria-hidden="true">
          <Skeleton className={styles.entityLogo} />
          <div style={{ flex: 1 }}>
            <Skeleton style={{ width: 240, height: 30, marginBottom: 10 }} />
            <Skeleton style={{ width: '60%', height: 13 }} />
          </div>
        </div>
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

  if (status === 'error' && !company) {
    return (
      <div>
        <Link to="/galgame/companies" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回会社列表
        </Link>
        <ErrorState title="会社没加载出来" message={error} onRetry={reload} />
      </div>
    );
  }

  if (!company) return null;

  const intro = pickIntro(company);
  const seenSites = new Set<string>();
  const links = (company.links ?? [])
    .filter((link) => {
      if (!link.url) return false;
      const key = link.site || link.url;
      if (seenSites.has(key)) return false;
      seenSites.add(key);
      return true;
    })
    .slice(0, 8);
  const kind = companyKindLabel(company.company_kind);
  const workCount =
    typeof company.catalog_work_count === 'number'
      ? company.catalog_work_count.toLocaleString('zh-CN')
      : '';

  return (
    <div>
      <Link to="/galgame/companies" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回会社列表
      </Link>

      <header className={styles.entityHead}>
        <div className={styles.entityLogo}>
          {company.logo?.url ? (
            <img src={company.logo.url} alt="" />
          ) : (
            <span>{company.display_name.slice(0, 1)}</span>
          )}
        </div>
        <div className={styles.entityInfo}>
          <span className={styles.workKicker}>GALGAME / COMPANY</span>
          <h1 className={styles.entityTitle}>{company.display_name}</h1>
          <div className={styles.entityMeta}>
            <span>{kind}</span>
            {workCount && <span>资料库 {workCount} 部</span>}
            {workTotal > 0 && (
              <span>有资源 {workTotal.toLocaleString('zh-CN')} 部</span>
            )}
            {company.aliases && company.aliases.length > 0 && (
              <span>别名：{company.aliases.join('、')}</span>
            )}
          </div>
          {intro && <p className={styles.entityIntro}>{intro}</p>}
          {links.length > 0 && (
            <div className={styles.entityLinks}>
              {links.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.originLink}
                >
                  {LINK_LABELS[link.site] ?? link.site}
                </a>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className={styles.resultHead}>
        <span>作品 · 共 {workTotal.toLocaleString('zh-CN')} 部</span>
        <span>按资源更新时间排序</span>
      </div>

      {status === 'error' && (
        <p className={styles.inlineError}>{error}，下面是上一次加载的结果。</p>
      )}

      {works.length === 0 ? (
        <EmptyState
          title="这个会社还没有资源作品"
          description="可以到 kungal 原站查看会社的完整资料。"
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
