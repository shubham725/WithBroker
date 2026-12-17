export const columns = [
  'location',
  'society',
  'type',
  'rent',
  'deposit',
  'furnishing',
  'name',
  'mobile',
  'available',
  'floor',
  'area',
  'baths',
  'balconies',
  'amenities',
  'posted',
  'source',
  'brokerage',
] as const;

export type Lead = Record<(typeof columns)[number], string>;

export const types = ['1RK', '1BHK', '2BHK', '3BHK'];

export const finishes = ['Unfurnished', 'Semi-Furnished', 'Fully Furnished'];

export const areas = [
  'Wadgaon Sheri',
  'Viman Nagar',
  'Kharadi',
  'Chandan Nagar',
  'Lohegaon',
  'Mundhwa',
];

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export function normalizeDigits(value: string): string {
  return value.replace(/[०-९]/g, (ch) => {
    const idx = DEVANAGARI_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

export function sourceUrl(value: string) {
  try {
    const u = new URL(value.trim());
    if (
      u.protocol !== 'https:' ||
      !u.hostname.includes('.') ||
      u.username ||
      u.password
    )
      return '';
    u.hash = '';
    for (const key of [...u.searchParams.keys()])
      if (/^(utm_|fbclid|gclid)/i.test(key)) u.searchParams.delete(key);
    u.searchParams.sort();
    return u.href;
  } catch {
    return '';
  }
}

export function normalizeFurnishingValue(raw: string): string {
  const clean = raw.trim();
  if (finishes.includes(clean)) return clean;
  const low = clean.toLowerCase();
  if (!low) return '';
  if (
    /\b(fully\s*-?\s*furnished|full\s*furnished|well\s*furnished|complete\s*furnished|ff)\b/.test(
      low,
    )
  )
    return 'Fully Furnished';
  if (/\b(semi\s*-?\s*furnished|semifurnished|sf)\b/.test(low))
    return 'Semi-Furnished';
  if (/\b(un\s*-?\s*furnished|non\s*-?\s*furnished|uf)\b/.test(low))
    return 'Unfurnished';
  return '';
}

export function normalizePropertyTypeValue(raw: string): string {
  const compact = normalizeDigits(raw)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');
  if (types.includes(compact)) return compact;
  return '';
}

export function lead(raw: Record<string, unknown>): Lead {
  const item = Object.fromEntries(
    columns.map((k) => [
      k,
      String(raw[k] ?? '')
        .trim()
        .slice(0, k === 'source' ? 2048 : 180),
    ]),
  ) as Lead;
  item.source = sourceUrl(item.source);
  item.mobile = normalizeDigits(item.mobile)
    .replace(/[ ().\-]/g, '')
    .replace(/^0+(?=[6-9]\d{9}$)/, '')
    .replace(/^\+?91(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(item.mobile)) item.mobile = '';
  for (const key of ['rent', 'deposit', 'brokerage'] as const)
    item[key] = normalizeDigits(item[key]).replace(/[₹, ]/g, '');
  item.baths = normalizeDigits(item.baths).replace(/[^\d]/g, '');
  item.balconies = normalizeDigits(item.balconies).replace(/[^\d]/g, '');
  item.type = normalizePropertyTypeValue(item.type);
  item.furnishing = normalizeFurnishingValue(item.furnishing);
  return item;
}

export function fingerprint(l: Lead) {
  return [
    l.location,
    l.society,
    l.type,
    l.rent,
    l.floor,
    l.name || l.mobile || (l.society && l.floor ? '' : l.source),
  ]
    .map((s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
    .join('|');
}

export function valid(l: Lead) {
  const trimmedSource = l.source.trim();
  return !!(
    (!trimmedSource || sourceUrl(trimmedSource)) &&
    l.name.trim().length >= 2 &&
    l.location.trim().length >= 2 &&
    l.available.trim() &&
    /^[6-9]\d{9}$/.test(l.mobile) &&
    types.includes(l.type) &&
    finishes.includes(l.furnishing) &&
    [l.rent, l.deposit, l.brokerage, l.baths, l.balconies].every((v) =>
      /^\d+$/.test(v),
    ) &&
    +l.rent >= 1000 &&
    +l.rent <= 500000 &&
    +l.deposit <= 5000000 &&
    +l.brokerage <= 1000000 &&
    +l.baths >= 1 &&
    +l.baths <= 10 &&
    +l.balconies <= 10
  );
}

export function hasMinimumImportData(l: Lead): boolean {
  return Boolean(
    l.location.trim() ||
      l.society.trim() ||
      l.type.trim() ||
      l.rent.trim() ||
      l.mobile.trim() ||
      l.name.trim() ||
      l.source.trim(),
  );
}

export function getMissingRequiredFields(
  l: Lead,
): Array<{ key: (typeof columns)[number]; label: string }> {
  const missing: Array<{ key: (typeof columns)[number]; label: string }> = [];
  if (l.location.trim().length < 2)
    missing.push({ key: 'location', label: 'Location' });
  if (!types.includes(l.type))
    missing.push({ key: 'type', label: 'Flat type' });
  if (!/^\d+$/.test(l.rent) || +l.rent < 1000 || +l.rent > 500000)
    missing.push({ key: 'rent', label: 'Rent' });
  if (!/^\d+$/.test(l.deposit) || +l.deposit > 5000000)
    missing.push({ key: 'deposit', label: 'Deposit' });
  if (!finishes.includes(l.furnishing))
    missing.push({ key: 'furnishing', label: 'Furnishing' });
  if (l.name.trim().length < 2)
    missing.push({ key: 'name', label: 'Owner name' });
  if (!/^[6-9]\d{9}$/.test(l.mobile))
    missing.push({ key: 'mobile', label: 'Mobile' });
  if (!l.available.trim())
    missing.push({ key: 'available', label: 'Available from' });
  if (!/^\d+$/.test(l.baths) || +l.baths < 1 || +l.baths > 10)
    missing.push({ key: 'baths', label: 'Bathrooms' });
  if (!/^\d+$/.test(l.balconies) || +l.balconies > 10)
    missing.push({ key: 'balconies', label: 'Balconies' });
  if (!/^\d+$/.test(l.brokerage) || +l.brokerage > 1000000)
    missing.push({ key: 'brokerage', label: 'Brokerage' });
  if (l.source.trim() && !sourceUrl(l.source))
    missing.push({ key: 'source', label: 'Valid HTTPS Source URL' });
  return missing;
}

export function parseResults(candidate: any) {
  const meta = candidate?.groundingMetadata;
  const rows: Lead[] = [];
  const keys = columns.slice(0, 15);
  for (const part of candidate?.content?.parts ?? []) {
    for (const line of String(part.text ?? '').split('\n')) {
      const cells = line
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((v) => (v.trim() === '?' ? '' : v.trim()));
      if (cells.length !== keys.length) continue;
      const support = meta?.groundingSupports?.find((s: any) => {
        const t = s.segment?.text?.trim();
        return (
          t &&
          !t.trim().includes('\n') &&
          t.length >= 12 &&
          (line.includes(t) || t.includes(line)) &&
          s.groundingChunkIndices?.length
        );
      });
      const source =
        meta?.groundingChunks?.[support?.groundingChunkIndices?.[0]]?.web?.uri;
      const l = lead({
        ...Object.fromEntries(keys.map((k, i) => [k, cells[i]])),
        source,
      });
      if (
        l.source &&
        l.type &&
        areas.some((a) => l.location.toLowerCase().includes(a.toLowerCase())) &&
        /^\d+$/.test(l.rent) &&
        +l.rent >= 1000
      )
        rows.push(l);
    }
  }
  return rows.slice(0, 20);
}
