import {
  BookMarked,
  BookOpen,
  Clapperboard,
  Gamepad2,
  Headphones,
  Image as ImageIcon,
  Images,
  Tv,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Stamp } from '../../components/brand/Stamp';
import { PageContainer } from '../../components/layout/PageContainer';
import {
  MediaTypeSwitcher,
  type MediaTypeOption,
} from '../../components/ui/MediaTypeSwitcher';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useKeepScrollOnSwitch } from '../../hooks/useKeepScrollOnSwitch';
import { AudioBrowsePanel } from '../audio/AudioBrowsePanel';
import { DramaBrowsePanel } from '../drama/DramaBrowsePanel';
import { GalleryCategoryPanel } from '../gallery/GalleryCategoryPanel';
import { GalleryGate } from '../gallery/GalleryGate';
import { GalgameBrowsePanel } from '../galgame/GalgameBrowsePanel';
import { MangaGate } from '../manga/MangaGate';
import { AnimeBrowsePanel } from './components/AnimeBrowsePanel';
import { MangaBrowsePanel } from './components/MangaBrowsePanel';
import { NovelBrowsePanel } from './components/NovelBrowsePanel';
import { LightNovelBrowsePanel } from '../lightnovel/LightNovelBrowsePanel';
import styles from './BrowsePage.module.css';

type BrowseType =
  | 'anime'
  | 'novel'
  | 'lightnovel'
  | 'audio'
  | 'drama'
  | 'manga'
  | 'gallery'
  | 'galgame';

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
  { id: 'galgame', label: 'Galgame', sublabel: 'GALGAME', icon: Gamepad2 },
];

const MASTHEADS: Record<
  BrowseType,
  {
    kicker: string;
    heading: string;
    subheading: string;
    stamp: string;
    tone: 'sakura' | 'accent' | 'ink';
    title: string;
  }
> = {
  anime: {
    kicker: 'BROWSE / 片库',
    heading: '分类片库',
    subheading: '按频道、类型和年份筛一筛，慢慢逛。',
    stamp: 'LIBRARY',
    tone: 'sakura',
    title: '分类',
  },
  novel: {
    kicker: 'BROWSE / 书库',
    heading: '小说书库',
    subheading: '按标签找书，或者直接看番茄榜单。',
    stamp: 'NOVEL',
    tone: 'accent',
    title: '小说分类',
  },
  lightnovel: {
    kicker: 'BROWSE / 轻小说',
    heading: '轻小说文库',
    subheading: '按文库、标签和排行榜找书；正文带插图，书架跟账号走。',
    stamp: 'LIGHT NOVEL',
    tone: 'accent',
    title: '轻小说分类',
  },
  audio: {
    kicker: 'BROWSE / 听书',
    heading: '听书书库',
    subheading: '按标签找听书，真人讲书和智能朗读都有。',
    stamp: 'AUDIO',
    tone: 'sakura',
    title: '听书分类',
  },
  drama: {
    kicker: 'BROWSE / 短剧',
    heading: '短剧片库',
    subheading: '甜宠、逆袭、脑洞全都有；按标签挑，或者直接看热播榜。',
    stamp: 'SHORT PLAY',
    tone: 'sakura',
    title: '短剧分类',
  },
  manga: {
    kicker: 'BROWSE / 漫画',
    heading: '漫画工坊',
    subheading: '按分类和排行找漫画；点开就能一话一话往下翻。',
    stamp: 'MANGA',
    tone: 'ink',
    title: '漫画分类',
  },
  gallery: {
    kicker: 'BROWSE / 美图',
    heading: '美图分类',
    subheading: '按内容类型、cosplayer 和标签找写真；热榜放在同一页。',
    stamp: 'GALLERY',
    tone: 'accent',
    title: '美图分类',
  },
  galgame: {
    kicker: 'BROWSE / GALGAME',
    heading: 'Galgame 资料库',
    subheading: '按更新、评分和发售日期翻作品，资源下载在详情页里。',
    stamp: 'GALGAME',
    tone: 'ink',
    title: 'Galgame 分类',
  },
};

function normalizeType(value: string | null): BrowseType {
  return value === 'novel' ||
    value === 'lightnovel' ||
    value === 'audio' ||
    value === 'drama' ||
    value === 'manga' ||
    value === 'gallery' ||
    value === 'galgame'
    ? value
    : 'anime';
}

export function BrowsePage() {
  const [params, setParams] = useSearchParams();
  const { manga, gallery } = useSiteAuth();
  const type = normalizeType(params.get('type'));
  const meta = MASTHEADS[type];
  const rememberScroll = useKeepScrollOnSwitch(type);
  useDocumentTitle(meta.title);
  const typeItems = TYPE_ITEMS.filter((item) => {
    if (item.id === 'manga') return manga.enabled;
    if (item.id === 'gallery') return gallery.enabled;
    return true;
  });

  const changeType = (next: string) => {
    if (next === type) return;
    rememberScroll();
    const nextParams = new URLSearchParams(params);
    if (next === 'anime') nextParams.delete('type');
    else nextParams.set('type', next);
    setParams(nextParams);
  };

  return (
    <PageContainer className={styles.page}>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>{meta.kicker}</span>
          <h1 className={styles.heading}>{meta.heading}</h1>
          {meta.subheading && (
            <p className={styles.subheading}>{meta.subheading}</p>
          )}
        </div>
        <div className={styles.stampWrap}>
          <Stamp tone={meta.tone} rotate={4}>
            {meta.stamp}
          </Stamp>
        </div>
      </header>

      <MediaTypeSwitcher
        items={typeItems}
        value={type}
        onChange={changeType}
        ariaLabel="分类内容类型"
      />

      {type === 'anime' && <AnimeBrowsePanel />}
      {type === 'novel' && <NovelBrowsePanel />}
      {type === 'lightnovel' && <LightNovelBrowsePanel />}
      {type === 'audio' && <AudioBrowsePanel />}
      {type === 'drama' && <DramaBrowsePanel />}
      {type === 'manga' &&
        (manga.enabled ? <MangaBrowsePanel /> : <MangaGate />)}
      {type === 'gallery' &&
        (gallery.enabled ? <GalleryCategoryPanel /> : <GalleryGate />)}
      {type === 'galgame' && <GalgameBrowsePanel />}
    </PageContainer>
  );
}
