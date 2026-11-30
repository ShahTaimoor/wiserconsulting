/** Country routes. Admin only. */
const express = require("express");
const router = express.Router();
const controller = require("../controllers/countryController");
const { isAuthorized, isAdmin } = require("../middleware/authMiddleware");
const validate = require("../middleware/validate");
const { createCountrySchema, updateCountrySchema } = require("../validations/countryValidation");

router.use(isAuthorized, isAdmin);

router.get("/", controller.getAll);
router.post("/", validate(createCountrySchema), controller.create);
router.put("/:id", validate(updateCountrySchema), controller.update);
router.delete("/:id", controller.remove);

module.exports = router;
