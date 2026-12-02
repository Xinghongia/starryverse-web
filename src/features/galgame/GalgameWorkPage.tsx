import { ChevronLeft, ExternalLink } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Chip } from '../../components/ui/Chip';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getWork } from '../../lib/galgame/api';
import { SiteApiError } from '../../lib/site/api';
import type { GalgameWork } from '../../lib/galgame/types';
import { GalgameCommentsTab } from './GalgameCommentsTab';
import { GalgameGrid } from './GalgameGrid';
import { GalgameResourcesTab } from './GalgameResourcesTab';
import styles from './galgame.module.css';
import {
  languageLabel,
  platformLabel,
  workCover,
  workTitle,
} from './work';

const SITE_LABELS: Record<string, string> = {
  vndb: 'VNDB',
  bangumi: 'Bangumi',
  erogamescape: 'ErogameScape',
};

function introLabel(locale: string): string {
  if (locale === 'zh-Hans' || locale === 'zh-CN') return '中文';
  if (locale === 'zh-Hant') return '繁体';
  if (locale === 'ja') return '日文';
  if (locale === 'en') return '英文';
  return locale;
}

function pickIntro(work: GalgameWork): string {
  const intros = work.intros ?? [];
  const preferred =
    intros.find((item) => item.locale === 'zh-Hans') ||
    intros.find((item) => item.locale === 'zh-CN') ||
    intros.find((item) => item.locale === 'zh-Hant') ||
    intros.find((item) => item.locale === 'ja') ||
    intros.find((item) => item.locale === 'en') ||
    intros[0];
  return preferred?.value ?? '';
}

function DetailSection({
  title,
  children,
  aside = false,
}: {
  title: string;
  children: ReactNode;
  aside?: boolean;
}) {
  return (
    <section
      className={aside ? styles.sideSection : styles.detailSection}
    >
      <h2 className={styles.blockTitle}>{title}</h2>
      {children}
    </section>
  );
}

const WORK_TABS = [
  { id: 'intro', label: '游戏介绍' },
  { id: 'resources', label: '本体资源' },
  { id: 'comments', label: '评论区' },
] as const;

