# Architecture

Hackathon Diary is a Vite + React app on Vercel. Supabase does everything else: Auth, Postgres, Storage, Realtime, Edge Functions, Cron and Queues.

Items marked "(in progress)" were being built when this page was written.

## Flow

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

## Life of a voice note (in progress)

1. You tap record and stop. The phone uploads the clip to the private `voice` bucket under `<your user id>/`.
2. The app inserts a `moments` row with `kind = voice` and the file path.
3. A trigger puts a job on the `voice_jobs` queue.
4. Cron calls `voice-index` every 15 s. It checks the cron secret, then reads the queue.
5. `voice-index` downloads the clip and asks Gemini for a transcript and a 768-dim embedding.
6. It saves `transcript` and `embedding` on the moment, then deletes the job. If Gemini is busy, the job stays and retries.
7. Setting the transcript queues a `graph_jobs` job, so the Memory graph picks it up.
8. Realtime sends the updated row to your phone. The transcript appears in the Diary.

## Life of a commit (in progress)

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
| `connections` | Postgres changes | People you met. |
| `event_members` | Postgres changes | Who checked in. |
| `event:<event_id>` | Private Broadcast | Cron sends `mark` `{label, at}` for the event clock. |
| `room:<event_id>` | Private Presence + Broadcast | Who is here now; Hold together pairing. Members can send. |

Private channels call `supabase.realtime.setAuth()` first and use `{ config: { private: true } }`.

## Edge Functions

| Function | Called by | Does | Status |
|---|---|---|---|
| `ask-ai` | Browser | Answers questions about your night; Claude for the gated login, basic answers for others; saves to `asks`. | (in progress) |
| `voice-index` | Cron, 15 s | Transcript + embedding for voice notes. | (in progress) |
| `graph-index` | Cron, 10 s | Extracts topics, tools and "stuck on" from moments; merges look-alikes; writes `graph_links`. | (in progress) |
| `github-sync` | Cron, 1 min | Turns new commits into moments. | (in progress) |
| `make-memory` | Browser | Builds your memory story card for the night. | (in progress) |
