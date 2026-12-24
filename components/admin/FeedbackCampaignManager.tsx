"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  campaignSources,
  defaultFeedbackMessage,
  parseRecipientImport,
} from "@/lib/feedback-campaign-client";
import { AGE_GROUPS } from "@/lib/contacts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  isDateWithinSmsPolicy,
  isTimeWithinSmsPolicy,
  smsPolicyLabel,
  type SmsPolicy,
} from "@/lib/sms-policy";
import {
  campaignHasTestAttempt,
  campaignNeedsLiveStatus,
  isRestorableCampaignStatus,
  mergeCampaignVerificationStatus,
} from "@/lib/feedback-verification-state";
import {
  campaignPurposes,
  maxSmsCharacters,
  purposeConsentScope,
  purposeLabels,
  resolveMessagePreview,
  smsEncoding,
  smsSegmentCount,
  smsTemplates,
  type CampaignPurpose,
} from "@/lib/sms-message";
import { ConfirmModal } from "@/components/admin/ConfirmModal";

type Campaign = {
  code: string;
  name: string;
  source: string;
  message: string;
  status: string;
  recipientCount: number;
  queuedCount: number;
  mockedCount: number;
  acceptedCount: number;
  deliveredCount: number;
  failedCount: number;
  unknownCount: number;
  optedOutCount: number;
  responseCount: number;
  testSmsAccepted?: boolean;
  testLinkOpened?: boolean;
  testFeedbackSubmitted?: boolean;
  testVerified?: boolean;
  testSendState?: string;
  audience?: Record<string, unknown>;
  purpose?: CampaignPurpose;
  templateId?: string;
  messageMode?: "template" | "custom";
  messageHash?: string;
  testedMessageHash?: string;
  scheduledAt?: string;
  scheduledTimezone?: string;
  scheduledByName?: string;
  originalEligibleCount?: number;
};
type AudienceSummary = {
  totalContacts: number;
  filterMatches: number;
  active: number;
  validMobile: number;
  smsConsent: number;
  eligible: number;
  noConsent: number;
  invalidPhone: number;
  optedOut: number;
  doNotContact: number;
  duplicates: number;
  otherExclusions: number;
  recentlyContacted: number;
};
type Preparation = AudienceSummary & {
  added: number;
  queued: number;
  existingCampaignRecipients: number;
};
type RecipientResult = {
  id: string;
  phone: string;
  status: string;
  attemptCount: number;
  errorClass: string;
};
type RecipientResultState = {
  loading: boolean;
  error: string;
  recipients: RecipientResult[];
  limited: boolean;
};
const activeCampaignKey = "sgh-active-feedback-campaign";
type CampaignConfirmation =
  | { kind: "send"; finalCount: number; excluded: number }
  | {
      kind: "schedule";
      action: "schedule" | "reschedule";
      finalCount: number;
      excluded: number;
    }
  | { kind: "cancel" };

const labels: Record<string, string> = {
  all_contacts: "All contacts",
  staff: "Staff",
  health_screening: "Health screening",
  facility: "Facility",
  outpatient: "Outpatient",
  reception: "Reception",
  laboratory: "Laboratory",
  pharmacy: "Pharmacy",
  corporate: "Corporate",
  insurance: "Insurance",
  telemedicine: "Telemedicine",
  general_contact: "General contact",
  custom_list: "Custom list",
  other: "Other",
};

async function request(
  url: string,
  body?: unknown,
  method: "POST" | "PATCH" = "POST",
) {
  const response = await fetch(
    url,
    body === undefined
      ? { cache: "no-store" }
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.message || "The request could not be completed.");
  return data;
}

function AudienceCalculation({
  summary,
  loading,
  recentDays,
  onIncludeRecent,
}: {
  summary: AudienceSummary | null;
  loading: boolean;
  recentDays: string;
  onIncludeRecent: () => void;
}) {
  if (loading)
    return (
      <p className="mt-5 rounded-xl bg-bg-soft p-4">
        Calculating the complete audience...
      </p>
    );
  if (!summary)
    return (
      <p className="mt-5 rounded-xl bg-amber-50 p-4">
        Audience calculation is temporarily unavailable.
      </p>
    );
  return (
    <section className="mt-5 rounded-2xl border bg-white p-4">
      <h3 className="font-semibold text-purple-deep">Audience calculation</h3>
      <p className="mt-2 font-semibold">
        {summary.filterMatches} of {summary.totalContacts} contacts match your
        filters
      </p>
      <p className="text-lg font-semibold text-emerald-800">
        {summary.eligible} are eligible for SMS
      </p>
      {summary.recentlyContacted > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-3">
          <p className="font-semibold text-amber-900">
            {summary.recentlyContacted} left out: messaged in the last{" "}
            {recentDays} days.
          </p>
          <button
            type="button"
            onClick={onIncludeRecent}
            className="min-h-11 rounded-xl border border-purple-deep bg-white px-4 py-2 font-semibold text-purple-deep"
          >
            Include them
          </button>
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          ["Active", summary.active],
          ["Valid mobile", summary.validMobile],
          ["SMS consent", summary.smsConsent],
          ["No consent", summary.noConsent],
          ["Invalid / missing phone", summary.invalidPhone],
          ["Opted out", summary.optedOut],
          ["Do not contact", summary.doNotContact],
          ["Duplicates", summary.duplicates],
          ["Other exclusions", summary.otherExclusions],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl bg-bg-soft p-3">
            <strong className="block text-lg">{value}</strong>
            {label}
          </div>
        ))}
      </div>
      {summary.eligible === 0 && (
        <p className="mt-4 rounded-xl bg-amber-50 p-3 font-semibold">
          No eligible recipients.{" "}
          {summary.noConsent
            ? `${summary.noConsent} matching contacts have no recorded SMS consent.`
            : "Review the exclusion counts above."}
        </p>
      )}
    </section>
  );
}

