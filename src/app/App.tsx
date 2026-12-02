import { BrowserRouter } from 'react-router-dom';
import { AppErrorBoundary } from '../components/feedback/AppErrorBoundary';
import { AudioPlayerProvider } from '../features/audio/AudioPlayerProvider';
import { AppearanceProvider } from './providers/AppearanceProvider';
import { AuthProvider } from './providers/AuthProvider';
import { CloudSyncProvider } from './providers/CloudSyncProvider';
import { SiteAuthProvider } from './providers/SiteAuthProvider';
import { StatsSyncProvider } from './providers/StatsSyncProvider';
import { ThemeProvider } from './providers/ThemeProvider';
import { AppRoutes } from './router';
import { ScrollToTop } from './ScrollToTop';
import { SiteChrome } from './SiteChrome';

export function App() {
  return (
    <ThemeProvider>
      <AppearanceProvider>
        <SiteAuthProvider>
          <StatsSyncProvider>
            <CloudSyncProvider>
              <AuthProvider>
                <BrowserRouter>
                  <AudioPlayerProvider>
                    <SiteChrome />
                    <ScrollToTop />
                    <AppErrorBoundary variant="full">
                      <AppRoutes />
                    </AppErrorBoundary>
                  </AudioPlayerProvider>
                </BrowserRouter>
              </AuthProvider>
            </CloudSyncProvider>
          </StatsSyncProvider>
        </SiteAuthProvider>
      </AppearanceProvider>
    </ThemeProvider>
  );
}
