"use client";

import { useState } from "react";

export function SmsBalanceForm({ initialRemaining, canWrite }: { initialRemaining: number | null; canWrite: boolean }) {
  const [remaining, setRemaining] = useState(initialRemaining);
  const [figure, setFigure] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/admin/settings/sms/balance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ remaining: Number(figure) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.errors?.remaining?.[0] || data.message || "The SMS balance could not be saved.");
      setRemaining(data.remaining);
      setFigure("");
      setNotice("SMS balance saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The SMS balance could not be saved.");
    } finally { setBusy(false); }
  }

  return <form onSubmit={save} className="mt-6 max-w-2xl rounded-2xl bg-white p-6 shadow-sm">
    <h2 className="text-xl font-semibold text-purple-deep">SMS Balance</h2>
    <p className="mt-3 text-3xl font-semibold text-text-dark">{remaining === null ? "Not set" : `${remaining.toLocaleString("en-GB")} left`}</p>
    <p className="mt-2 text-sm text-text-muted">
      {remaining === null ? "Sending is not limited until a figure is entered." : "Each live message uses one SMS per part. At zero, nothing goes out until a new figure is entered."} This is your own count and is not read from Arkesel.
    </p>
    {canWrite ? <div className="mt-4 flex flex-wrap items-end gap-3">
      <label className="font-semibold">Number of SMS you have now<input type="number" inputMode="numeric" min={0} step={1} required value={figure} onChange={(event) => setFigure(event.target.value)} className="mt-2 block w-48 rounded-xl border p-3"/></label>
      <button disabled={busy || figure === ""} className="min-h-12 rounded-xl bg-purple-deep px-5 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Set balance"}</button>
    </div> : <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm">Only Super Administrators can change the balance.</p>}
    {notice && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-4">{notice}</p>}
  </form>;
}
