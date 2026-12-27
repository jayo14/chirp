# 🐤 Chirp — University Class Assignment Bot

[![Python](https://img.shields.io/badge/Python-3.12%2B-blue.svg)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688.svg)](https://fastapi.tiangolo.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7%2B-blue.svg)](https://www.typescriptlang.org)
[![Baileys](https://img.shields.io/badge/WhatsApp-Baileys-25D366.svg)](https://github.com/WhiskeySockets/Baileys)
[![SQLAlchemy](https://img.shields.io/badge/ORM-SQLAlchemy%202.0%20(Async)-red.svg)](https://www.sqlalchemy.org/)

**Chirp** is an AI-powered WhatsApp assistant engineered to help university classes track academic assignments, understand requirements, preserve original documents/diagrams, and prevent missed deadlines.

Initial target deployment: **LASUSTECH Class WhatsApp Group**.

---

## 🏛️ Architecture Overview

Chirp uses a modular clean architecture with two independent services:

```text
┌────────────────────────────────────────────────────────┐
│                   WhatsApp Network                     │
│  (Class Group Chat & Private Forwarding / Admin Chat)  │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│        WhatsApp Gateway (TypeScript + Baileys)         │
│  • Persistent Session Auth (auth_info_baileys)         │
│  • QR Terminal Generation                              │
│  • Connection Life-cycle & Auto-reconnect              │
│  • Media & Document Downloader                         │
│  • Webhook Dispatcher (X-Gateway-Secret signed)        │
└──────────────────────────┬─────────────────────────────┘
                           │ HTTP POST /api/v1/webhook/whatsapp
                           ▼
┌────────────────────────────────────────────────────────┐
│             Python Backend (FastAPI + Async)           │
│  • Clean Architecture (API, Models, Repos, Services)   │
│  • Media Processing & PyPDF Text Extraction            │
│  • Multimodal AI Extraction (Gemini / OpenAI / Mock)   │
│  • Human-in-the-Loop Admin Review Queue                │
│  • African/Lagos (WAT) Timezone Deadline Engine        │
│  • Persistent APScheduler / DB-backed Notification Hub │
│  • PostgreSQL / SQLite with Alembic Migrations         │
└────────────────────────────────────────────────────────┘
```

---

## 🛠️ Maintenance mode

In the dashboard, under **Users & Classes**:

- **Maintenance mode** (super admin) stops Chirp everywhere.
- The switch on a group's card under **WhatsApp groups** (admin) pauses that group only.

While paused, Chirp sends nothing to the chat and does not read or save messages from it, so anything posted then has to be forwarded again afterwards. Someone who messages Chirp gets a short "under maintenance" notice, at most once every 10 minutes per chat; in a group only when they address Chirp. Scheduled reminders and announcements are held and sent after the pause, except reminders whose deadline has passed.

---

## 🗺️ Deployed infrastructure

Chirp is split across three platforms. Supabase holds all data, the VPS runs the two always-on services, and Vercel serves the dashboard.

```mermaid
flowchart LR
    subgraph WA["WhatsApp network"]
        GRP["Class group chat"]
        ADM["Admin private chat"]
    end

    subgraph VPS["VPS (Rumpty, Lagos) - systemd services"]
        GW["WhatsApp gateway<br/>Node + Baileys<br/>127.0.0.1:3000 (private)"]
        BE["Backend API + scheduler<br/>FastAPI :8080<br/>public HTTPS URL"]
        AUTH[("WhatsApp session<br/>auth_info_baileys")]
        GW --- AUTH
    end

    subgraph SB["Supabase"]
        PG[("Postgres<br/>assignments, queue,<br/>notifications, billing, agents")]
        ST[("Storage (S3 API)<br/>original files and photos")]
    end

    subgraph VC["Vercel"]
        DASH["Next.js dashboard<br/>+ landing page (SEO)"]
    end

    AI["AI providers<br/>OpenAI-compatible / Gemini<br/>with failover chain"]

    GRP <-->|"messages, media, replies"| GW
    ADM <-->|"approve / reject commands"| GW
    GW -->|"signed webhook<br/>X-Gateway-Secret"| BE
    BE -->|"send_text / send_media"| GW
    BE -->|"SQL (pooler :6543)"| PG
    BE -->|"upload / read attachments"| ST
    BE -->|"classify + extract<br/>(vision for images/PDF)"| AI
    DASH -->|"HTTPS + admin API key<br/>server-side proxy"| BE
    OPS(["Admin in browser"]) -->|"signed-in session"| DASH
```

| Platform | Runs | Why there |
|---|---|---|
| **VPS** | Gateway and backend (plus the scheduler loop inside the backend) | Needs a permanent WhatsApp connection and a process that never sleeps |
| **Supabase** | Postgres and private file storage | Managed data; the VPS holds nothing precious except the WhatsApp login |
| **Vercel** | Dashboard and landing page | Free, serverless, only needed while someone is using it |

---

## 🔄 How a message becomes a reminder

From a post in the class group to a printed copy in a student's hand.

```mermaid
sequenceDiagram
    autonumber
    actor S as Student / Rep
    participant G as WhatsApp gateway
    participant B as Backend
    participant AI as AI provider
    participant DB as Supabase (DB + files)
    actor A as Admin (WhatsApp / dashboard)
    participant SCH as Scheduler (every 60s)

    S->>G: Post in class group (text, photo, PDF)
    G->>B: Signed webhook (media as base64)
    B->>B: Check secret, drop duplicates, route by class group
    B->>DB: Save original file (never discarded)
    B->>B: Read text (PDF text, OCR when enabled)
    B->>AI: Classify: new / deadline update / chat
    alt ordinary conversation
        B-->>G: Ignore
    else assignment or update
        B->>AI: Extract course, title, questions, deadline (Africa/Lagos)
        Note over B,AI: If every AI model fails, the message is queued<br/>for manual review. No mock data in production.
        B->>DB: Create assignment in review queue
        B->>G: Notify admins
        G->>A: "New assignment awaiting review"
        A->>B: Approve, reject or edit (WhatsApp command or dashboard)
        B->>DB: Mark published, queue notifications
        B->>G: Publish summary + attachments to the class group
        G->>S: Assignment details with original files
    end

    loop Scheduler tick
        SCH->>DB: Claim due notifications (atomic, no double send)
        SCH->>G: 24h-before-deadline reminder
        SCH->>DB: Mark past-deadline as overdue
        SCH->>G: Sunday 5pm WAT weekly digest
        SCH->>B: Run due ChirpAgent workflows
    end

    S->>G: Ask the bot (deadlines, what is due)
    G->>B: Student command
    B-->>S: Answer from the database
```

### Download and printing handoff

The original files are kept so a class rep can print exactly what the lecturer sent.

```mermaid
flowchart TD
    A["Published assignment<br/>with original attachments"] --> B["Student gets files in the group<br/>or a rep opens the dashboard"]
    B --> C["Dashboard: Assignment details"]
    C --> D["Download original<br/>API streams from private storage"]
    D --> E{"Print how?"}
    E -->|"Self"| F["Print at home / school"]
    E -->|"Print shop"| G["ChirpPartner: record an order<br/>requested, confirmed, fulfilled"]
    G --> H["Billing: admin records the payment<br/>in the append-only ledger"]
    G --> I["Hand the file to the print partner<br/>(manual today)"]
```

> Not automated yet: sending files to a print partner and collecting payment are manual steps. The dashboard records them but does not move money or message the partner. See `NOT_SUPPORTED.md`.

---

## 🚀 Key Features (MVP Scope)

- **WhatsApp Group Monitoring & Private Forwarding:** Listens to class announcements and accepts student/rep private forwards.
- **Multimodal AI Extraction:** Extracts course code, course title, assignment title, questions, instructions, and deadlines from text, photos of handwritten sheets, and PDFs.
- **Diagram & Original File Preservation:** Retains source attachments; never discards original academic diagrams.
- **Tuning the course weights:** `python -m backend.scripts.course_weights_eval` checks the weights against labelled messages (`backend/tests/data/real_course_cases.json`; add rows there whenever Chirp gets a course wrong) and shows how far each weight can move before a case flips. After a few weeks of real use, `python -m backend.scripts.course_calibration` reads your own audit log and shows, per certainty band and per clue, how often Chirp's course stayed on the assignment, with a suggestion for the "use it" threshold once there are enough decisions.
- **Multi-course messages:** a message that asks for separate things to be handed in for several courses ("ICT 305: ... submit Thursday - For CSC 311: ... submit Friday") is split into one assignment per course (2 to 5 courses). The wording must ask to submit, hand in, upload or give a due date; timetable lines such as "ICT 305 practical from 10 to 12" never become assignments, and "we are submitting A, B, C" counts for every course in the list. A joint session such as `SEN 301/CSC 309` counts for both. A deadline said once for everyone ("Both due tomorrow", "Due friday 5pm:") is shared with every piece that has none of its own; otherwise a piece with no date asks for it (`friday 5pm ABC123`). Photos and files are split too, from the caption, the file's own text, or what the AI read from the picture, and the file is attached to each assignment. The sender gets one summary reply, admins get one card per course, and `yes all` publishes every card that has a course and a deadline.
- **Course certainty:** every clue (a code in the message, the AI's reading, the group's registered course, what the sender posted lately) carries a probability. Clues for the same course add up. At 80% or more Chirp uses the course; between 35% and 80% it saves the card with the course open and shows its best guess with a percentage; below that it asks. In a private chat the admin is asked "Which course?" and a bare reply such as `csc301` finishes the job. Course codes are matched in any spelling (`CSC 301`, `csc301`, `CSC-301`) when routing to a class.
- **Human-in-the-Loop Admin Review:** New assignments are queued for administrator verification. Admins approve/reject directly via WhatsApp private chat or REST API. Cards nobody reviews within `PENDING_EXPIRY_HOURS` (default 48, `0` = never; editable in Dashboard → Settings) are rejected automatically and the admins get a one-line summary.
- **Africa/Lagos Timezone Awareness:** All deadlines and reminders are calculated and formatted in West Africa Time (`Africa/Lagos`).
- **Automated 24h Deadline Reminders:** Schedules pre-deadline alerts 24 hours prior to submission.
- **Sunday Weekly Assignment Digest:** Generates and publishes a consolidated summary of outstanding assignments every Sunday at 5:00 PM WAT.
- **Duplicate Message Suppression:** Strictly prevents duplicate publications and duplicate reminder dispatches.
- **Deadline Modification Tracking:** Contextually associates follow-up messages (e.g., *"deadline moved to Wednesday"*) with existing assignments, updating reminders automatically.

---

## 🧠 AI providers, OCR and roles

- **AI providers (dashboard → AI Operations):** add keys for OpenAI, Gemini, DeepSeek, OpenRouter, Groq, Mistral, Together, xAI or any OpenAI-compatible endpoint. Chirp lists the key's models, test-calls the best candidates, enables those that work, and ranks them (balanced fast models first, flagships as stronger failover). Requests walk the chain in priority order; a failing model rests with growing back-off. Images only go to vision-capable models. Keys are encrypted at rest with `BACKEND_SECRET_KEY` and never returned by the API. `AI_PROVIDER`/`AI_API_KEY` in `.env` remain only as a backstop; the mock provider is the last resort.
- **OCR:** Tesseract reads printed text from photos and scanned PDFs locally. Reliable text (`OCR_MIN_CONFIDENCE`) is sent to the AI instead of the image, saving vision tokens; handwriting, diagrams and low-confidence scans still go to a vision model. Install `tesseract-ocr` (the Docker image does) or set `OCR_ENABLED=false`.
- **Roles:** `moderator` reviews assignments, `admin` also manages resources and notifications, `super_admin` manages settings, admins and AI providers. Enforced server-side.
- **Dashboard login:** rate-limited with back-off lockout, same-origin checks, revocable sessions, strict cookies and a CSP. Lockouts and sign-outs are stored in the database (IPs and emails are hashed), so they survive restarts and work across several dashboard instances.
- **Business modules:** ChirpPartner (partners and orders with enforced status flow), Billing (append-only ledger, capped refunds, subscriptions whose renewals post to the ledger) and ChirpAgent (workflows from built-in actions with dry runs and run history) are real tables with migrations (`alembic upgrade head`). ChirpAgent also writes first drafts of approved assignments (`/draft <course>` in WhatsApp, or from the dashboard); redeploy the WhatsApp gateway with the backend so it reports class members. Run `npm test` in `frontend/` for the auth tests.

---

## 📁 Repository Structure

```text
chirp/
├── backend/
│   ├── app/
│   │   ├── api/routes/          # REST & Webhook routes (health, webhook, assignments, admin)
│   │   ├── core/                # Config, async database session, security verification
│   │   ├── models/              # SQLAlchemy 2.0 DeclarativeBase entities
│   │   ├── schemas/             # Pydantic v2 validation and transfer schemas
│   │   ├── repositories/        # Clean data access layer (Assignment, Admin, Notification, Settings)
│   │   ├── integrations/
│   │   │   ├── ai/              # Provider abstraction (Gemini, OpenAI, Mock)
│   │   │   ├── storage/         # Storage abstraction (Local file storage & Supabase Storage)
│   │   │   └── whatsapp_gateway.py # HTTP client communicating with Baileys Gateway
│   │   ├── services/
│   │   │   ├── media_processing/       # Base64 decoder, PDF text extractor, storage writer
│   │   │   ├── assignment_detection/   # Heuristic & AI intent classifier
│   │   │   ├── assignment_extraction/  # Multimodal structured extractor
│   │   │   ├── assignment_review/      # Approval / rejection workflows
│   │   │   ├── assignment_publishing/  # Announcement builder conforming to PRD
│   │   │   ├── deadline_management/    # Timezone conversion & reminder math
│   │   │   ├── notifications/          # 24h reminders & Sunday digest builder
│   │   │   ├── admin_commands/         # In-chat interactive admin commands
│   │   │   └── orchestrator.py         # End-to-end incoming message coordinator
│   │   ├── scheduler/           # Persistent notification loop & Sunday digest worker
│   │   └── main.py              # FastAPI application entrypoint
│   ├── migrations/              # Alembic async database migrations
│   ├── tests/                   # Pytest test suite (100% passing)
│   └── requirements.txt
│
├── whatsapp-gateway/
│   ├── src/
│   │   ├── connection.ts        # Baileys socket & session handling
│   │   ├── message-handler.ts   # Normalizes incoming messages
│   │   ├── media-handler.ts     # Downloads media & converts to buffer/base64
│   │   ├── sender.ts            # Outbound text & media delivery
│   │   ├── webhook-client.ts    # Signed HTTP webhook client to FastAPI
│   │   ├── types.ts             # TypeScript interfaces
│   │   └── index.ts             # Express gateway server
│   ├── package.json
│   └── tsconfig.json
│
├── docker-compose.yml           # Complete containerized stack
├── .env.example                 # Documented environment variables
└── README.md
```

---

## 🛠️ Getting Started

### Prerequisites

- **Python 3.12+**
- **Node.js 20+**
- **PostgreSQL** (or SQLite for local dev/testing)

---

### Method 1: Local Development

#### 1. Setup Environment Variables
```bash
cp .env.example .env
```
Edit `.env` to configure your admin phone numbers, class group JID, and AI keys.

#### 2. Start the Backend
```bash
# Navigate to backend directory
cd backend

# Create virtual environment and activate
python3 -m venv .venv
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Run database migrations
alembic upgrade head

# Start FastAPI server
uvicorn backend.app.main:app --reload --port 8000
```
Backend will be live at `http://localhost:8000`. API docs available at `http://localhost:8000/docs`.

#### 3. Start the WhatsApp Gateway
```bash
# In a new terminal, navigate to whatsapp-gateway
cd whatsapp-gateway

# Install dependencies
npm install

# Build TypeScript
npm run build

# Start Gateway
npm start
```
Upon startup, a **QR Code** will be printed in the terminal. Open WhatsApp on the bot's phone, navigate to **Linked Devices > Link a Device**, and scan the QR code. The session will be persistently saved in `whatsapp-gateway/auth_info_baileys`.

---

### Method 2: Docker Compose (Production Ready)

Run the entire stack with one command:
```bash
docker compose up -d --build
```
To view the QR code for WhatsApp linking:
```bash
docker compose logs -f gateway
```

---

## 💬 WhatsApp Admin Commands

Class representatives and administrators can manage assignments directly inside their private WhatsApp chat with the bot:

| Command | Description | Example |
|---|---|---|
| `/pending` | List all assignments awaiting administrator review | `/pending` |
| `/approve <ID>` | Approve candidate and publish announcement to class group | `/approve A7B2` |
| `/reject <ID> [reason]` | Reject candidate and prevent publication | `/reject A7B2 Invalid announcement` |
| `/reject all [reason]` | Reject every card still waiting (plain `reject all` works too) | `/reject all` |
| `/edit <ID> [fields]` | Correct or modify assignment title, deadline, or course | `/edit A7B2 title=Updated Title deadline=2026-11-25` |
| `/upcoming` | List currently active upcoming deadlines | `/upcoming` |
| `/assignments` | List recently tracked assignments | `/assignments` |
| `/help` | Display command cheat sheet | `/help` |

### Plain-language replies

You don't have to type commands. Chirp answers to ordinary messages too:

- **Send or forward an assignment** (text, photo or file). A burst of messages about the same course becomes one assignment and gets one reply.
- **Deadline missing?** Chirp asks once. Reply with `today 5pm`, `tomorrow`, `friday` or `20 Dec`.
- **`yes` / `no`** approves or rejects the assignment waiting for review. Reply directly to a card to pick a specific one when several are waiting.
- **Anyone's post in a class group** is saved with a reminder prepared, but nothing reaches the class and no reminder is sent until an admin approves it.
- If the AI providers are down, Chirp still reads the course, title and deadline from the text.

> *Note: Only WhatsApp numbers registered in `INITIAL_ADMIN_JIDS` or added via the admin table are authorized to execute administrative commands.*

---

## 🔎 Monitoring AI usage and failures

Every AI call is recorded in `ai_usage_logs` and in the backend log (`grep "AI call" `): provider, model, what it was for
(`assignment_classification`, `assignment_extraction`, `workflow_planning`), tokens in and out, latency, the WhatsApp
message that caused it and, when it failed, **why**:

| Cause | Meaning | Who acts |
|---|---|---|
| `quota_exhausted` | Balance or quota used up | You: top up or add a provider (WhatsApp alert) |
| `auth_failed` | API key rejected | You: replace the key (WhatsApp alert) |
| `model_unavailable` | Model retired, renamed or not found | You: pick another model (WhatsApp alert) |
| `not_configured` | No API key set | You (WhatsApp alert) |
| `rate_limited` | Too many requests right now | Waits; Chirp retries and fails over |
| `timeout`, `network`, `server_error` | Provider slow, unreachable or down | Waits |
| `bad_response` | Reply wasn't usable JSON (its tokens are still counted) | Check the prompt/model |
| `circuit_open`, `budget_timeout` | Chirp skipped or gave up on the AI to stay fast | See the failures before it |

Read it at `GET /api/v1/admin/ai-usage/summary?range=24h` (failures by cause, usage per model, recent errors) and
`GET /api/v1/admin/ai-usage?success=false&error_category=quota_exhausted&message_id=...`. Admins get one WhatsApp alert per
problem every `AI_ALERT_COOLDOWN_HOURS` (default 3; adjustable in Dashboard → Settings → Bot behaviour). While the AI is down Chirp reads text messages itself; it stops
waiting on providers for 2 minutes after they all fail, and never waits longer than `AI_CALL_BUDGET_SECONDS` (default 45).
Messages with no assignment cue (chatter) are not sent to the AI at all.

---

## 🧪 Running Tests

Chirp includes a thorough unit and integration test suite covering intent classification, multimodal extraction, deadline and timezone calculations, admin workflows, announcement formatting, weekly digests, and webhook idempotency.

```bash
cd backend
source .venv/bin/activate
pytest -v
```

---

## 🔒 Security & Best Practices

- **Shared Gateway Secret:** Inter-service communication between the WhatsApp Gateway and FastAPI backend is authenticated using the `X-Gateway-Secret` header with constant-time verification.
- **Idempotency & Duplicate Prevention:** Every WhatsApp message ID is indexed with unique constraints to prevent double-processing.
- **Timezone Reliability:** Internally stores all dates as UTC in the database, but strictly interprets and formats dates in `Africa/Lagos` (WAT) for Nigerian university contexts.
- **Non-blocking Scheduling:** APScheduler and persistent DB queues guarantee that reminders survive service restarts and disconnections.
- **Original Document Integrity:** Original attachments and student photos are preserved and stored securely without alteration.

### Beta dashboard setup

The dashboard needs only two settings in `frontend/.env` (see `frontend/.env.example`): `BACKEND_URL` (the backend's public HTTPS address) and `NEXT_PUBLIC_SITE_URL`. There is no password, API key or session secret in the frontend.

Super-admins and their sessions live in the database (`dashboard_users`, `dashboard_sessions`). Passwords are hashed with scrypt, sessions are random tokens stored only as hashes, last eight hours, end immediately on sign-out or when a user is disabled, and the backend takes the audit actor from the session itself. Create the first super-admin with `python -m backend.app.users_cli create you@example.com --name "You"`.

Start the dashboard as a server-rendered Next.js app; static export is not supported by the authenticated API proxy. The WhatsApp gateway QR page uses HTTP Basic Auth with username `operator` and a separate `GATEWAY_QR_PASSWORD`. Keep the gateway on a private network and do not publish its port publicly.

---

## 📄 License
ISC / MIT

---

## 🚢 Deployment

Chirp runs across three platforms (see the infrastructure diagram above): **Supabase** (database and file storage), a **small VPS** (backend and WhatsApp gateway) and **Vercel** (dashboard).

### A. Small VPS without Docker (what production uses; fits 512 MB RAM)

1. **Server:** Ubuntu with `python3-venv`, `nodejs` and `npm`; add a 2 GB swap file; create an unprivileged `chirp` user with home `/opt/chirp`.
2. **Code:** copy `backend/` to `/opt/chirp/backend`, create `/opt/chirp/venv` and `pip install -r backend/requirements.txt`. Build the gateway locally (`cd whatsapp-gateway && npm run build`), copy `dist/`, `package.json` and `package-lock.json` to `/opt/chirp/whatsapp-gateway`, then run `npm ci --omit=dev` there.
3. **Config:** `/opt/chirp/backend.env` (mode 600, from `.env.example`) and `/opt/chirp/gateway.env` (`GATEWAY_PORT`, `BACKEND_WEBHOOK_URL`, `WHATSAPP_GATEWAY_SECRET`, `GATEWAY_QR_PASSWORD`, `WHATSAPP_AUTH_DIR`). Set `OCR_ENABLED=false` on tiny servers.
4. **Services:** install `deploy/systemd/chirp-backend.service` and `chirp-gateway.service` into `/etc/systemd/system/`, then `systemctl enable --now` both. The backend unit runs `alembic upgrade head` before it starts and caps its memory.
5. **Pair WhatsApp** by opening the gateway's `/qr` page (user `operator`, password `GATEWAY_QR_PASSWORD`). It refreshes the code automatically. Expose it only while pairing, then remove the public URL. The session is kept in `WHATSAPP_AUTH_DIR`; back it up or you must scan again.
6. **Go live:** set `CLASS_GROUP_JID` to the real group and `APP_ENV=production`. Production refuses to start with placeholder secrets, `mock` AI, SQLite or local storage, and never falls back to mock AI.
7. **Create the first dashboard super-admin:** `python -m backend.app.users_cli create you@example.com --name "You"`.

### B. Dashboard on Vercel

Set these in the Vercel project:

| Variable | What it is |
|---|---|
| `BACKEND_URL` | Public HTTPS address of the backend (your VPS URL) |
| `NEXT_PUBLIC_SITE_URL` | Public dashboard URL, used for SEO |

Then set the backend's `CORS_ORIGINS` to the dashboard's origin.

### C. Everything in Docker (a bigger server)

Copy `.env.example` to `.env`, fill it in (it must include `DATABASE_URL`, e.g. Supabase) and run `docker compose up -d --build`. A bundled Postgres is optional: `docker compose --profile local-db up -d`.

### Smoke test

Try a text, a photo, a PDF and a multi-image set in a test group: review queue, approve, reminder. In production, if every AI model fails, the message is queued for manual review instead of being filled with mock data.
