import { Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/feedback/EmptyState';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { getStaffList } from '../../lib/galgame/api';
import type { GalgameStaff } from '../../lib/galgame/types';
import styles from './galgame.module.css';
import { useGridColumns } from './useGridColumns';

function StaffCard({ staff }: { staff: GalgameStaff }) {
  return (
    <Link
      to={`/galgame/staff/${staff.id}`}
      className={styles.characterListCard}
    >
      <div className={styles.characterListAvatar}>
        {staff.photo?.url ? (
          <img src={staff.photo.url} alt="" loading="lazy" />
        ) : (
          <span>{staff.display_name.slice(0, 1)}</span>
        )}
      </div>
      <strong>{staff.display_name}</strong>
      <small>{staff.lang || 'Staff'}</small>
    </Link>
  );
}

export function GalgameStaffPage() {
  useDocumentTitle('Galgame Staff');
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<GalgameStaff[]>([]);
  const [status, setStatus] = useState<
    'idle' | 'loading' | 'success' | 'error'
  >('idle');
  const [error, setError] = useState('');
  const columns = useGridColumns();

  const search = async (term: string) => {
    const value = term.trim();
    if (!value) return;
    setQuery(value);
    setStatus('loading');
    setError('');
    try {
      const data = await getStaffList(value, 1, 100);
      setItems(data.items ?? []);
      setStatus('success');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Staff 检索失败');
      setStatus('error');
    }
  };

  const missing =
    status === 'success' && items.length > 0
      ? (columns - (items.length % columns)) % columns
      : 0;

  return (
    <div>
      <header className={styles.masthead}>
        <div>
          <span className={styles.kicker}>GALGAME / STAFF</span>
          <h1 className={styles.heading}>Staff 检索</h1>
          <p className={styles.subheading}>
            输入编剧、画师或声优的名字查找；上游要求按名字搜索，不提供全量列表。
          </p>
        </div>
      </header>

      <form
        className={styles.searchJump}
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          void search(input);
        }}
      >
        <input
          className={styles.searchJumpInput}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="例如：麻枝准、ゆずソフト、Key"
          aria-label="搜索 Staff"
        />
        <Button type="submit" variant="primary" size="sm" icon={<Search size={13} />}>
          查找
        </Button>
      </form>

      {status === 'idle' && (
        <EmptyState
          title="输入名字开始检索"
          description="Staff 目录没有全量浏览，按名字搜索最快。"
        />
      )}

      {status === 'loading' && (
        <div className={styles.grid} aria-hidden="true">
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index} className={styles.characterListCard}>
              <div className={styles.characterListAvatar} />
              <strong>加载中</strong>
            </div>
          ))}
        </div>
      )}

      {status === 'error' && (
        <ErrorState
          title="Staff 没搜出来"
          message={error}
          onRetry={() => void search(query)}
        />
      )}

      {status === 'success' && items.length === 0 && (
        <EmptyState
          title={`没有找到「${query}」`}
          description="换个更短的名字或日文原名试试。"
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setInput('');
                setQuery('');
                setItems([]);
                setStatus('idle');
              }}
            >
              重新输入
            </Button>
          }
        />
      )}

      {status === 'success' && items.length > 0 && (
        <>
          <div className={styles.resultHead}>
            <span>
              「{query}」· 共 {items.length} 个结果
            </span>
            <span>最多返回 100 个匹配</span>
          </div>
          <div className={styles.grid}>
            {items.map((staff) => (
              <StaffCard key={staff.id} staff={staff} />
            ))}
            {Array.from({ length: missing }, (_, index) => (
              <div
                key={`fill-${index}`}
                className={styles.fillCard}
                aria-hidden="true"
              >
                <div className={styles.characterListCard}>
                  <div className={styles.characterListAvatar} />
                  <strong>占位</strong>
                  <small>占位</small>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
