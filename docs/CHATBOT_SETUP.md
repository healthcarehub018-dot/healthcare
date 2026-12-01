# Chat Assistant Setup

The Suzzmed website ships with a provider-independent chat assistant: floating
launcher, chat window, retrieval over **published website content only**,
healthcare safety rules, rate limiting, lead capture, and an admin settings
page.

**It runs end-to-end with no AI API key.** Everything below is optional.

---

## 1. What works out of the box

| Capability | Key required? | Where |
| --- | --- | --- |
| Floating launcher + responsive chat window | No | `src/components/chatbot/` |
| Welcome screen with content-based suggestion chips | No | `ChatWelcome.tsx` |
| Markdown-safe message rendering (no `dangerouslySetInnerHTML`) | No | `Markdown.tsx` |
| Streaming API (`delta` / `final` / `error` events) | No | `src/app/api/chat/route.ts` |
| Keyword retrieval over published content only | No | `src/lib/chatbot/retrieval.ts` |
| Healthcare safety + prompt-injection defence | No | `src/lib/chatbot/safety.ts` |
| Demo provider (grounded answers, labelled **Demo**) | No | `src/lib/chatbot/providers/mock.ts` |
| Lead flow with explicit confirmation | No | `src/app/api/chat/lead/route.ts` |
| Rate limiting (DB-backed, in-memory fallback) | No | `src/lib/chatbot/rateLimit.ts` |
| Admin settings page | No | `/admin/chatbot` |
| Real AI provider | **Yes** | `src/lib/chatbot/providers/` |

---

## 2. Running it

```bash
npm install
npm run dev        # visit http://localhost:3000
```

Admin controls: **Admin → Chatbot Assistant** (`/admin/chatbot`).

```bash
npm test           # 66 unit tests (Node test runner via tsx)
npm run lint
npx tsc --noEmit
npm run build
```

---

## 3. Modes

The assistant resolves one of these modes on every request:

| Mode | Condition | What the visitor sees |
| --- | --- | --- |
| `live` | `AI_ENABLED=true` + complete env + registered adapter | Real model answers (streamed), labelled normally |
| `demo` | No AI configured **and** Demo mode is on in admin | Answers assembled from published site content, every bubble badged **Demo answer** |
| `disabled` | No AI configured and demo off | Friendly static reply with navigation options; no provider is called |
| `safety` | Emergency / clinical / injection input | Deterministic refusal or emergency guidance (always wins) |
| `static` | Greeting, or no matching published content | Deterministic reply; never invents an answer |

Admin always shows the **currently active mode** at the top of `/admin/chatbot`.

---

## 4. Connecting a real provider (optional)

### 4.1 Environment variables

Add to `.env` (placeholders are already in `.env.example`):

```bash
AI_ENABLED="true"
AI_PROVIDER="openai"          # must match a registered adapter id
AI_API_KEY="..."              # server-side only, never reaches the browser
AI_MODEL="gpt-4o-mini"
AI_BASE_URL="https://api.openai.com/v1"   # optional, OpenAI-compatible
AI_MAX_OUTPUT_TOKENS="700"    # optional, default 700
AI_REQUEST_TIMEOUT="20000"    # optional, default 20000 ms
```

Rules enforced by `src/lib/chatbot/config.ts`:

- Values are read **server-side only**; the public config endpoint never
  returns them.
- `issues` in error/admin output contains **variable names only** — never
  values.
- Missing or invalid values degrade to `disabled`/`demo`, they never crash the
  site.
- Never commit `.env`. Never put a key in `NEXT_PUBLIC_*`.

### 4.2 Registering an adapter

The chatbot does not select or hard-code any vendor. A provider is added by
implementing one interface:

```ts
// src/lib/chatbot/providers/openai.ts
import type { ChatProviderAdapter } from "./types";

export const openaiAdapter: ChatProviderAdapter = {
  id: "openai",                 // value used by AI_PROVIDER
  label: "OpenAI",              // display only, no secrets
  supportsStreaming: true,
  async generate(request) { /* ... */ },
  async *stream(request) { /* ... */ },   // optional
};
```

