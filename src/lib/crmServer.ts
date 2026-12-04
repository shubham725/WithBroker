import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { CrmIntegrationStatusSummary } from '../types/crm';

// In-memory replay deduplication caches (bounded to prevent memory growth)
const processedWhatsAppMsgIds = new Set<string>();
const processedTelegramUpdateIds = new Set<number>();
const MAX_DEDUP_SIZE = 2000;

function trackDedup<T>(set: Set<T>, key: T): boolean {
  if (set.has(key)) return false;
  if (set.size >= MAX_DEDUP_SIZE) {
    const first = set.values().next().value;
    if (first !== undefined) set.delete(first);
  }
  set.add(key);
  return true;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyWhatsAppHubSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  appSecret: string | undefined
): boolean {
  if (!appSecret || !signatureHeader) return false;
  const trimmed = signatureHeader.trim();
  if (!trimmed.startsWith('sha256=')) return false;
  const expected =
    'sha256=' +
    crypto
      .createHmac('sha256', appSecret)
      .update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody)
      .digest('hex');
  return timingSafeStringEqual(trimmed, expected);
}

export function verifyTelegramSecretHeader(
  headerValue: string | undefined,
  expectedSecret: string | undefined
): boolean {
  if (!expectedSecret || !headerValue) return false;
  return timingSafeStringEqual(headerValue.trim(), expectedSecret.trim());
}

export function verifyCronSecret(
  authHeader: string | undefined,
  expectedSecret: string | undefined
): boolean {
  if (!expectedSecret || !authHeader) return false;
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : authHeader.trim();
  return timingSafeStringEqual(token, expectedSecret.trim());
}

export function getCrmIntegrationStatus(): CrmIntegrationStatusSummary {
  const waToken = Boolean(process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim());
  const waPhoneId = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
  const waVerify = Boolean(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim());
  const waSecret = Boolean(process.env.WHATSAPP_APP_SECRET?.trim());
  const waAll = waToken && waPhoneId && waVerify && waSecret;

  const tgToken = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
  const tgSecret = Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim());
  const tgAdminIds = (process.env.TELEGRAM_ADMIN_CHAT_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^-?\d+$/.test(s));

  const hasCronSecret = Boolean(process.env.CRM_CRON_SECRET?.trim());

  return {
    whatsappModeA: {
      status: 'Connected',
      number: '+91 9834626078',
    },
    whatsappModeB: {
      status: waAll ? 'Connected' : 'Not configured',
      hasAccessToken: waToken,
      hasPhoneNumberId: waPhoneId,
      hasVerifyToken: waVerify,
      hasAppSecret: waSecret,
      webhookPath: '/api/webhooks/whatsapp',
    },
    telegramBot: {
      status: tgToken && tgSecret ? 'Connected' : 'Not configured',
      hasBotToken: tgToken,
      hasWebhookSecret: tgSecret,
      adminChatCount: tgAdminIds.length,
      webhookPath: '/api/webhooks/telegram',
    },
    cronEndpoint: {
      status: hasCronSecret ? 'Connected' : 'Not configured',
      hasCronSecret,
      endpointPath: '/api/crm/cron/daily-summary',
    },
  };
}

// ─── Meta WhatsApp Cloud API Webhook Parser ───────────────────────────────────

export interface ParsedWhatsAppInbound {
  providerMessageId: string;
  fromPhone: string;
  senderName: string;
  body: string;
  isOptOut: boolean;
  propertyCode: string;
  duplicate: boolean;
}

const OPT_OUT_REGEX = /^(stop|unsubscribe|opt\s*out|cancel\s*alerts)$/i;
const PROPERTY_CODE_REGEX = /\bWB-(?:RM-)?\d{4,8}\b/i;

