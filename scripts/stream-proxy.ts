/**
 * 开发期 HLS 流代理插件。
 *
 * 实际代理逻辑在 server/proxy.ts，生产容器复用同一个 handleStream；
 * 这里只负责把 /stream 挂到 Vite 的 dev / preview server 上。
 */
import type { Plugin } from 'vite';
import { handleStream } from '../server/proxy.ts';

export function streamProxy(): Plugin {
  return {
    name: 'myuko-stream-proxy',
    configureServer(server) {
      server.middlewares.use('/stream', handleStream);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/stream', handleStream);
    },
  };
}
