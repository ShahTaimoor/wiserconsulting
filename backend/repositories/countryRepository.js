const Country = require("../models/Country");

const CASE_INSENSITIVE = { locale: "en", strength: 2 };

class CountryRepository {
  findAll() {
    return Country.find().sort({ displayOrder: 1, name: 1 });
  }
  findById(id) {
    return Country.findById(id);
  }
  findByName(name) {
    return Country.findOne({ name }).collation(CASE_INSENSITIVE);
  }
  create(data) {
    return Country.create(data);
  }
  update(id, data) {
    return Country.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true });
  }
  remove(id) {
    return Country.findByIdAndDelete(id);
  }
}

module.exports = new CountryRepository();
