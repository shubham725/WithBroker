import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

const CANONICAL_ORIGIN = 'https://www.withbrokers.in';
const DEFAULT_PROJECT_ID = 'arcane-fort-qvc14';
const DEFAULT_DATABASE_ID = 'ai-studio-withbroker-27c2512f-6329-4c63-a8d3-25d926a9fd8c';

interface FirestoreListResponse {
  documents?: Array<{
    name?: string;
    updateTime?: string;
    fields?: Record<string, { stringValue?: string }>;
  }>;
}

function loadFirebaseConfig(): { projectId: string; databaseId: string; apiKey: string } {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
          apiKey?: string;
        };
        return {
          projectId: parsed.projectId || DEFAULT_PROJECT_ID,
          databaseId: parsed.firestoreDatabaseId || DEFAULT_DATABASE_ID,
          apiKey: parsed.apiKey || '',
        };
      }
    } catch {
      // Fallback below
    }
  }
  return {
    projectId: DEFAULT_PROJECT_ID,
    databaseId: DEFAULT_DATABASE_ID,
    apiKey: '',
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function fetchCollectionEntries(
  collectionName: string,
  codeField: string
): Promise<Array<{ code: string; lastmod: string }>> {
  const cfg = loadFirebaseConfig();
  const keyParam = cfg.apiKey ? `&key=${encodeURIComponent(cfg.apiKey)}` : '';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents/${collectionName}?pageSize=200${keyParam}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as FirestoreListResponse;
    const docs = Array.isArray(data.documents) ? data.documents : [];
    return docs
      .map((doc) => {
        const fallbackId = doc.name ? doc.name.split('/').pop() || '' : '';
        const code = doc.fields?.[codeField]?.stringValue || fallbackId;
        const lastmod = doc.updateTime ? doc.updateTime.slice(0, 10) : '';
        return { code: code.trim(), lastmod };
      })
      .filter((item) => /^[A-Za-z0-9_-]{3,48}$/.test(item.code));
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(_req: IncomingMessage, res: ServerResponse) {
  const today = new Date().toISOString().slice(0, 10);
  const [properties, roommates] = await Promise.all([
    fetchCollectionEntries('public_properties', 'propertyCode'),
    fetchCollectionEntries('public_roommates', 'listingCode'),
  ]);

  const seenUrls = new Set<string>();
  const urlNodes: string[] = [];

  const pushUrl = (loc: string, changefreq: string, priority: string, lastmod = today) => {
    if (seenUrls.has(loc)) return;
    seenUrls.add(loc);
    urlNodes.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(lastmod || today)}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
    );
  };

  pushUrl(`${CANONICAL_ORIGIN}/`, 'daily', '1.0', today);
  pushUrl(`${CANONICAL_ORIGIN}/roommates`, 'daily', '0.9', today);
  pushUrl(`${CANONICAL_ORIGIN}/owner-add-property`, 'weekly', '0.8', today);

  for (const prop of properties) {
    pushUrl(
      `${CANONICAL_ORIGIN}/property/${encodeURIComponent(prop.code)}`,
      'daily',
      '0.8',
      prop.lastmod || today
    );
  }

  for (const rm of roommates) {
    pushUrl(
      `${CANONICAL_ORIGIN}/roommate/${encodeURIComponent(rm.code)}`,
      'daily',
      '0.85',
      rm.lastmod || today
    );
  }

  // Always ensure baseline roommate listing is indexed even before admin seed
  pushUrl(`${CANONICAL_ORIGIN}/roommate/WB-RM-1001`, 'daily', '0.85', today);

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes.join('\n')}\n</urlset>\n`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=1800, stale-while-revalidate=3600');
  res.end(xml);
}
