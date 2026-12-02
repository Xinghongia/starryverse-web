import {
  BookMarked,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Network,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErrorState } from '../../components/feedback/ErrorState';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  clearAdminWenku8,
  getAdminSettings,
  loginAdminWenku8,
  refreshAdminWenku8Captcha,
  resetAdminImagebed,
  startAdminWenku8Captcha,
  updateAdminSettings,
  verifyAdminWenku8,
  type AdminImagebedSettings,
  type AdminWenku8ServiceStatus,
  type OutboundChannel,
  type OutboundChannels,
  type OutboundMode,
} from '../../lib/site/admin-api';
import styles from './admin.module.css';

const CHANNEL_ROWS: {
  key: OutboundChannel;
  label: string;
  detail: string;
}[] = [
  {
    key: 'gallery',
    label: '美图频道',
    detail: 'cosplaytele 的图片、视频和热榜',
  },
  {
    key: 'galgame',
    label: 'Galgame',
    detail: 'kungal.com 的资料库、资源和下载',
  },
  {
    key: 'jm',
    label: '漫画 JM',
    detail: 'JM 接口、封面/阅读图片和官网注册',
  },
  {
    key: 'myuko',
    label: '动漫',
    detail: '官方接口与视频播放（/myuko、/stream）',
  },
  {
    key: 'fanqie',
    label: '番茄',
    detail: '小说、听书和短剧接口',
  },
  {
    key: 'imagebed',
    label: '图床',
    detail: '背景图和头像上传',
  },
  {
    key: 'wenku8',
    label: '文库8',
    detail: '轻小说首页、列表、排行榜和官方书架',
  },
];

/** 和服务端默认一致：只有美图默认走代理。 */
const DEFAULT_CHANNELS: OutboundChannels = {
  gallery: 'proxy',
  galgame: 'direct',
  jm: 'direct',
  myuko: 'direct',
  fanqie: 'direct',
  imagebed: 'direct',
  wenku8: 'direct',
};

const EMPTY_IMAGEBED: AdminImagebedSettings = {
  base: '',
  listToken: '',
  uploadToken: '',
};

function allChannels(mode: OutboundMode): OutboundChannels {
  return {
    gallery: mode,
    galgame: mode,
    jm: mode,
    myuko: mode,
    fanqie: mode,
    imagebed: mode,
    wenku8: mode,
  };
}

