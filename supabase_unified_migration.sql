-- ============================================================================
-- PPT Exam Generator Studio: Unified Organized Schema (question_banks + teachers)
-- Safe & Idempotent: Reads from g4..g10 tables without deleting or modifying them.
-- Run once in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/yvwgbcmavsjfhnpaztwv/sql/new
-- ============================================================================

-- 1) Unified Question Banks Table (1 row per grade: g4..g10)
CREATE TABLE IF NOT EXISTS public.question_banks (
  grade TEXT PRIMARY KEY CHECK (grade IN ('g4','g5','g6','g7','g8','g9','g10')),
  grade_name TEXT NOT NULL,
  grade_name_ar TEXT NOT NULL,
  data JSONB NOT NULL,
  last_updated TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.question_banks DISABLE ROW LEVEL SECURITY;

INSERT INTO public.question_banks (grade, grade_name, grade_name_ar, data, last_updated)
SELECT grade, grade_name, grade_name_ar, data, last_updated
FROM (
  (SELECT 'g4'::text AS grade, 'Grade 4 Science'::text AS grade_name, 'رابعة ابتدائي'::text AS grade_name_ar, g4data AS data, COALESCE(g4last_updated, now()) AS last_updated FROM public.g4question_bank ORDER BY g4last_updated DESC NULLS LAST LIMIT 1)
  UNION ALL
  (SELECT 'g5'::text, 'Grade 5 Science'::text, 'خامسة ابتدائي'::text, g5data, COALESCE(g5last_updated, now()) FROM public.g5question_bank ORDER BY g5last_updated DESC NULLS LAST LIMIT 1)
  UNION ALL
  (SELECT 'g6'::text, 'Grade 6 Science'::text, 'سادسة ابتدائي'::text, g6data, COALESCE(g6last_updated, now()) FROM public.g6question_bank ORDER BY g6last_updated DESC NULLS LAST LIMIT 1)
  UNION ALL
  (SELECT 'g7'::text, 'Prep 1 Science'::text, 'أولى إعدادي'::text, g7data, COALESCE(g7last_updated, now()) FROM public.g7question_bank ORDER BY g7last_updated DESC NULLS LAST LIMIT 1)
  UNION ALL
  (SELECT 'g8'::text, 'Prep 2 Science'::text, 'تانية إعدادي'::text, g8data, COALESCE(g8last_updated, now()) FROM public.g8question_bank ORDER BY g8last_updated DESC NULLS LAST LIMIT 1)
  UNION ALL
  (SELECT 'g9'::text, 'Prep 3 Science'::text, 'تالتة إعدادي'::text, g9data, COALESCE(g9last_updated, now()) FROM public.g9question_bank ORDER BY g9last_updated DESC NULLS LAST LIMIT 1)
  UNION ALL
  (SELECT 'g10'::text, 'Sec 1 Integrated Sciences'::text, 'أولى ثانوي'::text, g10data, COALESCE(g10last_updated, now()) FROM public.g10question_bank ORDER BY g10last_updated DESC NULLS LAST LIMIT 1)
) AS src
ON CONFLICT (grade) DO UPDATE SET
  grade_name = EXCLUDED.grade_name,
  grade_name_ar = EXCLUDED.grade_name_ar,
  data = EXCLUDED.data,
  last_updated = EXCLUDED.last_updated;


-- 2) Unified Teachers Table (1 row per teacher + subscribed_grades + auto grades_count)
CREATE TABLE IF NOT EXISTS public.teachers (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL,
  license_key TEXT NOT NULL,
  subscribed_grades TEXT[] NOT NULL DEFAULT ARRAY['g4']::TEXT[],
  grades_count INTEGER GENERATED ALWAYS AS (COALESCE(array_length(subscribed_grades, 1), 0)) STORED,
  expires_at TIMESTAMPTZ,
  device_id TEXT,
  last_used TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT teachers_username_license_unique UNIQUE (username, license_key)
);

CREATE INDEX IF NOT EXISTS idx_teachers_license_key ON public.teachers (license_key);
ALTER TABLE public.teachers DISABLE ROW LEVEL SECURITY;

