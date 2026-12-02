import { ChevronLeft, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getWalkthrough } from '../../lib/galgame/api';
import type { GalgameWalkthrough } from '../../lib/galgame/types';
import styles from './galgame.module.css';

const LANGUAGE_LABELS: Record<string, string> = {
  ja: '日文',
  'zh-cn': '中文',
  'zh-tw': '繁体中文',
  en: '英文',
};

function localized(
  value: { localized?: Record<string, { value: string }> } | undefined,
): string {
  if (!value) return '';
  return (
    value.localized?.['zh-Hans']?.value ||
    value.localized?.['zh-CN']?.value ||
    value.localized?.['ja']?.value ||
    value.localized?.['en']?.value ||
    ''
  );
}

export function GalgameWalkthroughPage() {
  const { id = '' } = useParams();
  const [walkthrough, setWalkthrough] = useState<GalgameWalkthrough | null>(
    null,
  );
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [error, setError] = useState('');
  useDocumentTitle('Galgame 攻略');

  useEffect(() => {
    const controller = new AbortController();
    // oxlint-disable-next-line react/set-state-in-effect
    setStatus('loading');
    setError('');
    void getWalkthrough(id)
      .then((data) => {
        if (controller.signal.aborted) return;
        setWalkthrough(data);
        setStatus('success');
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : '攻略加载失败');
        setStatus('error');
      });
    return () => controller.abort();
  }, [id]);

  if (status === 'loading') {
    return (
      <div>
        <Skeleton style={{ width: 120, height: 18, marginBottom: 18 }} />
        <Skeleton style={{ width: 280, height: 30, marginBottom: 12 }} />
        <Skeleton style={{ width: '60%', height: 13, marginBottom: 24 }} />
        <Skeleton style={{ width: '100%', height: 140 }} />
      </div>
    );
  }

  if (status === 'error' || !walkthrough) {
    return (
      <div>
        <Link to="/galgame/walkthroughs" className={styles.backLink}>
          <ChevronLeft size={14} />
          返回攻略列表
        </Link>
        {status === 'error' ? (
          <ErrorState title="攻略没加载出来" message={error} />
        ) : (
          <EmptyState
            title="没有找到这篇攻略"
            description="攻略可能已下架或迁移。"
          />
        )}
      </div>
    );
  }

  const meta = [
    walkthrough.source_site,
    walkthrough.source_author ? `作者 ${walkthrough.source_author}` : '',
    walkthrough.text_lang
      ? LANGUAGE_LABELS[walkthrough.text_lang] ?? walkthrough.text_lang
      : '',
    walkthrough.ending_count ? `${walkthrough.ending_count} 个结局` : '',
    walkthrough.save_count ? `${walkthrough.save_count} 个存档点` : '',
    walkthrough.segment_count ? `${walkthrough.segment_count} 个分段` : '',
    walkthrough.source_updated_date
      ? `原站更新 ${walkthrough.source_updated_date}`
      : '',
  ].filter(Boolean);
  const sections = walkthrough.chart?.route_sections ?? [];
  const legend = walkthrough.chart?.chart_legend ?? [];
  const characters = walkthrough.chart_characters ?? [];

  return (
    <div>
      <Link to="/galgame/walkthroughs" className={styles.backLink}>
        <ChevronLeft size={14} />
        返回攻略列表
      </Link>

      <header className={styles.tagHead}>
        <span className={styles.workKicker}>GALGAME / WALKTHROUGH</span>
        <h1 className={styles.entityTitle}>
          作品 #{walkthrough.work_id} 的路线攻略
        </h1>
        <div className={styles.entityMeta}>
          {meta.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
        <div className={styles.entityLinks}>
          <Link
            to={`/galgame/${walkthrough.work_id}`}
            className={styles.originLink}
          >
            查看作品
          </Link>
          {walkthrough.source_page_url && (
            <a
              href={walkthrough.source_page_url}
              target="_blank"
              rel="noreferrer"
              className={styles.originLink}
            >
              原站攻略
              <ExternalLink size={13} />
            </a>
          )}
        </div>
      </header>

      {characters.length > 0 && (
        <section className={styles.detailSection}>
          <h2 className={styles.blockTitle}>角色</h2>
          <div className={styles.tagRow}>
            {characters.map((character) => {
              const name =
                character.catalog_character?.catalog_name?.display_name ||
                character.source_name ||
                character.key;
              const characterId = character.catalog_character?.id;
              return characterId ? (
                <Link
                  key={character.key}
                  to={`/galgame/character/${characterId}`}
                  className={styles.tagPill}
                >
                  {name}
                </Link>
              ) : (
                <span key={character.key} className={styles.tagPill}>
                  {name}
                </span>
              );
            })}
          </div>
        </section>
      )}

      {sections.length > 0 && (
        <section className={styles.detailSection}>
          <h2 className={styles.blockTitle}>路线分区</h2>
          <div className={styles.walkthroughSections}>
            {sections.map((section) => (
              <div key={section.key} className={styles.walkthroughSection}>
                <strong>{localized(section) || section.title}</strong>
                {section.character_keys && section.character_keys.length > 0 && (
                  <small>{section.character_keys.join(' / ')}</small>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {legend.length > 0 && (
        <section className={styles.detailSection}>
          <h2 className={styles.blockTitle}>图例</h2>
          <ul className={styles.legendList}>
            {legend.map((item, index) => (
              <li key={index}>
                {localized(item) || item.text || ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className={styles.workNotice}>
        这里展示攻略索引和分区信息；完整路线图请查看原站攻略。
      </p>
    </div>
  );
}
