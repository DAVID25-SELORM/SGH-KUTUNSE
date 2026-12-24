import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A small in-memory stand-in for Firestore, enough to run the real send route.
const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const sent = vi.hoisted(() => [] as string[]);
const state = vi.hoisted(() => ({ scheduled: false, outcome: "accepted" as "accepted" | "rejected" }));

vi.mock("server-only", () => ({}));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "now", increment: (by: number) => ({ increment: by }) },
}));
vi.mock("@/lib/server/firebase-admin", () => {
  const apply = (path: string, data: Record<string, unknown>, merge: boolean) => {
    const next: Record<string, unknown> = merge ? { ...store.get(path) } : {};
    for (const [key, value] of Object.entries(data)) {
      const by = (value as { increment?: number } | null)?.increment;
      next[key] = typeof by === "number" ? Number(next[key] ?? 0) + by : value;
    }
    store.set(path, next);
  };
  const snapshot = (path: string) => ({ id: path.split("/").pop()!, ref: doc(path), exists: store.has(path), data: () => store.get(path) && { ...store.get(path) } });
  const doc = (path: string): Record<string, unknown> => ({
    path,
    get: async () => snapshot(path),
    set: async (data: Record<string, unknown>, options?: { merge?: boolean }) => apply(path, data, Boolean(options?.merge)),
    update: async (data: Record<string, unknown>) => apply(path, data, true),
    collection: (name: string) => collection(`${path}/${name}`),
  });
  const query = (path: string, status?: string) => ({
    where: (_field: string, _op: string, value: string) => query(path, value),
    limit: () => query(path, status),
    get: async () => {
      const docs = [...store.keys()].filter((key) => key.startsWith(`${path}/`) && (!status || store.get(key)!.status === status)).map(snapshot);
      return { docs, size: docs.length };
    },
  });
  const collection = (path: string) => ({ ...query(path), doc: (id: string) => doc(`${path}/${id}`), add: async () => undefined });
  const writer = () => ({
    get: async (ref: { path: string }) => snapshot(ref.path),
    set: (ref: { path: string }, data: Record<string, unknown>, options?: { merge?: boolean }) => apply(ref.path, data, Boolean(options?.merge)),
    create: (ref: { path: string }, data: Record<string, unknown>) => apply(ref.path, data, false),
    update: (ref: { path: string }, data: Record<string, unknown>) => apply(ref.path, data, true),
    commit: async () => undefined,
  });
  return {
    adminDb: {
      collection,
      batch: writer,
      runTransaction: async (work: (transaction: ReturnType<typeof writer>) => unknown) => work(writer()),
      getAll: async (...refs: Array<{ path: string }>) => refs.map((ref) => snapshot(ref.path)),
    },
  };
});
vi.mock("@/lib/server/auth", () => ({ verifyAdminRequest: async () => ({ uid: "admin" }) }));
vi.mock("@/lib/server/origin", () => ({ isTrustedOrigin: () => true }));
vi.mock("@/lib/server/audit", () => ({ writeAudit: async () => undefined }));
vi.mock("@/lib/server/sms-settings", () => ({ getSmsPolicy: async () => ({ sendingRestrictionEnabled: false, sendingStartTime: "08:00", sendingEndTime: "19:00", timezone: "Africa/Accra" }) }));
vi.mock("@/lib/server/sms-scheduler", () => ({ verifyScheduledTaskRequest: async () => (state.scheduled ? { uid: "service", task: "task-1" } : null) }));
vi.mock("@/lib/server/campaign-audience", () => ({ loadCampaignAudience: async () => ({ eligibleContacts: [] }) }));
vi.mock("@/lib/server/sms", () => {
  const result = () => (state.outcome === "accepted" ? { providerId: "p", status: "accepted" } : { providerId: "", status: "failed", failureClass: "rejected" });
  return {
    getSmsProvider: () => ({
      mode: "live",
      sendMessage: async (to: string) => { sent.push(to); return result(); },
      sendBatch: async (messages: Array<{ to: string }>) => messages.map((message) => { sent.push(message.to); return result(); }),
    }),
  };
});

