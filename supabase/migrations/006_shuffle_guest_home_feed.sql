-- 006_shuffle_guest_home_feed.sql
-- Switches public.get_guest_home_feed from STABLE to VOLATILE and shuffles
-- within each tier using random() so guests get a fresh order on every reload
-- while still surfacing popular and featured designs first:
--   Tier 1: Top 10 popular designs (shuffled)
--   Tier 2: Featured designs (shuffled)
--   Tier 3: Remaining designs (shuffled)
-- Keeps SECURITY INVOKER, set search_path = '', and anon/authenticated grants.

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
volatile
security invoker
set search_path = ''
as $$
  with params as (
    select
      coalesce(array_remove(p_exclude[1:2000], null), '{}'::uuid[]) as excluded_ids,
      least(greatest(coalesce(p_limit, 20), 1), 40) as lim
  ),
  popular as (
    select pop.image_id
    from public.get_popular_image_ids(10) as pop(image_id, score)
  ),
  ranked as (
    select
      i.id,
      i.cloudinary_public_id,
      i.width,
      i.height,
      i.title,
      i.description,
      i.category_id,
      coalesce(c.name, 'Design') as category_name,
      coalesce(c.slug, '') as category_slug,
      coalesce(i.tags, '{}'::text[]) as tags,
      i.created_at,
      i.is_featured,
      case
        when pop.image_id is not null then 1
        when i.is_featured then 2
        else 3
      end as tier,
      random() as rand_key
    from public.images i
    left join public.categories c on c.id = i.category_id
    left join popular pop on pop.image_id = i.id
    cross join params p
    where not (i.id = any(p.excluded_ids))
  ),
  picked as (
    select r.*
    from ranked r
    order by r.tier asc, r.rand_key asc
    limit (select lim + 1 from params)
  )
  select
    pk.id,
    pk.cloudinary_public_id,
    pk.width,
    pk.height,
    pk.title,
    pk.description,
    pk.category_id,
    pk.category_name,
    pk.category_slug,
    pk.tags,
    pk.created_at,
    pk.is_featured,
    greatest(
      1,
      least(
        10,
        (select count(*)::integer from public.design_images d where d.image_id = pk.id)
      )
    ) as slide_count
  from picked pk
  order by pk.tier asc, pk.rand_key asc;
$$;

revoke all on function public.get_guest_home_feed(uuid[], integer) from public;
grant execute on function public.get_guest_home_feed(uuid[], integer) to anon, authenticated;
