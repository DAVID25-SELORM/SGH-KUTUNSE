import { describe, expect, it } from "vitest";
import { calculateSmsAudience, clearsName, contactEditSchema, contactSchema, consentStatusAfterEdit, contactMatchesDirectoryFilters, isContactRecord, mergeContactRecords } from "@/lib/contacts";
import { campaignAudienceSchema } from "@/lib/feedback-campaigns";
import { awaitingFollowUp, awaitingReview } from "@/lib/feedback-display";

describe("contact phone search", () => {
  const contact = { phone: "+233240000001" };
  it.each(["0240000001", "+233240000001", "233240000001", "024 000 0001", "0001"])("finds the number typed as %s", (q) => {
    expect(contactMatchesDirectoryFilters(contact, { q })).toBe(true);
  });
  it("does not match a different number or a name", () => {
    expect(contactMatchesDirectoryFilters(contact, { q: "0240000002" })).toBe(false);
    expect(contactMatchesDirectoryFilters(contact, { q: "Ama" })).toBe(false);
  });
});

describe("SMS consent after an edit", () => {
  it("does not record a refusal for someone who never consented", () => {
    expect(consentStatusAfterEdit(false, { smsOptIn: false })).toBe("unknown");
  });
  it("records a refusal when consent is withdrawn, and keeps it", () => {
    expect(consentStatusAfterEdit(false, { smsOptIn: true })).toBe("opted_out");
    expect(consentStatusAfterEdit(false, { smsConsentStatus: "opted_out" })).toBe("opted_out");
    expect(consentStatusAfterEdit(true, { smsConsentStatus: "opted_out" })).toBe("opted_in");
  });
});

describe("merging contacts", () => {
  const open = { source: "other", smsOptIn: true, smsConsentStatus: "opted_in", doNotContact: false };
  it("keeps Do not contact from either record", () => {
    expect(mergeContactRecords({ source: "other", doNotContact: true }, open).doNotContact).toBe(true);
    expect(mergeContactRecords(open, { source: "other", doNotContact: true }).doNotContact).toBe(true);
  });
  it("keeps an opt-out from either record", () => {
    expect(mergeContactRecords({ source: "other", smsConsentStatus: "opted_out" }, open)).toMatchObject({ smsOptIn: false, smsConsentStatus: "opted_out", smsConsentScope: [] });
  });
});

describe("custom lists and campaign groups", () => {
  it("ignores a record with no phone number", () => {
    expect(isContactRecord({ lastContactedAt: "2026-12-01" })).toBe(false);
    expect(isContactRecord({ phone: "+233240000001" })).toBe(true);
  });
  it.each(["corporate", "insurance", "telemedicine", "general_contact", "other"])("can target %s contacts", (source) => {
    expect(campaignAudienceSchema.safeParse({ source }).success).toBe(true);
  });
});

describe("open feedback counts", () => {
  const flagged = { needsReview: true, contactRequested: true };
  it("counts new responses", () => {
    expect(awaitingReview({ ...flagged, status: "new" })).toBe(true);
    expect(awaitingFollowUp({ ...flagged, status: "new" })).toBe(true);
  });
  it("drops the follow-up once contacted and both once resolved", () => {
    expect(awaitingFollowUp({ ...flagged, status: "contacted" })).toBe(false);
    expect(awaitingReview({ ...flagged, status: "completed" })).toBe(false);
  });
});

describe("contacts without a name", () => {
  const body = { fullName: "", phone: "+233240000001", source: "other", doNotContact: true };
  it("can be updated, but new ones still need a name", () => {
    expect(contactEditSchema.safeParse(body).success).toBe(true);
    expect(contactSchema.safeParse(body).success).toBe(false);
    expect(clearsName("", { fullName: "" })).toBe(false);
  });
  it("does not let an existing name be wiped", () => {
    expect(clearsName("", { fullName: "Ama" })).toBe(true);
    expect(clearsName("", { name: "Ama" })).toBe(true);
  });
});

describe("recently messaged contacts", () => {
  const base = { status: "active", phone: "+233240000001", smsOptIn: true, gender: "female" };
  const contacts = [
    { ...base, id: "a", lastContactedAt: "2026-12-20" },
    { ...base, id: "b", phone: "+233240000002", lastContactedAt: "2026-12-20", gender: "male" },
    { ...base, id: "c", phone: "+233240000003" },
  ];
  const now = new Date("2026-12-24");
  it("counts those left out only because of the date", () => {
    expect(calculateSmsAudience(contacts, { gender: "female", excludeContactedSince: "2026-11-24" }, new Set(), now)).toMatchObject({ filterMatches: 1, recentlyContacted: 1 });
  });
  it("counts none when nothing is excluded by date", () => {
    expect(calculateSmsAudience(contacts, {}, new Set(), now).recentlyContacted).toBe(0);
  });
});