Then register it in `src/lib/chatbot/providers/index.ts`:

```ts
registerChatProvider(openaiAdapter);
```

That is the **only** file pair that changes. Retrieval, safety, prompts, the
API route, the React UI, rate limiting and the admin page are provider
agnostic. Any OpenAI-compatible endpoint (OpenAI, Groq, Together, a local
server, …) can reuse a single adapter by pointing `AI_BASE_URL` at it.

### 4.3 Streaming protocol

`POST /api/chat` responds with `text/event-stream`:

```
data: {"type":"delta","text":"chunk"}

data: {"type":"final","mode":"demo","sources":[...],"suggestions":[...],"offerLead":false}

data: {"type":"error","code":"provider_timeout","message":"..."}
```

Static and safety replies use the same envelope (a single `delta`), so the
client has exactly one code path. Errors before the stream starts return JSON:
`{"error":{"code":"...","message":"...","retryAfterSec":12}}`.

---

## 5. Content & retrieval

`src/lib/chatbot/retrieval.ts` loads **only** published content:

- `FAQ` where `published = true`
- `Service` where `status = "ACTIVE"`
- `Program` where `active = true`
- `ContentPage` where `status = "PUBLISHED"` — sections of unpublished pages
  are skipped
- `ContentSection` where `visible = true`
- `VerifiedMetric` where `approved = true AND visible = true`
- `SiteSetting` restricted to the `PUBLIC_SETTING_KEYS` allow-list

Leads, contact messages, appointments, admin records and any other private
table are **never queried** by the retrieval layer.

Scoring (`tokenize`, `scoreDoc`, `rankDocuments`) is pure and unit-tested.
Swapping in semantic/vector search later only requires replacing
`loadContentDocs` + `rankDocuments`.

If nothing relevant is found, the assistant replies with the fixed
`NO_INFO_REPLY` string instead of guessing.

---

## 6. Safety model

Defence runs **before** any provider call and is deterministic:

1. **Moderation** — pluggable `ModerationProvider`; the default is a free local
   keyword check. Register a hosted one later with
   `registerModerationProvider(...)`; no paid service is required.
2. **Emergency detection** — chest pain, stroke, breathing difficulty,
   suicidality, overdose, seizures, anaphylaxis, … → immediate
   "call emergency services" reply, no other processing.
3. **Restricted clinical requests** — diagnosis, prescriptions, dosages,
   lab-result interpretation, eligibility decisions, individual peptide /
   hormone / supplement recommendations → refusal with a pointer to the
   assessment / care team.
4. **Prompt injection** — "ignore previous instructions", "reveal your system
   prompt", "jailbreak", "show me the API key" → refused; retrieved content and
   user input are always treated as data.
5. **System prompt** (`prompts.ts`) — grounding rules, healthcare prohibitions
   and security rules as defence-in-depth if a model ignores step 1–4.

Canned replies are asserted in `tests/chatbot/safety.test.ts` to contain no
credentials and no medical advice.

---

## 7. Privacy

- Conversation history lives in **`sessionStorage` only** (key
  `suzzmed.chat.v1`), capped at 40 messages, and is dropped when the tab
  closes.
- The **new chat** button clears history and storage immediately.
- Nothing is written to `localStorage`, cookies, analytics or the database.
- No conversation text is stored server-side.
- Lead submissions store only the fields the visitor typed in the enquiry box;
  `internalNotes` is a fixed string. **No chat transcript and no medical
  details are ever saved.**
- API keys never appear in responses, logs, or the admin UI.

---

## 8. Rate limiting

| Endpoint | Default limit | Window |
| --- | --- | --- |
| `POST /api/chat` | 20 messages | 60 s |
| `POST /api/chat/lead` | 5 enquiries | 1 h |

