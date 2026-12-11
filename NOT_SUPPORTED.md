# Not supported yet

This document lists the elements from the new Chirp Super Admin design that are intentionally
left out of the current implementation, because the corresponding capability is not exposed by
the backend API (or not yet implemented server-side). None of these surfaces real data; no
placeholder/sample data is invented.

## Pages present but capability not yet exposed via API

- **AI Operations** (`/dashboard/ai`): provider configuration, prompt/system-instruction editing,
  and usage/performance analytics. Managed server-side / in backend code only; no admin API endpoint.
- **ChirpAgent** (`/dashboard/chirpagent`): autonomous agent creation, scheduling, and oversight.
  Not implemented in the backend; not exposed through the admin API.
- **ChirpPartner** (`/dashboard/chirppartner`): partner institutions, orders, and fulfillment
  tracking. Not implemented; not exposed through the admin API.
- **Billing & Payments** (`/dashboard/billing`): transactions, revenue, wallets, refunds,
  subscriptions, payment-provider configuration. Not implemented; not exposed through the admin API.

## Not supported (no backend endpoint / no dashboard wiring)

- **Classes**: class roster management, student enrollment, class-group membership. No endpoint.
- **Delivery records**: per-recipient delivery status, read receipts, message-level delivery logs.
  The `Notifications`/`ScheduledNotification` table covers jobs only (retry/cancel available);
  individual delivery records are not exposed.
- **WhatsApp templates**: creating, editing, listing, or previewing message templates.
- **WhatsApp webhooks**: webhook endpoint configuration, secret rotation, delivery webhooks.
- **WhatsApp multi-account connect**: adding/switching multiple Baileys sessions or phone numbers.
- **AI provider / model / fallback-chain configuration**: editing primary provider, fallback models,
  base URL, API keys. Settings table only covers `BotSetting` key/value pairs; AI-specific values
  are not differentiated.
- **AI pricing / token usage / per-model analytics**: cost tracking, success rate by model.
  Requires a metrics endpoint not yet implemented.
- **Pipeline / workflows**: visual assignment pipeline builder, stage automation, workflow rules.
- **Partner orders**: order creation, fulfillment tracking, partner payouts.
- **Feature flags / rate limits**: toggling features, per-user or per-class rate limiting.
- **System settings beyond BotSetting**: general platform config, AI env vars, WhatsApp gateway
  config, billing config. Only `BotSetting` key/value CRUD is exposed via
  `GET/POST/PATCH /api/v1/admin/settings`.
- **Admin role management beyond is_active**: changing an administrator's `role`, renaming,
  password reset, email/phone verification. Only `is_active` toggle via
  `PATCH /api/v1/admin/admins/{id}` is exposed.
- **Assignment details view**: opening a single assignment to view questions, attachments,
  submission instructions, published message. Only list/approve/reject are available.
- **Audit log filtering / export**: filtering by actor, action, date range; CSV/PDF export.
  Only the most recent 100 logs are returned, unfiltered.
- **Notification scheduling**: creating new scheduled notifications (except manual weekly-digest
  trigger via `POST /api/v1/admin/trigger-digest`), editing schedule time.
- **Real-time / WebSocket / SSE updates**: all dashboard data is fetched via polling on mount and
  on explicit refresh; no live push.

## Hidden until implemented

The ChirpAgent, ChirpPartner and Billing & Payments pages are removed from the sidebar and
redirect to the overview. Their files remain so they can be re-enabled once backed by real APIs.

## Backend auth limitation

All admin routes are guarded by a single `X-Admin-API-Key` (`verify_admin_auth`). The backend does
not enforce per-admin roles (e.g. moderator vs super_admin) — role is stored on the `Administrator`
record but not checked server-side. Role-based authorization is a known limitation to address before
production use.
