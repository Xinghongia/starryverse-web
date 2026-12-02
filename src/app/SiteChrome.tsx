import { useLocation } from 'react-router-dom';
import { BackgroundLayer } from '../features/appearance/BackgroundLayer';
import { CursorEffects } from '../features/appearance/CursorEffects';

/** 前台背景和鼠标特效不进入后台，避免半透明图案影响表格阅读。 */
export function SiteChrome() {
  const { pathname } = useLocation();
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return null;
  return (
    <>
      <BackgroundLayer />
      <CursorEffects />
    </>
  );
}
