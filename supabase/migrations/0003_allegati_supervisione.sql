-- Allegati PDF (bucket privato) e pannello supervisore

alter table public.requests add column if not exists attachment_path text;
alter table public.requests add column if not exists attachment_name text;
alter table public.staff_messages add column if not exists attachment_path text;
alter table public.staff_messages add column if not exists attachment_name text;
alter table public.announcements add column if not exists attachment_path text;
alter table public.announcements add column if not exists attachment_name text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('allegati', 'allegati', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- Percorso: <class_id>/<nome-file>. Leggono i membri della classe, caricano maestre e segreteria.
create or replace function public.class_of_path(p_name text)
returns uuid language sql immutable as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p_name, '/', 1)::uuid end;
$$;

create policy "allegati: lettura membri classe" on storage.objects for select to authenticated
  using (bucket_id = 'allegati' and public.is_member(public.class_of_path(name)));
create policy "allegati: caricamento staff" on storage.objects for insert to authenticated
  with check (bucket_id = 'allegati' and public.is_staff(public.class_of_path(name)));
create policy "allegati: cancellazione staff" on storage.objects for delete to authenticated
  using (bucket_id = 'allegati' and public.is_staff(public.class_of_path(name)));

-- Supervisore (ruolo admin): stato degli accessi di chi è nella classe e degli inviti.
create or replace function public.supervisor_overview(p_class uuid)
returns table (
  email text, role public.member_role, invited_at timestamptz, first_access timestamptz,
  last_access timestamptz, requests_sent bigint, messages_sent bigint
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(p_class, array['admin']::public.member_role[]) then
    raise exception 'solo il supervisore';
  end if;
  return query
  select i.email, i.role, i.created_at, u.created_at, u.last_sign_in_at,
    (select count(*) from public.requests r where r.class_id = p_class and r.created_by = u.id and r.status <> 'draft'),
    (select count(*) from public.staff_messages s where s.class_id = p_class and s.author_id = u.id)
  from public.invitations i
  left join auth.users u on lower(u.email) = lower(i.email)
  where i.class_id = p_class
  order by i.role, i.email;
end;
$$;
revoke execute on function public.supervisor_overview(uuid) from public, anon;
grant execute on function public.supervisor_overview(uuid) to authenticated;

-- Ruoli: le maestre gestiscono genitori e rappresentante; maestre e supervisori li gestisce solo il supervisore.
create or replace function public.is_admin(p_class uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(p_class, array['admin']::public.member_role[]);
$$;
revoke execute on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

drop policy "staff gestisce i membri" on public.class_members;
create policy "staff gestisce i membri" on public.class_members for all
  using (public.is_admin(class_id) or (public.is_staff(class_id) and role in ('parent', 'rep')))
  with check (public.is_admin(class_id) or (public.is_staff(class_id) and role in ('parent', 'rep')));

drop policy "staff gestisce gli inviti" on public.invitations;
create policy "staff gestisce gli inviti" on public.invitations for all
  using (public.is_admin(class_id) or (public.is_staff(class_id) and role in ('parent', 'rep')))
  with check (public.is_admin(class_id) or (public.is_staff(class_id) and role in ('parent', 'rep')));

-- Passaggio di consegne: il supervisore lascia il ruolo solo se c'è un altro supervisore che ha già fatto l'accesso.
create or replace function public.leave_admin(p_class uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin(p_class) then raise exception 'solo il supervisore'; end if;
  if not exists (select 1 from public.class_members where class_id = p_class and role = 'admin' and user_id <> auth.uid()) then
    raise exception 'serve prima un altro supervisore che abbia fatto l''accesso';
  end if;
  delete from public.class_members where class_id = p_class and user_id = auth.uid() and role = 'admin';
  delete from public.invitations where class_id = p_class and role = 'admin' and lower(email) = lower((select email from auth.users where id = auth.uid()));
end;
$$;
revoke execute on function public.leave_admin(uuid) from public, anon;
grant execute on function public.leave_admin(uuid) to authenticated;

-- Solo chi è stato invitato può creare un account (hook "before user created" di Supabase Auth).
create or replace function public.hook_only_invited(event jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.invitations where lower(email) = lower(event->'user'->>'email')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403,
    'message', 'Questo indirizzo non è stato invitato. Chiedi alla scuola di invitarti.'));
end;
$$;
revoke execute on function public.hook_only_invited(jsonb) from public, anon, authenticated;
grant execute on function public.hook_only_invited(jsonb) to supabase_auth_admin;
grant select on public.invitations to supabase_auth_admin;
