import type { InstituteRole } from "@/types";

export type InstitutePermission =
  | "students:read"
  | "students:write"
  | "students:archive"
  | "students:export"
  | "batches:read"
  | "batches:write"
  | "batches:archive"
  | "fee_structures:read"
  | "fee_structures:write"
  | "fee_settings:read"
  | "fee_settings:write"
  | "billing:manage"
  | "team:manage";

const ROLE_PERMISSION_MAP: Record<
  InstituteRole,
  ReadonlySet<InstitutePermission>
> = {
  owner: new Set<InstitutePermission>([
    "students:read",
    "students:write",
    "students:archive",
    "students:export",
    "batches:read",
    "batches:write",
    "batches:archive",
    "fee_structures:read",
    "fee_structures:write",
    "fee_settings:read",
    "fee_settings:write",
    "billing:manage",
    "team:manage",
  ]),
  accountant: new Set<InstitutePermission>([
    "students:read",
    "students:write",
    "students:archive",
    "students:export",
    "batches:read",
    "batches:write",
    "batches:archive",
    "fee_structures:read",
    "fee_structures:write",
    "fee_settings:read",
  ]),
  staff: new Set<InstitutePermission>([
    "students:read",
    "batches:read",
    "fee_structures:read",
    "fee_settings:read",
  ]),
};

export function hasInstitutePermission(
  role: InstituteRole,
  permission: InstitutePermission
): boolean {
  return ROLE_PERMISSION_MAP[role]?.has(permission) ?? false;
}

export function getPermissionsForRole(
  role: InstituteRole
): readonly InstitutePermission[] {
  return Array.from(ROLE_PERMISSION_MAP[role] ?? []);
}

export function assertInstitutePermission(
  role: InstituteRole,
  permission: InstitutePermission
): { allowed: true } | { allowed: false; message: string } {
  if (hasInstitutePermission(role, permission)) {
    return { allowed: true };
  }

  return {
    allowed: false,
    message: `Your role (${role}) does not have permission to perform "${permission}".`,
  };
}
