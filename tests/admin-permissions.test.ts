import { describe, expect, it } from "vitest";
import { matchRemotePattern } from "next/dist/shared/lib/match-remote-pattern";
import nextConfig from "../next.config";
import { assignableAdminRoles, canAdministerRoles } from "@/lib/types/admin";

describe("admin role delegation", () => {
  it("keeps patient-data accounts away from user managers", () => {
    for (const role of ["super_admin", "admin", "sms_manager", "reception", "insurance", "viewer"] as const) {
      expect(canAdministerRoles(["user_manager"], [role])).toBe(false);
      expect(canAdministerRoles(["user_manager"], ["content_editor", role])).toBe(false);
    }
    expect(canAdministerRoles(["user_manager"], ["corporate", "content_editor"])).toBe(true);
    expect(canAdministerRoles(["user_manager", "reception"], ["reception"])).toBe(false);
  });

  it("lets admins manage patient-data accounts, and super admins any role", () => {
    expect(canAdministerRoles(["admin"], ["admin", "reception", "insurance", "viewer"])).toBe(true);
    expect(canAdministerRoles(["admin"], ["super_admin"])).toBe(false);
    expect(canAdministerRoles(["admin"], ["sms_manager"])).toBe(false);
    expect(canAdministerRoles(["super_admin"], ["super_admin", "sms_manager"])).toBe(true);
  });

  it("gives nothing to accounts without user management", () => {
    expect(assignableAdminRoles(["reception"])).toEqual([]);
    expect(canAdministerRoles(["reception"], [])).toBe(false);
  });
});

describe("gallery image hosts", () => {
  const allowed = (url: string) =>
    (nextConfig.images?.remotePatterns ?? []).some((pattern) => matchRemotePattern(pattern as never, new URL(url)));
  const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "satelitegeneralhospital.firebasestorage.app";

  it("allows uploaded photos from this project's bucket only", () => {
    expect(allowed(`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/gallery%2Falbums%2Fa%2Fb.webp?alt=media`)).toBe(true);
    expect(allowed("https://firebasestorage.googleapis.com/v0/b/someone-else/o/x.webp?alt=media")).toBe(false);
    expect(allowed("https://example.com/x.webp")).toBe(false);
  });
});
