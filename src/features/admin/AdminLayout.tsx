import clsx from 'clsx';
import {
  ChartLine,
  Home,
  LayoutDashboard,
  LogOut,
  ScrollText,
  Settings,
  Shield,
  Smartphone,
  Ticket,
  Users,
} from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { BottomTabBar } from '../../components/layout/BottomTabBar';
import { Logo } from '../../components/brand/Logo';
import { Mascot } from '../../components/brand/Mascot';
import { Stamp } from '../../components/brand/Stamp';
import { SettingsPanel } from '../../features/appearance/SettingsPanel';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { Avatar } from '../../components/ui/Avatar';
import styles from './AdminLayout.module.css';

const NAV_ITEMS = [
  { to: '/admin', label: '概览', icon: LayoutDashboard, end: true },
  { to: '/admin/stats', label: '统计', icon: ChartLine, end: false },
  { to: '/admin/users', label: '用户', icon: Users, end: false },
  { to: '/admin/invites', label: '邀请码', icon: Ticket, end: false },
  { to: '/admin/devices', label: '设备池', icon: Smartphone, end: false },
  { to: '/admin/logs', label: '日志', icon: ScrollText, end: false },
  { to: '/admin/settings', label: '设置', icon: Settings, end: false },
];

function pageTitle(pathname: string): string {
  if (pathname === '/admin') return '后台概览';
  if (pathname.startsWith('/admin/stats')) return '数据统计';
  if (pathname.startsWith('/admin/users/')) return '用户详情';
  if (pathname.startsWith('/admin/users')) return '用户管理';
  if (pathname.startsWith('/admin/invites')) return '邀请码';
  if (pathname.startsWith('/admin/devices')) return '番茄设备池';
  if (pathname.startsWith('/admin/logs')) return '操作日志';
  if (pathname.startsWith('/admin/settings')) return '站点设置';
  return '后台';
}

export function AdminLayout() {
  const { user, logout } = useSiteAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className={styles.shell} data-admin>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <Logo />
          <span className={styles.adminTag}>ADMIN</span>
          <div className={styles.mobileQuick}>
            <NavLink
              to="/"
              className={styles.mobileQuickButton}
              aria-label="回前台"
              title="回前台"
            >
              <Home size={15} />
            </NavLink>
            <NavLink
              to="/account"
              className={styles.mobileQuickButton}
              aria-label="个人中心"
              title="个人中心"
            >
              <Shield size={15} />
            </NavLink>
            <button
              type="button"
              className={styles.mobileQuickButton}
              aria-label="退出登录"
              title="退出登录"
              onClick={() => void handleLogout()}
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>

        <div className={styles.mascot}>
          <Mascot size={54} />
          <Stamp tone="ink" rotate={-3}>
            后台值班室
          </Stamp>
        </div>

        <nav className={styles.nav} aria-label="后台导航">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  clsx(styles.navItem, isActive && styles.active)
                }
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className={styles.sideFoot}>
          <NavLink to="/" className={styles.footLink}>
            <Home size={14} />
            回前台
          </NavLink>
          <NavLink to="/account" className={styles.footLink}>
            <Shield size={14} />
            个人中心
          </NavLink>
          <button
            type="button"
            className={styles.footLink}
            onClick={() => void handleLogout()}
          >
            <LogOut size={14} />
            退出登录
          </button>
        </div>
      </aside>

      <div className={styles.main}>
        <header className={styles.topbar}>
          <div className={styles.titleBlock}>
            <span className={styles.kicker}>STARRYVERSE / ADMIN</span>
            <h1>{pageTitle(location.pathname)}</h1>
          </div>
          <div className={styles.topActions}>
            <ThemeToggle />
            <SettingsPanel />
            <div className={styles.who}>
              <Avatar
                src={user?.avatarUrl}
                name={user?.nickname || user?.username || '管理员'}
                size={32}
              />
              <span>{user?.nickname || user?.username}</span>
            </div>
          </div>
        </header>

        <main className={styles.content}>
          <Outlet />
        </main>
      </div>

      <BottomTabBar
        items={NAV_ITEMS}
        ariaLabel="后台导航"
        columns={NAV_ITEMS.length}
      />
    </div>
  );
}
