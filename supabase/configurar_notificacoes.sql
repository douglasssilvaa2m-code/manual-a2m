-- A2M - Notificações: execute no SQL Editor do Supabase como administrador.
-- Não modifica as tabelas de metas, produtividade ou suas políticas existentes.
begin;

create schema if not exists a2m_notice_private;
revoke all on schema a2m_notice_private from public, anon, authenticated;
create table if not exists a2m_notice_private.integration (
  singleton boolean primary key default true check(singleton),
  token text not null
);
revoke all on a2m_notice_private.integration from public, anon, authenticated;
insert into a2m_notice_private.integration(singleton,token)
values(true, replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''))
on conflict(singleton) do nothing;

create table if not exists public.a2m_notifications (
  id text primary key,
  kind text not null check(kind in ('goal','prod','manual','communication')),
  audience text not null,
  title text not null,
  body text not null,
  destination text not null check(destination in ('normas','juridico','scripts','prazos','home','monthlyGoalPanel','productivityPanel','feriados')),
  period text,
  created_at timestamptz not null default now()
);
create index if not exists a2m_notifications_date_idx on public.a2m_notifications(created_at desc,id);
create index if not exists a2m_notifications_audience_idx on public.a2m_notifications(audience,created_at desc);
create table if not exists public.a2m_notification_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  notice_id text not null references public.a2m_notifications(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key(user_id,notice_id)
);
alter table public.a2m_notifications enable row level security;
alter table public.a2m_notification_reads enable row level security;
revoke all on public.a2m_notifications,public.a2m_notification_reads from public,anon,authenticated;
grant select on public.a2m_notifications to authenticated;
grant select,insert on public.a2m_notification_reads to authenticated;

create or replace function public.a2m_notice_username()
returns text language sql stable security invoker set search_path='' as $$
  select case when auth.uid() is not null
    and lower(auth.jwt()->>'email') = (auth.jwt()->'app_metadata'->>'a2m_username') || '@a2massessoria.com.br'
    and (auth.jwt()->'app_metadata'->>'a2m_username') in
      ('amanda.soares','ana.pedreira','douglas.silva','eduarda.caldeira','jessica.franco','maykon.dinis','nylramar.silva','paulo.neto','raniele.amorim','visitante')
    then auth.jwt()->'app_metadata'->>'a2m_username' else null end;
$$;
revoke all on function public.a2m_notice_username() from public,anon;
grant execute on function public.a2m_notice_username() to authenticated;

drop policy if exists a2m_notice_visible on public.a2m_notifications;
create policy a2m_notice_visible on public.a2m_notifications for select to authenticated
using (
  (select public.a2m_notice_username()) is not null
  and (
    (kind='manual' and audience='all')
    or (kind in ('goal','communication') and audience='staff' and (select public.a2m_notice_username()) <> 'visitante')
    or (kind='prod' and audience=(select public.a2m_notice_username())
        and audience not in ('visitante','paulo.neto','ana.pedreira','jessica.franco'))
  )
);
drop policy if exists a2m_notice_read_own on public.a2m_notification_reads;
create policy a2m_notice_read_own on public.a2m_notification_reads for select to authenticated
using(user_id=(select auth.uid()));
drop policy if exists a2m_notice_mark_own on public.a2m_notification_reads;
create policy a2m_notice_mark_own on public.a2m_notification_reads for insert to authenticated
with check(user_id=(select auth.uid()) and exists(select 1 from public.a2m_notifications n where n.id=notice_id));

create or replace function public.a2m_notice_feed(p_limit integer default 100)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'unread',(select count(*) from public.a2m_notifications n
      where not exists(select 1 from public.a2m_notification_reads r where r.notice_id=n.id and r.user_id=auth.uid())),
    'items',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc) from (
      select n.id,n.kind,n.title,n.body,n.destination,n.period,n.created_at,
        exists(select 1 from public.a2m_notification_reads r where r.notice_id=n.id and r.user_id=auth.uid()) as is_read
      from public.a2m_notifications n
      order by n.created_at desc,n.id desc
      limit greatest(1,least(coalesce(p_limit,100),500))
    ) q),'[]'::jsonb)
  );
$$;
revoke all on function public.a2m_notice_feed(integer) from public,anon;
grant execute on function public.a2m_notice_feed(integer) to authenticated;

create or replace function public.a2m_notice_mark(p_id text default null)
returns void language sql security invoker set search_path='' as $$
  insert into public.a2m_notification_reads(user_id,notice_id)
  select auth.uid(),n.id from public.a2m_notifications n
  where auth.uid() is not null and (p_id is null or n.id=p_id)
  on conflict(user_id,notice_id) do nothing;
