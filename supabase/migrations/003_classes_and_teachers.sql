-- ============================================================================
-- EC Language Lab — Teacher Accounts, Classes & Homework Announcements (003)
-- Strictly locked behind service_role RLS (all access via ec-api Edge Function)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ec_classes (
    id BIGSERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    teacher_username TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ec_classes_teacher
    ON public.ec_classes (LOWER(teacher_username));

ALTER TABLE public.ec_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ec_classes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ec_classes FROM anon;
REVOKE ALL ON TABLE public.ec_classes FROM authenticated;

DROP POLICY IF EXISTS "ec_classes_service_only" ON public.ec_classes;
CREATE POLICY "ec_classes_service_only"
ON public.ec_classes
FOR ALL
TO public
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

CREATE TABLE IF NOT EXISTS public.ec_announcements (
    id BIGSERIAL PRIMARY KEY,
    class_id BIGINT NOT NULL REFERENCES public.ec_classes(id) ON DELETE CASCADE,
    author_username TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    due_note TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ec_announcements_class
    ON public.ec_announcements (class_id, created_at DESC);

ALTER TABLE public.ec_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ec_announcements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ec_announcements FROM anon;
REVOKE ALL ON TABLE public.ec_announcements FROM authenticated;

DROP POLICY IF EXISTS "ec_announcements_service_only" ON public.ec_announcements;
CREATE POLICY "ec_announcements_service_only"
ON public.ec_announcements
FOR ALL
TO public
USING (auth.role() = 'service_role')
WITH CHECK (auth.role() = 'service_role');

-- Seed 5 default EC classes mapped to teacher1..teacher5
INSERT INTO public.ec_classes (name, teacher_username)
VALUES
    ('G8 EC Class 1', 'teacher1'),
    ('G8 EC Class 2', 'teacher2'),
    ('G8 EC Class 3', 'teacher3'),
    ('G8 EC Class 4', 'teacher4'),
    ('G8 EC Class 5', 'teacher5')
ON CONFLICT (name) DO NOTHING;
