import { summariseGroups } from './message-utils.js';
import crypto from 'crypto';
import express, { Request, Response, NextFunction } from 'express';
import pino from 'pino';
import QRCode from 'qrcode';
import { CONFIG } from './config.js';
import { WebhookClient } from './webhook-client.js';
import { MessageHandler } from './message-handler.js';
import { WhatsAppConnection } from './connection.js';
import { MessageSender } from './sender.js';
import { SendButtonsMessageRequest, SendMediaMessageRequest, SendTextMessageRequest } from './types.js';

const logger = pino({ level: CONFIG.logLevel });
const app = express();

// Parsed only after the caller has authenticated, so strangers cannot make the gateway buffer large bodies.
const json = express.json({ limit: '25mb' });

const webhookClient = new WebhookClient();
const messageHandler = new MessageHandler(webhookClient);
const connection = new WhatsAppConnection(messageHandler);
const sender = new MessageSender(() => connection.getSocket());

// Authentication middleware for incoming requests from backend
const authMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const secret = req.headers['x-gateway-secret'];
  if (typeof secret !== 'string' || !secret) {
    res.status(401).json({ error: 'Unauthorized: Invalid or missing X-Gateway-Secret' });
    return;
  }

  const provided = Buffer.from(secret, 'utf8');
  const expected = Buffer.from(CONFIG.gatewaySecret, 'utf8');
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    res.status(401).json({ error: 'Unauthorized: Invalid or missing X-Gateway-Secret' });
    return;
  }
  next();
};

// The QR code can link the entire WhatsApp account, so require gateway credentials
// for both its HTML page and the QR/status data it requests.
const operatorAuth = (req: Request, res: Response, next: NextFunction): void => {
  const authorization = req.headers.authorization;
  const basicToken = authorization?.startsWith('Basic ') ? authorization.slice(6) : '';
  let basicValid = false;
  try {
    const decoded = Buffer.from(basicToken, 'base64').toString('utf8');
    const separator = decoded.indexOf(':');
    const username = separator >= 0 ? decoded.slice(0, separator) : '';
    const password = separator >= 0 ? decoded.slice(separator + 1) : '';
    const expected = Buffer.from(CONFIG.qrPassword, 'utf8');
    const provided = Buffer.from(password, 'utf8');
    basicValid = Boolean(CONFIG.qrPassword) && username === 'operator' && provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
  } catch {
    basicValid = false;
  }

  const gatewayHeader = req.headers['x-gateway-secret'];
  const headerValid = typeof gatewayHeader === 'string' && (() => {
    const provided = Buffer.from(gatewayHeader, 'utf8');
    const expected = Buffer.from(CONFIG.gatewaySecret, 'utf8');
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
  })();

  if (!basicValid && !headerValid) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Chirp WhatsApp Gateway"');
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
};

// Health and status endpoints
app.get('/health', (_req: Request, res: Response) => {
  const status = connection.getStatus();
  res.json({
    status: 'ok',
    gateway: { status: status.status },
  });
});

app.get('/status', operatorAuth, (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  res.json(connection.getStatus());
});

// QR code display endpoints (UI-friendly WhatsApp linking)
app.get('/qr.png', operatorAuth, (_req: Request, res: Response) => {
  const status = connection.getStatus();
  if (!status.qrCode) {
    res.status(404).json({ error: 'No QR code available' });
    return;
  }
  QRCode.toBuffer(status.qrCode, { type: 'png', width: 440, margin: 2 }, (err, buffer) => {
    if (err) {
      res.status(500).json({ error: 'Failed to generate QR image' });
      return;
    }
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(buffer);
  });
});

