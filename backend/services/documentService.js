const repository = require("../repositories/documentRepository");
const countries = require("../repositories/countryRepository");
const visaCategories = require("../repositories/visaCategoryRepository");
const { AppError } = require("../middleware/errorHandler");

const NOT_FOUND = "Document not found";

class DocumentService {
  getAll() {
    return repository.findAll();
  }

  async getById(id) {
    const document = await repository.findByIdWithNames(id);
    if (!document) throw new AppError(NOT_FOUND, 404);
    return document;
  }

  async create(data) {
    return repository.create(await this.withValidLinks(data, {}));
  }

  async update(id, data) {
    const current = await repository.findById(id);
    if (!current) throw new AppError(NOT_FOUND, 404);
    return repository.update(id, await this.withValidLinks(data, current));
  }

  async remove(id) {
    if (!(await repository.remove(id))) throw new AppError(NOT_FOUND, 404);
  }

  /** Keeps the two links consistent: a visa category always comes with its own country. */
  async withValidLinks(data, current) {
    if (data.country === undefined && data.visaCategory === undefined) return data;
    const result = { ...data };
    const categoryId = data.visaCategory !== undefined ? data.visaCategory : current.visaCategory;
    const countryId = data.country !== undefined ? data.country : current.country;

    if (categoryId) {
      const category = await visaCategories.findById(categoryId);
      if (!category) throw new AppError("Visa category not found", 404);
      if (data.country !== undefined && String(data.country) !== String(category.country)) {
        // A newly chosen category must belong to the chosen country; an old one is dropped when the country changes.
        if (data.visaCategory) throw new AppError("This visa category belongs to another country", 400);
        result.visaCategory = null;
      } else {
        result.country = category.country;
      }
    }
    if (countryId && !(await countries.findById(countryId))) throw new AppError("Country not found", 404);
    return result;
  }
}

module.exports = new DocumentService();
