const service = require("../services/visaCategoryService");
const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");

class VisaCategoryController {
  getAll = asyncHandler(async (req, res) => ApiResponse.success(res, await service.getAll(), "Visa categories retrieved successfully"));
  create = asyncHandler(async (req, res) => ApiResponse.success(res, await service.create(req.body), "Visa category added successfully", 201));
  update = asyncHandler(async (req, res) => ApiResponse.success(res, await service.update(req.params.id, req.body), "Visa category updated successfully"));
  remove = asyncHandler(async (req, res) => {
    await service.remove(req.params.id);
    return ApiResponse.success(res, null, "Visa category deleted successfully");
  });
}

module.exports = new VisaCategoryController();
