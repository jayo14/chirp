import { WASocket } from '@whiskeysockets/baileys';
import pino from 'pino';
import axios from 'axios';
import { CONFIG } from './config.js';
import { recall, remember, resolveRecipient } from './chat-memory.js';
import { SendButtonsMessageRequest, SendMediaMessageRequest, SendMessageResponse, SendTextMessageRequest } from './types.js';

const logger = pino({ level: CONFIG.logLevel });

/** The same text to the same chat within this window is one message, however many addresses it was sent to. */
const DUPLICATE_WINDOW_MS = 20_000;

const documentType = (name?: string) => {
  if (name?.endsWith('.pdf')) return 'application/pdf';
  if (name?.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return 'application/octet-stream';
};

export class MessageSender {
  private getSocket: () => WASocket | null;
  private recentSends = new Map<string, number>();

  /**
   * An admin can be registered under both a phone number and a privacy id (@lid); both resolve to one chat, so every
   * card and alert arrived twice. True when this exact text already went to this chat a moment ago.
   */
  private isDuplicateSend(to: string, text: string, now = Date.now()): boolean {
    for (const [key, at] of this.recentSends) if (now - at > DUPLICATE_WINDOW_MS) this.recentSends.delete(key);
    const key = `${to}\u0000${text}`;
    if (this.recentSends.has(key)) return true;
    this.recentSends.set(key, now);
    return false;
  }

  constructor(socketGetter: () => WASocket | null) {
    this.getSocket = socketGetter;
  }

  /** The message to quote: the real one when remembered, otherwise a stand-in built from the text we were given. */
  private quotedMessage(socket: WASocket, chat: string, id?: string, text?: string): any | undefined {
    if (!id) return undefined;
    const known = recall(id);
    if (known) return known;
    if (!text) return undefined;
    const me = (socket.user?.id || '').replace(/:\d+@/, '@');
    return {
      key: { remoteJid: chat, id, fromMe: true, participant: chat.endsWith('@g.us') ? me : undefined },
      message: { conversation: text },
    };
  }

  public async sendText(req: SendTextMessageRequest): Promise<SendMessageResponse> {
    const socket = this.getSocket();
    if (!socket) {
      return { success: false, error: 'WhatsApp socket not connected' };
    }

    try {
      const to = resolveRecipient(req.to);
      if (this.isDuplicateSend(to, req.text)) {
        logger.info({ to }, 'Skipped duplicate text message');
        return { success: true };
      }
      const options: any = {};
      const quoted = this.quotedMessage(socket, to, req.quotedMessageId, req.quotedText);
      if (quoted) options.quoted = quoted;

      const content: any = { text: req.text };
      if (req.mentions?.length) content.mentions = req.mentions;
      const sent = await socket.sendMessage(to, content, options);
      remember(sent);
      const messageId = sent?.key?.id;

      logger.info({ to, messageId }, 'Sent text message');
      return { success: true, messageId: messageId || undefined };
    } catch (err: any) {
      logger.error({ to: req.to, error: err.message }, 'Failed to send text message');
      return { success: false, error: err.message };
    }
  }

  public async sendButtons(req: SendButtonsMessageRequest): Promise<SendMessageResponse> {
    const socket = this.getSocket();
    if (!socket) {
      return { success: false, error: 'WhatsApp socket not connected' };
    }

    try {
      const to = resolveRecipient(req.to);
      const options: any = {};
      const quoted = this.quotedMessage(socket, to, req.quotedMessageId);
      if (quoted) options.quoted = quoted;

      const buttons = req.buttons.slice(0, 3).map((b) => ({
        buttonId: b.id,
        buttonText: { displayText: b.text },
        type: 1, // reply button
      }));

      const sent = await socket.sendMessage(to, {
        text: req.text,
        buttons,
      } as any, options);
      remember(sent);
      const messageId = sent?.key?.id;

      logger.info({ to, messageId, buttonCount: buttons.length }, 'Sent interactive buttons');
      return { success: true, messageId: messageId || undefined };
    } catch (err: any) {
      logger.error({ to: req.to, error: err.message }, 'Failed to send interactive buttons');
      return { success: false, error: err.message };
    }
  }

  public async sendMedia(req: SendMediaMessageRequest): Promise<SendMessageResponse> {
    const socket = this.getSocket();
    if (!socket) {
      return { success: false, error: 'WhatsApp socket not connected' };
    }

    try {
      let buffer: Buffer;

      if (req.mediaBase64) {
        buffer = Buffer.from(req.mediaBase64, 'base64');
      } else if (req.mediaUrl) {
        const response = await axios.get(req.mediaUrl, { responseType: 'arraybuffer' });
        buffer = Buffer.from(response.data);
      } else {
        return { success: false, error: 'No media content provided (url or base64 required)' };
      }

      let sent: any;
      req.to = resolveRecipient(req.to);

      if (req.mediaType === 'image') {
        sent = await socket.sendMessage(req.to, {
          image: buffer,
          caption: req.caption,
        });
      } else {
        sent = await socket.sendMessage(req.to, {
          document: buffer,
          mimetype: documentType(req.fileName),
          fileName: req.fileName || 'attachment.pdf',
          caption: req.caption,
        });
      }

      remember(sent);
      const messageId = sent?.key?.id;
      logger.info({ to: req.to, messageId, mediaType: req.mediaType }, 'Sent media message');
      return { success: true, messageId: messageId || undefined };
    } catch (err: any) {
      logger.error({ to: req.to, error: err.message }, 'Failed to send media message');
      return { success: false, error: err.message };
    }
  }
}
