-- Execute APÓS publicar a Edge Function e configurar os secrets.
-- Substitua os dois valores abaixo antes de executar. Não publique o secret no GitHub.
begin;
insert into a2m_push_private.config(singleton,public_key)
values(true,'COLE_A_CHAVE_VAPID_PUBLICA')
on conflict(singleton) do update set public_key=excluded.public_key;

do $$
declare s uuid; v text := 'COLE_O_PUSH_DISPATCH_SECRET';
begin
  if length(v)<32 or v='COLE_O_PUSH_DISPATCH_SECRET' then raise exception 'Informe um segredo aleatório com pelo menos 32 caracteres'; end if;
  select id into s from vault.secrets where name='a2m_push_dispatch_secret';
  if s is null then
    perform vault.create_secret(v,'a2m_push_dispatch_secret');
  else
    perform vault.update_secret(s,v);
  end if;
end $$;

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('a2m-push-dispatch','* * * * *',$job$
  select net.http_post(
    url:='https://cgzndyygzoobepoylcgj.supabase.co/functions/v1/a2m-push-dispatch',
    headers:=jsonb_build_object('Content-Type','application/json','x-a2m-dispatch',
      (select decrypted_secret from vault.decrypted_secrets where name='a2m_push_dispatch_secret')),
    body:='{}'::jsonb,timeout_milliseconds:=50000
  )
  where exists(select 1 from a2m_push_private.queue q where q.state='pending'
    and (q.lease_until is null or q.lease_until<now()) and q.next_at<=now());
$job$);
commit;
