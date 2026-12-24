import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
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

// App Hosting rewrites next.config.ts during its build, so read it as text
// instead of importing it: an import breaks the deployment's type check.
describe("gallery image hosts", () => {
  it("allows uploaded photos from this project's bucket only", () => {
    const config = readFileSync("next.config.ts", "utf8");
    expect(config).toContain('hostname: "firebasestorage.googleapis.com"');
    expect(config).toContain("pathname: `/v0/b/${storageBucket}/o/**`");
  });
});
