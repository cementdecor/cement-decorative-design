-- 002_site_settings_comments_toggle.sql
-- Global site_settings singleton for admin comment toggle + DB-enforced comment gating.

create table if not exists public.site_settings (
  id integer primary key default 1 check (id = 1),
  comments_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.site_settings (id, comments_enabled)
values (1, true)
on conflict (id) do nothing;

revoke all on public.site_settings from public, anon, authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update, delete on public.site_settings to authenticated;

alter table public.site_settings enable row level security;

drop policy if exists "site_settings_public_read" on public.site_settings;
create policy "site_settings_public_read"
  on public.site_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "site_settings_admin_insert" on public.site_settings;
create policy "site_settings_admin_insert"
  on public.site_settings for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "site_settings_admin_update" on public.site_settings;
create policy "site_settings_admin_update"
  on public.site_settings for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "site_settings_admin_delete" on public.site_settings;
create policy "site_settings_admin_delete"
  on public.site_settings for delete
  to authenticated
  using ((select private.is_admin()));

create or replace function private.comments_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select comments_enabled from public.site_settings where id = 1),
    true
  );
$$;

revoke execute on function private.comments_enabled() from public, anon;
grant execute on function private.comments_enabled() to authenticated;

-- Block new client comment inserts at RLS layer when public comments are turned off.
drop policy if exists "comments_insert_own" on public.comments;
create policy "comments_insert_own"
  on public.comments for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select private.comments_enabled())
  );

-- Hide public comments projection when comments are turned off while preserving rows for admin moderation.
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
  join public.profiles p on p.id = c.user_id
  where (select private.comments_enabled());
$$;

revoke execute on function private.list_public_comments() from public;
grant execute on function private.list_public_comments() to anon, authenticated;
