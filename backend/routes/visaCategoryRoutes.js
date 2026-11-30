/** Visa category routes. Admin only. */
const express = require("express");
const router = express.Router();
const controller = require("../controllers/visaCategoryController");
const { isAuthorized, isAdmin } = require("../middleware/authMiddleware");
const validate = require("../middleware/validate");
const { createVisaCategorySchema, updateVisaCategorySchema } = require("../validations/visaCategoryValidation");

router.use(isAuthorized, isAdmin);

router.get("/", controller.getAll);
router.post("/", validate(createVisaCategorySchema), controller.create);
router.put("/:id", validate(updateVisaCategorySchema), controller.update);
router.delete("/:id", controller.remove);

module.exports = router;
