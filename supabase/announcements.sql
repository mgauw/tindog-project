begin;
create schema if not exists tindog_private;
revoke all on schema tindog_private from public, anon, authenticated;
create table if not exists tindog_private.admin (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade
);
create table if not exists tindog_private.notice (
  singleton boolean primary key default true check (singleton),
  message text not null check (char_length(message) between 1 and 240),
  expires_at timestamptz not null
);
alter table tindog_private.admin enable row level security;
alter table tindog_private.notice enable row level security;

create or replace function public.tindog_notice()
returns table(message text, expires_at timestamptz, remaining_ms bigint)
language sql stable security definer set search_path = '' as $$
  select n.message, n.expires_at,
         floor(extract(epoch from (n.expires_at - now())) * 1000)::bigint
  from tindog_private.notice n where n.expires_at > now();
$$;

create or replace function public.tindog_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from tindog_private.admin a
    join auth.users u on u.id = a.user_id
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and u.deleted_at is null and not u.is_anonymous
  );
$$;

-- A null message clears the single banner.
create or replace function public.tindog_set_notice(body text, minutes integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.tindog_admin() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if body is null then
    delete from tindog_private.notice;
  else
    if minutes is null or minutes not between 1 and 10080 or body !~ '[^[:space:]]' then
      raise exception 'Invalid message or duration';
    end if;
    insert into tindog_private.notice(message, expires_at)
    values (trim(body), now() + make_interval(mins => minutes))
    on conflict (singleton) do update
      set message = excluded.message, expires_at = excluded.expires_at;
  end if;
end;
$$;
revoke all on function public.tindog_notice(), public.tindog_admin(),
  public.tindog_set_notice(text,integer) from public, anon, authenticated;
grant execute on function public.tindog_notice() to anon, authenticated;
grant execute on function public.tindog_admin(), public.tindog_set_notice(text,integer) to authenticated;
commit;
