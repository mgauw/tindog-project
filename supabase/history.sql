begin;
lock table tindog_private.notice in share row exclusive mode;
create table tindog_private.notice_history (
  id bigint generated always as identity primary key,
  message text not null,
  published_at timestamptz,
  expires_at timestamptz not null,
  ended_at timestamptz,
  reason text check (reason in ('removed','replaced','expired')),
  photo bytea check (octet_length(photo) between 4 and 204800
    and substr(photo,1,3) = decode('ffd8ff','hex'))
);
alter table tindog_private.notice_history enable row level security;
create unique index one_current_notice on tindog_private.notice_history ((true)) where ended_at is null;
insert into tindog_private.notice_history(message,expires_at)
select message,expires_at from tindog_private.notice;

-- The existing write RPC and expiration job both change the singleton.
create function tindog_private.record_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update tindog_private.notice_history
  set ended_at = least(expires_at,now()),
      reason = case when expires_at <= now() then 'expired'
                    when tg_op = 'DELETE' then 'removed' else 'replaced' end
  where ended_at is null;
  if tg_op <> 'DELETE' then
    insert into tindog_private.notice_history(message,published_at,expires_at)
    values(new.message,now(),new.expires_at);
  end if;
  return null;
end;
$$;
create trigger log_notice after insert or update or delete on tindog_private.notice
for each row execute function tindog_private.record_notice();

create function public.tindog_publish(body text, minutes integer, image_data text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- This call checks the admin UUID and locks the current row until commit.
  perform public.tindog_set_notice(body,minutes);
  if body is not null and image_data is not null then
    if length(image_data) > 273068 then raise exception 'Image too large'; end if;
    update tindog_private.notice_history set photo=decode(image_data,'base64') where ended_at is null;
  end if;
end;
$$;

create function public.tindog_banner()
returns table (id bigint, message text, expires_at timestamptz, remaining_ms bigint, has_photo boolean)
language sql stable security definer set search_path = '' as $$
  select h.id,h.message,h.expires_at,floor(extract(epoch from (h.expires_at-now()))*1000)::bigint,h.photo is not null
  from tindog_private.notice_history h where h.ended_at is null and h.expires_at>now();
$$;

create function public.tindog_photo(notice_id bigint)
returns text language sql stable security definer set search_path = '' as $$
  select encode(h.photo,'base64') from tindog_private.notice_history h
  where h.id=notice_id and ((h.ended_at is null and h.expires_at>now()) or public.tindog_admin());
$$;

create function public.tindog_history(before_id bigint default null)
returns table (id bigint, message text, published_at timestamptz, end_time timestamptz, state text, has_photo boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.tindog_admin() then raise exception 'Forbidden' using errcode='42501'; end if;
  return query select h.id,h.message,h.published_at,coalesce(h.ended_at,h.expires_at),
    coalesce(h.reason,case when h.expires_at<=now() then 'expired' else 'active' end), h.photo is not null
    from tindog_private.notice_history h where before_id is null or h.id<before_id
    order by h.id desc limit 21;
end;
$$;
revoke all on function tindog_private.record_notice(),public.tindog_publish(text,integer,text),
  public.tindog_banner(),public.tindog_photo(bigint),public.tindog_history(bigint) from public,anon,authenticated;
grant execute on function public.tindog_banner(),public.tindog_photo(bigint) to anon,authenticated;
grant execute on function public.tindog_publish(text,integer,text),public.tindog_history(bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
