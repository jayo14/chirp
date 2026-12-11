import { WASocket } from '@whiskeysockets/baileys';
import pino from 'pino';
import axios from 'axios';
import { CONFIG } from './config.js';
import { QuoteCache } from './quote-cache.js';
import { SendQueue } from './send-queue.js';
import { isSafeMediaUrl } from './url-guard.js';
import { SendMediaMessageRequest, SendMessageResponse, SendTextMessageRequest } from './types.js';

const logger = pino({ level: CONFIG.logLevel });

export class MessageSender {
  private getSocket: () => WASocket | null;

  private quotes: QuoteCache;
  private queue = new SendQueue();

  constructor(socketGetter: () => WASocket | null, quotes: QuoteCache = new QuoteCache()) {
    this.getSocket = socketGetter;
    this.quotes = quotes;
  }

  public sendText(req: SendTextMessageRequest): Promise<SendMessageResponse> {
    return this.queue.run(() => this.doSendText(req));
  }

  public sendMedia(req: SendMediaMessageRequest): Promise<SendMessageResponse> {
    return this.queue.run(() => this.doSendMedia(req));
  }

  private async doSendText(req: SendTextMessageRequest): Promise<SendMessageResponse> {
    const socket = this.getSocket();
    if (!socket) {
      return { success: false, error: 'WhatsApp socket not connected' };
    }

    try {
      const quoted = this.quotes.get(req.quotedMessageId);
      const options: any = quoted ? { quoted } : {};

      const sent = await socket.sendMessage(req.to, { text: req.text }, options);
      const messageId = sent?.key?.id;

      logger.info({ to: req.to, messageId }, 'Sent text message');
      return { success: true, messageId: messageId || undefined };
    } catch (err: any) {
      logger.error({ to: req.to, error: err.message }, 'Failed to send text message');
      return { success: false, error: err.message };
    }
  }

  private async doSendMedia(req: SendMediaMessageRequest): Promise<SendMessageResponse> {
    const socket = this.getSocket();
    if (!socket) {
      return { success: false, error: 'WhatsApp socket not connected' };
    }

    try {
      const quoted = this.quotes.get(req.quotedMessageId);
      let buffer: Buffer;

      if (req.mediaBase64) {
        buffer = Buffer.from(req.mediaBase64, 'base64');
      } else if (req.mediaUrl) {
        if (!isSafeMediaUrl(req.mediaUrl)) {
          return { success: false, error: 'mediaUrl is not an allowed public http(s) URL' };
        }
        const response = await axios.get(req.mediaUrl, {
          responseType: 'arraybuffer',
          timeout: 20000,
          maxContentLength: 25 * 1024 * 1024,
          maxRedirects: 0,
        });
        buffer = Buffer.from(response.data);
      } else {
        return { success: false, error: 'No media content provided (url or base64 required)' };
      }

      let sent: any;

      if (req.mediaType === 'image') {
        sent = await socket.sendMessage(req.to, {
          image: buffer,
          caption: req.caption,
        }, quoted ? { quoted } : {});
      } else {
        sent = await socket.sendMessage(req.to, {
          document: buffer,
          mimetype: req.fileName?.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream',
          fileName: req.fileName || 'attachment.pdf',
          caption: req.caption,
        }, quoted ? { quoted } : {});
      }

      const messageId = sent?.key?.id;
      logger.info({ to: req.to, messageId, mediaType: req.mediaType }, 'Sent media message');
      return { success: true, messageId: messageId || undefined };
    } catch (err: any) {
      logger.error({ to: req.to, error: err.message }, 'Failed to send media message');
      return { success: false, error: err.message };
    }
  }
}
