import type { IncomingMessage, ServerResponse } from 'node:http';

export const JSON_CONTENT_TYPE = 'application/json; charset=utf-8';

export function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  cacheSeconds = 0,
): void {
  if (res.destroyed || res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('content-type', JSON_CONTENT_TYPE);
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader(
    'cache-control',
    cacheSeconds > 0
      ? `public, max-age=${cacheSeconds}`
      : 'no-store, max-age=0',
  );
  res.end(JSON.stringify(body));
}

export function sendApiError(
  res: ServerResponse,
  status: number,
  code: string,
  message: string,
): void {
  sendJson(res, status, { error: code, message });
}

export async function readJsonBody(
  req: IncomingMessage,
  limit = 1024 * 1024,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > limit) {
      throw new Error('request body too large');
    }
    chunks.push(buffer);
  }
  if (!total) return null;
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function methodNotAllowed(
  res: ServerResponse,
  allow: string,
): void {
  res.setHeader('allow', allow);
  sendApiError(res, 405, 'method_not_allowed', 'method not allowed');
}
