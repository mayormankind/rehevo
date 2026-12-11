export const DELETE_CONFIRMATION = "DELETE MY ACCOUNT";

export function isDeleteConfirmed(value: unknown): boolean {
  return value === DELETE_CONFIRMATION;
}

export interface AccountExportInput {
  exportedAt: string;
  user: { id: string; email: string | null };
  profile: unknown;
  sessions: unknown[];
  turns: unknown[];
}

/** Pure shape builder so the export format can be unit tested. */
export function buildAccountExport(input: AccountExportInput) {
  return {
    product: "Rehevo",
    exportVersion: 1,
    exportedAt: input.exportedAt,
    user: input.user,
    profile: input.profile ?? null,
    rehearsalSessions: input.sessions,
    rehearsalTurns: input.turns,
    note: "Scores in reflections are generated when you open them and are not stored as a separate report table, so this export contains your profile, sessions, and transcripts.",
  };
}
