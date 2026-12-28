-- 003_v2_hero_multi_images_inquiries.sql
-- Cement Decorative Design — V2 (Simplified):
--   1. images.is_featured + partial & category-featured indexes
--   2. site_settings 3-slot Hero Showcase (hero_image_1/2/3_id, distinct check, FK indexes)
--   3. public.inquiries (mirrors public.favorites, 1 row per user/design, strict RLS)
--   4. public.get_popular_image_ids(p_limit) SECURITY DEFINER RPC (zero PII)
--   5. public.design_images (up to 10 slides/design, deferrable sort_order, backfill + cap trigger)
--   6. 4 atomic SECURITY INVOKER admin RPCs for multi-image CRUD

-- ---------------------------------------------------------------------------
-- 1. Extend public.images with is_featured
-- ---------------------------------------------------------------------------

alter table public.images
  add column if not exists is_featured boolean not null default false;

create index if not exists images_featured_created_idx
  on public.images (created_at desc, id desc)
  where is_featured = true;

create index if not exists images_category_featured_created_id_idx
  on public.images (category_id, is_featured desc, created_at desc, id desc);

-- ---------------------------------------------------------------------------
-- 2. Extend public.site_settings with 3 Hero Showcase slots
-- ---------------------------------------------------------------------------

alter table public.site_settings
  add column if not exists hero_image_1_id uuid references public.images(id) on delete set null,
  add column if not exists hero_image_2_id uuid references public.images(id) on delete set null,
  add column if not exists hero_image_3_id uuid references public.images(id) on delete set null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'site_settings_hero_distinct_check'
      and conrelid = 'public.site_settings'::regclass
  ) then
    alter table public.site_settings
      add constraint site_settings_hero_distinct_check
      check (
        (hero_image_1_id is null or hero_image_2_id is null or hero_image_1_id <> hero_image_2_id)
        and (hero_image_1_id is null or hero_image_3_id is null or hero_image_1_id <> hero_image_3_id)
        and (hero_image_2_id is null or hero_image_3_id is null or hero_image_2_id <> hero_image_3_id)
      );
  end if;
end $$;

create index if not exists site_settings_hero_image_1_idx
  on public.site_settings (hero_image_1_id);

create index if not exists site_settings_hero_image_2_idx
  on public.site_settings (hero_image_2_id);

create index if not exists site_settings_hero_image_3_idx
  on public.site_settings (hero_image_3_id);

-- ---------------------------------------------------------------------------
-- 3. Create public.inquiries (mirrors public.favorites)
-- ---------------------------------------------------------------------------

create table if not exists public.inquiries (
  user_id uuid not null references public.profiles(id) on delete cascade,
  image_id uuid not null references public.images(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, image_id)
);

create index if not exists inquiries_user_created_idx
  on public.inquiries (user_id, created_at desc);

create index if not exists inquiries_image_id_idx
  on public.inquiries (image_id);

revoke all on public.inquiries from public, anon, authenticated;
grant select, insert, delete on public.inquiries to authenticated;

alter table public.inquiries enable row level security;

drop policy if exists "inquiries_select_own" on public.inquiries;
create policy "inquiries_select_own"
  on public.inquiries for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "inquiries_insert_own" on public.inquiries;
create policy "inquiries_insert_own"
  on public.inquiries for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "inquiries_delete_own" on public.inquiries;
create policy "inquiries_delete_own"
  on public.inquiries for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 4. Popular designs RPC (favorites + inquiries, zero PII)
-- ---------------------------------------------------------------------------

