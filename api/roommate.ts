import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildNotFoundHtml,
  buildStandaloneRoommateFallbackHtml,
  fetchPublicRoommateForOgWithStatus,
  getProductionSpaHtml,
  injectRoommateOgIntoHtml,
  isNonCanonicalVercelHost,
  resolveRequestOrigin,
} from '../src/lib/propertyOg.ts';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  send?: (body: string | Buffer) => void;
}

const DEFAULT_ORIGIN = 'https://www.withbrokers.in';

function extractRoommateCode(req: VercelRequest): string {
  const qId = req.query?.id;
  if (typeof qId === 'string' && qId.trim()) return qId.trim();
  if (Array.isArray(qId) && qId[0]?.trim()) return qId[0].trim();

  const rawUrl = req.url || '';
  try {
    const parsed = new URL(rawUrl, DEFAULT_ORIGIN);
    const paramId = parsed.searchParams.get('id');
    if (paramId?.trim()) return paramId.trim();
    const match = /^\/roommates?\/([^/?#]+)/i.exec(parsed.pathname);
    if (match?.[1]) return decodeURIComponent(match[1]).trim();
  } catch {
    // Ignore parse errors
  }
  return '';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const roommateCode = extractRoommateCode(req);
    const origin = resolveRequestOrigin(req.headers, DEFAULT_ORIGIN);
    const previewHost = isNonCanonicalVercelHost(req.headers);

    if (!roommateCode) {
      const builtHtml = await getProductionSpaHtml(origin);
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end(buildNotFoundHtml(builtHtml, origin, 'Roommate listing'));
      return;
    }

    const [lookup, builtHtml] = await Promise.all([
      fetchPublicRoommateForOgWithStatus(roommateCode),
      getProductionSpaHtml(origin),
    ]);

    if (lookup.status === 'not_found') {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end(buildNotFoundHtml(builtHtml, origin, `Roommate listing ${roommateCode}`));
      return;
    }

    if (lookup.status === 'error') {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Retry-After', '30');
      res.setHeader('Cache-Control', 'no-store');
      res.end('Service Temporarily Unavailable: unable to verify roommate listing.');
      return;
    }

    const html = builtHtml
      ? injectRoommateOgIntoHtml(builtHtml, lookup.data, origin)
      : buildStandaloneRoommateFallbackHtml(lookup.data, origin, roommateCode);

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    if (previewHost) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    res.end(html);
  } catch (err) {
    console.error('api/roommate unexpected error:', err);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Retry-After', '30');
    res.setHeader('Cache-Control', 'no-store');
    res.end('Service Temporarily Unavailable');
  }
}
