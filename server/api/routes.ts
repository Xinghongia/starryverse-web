import type { IncomingMessage, ServerResponse } from 'node:http';
import { getDatabase } from '../db/database.js';
import { sendApiError, sendJson } from '../http/respond.js';
import { handleAdminRoutes } from './admin-routes.js';
import { handleAuthRoutes } from './auth-routes.js';
import { ApiError, sendError } from './http.js';
import { handleJm } from '../jm/routes.js';
import { handleGalgame } from '../galgame/routes.js';
import { handleGallery } from '../gallery/routes.js';
import { handleWenku8 } from '../wenku8/routes.js';
import { handleMyukoRoutes } from './myuko-routes.js';
import { handleStatsRoutes } from './stats-routes.js';
import { handleSyncRoutes } from './sync-routes.js';

export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    const db = getDatabase();

    if (url.pathname === '/api/health') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('allow', 'GET, HEAD');
        sendApiError(res, 405, 'method_not_allowed', 'method not allowed');
        return;
      }
      db.prepare('SELECT 1 AS ok').get();
      sendJson(res, 200, { ok: true, db: 'ok' });
      return;
    }

    if (await handleAuthRoutes(req, res, url, db)) return;
    if (url.pathname === '/api/jm' || url.pathname.startsWith('/api/jm/')) {
      await handleJm(req, res);
      return;
    }
    if (
      url.pathname === '/api/galgame' ||
      url.pathname.startsWith('/api/galgame/')
    ) {
      await handleGalgame(req, res, db);
      return;
    }
    if (
      url.pathname === '/api/gallery' ||
      url.pathname.startsWith('/api/gallery/')
    ) {
      await handleGallery(req, res, db);
      return;
    }
    if (
      url.pathname === '/api/wenku8' ||
      url.pathname.startsWith('/api/wenku8/')
    ) {
      await handleWenku8(req, res, db);
      return;
    }
    if (await handleMyukoRoutes(req, res, url, db)) return;
    if (await handleStatsRoutes(req, res, url, db)) return;
    if (await handleAdminRoutes(req, res, url, db)) return;
    if (await handleSyncRoutes(req, res, url, db)) return;

    sendApiError(res, 404, 'not_found', '接口不存在');
  } catch (error) {
    if (error instanceof ApiError) {
      sendError(res, error);
      return;
    }
    console.error('api request failed', error);
    if (res.headersSent) {
      res.destroy();
      return;
    }
    sendApiError(res, 500, 'internal_error', '服务器开小差了，请稍后再试');
  }
}
