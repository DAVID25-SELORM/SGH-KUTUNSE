import { DashboardView } from "@/components/admin/DashboardView";
import { requireAdmin } from "@/lib/server/auth";
import { adminDb } from "@/lib/server/firebase-admin";
import { submissionKinds, type SubmissionKind } from "@/lib/types/submissions";
import { calculateDashboardStats, dateFromRecord } from "@/lib/dashboard-stats";
import { hasPermission } from "@/lib/types/admin";
import {
  getWebsiteAnalytics,
  resolveAnalyticsRange,
} from "@/lib/server/website-analytics";

export default async function Dashboard() {
  const session = await requireAdmin();
  const now = new Date();
  const followUpHours = Math.max(1, Number(process.env.FOLLOW_UP_HOURS ?? 48));
  const analytics = hasPermission(session.roles, "analytics_view")
    ? await getWebsiteAnalytics(resolveAnalyticsRange("today"))
    : null;
  const [cards, scheduled, activity] = await Promise.all([
    Promise.all(
      Object.entries(submissionKinds).map(async ([kind, c]) => {
        const snapshot = await adminDb
          .collection(c.collection)
          .select("status", "createdAt")
          .get();
        return {
          kind: kind as SubmissionKind,
          label: c.label,
          canOpen: hasPermission(session.roles, c.permission),
          ...calculateDashboardStats(
            snapshot.docs.map((doc) => doc.data()),
            now,
            followUpHours,
          ),
        };
      }),
    ),
    adminDb
      .collection("feedback_campaigns")
      .where("status", "==", "scheduled")
      .select("scheduledAt")
      .get(),
    adminDb
      .collection("admin_notifications")
      .orderBy("createdAt", "desc")
      .limit(12)
      .get(),
  ]);
  const nextScheduled = scheduled.docs
    .map((doc) => dateFromRecord(doc.data().scheduledAt))
    .filter((value): value is Date => Boolean(value))
    .sort((a, b) => a.getTime() - b.getTime())[0];
  const recent = activity.docs
    .filter((doc) => {
      const type = String(doc.get("type"));
      return (
        type in submissionKinds &&
        hasPermission(
          session.roles,
          submissionKinds[type as keyof typeof submissionKinds].permission,
        )
      );
    })
    .slice(0, 5);
  // Africa/Accra is GMT all year, so the UTC hour is the local hour.
  const hour = now.getUTCHours();
  const accra = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "Africa/Accra" }).format(date);
  return (
    <DashboardView
      greeting={hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}
      dateLabel={accra(now, { weekday: "long", day: "numeric", month: "long" })}
      cards={cards}
      followUpHours={followUpHours}
      scheduledCount={scheduled.size}
      nextScheduled={
        nextScheduled ? accra(nextScheduled, { dateStyle: "medium", timeStyle: "short" }) : null
      }
      analytics={
        !analytics
          ? null
          : analytics.available
            ? {
                available: true,
                visitors: analytics.summary.visitors,
                pageViews: analytics.summary.pageViews,
                activeRecently: analytics.summary.activeRecently,
              }
            : { available: false }
      }
      recent={recent.map((doc) => ({
        id: doc.id,
        href: String(doc.get("targetUrl")),
        title: String(doc.get("title")),
        reference: String(doc.get("reference")),
        when:
          doc.get("createdAt")?.toDate?.()?.toLocaleString?.("en-GB", { timeZone: "Africa/Accra" }) ??
          "Just now",
      }))}
    />
  );
}
