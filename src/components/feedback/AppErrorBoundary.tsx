import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Mascot } from '../brand/Mascot';
import styles from './AppErrorBoundary.module.css';

interface AppErrorBoundaryProps {
  children: ReactNode;
  /** 路由变化时传新值，边界会自动恢复，避免一次错误卡死整站。 */
  resetKey?: string;
  /** full 用于最外层，page 用于站点布局内的页面区域。 */
  variant?: 'page' | 'full';
}

interface AppErrorBoundaryState {
  error: Error | null;
  resetKey: string | undefined;
}

/**
 * 渲染兜底：任何页面组件抛错时显示可恢复的提示，而不是整棵树卸载成白屏。
 *
 * React 只把渲染/生命周期错误交给边界；事件处理和异步请求里的错误
 * 仍由各自逻辑处理。
 */
export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    error: null,
    resetKey: this.props.resetKey,
  };

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return { error };
  }

  static getDerivedStateFromProps(
    props: AppErrorBoundaryProps,
    state: AppErrorBoundaryState,
  ): Partial<AppErrorBoundaryState> | null {
    // 路由变化时自动恢复，避免一次错误卡死整站。
    if (state.resetKey !== props.resetKey) {
      return { error: null, resetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('页面渲染失败', error, info.componentStack);
  }

  private reload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;

    return (
      <div
        className={styles.fallback}
        data-variant={this.props.variant ?? 'page'}
        role="alert"
      >
        <Mascot size={76} />
        <span className={styles.kicker}>OOPS / 页面打了个喷嚏</span>
        <h1>这一页没有正常打开</h1>
        <p>
          页面渲染时遇到一个错误，其他内容没有受影响。可以重新加载这一页，
          或者先回首页再进来。
        </p>
        <pre className={styles.detail}>{this.state.error.message}</pre>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={this.reload}>
            重新加载
          </button>
          <a className={styles.secondary} href="/">
            回首页
          </a>
        </div>
      </div>
    );
  }
}
