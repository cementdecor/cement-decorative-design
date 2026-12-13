-- 001_schema_rls.sql
-- Cement Decorative Design — Phase 2: v2-ready schema, indexes, triggers, views, RPC & strict RLS

create extension if not exists pgcrypto;

-- Private schema for internal security helpers (not exposed via Data API)
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Guest' check (char_length(trim(display_name)) between 1 and 80),
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  sort_order integer not null default 0,
  cover_image_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.images (
  id uuid primary key default gen_random_uuid(),
  cloudinary_public_id text not null unique check (char_length(trim(cloudinary_public_id)) > 0),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  title text not null default '' check (char_length(title) <= 200),
  description text not null default '' check (char_length(description) <= 2000),
  category_id uuid not null references public.categories(id) on delete restrict,
  tags text[] not null default '{}',
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'categories_cover_image_id_fkey'
      and conrelid = 'public.categories'::regclass
  ) then
    alter table public.categories
      add constraint categories_cover_image_id_fkey
      foreign key (cover_image_id) references public.images(id) on delete set null;
  end if;
end $$;

create table if not exists public.favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  image_id uuid not null references public.images(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, image_id)
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  image_id uuid not null references public.images(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(trim(message)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.before_after (
  id integer primary key default 1 check (id = 1),
  before_public_id text,
  before_width integer check (before_width is null or before_width > 0),
  before_height integer check (before_height is null or before_height > 0),
  after_image_id uuid references public.images(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.before_after (id)
values (1)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Indexes (v2 personalized feed + FK & pagination indexes)
-- ---------------------------------------------------------------------------

create index if not exists images_tags_gin_idx
  on public.images using gin (tags);

create index if not exists images_category_created_idx
  on public.images (category_id, created_at desc);

create index if not exists images_created_id_idx
  on public.images (created_at desc, id desc);

create index if not exists favorites_user_created_idx
  on public.favorites (user_id, created_at desc);

create index if not exists favorites_image_id_idx
  on public.favorites (image_id);

create index if not exists comments_image_created_idx
  on public.comments (image_id, created_at desc);

create index if not exists comments_user_id_idx
  on public.comments (user_id);

create index if not exists feedback_user_id_idx
  on public.feedback (user_id);

create index if not exists feedback_created_at_idx
  on public.feedback (created_at desc);

create index if not exists categories_cover_image_id_idx
  on public.categories (cover_image_id);

create index if not exists before_after_after_image_id_idx
  on public.before_after (after_image_id);

-- ---------------------------------------------------------------------------
-- 3. Helper functions, triggers, view & RPC
-- ---------------------------------------------------------------------------

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := nullif(
    trim(
      coalesce(
        new.raw_user_meta_data ->> 'full_name',
        new.raw_user_meta_data ->> 'name',
        ''
      )
    ),
    ''
  );

  if v_name is null or position('@' in v_name) > 0 then
    v_name := 'Guest';
  end if;

  insert into public.profiles (id, display_name, role)
  values (new.id, left(v_name, 80), 'user')
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.prevent_profile_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    if current_user in ('anon', 'authenticated') then
      raise exception 'Permission denied: role cannot be modified by client roles'
        using errcode = '42501';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.prevent_profile_role_change() from public, anon, authenticated;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role
  before update on public.profiles
  for each row execute function private.prevent_profile_role_change();

create or replace function private.normalize_image_tags()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select coalesce(array_agg(distinct tag order by tag), '{}'::text[])
    into new.tags
  from (
    select lower(trim(t)) as tag
    from unnest(coalesce(new.tags, '{}'::text[])) as t
    where trim(t) <> ''
  ) normalized;

  return new;
end;
$$;

revoke execute on function private.normalize_image_tags() from public, anon, authenticated;

drop trigger if exists normalize_images_tags_trg on public.images;
create trigger normalize_images_tags_trg
  before insert or update on public.images
  for each row execute function private.normalize_image_tags();

-- Read-only public comments projection (no user_id, email, or other PII exposed)
create or replace function private.list_public_comments()
returns table (
  id uuid,
  image_id uuid,
  display_name text,
  body text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.image_id,
    p.display_name,
    c.body,
    c.created_at
  from public.comments c
  join public.profiles p on p.id = c.user_id;
$$;

revoke execute on function private.list_public_comments() from public;
grant execute on function private.list_public_comments() to anon, authenticated;

create or replace view public.public_comments
with (security_invoker = true)
as
select id, image_id, display_name, body, created_at
from private.list_public_comments();

create or replace function public.get_site_stats()
returns table (
  total_designs bigint,
  total_categories bigint,
  total_appreciations bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*) from public.images) as total_designs,
    (select count(*) from public.categories) as total_categories,
    (select count(*) from public.favorites) as total_appreciations;
$$;

revoke all on function public.get_site_stats() from public;
grant execute on function public.get_site_stats() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Least-privilege table & view grants
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from public, anon, authenticated;

grant select on public.categories to anon, authenticated;
grant insert, update, delete on public.categories to authenticated;

grant select on public.images to anon, authenticated;
grant insert, update, delete on public.images to authenticated;

grant select on public.before_after to anon, authenticated;
grant insert, update, delete on public.before_after to authenticated;

grant select on public.public_comments to anon, authenticated;

grant select, update on public.profiles to authenticated;
grant select, insert, delete on public.favorites to authenticated;
grant select, insert, update, delete on public.comments to authenticated;
grant select, insert, delete on public.feedback to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.images enable row level security;
alter table public.favorites enable row level security;
alter table public.comments enable row level security;
alter table public.feedback enable row level security;
alter table public.before_after enable row level security;

-- profiles
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or (select private.is_admin()));

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- categories
create policy "categories_public_read"
  on public.categories for select
  to anon, authenticated
  using (true);

create policy "categories_admin_insert"
  on public.categories for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "categories_admin_update"
  on public.categories for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "categories_admin_delete"
  on public.categories for delete
  to authenticated
  using ((select private.is_admin()));

-- images
create policy "images_public_read"
  on public.images for select
  to anon, authenticated
  using (true);

create policy "images_admin_insert"
  on public.images for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "images_admin_update"
  on public.images for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "images_admin_delete"
  on public.images for delete
  to authenticated
  using ((select private.is_admin()));

-- before_after
create policy "before_after_public_read"
  on public.before_after for select
  to anon, authenticated
  using (true);

create policy "before_after_admin_insert"
  on public.before_after for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "before_after_admin_update"
  on public.before_after for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "before_after_admin_delete"
  on public.before_after for delete
  to authenticated
  using ((select private.is_admin()));

-- favorites
create policy "favorites_select_own"
  on public.favorites for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "favorites_insert_own"
  on public.favorites for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "favorites_delete_own"
  on public.favorites for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- comments
create policy "comments_select_own_or_admin"
  on public.comments for select
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

create policy "comments_insert_own"
  on public.comments for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "comments_update_own"
  on public.comments for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "comments_delete_own_or_admin"
  on public.comments for delete
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

-- feedback
create policy "feedback_insert_own"
  on public.feedback for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "feedback_admin_read"
  on public.feedback for select
  to authenticated
  using ((select private.is_admin()));

create policy "feedback_admin_delete"
  on public.feedback for delete
  to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 6. Seed default categories
-- ---------------------------------------------------------------------------

insert into public.categories (name, slug, sort_order)
values
  ('Ceiling Design', 'ceiling-design', 1),
  ('Pillar Design', 'pillar-design', 2),
  ('Wall Design', 'wall-design', 3),
  ('Mural Art', 'mural-art', 4),
  ('Elevation Design', 'elevation-design', 5)
on conflict (slug) do nothing;
