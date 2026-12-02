import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { SiteLayout } from '../components/layout/SiteLayout';
import { AccountPage } from '../features/auth/AccountPage';
import { AuthorPage } from '../features/author/AuthorPage';
import { JmLinkPage } from '../features/auth/JmLinkPage';
import { LightNovelLinkPage } from '../features/lightnovel/LightNovelLinkPage';
import { LoginPage } from '../features/auth/LoginPage';
import { MyukoLinkPage } from '../features/auth/MyukoLinkPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { BrowsePage } from '../features/browse/BrowsePage';
import { DetailPage } from '../features/detail/DetailPage';
import { HomePage } from '../features/home/HomePage';
import { FavoritesPage } from '../features/library/FavoritesPage';
import { GalgameCalendarPage } from '../features/galgame/GalgameCalendarPage';
import { GalgameCharacterPage } from '../features/galgame/GalgameCharacterPage';
import { GalgameCharactersPage } from '../features/galgame/GalgameCharactersPage';
import { GalgameCompaniesPage } from '../features/galgame/GalgameCompaniesPage';
import { GalgameCompanyPage } from '../features/galgame/GalgameCompanyPage';
import { GalgameEnginePage } from '../features/galgame/GalgameEnginePage';
import { GalgameEnginesPage } from '../features/galgame/GalgameEnginesPage';
import { GalgameLayout } from '../features/galgame/GalgameLayout';
import { GalgameLibraryPage } from '../features/galgame/GalgameLibraryPage';
import { GalgamePage } from '../features/galgame/GalgamePage';
import { GalgameResourcePage } from '../features/galgame/GalgameResourcePage';
import { GalgameResourcesPage } from '../features/galgame/GalgameResourcesPage';
import { GalgameSeriesDetailPage } from '../features/galgame/GalgameSeriesDetailPage';
import { GalgameSeriesPage } from '../features/galgame/GalgameSeriesPage';
import { GalgameStaffDetailPage } from '../features/galgame/GalgameStaffDetailPage';
import { GalgameStaffPage } from '../features/galgame/GalgameStaffPage';
import { GalgameTagPage } from '../features/galgame/GalgameTagPage';
import { GalgameTagsPage } from '../features/galgame/GalgameTagsPage';
import { GalgameWalkthroughPage } from '../features/galgame/GalgameWalkthroughPage';
import { GalgameWalkthroughsPage } from '../features/galgame/GalgameWalkthroughsPage';
import { GalgameWebsitePage } from '../features/galgame/GalgameWebsitePage';
import { GalgameWebsitesPage } from '../features/galgame/GalgameWebsitesPage';
import { GalgameWorkPage } from '../features/galgame/GalgameWorkPage';
import { HistoryPage } from '../features/library/HistoryPage';
import { LibraryPage } from '../features/library/LibraryPage';
import { ShelfPage } from '../features/library/ShelfPage';
import { NovelDetailPage } from '../features/novel/NovelDetailPage';
import { NovelReaderPage } from '../features/novel/NovelReaderPage';
import { SearchPage } from '../features/search/SearchPage';
import { WatchPage } from '../features/watch/WatchPage';
import { NotFoundPage } from './pages/NotFoundPage';

const AdminApp = lazy(() =>
  import('../features/admin/AdminApp').then((module) => ({
    default: module.AdminApp,
  })),
);

const AudioListenPage = lazy(() =>
  import('../features/audio/AudioListenPage').then((module) => ({
    default: module.AudioListenPage,
  })),
);

const DramaFeedPage = lazy(() =>
  import('../features/drama/DramaFeedPage').then((module) => ({
    default: module.DramaFeedPage,
  })),
);

const DramaDetailPage = lazy(() =>
  import('../features/drama/DramaDetailPage').then((module) => ({
    default: module.DramaDetailPage,
  })),
);

const DramaPlayerPage = lazy(() =>
  import('../features/drama/DramaPlayerPage').then((module) => ({
    default: module.DramaPlayerPage,
  })),
);

const MangaDetailPage = lazy(() =>
  import('../features/manga/MangaDetailPage').then((module) => ({
    default: module.MangaDetailPage,
  })),
);

const MangaReaderPage = lazy(() =>
  import('../features/manga/MangaReaderPage').then((module) => ({
    default: module.MangaReaderPage,
  })),
);

const GalleryDetailPage = lazy(() =>
  import('../features/gallery/GalleryDetailPage').then((module) => ({
    default: module.GalleryDetailPage,
  })),
);

const LightNovelDetailPage = lazy(() =>
  import('../features/lightnovel/LightNovelDetailPage').then((module) => ({
    default: module.LightNovelDetailPage,
  })),
);

const LightNovelReaderPage = lazy(() =>
  import('../features/lightnovel/LightNovelReaderPage').then((module) => ({
    default: module.LightNovelReaderPage,
  })),
);

const StatsPage = lazy(() =>
  import('../features/stats/StatsPage').then((module) => ({
    default: module.StatsPage,
  })),
);

function DramaRouteFallback() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '60vh',
        color: 'var(--ink-soft)',
        fontSize: '0.9rem',
      }}
    >
      正在打开短剧…
    </div>
  );
}

function LightNovelRouteFallback() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '60vh',
        color: 'var(--ink-soft)',
        fontSize: '0.9rem',
      }}
    >
      正在打开轻小说…
    </div>
  );
}

function AudioRouteFallback() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '60vh',
        color: 'var(--ink-soft)',
        fontSize: '0.9rem',
      }}
    >
      正在打开听书…
    </div>
  );
}

