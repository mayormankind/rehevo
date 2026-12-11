import { describe, expect, test } from "bun:test";
import { buildAccountExport, isDeleteConfirmed } from "./account-data";

describe("account data helpers", () => {
  test("delete needs the exact typed confirmation", () => {
    expect(isDeleteConfirmed("DELETE MY ACCOUNT")).toBe(true);
    expect(isDeleteConfirmed("delete my account")).toBe(false);
    expect(isDeleteConfirmed("")).toBe(false);
    expect(isDeleteConfirmed(undefined)).toBe(false);
  });
  test("export shape is stable and honest about reports", () => {
    const out = buildAccountExport({
      exportedAt: "2026-12-11T00:00:00.000Z",
      user: { id: "u1", email: "a@example.com" },
      profile: { full_name: "A" },
      sessions: [{ id: "s1" }],
      turns: [{ id: "t1" }],
    });
    expect(out.product).toBe("Rehevo");
    expect(out.rehearsalSessions).toHaveLength(1);
    expect(out.note).toContain("not stored as a separate report table");
  });
});
