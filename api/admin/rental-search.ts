import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifySoleAdminFirebaseToken } from '../../src/lib/adminAiPropertyChat.ts';
import { searchRentals } from '../../src/lib/rentalSearch.ts';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  const reply = (code: number, data: object) => {
    res.writeHead(code, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(data));
  };
  if (req.method === 'GET') {
    if (
      !process.env.CRON_SECRET ||
      req.headers.authorization !== 'Bearer ' + process.env.CRON_SECRET
    )
      return reply(401, { error: 'Unauthorized' });
    if (
      process.env.RENTAL_AUTO_IMPORT !== 'true' ||
      process.env.ENABLE_PAID_RENTAL_SEARCH !== 'true'
    )
      return reply(200, { enabled: false });
    try {
      const { scheduledImport } = await import('../../src/lib/rentalCron.ts');
      return reply(200, await scheduledImport());
    } catch {
      return reply(503, {
        error: 'Check scheduled import configuration and Gemini quota.',
      });
    }
  }
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' });
  const user = await verifySoleAdminFirebaseToken(req.headers.authorization);
  if (user.ok === false) return reply(user.status, { error: user.error });
  if (process.env.ENABLE_PAID_RENTAL_SEARCH !== 'true')
    return reply(503, {
      disabled: true,
      error:
        'Paid Gemini web search is disabled by default (zero-cost mode). Use Free Property Tools instead.',
    });
  if (!process.env.GEMINI_API_KEY)
    return reply(503, {
      error: 'Set GEMINI_API_KEY on the server or use Free Property Tools.',
    });
  try {
    reply(200, { rows: await searchRentals() });
  } catch {
    reply(502, {
      error:
        'Search failed. Check Gemini model, Google Search support and quota, or use Free Property Tools.',
    });
  }
}
