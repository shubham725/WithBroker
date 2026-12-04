import { verifySoleAdminFirebaseToken } from '../../src/lib/adminAiPropertyChat.ts';
import {
  getCrmIntegrationStatus,
  sendTelegramAdminAlert,
  testTelegramBotConnection,
  testWhatsAppCloudConnection,
} from '../../src/lib/crmServer.ts';

export default async function handler(req: any, res: any) {
  const authCheck = await verifySoleAdminFirebaseToken(req.headers?.authorization);
  if (authCheck.ok === false) {
    return res.status(authCheck.status).json({ error: authCheck.error });
  }

  res.setHeader('Cache-Control', 'no-store');
  const action = String(req.query?.action || req.body?.action || 'status');

  if (req.method === 'GET' || action === 'status') {
    return res.status(200).json(getCrmIntegrationStatus());
  }

  if (req.method === 'POST' && action === 'test-telegram') {
    const result = await testTelegramBotConnection();
    return res.status(200).json(result);
  }

  if (req.method === 'POST' && action === 'test-whatsapp') {
    const result = await testWhatsAppCloudConnection();
    return res.status(200).json(result);
  }

  if (req.method === 'POST' && action === 'notify-telegram') {
    const text = String(req.body?.message || '').trim();
    if (!text) return res.status(400).json({ error: 'Message text is required.' });
    const result = await sendTelegramAdminAlert(text);
    return res.status(200).json(result);
  }

  return res.status(400).json({ error: 'Unsupported CRM integration action.' });
}
