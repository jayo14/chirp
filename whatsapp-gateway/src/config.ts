import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config(); // fallback to local .env

export const CONFIG = {
  port: parseInt(process.env.GATEWAY_PORT || process.env.PORT || '3000', 10),
  backendWebhookUrl: process.env.BACKEND_WEBHOOK_URL || 'http://localhost:8000/api/v1/webhook/whatsapp',
  gatewaySecret: process.env.WHATSAPP_GATEWAY_SECRET || '',
  qrPassword: process.env.GATEWAY_QR_PASSWORD || '',
  authDir: process.env.WHATSAPP_AUTH_DIR || path.resolve(process.cwd(), 'auth_info_baileys'),
  logLevel: process.env.LOG_LEVEL || 'info',
};

if (!CONFIG.gatewaySecret || CONFIG.gatewaySecret.length < 16) {
  throw new Error('WHATSAPP_GATEWAY_SECRET must be set to a random value of at least 16 characters');
}
