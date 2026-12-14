import fs from 'fs';
import path from 'path';
import { CONFIG } from './config.js';

const MAX_MESSAGES = 1000;
const recent = new Map<string, any>();
const aliasFile = path.resolve(CONFIG.authDir, '..', 'chat-aliases.json');
let aliases: Record<string, string> = {};
try { aliases = JSON.parse(fs.readFileSync(aliasFile, 'utf8')); } catch { aliases = {}; }

/** Keep recent messages (sent and received) so replies can quote them with their real content. */
export function remember(msg: any): void {
  const id = msg?.key?.id;
  if (!id) return;
  recent.delete(id);
  recent.set(id, msg);
  if (recent.size > MAX_MESSAGES) recent.delete(recent.keys().next().value as string);
}

export function recall(id?: string): any | undefined {
  return id ? recent.get(id) : undefined;
}

/**
 * WhatsApp may deliver a person's DMs under a privacy id (@lid) and reject sends to their phone-number JID.
 * Remember which chat a phone number really talks to so later sends reach it.
 */
export function learnAlias(phoneJid: string, chatJid: string): void {
  if (!phoneJid.endsWith('@s.whatsapp.net') || !chatJid.endsWith('@lid') || aliases[phoneJid] === chatJid) return;
  aliases[phoneJid] = chatJid;
  try { fs.writeFileSync(aliasFile, JSON.stringify(aliases), { mode: 0o600 }); } catch { /* best effort */ }
}

export function resolveRecipient(to: string): string {
  return aliases[to] || to;
}
