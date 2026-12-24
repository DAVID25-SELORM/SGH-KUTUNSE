import { NextResponse } from "next/server";
import { smsBalanceSchema } from "@/lib/sms-balance";
import { writeAudit } from "@/lib/server/audit";
import { verifyAdminRequest } from "@/lib/server/auth";
import { isTrustedOrigin } from "@/lib/server/origin";
import { parseJson } from "@/lib/server/request";
import { setSmsBalance } from "@/lib/server/sms-balance";

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) return NextResponse.json({ ok: false }, { status: 403 });
  // Only Super Admins hold sms_settings_write.
  const actor = await verifyAdminRequest("sms_settings_write");
  if (!actor) return NextResponse.json({ ok: false }, { status: 403 });
  const parsed = await parseJson(request, smsBalanceSchema);
  if (parsed.error) return parsed.error;
  const previous = await setSmsBalance(parsed.data.remaining, actor.uid);
  await writeAudit(actor.uid, "sms_balance.set", "sms_balance", "current", { previous: previous === null ? "not set" : String(previous), remaining: String(parsed.data.remaining) });
  return NextResponse.json({ ok: true, remaining: parsed.data.remaining });
}
