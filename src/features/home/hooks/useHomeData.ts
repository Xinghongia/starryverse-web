import type { HeroSlide } from '../../../components/media/BannerCarousel';
import { useAsyncData } from '../../../hooks/useAsyncData';
import { formatSchedule } from '../../../lib/format/schedule';
import type { HomeBanner, VideoModule } from '../../../lib/myuko';
import type { HomeData, ScheduleItem, UpdateTab } from '../types';

const RECOMMEND_CATEGORY_ID = '99';
const MAX_HERO_SLIDES = 10;

interface BannerGroup {
  name: string;
  eyebrow: string;
  banners: HomeBanner[];
}

let cache: HomeData | null = null;
let inflight: Promise<HomeData> | null = null;

function shortModuleName(name: string): string {
  return name.replace(/^近期更新/, '').replace(/^更新/, '') || name;
}

function buildSlides(groups: BannerGroup[], hot: VideoModule | null): HeroSlide[] {
  const slides: HeroSlide[] = [];
  const seen = new Set<string>();

  for (const group of groups) {
    for (const banner of group.banners) {
      if (!banner.imageUrl) continue;
      const key = banner.id || banner.imageUrl;
      if (seen.has(key)) continue;
      seen.add(key);
      slides.push({
        id: `banner-${banner.id}`,
        title: banner.title || `${group.name}精选`,
        imageUrl: banner.imageUrl,
        href: banner.linkType === 1 && banner.linkId ? `/anime/${banner.linkId}` : undefined,
        eyebrow: group.eyebrow,
      });
      if (slides.length >= MAX_HERO_SLIDES) return slides;
    }
  }

  if (slides.length) return slides;

  return (hot?.items ?? []).slice(0, 5).map<HeroSlide>((video) => ({
    id: `hot-${video.id}`,
    title: video.title,
    imageUrl: video.coverUrl,
    href: `/anime/${video.id}`,
    eyebrow: 'TRENDING / 本季热播',
    meta: [
      video.categoryName,
      video.year > 0 ? String(video.year) : '',
      video.score > 0 ? `${video.score.toFixed(1)} 分` : '',
    ].filter(Boolean),
  }));
}

function buildSchedule(updates: VideoModule[]): ScheduleItem[] {
  const seen = new Set<string>();
  const items: ScheduleItem[] = [];

  for (const module of updates) {
    for (const video of module.items) {
      if (seen.has(video.id)) continue;
      seen.add(video.id);
      items.push({
        id: video.id,
        title: video.title,
        schedule: formatSchedule(video.updateSchedule),
        categoryName: video.categoryName || shortModuleName(module.name),
      });
      if (items.length >= 6) return items;
    }
  }

  return items;
}

function buildHomeData(groups: BannerGroup[], modules: VideoModule[]): HomeData {
  const hot =
    modules.find((module) => module.kind === 'hot') ??
    modules.find((module) => module.name.includes('热播')) ??
    modules[0] ??
    null;
  const updates = modules.filter(
    (module) =>
      module !== hot && (module.kind === 'update' || module.name.includes('更新')),
  );
  const guess =
    modules.find(
      (module) => module.kind === 'guess' || module.name.includes('猜你喜欢'),
    ) ??
    [...modules].reverse().find((module) => module !== hot && !updates.includes(module)) ??
    null;

  const updateTabs: UpdateTab[] = updates.map((module) => ({
    id: module.id,
    label: shortModuleName(module.name),
    items: module.items,
  }));

  return {
    slides: buildSlides(groups, hot),
    schedule: buildSchedule(updates),
    ranking: hot?.items.slice(0, 10) ?? [],
    updateTabs,
    guess: (guess?.items ?? []).slice(0, 18),
  };
}

async function loadHome(): Promise<HomeData> {
  if (cache) return cache;
  if (inflight) return inflight;

  inflight = (async () => {
    // 协议库较大，进首页后再按需加载，避免拖慢首屏。
    const { myukoApi } = await import('../../../lib/myuko/browser');
    const [recommendResult, modulesResult, channelsResult] = await Promise.allSettled([
      myukoApi.banners(RECOMMEND_CATEGORY_ID),
      myukoApi.videoModules(RECOMMEND_CATEGORY_ID),
      myukoApi.channels(),
    ]);

    const recommend = recommendResult.status === 'fulfilled' ? recommendResult.value : [];
    const modules = modulesResult.status === 'fulfilled' ? modulesResult.value : [];
    const channels = channelsResult.status === 'fulfilled' ? channelsResult.value : [];

    // banner/list 按分区返回：推荐 1 张，日漫/剧场等分区各自 1-3 张。
    // 首页合并多个分区，Hero 才不会只有一张。
    const channelResults = await Promise.allSettled(
      channels.map(async (channel): Promise<BannerGroup> => ({
        name: channel.name,
        eyebrow: `${channel.name} / 分区推荐`,
        banners: await myukoApi.banners(channel.id),
      })),
    );
    const channelGroups = channelResults
      .filter(
        (result): result is PromiseFulfilledResult<BannerGroup> =>
          result.status === 'fulfilled',
      )
      .map((result) => result.value)
      .filter((group) => group.banners.length > 0);

    const groups: BannerGroup[] = [
      { name: '推荐', eyebrow: 'FEATURED / 今日推荐', banners: recommend },
      ...channelGroups,
    ];
    const hasBanners = groups.some((group) => group.banners.length > 0);

    if (!hasBanners && !modules.length) {
      const reason =
        modulesResult.status === 'rejected'
          ? modulesResult.reason
          : channelsResult.status === 'rejected'
            ? channelsResult.reason
            : recommendResult.status === 'rejected'
              ? recommendResult.reason
              : null;
      throw reason instanceof Error ? reason : new Error('首页接口没有返回内容');
    }

    const data = buildHomeData(groups, modules);
    cache = data;
    return data;
  })().finally(() => {
    inflight = null;
  });

  return inflight;
}

export function useHomeData() {
  const state = useAsyncData(loadHome, 'home');
  return {
    ...state,
    reload: () => {
      cache = null;
      state.reload();
    },
  };
}
