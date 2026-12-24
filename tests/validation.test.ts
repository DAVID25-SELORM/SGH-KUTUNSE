import { describe, expect, it } from "vitest";
import { feedbackSchema } from "@/lib/validation";
import {
  deduplicateRecipients,
  MockSmsProvider,
  normalizeGhanaPhone,
} from "@/lib/sms";
import {
  appointmentSchema,
  contactSchema,
  insuranceVerificationSchema,
  telemedicineRequestSchema,
} from "../lib/validation";
import { createReference } from "../lib/reference";
import {
  canViewAdminIdentity,
  hasPermission,
  canMutate,
  normalizeAdminRoles,
  primaryAdminRole,
} from "../lib/types/admin";
import { canTransition } from "../lib/types/submissions";

describe("public validation", () => {
  it("rejects unknown fields", () =>
    expect(
      contactSchema.safeParse({
        fullName: "Jane Doe",
        phone: "024 000 0000",
        message: "A valid message here",
        unexpected: "x",
      }).success,
    ).toBe(false));
  it("limits sensitive member IDs", () =>
    expect(
      insuranceVerificationSchema.safeParse({
        fullName: "Jane Doe",
        phone: "024 000 0000",
        insurer: "Test",
        memberId: "x".repeat(81),
        serviceNeeded: "Consultation",
      }).success,
    ).toBe(false));
  it("requires telemedicine consent", () =>
    expect(
      telemedicineRequestSchema.safeParse({
        fullName: "Jane Doe",
        phone: "024 000 0000",
        request: "Please contact me",
        consent: false,
      }).success,
    ).toBe(false));
  it("validates appointment dates", () =>
    expect(appointmentSchema.safeParse({}).success).toBe(false));
});

describe("patient feedback", () => {
  const valid = {
    visitType: "health_screening",
    visitDate: "2026-08-01",
    ratings: {
      reception: 4,
      waitingTime: 3,
      professionalism: 5,
      cleanliness: 4,
      communication: 4,
      overallQuality: 4,
    },
    overallSatisfaction: "satisfied",
    recommendation: "definitely",
    receiptConcern: "no",
    contactRequested: false,
    source: "website",
    website: "",
  };
  it("accepts anonymous feedback", () =>
    expect(feedbackSchema.safeParse(valid).success).toBe(true));
  it("rejects a future visit date", () =>
    expect(
      feedbackSchema.safeParse({ ...valid, visitDate: "2999-01-01" }).success,
    ).toBe(false));
  it("rejects unknown fields", () =>
    expect(
      feedbackSchema.safeParse({ ...valid, patientId: "secret" }).success,
    ).toBe(false));
  it("requires dissatisfaction context", () =>
    expect(
      feedbackSchema.safeParse({
        ...valid,
        overallSatisfaction: "very_dissatisfied",
      }).success,
    ).toBe(false));
  it("requires receipt details for a concern", () =>
    expect(
      feedbackSchema.safeParse({ ...valid, receiptConcern: "yes" }).success,
    ).toBe(false));
  it("requires contact channel when follow-up is requested", () =>
    expect(
      feedbackSchema.safeParse({ ...valid, contactRequested: true }).success,
    ).toBe(false));
  it("accepts non-identifying campaign attribution", () =>
    expect(
      feedbackSchema.safeParse({
        ...valid,
        campaign: "screening_aug_2026",
        source: "sms",
      }).success,
    ).toBe(true));
});
describe("Ghana phone normalization", () => {
  it("normalizes local and international numbers", () => {
    expect(normalizeGhanaPhone("024 123 4567")).toBe("+233241234567");
    expect(normalizeGhanaPhone("233541234567")).toBe("+233541234567");
  });
  it("rejects invalid numbers", () =>
    expect(normalizeGhanaPhone("12345")).toBeNull());
});
describe("SMS safety", () => {
  it("removes invalid and duplicate recipients", () =>
    expect(
      deduplicateRecipients(["0241234567", "+233241234567", "invalid"]),
    ).toEqual(["+233241234567"]));
  it("uses a non-delivering mock provider", async () => {
    const provider = new MockSmsProvider();
    expect(
      (
        await provider.sendBatch([
          {
            to: "+233241234567",
            message: "Test",
            idempotencyKey: "campaign-recipient",
          },
        ])
      )[0],
    ).toEqual({ providerId: "mock-campaign-recipient", status: "mocked" });
  });
});

