/**
 * Permission check by name. Today a permission is held by administrators only; a staff-permission system later
 * replaces `hasPermission` (or passes its own `check`) without touching the routes.
 *
 * Note for that day: the Tourist Visa router puts isAdmin in front of everything under /admin, so a staff member
 * would also have to be let past that.
 */

const { AppError } = require("./errorHandler");

const PERMISSIONS = Object.freeze({ documentRequirements: "documentRequirements" });
const KNOWN = new Set(Object.values(PERMISSIONS));

const hasPermission = (user, permission) => Boolean(user) && user.role === 1 && KNOWN.has(permission);

const requirePermission = (permission, check = hasPermission) => {
  // A misspelt name fails when the server starts, not silently on a request.
  if (!KNOWN.has(permission)) throw new Error(`requirePermission: unknown permission ${permission}`);
  return (req, res, next) => {
    if (!req.user) return next(new AppError("Please sign in.", 401, "NOT_SIGNED_IN"));
    if (!check(req.user, permission)) return next(new AppError("You do not have permission to do this.", 403, "PERMISSION_DENIED"));
    return next();
  };
};

module.exports = { PERMISSIONS, hasPermission, requirePermission };
