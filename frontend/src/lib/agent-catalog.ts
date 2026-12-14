// Friendly names, icons and starter workflows for the agent's built-in actions.
export interface ActionMeta { label: string; icon: string; summary: string }

export const ACTION_META: Record<string, ActionMeta> = {
  retry_failed_notifications: { label: 'Retry failed messages', icon: 'autorenew', summary: 'Puts messages that failed to send back in the queue.' },
  queue_weekly_digest: { label: 'Send weekly digest', icon: 'newspaper', summary: 'Posts the week’s assignments to the class group.' },
  mark_overdue_assignments: { label: 'Mark overdue work', icon: 'schedule', summary: 'Flags published assignments whose deadline has passed.' },
  remind_admins_pending_review: { label: 'Remind admins to review', icon: 'notifications', summary: 'WhatsApps admins about assignments still awaiting approval.' },
};

export const actionMeta = (action: string, fallback?: string): ActionMeta =>
  ACTION_META[action] ?? { label: fallback ?? action.replaceAll('_', ' '), icon: 'bolt', summary: fallback ?? '' };

export interface Template { name: string; description: string; icon: string; steps: string[]; interval_minutes: number | null; schedule: string }

/** Ready-made workflows. They are created switched off so you can dry-run them before they ever act. */
export const TEMPLATES: Template[] = [
  { name: 'Daily upkeep', icon: 'build', description: 'Keeps the queue and deadlines tidy without anyone watching.', steps: ['mark_overdue_assignments', 'retry_failed_notifications'], interval_minutes: 1440, schedule: 'Every day' },
  { name: 'Weekly class digest', icon: 'newspaper', description: 'Sends the class one summary of what is due this week.', steps: ['queue_weekly_digest'], interval_minutes: 10080, schedule: 'Every week' },
  { name: 'Review nudge', icon: 'notifications', description: 'Pings admins while assignments are waiting for approval so nothing sits unpublished.', steps: ['remind_admins_pending_review'], interval_minutes: 360, schedule: 'Every 6 hours' },
  { name: 'Morning routine', icon: 'wb_sunny', description: 'Nudges admins, flags overdue work and retries anything that failed overnight.', steps: ['remind_admins_pending_review', 'mark_overdue_assignments', 'retry_failed_notifications'], interval_minutes: 1440, schedule: 'Every day' },
];

export const SCHEDULES: Array<{ label: string; value: string }> = [
  { label: 'Manual only', value: 'manual' },
  { label: 'Every hour', value: '60' },
  { label: 'Every 6 hours', value: '360' },
  { label: 'Every day', value: '1440' },
  { label: 'Every week', value: '10080' },
];

export function scheduleLabel(minutes?: number | null): string {
  if (!minutes) return 'Manual only';
  if (minutes % 10080 === 0) return minutes === 10080 ? 'Every week' : `Every ${minutes / 10080} weeks`;
  if (minutes % 1440 === 0) return minutes === 1440 ? 'Every day' : `Every ${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? 'Every hour' : `Every ${minutes / 60} hours`;
  return `Every ${minutes} min`;
}
