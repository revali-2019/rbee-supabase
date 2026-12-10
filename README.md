# Hackathon Diary

Your hackathon, replayed as your portfolio.

**Live:** https://rbee-supabase.vercel.app

Built live in 90 minutes with Claude Code at Supabase Builder Day NYC (2026-12-10).

> Status: the app shell, guest sign-in, GitHub linking and event check-in are live. Items marked "(in progress)" were being built during the session when this README was written.

## What it does

- **Diary**: a live timeline of your night: notes, milestones, prompts, photos, voice notes and GitHub commits. (in progress)
- **Ask AI**: ask questions about your own night; answers cite your moments, search works by meaning. (in progress)
- **Moment button**: one tap to save a moment from any tab. (in progress)
- **People**: your card, a one-time badge QR, "Hold together" to connect, people you met, sponsors. (in progress)
- **Live + QR**: live room numbers, who is here now, your project card and invite QR. (in progress)
- **Events**: check in by code or `?e=` link; the host starts the clock and everyone gets time marks. (check-in live; list and clock in progress)
- **Memory graph**: AI links your moments into topics, tools and people working on the same things. (in progress)

## Supabase products used

| Product | What it does here |
|---|---|
| Auth | Anonymous guest sign-in on first visit; link GitHub later to keep your diary (manual identity linking). |
| Postgres + RLS | All app data (profiles, events, moments, asks, connections, graph). RLS is on for every table. |
| Realtime | Postgres changes for the timeline, people and graph; Presence for "here now" and Hold together; private Broadcast for event clock marks. |
| Storage | Private buckets for photos, voice notes and memory images. You write only to your own folder; readers get signed URLs. |
| Edge Functions | `ask-ai`, `voice-index`, `graph-index`, `github-sync`, `make-memory`. (in progress) |
| Cron | Calls `graph-index` every 10 s, `voice-index` every 15 s and `github-sync` every minute. |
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

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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
- `AI_FULL_GITHUB` (the one GitHub login that gets Claude answers; everyone else gets basic answers)

## Repo map

| Path | What |
|---|---|
| `src/App.tsx` | App shell: header, event pill, tab bar, sheets. |
| `src/lib/` | Supabase client, session (guest, profile, check-in), theme. |
| `src/ui/` | Shared icons. |
| `src/tabs/<slice>/` | One folder per tab: `diary`, `ask`, `people`, `live`, `events`, `graph`. |
| `supabase/functions/<fn>/` | One folder per Edge Function. (in progress) |

## Screenshots

| Diary | Ask AI | People | Live | Memory graph |
|---|---|---|---|---|
| (coming) | (coming) | (coming) | (coming) | (coming) |

## Credits

Built by Aether Technology Services with Claude Code, on Supabase and Vercel.

## License

MIT © 2026 Aether Technology Services. See [LICENSE](LICENSE).
