-- 0005: avvisi dei genitori alla maestra, colloqui, bacheca dei genitori, fine anno.

-- 1. Avvisi alla maestra (assenza, uscita anticipata, ritiro da altra persona, richiesta di colloquio)
create type public.notice_kind as enum ('assente', 'uscita', 'ritiro', 'colloquio', 'altro');
create table public.child_notices (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  child_id uuid not null references public.children(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  kind public.notice_kind not null,
  day date not null default current_date,
  at_time text,
  pickup_by text,
  note text not null default '',
  seen_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.child_notices (class_id, day);
alter table public.child_notices enable row level security;
-- Li vedono solo chi li ha scritti, gli altri tutori dello stesso bambino e le maestre
create policy "avvisi: tutori e maestre leggono" on public.child_notices for select
  using (public.is_guardian(child_id) or public.has_role(class_id, array['teacher']::public.member_role[]));
create policy "avvisi: il tutore scrive" on public.child_notices for insert
  with check (author_id = auth.uid() and public.is_guardian(child_id)
              and exists (select 1 from public.children c where c.id = child_id and c.class_id = child_notices.class_id));
create policy "avvisi: il tutore cancella il suo" on public.child_notices for delete using (author_id = auth.uid() and seen_at is null);
create policy "avvisi: la maestra segna visto" on public.child_notices for update
  using (public.has_role(class_id, array['teacher']::public.member_role[]))
  with check (public.has_role(class_id, array['teacher']::public.member_role[]));
revoke update on public.child_notices from authenticated;
grant update (seen_at) on public.child_notices to authenticated;

-- 2. Colloqui: la maestra apre le fasce, il genitore prenota
create table public.meeting_slots (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  starts_at timestamptz not null,
  minutes int not null default 15 check (minutes between 5 and 120),
  place text not null default '',
  booked_by uuid references public.profiles(id) on delete set null,
  child_id uuid references public.children(id) on delete set null,
  booked_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.meeting_slots (class_id, starts_at);
alter table public.meeting_slots enable row level security;
-- Le famiglie vedono le fasce libere e le proprie; le maestre tutte
create policy "colloqui: maestre gestiscono" on public.meeting_slots for all
  using (public.has_role(class_id, array['teacher']::public.member_role[]))
  with check (teacher_id = auth.uid() and public.has_role(class_id, array['teacher']::public.member_role[]));
create policy "colloqui: famiglie vedono libere e proprie" on public.meeting_slots for select
  using (public.is_member(class_id) and (booked_by is null or booked_by = auth.uid()));

create or replace function public.book_slot(p_slot uuid, p_child uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.meeting_slots where id = p_slot for update;
  if s is null then raise exception 'fascia non trovata'; end if;
  if not public.is_guardian(p_child) or not exists (select 1 from public.children c where c.id = p_child and c.class_id = s.class_id) then
    raise exception 'non autorizzato';
  end if;
  if s.booked_by is not null then raise exception 'già prenotata'; end if;
  if s.starts_at < now() then raise exception 'fascia passata'; end if;
  if exists (select 1 from public.meeting_slots where class_id = s.class_id and child_id = p_child and starts_at > now() and teacher_id = s.teacher_id) then
    raise exception 'hai già un colloquio prenotato con questa maestra';
  end if;
  update public.meeting_slots set booked_by = auth.uid(), child_id = p_child, booked_at = now() where id = p_slot;
end;
$$;
create or replace function public.cancel_booking(p_slot uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.meeting_slots set booked_by = null, child_id = null, booked_at = null
  where id = p_slot and (booked_by = auth.uid() or public.has_role(class_id, array['teacher']::public.member_role[]));
end;
$$;
revoke execute on function public.book_slot(uuid, uuid), public.cancel_booking(uuid) from public, anon;
grant execute on function public.book_slot(uuid, uuid), public.cancel_booking(uuid) to authenticated;

-- 3. Bacheca dei genitori (scade da sola dopo 14 giorni)
create type public.board_kind as enum ('perso', 'trovato', 'passaggio', 'scambio', 'altro');
create table public.board_posts (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  kind public.board_kind not null,
  title text not null check (length(title) between 2 and 80),
  body text not null default '' check (length(body) <= 600),
  photo_path text,
  closed boolean not null default false,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);
create index on public.board_posts (class_id, created_at desc);
alter table public.board_posts enable row level security;
create policy "bacheca: membri leggono" on public.board_posts for select
  using (public.is_member(class_id) and expires_at > now());
create policy "bacheca: membri scrivono" on public.board_posts for insert
  with check (author_id = auth.uid() and public.is_member(class_id));
create policy "bacheca: autore modifica" on public.board_posts for update
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "bacheca: autore, rappresentante e maestre cancellano" on public.board_posts for delete
  using (author_id = auth.uid() or public.has_role(class_id, array['rep', 'teacher', 'admin']::public.member_role[]));

-- Foto della bacheca nel bucket privato: <class_id>/bacheca/<file>
update storage.buckets set allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] where id = 'allegati';
create policy "allegati: foto bacheca dei membri" on storage.objects for insert to authenticated
  with check (bucket_id = 'allegati' and split_part(name, '/', 2) = 'bacheca' and public.is_member(public.class_of_path(name)));
create policy "allegati: l'autore cancella la sua foto" on storage.objects for delete to authenticated
  using (bucket_id = 'allegati' and owner_id = auth.uid()::text);

-- 4. Notifiche
create or replace function private.on_child_notice()
returns trigger language plpgsql security definer set search_path = public, private as $$
declare who text; what text;
begin
  select first_name into who from public.children where id = new.child_id;
  what := case new.kind when 'assente' then 'sarà assente' when 'uscita' then 'esce prima' when 'ritiro' then 'lo/la prende un''altra persona'
          when 'colloquio' then 'la famiglia chiede un colloquio' else 'avviso della famiglia' end;
  perform private.push(array(select distinct user_id from public.class_members where class_id = new.class_id and role = 'teacher'),
    coalesce(who, 'Bambino') || ': ' || what, to_char(new.day, 'DD/MM') || coalesce(' ' || new.at_time, ''), 'cn-' || new.id);
  return new;
end;
$$;
create trigger push_child_notice after insert on public.child_notices for each row execute function private.on_child_notice();

create or replace function private.on_slot_booked()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.booked_by is not null and old.booked_by is null then
    perform private.push(array[new.teacher_id], 'Colloquio prenotato',
      to_char(new.starts_at at time zone 'Europe/Rome', 'DD/MM HH24:MI'), 'slot-' || new.id);
  end if;
  return new;
end;
$$;
create trigger push_slot_booked after update of booked_by on public.meeting_slots for each row execute function private.on_slot_booked();
revoke all on all functions in schema private from public, anon, authenticated;

-- 5. Fine anno: cancella anche le nuove tabelle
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
end;
$$;
