import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildNotFoundHtml,
  buildStandaloneRoommateFallbackHtml,
  createRequestDeadline,
  fetchActiveSeoInventory,
  fetchPublicRoommateForOgWithStatus,
  getProductionSpaHtml,
  injectRoommateOgIntoHtml,
  isNonCanonicalVercelHost,
  logSsrEvent,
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
  const startedAt = Date.now();
  const deadlineMs = createRequestDeadline();
  try {
    const roommateCode = extractRoommateCode(req);
    const origin = resolveRequestOrigin(req.headers, DEFAULT_ORIGIN);
    const previewHost = isNonCanonicalVercelHost(req.headers);

    if (!roommateCode) {
      const builtHtml = await getProductionSpaHtml(origin, deadlineMs);
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end(buildNotFoundHtml(builtHtml, origin, 'Roommate listing'));
      return;
    }

    const [lookup, builtHtml, inventory] = await Promise.all([
      fetchPublicRoommateForOgWithStatus(roommateCode, deadlineMs),
      getProductionSpaHtml(origin, deadlineMs),
      fetchActiveSeoInventory(deadlineMs).catch(() => null),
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
      logSsrEvent('error', 'roommate_ssr_503', {
        durationMs: Date.now() - startedAt,
        reason: lookup.reason,
      });
      res.statusCode = 503;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Retry-After', '30');
      res.setHeader('Cache-Control', 'no-store');
      res.end('Service Temporarily Unavailable: unable to verify roommate listing.');
      return;
    }

    const targetLoc = lookup.data.location.toLowerCase();
    const relatedRoommates = inventory
      ? inventory.roommates
          .filter((r) => r.listingCode !== lookup.data.listingCode)
          .sort((a, b) => {
            const aSame = a.location.toLowerCase().includes(targetLoc) || targetLoc.includes(a.location.toLowerCase()) ? 1 : 0;
            const bSame = b.location.toLowerCase().includes(targetLoc) || targetLoc.includes(b.location.toLowerCase()) ? 1 : 0;
            return bSame - aSame;
          })
          .slice(0, 4)
      : undefined;

    const html = builtHtml
      ? injectRoommateOgIntoHtml(builtHtml, lookup.data, origin, { relatedRoommates })
      : buildStandaloneRoommateFallbackHtml(lookup.data, origin, roommateCode);

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    if (previewHost) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    res.end(html);
  } catch (err) {
    logSsrEvent('error', 'roommate_ssr_unexpected', {
      durationMs: Date.now() - startedAt,
      errorType: err instanceof Error ? err.name : 'Error',
    });
    res.statusCode = 503;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Retry-After', '30');
    res.setHeader('Cache-Control', 'no-store');
    res.end('Service Temporarily Unavailable');
  }
}
