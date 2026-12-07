-- Track welcome-email delivery so it only ever sends once
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS welcomed_at TIMESTAMPTZ;
