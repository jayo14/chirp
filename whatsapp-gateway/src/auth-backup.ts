import axios from 'axios';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import pino from 'pino';
import { CONFIG } from './config.js';

const logger = pino({ level: CONFIG.logLevel });
const BATCH = 50;

/**
 * Keeps an encrypted copy of the WhatsApp login (Baileys auth files) in the backend database.
 * The local directory stays the working copy, so a backup problem can never break the live session.
 * If the directory is empty at start-up (new or rebuilt server), the login is restored from the backup.
 */
export class AuthBackup {
  private readonly url = CONFIG.authStateUrl;
  private readonly headers = { 'X-Gateway-Secret': CONFIG.gatewaySecret };
  private known = new Map<string, string>(); // file name -> content hash already stored remotely
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private pendingForget: Promise<void> = Promise.resolve();

  /** Restore the login when there is none locally. Returns the number of files restored. */
  public async restoreIfMissing(): Promise<number> {
    if (!this.url) return 0;
    await this.pendingForget; // never restore a login that was just removed on purpose
    const creds = path.join(CONFIG.authDir, 'creds.json');
    if (fs.existsSync(creds)) return 0;
    try {
      const { data } = await axios.get<{ files: Record<string, string> }>(this.url, { headers: this.headers, timeout: 30000 });
      const entries = Object.entries(data?.files ?? {});
      if (!entries.length) return 0;
      fs.mkdirSync(CONFIG.authDir, { recursive: true });
      for (const [name, content] of entries) {
        if (path.basename(name) !== name) continue; // never write outside the auth directory
        fs.writeFileSync(path.join(CONFIG.authDir, name), content, { mode: 0o600 });
        this.known.set(name, this.hash(content));
      }
      logger.info({ files: entries.length }, 'Restored WhatsApp login from the encrypted backup');
      return entries.length;
    } catch (err: any) {
      logger.warn({ error: err.message }, 'Could not restore the WhatsApp login backup; a QR scan may be needed');
      return 0;
    }
  }

  public start(intervalMs = 15000): void {
    if (!this.url || this.timer) return;
    this.timer = setInterval(() => void this.syncNow(), intervalMs);
    this.timer.unref();
    void this.syncNow();
  }

  public stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private hash(content: string): string {
    return crypto.createHash('sha1').update(content).digest('hex');
  }

  private readLocal(): Map<string, string> | null {
    if (!fs.existsSync(CONFIG.authDir)) return null;
    const files = new Map<string, string>();
    for (const entry of fs.readdirSync(CONFIG.authDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      try { files.set(entry.name, fs.readFileSync(path.join(CONFIG.authDir, entry.name), 'utf8')); } catch { /* file changed while reading: next pass */ }
    }
    return files;
  }

  /** The login was removed on purpose (unlink or logout): delete the backup too so it is never restored. */
  public forget(): void {
    if (!this.url) return;
    this.known.clear();
    this.pendingForget = axios.delete(this.url, { headers: this.headers, timeout: 30000 })
      .then(() => undefined)
      .catch((err: any) => { logger.warn({ error: err.message }, 'Could not delete the WhatsApp login backup'); });
  }

  /** Upload changed files and delete files that no longer exist locally. Safe to call at any time. */
  public async syncNow(): Promise<void> {
    if (!this.url || this.running) return;
    this.running = true;
    try {
      const local = this.readLocal();
      if (!local) return;
      const changed: Record<string, string> = {};
      for (const [name, content] of local) {
        if (this.known.get(name) !== this.hash(content)) changed[name] = content;
      }
      const removed = [...this.known.keys()].filter((name) => !local.has(name));

      const names = Object.keys(changed);
      for (let i = 0; i < names.length; i += BATCH) {
        const files = Object.fromEntries(names.slice(i, i + BATCH).map((n) => [n, changed[n]]));
        await axios.put(this.url, { files }, { headers: this.headers, timeout: 30000 });
        for (const n of Object.keys(files)) this.known.set(n, this.hash(files[n]));
      }
      for (let i = 0; i < removed.length; i += BATCH) {
        const batch = removed.slice(i, i + BATCH);
        await axios.post(`${this.url}/delete`, { names: batch }, { headers: this.headers, timeout: 30000 });
        batch.forEach((n) => this.known.delete(n));
      }
      if (names.length || removed.length) logger.debug({ saved: names.length, deleted: removed.length }, 'WhatsApp login backup updated');
    } catch (err: any) {
      logger.warn({ error: err.message }, 'WhatsApp login backup failed; will retry');
    } finally {
      this.running = false;
    }
  }
}

export const authBackup = new AuthBackup();
