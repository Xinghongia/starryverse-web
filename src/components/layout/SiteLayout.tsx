import clsx from 'clsx';
import { AnimatePresence } from 'motion/react';
import { useContext, useLayoutEffect } from 'react';
import {
  UNSAFE_LocationContext,
  useLocation,
  useMatch,
  useOutlet,
} from 'react-router-dom';
import { useAudioPresence } from '../../features/audio/AudioPlayerProvider';
import { MiniAudioBar } from '../../features/audio/MiniAudioBar';
import { useAppearance } from '../../hooks/useAppearance';
import { AppErrorBoundary } from '../feedback/AppErrorBoundary';
import { PageTransition } from '../motion/PageTransition';
import { MobileTabBar } from './MobileTabBar';
import { SiteHeader } from './SiteHeader';
import { Ticker } from './Ticker';
import styles from './SiteLayout.module.css';

function AnimatedOutlet() {
  const location = useLocation();
  const outlet = useOutlet();
  // 阅读页、竖屏刷剧和短剧播放页都有 fixed 全屏层；包在带 transform 的
  // 入场动画里会被当成定位容器，所以这些页面直接渲染，不做页面过渡。
  const reading = useMatch('/novel/:id/read/:chapterId');
  const dramaFeed = useMatch('/drama/feed');
  const dramaPlay = useMatch('/drama/:id/play/:ep');
  const immersive = Boolean(dramaFeed || dramaPlay);

  // 退场动画期间旧页面仍然挂载。如果它继续读最新的 location，例如首页
  // 从 /?type=novel 跳到 /novel/:id 时搜索参数消失，旧首页会在退场中
  // 重新渲染成动漫频道，并挂载带 layoutId 的 Tabs 指示条；这个中途挂载
  // 的布局动画会卡住 AnimatePresence 的完成回调，新页面就永远不挂载。
  // 把旧页面渲染时看到的 location 冻结住，让它保持退场前的内容。
  const locationContext = useContext(UNSAFE_LocationContext);

  // 路由级兜底：页面组件抛错时只替换内容区，导航和播放器还能继续用。
  const content = (
    <AppErrorBoundary resetKey={`${location.pathname}${location.search}`}>
      {locationContext ? (
        <UNSAFE_LocationContext.Provider value={locationContext}>
          {outlet}
        </UNSAFE_LocationContext.Provider>
      ) : (
        outlet
      )}
    </AppErrorBoundary>
  );

  if (reading || immersive) return content;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <PageTransition key={location.pathname}>{content}</PageTransition>
    </AnimatePresence>
  );
}

export function SiteLayout() {
  const { settings } = useAppearance();
  const audioActive = useAudioPresence();

  // 阅读器的底部面板/toast 和 main 的底部留白都靠这个变量避让导航。
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(
      '--mobile-nav-height',
      settings.layout.mobileNav === 'drawer' ? '0px' : 'var(--tabbar-height)',
    );
    return () => {
      root.style.removeProperty('--mobile-nav-height');
    };
  }, [settings.layout.mobileNav]);

  return (
    <>
      <a className="sr-only" href="#main">
        跳到主要内容
      </a>
      {settings.layout.ticker && <Ticker />}
      <SiteHeader />
      <main
        id="main"
        className={clsx(styles.main, audioActive && styles.mainWithAudio)}
      >
        <AnimatedOutlet />
      </main>
      <MiniAudioBar />
      {settings.layout.mobileNav === 'tabbar' && <MobileTabBar />}
    </>
  );
}
