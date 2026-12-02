import {
  Clapperboard,
  Image as ImageIcon,
  Images,
  Tv,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { PageContainer } from '../../components/layout/PageContainer';
import {
  MediaTypeSwitcher,
  type MediaTypeOption,
} from '../../components/ui/MediaTypeSwitcher';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { GalleryFavoritesPanel } from '../gallery/GalleryFavoritesPanel';
import { GalleryGate } from '../gallery/GalleryGate';
import { MangaGate } from '../manga/MangaGate';
import { AnimeFavoritesPanel } from './components/AnimeFavoritesPanel';
import { DramaFavoritesPanel } from './components/DramaFavoritesPanel';
import { MangaFavoritesPanel } from './components/MangaFavoritesPanel';
import styles from './MyPages.module.css';

type FavoriteType = 'anime' | 'drama' | 'manga' | 'gallery';

const TYPE_ITEMS: MediaTypeOption[] = [
  { id: 'anime', label: '动漫', sublabel: 'ANIME', icon: Tv },
  { id: 'drama', label: '短剧', sublabel: 'SHORT PLAY', icon: Clapperboard },
  { id: 'manga', label: '漫画', sublabel: 'MANGA', icon: ImageIcon },
  { id: 'gallery', label: '美图', sublabel: 'GALLERY', icon: Images },
];

function normalizeType(value: string | null): FavoriteType {
  return value === 'manga' ||
    value === 'drama' ||
    value === 'gallery'
    ? value
    : 'anime';
}

export function FavoritesPage() {
  const [params, setParams] = useSearchParams();
  const { manga, gallery } = useSiteAuth();
  const type = normalizeType(params.get('type'));
  useDocumentTitle('收藏');
  const typeItems = TYPE_ITEMS.filter((item) => {
    if (item.id === 'manga') return manga.enabled;
    if (item.id === 'gallery') return gallery.enabled;
    return true;
  });

  const changeType = (next: string) => {
    if (next === type) return;
    setParams(next === 'anime' ? {} : { type: next });
  };

  return (
    <PageContainer className={styles.page}>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>LIBRARY / 收藏</span>
          <h1 className={styles.heading}>
            {type === 'manga'
              ? '漫画收藏'
              : type === 'gallery'
                ? '美图收藏'
                : type === 'drama'
                  ? '短剧收藏'
                  : '动漫收藏'}
          </h1>
          <p className={styles.lede}>
            {type === 'manga' ? (
              '漫画收藏以本站账号云端为准；JM 官方云端默认只读，可在个人中心导入或删除。'
            ) : type === 'gallery' ? (
              '美图收藏会同步到本站账号云端；本机也保留一份，换设备登录后自动合并。'
            ) : type === 'drama' ? (
              '短剧和漫剧的收藏同步到账号；短剧没有书架，收藏就是追剧入口。'
            ) : (
              <>
                动漫收藏以本站账号云端为准，换设备登录后自动恢复；绑定动漫共和国后可同步官方收藏。小说和听书请到{' '}
                <Link to="/shelf" className={styles.inlineLink}>
                  书架
                </Link>
                。
              </>
            )}
          </p>
        </div>
      </header>

      <MediaTypeSwitcher
        items={typeItems}
        value={type}
        onChange={changeType}
        ariaLabel="收藏内容类型"
      />

      {type === 'anime' ? (
        <AnimeFavoritesPanel />
      ) : type === 'drama' ? (
        <DramaFavoritesPanel />
      ) : type === 'gallery' ? (
        gallery.enabled ? (
          <GalleryFavoritesPanel />
        ) : (
          <GalleryGate />
        )
      ) : manga.enabled ? (
        <MangaFavoritesPanel />
      ) : (
        <MangaGate />
      )}
    </PageContainer>
  );
}
