import { Link } from 'react-router-dom';
import styles from './Logo.module.css';

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={styles.logo} aria-label="漫天星首页">
      <span className={styles.mark}>
        <img src="/favicon.svg" alt="" />
      </span>
      {!compact && (
        <span className={styles.text}>
          <span className={styles.title}>漫天星</span>
          <span className={styles.subtitle}>STARRYVERSE</span>
        </span>
      )}
    </Link>
  );
}
