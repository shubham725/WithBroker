import {
  parseWhatsAppCloudWebhook,
  persistWebhookEnquiryToFirestore,
  sendTelegramAdminAlert,
  timingSafeStringEqual,
  verifyWhatsAppHubSignature,
} from '../../src/lib/crmServer.ts';

export default async function handler(req: any, res: any) {
  if (req.method === 'GET') {
    const verifyToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim();
    const mode = String(req.query?.['hub.mode'] || '');
    const token = String(req.query?.['hub.verify_token'] || '');
    const challenge = String(req.query?.['hub.challenge'] || '');
    if (!verifyToken) {
      return res.status(503).json({ error: 'WhatsApp Cloud API webhook is not configured.' });
    }
    if (mode === 'subscribe' && timingSafeStringEqual(token, verifyToken)) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: 'Invalid webhook verification token.' });
  }

  if (req.method === 'POST') {
    const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
    if (!appSecret) {
      return res.status(503).json({ error: 'WhatsApp Cloud API is not configured.' });
    }
    const rawBody =
      typeof req.rawBody === 'string' || Buffer.isBuffer(req.rawBody)
        ? req.rawBody
        : JSON.stringify(req.body || {});
    const sigHeader = req.headers?.['x-hub-signature-256'] as string | undefined;
    if (!verifyWhatsAppHubSignature(rawBody, sigHeader, appSecret)) {
      return res.status(401).json({ error: 'Invalid X-Hub-Signature-256 signature.' });
    }

    const inbound = parseWhatsAppCloudWebhook(req.body);
    let processed = 0;
    for (const msg of inbound) {
      if (msg.duplicate) continue;
      processed += 1;
      if (!msg.isOptOut) {
        await persistWebhookEnquiryToFirestore({
          name: msg.senderName,
          phone: msg.fromPhone,
          enquiryType: 'General Enquiry',
          message: msg.body,
          propertyCode: msg.propertyCode,
          sourceChannel: 'whatsapp_webhook',
        });
        void sendTelegramAdminAlert(
          `New WhatsApp Enquiry\nFrom: ${msg.senderName} (${msg.fromPhone})\n${msg.propertyCode ? `Property: ${msg.propertyCode}\n` : ''}Message: ${msg.body}`
        );
      }
    }
    return res.status(200).json({ ok: true, processed });
  }

  return res.status(405).json({ error: 'Method not allowed.' });
}
