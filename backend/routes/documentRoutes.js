/** Admin documents routes. Admin only. */
const express = require("express");
const router = express.Router();
const controller = require("../controllers/documentController");
const { isAuthorized, isAdmin } = require("../middleware/authMiddleware");
const validate = require("../middleware/validate");
const { createDocumentSchema, updateDocumentSchema } = require("../validations/documentValidation");

router.use(isAuthorized, isAdmin);

router.get("/", controller.getAll);
router.get("/:id", controller.getById);
router.post("/", validate(createDocumentSchema), controller.create);
router.put("/:id", validate(updateDocumentSchema), controller.update);
router.delete("/:id", controller.remove);

module.exports = router;
