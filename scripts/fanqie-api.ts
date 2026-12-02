/**
 * 开发期番茄小说接口，生产环境由 server/index.ts 挂载同一个 handler。
 *
 * 不使用 connect 的挂载前缀，因为 handler 需要完整的 /fanqie/... 路径。
 */
import type { Plugin } from 'vite';
import { handleFanqie } from '../server/fanqie/routes.ts';

export function fanqieApi(): Plugin {
  const middleware = (
    req: Parameters<typeof handleFanqie>[0],
    res: Parameters<typeof handleFanqie>[1],
    next: () => void,
  ) => {
    const pathname = (req.url ?? '').split('?')[0] ?? '';
    if (pathname !== '/fanqie' && !pathname.startsWith('/fanqie/')) {
      next();
      return;
    }
    void handleFanqie(req, res);
  };

  return {
    name: 'anime-republic-fanqie',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
