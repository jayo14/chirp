import { getCookie } from 'cookies-next';

const ADMIN_API_KEY = process.env.NEXT_PUBLIC_ADMIN_API_KEY || 'chirp-admin-secret-key-change-in-production';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';

export interface ApiError extends Error {
  status?: number;
  data?: any;
}

async function request(
  path: string,
  options: RequestInit = {}
): Promise<any> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  headers['X-Admin-API-Key'] = ADMIN_API_KEY;

  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const err: ApiError = new Error(`API Error: ${res.statusText}`);
    err.status = res.status;
    try {
      err.data = await res.json();
    } catch {
      err.data = await res.text();
    }
    throw err;
  }

  const contentType = res.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return res.json();
  }
  return res.text();
}

export const api = {
  get: (path: string) => request(path),
  post: (path: string, body?: any) =>
    request(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),
  put: (path: string, body?: any) =>
    request(path, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    }),
  patch: (path: string, body?: any) =>
    request(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    }),
  delete: (path: string) => request(path, { method: 'DELETE' }),
};

// ---------------------------------------------------------------------------
// Backend API wrappers (all values come from the backend; nothing is hardcoded)
// ---------------------------------------------------------------------------

export interface Assignment {
  id: string;
  short_code: string;
  course_code: string;
  course_title?: string | null;
  title: string;
  description: string;
  questions: string[];
  deadline_at?: string | null;
  deadline_clarification_needed: boolean;
  submission_instructions?: string | null;
  status: string;
  published_message_id?: string | null;
  published_at?: string | null;
  created_at: string;
  updated_at: string;
  attachments: Attachment[];
}

export interface Attachment {
  id: string;
  file_name: string;
  file_url: string;
  mime_type: string;
  file_size?: number | null;
}

export interface MetricsSummary {
  assignments: {
    total_detected: number;
    published: number;
    pending_review: number;
    rejected: number;
  };
  delivery_reliability: {
    reminder_delivery_rate_percent: number;
    reminders_sent: number;
    reminders_pending: number;
    reminders_failed: number;
    duplicate_publications: number;
  };
  traffic: {
    total_source_messages_ingested: number;
  };
}

export interface AdminUser {
  id: string;
  phone_or_jid: string;
  name?: string | null;
  is_active: boolean;
  role: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationJob {
  id: string;
  assignment_id?: string | null;
  notification_type: string;
  target_jid: string;
  scheduled_for: string;
  status: 'pending' | 'claimed' | 'sent' | 'failed' | 'cancelled';
  retry_count: number;
  max_retries: number;
  last_error?: string | null;
  sent_at?: string | null;
  created_at: string;
  updated_at: string;
  payload?: any;
}

export interface AuditLog {
  id: string;
  assignment_id: string;
  action: string;
  actor_jid?: string | null;
  previous_state?: any;
  new_state?: any;
  created_at: string;
}

export interface BotSetting {
  key: string;
  value: string;
  description?: string | null;
}

export interface GatewayStatus {
  status: string;
  connected_phone?: string | null;
  uptime?: number;
}

export const backend = {
  health: () => api.get('/health'),

  // Assignments
  listAssignments: (status?: string) =>
    api.get(`/api/v1/assignments${status ? `?status=${status}` : ''}`),
  getAssignment: (id: string) => api.get(`/api/v1/assignments/${id}`),
  approveAssignment: (id: string, notes?: string) =>
    api.post(`/api/v1/assignments/${id}/approve`, { notes }),
  rejectAssignment: (id: string, reason?: string) =>
    api.post(`/api/v1/assignments/${id}/reject`, { reason }),

  // Admin / users
  getMetrics: () => api.get('/api/v1/admin/metrics'),
  listPending: () => api.get('/api/v1/admin/pending'),
  addAdmin: (phoneOrJid: string, name?: string, role?: string) =>
    api.post('/api/v1/admin/add', { phone_or_jid: phoneOrJid, name, role }),
  setAdminActive: (id: string, isActive: boolean) =>
    api.patch(`/api/v1/admin/admins/${id}`, { is_active: isActive }),
  triggerDigest: () => api.post('/api/v1/admin/trigger-digest'),

  // Notifications / queue
  listNotifications: (status?: string) =>
    api.get(`/api/v1/admin/notifications${status ? `?status=${status}` : ''}`),
  retryNotification: (id: string) => api.post(`/api/v1/admin/notifications/${id}/retry`),
  cancelNotification: (id: string) => api.post(`/api/v1/admin/notifications/${id}/cancel`),

  // Administrators
  listAdmins: () => api.get('/api/v1/admin/admins'),

  // Bot settings
  listSettings: () => api.get('/api/v1/admin/settings'),
  setSetting: (key: string, value: string, description?: string) =>
    api.post('/api/v1/admin/settings', { key, value, description }),
  updateSetting: (key: string, value: string, description?: string) =>
    api.patch(`/api/v1/admin/settings/${key}`, { value, description }),
  deleteSetting: (key: string) => api.delete(`/api/v1/admin/settings/${key}`),

  // Audit logs
  listAuditLogs: () => api.get('/api/v1/admin/audit-logs'),
};
