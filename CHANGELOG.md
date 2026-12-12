# Changelog

Hackathon Diary is in beta (0.x). Minor versions add features or change behavior; patch versions fix bugs.

## 0.3.1 (2026-12-12): the replay on phones

- Phone landing (under 1000 px) gets its own replay: a phone-sized card where the app acts out each step, the moments land, the story slides play and "Your night, kept." closes the loop, with the Supabase products for each step underneath.
- Phone copy matches desktop: "You build. It keeps the diary." and moments first. Under the hood and GitHub at the top right. The People card mentions Hold together, same repo and co-authors.

## 0.3.0 (2026-12-12): the night replays itself

- Desktop landing (1000 px and wider) is now a self-playing replay of a sample night. A flat isometric room where people walk, chat, scan a badge, hold phones together and demo on stage; a phone beside it acts out each step and the moment lands in the diary; the Supabase products stack up in the bottom bar (9 of 9); the night ends in a five-slide memory story and "Interested? Try it now." About 52 s per loop; hover pauses it; the bar at the top of the footer scrubs. Sample data only, no database calls. The phone landing is unchanged.
- Hero copy puts moments first: "Notes, photos, voice and commits become moments on one live timeline". The phone shows a live moment count.
- People who commit to the same GitHub repo during the same event are connected automatically, both ways (`connections.how = 'repo'`, trigger `repo_connect` on commit moments). People shows them as "Same repo" with a toast.
- "Under the hood" is the one name for the flow diagram: top bar of the landing, the Live + QR card and the phone landing link. Each replay step has "See the flow →" into its chapter. The flow's "Connect a repo" chapter gains a "Same repo? Connected" step.
- GitHub link in the top bar.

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
