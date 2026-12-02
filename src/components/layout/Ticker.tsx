import styles from './Ticker.module.css';

const DEFAULT_ITEMS = [
  '本季新番热播中',
  '每日 20:00 更新',
  '1080P / 4K 超清',
  '追番不掉队',
  '新番准时上线',
  '找到你的本命番',
  '一起追到完结',
  '今晚放映室见',
];

function TickerRun({ items }: { items: string[] }) {
  return (
    <div className={styles.run}>
      {items.map((item) => (
        <span key={item} className={styles.item}>
          <span className={styles.dot} aria-hidden="true">
            ◆
          </span>
          {item}
        </span>
      ))}
    </div>
  );
}

export function Ticker({ items = DEFAULT_ITEMS }: { items?: string[] }) {
  return (
    <div className={styles.ticker} aria-hidden="true">
      <div className={styles.track}>
        {Array.from({ length: 6 }, (_, index) => (
          <TickerRun key={index} items={items} />
        ))}
      </div>
    </div>
  );
}
