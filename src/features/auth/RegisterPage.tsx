import { Eye, EyeOff, Gift, Lock, Ticket, User } from 'lucide-react';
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
import { Sparkle } from '../../components/brand/Sparkle';
import { PageContainer } from '../../components/layout/PageContainer';
import { Button } from '../../components/ui/Button';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import auth from './LoginPage.module.css';
import styles from './RegisterPage.module.css';

const USERNAME_RE = /^[A-Za-z0-9_]{2,24}$/;

export function RegisterPage() {
  useDocumentTitle('注册');
  const { user, status, register } = useSiteAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const stateFrom = (location.state as { from?: unknown } | null)?.from;
  const rawRedirect =
    typeof stateFrom === 'string' ? stateFrom : searchParams.get('redirect');
  const redirect =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/account';

  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [inviteCode, setInviteCode] = useState(
    searchParams.get('invite') ?? '',
  );
  const [agreed, setAgreed] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const usernameValue = username.trim();
    if (!USERNAME_RE.test(usernameValue)) {
      setError('用户名需要 2–24 位字母、数字或下划线');
      return;
    }
    if (password.length < 8) {
      setError('密码至少 8 位');
      return;
    }
    if (password !== confirm) {
      setError('两次输入的密码不一致');
      return;
    }
    if (!inviteCode.trim()) {
      setError('请输入邀请码');
      return;
    }
    if (!agreed) {
      setError('请先勾选同意用户协议');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await register({
        username: usernameValue,
        nickname: nickname.trim() || usernameValue,
        password,
        inviteCode: inviteCode.trim(),
      });
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '注册失败，请稍后再试');
      setBusy(false);
    }
  };

  if (user) {
    return <Navigate to={redirect} replace />;
  }

  const loginHref =
    redirect === '/account'
      ? '/login'
      : `/login?redirect=${encodeURIComponent(redirect)}`;

  return (
    <PageContainer className={auth.page}>
      <div className={auth.layout}>
        <section className={auth.panel}>
          <header className={auth.masthead}>
            <div>
              <span className={auth.kicker}>REGISTER / 入会登记</span>
              <h1 className={auth.heading}>注册漫天星</h1>
              <p className={auth.lede}>
                用邀请码创建本站账号，注册成功后自动登录；动漫共和国账号稍后在个人中心绑定。
              </p>
            </div>
            <div className={auth.mascotWrap} aria-hidden="true">
              <Mascot size={94} />
              <span className={auth.ticketIcon}>
                <Ticket size={17} />
              </span>
              <Sparkle size={12} className={auth.sparkle} />
            </div>
          </header>

          <form className={auth.form} onSubmit={handleSubmit} noValidate>
            <label className={auth.field}>
              <span className={auth.label}>用户名</span>
              <span className={auth.inputWrap}>
                <User size={17} className={auth.inputIcon} />
                <input
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="2–24 位字母、数字或下划线"
                  autoComplete="username"
                  disabled={busy || status === 'loading'}
                />
              </span>
              <span className={styles.ruleHint}>登录时使用，注册后不可修改</span>
            </label>

            <label className={auth.field}>
              <span className={auth.label}>昵称（选填）</span>
              <span className={auth.inputWrap}>
                <User size={17} className={auth.inputIcon} />
                <input
                  value={nickname}
                  onChange={(event) => {
                    setNickname(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="留空就用用户名"
                  maxLength={24}
                  disabled={busy || status === 'loading'}
                />
              </span>
            </label>

            <label className={auth.field}>
              <span className={auth.label}>密码</span>
              <span className={auth.inputWrap}>
                <Lock size={17} className={auth.inputIcon} />
                <input
                  type={passwordVisible ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="至少 8 位"
                  autoComplete="new-password"
                  disabled={busy || status === 'loading'}
                />
                <button
                  type="button"
                  className={auth.eye}
                  onClick={() => setPasswordVisible((value) => !value)}
                  aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
                >
                  {passwordVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>

            <label className={auth.field}>
              <span className={auth.label}>确认密码</span>
              <span className={auth.inputWrap}>
                <Lock size={17} className={auth.inputIcon} />
                <input
                  type={passwordVisible ? 'text' : 'password'}
                  value={confirm}
                  onChange={(event) => {
                    setConfirm(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="再输一次密码"
                  autoComplete="new-password"
                  disabled={busy || status === 'loading'}
                />
              </span>
            </label>

            <label className={auth.field}>
              <span className={auth.label}>邀请码</span>
              <span className={auth.inputWrap}>
                <Gift size={17} className={auth.inputIcon} />
                <input
                  value={inviteCode}
                  onChange={(event) => {
                    setInviteCode(event.target.value.toUpperCase());
                    if (error) setError('');
                  }}
                  placeholder="向管理员获取"
                  disabled={busy || status === 'loading'}
                />
              </span>
              <span className={styles.ruleHint}>
                每个邀请码只能注册一个账号
              </span>
            </label>

            <label className={styles.agree}>
              <input
                type="checkbox"
                checked={agreed}
                onChange={(event) => {
                  setAgreed(event.target.checked);
                  if (error) setError('');
                }}
                disabled={busy || status === 'loading'}
              />
              <span>我已阅读并同意用户协议和隐私政策</span>
            </label>

            {error && (
              <p className={auth.error} role="alert">
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className={auth.submit}
              disabled={busy || status === 'loading'}
            >
              {busy ? '正在登记…' : '注册并登录'}
            </Button>
            <p className={auth.hint}>
              已有账号？<Link to={loginHref}>去登录</Link>
            </p>
            <p className={auth.accountHint}>
              密码只保存在本站服务端，使用 scrypt 加盐哈希；不会保存动漫共和国密码。
            </p>
          </form>
        </section>
      </div>
    </PageContainer>
  );
}
