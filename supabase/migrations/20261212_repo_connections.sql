-- People who commit to the same GitHub repo during the same event get connected (how = 'repo'), both ways.
-- Runs when github-sync inserts a commit moment; no extra GitHub calls.
alter table public.connections drop constraint connections_how_check;
alter table public.connections add constraint connections_how_check check (how = any (array['badge', 'hold', 'repo']));

create or replace function public.repo_connect() returns trigger
language plpgsql security definer set search_path to '' as $$
declare r text := lower(substring(new.url from '^https://github\.com/([^/]+/[^/]+)/commit/'));
begin
  if new.kind <> 'commit' or new.event_id is null or r is null then return new; end if;
  insert into public.connections (user_id, other_id, event_id, how)
  select x.a, x.b, new.event_id, 'repo'
    from (select distinct m.user_id as o from public.moments m
           where m.kind = 'commit' and m.event_id = new.event_id and m.user_id <> new.user_id
             and lower(substring(m.url from '^https://github\.com/([^/]+/[^/]+)/commit/')) = r) others,
         lateral (values (new.user_id, others.o), (others.o, new.user_id)) as x(a, b)
  on conflict (user_id, other_id) do nothing;
  return new;
end $$;
revoke execute on function public.repo_connect() from public, anon, authenticated;

drop trigger if exists moments_repo_connect on public.moments;
create trigger moments_repo_connect after insert on public.moments
  for each row when (new.kind = 'commit') execute function public.repo_connect();
