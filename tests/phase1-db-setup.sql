-- Isolated CI only. The reader migration
-- (20261215130520_reader_email_and_story_previews.sql) now runs before this
-- file in scripts/ci-db-tests.sh, so the real public.subscribers table
-- exists and no stub is needed here. This only seeds the admin user the
-- owner-inbox and scheduled-agent tests act as.
insert into auth.users(id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
update public.user_roles set role='admin' where user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
