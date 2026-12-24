import { z } from "@/lib/zod";

export const smsBalanceSchema = z.strictObject({
  remaining: z.number({ error: "Enter the number of SMS left." }).int("Enter a whole number.").min(0, "The balance cannot be negative.").max(10_000_000, "That figure is too large."),
});

// null means no figure has been entered yet, so sending is not limited.
export type SmsBalance = number | null;

export function smsShortfallMessage(needed: number, remaining: number) {
  return `Not enough SMS left: this needs ${needed} and ${remaining} remain. Ask a Super Admin to enter a new figure under Admin → Settings → SMS.`;
}
