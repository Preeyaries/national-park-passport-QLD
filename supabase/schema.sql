-- QLD Parks Passport: database schema for Supabase.
-- Run this once in the Supabase dashboard: SQL Editor > New query > paste > Run.

-- 1. Public profile with a unique username for every signed-in user
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);

-- 2. One visit (one stamp) per user per park
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  park_id text not null,
  visited_on date not null check (visited_on <= current_date),
  acts int[] not null default '{}',
  photo_path text,
  went_with text not null default '',
  note text not null default '' check (char_length(note) <= 400),
  is_public boolean not null default false,
  verified text check (verified in ('photo', 'gps')),   -- how the visit was checked, null when it was not
  tagged_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, park_id)
);
create index visits_public_idx on public.visits (is_public, visited_on desc);

-- 3. Friend tags. The tagged friend gets the stamp only after accepting.
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.visits (id) on delete cascade,
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (visit_id, to_user),
  check (from_user <> to_user)
);

-- Row level security: every table is locked down, then opened rule by rule
alter table public.profiles enable row level security;
alter table public.visits enable row level security;
alter table public.tags enable row level security;

-- Profiles: anyone can see usernames, you can only create or edit your own
create policy "profiles are readable" on public.profiles for select to anon, authenticated using (true);
create policy "create own profile" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "edit own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Visits: public posts for everyone, your own visits for you,
-- and a friend can see a visit they were tagged in so they can accept it
create policy "read public, own or tagged visits" on public.visits for select to anon, authenticated using (
  is_public
  or user_id = auth.uid()
  or exists (select 1 from public.tags t where t.visit_id = visits.id and t.to_user = auth.uid())
);
create policy "add own visits" on public.visits for insert to authenticated with check (user_id = auth.uid());
create policy "edit own visits" on public.visits for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own visits" on public.visits for delete to authenticated using (user_id = auth.uid());

-- Tags: only the two people involved can see a tag.
-- You can only tag from your own visit, and only the tagged friend can accept or decline.
create policy "read own tags" on public.tags for select to authenticated using (from_user = auth.uid() or to_user = auth.uid());
create policy "tag from own visit" on public.tags for insert to authenticated with check (
  from_user = auth.uid()
  and status = 'pending'
  and exists (select 1 from public.visits v where v.id = visit_id and v.user_id = auth.uid())
);
create policy "answer tags sent to you" on public.tags for update to authenticated using (to_user = auth.uid()) with check (to_user = auth.uid());
create policy "remove own tags" on public.tags for delete to authenticated using (from_user = auth.uid() or to_user = auth.uid());

-- Photos: a private bucket. Each user uploads into a folder named after their user id.
-- A photo can be read by anyone who can read a visit that points to it.
insert into storage.buckets (id, name, public) values ('photos', 'photos', false)
on conflict (id) do nothing;

create policy "upload own photos" on storage.objects for insert to authenticated with check (
  bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "delete own photos" on storage.objects for delete to authenticated using (
  bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "read own photos" on storage.objects for select to authenticated using (
  bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text
);
create policy "read photos of visible visits" on storage.objects for select to anon, authenticated using (
  bucket_id = 'photos'
  and exists (select 1 from public.visits v where v.photo_path = storage.objects.name)
);
