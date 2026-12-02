import { BannerCarousel, type HeroSlide } from '../../../components/media/BannerCarousel';
import type { ScheduleItem } from '../types';
import { SchedulePanel } from './SchedulePanel';
import styles from './HeroSection.module.css';

export function HeroSection({
  slides,
  schedule,
}: {
  slides: HeroSlide[];
  schedule: ScheduleItem[];
}) {
  return (
    <section className={styles.hero} aria-label="今日推荐与放送表">
      <BannerCarousel slides={slides} />
      <SchedulePanel items={schedule} />
    </section>
  );
}
