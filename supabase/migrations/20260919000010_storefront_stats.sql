-- ============================================================================
-- Fix #0010: Storefront aggregate stats for the public page
-- ============================================================================
--
-- The Stitch storefront header shows live counts (rating avg, rating count,
-- testimonials count, bookings count). Rating/testimonial numbers are derived
-- from `public.testimonials`, but bookings/orders have NO anon-visible RLS
-- policy, so an anonymous client can never aggregate them directly.
--
-- This migration adds a SECURITY DEFINER aggregate RPC that returns only
-- pre-aggregated counts (no PII, no buyer rows) and:
--   * bypasses RLS on testimonials / bookings / orders,
--   * returns empty stats for non-public creators (mirrors is_creator_public
--     so unlisted pages never leak counts),
--   * degrades gracefully — the client derives rating/testimonial counts from
--     its own published-testimonial query and falls back to `bookings_count:
--     null` when this function is not yet deployed.
-- ============================================================================

create or replace function public.storefront_stats(p_creator_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ok boolean;
  v_rating_avg numeric;
  v_rating_count bigint;
  v_testimonials_count bigint;
  v_bookings_count bigint;
begin
  select public.is_creator_public(p_creator_id) into v_ok;
  if not v_ok then
    return jsonb_build_object(
      'rating_avg', null,
      'rating_count', 0,
      'testimonials_count', 0,
      'bookings_count', null
    );
  end if;

  select
    round(avg(rating)::numeric, 1),
    count(rating) filter (where rating is not null),
    count(*)
  into v_rating_avg, v_rating_count, v_testimonials_count
  from public.testimonials t
  where t.creator_id = p_creator_id
    and t.is_published = true;

  select
    (select count(*)::bigint from public.bookings b
       where b.seller_creator_id = p_creator_id
         and b.status in ('confirmed', 'completed'))
    + (select count(*)::bigint from public.orders o
       where o.seller_creator_id = p_creator_id
         and o.status = 'paid')
  into v_bookings_count;

  return jsonb_build_object(
    'rating_avg', v_rating_avg,
    'rating_count', coalesce(v_rating_count, 0),
    'testimonials_count', coalesce(v_testimonials_count, 0),
    'bookings_count', coalesce(v_bookings_count, 0)
  );
end;
$$;

revoke all on function public.storefront_stats(uuid) from public;
grant execute on function public.storefront_stats(uuid) to anon, authenticated;

comment on function public.storefront_stats(uuid) is
  'Pre-aggregated storefront stats (rating avg/count, testimonials count, paid bookings+orders count) for a publicly-visible creator. SECURITY DEFINER; returns empty values for non-public creators.';