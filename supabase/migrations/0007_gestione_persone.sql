-- 0007: pannello del supervisore. Elenco persone, togliere un genitore, eliminare un bambino, nominare il rappresentante.

-- Persone della classe con ruoli, figli e ultimo accesso (solo staff)
create or replace function public.class_people(p_class uuid)
returns table (user_id uuid, email text, full_name text, roles text[], children text[], last_access timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff(p_class) then raise exception 'non autorizzato'; end if;
  return query
  select p.id, p.email, p.full_name,
    array(select m2.role::text from public.class_members m2 where m2.class_id = p_class and m2.user_id = p.id order by m2.role),
    array(select c.first_name || ' ' || c.last_initial from public.guardians g join public.children c on c.id = g.child_id
          where g.user_id = p.id and c.class_id = p_class order by c.first_name),
    u.last_sign_in_at
  from public.profiles p
  left join auth.users u on u.id = p.id
  where exists (select 1 from public.class_members m where m.class_id = p_class and m.user_id = p.id)
  order by p.full_name, p.email;
end;
$$;

-- Toglie una persona dalla classe. Maestre e supervisori: solo il supervisore. Non si toglie l'ultimo supervisore.
create or replace function public.remove_member(p_class uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare em text;
begin
  if not public.is_staff(p_class) then raise exception 'non autorizzato'; end if;
  if exists (select 1 from public.class_members where class_id = p_class and user_id = p_user and role in ('teacher', 'admin'))
     and not public.is_admin(p_class) then
    raise exception 'Solo il supervisore può togliere una maestra o un supervisore';
  end if;
  if exists (select 1 from public.class_members where class_id = p_class and user_id = p_user and role = 'admin')
     and (select count(*) from public.class_members where class_id = p_class and role = 'admin') <= 1 then
    raise exception 'È l''unico supervisore: prima nominane un altro';
  end if;
  select email into em from public.profiles where id = p_user;
  delete from public.guardians g using public.children c where c.id = g.child_id and c.class_id = p_class and g.user_id = p_user;
  delete from public.invitations where class_id = p_class and lower(email) = lower(em);
  delete from public.class_members where class_id = p_class and user_id = p_user;
end;
$$;

-- Elimina un bambino (risposte e avvisi compresi). I genitori senza altri figli in classe escono come genitori.
create or replace function public.remove_child(p_child uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cls uuid; parents uuid[];
begin
  select class_id into cls from public.children where id = p_child;
  if cls is null or not public.is_staff(cls) then raise exception 'non autorizzato'; end if;
  select array_agg(user_id) into parents from public.guardians where child_id = p_child;
  delete from public.children where id = p_child;
  delete from public.class_members m where m.class_id = cls and m.role = 'parent' and m.user_id = any(coalesce(parents, '{}'))
    and not exists (select 1 from public.guardians g join public.children c on c.id = g.child_id where g.user_id = m.user_id and c.class_id = cls);
  update public.join_requests set child_id = null where child_id = p_child;
end;
$$;

-- Nomina o toglie il rappresentante
create or replace function public.set_rep(p_class uuid, p_user uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff(p_class) then raise exception 'non autorizzato'; end if;
  if not exists (select 1 from public.class_members where class_id = p_class and user_id = p_user) then raise exception 'non è nella classe'; end if;
  if p_on then
    insert into public.class_members (class_id, user_id, role) values (p_class, p_user, 'rep') on conflict do nothing;
  else
    delete from public.class_members where class_id = p_class and user_id = p_user and role = 'rep';
    delete from public.invitations where class_id = p_class and role = 'rep'
      and lower(email) = (select lower(email) from public.profiles where id = p_user);
  end if;
end;
$$;

revoke execute on function public.class_people(uuid), public.remove_member(uuid, uuid), public.remove_child(uuid),
  public.set_rep(uuid, uuid, boolean) from public, anon;
grant execute on function public.class_people(uuid), public.remove_member(uuid, uuid), public.remove_child(uuid),
  public.set_rep(uuid, uuid, boolean) to authenticated;
