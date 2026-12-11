/**
 * Serialises outbound sends with a minimum gap (plus jitter) between them.
 * Bursts of instant messages are a common trigger for WhatsApp account bans.
 */
export class SendQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private lastSentAt = 0;

  constructor(
    private readonly minGapMs = 1200,
    private readonly jitterMs = 600,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private readonly now: () => number = Date.now,
  ) {}

  public run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      const wait = this.lastSentAt + this.minGapMs + Math.random() * this.jitterMs - this.now();
      if (wait > 0) await this.sleep(wait);
      try {
        return await task();
      } finally {
        this.lastSentAt = this.now();
      }
    });
    this.tail = result.catch(() => undefined);
    return result;
  }
}