create or replace function public.get_popular_image_ids(p_limit integer default 10)
returns table (
  image_id uuid,
  score bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with counts as (
    select u.image_id, count(*)::bigint as score
    from (
      select f.image_id from public.favorites f
      union all
      select q.image_id from public.inquiries q
    ) u
    group by u.image_id
  )
  select i.id as image_id, c.score
  from counts c
  join public.images i on i.id = c.image_id
  where c.score > 0
  order by c.score desc, i.created_at desc, i.id desc
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

revoke all on function public.get_popular_image_ids(integer) from public;
grant execute on function public.get_popular_image_ids(integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Create public.design_images (up to 10 slides per design)
-- ---------------------------------------------------------------------------

create table if not exists public.design_images (
  id uuid primary key default gen_random_uuid(),
  image_id uuid not null references public.images(id) on delete cascade,
  cloudinary_public_id text not null unique check (char_length(trim(cloudinary_public_id)) > 0),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  sort_order integer not null check (sort_order between 0 and 9),
  created_at timestamptz not null default now(),
  constraint design_images_image_order_uniq
    unique (image_id, sort_order) deferrable initially deferred
);

-- Idempotent backfill BEFORE creating the 10-slide BEFORE INSERT trigger
-- (Postgres evaluates BEFORE INSERT triggers before ON CONFLICT).
insert into public.design_images (image_id, cloudinary_public_id, width, height, sort_order, created_at)
select i.id, i.cloudinary_public_id, i.width, i.height, 0, i.created_at
from public.images i
where not exists (
  select 1
  from public.design_images d
  where d.cloudinary_public_id = i.cloudinary_public_id
)
and not exists (
  select 1
  from public.design_images d
  where d.image_id = i.id
)
on conflict (cloudinary_public_id) do nothing;

-- Hard 10-slide cap trigger (locks parent images row to prevent concurrent bypass).
create or replace function private.enforce_design_images_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_existing_count integer;
begin
  if current_user in ('anon', 'authenticated') and not (select private.is_admin()) then
    raise exception 'Permission denied: admin access required.'
      using errcode = '42501';
  end if;

  perform 1
  from public.images
  where id = new.image_id
  for update;

  if not found then
    raise exception 'Parent design does not exist.'
      using errcode = '23503';
  end if;

  select count(*)::integer
    into v_existing_count
  from public.design_images
  where image_id = new.image_id;

  if v_existing_count >= 10 then
    raise exception 'A design can have at most 10 photos.'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke execute on function private.enforce_design_images_limit() from public, anon, authenticated;

drop trigger if exists enforce_design_images_limit_trg on public.design_images;
create trigger enforce_design_images_limit_trg
  before insert on public.design_images
  for each row execute function private.enforce_design_images_limit();

-- Grants & RLS
revoke all on public.design_images from public, anon, authenticated;
grant select on public.design_images to anon, authenticated;
grant insert, update, delete on public.design_images to authenticated;

alter table public.design_images enable row level security;

drop policy if exists "design_images_public_read" on public.design_images;
create policy "design_images_public_read"
  on public.design_images for select
  to anon, authenticated
  using (true);

drop policy if exists "design_images_admin_insert" on public.design_images;
create policy "design_images_admin_insert"
  on public.design_images for insert
  to authenticated
  with check ((select private.is_admin()));

drop policy if exists "design_images_admin_update" on public.design_images;
create policy "design_images_admin_update"
  on public.design_images for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists "design_images_admin_delete" on public.design_images;
create policy "design_images_admin_delete"
  on public.design_images for delete
  to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 6. Strict slide JSON validator + 4 atomic SECURITY INVOKER admin RPCs
-- ---------------------------------------------------------------------------

create or replace function private.parse_design_slides_json(p_slides jsonb)
returns table (
  ordinal integer,
  cloudinary_public_id text,
  width integer,
  height integer
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_len integer;
  v_idx integer;
  v_elem jsonb;
  v_pub text;
  v_w_text text;
  v_h_text text;
  v_w integer;
  v_h integer;
  v_seen text[] := '{}'::text[];
begin
  if p_slides is null or jsonb_typeof(p_slides) is distinct from 'array' then
    raise exception 'Slides payload must be a JSON array.'
      using errcode = '22023';
  end if;

  v_len := jsonb_array_length(p_slides);
  if v_len < 1 or v_len > 10 then
    raise exception 'Slides payload must contain between 1 and 10 photos.'
      using errcode = '22023';
  end if;

  for v_idx in 0..(v_len - 1) loop
    v_elem := p_slides -> v_idx;
    if v_elem is null or jsonb_typeof(v_elem) is distinct from 'object' then
      raise exception 'Each slide must be a JSON object.'
        using errcode = '22023';
    end if;

    if jsonb_typeof(v_elem -> 'cloudinary_public_id') is distinct from 'string' then
      raise exception 'Each slide must include a string cloudinary_public_id.'
        using errcode = '22023';
    end if;

    v_pub := trim(v_elem ->> 'cloudinary_public_id');
    if char_length(v_pub) = 0
       or char_length(v_pub) > 255
       or v_pub like '%..%'
       or v_pub !~ '^cement-designs/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*$' then
      raise exception 'Invalid slide Cloudinary public_id.'
        using errcode = '22023';
    end if;

    if v_pub = any(v_seen) then
      raise exception 'Duplicate Cloudinary public_id in slides payload.'
        using errcode = '22023';
    end if;
    v_seen := array_append(v_seen, v_pub);

    v_w_text := v_elem ->> 'width';
    v_h_text := v_elem ->> 'height';

    if jsonb_typeof(v_elem -> 'width') is distinct from 'number'
       or v_w_text is null
       or v_w_text !~ '^[0-9]+$' then
      raise exception 'Slide width must be a positive integer.'
        using errcode = '22023';
    end if;

    if jsonb_typeof(v_elem -> 'height') is distinct from 'number'
       or v_h_text is null
       or v_h_text !~ '^[0-9]+$' then
      raise exception 'Slide height must be a positive integer.'
        using errcode = '22023';
    end if;

    v_w := v_w_text::integer;
    v_h := v_h_text::integer;

    if v_w < 1 or v_w > 10000 or v_h < 1 or v_h > 10000 then
      raise exception 'Slide dimensions must be between 1 and 10000 pixels.'
        using errcode = '22023';
    end if;

    ordinal := v_idx;
    cloudinary_public_id := v_pub;
    width := v_w;
    height := v_h;
    return next;
  end loop;
end;
$$;

revoke all on function private.parse_design_slides_json(jsonb) from public, anon;
grant execute on function private.parse_design_slides_json(jsonb) to authenticated;

create or replace function public.create_design_with_slides(
  p_title text,
  p_description text,
  p_category_id uuid,
  p_tags text[],
  p_is_featured boolean,
  p_slides jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_image_id uuid;
  v_primary_pub text;
  v_primary_w integer;
  v_primary_h integer;
begin
  if not (select private.is_admin()) then
    raise exception 'Permission denied: admin access required.'
      using errcode = '42501';
  end if;

  select s.cloudinary_public_id, s.width, s.height
    into v_primary_pub, v_primary_w, v_primary_h
  from private.parse_design_slides_json(p_slides) s
  where s.ordinal = 0;

  if v_primary_pub is null then
    raise exception 'At least one valid slide is required.'
      using errcode = '22023';
  end if;

  insert into public.images (
    cloudinary_public_id,
    width,
    height,
    title,
    description,
    category_id,
    tags,
    is_featured
  )
  values (
    v_primary_pub,
    v_primary_w,
    v_primary_h,
    coalesce(p_title, ''),
    coalesce(p_description, ''),
    p_category_id,
    coalesce(p_tags, '{}'::text[]),
    coalesce(p_is_featured, false)
  )
  returning id into v_image_id;

  insert into public.design_images (
    image_id,
    cloudinary_public_id,
    width,
    height,
    sort_order
  )
  select
    v_image_id,
    s.cloudinary_public_id,
    s.width,
    s.height,
    s.ordinal
  from private.parse_design_slides_json(p_slides) s
  order by s.ordinal asc;

  return v_image_id;
end;
$$;

revoke all on function public.create_design_with_slides(text, text, uuid, text[], boolean, jsonb) from public, anon;
grant execute on function public.create_design_with_slides(text, text, uuid, text[], boolean, jsonb) to authenticated;

create or replace function public.add_design_slides(
  p_image_id uuid,
  p_slides jsonb
)
returns table (
  id uuid,
  image_id uuid,
  cloudinary_public_id text,
  width integer,
  height integer,
  sort_order integer,
  created_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_existing_count integer;
  v_new_count integer;
  v_next_order integer;
begin
  if not (select private.is_admin()) then
    raise exception 'Permission denied: admin access required.'
      using errcode = '42501';
  end if;

  perform 1
  from public.images i
  where i.id = p_image_id
  for update;

  if not found then
    raise exception 'Design not found.'
      using errcode = 'P0002';
  end if;

  select count(*)::integer, coalesce(max(d.sort_order) + 1, 0)::integer
    into v_existing_count, v_next_order
  from public.design_images d
  where d.image_id = p_image_id;

  select count(*)::integer
    into v_new_count
  from private.parse_design_slides_json(p_slides);

  if v_existing_count + v_new_count > 10 then
    raise exception 'A design can have at most 10 photos (currently %, adding %).', v_existing_count, v_new_count
      using errcode = '22023';
  end if;

  return query
  with inserted as (
    insert into public.design_images (
      image_id,
      cloudinary_public_id,
      width,
      height,
      sort_order
    )
    select
      p_image_id,
      s.cloudinary_public_id,
      s.width,
      s.height,
      v_next_order + s.ordinal
    from private.parse_design_slides_json(p_slides) s
    order by s.ordinal asc
    returning
      public.design_images.id,
      public.design_images.image_id,
      public.design_images.cloudinary_public_id,
      public.design_images.width,
      public.design_images.height,
      public.design_images.sort_order,
      public.design_images.created_at
  )
  select
    ins.id,
    ins.image_id,
    ins.cloudinary_public_id,
    ins.width,
    ins.height,
    ins.sort_order,
    ins.created_at
  from inserted ins
  order by ins.sort_order asc;
end;
$$;

revoke all on function public.add_design_slides(uuid, jsonb) from public, anon;
grant execute on function public.add_design_slides(uuid, jsonb) to authenticated;

create or replace function public.reorder_design_slides(
  p_image_id uuid,
  p_ordered_slide_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_existing_count integer;
  v_input_count integer;
  v_distinct_count integer;
  v_matched_count integer;
  v_new_pub text;
  v_new_w integer;
  v_new_h integer;
begin
  if not (select private.is_admin()) then
    raise exception 'Permission denied: admin access required.'
      using errcode = '42501';
  end if;

  perform 1
  from public.images i
  where i.id = p_image_id
  for update;

  if not found then
    raise exception 'Design not found.'
      using errcode = 'P0002';
  end if;

  if p_ordered_slide_ids is null or cardinality(p_ordered_slide_ids) = 0 then
    raise exception 'Ordered slide ID list cannot be empty.'
      using errcode = '22023';
  end if;

  v_input_count := cardinality(p_ordered_slide_ids);

  select count(*)::integer
    into v_existing_count
  from public.design_images d
  where d.image_id = p_image_id;

  select count(distinct x)::integer
    into v_distinct_count
  from unnest(p_ordered_slide_ids) as t(x)
  where x is not null;

  if v_input_count <> v_distinct_count then
    raise exception 'Ordered slide ID list contains duplicates or nulls.'
      using errcode = '22023';
  end if;

  if v_input_count <> v_existing_count then
    raise exception 'Ordered slide ID list must include every slide belonging to this design.'
      using errcode = '22023';
  end if;

  select count(*)::integer
    into v_matched_count
  from public.design_images d
  where d.image_id = p_image_id
    and d.id = any(p_ordered_slide_ids);

  if v_matched_count <> v_existing_count then
    raise exception 'Ordered slide ID list contains slides not belonging to this design.'
      using errcode = '22023';
  end if;

  -- Relies on design_images_image_order_uniq being DEFERRABLE INITIALLY DEFERRED.
  update public.design_images d
  set sort_order = ord.new_order
  from (
    select t.slide_id, (t.ordinality - 1)::integer as new_order
    from unnest(p_ordered_slide_ids) with ordinality as t(slide_id, ordinality)
  ) ord
  where d.id = ord.slide_id
    and d.image_id = p_image_id;

  select d.cloudinary_public_id, d.width, d.height
    into v_new_pub, v_new_w, v_new_h
  from public.design_images d
  where d.image_id = p_image_id
    and d.sort_order = 0;

  if v_new_pub is not null then
    update public.images
    set cloudinary_public_id = v_new_pub,
        width = v_new_w,
        height = v_new_h
    where id = p_image_id;
  end if;
end;
$$;

revoke all on function public.reorder_design_slides(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_design_slides(uuid, uuid[]) to authenticated;

create or replace function public.delete_design_slide(
  p_slide_id uuid
)
returns table (
  deleted_public_id text,
  new_primary_public_id text,
  new_primary_width integer,
  new_primary_height integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_image_id uuid;
  v_deleted_pub text;
  v_remaining_count integer;
  v_new_pub text;
  v_new_w integer;
  v_new_h integer;
begin
  if not (select private.is_admin()) then
    raise exception 'Permission denied: admin access required.'
      using errcode = '42501';
  end if;

  select d.image_id
    into v_image_id
  from public.design_images d
  where d.id = p_slide_id;

  if v_image_id is null then
    raise exception 'Slide not found.'
      using errcode = 'P0002';
  end if;

  perform 1
  from public.images i
  where i.id = v_image_id
  for update;

  select d.cloudinary_public_id
    into v_deleted_pub
  from public.design_images d
  where d.id = p_slide_id
    and d.image_id = v_image_id;

  if v_deleted_pub is null then
    raise exception 'Slide not found.'
      using errcode = 'P0002';
  end if;

  select count(*)::integer
    into v_remaining_count
  from public.design_images d
  where d.image_id = v_image_id;

  if v_remaining_count <= 1 then
    raise exception 'Cannot delete the last remaining photo of a design.'
      using errcode = '22023';
  end if;

  delete from public.design_images
  where id = p_slide_id
    and image_id = v_image_id;

  -- Compact sort_order to 0..N-1 (relies on deferrable unique constraint).
  with ranked as (
    select
      d.id,
      (row_number() over (order by d.sort_order asc, d.created_at asc, d.id asc) - 1)::integer as new_order
    from public.design_images d
    where d.image_id = v_image_id
  )
  update public.design_images d
  set sort_order = r.new_order
  from ranked r
  where d.id = r.id
    and d.sort_order is distinct from r.new_order;

  select d.cloudinary_public_id, d.width, d.height
    into v_new_pub, v_new_w, v_new_h
  from public.design_images d
  where d.image_id = v_image_id
    and d.sort_order = 0;

  update public.images
  set cloudinary_public_id = v_new_pub,
      width = v_new_w,
      height = v_new_h
  where id = v_image_id;

  deleted_public_id := v_deleted_pub;
  new_primary_public_id := v_new_pub;
  new_primary_width := v_new_w;
  new_primary_height := v_new_h;
  return next;
end;
$$;

revoke all on function public.delete_design_slide(uuid) from public, anon;
grant execute on function public.delete_design_slide(uuid) to authenticated;
