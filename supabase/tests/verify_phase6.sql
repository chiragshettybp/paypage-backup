select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('admin_products','admin_product','admin_sessions','admin_session','admin_moderate_product','admin_moderate_session')
order by p.proname;