export interface Profile {
  id: string;
  full_name: string | null;
  primary_category: string | null;
  /** Set when the welcome email has been sent (older migration). */
  welcomed_at?: string | null;
  /** Set when the user dismisses the onboarding tour; null = not yet. */
  onboarding_tour_dismissed_at?: string | null;
  /** Preferred rehearsal difficulty, 1..5. Defaults to 3. */
  default_difficulty?: number;
  created_at: string;
  updated_at: string;
}
