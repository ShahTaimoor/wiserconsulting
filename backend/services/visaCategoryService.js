const repository = require("../repositories/visaCategoryRepository");
const countries = require("../repositories/countryRepository");
const documents = require("../repositories/documentRepository");
const { AppError } = require("../middleware/errorHandler");

const DUPLICATE = "This visa category already exists for the country";

class VisaCategoryService {
  getAll() {
    return repository.findAll();
  }

  async create(data) {
    await this.assertCountry(data.country);
    if (await repository.findByCountryName(data.country, data.name)) throw new AppError(DUPLICATE, 409);
    return repository.create(data);
  }

  async update(id, data) {
    const current = await repository.findById(id);
    if (!current) throw new AppError("Visa category not found", 404);
    if (data.country) await this.assertCountry(data.country);
    if (data.country && String(data.country) !== String(current.country) && (await documents.countBy({ visaCategory: id })) > 0) {
      throw new AppError("This category has documents, so its country cannot be changed", 409);
    }
    if (data.country || data.name) {
      const same = await repository.findByCountryName(data.country || current.country, data.name || current.name);
      if (same && String(same._id) !== String(id)) throw new AppError(DUPLICATE, 409);
    }
    return repository.update(id, data);
  }

  async remove(id) {
    if ((await documents.countBy({ visaCategory: id })) > 0) {
      throw new AppError("Delete or unlink this category's documents first", 409);
    }
    if (!(await repository.remove(id))) throw new AppError("Visa category not found", 404);
  }

  async assertCountry(id) {
    if (!(await countries.findById(id))) throw new AppError("Country not found", 404);
  }
}

module.exports = new VisaCategoryService();