describe("security utilities", () => {
  it("generates non-document references", () =>
    expect(createReference("APT")).toMatch(/^SGH-APT-[A-F0-9]{12}$/));
  it("separates role permissions", () => {
    expect(hasPermission("reception", "appointments")).toBe(true);
    expect(hasPermission("reception", "insurance")).toBe(false);
    expect(hasPermission("content_editor", "content")).toBe(true);
  });
  it("hides super administrator identities from every other administrator", () => {
    expect(canViewAdminIdentity("admin-1", "owner-1", ["super_admin"])).toBe(
      false,
    );
    expect(canViewAdminIdentity("super-2", "owner-1", ["super_admin"])).toBe(
      false,
    );
    expect(canViewAdminIdentity("owner-1", "owner-1", ["super_admin"])).toBe(
      true,
    );
    expect(canViewAdminIdentity("admin-1", "admin-2", ["admin"])).toBe(true);
  });
  it("combines multiple roles while preserving legacy role claims", () => {
    expect(
      normalizeAdminRoles(["insurance", "reception", "invalid"], "corporate"),
    ).toEqual(["reception", "insurance", "corporate"]);
    expect(hasPermission(["insurance", "content_editor"], "insurance")).toBe(
      true,
    );
    expect(hasPermission(["insurance", "content_editor"], "content")).toBe(
      true,
    );
    expect(hasPermission(["insurance", "content_editor"], "appointments")).toBe(
      false,
    );
    expect(primaryAdminRole(["content_editor", "admin"])).toBe("admin");
  });
  it("enforces the complete role matrix", () => {
    expect(canMutate("viewer", "appointments")).toBe(false);
    expect(canMutate("reception", "appointments")).toBe(true);
    expect(canMutate(["viewer", "content_editor"], "appointments")).toBe(false);
    expect(canMutate(["viewer", "reception"], "appointments")).toBe(true);
    expect(hasPermission("reception", "contact")).toBe(true);
    expect(hasPermission("reception", "corporate")).toBe(false);
    expect(hasPermission("insurance", "insurance")).toBe(true);
    expect(hasPermission("insurance", "appointments")).toBe(false);
    expect(hasPermission("corporate", "corporate")).toBe(true);
    expect(hasPermission("corporate", "contact")).toBe(false);
    expect(hasPermission("content_editor", "content")).toBe(true);
    expect(hasPermission("content_editor", "appointments")).toBe(false);
    expect(hasPermission("admin", "audit")).toBe(true);
    expect(hasPermission("admin", "users")).toBe(true);
    expect(hasPermission("super_admin", "users")).toBe(true);
    expect(hasPermission("viewer", "feedback")).toBe(true);
    expect(hasPermission("viewer", "feedback_manage")).toBe(false);
    expect(hasPermission("admin", "feedback_receipts")).toBe(false);
    expect(hasPermission("super_admin", "feedback_receipts")).toBe(true);
    expect(hasPermission("admin", "feedback_sms")).toBe(false);
    expect(hasPermission("sms_manager", "feedback_sms")).toBe(true);
    expect(hasPermission("sms_manager", "feedback_campaigns")).toBe(true);
    expect(hasPermission("sms_manager", "contacts_manage")).toBe(true);
    expect(hasPermission("sms_manager", "sms_settings_view")).toBe(true);
    expect(hasPermission("sms_manager", "sms_settings_write")).toBe(false);
    expect(hasPermission("sms_manager", "users")).toBe(false);
    expect(hasPermission("sms_manager", "audit")).toBe(false);
    expect(hasPermission("user_manager", "users")).toBe(true);
    expect(hasPermission("user_manager", "feedback_sms")).toBe(false);
    expect(hasPermission("user_manager", "audit")).toBe(false);
    expect(hasPermission("super_admin", "feedback_sms")).toBe(true);
  });
  it("enforces safe submission transitions", () => {
    expect(canTransition("new", "in_review")).toBe(true);
    expect(canTransition("new", "completed")).toBe(false);
    expect(canTransition("archived", "completed")).toBe(false);
    expect(canTransition("completed", "archived")).toBe(true);
  });
});

import { conversionEventForHref } from "@/lib/analytics-events";
import { faqs } from "@/data/faqs";
describe("analytics conversions and FAQ copy", () => {
  it("maps call and directions links to conversion events", () => {
    expect(conversionEventForHref("tel:+233303984314")?.name).toBe("click_call");
    expect(conversionEventForHref("/directions")?.name).toBe("click_directions");
    expect(conversionEventForHref("https://www.google.com/maps/search/?api=1&query=x")?.name).toBe("click_directions");
    expect(conversionEventForHref("/about")).toBeNull();
  });
  it("does not tell patients booking is being upgraded", () => {
    expect(JSON.stringify(faqs)).not.toMatch(/being upgraded/i);
  });
});

import { whatsappLink } from "@/lib/whatsapp";
describe("four-field booking and WhatsApp", () => {
  const base = { fullName: "Ama Mensah", phone: "0592575075", service: "Child / paediatrics", preferredDay: "Today", consent: true } as const;
  it("accepts the four required fields plus consent", () => {
    expect(appointmentSchema.safeParse(base).success).toBe(true);
    expect(appointmentSchema.safeParse({ ...base, preferredDay: "Tomorrow", notes: "", insuranceProvider: "" }).success).toBe(true);
  });
  it("requires a date only when the patient picks a day, and not in the past", () => {
    expect(appointmentSchema.safeParse({ ...base, preferredDay: "Pick a day" }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, preferredDay: "Pick a day", preferredDate: "2020-01-01" }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, preferredDay: "Pick a day", preferredDate: "2099-01-01" }).success).toBe(true);
  });
  it("requires consent, a listed service and rejects the old long-form fields", () => {
    expect(appointmentSchema.safeParse({ ...base, heardFrom: "Google search" }).success).toBe(true);
    expect(appointmentSchema.safeParse({ ...base, heardFrom: "" }).success).toBe(true);
    expect(appointmentSchema.safeParse({ ...base, heardFrom: "Aliens" }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, consent: false }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, service: "Theatre" }).success).toBe(false);
    expect(appointmentSchema.safeParse({ ...base, sex: "Female" }).success).toBe(false);
  });
  it("builds a click-to-chat link with the pre-filled message", () => {
    const link = whatsappLink("Hello SGH, I'd like to ask about Dental.");
    expect(link.startsWith("https://wa.me/233592575075?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toBe("Hello SGH, I'd like to ask about Dental.");
    expect(conversionEventForHref(link)?.name).toBe("click_whatsapp");
  });
});
