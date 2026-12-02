import { useCallback, useEffect, useRef, useState } from 'react';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { CursorPagination } from '../../components/ui/CursorPagination';
import { Tabs } from '../../components/ui/Tabs';
import { NovelGridSkeleton } from '../novel/NovelGridSkeleton';
import { getAudioRank } from '../../lib/fanqie/api';
import type {
  FanqieAudioRankBoard,
  FanqieAudioRankEntry,
} from '../../lib/fanqie/types';
import { AudioRankGrid } from './AudioRankGrid';
import styles from './AudioRankPanel.module.css';

const RANK_PAGE_SIZE = 30;

export function AudioRankPanel({
  type,
  page,
  onTypeChange,
  onPageChange,
}: {
  type: number;
  page: number;
  onTypeChange: (type: number) => void;
  onPageChange: (page: number) => void;
}) {
  const [board, setBoard] = useState<FanqieAudioRankBoard | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [extras, setExtras] = useState<FanqieAudioRankEntry[]>([]);
  const fillRef = useRef({ busy: false, done: false });

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setExtras([]);
    fillRef.current = { busy: false, done: false };
  }, [type, page, reload]);

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    getAudioRank(type, (Math.max(1, page) - 1) * RANK_PAGE_SIZE, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setBoard(result);
        setStatus('ready');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '听书榜加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [type, page, reload]);

  const loadFill = useCallback(
    async (missing: number) => {
      if (!board || missing <= 0) return;
      const state = fillRef.current;
      if (state.busy || state.done) return;
      state.busy = true;
      const seen = new Set([
        ...board.entries.map((entry) => entry.id),
        ...extras.map((entry) => entry.id),
      ]);
      const collected: FanqieAudioRankEntry[] = [];
      try {
        // 先用另一个榜当补位池，避免同一页出现两个相同名次；
        // 不够再翻当前榜的下一页。
        const pools = [
          { type: type === 1 ? 0 : 1, offset: 0 },
          { type, offset: Math.max(1, page) * RANK_PAGE_SIZE },
        ];
        for (const pool of pools) {
          let offset = pool.offset;
          for (
            let attempt = 0;
            attempt < 4 && collected.length < missing;
            attempt += 1
          ) {
            const result = await getAudioRank(pool.type, offset);
            if (!result.entries.length) break;
            for (const entry of result.entries) {
              if (collected.length >= missing) break;
              if (seen.has(entry.id)) continue;
              seen.add(entry.id);
              collected.push(entry);
            }
            if (result.nextOffset <= offset) break;
            offset = result.nextOffset;
          }
          if (collected.length >= missing) break;
        }
        if (collected.length) {
          setExtras((previous) => [...previous, ...collected]);
        }
      } catch {
        // 补位失败就留白，不影响榜单本身。
      } finally {
        state.done = true;
        state.busy = false;
      }
    },
    [board, extras, type, page],
  );

  return (
    <div className={styles.panel}>
      <Tabs
        items={[
          { id: '1', label: '听书榜' },
          { id: '0', label: '女生听书' },
        ]}
        activeId={String(type)}
        onChange={(next) => {
          // 切榜时父级会把页码重置到第 1 页，不能在这里再发一次更新，
          // 否则第二次 setParams 会覆盖掉 rtype。
          onTypeChange(Number(next));
        }}
        groupId="audio-rank-type"
      />

      <header className={styles.head}>
        <div>
          <span className={styles.kicker}>AUDIO RANK</span>
          <h2>{board?.title || (type === 0 ? '女生听书' : '听书榜')}</h2>
          <p className={styles.note}>
            番茄畅听公开榜，每页 30 本；最后一行会自动补满。
          </p>
        </div>
        <span className={styles.loaded}>
          {status === 'ready' && board
            ? `第 ${page} 页 · 本页 ${board.entries.length} 本${
                extras.length ? ` + ${extras.length} 本补位` : ''
              }`
            : status === 'loading'
              ? '正在翻榜…'
              : ''}
        </span>
      </header>

      {status === 'loading' && <NovelGridSkeleton count={24} />}

      {status === 'error' && (
        <ErrorState
          title="听书榜暂时打不开"
          message={error}
          onRetry={() => setReload((value) => value + 1)}
        />
      )}

      {status === 'ready' && board && board.entries.length === 0 && (
        <EmptyState
          title="这一页没有听书"
          description="翻回上一页，或者去听书分类按标签找。"
        />
      )}

      {status === 'ready' && board && board.entries.length > 0 && (
        <>
          <AudioRankGrid
            entries={board.entries}
            extras={extras}
            onMissing={(missing) => void loadFill(missing)}
          />
          <CursorPagination
            page={page}
            pageSize={RANK_PAGE_SIZE}
            loadedCount={board.entries.length}
            hasMore={board.hasMore}
            onPageChange={onPageChange}
          />
        </>
      )}
    </div>
  );
}