const QR_PAGE = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Chirp WhatsApp - Link Device</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #0f172a; color: #f8fafc; display: flex; flex-direction: column; align-items: center; min-height: 100vh; margin: 0; padding: 2rem 1rem; }
    .card { background: #1e293b; border-radius: 16px; padding: 2.5rem 2rem; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5); max-width: 420px; width: 100%; text-align: center; }
    h1 { margin: 0 0 0.75rem; font-size: 1.5rem; color: #22d3ee; letter-spacing: -0.02em; }
    p.sub { margin: 0 0 1.5rem; font-size: 0.95rem; color: #94a3b8; line-height: 1.5; }
    .status { display: inline-block; margin-bottom: 1.25rem; padding: 0.5rem 1rem; border-radius: 999px; font-size: 0.85rem; font-weight: 600; background: #334155; }
    .qr-card { background: #ffffff; border-radius: 12px; padding: 1rem; margin: 0 auto 1.25rem; border: 1px solid #e2e8f0; }
    img.qr { display: block; margin: 0 auto; border-radius: 8px; max-width: 260px; width: 100%; height: auto; image-rendering: pixelated; }
    .hint { font-size: 0.85rem; color: #94a3b8; margin-top: 1rem; line-height: 1.4; }
    .connected { color: #22c55e; }
    .qr_ready { color: #f59e0b; }
    .disconnected { color: #ef4444; }
    .connecting { color: #fbbf24; }
  </style>
</head>
<body>
  <div class="card">
    <h1>🐤 Chirp WhatsApp</h1>
    <p class="sub">Link your WhatsApp account to connect Chirp to your class group.</p>
    <div class="status" id="status">Loading&hellip;</div>
    <div class="qr-card" id="qrCard">
      <p style="color:#94a3b8;font-size:0.9rem;">Waiting for QR code&hellip;</p>
    </div>
    <div class="hint" id="hint">Scanning for QR code&hellip;</div>
  </div>
  <script>
    async function poll() {
      try {
        const res = await fetch('/status', { cache: 'no-store' });
        const data = await res.json();
        const statusEl = document.getElementById('status');
        const qrCard = document.getElementById('qrCard');
        const hintEl = document.getElementById('hint');
        statusEl.textContent = 'Status: ' + data.status;
        statusEl.className = 'status ' + data.status;

        if (data.status === 'connected') {
          qrCard.innerHTML = '<p style="color:#22c55e;font-weight:600;">\u2705 WhatsApp connected</p><p style="font-size:0.8rem;color:#94a3b8;margin-top:0.5rem;">' + (data.connectedPhone || 'unknown') + '</p>';
          hintEl.textContent = 'You can close this page. Chirp is ready.';
          return;
        }
        if (data.qrCode) {
          qrCard.innerHTML = '<img class="qr" src="/qr.png?t=' + Date.now() + '" alt="WhatsApp QR Code">';
          hintEl.textContent = 'Open WhatsApp \u2192 Linked Devices \u2192 Link a Device, then scan the QR code above.';
        } else {
          qrCard.innerHTML = '<p style="color:#94a3b8;font-size:0.9rem;">No QR code available. Waiting for connection&hellip;</p>';
          hintEl.textContent = 'QR code will appear here when ready.';
        }
      } catch (e) {
        document.getElementById('hint').textContent = 'Error checking status. Refresh the page.';
      }
    }
    poll();
    setInterval(poll, 3000);
  </script>
</body>
</html>
`;

app.get('/qr', operatorAuth, (_req: Request, res: Response) => {
  res.set('Content-Type', 'text/html');
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.send(QR_PAGE);
});

app.get('/', operatorAuth, (_req: Request, res: Response) => {
  const status = connection.getStatus();
  if (status.status === 'connected') {
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'connected', phone: status.connectedPhone });
    return;
  }
  res.redirect('/qr');
});

// Outbound send endpoints
app.post('/send/text', authMiddleware, json, async (req: Request, res: Response) => {
  const body = req.body as SendTextMessageRequest;
  if (!body.to || !body.text) {
    res.status(400).json({ error: 'Missing required fields: to, text' });
    return;
  }

  const result = await sender.sendText(body);
  if (!result.success) {
    res.status(500).json(result);
    return;
  }
  res.json(result);
});

app.post('/send/buttons', authMiddleware, json, async (req: Request, res: Response) => {
  const body = req.body as SendButtonsMessageRequest;
  if (!body.to || !body.text || !body.buttons || body.buttons.length === 0) {
    res.status(400).json({ error: 'Missing required fields: to, text, buttons' });
    return;
  }

  const result = await sender.sendButtons(body);
  if (!result.success) {
    res.status(500).json(result);
    return;
  }
  res.json(result);
});

app.post('/send/media', authMiddleware, json, async (req: Request, res: Response) => {
  const body = req.body as SendMediaMessageRequest;
  if (!body.to || (!body.mediaUrl && !body.mediaBase64) || !body.mediaType) {
    res.status(400).json({ error: 'Missing required fields: to, mediaUrl/mediaBase64, mediaType' });
    return;
  }

  const result = await sender.sendMedia(body);
  if (!result.success) {
    res.status(500).json(result);
    return;
  }
  res.json(result);
});

// Groups the linked number is in, with their administrators (lets the backend recognise class admins)
app.get('/groups', authMiddleware, async (_req: Request, res: Response) => {
  const socket = connection.getSocket();
  if (!socket || connection.getStatus().status !== 'connected') {
    res.status(503).json({ error: 'WhatsApp is not connected' });
    return;
  }
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ groups: summariseGroups(await socket.groupFetchAllParticipating()) });
  } catch (err: any) {
    logger.warn({ error: err.message }, 'Could not list groups');
    res.status(502).json({ error: 'Could not list groups' });
  }
});

// Session control (used by the backend for the dashboard's reconnect / unlink buttons)
app.post('/session/restart', authMiddleware, async (_req: Request, res: Response) => {
  await connection.restart();
  res.json({ success: true });
});

app.post('/session/unlink', authMiddleware, async (_req: Request, res: Response) => {
  await connection.unlink();
  res.json({ success: true });
});

// Start Gateway
async function main() {
  app.listen(CONFIG.port, () => {
    logger.info(`WhatsApp Gateway API listening on port ${CONFIG.port}`);
  });

  // Start WhatsApp connection (only in production or when explicitly enabled; avoid connecting in purely mock/test environments)
  if (process.env.AUTO_CONNECT_WHATSAPP !== 'false') {
    connection.connect().catch((err) => {
      logger.error({ error: err.message }, 'Failed to initialize WhatsApp connection');
    });
  } else {
    logger.info('AUTO_CONNECT_WHATSAPP is disabled; running gateway API in standalone mode.');
  }
}

main().catch((err) => {
  logger.fatal({ error: err.message }, 'Fatal error during startup');
  process.exit(1);
});
