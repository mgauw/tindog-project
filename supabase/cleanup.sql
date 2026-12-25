create extension if not exists pg_cron;
select cron.schedule(
  'tindog-expired-notice', '* * * * *',
  $$delete from tindog_private.notice where expires_at <= now()$$
);
