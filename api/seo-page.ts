import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildNotFoundHtml,
  createRequestDeadline,
  fetchActiveSeoInventory,
  getProductionSpaHtml,
  injectNoIndexIntoHtml,
  injectOwnerFormIntoHtml,
  injectSpaRouteIntoHtml,
  isNonCanonicalVercelHost,
  logSsrEvent,
  renderSeoLandingHtmlWithLiveInventory,
  resolveRequestOrigin,
} from '../src/lib/propertyOg.ts';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

const DEFAULT_ORIGIN = 'https://www.withbrokers.in';

function extractTargetPath(req: VercelRequest): string {
  const qPath = req.query?.path;
  if (typeof qPath === 'string' && qPath.trim()) {
    return qPath.startsWith('/') ? qPath : `/${qPath}`;
  }
  if (Array.isArray(qPath) && qPath[0]?.trim()) {
    return qPath[0].startsWith('/') ? qPath[0] : `/${qPath[0]}`;
  }

  try {
    const parsed = new URL(req.url || '/', DEFAULT_ORIGIN);
    const paramPath = parsed.searchParams.get('path');
    if (paramPath?.trim()) {
      return paramPath.startsWith('/') ? paramPath : `/${paramPath}`;
    }
    return parsed.pathname || '/';
  } catch {
    return '/';
  }
}

export default async function handler(req: VercelRequest, res: ServerResponse) {
  const startedAt = Date.now();
  const deadlineMs = createRequestDeadline();
  try {
    const pathname = extractTargetPath(req);
    const origin = resolveRequestOrigin(req.headers, DEFAULT_ORIGIN);
    const previewHost = isNonCanonicalVercelHost(req.headers);
    const builtHtml = await getProductionSpaHtml(origin, deadlineMs);

    const lower = pathname.replace(/\/+$/, '').toLowerCase() || '/';
    const isAdminRoute = lower === '/admin' || lower.startsWith('/admin/');
    const isPrivateUtility = isAdminRoute || lower === '/my-roommates';

    if (!builtHtml) {
      logSsrEvent('error', 'seo_page_missing_shell', {
        path: lower,
        durationMs: Date.now() - startedAt,
      });
      res.statusCode = 503;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Retry-After', '30');
      res.setHeader('Cache-Control', 'no-store');
      res.end('Service Temporarily Unavailable: application shell could not be loaded.');
      return;
    }

    if (isAdminRoute) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end(
        injectNoIndexIntoHtml(
          builtHtml,
          'Admin Dashboard | WithBroker',
          'Private WithBroker administration portal.'
        )
      );
      return;
    }

    if (lower === '/my-roommates') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end(
        injectNoIndexIntoHtml(
          builtHtml,
          'My Roommate Posts | WithBroker',
          'Manage your active roommate listings on WithBroker.'
        )
      );
      return;
    }

    let html: string | null = null;
    if (lower === '/owner-add-property') {
      html = injectOwnerFormIntoHtml(builtHtml, origin);
    } else if (lower === '/') {
      const inventory = await fetchActiveSeoInventory(deadlineMs).catch(() => undefined);
      html = injectSpaRouteIntoHtml(builtHtml, '/', origin, inventory);
    } else {
      html =
        (await renderSeoLandingHtmlWithLiveInventory(builtHtml, pathname, origin, deadlineMs)) ||
        injectSpaRouteIntoHtml(builtHtml, pathname, origin);
    }

    if (!html) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.end(buildNotFoundHtml(builtHtml, origin, pathname));
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      isPrivateUtility
        ? 'private, no-store'
        : 'public, max-age=0, s-maxage=300, stale-while-revalidate=900'
    );
    if (previewHost) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    res.end(html);
  } catch (err) {
    logSsrEvent('error', 'seo_page_unexpected', {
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