export function AdminSettingsPage() {
  useDocumentTitle('站点设置');
  const [proxyUrl, setProxyUrl] = useState('');
  const [mode, setMode] = useState<'direct' | 'proxy'>('direct');
  const [channels, setChannels] = useState<OutboundChannels>(DEFAULT_CHANNELS);
  const [imagebed, setImagebed] =
    useState<AdminImagebedSettings>(EMPTY_IMAGEBED);
  const [wenku8Service, setWenku8Service] =
    useState<AdminWenku8ServiceStatus | null>(null);
  const [serviceFlow, setServiceFlow] = useState('');
  const [serviceCaptcha, setServiceCaptcha] = useState('');
  const [serviceUsername, setServiceUsername] = useState('');
  const [servicePassword, setServicePassword] = useState('');
  const [serviceCheckcode, setServiceCheckcode] = useState('');
  const [serviceSavePassword, setServiceSavePassword] = useState(true);
  const [serviceBusy, setServiceBusy] = useState(false);
  const [serviceError, setServiceError] = useState('');
  const [serviceMessage, setServiceMessage] = useState('');
  const [serviceClearConfirm, setServiceClearConfirm] = useState(false);
  const [showTokens, setShowTokens] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const data = await getAdminSettings();
      setProxyUrl(data.outboundProxyUrl);
      setMode(data.outboundProxyUrl ? 'proxy' : 'direct');
      setChannels(data.outboundChannels ?? DEFAULT_CHANNELS);
      setImagebed(data.imagebed ?? EMPTY_IMAGEBED);
      setWenku8Service(data.wenku8 ?? null);
      setLoaded(true);
    } catch (reason) {
      setLoadError(
        reason instanceof Error ? reason.message : '设置加载失败',
      );
    }
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (!resetConfirm) return;
    const timer = window.setTimeout(() => setResetConfirm(false), 3200);
    return () => window.clearTimeout(timer);
  }, [resetConfirm]);

  useEffect(() => {
    if (!serviceClearConfirm) return;
    const timer = window.setTimeout(
      () => setServiceClearConfirm(false),
      3200,
    );
    return () => window.clearTimeout(timer);
  }, [serviceClearConfirm]);

  const startServiceCaptcha = async () => {
    setServiceBusy(true);
    setServiceError('');
    try {
      const flow = await startAdminWenku8Captcha();
      setServiceFlow(flow.flowId);
      setServiceCaptcha(flow.captchaDataUrl);
      setServiceCheckcode('');
    } catch (reason) {
      setServiceError(
        reason instanceof Error ? reason.message : '验证码加载失败',
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const refreshServiceCaptcha = async () => {
    if (!serviceFlow) {
      await startServiceCaptcha();
      return;
    }
    setServiceBusy(true);
    setServiceError('');
    try {
      const flow = await refreshAdminWenku8Captcha(serviceFlow);
      setServiceFlow(flow.flowId);
      setServiceCaptcha(flow.captchaDataUrl);
      setServiceCheckcode('');
    } catch (reason) {
      setServiceError(
        reason instanceof Error ? reason.message : '验证码加载失败',
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const handleServiceLogin = async () => {
    if (serviceBusy) return;
    if (
      !serviceFlow ||
      !serviceUsername.trim() ||
      !servicePassword ||
      !serviceCheckcode.trim()
    ) {
      setServiceError('请填写账号、密码、验证码，并先获取验证码');
      return;
    }
    setServiceBusy(true);
    setServiceError('');
    setServiceMessage('');
    try {
      const result = await loginAdminWenku8({
        flowId: serviceFlow,
        username: serviceUsername.trim(),
        password: servicePassword,
        checkcode: serviceCheckcode.trim(),
        savePassword: serviceSavePassword,
      });
      setWenku8Service(result.service);
      setServiceFlow('');
      setServiceCaptcha('');
      setServiceCheckcode('');
      setServicePassword('');
      setServiceMessage(
        '文库8 服务账号已登录；首页、列表、排行榜和标签现在可用。',
      );
    } catch (reason) {
      setServiceError(
        reason instanceof Error ? reason.message : '服务账号登录失败',
      );
      setServiceFlow('');
      setServiceCaptcha('');
      setServiceCheckcode('');
    } finally {
      setServiceBusy(false);
    }
  };

  const handleServiceVerify = async () => {
    if (serviceBusy) return;
    setServiceBusy(true);
    setServiceError('');
    setServiceMessage('');
    try {
      const result = await verifyAdminWenku8();
      setWenku8Service(result.service);
      setServiceMessage('服务账号登录有效。');
    } catch (reason) {
      setServiceError(
        reason instanceof Error ? reason.message : '验证失败',
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const handleServiceClear = async () => {
    if (serviceBusy) return;
    if (!serviceClearConfirm) {
      setServiceClearConfirm(true);
      return;
    }
    setServiceBusy(true);
    setServiceError('');
    setServiceMessage('');
    try {
      const result = await clearAdminWenku8();
      setWenku8Service(result.service);
      setServiceClearConfirm(false);
      setServiceMessage(
        '服务账号已清除；首页、列表和排行榜会暂时不可用，书页和阅读不受影响。',
      );
    } catch (reason) {
      setServiceError(
        reason instanceof Error ? reason.message : '清除失败',
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const setChannel = (channel: OutboundChannel, next: OutboundMode) => {
    setChannels((current) => ({ ...current, [channel]: next }));
  };

  const updateImagebed = (patch: Partial<AdminImagebedSettings>) => {
    setImagebed((current) => ({ ...current, ...patch }));
  };

  const handleResetImagebed = async () => {
    if (resetBusy) return;
    if (!resetConfirm) {
      setResetConfirm(true);
      return;
    }
    setResetConfirm(false);
    setResetBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await resetAdminImagebed();
      setImagebed(result.imagebed);
      setMessage(
        '已恢复为环境变量默认值；环境变量没填的项会变成空，背景图和头像上传可能随之关闭。',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '恢复失败');
    } finally {
      setResetBusy(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const value = mode === 'proxy' ? proxyUrl.trim() : '';
    if (mode === 'proxy' && !value) {
      setError('请填写代理地址，例如 http://127.0.0.1:7897');
      setMessage('');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await updateAdminSettings({
        outboundProxyUrl: value,
        outboundChannels: channels,
        imagebed: {
          base: imagebed.base.trim(),
          listToken: imagebed.listToken.trim(),
          uploadToken: imagebed.uploadToken.trim(),
        },
      });
      setProxyUrl(result.outboundProxyUrl);
      setChannels(result.outboundChannels ?? channels);
      setImagebed(result.imagebed ?? imagebed);
      setMessage('站点设置已保存，立即生效。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  if (!loaded && loadError) {
    return (
      <ErrorState
        title="站点设置没加载出来"
        message={loadError}
        onRetry={() => void load()}
      />
    );
  }

  if (!loaded) {
    return (
      <div className={styles.page}>
        <Skeleton className={styles.skeletonBlock} />
      </div>
    );
  }

  const proxyCount = Object.values(channels).filter(
    (item) => item === 'proxy',
  ).length;

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <span className={styles.eyebrow}>SYSTEM SETTINGS</span>
          <h2>站点设置</h2>
          <p>
            出站网络和图床配置都在这里。保存后立即生效，不用重启；
            Docker 里会存进 /data 数据库，重启和更新镜像都不会丢。
          </p>
        </div>
        <Network size={20} className={styles.headIcon} />
      </header>

      <form className={styles.settingsForm} onSubmit={handleSubmit}>
        <section className={styles.card}>
          <div className={styles.channelHead}>
            <div>
              <h3>出站网络</h3>
              <p>
                控制服务端访问第三方站点时走直连还是代理。可以给每个频道单独选线路：
                被墙或很慢的频道走代理，国内直连更快的保持直连，不浪费代理流量。
              </p>
            </div>
          </div>

          <div className={styles.settingsMode}>
            <label>
              <input
                type="radio"
                name="mode"
                checked={mode === 'direct'}
                onChange={() => setMode('direct')}
                disabled={busy}
              />
              <span>直连（默认）</span>
            </label>
            <label>
              <input
                type="radio"
                name="mode"
                checked={mode === 'proxy'}
                onChange={() => setMode('proxy')}
                disabled={busy}
              />
              <span>启用代理</span>
            </label>
          </div>

          <label className={styles.settingsUrl}>
            <span>代理地址</span>
            <input
              value={proxyUrl}
              onChange={(event) => setProxyUrl(event.target.value)}
              placeholder="http://127.0.0.1:7897"
              disabled={busy || mode === 'direct'}
              autoComplete="off"
            />
          </label>

          <p className={styles.notice}>
            本地开发填 <code>http://127.0.0.1:7897</code>。Docker 里的
            127.0.0.1 是容器自己，要填宿主机地址或可用的代理服务；代理挂了走代理的频道会不可用。
          </p>

          <div className={styles.channelHead}>
            <div>
              <h3>各频道线路</h3>
              <p>
                当前 {proxyCount} 个频道走代理。{mode === 'direct' && '先在上面选「启用代理」并填写地址，下面的代理选择才会生效。'}
              </p>
            </div>
            <div className={styles.channelPresets}>
              <button
                type="button"
                onClick={() => setChannels(allChannels('direct'))}
                disabled={busy}
              >
                全部直连
              </button>
              <button
                type="button"
                onClick={() => setChannels(allChannels('proxy'))}
                disabled={busy}
              >
                全部走代理
              </button>
              <button
                type="button"
                onClick={() =>
                  setChannels({ ...allChannels('direct'), gallery: 'proxy' })
                }
                disabled={busy}
              >
                只代理美图
              </button>
            </div>
          </div>

          <div className={styles.channelList}>
            {CHANNEL_ROWS.map((row) => (
              <div className={styles.channelRow} key={row.key}>
                <div className={styles.channelInfo}>
                  <strong>{row.label}</strong>
                  <span>{row.detail}</span>
                </div>
                <div
                  className={styles.segmented}
                  role="group"
                  aria-label={`${row.label}线路`}
                >
                  <button
                    type="button"
                    className={
                      channels[row.key] === 'direct'
                        ? styles.segmentActive
                        : undefined
                    }
                    onClick={() => setChannel(row.key, 'direct')}
                    disabled={busy}
                  >
                    直连
                  </button>
                  <button
                    type="button"
                    className={
                      channels[row.key] === 'proxy'
                        ? styles.segmentActive
                        : undefined
                    }
                    onClick={() => setChannel(row.key, 'proxy')}
                    disabled={busy}
                  >
                    代理
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={styles.card}>
          <div className={styles.channelHead}>
            <div>
              <h3>
                <ImageIcon size={16} />
                图床
              </h3>
              <p>
                CloudFlare-ImgBed 的地址和 Token。地址和列表 Token 用来读取背景图，
                上传 Token 用来上传头像；修改后会清掉背景图缓存。
              </p>
            </div>
            <div className={styles.imagebedTools}>
              <button
                type="button"
                className={styles.tokenToggle}
                onClick={() => void handleResetImagebed()}
                disabled={busy || resetBusy}
              >
                <RotateCcw size={13} />
                {resetConfirm ? '再点一次确认恢复' : '恢复环境变量'}
              </button>
              <button
                type="button"
                className={styles.tokenToggle}
                onClick={() => setShowTokens((value) => !value)}
                disabled={busy}
              >
                {showTokens ? <EyeOff size={13} /> : <Eye size={13} />}
                {showTokens ? '隐藏 Token' : '显示 Token'}
              </button>
            </div>
          </div>

          <label className={styles.settingsUrl}>
            <span>图床地址</span>
            <input
              value={imagebed.base}
              onChange={(event) => updateImagebed({ base: event.target.value })}
              placeholder="https://img.example.com"
              disabled={busy}
              autoComplete="off"
            />
          </label>

          <label className={styles.settingsUrl}>
            <span>列表 Token（背景图）</span>
            <input
              type={showTokens ? 'text' : 'password'}
              value={imagebed.listToken}
              onChange={(event) =>
                updateImagebed({ listToken: event.target.value })
              }
              placeholder="不填就走图床公开浏览"
              disabled={busy}
              autoComplete="off"
            />
          </label>

          <label className={styles.settingsUrl}>
            <span>上传 Token（头像）</span>
            <input
              type={showTokens ? 'text' : 'password'}
              value={imagebed.uploadToken}
              onChange={(event) =>
                updateImagebed({ uploadToken: event.target.value })
              }
              placeholder="至少要有 upload 权限"
              disabled={busy}
              autoComplete="off"
            />
          </label>

          <p className={styles.notice}>
            留空并保存表示清空，不会自动回退到环境变量。环境变量{' '}
            <code>IMGBED_BASE</code> / <code>IMGBED_TOKEN</code> /{' '}
            <code>IMGBED_UPLOAD_TOKEN</code> 只在从没保存过后台设置时作为默认值；
            想重新使用环境变量，点上面的「恢复环境变量」。背景图目录和头像目录没有放进后台，
            仍然只读环境变量，改了要重启。
          </p>
        </section>

        {(error || message) && (
          <div className={styles.settingsFeedback}>
            {error && <p className={styles.error}>{error}</p>}
            {message && <p className={styles.notice}>{message}</p>}
          </div>
        )}

        <div className={styles.settingsActions}>
          <Button type="submit" variant="primary" disabled={busy}>
            <Save size={15} />
            {busy ? '保存中…' : '保存站点设置'}
          </Button>
        </div>
      </form>

      <div className={styles.settingsExtra}>
        <section className={styles.card}>
          <div className={styles.channelHead}>
            <div>
              <h3>
                <BookMarked size={16} />
                文库8 服务账号
              </h3>
              <p>
                轻小说文库的首页、列表、排行榜和标签必须登录才能抓；这里登录一个站点级服务账号，供全站公开内容使用。
                书页、目录和正文匿名可读，不依赖这个账号。
              </p>
            </div>
            <span className={styles.wenku8Status}>
              {!wenku8Service || !wenku8Service.configured
                ? '未配置'
                : wenku8Service.status === 'linked'
                  ? `已登录 ${wenku8Service.usernameMasked || ''}`
                  : '登录已失效'}
            </span>
          </div>

          <div className={styles.wenku8ServiceRow}>
            <label className={styles.settingsUrl}>
              <span>文库8 账号</span>
              <input
                value={serviceUsername}
                onChange={(event) => setServiceUsername(event.target.value)}
                placeholder="用户名或邮箱"
                disabled={serviceBusy}
                autoComplete="off"
              />
            </label>
            <label className={styles.settingsUrl}>
              <span>密码</span>
              <input
                type="password"
                value={servicePassword}
                onChange={(event) => setServicePassword(event.target.value)}
                placeholder="文库8 密码"
                disabled={serviceBusy}
                autoComplete="off"
              />
            </label>
          </div>

          <div className={styles.wenku8ServiceRow}>
            <label className={styles.settingsUrl}>
              <span>验证码</span>
              <input
                value={serviceCheckcode}
                onChange={(event) => setServiceCheckcode(event.target.value)}
                placeholder="图片里的 4 位数字"
                maxLength={8}
                disabled={serviceBusy}
                autoComplete="off"
              />
            </label>
            <div className={styles.wenku8CaptchaRow}>
              {serviceCaptcha ? (
                <img
                  src={serviceCaptcha}
                  alt="文库8 验证码"
                  className={styles.wenku8Captcha}
                  onClick={() => void refreshServiceCaptcha()}
                  title="点击换一张"
                />
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={serviceBusy}
                  onClick={() => void startServiceCaptcha()}
                >
                  获取验证码
                </Button>
              )}
              <button
                type="button"
                className={styles.tokenToggle}
                disabled={serviceBusy}
                onClick={() => void refreshServiceCaptcha()}
              >
                <RefreshCw size={13} />
                换一张
              </button>
            </div>
          </div>

          <label className={styles.wenku8Check}>
            <input
              type="checkbox"
              checked={serviceSavePassword}
              onChange={(event) =>
                setServiceSavePassword(event.target.checked)
              }
              disabled={serviceBusy}
            />
            加密保存服务账号密码（登录仍需验证码，不会自动重登）
          </label>

          <div className={styles.channelPresets}>
            <Button
              variant="primary"
              size="sm"
              disabled={
                serviceBusy ||
                !serviceFlow ||
                !serviceUsername.trim() ||
                !servicePassword ||
                !serviceCheckcode.trim()
              }
              onClick={() => void handleServiceLogin()}
            >
              {serviceBusy ? '登录中…' : '登录服务账号'}
            </Button>
            {wenku8Service?.configured && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={serviceBusy}
                  onClick={() => void handleServiceVerify()}
                >
                  验证登录
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 size={13} />}
                  disabled={serviceBusy}
                  onClick={() => void handleServiceClear()}
                >
                  {serviceClearConfirm ? '再点一次清除' : '清除服务账号'}
                </Button>
              </>
            )}
          </div>

          {serviceError && <p className={styles.error}>{serviceError}</p>}
          {serviceMessage && (
            <p className={styles.notice}>{serviceMessage}</p>
          )}
          <p className={styles.notice}>
            服务账号 Cookie 加密保存在数据库里；如果登录失效，首页、列表和排行榜会提示管理员重新登录，
            书页和阅读仍然可用。文库8 的登录验证码是图形验证码，每次登录都需要手动输入。
          </p>
        </section>
      </div>
    </div>
  );
}
