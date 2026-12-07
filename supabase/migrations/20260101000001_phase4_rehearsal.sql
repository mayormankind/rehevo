-- Phase 4: Rehearsal persistence

-- Scenarios (seed data)
CREATE TABLE IF NOT EXISTS public.scenarios (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  question TEXT NOT NULL,
  difficulty_min INTEGER DEFAULT 1,
  difficulty_max INTEGER DEFAULT 5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.scenarios (id, label, title, description, question) VALUES
  ('interview', 'Interview', 'Product Designer — Final Interview', 'Practice answering unexpected questions about your design decisions, past failures, and how you handle feedback under pressure.', 'Walk me through a decision you made that didn''t work out.'),
  ('presentation', 'Presentation', 'Q3 All-Hands — Executive Deck', 'Rehearse explaining metrics, defending choices, and handling executive-level pushback in a high-stakes presentation setting.', 'What''s the one metric that tells you if this quarter worked?'),
  ('pitch', 'Pitch', 'Series A — Investor Pitch', 'Practice articulating your vision, defending your market position, and answering tough questions about traction and timing.', 'Why is now the right time for this, and why are you the team?'),
  ('defense', 'Defense', 'PhD Thesis Defense', 'Practice responding to critical questions about your methodology, findings, and the limitations of your research.', 'How would your findings change if your core assumption is wrong?'),
  ('difficult', 'Difficult Conversation', 'Performance Review — Direct Report', 'Practice giving constructive feedback, addressing underperformance, and handling emotional reactions with composure.', 'How do you think things are going, from your perspective?')
ON CONFLICT (id) DO NOTHING;

-- Rehearsal sessions
CREATE TABLE IF NOT EXISTS public.rehearsal_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  scenario_id TEXT REFERENCES public.scenarios(id) NOT NULL,
  context TEXT,
  goal TEXT,
  difficulty INTEGER DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'ready',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rehearsal turns
CREATE TABLE IF NOT EXISTS public.rehearsal_turns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES public.rehearsal_sessions(id) ON DELETE CASCADE NOT NULL,
  turn_number INTEGER NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Row Level Security
ALTER TABLE public.scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rehearsal_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rehearsal_turns ENABLE ROW LEVEL SECURITY;

-- Scenarios are public (read-only)
CREATE POLICY "Scenarios are readable by everyone"
  ON public.scenarios
  FOR SELECT
  USING (true);

-- Users can view their own sessions
CREATE POLICY "Users can view own sessions"
  ON public.rehearsal_sessions
  FOR SELECT
  USING (auth.uid() = user_id);

-- Users can insert their own sessions
CREATE POLICY "Users can insert own sessions"
  ON public.rehearsal_sessions
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Users can update their own sessions
CREATE POLICY "Users can update own sessions"
  ON public.rehearsal_sessions
  FOR UPDATE
  USING (auth.uid() = user_id);

-- Users can view turns for their own sessions
CREATE POLICY "Users can view own turns"
  ON public.rehearsal_turns
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.rehearsal_sessions
      WHERE rehearsal_sessions.id = rehearsal_turns.session_id
      AND rehearsal_sessions.user_id = auth.uid()
    )
  );

-- Users can insert turns for their own sessions
CREATE POLICY "Users can insert own turns"
  ON public.rehearsal_turns
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.rehearsal_sessions
      WHERE rehearsal_sessions.id = rehearsal_turns.session_id
      AND rehearsal_sessions.user_id = auth.uid()
    )
  );
