import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCompanies } from '../../lib/galgame/api';
import type { GalgameCompany } from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { useGridColumns } from './useGridColumns';

const PAGE_SIZE = 24;

const COMPANY_KIND_LABELS: Record<string, string> = {
  publisher: '发行商',
  developer: '开发商',
  brand: '品牌',
  other: '其他',
};

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function companyKindLabel(value: string | undefined): string {
  return value ? COMPANY_KIND_LABELS[value] ?? value : '会社';
}

function CompanyCard({ company }: { company: GalgameCompany }) {
  const logo = company.logo?.url;
  return (
    <Link
      to={`/galgame/company/${company.id}`}
      className={styles.companyCard}
    >
      <div className={styles.companyLogo}>
        {logo ? (
          <img src={logo} alt="" loading="lazy" />
        ) : (
          <span>{company.display_name.slice(0, 1)}</span>
        )}
      </div>
      <strong>{company.display_name}</strong>
      <small>
        {companyKindLabel(company.company_kind)}
        {typeof company.catalog_work_count === 'number'
          ? ` · ${company.catalog_work_count.toLocaleString('zh-CN')} 部作品`
          : ''}
      </small>
    </Link>
  );
}

function GridSkeleton() {
  return (
    <div className={styles.grid} aria-hidden="true">
      {Array.from({ length: PAGE_SIZE }, (_, index) => (
        <div key={index} className={styles.companyCard}>
          <Skeleton style={{ aspectRatio: '1', borderRadius: 4 }} />
          <Skeleton style={{ width: '76%', height: 12 }} />
          <Skeleton style={{ width: '54%', height: 10 }} />
        </div>
      ))}
    </div>
  );
}

export function GalgameCompaniesPage() {
  useDocumentTitle('Galgame 会社');
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [items, setItems] = useState<GalgameCompany[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const columns = useGridColumns();

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void getCompanies(page, PAGE_SIZE)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setTotal(data.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '会社加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [page, reloadKey]);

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

  const showSkeleton = status === 'loading' && items.length === 0;
  const missing =
    status === 'success' && items.length > 0
      ? (columns - (items.length % columns)) % columns
      : 0;

  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / COMPANIES</span>
          <h1 className={styles.heading}>会社</h1>
          <p className={styles.subheading}>
            按发行商、开发商和品牌浏览作品；数据来自 kungal.com。
          </p>
        </div>
      </header>

      <div className={styles.resultHead}>
        <span>
          {status === 'success'
            ? `共 ${total.toLocaleString('zh-CN')} 家会社`
            : '正在加载…'}
        </span>
        <span>数据来自 kungal.com，非官方接入</span>
      </div>

      {showSkeleton && <GridSkeleton />}

      {!showSkeleton && status === 'error' && (
        <ErrorState title="会社没加载出来" message={error} onRetry={reload} />
      )}

      {!showSkeleton && status === 'success' && items.length === 0 && (
        <EmptyState
          title="还没有会社"
          description="上游暂时没有返回会社，稍后再刷新看看。"
        />
      )}

      {!showSkeleton && items.length > 0 && (
        <div className={styles.grid}>
          {items.map((company) => (
            <CompanyCard key={company.id} company={company} />
          ))}
          {Array.from({ length: missing }, (_, index) => (
            <div
              key={`fill-${index}`}
              className={styles.fillCard}
              aria-hidden="true"
            >
              <div className={styles.companyCard}>
                <div className={styles.companyLogo} />
                <strong>占位</strong>
                <small>占位</small>
              </div>
            </div>
          ))}
        </div>
      )}

      {!showSkeleton && status === 'success' && total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          pageSizeOptions={[PAGE_SIZE]}
          onPageChange={changePage}
          unit="家"
        />
      )}
    </div>
  );
}
