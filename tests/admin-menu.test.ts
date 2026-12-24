import { describe, expect, it } from "vitest";
import { activeMenuHref } from "@/lib/admin-menu";

const hrefs = ["/admin", "/admin/contact", "/admin/contacts", "/admin/feedback", "/admin/feedback/campaigns"];

describe("admin menu highlight", () => {
  it.each([
    ["/admin", "/admin"],
    ["/admin/contact", "/admin/contact"],
    ["/admin/contact/abc", "/admin/contact"],
    ["/admin/contacts", "/admin/contacts"],
    ["/admin/contacts/abc", "/admin/contacts"],
    ["/admin/feedback", "/admin/feedback"],
    ["/admin/feedback/abc", "/admin/feedback"],
    ["/admin/feedback/campaigns", "/admin/feedback/campaigns"],
  ])("selects one item on %s", (path, expected) => {
    expect(activeMenuHref(path, hrefs)).toBe(expected);
  });
});
