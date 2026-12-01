const repository = require("../repositories/countryRepository");
const visaCategories = require("../repositories/visaCategoryRepository");
const documents = require("../repositories/documentRepository");
const { AppError } = require("../middleware/errorHandler");

const DUPLICATE = "This country is already in the list";

class CountryService {
  getAll() {
    return repository.findAll();
  }

  async create(data) {
    if (await repository.findByName(data.name)) throw new AppError(DUPLICATE, 409);
    return repository.create(data);
  }

  async update(id, data) {
    if (data.name) {
      const same = await repository.findByName(data.name);
      if (same && String(same._id) !== String(id)) throw new AppError(DUPLICATE, 409);
    }
    const updated = await repository.update(id, data);
    if (!updated) throw new AppError("Country not found", 404);
    return updated;
  }

  /** A country that still has visa categories is kept, so no category is left without its country. */
  async remove(id) {
    if ((await visaCategories.countByCountry(id)) > 0) {
      throw new AppError("Delete this country's visa categories first", 409);
    }
    if ((await documents.countBy({ country: id })) > 0) {
      throw new AppError("Delete or unlink this country's documents first", 409);
    }
    if (!(await repository.remove(id))) throw new AppError("Country not found", 404);
  }
}

module.exports = new CountryService();
