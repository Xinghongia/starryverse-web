import type { HeroSlide } from '../../components/media/BannerCarousel';
import type { VideoSummary } from '../../lib/myuko';

export interface ScheduleItem {
  id: string;
  title: string;
  schedule: string;
  categoryName: string;
}

export interface UpdateTab {
  id: string;
  label: string;
  items: VideoSummary[];
}

export interface HomeData {
  slides: HeroSlide[];
  schedule: ScheduleItem[];
  ranking: VideoSummary[];
  updateTabs: UpdateTab[];
  guess: VideoSummary[];
}
