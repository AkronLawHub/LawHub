create table if not exists public.law_hub_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  access_status text not null default 'active',
  access_revoked_at timestamptz,
  access_code_id uuid,
  data jsonb not null default '{"usageSeconds":0,"courses":[],"assignments":[],"readings":[],"organizations":[],"events":[],"serviceEntries":[],"connections":[],"activities":[]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.law_hub_profiles
  add column if not exists display_name text,
  add column if not exists access_status text not null default 'active',
  add column if not exists access_revoked_at timestamptz,
  add column if not exists access_code_id uuid;

alter table public.law_hub_profiles
  alter column data set default '{"usageSeconds":0,"courses":[],"assignments":[],"readings":[],"organizations":[],"events":[],"serviceEntries":[],"connections":[],"activities":[]}'::jsonb;

create table if not exists public.law_hub_access_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text,
  max_uses integer not null default 1,
  uses integer not null default 0,
  expires_at timestamptz,
  disabled boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.law_hub_profiles
  drop constraint if exists law_hub_profiles_access_code_id_fkey;

alter table public.law_hub_profiles
  add constraint law_hub_profiles_access_code_id_fkey
  foreign key (access_code_id) references public.law_hub_access_codes(id) on delete set null;

alter table public.law_hub_access_codes
  add column if not exists label text,
  add column if not exists max_uses integer not null default 1,
  add column if not exists uses integer not null default 0,
  add column if not exists expires_at timestamptz,
  add column if not exists disabled boolean not null default false,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.is_law_hub_admin()
returns boolean
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'sms579@uakron.edu';
$$;

alter table public.law_hub_profiles enable row level security;
alter table public.law_hub_access_codes enable row level security;

drop policy if exists "Users can read their Law Hub profile" on public.law_hub_profiles;
drop policy if exists "Users can insert their Law Hub profile" on public.law_hub_profiles;
drop policy if exists "Users can update their Law Hub profile" on public.law_hub_profiles;
drop policy if exists "Users can delete their Law Hub profile" on public.law_hub_profiles;
drop policy if exists "Admins can read Law Hub access codes" on public.law_hub_access_codes;
drop policy if exists "Admins can insert Law Hub access codes" on public.law_hub_access_codes;
drop policy if exists "Admins can update Law Hub access codes" on public.law_hub_access_codes;
drop policy if exists "Admins can delete Law Hub access codes" on public.law_hub_access_codes;

create policy "Users can read their Law Hub profile"
  on public.law_hub_profiles
  for select
  using (public.is_law_hub_admin() or auth.uid() = id);

create policy "Users can insert their Law Hub profile"
  on public.law_hub_profiles
  for insert
  with check (public.is_law_hub_admin() and auth.uid() = id);

create policy "Users can update their Law Hub profile"
  on public.law_hub_profiles
  for update
  using (
    public.is_law_hub_admin()
    or (auth.uid() = id and access_status = 'active')
  )
  with check (
    public.is_law_hub_admin()
    or (auth.uid() = id and access_status = 'active')
  );

create policy "Users can delete their Law Hub profile"
  on public.law_hub_profiles
  for delete
  using (public.is_law_hub_admin());

create policy "Admins can read Law Hub access codes"
  on public.law_hub_access_codes
  for select
  using (public.is_law_hub_admin());

create policy "Admins can insert Law Hub access codes"
  on public.law_hub_access_codes
  for insert
  with check (public.is_law_hub_admin());

create policy "Admins can update Law Hub access codes"
  on public.law_hub_access_codes
  for update
  using (public.is_law_hub_admin())
  with check (public.is_law_hub_admin());

create policy "Admins can delete Law Hub access codes"
  on public.law_hub_access_codes
  for delete
  using (public.is_law_hub_admin());

create or replace function public.set_law_hub_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists law_hub_profiles_updated_at on public.law_hub_profiles;

create trigger law_hub_profiles_updated_at
before update on public.law_hub_profiles
for each row
execute function public.set_law_hub_updated_at();

