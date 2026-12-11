import axios from 'axios';
import pino from 'pino';
import { CONFIG } from './config.js';
import { IncomingWhatsAppMessage } from './types.js';
import { RetryQueue } from './retry-queue.js';

const logger = pino({ level: CONFIG.logLevel });

export class WebhookClient {
  private url: string;
  private secret: string;
  private retryQueue: RetryQueue<IncomingWhatsAppMessage>;

  constructor() {
    this.url = CONFIG.backendWebhookUrl;
    this.secret = CONFIG.gatewaySecret;
    this.retryQueue = new RetryQueue<IncomingWhatsAppMessage>(
      (payload) => this.attemptDelivery(payload, 1),
      { capacity: 100, maxAttempts: 8, baseDelayMs: 5000, maxDelayMs: 300000 },
      Date.now,
      (payload, reason) => logger.error({ messageId: payload.messageId, reason }, 'Dropping undeliverable webhook payload'),
    );
    this.retryQueue.start();
  }

  public async forwardMessage(payload: IncomingWhatsAppMessage): Promise<boolean> {
    const ok = await this.attemptDelivery(payload, 3);
    if (!ok) {
      // Backend may be restarting; keep the message and retry in the background.
      this.retryQueue.enqueue(payload);
      logger.warn({ messageId: payload.messageId, queued: this.retryQueue.size }, 'Queued webhook payload for retry');
    }
    return ok;
  }

  private async attemptDelivery(payload: IncomingWhatsAppMessage, maxRetries: number): Promise<boolean> {
    let attempt = 0;

    while (attempt < maxRetries) {
      attempt++;
      try {
        const response = await axios.post(this.url, payload, {
          headers: {
            'Content-Type': 'application/json',
            'X-Gateway-Secret': this.secret,
          },
          timeout: 15000,
        });

        if (response.status >= 200 && response.status < 300) {
          logger.debug({ messageId: payload.messageId }, 'Successfully forwarded message to backend');
          return true;
        }
      } catch (err: any) {
        logger.warn(
          { attempt, error: err.message, messageId: payload.messageId },
          'Failed to forward message to backend webhook'
        );
        if (attempt < maxRetries) {
          await new Promise((res) => setTimeout(res, 1000 * attempt));
        }
      }
    }

    logger.error({ messageId: payload.messageId }, 'Max retries exceeded forwarding to backend webhook');
    return false;
  }
}