$$;
revoke all on function public.a2m_notice_mark(text) from public,anon;
grant execute on function public.a2m_notice_mark(text) to authenticated;

create or replace function public.a2m_notice_goal_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.a2m_notifications(id,kind,audience,title,body,destination,period)
  values('goal:'||new.id::text,'goal','staff','Metas de recuperação atualizadas',
    'Os indicadores coletivos foram publicados. Consulte a competência informada.',
    'monthlyGoalPanel',new.period::text)
  on conflict(id) do nothing;
  return new;
end;
$$;
revoke all on function public.a2m_notice_goal_trigger() from public,anon,authenticated;
drop trigger if exists a2m_notify_goal on public.a2m_goal_publications;
create trigger a2m_notify_goal after insert on public.a2m_goal_publications
for each row execute function public.a2m_notice_goal_trigger();

create or replace function public.a2m_notice_prod_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.username in ('paulo.neto','ana.pedreira','jessica.franco','visitante') then return new; end if;
  if tg_op='UPDATE' then
    if new.updated_at is not distinct from old.updated_at
      and new.target is not distinct from old.target
      and new.recovered is not distinct from old.recovered
      and new.developments is not distinct from old.developments then return new; end if;
  end if;
  insert into public.a2m_notifications(id,kind,audience,title,body,destination,period)
  values('prod:'||new.username||':'||new.period::text||':'||coalesce(new.updated_at::text,clock_timestamp()::text),
    'prod',new.username,'Produtividade individual atualizada',
    'Seus indicadores individuais foram publicados. Consulte a competência informada.',
    'productivityPanel',new.period::text)
  on conflict(id) do nothing;
  return new;
end;
$$;
revoke all on function public.a2m_notice_prod_trigger() from public,anon,authenticated;
drop trigger if exists a2m_notify_prod on public.a2m_productivity;
create trigger a2m_notify_prod after insert or update on public.a2m_productivity
for each row execute function public.a2m_notice_prod_trigger();

-- Integração restrita: o token permite somente publicar um aviso de conteúdo,
-- sem consultar ou alterar qualquer informação financeira.
create or replace function public.a2m_notice_manual_publish(p_token text,p_revision text,p_area text)
returns void language plpgsql security definer set search_path='' as $$
declare v_title text; v_body text; v_destination text;
begin
  if p_token is null or length(p_token)<>64 or not exists(
    select 1 from a2m_notice_private.integration i where i.singleton and i.token=p_token
  ) then raise exception 'Integração não autorizada' using errcode='42501'; end if;
  if p_revision is null or p_revision !~ '^[0-9a-f]{40}$' then
    raise exception 'Revisão inválida'; end if;
  case p_area
    when 'normas' then v_title:='Normas e procedimentos atualizados';v_destination:='normas';
    when 'juridico' then v_title:='Base Jurídica atualizada';v_destination:='juridico';
    when 'scripts' then v_title:='Central de scripts atualizada';v_destination:='scripts';
    when 'prazos' then v_title:='Rotina e prazos atualizados';v_destination:='prazos';
    when 'feriados' then v_title:='Calendário atualizado';v_destination:='feriados';
    when 'home' then v_title:='Manual de atendimento atualizado';v_destination:='home';
    else raise exception 'Área inválida';
  end case;
  v_body:='O conteúdo do manual foi atualizado. Acesse a seção para consultar a nova versão.';
  insert into public.a2m_notifications(id,kind,audience,title,body,destination)
  values('manual:'||p_revision||':'||p_area,'manual','all',v_title,v_body,v_destination)
  on conflict(id) do nothing;
end;
$$;
revoke all on function public.a2m_notice_manual_publish(text,text,text) from public,anon,authenticated;
grant execute on function public.a2m_notice_manual_publish(text,text,text) to anon;

-- Comunicados opcionais, emitidos apenas pelo administrador em SQL Editor.
-- Exemplo (descomente e personalize para utilizar):
-- insert into public.a2m_notifications(id,kind,audience,title,body,destination)
-- values('com:'||gen_random_uuid()::text,'communication','staff',
-- 'Comunicado interno','Texto do comunicado.','home');

-- Ativa os eventos de inserção para a atualização em tempo real.
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='a2m_notifications') then
      execute 'alter publication supabase_realtime add table public.a2m_notifications';
    end if;
  end if;
end $$;
commit;

-- Copie apenas o valor retornado para o secret A2M_NOTICE_TOKEN no GitHub.
-- Nunca cole o valor no index.html, em commits ou no chat.
select token as a2m_notice_token from a2m_notice_private.integration where singleton;
