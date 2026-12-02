import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SectionHeader } from '../../../components/layout/SectionHeader';
import { PosterGrid } from '../../../components/media/PosterGrid';
import { Button } from '../../../components/ui/Button';
import type { VideoSummary } from '../../../lib/myuko';
import styles from './RecommendSection.module.css';

function shuffle(items: VideoSummary[], seed: number): VideoSummary[] {
  const copy = [...items];
  let state = seed + 1;

  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (state * 9301 + 49297) % 233280;
    const j = Math.floor((state / 233280) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

export function RecommendSection({ items }: { items: VideoSummary[] }) {
  const [seed, setSeed] = useState(0);
  const shuffled = useMemo(() => shuffle(items, seed), [items, seed]);

  if (!items.length) return null;

  return (
    <section className={styles.section}>
      <SectionHeader
        index="03"
        title="猜你喜欢"
        eyebrow="FOR YOU"
        action={
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={14} />}
            onClick={() => setSeed((value) => value + 1)}
          >
            换一批
          </Button>
        }
      />
      <PosterGrid key={seed} videos={shuffled} limit={18} />
    </section>
  );
}
