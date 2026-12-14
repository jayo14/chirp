export interface GroupAdmin { phone: string; chirp_admin: boolean; name: string | null }
export interface WaGroup {
  jid: string; subject: string; size: number; admins: GroupAdmin[]; monitored: boolean; class_id: string | null; class_name: string | null;
  suggested_signup: { signup_id: string; class_name: string; rep_name: string } | null;
}
export interface ClassRecord { id: string; name: string; status: string; data: Record<string, any>; updated_at?: string }

/** 2348096044860 -> +234 809 604 4860 (grouped by 3 after the country code). Other ids are returned as they are. */
export function formatPhone(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits || /[a-z]/i.test(raw)) return raw;
  if (digits.startsWith('234') && digits.length === 13) return `+234 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  return `+${digits}`;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';
