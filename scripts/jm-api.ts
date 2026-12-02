/**
 * 开发/预览期 JM 漫画接口，生产环境由 server/index.ts 挂载同一个 handler。
 */
import type { Plugin } from 'vite';
import { handleJm } from '../server/jm/routes.ts';

export function jmApi(): Plugin {
  const middleware = (
    req: Parameters<typeof handleJm>[0],
    res: Parameters<typeof handleJm>[1],
    next: () => void,
  ) => {
    const pathname = (req.url ?? '').split('?')[0] ?? '';
    if (pathname !== '/jm' && !pathname.startsWith('/jm/')) {
      next();
      return;
    }
    void handleJm(req, res);
  };

  return {
    name: 'anime-republic-jm',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
