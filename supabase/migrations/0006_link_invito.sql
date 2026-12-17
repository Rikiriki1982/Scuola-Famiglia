-- 0006: link di invito da condividere (es. nel gruppo WhatsApp) + richieste di accesso approvate dalla maestra.

-- Cognome intero del bambino: lo vedono solo maestre e amministratore (le famiglie vedono "Nome R.")
create table public.child_private (
  child_id uuid primary key references public.children(id) on delete cascade,
  last_name text not null
);
alter table public.child_private enable row level security;
create policy "cognomi: solo staff" on public.child_private for all
  using (exists (select 1 from public.children c where c.id = child_id and public.is_staff(c.class_id)))
  with check (exists (select 1 from public.children c where c.id = child_id and public.is_staff(c.class_id)));

create table public.join_links (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_by uuid references public.profiles(id) on delete set null,
  active boolean not null default true,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);
alter table public.join_links enable row level security;
create policy "link: staff gestisce" on public.join_links for all
  using (public.is_staff(class_id)) with check (public.is_staff(class_id));

create table public.join_requests (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  link_id uuid references public.join_links(id) on delete set null,
  email text not null,
  parent_name text not null,
  relation text not null,
  child_first text not null,
  child_last text not null,
  consent_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  child_id uuid references public.children(id) on delete set null,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.join_requests (class_id, status);
alter table public.join_requests enable row level security;
create policy "richieste accesso: staff legge" on public.join_requests for select using (public.is_staff(class_id));
-- Nessun insert/update diretto: solo dalle funzioni qui sotto

-- Etichette "Nome R." uniche: se ci sono due Riccardo R. diventano "Riccardo Ro." e "Riccardo Ru."
create or replace function private.relabel(p_class uuid, p_first text)
returns void language plpgsql security definer set search_path = public as $$
declare k record; n int; other text; ok boolean; lbl text; nth int;
begin
  for k in select c.id, p.last_name from public.children c join public.child_private p on p.child_id = c.id
           where c.class_id = p_class and lower(c.first_name) = lower(p_first) loop
    lbl := null;
    for n in 1..length(k.last_name) loop
      ok := true;
      for other in select p2.last_name from public.children c2 join public.child_private p2 on p2.child_id = c2.id
                   where c2.class_id = p_class and lower(c2.first_name) = lower(p_first) and c2.id <> k.id loop
        if lower(left(other, n)) = lower(left(k.last_name, n)) then ok := false; end if;
      end loop;
      if ok then lbl := initcap(left(k.last_name, n)) || '.'; exit; end if;
    end loop;
    if lbl is null then
      select count(*) + 1 into nth from public.children c3 join public.child_private p3 on p3.child_id = c3.id
        where c3.class_id = p_class and lower(c3.first_name) = lower(p_first) and lower(p3.last_name) = lower(k.last_name)
          and c3.created_at < (select created_at from public.children where id = k.id);
      lbl := initcap(k.last_name) || ' ' || nth;
    end if;
    update public.children set last_initial = lbl where id = k.id;
  end loop;
end;
$$;

-- Pagina del link (anche senza accesso): nome della classe e della scuola, se il link è valido
create or replace function public.join_info(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('class_name', c.name, 'school_name', s.name)
  from public.join_links l join public.classes c on c.id = l.class_id join public.schools s on s.id = c.school_id
  where l.token = p_token and l.active and l.expires_at > now();
$$;

create or replace function public.request_join(p_token text, p_email text, p_parent_name text, p_relation text,
  p_child_first text, p_child_last text, p_consent boolean)
returns text language plpgsql security definer set search_path = public as $$
declare l record; em text := lower(trim(p_email)); existing uuid;
begin
  select * into l from public.join_links where token = p_token and active and expires_at > now();
  if l is null then return 'link_scaduto'; end if;
  if not coalesce(p_consent, false) then return 'consenso'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(em) > 200 then return 'email'; end if;
  if length(trim(p_parent_name)) not between 2 and 80 or length(trim(p_child_first)) not between 2 and 40
     or length(trim(p_child_last)) not between 2 and 60 or p_relation not in ('mamma', 'papà', 'altro') then return 'dati'; end if;
  if (select count(*) from public.join_requests where link_id = l.id) >= 300 then return 'troppe'; end if;
  if (select count(*) from public.join_requests where lower(email) = em and created_at > now() - interval '1 day') >= 5 then return 'troppe'; end if;
  select id into existing from public.join_requests
    where class_id = l.class_id and lower(email) = em and status = 'pending'
      and lower(child_first) = lower(trim(p_child_first)) and lower(child_last) = lower(trim(p_child_last));
  if existing is not null then return 'ok'; end if;
  insert into public.join_requests (class_id, link_id, email, parent_name, relation, child_first, child_last, consent_at)
  values (l.class_id, l.id, em, trim(p_parent_name), p_relation, initcap(trim(p_child_first)), initcap(trim(p_child_last)), now());
  return 'ok';
end;
$$;

create or replace function public.approve_join(p_request uuid, p_child uuid)
returns text language plpgsql security definer set search_path = public as $$
declare r record; kid uuid := p_child;
begin
  select * into r from public.join_requests where id = p_request for update;
  if r is null or not public.is_staff(r.class_id) then raise exception 'non autorizzato'; end if;
  if r.status <> 'pending' then raise exception 'richiesta già gestita'; end if;
  if kid is null then
    insert into public.children (class_id, first_name, last_initial)
    values (r.class_id, r.child_first, initcap(left(r.child_last, 1)) || '.') returning id into kid;
    insert into public.child_private (child_id, last_name) values (kid, r.child_last);
    perform private.relabel(r.class_id, r.child_first);
  elsif not exists (select 1 from public.children where id = kid and class_id = r.class_id) then
    raise exception 'bambino non della classe';
  else
    insert into public.child_private (child_id, last_name) values (kid, r.child_last) on conflict do nothing;
  end if;
  insert into public.invitations (class_id, email, role, child_id, created_by) values (r.class_id, r.email, 'parent', kid, auth.uid());
  update public.join_requests set status = 'approved', child_id = kid, decided_by = auth.uid(), decided_at = now() where id = p_request;
  return r.email;
end;
$$;

create or replace function public.reject_join(p_request uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.join_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now()
  where id = p_request and status = 'pending' and public.is_staff(class_id);
end;
$$;

revoke execute on function public.join_info(text), public.request_join(text, text, text, text, text, text, boolean),
  public.approve_join(uuid, uuid), public.reject_join(uuid) from public, anon;
grant execute on function public.join_info(text), public.request_join(text, text, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.approve_join(uuid, uuid), public.reject_join(uuid) to authenticated;

-- Notifica alle maestre e all'amministratore per ogni nuova richiesta
create or replace function private.on_join_request()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform private.push(array(select distinct user_id from public.class_members where class_id = new.class_id and role in ('teacher', 'admin')),
    'Nuova richiesta di accesso', new.parent_name || ' (' || new.relation || ' di ' || new.child_first || ')', 'join-' || new.id);
  return new;
end;
$$;
create trigger push_join_request after insert on public.join_requests for each row execute function private.on_join_request();
revoke all on all functions in schema private from public, anon, authenticated;

-- Fine anno: via anche richieste e link
create or replace function public.purge_class_year(p_class uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(p_class, array['admin']::public.member_role[]) then
    raise exception 'Solo l''amministratore può cancellare i dati della classe';
  end if;
  delete from public.requests where class_id = p_class;
  delete from public.announcements where class_id = p_class;
  delete from public.staff_messages where class_id = p_class;
  delete from public.questions where class_id = p_class;
  delete from public.events where class_id = p_class;
  delete from public.child_notices where class_id = p_class;
  delete from public.meeting_slots where class_id = p_class;
  delete from public.board_posts where class_id = p_class;
  delete from public.faqs where class_id = p_class;
  delete from public.join_requests where class_id = p_class;
  delete from public.join_links where class_id = p_class;
end;
$$;
