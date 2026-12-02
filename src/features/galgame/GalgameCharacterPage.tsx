import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getCharacter,
  getCharacterAppearances,
} from '../../lib/galgame/api';
import type {
  GalgameCharacter,
  GalgameWorkSummary,
} from '../../lib/galgame/types';
import { GalgameGrid } from './GalgameGrid';
import styles from './galgame.module.css';

function characterIntro(character: GalgameCharacter): string {
  const intros = character.intros ?? [];
  const preferred =
    intros.find((item) => item.locale === 'zh-Hans') ||
    intros.find((item) => item.locale === 'zh-CN') ||
    intros.find((item) => item.locale === 'zh-Hant') ||
    intros.find((item) => item.locale === 'ja') ||
    intros[0];
  return preferred?.value ?? '';
}

export function GalgameCharacterPage() {
  const { id = '' } = useParams();
  const [character, setCharacter] = useState<GalgameCharacter | null>(null);
  const [works, setWorks] = useState<GalgameWorkSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  useDocumentTitle(character ? character.display_name : 'Galgame 角色');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    setCursor(null);
    void Promise.all([getCharacter(id), getCharacterAppearances(id)])
      .then(([characterData, appearanceData]) => {
        if (controller.signal.aborted) return;
        setCharacter(characterData);
        setWorks(
          (appearanceData.items ?? [])
            .map((item) => item.work_summary)
            .filter(Boolean),
        );
        setCursor(appearanceData.next_cursor ?? null);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '角色加载失败');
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
      const data = await getCharacterAppearances(id, cursor);
      setWorks((current) => [
        ...current,
        ...(data.items ?? []).map((item) => item.work_summary).filter(Boolean),
      ]);
      setCursor(data.next_cursor ?? null);
    } catch {
      // 保留已加载作品，下次再点。
    } finally {
      setMore(false);
    }
  };

  if (status === 'loading' && !character) {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <div className={styles.entityHead} aria-hidden="true">
          <Skeleton className={styles.entityLogo} />
          <div style={{ flex: 1 }}>
            <Skeleton style={{ width: 220, height: 30, marginBottom: 10 }} />
            <Skeleton style={{ width: '60%', height: 13 }} />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error' && !character) {
    return (
      <div>
        <Link to="/galgame/characters" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回角色列表
        </Link>
        <ErrorState title="角色没加载出来" message={error} onRetry={reload} />
      </div>
    );
  }

  if (!character) return null;

  const image = character.image?.url || character.figure?.url || '';
  const intro = characterIntro(character);
  const traits = character.traits ?? [];
  const links = (character.links ?? []).filter((link) => link.url).slice(0, 6);

  return (
    <div>
      <Link to="/galgame/characters" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回角色列表
      </Link>

      <header className={styles.entityHead}>
        <div className={styles.entityLogo}>
          {image ? (
            <img src={image} alt="" />
          ) : (
            <span>{character.display_name.slice(0, 1)}</span>
          )}
        </div>
        <div className={styles.entityInfo}>
          <span className={styles.workKicker}>GALGAME / CHARACTER</span>
          <h1 className={styles.entityTitle}>{character.display_name}</h1>
          <div className={styles.entityMeta}>
            {typeof character.catalog_work_count === 'number' && (
              <span>
                {character.catalog_work_count.toLocaleString('zh-CN')} 部作品
              </span>
            )}
            {character.lang && <span>{character.lang}</span>}
          </div>
          {intro && <p className={styles.entityIntro}>{intro}</p>}
          {traits.length > 0 && (
            <div className={styles.tagRow}>
              {traits.map((trait) => (
                <span key={trait.id} className={styles.tagPill}>
                  {trait.display_name}
                </span>
              ))}
            </div>
          )}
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
        <span>出演作品 · 已加载 {works.length} 部</span>
        <span>只读</span>
      </div>

      {works.length === 0 ? (
        <EmptyState
          title="还没有出演作品"
          description="上游暂时没有返回这个角色的作品。"
        />
      ) : (
        <>
          <GalgameGrid items={works} fill />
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
        </>
      )}
    </div>
  );
}
