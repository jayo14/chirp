import type { WAMessage } from '@whiskeysockets/baileys';

/** Small LRU of recent incoming messages so replies can quote the original. */
export class QuoteCache {
  private entries = new Map<string, WAMessage>();

  constructor(private readonly capacity = 500) {}

  public remember(msg: WAMessage): void {
    const id = msg.key?.id;
    if (!id) return;
    this.entries.delete(id);
    this.entries.set(id, msg);
    if (this.entries.size > this.capacity) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
  }

  public get(id: string | undefined): WAMessage | undefined {
    return id ? this.entries.get(id) : undefined;
  }
}
