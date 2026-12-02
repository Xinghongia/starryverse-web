import { Eye, EyeOff, Lock, Ticket, User } from 'lucide-react';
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
import styles from './LoginPage.module.css';

export function LoginPage() {
  useDocumentTitle('登录');
  const { user, status, login } = useSiteAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const stateFrom = (location.state as { from?: unknown } | null)?.from;
  const rawRedirect =
    typeof stateFrom === 'string' ? stateFrom : searchParams.get('redirect');
  const redirect =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/account';
  const registerHref =
    redirect === '/account'
      ? '/register'
      : `/register?redirect=${encodeURIComponent(redirect)}`;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const usernameValue = username.trim();
    if (!usernameValue || !password) {
      setError('请输入账号和密码');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await login(usernameValue, password);
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请稍后再试');
      setBusy(false);
    }
  };

  if (user) {
    return <Navigate to={redirect} replace />;
  }

  return (
    <PageContainer className={styles.page}>
      <div className={styles.layout}>
        <section className={styles.panel}>
          <header className={styles.masthead}>
            <div>
              <span className={styles.kicker}>SIGN IN / 检票口</span>
              <h1 className={styles.heading}>登录漫天星</h1>
              <p className={styles.lede}>
                本站账号用于云端书架、阅读记录和后台；动漫共和国账号在个人中心单独绑定。
              </p>
            </div>
            <div className={styles.mascotWrap} aria-hidden="true">
              <Mascot size={94} />
              <span className={styles.ticketIcon}>
                <Ticket size={17} />
              </span>
              <Sparkle size={12} className={styles.sparkle} />
            </div>
          </header>

          <form className={styles.form} onSubmit={handleSubmit}>
            <label className={styles.field}>
              <span className={styles.label}>账号</span>
              <span className={styles.inputWrap}>
                <User size={17} className={styles.inputIcon} />
                <input
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="用户名"
                  autoComplete="username"
                  disabled={busy || status === 'loading'}
                />
              </span>
            </label>

            <label className={styles.field}>
              <span className={styles.label}>密码</span>
              <span className={styles.inputWrap}>
                <Lock size={17} className={styles.inputIcon} />
                <input
                  type={passwordVisible ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="请输入密码"
                  autoComplete="current-password"
                  disabled={busy || status === 'loading'}
                />
                <button
                  type="button"
                  className={styles.eye}
                  onClick={() => setPasswordVisible((value) => !value)}
                  aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
                >
                  {passwordVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className={styles.submit}
              disabled={busy || status === 'loading'}
            >
              {busy ? '正在检票…' : '登录'}
            </Button>
            <p className={styles.hint}>
              还没有账号？
              <Link to={registerHref}>用邀请码注册</Link>
            </p>
            <p className={styles.accountHint}>
              本站不提供邮箱找回密码；忘记密码请联系管理员重置。登录态保存在
              HttpOnly cookie 中。
            </p>
          </form>
        </section>
      </div>
    </PageContainer>
  );
}
