import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  WASocket,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import qrcode from 'qrcode-terminal';
import pino from 'pino';
import fs from 'fs';
import { CONFIG } from './config.js';
import { GatewayStatus } from './types.js';
import { MessageHandler } from './message-handler.js';
import { authBackup } from './auth-backup.js';

const logger = pino({ level: CONFIG.logLevel });

export class WhatsAppConnection {
  private socket: WASocket | null = null;
  private messageHandler: MessageHandler;
  private currentStatus: GatewayStatus = {
    status: 'disconnected',
    connectedPhone: null,
    qrCode: null,
    uptime: 0,
  };
  private startTime: number = Date.now();
  private reconnectAttempts = 0;
  private maxReconnectDelay = 30000;
  private reconnectTimer: NodeJS.Timeout | null = null;

  constructor(messageHandler: MessageHandler) {
    this.messageHandler = messageHandler;
  }

  public getSocket(): WASocket | null {
    return this.socket;
  }

  public getStatus(): GatewayStatus {
    return {
      ...this.currentStatus,
      uptime: Math.floor((Date.now() - this.startTime) / 1000),
    };
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private removeAuthState(): void {
    try {
      if (fs.existsSync(CONFIG.authDir)) fs.rmSync(CONFIG.authDir, { recursive: true, force: true });
      authBackup.forget();
    } catch (err: any) {
      logger.warn({ error: err.message }, 'Failed to remove auth directory');
    }
  }

  /** Drop the current socket and reconnect with the saved login (no new QR needed). */
  public async restart(): Promise<void> {
    logger.info('Manual reconnect requested');
    this.reconnectAttempts = 0;
    const socket = this.socket;
    if (socket) {
      socket.end(new Error('manual restart')); // the close handler reconnects
      return;
    }
    await this.connect();
  }

  /** Log the linked device out of WhatsApp, forget the login and start a fresh QR session. */
  public async unlink(): Promise<void> {
    logger.warn('Manual unlink requested');
    const socket = this.socket;
    if (socket) {
      try {
        await socket.logout(); // the close handler clears credentials and starts a new QR session
        return;
      } catch (err: any) {
        logger.warn({ error: err.message }, 'logout failed; clearing credentials locally');
        socket.end(undefined);
      }
    }
    this.clearReconnectTimer();
    this.socket = null;
    this.removeAuthState();
    this.currentStatus = { ...this.currentStatus, status: 'disconnected', connectedPhone: null, qrCode: null };
    this.reconnectAttempts = 0;
    await this.connect();
  }

  public async connect(): Promise<void> {
    this.clearReconnectTimer();
    await authBackup.restoreIfMissing(); // new or rebuilt server: bring the login back before connecting
    authBackup.start();
    if (!fs.existsSync(CONFIG.authDir)) {
      fs.mkdirSync(CONFIG.authDir, { recursive: true });
    }

    this.currentStatus.status = 'connecting';
    logger.info('Initializing Baileys WhatsApp connection...');

    const { state, saveCreds } = await useMultiFileAuthState(CONFIG.authDir);
    const { version } = await fetchLatestBaileysVersion();

    const socket = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
      logger: pino({ level: 'warn' }) as any,
      browser: ['Chirp Academic Bot', 'Chrome', '1.0.0'],
      syncFullHistory: false,
    });

    this.socket = socket;

    socket.ev.on('creds.update', saveCreds);

    socket.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        this.currentStatus.qrCode = qr;
        this.currentStatus.status = 'qr_ready';
        logger.info('Scan QR Code to authenticate WhatsApp session:');
        qrcode.generate(qr, { small: true });
      }

      if (connection === 'close') {
        const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        this.currentStatus.status = 'disconnected';
        this.currentStatus.connectedPhone = null;
        this.socket = null;

        logger.warn(
          { statusCode, shouldReconnect },
          'WhatsApp connection closed'
        );

        if (shouldReconnect) {
          this.reconnectAttempts++;
          const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), this.maxReconnectDelay);
          logger.info(`Reconnecting in ${delay / 1000} seconds... (attempt ${this.reconnectAttempts})`);
          this.reconnectTimer = setTimeout(() => this.connect(), delay);
        } else {
          this.currentStatus.status = 'logged_out';
          this.currentStatus.qrCode = null;
          logger.error('WhatsApp session logged out. Clearing stale auth credentials and generating new QR session.');
          try {
            if (fs.existsSync(CONFIG.authDir)) {
              fs.rmSync(CONFIG.authDir, { recursive: true, force: true });
            }
            authBackup.forget();
          } catch (cleanErr: any) {
            logger.warn({ error: cleanErr.message }, 'Failed to remove stale auth directory');
          }
          this.reconnectAttempts = 0;
          this.reconnectTimer = setTimeout(() => this.connect(), 2000);
        }
      } else if (connection === 'open') {
        this.reconnectAttempts = 0;
        this.currentStatus.status = 'connected';
        this.currentStatus.qrCode = null;
        this.currentStatus.connectedPhone = socket.user?.id || null;
        logger.info(
          { user: socket.user },
          'WhatsApp connection established successfully!'
        );
      }
    });

    socket.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;

      for (const msg of messages) {
        try {
          await this.messageHandler.handleMessage(msg);
          // Blue ticks for private chats once Chirp has taken the message in. WhatsApp only shows them to people
          // who have read receipts switched on, and never in groups here, so nobody's privacy setting is bypassed.
          const chat = msg.key?.remoteJid;
          if (chat && !msg.key.fromMe && !chat.endsWith('@g.us') && chat !== 'status@broadcast') {
            await socket.readMessages([msg.key]).catch((e: any) => logger.warn({ error: e?.message }, 'Could not mark message as read'));
          }
        } catch (err: any) {
          logger.error({ error: err.message }, 'Error in message handler');
        }
      }
    });
  }
}
