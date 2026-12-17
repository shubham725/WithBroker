import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchPublicPhotoBytesWithStatus } from '../src/lib/propertyOg.ts';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  send?: (body: string | Buffer) => void;
}

function extractPhotoId(req: VercelRequest): string {
  const qId = req.query?.photoId;
  if (typeof qId === 'string' && qId.trim()) return qId.trim();
  if (Array.isArray(qId) && qId[0]?.trim()) return qId[0].trim();

  const rawUrl = req.url || '';
  try {
    const parsed = new URL(rawUrl, 'https://www.withbrokers.in');
    const paramId = parsed.searchParams.get('photoId');
    if (paramId?.trim()) return paramId.trim();
    const match = /^\/api\/property-image\/([^/?#]+)/i.exec(parsed.pathname);
    if (match?.[1]) return decodeURIComponent(match[1]).trim();
  } catch {
    // Ignore parse errors
  }
  return '';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const photoId = extractPhotoId(req);
    if (!photoId) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ error: 'Missing photo ID.' }));
      return;
    }

    const result = await fetchPublicPhotoBytesWithStatus(photoId);
    if (result.status === 'not_found') {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ error: 'Public property photo not found.' }));
      return;
    }

    if (result.status === 'error') {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Retry-After', '30');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify({ error: 'Unable to load property photo right now.' }));
      return;
    }

    const photo = result.data;
    res.statusCode = 200;
    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Content-Length', String(photo.buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    res.end(photo.buffer);
  } catch (err) {
    console.error('api/property-image unexpected error:', err);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Retry-After', '30');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error: 'Unable to load property photo.' }));
  }
}
