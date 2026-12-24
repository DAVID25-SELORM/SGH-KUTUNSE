export function campaignVerificationStatus(data: Record<string, unknown>) {
  return {
    status: String(data.status ?? "draft"),
    testSmsAccepted: Boolean(data.testSmsAcceptedAt),
    testLinkOpened: Boolean(data.testLinkOpenedAt),
    testFeedbackSubmitted: Boolean(data.testFeedbackSubmittedAt),
    testVerified: data.testVerified === true,
    testSendState: String(data.testSendState ?? ""),
  };
}

export function campaignTestActionsEnabled(status: { testVerified?: unknown }) {
  return status.testVerified === true;
}

export function campaignHasTestAttempt(status: { status?: unknown; testSmsAccepted?: unknown; testSendState?: unknown }) {
  return Boolean(status.testSmsAccepted) || ["sending", "delivery_unknown", "accepted"].includes(String(status.testSendState ?? "")) || ["test_sending", "test_delivery_unknown", "test_sent", "test_link_opened", "test_verified"].includes(String(status.status ?? ""));
}

// True only while the server can change a campaign without the user doing anything.
export function campaignNeedsLiveStatus(campaign: { status?: unknown; testSmsAccepted?: unknown; testSendState?: unknown; testVerified?: unknown; scheduledAt?: unknown }, now = Date.now()) {
  const status = String(campaign.status ?? "");
  if (status === "sending") return true;
  if (status === "scheduled") return Date.parse(String(campaign.scheduledAt ?? "")) <= now;
  if (["completed", "cancelled", "failed", "partially_failed", "scheduled_send_blocked"].includes(status)) return false;
  return campaign.testVerified !== true && campaignHasTestAttempt(campaign);
}

export function isRestorableCampaignStatus(status: unknown) {
  return ["ready", "test_sending", "test_delivery_unknown", "test_sent", "test_link_opened", "test_verified", "scheduled", "scheduled_send_blocked", "sending"].includes(String(status ?? ""));
}

export function mergeCampaignVerificationStatus<T extends object>(current: T, status: object) {
  return { ...current, ...status };
}

export const campaignStatusNoStoreHeaders = {
  "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
  Pragma: "no-cache",
  Expires: "0",
} as const;
