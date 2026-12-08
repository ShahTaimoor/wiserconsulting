/**
 * Document checklist routes (admin only; mounted by touristVisaAdminRoutes, so under /api/tourist-visa/admin)
 * Only routes - no business logic, no DB queries.
 *
 * The feature gate, sign-in (401), the administrator check (403) and no-store are applied by the parent routers; the
 * permission is checked again here by name. These paths have their own rate limit, set in index.js
 * (middleware/rateLimiter.js: checklistAdminLimiter). There is no DELETE: checklists are archived, and can be restored.
 * Nothing the applicant sees reads these yet.
 */

const express = require("express");
const router = express.Router();
const controller = require("../controllers/touristVisaChecklistController");
const validate = require("../middleware/validate");
const { requirePermission, PERMISSIONS } = require("../middleware/requirePermission");
const { AppError } = require("../middleware/errorHandler");
const schemas = require("../validations/touristVisaChecklistValidation");

// Added to each route, not with router.use: this router sees every /admin request that reaches it.
const allow = requirePermission(PERMISSIONS.documentRequirements);

router.get("/visa-types", allow, controller.listVisaTypes);
router.post("/visa-types", allow, validate(schemas.createVisaTypeSchema), controller.createVisaType);
router.patch("/visa-types/:key", allow, validate(schemas.updateVisaTypeSchema), controller.updateVisaType);

router.get("/checklists", allow, controller.list);
router.post("/checklists", allow, validate(schemas.createChecklistSchema), controller.create);
router.post("/checklists/seed-uk", allow, validate(schemas.seedSchema), controller.seedUk);
router.get("/checklists/:id", allow, validate(schemas.checklistIdSchema), controller.get);
router.get("/checklists/:id/history", allow, validate(schemas.checklistIdSchema), controller.history);
router.get("/checklists/:id/versions/:version", allow, validate(schemas.versionSchema), controller.getVersion);
router.put("/checklists/:id/draft", allow, validate(schemas.saveDraftSchema), controller.saveDraft);
router.post("/checklists/:id/publish", allow, validate(schemas.revisionSchema), controller.publish);
router.post("/checklists/:id/unpublish", allow, validate(schemas.revisionSchema), controller.unpublish);
router.post("/checklists/:id/archive", allow, validate(schemas.revisionSchema), controller.archive);
router.post("/checklists/:id/restore", allow, validate(schemas.revisionSchema), controller.restore);
router.post("/checklists/:id/duplicate", allow, validate(schemas.duplicateChecklistSchema), controller.duplicate);

// A refused request would otherwise reach the Tourist Visa error handler as an unknown error (a 500).
router.use((err, req, res, next) => {
  if (!err || err.name !== "ZodError") return next(err);
  const problems = err.issues.slice(0, 20).map((issue) => ({ code: "CHECKLIST_INVALID_REQUEST", message: `${issue.path.join(".")}: ${issue.message}` }));
  return next(new AppError(problems[0].message, 400, "CHECKLIST_INVALID_REQUEST", { problems }));
});

module.exports = router;
