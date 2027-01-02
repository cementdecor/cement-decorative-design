-- 005_guest_and_similar_feed_rpcs.sql
-- Moves guest home feed slicing and "More like this" similar-design ranking into Postgres
-- so Cloudflare Workers never fetch, parse, or shuffle the entire 500+ image catalog in JS.
-- Uses SECURITY INVOKER since images, categories, and design_images have public read RLS.

create or replace function public.get_guest_home_feed(
  p_exclude uuid[] default '{}'::uuid[],
  p_limit integer default 20
)
returns table (
  id uuid,
  cloudinary_public_id text,
  width integer,
  height integer,
  title text,
  description text,
  category_id uuid,
  category_name text,
  category_slug text,
  tags text[],
  created_at timestamptz,
  is_featured boolean,
  slide_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$ with params as ( select coalesce(array_remove(p_exclude[1:2000], null), '{}'::uuid[]) as excluded_ids, least(greatest(coalesce(p_limit, 20), 1), 40) as lim ), popular as ( select pop.image_id, pop.pop_rank::integer as pop_rank from public.get_popular_image_ids(10) with ordinality as pop(image_id, score, pop_rank) ), picked as ( select i.id, i.cloudinary_public_id, i.width, i.height, i.title, i.description, i.category_id, coalesce(c.name, 'Design') as category_name, coalesce(c.slug, '') as category_slug, coalesce(i.tags, '{}'::text[]) as tags, i.created_at, i.is_featured, pop.pop_rank from public.images i left join public.categories c on c.id = i.category_id left join popular pop on pop.image_id = i.id cross join params p where not (i.id = any(p.excluded_ids)) order by coalesce(pop.pop_rank, 999999) asc, i.is_featured desc, i.created_at desc, i.id desc limit (select lim + 1 from params) ) select pk.id, pk.cloudinary_public_id, pk.width, pk.height, pk.title, pk.description, pk.category_id, pk.category_name, pk.category_slug, pk.tags, pk.created_at, pk.is_featured, greatest( 1, least( 10, (select count(*)::integer from public.design_images d where d.image_id = pk.id) ) ) as slide_count from picked pk order by coalesce(pk.pop_rank, 999999) asc, pk.is_featured desc, pk.created_at desc, pk.id desc; $$;

revoke all on function public.get_guest_home_feed(uuid[], integer) from public;
grant execute on function public.get_guest_home_feed(uuid[], integer) to anon, authenticated;

create or replace function public.get_similar_designs(
  p_image_id uuid,
  p_exclude uuid[] default '{}'::uuid[],
  p_limit integer default 16
)
returns table (
  id uuid,
  cloudinary_public_id text,
  width integer,
  height integer,
  title text,
  description text,
  category_id uuid,
  category_name text,
  category_slug text,
  tags text[],
  created_at timestamptz,
  is_featured boolean,
  slide_count integer
)
language sql
volatile
security invoker
set search_path = ''
as $$ with params as ( select p_image_id as target_id, coalesce(array_remove(p_exclude[1:500], null), '{}'::uuid[]) as excluded_ids, least(greatest(coalesce(p_limit, 16), 1), 20) as lim ), target as ( select i.id, i.category_id, coalesce(i.tags, '{}'::text[]) as tags from public.images i cross join params p where i.id = p.target_id limit 1 ), ranked as ( select i.id, i.cloudinary_public_id, i.width, i.height, i.title, i.description, i.category_id, coalesce(c.name, 'Design') as category_name, coalesce(c.slug, '') as category_slug, coalesce(i.tags, '{}'::text[]) as tags, i.created_at, i.is_featured, case when i.category_id = t.category_id and cardinality(t.tags) > 0 and coalesce(i.tags, '{}'::text[]) && t.tags then 1 when i.category_id = t.category_id or ( cardinality(t.tags) > 0 and coalesce(i.tags, '{}'::text[]) && t.tags ) then 2 else 3 end as tier, random() as rand_key from public.images i cross join target t cross join params p left join public.categories c on c.id = i.category_id where i.id <> t.id and not (i.id = any(p.excluded_ids)) ), picked as ( select r.* from ranked r order by r.tier asc, r.rand_key asc limit (select lim + 1 from params) ) select pk.id, pk.cloudinary_public_id, pk.width, pk.height, pk.title, pk.description, pk.category_id, pk.category_name, pk.category_slug, pk.tags, pk.created_at, pk.is_featured, greatest( 1, least( 10, (select count(*)::integer from public.design_images d where d.image_id = pk.id) ) ) as slide_count from picked pk order by pk.tier asc, pk.rand_key asc; $$;

revoke all on function public.get_similar_designs(uuid, uuid[], integer) from public;
grant execute on function public.get_similar_designs(uuid, uuid[], integer) to anon, authenticated;