export function parseWhatsAppCloudWebhook(payload: unknown): ParsedWhatsAppInbound[] {
  const results: ParsedWhatsAppInbound[] = [];
  if (!payload || typeof payload !== 'object') return results;
  const entries = (payload as { entry?: unknown[] }).entry;
  if (!Array.isArray(entries)) return results;

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] })?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> })?.value;
      if (!value || !Array.isArray(value.messages)) continue;
      const contacts = Array.isArray(value.contacts)
        ? (value.contacts as Array<{ wa_id?: string; profile?: { name?: string } }>)
        : [];
      for (const rawMsg of value.messages as Array<Record<string, unknown>>) {
        const msgId = String(rawMsg.id || '').trim();
        if (!msgId) continue;
        const isFresh = trackDedup(processedWhatsAppMsgIds, msgId);
        const from = String(rawMsg.from || '').replace(/\D/g, '');
        const matchedContact = contacts.find((c) => c.wa_id === from);
        const senderName = matchedContact?.profile?.name?.trim() || `WhatsApp ${from.slice(-4)}`;
        const textObj = rawMsg.text as { body?: string } | undefined;
        const body = String(textObj?.body || `[${String(rawMsg.type || 'message')}]`).trim().slice(0, 1000);
        const codeMatch = body.match(PROPERTY_CODE_REGEX);

        results.push({
          providerMessageId: msgId,
          fromPhone: from,
          senderName,
          body,
          isOptOut: OPT_OUT_REGEX.test(body),
          propertyCode: codeMatch ? codeMatch[0].toUpperCase() : '',
          duplicate: !isFresh,
        });
      }
    }
  }
  return results;
}

// ─── Telegram Bot Command Processor & Outbound API ────────────────────────────

export interface TelegramReplyPlan {
  replyText: string;
  enquiryType?: 'Tenant' | 'Property Owner' | 'Roommate Seeker' | 'General Enquiry';
  isOptOut?: boolean;
}

export function buildTelegramBotReply(rawText: string): TelegramReplyPlan {
  const text = String(rawText || '').trim();
  const cmd = text.split(/\s+/)[0]?.toLowerCase() || '';

  switch (cmd) {
    case '/start':
      return {
        replyText:
          'Welcome to WithBroker Pune (RENT • SEARCH • CONNECT)!\n\nChoose an option:\n• /findflat — Looking for a 1RK/1BHK/2BHK/3BHK flat\n• /findroom — Looking for a room or shared stay\n• /roommate — Find or post a roommate vacancy\n• /listproperty — List your Pune rental flat free\n• /status — Check your enquiry status\n• /help — Contact helpdesk\n\nOr reply with your preferred Pune area, flat type, budget, and 10-digit mobile number!',
      };
    case '/help':
      return {
        replyText:
          'WithBroker Pune Helpdesk:\nWebsite: https://www.withbrokers.in/\nWhatsApp: +91 9834626078\nCommands: /findflat, /findroom, /roommate, /listproperty, /status, /stop',
      };
    case '/findflat':
      return {
        enquiryType: 'Tenant',
        replyText:
          'To find verified Pune flats, reply in one message with:\nArea (e.g., Viman Nagar / Kharadi / Baner), Flat Type (1RK/1BHK/2BHK), Max Monthly Rent, Move-in Date, and your 10-digit mobile number.',
      };
    case '/findroom':
      return {
        enquiryType: 'Roommate Seeker',
        replyText:
          'Looking for a room in Pune? Reply with your preferred area, budget per person, Male/Female preference, move-in date, and your 10-digit mobile number.',
      };
    case '/roommate':
      return {
        enquiryType: 'Roommate Seeker',
        replyText:
          'Explore Roommate Connect at https://www.withbrokers.in/roommates-in-pune or reply here with your area, rent share, and 10-digit mobile number so our team can help match you.',
      };
    case '/listproperty':
      return {
        enquiryType: 'Property Owner',
        replyText:
          'List your Pune flat free at https://www.withbrokers.in/list-your-property-in-pune or share your flat type, locality, monthly rent, deposit, and mobile number here.',
      };
    case '/status':
      return {
        replyText:
          'Our WithBroker Pune team reviews all enquiries daily. Share your 10-digit mobile number or contact us on WhatsApp (+91 9834626078) for a live update.',
      };
    case '/stop':
      return {
        isOptOut: true,
        replyText:
          'You have opted out of WithBroker Telegram updates. You can message /start anytime if you want to reconnect.',
      };
    default:
      return {
        enquiryType: 'General Enquiry',
        replyText:
          'Thank you for messaging WithBroker Pune! Our team has logged your message. For faster matching, include your preferred Pune area, budget, and 10-digit mobile number — or browse verified flats at https://www.withbrokers.in/',
      };
  }
}

export function isFreshTelegramUpdate(updateId: number): boolean {
  if (!Number.isFinite(updateId)) return false;
  return trackDedup(processedTelegramUpdateIds, updateId);
}

export async function sendTelegramMessage(
  chatId: string | number,
  text: string
): Promise<{ ok: boolean; notConfigured?: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return { ok: false, notConfigured: true, error: 'TELEGRAM_BOT_TOKEN is not configured.' };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: true,
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!resp.ok || !json.ok) {
      return { ok: false, error: json.description || `Telegram API error (${resp.status})` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Telegram request failed' };
  }
}

