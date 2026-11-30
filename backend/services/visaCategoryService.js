const repository = require("../repositories/visaCategoryRepository");
const countries = require("../repositories/countryRepository");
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
    if (data.country || data.name) {
      const same = await repository.findByCountryName(data.country || current.country, data.name || current.name);
      if (same && String(same._id) !== String(id)) throw new AppError(DUPLICATE, 409);
    }
    return repository.update(id, data);
  }

  async remove(id) {
    if (!(await repository.remove(id))) throw new AppError("Visa category not found", 404);
  }

  async assertCountry(id) {
    if (!(await countries.findById(id))) throw new AppError("Country not found", 404);
  }
}

module.exports = new VisaCategoryService();
