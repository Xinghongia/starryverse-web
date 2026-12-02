import { Stamp } from '../../components/brand/Stamp';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { GalgameArchivePanel } from './GalgameArchivePanel';
import styles from './galgamePage.module.css';

export function GalgamePage() {
  useDocumentTitle('Galgame');
  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / ARCHIVE</span>
          <h1 className={styles.heading}>Galgame 资料库</h1>
          <p className={styles.subheading}>
            按平台、语言、资源类型和网盘筛选；没有资源的作品去信息库找。
          </p>
        </div>
        <div className={styles.stampWrap}>
          <Stamp tone="ink" rotate={4}>
            GALGAME
          </Stamp>
        </div>
      </header>
      <GalgameArchivePanel mode="resource" />
    </div>
  );
}
