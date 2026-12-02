import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Chip } from '../../components/ui/Chip';
import { CursorPagination } from '../../components/ui/CursorPagination';
import { NovelGridSkeleton } from '../novel/NovelGridSkeleton';
import searchStyles from '../search/SearchPage.module.css';
import { searchLightNovel } from './api';
import { LightNovelBookGrid } from './LightNovelBookGrid';
import type {
  LightNovelPage,
  LightNovelSearchType,
} from './types';

export function LightNovelSearchResults({
  query,
  preview = false,
}: {
  query: string;
  preview?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const type: LightNovelSearchType =
    params.get('lntype') === 'author' ? 'author' : 'articlename';
  const page = preview
    ? 1
    : Math.max(1, Number.parseInt(params.get('lnpage') ?? '1', 10) || 1);
  const [data, setData] = useState<LightNovelPage | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const value = query.trim();
    if (!value) {
      // oxlint-disable-next-line react/set-state-in-effect
      setData(null);
      // oxlint-disable-next-line react/set-state-in-effect
      setStatus('success');
      // oxlint-disable-next-line react/set-state-in-effect
      setError('');
      return;
    }
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    // oxlint-disable-next-line react/set-state-in-effect
    setError('');
    searchLightNovel({ query: value, type, page }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error ? reason.message : '轻小说搜索失败',
        );
        setStatus('error');
      });
    return () => controller.abort();
  }, [query, type, page, reload]);

  const update = (changes: {
    lntype?: LightNovelSearchType;
    lnpage?: number;
  }) => {
    const next = new URLSearchParams(params);
    if (changes.lntype !== undefined) {
      if (changes.lntype === 'author') next.set('lntype', 'author');
      else next.delete('lntype');
      next.delete('lnpage');
    }
    if (changes.lnpage !== undefined) {
      if (changes.lnpage > 1) next.set('lnpage', String(changes.lnpage));
      else next.delete('lnpage');
    }
    setParams(next);
  };

  const value = query.trim();
  if (!value) return null;
  if (preview && status === 'error') return null;

  const books = preview
    ? (data?.books.slice(0, 8) ?? [])
    : (data?.books ?? []);

  if (preview && status === 'success' && !books.length) return null;

  const previewParams = new URLSearchParams({ q: value, scope: 'lightnovel' });
  if (type === 'author') previewParams.set('lntype', 'author');

  return (
    <section className={searchStyles.resultSection}>
      <header className={searchStyles.resultHead}>
        <div>
          <span className={searchStyles.kicker}>LIGHT NOVEL</span>
          <h2>
            {preview ? '轻小说结果' : `「${value}」的轻小说结果`}
          </h2>
          <span className={searchStyles.count}>
            {status === 'loading'
              ? '正在搜索…'
              : preview
                ? `先看前 ${books.length} 本`
                : data
                  ? `第 ${data.page} 页 / 共 ${data.totalPages} 页 · 本页 ${books.length} 本`
                  : '文库8 官方搜索'}
          </span>
        </div>
        {preview ? (
          <Link
            to={`/search?${previewParams.toString()}`}
            className={searchStyles.onlyLink}
          >
            只看轻小说
            <ChevronRight size={14} />
          </Link>
        ) : (
          <div className={searchStyles.sortRow}>
            <span className={searchStyles.sortLabel}>搜索范围</span>
            <div className={searchStyles.sortChips}>
              <Chip
                active={type === 'articlename'}
                onClick={() => update({ lntype: 'articlename' })}
              >
                书名
              </Chip>
              <Chip
                active={type === 'author'}
                onClick={() => update({ lntype: 'author' })}
              >
                作者
              </Chip>
            </div>
          </div>
        )}
      </header>

      {status === 'loading' && (
        <NovelGridSkeleton count={preview ? 8 : 20} />
      )}

      {status === 'error' && !preview && (
        <ErrorState
          title="轻小说搜索没有完成"
          message={error}
          onRetry={() => setReload((current) => current + 1)}
        />
      )}

      {status === 'success' && !preview && books.length === 0 && (
        <EmptyState
          title={`没有找到「${value}」相关的轻小说`}
          description="换一个更短的书名或作者名试试；文库8 官方搜索不支持拼音和模糊匹配。"
        />
      )}

      {status === 'success' && books.length > 0 && (
        <>
          <LightNovelBookGrid books={books} fill={false} />
          {!preview && data && (
            <CursorPagination
              page={data.page}
              pageSize={20}
              loadedCount={books.length}
              hasMore={data.page < data.totalPages}
              onPageChange={(next) => update({ lnpage: next })}
              note="文库8 官方搜索每页 20 本；两次搜索至少间隔 5 秒，翻页可能需要稍等。"
            />
          )}
        </>
      )}
    </section>
  );
}
