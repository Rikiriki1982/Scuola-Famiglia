-- 0004: il supervisore può cambiare nome di classe e scuola; notifiche sul telefono e promemoria.

-- 1. Nomi modificabili (solo alcune colonne, solo il supervisore)
revoke update on public.classes from authenticated;
grant update (name, school_year) on public.classes to authenticated;
revoke update on public.schools from authenticated;
grant update (name) on public.schools to authenticated;

create policy "supervisore rinomina la classe" on public.classes for update
  using (public.is_admin(id)) with check (public.is_admin(id));
create policy "supervisore rinomina la scuola" on public.schools for update
  using (exists (select 1 from public.classes c where c.school_id = schools.id and public.is_admin(c.id)))
  with check (exists (select 1 from public.classes c where c.school_id = schools.id and public.is_admin(c.id)));

create extension if not exists pg_net;

-- 2. Iscrizioni alle notifiche (una per telefono)
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy "le mie iscrizioni" on public.push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Promemoria già mandati (per non ripeterli)
alter table public.requests add column if not exists reminded_at timestamptz;

-- 3. Invio: il database chiama la funzione /api/push del sito con un segreto.
create schema if not exists private;
create table if not exists private.settings (key text primary key, value text not null);
revoke all on schema private from anon, authenticated;

create or replace function private.push(p_users uuid[], p_title text, p_body text, p_tag text)
returns void language plpgsql security definer set search_path = public, private as $$
declare subs jsonb; url text; secret text;
begin
  select value into url from private.settings where key = 'push_url';
  select value into secret from private.settings where key = 'push_secret';
  if url is null or secret is null then return; end if;
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
    into subs from public.push_subscriptions where user_id = any (p_users);
  if jsonb_array_length(subs) = 0 then return; end if;
  perform net.http_post(
    url := url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
    body := jsonb_build_object('subs', subs, 'title', p_title, 'body', p_body, 'tag', p_tag)
  );
end;
$$;

-- Nuova richiesta pubblicata: notifica a genitori e rappresentante della classe
create or replace function private.on_request_published()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform private.push(
      array(select distinct user_id from public.class_members where class_id = new.class_id and role in ('parent', 'rep')),
      'Nuova comunicazione', new.title, 'req-' || new.id);
  end if;
  return new;
end;
$$;
create trigger push_request_published after insert or update of status on public.requests
for each row execute function private.on_request_published();

-- Nuovo avviso del rappresentante: notifica a tutta la classe tranne l'autore
create or replace function private.on_announcement()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform private.push(
    array(select distinct user_id from public.class_members where class_id = new.class_id and user_id <> new.author_id),
    'Nuovo avviso', new.title, 'ann-' || new.id);
  return new;
end;
$$;
create trigger push_announcement after insert on public.announcements
for each row execute function private.on_announcement();

-- Messaggio tra maestre e rappresentante: notifica all'altra parte
create or replace function private.on_staff_message()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform private.push(
    array(select distinct user_id from public.class_members where class_id = new.class_id and role in ('teacher', 'rep') and user_id <> new.author_id),
    'Nuovo messaggio', left(new.body, 120), 'staff-' || new.class_id);
  return new;
end;
$$;
create trigger push_staff_message after insert on public.staff_messages
for each row execute function private.on_staff_message();

-- Domanda passata alla maestra: notifica alle maestre
create or replace function private.on_question_escalated()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if new.status = 'escalated' and (tg_op = 'INSERT' or old.status is distinct from 'escalated') then
    perform private.push(
      array(select distinct user_id from public.class_members where class_id = new.class_id and role = 'teacher'),
      'Domanda di un genitore', left(new.body, 120), 'q-' || new.id);
  elsif new.status = 'answered' and tg_op = 'UPDATE' and old.status is distinct from 'answered' then
    perform private.push(array[new.asked_by], 'La maestra ti ha risposto', left(new.body, 120), 'q-' || new.id);
  end if;
  return new;
end;
$$;
create trigger push_question after insert or update of status on public.questions
for each row execute function private.on_question_escalated();

-- Promemoria: un giorno prima della scadenza, solo a chi non ha ancora risposto
create or replace function private.send_reminders()
returns void language plpgsql security definer set search_path = public, private as $$
declare r record;
begin
  for r in select * from public.requests
           where status = 'published' and reminded_at is null and deadline is not null
             and deadline > now() and deadline < now() + interval '24 hours' loop
    perform private.push(
      array(select distinct g.user_id from public.children c join public.guardians g on g.child_id = c.id
            where c.class_id = r.class_id
              and not exists (select 1 from public.responses x where x.request_id = r.id and x.child_id = c.id)),
      'Promemoria: manca la tua risposta', r.title, 'req-' || r.id);
    update public.requests set reminded_at = now() where id = r.id;
  end loop;
end;
$$;
select cron.schedule('send-reminders', '0 * * * *', $$select private.send_reminders()$$);

revoke all on all functions in schema private from public, anon, authenticated;
