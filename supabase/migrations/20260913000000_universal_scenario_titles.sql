-- Align seeded scenario titles with universal, role-agnostic naming

UPDATE public.scenarios SET
  title = 'Final Interview',
  description = 'Practice answering unexpected questions about your decisions, past failures, and how you handle feedback under pressure.'
WHERE id = 'interview';

UPDATE public.scenarios SET title = 'Executive Deck' WHERE id = 'presentation';
UPDATE public.scenarios SET title = 'Investor Pitch' WHERE id = 'pitch';
UPDATE public.scenarios SET title = 'Performance Review' WHERE id = 'defense';
UPDATE public.scenarios SET title = 'Giving Difficult Feedback' WHERE id = 'difficult';
