import { NavLink, Outlet } from 'react-router-dom';
import { PageContainer } from '../../components/layout/PageContainer';
import styles from './galgamePage.module.css';

const ITEMS = [
  { to: '/galgame', label: '资料库', end: true },
  { to: '/galgame/library', label: '信息库' },
  { to: '/galgame/companies', label: '会社' },
  { to: '/galgame/tags', label: '标签' },
  { to: '/galgame/series', label: '系列' },
  { to: '/galgame/characters', label: '角色' },
  { to: '/galgame/engines', label: '引擎' },
  { to: '/galgame/staff', label: 'Staff' },
  { to: '/galgame/resources', label: '资源' },
  { to: '/galgame/calendar', label: '日历' },
  { to: '/galgame/walkthroughs', label: '攻略' },
  { to: '/galgame/websites', label: '网站' },
];

export function GalgameLayout() {
  return (
    <PageContainer className={styles.layout}>
      <nav className={styles.subNav} aria-label="Galgame 导航">
        {ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `${styles.subNavLink} ${isActive ? styles.subNavActive : ''}`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </PageContainer>
  );
}
