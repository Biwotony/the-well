-- Minimal Supabase Auth stub for deterministic PostgreSQL authorization tests.
-- auth.users carries only the columns the migration chain references
-- (identity, metadata, and the reader-email sync fields from
-- 20261215130520_reader_email_and_story_previews.sql); it is not a copy of
-- the real Supabase Auth schema.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create schema extensions;
grant usage on schema auth, public to anon, authenticated;
create table auth.users (
  id uuid primary key,
  email text,
  email_confirmed_at timestamptz,
  deleted_at timestamptz,
  is_anonymous boolean not null default false,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