WITH all_lic AS (
  SELECT 'g4'::text AS grade, 4 AS ord, TRIM(g4username) AS username, TRIM(g4license_key) AS license_key, g4expires_at::timestamptz AS expires_at, NULLIF(TRIM(g4device_id), '') AS device_id, g4last_used::timestamptz AS last_used, g4created_at::timestamptz AS created_at FROM public.g4license
  UNION ALL
  SELECT 'g5'::text, 5, TRIM(g5username), TRIM(g5license_key), g5expires_at::timestamptz, NULLIF(TRIM(g5device_id), ''), g5last_used::timestamptz, created_at::timestamptz FROM public.g5license
  UNION ALL
  SELECT 'g6'::text, 6, TRIM(g6username), TRIM(g6license_key), g6expires_at::timestamptz, NULLIF(TRIM(g6device_id), ''), g6last_used::timestamptz, created_at::timestamptz FROM public.g6license
  UNION ALL
  SELECT 'g7'::text, 7, TRIM(g7username), TRIM(g7license_key), g7expires_at::timestamptz, NULLIF(TRIM(g7device_id), ''), g7last_used::timestamptz, g7created_at::timestamptz FROM public.g7license
  UNION ALL
  SELECT 'g8'::text, 8, TRIM(g8username), TRIM(g8license_key), g8expires_at::timestamptz, NULLIF(TRIM(g8device_id), ''), g8last_used::timestamptz, g8created_at::timestamptz FROM public.g8license
  UNION ALL
  SELECT 'g9'::text, 9, TRIM(g9username), TRIM(g9license_key), g9expires_at::timestamptz, NULLIF(TRIM(g9device_id), ''), g9last_used::timestamptz, created_at::timestamptz FROM public.g9license
  UNION ALL
  SELECT 'g10'::text, 10, TRIM(g10username), TRIM(g10license_key), g10expires_at::timestamptz, NULLIF(TRIM(g10device_id), ''), g10last_used::timestamptz, created_at::timestamptz FROM public.g10license
),
grouped AS (
  SELECT
    MIN(username) AS username,
    license_key,
    ARRAY_AGG(DISTINCT grade ORDER BY grade) AS raw_grades,
    MAX(expires_at) AS expires_at,
    MAX(device_id) AS device_id,
    MAX(last_used) AS last_used,
    MIN(created_at) AS created_at
  FROM all_lic
  WHERE COALESCE(username, '') <> '' AND COALESCE(license_key, '') <> ''
  GROUP BY LOWER(username), license_key
),
ordered AS (
  SELECT
    g.username,
    g.license_key,
    ARRAY(
      SELECT gr
      FROM unnest(ARRAY['g4','g5','g6','g7','g8','g9','g10']) AS gr
      WHERE gr = ANY(g.raw_grades)
    ) AS subscribed_grades,
    g.expires_at,
    g.device_id,
    g.last_used,
    COALESCE(g.created_at, now()) AS created_at
  FROM grouped g
)
INSERT INTO public.teachers (username, license_key, subscribed_grades, expires_at, device_id, last_used, created_at)
SELECT username, license_key, subscribed_grades, expires_at, device_id, last_used, created_at
FROM ordered
ON CONFLICT (username, license_key) DO UPDATE SET
  subscribed_grades = EXCLUDED.subscribed_grades,
  expires_at = EXCLUDED.expires_at,
  device_id = COALESCE(EXCLUDED.device_id, public.teachers.device_id),
  last_used = GREATEST(public.teachers.last_used, EXCLUDED.last_used);

-- 3) Admin Dashboard Plan Tiers, Permissions & Suspension columns on teachers (safe & idempotent)
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'custom'
    CHECK (plan_tier IN ('eco', 'basic', 'plus', 'ultra', 'custom')),
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';

-- Optional quick check after running:
SELECT username, license_key, plan_tier, grades_count, subscribed_grades, expires_at, is_suspended FROM public.teachers ORDER BY grades_count DESC, username;
SELECT grade, grade_name, grade_name_ar, last_updated FROM public.question_banks ORDER BY grade;
