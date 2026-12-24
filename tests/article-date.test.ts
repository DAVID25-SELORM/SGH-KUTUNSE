import { describe, expect, it } from "vitest";
import { articleDate, articleDateSchema } from "@/lib/article-date";
import { cmsDefinitions } from "@/lib/cms";

const created = { toDate: () => new Date("2026-03-04T10:00:00Z") };

describe("article publication date", () => {
  it("accepts blank or ISO dates and rejects free text", () => {
    for (const value of ["", "2026-12-24", "2026-12-24T09:30", "2026-12-24T09:30:00Z"]) expect(articleDateSchema.safeParse(value).success).toBe(true);
    for (const value of ["next week", "24/12/2026", "2026-13-40"]) expect(articleDateSchema.safeParse(value).success).toBe(false);
    expect(cmsDefinitions.articles.schema.shape.publishedAt.safeParse("soon").success).toBe(false);
  });

  it("falls back to the creation date instead of throwing on a bad stored value", () => {
    expect(articleDate("24/12/2026", created)).toBe("2026-03-04T10:00:00.000Z");
    expect(articleDate("", created)).toBe("2026-03-04T10:00:00.000Z");
    expect(articleDate("2026-12-24", created)).toBe("2026-12-24T00:00:00.000Z");
    expect(() => articleDate("nonsense", undefined)).not.toThrow();
  });
});
