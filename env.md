# Remaining Environment Variables to Configure

All other variables in `backend/.env` and `whatsapp-gateway/.env` are already filled. Only the variables below still need your real values before launch.

---

## 1. `INITIAL_ADMIN_JIDS` (`backend/.env`)

Comma-separated list of WhatsApp JIDs for class reps / admins who can approve, reject, and manage assignments.

### How to build it
1. Take each admin's phone number in international format **without `+`, spaces, or dashes** (e.g., Nigeria `+234 801 234 5678` → `2348012345678`).
2. Append `@s.whatsapp.net`:
   ```env
   INITIAL_ADMIN_JIDS=2348012345678@s.whatsapp.net,2348098765432@s.whatsapp.net
   ```
3. *(Optional)* If you want to double-check (or if WhatsApp uses an `@lid`), have the admin send a private DM to the bot and check `senderJid` in the `gateway` logs.

---

## 2. `CLASS_GROUP_JID` (`backend/.env`)

The WhatsApp JID of your target class group (e.g., `120363028392039203@g.us`). Group JIDs cannot be guessed from a phone number.

### How to get it
1. Start/deploy `gateway` and scan the QR code printed in the `gateway` logs to link the bot's WhatsApp account.
2. Add that WhatsApp account to your class group.
3. Send any test message in the class group.
4. Check the logs:
   - **`gateway` logs** (`whatsapp-gateway/src/message-handler.ts`): look for `chatJid` ending in `@g.us`.
   - **`backend` logs** (`backend/app/services/orchestrator.py`): logs `Ignoring message ... from non-target group <chatJid>` when the group doesn't match `CLASS_GROUP_JID` yet.
5. Copy that `...@g.us` value into `CLASS_GROUP_JID` in `backend/.env` (and your PaaS `backend` env vars) and restart/redeploy `backend`.

---

## 3. `AI_API_KEY` (`backend/.env`)

Required when `AI_PROVIDER=gemini` (currently configured with `AI_MODEL=gemini-2.5-flash`).

### Where to get it
- **Gemini:** Create an API key in [Google AI Studio](https://aistudio.google.com/apikey) and paste it into `AI_API_KEY`.
- *(If switching to OpenAI instead, set `AI_PROVIDER=openai`, `AI_MODEL=gpt-4o-mini`, and get a key from the [OpenAI Platform](https://platform.openai.com/api-keys).)*

---

## PaaS Deployment Note

When copying your `.env` values into Rumpty Cloud:
- Set `APP_ENV=production` and `DEBUG=false` on `backend`.
- Swap `DATABASE_URL` host to the internal Rumpty Postgres host (`pg-1dc939.db.rumpty.internal`).
- Swap `WHATSAPP_GATEWAY_URL` (`backend`) and `BACKEND_WEBHOOK_URL` (`gateway`) to each service's internal PaaS URL.
