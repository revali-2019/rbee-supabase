-- Lean cron: call Edge Functions only when there is work.
-- Before: graph-index (10 s), voice-index (15 s), github-sync (1 min) were called every time,
-- about 15,800 function calls a day with nobody using the app.

-- Call fn only when the pgmq queue has a message ready to read.
create or replace function public.kick_if_queued(fn text, queue text)
returns bigint language plpgsql security definer set search_path to '' as $$
declare ready boolean;
begin
  execute format('select exists (select 1 from pgmq.%I where vt <= now())', 'q_' || queue) into ready;
  if not ready then return null; end if;
  return public.kick(fn);
end $$;

-- Call github-sync only while an event is open (check-in window: 2 h before start to 2 h after end).
-- Outside events, signed-in users sync their own repo from the app (github-sync with their JWT).
create or replace function public.kick_github_sync()
returns bigint language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.events
                 where now() between starts_at - interval '2 hours' and ends_at + interval '2 hours') then
    return null;
  end if;
  return public.kick('github-sync');
end $$;

revoke all on function public.kick_if_queued(text, text) from public, anon, authenticated;
revoke all on function public.kick_github_sync() from public, anon, authenticated;

select cron.alter_job((select jobid from cron.job where jobname = 'graph-index'),
  command := $$select public.kick_if_queued('graph-index', 'graph_jobs')$$);
select cron.alter_job((select jobid from cron.job where jobname = 'voice-index'),
  command := $$select public.kick_if_queued('voice-index', 'voice_jobs')$$);
select cron.alter_job((select jobid from cron.job where jobname = 'github-sync'),
  command := $$select public.kick_github_sync()$$);

-- send-marks: only does work while some event has unsent marks; every 10 s is cheap SQL, keep it.
-- Keep cron's own run log small (it grows ~24k rows a day).
select cron.schedule('purge-cron-log', '17 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);

-- Daily: delete guest (anonymous) accounts older than 7 days, with their Storage files (Edge Function cleanup-guests).
select cron.schedule('cleanup-guests', '23 4 * * *', $$select public.kick('cleanup-guests')$$);
