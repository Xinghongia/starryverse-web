import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminDevicesPage } from './AdminDevicesPage';
import { AdminGuard } from './AdminGuard';
import { AdminInvitesPage } from './AdminInvitesPage';
import { AdminLayout } from './AdminLayout';
import { AdminLogsPage } from './AdminLogsPage';
import { AdminOverviewPage } from './AdminOverviewPage';
import { AdminSettingsPage } from './AdminSettingsPage';
import { AdminStatsPage } from './AdminStatsPage';
import { AdminUserDetailPage } from './AdminUserDetailPage';
import { AdminUsersPage } from './AdminUsersPage';

/** 整个后台单独打成一个懒加载 chunk，普通访客不下载后台代码。 */
export function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminGuard />}>
        <Route element={<AdminLayout />}>
          <Route index element={<AdminOverviewPage />} />
          <Route path="stats" element={<AdminStatsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="users/:id" element={<AdminUserDetailPage />} />
          <Route path="invites" element={<AdminInvitesPage />} />
          <Route path="devices" element={<AdminDevicesPage />} />
          <Route path="logs" element={<AdminLogsPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
