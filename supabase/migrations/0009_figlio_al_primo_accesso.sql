-- Invito per sola email: il genitore (o rappresentante) invitato dalla maestra
-- scrive al primo accesso nome e cognome del figlio. Se il bambino c'è già in
-- classe viene collegato, altrimenti viene creato. Le maestre ricevono un avviso.
create or replace function public.claim_child(p_class uuid, p_first text, p_last text)
returns text language plpgsql security definer set search_path = public, private as $$
declare
  me uuid := auth.uid();
  f text := initcap(btrim(p_first));
  l text := btrim(p_last);
  kid uuid;
  lbl text;
begin
  if me is null or not public.has_role(p_class, array['parent', 'rep']::public.member_role[]) then
    raise exception 'non autorizzato';
  end if;
  if length(f) < 2 or length(l) < 2 or length(f) > 40 or length(l) > 60 then return 'dati'; end if;
  if (select count(*) from public.guardians g join public.children c on c.id = g.child_id
      where g.user_id = me and c.class_id = p_class) >= 6 then return 'troppi'; end if;

  -- 1) bambino già in classe con lo stesso nome e cognome
  select c.id into kid from public.children c join public.child_private p on p.child_id = c.id
   where c.class_id = p_class and lower(c.first_name) = lower(f) and lower(p.last_name) = lower(l)
   order by c.created_at limit 1;
  -- 2) bambino aggiunto a mano (solo iniziale): stesso nome e stessa iniziale
  if kid is null then
    select c.id into kid from public.children c
     where c.class_id = p_class and lower(c.first_name) = lower(f)
       and not exists (select 1 from public.child_private p where p.child_id = c.id)
       and lower(left(c.last_initial, 1)) = lower(left(l, 1))
     order by c.created_at limit 1;
    if kid is not null then
      insert into public.child_private (child_id, last_name) values (kid, l);
      perform private.relabel(p_class, f);
    end if;
  end if;
  -- 3) non c'è: lo creo
  if kid is null then
    insert into public.children (class_id, first_name, last_initial)
    values (p_class, f, initcap(left(l, 1)) || '.') returning id into kid;
    insert into public.child_private (child_id, last_name) values (kid, l);
    perform private.relabel(p_class, f);
  end if;

  insert into public.guardians (child_id, user_id) values (kid, me) on conflict do nothing;
  insert into public.class_members (class_id, user_id, role) values (p_class, me, 'parent') on conflict do nothing;

  select first_name || ' ' || last_initial into lbl from public.children where id = kid;
  perform private.push(array(select distinct user_id from public.class_members where class_id = p_class and role in ('teacher', 'admin') and user_id <> me),
    'Famiglia collegata', coalesce((select coalesce(nullif(full_name, ''), email) from public.profiles where id = me), 'Un genitore') || ' è genitore di ' || lbl, 'claim-' || kid);
  return lbl;
end;
$$;
revoke execute on function public.claim_child(uuid, text, text) from public, anon;
grant execute on function public.claim_child(uuid, text, text) to authenticated;

-- Permessi extra che il supervisore accende o spegne per singola persona.
-- Per ora: 'teach' = può istruire l'assistente.
create table public.class_grants (
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  perm text not null check (perm in ('teach')),
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (class_id, user_id, perm)
);
alter table public.class_grants enable row level security;
create policy "vedo i miei permessi, lo staff tutti" on public.class_grants for select
  using (user_id = auth.uid() or public.is_staff(class_id));

create or replace function public.can_teach(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_staff(p_class)
      or (public.is_member(p_class) and exists (select 1 from public.class_grants where class_id = p_class and user_id = auth.uid() and perm = 'teach'));
$$;

create or replace function public.set_grant(p_class uuid, p_user uuid, p_perm text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(p_class) then raise exception 'Solo il supervisore può cambiare i permessi'; end if;
  if not exists (select 1 from public.class_members where class_id = p_class and user_id = p_user) then raise exception 'non è nella classe'; end if;
  if p_on then
    insert into public.class_grants (class_id, user_id, perm, granted_by) values (p_class, p_user, p_perm, auth.uid()) on conflict do nothing;
  else
    delete from public.class_grants where class_id = p_class and user_id = p_user and perm = p_perm;
  end if;
end;
$$;

-- Chi ha scritto ogni scheda di "Cosa sa l'assistente"
alter table public.knowledge_docs add column created_by uuid references public.profiles(id) on delete set null default auth.uid();
alter table public.knowledge_docs add column updated_by uuid references public.profiles(id) on delete set null default auth.uid();

create or replace function private.doc_author()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_by := auth.uid(); else new.created_by := old.created_by; end if;
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger doc_author before insert or update on public.knowledge_docs for each row execute function private.doc_author();

drop policy "staff gestisce fonti" on public.knowledge_docs;
create policy "chi istruisce aggiunge fonti" on public.knowledge_docs for insert
  with check (class_id is not null and public.can_teach(class_id));
create policy "chi istruisce modifica fonti" on public.knowledge_docs for update
  using (class_id is not null and public.can_teach(class_id))
  with check (class_id is not null and public.can_teach(class_id));
create policy "staff o autore cancellano fonti" on public.knowledge_docs for delete
  using (class_id is not null and (public.is_staff(class_id) or (created_by = auth.uid() and public.can_teach(class_id))));

-- Elenco persone: anche i permessi
drop function public.class_people(uuid);
create function public.class_people(p_class uuid)
returns table (user_id uuid, email text, full_name text, roles text[], children text[], last_access timestamptz, perms text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff(p_class) then raise exception 'non autorizzato'; end if;
  return query
  select p.id, p.email, p.full_name,
    array(select m2.role::text from public.class_members m2 where m2.class_id = p_class and m2.user_id = p.id order by m2.role),
    array(select c.first_name || ' ' || c.last_initial from public.guardians g join public.children c on c.id = g.child_id
          where g.user_id = p.id and c.class_id = p_class order by c.first_name),
    u.last_sign_in_at,
    array(select g2.perm from public.class_grants g2 where g2.class_id = p_class and g2.user_id = p.id order by g2.perm)
  from public.profiles p
  left join auth.users u on u.id = p.id
  where exists (select 1 from public.class_members m where m.class_id = p_class and m.user_id = p.id)
  order by p.full_name, p.email;
end;
$$;

-- Chi esce dalla classe perde anche i permessi
create or replace function private.drop_grants()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.class_members where class_id = old.class_id and user_id = old.user_id) then
    delete from public.class_grants where class_id = old.class_id and user_id = old.user_id;
  end if;
  return old;
end;
$$;
create trigger drop_grants after delete on public.class_members for each row execute function private.drop_grants();

revoke execute on function public.can_teach(uuid), public.set_grant(uuid, uuid, text, boolean), public.class_people(uuid) from public, anon;
grant execute on function public.can_teach(uuid), public.set_grant(uuid, uuid, text, boolean), public.class_people(uuid) to authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
