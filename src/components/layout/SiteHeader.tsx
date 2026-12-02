import clsx from 'clsx';
import {
  BookOpen,
  ChartLine,
  Heart,
  History,
  LogOut,
  Menu,
  Search,
  Shield,
  User,
  UserRound,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { SettingsPanel } from '../../features/appearance/SettingsPanel';
import { Logo } from '../brand/Logo';
import { Mascot } from '../brand/Mascot';
import { Sparkle } from '../brand/Sparkle';
import { Avatar } from '../ui/Avatar';
import { buttonClassName } from '../ui/buttonStyles';
import { IconButton } from '../ui/IconButton';
import { useAppearance } from '../../hooks/useAppearance';
import { useScrollDirection } from '../../hooks/useScrollDirection';
import { MobileNavDrawer } from './MobileNavDrawer';
import { primaryNav } from './nav-items';
import { ThemeToggle } from './ThemeToggle';
import styles from './SiteHeader.module.css';

export function SiteHeader() {
  const { settings } = useAppearance();
  const direction = useScrollDirection();
  const { user, status, myuko, isAdmin, logout } = useSiteAuth();
  const navigate = useNavigate();
  const headerMode = settings.layout.header;
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  // 路由变化或切回底部栏时收起移动端抽屉。
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setDrawerOpen(false);
  }, [location.pathname, settings.layout.mobileNav]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-account-menu]')) return;
      setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    try {
      await logout();
      navigate('/', { replace: true });
    } catch {
      // 本地会话清理失败也不阻塞页面；下次进入会重新读取。
    }
  };

  return (
    <header
      className={styles.header}
      data-site-header
      data-fixed={headerMode !== 'static'}
      data-hidden={headerMode === 'auto' && direction === 'down'}
    >
      <div className={styles.inner}>
        <div className={styles.brand}>
          <Logo />
        </div>
        <nav className={styles.nav} aria-label="主导航">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => clsx(styles.navLink, isActive && styles.active)}
              >
                <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
        <div className={styles.actions}>
          <span className={styles.mascot} aria-hidden="true">
            <Mascot size={30} />
            <Sparkle size={10} className={styles.sparkleA} />
            <Sparkle size={8} className={styles.sparkleB} />
          </span>
          {settings.layout.mobileNav === 'drawer' && (
            <span className={styles.menuSlot}>
              <IconButton
                label="打开导航"
                aria-haspopup="dialog"
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen(true)}
              >
                <Menu size={18} />
              </IconButton>
            </span>
          )}
          <Link to="/search" className={styles.search} aria-label="搜索">
            <Search size={17} />
            <span>搜索</span>
          </Link>
          <span
            className={styles.themeSlot}
            data-mobile-nav={settings.layout.mobileNav}
          >
            <ThemeToggle />
          </span>
          <SettingsPanel />
          {status === 'loading' ? (
            <span className={styles.accountLoading} aria-hidden="true" />
          ) : user ? (
            <div className={styles.account} data-account-menu>
              <button
                type="button"
                className={styles.accountButton}
                onClick={() => setMenuOpen((value) => !value)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
              >
                <span className={styles.accountAvatar}>
                  <Avatar
                    src={
                      user.avatarUrl ||
                      (myuko.status === 'linked' ? myuko.avatar : '')
                    }
                    name={user.nickname || user.username}
                    size={30}
                  />
                  {myuko.status === 'linked' && (
                    <i className={styles.linkDot} aria-hidden="true" />
                  )}
                </span>
                <span className={styles.accountName}>
                  {user.nickname || user.username}
                </span>
              </button>
              {menuOpen && (
                <div className={styles.accountMenu} role="menu">
                  <div className={styles.accountHead}>
                    <Avatar
                      src={
                        user.avatarUrl ||
                        (myuko.status === 'linked' ? myuko.avatar : '')
                      }
                      name={user.nickname || user.username}
                      size={40}
                    />
                    <div>
                      <strong>{user.nickname || user.username}</strong>
                      <span>
                        @{user.username} · UID {user.id}
                        {isAdmin ? ' · 管理员' : ''}
                      </span>
                    </div>
                  </div>
                  <Link
                    to="/account"
                    role="menuitem"
                    className={styles.accountItem}
                    onClick={() => setMenuOpen(false)}
                  >
                    <UserRound size={14} />
                    个人中心
                  </Link>
                  <Link
                    to="/favorites"
                    role="menuitem"
                    className={styles.accountItem}
                    onClick={() => setMenuOpen(false)}
                  >
                    <Heart size={14} />
                    我的收藏
                  </Link>
                  <Link
                    to="/shelf"
                    role="menuitem"
                    className={styles.accountItem}
                    onClick={() => setMenuOpen(false)}
                  >
                    <BookOpen size={14} />
                    我的书架
                  </Link>
                  <Link
                    to="/history"
                    role="menuitem"
                    className={styles.accountItem}
                    onClick={() => setMenuOpen(false)}
                  >
                    <History size={14} />
                    历史记录
                  </Link>
                  <Link
                    to="/stats"
                    role="menuitem"
                    className={styles.accountItem}
                    onClick={() => setMenuOpen(false)}
                  >
                    <ChartLine size={14} />
                    数据统计
                  </Link>
                  {isAdmin && (
                    <Link
                      to="/admin"
                      role="menuitem"
                      className={styles.accountItem}
                      onClick={() => setMenuOpen(false)}
                    >
                      <Shield size={14} />
                      后台管理
                    </Link>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className={clsx(styles.accountItem, styles.accountLogout)}
                    onClick={() => void handleLogout()}
                  >
                    <LogOut size={14} />
                    退出登录
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              to="/login"
              className={buttonClassName('secondary', 'sm', styles.login)}
            >
              <User size={15} />
              登录
            </Link>
          )}
        </div>
      </div>

      {settings.layout.mobileNav === 'drawer' && (
        <MobileNavDrawer open={drawerOpen} onClose={closeDrawer} />
      )}
    </header>
  );
}
