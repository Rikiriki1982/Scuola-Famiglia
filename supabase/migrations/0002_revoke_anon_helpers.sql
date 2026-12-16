-- Le funzioni di supporto ai permessi non servono agli utenti non autenticati
revoke execute on function public.has_role(uuid, public.member_role[]) from public, anon;
revoke execute on function public.is_member(uuid) from public, anon;
revoke execute on function public.is_staff(uuid) from public, anon;
revoke execute on function public.is_guardian(uuid) from public, anon;
revoke execute on function public.shares_class(uuid) from public, anon;
revoke execute on function public.in_school(uuid) from public, anon;
revoke execute on function public.purge_class_year(uuid) from public, anon;
grant execute on function public.has_role(uuid, public.member_role[]) to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_staff(uuid) to authenticated;
grant execute on function public.is_guardian(uuid) to authenticated;
grant execute on function public.shares_class(uuid) to authenticated;
grant execute on function public.in_school(uuid) to authenticated;
grant execute on function public.purge_class_year(uuid) to authenticated;
