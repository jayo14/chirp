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
  status: 'detected' | 'pending_review' | 'approved' | 'published' | 'updated' | 'overdue' | 'completed' | 'cancelled' | 'rejected';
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
  qr_code?: string | null;
  uptime?: number;
}

export interface AuthState {
  isAuthenticated: boolean;
  token: string | null;
  setAuthenticated: (val: boolean) => void;
  setToken: (val: string | null) => void;
  logout: () => void;
}

export interface Toast {
  id: string;
  title: string;
  description?: string;
  type: 'success' | 'error' | 'warning' | 'info';
}
