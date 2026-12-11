-- P1: persisted rehearsal reports, drill attempts, onboarding tour state,
-- a default difficulty preference, and per-user AI rate-limit counters.
--
-- Idempotent where feasible: safe to re-run. Note that CREATE TABLE
-- IF NOT EXISTS will not reshape a table that already exists with a
-- different shape; that case needs a manual fix.
--
-- Nothing here is applied automatically. Run this in the Supabase SQL
-- editor (or via the Supabase CLI) before relying on saved reports,
-- drill attempts, or the database-backed rate limiter. The app code
-- tolerates these tables being missing: reports read as absent, report
-- generation and drill saving return a plain 503, and rate limiting
-- falls back to an in-memory counter.

-- ---------------------------------------------------------------------------
-- Profiles: onboarding tour dismissal + default difficulty
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_tour_dismissed_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS default_difficulty INTEGER NOT NULL DEFAULT 3;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_default_difficulty_range'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_default_difficulty_range
      CHECK (default_difficulty BETWEEN 1 AND 5);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Rehearsal reports: one saved report per session, evaluated once.
-- Deleting the session (or the user) cascades, so account deletion
-- needs no extra step for this table.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.rehearsal_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL UNIQUE
    REFERENCES public.rehearsal_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  overall_score INTEGER NOT NULL CHECK (overall_score BETWEEN 0 AND 100),
  dimensions JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary TEXT NOT NULL DEFAULT '',
  feedback TEXT NOT NULL DEFAULT '',
  moments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_mode TEXT NOT NULL DEFAULT 'mock' CHECK (ai_mode IN ('live', 'mock')),
  model TEXT NOT NULL DEFAULT 'mock-heuristic',
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS rehearsal_reports_user_id_idx
  ON public.rehearsal_reports (user_id);

-- ---------------------------------------------------------------------------
-- Drill attempts: a saved second attempt at one moment of a session.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.drill_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL
    REFERENCES public.rehearsal_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  moment_turn_number INTEGER NOT NULL CHECK (moment_turn_number >= 0),
  prompt TEXT NOT NULL,
  response TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  dimensions JSONB NOT NULL DEFAULT '[]'::jsonb,
  observation TEXT NOT NULL DEFAULT '',
  dimension TEXT NOT NULL DEFAULT '',
  ai_mode TEXT NOT NULL DEFAULT 'mock' CHECK (ai_mode IN ('live', 'mock')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS drill_attempts_session_id_idx
  ON public.drill_attempts (session_id);

CREATE INDEX IF NOT EXISTS drill_attempts_user_id_idx
  ON public.drill_attempts (user_id);

-- ---------------------------------------------------------------------------
-- AI rate limits: fixed-window counters, service role only.
-- RLS is enabled with no policies, and table privileges are revoked from
-- anon/authenticated, so only the service role (which bypasses RLS) can
-- read or write counters.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.ai_rate_limits (
  user_id UUID NOT NULL
    REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (user_id, bucket, window_start)
);

-- ---------------------------------------------------------------------------
-- updated_at maintenance for reports
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.rehevo_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS rehearsal_reports_set_updated_at
  ON public.rehearsal_reports;
CREATE TRIGGER rehearsal_reports_set_updated_at
  BEFORE UPDATE ON public.rehearsal_reports
  FOR EACH ROW EXECUTE FUNCTION public.rehevo_set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

ALTER TABLE public.rehearsal_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drill_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;

-- Reports: own rows only, and the session must belong to the caller.
-- The session-ownership check stops a user attaching a report (with
-- their own user_id) to somebody else's session.
DROP POLICY IF EXISTS "Users can view own reports"
  ON public.rehearsal_reports;
CREATE POLICY "Users can view own reports"
  ON public.rehearsal_reports
  FOR SELECT
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rehearsal_sessions
      WHERE rehearsal_sessions.id = rehearsal_reports.session_id
        AND rehearsal_sessions.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert own reports"
  ON public.rehearsal_reports;
CREATE POLICY "Users can insert own reports"
  ON public.rehearsal_reports
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rehearsal_sessions
      WHERE rehearsal_sessions.id = rehearsal_reports.session_id
        AND rehearsal_sessions.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own reports"
  ON public.rehearsal_reports;
CREATE POLICY "Users can update own reports"
  ON public.rehearsal_reports
  FOR UPDATE
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rehearsal_sessions
      WHERE rehearsal_sessions.id = rehearsal_reports.session_id
        AND rehearsal_sessions.user_id = auth.uid()
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rehearsal_sessions
      WHERE rehearsal_sessions.id = rehearsal_reports.session_id
        AND rehearsal_sessions.user_id = auth.uid()
    )
  );

-- Drill attempts: own rows only, session must belong to the caller.
DROP POLICY IF EXISTS "Users can view own drill attempts"
  ON public.drill_attempts;
CREATE POLICY "Users can view own drill attempts"
  ON public.drill_attempts
  FOR SELECT
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rehearsal_sessions
      WHERE rehearsal_sessions.id = drill_attempts.session_id
        AND rehearsal_sessions.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert own drill attempts"
  ON public.drill_attempts;
CREATE POLICY "Users can insert own drill attempts"
  ON public.drill_attempts
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.rehearsal_sessions
      WHERE rehearsal_sessions.id = drill_attempts.session_id
        AND rehearsal_sessions.user_id = auth.uid()
    )
  );

-- ai_rate_limits intentionally gets no policies: service role only.

-- ---------------------------------------------------------------------------
-- Table privileges (RLS still applies on top of these)
-- ---------------------------------------------------------------------------

GRANT SELECT, INSERT, UPDATE ON public.rehearsal_reports TO authenticated;
GRANT SELECT, INSERT ON public.drill_attempts TO authenticated;

REVOKE ALL ON public.ai_rate_limits FROM anon;
REVOKE ALL ON public.ai_rate_limits FROM authenticated;
GRANT ALL ON public.ai_rate_limits TO service_role;
