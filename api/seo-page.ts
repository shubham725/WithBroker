import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  injectNoIndexIntoHtml,
  injectOwnerFormIntoHtml,
  injectSeoLandingIntoHtml,
  resolveRequestOrigin,
} from '../src/lib/propertyOg.ts';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

const DEFAULT_ORIGIN = 'https://www.withbrokers.in';
let cachedBuiltHtml: string | null = null;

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

async function getProductionSpaHtml(origin: string): Promise<string | null> {
  if (cachedBuiltHtml) return cachedBuiltHtml;

  const diskCandidates = [
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(process.cwd(), '..', 'dist', 'index.html'),
  ];
  for (const candidate of diskCandidates) {
    try {
      if (fs.existsSync(candidate)) {
        const content = fs.readFileSync(candidate, 'utf8');
        if (content.includes('<div id="root">') && !content.includes('/src/main.tsx')) {
          cachedBuiltHtml = content;
          return content;
        }
      }
    } catch {
      // Try next candidate
    }
  }

  const cleanOrigin = origin.replace(/\/+$/, '');
  if (cleanOrigin.startsWith('https://')) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(`${cleanOrigin}/index.html`, {
        method: 'GET',
        headers: { Accept: 'text/html' },
        signal: controller.signal,
      });
      if (res.ok) {
        const text = await res.text();
        if (text.includes('<div id="root">') && !text.includes('/src/main.tsx')) {
          cachedBuiltHtml = text;
          return text;
        }
      }
    } catch {
      // Fallback below
    } finally {
      clearTimeout(timeout);
    }
  }

  return null;
}

export default async function handler(req: VercelRequest, res: ServerResponse) {
  try {
    const pathname = extractTargetPath(req);
    const origin = resolveRequestOrigin(req.headers, DEFAULT_ORIGIN);
    const builtHtml = await getProductionSpaHtml(origin);

    if (!builtHtml) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end('Service Unavailable: application shell could not be loaded.');
      return;
    }

    const lower = pathname.replace(/\/+$/, '').toLowerCase() || '/';
    let html: string;
    if (lower === '/admin' || lower.startsWith('/admin/')) {
      html = injectNoIndexIntoHtml(
        builtHtml,
        'Admin Dashboard | WithBroker',
        'Private WithBroker administration portal.'
      );
    } else if (lower === '/my-roommates') {
      html = injectNoIndexIntoHtml(
        builtHtml,
        'My Roommate Posts | WithBroker',
        'Manage your active roommate listings on WithBroker.'
      );
    } else if (lower === '/owner-add-property') {
      html = injectOwnerFormIntoHtml(builtHtml, origin);
    } else {
      html = injectSeoLandingIntoHtml(builtHtml, pathname, origin) || builtHtml;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      lower === '/admin' || lower === '/my-roommates'
        ? 'private, no-store'
        : 'public, max-age=0, s-maxage=600, stale-while-revalidate=1800'
    );
    res.end(html);
  } catch (err) {
    console.error('api/seo-page unexpected error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end('Internal Server Error');
  }
}
