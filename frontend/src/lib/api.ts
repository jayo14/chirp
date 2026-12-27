export interface ApiError extends Error {
  status?: number;
  data?: any;
}

export interface PageResult<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

async function request(
  path: string,
  options: RequestInit = {}
): Promise<any> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  let res: Response;
  if (typeof window === 'undefined') {
    // Server components cannot fetch relative URLs. Call the backend directly with the signed-in
    // user's session token; dashboard routes are already protected by the session proxy.
    const { cookies } = await import('next/headers');
    const token = (await cookies()).get('chirp_admin_session')?.value;
    if (!token) throw new Error('Not signed in');
    const base = process.env.BACKEND_URL || 'http://localhost:8000';
    res = await fetch(new URL(path, base), {
      ...options,
      headers: { ...headers, Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  } else {
    res = await fetch(`/api/backend${path}`, { ...options, headers });
  }

  if (res.status === 401 && typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
    window.location.assign(`/login?from=${encodeURIComponent(window.location.pathname)}`);
  }

  if (!res.ok) {
    // Read the body once as text, then try to parse as JSON. Calling res.json() first
    // can consume the stream and make a subsequent res.text() throw "body stream already read".
    const text = await res.text();
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    const message = typeof data?.detail === 'string' ? data.detail : `Request failed (${res.status})`;
    const err: ApiError = new Error(message);
    err.status = res.status;
    err.data = data;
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
  target_group_jid?: string | null;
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
  value: string | null;
  description?: string | null;
  is_secret: boolean;
  configured: boolean;
  updated_at?: string | null;
}

export interface GatewayStatus {
  status: string;
  connected_phone?: string | null;
  uptime?: number;
}

export interface AdminResourceRecord {
  id: string;
  kind: string;
  name: string;
  status: string;
  version: number;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export const backend = {
  health: () => api.get('/health'),
  whatsappStatus: () => api.get('/api/v1/admin/whatsapp-status'),
  whatsappPairing: () => api.get('/api/v1/admin/whatsapp-pairing'),
  whatsappReconnect: () => api.post('/api/v1/admin/whatsapp/reconnect', {}),
  whatsappUnlink: () => api.post('/api/v1/admin/whatsapp/unlink', {}),
  whatsappMetrics: (range: '24h' | '7d' | '30d' = '30d') => api.get(`/api/v1/admin/whatsapp-metrics?range=${range}`),

  // Assignments
  listAssignments: (params: { status?: string; search?: string; page?: number; page_size?: number; sort?: string; order?: string } = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => value !== undefined && value !== '' && query.set(key, String(value)));
    return api.get(`/api/v1/assignments${query.size ? `?${query.toString()}` : ''}`);
  },
  getAssignment: (id: string) => api.get(`/api/v1/assignments/${id}`),
  getDraft: (id: string) => api.get(`/api/v1/assignments/${id}/draft`),
  writeDraft: (id: string) => api.post(`/api/v1/assignments/${id}/draft`, {}),
  createAssignment: (body: Omit<Assignment, 'id' | 'short_code' | 'created_at' | 'updated_at' | 'published_message_id' | 'published_at' | 'attachments'>) =>
    api.post('/api/v1/assignments', body),
  updateAssignment: (id: string, body: Partial<Assignment>) => api.patch(`/api/v1/assignments/${id}`, body),
  approveAssignment: (id: string, notes?: string) =>
    api.post(`/api/v1/assignments/${id}/approve`, { notes }),
  rejectAssignment: (id: string, reason?: string) =>
    api.post(`/api/v1/assignments/${id}/reject`, { reason }),

  // Admin / users
  getMetrics: (range: '24h' | '7d' | '30d' = '30d') => api.get(`/api/v1/admin/metrics?range=${range}`),
  getAIOperations: () => api.get('/api/v1/admin/ai-operations'),
  updateAIFallbackOrder: (providers: string[]) => api.put('/api/v1/admin/ai-operations/order', { providers }),
  testAIProvider: () => api.post('/api/v1/admin/ai-operations/test'),
  aiCatalog: () => api.get('/api/v1/admin/ai/catalog'),
  aiProviders: () => api.get('/api/v1/admin/ai/providers'),
  aiRouting: () => api.get('/api/v1/admin/ai/routing'),
  addAIProvider: (body: { kind: string; api_key: string; name?: string; base_url?: string }) => api.post('/api/v1/admin/ai/providers', body),
  updateAIProvider: (id: string, body: { name?: string; enabled?: boolean; api_key?: string; base_url?: string }) => api.patch(`/api/v1/admin/ai/providers/${id}`, body),
  deleteAIProvider: (id: string) => api.delete(`/api/v1/admin/ai/providers/${id}`),
  syncAIProvider: (id: string) => api.post(`/api/v1/admin/ai/providers/${id}/sync`),
  updateAIModel: (id: string, body: { enabled: boolean }) => api.patch(`/api/v1/admin/ai/models/${id}`, body),
  testAIModel: (id: string) => api.post(`/api/v1/admin/ai/models/${id}/test`),
  reorderAIModels: (modelIds: string[]) => api.put('/api/v1/admin/ai/models/order', { model_ids: modelIds }),
  autoRankAIModels: () => api.post('/api/v1/admin/ai/models/auto-rank'),
  listPending: () => api.get('/api/v1/admin/pending'),
  addAdmin: (phoneOrJid: string, name?: string, role?: string) =>
    api.post('/api/v1/admin/add', { phone_or_jid: phoneOrJid, name, role }),
  setAdminActive: (id: string, isActive: boolean) =>
    api.patch(`/api/v1/admin/admins/${id}`, { is_active: isActive }),
  triggerDigest: () => api.post('/api/v1/admin/trigger-digest'),

  // Notifications / queue
  listNotifications: (params: { status?: string; search?: string; page?: number; page_size?: number } = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => value !== undefined && value !== '' && query.set(key, String(value)));
    return api.get(`/api/v1/admin/notifications${query.size ? `?${query.toString()}` : ''}`);
  },
  listDeadLetters: (params: { search?: string; page?: number; page_size?: number } = {}) => {
    const query = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => value !== undefined && value !== '' && query.set(key, String(value)));
    return api.get(`/api/v1/admin/dead-letters${query.size ? `?${query.toString()}` : ''}`);
  },
  retryNotification: (id: string) => api.post(`/api/v1/admin/notifications/${id}/retry`),
  cancelNotification: (id: string) => api.post(`/api/v1/admin/notifications/${id}/cancel`),

  // Administrators
  listAdmins: (params: { search?: string; is_active?: boolean; page?: number; page_size?: number } = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => value !== undefined && value !== '' && query.set(key, String(value)));
    return api.get(`/api/v1/admin/admins${query.size ? `?${query.toString()}` : ''}`);
  },

  // Settings and audit logs
  listTunables: () => api.get('/api/v1/admin/tunables'),
  listPrintRequests: () => api.get('/api/v1/admin/print-requests'),
  setPrintStatus: (id: string, status: string) => api.post(`/api/v1/admin/print-requests/${id}/status`, { status }),
  listWallets: () => api.get('/api/v1/admin/wallets'),
  creditWallet: (body: object) => api.post('/api/v1/admin/wallets/credit', body),
  setTunable: (key: string, value: number | null) => api.put(`/api/v1/admin/tunables/${encodeURIComponent(key)}`, { value }),
  listSettings: () => api.get('/api/v1/admin/settings'),
  setSetting: (key: string, value: string, description?: string) =>
    api.post('/api/v1/admin/settings', { key, value, description }),
  updateSetting: (key: string, value: string, description?: string) =>
    api.patch(`/api/v1/admin/settings/${encodeURIComponent(key)}`, { key, value, description }),
  deleteSetting: (key: string) => api.delete(`/api/v1/admin/settings/${encodeURIComponent(key)}`),

  listAuditLogs: (params: { search?: string; action?: string; actor?: string; date_from?: string; date_to?: string; page?: number; page_size?: number } = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => value !== undefined && value !== '' && query.set(key, String(value)));
    return api.get(`/api/v1/admin/audit-logs${query.size ? `?${query.toString()}` : ''}`);
  },
  listAdminResources: (kind: string, params: { search?: string; status?: string; page?: number; page_size?: number; sort?: string; order?: string } = {}) => {
    const query = new URLSearchParams({ kind });
    Object.entries(params).forEach(([key, value]) => value !== undefined && value !== '' && query.set(key, String(value)));
    return api.get(`/api/v1/admin/resources?${query.toString()}`);
  },
  createAdminResource: (kind: string, body: { name: string; status: string; data: Record<string, unknown> }) => api.post(`/api/v1/admin/resources/${encodeURIComponent(kind)}`, body),
  updateAdminResource: (kind: string, id: string, body: { name: string; status: string; data: Record<string, unknown> }) => api.patch(`/api/v1/admin/resources/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, body),
  deleteAdminResource: (kind: string, id: string) => api.delete(`/api/v1/admin/resources/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`),
  adminResourceVersions: (kind: string, id: string) => api.get(`/api/v1/admin/resources/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/versions`),
  classSignups: () => api.get('/api/v1/admin/class-signups'),
  whatsappGroups: (refresh = false) => api.get(`/api/v1/admin/whatsapp/groups${refresh ? '?refresh=true' : ''}`),
  maintenance: () => api.get('/api/v1/admin/maintenance'),
  setGlobalMaintenance: (paused: boolean) => api.put('/api/v1/admin/maintenance/all', { paused }),
  setGroupMaintenance: (groupJid: string, paused: boolean) => api.put(`/api/v1/admin/maintenance/groups/${encodeURIComponent(groupJid)}`, { paused }),
  linkSignupToGroup: (signupId: string, groupJid: string) => api.post(`/api/v1/admin/class-signups/${encodeURIComponent(signupId)}/link`, { group_jid: groupJid }),
  globalSearch: (query: string) => api.get(`/api/v1/admin/search?q=${encodeURIComponent(query)}`),
  environment: () => api.get('/api/v1/admin/environment'),
  heartbeatPresence: () => api.post('/api/v1/admin/presence'),
  // Partners, billing and agents (typed backend resources)
  listPartners: (q: Record<string, string | number> = {}) => api.get(`/api/v1/admin/partners?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`),
  createPartner: (body: object) => api.post('/api/v1/admin/partners', body),
  updatePartner: (id: string, body: object) => api.patch(`/api/v1/admin/partners/${id}`, body),
  listPartnerOrders: (q: Record<string, string | number> = {}) => api.get(`/api/v1/admin/partner-orders?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`),
  createPartnerOrder: (body: object) => api.post('/api/v1/admin/partner-orders', body),
  transitionPartnerOrder: (id: string, body: { status: string; reason?: string }) => api.post(`/api/v1/admin/partner-orders/${id}/transition`, body),
  listTransactions: (q: Record<string, string | number> = {}) => api.get(`/api/v1/admin/billing/transactions?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`),
  recordTransaction: (body: object) => api.post('/api/v1/admin/billing/transactions', body),
  billingOverview: (range: '24h' | '7d' | '30d' = '30d') => api.get(`/api/v1/admin/billing/summary?range=${range}`),
  listSubscriptions: (q: Record<string, string | number> = {}) => api.get(`/api/v1/admin/subscriptions?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`),
  createSubscription: (body: object) => api.post('/api/v1/admin/subscriptions', body),
  transitionSubscription: (id: string, status: string) => api.post(`/api/v1/admin/subscriptions/${id}/transition`, { status }),
  renewSubscription: (id: string, reference?: string) => api.post(`/api/v1/admin/subscriptions/${id}/renew`, { reference }),
  agentActions: () => api.get('/api/v1/admin/agent/actions'),
  planWorkflow: (goal: string) => api.post('/api/v1/admin/agent/plan', { goal }),
  listWorkflows: () => api.get('/api/v1/admin/agent/workflows'),
  createWorkflow: (body: object) => api.post('/api/v1/admin/agent/workflows', body),
  updateWorkflow: (id: string, body: object) => api.patch(`/api/v1/admin/agent/workflows/${id}`, body),
  deleteWorkflow: (id: string) => api.delete(`/api/v1/admin/agent/workflows/${id}`),
  runWorkflow: (id: string, dryRun: boolean) => api.post(`/api/v1/admin/agent/workflows/${id}/run`, { dry_run: dryRun }),
  listAgentRuns: (q: Record<string, string | number> = {}) => api.get(`/api/v1/admin/agent/runs?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`),
  aiUsageSummary: (range: '24h' | '7d' | '30d' = '30d') => api.get(`/api/v1/admin/ai-usage/summary?range=${range}`),
  listAIUsage: (params: { search?: string; feature?: string; success?: boolean; page?: number; page_size?: number } = {}) => {
    const query = new URLSearchParams(); Object.entries(params).forEach(([key, value]) => value !== undefined && value !== '' && query.set(key, String(value)));
    return api.get(`/api/v1/admin/ai-usage${query.size ? `?${query.toString()}` : ''}`);
  },
  exportAuditLogs: (params: { search?: string; action?: string; actor?: string; date_from?: string; date_to?: string } = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => value && query.set(key, value));
    return api.get(`/api/v1/admin/audit-logs/export${query.size ? `?${query.toString()}` : ''}`);
  },
};
