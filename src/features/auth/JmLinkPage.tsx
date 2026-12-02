import {
  Eye,
  EyeOff,
  Image as ImageIcon,
  Link2,
  Lock,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { Mascot } from '../../components/brand/Mascot';
import { PageContainer } from '../../components/layout/PageContainer';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { buttonClassName } from '../../components/ui/buttonStyles';
import { Tabs } from '../../components/ui/Tabs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  bindJmAccount,
  refreshJmRegistrationCaptcha,
  requestJmPasswordRecovery,
  resendJmConfirmationEmail,
  startJmRegistration,
  submitJmRegistration,
  unbindJmAccount,
  verifyJmEmailCode,
} from '../manga/api';
import auth from './LoginPage.module.css';
import styles from './JmLinkPage.module.css';

type Mode = 'login' | 'register' | 'verify' | 'recover';

const MODE_ITEMS = [
  { id: 'login', label: '登录绑定' },
  { id: 'register', label: '注册新账号' },
  { id: 'verify', label: '邮箱验证' },
  { id: 'recover', label: '找回密码' },
];

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function JmLinkPage() {
  useDocumentTitle('登录 JM 账号');
  const { user, status, manga, refresh } = useSiteAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const rawRedirect = searchParams.get('redirect');
  const redirect =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/account';

  const [mode, setMode] = useState<Mode>('login');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [saveLogin, setSaveLogin] = useState(true);
  const [busy, setBusy] = useState(false);
  const [unbinding, setUnbinding] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [verification, setVerification] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female'>('Male');
  const [age, setAge] = useState(false);
  const [terms, setTerms] = useState(false);
  const [captchaFlow, setCaptchaFlow] = useState('');
  const [captchaImage, setCaptchaImage] = useState('');
  const [emailWhitelist, setEmailWhitelist] = useState<string[]>([]);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerBusy, setRegisterBusy] = useState(false);

  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverBusy, setRecoverBusy] = useState(false);

  const [verifyUsername, setVerifyUsername] = useState('');
  const [verifyNumcode, setVerifyNumcode] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [resendPassword, setResendPassword] = useState('');
  const [resendBusy, setResendBusy] = useState(false);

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
      <Navigate to={`/login?redirect=${encodeURIComponent(here)}`} replace />
    );
  }

  if (!manga.enabled) {
    return (
      <PageContainer className={auth.page}>
        <div className={styles.wrap}>
          <section className={auth.panel}>
            <div className={styles.gate}>
              <ShieldCheck size={28} />
              <h1>先开启漫画频道</h1>
              <p>
                JM 账号用于漫画收藏、历史、签到和官方云端。请先到个人中心确认已满
                18 岁并开启漫画频道，再回来登录。
              </p>
              <Link
                to="/account"
                className={buttonClassName('primary', 'md')}
              >
                去个人中心开启
              </Link>
            </div>
          </section>
        </div>
      </PageContainer>
    );
  }

  const loadCaptcha = async (refresh = false) => {
    setRegisterLoading(true);
    setError('');
    setSuccess('');
    try {
      const result =
        refresh && captchaFlow
          ? await refreshJmRegistrationCaptcha(captchaFlow)
          : await startJmRegistration();
      setCaptchaFlow(result.flowId);
      setCaptchaImage(result.captchaDataUrl);
      setEmailWhitelist(result.emailWhitelist);
    } catch (reason) {
      if (refresh) {
        setCaptchaFlow('');
        setCaptchaImage('');
      }
      setError(errorText(reason));
    } finally {
      setRegisterLoading(false);
    }
  };

  const switchMode = (next: string) => {
    const nextMode = next as Mode;
    if (nextMode === mode) return;
    setMode(nextMode);
    setError('');
    setSuccess('');
    if (nextMode === 'register' && !captchaFlow && !registerLoading) {
      void loadCaptcha();
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!loginUsername.trim() || !loginPassword) {
      setError('请输入 JM 用户名和密码');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await bindJmAccount(loginUsername.trim(), loginPassword, saveLogin);
      await refresh();
      navigate(redirect, { replace: true });
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  };

  const handleUnbind = async () => {
    if (unbinding) return;
    setUnbinding(true);
    setError('');
    setSuccess('');
    try {
      await unbindJmAccount();
      await refresh();
      setSuccess('已解除 JM 绑定；本站收藏和历史不受影响。');
      setUnbinding(false);
    } catch (reason) {
      setError(errorText(reason));
      setUnbinding(false);
    }
  };

  const handleRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (registerBusy) return;
    if (!captchaFlow) {
      setError('验证码还没有加载，请点“换一张”重试');
      return;
    }
    if (!regUsername.trim() || !regPassword || !regPasswordConfirm) {
      setError('请填写用户名和密码');
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setError('两次输入的密码不一致');
      return;
    }
    if (!validEmail(regEmail)) {
      setError('请输入正确的邮箱');
      return;
    }
    if (!verification.trim()) {
      setError('请输入图片中的验证码');
      return;
    }
    if (!age || !terms) {
      setError('请勾选已满 18 岁并同意使用条款');
      return;
    }
    setRegisterBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await submitJmRegistration({
        flowId: captchaFlow,
        username: regUsername.trim(),
        password: regPassword,
        passwordConfirm: regPasswordConfirm,
        email: regEmail.trim(),
        inviteCode: inviteCode.trim(),
        verification: verification.trim(),
        gender,
        age,
        terms,
      });
      setSuccess(result.message);
      setLoginUsername(regUsername.trim());
      setVerifyUsername(regUsername.trim());
      setMode('verify');
      setRegPassword('');
      setRegPasswordConfirm('');
      setVerification('');
      setCaptchaFlow('');
      setCaptchaImage('');
      setEmailWhitelist([]);
    } catch (reason) {
      setCaptchaFlow('');
      setCaptchaImage('');
      setError(errorText(reason));
    } finally {
      setRegisterBusy(false);
    }
  };

  const handleRecover = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (recoverBusy) return;
    if (!validEmail(recoverEmail)) {
      setError('请输入正确的邮箱');
      return;
    }
    setRecoverBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await requestJmPasswordRecovery(recoverEmail.trim());
      setSuccess(result.message);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setRecoverBusy(false);
    }
  };

  const handleVerifyEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (verifyBusy) return;
    if (!verifyUsername.trim()) {
      setError('请输入 JM 用户名');
      return;
    }
    if (!verifyNumcode.trim()) {
      setError('请输入邮件里的验证码');
      return;
    }
    setVerifyBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await verifyJmEmailCode(
        verifyUsername.trim(),
        verifyNumcode.trim(),
      );
      setSuccess(result.message);
      setLoginUsername(verifyUsername.trim());
      setVerifyNumcode('');
      setMode('login');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleResendConfirmation = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (resendBusy) return;
    if (!verifyUsername.trim() || !resendPassword) {
      setError('请输入 JM 用户名和密码');
      return;
    }
    setResendBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await resendJmConfirmationEmail(
        verifyUsername.trim(),
        resendPassword,
      );
      setSuccess(result.message);
      setResendPassword('');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setResendBusy(false);
    }
  };

  const linked = manga.jm.status === 'linked';
  const needsRelogin = manga.jm.status === 'needs_relogin';

  return (
    <PageContainer className={auth.page}>
      <div className={styles.wrap}>
        <section className={auth.panel}>
          <header className={auth.masthead}>
            <div>
              <span className={auth.kicker}>JM ACCOUNT / 18+</span>
              <h1 className={auth.heading}>
                {linked ? '已绑定 JM 账号' : '登录 JM 账号'}
              </h1>
              <p className={auth.lede}>
                JM 账号用于漫画收藏、历史、签到和官方云端；账号密码默认用
                AES-256-GCM 加密保存，可取消，管理员可在后台查看。
              </p>
            </div>
            <div className={auth.mascotWrap} aria-hidden="true">
              <Mascot size={94} />
              <span className={auth.ticketIcon}>
                <ImageIcon size={17} />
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

          {linked && (
            <div className={styles.linked}>
              <Avatar
                src={manga.jm.avatar}
                name={manga.jm.username || 'JM'}
                size={56}
              />
              <div>
                <strong>
                  JM：{manga.jm.username || manga.jm.upstreamUserId}
                </strong>
                <p>
                  {manga.jm.credentialsSaved
                    ? '账号密码已加密保存，管理员可在后台查看。'
                    : '还没有保存账号密码；可以在下方重新登录并勾选保存。'}
                </p>
              </div>
              <Button
                variant="secondary"
                disabled={unbinding}
                onClick={() => void handleUnbind()}
              >
                {unbinding ? '解除中…' : '解除绑定'}
              </Button>
            </div>
          )}

          {needsRelogin && (
            <div className={styles.warning}>
              JM 会话已失效，请重新登录；如果忘记密码，可以到“找回密码”里
              使用官方网页流程。
            </div>
          )}

          <Tabs
            items={MODE_ITEMS}
            activeId={mode}
            onChange={switchMode}
            groupId="jm-link"
            className={styles.modeTabs}
          />

          {mode === 'login' && (
            <form className={auth.form} onSubmit={handleLogin}>
              <label className={auth.field}>
                <span className={auth.label}>JM 用户名</span>
                <span className={auth.inputWrap}>
                  <UserRound size={17} className={auth.inputIcon} />
                  <input
                    value={loginUsername}
                    onChange={(event) => {
                      setLoginUsername(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="JM 用户名"
                    autoComplete="username"
                    disabled={busy}
                  />
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>JM 密码</span>
                <span className={auth.inputWrap}>
                  <Lock size={17} className={auth.inputIcon} />
                  <input
                    type={passwordVisible ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(event) => {
                      setLoginPassword(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="登录密码"
                    autoComplete="current-password"
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className={auth.eye}
                    onClick={() => setPasswordVisible((value) => !value)}
                    aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
                  >
                    {passwordVisible ? (
                      <EyeOff size={16} />
                    ) : (
                      <Eye size={16} />
                    )}
                  </button>
                </span>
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
                {busy ? '正在登录…' : linked ? '重新登录并保存' : '登录并绑定'}
              </Button>
              <p className={auth.accountHint}>
                <ShieldCheck size={13} /> 密码使用 AES-256-GCM 加密后存放；
                取消保存时只保留加密会话。
              </p>
            </form>
          )}

          {mode === 'register' && (
            <form className={auth.form} onSubmit={handleRegister}>
              <div className={styles.captchaBox}>
                {registerLoading ? (
                  <span className={styles.captchaLoading}>正在获取验证码…</span>
                ) : captchaImage ? (
                  <img
                    src={captchaImage}
                    alt="JM 注册验证码"
                    className={styles.captchaImage}
                  />
                ) : (
                  <span className={styles.captchaLoading}>
                    验证码没有加载出来
                  </span>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={registerLoading}
                  onClick={() => void loadCaptcha(Boolean(captchaFlow))}
                >
                  换一张
                </Button>
              </div>
              {emailWhitelist.length > 0 && (
                <p className={styles.hint}>
                  官方目前只允许：{emailWhitelist.map((item) => `@${item}`).join('、')}
                </p>
              )}

              <label className={auth.field}>
                <span className={auth.label}>JM 用户名</span>
                <span className={auth.inputWrap}>
                  <UserRound size={17} className={auth.inputIcon} />
                  <input
                    value={regUsername}
                    onChange={(event) => {
                      setRegUsername(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="JM 用户名"
                    autoComplete="username"
                    disabled={registerBusy}
                  />
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>密码</span>
                <span className={auth.inputWrap}>
                  <Lock size={17} className={auth.inputIcon} />
                  <input
                    type={passwordVisible ? 'text' : 'password'}
                    value={regPassword}
                    onChange={(event) => {
                      setRegPassword(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="设置 JM 密码"
                    autoComplete="new-password"
                    disabled={registerBusy}
                  />
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>确认密码</span>
                <span className={auth.inputWrap}>
                  <Lock size={17} className={auth.inputIcon} />
                  <input
                    type={passwordVisible ? 'text' : 'password'}
                    value={regPasswordConfirm}
                    onChange={(event) => {
                      setRegPasswordConfirm(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="再输入一次密码"
                    autoComplete="new-password"
                    disabled={registerBusy}
                  />
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>邮箱</span>
                <span className={auth.inputWrap}>
                  <Mail size={17} className={auth.inputIcon} />
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(event) => {
                      setRegEmail(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="用于接收官方确认邮件"
                    autoComplete="email"
                    disabled={registerBusy}
                  />
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>邀请码（可选）</span>
                <span className={auth.inputWrap}>
                  <input
                    value={inviteCode}
                    onChange={(event) => setInviteCode(event.target.value)}
                    placeholder="JM 邀请码，没有就留空"
                    disabled={registerBusy}
                  />
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>图片验证码</span>
                <span className={auth.inputWrap}>
                  <input
                    value={verification}
                    onChange={(event) => {
                      setVerification(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="请输入图片中的数字"
                    autoComplete="one-time-code"
                    disabled={registerBusy}
                  />
                </span>
              </label>

              <label className={auth.field}>
                <span className={auth.label}>性别</span>
                <select
                  className={styles.select}
                  value={gender}
                  onChange={(event) =>
                    setGender(event.target.value as 'Male' | 'Female')
                  }
                  disabled={registerBusy}
                >
                  <option value="Male">男</option>
                  <option value="Female">女</option>
                </select>
              </label>

              <label className={styles.checkLine}>
                <input
                  type="checkbox"
                  checked={age}
                  onChange={(event) => setAge(event.target.checked)}
                  disabled={registerBusy}
                />
                <span>我保证我已满 18 岁。</span>
              </label>
              <label className={styles.checkLine}>
                <input
                  type="checkbox"
                  checked={terms}
                  onChange={(event) => setTerms(event.target.checked)}
                  disabled={registerBusy}
                />
                <span>我同意 JM 官方使用条款和隐私政策。</span>
              </label>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className={auth.submit}
                disabled={registerBusy || registerLoading}
              >
                {registerBusy ? '正在注册…' : '注册 JM 账号'}
              </Button>
              <p className={auth.accountHint}>
                <ShieldCheck size={13} /> 注册走 JM 官方网页表单；注册后 JM 会发
                确认邮件，把邮件里的验证码填到「邮箱验证」里激活，然后回来登录。
              </p>
            </form>
          )}

          {mode === 'verify' && (
            <div className={styles.verifyBlock}>
              <p className={styles.recoverIntro}>
                注册后 JM 会发一封带验证码的确认邮件。把邮件里的验证码填到下面激活账号，
                激活后才能登录；没收到邮件可以在下方重发。
              </p>
              <form onSubmit={handleVerifyEmail}>
                <label className={auth.field}>
                  <span className={auth.label}>JM 用户名</span>
                  <span className={auth.inputWrap}>
                    <UserRound size={17} className={auth.inputIcon} />
                    <input
                      value={verifyUsername}
                      onChange={(event) => {
                        setVerifyUsername(event.target.value);
                        if (error) setError('');
                      }}
                      placeholder="注册时填写的用户名"
                      autoComplete="username"
                      disabled={verifyBusy}
                    />
                  </span>
                </label>
                <label className={auth.field}>
                  <span className={auth.label}>邮件验证码</span>
                  <span className={auth.inputWrap}>
                    <Mail size={17} className={auth.inputIcon} />
                    <input
                      value={verifyNumcode}
                      onChange={(event) => {
                        setVerifyNumcode(event.target.value);
                        if (error) setError('');
                      }}
                      placeholder="邮件里收到的验证码"
                      autoComplete="one-time-code"
                      disabled={verifyBusy}
                    />
                  </span>
                </label>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className={auth.submit}
                  disabled={verifyBusy}
                >
                  {verifyBusy ? '正在验证…' : '激活账号'}
                </Button>
              </form>

              <div className={styles.verifyDivider}>
                <p className={styles.hint}>
                  没收到确认邮件？用注册时的用户名和密码重发一次（记得看垃圾箱）。
                </p>
                <form onSubmit={handleResendConfirmation}>
                  <label className={auth.field}>
                    <span className={auth.label}>JM 密码</span>
                    <span className={auth.inputWrap}>
                      <Lock size={17} className={auth.inputIcon} />
                      <input
                        type="password"
                        value={resendPassword}
                        onChange={(event) => {
                          setResendPassword(event.target.value);
                          if (error) setError('');
                        }}
                        placeholder="注册时设置的密码"
                        autoComplete="current-password"
                        disabled={resendBusy}
                      />
                    </span>
                  </label>
                  <Button
                    type="submit"
                    variant="secondary"
                    size="lg"
                    className={auth.submit}
                    disabled={resendBusy}
                  >
                    {resendBusy ? '正在重发…' : '重发确认邮件'}
                  </Button>
                </form>
              </div>
            </div>
          )}

          {mode === 'recover' && (
            <form className={auth.form} onSubmit={handleRecover}>
              <p className={styles.recoverIntro}>
                JM 官方 App/API 没有找回密码接口；这里代理 JM 官网的找回表单。
                如果邮箱已注册，官方会发送找回邮件。
              </p>
              <label className={auth.field}>
                <span className={auth.label}>注册邮箱</span>
                <span className={auth.inputWrap}>
                  <Mail size={17} className={auth.inputIcon} />
                  <input
                    type="email"
                    value={recoverEmail}
                    onChange={(event) => {
                      setRecoverEmail(event.target.value);
                      if (error) setError('');
                    }}
                    placeholder="JM 注册邮箱"
                    autoComplete="email"
                    disabled={recoverBusy}
                  />
                </span>
              </label>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className={auth.submit}
                disabled={recoverBusy}
              >
                {recoverBusy ? '正在提交…' : '发送找回邮件'}
              </Button>
              <p className={auth.accountHint}>
                <Link2 size={13} /> 官方页面只返回统一提示，无法确认邮箱是否存在。
              </p>
            </form>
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
