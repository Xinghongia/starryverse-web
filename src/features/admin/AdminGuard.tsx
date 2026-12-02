import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Mascot } from '../../components/brand/Mascot';
import { Stamp } from '../../components/brand/Stamp';
import { buttonClassName } from '../../components/ui/buttonStyles';
import styles from './AdminGuard.module.css';

export function AdminGuard() {
  const { user, status, isAdmin } = useSiteAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className={styles.loading} aria-live="polite">
        <Mascot size={64} />
        <span>正在核对后台钥匙…</span>
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(
          `${location.pathname}${location.search}`,
        )}`}
        replace
      />
    );
  }

  if (!isAdmin) {
    return (
      <div className={styles.forbidden}>
        <Mascot size={96} />
        <Stamp tone="sakura" rotate={-3}>
          STAFF ONLY
        </Stamp>
        <h1>这里只给管理员开门</h1>
        <p>你的账号已经登录，但没有后台权限。需要的话找站长开通。</p>
        <div className={styles.actions}>
          <Link to="/" className={buttonClassName('primary', 'md')}>
            回首页
          </Link>
          <Link to="/account" className={buttonClassName('secondary', 'md')}>
            去个人中心
          </Link>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