export function FeedbackCampaignManager({
  initialCampaigns,
  canSend,
  providerMode,
  schedulingEnabled,
  initialSmsPolicy,
}: {
  initialCampaigns: Campaign[];
  canSend: boolean;
  providerMode: "mock" | "sandbox" | "live";
  schedulingEnabled: boolean;
  initialSmsPolicy: SmsPolicy;
}) {
  const [items, setItems] = useState(initialCampaigns);
  const [source, setSource] =
    useState<(typeof campaignSources)[number]>("health_screening");
  const [customContacts, setCustomContacts] = useState("");
  const [message, setMessage] = useState(defaultFeedbackMessage);
  const [purpose, setPurpose] = useState<CampaignPurpose>("feedback_request");
  const [messageMode, setMessageMode] = useState<"template" | "custom">(
    "template",
  );
  const [templateId, setTemplateId] = useState("patient_feedback");
  const [testPhone, setTestPhone] = useState("");
  const [active, setActive] = useState<Campaign | null>(null);
  const [preparation, setPreparation] = useState<Preparation | null>(null);
  const [tested, setTested] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const reconcileInFlight = useRef(false);
  const [audienceSummary, setAudienceSummary] =
    useState<AudienceSummary | null>(null);
  const [audienceLoading, setAudienceLoading] = useState(false);
  const [deliveryOption, setDeliveryOption] = useState<"now" | "schedule">(
    "now",
  );
  const [scheduleDate, setScheduleDate] = useState(""),
    [scheduleTime, setScheduleTime] = useState("");
  const [editingSchedule, setEditingSchedule] = useState(false);
  const [sendControlsRevealed, setSendControlsRevealed] = useState(false);
  const [replacementTestLink, setReplacementTestLink] = useState("");
  const [confirmation, setConfirmation] = useState<CampaignConfirmation | null>(
    null,
  );
  const [smsPolicy, setSmsPolicy] = useState(initialSmsPolicy);
  // Re-reads the SMS balance shown above after a send.
  const router = useRouter();
  const [recipientResults, setRecipientResults] = useState<
    Record<string, RecipientResultState>
  >({});
  const [gender, setGender] = useState("all"),
    [ageGroups, setAgeGroups] = useState<string[]>([]),
    [facility, setFacility] = useState(""),
    [group, setGroup] = useState(""),
    [tags, setTags] = useState(""),
    [recentDays, setRecentDays] = useState("30");

  useEffect(() => {
    fetch("/api/admin/settings/sms")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.policy) setSmsPolicy(data.policy);
      })
      .catch(() => {
        /* Server validation remains authoritative if refresh fails. */
      });
  }, []);

  useEffect(() => {
    const restore = window.setTimeout(() => {
      const campaign = initialCampaigns.find(
        (item) => item.code === localStorage.getItem(activeCampaignKey),
      );
      if (!campaign || !isRestorableCampaignStatus(campaign.status)) return;
      setActive(campaign);
      setMessage(campaign.message);
      setPurpose(campaign.purpose ?? "feedback_request");
      setTemplateId(campaign.templateId ?? "patient_feedback");
      setMessageMode(campaign.messageMode ?? "template");
      setTested(campaignHasTestAttempt(campaign));
      setDeliveryOption(campaign.status === "scheduled" ? "schedule" : "now");
    }, 0);
    return () => window.clearTimeout(restore);
  }, [initialCampaigns]);

  async function run<T>(work: () => Promise<T>, success?: string) {
    setBusy(true);
    setNotice("");
    try {
      const result = await work();
      if (success) setNotice(success);
      return result;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Request failed.");
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const audienceFilters = useCallback(
    (selectedSource = source) => {
      const excludeContactedSince =
        recentDays === "0"
          ? ""
          : new Date(Date.now() - Number(recentDays) * 86400000)
              .toISOString()
              .slice(0, 10);
      return {
        gender,
        ageGroups,
        source: selectedSource,
        facility,
        group,
        tags: tags
          .split(",")
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean),
        purpose: purposeConsentScope[purpose],
        smsConsent: true,
        hasPhone: true,
        excludeContactedSince,
      };
    },
    [source, gender, ageGroups, facility, group, tags, recentDays, purpose],
  );

  useEffect(() => {
    if (source === "custom_list") return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (!cancelled) setAudienceLoading(true);
      try {
        const summary = await request(
          "/api/admin/feedback/audience",
          audienceFilters(),
        );
        if (!cancelled) setAudienceSummary(summary);
      } catch {
        if (!cancelled) setAudienceSummary(null);
      } finally {
        if (!cancelled) setAudienceLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [source, audienceFilters]);

  async function prepareRecipients() {
    const result = await run(async () => {
      const name = `${labels[source]} ${purposeLabels[purpose]} - ${new Date().toLocaleDateString("en-GB")}`;
      const created = await request("/api/admin/feedback/campaigns", {
        name,
        source,
        message,
        purpose,
        templateId,
        messageMode,
        audience: audienceFilters(),
      });
      const campaign: Campaign = {
        code: created.code,
        name,
        source,
        message,
        purpose,
        templateId,
        messageMode,
        status: "draft",
        recipientCount: 0,
        queuedCount: 0,
        mockedCount: 0,
        acceptedCount: 0,
        deliveredCount: 0,
        failedCount: 0,
        unknownCount: 0,
        optedOutCount: 0,
        responseCount: 0,
      };
      const prepared =
        source === "custom_list"
          ? await request(
              `/api/admin/feedback/campaigns/${created.code}/recipients`,
              { recipients: customContacts },
            )
          : await request(
              `/api/admin/feedback/campaigns/${created.code}/recipients/all`,
              {},
            );
      const summary: Preparation = {
        ...prepared,
        added: Number(prepared.added ?? 0),
        queued: Number(prepared.queued ?? 0),
        existingCampaignRecipients: Number(
          prepared.existingCampaignRecipients ?? 0,
        ),
      };
      const ready = {
        ...campaign,
        status: "ready",
        recipientCount: summary.added,
        queuedCount: summary.queued,
        optedOutCount: summary.optedOut,
      };
      localStorage.setItem(activeCampaignKey, ready.code);
      setActive(ready);
      setPreparation(summary);
      setItems((old) => [ready, ...old]);
      setTested(false);
      return ready;
    }, "Recipients prepared securely. Review the message, then send a test.");
    return result;
  }

  async function sendTest() {
    if (!active) return;
    await run(
      async () => {
        const result = await request(
          `/api/admin/feedback/campaigns/${active.code}/send`,
          { action: "test", testPhone, confirmation: "SEND TEST" },
        );
        const status = await request(
          `/api/admin/feedback/campaigns/${active.code}/status`,
        );
        setTested(true);
        setActive((current) =>
          current ? mergeCampaignVerificationStatus(current, status) : current,
        );
        setItems((current) =>
          current.map((campaign) =>
            campaign.code === active.code
              ? mergeCampaignVerificationStatus(campaign, status)
              : campaign,
          ),
        );
        return result;
      },
      providerMode === "live"
        ? "Live test SMS accepted by Arkesel. Check the handset and open the survey link."
        : providerMode === "sandbox"
          ? "Sandbox test passed. No SMS was delivered to a handset."
          : "Mock test passed. No real SMS was sent.",
    );
    router.refresh();
  }

  async function saveMessage() {
    if (!active) return;
    await run(async () => {
      const result = await request(
        `/api/admin/feedback/campaigns/${active.code}`,
        { message, purpose, templateId, messageMode },
        "PATCH",
      );
      const savedMessage = String(result.message);
      setMessage(savedMessage);
      setActive((current) =>
        current
          ? {
              ...current,
              message: savedMessage,
              purpose,
              templateId,
              messageMode,
              messageHash: String(result.messageHash),
              status: "ready",
              testSmsAccepted: false,
              testVerified: false,
              testedMessageHash: undefined,
            }
          : current,
      );
      setItems((old) =>
        old.map((item) =>
          item.code === active.code
            ? {
                ...item,
                message: savedMessage,
                purpose,
                templateId,
                messageMode,
                status: "ready",
                testSmsAccepted: false,
                testVerified: false,
              }
            : item,
        ),
      );
      setTested(false);
    }, "Message saved. Send the test SMS to verify this exact message.");
  }

  async function confirmTestComplete() {
    if (!active) return;
    await run(async () => {
      const result = await request(
        `/api/admin/feedback/campaigns/${active.code}/verify-test`,
        {},
      );
      const status =
        result.status ??
        (await request(`/api/admin/feedback/campaigns/${active.code}/status`));
      setActive((current) =>
        current ? mergeCampaignVerificationStatus(current, status) : current,
      );
      setItems((current) =>
        current.map((campaign) =>
          campaign.code === active.code
            ? mergeCampaignVerificationStatus(campaign, status)
            : campaign,
        ),
      );
      setTested(true);
    }, "Test verified from the secure feedback submission. Continue to choose how to send.");
  }

  async function replaceTestLink() {
    if (!active) return;
    await run(async () => {
      const result = await request(
        `/api/admin/feedback/campaigns/${active.code}/replace-test-link`,
        {},
      );
      setReplacementTestLink(String(result.link ?? ""));
      setActive((current) =>
        current
          ? {
              ...current,
              testLinkOpened: false,
              testFeedbackSubmitted: false,
              testVerified: false,
            }
          : current,
      );
    }, "A replacement link was created for this existing Test SMS. The previous link is now invalid.");
  }

  const refreshCampaignStatuses = useCallback(async () => {
    try {
      const result = await request("/api/admin/feedback/campaigns");
      const statuses = Array.isArray(result.campaigns)
        ? (result.campaigns as Array<
            { code: string } & Record<string, unknown>
          >)
        : [];
      const byCode = new Map(statuses.map((status) => [status.code, status]));
      setItems((current) =>
        current.map((campaign) => {
          const status = byCode.get(campaign.code);
          return status
            ? mergeCampaignVerificationStatus(campaign, status)
            : campaign;
        }),
      );
      setActive((current) => {
        if (!current) return current;
        const status = byCode.get(current.code);
        return status
          ? mergeCampaignVerificationStatus(current, status)
          : current;
      });
    } catch {
      /* A transient refresh failure must not alter the last authoritative state. */
    }
  }, []);

  useEffect(() => {
    const initialRefresh = window.setTimeout(refreshCampaignStatuses, 0);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible")
        void refreshCampaignStatuses();
    };
    window.addEventListener("focus", refreshCampaignStatuses);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearTimeout(initialRefresh);
      window.removeEventListener("focus", refreshCampaignStatuses);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshCampaignStatuses]);

  const activeCode = active?.code;
  const liveState = useRef({ campaign: active, busy });
  useEffect(() => {
    liveState.current = { campaign: active, busy };
  }, [active, busy]);
  useEffect(() => {
    if (!activeCode) return;
    const refreshActive = async () => {
      try {
        const status = await request(
          `/api/admin/feedback/campaigns/${activeCode}/status`,
        );
        setActive((current) =>
          current ? mergeCampaignVerificationStatus(current, status) : current,
        );
        setItems((current) =>
          current.map((campaign) =>
            campaign.code === activeCode
              ? mergeCampaignVerificationStatus(campaign, status)
              : campaign,
          ),
        );
      } catch {
        /* Keep polling; transient network failures must not change verification state. */
      }
    };
    void refreshActive();
    const timer = window.setInterval(() => {
      const { campaign, busy } = liveState.current;
      if (
        document.visibilityState === "visible" &&
        campaign &&
        (busy || campaignNeedsLiveStatus(campaign))
      )
        void refreshActive();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeCode]);

  async function openSendConfirmation() {
    if (!active?.testVerified) return;
    await run(async () => {
      const preview = await request(
        `/api/admin/feedback/campaigns/${active.code}/send`,
        { action: "preview", confirmation: "" },
      );
      const finalCount = Number(preview.eligibleCount ?? 0);
      setActive((current) =>
        current ? { ...current, queuedCount: finalCount } : current,
      );
      if (!finalCount)
        throw new Error(
          "No eligible recipients remain after the final safety check.",
        );
      setConfirmation({
        kind: "send",
        finalCount,
        excluded: Number(preview.excludedCount ?? 0),
      });
    });
  }

  async function sendBulk(finalCount: number) {
    if (!active?.testVerified) return;
    await run(async () => {
      const result = await request(
        `/api/admin/feedback/campaigns/${active.code}/send`,
        { action: "batch", confirmation: `SEND ${finalCount}` },
      );
      setActive((current) =>
        current
          ? {
              ...current,
              status: String(result.status ?? current.status),
              failedCount: current.failedCount + Number(result.failed ?? 0),
              queuedCount: Math.max(
                0,
                current.queuedCount - Number(result.processed ?? 0),
              ),
            }
          : current,
      );
      setNotice(
        result.status === "partially_failed"
          ? `Bulk sending completed with ${result.failed} failed or uncertain deliveries. Review the results before follow-up.`
          : result.status === "failed"
            ? "Bulk sending failed. No recipient has been marked delivered."
            : "Bulk SMS was accepted by Arkesel. Delivery is shown separately when confirmed by the provider.",
      );
    });
    router.refresh();
  }

  async function openScheduleConfirmation(
    action: "schedule" | "reschedule" = "schedule",
  ) {
    if (!isTimeWithinSmsPolicy(scheduleTime, smsPolicy)) {
      setNotice(
        `Choose a time within the hospital SMS sending window: ${smsPolicyLabel(smsPolicy)}.`,
      );
      return;
    }
    if (!active?.testVerified) return;
    await run(async () => {
      const preview = await request(
        `/api/admin/feedback/campaigns/${active.code}/send`,
        { action: "preview", confirmation: "" },
      );
      const finalCount = Number(preview.eligibleCount ?? 0);
      if (!finalCount)
        throw new Error(
          "No eligible recipients remain after the final safety check.",
        );
      setActive((current) =>
        current ? { ...current, queuedCount: finalCount } : current,
      );
      setConfirmation({
        kind: "schedule",
        action,
        finalCount,
        excluded: Number(preview.excludedCount ?? 0),
      });
    });
  }

  async function scheduleCampaign(
    action: "schedule" | "reschedule" = "schedule",
  ) {
    if (!active?.testVerified) return;
    await run(async () => {
      const result = await request(
        `/api/admin/feedback/campaigns/${active.code}/schedule`,
        {
          action,
          date: scheduleDate,
          time: scheduleTime,
          timezone: "Africa/Accra",
        },
      );
      const scheduled = {
        status: "scheduled",
        scheduledAt: String(result.scheduledAt),
        scheduledTimezone: "Africa/Accra",
        originalEligibleCount: Number(result.eligibleCount),
      };
      setActive((current) =>
        current ? { ...current, ...scheduled } : current,
      );
      setItems((old) =>
        old.map((item) =>
          item.code === active.code ? { ...item, ...scheduled } : item,
        ),
      );
      setEditingSchedule(false);
      setNotice(
        `Campaign scheduled for ${result.scheduledLabel}. Eligibility will be checked again immediately before sending.`,
      );
    });
  }

  async function cancelSchedule() {
    if (!active) return;
    await run(async () => {
      await request(`/api/admin/feedback/campaigns/${active.code}/schedule`, {
        action: "cancel",
        date: "",
        time: "",
        timezone: "Africa/Accra",
      });
      setActive((current) =>
        current
          ? { ...current, status: "cancelled", scheduledAt: undefined }
          : current,
      );
      setItems((old) =>
        old.map((item) =>
          item.code === active.code
            ? { ...item, status: "cancelled", scheduledAt: undefined }
            : item,
        ),
      );
    }, "Scheduled send cancelled.");
  }

  async function resumeCampaign(campaign: Campaign) {
    localStorage.setItem(activeCampaignKey, campaign.code);
    setActive(campaign);
    setMessage(campaign.message);
    setPurpose(campaign.purpose ?? "feedback_request");
    setTemplateId(campaign.templateId ?? "patient_feedback");
    setMessageMode(campaign.messageMode ?? "template");
    setTested(campaignHasTestAttempt(campaign));
    setPreparation(null);
    setNotice("");
    setDeliveryOption(campaign.status === "scheduled" ? "schedule" : "now");
    setEditingSchedule(false);
    setSendControlsRevealed(false);
    setReplacementTestLink("");
    if (campaign.source !== "custom_list")
      await run(async () => {
        const summary = await request(
          "/api/admin/feedback/audience",
          campaign.audience ?? {
            source: campaign.source,
            gender: "all",
            ageGroups: [],
            facility: "",
            group: "",
            tags: [],
            purpose: "feedback_request",
            smsConsent: true,
            hasPhone: true,
            excludeContactedSince: "",
          },
        );
        setActive((current) =>
          current
            ? { ...current, queuedCount: Number(summary.eligible) }
            : current,
        );
        setPreparation({
          ...summary,
          added: Number(summary.eligible),
          queued: Number(summary.eligible),
          existingCampaignRecipients: 0,
        });
      });
  }

  async function reconcile(campaign: Campaign) {
    if (reconcileInFlight.current) return;
    reconcileInFlight.current = true;
    try {
      await run(async () => {
        const result = await request(
          `/api/admin/feedback/campaigns/${campaign.code}/reconcile`,
          {},
        );
        const refreshed = await request(
          `/api/admin/feedback/campaigns/${campaign.code}/status`,
        );
        setItems((old) =>
          old.map((item) =>
            item.code === campaign.code ? { ...item, ...refreshed } : item,
          ),
        );
        setActive((current) =>
          current?.code === campaign.code
            ? { ...current, ...refreshed }
            : current,
        );
        setNotice(
          `Delivery status checked: ${result.updated} recipient status${result.updated === 1 ? "" : "es"} updated.`,
        );
      });
    } finally {
      reconcileInFlight.current = false;
    }
  }

  async function loadRecipientResults(campaign: Campaign) {
    const existing = recipientResults[campaign.code];
    if (existing?.loading) return;
    if (existing?.recipients.length) {
      setRecipientResults((current) => {
        const next = { ...current };
        delete next[campaign.code];
        return next;
      });
      return;
    }
    setRecipientResults((current) => ({
      ...current,
      [campaign.code]: {
        loading: true,
        error: "",
        recipients: [],
        limited: false,
      },
    }));
    try {
      const response = await fetch(
        `/api/admin/feedback/campaigns/${campaign.code}/recipients`,
        { cache: "no-store" },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.message ?? "Could not load recipient results.");
      setRecipientResults((current) => ({
        ...current,
        [campaign.code]: {
          loading: false,
          error: "",
          recipients: result.recipients ?? [],
          limited: result.limited === true,
        },
      }));
    } catch (error) {
      setRecipientResults((current) => ({
        ...current,
        [campaign.code]: {
          loading: false,
          error:
            error instanceof Error
              ? error.message
              : "Could not load recipient results.",
          recipients: [],
          limited: false,
        },
      }));
    }
  }

  const recipientStatus = (status: string) => {
    if (status === "delivered")
      return { label: "Received (confirmed)", style: "bg-green-100 text-green-900" };
    if (status === "failed")
      return { label: "Not received (failed)", style: "bg-red-100 text-red-900" };
    if (status === "opted_out")
      return { label: "Not sent (opted out)", style: "bg-slate-200 text-slate-900" };
    if (status === "queued")
      return { label: "Not sent yet", style: "bg-blue-100 text-blue-900" };
    if (["sent", "accepted"].includes(status))
      return { label: "Sent; receipt unconfirmed", style: "bg-amber-100 text-amber-950" };
    if (["interrupted_delivery_unknown", "sending"].includes(status))
      return { label: "Delivery unknown", style: "bg-orange-100 text-orange-950" };
    if (status === "mocked")
      return { label: "Test only—not delivered", style: "bg-purple-100 text-purple-900" };
    return { label: status.replaceAll("_", " "), style: "bg-slate-100 text-slate-900" };
  };

  function reset() {
    localStorage.removeItem(activeCampaignKey);
    setActive(null);
    setPurpose("feedback_request");
    setTemplateId("patient_feedback");
    setMessageMode("template");
    setMessage(defaultFeedbackMessage);
    setPreparation(null);
    setTested(false);
    setNotice("");
    setTestPhone("");
    setDeliveryOption("now");
    setScheduleDate("");
    setScheduleTime("");
    setEditingSchedule(false);
    setSendControlsRevealed(false);
    setReplacementTestLink("");
  }

  const steps = [
    "Audience",
    "Purpose",
    "Message",
    "Preview",
    "Test",
    "Send / Schedule",
    "Results",
  ];
  const hasTestAttempt = active ? campaignHasTestAttempt(active) : tested;
  const currentStep = !active
    ? 1
    : !hasTestAttempt
      ? 4
      : !active.testVerified
        ? 5
        : active.status === "completed"
          ? 7
          : 6;
  const canEditMessage = Boolean(
    active &&
    [
      "draft",
      "ready",
      "test_sent",
      "test_link_opened",
      "test_verified",
    ].includes(active.status),
  );
  const hasUnsavedMessage = Boolean(
    active &&
    (message !== active.message ||
      purpose !== (active.purpose ?? "feedback_request") ||
      templateId !== (active.templateId ?? "patient_feedback") ||
      messageMode !== (active.messageMode ?? "template")),
  );
  const segments = smsSegmentCount(message);
  const previewMessage = resolveMessagePreview(message);
  const estimatedRecipients =
    source === "custom_list"
      ? parseRecipientImport(customContacts).recipients.length
      : (audienceSummary?.eligible ?? 0);
  const finalExclusions =
    (preparation?.noConsent ?? 0) +
    (preparation?.optedOut ?? 0) +
    (preparation?.invalidPhone ?? 0) +
    (preparation?.doNotContact ?? 0) +
    (preparation?.duplicates ?? 0) +
    (preparation?.otherExclusions ?? 0);

  return (
    <div className="mt-6 space-y-8">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-5 shadow-sm">
        <div>
          <p className="text-sm font-semibold text-text-muted">
            SMS Sending Policy
          </p>
          <strong className="text-lg text-purple-deep">
            {smsPolicyLabel(smsPolicy)}
          </strong>
        </div>
        <Link
          href="/admin/settings/sms"
          className="font-semibold text-purple-deep"
        >
          Manage SMS Settings
        </Link>
      </section>
      <section className="rounded-2xl border bg-white p-5 sm:p-6">
        <ol
          className="grid gap-2 sm:grid-cols-7"
          aria-label="Send SMS campaign steps"
        >
          {steps.map((step, index) => (
            <li
              key={step}
              className={`rounded-xl px-3 py-3 text-sm font-semibold ${currentStep >= index + 1 ? "bg-purple-deep text-white" : "bg-bg-soft text-text-muted"}`}
            >
              {index + 1}. {step}
            </li>
          ))}
        </ol>

        {!active ? (
          <div className="mt-7">
            <h2 className="text-xl font-semibold">1. Select recipients</h2>
            <p className="mt-1 text-sm text-text-muted">
              Contacts are automatically normalized, deduplicated and checked
              against opt-outs.
            </p>
            <label className="mt-4 block font-semibold">
              Recipient group
              <select
                value={source}
                onChange={(event) =>
                  setSource(event.target.value as typeof source)
                }
                className="mt-2 w-full rounded-xl border p-3 sm:max-w-xl"
              >
                {campaignSources.map((item) => (
                    <option key={item} value={item}>
                      {labels[item]}
                    </option>
                  ))}
              </select>
            </label>
            {source !== "custom_list" && (
              <label className="mt-4 block font-semibold">
                Exclude recently contacted
                <select
                  value={recentDays}
                  onChange={(event) => setRecentDays(event.target.value)}
                  className="mt-2 w-full rounded-xl border p-3 sm:max-w-xl"
                >
                  <option value="0">Do not exclude by date</option>
                  <option value="7">Within the last 7 days</option>
                  <option value="30">Within the last 30 days</option>
                  <option value="90">Within the last 90 days</option>
                </select>
              </label>
            )}
            {source === "custom_list" && (
              <label className="mt-4 block font-semibold">
                Consented Ghana phone numbers
                <textarea
                  value={customContacts}
                  onChange={(event) => setCustomContacts(event.target.value)}
                  rows={5}
                  placeholder="One number per line or separated by commas"
                  className="mt-2 w-full rounded-xl border p-3"
                />
              </label>
            )}
            {source !== "custom_list" && (
              <div className="mt-5 grid gap-4 rounded-2xl bg-bg-soft p-4 sm:grid-cols-2">
                <label className="font-semibold">
                  Gender
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="mt-2 w-full rounded-xl border bg-white p-3"
                  >
                    <option value="all">All</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label className="font-semibold">
                  Facility or screening event
                  <input
                    value={facility}
                    onChange={(e) => setFacility(e.target.value)}
                    placeholder="Kuntunse Screening - Aug 2026"
                    className="mt-2 w-full rounded-xl border bg-white p-3"
                  />
                </label>
                <label className="font-semibold">
                  Group
                  <input
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                    className="mt-2 w-full rounded-xl border bg-white p-3"
                  />
                </label>
                <label className="font-semibold">
                  Tags
                  <input
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="outreach, follow-up"
                    className="mt-2 w-full rounded-xl border bg-white p-3"
                  />
                </label>
                <fieldset className="sm:col-span-2">
                  <legend className="font-semibold">Age groups</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {AGE_GROUPS.map((item) => (
                      <label
                        key={item}
                        className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={ageGroups.includes(item)}
                          onChange={(e) =>
                            setAgeGroups((old) =>
                              e.target.checked
                                ? [...old, item]
                                : old.filter((x) => x !== item),
                            )
                          }
                        />
                        {item
                          .replaceAll("_", "–")
                          .replace("65–plus", "65+")
                          .replace("under–18", "Under 18")}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p className="text-sm text-text-muted sm:col-span-2">
                  Only active contacts with valid mobile numbers and SMS consent
                  are included. Opt-outs and do-not-contact records are always
                  excluded.
                </p>
              </div>
            )}
            {source !== "custom_list" && (
              <AudienceCalculation
                summary={audienceSummary}
                loading={audienceLoading}
                recentDays={recentDays}
                onIncludeRecent={() => setRecentDays("0")}
              />
            )}
            <div className="mt-7 rounded-2xl border p-4">
              <h2 className="text-xl font-semibold">2. Purpose and message</h2>
              <label className="mt-4 block font-semibold">
                Campaign purpose
                <select
                  value={purpose}
                  onChange={(e) => {
                    const next = e.target.value as CampaignPurpose;
                    setPurpose(next);
                    const template = smsTemplates.find(
                      (item) => item.purpose === next,
                    );
                    setTemplateId(template?.id ?? "");
                    setMessageMode(template ? "template" : "custom");
                    setMessage(template?.message ?? "");
                  }}
                  className="mt-2 w-full rounded-xl border p-3 sm:max-w-xl"
                >
                  {campaignPurposes.map((item) => (
                    <option key={item} value={item}>
                      {purposeLabels[item]}
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-sm text-text-muted">
                Only contacts with SMS consent for{" "}
                <strong>
                  {purposeConsentScope[purpose].replaceAll("_", " ")}
                </strong>{" "}
                receive this campaign.
              </p>
              <div className="mt-4 flex gap-4">
                <label>
                  <input
                    type="radio"
                    checked={messageMode === "template"}
                    onChange={() => setMessageMode("template")}
                  />{" "}
                  Use template
                </label>
                <label>
                  <input
                    type="radio"
                    checked={messageMode === "custom"}
                    onChange={() => {
                      setMessageMode("custom");
                      setTemplateId("");
                    }}
                  />{" "}
                  Write custom message
                </label>
              </div>
              {messageMode === "template" && (
                <select
                  value={templateId}
                  onChange={(e) => {
                    setTemplateId(e.target.value);
                    const template = smsTemplates.find(
                      (item) => item.id === e.target.value,
                    );
                    if (template) setMessage(template.message);
                  }}
                  className="mt-3 w-full rounded-xl border p-3 sm:max-w-xl"
                >
                  <option value="">Choose template</option>
                  {smsTemplates
                    .filter((item) => item.purpose === purpose)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              )}
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                maxLength={maxSmsCharacters}
                className="mt-3 w-full rounded-xl border p-3"
                placeholder={
                  purpose === "feedback_request"
                    ? "Include [SURVEY LINK]"
                    : "Write the approved message"
                }
              />
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                <span>
                  Characters:{" "}
                  <strong>
                    {message.length}/{maxSmsCharacters}
                  </strong>
                </span>
                <span>
                  Estimated SMS segments: <strong>{segments}</strong>
                </span>
                <span>
                  Encoding: <strong>{smsEncoding(message)}</strong>
                </span>
                <span>
                  Estimated SMS units:{" "}
                  <strong>{estimatedRecipients * segments}</strong>
                </span>
              </div>
              <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm">
                Do not include confidential clinical information, passwords, or
                sensitive personal data in SMS messages.
              </p>
              <div className="mt-4 rounded-3xl border-4 border-text-dark bg-white p-4 shadow-sm sm:max-w-sm">
                <strong>Satellite General Hospital</strong>
                <p className="mt-3 whitespace-pre-wrap text-sm">
                  {previewMessage || "Your message preview will appear here."}
                </p>
              </div>
            </div>
            <button
              disabled={
                busy ||
                audienceLoading ||
                !message.trim() ||
                (purpose === "feedback_request" &&
                  !message.includes("[SURVEY LINK]")) ||
                (source === "custom_list"
                  ? !customContacts.trim()
                  : !audienceSummary?.eligible)
              }
              onClick={prepareRecipients}
              className="mt-5 min-h-11 rounded-xl bg-purple-deep px-5 py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Preparing contacts…" : "Continue to review message"}
            </button>
          </div>
        ) : (
          <>
            <div className="mt-7 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">Recipients ready</h2>
                <p className="text-sm text-text-muted">
                  {labels[active.source] ?? active.source}
                </p>
              </div>
              <button
                onClick={reset}
                className="rounded-xl border px-4 py-2 font-semibold"
              >
                Change recipients
              </button>
            </div>
            <p className="mt-4 rounded-xl bg-purple-deep p-4 text-lg font-semibold text-white">
              Selected audience: {active.queuedCount} contacts
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                ["SMS eligible", active.queuedCount],
                ["No consent", preparation?.noConsent ?? 0],
                ["Opted out", preparation?.optedOut ?? 0],
                ["Invalid", preparation?.invalidPhone ?? 0],
                ["Do not contact", preparation?.doNotContact ?? 0],
              ].map(([label, value]) => (
                <div
                  key={String(label)}
                  className="rounded-xl bg-bg-soft p-3 text-center"
                >
                  <strong className="block text-xl text-purple-deep">
                    {value}
                  </strong>
                  <small>{label}</small>
                </div>
              ))}
            </div>

            <div className="mt-7">
              <h2 className="text-xl font-semibold">2. Review message</h2>
              <p className="mt-2 font-semibold">
                Purpose: {purposeLabels[active.purpose ?? "feedback_request"]}
              </p>
              <div className="mt-3 flex gap-4">
                <label>
                  <input
                    type="radio"
                    checked={messageMode === "template"}
                    disabled={!canEditMessage || busy}
                    onChange={() => setMessageMode("template")}
                  />{" "}
                  Use template
                </label>
                <label>
                  <input
                    type="radio"
                    checked={messageMode === "custom"}
                    disabled={!canEditMessage || busy}
                    onChange={() => {
                      setMessageMode("custom");
                      setTemplateId("");
                    }}
                  />{" "}
                  Write custom message
                </label>
              </div>
              {messageMode === "template" && (
                <select
                  value={templateId}
                  disabled={!canEditMessage || busy}
                  onChange={(e) => {
                    setTemplateId(e.target.value);
                    const template = smsTemplates.find(
                      (item) => item.id === e.target.value,
                    );
                    if (template) setMessage(template.message);
                  }}
                  className="mt-3 w-full rounded-xl border p-3 sm:max-w-xl"
                >
                  <option value="">Choose template</option>
                  {smsTemplates
                    .filter(
                      (item) =>
                        item.purpose === (active.purpose ?? "feedback_request"),
                    )
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              )}
              <label className="mt-3 block font-semibold">
                Final SMS message
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  rows={5}
                  maxLength={maxSmsCharacters}
                  disabled={!canEditMessage || busy}
                  className="mt-2 w-full rounded-xl border bg-bg-soft p-3 disabled:opacity-70"
                />
              </label>
              <div className="mt-2 flex flex-wrap gap-4 text-sm">
                <span>
                  Characters:{" "}
                  <strong>
                    {message.length}/{maxSmsCharacters}
                  </strong>
                </span>
                <span>
                  Estimated SMS segments: <strong>{segments}</strong>
                </span>
                <span>
                  Encoding: <strong>{smsEncoding(message)}</strong>
                </span>
                <span>
                  Estimated SMS units:{" "}
                  <strong>{active.queuedCount * segments}</strong>
                </span>
              </div>
              <div className="mt-4 rounded-3xl border-4 border-text-dark bg-white p-4 shadow-sm sm:max-w-sm">
                <strong>Satellite General Hospital</strong>
                <p className="mt-3 whitespace-pre-wrap text-sm">
                  {previewMessage}
                </p>
              </div>
              <p className="mt-2 text-sm text-text-muted">
                Saving a changed message invalidates the previous test and
                requires a new one. Feedback requests must retain [SURVEY LINK].
              </p>
              {canEditMessage && (
                <button
                  disabled={busy || !hasUnsavedMessage}
                  onClick={saveMessage}
                  className="mt-3 min-h-11 rounded-xl border border-purple-deep px-5 py-3 font-semibold text-purple-deep disabled:opacity-50"
                >
                  Save message
                </button>
              )}
              {hasUnsavedMessage && (
                <p className="mt-2 text-sm font-semibold text-amber-800">
                  Save your message changes before sending the test SMS.
                </p>
              )}
            </div>

            <div className="mt-7">
              <h2 className="text-xl font-semibold">3. Test</h2>
              <p className="mt-1 text-sm text-text-muted">
                Confirm the message workflow using one authorised Ghana number.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  value={testPhone}
                  onChange={(event) => setTestPhone(event.target.value)}
                  placeholder="Test phone number"
                  className="min-h-11 rounded-xl border p-3 sm:w-80"
                />
                <button
                  disabled={
                    busy ||
                    !canSend ||
                    !testPhone.trim() ||
                    active.testSmsAccepted ||
                    ["sending", "delivery_unknown"].includes(
                      active.testSendState ?? "",
                    ) ||
                    hasUnsavedMessage
                  }
                  onClick={sendTest}
                  className="min-h-11 rounded-xl border border-purple-deep px-5 py-3 font-semibold text-purple-deep disabled:opacity-50"
                >
                  {active.testVerified
                    ? "Test Verified"
                    : active.testSmsAccepted
                      ? "Test SMS Sent"
                      : active.testSendState === "sending"
                        ? "Test SMS in progress"
                        : active.testSendState === "delivery_unknown"
                          ? "Delivery needs verification"
                          : "Send Test SMS"}
                </button>
              </div>
              {active.testSendState === "delivery_unknown" && (
                <p className="mt-3 rounded-xl bg-amber-50 p-3 font-semibold text-amber-900">
                  Do not send another test. The provider response was uncertain
                  and the SMS may have arrived. Open the newest secure link on
                  the handset and submit it to complete verification.
                </p>
              )}
              {!canSend && (
                <p className="mt-2 text-sm text-red-700">
                  Your administrator role does not have permission to test or
                  send SMS.
                </p>
              )}
            </div>

            <div className="mt-7 rounded-2xl border border-amber-200 bg-amber-50 p-5">
              <h2 className="text-xl font-semibold">4. Send</h2>
              <ul className="mt-3 space-y-2 text-sm">
                <li>{active.testSmsAccepted ? "✅" : "○"} Test SMS sent</li>
                <li>{active.testLinkOpened ? "✅" : "○"} Survey link opened</li>
                <li>
                  {active.testFeedbackSubmitted ? "✅" : "○"} Feedback received
                </li>
                <li>
                  {active.testVerified
                    ? "✅ Test verified — Bulk SMS is ready"
                    : "○ Waiting for successful test feedback submission"}
                </li>
              </ul>
              <p
                className={`mt-4 font-semibold ${active.testVerified ? "text-emerald-800" : "text-amber-800"}`}
              >
                {active.testVerified
                  ? "Ready to Send"
                  : "Bulk sending is locked until the test is verified."}
              </p>
              {hasTestAttempt && !active.testVerified && (
                <div className="mt-4 rounded-xl bg-white p-4">
                  <button
                    disabled={busy || !canSend || hasUnsavedMessage}
                    onClick={confirmTestComplete}
                    className="min-h-11 rounded-xl border border-purple-deep px-5 py-3 font-semibold text-purple-deep disabled:opacity-50"
                  >
                    I’ve completed the test
                  </button>
                  <p className="mt-2 text-sm text-text-muted">
                    This securely re-checks the latest test link and feedback
                    submission. It cannot manually approve or bypass
                    verification.
                  </p>
                </div>
              )}
              {hasTestAttempt &&
                !active.testVerified &&
                !active.testLinkOpened && (
                  <div className="mt-3 rounded-xl border bg-white p-4">
                    <button
                      disabled={busy || !canSend}
                      onClick={replaceTestLink}
                      className="min-h-11 rounded-xl border px-4 py-2 font-semibold disabled:opacity-50"
                    >
                      Replace unusable test link
                    </button>
                    <p className="mt-2 text-sm text-text-muted">
                      Use this only when the newest SMS link is rejected. It
                      invalidates that link and creates one replacement for the
                      same Test SMS; it does not send another SMS.
                    </p>
                    {replacementTestLink && (
                      <p className="mt-3 break-all rounded-lg bg-bg-soft p-3 text-sm">
                        <strong>Replacement secure link:</strong>
                        <br />
                        <a
                          className="text-purple-deep underline"
                          href={replacementTestLink}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {replacementTestLink}
                        </a>
                      </p>
                    )}
                  </div>
                )}
              {active.testVerified && !sendControlsRevealed && (
                <button
                  type="button"
                  onClick={() => setSendControlsRevealed(true)}
                  className="mt-4 min-h-11 rounded-xl bg-purple-deep px-5 py-3 font-semibold text-white"
                >
                  Continue to Send
                </button>
              )}
              {active.testVerified && (
                <div className="mt-4 rounded-2xl border border-emerald-300 bg-white p-4">
                  <strong className="text-lg text-emerald-800">
                    {active.queuedCount} recipients ready
                  </strong>
                  <p className="mt-1 text-sm">
                    Message tested and verified. Choose how you want to send it.
                  </p>
                  {active.status === "scheduled_send_blocked" && (
                    <p className="mt-2 rounded-lg bg-amber-50 p-3 font-semibold text-amber-900">
                      The scheduled send was blocked and nothing went out. Check the SMS balance and sending hours, then send now or schedule it again.
                    </p>
                  )}
                  <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-text-muted">Excluded</dt>
                      <dd className="font-semibold">{finalExclusions}</dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">SMS segments</dt>
                      <dd className="font-semibold">{segments}</dd>
                    </div>
                    <div>
                      <dt className="text-text-muted">Estimated total units</dt>
                      <dd className="font-semibold">
                        {active.queuedCount * segments}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3 rounded-xl bg-bg-soft p-3">
                    <strong>Exact message preview</strong>
                    <p className="mt-1 whitespace-pre-wrap text-sm">
                      {previewMessage}
                    </p>
                  </div>
                </div>
              )}
              {sendControlsRevealed && (
                <>
                  {active.testVerified && active.status !== "scheduled" && (
                    <fieldset className="mt-4">
                      <legend className="font-semibold">
                        Choose delivery method
                      </legend>
                      <div className="mt-2 flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => setDeliveryOption("now")}
                          className={`rounded-xl border px-5 py-3 font-semibold ${deliveryOption === "now" ? "bg-purple-deep text-white" : "bg-white text-purple-deep"}`}
                        >
                          Send Now
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeliveryOption("schedule")}
                          disabled={!schedulingEnabled}
                          className={`rounded-xl border px-5 py-3 font-semibold disabled:opacity-50 ${deliveryOption === "schedule" ? "bg-purple-deep text-white" : "bg-white text-purple-deep"}`}
                        >
                          Schedule for Later
                        </button>
                      </div>
                      {!schedulingEnabled && (
                        <p className="mt-2 text-sm text-amber-800">
                          Scheduling becomes available after the secure Cloud
                          Tasks queue and service identity are configured.
                        </p>
                      )}
                    </fieldset>
                  )}
                  {deliveryOption === "schedule" &&
                    (active.status !== "scheduled" || editingSchedule) && (
                      <div className="mt-4">
                        <p className="mb-3 rounded-xl bg-white p-3 text-sm">
                          <strong>Hospital SMS sending window</strong>
                          <br />
                          {smsPolicyLabel(smsPolicy)}
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="font-semibold">
                            Date
                            <input
                              type="date"
                              value={scheduleDate}
                              onChange={(e) => setScheduleDate(e.target.value)}
                              className="mt-2 w-full rounded-xl border bg-white p-3"
                            />
                          </label>
                          <label className="font-semibold">
                            Time (Ghana time / GMT)
                            <input
                              type="time"
                              value={scheduleTime}
                              onChange={(e) => setScheduleTime(e.target.value)}
                              className="mt-2 w-full rounded-xl border bg-white p-3"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  {active.status === "scheduled" && !editingSchedule ? (
                    <div className="mt-4 rounded-xl border border-purple-deep bg-white p-4">
                      <strong>Scheduled</strong>
                      <p>
                        {active.scheduledAt
                          ? new Intl.DateTimeFormat("en-GB", {
                              dateStyle: "full",
                              timeStyle: "short",
                              timeZone: "Africa/Accra",
                            }).format(new Date(active.scheduledAt))
                          : "Time unavailable"}{" "}
                        (Ghana time / GMT)
                      </p>
                      {active.scheduledAt &&
                        !isDateWithinSmsPolicy(
                          new Date(active.scheduledAt),
                          smsPolicy,
                        ) && (
                          <p className="mt-2 rounded-lg bg-amber-50 p-3 font-semibold text-amber-900">
                            This campaign is scheduled outside the hospital’s
                            current SMS sending hours and will not execute
                            unless rescheduled or the policy changes.
                          </p>
                        )}
                      {active.scheduledByName && (
                        <p className="text-sm">
                          Scheduled by: {active.scheduledByName}
                        </p>
                      )}
                      <p className="text-sm text-text-muted">
                        The final eligible audience and current SMS policy will
                        be checked again before delivery.
                      </p>
                      <div className="mt-3 flex gap-2">
                        <button
                          onClick={() => {
                            setDeliveryOption("schedule");
                            setEditingSchedule(true);
                          }}
                          className="rounded-xl border px-4 py-2 font-semibold"
                        >
                          Reschedule
                        </button>
                        <button
                          onClick={() => setConfirmation({ kind: "cancel" })}
                          className="rounded-xl border border-red-700 px-4 py-2 font-semibold text-red-700"
                        >
                          Cancel scheduled send
                        </button>
                      </div>
                    </div>
                  ) : deliveryOption === "schedule" ? (
                    <button
                      disabled={
                        busy ||
                        !active.testVerified ||
                        !canSend ||
                        !scheduleDate ||
                        !scheduleTime ||
                        !schedulingEnabled ||
                        !isTimeWithinSmsPolicy(scheduleTime, smsPolicy)
                      }
                      onClick={() =>
                        openScheduleConfirmation(
                          active.scheduledAt ? "reschedule" : "schedule",
                        )
                      }
                      className="mt-3 min-h-12 rounded-xl bg-purple-deep px-6 py-3 font-semibold text-white disabled:opacity-50"
                    >
                      {active.scheduledAt
                        ? "Save new schedule"
                        : `Schedule SMS to ${active.queuedCount} Recipients`}
                    </button>
                  ) : (
                    <button
                      disabled={
                        busy ||
                        !active.testVerified ||
                        !canSend ||
                        active.queuedCount < 1
                      }
                      onClick={openSendConfirmation}
                      className="mt-3 min-h-12 rounded-xl bg-pink-accent px-6 py-3 font-semibold text-white shadow-sm disabled:opacity-50"
                    >
                      Confirm Send Now to {active.queuedCount} Recipients
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
        <ConfirmModal
          open={confirmation !== null}
          title={
            confirmation?.kind === "send"
              ? "Confirm SMS Send"
              : confirmation?.kind === "cancel"
                ? "Cancel Scheduled SMS"
                : confirmation?.action === "reschedule"
                  ? "Confirm Reschedule"
                  : "Confirm SMS Schedule"
          }
          description={
            confirmation?.kind === "send"
              ? `You are about to send this feedback SMS to ${confirmation.finalCount} eligible recipients.`
              : confirmation?.kind === "cancel"
                ? "Cancel this scheduled campaign? No messages will be sent by this schedule."
                : `${confirmation?.action === "reschedule" ? "Reschedule" : "Schedule"} this campaign using Ghana time.`
          }
          cancelLabel={confirmation?.kind === "schedule" ? "Go Back" : "Cancel"}
          confirmLabel={
            confirmation?.kind === "send"
              ? `Send SMS to ${confirmation.finalCount} Recipients`
              : confirmation?.kind === "cancel"
                ? "Cancel Scheduled Send"
                : "Confirm Schedule"
          }
          dangerous={
            confirmation?.kind === "send" || confirmation?.kind === "cancel"
          }
          disabled={busy}
          onClose={() => setConfirmation(null)}
          onConfirm={async () => {
            const current = confirmation;
            if (!current) return;
            if (current.kind === "send") await sendBulk(current.finalCount);
            else if (current.kind === "schedule")
              await scheduleCampaign(current.action);
            else await cancelSchedule();
            setConfirmation(null);
          }}
        >
          {confirmation?.kind === "send" && (
            <>
              <dl className="grid gap-3 rounded-2xl bg-bg-soft p-4 sm:grid-cols-2">
                <div>
                  <dt>Recipients</dt>
                  <dd className="font-semibold">{confirmation.finalCount}</dd>
                </div>
                <div>
                  <dt>Excluded</dt>
                  <dd className="font-semibold">{confirmation.excluded}</dd>
                </div>
                <div>
                  <dt>SMS segments per recipient</dt>
                  <dd className="font-semibold">{segments}</dd>
                </div>
                <div>
                  <dt>Estimated total units</dt>
                  <dd className="font-semibold">
                    {confirmation.finalCount * segments}
                  </dd>
                </div>
              </dl>
              <div className="mt-4 max-h-48 overflow-y-auto rounded-xl border p-4">
                <strong>Message</strong>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {previewMessage}
                </p>
              </div>
            </>
          )}
          {confirmation?.kind === "schedule" && (
            <>
              <dl className="grid gap-3 rounded-2xl bg-bg-soft p-4 sm:grid-cols-2">
                <div>
                  <dt>Date</dt>
                  <dd className="font-semibold">{scheduleDate}</dd>
                </div>
                <div>
                  <dt>Time</dt>
                  <dd className="font-semibold">{scheduleTime}</dd>
                </div>
                <div>
                  <dt>Timezone</dt>
                  <dd className="font-semibold">Africa/Accra / GMT</dd>
                </div>
                <div>
                  <dt>Recipients</dt>
                  <dd className="font-semibold">{confirmation.finalCount}</dd>
                </div>
                <div>
                  <dt>Excluded</dt>
                  <dd className="font-semibold">{confirmation.excluded}</dd>
                </div>
                <div>
                  <dt>Estimated total units</dt>
                  <dd className="font-semibold">
                    {confirmation.finalCount * segments}
                  </dd>
                </div>
              </dl>
              <div className="mt-4 max-h-48 overflow-y-auto rounded-xl border p-4">
                <strong>Message</strong>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {previewMessage}
                </p>
              </div>
            </>
          )}
        </ConfirmModal>
      </section>

      {notice && (
        <p role="status" className="rounded-xl bg-amber-50 p-4">
          {notice}
        </p>
      )}

      <section>
        <h2 className="text-xl font-semibold">Previous sends</h2>
        <p className="mt-1 text-sm text-text-muted">
          Campaign history and delivery results.
        </p>
        <div className="mt-4 space-y-3">
          {!items.length && (
            <p className="rounded-2xl border bg-white p-5">
              No previous sends yet.
            </p>
          )}
          {items.map((campaign) => (
            <article
              key={campaign.code}
              className="rounded-2xl border bg-white p-5"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{campaign.name}</h3>
                  <p className="text-sm text-text-muted">
                    {purposeLabels[campaign.purpose ?? "feedback_request"]} ·{" "}
                    {labels[campaign.source] ?? campaign.source} ·{" "}
                    {campaign.status.replaceAll("_", " ")}
                  </p>
                  {campaign.scheduledAt && (
                    <p className="mt-1 text-sm font-semibold text-purple-deep">
                      Scheduled:{" "}
                      {new Intl.DateTimeFormat("en-GB", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "Africa/Accra",
                      }).format(new Date(campaign.scheduledAt))}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-text-muted">
                    {campaign.code}
                  </span>
                  {[
                    "ready",
                    "test_sending",
                    "test_delivery_unknown",
                    "test_sent",
                    "test_link_opened",
                    "test_verified",
                    "scheduled",
                    "scheduled_send_blocked",
                    "sending",
                  ].includes(campaign.status) && (
                    <button
                      onClick={() => resumeCampaign(campaign)}
                      className="rounded-lg border px-3 py-2 text-sm font-semibold"
                    >
                      Continue
                    </button>
                  )}
                </div>
              </div>
              <details className="mt-3 rounded-xl bg-bg-soft p-3">
                <summary className="cursor-pointer font-semibold text-purple-deep">
                  View message
                </summary>
                <p className="mt-2 whitespace-pre-wrap text-sm">
                  {campaign.message}
                </p>
              </details>
              {providerMode === "live" &&
                campaign.acceptedCount +
                  campaign.failedCount +
                  campaign.unknownCount >
                  0 && (
                  <button
                    disabled={busy || !canSend}
                    onClick={() => reconcile(campaign)}
                    className="mt-3 rounded-lg border border-purple-deep px-3 py-2 text-sm font-semibold text-purple-deep disabled:opacity-50"
                  >
                    Check delivery status
                  </button>
                )}
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[
                  ["Provider accepted", campaign.acceptedCount],
                  ["Delivered", campaign.deliveredCount],
                  ["Failed", campaign.failedCount],
                  ["Unknown", campaign.unknownCount],
                  [
                    "Delivery rate",
                    `${campaign.acceptedCount + campaign.deliveredCount + campaign.failedCount ? Math.round((campaign.deliveredCount * 100) / (campaign.acceptedCount + campaign.deliveredCount + campaign.failedCount)) : 0}%`,
                  ],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    title={
                      label === "Provider accepted"
                        ? "Arkesel accepted the message; handset delivery is not yet confirmed."
                        : label === "Delivered"
                          ? "Confirmed by Arkesel or the mobile carrier."
                          : label === "Failed"
                            ? "Arkesel or the carrier reported a terminal failure."
                            : label === "Unknown"
                              ? "The outcome cannot safely be determined; the system will not resend automatically."
                              : "Confirmed deliveries divided by accepted, delivered and failed provider outcomes."
                    }
                    className="rounded-xl bg-bg-soft p-3 text-center"
                  >
                    <strong className="block text-lg">{value}</strong>
                    <small>{label}</small>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-text-muted">
                Sent means provider accepted. Delivered requires Arkesel/carrier
                confirmation. Unknown messages are not automatically retried.
              </p>
              <button
                onClick={() => loadRecipientResults(campaign)}
                className="mt-3 rounded-lg border border-purple-deep px-3 py-2 text-sm font-semibold text-purple-deep"
              >
                {recipientResults[campaign.code]?.recipients.length
                  ? "Hide recipient results"
                  : recipientResults[campaign.code]?.loading
                    ? "Loading recipient results…"
                    : "View who received SMS"}
              </button>
              {recipientResults[campaign.code]?.error && (
                <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                  {recipientResults[campaign.code].error}
                </p>
              )}
              {recipientResults[campaign.code]?.recipients.length > 0 && (
                <div className="mt-3 max-h-80 overflow-y-auto rounded-xl border bg-white">
                  <div className="sticky top-0 grid grid-cols-[1fr_auto] gap-3 border-b bg-bg-soft p-3 text-xs font-semibold">
                    <span>Recipient</span>
                    <span>Delivery result</span>
                  </div>
                  {recipientResults[campaign.code].recipients.map((recipient) => {
                    const result = recipientStatus(recipient.status);
                    return (
                      <div key={recipient.id} className="grid grid-cols-[1fr_auto] items-center gap-3 border-b p-3 text-sm last:border-b-0">
                        <span className="font-mono">{recipient.phone}</span>
                        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${result.style}`} title={recipient.errorClass || undefined}>
                          {result.label}
                        </span>
                      </div>
                    );
                  })}
                  {recipientResults[campaign.code].limited && (
                    <p className="p-3 text-xs text-text-muted">Showing the first 5,000 recipients.</p>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
