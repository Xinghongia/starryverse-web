import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Mascot } from '../brand/Mascot';
import { buttonClassName } from '../ui/buttonStyles';
import styles from './ComingSoon.module.css';

export function ComingSoon({
  code,
  title,
  description,
}: {
  code: string;
  title: string;
  description: string;
}) {
  return (
    <div className={styles.wrap}>
      <div className={`${styles.panel} corner-ticks`}>
        <div className={styles.halftone} aria-hidden="true" />
        <Mascot size={112} />
        <span className={styles.code}>{code}</span>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.description}>{description}</p>
        <Link to="/" className={buttonClassName('primary', 'md')}>
          <ArrowLeft size={15} />
          回到首页
        </Link>
      </div>
    </div>
  );
}
