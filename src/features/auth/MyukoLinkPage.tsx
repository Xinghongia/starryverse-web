import {
  Eye,
  EyeOff,
  Link2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { useAuth } from '../../app/providers/auth-context';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Mascot } from '../../components/brand/Mascot';
import { PageContainer } from '../../components/layout/PageContainer';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { Tabs } from '../../components/ui/Tabs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { siteFetch } from '../../lib/site/api';
import type {
  EmailWhitelistItem,
  PasswordPolicy,
} from '../../lib/myuko/api/api';
import type { Session } from '../../lib/myuko';
import auth from './LoginPage.module.css';
import styles from './MyukoLinkPage.module.css';

const DEFAULT_POLICY: PasswordPolicy = {
  minLength: 6,
  maxLength: 32,
  requireLetter: false,
  requireNumber: false,
  requireSpecial: false,
};

type Mode = 'login' | 'register' | 'recover';

const MODE_ITEMS = [
  { id: 'login', label: '登录绑定' },
  { id: 'register', label: '注册新账号' },
  { id: 'recover', label: '找回密码' },
];

async function linkSession(session: Session): Promise<void> {
  const { myukoClient } = await import('../../lib/myuko/browser');
  const deviceId = (await myukoClient.store.read('device_id')) ?? '';
  const negotiatedDeviceId =
    (await myukoClient.store.read('negotiated_device_id')) ?? '';
  await siteFetch<{ myuko: unknown }>('/myuko/link', {
    method: 'PUT',
    body: {
      session,
      device: { deviceId, negotiatedDeviceId },
    },
  });
}

async function saveCredentials(
  account: string,
  password: string,
  save: boolean,
): Promise<void> {
  await siteFetch('/myuko/credentials', {
    method: 'PUT',
    body: { account, password, save },
  });
}

function emailProblem(
  value: string,
  whitelist: EmailWhitelistItem[],
): string {
  const email = value.trim();
  if (!email) return '请输入邮箱';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return '请输入正确的邮箱地址';
  if (whitelist.length > 0) {
    const domain = email.split('@')[1]?.toLowerCase() ?? '';
    const allowed = whitelist.map((item) =>
      item.suffix.replace(/^@/, '').toLowerCase(),
    );
    if (!allowed.includes(domain)) {
      return `当前仅支持 ${allowed.map((suffix) => `@${suffix}`).join('、')} 邮箱`;
    }
  }
  return '';
}

function passwordProblem(value: string, policy: PasswordPolicy): string {
  if (value.length < policy.minLength) return `密码至少 ${policy.minLength} 位`;
  if (value.length > policy.maxLength) return `密码最多 ${policy.maxLength} 位`;
  if (policy.requireLetter && !/[A-Za-z]/.test(value)) return '密码需要包含字母';
  if (policy.requireNumber && !/\d/.test(value)) return '密码需要包含数字';
  if (policy.requireSpecial && !/[^A-Za-z0-9]/.test(value)) {
    return '密码需要包含符号';
  }
  return '';
}

