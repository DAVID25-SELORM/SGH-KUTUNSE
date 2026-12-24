import Link from "next/link";
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Globe,
  HeartHandshake,
  MessageSquare,
  Send,
  ShieldCheck,
  Stethoscope,
  Star,
} from "lucide-react";
import type { SubmissionKind } from "@/lib/types/submissions";

export type DashboardCard = {
  kind: SubmissionKind;
  label: string;
  canOpen: boolean;
  count: number;
  today: number;
  week: number;
  overdue: number;
};

export type DashboardViewProps = {
  greeting: string;
  dateLabel: string;
  cards: DashboardCard[];
  followUpHours: number;
  scheduledCount: number;
  nextScheduled: string | null;
  analytics:
    | { available: true; visitors: number; pageViews: number; activeRecently: number }
    | { available: false }
    | null;
  recent: Array<{ id: string; href: string; title: string; reference: string; when: string }>;
};

const icons: Record<SubmissionKind, typeof Bell> = {
  appointments: CalendarDays,
  contact: MessageSquare,
  corporate: HeartHandshake,
  insurance: ShieldCheck,
  telemedicine: Stethoscope,
  feedback: Star,
};

const panel =
  "rounded-3xl border border-border-default bg-white/85 shadow-[0_10px_30px_-18px_rgba(102,28,105,0.35)] backdrop-blur";
const lift =
  "transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-18px_rgba(102,28,105,0.45)] motion-reduce:transition-none motion-reduce:hover:translate-y-0";

