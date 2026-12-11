-- Complemento: publicação de comunicados pelo editor administrativo.
begin;
create or replace function public.a2m_manual_communicate(p_title text,p_body text,p_destination text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.a2m_manual_is_admin() then raise exception 'Acesso não autorizado'; end if;
 if p_title is null or length(trim(p_title)) not between 1 and 200 or p_body is null or length(trim(p_body)) not between 1 and 5000 or p_destination is null or p_destination not in ('home','normas','juridico','scripts') then raise exception 'Comunicado inválido'; end if;
 insert into public.a2m_notifications(id,kind,audience,title,body,destination)
 values('com:'||gen_random_uuid()::text,'communication','staff',trim(p_title),trim(p_body),p_destination);
end;
$$;
revoke all on function public.a2m_manual_communicate(text,text,text) from public,anon,authenticated;
grant execute on function public.a2m_manual_communicate(text,text,text) to authenticated;
commit;