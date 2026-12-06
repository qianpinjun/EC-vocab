-- ============================================================================
-- EC Language Lab — Secret Grade 9 Winter Homework Platform (005)
-- Strictly admin-only (service_role RLS; accessed ONLY via /admin/g9/*)
-- Built exclusively for Ms. Monica (xie) & qpj. Hidden from students & teachers.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.g9_classes (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    teacher_username TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.g9_teachers (
    id BIGSERIAL PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    assigned_class_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by TEXT NOT NULL DEFAULT 'Ms. Monica',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.g9_students (
    id BIGSERIAL PRIMARY KEY,
    student_no TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    class_id BIGINT REFERENCES public.g9_classes(id) ON DELETE SET NULL,
    tier TEXT NOT NULL DEFAULT 'S' CHECK (tier IN ('S', 'S+', 'H')),
    password_hash TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_g9_students_class ON public.g9_students (class_id);
CREATE INDEX IF NOT EXISTS idx_g9_students_tier ON public.g9_students (tier);

CREATE TABLE IF NOT EXISTS public.g9_assignments (
    id BIGSERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'reading_practice',
    category_sub TEXT NOT NULL DEFAULT '',
    target_mode TEXT NOT NULL DEFAULT 'all' CHECK (target_mode IN ('all', 'classes', 'tiers')),
    target_classes JSONB NOT NULL DEFAULT '[]'::jsonb,
    target_tiers JSONB NOT NULL DEFAULT '[]'::jsonb,
    due_date TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL DEFAULT '',
    questions JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_score INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'published',
    created_by TEXT NOT NULL DEFAULT 'Ms. Monica',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.g9_submissions (
    id BIGSERIAL PRIMARY KEY,
    assignment_id BIGINT NOT NULL REFERENCES public.g9_assignments(id) ON DELETE CASCADE,
    student_no TEXT NOT NULL REFERENCES public.g9_students(student_no) ON DELETE CASCADE,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted')),
    auto_score INTEGER NOT NULL DEFAULT 0,
    max_score INTEGER NOT NULL DEFAULT 0,
    accuracy_pct INTEGER NOT NULL DEFAULT 0,
    grading JSONB NOT NULL DEFAULT '[]'::jsonb,
    saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    submitted_at TIMESTAMPTZ,
    UNIQUE (assignment_id, student_no)
);

CREATE INDEX IF NOT EXISTS idx_g9_submissions_asgn ON public.g9_submissions (assignment_id);
CREATE INDEX IF NOT EXISTS idx_g9_submissions_stu ON public.g9_submissions (student_no);

-- Strict Zero-Trust RLS: service_role ONLY on every G9 table
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['g9_classes', 'g9_teachers', 'g9_students', 'g9_assignments', 'g9_submissions']
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', tbl);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', tbl);
        EXECUTE format('DROP POLICY IF EXISTS "%s_service_only" ON public.%I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "%s_service_only" ON public.%I FOR ALL TO public USING (auth.role() = ''service_role'') WITH CHECK (auth.role() = ''service_role'')',
            tbl, tbl
        );
    END LOOP;
END $$;
