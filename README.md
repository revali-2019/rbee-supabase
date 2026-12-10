# Hackathon Diary

Your hackathon, replayed as your portfolio.

**Live:** https://rbee-supabase.vercel.app

Built live in 90 minutes with Claude Code at Supabase Builder Day NYC (2026-12-10).

> Status: all features below are live.

## What it does

- **Diary**: a live timeline of your night: notes, milestones, prompts, photos, voice notes and GitHub commits. Voice notes get a transcript a few seconds later.
- **Memory card**: one tap turns your moments into a short story of the night, which you can save or share as a PNG.
- **Ask AI**: ask questions about your own night. Answers cite your moments, and search works by meaning.
- **Moment button**: one tap to save a moment from any tab: a note, photo, voice note or milestone.
- **People**: your card, a one-time badge QR, "Hold together" to connect, people you met, sponsors and your memory graph.
- **Live + QR**: your project card and invite QR, live room numbers, who is here now, and a Supabase view that shows each product at work.
- **Events**: the app checks you in to the event that is open now. You can also check in by code or `?e=` link. The host picks the clock length in minutes, starts it and can stop it; everyone gets a countdown and time marks.
- **Sign in**: start as a guest (no sign-up), keep it with GitHub, then come back with Face ID (passkey).
- **Memory graph**: AI links your moments into topics, tools and "stuck on" items, and shows people working on the same things.

## Supabase products used

| Product | What it does here |
|---|---|
| Auth | Anonymous guest sign-in on first visit; link GitHub later to keep your diary (manual identity linking); Face ID / passkeys (WebAuthn) to come back without a password. |
| Postgres + RLS | All app data (profiles, events, moments, asks, connections, graph). RLS is on for every table. |
| Realtime | Postgres changes for the timeline, people and graph; Presence for "here now" and Hold together; private Broadcast for event clock marks. |
| Storage | Private buckets for photos, voice notes and memory images. You write only to your own folder; readers get signed URLs. |
| Edge Functions | `ask-ai`, `voice-index`, `graph-index`, `github-sync`, `make-memory`. |
| Cron | Calls `graph-index` every 10 s, `voice-index` every 15 s and `github-sync` every minute. Sends event clock marks every 10 s. |
| Queues (pgmq) | `voice_jobs` and `graph_jobs`, filled by triggers on new moments. |
| pgvector + HNSW | 768-dim embeddings on moments and graph nodes for search by meaning and merging look-alike topics. |
| Vault | Holds the cron secret that Edge Functions check on every Cron call. |

## How it flows

```mermaid
flowchart LR
  Phone[Phone browser] -->|anon / GitHub| Auth[Supabase Auth]
  Phone -->|moments, RLS| DB[(Postgres + pgvector)]
  Phone -->|photo, voice| ST[Storage private buckets]
  DB -->|postgres changes| RT[Realtime]
  RT --> Phone
  DB -->|triggers| Q[Queues pgmq]
  Cron[Cron] --> EF[Edge Functions]
  Q --> EF
  EF -->|transcribe, embed, extract| Gemini
  EF -->|answers| Claude
  EF -->|commits| GitHub
  EF --> DB
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Step-by-step explainer: https://rbee-supabase.vercel.app/flow

## Run it locally

```bash
npm i
npm run dev
```

The Supabase URL and publishable key are in `src/lib/supabase.ts`. To use your own project, change them there. Only the publishable key goes in the browser.

Supabase project settings:

- Auth: allow anonymous sign-ins.
- Auth: enable the GitHub provider.
- Auth: allow manual identity linking.

Edge Function secrets (names only):

- `ANTHROPIC_API_KEY`
- `GEMINI_API_KEY`
- `GITHUB_TOKEN`
- `AI_FULL_GITHUB` (the one GitHub login that gets Claude answers and stories; everyone else gets Gemini answers and a template story)

## Repo map

| Path | What |
|---|---|
| `src/App.tsx` | App shell: header, event pill, tab bar, sheets. |
| `src/lib/` | Supabase client, session (guest, profile, check-in), theme. |
| `src/ui/` | Shared icons. |
| `src/tabs/<slice>/` | One folder per tab: `diary`, `ask`, `people`, `live`, `events`, `graph`. |
| `supabase/functions/<fn>/` | One folder per Edge Function. |

## Screenshots

Light theme, phone size. A fresh guest has an empty diary.

| Landing | Diary | Moment sheet |
|---|---|---|
| ![Landing](docs/screens/landing.png) | ![Diary](docs/screens/diary.png) | ![Moment sheet](docs/screens/moment-sheet.png) |

| Ask AI | People | Events |
|---|---|---|
| ![Ask AI](docs/screens/ask.png) | ![People](docs/screens/people.png) | ![Events](docs/screens/events.png) |

| Live + QR | Live now | Live: Supabase |
|---|---|---|
| ![Live + QR](docs/screens/live-share.png) | ![Live now](docs/screens/live-now.png) | ![Live: Supabase](docs/screens/live-supabase.png) |

## See it work

An interactive explainer shows each flow step by step: https://rbee-supabase.vercel.app/flow

- Voice note: https://rbee-supabase.vercel.app/flow#voice
- Ask AI: https://rbee-supabase.vercel.app/flow#ask
- Chaos (what happens when things fail): https://rbee-supabase.vercel.app/flow#chaos

It was prepared before the build as an explainer, updated to match what shipped.

## Credits

Built by Aether Technology Services with Claude Code, on Supabase and Vercel.

## License

MIT © 2026 Aether Technology Services. See [LICENSE](LICENSE).