export function GalgameWorkPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab =
    tabParam === 'resources' || tabParam === 'comments' ? tabParam : 'intro';
  const changeTab = (next: string) => {
    const nextParams = new URLSearchParams(params);
    if (next === 'intro') nextParams.delete('tab');
    else nextParams.set('tab', next);
    setParams(nextParams);
  };
  const [work, setWork] = useState<GalgameWork | null>(null);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  const [introLocale, setIntroLocale] = useState('');
  const [nsfwRequired, setNsfwRequired] = useState(false);
  const { galgame } = useSiteAuth();
  useDocumentTitle(work ? workTitle(work) : 'Galgame');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    setNsfwRequired(false);
    void getWork(id)
      .then((data) => {
        if (controller.signal.aborted) return;
        setWork(data);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (
          reason instanceof SiteApiError &&
          reason.code === 'galgame_nsfw_required'
        ) {
          setNsfwRequired(true);
          setStatus('error');
          return;
        }
        setError(reason instanceof Error ? reason.message : '作品加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id]);

  if (status === 'loading') {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <div className={styles.workPage} aria-hidden="true">
          <Skeleton className={styles.workCover} />
          <div>
            <Skeleton style={{ width: 260, height: 30, marginBottom: 12 }} />
            <Skeleton style={{ width: '60%', height: 14, marginBottom: 8 }} />
            <Skeleton style={{ width: '80%', height: 14 }} />
          </div>
        </div>
      </div>
    );
  }

  if (nsfwRequired) {
    return (
      <div>
        <Link to="/galgame" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回资料库
        </Link>
        <EmptyState
          title="这部作品需要开启 18+"
          description="到个人中心开启「Galgame 18+ 内容」后再查看；游客只能浏览 SFW 内容。"
          action={
            <Link to="/account" className={styles.originLink}>
              去个人中心
            </Link>
          }
        />
      </div>
    );
  }

  if (status === 'error' || !work) {
    return (
      <div>
        <Link to="/galgame" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回资料库
        </Link>
        {status === 'error' ? (
          <ErrorState title="作品没加载出来" message={error} />
        ) : (
          <EmptyState
            title="没有找到这部作品"
            description="条目可能被合并或下架，回资料库再找找。"
          />
        )}
      </div>
    );
  }

  const cover = workCover(work, galgame.enabled);
  const intros = work.intros ?? [];
  const defaultIntro =
    intros.find((item) => item.value === pickIntro(work)) ?? intros[0];
  const activeLocale = introLocale || defaultIntro?.locale || '';
  const activeIntro =
    intros.find((item) => item.locale === activeLocale)?.value ||
    pickIntro(work);
  const screenshots = (work.screenshots ?? []).filter(
    (item) => item.image?.url,
  );
  const tags = work.tags ?? [];
  const roster = work.roster ?? [];
  const credits = (work.credits ?? []).filter(
    (group) => group.people.length > 0,
  );
  const related = work.related_works ?? [];
  const externalRatings = work.external_ratings ?? [];
  const companies = work.companies ?? [];
  const engines = work.engines ?? [];
  const series = work.series ?? [];
  const platforms = (work.resource_platforms ?? []).map(platformLabel);
  const languages = (work.resource_languages ?? []).map(languageLabel);
  const rating =
    typeof work.rating_score === 'number' && work.rating_count
      ? `${work.rating_score.toFixed(1)} 分 · ${work.rating_count} 人评分`
      : '';
  const meta = [
    work.release_date?.slice(0, 10),
    work.maker?.display_name,
    rating,
  ].filter(Boolean);

  return (
    <div>
      <Link to="/galgame" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回资料库
      </Link>

      <header className={styles.detailHero}>
        <div className={styles.detailCover}>
          {cover ? (
            <img src={cover} alt="" />
          ) : (
            <div className={styles.thumbEmpty}>Galgame</div>
          )}
        </div>
        <div className={styles.detailInfo}>
          <span className={styles.workKicker}>
            {work.is_nsfw ? '18+ / GALGAME' : 'GALGAME / ARCHIVE'}
          </span>
          <h1 className={styles.detailTitle}>{workTitle(work)}</h1>
          {work.latin && work.latin !== work.display_name && (
            <p className={styles.detailLatin}>{work.latin}</p>
          )}
          <div className={styles.detailMeta}>
            {meta.map((item) => (
              <span key={item}>{item}</span>
            ))}
            {platforms.length > 0 && <span>{platforms.join(' / ')}</span>}
            {languages.length > 0 && <span>{languages.join(' / ')}</span>}
          </div>
          <div className={styles.detailActions}>
            <a
              href={`https://www.kungal.com/galgame/${work.id}`}
              target="_blank"
              rel="noreferrer"
              className={styles.originLink}
            >
              在 kungal 查看
              <ExternalLink size={13} />
            </a>
          </div>
        </div>
      </header>

      <Tabs
        items={WORK_TABS.map((item) => ({ id: item.id, label: item.label }))}
        activeId={tab}
        onChange={changeTab}
        groupId="galgame-work-tabs"
      />

      {tab === 'intro' && (
      <div className={styles.detailLayout}>
        <div className={styles.detailMain}>
          {intros.length > 0 && (
            <DetailSection title="游戏介绍">
              {intros.length > 1 && (
                <div className={styles.introTabs}>
                  {intros.map((item) => (
                    <Chip
                      key={item.locale}
                      active={item.locale === activeLocale}
                      onClick={() => setIntroLocale(item.locale)}
                    >
                      {introLabel(item.locale)}
                    </Chip>
                  ))}
                </div>
              )}
              <p className={styles.workIntro}>{activeIntro}</p>
            </DetailSection>
          )}

          {screenshots.length > 0 && (
            <DetailSection title="截图">
              <div className={styles.shotGrid}>
                {screenshots.map((shot, index) => (
                  <a
                    key={`${shot.image?.hash ?? index}`}
                    href={shot.image?.url}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.shotItem}
                  >
                    <img
                      src={shot.image?.url}
                      alt={shot.caption || ''}
                      loading="lazy"
                    />
                  </a>
                ))}
              </div>
            </DetailSection>
          )}

          {tags.length > 0 && (
            <DetailSection title="标签">
              <div className={styles.tagRow}>
                {tags.map((tag) => (
                  <Link
                    key={tag.id}
                    to={`/galgame/tag/${tag.id}`}
                    className={styles.tagPill}
                  >
                    {tag.display_name}
                  </Link>
                ))}
              </div>
            </DetailSection>
          )}

          {related.length > 0 && (
            <DetailSection title="关联作品">
              <GalgameGrid items={related} fill />
            </DetailSection>
          )}

          {roster.length > 0 && (
            <DetailSection title="角色">
              <div className={styles.characterGrid}>
                {roster.map((character) => (
                  <Link
                    key={character.id}
                    to={`/galgame/character/${character.id}`}
                    className={styles.characterCard}
                  >
                    <div className={styles.characterAvatar}>
                      {character.image?.url ? (
                        <img
                          src={character.image.url}
                          alt=""
                          loading="lazy"
                        />
                      ) : (
                        <span>{character.display_name.slice(0, 1)}</span>
                      )}
                    </div>
                    <strong>{character.display_name}</strong>
                    {character.voices && character.voices.length > 0 && (
                      <small>
                        CV：
                        {character.voices
                          .map((voice) => voice.display_name)
                          .join('、')}
                      </small>
                    )}
                  </Link>
                ))}
              </div>
            </DetailSection>
          )}

          {credits.length > 0 && (
            <DetailSection title="制作人员">
              <div className={styles.creditList}>
                {credits.map((group) => (
                  <div key={group.role_key} className={styles.creditRow}>
                    <span>{group.display_name}</span>
                    <div>
                      {group.people.map((person, index) => (
                        <span key={person.id}>
                          {index > 0 ? '、' : ''}
                          <Link
                            to={`/galgame/staff/${person.id}`}
                            className={styles.inlineLink}
                          >
                            {person.display_name}
                          </Link>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </DetailSection>
          )}
        </div>

        <aside className={styles.detailSide}>
          <DetailSection title="资料" aside>
            <dl className={styles.infoList}>
              {work.release_date && (
                <div>
                  <dt>发售日</dt>
                  <dd>{work.release_date.slice(0, 10)}</dd>
                </div>
              )}
              {companies.length > 0 && (
                <div>
                  <dt>会社</dt>
                  <dd>
                    {companies.map((company, index) => (
                      <span key={company.id}>
                        {index > 0 ? '、' : ''}
                        <Link
                          to={`/galgame/company/${company.id}`}
                          className={styles.inlineLink}
                        >
                          {company.display_name}
                        </Link>
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {engines.length > 0 && (
                <div>
                  <dt>引擎</dt>
                  <dd>
                    {engines.map((engine, index) => (
                      <span key={engine.id}>
                        {index > 0 ? '、' : ''}
                        <Link
                          to={`/galgame/engine/${engine.id}`}
                          className={styles.inlineLink}
                        >
                          {engine.display_name}
                        </Link>
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {series.length > 0 && (
                <div>
                  <dt>系列</dt>
                  <dd>
                    {series.map((item, index) => (
                      <span key={item.id}>
                        {index > 0 ? '、' : ''}
                        <Link
                          to={`/galgame/series/${item.id}`}
                          className={styles.inlineLink}
                        >
                          {item.display_name}
                        </Link>
                      </span>
                    ))}
                  </dd>
                </div>
              )}
              {platforms.length > 0 && (
                <div>
                  <dt>平台</dt>
                  <dd>{platforms.join(' / ')}</dd>
                </div>
              )}
              {languages.length > 0 && (
                <div>
                  <dt>语言</dt>
                  <dd>{languages.join(' / ')}</dd>
                </div>
              )}
            </dl>
          </DetailSection>

          {externalRatings.length > 0 && (
            <DetailSection title="外部评分" aside>
              <div className={styles.ratingList}>
                {externalRatings.map((item) => (
                  <div key={item.site} className={styles.ratingRow}>
                    <span>{SITE_LABELS[item.site] ?? item.site}</span>
                    <strong>{item.rating_value.toFixed(1)}</strong>
                    <small>{item.vote_count} 票</small>
                  </div>
                ))}
              </div>
            </DetailSection>
          )}
        </aside>
      </div>
      )}

      {tab === 'resources' && (
        <div className={styles.tabBody}>
          <GalgameResourcesTab workId={work.id} />
        </div>
      )}

      {tab === 'comments' && (
        <div className={styles.tabBody}>
          <GalgameCommentsTab workId={work.id} />
        </div>
      )}
    </div>
  );
}
