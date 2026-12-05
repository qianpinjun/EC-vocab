-- ============================================================================
-- EC Language Lab — Secret Vacation Homework Platform (004)
-- Strictly admin-only (service_role RLS; accessed ONLY via /admin/vacation_hw)
-- Students and teachers CANNOT read or write this table.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ec_vacation_hw (
    class_id BIGINT PRIMARY KEY REFERENCES public.ec_classes(id) ON DELETE CASCADE,
    term_title TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    vocab_hw TEXT NOT NULL DEFAULT '',
    grammar_hw TEXT NOT NULL DEFAULT '',
    reading_hw TEXT NOT NULL DEFAULT '',
    extra_notes TEXT NOT NULL DEFAULT '',
    checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_by TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ec_vacation_hw ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ec_vacation_hw FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ec_vacation_hw FROM anon;
REVOKE ALL ON TABLE public.ec_vacation_hw FROM authenticated;

DROP POLICY IF EXISTS "ec_vacation_hw_service_only" ON public.ec_vacation_hw;
CREATE POLICY "ec_vacation_hw_service_only"
ON public.ec_vacation_hw
FOR ALL
TO public
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');
