import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config(); // fallback to local .env

const DEFAULT_WEBHOOK = 'http://localhost:8000/api/v1/webhook/whatsapp';
const AUTH_STATE_URL = (() => {
  const configured = process.env.BACKEND_AUTH_STATE_URL;
  if (configured === 'off') return '';
  return configured || (process.env.BACKEND_WEBHOOK_URL || DEFAULT_WEBHOOK).replace(/\/webhook\/whatsapp\/?$/, '/gateway/auth-state');
})();

export const CONFIG = {
  port: parseInt(process.env.GATEWAY_PORT || process.env.PORT || '3000', 10),
  backendWebhookUrl: process.env.BACKEND_WEBHOOK_URL || 'http://localhost:8000/api/v1/webhook/whatsapp',
  gatewaySecret: process.env.WHATSAPP_GATEWAY_SECRET || 'chirp-shared-gateway-secret-key-12345',
  qrPassword: process.env.GATEWAY_QR_PASSWORD || '',
  authDir: process.env.WHATSAPP_AUTH_DIR || path.resolve(process.cwd(), 'auth_info_baileys'),
  // Encrypted backup of the WhatsApp login, stored by the backend. Set BACKEND_AUTH_STATE_URL=off to disable.
  authStateUrl: AUTH_STATE_URL,
  // The backend may wait on AI retries and vision calls; a short timeout makes the gateway re-send duplicates.
  webhookTimeoutMs: parseInt(process.env.WEBHOOK_TIMEOUT_MS || '120000', 10),
  logLevel: process.env.LOG_LEVEL || 'info',
  // Larger attachments are not downloaded: they would exhaust a small server and the backend refuses them.
  maxMediaBytes: parseInt(process.env.MAX_MEDIA_BYTES || String(15 * 1024 * 1024), 10),
};
