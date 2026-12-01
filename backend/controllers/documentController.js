const service = require("../services/documentService");
const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");

class DocumentController {
  getAll = asyncHandler(async (req, res) => ApiResponse.success(res, await service.getAll(), "Documents retrieved successfully"));
  getById = asyncHandler(async (req, res) => ApiResponse.success(res, await service.getById(req.params.id), "Document retrieved successfully"));
  create = asyncHandler(async (req, res) => ApiResponse.success(res, await service.create(req.body), "Document added successfully", 201));
  update = asyncHandler(async (req, res) => ApiResponse.success(res, await service.update(req.params.id, req.body), "Document updated successfully"));
  remove = asyncHandler(async (req, res) => {
    await service.remove(req.params.id);
    return ApiResponse.success(res, null, "Document deleted successfully");
  });
}

module.exports = new DocumentController();