export function DashboardView({
  greeting,
  dateLabel,
  cards,
  followUpHours,
  scheduledCount,
  nextScheduled,
  analytics,
  recent,
}: DashboardViewProps) {
  const totalNew = cards.reduce((sum, card) => sum + card.count, 0);
  const totalOverdue = cards.reduce((sum, card) => sum + card.overdue, 0);
  const totalToday = cards.reduce((sum, card) => sum + card.today, 0);
  const busiestWeek = Math.max(1, ...cards.map((card) => card.week));
  // Send staff to the most urgent list they are allowed to open.
  const urgent = cards
    .filter((card) => card.canOpen && (card.overdue > 0 || card.count > 0))
    .sort((a, b) => b.overdue - a.overdue || b.count - a.count)[0];

  return (
    <section className="mx-auto max-w-7xl">
      <div className="admin-rise flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-pink-dark">{dateLabel}</p>
          <h1 className="text-3xl font-semibold tracking-tight text-text-dark">{greeting}</h1>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <div className="admin-rise relative overflow-hidden rounded-3xl bg-gradient-to-br from-purple-deep to-purple-dark p-6 text-white sm:p-8 lg:col-span-2">
          <div aria-hidden="true" className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-pink-accent/35 blur-3xl" />
          <div className="relative">
            <p className="text-sm font-semibold text-white/80">Waiting for you</p>
            <h2 className="mt-2 text-3xl font-semibold leading-tight sm:text-4xl">
              {totalNew === 0 ? "No new requests" : `${totalNew} new ${totalNew === 1 ? "request" : "requests"}`}
            </h2>
            <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
              <div>
                <dt className="text-xs text-white/75">Need follow-up</dt>
                <dd className="text-2xl font-semibold">{totalOverdue}</dd>
              </div>
              <div>
                <dt className="text-xs text-white/75">Received today</dt>
                <dd className="text-2xl font-semibold">{totalToday}</dd>
              </div>
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              {urgent ? (
                <Link href={`/admin/${urgent.kind}`} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-purple-deep">
                  Open {urgent.label.toLowerCase()} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : null}
              <Link href="/admin/notifications" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/40 px-5 text-sm font-semibold hover:bg-white/10">
                All notifications
              </Link>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <Link href="/admin/feedback/campaigns" className={`admin-rise ${panel} ${lift} p-5`}>
            <p className="flex items-center gap-2 text-sm font-semibold text-text-muted">
              <Send className="h-4 w-4 text-pink-dark" aria-hidden="true" /> Scheduled feedback SMS
            </p>
            <p className="mt-2 text-3xl font-semibold text-purple-deep">{scheduledCount}</p>
            <p className="mt-1 text-sm">{nextScheduled ? `Next: ${nextScheduled}` : "No campaign scheduled"}</p>
          </Link>
          {analytics ? (
            <Link href="/admin/analytics?range=today" className={`admin-rise ${panel} ${lift} p-5`}>
              <p className="flex items-center gap-2 text-sm font-semibold text-text-muted">
                <Globe className="h-4 w-4 text-pink-dark" aria-hidden="true" /> Website today
              </p>
              {analytics.available ? (
                <>
                  <p className="mt-2 text-3xl font-semibold text-purple-deep">
                    {analytics.visitors}
                    <span className="ml-2 text-sm font-medium text-text-muted">visitors</span>
                  </p>
                  <p className="mt-1 text-sm">
                    {analytics.pageViews} page views · {analytics.activeRecently} active recently
                  </p>
                </>
              ) : (
                <p className="mt-3 text-sm text-text-muted">Analytics reporting is not yet connected.</p>
              )}
            </Link>
          ) : null}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        {cards.map((card) => {
          const Icon = icons[card.kind];
          return (
            <Link key={card.kind} href={`/admin/${card.kind}`} className={`admin-rise ${panel} ${lift} flex flex-col p-4 sm:p-5`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-purple-deep/10 text-purple-deep">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                {card.overdue > 0 ? (
                  <span className="whitespace-nowrap rounded-full bg-pink-accent/10 px-2 py-1 text-xs font-semibold text-pink-dark">
                    {card.overdue} to follow up
                  </span>
                ) : null}
              </div>
              <p className="mt-3 text-sm font-semibold text-text-muted">{card.label}</p>
              <p className="mt-1 text-3xl font-semibold text-purple-deep sm:text-4xl">
                {card.count}
                <span className="ml-2 text-xs font-medium text-text-muted">new</span>
              </p>
              <p className="mt-auto pt-3 text-xs text-text-muted">
                {card.today} today · {card.week} in 7 days
              </p>
            </Link>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-text-muted">
        Follow-up means new or in-review for more than {followUpHours} hours. Hospital approval of this threshold is required.
      </p>

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <section className={`${panel} p-5 lg:col-span-2`}>
          <h2 className="text-lg font-semibold text-text-dark">Last 7 days</h2>
          <ul className="mt-4 space-y-4">
            {cards.map((card) => (
              <li key={card.kind}>
                <div className="flex justify-between gap-3 text-sm">
                  <span>{card.label}</span>
                  <strong className="text-purple-deep">{card.week}</strong>
                </div>
                <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-purple-deep/10">
                  <div
                    className="admin-grow h-full rounded-full bg-gradient-to-r from-purple-deep to-pink-accent"
                    style={{ width: `${(card.week / busiestWeek) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className={`${panel} p-5 lg:col-span-3`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-text-dark">Recent notifications</h2>
            <Link href="/admin/notifications" className="text-sm font-semibold text-purple-deep">
              View all
            </Link>
          </div>
          <div className="mt-2 divide-y divide-border-default">
            {recent.map((item) => (
              <Link key={item.id} href={item.href} className="flex items-center gap-3 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-bg-soft text-purple-deep">
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <strong className="block truncate text-sm text-text-dark">{item.title}</strong>
                  <small className="text-text-muted">{item.reference}</small>
                </span>
                <small className="max-w-24 text-right text-text-muted sm:max-w-none">{item.when}</small>
              </Link>
            ))}
            {!recent.length && <p className="py-4 text-sm text-text-muted">No recent notifications.</p>}
          </div>
        </section>
      </div>
    </section>
  );
}
