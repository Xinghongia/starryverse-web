import {
  Eye,
  EyeOff,
  Link2,
  Lock,
  Mail,
  RefreshCw,
  UserRound,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  Navigate,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { useSiteAuth } from '../../app/providers/site-auth-context';
import { PageContainer } from '../../components/layout/PageContainer';
import { Button } from '../../components/ui/Button';
import { Tabs } from '../../components/ui/Tabs';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import {
  loginLightNovel,
  recoverLightNovel,
  refreshLightNovelCaptcha,
  registerLightNovel,
  startLightNovelCaptcha,
} from './api';
import auth from '../auth/LoginPage.module.css';
import styles from '../auth/JmLinkPage.module.css';

type Mode = 'login' | 'register' | 'recover';

const MODE_ITEMS = [
  { id: 'login', label: '登录绑定' },
  { id: 'register', label: '注册新账号' },
  { id: 'recover', label: '找回密码' },
];

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : '操作失败，请稍后再试';
}

export function LightNovelLinkPage() {
  useDocumentTitle('绑定文库8账号');
  const { user, status, refresh } = useSiteAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect');
  const redirect =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/account';

  const [mode, setMode] = useState<Mode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [captchaFlow, setCaptchaFlow] = useState('');
  const [captchaImage, setCaptchaImage] = useState('');
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [captchaKey, setCaptchaKey] = useState(0);

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [checkcode, setCheckcode] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [savePassword, setSavePassword] = useState(true);

  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [regEmail, setRegEmail] = useState('');

  const [recoverUsername, setRecoverUsername] = useState('');
  const [recoverEmail, setRecoverEmail] = useState('');

  useEffect(() => {
    if (mode === 'recover') return;
    let cancelled = false;
    // oxlint-disable-next-line react/set-state-in-effect
    setCaptchaLoading(true);
    setCaptchaFlow('');
    setCaptchaImage('');
    setCheckcode('');
    startLightNovelCaptcha(mode)
      .then((flow) => {
        if (cancelled) return;
        setCaptchaFlow(flow.flowId);
        setCaptchaImage(flow.captchaDataUrl);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(errorText(reason));
      })
      .finally(() => {
        if (!cancelled) setCaptchaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, captchaKey]);

  if (status === 'loading') {
    return (
      <PageContainer className={auth.page}>
        <div className={styles.loading}>正在读取账号状态…</div>
      </PageContainer>
    );
  }

  if (!user) {
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent('/account/link-wenku8')}`}
        replace
      />
    );
  }

  const refreshCaptcha = async () => {
    if (mode === 'recover' || captchaLoading) return;
    setError('');
    if (!captchaFlow) {
      setCaptchaKey((value) => value + 1);
      return;
    }
    setCaptchaLoading(true);
    try {
      const flow = await refreshLightNovelCaptcha(mode, captchaFlow);
      setCaptchaFlow(flow.flowId);
      setCaptchaImage(flow.captchaDataUrl);
      setCheckcode('');
    } catch (reason) {
      setError(errorText(reason));
      setCaptchaKey((value) => value + 1);
    } finally {
      setCaptchaLoading(false);
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!loginUsername.trim() || !loginPassword || !checkcode.trim()) {
      setError('请填写文库8 账号、密码和验证码');
      return;
    }
    if (!captchaFlow) {
      setError('验证码还没加载好，请换一张');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await loginLightNovel({
        flowId: captchaFlow,
        username: loginUsername.trim(),
        password: loginPassword,
        checkcode: checkcode.trim(),
        savePassword,
      });
      await refresh();
      navigate(redirect, { replace: true });
    } catch (reason) {
      setError(errorText(reason));
      setCaptchaKey((value) => value + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (
      !regUsername.trim() ||
      !regPassword ||
      !regPasswordConfirm ||
      !regEmail.trim() ||
      !checkcode.trim()
    ) {
      setError('请把注册信息填写完整');
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setError('两次密码不一致');
      return;
    }
    if (!captchaFlow) {
      setError('验证码还没加载好，请换一张');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await registerLightNovel({
        flowId: captchaFlow,
        username: regUsername.trim(),
        password: regPassword,
        repassword: regPasswordConfirm,
        email: regEmail.trim(),
        checkcode: checkcode.trim(),
      });
      setSuccess(result.message);
      setLoginUsername(regUsername.trim());
      setRegPassword('');
      setRegPasswordConfirm('');
      setRegEmail('');
      setMode('login');
    } catch (reason) {
      setError(errorText(reason));
      setCaptchaKey((value) => value + 1);
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!recoverUsername.trim() || !recoverEmail.trim()) {
      setError('请输入用户名和邮箱');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await recoverLightNovel({
        username: recoverUsername.trim(),
        email: recoverEmail.trim(),
      });
      setSuccess(result.message);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const captchaBox =
    mode !== 'recover' ? (
      <div className={styles.captchaBox}>
        {captchaImage ? (
          <img
            src={captchaImage}
            alt="文库8 验证码"
            className={styles.captchaImage}
            onClick={() => void refreshCaptcha()}
            title="点击换一张"
          />
        ) : (
          <span className={styles.captchaLoading}>
            {captchaLoading ? '验证码加载中…' : '验证码未加载'}
          </span>
        )}
        <Button
          variant="ghost"
          size="sm"
          icon={<RefreshCw size={13} />}
          disabled={captchaLoading}
          onClick={() => void refreshCaptcha()}
        >
          换一张
        </Button>
      </div>
    ) : null;

  return (
    <PageContainer className={auth.page}>
      <div className={styles.wrap}>
        <section className={auth.panel}>
          <header className={auth.masthead}>
            <div>
              <span className={auth.kicker}>LIGHT NOVEL / 文库8</span>
              <h1 className={auth.heading}>绑定文库8账号</h1>
              <p className={auth.lede}>
                绑定后可读取官方书架、同步书签；不绑定也能看轻小说，本站书架和阅读进度照常保存。
              </p>
            </div>
          </header>

          <Tabs
            items={MODE_ITEMS}
            activeId={mode}
            onChange={(next) => {
              setMode(next as Mode);
              setError('');
              setSuccess('');
            }}
            groupId="wenku8-link-mode"
          />

          {success && <p className={styles.success}>{success}</p>}
          {error && (
            <p className={auth.error} role="alert">
              {error}
            </p>
          )}

          {mode === 'login' && (
            <form className={auth.form} onSubmit={handleLogin}>
              <label className={auth.field}>
                <span className={auth.label}>文库8 用户名或邮箱</span>
                <span className={auth.inputWrap}>
                  <UserRound size={17} className={auth.inputIcon} />
                  <input
                    value={loginUsername}
                    onChange={(event) => setLoginUsername(event.target.value)}
                    placeholder="文库8 用户名或邮箱"
                    autoComplete="username"
                    disabled={busy}
                  />
                </span>
              </label>
              <label className={auth.field}>
                <span className={auth.label}>密码</span>
                <span className={auth.inputWrap}>
                  <Lock size={17} className={auth.inputIcon} />
                  <input
                    type={passwordVisible ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(event) => setLoginPassword(event.target.value)}
                    placeholder="文库8 密码"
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
              <label className={auth.field}>
                <span className={auth.label}>验证码</span>
                <span className={auth.inputWrap}>
                  <Link2 size={17} className={auth.inputIcon} />
                  <input
                    value={checkcode}
                    onChange={(event) => setCheckcode(event.target.value)}
                    placeholder="输入图片里的 4 位数字"
                    maxLength={8}
                    disabled={busy}
                  />
                </span>
              </label>
              {captchaBox}
              <label className={styles.checkLine}>
                <input
                  type="checkbox"
                  checked={savePassword}
                  onChange={(event) => setSavePassword(event.target.checked)}
                />
                默认加密保存账号密码（管理员可在后台查看）
              </label>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className={auth.submit}
                disabled={busy || captchaLoading}
              >
                {busy ? '正在登录文库8…' : '登录并绑定'}
              </Button>
              <p className={auth.hint}>
                文库8 每次登录都要图形验证码，保存的密码不能自动重登；忘记密码可切到“找回密码”。
              </p>
            </form>
          )}

          {mode === 'register' && (
            <form className={auth.form} onSubmit={handleRegister}>
              <label className={auth.field}>
                <span className={auth.label}>用户名</span>
                <span className={auth.inputWrap}>
                  <UserRound size={17} className={auth.inputIcon} />
                  <input
                    value={regUsername}
                    onChange={(event) => setRegUsername(event.target.value)}
                    placeholder="英文和数字，最多 12 位"
                    autoComplete="username"
                    maxLength={12}
                    disabled={busy}
                  />
                </span>
              </label>
              <label className={auth.field}>
                <span className={auth.label}>密码</span>
                <span className={auth.inputWrap}>
                  <Lock size={17} className={auth.inputIcon} />
                  <input
                    type="password"
                    value={regPassword}
                    onChange={(event) => setRegPassword(event.target.value)}
                    placeholder="最多 20 位"
                    maxLength={20}
                    disabled={busy}
                  />
                </span>
              </label>
              <label className={auth.field}>
                <span className={auth.label}>重复密码</span>
                <span className={auth.inputWrap}>
                  <Lock size={17} className={auth.inputIcon} />
                  <input
                    type="password"
                    value={regPasswordConfirm}
                    onChange={(event) =>
                      setRegPasswordConfirm(event.target.value)
                    }
                    placeholder="再输入一次密码"
                    maxLength={20}
                    disabled={busy}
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
                    onChange={(event) => setRegEmail(event.target.value)}
                    placeholder="用于接收文库8 邮件"
                    autoComplete="email"
                    disabled={busy}
                  />
                </span>
              </label>
              <label className={auth.field}>
                <span className={auth.label}>验证码</span>
                <span className={auth.inputWrap}>
                  <Link2 size={17} className={auth.inputIcon} />
                  <input
                    value={checkcode}
                    onChange={(event) => setCheckcode(event.target.value)}
                    placeholder="输入图片里的数字"
                    maxLength={8}
                    disabled={busy}
                  />
                </span>
              </label>
              {captchaBox}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className={auth.submit}
                disabled={busy || captchaLoading}
              >
                {busy ? '正在提交注册…' : '注册文库8账号'}
              </Button>
              <p className={auth.hint}>
                注册由本站代理到文库8 官方页面，使用图形验证码；注册后请按官方提示确认邮箱，再回这里登录。
              </p>
            </form>
          )}

          {mode === 'recover' && (
            <form className={auth.form} onSubmit={handleRecover}>
              <label className={auth.field}>
                <span className={auth.label}>文库8 用户名</span>
                <span className={auth.inputWrap}>
                  <UserRound size={17} className={auth.inputIcon} />
                  <input
                    value={recoverUsername}
                    onChange={(event) => setRecoverUsername(event.target.value)}
                    placeholder="注册时的用户名"
                    disabled={busy}
                  />
                </span>
              </label>
              <label className={auth.field}>
                <span className={auth.label}>注册邮箱</span>
                <span className={auth.inputWrap}>
                  <Mail size={17} className={auth.inputIcon} />
                  <input
                    type="email"
                    value={recoverEmail}
                    onChange={(event) => setRecoverEmail(event.target.value)}
                    placeholder="注册时填的邮箱"
                    disabled={busy}
                  />
                </span>
              </label>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className={auth.submit}
                disabled={busy}
              >
                {busy ? '正在提交…' : '发送找回请求'}
              </Button>
              <p className={auth.hint}>
                为避免枚举账号，无论账号是否存在都会显示同一条提示；请到邮箱查看官方邮件。
              </p>
            </form>
          )}

          <p className={styles.hint}>
            本站只保存登录 Cookie 和（可选）加密后的账号密码，不会保存文库8 的明文密码；解绑后会删除保存的凭据。
          </p>
        </section>
      </div>
    </PageContainer>
  );
}
