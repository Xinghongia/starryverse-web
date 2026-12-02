import {
  BookMarked,
  BookOpen,
  ChartLine,
  Clapperboard,
  Headphones,
  Image as ImageIcon,
  Images,
  Tv,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { PageContainer } from '../../components/layout/PageContainer';
import { buttonClassName } from '../../components/ui/buttonStyles';
import {
  MediaTypeSwitcher,
  type MediaTypeOption,
} from '../../components/ui/MediaTypeSwitcher';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { GalleryGate } from '../gallery/GalleryGate';
import { GalleryHistoryPanel } from '../gallery/GalleryHistoryPanel';
import { MangaGate } from '../manga/MangaGate';
import { AnimeHistoryPanel } from './components/AnimeHistoryPanel';
import { AudioHistoryPanel } from './components/AudioHistoryPanel';
import { DramaHistoryPanel } from './components/DramaHistoryPanel';
import { MangaHistoryPanel } from './components/MangaHistoryPanel';
import { NovelHistoryPanel } from './components/NovelHistoryPanel';
import { LightNovelHistoryPanel } from './components/LightNovelHistoryPanel';
import styles from './MyPages.module.css';

type HistoryType =
  | 'anime'
  | 'novel'
  | 'lightnovel'
  | 'audio'
  | 'drama'
  | 'manga'
  | 'gallery';

const TYPE_ITEMS: MediaTypeOption[] = [
  { id: 'anime', label: '动漫', sublabel: 'ANIME', icon: Tv },
  { id: 'novel', label: '小说', sublabel: 'NOVEL', icon: BookOpen },
  {
    id: 'lightnovel',
    label: '轻小说',
    sublabel: 'LIGHT NOVEL',
    icon: BookMarked,
  },
  { id: 'audio', label: '听书', sublabel: 'AUDIO', icon: Headphones },
  { id: 'drama', label: '短剧', sublabel: 'SHORT PLAY', icon: Clapperboard },
  { id: 'manga', label: '漫画', sublabel: 'MANGA', icon: ImageIcon },
  { id: 'gallery', label: '美图', sublabel: 'GALLERY', icon: Images },
];

const MASTHEADS: Record<HistoryType, { heading: string; lede: string }> = {
  anime: {
    heading: '动漫历史',
    lede: '看过的动漫和看到第几集会记在这里；登录后同步到账号云端，换设备也能接着看。',
  },
  novel: {
    heading: '阅读记录',
    lede: '打开过的小说先记在本机，登录后同步云端；继续阅读会回到上次的章节。',
  },
  lightnovel: {
    heading: '轻小说阅读记录',
    lede: '读到第几章、本章读到多少都会记在这里；登录后同步到账号云端。',
  },
  audio: {
    heading: '收听记录',
    lede: '听书和智能朗读的进度会同步到账号云端；继续听会回到上次的章节和位置。',
  },
  drama: {
    heading: '短剧记录',
    lede: '短剧和漫剧看到第几集、第几秒都会记在这里；登录后同步到账号云端。',
  },
  manga: {
    heading: '漫画历史',
    lede: '看到第几话、第几页都会记在这里；登录后同步到本站账号云端。',
  },
  gallery: {
    heading: '美图历史',
    lede: '打开过的美图会记在这里；登录后同步到本站账号云端。',
  },
};

function normalizeType(value: string | null): HistoryType {
  return value === 'novel' ||
    value === 'lightnovel' ||
    value === 'audio' ||
    value === 'drama' ||
    value === 'manga' ||
    value === 'gallery'
    ? value
    : 'anime';
}

export function HistoryPage() {
  const [params, setParams] = useSearchParams();
  const { manga, gallery } = useSiteAuth();
  const type = normalizeType(params.get('type'));
  const meta = MASTHEADS[type];
  useDocumentTitle(meta.heading);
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
          <span className={styles.kicker}>LIBRARY / 历史</span>
          <h1 className={styles.heading}>{meta.heading}</h1>
          <p className={styles.lede}>{meta.lede}</p>
        </div>
        <Link
          to="/stats"
          className={buttonClassName('secondary', 'sm')}
        >
          <ChartLine size={14} />
          数据统计
        </Link>
      </header>

      <MediaTypeSwitcher
        items={typeItems}
        value={type}
        onChange={changeType}
        ariaLabel="历史内容类型"
      />

      {type === 'anime' ? (
        <AnimeHistoryPanel />
      ) : type === 'novel' ? (
        <NovelHistoryPanel />
      ) : type === 'lightnovel' ? (
        <LightNovelHistoryPanel />
      ) : type === 'audio' ? (
        <AudioHistoryPanel />
      ) : type === 'drama' ? (
        <DramaHistoryPanel />
      ) : type === 'gallery' ? (
        gallery.enabled ? (
          <GalleryHistoryPanel />
        ) : (
          <GalleryGate />
        )
      ) : manga.enabled ? (
        <MangaHistoryPanel />
      ) : (
        <MangaGate />
      )}
    </PageContainer>
  );
}