export async function sendTelegramAdminAlert(
  text: string
): Promise<{ ok: boolean; sentCount: number; notConfigured?: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatIds = (process.env.TELEGRAM_ADMIN_CHAT_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^-?\d+$/.test(s));

  if (!token || chatIds.length === 0) {
    return {
      ok: false,
      sentCount: 0,
      notConfigured: true,
      error: 'Telegram Bot Token or TELEGRAM_ADMIN_CHAT_IDS not configured.',
    };
  }

  let sentCount = 0;
  let lastError = '';
  for (const chatId of chatIds) {
    const res = await sendTelegramMessage(chatId, text);
    if (res.ok) sentCount += 1;
    else lastError = res.error || 'Failed to send';
  }
  return {
    ok: sentCount > 0,
    sentCount,
    error: sentCount > 0 ? undefined : lastError,
  };
}

export async function testTelegramBotConnection(): Promise<{
  ok: boolean;
  status: string;
  botUsername?: string;
  error?: string;
}> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return { ok: false, status: 'Not configured', error: 'Set TELEGRAM_BOT_TOKEN in server environment variables.' };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const json = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { username?: string };
      description?: string;
    };
    if (!resp.ok || !json.ok) {
      return { ok: false, status: 'Error', error: json.description || `HTTP ${resp.status}` };
    }
    return { ok: true, status: 'Connected', botUsername: json.result?.username };
  } catch (err) {
    return { ok: false, status: 'Error', error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function testWhatsAppCloudConnection(): Promise<{
  ok: boolean;
  status: string;
  displayPhoneNumber?: string;
  error?: string;
}> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneId) {
    return {
      ok: false,
      status: 'Not configured',
      error: 'Set WHATSAPP_CLOUD_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in server environment variables.',
    };
  }
  try {
    const resp = await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const json = (await resp.json().catch(() => ({}))) as {
      display_phone_number?: string;
      error?: { message?: string };
    };
    if (!resp.ok) {
      return {
        ok: false,
        status: 'Error',
        error: json.error?.message || `Meta Graph API returned HTTP ${resp.status}`,
      };
    }
    return {
      ok: true,
      status: 'Connected',
      displayPhoneNumber: json.display_phone_number,
    };
  } catch (err) {
    return { ok: false, status: 'Error', error: err instanceof Error ? err.message : 'Network error' };
  }
}

// ─── Persist Verified Webhook Lead Into Firestore crm_public_enquiries ────────

function readFirebaseConfig(): { projectId: string; firestoreDatabaseId: string } | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (!parsed.projectId) return null;
    return {
      projectId: parsed.projectId,
      firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
    };
  } catch {
    return null;
  }
}

export async function persistWebhookEnquiryToFirestore(input: {
  name: string;
  phone: string;
  enquiryType: 'Tenant' | 'Property Owner' | 'Broker' | 'Roommate Seeker' | 'General Enquiry';
  message: string;
  propertyCode?: string;
  sourceChannel: 'whatsapp_webhook' | 'telegram_webhook';
}): Promise<boolean> {
  const cfg = readFirebaseConfig();
  if (!cfg) return false;
  const digits = input.phone.replace(/\D/g, '');
  const phone10 = digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits.slice(-10);
  if (!/^[6-9]\d{9}$/.test(phone10)) {
    // Only valid 10-digit Indian numbers satisfy crm_public_enquiries schema
    return false;
  }

  const docId = `whk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/crm_public_enquiries?documentId=${encodeURIComponent(
    docId
  )}`;

  const nowIso = new Date().toISOString();
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          name: { stringValue: input.name.trim().slice(0, 100) || 'Inbound Lead' },
          phone: { stringValue: phone10 },
          whatsapp: { stringValue: phone10 },
          enquiryType: { stringValue: input.enquiryType },
          preferredLocation: { stringValue: '' },
          propertyType: { stringValue: '' },
          budgetMax: { nullValue: null },
          moveInDate: { stringValue: '' },
          propertyCode: { stringValue: (input.propertyCode || '').slice(0, 32) },
          message: { stringValue: input.message.slice(0, 1000) },
          sourcePage: { stringValue: `/${input.sourceChannel}` },
          utmSource: { stringValue: input.sourceChannel },
          utmMedium: { stringValue: 'webhook' },
          utmCampaign: { stringValue: '' },
          status: { stringValue: 'new' },
          convertedLeadId: { stringValue: '' },
          createdAt: { timestampValue: nowIso },
        },
      }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}
