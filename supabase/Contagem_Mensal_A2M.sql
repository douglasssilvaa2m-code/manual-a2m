-- Executar uma vez no SQL Editor do projeto do Manual A2M.
-- Usa a identificação de colaboradores já configurada nas notificações.
begin;
create or replace function public.a2m_monthly_goal_count(p_period date)
returns integer
language sql stable security definer
set search_path = ''
as $$
  select case when auth.uid() is not null
    and public.a2m_notice_username() <> 'visitante'
    and p_period is not null
  then (
    select count(distinct p.username)::integer
    from public.a2m_productivity as p
    where p.period = p_period and p.target > 0 and p.username <> ''
  ) else null end;
$$;
revoke all on function public.a2m_monthly_goal_count(date) from public, anon;
grant execute on function public.a2m_monthly_goal_count(date) to authenticated;
notify pgrst, 'reload schema';
commit;

-- Conferência por competência usando o acesso administrativo do SQL Editor.
select period as competencia,
       count(distinct username) filter (where target > 0 and username <> '') as agentes_com_meta
from public.a2m_productivity
group by period
order by period desc;
