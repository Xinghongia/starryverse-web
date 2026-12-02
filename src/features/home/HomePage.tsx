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
import { useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Stamp } from '../../components/brand/Stamp';
import { PageContainer } from '../../components/layout/PageContainer';
import {
  MediaTypeSwitcher,
  type MediaTypeOption,
} from '../../components/ui/MediaTypeSwitcher';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { AudioHomeView } from '../audio/AudioHomeView';
import { DramaHomeView } from '../drama/DramaHomeView';
import { GalleryGate } from '../gallery/GalleryGate';
import { GalleryHomeView } from '../gallery/GalleryHomeView';
import { GalgameHomeView } from '../galgame/GalgameHomeView';
import { MangaGate } from '../manga/MangaGate';
import { AnimeHomeView } from './components/AnimeHomeView';
import { MangaHomeView } from './components/MangaHomeView';
import { NovelHomeView } from './components/NovelHomeView';
import { LightNovelHomeView } from '../lightnovel/LightNovelHomeView';
import styles from './HomePage.module.css';

type HomeType =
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
  HomeType,
  { kicker: string; heading: string; subheading: string; stamp: string; stampTone: 'sakura' | 'accent' | 'ink'; title?: string }
> = {
  anime: {
    kicker: 'NOW SHOWING',
    heading: '放映厅已开场',
    subheading: '热播、今日放送和猜你喜欢，随手挑一部。',
    stamp: 'OPEN 24H',
    stampTone: 'sakura',
  },
  novel: {
    kicker: 'CHAPTER ONE',
    heading: '翻一页新故事',
    subheading: '番茄热搜、书城推荐和榜单，都放在这一页。',
    stamp: 'READ 24H',
    stampTone: 'accent',
    title: '小说',
  },
  lightnovel: {
    kicker: 'LIGHT NOVEL',
    heading: '文库里的轻小说',
    subheading: '文库8 的新书、热榜和最近更新，正文带插图。',
    stamp: 'READ 24H',
    stampTone: 'ink',
    title: '轻小说',
  },
  audio: {
    kicker: 'NOW LISTENING',
    heading: '戴上耳机听一段',
    subheading: '真人讲书和智能朗读，玄幻、都市、重生、悬疑都有。',
    stamp: 'ON AIR',
    stampTone: 'sakura',
    title: '听书',
  },
  drama: {
    kicker: 'SHORT PLAY',
    heading: '短剧放映厅',
    subheading: '一集三分钟，甜宠、逆袭和反转轮番上场。',
    stamp: 'ROLLING',
    stampTone: 'sakura',
    title: '短剧',
  },
  manga: {
    kicker: 'MANGA WORKSHOP',
    heading: '漫画工坊',
    subheading: '日漫、韩漫、同人和单本，慢慢翻；收藏和历史跟着账号走。',
    stamp: 'INK & PANEL',
    stampTone: 'ink',
    title: '漫画',
  },
  gallery: {
    kicker: 'GALLERY CLUB',
    heading: '美图陈列室',
    subheading: 'cosplay 写真和视频，按角色、cosplayer 和热度慢慢逛。',
    stamp: '18+ ONLY',
    stampTone: 'accent',
    title: '美图',
  },
  galgame: {
    kicker: 'GALGAME ARCHIVE',
    heading: 'Galgame 资料库',
    subheading: '会社、标签、资源和发售日历，按自己的节奏慢慢翻。',
    stamp: 'READ & PLAY',
    stampTone: 'ink',
    title: 'Galgame',
  },
};

function normalizeType(value: string | null): HomeType {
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

export function HomePage() {
  const [params, setParams] = useSearchParams();
  const { manga, gallery } = useSiteAuth();
  const type = normalizeType(params.get('type'));
  const meta = MASTHEADS[type];
  const switcherRef = useRef<HTMLDivElement>(null);
  useDocumentTitle(meta.title);
  const typeItems = TYPE_ITEMS.filter((item) => {
    if (item.id === 'manga') return manga.enabled;
    if (item.id === 'gallery') return gallery.enabled;
    return true;
  });

  const changeType = (next: string) => {
    if (next === type) return;
    // 小说「猜你喜欢」会越翻越长；切到更短的动漫/听书时如果保留原来的
    // 深滚动位置，就会停在页面底部的空白处。切换后回到频道栏。
    if (window.scrollY > 80) {
      window.requestAnimationFrame(() => {
        switcherRef.current?.scrollIntoView({
          block: 'start',
          behavior: 'smooth',
        });
      });
    }
    setParams(next === 'anime' ? {} : { type: next });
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
          <Stamp tone={meta.stampTone} rotate={4}>
            {meta.stamp}
          </Stamp>
        </div>
      </header>

      <div ref={switcherRef} className={styles.switcher}>
        <MediaTypeSwitcher
          items={typeItems}
          value={type}
          onChange={changeType}
          ariaLabel="首页内容类型"
        />
      </div>

      {type === 'anime' && <AnimeHomeView />}
      {type === 'novel' && <NovelHomeView />}
      {type === 'lightnovel' && <LightNovelHomeView />}
      {type === 'audio' && <AudioHomeView />}
      {type === 'drama' && <DramaHomeView />}
      {type === 'manga' &&
        (manga.enabled ? <MangaHomeView /> : <MangaGate />)}
      {type === 'gallery' &&
        (gallery.enabled ? <GalleryHomeView /> : <GalleryGate />)}
      {type === 'galgame' && <GalgameHomeView />}
    </PageContainer>
  );
}
