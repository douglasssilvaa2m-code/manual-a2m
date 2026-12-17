-- Execute como administrador no SQL Editor, após configurar a Central de Notificações.
begin;
create schema if not exists a2m_push_private;
revoke all on schema a2m_push_private from public, anon, authenticated;
create table if not exists a2m_push_private.config (
  singleton boolean primary key default true check(singleton),
  public_key text not null check(public_key ~ '^[A-Za-z0-9_-]{87}$')
);
create table if not exists a2m_push_private.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);
create index if not exists a2m_push_devices_username on a2m_push_private.devices(username);
create table if not exists a2m_push_private.queue (
  id uuid primary key default gen_random_uuid(),
  notice_id text not null references public.a2m_notifications(id) on delete cascade,
  device_id uuid not null references a2m_push_private.devices(id) on delete cascade,
  created_at timestamptz not null default now(),
  next_at timestamptz not null default now(),
  lease uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  state text not null default 'pending' check(state in ('pending','sent','failed')),
  unique(notice_id,device_id)
);
create index if not exists a2m_push_queue_pending on a2m_push_private.queue(next_at) where state='pending';
revoke all on all tables in schema a2m_push_private from public, anon, authenticated;

create or replace function public.a2m_push_status(p_endpoint text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u text := public.a2m_notice_username();
begin
  if u is null or u='visitante' then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
  return jsonb_build_object(
    'key',(select public_key from a2m_push_private.config where singleton),
    'registered',exists(select 1 from a2m_push_private.devices where user_id=auth.uid() and endpoint=p_endpoint)
  );
end;
$$;
create or replace function public.a2m_push_register(p_subscription jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  u text := public.a2m_notice_username();
  ep text := p_subscription->>'endpoint';
  pubkey text := p_subscription->'keys'->>'p256dh';
  authkey text := p_subscription->'keys'->>'auth';
begin
  if u is null or u='visitante' then raise exception 'Acesso não autorizado' using errcode='42501'; end if;
  if not exists(select 1 from a2m_push_private.config where singleton) then raise exception 'Web Push não configurado'; end if;
  if ep is null or length(ep)>2048 or ep !~ '^https://(fcm\.googleapis\.com|android\.googleapis\.com|([a-z0-9-]+\.)*(push\.apple\.com|notify\.windows\.com|push\.services\.mozilla\.com|push\.microsoft\.com))/[^[:space:]]+$'
    or pubkey is null or pubkey !~ '^[A-Za-z0-9_-]{87}$'
    or authkey is null or authkey !~ '^[A-Za-z0-9_-]{22}$'
  then raise exception 'Inscrição Push inválida ou provedor não suportado'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(ep,0));
  delete from a2m_push_private.devices where endpoint=ep and user_id<>auth.uid();
  insert into a2m_push_private.devices(user_id,username,endpoint,p256dh,auth_key)
  values(auth.uid(),u,ep,pubkey,authkey)
  on conflict(endpoint) do update set username=excluded.username,p256dh=excluded.p256dh,auth_key=excluded.auth_key;
end;
$$;
create or replace function public.a2m_push_unregister(p_endpoint text)
returns void language sql security definer set search_path='' as $$
  delete from a2m_push_private.devices where user_id=auth.uid() and endpoint=p_endpoint;
$$;
revoke all on function public.a2m_push_status(text), public.a2m_push_register(jsonb), public.a2m_push_unregister(text) from public,anon,authenticated;
grant execute on function public.a2m_push_status(text), public.a2m_push_register(jsonb), public.a2m_push_unregister(text) to authenticated;

-- Mesmo escopo de destinatários da Central; nunca envia payload individual a outro login.
create or replace function public.a2m_push_enqueue()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into a2m_push_private.queue(notice_id,device_id)
  select new.id,d.id from a2m_push_private.devices d
  join auth.users u on u.id=d.user_id and lower(u.email)=d.username||'@a2massessoria.com.br'
    and u.raw_app_meta_data->>'a2m_username'=d.username
    and (u.banned_until is null or u.banned_until<=now())
  where d.username<>'visitante' and (
    (new.kind='manual' and new.audience='all')
    or (new.kind in ('goal','communication') and new.audience='staff')
    or (new.kind='prod' and new.audience=d.username and d.username not in ('paulo.neto','ana.pedreira','jessica.franco'))
    or (new.kind='communication' and new.id like 'csat:%' and new.audience=d.username)
  )
  on conflict(notice_id,device_id) do nothing;
  return new;
exception when others then
  raise warning 'A2M: não foi possível enfileirar uma notificação push (%).', SQLSTATE;
  return new;
end;
$$;
revoke all on function public.a2m_push_enqueue() from public,anon,authenticated;
drop trigger if exists a2m_push_enqueue_notice on public.a2m_notifications;
create trigger a2m_push_enqueue_notice after insert on public.a2m_notifications
for each row execute function public.a2m_push_enqueue();

-- Serviço de envio: lotes com lease, até 5 tentativas e expiração em 24 horas.
create or replace function public.a2m_push_claim()
returns table(job_id uuid,job_lease uuid,endpoint text,p256dh text,auth_key text,notice_id text,kind text)
language plpgsql security definer set search_path='' as $$
begin
  delete from a2m_push_private.queue q where q.created_at<now()-interval '7 days';
  update a2m_push_private.queue q set state='failed'
    where q.state='pending' and (q.created_at<now()-interval '24 hours' or q.attempts>=5)
    and (q.lease_until is null or q.lease_until<now());
  return query
  with picked as (
    select q.id from a2m_push_private.queue q
    where q.state='pending' and q.next_at<=now() and q.attempts<5
      and (q.lease_until is null or q.lease_until<now())
      and q.created_at>now()-interval '24 hours'
    order by q.created_at limit 20 for update skip locked
  ), claimed as (
    update a2m_push_private.queue q set lease=gen_random_uuid(),lease_until=now()+interval '2 minutes',attempts=q.attempts+1
    from picked p where q.id=p.id returning q.*
  )
  select c.id,c.lease,d.endpoint,d.p256dh,d.auth_key,n.id,n.kind
  from claimed c join a2m_push_private.devices d on d.id=c.device_id
  join public.a2m_notifications n on n.id=c.notice_id
  join auth.users u on u.id=d.user_id and lower(u.email)=d.username||'@a2massessoria.com.br'
    and u.raw_app_meta_data->>'a2m_username'=d.username
    and (u.banned_until is null or u.banned_until<=now());
end;
$$;
create or replace function public.a2m_push_finish(p_job uuid,p_lease uuid,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare d uuid;
begin
  if p_result not in ('sent','expired','retry','failed') then raise exception 'Resultado inválido'; end if;
  if p_result='expired' then
    select q.device_id into d from a2m_push_private.queue q where q.id=p_job and q.lease=p_lease;
    if d is not null then delete from a2m_push_private.devices where id=d; end if;
  else
    update a2m_push_private.queue q set
      state=case when p_result='sent' then 'sent' when p_result='failed' or q.attempts>=5 then 'failed' else 'pending' end,
      next_at=now()+make_interval(mins=>least(30,q.attempts*q.attempts)),
      lease=null,lease_until=null
    where q.id=p_job and q.lease=p_lease;
  end if;
end;
$$;
revoke all on function public.a2m_push_claim(), public.a2m_push_finish(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.a2m_push_claim(), public.a2m_push_finish(uuid,uuid,text) to service_role;
commit;
