export const ADMIN_ROLES = [
  "super_admin",
  "admin",
  "sms_manager",
  "user_manager",
  "reception",
  "insurance",
  "corporate",
  "content_editor",
  "viewer",
] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];
export type AdminRoles = readonly AdminRole[];

export type Permission =
  | "appointments"
  | "contact"
  | "insurance"
  | "corporate"
  | "telemedicine"
  | "content"
  | "users"
  | "audit"
  | "feedback"
  | "feedback_manage"
  | "feedback_receipts"
  | "feedback_campaigns"
  | "feedback_sms"
  | "contacts"
  | "contacts_manage"
  | "sms_settings_view"
  | "sms_settings_write"
  | "analytics_view";

const grants: Record<AdminRole, readonly Permission[]> = {
  super_admin: [
    "appointments",
    "contact",
    "insurance",
    "corporate",
    "telemedicine",
    "content",
    "users",
    "audit",
    "feedback",
    "feedback_manage",
    "feedback_receipts",
    "feedback_campaigns",
    "feedback_sms",
    "contacts",
    "contacts_manage",
    "sms_settings_view",
    "sms_settings_write",
    "analytics_view",
  ],
  admin: [
    "appointments",
    "contact",
    "insurance",
    "corporate",
    "telemedicine",
    "content",
    "users",
    "audit",
    "feedback",
    "feedback_manage",
    "feedback_campaigns",
    "contacts",
    "contacts_manage",
    "sms_settings_view",
    "analytics_view",
  ],
  sms_manager: [
    "feedback",
    "feedback_manage",
    "feedback_campaigns",
    "feedback_sms",
    "contacts",
    "contacts_manage",
    "sms_settings_view",
  ],
  user_manager: ["users"],
  reception: [
    "appointments",
    "contact",
    "telemedicine",
    "feedback",
    "feedback_manage",
    "contacts",
  ],
  insurance: ["insurance"],
  corporate: ["corporate"],
  content_editor: ["content"],
  viewer: [
    "appointments",
    "contact",
    "insurance",
    "corporate",
    "telemedicine",
    "feedback",
    "analytics_view",
  ],
};

export function normalizeAdminRoles(
  value: unknown,
  legacyRole?: unknown,
): AdminRole[] {
  const candidates = Array.isArray(value) ? value : [];
  const roles = candidates.filter(
    (role): role is AdminRole =>
      typeof role === "string" && ADMIN_ROLES.includes(role as AdminRole),
  );
  if (
    typeof legacyRole === "string" &&
    ADMIN_ROLES.includes(legacyRole as AdminRole)
  )
    roles.push(legacyRole as AdminRole);
  return ADMIN_ROLES.filter((role) => roles.includes(role));
}

export function primaryAdminRole(roles: AdminRoles): AdminRole {
  return ADMIN_ROLES.find((role) => roles.includes(role)) ?? "viewer";
}

export function hasRole(roles: AdminRole | AdminRoles, role: AdminRole) {
  const roleList: AdminRoles = typeof roles === "string" ? [roles] : roles;
  return roleList.includes(role);
}

export function canViewAdminIdentity(
  viewerUid: string,
  subjectUid: string,
  subjectRoles: AdminRoles,
) {
  return viewerUid === subjectUid || !subjectRoles.includes("super_admin");
}

export function hasPermission(
  roles: AdminRole | AdminRoles,
  permission: Permission,
) {
  const roleList: AdminRoles = typeof roles === "string" ? [roles] : roles;
  return roleList.some((role) => grants[role].includes(permission));
}

// The role that grants the permission must itself allow changes: a viewer grant
// stays read-only even when the account also holds an unrelated editing role.
export function canMutate(
  roles: AdminRole | AdminRoles,
  permission: Permission,
) {
  const roleList: AdminRoles = typeof roles === "string" ? [roles] : roles;
  return roleList.some(
    (role) => role !== "viewer" && grants[role].includes(permission),
  );
}

// Accounts that can read patient data are created and managed only by a Super
// Admin or an Admin. Other user managers are limited to these roles.
const NON_PATIENT_DATA_ROLES: readonly AdminRole[] = [
  "user_manager",
  "corporate",
  "content_editor",
];

export function assignableAdminRoles(actorRoles: AdminRoles): AdminRole[] {
  if (actorRoles.includes("super_admin")) return [...ADMIN_ROLES];
  if (!hasPermission(actorRoles, "users")) return [];
  if (!actorRoles.includes("admin"))
    return ADMIN_ROLES.filter((role) => NON_PATIENT_DATA_ROLES.includes(role));
  // Admins cannot hand out SMS sending unless they hold it themselves.
  return ADMIN_ROLES.filter(
    (role) =>
      role !== "super_admin" &&
      (role !== "sms_manager" || actorRoles.includes("sms_manager")),
  );
}

// Covers both granting roles and acting on an account that already has them.
export function canAdministerRoles(
  actorRoles: AdminRoles,
  roles: AdminRoles,
) {
  const assignable = assignableAdminRoles(actorRoles);
  return (
    assignable.length > 0 && roles.every((role) => assignable.includes(role))
  );
}
