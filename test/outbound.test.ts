import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyOutboundChannels,
  applyOutboundProxy,
  upstreamFetch,
} from '../server/net/outbound.js';

const servers: Server[] = [];

async function listen(server: Server): Promise<number> {
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  return (server.address() as AddressInfo).port;
}

afterEach(async () => {
  applyOutboundProxy('');
  applyOutboundChannels({});
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});

describe('频道出站线路', () => {
  it('只有选了代理的频道经过代理，其余直连', async () => {
    const origin = createServer((req, res) => {
      res.setHeader('content-type', 'text/plain');
      res.end(`origin:${req.url}`);
    });
    const proxy = createServer((req, res) => {
      res.setHeader('content-type', 'text/plain');
      res.end(`proxy:${req.url}`);
    });
    const originPort = await listen(origin);
    const proxyPort = await listen(proxy);
    const target = `http://127.0.0.1:${originPort}`;

    applyOutboundProxy(`http://127.0.0.1:${proxyPort}`);
    applyOutboundChannels({ gallery: 'proxy', jm: 'direct' });

    const viaProxy = await upstreamFetch(`${target}/gallery`, {}, 'gallery');
    expect(await viaProxy.text()).toBe(`proxy:${target}/gallery`);

    const direct = await upstreamFetch(`${target}/jm`, {}, 'jm');
    expect(await direct.text()).toBe('origin:/jm');
  });

  it('关掉代理后所有频道都直连', async () => {
    const origin = createServer((req, res) => {
      res.setHeader('content-type', 'text/plain');
      res.end(`origin:${req.url}`);
    });
    const originPort = await listen(origin);

    applyOutboundProxy('');
    applyOutboundChannels({ gallery: 'proxy', jm: 'proxy' });

    const response = await upstreamFetch(
      `http://127.0.0.1:${originPort}/any`,
      {},
      'gallery',
    );
    expect(await response.text()).toBe('origin:/any');
  });
});
