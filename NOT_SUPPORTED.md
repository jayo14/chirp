# Not supported yet

Capabilities that are intentionally left out because the backend does not provide them. Nothing on
these lists shows invented data.

## Implemented (previously listed here)

- **AI Operations**: provider keys, model discovery, ranking and failover (see README).
- **ChirpAgent**: workflows built from four built-in actions, with dry runs and per-step run history.
  Workflows can run on demand or automatically every N minutes (checked by the scheduler tick). "Ask AI for a plan" proposes steps from the same action list; an admin must still create the workflow.
- **ChirpAgent first drafts**: `/draft CSC 301` in a private chat (or the button on an assignment in the dashboard)
  writes a draft of an approved assignment and returns it as a Word file. One draft per assignment, shared by the
  class, rewritten if the assignment changes. Only members of the class group (and Chirp admins) can ask. It is
  labelled as an AI draft; Chirp does not submit anything. Turn it off with the `assignment_drafts` feature flag.
- **Student wallets**: drafts are priced from the settings `Draft base price`, per question, per 100 words and a
  rush fee. All are 0 until you set them, so drafts are free until then. Students see `/wallet` and confirm each price.
- **Printing**: a student DMs a finished file with the caption `/print` (add `2 copies`), sees a price, replies
  `/print yes`, and the wallet pays. Admins see it on the ChirpPartner page, download the file and mark it
  printing, ready or handed over; the student is messaged at each step. The print prices are 0 until you set them.
  Pages are counted for PDFs only. Chirp does not send anything to a printer; a person prints and delivers.
- **Confirming group changes**: when a classmate says an assignment was postponed, cancelled or submitted, admins
  get a message and nothing changes until one replies `confirm CODE`. An admin saying it applies at once.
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
- **Wallet top-ups**: with `PAYSTACK_SECRET_KEY` and `PAYSTACK_PAYER_EMAIL_DOMAIN` set, a student sends `/fund 2000`,
  pays through a Paystack link, and the wallet is credited when Paystack's signed webhook confirms the exact amount
  (once per payment). It has been tested against simulated events only, never against Paystack itself. Without the
  keys, an admin adds money on the Billing page after receiving it. There are no refunds or withdrawals in the app.
- **Drafts from the original file**: a draft uses the extracted text and questions, not diagrams or tables that only
  exist in an attachment.
- **Audio / voice notes and video**: the gateway only forwards text, images and documents.
- **Free-form agent actions**: the AI can only choose from the four built-in actions, never arbitrary tools.
- **Real-time updates**: the dashboard fetches on load and on explicit refresh; no push.
- **Dashboard roles and 2FA**: dashboard users are database-backed super-admins (hashed passwords, lockout, revocable sessions) managed with `python -m backend.app.users_cli`; there is no in-dashboard user management, email verification or 2FA yet. Disabling a user does not end a session already issued (it expires within 8 hours).
