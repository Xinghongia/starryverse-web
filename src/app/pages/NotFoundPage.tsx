import { ComingSoon } from '../../components/feedback/ComingSoon';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('找不到页面');

  return (
    <ComingSoon
      code="404 / LOST FRAME"
      title="这一格胶片不存在"
      description="地址可能写错了，或者这部作品已经下架。回首页重新选一部吧。"
    />
  );
}
