import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  RotateCcw,
  Settings2,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
} from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Mascot } from '../../components/brand/Mascot';
import { Stamp } from '../../components/brand/Stamp';
import { ErrorState } from '../../components/feedback/ErrorState';
import { PageContainer } from '../../components/layout/PageContainer';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useStatsActivity } from '../../lib/stats/useStatsActivity';
import {
  addGalleryFavorite,
  isGalleryFavorite,
  removeGalleryFavorite,
} from '../../lib/gallery/favorites';
import { saveGalleryHistory } from '../../lib/gallery/history';
import { useDetailBack } from '../../lib/navigation/detail-back';
import {
  DEFAULT_GALLERY_VIEW,
  readGalleryViewSettings,
  writeGalleryViewSettings,
  type GalleryImageSize,
  type GalleryQuality,
  type GalleryViewSettings,
} from '../../lib/gallery/view-settings';
import { VideoPlayer } from '../watch/components/VideoPlayer';
import { galleryImage, getGalleryPost } from './api';
import { GalleryCard } from './GalleryCard';
import { GalleryGate } from './GalleryGate';
import type { GalleryDetail } from './types';
import styles from './gallery.module.css';

const SIZE_WIDTH: Record<GalleryImageSize, number> = {
  small: 520,
  medium: 760,
  large: 1040,
};

const QUALITY_WIDTH: Record<GalleryQuality, 960 | 'full'> = {
  thumb: 960,
  original: 'full',
};

function DetailSkeleton() {
  return (
    <div className={styles.detail} aria-hidden="true">
      <div className={styles.skeletonCrumb}>
        <Skeleton style={{ width: 104, height: 24, borderRadius: 999 }} />
      </div>
      <section className={`${styles.detailHero} ${styles.skeletonHero}`}>
        <div className={styles.skeletonHeroText}>
          <Skeleton style={{ width: 118, height: 12 }} />
          <Skeleton style={{ width: '82%', height: 30 }} />
          <Skeleton style={{ width: '55%', height: 30 }} />
          <div className={styles.skeletonMeta}>
            <Skeleton style={{ width: 70, height: 12 }} />
            <Skeleton style={{ width: 70, height: 12 }} />
            <Skeleton style={{ width: 86, height: 12 }} />
          </div>
          <div className={styles.skeletonActions}>
            <Skeleton style={{ width: 96, height: 36 }} />
            <Skeleton style={{ width: 96, height: 36 }} />
            <Skeleton style={{ width: 96, height: 36 }} />
          </div>
        </div>
        <div className={styles.skeletonSticker}>
          <Skeleton style={{ width: 64, height: 64, borderRadius: '50%' }} />
          <Skeleton style={{ width: 52, height: 22 }} />
        </div>
      </section>
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <Skeleton style={{ width: 92, height: 22 }} />
          <Skeleton style={{ width: 130, height: 12 }} />
        </div>
        <div className={styles.skeletonGallery}>
          {Array.from({ length: 2 }, (_, index) => (
            <Skeleton key={index} className={styles.skeletonImage} />
          ))}
        </div>
      </section>
    </div>
  );
}

