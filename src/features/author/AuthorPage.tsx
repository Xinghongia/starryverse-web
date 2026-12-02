import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PageContainer } from '../../components/layout/PageContainer';
import { Badge } from '../../components/ui/Badge';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getAuthorProfile } from '../../lib/fanqie/api';
import type { FanqieAuthorProfile } from '../../lib/fanqie/types';
import { formatPlayCount } from '../../lib/format/number';
import { NovelBookGrid } from '../novel/NovelBookGrid';
import styles from './AuthorPage.module.css';

function AuthorSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden="true">
      <Skeleton className={styles.skeletonAvatar} />
      <div className={styles.skeletonInfo}>
        <Skeleton style={{ width: 120, height: 10 }} />
        <Skeleton style={{ width: '42%', height: 34, marginTop: 10 }} />
        <Skeleton style={{ width: '28%', height: 13, marginTop: 12 }} />
        <Skeleton style={{ width: '78%', height: 14, marginTop: 18 }} />
      </div>
    </div>
  );
}

export function AuthorPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<FanqieAuthorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useDocumentTitle(profile?.name ? `${profile.name} · 作者` : '作者');

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setLoading(true);
    setError('');
    setProfile(null);
    setAvatarFailed(false);
    getAuthorProfile(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setProfile(value);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : '作者信息加载失败');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, reloadToken]);

  const goBack = () => {
    const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (index > 0) navigate(-1);
    else navigate('/browse?type=novel');
  };

  if (!id) {
    return (
      <PageContainer className={styles.page}>
        <ErrorState title="没找到这位作者" message="链接里缺少作者编号。" />
      </PageContainer>
    );
  }

  if (loading && !profile) {
    return (
      <PageContainer className={styles.page}>
        <AuthorSkeleton />
      </PageContainer>
    );
  }

  if (error && !profile) {
    return (
      <PageContainer className={styles.page}>
        <ErrorState
          title="作者页暂时打不开"
          message={error}
          onRetry={() => setReloadToken((value) => value + 1)}
        />
      </PageContainer>
    );
  }

  const works = profile?.works ?? [];
  const meta = [
    profile && profile.followerCount > 0
      ? `${formatPlayCount(profile.followerCount)} 粉丝`
      : '',
    profile && profile.workCount > 0 ? `${profile.workCount} 部作品` : '',
  ].filter(Boolean);

  return (
    <PageContainer className={styles.page}>
      <nav className={styles.crumbs} aria-label="面包屑">
        <button type="button" onClick={goBack}>
          <ArrowLeft size={14} />
          返回上一页
        </button>
        <span>/</span>
        <span>作者</span>
      </nav>

      <header className={styles.profile}>
        <div className={styles.avatar}>
          {profile?.avatar && !avatarFailed ? (
            <img
              src={profile.avatar}
              alt=""
              onError={() => setAvatarFailed(true)}
            />
          ) : (
            <span>{(profile?.name || '作').slice(0, 1)}</span>
          )}
        </div>
        <div className={styles.info}>
          <span className={styles.kicker}>AUTHOR FILE</span>
          <h1>{profile?.name || '未知作者'}</h1>
          <div className={styles.meta}>
            {profile?.level && <Badge tone="gold">{profile.level}</Badge>}
            {meta.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
          <p className={styles.description}>
            {profile?.description || '这位作者还没有简介。'}
          </p>
        </div>
      </header>

      <section className={styles.works}>
        <header className={styles.worksHead}>
          <div>
            <span className={styles.kicker}>WORKS</span>
            <h2>
              作品
              {works.length > 0 && <small>{works.length} 部</small>}
            </h2>
          </div>
        </header>

        {works.length > 0 ? (
          <NovelBookGrid books={works} />
        ) : (
          <EmptyState
            title="作品列表还没出来"
            description="上游暂时没有返回这位作者的作品，稍后再来看看。"
          />
        )}
      </section>
    </PageContainer>
  );
}
