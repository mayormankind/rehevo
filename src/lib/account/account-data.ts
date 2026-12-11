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
  /**
   * Saved reports / drill attempts, when the caller fetched them.
   * Optional and only present in the output when provided, so an
   * export that did not look for them never claims there are none.
   */
  reports?: unknown[];
  drillAttempts?: unknown[];
}

/** Pure shape builder so the export format can be unit tested. */
export function buildAccountExport(input: AccountExportInput) {
  const hasReports = input.reports !== undefined;
  const hasDrillAttempts = input.drillAttempts !== undefined;
  return {
    product: "Rehevo",
    exportVersion: 1,
    exportedAt: input.exportedAt,
    user: input.user,
    profile: input.profile ?? null,
    rehearsalSessions: input.sessions,
    rehearsalTurns: input.turns,
    ...(hasReports ? { rehearsalReports: input.reports } : {}),
    ...(hasDrillAttempts ? { drillAttempts: input.drillAttempts } : {}),
    note:
      hasReports && hasDrillAttempts
        ? "This export contains your profile, sessions, transcripts, saved reports, and drill attempts."
        : hasReports
          ? "This export contains your profile, sessions, transcripts, and saved reports."
          : hasDrillAttempts
            ? "This export contains your profile, sessions, transcripts, and drill attempts."
            : "Scores in reflections are generated when you open them and are not stored as a separate report table, so this export contains your profile, sessions, and transcripts.",
  };
}
