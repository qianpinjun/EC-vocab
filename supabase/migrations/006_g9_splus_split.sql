-- ============================================================================
-- Migration 006: Split Star River G9 S+ tier into S+1 and S+2
-- ============================================================================
DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'g9_students'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%tier%'
  LOOP
    EXECUTE format('ALTER TABLE public.g9_students DROP CONSTRAINT %I', con_name);
  END LOOP;
END $$;

ALTER TABLE public.g9_students
  ADD CONSTRAINT g9_students_tier_check CHECK (tier IN ('S', 'S+', 'S+1', 'S+2', 'H'));
