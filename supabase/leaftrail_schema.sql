create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamp with time zone default now()
);

create table if not exists public.plants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  scientific_name text,
  location_in_home text,
  watering_interval_days integer,
  last_watered_at date,
  fertilizing_interval_days integer,
  last_fertilized_at date,
  notes text,
  native_region_name text,
  native_country text,
  native_latitude double precision,
  native_longitude double precision,
  photo_data_url text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists plants_set_updated_at on public.plants;

create trigger plants_set_updated_at
before update on public.plants
for each row
execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data ->> 'display_name')
  on conflict (id) do update
  set display_name = excluded.display_name;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.plants enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can view own plants" on public.plants;
drop policy if exists "Users can insert own plants" on public.plants;
drop policy if exists "Users can update own plants" on public.plants;
drop policy if exists "Users can delete own plants" on public.plants;

create policy "Users can view own profile"
on public.profiles
for select
using (auth.uid() = id);

create policy "Users can insert own profile"
on public.profiles
for insert
with check (auth.uid() = id);

create policy "Users can update own profile"
on public.profiles
for update
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Users can view own plants"
on public.plants
for select
using (auth.uid() = user_id);

create policy "Users can insert own plants"
on public.plants
for insert
with check (auth.uid() = user_id);

create policy "Users can update own plants"
on public.plants
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own plants"
on public.plants
for delete
using (auth.uid() = user_id);
