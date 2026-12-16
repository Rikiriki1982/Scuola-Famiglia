-- Schema dell'app comunicazioni scuola-famiglia
-- Ruoli: maestra (teacher), rappresentante (rep), genitore (parent), amministratore (admin)

create extension if not exists pg_cron with schema pg_catalog;

create type public.member_role as enum ('teacher', 'rep', 'parent', 'admin');
create type public.request_kind as enum ('presenza', 'gita', 'sondaggio', 'info', 'avviso', 'personalizzato');
create type public.request_status as enum ('draft', 'published', 'closed', 'cancelled');
create type public.question_status as enum ('answered_by_ai', 'escalated', 'answered');

-- Struttura scuola -----------------------------------------------------------

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  school_year text not null,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.class_members (
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.member_role not null,
  created_at timestamptz not null default now(),
  primary key (class_id, user_id, role)
);
create index on public.class_members (user_id);

create table public.children (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  first_name text not null,
  last_initial text not null default '',
  created_at timestamptz not null default now()
);
create index on public.children (class_id);

create table public.guardians (
  child_id uuid not null references public.children(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (child_id, user_id)
);
create index on public.guardians (user_id);

-- Inviti: la maestra o l'amministratore inseriscono l'email, al primo accesso
-- la persona entra nella classe con il ruolo giusto.
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  email text not null,
  role public.member_role not null,
  child_id uuid references public.children(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.invitations (lower(email));

-- Funzioni di supporto per i permessi (security definer: evitano ricorsione RLS)

create or replace function public.has_role(p_class uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.class_members
    where class_id = p_class and user_id = auth.uid() and role = any (p_roles)
  );
$$;

create or replace function public.is_member(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_members where class_id = p_class and user_id = auth.uid());
$$;

create or replace function public.is_staff(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(p_class, array['teacher', 'admin']::public.member_role[]);
$$;

create or replace function public.is_guardian(p_child uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.guardians where child_id = p_child and user_id = auth.uid());
$$;

create or replace function public.shares_class(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.class_members a
    join public.class_members b on a.class_id = b.class_id
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

create or replace function public.in_school(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.class_members m join public.classes c on c.id = m.class_id
    where m.user_id = auth.uid() and c.school_id = p_school
  );
$$;

-- Nuovo utente: crea il profilo e applica gli inviti con la stessa email
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare inv record;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;

  for inv in select * from public.invitations
             where lower(email) = lower(new.email) and claimed_at is null loop
    insert into public.class_members (class_id, user_id, role)
    values (inv.class_id, new.id, inv.role) on conflict do nothing;
    if inv.child_id is not null then
      insert into public.guardians (child_id, user_id) values (inv.child_id, new.id) on conflict do nothing;
    end if;
    update public.invitations set claimed_at = now() where id = inv.id;
  end loop;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- Un invito creato dopo la registrazione si applica subito
create or replace function public.apply_invitation()
returns trigger language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  select id into uid from public.profiles where lower(email) = lower(new.email);
  if uid is not null then
    insert into public.class_members (class_id, user_id, role) values (new.class_id, uid, new.role) on conflict do nothing;
    if new.child_id is not null then
      insert into public.guardians (child_id, user_id) values (new.child_id, uid) on conflict do nothing;
    end if;
    new.claimed_at := now();
  end if;
  return new;
end;
$$;

create trigger on_invitation_created before insert on public.invitations
for each row execute function public.apply_invitation();

-- Richieste e risposte -------------------------------------------------------

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  kind public.request_kind not null,
  title text not null,
  description text not null default '',
  event_date date,
  event_time text,
  deadline timestamptz,
  require_both_guardians boolean not null default false,
  status public.request_status not null default 'draft',
  reopened boolean not null default false,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  closed_at timestamptz
);
create index on public.requests (class_id, status);

create table public.request_options (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  label text not null,
  position int not null default 0
);
create index on public.request_options (request_id);

create table public.responses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  option_id uuid references public.request_options(id) on delete cascade,
  text_answer text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, child_id, user_id)
);
create index on public.responses (request_id);

-- Calendario -------------------------------------------------------------

create table public.events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade, -- null = tutta la scuola
  request_id uuid unique references public.requests(id) on delete cascade,
  title text not null,
  details text not null default '',
  starts_on date not null,
  ends_on date,
  event_time text,
  cancelled boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.events (class_id, starts_on);

-- Avvisi del rappresentante ---------------------------------------------------

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  title text not null,
  body text not null,
  on_behalf_of_teacher boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.announcements (class_id, created_at desc);

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

-- Chat maestre-rappresentante -------------------------------------------------

create table public.staff_messages (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.staff_messages (class_id, created_at);

-- Assistente AI: domande, risposte frequenti, fonti -----------------------------

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  asked_by uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  ai_answer text,
  ai_source text,
  status public.question_status not null default 'escalated',
  escalation_reason text,
  teacher_answer text,
  answered_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index on public.questions (class_id, status);

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  question text not null,
  answer text not null,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.knowledge_docs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid references public.classes(id) on delete cascade,
  title text not null,
  content text not null,
  updated_at timestamptz not null default now()
);

-- Automatismi ------------------------------------------------------------

-- Pubblicazione, modifica o annullamento di una richiesta con data -> calendario
create or replace function public.sync_request_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    new.published_at := coalesce(new.published_at, now());
  end if;
  if new.status = 'closed' and old.status is distinct from 'closed' then
    new.closed_at := now();
  end if;

  if new.event_date is null or new.status = 'draft' then
    delete from public.events where request_id = new.id;
    return new;
  end if;

  select school_id into sid from public.classes where id = new.class_id;
  insert into public.events (school_id, class_id, request_id, title, details, starts_on, event_time, cancelled)
  values (sid, new.class_id, new.id, new.title, new.description, new.event_date, new.event_time, new.status = 'cancelled')
  on conflict (request_id) do update
    set title = excluded.title, details = excluded.details, starts_on = excluded.starts_on,
        event_time = excluded.event_time, cancelled = excluded.cancelled;
  return new;
end;
$$;

create trigger requests_sync_event before update on public.requests
for each row execute function public.sync_request_event();

create or replace function public.sync_request_event_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if new.status <> 'draft' and new.event_date is not null then
    select school_id into sid from public.classes where id = new.class_id;
    insert into public.events (school_id, class_id, request_id, title, details, starts_on, event_time, cancelled)
    values (sid, new.class_id, new.id, new.title, new.description, new.event_date, new.event_time, new.status = 'cancelled')
    on conflict (request_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger requests_sync_event_insert after insert on public.requests
for each row execute function public.sync_request_event_insert();

-- Chiusura automatica alla scadenza (ogni 10 minuti)
create or replace function public.close_expired_requests()
returns void language sql security definer set search_path = public as $$
  update public.requests set status = 'closed'
  where status = 'published' and deadline is not null and deadline < now();
$$;

select cron.schedule('close-expired-requests', '*/10 * * * *', $$select public.close_expired_requests()$$);

-- Fine anno scolastico: cancellazione dei dati della classe (da lanciare a mano o pianificare)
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
end;
$$;

-- Conteggi delle risposte per opzione (visibili a chi può vedere la richiesta)
create or replace view public.request_counts with (security_invoker = true) as
  select r.id as request_id, o.id as option_id, o.label, o.position,
         count(distinct resp.child_id) as children
  from public.requests r
  join public.request_options o on o.request_id = r.id
  left join public.responses resp on resp.option_id = o.id
  group by r.id, o.id, o.label, o.position;

-- Permessi (Row Level Security) ---------------------------------------------

alter table public.schools enable row level security;
alter table public.classes enable row level security;
alter table public.profiles enable row level security;
alter table public.class_members enable row level security;
alter table public.children enable row level security;
alter table public.guardians enable row level security;
alter table public.invitations enable row level security;
alter table public.requests enable row level security;
alter table public.request_options enable row level security;
alter table public.responses enable row level security;
alter table public.events enable row level security;
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
alter table public.staff_messages enable row level security;
alter table public.questions enable row level security;
alter table public.faqs enable row level security;
alter table public.knowledge_docs enable row level security;

create policy "membri vedono la scuola" on public.schools for select using (public.in_school(id));
create policy "membri vedono la classe" on public.classes for select using (public.is_member(id));

create policy "profilo proprio o compagni di classe" on public.profiles for select
  using (id = auth.uid() or public.shares_class(id));
create policy "modifica profilo proprio" on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

create policy "membri vedono i membri" on public.class_members for select using (public.is_member(class_id));
create policy "staff gestisce i membri" on public.class_members for all
  using (public.is_staff(class_id)) with check (public.is_staff(class_id));

create policy "membri vedono i bambini" on public.children for select using (public.is_member(class_id));
create policy "staff gestisce i bambini" on public.children for all
  using (public.is_staff(class_id)) with check (public.is_staff(class_id));

create policy "membri vedono i tutori" on public.guardians for select
  using (exists (select 1 from public.children c where c.id = child_id and public.is_member(c.class_id)));
create policy "staff gestisce i tutori" on public.guardians for all
  using (exists (select 1 from public.children c where c.id = child_id and public.is_staff(c.class_id)))
  with check (exists (select 1 from public.children c where c.id = child_id and public.is_staff(c.class_id)));

create policy "staff gestisce gli inviti" on public.invitations for all
  using (public.is_staff(class_id)) with check (public.is_staff(class_id));

-- Richieste: le famiglie vedono quelle pubblicate; le maestre tutte
create policy "membri vedono richieste pubblicate" on public.requests for select
  using (public.is_staff(class_id) or (status <> 'draft' and public.is_member(class_id)));
create policy "maestre gestiscono richieste" on public.requests for all
  using (public.is_staff(class_id)) with check (public.is_staff(class_id));

create policy "opzioni visibili con la richiesta" on public.request_options for select
  using (exists (select 1 from public.requests r where r.id = request_id
                 and (public.is_staff(r.class_id) or (r.status <> 'draft' and public.is_member(r.class_id)))));
create policy "maestre gestiscono opzioni" on public.request_options for all
  using (exists (select 1 from public.requests r where r.id = request_id and public.is_staff(r.class_id)))
  with check (exists (select 1 from public.requests r where r.id = request_id and public.is_staff(r.class_id)));

-- Risposte: visibili a tutta la classe, tranne le raccolte di informazioni (solo maestra e autore)
create policy "risposte visibili" on public.responses for select
  using (
    user_id = auth.uid()
    or exists (select 1 from public.requests r where r.id = request_id
               and (public.is_staff(r.class_id) or (r.kind <> 'info' and public.is_member(r.class_id))))
  );
create policy "tutore risponde finche aperta" on public.responses for insert
  with check (
    user_id = auth.uid() and public.is_guardian(child_id)
    and exists (select 1 from public.requests r join public.children c on c.id = child_id
                where r.id = request_id and r.status = 'published' and c.class_id = r.class_id
                and (r.deadline is null or r.deadline > now()))
  );
create policy "tutore cambia risposta finche aperta" on public.responses for update
  using (user_id = auth.uid() and exists (select 1 from public.requests r where r.id = request_id and r.status = 'published'
         and (r.deadline is null or r.deadline > now())))
  with check (user_id = auth.uid());
create policy "tutore ritira risposta" on public.responses for delete
  using (user_id = auth.uid() and exists (select 1 from public.requests r where r.id = request_id and r.status = 'published'));

create policy "calendario visibile" on public.events for select
  using ((class_id is not null and public.is_member(class_id)) or (class_id is null and public.in_school(school_id)));
create policy "staff gestisce eventi" on public.events for all
  using ((class_id is not null and public.is_staff(class_id))
         or (class_id is null and exists (select 1 from public.class_members m join public.classes c on c.id = m.class_id
                                          where m.user_id = auth.uid() and m.role = 'admin' and c.school_id = events.school_id)))
  with check ((class_id is not null and public.is_staff(class_id))
         or (class_id is null and exists (select 1 from public.class_members m join public.classes c on c.id = m.class_id
                                          where m.user_id = auth.uid() and m.role = 'admin' and c.school_id = events.school_id)));

-- Avvisi: li pubblica solo il rappresentante, li leggono tutti i membri
create policy "membri leggono avvisi" on public.announcements for select using (public.is_member(class_id));
create policy "rappresentante pubblica avvisi" on public.announcements for insert
  with check (author_id = auth.uid() and public.has_role(class_id, array['rep']::public.member_role[]));
create policy "autore modifica avviso" on public.announcements for update
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "autore cancella avviso" on public.announcements for delete using (author_id = auth.uid());

create policy "letture visibili ai membri" on public.announcement_reads for select
  using (exists (select 1 from public.announcements a where a.id = announcement_id and public.is_member(a.class_id)));
create policy "segno presa visione" on public.announcement_reads for insert
  with check (user_id = auth.uid() and exists (select 1 from public.announcements a where a.id = announcement_id and public.is_member(a.class_id)));

-- Chat privata maestre-rappresentante
create policy "maestre e rappresentante leggono" on public.staff_messages for select
  using (public.has_role(class_id, array['teacher', 'rep']::public.member_role[]));
create policy "maestre e rappresentante scrivono" on public.staff_messages for insert
  with check (author_id = auth.uid() and public.has_role(class_id, array['teacher', 'rep']::public.member_role[]));

-- Domande: le vede chi le ha fatte e le maestre della classe
create policy "domande visibili" on public.questions for select
  using (asked_by = auth.uid() or public.has_role(class_id, array['teacher']::public.member_role[]));
create policy "genitore chiede" on public.questions for insert
  with check (asked_by = auth.uid() and public.is_member(class_id));
create policy "genitore segnala non mi basta" on public.questions for update
  using (asked_by = auth.uid() and status = 'answered_by_ai')
  with check (asked_by = auth.uid() and status = 'escalated');
create policy "maestra risponde" on public.questions for update
  using (public.has_role(class_id, array['teacher']::public.member_role[]))
  with check (public.has_role(class_id, array['teacher']::public.member_role[]));

create policy "membri leggono faq" on public.faqs for select
  using ((class_id is not null and public.is_member(class_id)) or (class_id is null and public.in_school(school_id)));
create policy "maestre gestiscono faq" on public.faqs for all
  using (class_id is not null and public.is_staff(class_id)) with check (class_id is not null and public.is_staff(class_id));

create policy "membri leggono fonti" on public.knowledge_docs for select
  using ((class_id is not null and public.is_member(class_id)) or (class_id is null and public.in_school(school_id)));
create policy "staff gestisce fonti" on public.knowledge_docs for all
  using (class_id is not null and public.is_staff(class_id)) with check (class_id is not null and public.is_staff(class_id));

-- Le funzioni di supporto non vanno chiamate direttamente dai client
revoke execute on function public.close_expired_requests() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.apply_invitation() from public, anon, authenticated;
revoke execute on function public.sync_request_event() from public, anon, authenticated;
revoke execute on function public.sync_request_event_insert() from public, anon, authenticated;

-- Aggiornamenti in tempo reale per la chat maestre-rappresentante
alter publication supabase_realtime add table public.staff_messages;
