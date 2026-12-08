/**
 * What a signed-in person may see in the admin panel, by permission name (the same names the server checks). Today every
 * permission belongs to administrators; a staff-permission system later changes this function only. It decides what is
 * shown: the server checks every request itself.
 */

import { isAdminRole } from "./authRole.ts";

export type Permission = "documentRequirements";

export function canAccess(user: { role?: string | number } | null | undefined, permission: Permission): boolean {
  return permission === "documentRequirements" && Boolean(user) && isAdminRole(user?.role);
}