export function MyukoLinkPage() {
  useDocumentTitle('绑定动漫共和国');
  const { user, status, myuko, refresh } = useSiteAuth();
  const { session, loggedIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const rawRedirect = searchParams.get('redirect');
  const redirect =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/account';

  const [mode, setMode] = useState<Mode>('login');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [saveLogin, setSaveLogin] = useState(true);
  const [busy, setBusy] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [email, setEmail] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [saveRegister, setSaveRegister] = useState(true);
  const [whitelist, setWhitelist] = useState<EmailWhitelistItem[]>([]);
  const [policy, setPolicy] = useState<PasswordPolicy>(DEFAULT_POLICY);
  const [rulesLoaded, setRulesLoaded] = useState(false);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => {
      setCountdown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  if (status === 'loading') {
    return (
      <PageContainer className={auth.page}>
        <div className={styles.loading}>正在读取账号…</div>
      </PageContainer>
    );
  }

  if (!user) {
    const here = `${location.pathname}${location.search}`;
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(here)}`}
        replace
      />
    );
  }

  const finish = async () => {
    await refresh();
    navigate(redirect, { replace: true });
  };

  const loadRules = async () => {
    if (rulesLoading) return;
    setRulesLoading(true);
    try {
      const { myukoApi } = await import('../../lib/myuko/browser');
      const [nextWhitelist, nextPolicy] = await Promise.all([
        myukoApi.emailWhitelist().catch(() => []),
        myukoApi.passwordPolicy().catch(() => DEFAULT_POLICY),
      ]);
      setWhitelist(nextWhitelist);
      setPolicy(nextPolicy);
      setRulesLoaded(true);
    } finally {
      setRulesLoading(false);
    }
  };

  const switchMode = (next: string) => {
    const nextMode = next as Mode;
    if (nextMode === mode) return;
    setMode(nextMode);
    setError('');
    setSuccess('');
    if (nextMode === 'register' && !rulesLoaded) void loadRules();
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!account.trim() || !password) {
      setError('请输入动漫共和国账号和密码');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const { myukoApi } = await import('../../lib/myuko/browser');
      const next = await myukoApi.login(account.trim(), password);
      await linkSession(next);
      try {
        await saveCredentials(account.trim(), password, saveLogin);
      } catch (reason) {
        await refresh();
        setError(
          `已绑定，但保存密码失败：${
            reason instanceof Error ? reason.message : '请稍后重试'
          }`,
        );
        setBusy(false);
        return;
      }
      await finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : '绑定失败，请稍后再试');
      setBusy(false);
    }
  };

  const handleSendCode = async () => {
    if (sendingCode || countdown > 0) return;
    const problem = emailProblem(email, whitelist);
    if (problem) {
      setError(problem);
      return;
    }
    setSendingCode(true);
    setError('');
    try {
      const { myukoApi } = await import('../../lib/myuko/browser');
      const result = await myukoApi.sendRegisterVerifyCode(email.trim());
      setCountdown(result.retryAfter);
      setSuccess(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败');
    } finally {
      setSendingCode(false);
    }
  };

  const handleRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const problem =
      emailProblem(email, whitelist) ||
      (!verifyCode.trim() ? '请输入邮箱验证码' : '') ||
      passwordProblem(regPassword, policy) ||
      (regPassword !== regPasswordConfirm ? '两次输入的密码不一致' : '') ||
      (!agreed ? '请先阅读并勾选用户协议' : '');
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const { myukoApi } = await import('../../lib/myuko/browser');
      const outcome = await myukoApi.register({
        email: email.trim(),
        verifyCode: verifyCode.trim(),
        password: regPassword,
        passwordConfirm: regPasswordConfirm,
        inviteCode: inviteCode.trim(),
      });
      await linkSession(outcome.session);
      try {
        await saveCredentials(email.trim(), regPassword, saveRegister);
      } catch (reason) {
        await refresh();
        setMode('login');
        setError(
          `注册并绑定成功，但保存密码失败：${
            reason instanceof Error ? reason.message : '请稍后重试'
          }`,
        );
        setBusy(false);
        return;
      }
      await refresh();
      setMode('login');
      setRegPassword('');
      setRegPasswordConfirm('');
      setVerifyCode('');
      setSuccess(
        outcome.warning
          ? `注册成功并已绑定：${outcome.warning}`
          : '注册成功并已绑定；请去邮箱完成官方要求的确认。',
      );
      setBusy(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '注册失败，请稍后再试');
      setBusy(false);
    }
  };

  const handleUseCurrent = async () => {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await linkSession(session);
      await finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : '绑定失败，请稍后再试');
      setBusy(false);
    }
  };

  const handleUnlink = async () => {
    if (unlinking) return;
    setUnlinking(true);
    setError('');
    setSuccess('');
    try {
      await siteFetch<{ myuko: unknown }>('/myuko/link', { method: 'DELETE' });
      const { myukoClient } = await import('../../lib/myuko/browser');
      await myukoClient.logout();
      await refresh();
      setUnlinking(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '解除绑定失败');
      setUnlinking(false);
    }
  };

  const passwordField = (
    value: string,
    onChange: (value: string) => void,
    placeholder: string,
    autoComplete: string,
  ) => (
    <span className={auth.inputWrap}>
      <Lock size={17} className={auth.inputIcon} />
      <input
        type={passwordVisible ? 'text' : 'password'}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          if (error) setError('');
        }}
        placeholder={placeholder}
        autoComplete={autoComplete}
        disabled={busy}
      />
      <button
        type="button"
        className={auth.eye}
        onClick={() => setPasswordVisible((current) => !current)}
        aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
      >
        {passwordVisible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
  );

  return (
    <PageContainer className={auth.page}>
      <div className={styles.wrap}>
        <section className={auth.panel}>
          <header className={auth.masthead}>
            <div>
              <span className={auth.kicker}>MYUKO LINK / 动漫共和国</span>
              <h1 className={auth.heading}>
                {myuko.status === 'linked' ? '已绑定动漫共和国' : '绑定动漫共和国'}
              </h1>
              <p className={auth.lede}>
                评论、弹幕、动漫收藏仍由动漫共和国提供；账号密码默认用
                AES-256-GCM 加密保存，可取消，管理员可在后台查看。
              </p>
            </div>
            <div className={auth.mascotWrap} aria-hidden="true">
              <Mascot size={94} />
              <span className={auth.ticketIcon}>
                <Link2 size={17} />
              </span>
            </div>
          </header>

          {success && (
            <p className={styles.success} role="status">
              {success}
            </p>
          )}
          {error && (
            <p className={auth.error} role="alert">
              {error}
            </p>
          )}

          {myuko.status === 'linked' && (
            <div className={styles.linked}>
              <Avatar
                src={myuko.avatar}
                name={myuko.nickname || '动漫共和国'}
                size={56}
              />
              <div>
                <strong>{myuko.nickname || '已绑定'}</strong>
                <p>
                  {myuko.credentialsSaved
                    ? '账号密码已加密保存，管理员可在后台查看。'
                    : '还没有保存账号密码；可以在下方重新登录并勾选保存。'}
                </p>
              </div>
              <Button
                variant="secondary"
                disabled={unlinking}
                onClick={() => void handleUnlink()}
              >
                {unlinking ? '解除中…' : '解除绑定'}
              </Button>
            </div>
          )}

          {myuko.status !== 'linked' && loggedIn && session && (
            <div className={styles.current}>
              <Avatar
                src={session.avatar}
                name={session.nickname || '动漫共和国'}
                size={42}
              />
              <div>
                <strong>
                  当前浏览器已登录：{session.nickname || '动漫共和国账号'}
                </strong>
                <p>直接绑定只保存会话，不保存密码。</p>
              </div>
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void handleUseCurrent()}
              >
                直接绑定
              </Button>
            </div>
          )}

          <Tabs
            items={MODE_ITEMS}
            activeId={mode}
            onChange={switchMode}
            groupId="myuko-link"
            className={styles.modeTabs}
          />

          {mode === 'login' && (
            <form className={auth.form} onSubmit={handleLogin}>
              <label className={auth.field}>
                <span className={auth.label}>动漫共和国账号</span>
                <span className={auth.inputWrap}>
                  <User size={17} className={auth.inputIcon} />
                  <input
                    value={account}
                    onChange={(event) => {
                      setAccount(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="手机号或邮箱"
                    autoComplete="username"
                    disabled={busy}
                  />
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>密码</span>
                {passwordField(
                  password,
                  setPassword,
                  '登录密码',
                  'current-password',
                )}
              </label>

              <label className={styles.checkLine}>
                <input
                  type="checkbox"
                  checked={saveLogin}
                  onChange={(event) => setSaveLogin(event.target.checked)}
                  disabled={busy}
                />
                <span>
                  加密保存账号密码（管理员可在后台查看）；取消会删除已保存的密码。
                </span>
              </label>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className={auth.submit}
                disabled={busy}
              >
                {busy ? '正在绑定…' : '登录并绑定'}
              </Button>
              <p className={auth.accountHint}>
                <ShieldCheck size={13} /> 密码使用 AES-256-GCM 加密后存放；
                取消保存时只保留加密会话。
              </p>
            </form>
          )}

          {mode === 'register' && (
            <form className={auth.form} onSubmit={handleRegister}>
              <label className={auth.field}>
                <span className={auth.label}>邮箱</span>
                <span className={auth.inputWrap}>
                  <Mail size={17} className={auth.inputIcon} />
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="用于接收官方验证码"
                    autoComplete="email"
                    disabled={busy}
                  />
                </span>
              </label>
              {whitelist.length > 0 && (
                <p className={styles.hint}>
                  官方目前只允许：
                  {whitelist
                    .map((item) => `@${item.suffix.replace(/^@/, '')}`)
                    .join('、')}
                </p>
              )}

              <label className={auth.field}>
                <span className={auth.label}>邮箱验证码</span>
                <span className={styles.codeRow}>
                  <span className={auth.inputWrap}>
                    <input
                      value={verifyCode}
                      onChange={(event) => {
                        setVerifyCode(event.target.value);
                        if (error) setError('');
                      }}
                      placeholder="官方邮件里的验证码"
                      autoComplete="one-time-code"
                      disabled={busy}
                    />
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || sendingCode || countdown > 0}
                    onClick={() => void handleSendCode()}
                  >
                    {sendingCode
                      ? '发送中…'
                      : countdown > 0
                        ? `${countdown} 秒`
                        : '发送验证码'}
                  </Button>
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>密码</span>
                {passwordField(
                  regPassword,
                  setRegPassword,
                  '设置登录密码',
                  'new-password',
                )}
              </label>

              <label className={auth.field}>
                <span className={auth.label}>确认密码</span>
                {passwordField(
                  regPasswordConfirm,
                  setRegPasswordConfirm,
                  '再输入一次密码',
                  'new-password',
                )}
              </label>

              <label className={auth.field}>
                <span className={auth.label}>邀请码（可选）</span>
                <span className={auth.inputWrap}>
                  <input
                    value={inviteCode}
                    onChange={(event) => setInviteCode(event.target.value)}
                    placeholder="官方邀请码，没有就留空"
                    disabled={busy}
                  />
                </span>
              </label>

              <div className={styles.rules}>
                <strong>密码要求</strong>
                <span>
                  {rulesLoading
                    ? '正在读取官方规则…'
                    : `${policy.minLength}–${policy.maxLength} 位${
                        policy.requireLetter ? '，含字母' : ''
                      }${policy.requireNumber ? '，含数字' : ''}${
                        policy.requireSpecial ? '，含符号' : ''
                      }`}
                </span>
              </div>

              <label className={styles.checkLine}>
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) => setAgreed(event.target.checked)}
                  disabled={busy}
                />
                <span>我已阅读并同意动漫共和国的用户协议和隐私政策。</span>
              </label>

              <label className={styles.checkLine}>
                <input
                  type="checkbox"
                  checked={saveRegister}
                  onChange={(event) => setSaveRegister(event.target.checked)}
                  disabled={busy}
                />
                <span>
                  注册成功后加密保存账号密码（管理员可在后台查看）；取消会删除已保存的密码。
                </span>
              </label>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className={auth.submit}
                disabled={busy}
              >
                {busy ? '正在注册…' : '注册并绑定'}
              </Button>
              <p className={auth.accountHint}>
                <ShieldCheck size={13} /> 注册使用动漫共和国官方邮箱接口；
                注册后如果官方要求确认邮箱，请先去邮箱完成确认。
              </p>
            </form>
          )}

          {mode === 'recover' && (
            <div className={styles.recover}>
              <h2>找回密码</h2>
              <p>
                动漫共和国官方 API 目前没有提供找回密码接口，只有登录后的修改密码。
                请到官方 App 或官方客服找回，然后回到这里用新密码登录。
              </p>
              <p>
                如果你已经登录过并勾选保存密码，管理员可以在后台用户详情里查看
                已加密保存的账号密码。
              </p>
            </div>
          )}

          <p className={styles.back}>
            <Link to="/account" className={buttonClassName('ghost', 'sm')}>
              返回个人中心
            </Link>
          </p>
        </section>
      </div>
    </PageContainer>
  );
}
