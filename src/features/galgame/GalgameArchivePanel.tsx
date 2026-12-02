import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton } from '../../components/ui/Skeleton';
import { getLibraryWorks, getWorks } from '../../lib/galgame/api';
import type { GalgameListPage } from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

const PAGE_SIZE = 24;

export type ArchiveMode = 'resource' | 'library';

const RESOURCE_SORTS = [
  { id: 'resource_updated_desc', label: '最近更新' },
  { id: 'rating_desc', label: '评分最高' },
  { id: 'release_date_desc', label: '发售最新' },
  { id: 'view_desc', label: '浏览最多' },
] as const;

const LIBRARY_SORTS = [
  { id: 'popularity_desc', label: '人气最高' },
  { id: 'released_desc', label: '发售最新' },
  { id: 'released_asc', label: '发售最早' },
  { id: 'updated_desc', label: '资料更新' },
] as const;

const PLATFORM_OPTIONS = [
  ['win', 'Windows'],
  ['and', 'Android'],
  ['ios', 'iOS'],
  ['mac', 'macOS'],
  ['web', '网页'],
  ['swi', 'Switch'],
  ['ps4', 'PS4'],
  ['ps5', 'PS5'],
  ['psp', 'PSP'],
  ['psv', 'PSV'],
] as const;

const LANGUAGE_OPTIONS = [
  ['zh-cn', '简体中文'],
  ['zh-tw', '繁体中文'],
  ['ja-jp', '日语'],
  ['en-us', '英语'],
  ['other', '其他'],
] as const;

const TYPE_OPTIONS = [
  ['game', '游戏本体'],
  ['patch', '补丁'],
  ['collection', '合集'],
  ['crack_fix', '破解修正'],
  ['mod', 'MOD'],
  ['tool', '工具'],
  ['walkthrough', '攻略'],
  ['ost', '原声'],
  ['voice', '语音包'],
  ['cg', 'CG'],
  ['wallpaper', '壁纸'],
  ['artbook', '设定集'],
  ['video', '视频'],
  ['other', '其他'],
] as const;

const PROVIDER_OPTIONS = [
  ['baidu', '百度网盘'],
  ['aliyun', '阿里云盘'],
  ['quark', '夸克'],
  ['pan123', '123 网盘'],
  ['tianyiyun', '天翼云盘'],
  ['caiyun', '彩云'],
  ['xunlei', '迅雷'],
  ['uc', 'UC 网盘'],
  ['lanzou', '蓝奏云'],
  ['other', '其他'],
] as const;

const RATING_OPTIONS = [
  ['8', '8 分以上'],
  ['7', '7 分以上'],
  ['6', '6 分以上'],
] as const;

function yearOptions(): { value: string; label: string }[] {
  const current = new Date().getFullYear();
  const items = [{ value: '', label: '全部' }];
  for (let year = current; year >= current - 7; year -= 1) {
    items.push({ value: String(year), label: String(year) });
  }
  items.push({ value: 'earlier', label: '更早' });
  return items;
}

function yearRange(value: string): { from?: string; to?: string } {
  if (value === 'earlier') return { to: '2019' };
  if (/^[0-9]{4}$/.test(value)) return { from: value, to: value };
  return {};
}

function normalizeSort(value: string | null, mode: ArchiveMode): string {
  const list = mode === 'resource' ? RESOURCE_SORTS : LIBRARY_SORTS;
  return list.some((item) => item.id === value)
    ? (value as string)
    : mode === 'resource'
      ? 'resource_updated_desc'
      : 'popularity_desc';
}

function normalizePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function GridSkeleton() {
  return (
    <div className={styles.skeletonGrid} aria-hidden="true">
      {Array.from({ length: PAGE_SIZE }, (_, index) => (
        <div key={index} className={styles.skeletonCard}>
          <Skeleton className={styles.skeletonThumb} />
          <Skeleton style={{ width: '82%', height: 12 }} />
          <Skeleton style={{ width: '56%', height: 10 }} />
        </div>
      ))}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[] | readonly (readonly [string, string])[];
  onChange: (next: string) => void;
}) {
  const items = options.map((option) =>
    Array.isArray(option)
      ? { value: option[0], label: option[1] }
      : (option as { value: string; label: string }),
  );
  return (
    <label className={styles.filterField}>
      <span>{label}</span>
      <select
        className={styles.filterSelect}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {items.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function GalgameArchivePanel({ mode }: { mode: ArchiveMode }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState('');
  const prefix = mode === 'resource' ? 'g' : 'l';
  const pageKey = `${prefix}page`;
  const sortKey = `${prefix}sort`;
  const sort = normalizeSort(params.get(sortKey), mode);
  const page = normalizePage(params.get(pageKey));
  const platform = params.get('gplatform') ?? '';
  const language = params.get('glang') ?? '';
  const type = params.get('gtype') ?? '';
  const provider = params.get('gprovider') ?? '';
  const year = params.get(mode === 'resource' ? 'gyear' : 'lyear') ?? '';
  const rating = params.get('grating') ?? '';

  const [result, setResult] = useState<GalgameListPage | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    const range = yearRange(year);
    const request =
      mode === 'resource'
        ? getWorks({
            page,
            limit: PAGE_SIZE,
            sort,
            resource_platforms: platform || undefined,
            resource_languages: language || undefined,
            resource_type: type || undefined,
            resource_providers: provider || undefined,
            released_from: range.from,
            released_to: range.to,
            min_rating: rating ? Number(rating) : undefined,
          })
        : getLibraryWorks({
            page,
            limit: PAGE_SIZE,
            sort,
            releasedFrom: range.from,
            releasedTo: range.to,
          });
    void request
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult(data);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '资料库加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [mode, page, sort, platform, language, type, provider, year, rating, reloadKey]);

  const patch = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      setParams(next);
    },
    [params, setParams],
  );

  const changeSort = (next: string) => {
    patch({
      [sortKey]: next === (mode === 'resource' ? 'resource_updated_desc' : 'popularity_desc') ? null : next,
      [pageKey]: null,
    });
  };

  const changeFilter = (key: string, next: string) => {
    patch({ [key]: next || null, [pageKey]: null });
  };

  const resetFilters = () => {
    patch({
      gplatform: null,
      glang: null,
      gtype: null,
      gprovider: null,
      gyear: null,
      grating: null,
      lyear: null,
      [pageKey]: null,
    });
  };

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const showSkeleton = status === 'loading' && !result;
  const totalPages = result
    ? Math.max(1, Math.ceil(result.total / PAGE_SIZE))
    : 0;
  const hasFilters = Boolean(
    platform || language || type || provider || year || rating,
  );
  const sorts = mode === 'resource' ? RESOURCE_SORTS : LIBRARY_SORTS;

  return (
    <div>
      <form
        className={styles.searchJump}
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          const value = searchInput.trim();
          if (!value) return;
          navigate(`/search?scope=galgame&q=${encodeURIComponent(value)}`);
        }}
      >
        <input
          className={styles.searchJumpInput}
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="搜作品名、会社或标签，回车去搜索页"
          aria-label="搜索 Galgame"
        />
        <Button type="submit" variant="secondary" size="sm">
          搜索
        </Button>
      </form>

      <div className={styles.toolbar}>
        <span className={styles.toolbarLabel}>排序</span>
        {sorts.map((item) => (
          <Chip
            key={item.id}
            active={item.id === sort}
            onClick={() => changeSort(item.id)}
          >
            {item.label}
          </Chip>
        ))}
      </div>

      <div className={styles.filters}>
        {mode === 'resource' && (
          <>
            <FilterSelect
              label="平台"
              value={platform}
              options={[['', '全部'], ...PLATFORM_OPTIONS]}
              onChange={(next) => changeFilter('gplatform', next)}
            />
            <FilterSelect
              label="语言"
              value={language}
              options={[['', '全部'], ...LANGUAGE_OPTIONS]}
              onChange={(next) => changeFilter('glang', next)}
            />
            <FilterSelect
              label="资源"
              value={type}
              options={[['', '全部'], ...TYPE_OPTIONS]}
              onChange={(next) => changeFilter('gtype', next)}
            />
            <FilterSelect
              label="网盘"
              value={provider}
              options={[['', '全部'], ...PROVIDER_OPTIONS]}
              onChange={(next) => changeFilter('gprovider', next)}
            />
            <FilterSelect
              label="评分"
              value={rating}
              options={[['', '全部'], ...RATING_OPTIONS]}
              onChange={(next) => changeFilter('grating', next)}
            />
          </>
        )}
        <FilterSelect
          label="发售年"
          value={year}
          options={yearOptions()}
          onChange={(next) =>
            changeFilter(mode === 'resource' ? 'gyear' : 'lyear', next)
          }
        />
        {hasFilters && (
          <Button variant="secondary" size="sm" onClick={resetFilters}>
            清除筛选
          </Button>
        )}
      </div>

      <div className={styles.resultHead}>
        <span>
          {showSkeleton
            ? '正在加载…'
            : result
              ? `共 ${result.total.toLocaleString('zh-CN')} ${
                  mode === 'resource' ? '部作品' : '部条目'
                }${totalPages ? ` · 第 ${page} / ${totalPages} 页` : ''}`
              : ''}
        </span>
        <span>数据来自 kungal.com，非官方接入</span>
      </div>

      {showSkeleton && <GridSkeleton />}

      {!showSkeleton && status === 'error' && !result && (
        <ErrorState title="资料库没加载出来" message={error} onRetry={reload} />
      )}

      {!showSkeleton &&
        status !== 'error' &&
        result &&
        result.items.length === 0 && (
          <EmptyState
            title="没有找到作品"
            description={
              hasFilters
                ? '减少筛选条件，或者换个年份再看看。'
                : '换个排序或者稍后再来看看。'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={resetFilters}>
                  清除筛选
                </Button>
              ) : undefined
            }
          />
        )}

      {!showSkeleton && result && result.items.length > 0 && (
        <GalgameGrid items={result.items} fill />
      )}

      {!showSkeleton && status === 'error' && result && (
        <p className={styles.inlineError}>{error}，下面是上一次加载的结果。</p>
      )}

      {!showSkeleton && result && result.total > PAGE_SIZE && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={result.total}
          pageSizeOptions={[PAGE_SIZE]}
          onPageChange={(next) => patch({ [pageKey]: String(next) })}
          disabled={status === 'loading'}
          unit={mode === 'resource' ? '部' : '条'}
        />
      )}
    </div>
  );
}
