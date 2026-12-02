import { Link } from 'react-router-dom';
import { Mascot } from '../../../components/brand/Mascot';
import { Stamp } from '../../../components/brand/Stamp';
import { buttonClassName } from '../../../components/ui/buttonStyles';
import styles from './LibraryGate.module.css';

export function LibraryGate({
  title,
  description,
  loginHref,
}: {
  title: string;
  description: string;
  loginHref: string;
}) {
  return (
    <div className={styles.gate}>
      <Mascot size={104} />
      <Stamp tone="sakura" rotate={-2}>
        MEMBERS ONLY
      </Stamp>
      <h2>{title}</h2>
      <p>{description}</p>
      <Link to={loginHref} className={buttonClassName('primary', 'md')}>
        去登录
      </Link>
    </div>
  );
}
