import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getCharacters } from '../../lib/galgame/api';
import type { GalgameCharacter } from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { useGridColumns } from './useGridColumns';

const PAGE_SIZE = 24;

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function CharacterCard({ character }: { character: GalgameCharacter }) {
  const image = character.image?.url || character.figure?.url;
  return (
    <Link
      to={`/galgame/character/${character.id}`}
      className={styles.characterListCard}
    >
      <div className={styles.characterListAvatar}>
        {image ? (
          <img src={image} alt="" loading="lazy" />
        ) : (
          <span>{character.display_name.slice(0, 1)}</span>
        )}
      </div>
      <strong>{character.display_name}</strong>
      <small>
        {typeof character.catalog_work_count === 'number'
          ? `${character.catalog_work_count.toLocaleString('zh-CN')} 部作品`
          : '角色'}
      </small>
    </Link>
  );
}

export function GalgameCharactersPage() {
  useDocumentTitle('Galgame 角色');
  const [params, setParams] = useSearchParams();
  const page = normalizePage(params.get('page'));
  const [items, setItems] = useState<GalgameCharacter[]>([]);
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
    void getCharacters(page, PAGE_SIZE)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data.items ?? []);
        setTotal(data.total ?? 0);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '角色加载失败');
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
          <span className={styles.kicker}>GALGAME / CHARACTERS</span>
          <h1 className={styles.heading}>角色</h1>
          <p className={styles.subheading}>
            按人气浏览角色条目；出演作品和声优信息在角色详情里。
          </p>
        </div>
      </header>

      <div className={styles.resultHead}>
        <span>
          {status === 'success'
            ? `共 ${total.toLocaleString('zh-CN')} 个角色`
            : '正在加载…'}
        </span>
        <span>数据来自 kungal.com，非官方接入</span>
      </div>

      {showSkeleton && (
        <div className={styles.grid} aria-hidden="true">
          {Array.from({ length: PAGE_SIZE }, (_, index) => (
            <div key={index} className={styles.characterListCard}>
              <Skeleton style={{ aspectRatio: '1', borderRadius: 4 }} />
              <Skeleton style={{ width: '72%', height: 12 }} />
            </div>
          ))}
        </div>
      )}

      {!showSkeleton && status === 'error' && (
        <ErrorState title="角色没加载出来" message={error} onRetry={reload} />
      )}

      {!showSkeleton && status === 'success' && items.length === 0 && (
        <EmptyState title="还没有角色" description="上游暂时没有返回角色。" />
      )}

      {!showSkeleton && items.length > 0 && (
        <div className={styles.grid}>
          {items.map((character) => (
            <CharacterCard key={character.id} character={character} />
          ))}
          {Array.from({ length: missing }, (_, index) => (
            <div
              key={`fill-${index}`}
              className={styles.fillCard}
              aria-hidden="true"
            >
              <div className={styles.characterListCard}>
                <div className={styles.characterListAvatar} />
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
          unit="个"
        />
      )}
    </div>
  );
}
