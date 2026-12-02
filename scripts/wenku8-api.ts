/**
 * 开发/预览期的 /wenku8 直连路径；生产环境由 server/index.ts 挂载。
 * 前端实际走 /api/wenku8，由 siteApi 处理。
 */
import type { Plugin } from 'vite';
import { getDatabase } from '../server/db/database.ts';
import { handleWenku8 } from '../server/wenku8/routes.ts';

export function wenku8Api(): Plugin {
  const middleware = (
    req: Parameters<typeof handleWenku8>[0],
    res: Parameters<typeof handleWenku8>[1],
    next: () => void,
  ) => {
    const pathname = (req.url ?? '').split('?')[0] ?? '';
    if (pathname !== '/wenku8' && !pathname.startsWith('/wenku8/')) {
      next();
      return;
    }
    void handleWenku8(req, res, getDatabase());
  };

  return {
    name: 'anime-republic-wenku8',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
