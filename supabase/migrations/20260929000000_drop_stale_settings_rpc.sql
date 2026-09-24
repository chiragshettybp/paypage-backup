-- ============================================================================
-- Drop the stale Phase 13 overload of update_platform_settings.
--
-- Phase 14 (20260928000000_admin_reporting.sql) added the 11-arg signature
-- (with p_razorpay_fee_rate) via CREATE OR REPLACE, which does NOT remove the
-- earlier 10-arg overload. Keep exactly ONE sanctioned writer so callers cannot
-- bypass the razorpay_fee_rate bound/validation via the older signature.
-- ============================================================================

drop function if exists public.update_platform_settings(
  numeric, numeric, numeric, integer, integer, integer, integer, numeric, integer, text
);