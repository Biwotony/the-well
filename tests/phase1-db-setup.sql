-- Isolated CI only. Supply the minimal reader table owned by the separate reader-gate deployment.
create table if not exists public.subscribers(confirmed boolean, weekly_opt_in boolean);
insert into auth.users(id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
update public.user_roles set role='admin' where user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
