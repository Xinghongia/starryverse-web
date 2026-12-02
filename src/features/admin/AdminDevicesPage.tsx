import { RefreshCw, Repeat, Smartphone } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  getAdminFanqieDevices,
  replaceAdminFanqieDevice,
  type AdminFanqieDevice,
  type AdminFanqieDevices,
} from '../../lib/site/admin-api';
import { formatAdminTime } from './labels';
import styles from './admin.module.css';

export function AdminDevicesPage() {
  useDocumentTitle('番茄设备池');
  const [data, setData] = useState<AdminFanqieDevices | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState<AdminFanqieDevice | null>(null);
  const [busyId, setBusyId] = useState('');
  const [replaceError, setReplaceError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getAdminFanqieDevices());
    } catch (err) {
      setError(err instanceof Error ? err.message : '设备池加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleReplace = async () => {
    if (!target || busyId) return;
    setBusyId(target.deviceId);
    setReplaceError('');
    try {
      const result = await replaceAdminFanqieDevice(target.deviceId);
      setTarget(null);
      setNotice(`已换成新设备 ${result.device.deviceId}`);
      await load();
    } catch (err) {
      setReplaceError(err instanceof Error ? err.message : '换设备失败');
    } finally {
      setBusyId('');
    }
  };

  const devices = data?.devices ?? [];
  const activeCount = devices.filter(
    (device) => device.status === 'active',
  ).length;

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <span className={styles.eyebrow}>FANQIE / DEVICE POOL</span>
          <h2>番茄设备池</h2>
          <p>
            这里显示番茄正文请求使用的设备。遇到“正文暂时取不到”时，可以手动把某台设备换成新注册的设备；
            后续请求会自动使用新设备。
          </p>
        </div>
        <div className={styles.headActions}>
          <Button
            variant="ghost"
            size="sm"
            icon={<RefreshCw size={13} />}
            disabled={loading}
            onClick={() => void load()}
          >
            刷新
          </Button>
        </div>
      </header>

      {notice && <p className={styles.notice}>{notice}</p>}

      {loading && !data ? (
        <div className={styles.skeletonList}>
          <Skeleton className={styles.skeletonRow} />
          <Skeleton className={styles.skeletonBlock} />
        </div>
      ) : error ? (
        <ErrorState
          title="设备池没加载出来"
          message={error}
          onRetry={load}
        />
      ) : data ? (
        <section className={styles.card}>
          <div className={styles.cardHead}>
            <div>
              <h3>设备列表</h3>
              <p>
                池内 {devices.length} 台 · 正常 {activeCount} 台 · 目标{' '}
                {data.targetSize} 台 · 上限 {data.maxPoolSize} 台
              </p>
            </div>
            <span
              className={`${styles.badge} ${
                data.enabled ? styles.badgeActive : styles.badgeDisabled
              }`}
            >
              <Smartphone size={12} />
              {data.enabled ? '模块已启用' : '模块未启用'}
            </span>
          </div>

          {devices.length === 0 ? (
            <p className={styles.empty}>
              设备池是空的。第一次请求番茄正文时会自动注册一台设备；如果一直注册失败，请检查服务器能否访问番茄的注册接口。
            </p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>设备 ID</th>
                    <th>状态</th>
                    <th>注册时间</th>
                    <th>最近使用</th>
                    <th>使用次数</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {devices.map((device) => (
                    <tr key={device.deviceId}>
                      <td data-label="设备 ID">
                        <code className={styles.deviceCode}>
                          {device.deviceId}
                        </code>
                      </td>
                      <td data-label="状态">
                        <span
                          className={`${styles.badge} ${
                            device.status === 'active'
                              ? styles.badgeActive
                              : styles.badgeDisabled
                          }`}
                        >
                          {device.status === 'active' ? '正常' : '已停用'}
                        </span>
                      </td>
                      <td data-label="注册时间">
                        {formatAdminTime(device.createdAt)}
                      </td>
                      <td data-label="最近使用">
                        {formatAdminTime(device.lastUsed)}
                      </td>
                      <td data-label="使用次数">{device.useCount}</td>
                      <td data-label="操作">
                        <div className={styles.rowActions}>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Repeat size={13} />}
                            disabled={!data.enabled || Boolean(busyId)}
                            onClick={() => {
                              setReplaceError('');
                              setTarget(device);
                            }}
                          >
                            {busyId === device.deviceId
                              ? '换设备中…'
                              : '换新设备'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className={styles.muted}>
            手动换设备会调用番茄的设备注册接口；成功后旧设备会从设备池移除。注册失败时旧设备保留，可以稍后重试。
          </p>
        </section>
      ) : null}

      <Modal
        open={Boolean(target)}
        onClose={() => {
          if (!busyId) setTarget(null);
        }}
        title="换新设备"
        eyebrow="DEVICE REPLACE"
        size="sm"
      >
        {target && (
          <div className={styles.confirmBody}>
            <p>
              将注册一台新的番茄设备，并替换设备 ID{' '}
              <code className={styles.code}>{target.deviceId}</code>
              。旧设备会从设备池移除，正在进行的请求不受影响，后续请求使用新设备。
            </p>
            <p className={styles.muted}>
              注册通常需要几秒到几十秒；失败不会移除旧设备，也不会影响搜索、详情等其他功能。
            </p>
            {replaceError && <p className={styles.error}>{replaceError}</p>}
            <div className={styles.confirmActions}>
              <Button
                variant="secondary"
                disabled={Boolean(busyId)}
                onClick={() => setTarget(null)}
              >
                取消
              </Button>
              <Button
                variant="primary"
                disabled={Boolean(busyId)}
                onClick={() => void handleReplace()}
              >
                {busyId ? '换设备中…' : '确认更换'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
