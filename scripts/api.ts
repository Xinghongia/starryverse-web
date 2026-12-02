/**
 * 开发/预览期的本站账号接口，生产环境由 server/index.ts 挂载同一个 handler。
 * 和番茄插件一样检查完整路径，避免 connect 挂载前缀改写 req.url。
 */
import type { Plugin } from 'vite';
import { handleApi } from '../server/api/routes.ts';
import { ensureAdminUser } from '../server/db/bootstrap.ts';
import { getDatabase } from '../server/db/database.ts';
import {
  readOutboundChannels,
  readOutboundProxyUrl,
} from '../server/db/repositories/app-settings.ts';
import { applyOutboundSettings } from '../server/net/outbound.ts';
import {
  applyImagebedSettings,
  readImagebedSettings,
} from '../server/imagebed-settings.ts';
import { bootstrapWenku8ServiceFromEnv } from '../server/wenku8/service-account.ts';

export function siteApi(): Plugin {
  const middleware = (
    req: Parameters<typeof handleApi>[0],
    res: Parameters<typeof handleApi>[1],
    next: () => void,
  ) => {
    const pathname = (req.url ?? '').split('?')[0] ?? '';
    if (pathname !== '/api' && !pathname.startsWith('/api/')) {
      next();
      return;
    }
    void handleApi(req, res);
  };

  let bootstrapped = false;
  const bootstrap = () => {
    if (bootstrapped) return;
    bootstrapped = true;
    const db = getDatabase();
    void ensureAdminUser(db).catch((error: unknown) => {
      console.error('database bootstrap failed', error);
    });
    try {
      bootstrapWenku8ServiceFromEnv(db);
    } catch (error) {
      console.error('wenku8 service bootstrap failed', error);
    }
    // 开发期 Vite 重启/热重载后也要恢复数据库里的出站设置，
    // 否则美图会表现为“没网”，必须去后台重新保存一次。
    try {
      const outbound = applyOutboundSettings({
        proxyUrl: readOutboundProxyUrl(db),
        channels: readOutboundChannels(db),
      });
      applyImagebedSettings(readImagebedSettings(db));
      if (outbound.proxyUrl) {
        console.info(`outbound proxy: ${outbound.proxyUrl}`);
      }
    } catch (error) {
      console.error('outbound proxy config invalid', error);
    }
  };

  return {
    name: 'anime-republic-site-api',
    configureServer(server) {
      bootstrap();
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      bootstrap();
      server.middlewares.use(middleware);
    },
  };
}
