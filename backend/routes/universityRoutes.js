/**
 * University Finder routes. Admin only: the list, the matching and the import are all part of the admin panel.
 */
const express = require("express");
const router = express.Router();
const controller = require("../controllers/universityController");
const { isAuthorized, isAdmin } = require("../middleware/authMiddleware");
const validate = require("../middleware/validate");
const { universityLimiter } = require("../middleware/rateLimiter");
const schemas = require("../validations/universityValidation");

router.use(universityLimiter, isAuthorized, isAdmin);

router.get("/", validate(schemas.listSchema), controller.getAll);
router.get("/countries", controller.countries);
router.post("/match", validate(schemas.matchSchema), controller.match);
router.post("/report", validate(schemas.reportSchema), controller.report);
router.post("/import", validate(schemas.importUniversitiesSchema), controller.importRows);
router.post("/starter", validate(schemas.loadPartSchema), controller.loadStarter);
router.post("/world-list", validate(schemas.loadPartSchema), controller.loadWorld);
router.post("/", validate(schemas.createUniversitySchema), controller.create);
router.put("/:id", validate(schemas.updateUniversitySchema), controller.update);
router.delete("/:id", validate(schemas.removeUniversitySchema), controller.remove);

module.exports = router;