function StatsRouteFallback() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '60vh',
        color: 'var(--ink-soft)',
        fontSize: '0.9rem',
      }}
    >
      正在打开统计…
    </div>
  );
}

function AdminRouteFallback() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '60vh',
        color: 'var(--ink-soft)',
        fontSize: '0.9rem',
      }}
    >
      正在打开后台…
    </div>
  );
}

function GalleryRouteFallback() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '60vh',
        color: 'var(--ink-soft)',
        fontSize: '0.9rem',
      }}
    >
      正在打开美图…
    </div>
  );
}

function MangaRouteFallback() {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        minHeight: '60vh',
        color: 'var(--ink-soft)',
        fontSize: '0.9rem',
      }}
    >
      正在打开漫画…
    </div>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<SiteLayout />}>
        <Route index element={<HomePage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="novel" element={<Navigate to="/browse?type=novel" replace />} />
        <Route
          path="novel/rank"
          element={<Navigate to="/browse?type=novel&view=rank" replace />}
        />
        <Route path="novel/:id" element={<NovelDetailPage />} />
        <Route
          path="novel/:id/listen"
          element={
            <Suspense fallback={<AudioRouteFallback />}>
              <AudioListenPage />
            </Suspense>
          }
        />
        <Route path="novel/:id/read/:chapterId" element={<NovelReaderPage />} />
        <Route
          path="lightnovel"
          element={<Navigate to="/browse?type=lightnovel" replace />}
        />
        <Route
          path="lightnovel/:aid"
          element={
            <Suspense fallback={<LightNovelRouteFallback />}>
              <LightNovelDetailPage />
            </Suspense>
          }
        />
        <Route
          path="lightnovel/:aid/read/:cid"
          element={
            <Suspense fallback={<LightNovelRouteFallback />}>
              <LightNovelReaderPage />
            </Suspense>
          }
        />
        <Route path="author/:id" element={<AuthorPage />} />
        <Route
          path="drama"
          element={<Navigate to="/browse?type=drama" replace />}
        />
        <Route
          path="drama/feed"
          element={
            <Suspense fallback={<DramaRouteFallback />}>
              <DramaFeedPage />
            </Suspense>
          }
        />
        <Route
          path="drama/:id"
          element={
            <Suspense fallback={<DramaRouteFallback />}>
              <DramaDetailPage />
            </Suspense>
          }
        />
        <Route
          path="drama/:id/play/:ep"
          element={
            <Suspense fallback={<DramaRouteFallback />}>
              <DramaPlayerPage />
            </Suspense>
          }
        />
        <Route
          path="manga"
          element={<Navigate to="/browse?type=manga" replace />}
        />
        <Route
          path="manga/:id"
          element={
            <Suspense fallback={<MangaRouteFallback />}>
              <MangaDetailPage />
            </Suspense>
          }
        />
        <Route
          path="manga/:id/read/:chapterId"
          element={
            <Suspense fallback={<MangaRouteFallback />}>
              <MangaReaderPage />
            </Suspense>
          }
        />
        <Route
          path="gallery"
          element={<Navigate to="/browse?type=gallery" replace />}
        />
        <Route
          path="gallery/:id"
          element={
            <Suspense fallback={<GalleryRouteFallback />}>
              <GalleryDetailPage />
            </Suspense>
          }
        />
        <Route path="galgame" element={<GalgameLayout />}>
          <Route index element={<GalgamePage />} />
          <Route path="library" element={<GalgameLibraryPage />} />
          <Route path="companies" element={<GalgameCompaniesPage />} />
          <Route path="company/:id" element={<GalgameCompanyPage />} />
          <Route path="tags" element={<GalgameTagsPage />} />
          <Route path="tag/:id" element={<GalgameTagPage />} />
          <Route path="series" element={<GalgameSeriesPage />} />
          <Route path="series/:id" element={<GalgameSeriesDetailPage />} />
          <Route path="characters" element={<GalgameCharactersPage />} />
          <Route path="character/:id" element={<GalgameCharacterPage />} />
          <Route path="engines" element={<GalgameEnginesPage />} />
          <Route path="engine/:id" element={<GalgameEnginePage />} />
          <Route path="staff" element={<GalgameStaffPage />} />
          <Route path="staff/:id" element={<GalgameStaffDetailPage />} />
          <Route path="resources" element={<GalgameResourcesPage />} />
          <Route path="resource/:id" element={<GalgameResourcePage />} />
          <Route path="calendar" element={<GalgameCalendarPage />} />
          <Route path="walkthroughs" element={<GalgameWalkthroughsPage />} />
          <Route path="walkthrough/:id" element={<GalgameWalkthroughPage />} />
          <Route path="websites" element={<GalgameWebsitesPage />} />
          <Route path="website/:id" element={<GalgameWebsitePage />} />
          <Route path=":id" element={<GalgameWorkPage />} />
        </Route>
        <Route path="browse" element={<BrowsePage />} />
        <Route path="library" element={<LibraryPage />} />
        <Route path="favorites" element={<FavoritesPage />} />
        <Route path="shelf" element={<ShelfPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route
          path="stats"
          element={
            <Suspense fallback={<StatsRouteFallback />}>
              <StatsPage />
            </Suspense>
          }
        />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="account/link-myuko" element={<MyukoLinkPage />} />
        <Route path="account/link-jm" element={<JmLinkPage />} />
        <Route path="account/link-wenku8" element={<LightNovelLinkPage />} />
        <Route path="anime/:id" element={<DetailPage />} />
        <Route path="watch/:id" element={<WatchPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route
        path="admin/*"
        element={
          <Suspense fallback={<AdminRouteFallback />}>
            <AdminApp />
          </Suspense>
        }
      />
    </Routes>
  );
}
