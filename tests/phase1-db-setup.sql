-- Isolated CI only. In scripts/ci-db-tests.sh the reader migration
-- (20261215130520_reader_email_and_story_previews.sql) runs before this
-- file, so the real public.subscribers table already exists and the
-- create below is a no-op. It is kept so the previous hand-listed CI
-- chain, which omits that migration, still works until the workflow
-- change in docs/ci-workflow.patch lands. The admin user is what the
-- owner-inbox and scheduled-agent tests act as.
create table if not exists public.subscribers(confirmed boolean, weekly_opt_in boolean);
insert into auth.users(id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
update public.user_roles set role='admin' where user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