drop trigger if exists law_hub_access_codes_updated_at on public.law_hub_access_codes;

create trigger law_hub_access_codes_updated_at
before update on public.law_hub_access_codes
for each row
execute function public.set_law_hub_updated_at();

create or replace function public.law_hub_check_access_code(submitted_code text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.law_hub_access_codes
    where code = upper(trim(submitted_code))
      and disabled = false
      and uses < max_uses
      and (expires_at is null or expires_at > now())
  );
$$;

create or replace function public.law_hub_redeem_access_code(
  submitted_code text,
  display_name_input text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  matched_code public.law_hub_access_codes%rowtype;
  signup_email text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to redeem an access code.';
  end if;

  signup_email := lower(coalesce(auth.jwt() ->> 'email', ''));

  if signup_email = 'sms579@uakron.edu' then
    insert into public.law_hub_profiles (id, email, display_name, access_status, data)
    values (
      auth.uid(),
      signup_email,
      nullif(trim(display_name_input), ''),
      'active',
      '{"usageSeconds":0,"courses":[],"assignments":[],"readings":[],"organizations":[],"events":[],"serviceEntries":[],"connections":[],"activities":[]}'::jsonb
    )
    on conflict (id) do update
      set email = excluded.email,
          display_name = coalesce(nullif(trim(display_name_input), ''), public.law_hub_profiles.display_name),
          access_status = 'active';
    return;
  end if;

  select *
  into matched_code
  from public.law_hub_access_codes
  where code = upper(trim(submitted_code))
    and disabled = false
    and uses < max_uses
    and (expires_at is null or expires_at > now())
  for update;

  if not found then
    raise exception 'Invalid or expired access code.';
  end if;

  update public.law_hub_access_codes
  set uses = uses + 1
  where id = matched_code.id;

  insert into public.law_hub_profiles (
    id,
    email,
    display_name,
    access_status,
    access_code_id,
    data
  )
  values (
    auth.uid(),
    signup_email,
    nullif(trim(display_name_input), ''),
    'active',
    matched_code.id,
    '{"usageSeconds":0,"courses":[],"assignments":[],"readings":[],"organizations":[],"events":[],"serviceEntries":[],"connections":[],"activities":[]}'::jsonb
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = coalesce(nullif(trim(display_name_input), ''), public.law_hub_profiles.display_name),
        access_code_id = coalesce(public.law_hub_profiles.access_code_id, matched_code.id);
end;
$$;

grant execute on function public.law_hub_check_access_code(text) to anon, authenticated;
grant execute on function public.law_hub_redeem_access_code(text, text) to authenticated;

create or replace function public.law_hub_delete_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_law_hub_admin() then
    raise exception 'Only the Law Hub admin can delete users.';
  end if;

  if auth.uid() = target_user_id then
    raise exception 'The admin account cannot delete itself.';
  end if;

  delete from auth.users
  where id = target_user_id;
end;
$$;

grant execute on function public.law_hub_delete_user(uuid) to authenticated;

insert into storage.buckets (id, name, public)
values ('law-hub-business-cards', 'law-hub-business-cards', false)
on conflict (id) do nothing;

drop policy if exists "Users can read their Law Hub uploads" on storage.objects;
drop policy if exists "Users can upload their Law Hub files" on storage.objects;
drop policy if exists "Users can update their Law Hub uploads" on storage.objects;
drop policy if exists "Users can delete their Law Hub uploads" on storage.objects;

create policy "Users can read their Law Hub uploads"
  on storage.objects
  for select
  using (
    bucket_id = 'law-hub-business-cards'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can upload their Law Hub files"
  on storage.objects
  for insert
  with check (
    bucket_id = 'law-hub-business-cards'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can update their Law Hub uploads"
  on storage.objects
  for update
  using (
    bucket_id = 'law-hub-business-cards'
    and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'law-hub-business-cards'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can delete their Law Hub uploads"
  on storage.objects
  for delete
  using (
    bucket_id = 'law-hub-business-cards'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
