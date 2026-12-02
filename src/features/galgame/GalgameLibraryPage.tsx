import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { GalgameArchivePanel } from './GalgameArchivePanel';
import styles from './galgamePage.module.css';

export function GalgameLibraryPage() {
  useDocumentTitle('Galgame 信息库');
  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / LIBRARY</span>
          <h1 className={styles.heading}>信息资料库</h1>
          <p className={styles.subheading}>
            包含没有下载资源的作品条目；按人气、发售和资料更新时间翻。
          </p>
        </div>
      </header>
      <GalgameArchivePanel mode="library" />
    </div>
  );
}