import { POST } from "@/app/api/admin/feedback/campaigns/[id]/send/route";

const message = "Satellite General Hospital service update.";
const hash = createHash("sha256").update(message).digest("hex");
const campaign = () => store.get("feedback_campaigns/c1")!;
const balance = () => store.get("sms_balance/current")?.remaining;

async function call(body: Record<string, unknown>) {
  const response = await POST(new Request("http://localhost/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "c1" }) });
  return { status: response.status, body: await response.json() };
}

function setUp(remaining: number | null, fields: Record<string, unknown> = {}) {
  store.set("feedback_campaigns/c1", { source: "custom_list", purpose: "general_service_information", message, messageHash: hash, testedMessageHash: hash, testVerified: true, status: "test_verified", ...fields });
  for (const [index, phone] of ["+233241000001", "+233241000002", "+233241000003"].entries()) store.set(`feedback_campaigns/c1/recipients/r${index}`, { phone, status: "queued" });
  if (remaining !== null) store.set("sms_balance/current", { remaining, generation: 1 });
}

beforeEach(() => {
  store.clear();
  sent.length = 0;
  state.scheduled = false;
  state.outcome = "accepted";
});

describe("SMS balance", () => {
  it("does not limit sending before a figure is entered", async () => {
    setUp(null);
    expect((await call({ action: "batch", confirmation: "SEND 3" })).status).toBe(200);
    expect(sent).toHaveLength(3);
    expect(store.has("sms_balance/current")).toBe(false);
  });

  it("takes one SMS per recipient from the balance", async () => {
    setUp(10);
    await call({ action: "batch", confirmation: "SEND 3" });
    expect(balance()).toBe(7);
    expect(campaign().smsHeldUnits).toBe(0);
  });

  it("sends nothing when the batch is bigger than the balance", async () => {
    setUp(2);
    const result = await call({ action: "batch", confirmation: "SEND 3" });
    expect(result.status).toBe(409);
    expect(result.body.message).toContain("needs 3 and 2 remain");
    expect(sent).toHaveLength(0);
    expect(balance()).toBe(2);
    expect(campaign().status).toBe("test_verified");
  });

  it("blocks a test SMS at zero", async () => {
    setUp(0, { status: "ready", testVerified: false });
    const result = await call({ action: "test", testPhone: "0241000009", confirmation: "SEND TEST" });
    expect(result.status).toBe(409);
    expect(sent).toHaveLength(0);
  });

  it("marks a scheduled send as blocked, and lets it be sent after a top-up", async () => {
    state.scheduled = true;
    setUp(0, { status: "scheduled", scheduleGeneration: 1, scheduledTaskName: "task-1", scheduledAt: { toDate: () => new Date(Date.now() - 1000) } });
    const result = await call({ action: "scheduled", confirmation: "", scheduleGeneration: 1 });
    expect(result.body.reason).toBe("insufficient_sms_balance");
    expect(campaign().status).toBe("scheduled_send_blocked");
    expect(sent).toHaveLength(0);

    state.scheduled = false;
    store.set("sms_balance/current", { remaining: 5, generation: 2 });
    expect((await call({ action: "batch", confirmation: "SEND 3" })).status).toBe(200);
    expect(balance()).toBe(2);
  });

  it("credits back messages the provider rejects", async () => {
    state.outcome = "rejected";
    setUp(10);
    await call({ action: "batch", confirmation: "SEND 3" });
    expect(balance()).toBe(10);
  });

  it("does not charge twice when an interrupted send is resumed", async () => {
    // Three SMS were set aside before the crash and none were attempted.
    setUp(0, { status: "sending", processingLeaseUntil: { toDate: () => new Date(Date.now() - 1000) }, smsHeldUnits: 3, smsHeldGeneration: 1 });
    expect((await call({ action: "batch", confirmation: "SEND 3" })).status).toBe(200);
    expect(sent).toHaveLength(3);
    expect(balance()).toBe(0);
  });
});