export function GalleryDetailPage() {
  useDocumentTitle('美图详情');
  const { id } = useParams();
  const { gallery, status } = useSiteAuth();
  const postId = Number.parseInt(id ?? '', 10);
  const goBack = useDetailBack('/browse?type=gallery');
  const [data, setData] = useState<GalleryDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useStatsActivity({
    target:
      data && Number.isInteger(postId) && postId > 0
        ? {
            module: 'gallery',
            workId: String(postId),
            title: data.title || '美图',
            cover: data.image,
          }
        : null,
    active: true,
    mode: 'reading',
  });
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [favorite, setFavorite] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [view, setView] = useState<GalleryViewSettings>(() =>
    readGalleryViewSettings(),
  );

  const load = useCallback(async () => {
    if (!Number.isInteger(postId) || postId <= 0) {
      setError('帖子地址不正确');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const detail = await getGalleryPost(postId);
      setData(detail);
      saveGalleryHistory({
        id: String(detail.id),
        title: detail.title,
        cover: detail.image,
        viewedAt: Date.now(),
      });
      setFavorite(isGalleryFavorite(String(detail.id)));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '美图加载失败');
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load, reloadKey]);

  useEffect(() => {
    if (lightbox === null || !data) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null);
      if (event.key === 'ArrowLeft') {
        setLightbox((current) =>
          current === null
            ? null
            : (current - 1 + data.images.length) % data.images.length,
        );
      }
      if (event.key === 'ArrowRight') {
        setLightbox((current) =>
          current === null ? null : (current + 1) % data.images.length,
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, data]);

  const updateView = (patch: Partial<GalleryViewSettings>) => {
    setView((current) => {
      const next = { ...current, ...patch };
      writeGalleryViewSettings(next);
      return next;
    });
  };

  if (status === 'loading') {
    return (
      <PageContainer>
        <DetailSkeleton />
      </PageContainer>
    );
  }

  if (!gallery.enabled) {
    return (
      <PageContainer>
        <GalleryGate />
      </PageContainer>
    );
  }

  if (loading && !data) {
    return (
      <PageContainer>
        <DetailSkeleton />
      </PageContainer>
    );
  }

  if (error && !data) {
    return (
      <PageContainer>
        <ErrorState
          title="这篇美图没加载出来"
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      </PageContainer>
    );
  }

  if (!data) return null;

  const toggleFavorite = () => {
    const key = String(data.id);
    if (favorite) removeGalleryFavorite(key);
    else {
      addGalleryFavorite({
        id: key,
        title: data.title,
        cover: data.image,
        photos: data.photos,
        videos: data.videos,
      });
    }
    setFavorite(!favorite);
  };

  const currentImage =
    lightbox !== null ? data.images[lightbox] ?? '' : '';
  const imageWidth = QUALITY_WIDTH[view.quality];
  const maxWidth = view.columns === 1 ? SIZE_WIDTH[view.size] : 1200;

  return (
    <PageContainer>
      <div className={styles.detail}>
        <nav className={styles.crumbs} aria-label="面包屑">
          <button type="button" onClick={goBack}>
            <ArrowLeft size={14} />
            返回上一页
          </button>
          <span className={styles.crumbDivider}>/</span>
          <span>美图</span>
        </nav>

        <section className={`${styles.detailHero} corner-ticks`}>
          <div className={styles.detailHeroText}>
            <span className={styles.detailKicker}>GALLERY / 18+</span>
            <h1 className={styles.detailTitle}>{data.title}</h1>
            <div className={styles.detailMeta}>
              <span>{data.photos ? `${data.photos} 张写真` : '写真'}</span>
              {data.videos > 0 && <span>{data.videos} 段视频</span>}
              <span>{data.date.slice(0, 10)}</span>
            </div>
            <div className={styles.detailActions}>
              <Button
                variant={favorite ? 'secondary' : 'primary'}
                className={favorite ? styles.favoriteOn : undefined}
                icon={<Heart size={14} />}
                onClick={toggleFavorite}
              >
                {favorite ? '已收藏' : '收藏'}
              </Button>
              <Button
                variant="secondary"
                icon={<Settings2 size={14} />}
                onClick={() => setSettingsOpen((value) => !value)}
              >
                {settingsOpen ? '收起设置' : '阅读设置'}
              </Button>
              <a
                href={data.externalUrl}
                target="_blank"
                rel="noreferrer"
                className={buttonClassName('secondary', 'md')}
              >
                <ExternalLink size={14} />
                去官网看
              </a>
              <Link
                to="/browse?type=gallery"
                className={buttonClassName('secondary', 'md')}
              >
                返回分类
              </Link>
            </div>
          </div>
          <div className={styles.detailSticker} aria-hidden="true">
            <Mascot size={76} />
            <Stamp tone="accent" rotate={-4}>
              写真集
            </Stamp>
          </div>
        </section>

        {settingsOpen && (
          <section className={styles.viewSettings}>
            <div className={styles.viewSettingsHead}>
              <h2>
                <Settings2 size={16} />
                阅读设置
              </h2>
              <button
                type="button"
                onClick={() => {
                  setView({ ...DEFAULT_GALLERY_VIEW });
                  writeGalleryViewSettings(DEFAULT_GALLERY_VIEW);
                }}
              >
                <RotateCcw size={12} /> 恢复默认
              </button>
            </div>
            <div className={styles.settingRow}>
              <span>一行几张</span>
              <div className={styles.chips}>
                {([1, 2, 3, 4] as const).map((count) => (
                  <Chip
                    key={count}
                    active={view.columns === count}
                    onClick={() => updateView({ columns: count })}
                  >
                    {count} 张
                  </Chip>
                ))}
              </div>
            </div>
            <div className={styles.settingRow}>
              <span>清晰度</span>
              <div className={styles.chips}>
                <Chip
                  active={view.quality === 'thumb'}
                  onClick={() => updateView({ quality: 'thumb' })}
                >
                  缩略图（省流）
                </Chip>
                <Chip
                  active={view.quality === 'original'}
                  onClick={() => updateView({ quality: 'original' })}
                >
                  原图（高清）
                </Chip>
              </div>
            </div>
            <div className={styles.settingRow}>
              <span>显示大小</span>
              <div className={styles.chips}>
                {(
                  [
                    ['small', '小'],
                    ['medium', '中'],
                    ['large', '大'],
                  ] as const
                ).map(([size, label]) => (
                  <Chip
                    key={size}
                    active={view.size === size}
                    onClick={() => updateView({ size })}
                  >
                    {label}
                  </Chip>
                ))}
              </div>
            </div>
            <p className={styles.hint}>
              默认一行一张、原图、中号；设置保存在本机浏览器，和漫画/小说的阅读偏好一样。
            </p>
          </section>
        )}

        {data.videoMasterUrl && (
          <section className={`${styles.section} ${styles.playerSection}`}>
            <div className={styles.sectionHead}>
              <h2>写真视频</h2>
              <p>和动漫放映厅同款播放器</p>
            </div>
            <div className={styles.playerShell}>
              <VideoPlayer
                src={data.videoMasterUrl}
                sourceType="hls"
                poster={data.image ? galleryImage(data.image, 'full') : ''}
                title={data.title}
                subtitle="GALLERY / 视频"
                loading={false}
                error={null}
                onRetry={() => undefined}
                episodeKey={`gallery:${data.id}`}
                videoId={String(data.id)}
                adaptive
                autoPlay={false}
                lazy
              />
            </div>
            <p className={styles.playerNotice}>
              视频默认不加载；点播放后才开始加载，经本站服务器代理播放。
              如果一直转圈，可以点「去官网看」。
            </p>
          </section>
        )}

        <section
          className={`${styles.section} ${styles.gallerySection}`}
          style={{ '--gallery-max-width': `${maxWidth}px` } as CSSProperties}
        >
          <div className={styles.sectionHead}>
            <h2>写真图集</h2>
            <p>{data.images.length} 张，点开看大图</p>
          </div>
          {data.images.length ? (
            <div
              className={styles.imageGridNatural}
              style={
                {
                  '--gallery-cols': view.columns,
                } as CSSProperties
              }
            >
              {data.images.map((src, index) => (
                <button
                  key={`${src}-${index}`}
                  type="button"
                  className={styles.imageButtonNatural}
                  onClick={() => setLightbox(index)}
                  aria-label={`查看第 ${index + 1} 张`}
                >
                  <img
                    src={galleryImage(src, imageWidth)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                </button>
              ))}
            </div>
          ) : (
            <p className={styles.hint}>这篇没有可显示的图片。</p>
          )}
        </section>

        {data.related.length > 0 && (
          <section className={styles.section}>
            <div className={styles.sectionHead}>
              <h2>相关推荐</h2>
              <p>同分类的其他帖子</p>
            </div>
            <div className={styles.grid}>
              {data.related.map((item, index) => (
                <GalleryCard key={item.id} item={item} index={index} />
              ))}
            </div>
          </section>
        )}
      </div>

      {lightbox !== null && currentImage && (
        <div
          className={styles.lightbox}
          role="dialog"
          aria-modal="true"
          aria-label="查看大图"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            className={styles.lightboxClose}
            aria-label="关闭"
            onClick={() => setLightbox(null)}
          >
            <X size={20} />
          </button>
          <button
            type="button"
            className={`${styles.lightboxNav} ${styles.lightboxPrev}`}
            aria-label="上一张"
            onClick={(event) => {
              event.stopPropagation();
              setLightbox(
                (lightbox - 1 + data.images.length) % data.images.length,
              );
            }}
          >
            <ChevronLeft size={22} />
          </button>
          <img
            className={styles.lightboxImage}
            src={galleryImage(currentImage, 'full')}
            alt=""
            onClick={(event) => event.stopPropagation()}
          />
          <button
            type="button"
            className={`${styles.lightboxNav} ${styles.lightboxNext}`}
            aria-label="下一张"
            onClick={(event) => {
              event.stopPropagation();
              setLightbox((lightbox + 1) % data.images.length);
            }}
          >
            <ChevronRight size={22} />
          </button>
        </div>
      )}
    </PageContainer>
  );
}
