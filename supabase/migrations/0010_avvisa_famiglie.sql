-- Istruisci → "Avvisa anche le famiglie": chi può istruire manda anche un avviso
-- (con notifica) a tutta la classe con il testo dell'aggiornamento.
create or replace function public.notify_update(p_class uuid, p_title text, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare id uuid;
begin
  if not public.can_teach(p_class) then raise exception 'non autorizzato'; end if;
  if length(btrim(p_body)) < 3 or length(p_body) > 2000 or length(p_title) > 120 then raise exception 'testo non valido'; end if;
  insert into public.announcements (class_id, author_id, title, body, on_behalf_of_teacher)
  values (p_class, auth.uid(), btrim(p_title), btrim(p_body), public.is_staff(p_class))
  returning announcements.id into id;
  return id;
end;
$$;
revoke execute on function public.notify_update(uuid, text, text) from public, anon;
grant execute on function public.notify_update(uuid, text, text) to authenticated;
