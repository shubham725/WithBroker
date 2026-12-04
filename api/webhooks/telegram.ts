import {
  buildTelegramBotReply,
  isFreshTelegramUpdate,
  persistWebhookEnquiryToFirestore,
  sendTelegramAdminAlert,
  sendTelegramMessage,
  verifyTelegramSecretHeader,
} from '../../src/lib/crmServer.ts';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!expectedSecret) {
    return res.status(503).json({ error: 'Telegram webhook is not configured.' });
  }

  const secretHeader = req.headers?.['x-telegram-bot-api-secret-token'] as string | undefined;
  if (!verifyTelegramSecretHeader(secretHeader, expectedSecret)) {
    return res.status(401).json({ error: 'Invalid Telegram webhook secret token.' });
  }

  const update = req.body || {};
  const updateId = Number(update.update_id);
  if (Number.isFinite(updateId) && !isFreshTelegramUpdate(updateId)) {
    return res.status(200).json({ ok: true, duplicate: true });
  }

  const message = update.message;
  const chatId = message?.chat?.id;
  const text = String(message?.text || '').trim();
  if (!chatId || !text) {
    return res.status(200).json({ ok: true, ignored: true });
  }

  const senderName =
    [message?.from?.first_name, message?.from?.last_name].filter(Boolean).join(' ').trim() ||
    message?.from?.username ||
    `Telegram ${chatId}`;

  const plan = buildTelegramBotReply(text);
  await sendTelegramMessage(chatId, plan.replyText);

  // Extract Indian mobile number if included in message to persist directly into CRM intake
  const phoneMatch = text.match(/(?:\+?91[\s-]?)?[6-9]\d{9}/);
  if (!plan.isOptOut && phoneMatch) {
    await persistWebhookEnquiryToFirestore({
      name: senderName,
      phone: phoneMatch[0],
      enquiryType: plan.enquiryType || 'General Enquiry',
      message: text,
      sourceChannel: 'telegram_webhook',
    });
  }

  if (!plan.isOptOut && !text.startsWith('/start') && !text.startsWith('/help')) {
    void sendTelegramAdminAlert(
      `New Telegram Bot Message\nFrom: ${senderName} (chat ${chatId})\nText: ${text}`
    );
  }

  return res.status(200).json({ ok: true });
}
