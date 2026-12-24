import { describe, expect, it } from "vitest";
import { auditActionLabel, auditTimeLabel } from "../lib/audit-labels";

describe("audit log labels", () => {
  it("turns action codes into readable text", () => {
    expect(auditActionLabel("admin.login")).toBe("Admin: login");
    expect(auditActionLabel("sms_campaign.message_created")).toBe("SMS campaign: message created");
    expect(auditActionLabel("gallery.album.edited")).toBe("Gallery: album edited");
  });

  it("shows hospital time and leaves non-dates alone", () => {
    expect(auditTimeLabel("2026-12-24T22:16:34.770Z")).toContain("22:16");
    expect(auditTimeLabel("Pending")).toBe("Pending");
  });
});
