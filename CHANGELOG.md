# Changelog

Hackathon Diary is in beta (0.x). Minor versions add features or change behavior; patch versions fix bugs.

## 0.2.0 (2026-12-12): lean guests

- Guests keep their diary on the phone (IndexedDB). No account and no Supabase calls until they keep it with GitHub; keeping uploads the phone diary once.
- Sample night: a built-in event anyone can open any time, with sample moments, commits, photos, people and a memory. Guests start in it.
- Memory story and Ask AI work on the phone for guests; People and Live explain what needs GitHub.
- Commits: GitHub users see that every public repo pushed today comes in by itself; Sync now button; sync on opening the Diary.
- Cron calls Edge Functions only when a queue has work; github-sync runs every minute only while an event is open; daily purge of the cron log; daily cleanup of guest accounts older than 7 days (new `cleanup-guests` function).
- Live numbers refresh every 15 s, only while the Live view is open. Usage tracking no longer calls the auth server.
- Fix: the end-of-night memory card showed white text on a white card.

## 0.1.0 (2026-12-10): Supabase Builder Day NYC entry

- The app as built in the 90-minute session: Diary, Ask AI, People, Live + QR, Memory, /flow. NYC 2nd place.
