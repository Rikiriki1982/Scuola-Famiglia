-- 0008: menù a rotazione. Il lunedì della settimana I serve all'assistente per sapere quale settimana è oggi.
alter table public.classes add column menu_anchor date, add column menu_weeks int not null default 4 check (menu_weeks between 1 and 8);

-- La maestra dice "questa settimana è la N": si calcola il lunedì della settimana I
create or replace function public.set_menu_week(p_class uuid, p_week int, p_weeks int default 4)
returns date language plpgsql security definer set search_path = public as $$
declare monday date := (now() at time zone 'Europe/Rome')::date - (extract(isodow from (now() at time zone 'Europe/Rome'))::int - 1);
  anchor date;
begin
  if not public.is_staff(p_class) then raise exception 'non autorizzato'; end if;
  if p_weeks not between 1 and 8 or p_week not between 1 and p_weeks then raise exception 'settimana non valida'; end if;
  anchor := monday - (p_week - 1) * 7;
  update public.classes set menu_anchor = anchor, menu_weeks = p_weeks where id = p_class;
  return anchor;
end;
$$;
revoke execute on function public.set_menu_week(uuid, int, int) from public, anon;
grant execute on function public.set_menu_week(uuid, int, int) to authenticated;
