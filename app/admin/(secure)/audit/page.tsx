import { auditActionLabel, auditTimeLabel } from "@/lib/audit-labels";
import { requireAdmin } from "@/lib/server/auth";
import { adminAuth, adminDb } from "@/lib/server/firebase-admin";
import { serialize } from "@/lib/server/admin-data";
import { normalizeAdminRoles } from "@/lib/types/admin";
export default async function Page() {
  const actor = await requireAdmin("audit");
  const [s, users] = await Promise.all([
    adminDb
      .collection("audit_logs")
      .orderBy("timestamp", "desc")
      .limit(100)
      .get(),
    adminAuth.listUsers(1000),
  ]);
  const hiddenSuperAdminUids = new Set(
    users.users
      .filter(
        (user) =>
          user.uid !== actor.uid &&
          normalizeAdminRoles(
            user.customClaims?.roles,
            user.customClaims?.role,
          ).includes("super_admin"),
      )
      .map((user) => user.uid),
  );
  const userNames = new Map(
    users.users.map((user) => [user.uid, user.displayName || user.email || user.uid]),
  );
  const visibleEntries = s.docs.filter((doc) => {
    const entry = doc.data();
    return !(
      entry.entityType === "admin_user" &&
      hiddenSuperAdminUids.has(String(entry.entityId))
    );
  });
  return (
    <section>
      <h1 className="text-3xl font-semibold text-purple-deep">Audit log</h1>
      <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
        {visibleEntries.map((d) => {
          const x = serialize(d.data());
          const actorLabel = hiddenSuperAdminUids.has(String(x.actorUid))
            ? "Protected administrator"
            : (userNames.get(String(x.actorUid)) ?? String(x.actorUid));
          const target =
            x.entityType === "admin_user"
              ? (userNames.get(String(x.entityId)) ?? String(x.entityId))
              : String(x.entityId);
          return (
            <div
              key={d.id}
              className="border-b border-border-default py-3 text-sm"
            >
              <strong>{auditActionLabel(String(x.action))}</strong>
              <p className="break-words">By {actorLabel}</p>
              <p className="text-text-muted">
                {auditTimeLabel(String(x.timestamp ?? "Pending"))}
              </p>
              <p className="break-all text-xs text-text-muted">
                Record: {target}
              </p>
            </div>
          );
        })}
        {visibleEntries.length === 0 && <p>No audit entries yet.</p>}
      </div>
    </section>
  );
}
