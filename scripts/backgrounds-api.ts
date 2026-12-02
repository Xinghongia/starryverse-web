/**
 * 开发期图床背景图接口，生产环境由 server/index.ts 挂载同一个 handler。
 */
import type { Plugin } from 'vite';
import { handleBackgrounds } from '../server/backgrounds.ts';

export function backgroundsApi(): Plugin {
  return {
    name: 'anime-republic-backgrounds',
    configureServer(server) {
      server.middlewares.use('/backgrounds', handleBackgrounds);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/backgrounds', handleBackgrounds);
    },
  };
}
