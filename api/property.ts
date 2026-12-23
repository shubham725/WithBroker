import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildNotFoundHtml,
  buildStandalonePropertyFallbackHtml,
  createRequestDeadline,
  fetchActiveSeoInventory,
  fetchPublicPropertyForOgWithStatus,
  getProductionSpaHtml,
  injectPropertyOgIntoHtml,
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

function extractPropertyId(req: VercelRequest): string {
  const qId = req.query?.id;
  if (typeof qId === 'string' && qId.trim()) return qId.trim();
  if (Array.isArray(qId) && qId[0]?.trim()) return qId[0].trim();

  const rawUrl = req.url || '';
  try {
    const parsed = new URL(rawUrl, DEFAULT_ORIGIN);
    const paramId = parsed.searchParams.get('id');
    if (paramId?.trim()) return paramId.trim();
    const match = /^\/property\/([^/?#]+)/i.exec(parsed.pathname);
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
    const propertyId = extractPropertyId(req);
    const origin = resolveRequestOrigin(req.headers, DEFAULT_ORIGIN);
    const previewHost = isNonCanonicalVercelHost(req.headers);

    if (!propertyId) {
      const builtHtml = await getProductionSpaHtml(origin, deadlineMs);
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end(buildNotFoundHtml(builtHtml, origin, 'Property listing'));
      return;
    }

    const [lookup, builtHtml, inventory] = await Promise.all([
      fetchPublicPropertyForOgWithStatus(propertyId, deadlineMs),
      getProductionSpaHtml(origin, deadlineMs),
      fetchActiveSeoInventory(deadlineMs).catch(() => null),
    ]);

    if (lookup.status === 'not_found') {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end(buildNotFoundHtml(builtHtml, origin, `Property ${propertyId}`));
      return;
    }

    if (lookup.status === 'error') {
      logSsrEvent('error', 'property_ssr_503', {
        durationMs: Date.now() - startedAt,
        reason: lookup.reason,
      });
      res.statusCode = 503;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Retry-After', '30');
      res.setHeader('Cache-Control', 'no-store');
      res.end('Service Temporarily Unavailable: unable to verify property listing.');
      return;
    }

    const targetLoc = lookup.data.locality.toLowerCase();
    const relatedProperties = inventory
      ? inventory.properties
          .filter((p) => p.propertyCode !== lookup.data.propertyCode)
          .sort((a, b) => {
            const aSame = a.locality.toLowerCase().includes(targetLoc) || targetLoc.includes(a.locality.toLowerCase()) ? 1 : 0;
            const bSame = b.locality.toLowerCase().includes(targetLoc) || targetLoc.includes(b.locality.toLowerCase()) ? 1 : 0;
            return bSame - aSame;
          })
          .slice(0, 4)
      : undefined;

    const html = builtHtml
      ? injectPropertyOgIntoHtml(builtHtml, lookup.data, origin, { relatedProperties })
      : buildStandalonePropertyFallbackHtml(lookup.data, origin, propertyId);

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
    if (previewHost) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    res.end(html);
  } catch (err) {
    logSsrEvent('error', 'property_ssr_unexpected', {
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
