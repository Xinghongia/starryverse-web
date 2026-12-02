import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { Reveal } from '../../../components/motion/Reveal';
import { Button } from '../../../components/ui/Button';
import { HeroSection } from './HeroSection';
import { HomeSkeleton } from './HomeSkeleton';
import { RankingSection } from './RankingSection';
import { RecommendSection } from './RecommendSection';
import { UpdateSection } from './UpdateSection';
import { useHomeData } from '../hooks/useHomeData';

export function AnimeHomeView() {
  const { status, data, error, reload } = useHomeData();

  if (status === 'loading') return <HomeSkeleton />;

  if (status === 'error') {
    return <ErrorState message={error.message} onRetry={reload} />;
  }

  const isEmpty =
    !data.slides.length &&
    !data.ranking.length &&
    !data.updateTabs.length &&
    !data.guess.length;

  if (isEmpty) {
    return (
      <EmptyState
        title="今天放映机还没装片"
        description="接口返回了空数据，稍后再刷新看看。"
        action={<Button onClick={reload}>刷新</Button>}
      />
    );
  }

  return (
    <>
      <HeroSection slides={data.slides} schedule={data.schedule} />
      <Reveal>
        <RankingSection items={data.ranking} />
      </Reveal>
      <Reveal>
        <UpdateSection tabs={data.updateTabs} />
      </Reveal>
      <Reveal>
        <RecommendSection items={data.guess} />
      </Reveal>
    </>
  );
}
