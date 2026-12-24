import { describe, expect, it } from "vitest";
import { campaignNeedsLiveStatus } from "@/lib/feedback-verification-state";

describe("automatic campaign refresh", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  it.each([
    { status: "sending" },
    { status: "test_sent", testSmsAccepted: true },
    { status: "test_link_opened" },
    { status: "scheduled", scheduledAt: "2026-12-24T11:59:00Z" },
  ])("runs while something is in progress: %o", (campaign) => {
    expect(campaignNeedsLiveStatus(campaign, now)).toBe(true);
  });
  it.each([
    { status: "draft" },
    { status: "ready" },
    { status: "test_verified", testVerified: true },
    { status: "scheduled", scheduledAt: "2026-12-25T09:00:00Z" },
    { status: "completed", testSmsAccepted: true },
    { status: "cancelled", testSmsAccepted: true },
  ])("stops when nothing can change: %o", (campaign) => {
    expect(campaignNeedsLiveStatus(campaign, now)).toBe(false);
  });
});
