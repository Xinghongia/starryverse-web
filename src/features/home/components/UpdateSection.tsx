import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SectionHeader } from '../../../components/layout/SectionHeader';
import { PosterGrid } from '../../../components/media/PosterGrid';
import { Tabs } from '../../../components/ui/Tabs';
import type { UpdateTab } from '../types';
import styles from './UpdateSection.module.css';

export function UpdateSection({ tabs }: { tabs: UpdateTab[] }) {
  const [activeId, setActiveId] = useState(tabs[0]?.id ?? '');
  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0];

  if (!tabs.length || !active) return null;

  return (
    <section className={styles.section}>
      <SectionHeader
        index="02"
        title="近期更新"
        eyebrow="FRESH EPISODES"
        action={
          <Link to="/browse" className={styles.more}>
            全部更新
            <ArrowRight size={14} />
          </Link>
        }
      />

      <Tabs
        items={tabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          count: tab.items.length,
        }))}
        activeId={active.id}
        onChange={setActiveId}
        groupId="home-update"
        className={styles.tabs}
      />

      <PosterGrid key={active.id} videos={active.items} limit={12} />
    </section>
  );
}
