import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers/auth-context';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { PageContainer } from '../../components/layout/PageContainer';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { FollowingCalendar } from './components/FollowingCalendar';
import { myukoGateHref } from '../auth/myuko-gate';
import styles from './MyPages.module.css';

export function LibraryPage() {
  useDocumentTitle('追番');
  const { session, loggedIn } = useAuth();
  const { user: siteUser } = useSiteAuth();
  const navigate = useNavigate();
  const loginHref = myukoGateHref(Boolean(siteUser), '/library');

  return (
    <PageContainer className={styles.page}>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>LIBRARY / 追番</span>
          <h1 className={styles.heading}>放送日历</h1>
          <p className={styles.lede}>按天查看更新，点铃铛追番；游客也可以看。</p>
        </div>
      </header>

      <FollowingCalendar
        key={session?.userId ?? 'guest'}
        loggedIn={loggedIn}
        onRequireLogin={() => navigate(loginHref)}
      />
    </PageContainer>
  );
}
