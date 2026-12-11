/**
 * Holds webhook deliveries that failed so a backend restart or brief outage
 * does not silently drop WhatsApp messages. In-memory and bounded.
 */
export class RetryQueue<T> {
  private items: { payload: T; attempts: number; dueAt: number }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly deliver: (payload: T) => Promise<boolean>,
    private readonly opts = { capacity: 100, maxAttempts: 8, baseDelayMs: 5000, maxDelayMs: 300000 },
    private readonly now: () => number = Date.now,
    private readonly onDrop: (payload: T, reason: string) => void = () => {},
  ) {}

  public get size(): number {
    return this.items.length;
  }

  public enqueue(payload: T): void {
    if (this.items.length >= this.opts.capacity) {
      const dropped = this.items.shift();
      if (dropped) this.onDrop(dropped.payload, 'queue_full');
    }
    this.items.push({ payload, attempts: 0, dueAt: this.now() + this.opts.baseDelayMs });
  }

  public start(intervalMs = 5000): void {
    if (!this.timer) this.timer = setInterval(() => void this.flush(), intervalMs);
  }

  public stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  public async flush(): Promise<void> {
    const due = this.items.filter((i) => i.dueAt <= this.now());
    this.items = this.items.filter((i) => i.dueAt > this.now());
    for (const item of due) {
      let ok = false;
      try {
        ok = await this.deliver(item.payload);
      } catch {
        ok = false;
      }
      if (ok) continue;
      item.attempts += 1;
      if (item.attempts >= this.opts.maxAttempts) {
        this.onDrop(item.payload, 'max_attempts');
        continue;
      }
      const delay = Math.min(this.opts.baseDelayMs * 2 ** item.attempts, this.opts.maxDelayMs);
      item.dueAt = this.now() + delay;
      this.items.push(item);
    }
  }
}