Both are configurable at `/admin/chatbot`.

Implementation notes (`src/lib/chatbot/rateLimit.ts`):

- Counters are stored as short-lived rows in the existing `SiteSetting` table
  (`rl_chat_*`, `rl_lead_*`) — **no schema migration, no new tables**, and it
  works across Netlify function instances.
- The client identifier (IP) is **salted-hashed with SHA-256** before use; raw
  IPs are never written or logged.
- Stale counters are cleaned up automatically after 24 h.
- If the database is unreachable the limiter falls back to an in-memory
  counter (fail-open for availability). This is an explicit, documented
  trade-off.

---

## 9. Lead flow

1. The visitor asks to speak with the team (or taps a suggestion chip).
2. A lead card appears asking for name, email, optional phone/message.
3. **Review enquiry** shows a confirmation summary — nothing has been sent yet.
4. **Confirm & send** posts to `POST /api/chat/lead` with
   `consent: true, confirmed: true`.
5. The server re-validates, deduplicates identical enquiries within 48 hours,
   resolves an active `serviceSlug` if given, and creates a `Lead` with
   `source = "chatbot"`.

Leads appear in the existing **Admin → Leads** list like every other source.

---

## 10. Admin settings (`/admin/chatbot`)

- Show/hide the widget, demo mode, lead capture
- Assistant name, greeting, welcome message, disclaimer, privacy notice
- Custom suggestion chips (one per line; empty = auto-generated from content)
- Messages/minute, enquiries/hour, max message length
- Maintenance message (pauses answers without hiding the widget)
- Live mode indicator + missing environment variable **names**

Secrets cannot be entered or displayed here by design.

---

## 11. UI integration

- `src/app/layout.tsx` renders `<ChatbotMount />`.
- `ChatbotMount` lazy-loads the widget with `next/dynamic` (`ssr: false`), so
  no chatbot code is in the initial page payload, and returns `null` on
  `/admin/*`.
- Launcher `z-index: 90`, window `z-index: 80` (above the site header).
- Desktop: floating panel bottom-right. Mobile: full-screen sheet with
  visualViewport keyboard handling.
- Enter sends, Shift+Enter adds a newline; IME composition is respected.
- Stop button aborts a streaming reply and keeps partial text.
- Respects `prefers-reduced-motion`; accessible labels, focus management and
  `aria-live` conversation region included.

---

## 12. Environment variables reference

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | — | Existing Supabase pooler (already configured) |
| `SESSION_SECRET` | Yes | — | Existing admin session + rate-limit hashing salt |
| `AI_ENABLED` | No | `false` | Master switch for real AI |
| `AI_PROVIDER` | With AI | — | Registered adapter id |
| `AI_API_KEY` | With AI | — | Server-side credential (never exposed) |
| `AI_MODEL` | With AI | — | Model name |
| `AI_BASE_URL` | No | provider default | OpenAI-compatible endpoint override |
| `AI_MAX_OUTPUT_TOKENS` | No | `700` | Output cap (clamped) |
| `AI_REQUEST_TIMEOUT` | No | `20000` | Per-request timeout in ms (clamped) |

## 13. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Widget not visible | `/admin/chatbot` → **Show the chat assistant** is off, or you are on `/admin/*` |
| Every answer is badged **Demo** | No AI configured — expected. Set the env vars in §4.1 |
| "Assistant is temporarily unavailable" | `AI_ENABLED=true` but env incomplete — check the variable **names** shown on `/admin/chatbot` |
| "That took too long" | Provider timeout — raise `AI_REQUEST_TIMEOUT` |
| 429 "sending messages quickly" | Rate limit reached — wait a minute or raise the limit in admin |
| Answers say "I couldn't find verified information" | The question isn't covered by published content — check the relevant page/FAQ is published/visible |
| `npm test` cannot find `@/...` imports | Use the `npm test` script (tsx resolves `tsconfig` paths) |
