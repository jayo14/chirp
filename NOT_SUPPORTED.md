# Not supported yet

Capabilities that are intentionally left out because the backend does not provide them. Nothing on
these lists shows invented data.

## Implemented (previously listed here)

- **AI Operations**: provider keys, model discovery, ranking and failover (see README).
- **ChirpAgent**: workflows built from four built-in actions, with dry runs and per-step run history.
  Workflows are run manually from the dashboard; there is no cron-style scheduler for them yet.
- **ChirpPartner**: partner directory and orders with enforced status transitions.
- **Billing & Payments**: append-only ledger of payments and refunds (refunds are capped at the payment),
  subscriptions with renewals that post to the ledger. Entries are recorded by admins.
- **Assignment details**, **audit log filtering and CSV export**: available in the dashboard.
- **Roles**: `moderator`, `admin` and `super_admin` are enforced server-side.
- **Dashboard login lockout and sign-out revocation** are stored in the database.

## Still not supported

- **Payment provider integration** (collections, webhooks, bank reconciliation, wallets). The ledger
  records what admins enter; it does not move or verify money.
- **Anthropic native API** as an AI provider (every other listed provider, and any OpenAI-compatible
  endpoint, is supported).
- **Classes**: roster management and student enrolment (class groups themselves are managed in Settings).
- **Per-recipient delivery records / read receipts**: notification jobs are tracked, individual deliveries are not.
- **WhatsApp templates, outbound webhooks and multiple WhatsApp accounts**.
- **Scheduled agent workflows**: workflows run on demand only.
- **Real-time updates**: the dashboard fetches on load and on explicit refresh; no push.
- **Per-admin dashboard accounts**: the dashboard has one shared login (treated as `super_admin`).
  Roles apply to named administrators acting through `X-Admin-Actor`.
