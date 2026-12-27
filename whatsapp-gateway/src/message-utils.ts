import { proto, WAMessage } from '@whiskeysockets/baileys';

/**
 * Recursively unwraps ephemeral, view-once, and document-with-caption wrappers
 * to expose the actual inner message content (text, image, document, video, etc.).
 */
export function unwrapActualMessage(
  rawMessage: proto.IMessage | null | undefined
): proto.IMessage | undefined {
  if (!rawMessage) return undefined;

  let current: any = rawMessage;
  let depth = 0;

  while (current && depth < 5) {
    if (current.ephemeralMessage?.message) {
      current = current.ephemeralMessage.message;
    } else if (current.viewOnceMessage?.message) {
      current = current.viewOnceMessage.message;
    } else if (current.viewOnceMessageV2?.message) {
      current = current.viewOnceMessageV2.message;
    } else if (current.viewOnceMessageV2Extension?.message) {
      current = current.viewOnceMessageV2Extension.message;
    } else if (current.documentWithCaptionMessage?.message) {
      current = current.documentWithCaptionMessage.message;
    } else {
      break;
    }
    depth++;
  }

  return current as proto.IMessage;
}

/**
 * Returns a normalized WAMessage copy whose .message is fully unwrapped.
 * This ensures Baileys downloadMediaMessage can locate media keys.
 */
export function getNormalizedWAMessage(msg: WAMessage): WAMessage {
  const unwrapped = unwrapActualMessage(msg.message);
  if (unwrapped === msg.message) {
    return msg;
  }
  return {
    ...msg,
    message: unwrapped,
  };
}

/**
 * WhatsApp can address a person by a privacy id (`...@lid`) instead of their phone number.
 * Admins are registered by phone number, so prefer the phone JID WhatsApp sends alongside the LID.
 */
export function resolveSenderJid(key: { remoteJid?: string | null; participant?: string | null; senderPn?: string | null; participantPn?: string | null }, isGroup: boolean): string {
  const remote = key.remoteJid ?? '';
  const raw = isGroup ? key.participant || remote : remote;
  if (!raw.endsWith('@lid')) return raw;
  const phone = isGroup ? key.participantPn : key.senderPn;
  return phone && phone.endsWith('@s.whatsapp.net') ? phone : raw;
}

export interface GroupSummary {
  jid: string;
  subject: string;
  size: number;
  admins: string[]; // phone JIDs where WhatsApp gives them, otherwise the id WhatsApp uses
  members: string[];
}

/** Reduce Baileys group metadata to what the backend needs: the group, its members and who administers it. */
export function summariseGroups(groups: Record<string, any>): GroupSummary[] {
  return Object.values(groups).map((g: any) => {
    const participants: any[] = Array.isArray(g.participants) ? g.participants : [];
    const ids = (list: any[]) => list.map((p) => String(p.phoneNumber || p.jid || p.id)).filter(Boolean);
    const admins = ids(participants.filter((p) => p.admin === 'admin' || p.admin === 'superadmin'));
    return { jid: String(g.id), subject: String(g.subject ?? ''), size: participants.length, admins, members: ids(participants) };
  });
}

/** WhatsApp declares a file's size (a number or a Long) before it is downloaded. */
export function exceedsMediaLimit(declared: unknown, limit: number): boolean {
  return declared != null && Number(declared) > limit;
}
