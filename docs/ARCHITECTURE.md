# Architecture

Hackathon Diary is a Vite + React app on Vercel. Supabase does everything else: Auth, Postgres, Storage, Realtime, Edge Functions, Cron and Queues.

All parts below are live.

## Flow

Interactive version: https://rbee-supabase.vercel.app/flow (prepared before the build as an explainer, updated to match what shipped).

```mermaid
flowchart LR
  subgraph Browser
    Phone[Phone / laptop]
  end
  subgraph Supabase
    Auth[Auth: anonymous + GitHub]
    DB[(Postgres + RLS + pgvector)]
    ST[Storage: photos, voice, memories]
    RT[Realtime: changes, Presence, Broadcast]
    Q[Queues: voice_jobs, graph_jobs]
    Cron[Cron]
    Vault[Vault: cron secret]
    EF[Edge Functions]
  end
  Phone --> Auth
  Phone --> DB
  Phone --> ST
  RT --> Phone
  DB --> RT
  DB -->|triggers| Q
  Cron -->|x-cron-secret| EF
  Vault -.checks.-> EF
  EF --> Q
  EF --> DB
  EF --> Gemini[Gemini: transcribe, embed, extract]
  EF --> Claude[Claude: Ask AI answers]
  EF --> GitHub[GitHub: commits]
  Phone -->|ask| EF
```

## Guests and the Sample night

Guests keep their diary on the phone (IndexedDB): no account, no Supabase calls. The Sample night is built into the app (sample data) and always open. "Keep with GitHub" signs in and uploads the phone diary once. Only signed-in users use Supabase quota.

## Life of a voice note

1. You tap record and stop. The phone uploads the clip to the private `voice` bucket under `<your user id>/`.
2. The app inserts a `moments` row with `kind = voice` and the file path.
3. A trigger puts a job on the `voice_jobs` queue.
4. Cron calls `voice-index` every 15 s. It checks the cron secret, then reads the queue.
5. `voice-index` downloads the clip and asks Gemini for a transcript and a 768-dim embedding. Free-tier quotas are per model, so on a 429 or 503 it tries the next Gemini model in its list.
6. It saves `transcript` and `embedding` on the moment, then deletes the job. If every model is busy, the job stays in the queue and comes back after the 90 s visibility timeout.
7. Setting the transcript queues a `graph_jobs` job, so the Memory graph picks it up.
8. Realtime sends the updated row to your phone. The transcript appears in the Diary.

## Life of a commit

1. You link GitHub and pick a repo. It is saved in `repos`.
2. Cron calls `github-sync` every minute.
3. `github-sync` reads new commits since `last_sha` from the GitHub API.
4. Each commit becomes a `moments` row with `kind = commit`, the `sha` and the `url`. A unique key on (user, sha) stops duplicates.
5. A trigger queues a `graph_jobs` job; `graph-index` pulls out topics and tools.
6. Realtime shows the commit in your Diary within seconds.

## Security notes

- RLS is on for every table. You read and write your own rows; event members see moments marked `event`.
- Storage buckets are private. Writes must go under your own folder (`<auth.uid()>/`). Readers get short signed URLs.
- Queue RPCs (`queue_read`, `queue_send`, `queue_delete`) and `graph_match_node` run with the service role only.
- `asks` and `memories` rows are inserted only by Edge Functions (service role).
- Badge codes and hold requests have no client access; RPCs handle them. Badge codes expire in 40 s.
- Cron calls carry a secret header. The secret lives in Vault; functions check it with `check_cron_secret`.
- Claude answers are gated to one GitHub login, set by the `AI_FULL_GITHUB` secret. Everyone else gets basic answers.
- The browser holds only the publishable key. API keys live in Edge Function secrets.

## Realtime topics

| Topic | Type | What |
|---|---|---|
| `moments` | Postgres changes | New and updated moments for the Diary timeline. |
| `graph_links` | Postgres changes | Refreshes the Memory graph. |
| `connections` | Postgres changes | People you met: Meet badge, Hold together, or same repo in the same event (trigger `repo_connect` on commit moments). |
| `event_members` | Postgres changes | Who checked in. |
| `event:<event_id>` | Private Broadcast | Cron sends `mark` `{label, at}` for the event clock. |
| `room:<event_id>` | Private Presence + Broadcast | Who is here now; Hold together pairing. Members can send. |

Private channels call `supabase.realtime.setAuth()` first and use `{ config: { private: true } }`.

## Edge Functions

| Function | Called by | Does | Status |
|---|---|---|---|
| `ask-ai` | Browser | Answers questions about your night from your moments (search by meaning). Claude answers only for the `AI_FULL_GITHUB` login; everyone else gets a Gemini Flash answer, or a template if Gemini is busy. Limit 20 asks an hour. Saves to `asks`. | Live |
| `voice-index` | Cron checks the queue every 15 s; calls it only when a job waits | Transcript + embedding for voice notes. Falls back across Gemini models on 429/503. | Live |
| `graph-index` | Cron checks the queue every 10 s; calls it only when a job waits | Extracts topics, tools and "stuck on" from moments; merges look-alikes by embedding; writes `graph_links`. Falls back across Gemini models. | Live |
| `github-sync` | Cron every minute while an event is open; the Diary (on open, at most every 2 min, and Sync now) | Turns new commits into moments. | Live |
| `cleanup-guests` | Cron, daily | Deletes guest accounts older than 7 days, with their files. | Live |
| `make-memory` | Browser | Builds your story of the night from your moments and saves it in `memories`. Claude writes it for the `AI_FULL_GITHUB` login; others get a template story. The app draws the card and saves or shares it as a PNG. | Live |
