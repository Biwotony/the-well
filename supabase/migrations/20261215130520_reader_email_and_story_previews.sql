-- Reader identities stay distinct from consent to receive the weekly story.
create table public.subscribers (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  confirmed boolean not null default false,
  source_story text,
  created_at timestamptz not null default now(),
  weekly_opt_in boolean not null default false,
  preference_updated_at timestamptz
);
alter table public.subscribers enable row level security;
revoke all on public.subscribers from public, anon, authenticated;
grant select, update(weekly_opt_in) on public.subscribers to authenticated;
create policy subscriber_read on public.subscribers for select to authenticated using ((select auth.uid())=id);
create policy subscriber_preferences on public.subscribers for update to authenticated
  using ((select auth.uid())=id and confirmed) with check ((select auth.uid())=id and confirmed);

create function app_private.reader_preference_time() returns trigger
language plpgsql set search_path='' as $$
begin
  new.preference_updated_at := now();
  return new;
end $$;
revoke all on function app_private.reader_preference_time() from public, anon, authenticated;
create trigger reader_preference_time before update of weekly_opt_in on public.subscribers
  for each row when (old.weekly_opt_in is distinct from new.weekly_opt_in)
  execute function app_private.reader_preference_time();

create function app_private.sync_reader_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.deleted_at is not null or nullif(new.email,'') is null or new.is_anonymous then
    delete from public.subscribers where id=new.id;
    return new;
  end if;
  insert into public.subscribers as s(id,email,confirmed,source_story,created_at)
  values(new.id,new.email,new.email_confirmed_at is not null,
    (select slug from public.story_series where slug=new.raw_user_meta_data->>'source_story'
      and status='published' and published_at<=now() limit 1),new.created_at)
  on conflict(id) do update set email=excluded.email, confirmed=excluded.confirmed,
    weekly_opt_in=s.weekly_opt_in and s.email=excluded.email and excluded.confirmed;
  return new;
end $$;
revoke all on function app_private.sync_reader_email() from public, anon, authenticated;
-- The existing on_auth_user_created creates profiles and roles. Never replace it.
create trigger sync_reader_email after insert or update of email,email_confirmed_at,deleted_at on auth.users
  for each row execute function app_private.sync_reader_email();

-- Start open until OTP delivery has been verified. This switch also protects direct table reads.
create table app_private.reader_access (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  open_slugs text[] not null default '{}'
);
revoke all on app_private.reader_access from public,anon,authenticated;
insert into app_private.reader_access(enabled) values(false);

create function app_private.reader_full_access(story_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from app_private.reader_access a where not a.enabled
    or exists(select 1 from public.story_series s where s.id=story_id and s.slug=any(a.open_slugs)))
    or exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null
      and u.deleted_at is null and not u.is_anonymous and nullif(u.email,'') is not null);
$$;
revoke all on function app_private.reader_full_access(uuid) from public;
grant execute on function app_private.reader_full_access(uuid) to anon,authenticated;
create policy reader_verified_access on public.story_episodes as restrictive for select to anon,authenticated
  using(app_private.reader_full_access(series_id));

create function public.reader_episodes(story_id uuid)
returns table(id uuid,series_id uuid,episode_number integer,title text,excerpt text,body text,
  reading_minutes integer,published_at timestamptz,locked boolean)
language sql stable security definer set search_path='' as $$
  with access as (select app_private.reader_full_access(story_id) as allowed)
  select e.id,e.series_id,e.episode_number,e.title,case when a.allowed then e.excerpt else '' end,
    case when a.allowed then e.body else
      left(array_to_string((regexp_split_to_array(trim(e.body),E'\n[[:space:]]*\n'))[1:least(3,
        greatest(0,cardinality(regexp_split_to_array(trim(e.body),E'\n[[:space:]]*\n'))-1))],E'\n\n'),1400)
    end, e.reading_minutes,e.published_at,not a.allowed
  from public.story_episodes e join public.story_series s on s.id=e.series_id cross join access a
  where e.series_id=story_id and e.status='published' and e.published_at<=now()
    and s.status='published' and s.published_at<=now()
  order by e.episode_number limit 50;
$$;
revoke all on function public.reader_episodes(uuid) from public;
grant execute on function public.reader_episodes(uuid) to anon,authenticated;
notify pgrst,'reload schema';
