import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getStaff, getStaffCredits } from '../../lib/galgame/api';
import type {
  GalgameCredit,
  GalgameStaff,
} from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { workCover, workTitle } from './work';

const GENDER_LABELS: Record<string, string> = {
  male: '男',
  female: '女',
  other: '其他',
};

function staffIntro(staff: GalgameStaff): string {
  const intros = staff.intros ?? [];
  const preferred =
    intros.find((item) => item.locale === 'zh-Hans') ||
    intros.find((item) => item.locale === 'zh-CN') ||
    intros.find((item) => item.locale === 'zh-Hant') ||
    intros.find((item) => item.locale === 'ja') ||
    intros[0];
  return preferred?.value ?? '';
}

function birthday(staff: GalgameStaff): string {
  if (!staff.birth_year) return '';
  const month = staff.birth_month ? String(staff.birth_month).padStart(2, '0') : '';
  const day = staff.birth_day ? String(staff.birth_day).padStart(2, '0') : '';
  return [staff.birth_year, month, day].filter(Boolean).join('-');
}

function CreditRow({ credit }: { credit: GalgameCredit }) {
  const { galgame } = useSiteAuth();
  const work = credit.work_summary;
  const cover = workCover(work, galgame.enabled);
  const roles = [
    ...(credit.credit_roles ?? []).map((role) => role.display_name),
    ...(credit.characters ?? []).map((character) => `饰 ${character.display_name}`),
  ];
  return (
    <Link to={`/galgame/${work.id}`} className={styles.creditItem}>
      <span className={styles.creditCover}>
        {cover ? (
          <img src={cover} alt="" loading="lazy" />
        ) : (
          <em>{workTitle(work).slice(0, 1)}</em>
        )}
      </span>
      <span className={styles.creditMain}>
        <strong>{workTitle(work)}</strong>
        <small>{roles.join(' · ') || '参与作品'}</small>
      </span>
    </Link>
  );
}

export function GalgameStaffDetailPage() {
  const { id = '' } = useParams();
  const [staff, setStaff] = useState<GalgameStaff | null>(null);
  const [credits, setCredits] = useState<GalgameCredit[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  useDocumentTitle(staff ? staff.display_name : 'Galgame Staff');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    setCursor(null);
    void Promise.all([getStaff(id), getStaffCredits(id)])
      .then(([staffData, creditData]) => {
        if (controller.signal.aborted) return;
        setStaff(staffData);
        setCredits(creditData.items ?? []);
        setCursor(creditData.next_cursor ?? null);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : 'Staff 加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const loadMore = async () => {
    if (more || !cursor) return;
    setMore(true);
    try {
      const data = await getStaffCredits(id, cursor);
      setCredits((current) => [...current, ...(data.items ?? [])]);
      setCursor(data.next_cursor ?? null);
    } catch {
      // 保留已加载内容，下次再点。
    } finally {
      setMore(false);
    }
  };

  if (status === 'loading' && !staff) {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <div className={styles.entityHead} aria-hidden="true">
          <Skeleton className={styles.entityLogo} />
          <div style={{ flex: 1 }}>
            <Skeleton style={{ width: 200, height: 30, marginBottom: 10 }} />
            <Skeleton style={{ width: '60%', height: 13 }} />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error' && !staff) {
    return (
      <div>
        <Link to="/galgame/staff" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回 Staff 检索
        </Link>
        <ErrorState title="Staff 没加载出来" message={error} onRetry={reload} />
      </div>
    );
  }

  if (!staff) return null;

  const intro = staffIntro(staff);
  const born = birthday(staff);
  const links = (staff.links ?? []).filter((link) => link.url).slice(0, 6);

  return (
    <div>
      <Link to="/galgame/staff" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回 Staff 检索
      </Link>

      <header className={styles.entityHead}>
        <div className={styles.entityLogo}>
          {staff.photo?.url ? (
            <img src={staff.photo.url} alt="" />
          ) : (
            <span>{staff.display_name.slice(0, 1)}</span>
          )}
        </div>
        <div className={styles.entityInfo}>
          <span className={styles.workKicker}>GALGAME / STAFF</span>
          <h1 className={styles.entityTitle}>{staff.display_name}</h1>
          <div className={styles.entityMeta}>
            {staff.gender && (
              <span>{GENDER_LABELS[staff.gender] ?? staff.gender}</span>
            )}
            {born && <span>生日 {born}</span>}
            {staff.lang && <span>{staff.lang}</span>}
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
                  {link.site || '网页'}
                </a>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className={styles.resultHead}>
        <span>参与作品 · 已加载 {credits.length} 部</span>
        <span>只读</span>
      </div>

      {credits.length === 0 ? (
        <EmptyState
          title="还没有参与作品"
          description="上游暂时没有返回这位 Staff 的作品。"
        />
      ) : (
        <div className={styles.creditList}>
          {credits.map((credit) => (
            <CreditRow
              key={`${credit.work_summary.id}-${(credit.credit_roles ?? [])
                .map((role) => role.role_key)
                .join('-')}`}
              credit={credit}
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
                {more ? '加载中…' : '加载更多作品'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
