-- 004_personalized_home_feed_rpc.sql
-- Moves signed-in personalized home feed ranking into Postgres (0 ms Cloudflare Worker CPU).
-- Uses SECURITY INVOKER so existing RLS on favorites, inquiries, images, categories,
-- and design_images applies natively without exposing any other user's data.

create or replace function public.get_personalized_home_feed(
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
  slide_count integer,
  is_personalized boolean
)
language sql
volatile
security invoker
set search_path = ''
as $$ with params as ( select (select auth.uid()) as uid, coalesce(array_remove(p_exclude[1:2000], null), '{}'::uuid[]) as excluded_ids, least(greatest(coalesce(p_limit, 20), 1), 40) as lim ), recent_signals as ( ( select f.image_id from public.favorites f cross join params p where p.uid is not null and f.user_id = p.uid order by f.created_at desc limit 50 ) union ( select q.image_id from public.inquiries q cross join params p where p.uid is not null and q.user_id = p.uid order by q.created_at desc limit 50 ) ), signal_images as ( select i.category_id, i.tags from recent_signals s join public.images i on i.id = s.image_id ), prefs as ( select coalesce( array_agg(distinct si.category_id) filter (where si.category_id is not null), '{}'::uuid[] ) as pref_categories, coalesce( ( select array_agg(distinct t) from signal_images si2, unnest(coalesce(si2.tags, '{}'::text[])) as t where t <> '' ), '{}'::text[] ) as pref_tags from signal_images si ), pref_flags as ( select pref_categories, pref_tags, (cardinality(pref_categories) > 0 or cardinality(pref_tags) > 0) as has_prefs from prefs ), popular as ( select pop.image_id, pop.pop_rank::integer as pop_rank from public.get_popular_image_ids(10) with ordinality as pop(image_id, score, pop_rank) ), ranked as ( select i.id, i.cloudinary_public_id, i.width, i.height, i.title, i.description, i.category_id, coalesce(c.name, 'Design') as category_name, coalesce(c.slug, '') as category_slug, coalesce(i.tags, '{}'::text[]) as tags, i.created_at, i.is_featured, pf.has_prefs as is_personalized, case when pf.has_prefs and i.category_id = any(pf.pref_categories) and cardinality(pf.pref_tags) > 0 and coalesce(i.tags, '{}'::text[]) && pf.pref_tags then 1 when pf.has_prefs and ( i.category_id = any(pf.pref_categories) or ( cardinality(pf.pref_tags) > 0 and coalesce(i.tags, '{}'::text[]) && pf.pref_tags ) ) then 2 else 3 end as tier, pop.pop_rank, random() as rand_key from public.images i left join public.categories c on c.id = i.category_id left join popular pop on pop.image_id = i.id cross join params p cross join pref_flags pf where p.uid is not null and not (i.id = any(p.excluded_ids)) ), picked as ( select r.* from ranked r order by r.tier asc, case when r.tier in (1, 2) then r.rand_key else 0 end, case when r.tier = 3 then coalesce(r.pop_rank, 999999) else 0 end asc, case when r.tier = 3 then r.is_featured else false end desc, r.created_at desc, r.id desc limit (select lim + 1 from params) ) select pk.id, pk.cloudinary_public_id, pk.width, pk.height, pk.title, pk.description, pk.category_id, pk.category_name, pk.category_slug, pk.tags, pk.created_at, pk.is_featured, greatest( 1, least( 10, (select count(*)::integer from public.design_images d where d.image_id = pk.id) ) ) as slide_count, pk.is_personalized from picked pk order by pk.tier asc, case when pk.tier in (1, 2) then pk.rand_key else 0 end, case when pk.tier = 3 then coalesce(pk.pop_rank, 999999) else 0 end asc, case when pk.tier = 3 then pk.is_featured else false end desc, pk.created_at desc, pk.id desc; $$;

revoke all on function public.get_personalized_home_feed(uuid[], integer) from public, anon;
grant execute on function public.get_personalized_home_feed(uuid[], integer) to authenticated;
