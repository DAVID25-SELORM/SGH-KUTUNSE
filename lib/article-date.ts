import { z } from "@/lib/zod";

export const articleDateSchema = z.union(
  [z.literal(""), z.iso.date(), z.iso.datetime({ offset: true, local: true })],
  { error: "Enter the publication date as YYYY-MM-DD, or leave it blank." },
);

// Records saved before the date was validated may hold anything, so one bad
// value must never throw and take the whole article list down with it.
export function articleDate(publishedAt: unknown, createdAt: unknown): string {
  for (const value of [publishedAt, createdAt]) {
    if (!value) continue;
    const timestamp = value as { toDate?: () => Date };
    const date = timestamp.toDate ? timestamp.toDate() : new Date(value as string);
    if (!Number.isNaN(date.valueOf())) return date.toISOString();
  }
  return new Date().toISOString();
}
