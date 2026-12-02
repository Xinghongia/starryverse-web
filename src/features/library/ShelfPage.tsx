import { BookMarked, BookOpen, Headphones } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { PageContainer } from '../../components/layout/PageContainer';
import {
  MediaTypeSwitcher,
  type MediaTypeOption,
} from '../../components/ui/MediaTypeSwitcher';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { AudioShelfPanel } from './components/AudioShelfPanel';
import { NovelShelfPanel } from './components/NovelShelfPanel';
import { LightNovelShelfPanel } from './components/LightNovelShelfPanel';
import styles from './MyPages.module.css';

type ShelfType = 'novel' | 'lightnovel' | 'audio';

const TYPE_ITEMS: MediaTypeOption[] = [
  { id: 'novel', label: '小说', sublabel: 'NOVEL', icon: BookOpen },
  {
    id: 'lightnovel',
    label: '轻小说',
    sublabel: 'LIGHT NOVEL',
    icon: BookMarked,
  },
  { id: 'audio', label: '听书', sublabel: 'AUDIO', icon: Headphones },
];

const MASTHEADS: Record<ShelfType, { heading: string; lede: string }> = {
  novel: {
    heading: '小说书架',
    lede: '收藏和读过的小说会放在这里；登录后同步到账号云端，换设备也能接着看。',
  },
  lightnovel: {
    heading: '轻小说书架',
    lede: '文库8 的轻小说收藏和阅读进度放在这里；登录后同步到账号云端，换设备也能接着看。',
  },
  audio: {
    heading: '听书书架',
    lede: '番茄畅听的听书条目放在这里；普通小说的智能朗读仍留在小说书架。',
  },
};

function normalizeType(value: string | null): ShelfType {
  if (value === 'audio') return 'audio';
  if (value === 'lightnovel') return 'lightnovel';
  return 'novel';
}

export function ShelfPage() {
  const [params, setParams] = useSearchParams();
  const type = normalizeType(params.get('type'));
  const meta = MASTHEADS[type];
  useDocumentTitle('书架');

  const changeType = (next: string) => {
    if (next === type) return;
    setParams(next === 'novel' ? {} : { type: next });
  };

  return (
    <PageContainer className={styles.page}>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>LIBRARY / 书架</span>
          <h1 className={styles.heading}>{meta.heading}</h1>
          <p className={styles.lede}>{meta.lede}</p>
        </div>
      </header>

      <MediaTypeSwitcher
        items={TYPE_ITEMS}
        value={type}
        onChange={changeType}
        ariaLabel="书架内容类型"
      />

      {type === 'novel' && <NovelShelfPanel />}
      {type === 'lightnovel' && <LightNovelShelfPanel />}
      {type === 'audio' && <AudioShelfPanel />}
    </PageContainer>
  );
}
