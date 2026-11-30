const VisaCategory = require("../models/VisaCategory");

const CASE_INSENSITIVE = { locale: "en", strength: 2 };

class VisaCategoryRepository {
  findAll() {
    return VisaCategory.find().populate("country", "name code").sort({ displayOrder: 1, name: 1 });
  }
  findById(id) {
    return VisaCategory.findById(id);
  }
  findByCountryName(country, name) {
    return VisaCategory.findOne({ country, name }).collation(CASE_INSENSITIVE);
  }
  countByCountry(country) {
    return VisaCategory.countDocuments({ country });
  }
  create(data) {
    return VisaCategory.create(data);
  }
  update(id, data) {
    return VisaCategory.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true });
  }
  remove(id) {
    return VisaCategory.findByIdAndDelete(id);
  }
}

module.exports = new VisaCategoryRepository();
