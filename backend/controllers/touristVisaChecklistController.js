/**
 * Admin checklist routes: reads the request, calls the service, answers. The administrator is always req.user.
 */

const service = require("../services/touristVisaChecklistService");
const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");

class TouristVisaChecklistController {
  listVisaTypes = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.listVisaTypes(), "Visa types");
  });

  createVisaType = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.createVisaType(req.user._id, req.body), "Visa type created", 201);
  });

  updateVisaType = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.updateVisaType(req.user._id, req.params.key, req.body), "Visa type updated");
  });

  list = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.list(), "Checklists");
  });

  get = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.get(req.params.id), "Checklist");
  });

  getVersion = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.getVersion(req.params.id, Number(req.params.version)), "Checklist version");
  });

  history = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.history(req.params.id), "Checklist history");
  });

  create = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.create(req.user._id, req.body), "Checklist created", 201);
  });

  seedUk = asyncHandler(async (req, res) => {
    const result = await service.seedUk(req.user._id);
    ApiResponse.success(res, result, result.created ? "UK checklist created" : "UK checklist already exists", result.created ? 201 : 200);
  });

  saveDraft = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.saveDraft(req.user._id, req.params.id, req.body), "Draft saved");
  });

  publish = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.publish(req.user._id, req.params.id, req.body), "Checklist published");
  });

  unpublish = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.unpublish(req.user._id, req.params.id, req.body), "Checklist unpublished");
  });

  archive = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.archive(req.user._id, req.params.id, req.body), "Checklist archived");
  });

  restore = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.restore(req.user._id, req.params.id, req.body), "Checklist restored");
  });

  duplicate = asyncHandler(async (req, res) => {
    ApiResponse.success(res, await service.duplicate(req.user._id, req.params.id, req.body), "Checklist duplicated", 201);
  });
}

module.exports = new TouristVisaChecklistController();
