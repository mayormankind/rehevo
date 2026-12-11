import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDeleteConfirmed } from "@/lib/account/account-data";

/**
 * Delete only the signed-in user's account.
 * Requires the exact typed confirmation. The service-role client is used
 * server-side only, after auth, because row level security has no delete
 * policies for profiles, sessions, or turns. Every delete is scoped to
 * the authenticated user id. Nothing is deleted for any other user.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { confirmation?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!isDeleteConfirmed(body.confirmation)) {
    return Response.json(
      { error: 'Type DELETE MY ACCOUNT exactly to confirm.' },
      { status: 400 }
    );
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    // Do not pretend deletion happened. The owner must configure the
    // service role key, or delete the auth user in Supabase manually.
    console.warn("[rehevo] account deletion unavailable category=missing_service_role");
    return Response.json(
      {
        error:
          "Account deletion is not available right now because a server setting is missing. Your account has not been deleted. Please contact support through the Help page.",
      },
      { status: 503 }
    );
  }

  const { data: sessions, error: sessionsError } = await admin
    .from("rehearsal_sessions")
    .select("id")
    .eq("user_id", user.id);
  if (sessionsError) {
    return Response.json(
      { error: "Your account could not be deleted right now. Nothing was deleted. Please try again." },
      { status: 500 }
    );
  }

  const sessionIds = (sessions ?? []).map((s) => s.id);
  if (sessionIds.length) {
    const { error } = await admin
      .from("rehearsal_turns")
      .delete()
      .in("session_id", sessionIds);
    if (error) {
      return Response.json(
        { error: "Your transcripts could not be deleted right now. Please try again." },
        { status: 500 }
      );
    }
  }

  const { error: deleteSessionsError } = await admin
    .from("rehearsal_sessions")
    .delete()
    .eq("user_id", user.id);
  if (deleteSessionsError) {
    return Response.json(
      { error: "Your sessions could not be deleted right now. Please try again." },
      { status: 500 }
    );
  }

  const { error: deleteProfileError } = await admin
    .from("profiles")
    .delete()
    .eq("id", user.id);
  if (deleteProfileError) {
    return Response.json(
      { error: "Your profile could not be deleted right now. Please try again." },
      { status: 500 }
    );
  }

  const { error: deleteUserError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteUserError) {
    console.warn("[rehevo] account deletion incomplete category=auth_delete_failed");
    return Response.json(
      {
        error:
          "Your rehearsal data and profile were deleted, but the sign-in account could not be removed automatically. Please contact support through the Help page to finish removal.",
      },
      { status: 500 }
    );
  }

  await supabase.auth.signOut().catch(() => undefined);
  return Response.json({ deleted: true });
}
