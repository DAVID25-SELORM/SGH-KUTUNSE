import "server-only";

import { FieldValue, type Transaction, type WriteBatch } from "firebase-admin/firestore";
import { adminDb } from "./firebase-admin";

// The hospital's own count of SMS left, entered by a Super Admin. It is not read
// from the provider, and only live sends use it up.
const balanceRef = () => adminDb.collection("sms_balance").doc("current");

export type SmsBalanceState = { remaining: number | null; generation: number };

function toState(data: FirebaseFirestore.DocumentData | undefined): SmsBalanceState {
  return { remaining: typeof data?.remaining === "number" ? data.remaining : null, generation: Number(data?.generation ?? 0) };
}

export async function getSmsBalance(): Promise<SmsBalanceState> {
  return toState((await balanceRef().get()).data());
}

export async function setSmsBalance(remaining: number, uid: string) {
  return adminDb.runTransaction(async (transaction) => {
    const previous = toState((await transaction.get(balanceRef())).data());
    transaction.set(balanceRef(), { remaining, generation: previous.generation + 1, updatedAt: FieldValue.serverTimestamp(), updatedBy: uid });
    return previous.remaining;
  });
}

// Read inside the same transaction that claims a send, so two sends cannot spend the same SMS.
export async function readSmsBalance(transaction: Transaction) {
  return toState((await transaction.get(balanceRef())).data());
}

export function writeSmsBalance(transaction: Transaction, remaining: number) {
  transaction.update(balanceRef(), { remaining });
}

// Gives back SMS that never went out. Does nothing while no figure has been entered.
export function creditSms(writer: Transaction | WriteBatch, units: number) {
  if (units > 0) (writer as WriteBatch).set(balanceRef(), { remaining: FieldValue.increment(units) }, { merge: true });
}
