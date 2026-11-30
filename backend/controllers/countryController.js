const service = require("../services/countryService");
const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");

class CountryController {
  getAll = asyncHandler(async (req, res) => ApiResponse.success(res, await service.getAll(), "Countries retrieved successfully"));
  create = asyncHandler(async (req, res) => ApiResponse.success(res, await service.create(req.body), "Country added successfully", 201));
  update = asyncHandler(async (req, res) => ApiResponse.success(res, await service.update(req.params.id, req.body), "Country updated successfully"));
  remove = asyncHandler(async (req, res) => {
    await service.remove(req.params.id);
    return ApiResponse.success(res, null, "Country deleted successfully");
  });
}

module.exports = new CountryController();
