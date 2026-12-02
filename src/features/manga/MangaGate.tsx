import { Lock, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Mascot } from '../../components/brand/Mascot';
import { Stamp } from '../../components/brand/Stamp';
import { buttonClassName } from '../../components/ui/buttonStyles';
import styles from './MangaGate.module.css';

export function MangaGate() {
  const { user, manga } = useSiteAuth();
  const loggedIn = Boolean(user);
  return (
    <section className={styles.gate}>
      <div className={styles.art}>
        <Mascot size={112} />
        <span className={styles.stamp}>
          <Stamp tone="accent" rotate={-3}>
            18+
          </Stamp>
        </span>
      </div>
      <div className={styles.copy}>
        <span className={styles.kicker}>
          <ShieldCheck size={14} />
          MANGA / 成人内容
        </span>
        <h2>{loggedIn ? '漫画频道还没开启' : '登录后才能开启漫画频道'}</h2>
        <p>
          漫画源包含 18+ 内容，默认关闭。需要登录本站账号，在个人中心确认已满 18
          岁后才能开启；开启后首页、分类、搜索、收藏和历史才会出现「漫画」频道。
        </p>
        <div className={styles.actions}>
          {loggedIn ? (
            <Link
              to="/account"
              className={buttonClassName('primary', 'md')}
            >
              去个人中心开启
            </Link>
          ) : (
            <Link
              to={`/login?redirect=${encodeURIComponent('/account')}`}
              className={buttonClassName('primary', 'md')}
            >
              <Lock size={14} />
              去登录
            </Link>
          )}
          <Link to="/" className={buttonClassName('secondary', 'md')}>
            先逛别的频道
          </Link>
        </div>
        {loggedIn && manga.ageConfirmedAt ? (
          <p className={styles.hint}>
            你之前确认过年龄；重新开启时仍会再弹一次确认。
          </p>
        ) : null}
      </div>
    </section>
  );
}
