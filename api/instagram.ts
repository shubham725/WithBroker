import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleInstagramRequest, type InstagramAction } from '../src/lib/instagramHttpHandler.ts';

interface VercelRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (payload: unknown) => void;
  send?: (body: string | Buffer) => void;
}

const ALLOWED_ACTIONS = new Set<InstagramAction>([
  'connect',
  'callback',
  'status',
  'disconnect',
  'poster',
  'source-image',
  'posts',
  'publish',
  'reel-upload',
  'schedule',
  'scheduler-run',
  'analytics',
  'attribution',
]);

function resolveInstagramAction(req: VercelRequest): InstagramAction | null {
  const qAction = req.query?.action;
  const fromQuery = Array.isArray(qAction) ? qAction[0] : qAction;
  if (typeof fromQuery === 'string' && ALLOWED_ACTIONS.has(fromQuery.trim() as InstagramAction)) {
    return fromQuery.trim() as InstagramAction;
  }

  try {
    const parsed = new URL(req.url || '/', 'https://www.withbrokers.in');
    const paramAction = parsed.searchParams.get('action')?.trim();
    if (paramAction && ALLOWED_ACTIONS.has(paramAction as InstagramAction)) {
      return paramAction as InstagramAction;
    }
    if (/^\/api\/instagram\/poster\/[^/]+(?:\.jpg)?\/?$/i.test(parsed.pathname)) {
      return 'poster';
    }
    const match = /^\/api\/instagram\/([a-z-]+)\/?$/i.exec(parsed.pathname);
    if (match?.[1] && ALLOWED_ACTIONS.has(match[1].toLowerCase() as InstagramAction)) {
      return match[1].toLowerCase() as InstagramAction;
    }
  } catch {
    // Ignore URL parse errors
  }

  return null;
}

function wrapVercelResponse(res: VercelResponse) {
  if (typeof res.status === 'function' && typeof res.json === 'function' && typeof res.send === 'function') {
    return res;
  }
  const wrapped: any = res;
  wrapped.status = (code: number) => {
    res.statusCode = code;
    return wrapped;
  };
  wrapped.json = (payload: unknown) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(payload));
  };
  wrapped.send = (body: string | Buffer) => {
    res.end(body);
  };
  return wrapped;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const wrappedRes = wrapVercelResponse(res);
  const action = resolveInstagramAction(req);
  if (!action) {
    wrappedRes.setHeader('Cache-Control', 'no-store');
    wrappedRes.status(404).json({ error: 'Instagram API route not found.' });
    return;
  }
  await handleInstagramRequest(action, req, wrappedRes);
}
